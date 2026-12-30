import { describe, expect, it } from "vitest";

import { CHARACTER_TURNAROUND_EN_PREFIX } from "../agentParser";
import { resetDownstreamFromUnifiedScript } from "../pipelineValve";
import { createDemoWorkspaceState } from "../state";
import {
  compileCleanVideoPromptForH3,
  compressVisualStyleForVideo,
  createCharacterDetailAsset,
  type VisualStyleConfig,
} from "../visualStyle";

const REAL_BLOATED_STYLE: VisualStyleConfig = {
  enabled: true,
  preset_id: "custom",
  name_zh: "纸雕剪纸",
  prompt_zh: "中式皮影戏与多层剪纸",
  prompt_en:
    "Unified cinematic art-direction lock for the entire film: sole medium is Chinese shadow-puppetry and multi-layer paper-cut sculpture; every set, prop, and character is handcrafted paper with visible fiber grain, knife-cut deckled edges, stacked thickness, and slight curl; no smooth CG plastic look. Color system: classic vermilion red 45–55% of frame, blue-green shanshui palette 25–30%, gold foil and warm gold 10–15%. Strictly unified: one shot one primary action; abstract emotion translated only into visible actions such as head tilt, lowering head, open beak, blink.",
};

describe("v2.4 Video Prompt Slimming & Reference Grounding Engine (TDD)", () => {
  it("compressVisualStyleForVideo distills a 350-word art-direction essay into a concise <=220 char pure visual-medium phrase", () => {
    const slim = compressVisualStyleForVideo(REAL_BLOATED_STYLE);
    expect(slim.length).toBeGreaterThan(20);
    expect(slim.length).toBeLessThanOrEqual(220);
    expect(slim.toLowerCase()).toContain("paper-cut");
    expect(slim).not.toMatch(/45–55%|25–30%|10–15%/);
    expect(slim.toLowerCase()).not.toContain("strictly unified");
    expect(slim.toLowerCase()).not.toContain("abstract emotion");
    expect(slim.toLowerCase()).not.toContain("open beak");
  });

  it("compileCleanVideoPromptForH3 strips bloated style & [Shot N] tags, grounds code asset IDs to reference image indices, and supports keyframe-first lock", () => {
    const rawClipPrompt = [
      "integrated_multimodal_description:",
      `[Visual Style: ${REAL_BLOATED_STYLE.prompt_en}]`,
      "[Shot 1] Close-up: the grey-brown sparrow (sparrow_main) crouches on the vermilion roof tile (scene_eaves_tile_closeup).",
      "[Shot 2] Slow dolly-in as golden dust (prop_golden_dust) drifts past its wing.",
      "[Shot 3] The sparrow looks up toward the warm light.",
      "overall_soundscape: Soft wind chimes. No spoken dialogue.",
      "non_diegetic_music: Delicate guzheng pluck.",
    ].join("\n");

    const refAssets = [
      { asset_id: "sparrow_main", name: "麻雀" },
      { asset_id: "scene_eaves_tile_closeup", name: "朱红瓦当近景" },
      { asset_id: "prop_golden_dust", name: "金箔光尘" },
    ];

    const compiled = compileCleanVideoPromptForH3(rawClipPrompt, {
      refAssets,
      style: REAL_BLOATED_STYLE,
      hasKeyframe: false,
    });

    // Bloated essay & multi-cut tags stripped
    expect(compiled).not.toContain("45–55%");
    expect(compiled).not.toContain("Strictly unified");
    expect(compiled).not.toMatch(/\[Shot\s*[123]\]/i);

    // Code IDs grounded to reference image 1/2/3
    expect(compiled).not.toContain("sparrow_main");
    expect(compiled).not.toContain("scene_eaves_tile_closeup");
    expect(compiled).not.toContain("prop_golden_dust");
    expect(compiled).toContain("reference image 1");
    expect(compiled).toContain("reference image 2");
    expect(compiled).toContain("reference image 3");

    // H3 IR headers preserved
    expect(compiled).toContain("integrated_multimodal_description:");
    expect(compiled).toContain("overall_soundscape:");
    expect(compiled).toContain("non_diegetic_music:");

    // Keyframe-first mode shifts asset refs by +1 (keyframe is reference image 1) and adds lock instruction
    const kfCompiled = compileCleanVideoPromptForH3(rawClipPrompt, {
      refAssets,
      style: REAL_BLOATED_STYLE,
      hasKeyframe: true,
    });
    expect(kfCompiled).toContain("Animate seamlessly from reference image 1");
    expect(kfCompiled).toContain("reference image 2");
    expect(kfCompiled).toContain("reference image 4");
  });

  it("avoids human-only anatomy bias (shoes/hair/collar) in character templates and preserves rich prompts on valve reset", () => {
    expect(CHARACTER_TURNAROUND_EN_PREFIX.toLowerCase()).not.toContain("shoes");

    const phoenixDetail = createCharacterDetailAsset({
      asset_id: "phoenix_01",
      name: "纸雕凤凰",
      type: "character",
      tier: "hero",
      status: "pending",
      prompt: "Handcrafted vermilion paper-cut phoenix with gilded tail plumes.",
      output_rel_path: "01_assets/phoenix_01.png",
    });
    expect((phoenixDetail.prompt || "").toLowerCase()).not.toContain("hair texture");
    expect((phoenixDetail.prompt || "").toLowerCase()).not.toContain("collar");

    // Valve Mode 2 preserves existing rich AI prompt for matching asset_id / name instead of downgrading to a 1-line stub
    const state = createDemoWorkspaceState();
    state.assets = [
      {
        asset_id: "sparrow_main",
        name: "灰褐麻雀",
        type: "character",
        tier: "hero",
        status: "approved",
        prompt: "Rich detailed grey-brown handcrafted paper-cut sparrow with missing left wing feather.",
        prompt_zh: "精细手工纸雕灰褐麻雀，左翅缺一羽。",
        output_rel_path: "01_assets/sparrow_main.png",
      },
    ];
    state.unified_script = "## SC01 瓦缝\n@角色[sparrow_main|灰褐麻雀]站在屋檐上。";
    resetDownstreamFromUnifiedScript(state, "assets_and_clips");
    expect(state.assets[0].prompt).toContain("missing left wing feather");
    expect(state.assets[0].prompt_zh).toContain("左翅缺一羽");
  });
});
