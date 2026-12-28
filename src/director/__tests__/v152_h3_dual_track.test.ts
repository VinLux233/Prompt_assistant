import { describe, expect, it } from "vitest";

import {
  buildAgentSystemPrompt,
  buildZhToEnCompilerUserPrompt,
} from "../agentParser";
import { buildScopedManifest, exportManifestJson } from "../exporter";
import { lintManifest } from "../linter";
import { createDemoWorkspaceState } from "../state";

describe("Phase 2: Frontend H3 dual-track prompts, bilingual/zh_only export & linter (TDD)", () => {
  it("separates asset image paragraph strategy from MiniMax H3 3-section IR shot strategy", () => {
    const assetSys = buildAgentSystemPrompt("project_asset_coordinator", "film");
    const shotSys = buildAgentSystemPrompt("storyboard_director", "film");

    expect(assetSys).not.toContain("integrated_multimodal_description:");
    expect(shotSys).toContain("integrated_multimodal_description:");
    expect(shotSys).toContain("overall_soundscape:");
    expect(shotSys).toContain("non_diegetic_music:");
    expect(shotSys).toContain("[Shot");
    expect(shotSys).toContain("(S1)");

    const livingSpec = {
      title: "青瓷茶罐",
      genre_preset: "commercial_tvc" as const,
      hardware_tier: "flagship_24g" as const,
      creative_brief: "东方禅意胶片质感",
    };

    const assetCompiler = buildZhToEnCompilerUserPrompt({
      itemType: "asset",
      assetType: "prop",
      name: "青瓷茶罐",
      promptZh: "深色青石台上的极简青瓷茶罐",
      livingSpec,
    });
    const shotCompiler = buildZhToEnCompilerUserPrompt({
      itemType: "clip",
      name: "SH010_C01",
      promptZh: '茶室晨光，林岚说“今天茶汤有点凉”',
      livingSpec,
    });

    expect(assetCompiler).not.toContain("integrated_multimodal_description:");
    expect(shotCompiler).toContain("integrated_multimodal_description:");
    expect(shotCompiler).toContain("overall_soundscape:");
    expect(shotCompiler).toContain("non_diegetic_music:");
  });

  it("supports switching exportMode between bilingual and zh_only while stripping prompt_zh_dirty", () => {
    const state = createDemoWorkspaceState();
    state.assets[0].prompt_zh = "青瓷茶罐中文描述";
    state.assets[0].prompt_zh_dirty = true;
    state.assets[1].prompt_zh = "极简茶室中文描述";
    state.clips[0].prompt_zh = "第一镜中文分镜描述";
    state.clips[0].prompt_zh_dirty = true;
    state.clips[1].prompt_zh = "第二镜中文分镜描述";
    state.clips[1].prompt = [
      "integrated_multimodal_description: [Shot 1] (S1) prod_tea_can sits in scene_tea_room.",
      "overall_soundscape: Gentle tea pouring and quiet morning breeze.",
      "non_diegetic_music: Minimalist guqin ambient pad.",
    ].join("\n");

    const bilingual = buildScopedManifest(state, "all", "bilingual");
    expect(bilingual.export_mode).toBe("bilingual");
    expect(bilingual.assets[0].prompt_zh).toBe("青瓷茶罐中文描述");
    expect(bilingual.assets[0].prompt).toBeTruthy();
    expect("prompt_zh_dirty" in bilingual.assets[0]).toBe(false);
    expect(bilingual.clips[1].prompt).toContain("integrated_multimodal_description:");
    expect(bilingual.clips[1].prompt_zh).toBe("第二镜中文分镜描述");
    expect("prompt_zh_dirty" in bilingual.clips[0]).toBe(false);

    const zhOnly = buildScopedManifest(state, "all", "zh_only");
    expect(zhOnly.export_mode).toBe("zh_only");
    expect(zhOnly.recommended_comfy_pipeline).toBe("qwen3_direct_or_translate_via_llm");
    expect(zhOnly.assets[0].prompt_zh).toBe("青瓷茶罐中文描述");
    expect(zhOnly.assets[0].prompt).toBe("");
    expect(zhOnly.clips[0].prompt_zh).toBe("第一镜中文分镜描述");
    expect(zhOnly.clips[0].prompt).toBe("");
    expect("prompt_zh_dirty" in zhOnly.clips[0]).toBe(false);

    // Both modes must serialize cleanly via exportManifestJson with 0 linter errors
    expect(() => exportManifestJson(bilingual)).not.toThrow();
    expect(() => exportManifestJson(zhOnly)).not.toThrow();
  });

  it("linter checks partial/broken H3 IR, secret leaks, and enforces math/path rules in zh_only mode", () => {
    const state = createDemoWorkspaceState();
    state.assets[0].prompt_zh = "青瓷茶罐中文描述";
    state.clips[0].prompt_zh = "第一镜中文描述";
    state.clips[1].prompt_zh = "第二镜中文描述";

    // 1. Broken/partial H3 IR (has integrated_multimodal_description but missing other 2 sections) -> error
    const brokenH3 = buildScopedManifest(state, "all", "bilingual");
    brokenH3.clips[1].prompt = "integrated_multimodal_description: [Shot 1] only one section.";
    const brokenLint = lintManifest(brokenH3);
    expect(brokenLint.valid).toBe(false);
    expect(brokenLint.errors.some((e) => e.code === "INCOMPLETE_H3_IR_SECTIONS")).toBe(true);

    // 2. Secret leak inside prompt -> error
    const leaked = buildScopedManifest(state, "all", "bilingual");
    const fakeSecret = "sk-" + "LEAKEDKEY" + "1234567890abcd";
    leaked.clips[0].prompt = `Cinematic shot with ${fakeSecret}`;
    const leakLint = lintManifest(leaked);
    expect(leakLint.valid).toBe(false);
    expect(leakLint.errors.some((e) => e.code === "SECRET_LEAK_DETECTED")).toBe(true);

    // 3. zh_only mode allows empty prompt="" when prompt_zh exists, but still blocks invalid width/frames/refs/pdd
    const zhOnly = buildScopedManifest(state, "all", "zh_only");
    expect(lintManifest(zhOnly).errors).toEqual([]);

    zhOnly.clips[0].width = 1000; // not multiple of 32
    zhOnly.clips[0].frames = 100; // not 17k+5
    zhOnly.clips[0].sampler = "dpmpp_2m"; // violates pdd_8step euler
    const badZhLint = lintManifest(zhOnly);
    expect(badZhLint.valid).toBe(false);
    expect(badZhLint.errors.some((e) => e.code === "INVALID_DIMENSION")).toBe(true);
    expect(badZhLint.errors.some((e) => e.code === "INVALID_FRAMES")).toBe(true);
    expect(badZhLint.errors.some((e) => e.code === "PDD_REQUIRES_EULER")).toBe(true);
  });
});
