import { describe, expect, it } from "vitest";

import {
  VIDEO_RESOLUTION_PRESETS,
  applyVideoResolutionPresetToClips,
  buildMediaUrl,
  loadSavedProjectRoot,
  pingBridge,
  pollJobUntilDone,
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
});
