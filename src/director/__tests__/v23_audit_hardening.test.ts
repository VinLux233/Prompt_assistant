import { describe, expect, it, vi } from "vitest";

import { buildAutoCanvasLayout } from "../canvasLayout";
import { pollJobUntilDone } from "../comfyBridge";
import { buildScopedManifest, exportScriptMarkdown, exportShotsCsv } from "../exporter";
import { autoFixFilmAuditIssues } from "../filmAudit";
import { resetDownstreamFromUnifiedScript } from "../pipelineValve";
import { addAsset, addClip, removeAsset } from "../preflight";
import { createDemoWorkspaceState } from "../state";
import { createBlankProject, loadProjectSnapshot, saveProjectSnapshot } from "../storage";

describe("v2.3 Full-Stack Audit P0 Hardening (TDD)", () => {
  it("storage persists & hydrates stale_asset_ids / stale_clip_ids and createBlankProject initializes them", () => {
    const store = new Map<string, string>();
    const memStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    const blank = createBlankProject("p_stale_test");
    expect(blank.stale_asset_ids).toEqual([]);
    expect(blank.stale_clip_ids).toEqual([]);

    blank.stale_asset_ids = ["sparrow_main", "scene_eaves_closeup"];
    blank.stale_clip_ids = ["SH010_C01"];
    saveProjectSnapshot(blank, memStorage);

    const loaded = loadProjectSnapshot("p_stale_test", memStorage);
    expect(loaded).not.toBeNull();
    expect(loaded?.stale_asset_ids).toEqual(["sparrow_main", "scene_eaves_closeup"]);
    expect(loaded?.stale_clip_ids).toEqual(["SH010_C01"]);
  });

  it("pipelineValve puts voice assets in 01_assets/ and preserves existing assets if unified_script has no @ tags", () => {
    const state = createDemoWorkspaceState();
    state.unified_script = "## SC01 独白\n@旁白[voice_lead|男声旁白]缓缓开口。";
    resetDownstreamFromUnifiedScript(state, "assets_and_clips");
    const voice = state.assets.find((a) => a.asset_id === "voice_lead")!;
    expect(voice.output_rel_path).toBe("01_assets/voice_lead.wav");

    // No @ tags in unified_script -> must NOT wipe existing assets to []
    const state2 = createDemoWorkspaceState();
    const origCount = state2.assets.length;
    state2.unified_script = "## SC01 纯文本场次\n这里没有任何@标签，只是纯剧本正文。";
    resetDownstreamFromUnifiedScript(state2, "assets_and_clips");
    expect(state2.assets.length).toBe(origCount);
  });

  it("filmAudit SCALE_PROPORTION_RISK on aerial shot never empties ref_asset_ids when only *_detail was mounted", () => {
    const state = createDemoWorkspaceState();
    state.assets = [
      {
        asset_id: "sparrow_detail",
        name: "麻雀特写",
        type: "character",
        tier: "hero",
        status: "approved",
        prompt: "sparrow face",
        output_rel_path: "01_assets/sparrow_detail.png",
      },
      {
        asset_id: "scene_palace",
        name: "宏伟宫殿",
        type: "scene",
        tier: "hero",
        status: "approved",
        prompt: "Aerial wide shot of monumental palace rooftops.",
        output_rel_path: "01_assets/scene_palace.png",
      },
    ];
    state.clips = [
      {
        scene_id: "SC01",
        needs_update: false,
        clip_id: "SH01_C01",
        track: "Ref2VA",
        width: 576,
        height: 1024,
        frames: 124,
        accel_preset: "pdd_8step",
        sampler: "euler",
        steps: 8,
        ref_asset_ids: ["sparrow_detail"],
        previz_rel_path: "03_previz/SH01_C01.mp4",
        final_rel_path: "04_final_shots/SH01_C01.mp4",
        prompt_zh: "航拍大远景俯瞰整座宏伟宫殿集群，一只麻雀掠过屋脊。",
        prompt: "Aerial wide shot gliding over monumental palace rooftops, a sparrow flying across.",
      },
    ];

    autoFixFilmAuditIssues(state, "all");
    expect((state.clips[0].ref_asset_ids || []).length).toBeGreaterThan(0);
    expect(state.clips[0].ref_asset_ids).toContain("scene_palace");
  });

  it("exporter falls back to prompt_zh in script.md and shots.csv when exportMode is zh_only", () => {
    const state = createDemoWorkspaceState();
    state.assets[0].prompt_zh = "青瓷茶罐特写中文描述";
    state.clips[0].prompt_zh = "缓慢推近青瓷茶罐中文分镜";
    const manifest = buildScopedManifest(state, "all", "zh_only");
    const md = exportScriptMarkdown(manifest);
    const csv = exportShotsCsv(manifest);
    expect(md).toContain("青瓷茶罐特写中文描述");
    expect(md).toContain("缓慢推近青瓷茶罐中文分镜");
    expect(csv).toContain("缓慢推近青瓷茶罐中文分镜");
  });

  it("pollJobUntilDone fails fast on HTTP 500 instead of spinning 1200 attempts", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ ok: false, error: "ComfyUI backend exploded" }),
    });
    const res = await pollJobUntilDone("pid-500", {
      fetchImpl: fetchMock as unknown as typeof fetch,
      intervalMs: 1,
      maxAttempts: 10,
    });
    expect(res.status).toBe("error");
    expect(res.error).toContain("ComfyUI backend exploded");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("canvasLayout spaces portrait clips vertically >= 440px to prevent overlap, and preflight cleans stale_asset_ids on removeAsset", () => {
    const state = createDemoWorkspaceState();
    const a = addAsset(state, { name: "新道具", type: "prop" });
    const c = addClip(state, "SC01", { width: 576, height: 1024 });
    expect(a.prompt_zh).toBe("");
    expect(a.prompt_zh_dirty).toBe(false);
    expect(c.prompt_zh).toBe("");
    expect(c.narration_zh).toBe("");

    state.stale_asset_ids = [a.asset_id, "prod_tea_can"];
    removeAsset(state, a.asset_id);
    expect(state.stale_asset_ids).toEqual(["prod_tea_can"]);

    const portraitClips = [
      { ...c, clip_id: "C1", width: 576, height: 1024 },
      { ...c, clip_id: "C2", width: 576, height: 1024 },
      { ...c, clip_id: "C3", width: 576, height: 1024 },
    ];
    const layout = buildAutoCanvasLayout(state.assets, portraitClips);
    expect(layout["clip:C3"].y - layout["clip:C1"].y).toBeGreaterThanOrEqual(440);
  });
});
