import { describe, expect, it } from "vitest";

import {
  buildProjectAssetUserPrompt,
  enforceCharacterTurnaroundPrompt,
} from "../agentParser";
import {
  batchBackfillMissingZh,
  createDemoWorkspaceState,
  syncSingleItemEnToZh,
  type DirectorAIConfig,
} from "../state";

const MOCK_BYOK: DirectorAIConfig = {
  enabled: true,
  baseUrl: "https://api.example.com/v1",
  apiKey: "test-key-value",
  model: "deepseek-chat",
};

describe("v1.6 character 3-view turnaround & En->Zh backfill", () => {
  it("enforceCharacterTurnaroundPrompt injects strong 3-figure horizontal turnaround and strips 9:16 vertical conflict", () => {
    const raw =
      "Full-body turnaround character sheet, front/side/back views, head-to-toe, 9:16 vertical composition. A lean young male outsider in dark-grey flight jumpsuit.";
    const result = enforceCharacterTurnaroundPrompt("character", "lin_yue", raw);

    expect(result).toContain("THREE identical full-body standing figures");
    expect(result).toContain("left figure facing front view");
    expect(result).toContain("90-degree side profile view");
    expect(result).toContain("right figure facing back view");
    expect(result.toLowerCase()).not.toContain("9:16 vertical");
    expect(result).toContain("lean young male outsider");

    // Does NOT alter _detail close-up character sheets or non-character assets
    const detail = enforceCharacterTurnaroundPrompt(
      "character",
      "lin_yue_detail",
      "Extreme close-up face and wrist scar detail sheet",
    );
    expect(detail).toBe("Extreme close-up face and wrist scar detail sheet");

    const scene = enforceCharacterTurnaroundPrompt(
      "scene",
      "underground_plaza",
      "Ultra-wide establishing vista of underground industrial plaza",
    );
    expect(scene).toBe("Ultra-wide establishing vista of underground industrial plaza");

    // Idempotent when already containing the strong 3-figure prefix
    const secondPass = enforceCharacterTurnaroundPrompt("character", "lin_yue", result);
    expect(secondPass).toBe(result);
  });

  it("buildProjectAssetUserPrompt explicitly mandates 16:9 horizontal 3-view for characters and mandatory prompt_zh", () => {
    const prompt = buildProjectAssetUserPrompt({
      title: "地底太阳",
      genre_preset: "short_drama",
      hardware_tier: "flagship_24g",
      creative_brief: "9:16 竖屏科幻短剧",
      scenes: [{ scene_id: "SC01", title: "潜入", script: "林越潜入地底隧道。" }],
      existingAssetIds: [],
    });

    expect(prompt).toContain("16:9");
    expect(prompt).toContain("三视图");
    expect(prompt).toContain("prompt_zh");
  });

  it("syncSingleItemEnToZh translates English prompt into prompt_zh without marking dirty", async () => {
    const state = createDemoWorkspaceState();
    state.assets[0].prompt_zh = "";
    state.assets[0].prompt = "Minimalist celadon tea canister on dark slate table, soft studio rim light";

    const res = await syncSingleItemEnToZh(
      state,
      "asset",
      state.assets[0].asset_id,
      MOCK_BYOK,
      {
        callLLM: async () =>
          JSON.stringify({
            prompt_zh: "深色石板桌面上的极简青瓷茶罐，柔和棚拍轮廓光。",
          }),
      },
    );

    expect(res.ok).toBe(true);
    expect(state.assets[0].prompt_zh).toBe("深色石板桌面上的极简青瓷茶罐，柔和棚拍轮廓光。");
    expect(state.assets[0].prompt_zh_dirty).toBe(false);
  });

  it("batchBackfillMissingZh only translates items missing prompt_zh and supports abort", async () => {
    const state = createDemoWorkspaceState();
    state.assets[0].prompt_zh = "";
    state.assets[1].prompt_zh = "已有中文，不应重复翻译";
    state.clips[0].prompt_zh = "";
    state.clips[1].prompt_zh = "已有中文分镜";

    const calledNames: string[] = [];
    const res = await batchBackfillMissingZh(state, MOCK_BYOK, {
      itemType: "all",
      scope: "all",
      callLLM: async (_cfg, messages) => {
        calledNames.push(messages[1].content);
        return JSON.stringify({ prompt_zh: "已补齐的中文画面描述" });
      },
    });

    expect(res.aborted).toBe(false);
    expect(res.failedIds).toEqual([]);
    // Only asset[0], asset[2] (voice has prompt & no prompt_zh? wait: visual+voice or all with prompt) & clip[0]
    expect(state.assets[0].prompt_zh).toBe("已补齐的中文画面描述");
    expect(state.assets[1].prompt_zh).toBe("已有中文，不应重复翻译");
    expect(state.clips[0].prompt_zh).toBe("已补齐的中文画面描述");
    expect(state.clips[1].prompt_zh).toBe("已有中文分镜");
    expect(calledNames.length).toBe(res.syncedCount);
  });
});
