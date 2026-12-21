import { describe, expect, it, vi } from "vitest";

import { buildScopedManifest } from "../exporter";
import { lintManifest } from "../linter";
import {
  batchSyncDirtyZhToEn,
  createDemoWorkspaceState,
  extractAllProjectAssets,
  generateAllProjectStoryboards,
  syncSingleItemZhToEn,
  type DirectorAIConfig,
} from "../state";

const MOCK_BYOK: DirectorAIConfig = {
  enabled: true,
  baseUrl: "https://example.invalid/v1",
  apiKey: "test-key-not-real",
  model: "mock-v15-model",
};

describe("v1.5 bilingual Chinese-first prompt editing & fluent English compilation (TDD)", () => {
  it("parses prompt_zh and fluent English prompt in asset extraction & storyboard generation with prompt_zh_dirty=false", async () => {
    const state = createDemoWorkspaceState();
    state.assets = [];
    state.clips = [];
    state.creative_brief = "东方赛博暗夜雨巷，冷青与暖琥珀高反差电影质感。";

    const assetLLM = vi.fn(async () =>
      JSON.stringify({
        assets: [
          {
            asset_id: "char_lin",
            name: "林岚",
            type: "character",
            tier: "hero",
            prompt_zh: "26岁东亚女性调查员，身穿深炭灰机能风长风衣，全身三视图（正面、侧面、背面），影棚柔和冷光",
            prompt:
              "A full-body turnaround character sheet showing front, side, and back views from head to toe of a 26-year-old East Asian female investigator wearing a dark charcoal technical trench coat under soft cool studio lighting against a clean neutral backdrop.",
          },
          {
            asset_id: "scene_rain_alley",
            name: "雨夜霓虹巷",
            type: "scene",
            tier: "hero",
            prompt_zh: "大广角俯瞰潮湿的赛博旧城雨夜长巷，湿滑青石路面反射暖琥珀与冷青色灯影，纵深雾气弥漫",
            prompt:
              "An ultra-wide establishing vista looking down a rain-drenched cybernetic old-town alley at night, where wet bluestone pavement reflects warm amber lanterns and cool cyan shadows receding into deep atmospheric mist.",
          },
        ],
      }),
    );

    const assetRes = await extractAllProjectAssets(state, MOCK_BYOK, { callLLM: assetLLM });
    expect(assetRes.addedCount).toBe(2);
    const lin = state.assets.find((a) => a.asset_id === "char_lin");
    expect(lin?.prompt_zh).toContain("全身三视图");
    expect(lin?.prompt).toContain("full-body turnaround character sheet");
    expect(lin?.prompt_zh_dirty).toBe(false);

    const sbLLM = vi.fn(async () =>
      JSON.stringify({
        clips: [
          {
            clip_id: "SH010_C01",
            track: "Ref2VA",
            width: 1152,
            height: 640,
            frames: 124,
            accel_preset: "pdd_8step",
            sampler: "euler",
            steps: 8,
            residual_forecast: false,
            ref_asset_ids: ["char_lin", "scene_rain_alley"],
            prompt_zh: "林岚在雨夜长巷停步回头，雨水顺着风衣帽檐滴落，镜头缓慢推近她的冷静眼神，伴随雨声与远处低沉风声",
            prompt:
              "Lin pauses halfway down the rain-slicked alley and turns her head slowly toward the camera as raindrops drip from her charcoal trench coat collar, the lens gliding smoothly into a tight medium close-up of her calm gaze while steady rainfall and distant low wind fill the ambient soundscape.",
          },
        ],
      }),
    );

    const sbRes = await generateAllProjectStoryboards(state, MOCK_BYOK, {
      mode: "all",
      callLLM: sbLLM,
    });
    expect(sbRes.totalClipsGenerated).toBeGreaterThanOrEqual(2);
    const firstClip = state.clips[0];
    expect(firstClip.prompt_zh).toContain("林岚在雨夜长巷停步回头");
    expect(firstClip.prompt).toContain("Lin pauses halfway down");
    expect(firstClip.prompt_zh_dirty).toBe(false);
  });

  it("syncSingleItemZhToEn compiles modified Chinese prompt with livingSpec and clears prompt_zh_dirty", async () => {
    const state = createDemoWorkspaceState();
    state.creative_brief = "东方禅意胶片质感，35mm 温暖柔光。";
    const asset = state.assets[0];
    asset.prompt_zh = "青瓷茶罐放在湿润青石板上，表面有细密冰裂纹，侧逆光勾勒罐口金边";
    asset.prompt_zh_dirty = true;

    const capturedPrompts: string[] = [];
    const mockLLM = vi.fn(async (_cfg: DirectorAIConfig, messages: Array<{ role: string; content: string }>) => {
      capturedPrompts.push(messages.map((m) => m.content).join("\n"));
      return JSON.stringify({
        prompt:
          "A minimalist matte celadon tea canister with delicate crackle glaze rests on a damp bluestone slab, while warm side-backlighting traces its subtle gold rim in a calm 35mm cinematic macro shot.",
      });
    });

    const res = await syncSingleItemZhToEn(state, "asset", asset.asset_id, MOCK_BYOK, {
      callLLM: mockLLM,
    });
    expect(res.ok).toBe(true);
    expect(asset.prompt).toContain("matte celadon tea canister");
    expect(asset.prompt_zh_dirty).toBe(false);
    expect(capturedPrompts[0]).toContain("细密冰裂纹");
    expect(capturedPrompts[0]).toContain("东方禅意胶片质感");
    expect(capturedPrompts[0]).toContain("prop");

    // Also verify clip sync
    const clip = state.clips[0];
    clip.prompt_zh = "镜头从茶罐微距缓慢拉远，热茶白雾在晨光中袅袅升起";
    clip.prompt_zh_dirty = true;

    const clipLLM = vi.fn(async (_cfg: DirectorAIConfig, messages: Array<{ role: string; content: string }>) => {
      capturedPrompts.push(messages.map((m) => m.content).join("\n"));
      return JSON.stringify({
        prompt:
          "The camera pulls back slowly from a tight macro view of the celadon tea canister as wisps of warm steam drift upward through soft golden morning light.",
      });
    });

    const clipRes = await syncSingleItemZhToEn(state, "clip", clip.clip_id, MOCK_BYOK, {
      callLLM: clipLLM,
    });
    expect(clipRes.ok).toBe(true);
    expect(clip.prompt).toContain("camera pulls back slowly");
    expect(clip.prompt_zh_dirty).toBe(false);
    expect(capturedPrompts[1]).toContain("热茶白雾");
  });

  it("batchSyncDirtyZhToEn only compiles dirty items, reports progress, and respects shouldAbort", async () => {
    const state = createDemoWorkspaceState();
    // Mark 2 assets dirty, leave 1 clean; mark 1 clip dirty, leave 1 clean
    state.assets[0].prompt_zh = "修改后的青瓷茶罐中文描述";
    state.assets[0].prompt_zh_dirty = true;
    state.assets[1].prompt_zh = "修改后的极简茶室中文描述";
    state.assets[1].prompt_zh_dirty = true;
    state.assets[2].prompt_zh = "干净的旁白";
    state.assets[2].prompt_zh_dirty = false;

    state.clips[0].prompt_zh = "修改后的第一镜中文描述";
    state.clips[0].prompt_zh_dirty = true;
    state.clips[1].prompt_zh = "干净的第二镜";
    state.clips[1].prompt_zh_dirty = false;

    const progressLog: Array<{ current: number; total: number; itemId: string }> = [];
    let callCount = 0;
    const mockLLM = vi.fn(async () => {
      callCount += 1;
      return JSON.stringify({ prompt: `Fluent English compiled paragraph #${callCount}.` });
    });

    const result = await batchSyncDirtyZhToEn(state, MOCK_BYOK, {
      callLLM: mockLLM,
      onProgress: (ev) => progressLog.push({ current: ev.current, total: ev.total, itemId: ev.itemId }),
      shouldAbort: () => callCount >= 2, // Abort after compiling 2 of 3 dirty items
    });

    expect(mockLLM).toHaveBeenCalledTimes(2);
    expect(result.syncedCount).toBe(2);
    expect(result.aborted).toBe(true);
    expect(progressLog.length).toBe(2);
    expect(progressLog[0].total).toBe(3);
    expect(state.assets[0].prompt_zh_dirty).toBe(false);
    expect(state.assets[1].prompt_zh_dirty).toBe(false);
    // 3rd dirty item remains dirty because batch was aborted
    expect(state.clips[0].prompt_zh_dirty).toBe(true);
  });

  it("buildScopedManifest keeps prompt_zh, strips prompt_zh_dirty, and passes lintManifest with 0 errors", () => {
    const state = createDemoWorkspaceState();
    state.episode_units = [{ unit_id: "EP01", title: "第一集", summary: "开篇" }];
    state.active_unit_id = "EP01";
    state.assets[0].prompt_zh = "青瓷茶罐中文描述";
    state.assets[0].prompt_zh_dirty = true;
    state.clips[0].unit_id = "EP01";
    state.clips[0].prompt_zh = "第一镜中文描述";
    state.clips[0].prompt_zh_dirty = true;

    for (const scope of ["active_unit", "all"] as const) {
      const manifest = buildScopedManifest(state, scope);
      const exportedAsset = manifest.assets.find((a) => a.asset_id === state.assets[0].asset_id);
      const exportedClip = manifest.clips.find((c) => c.clip_id === state.clips[0].clip_id);

      expect(exportedAsset?.prompt_zh).toBe("青瓷茶罐中文描述");
      expect("prompt_zh_dirty" in (exportedAsset || {})).toBe(false);

      expect(exportedClip?.prompt_zh).toBe("第一镜中文描述");
      expect("prompt_zh_dirty" in (exportedClip || {})).toBe(false);

      const lint = lintManifest(manifest);
      expect(lint.errors).toEqual([]);
    }
  });
});
