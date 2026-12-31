import { describe, expect, it } from "vitest";

import {
  NARRATION_VOICE_PRESETS,
  VIDEO_RESOLUTION_PRESETS,
  applyVideoResolutionPresetToClips,
  buildMediaUrl,
  loadSavedProjectRoot,
  pingBridge,
  pollJobUntilDone,
  requestEditClipKeyframe,
  requestExportPostPackage,
  requestExtractLastFrame,
  requestGenerateClipKeyframe,
  requestGenerateNarration,
  runSerialQueue,
  saveProjectRoot,
} from "../comfyBridge";
import type { StorageLike } from "../storage";

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe("comfyBridge", () => {
  it("pingBridge returns online details on 200 and degrades cleanly offline on network error", async () => {
    const okFetch = (async () =>
      ({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          version: "1.0.0",
          engines: ["M_A", "Ref2VA"],
          queue_running: 0,
          queue_pending: 1,
        }),
      }) as unknown as Response) as typeof fetch;

    const onlineRes = await pingBridge("http://127.0.0.1:8188", okFetch);
    expect(onlineRes.online).toBe(true);
    expect(onlineRes.version).toBe("1.0.0");
    expect(onlineRes.engines).toEqual(["M_A", "Ref2VA"]);
    expect(onlineRes.queuePending).toBe(1);

    const failFetch = (async () => {
      throw new Error("Failed to fetch");
    }) as typeof fetch;

    const offlineRes = await pingBridge("http://127.0.0.1:8188", failFetch);
    expect(offlineRes.online).toBe(false);
    expect(offlineRes.error).toContain("Failed to fetch");
  });

  it("persists project_root per project_id in localStorage", () => {
    const storage = createMemoryStorage();
    expect(loadSavedProjectRoot("proj_a", storage)).toBe("");

    saveProjectRoot("proj_a", "./sample_project_a", storage);
    saveProjectRoot("proj_b", "./sample_project_b", storage);

    expect(loadSavedProjectRoot("proj_a", storage)).toBe("./sample_project_a");
    expect(loadSavedProjectRoot("proj_b", storage)).toBe("./sample_project_b");
  });

  it("buildMediaUrl encodes query parameters safely with optional cacheBust", () => {
    const url = buildMediaUrl("./my proj", "01_assets/hero char.png", "http://127.0.0.1:8188", 12345);
    expect(url).toBe(
      "http://127.0.0.1:8188/director_bridge/media?project_root=.%2Fmy%20proj&rel_path=01_assets%2Fhero%20char.png&t=12345",
    );
  });

  it("pollJobUntilDone polls queued -> running -> done and respects shouldAbort", async () => {
    const states = ["queued", "running", "done"];
    let calls = 0;
    const mockFetch = (async () => {
      const status = states[Math.min(calls, states.length - 1)];
      calls += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          prompt_id: "p-1",
          status,
          output_rel_path: "01_assets/hero.png",
          error: null,
        }),
      } as unknown as Response;
    }) as typeof fetch;

    const done = await pollJobUntilDone("p-1", {
      fetchImpl: mockFetch,
      intervalMs: 1,
      maxAttempts: 10,
    });
    expect(done.status).toBe("done");
    expect(done.output_rel_path).toBe("01_assets/hero.png");
    expect(calls).toBe(3);

    let abortedCalls = 0;
    const stuckFetch = (async () => {
      abortedCalls += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, prompt_id: "p-2", status: "running", error: null }),
      } as unknown as Response;
    }) as typeof fetch;

    const aborted = await pollJobUntilDone("p-2", {
      fetchImpl: stuckFetch,
      intervalMs: 1,
      maxAttempts: 20,
      shouldAbort: () => abortedCalls >= 2,
    });
    expect(aborted.status).toBe("aborted");
    expect(abortedCalls).toBe(2);
  });

  it("runSerialQueue executes strictly sequentially and stops immediately on abort or error", async () => {
    let active = 0;
    let maxActive = 0;
    const order: number[] = [];

    const resOk = await runSerialQueue(
      [1, 2, 3],
      async (item) => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 2));
        order.push(item);
        active -= 1;
      },
    );
    expect(maxActive).toBe(1);
    expect(order).toEqual([1, 2, 3]);
    expect(resOk).toEqual({ completed: 3, aborted: false, failedIndex: null });

    let shouldStop = false;
    const resAbort = await runSerialQueue(
      ["a", "b", "c"],
      async (_item, idx) => {
        if (idx === 0) shouldStop = true;
      },
      { shouldAbort: () => shouldStop },
    );
    expect(resAbort).toEqual({ completed: 1, aborted: true, failedIndex: null });

    const resErr = await runSerialQueue(["x", "y", "z"], async (_item, idx) => {
      if (idx === 1) throw new Error("VRAM error");
    });
    expect(resErr.completed).toBe(1);
    expect(resErr.failedIndex).toBe(1);
    expect(resErr.error).toContain("VRAM error");
  });

  it("applyVideoResolutionPresetToClips updates all clips to valid multiples of 32", () => {
    for (const p of VIDEO_RESOLUTION_PRESETS) {
      expect(p.width % 32).toBe(0);
      expect(p.height % 32).toBe(0);
    }
    const clips = [
      { clip_id: "C1", width: 1152, height: 640 },
      { clip_id: "C2", width: 576, height: 1024 },
    ];
    const changed = applyVideoResolutionPresetToClips(clips, "704x1248");
    expect(changed).toBe(2);
    expect(clips[0]).toEqual({ clip_id: "C1", width: 704, height: 1248 });
    expect(clips[1]).toEqual({ clip_id: "C2", width: 704, height: 1248 });
  });

  it("supports flux2_dev keyframe generation, 4-step keyframe edit, and last-frame extraction", async () => {
    const calls: Array<{ url: string; body: any }> = [];
    const mockFetch = (async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      calls.push({ url, body });
      if (url.endsWith("/extract_last_frame")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, keyframe_rel_path: "03_previz/_keyframes/SH01_C02.png" }),
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          prompt_id: "pid-kf-1",
          engine: body.engine || "flux2_dev",
          seed: 42,
          expected_output_rel_path: "03_previz/_keyframes/SH01_C01.png",
        }),
      } as unknown as Response;
    }) as unknown as typeof fetch;

    const kfRes = await requestGenerateClipKeyframe(
      {
        project_root: "./proj",
        clip_id: "SH01_C01",
        engine: "flux2_dev",
        prompt: "Sparrow on vermilion roof",
        width: 576,
        height: 1024,
        ref_rel_paths: ["01_assets/hero.png"],
      },
      "http://127.0.0.1:8188",
      mockFetch,
    );
    expect(kfRes.prompt_id).toBe("pid-kf-1");
    expect(calls[0].url).toBe("http://127.0.0.1:8188/director_bridge/generate_clip_keyframe");
    expect(calls[0].body.engine).toBe("flux2_dev");

    const editRes = await requestEditClipKeyframe(
      {
        project_root: "./proj",
        clip_id: "SH01_C01",
        prompt: "Add glowing gold feather. Keep everything else unchanged.",
        prompt_zh: "加上一根发光的金羽",
        seed: 7,
      },
      "http://127.0.0.1:8188",
      mockFetch,
    );
    expect(editRes.prompt_id).toBe("pid-kf-1");
    expect(calls[1].url).toBe("http://127.0.0.1:8188/director_bridge/edit_clip_keyframe");
    expect(calls[1].body.clip_id).toBe("SH01_C01");

    const extRes = await requestExtractLastFrame(
      {
        project_root: "./proj",
        source_video_rel_path: "03_previz/SH01_C01.mp4",
        target_clip_id: "SH01_C02",
      },
      "http://127.0.0.1:8188",
      mockFetch,
    );
    expect(extRes.keyframe_rel_path).toBe("03_previz/_keyframes/SH01_C02.png");
    expect(calls[2].url).toBe("http://127.0.0.1:8188/director_bridge/extract_last_frame");
    expect(calls[2].body.target_clip_id).toBe("SH01_C02");
  });

  it("exposes narration voice presets and calls generate_narration & export_post_package", async () => {
    expect(NARRATION_VOICE_PRESETS.length).toBeGreaterThanOrEqual(6);
    const calls: Array<{ url: string; body: any }> = [];
    const mockFetch = (async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      calls.push({ url, body });
      if (url.endsWith("/generate_narration")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            clip_id: "SH01_C01",
            audio_rel_path: "04_audio/SH01_C01.wav",
            duration_sec: 4.2,
            recommended_frames: 110,
            speaker_id: 58,
            speed: 1.0,
          }),
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          mp4_rel_path: "05_post_package/rough_cut_narrated.mp4",
          srt_rel_path: "05_post_package/subtitles.srt",
          fcpxml_rel_path: "05_post_package/timeline.fcpxml",
          total_duration_sec: 12.5,
          clip_count: 3,
        }),
      } as unknown as Response;
    }) as unknown as typeof fetch;

    const ttsRes = await requestGenerateNarration(
      {
        project_root: "./proj",
        clip_id: "SH01_C01",
        text: "瓦缝间一线金箔光尘正往下漏。",
        speaker_id: 58,
        speed: 1.0,
        fps: 24,
      },
      "http://127.0.0.1:8188",
      mockFetch,
    );
    expect(ttsRes.audio_rel_path).toBe("04_audio/SH01_C01.wav");
    expect(ttsRes.recommended_frames).toBe(110);
    expect(calls[0].url).toBe("http://127.0.0.1:8188/director_bridge/generate_narration");

    const pkgRes = await requestExportPostPackage(
      {
        project_root: "./proj",
        project_title: "剪纸世界",
        fps: 24,
        width: 576,
        height: 1024,
        clips: [
          {
            clip_id: "SH01_C01",
            video_rel_path: "03_previz/SH01_C01.mp4",
            audio_rel_path: "04_audio/SH01_C01.wav",
            narration_zh: "瓦缝间一线金箔光尘正往下漏。",
          },
        ],
      },
      "http://127.0.0.1:8188",
      mockFetch,
    );
    expect(pkgRes.fcpxml_rel_path).toBe("05_post_package/timeline.fcpxml");
    expect(pkgRes.srt_rel_path).toBe("05_post_package/subtitles.srt");
    expect(calls[1].url).toBe("http://127.0.0.1:8188/director_bridge/export_post_package");
  });
});
