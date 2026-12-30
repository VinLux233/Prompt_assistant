import { describe, expect, it } from "vitest";

import { buildScopedManifest } from "../exporter";
import { lintManifest } from "../linter";
import { createDemoWorkspaceState } from "../state";
import { loadProjectSnapshot, saveProjectSnapshot, type StorageLike } from "../storage";
import {
  STYLE_SLOT_LIMITS,
  VISUAL_STYLE_PRESETS,
  applyVisualStyleToPrompt,
  clampStyleSlots,
  composeConciseStyleZh,
  createCharacterDetailAsset,
  createVisualStyleFromPreset,
  resolveCharacterFaceLockRef,
  sortAssetsForFaceFirstGeneration,
} from "../visualStyle";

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

describe("v1.7 global visual style lock & face-first turnaround pairing", () => {
  it("provides paper_cut, stop_motion_puppet, hand_drawn_2d, ink_line_art and other presets", () => {
    const ids = VISUAL_STYLE_PRESETS.map((p) => p.preset_id);
    expect(ids).toContain("cinematic_live");
    expect(ids).toContain("paper_cut");
    expect(ids).toContain("stop_motion_puppet");
    expect(ids).toContain("hand_drawn_2d");
    expect(ids).toContain("ink_line_art");
    expect(ids).toContain("chinese_ink_wash");

    const paper = createVisualStyleFromPreset("paper_cut");
    expect(paper.enabled).toBe(true);
    expect(paper.prompt_en.toLowerCase()).toContain("paper-cut");
    expect(paper.prompt_zh).toContain("剪纸");
  });

  it("applyVisualStyleToPrompt prepends style to assets and preserves MiniMax-H3 3-section IR for clips", () => {
    const style = createVisualStyleFromPreset("stop_motion_puppet");

    const assetOut = applyVisualStyleToPrompt("A weathered tea master standing in grey studio.", style, "asset");
    expect(assetOut).toContain("stop-motion puppet");
    expect(assetOut).toContain("weathered tea master");
    // Idempotent
    expect(applyVisualStyleToPrompt(assetOut, style, "asset")).toBe(assetOut);

    const h3Clip =
      "integrated_multimodal_description:\n[Shot 1] Wide shot of tea master.\n\noverall_soundscape:\nWind and footsteps.\n\nnon_diegetic_music:\nQuiet cello.";
    const clipOut = applyVisualStyleToPrompt(h3Clip, style, "clip");
    expect(clipOut.startsWith("integrated_multimodal_description:")).toBe(true);
    expect(clipOut).toContain("stop-motion puppet");
    expect(clipOut).toContain("overall_soundscape:");
    expect(clipOut).toContain("non_diegetic_music:");

    // Disabled style returns prompt unchanged
    const disabled = { ...style, enabled: false };
    expect(applyVisualStyleToPrompt("Raw prompt", disabled, "asset")).toBe("Raw prompt");
  });

  it("resolveCharacterFaceLockRef pairs <char> <-> <char>_detail bidirectionally and prioritizes detail first in batch order", () => {
    const mainChar = {
      asset_id: "lin_yue",
      name: "林越",
      type: "character" as const,
      tier: "hero" as const,
      status: "pending" as const,
      prompt: "Young male outsider in dark jumpsuit",
      prompt_zh: "穿深灰连体工装的年轻男子",
      output_rel_path: "01_assets/lin_yue.png",
    };
    const detailChar = createCharacterDetailAsset(mainChar);
    expect(detailChar.asset_id).toBe("lin_yue_detail");
    expect(detailChar.output_rel_path).toBe("01_assets/lin_yue_detail.png");
    expect((detailChar.prompt || "").toLowerCase()).toContain("close-up");
    expect(detailChar.prompt_zh).toContain("面部特写");

    // Face-first: detail approved -> turnaround locks onto detail
    const lock1 = resolveCharacterFaceLockRef(mainChar, {
      lin_yue_detail: { approved: "01_assets/lin_yue_detail.png" },
    });
    expect(lock1).toEqual({
      partnerAssetId: "lin_yue_detail",
      refRelPath: "01_assets/lin_yue_detail.png",
      direction: "detail_to_turnaround",
    });

    // Reverse: turnaround approved -> detail locks onto turnaround
    const lock2 = resolveCharacterFaceLockRef(detailChar, {
      lin_yue: { approved: "01_assets/lin_yue.png" },
    });
    expect(lock2).toEqual({
      partnerAssetId: "lin_yue",
      refRelPath: "01_assets/lin_yue.png",
      direction: "turnaround_to_detail",
    });

    // Batch sort puts _detail before main turnaround
    const sorted = sortAssetsForFaceFirstGeneration([mainChar, detailChar]);
    expect(sorted.map((a) => a.asset_id)).toEqual(["lin_yue_detail", "lin_yue"]);
  });

  it("persists visual_style in storage and applies it to exported v1.1 manifest with 0 lint errors", () => {
    const storage = createMemoryStorage();
    const state = createDemoWorkspaceState();
    state.visual_style = createVisualStyleFromPreset("paper_cut");

    saveProjectSnapshot(state, storage);
    const loaded = loadProjectSnapshot(state.project_id, storage);
    expect(loaded?.visual_style?.preset_id).toBe("paper_cut");

    const manifest = buildScopedManifest(loaded!, "all");
    expect((manifest as unknown as Record<string, unknown>).visual_style).toBeUndefined();
    const visualAsset = manifest.assets.find((a) => a.type !== "voice")!;
    expect((visualAsset.prompt || "").toLowerCase()).toContain("paper-cut");
    const lint = lintManifest(manifest);
    expect(lint.valid).toBe(true);
    expect(lint.errors).toEqual([]);
  });

  it("enforces 4-slot minimalist style limits and composes concise 1-line style lock", () => {
    const clamped = clampStyleSlots({
      medium: "剪纸 + 三维 + 国风 + 超长多余文字被截断测试测试测试",
      palette: "青绿 + 朱红 + 暖金 + 多余颜色测试测试",
      lighting: "暖金逆光 + 柔雾景深 + 多余光影测试",
      texture: "手工纸纤维 + 金箔边 + 多余材质测试",
    });
    expect(clamped.medium.length).toBeLessThanOrEqual(STYLE_SLOT_LIMITS.medium);
    expect(clamped.palette.length).toBeLessThanOrEqual(STYLE_SLOT_LIMITS.palette);
    expect(clamped.lighting.length).toBeLessThanOrEqual(STYLE_SLOT_LIMITS.lighting);
    expect(clamped.texture.length).toBeLessThanOrEqual(STYLE_SLOT_LIMITS.texture);

    const line = composeConciseStyleZh({
      medium: "剪纸 + 三维 + 国风",
      palette: "青绿 + 朱红 + 暖金",
      lighting: "暖金逆光 + 柔雾景深",
      texture: "手工纸纤维 + 金箔边",
    });
    expect(line).toBe("剪纸 + 三维 + 国风｜青绿 + 朱红 + 暖金｜暖金逆光 + 柔雾景深｜手工纸纤维 + 金箔边");

    const preset = createVisualStyleFromPreset("paper_cut");
    expect(preset.slots?.medium).toBeTruthy();
    expect(preset.slots?.palette).toBeTruthy();
  });
});
