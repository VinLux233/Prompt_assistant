import { describe, expect, it } from "vitest";

import {
  analyzeReferenceImageToPrompt,
  createDemoWorkspaceState,
  expandVisualStyleWithAI,
  rewriteAssetPromptWithAI,
  type DirectorAIConfig,
} from "../state";
import {
  applyVisualStyleToPrompt,
  createVisualStyleFromPreset,
  syncVisualStyleToAssets,
} from "../visualStyle";

const MOCK_BYOK: DirectorAIConfig = {
  enabled: true,
  baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
  apiKey: "test-key-value",
  model: "gemini-2.5-flash",
};

describe("v2.1 style sync to assets, AI expand/reimagine & reference image vision-to-prompt", () => {
  it("syncVisualStyleToAssets replaces old style prefixes on all visual assets and skips voice assets", () => {
    const state = createDemoWorkspaceState();
    const oldStyle = createVisualStyleFromPreset("paper_cut");
    const newStyle = createVisualStyleFromPreset("chinese_ink_wash");

    state.assets[0].prompt_zh = "【画风锁：多层剪纸风格】极简青瓷茶罐";
    state.assets[0].prompt = `[Visual Style: ${oldStyle.prompt_en}] Minimalist celadon tea canister`;

    const updatedCount = syncVisualStyleToAssets(state.assets, newStyle);
    expect(updatedCount).toBe(2); // 2 visual assets, voice_narrator skipped

    expect(state.assets[0].prompt_zh).toContain("【画风锁：传统水墨丹青风】");
    expect(state.assets[0].prompt_zh).not.toContain("多层剪纸风格");
    expect(state.assets[0].prompt).toContain("Traditional Chinese ink wash");
    expect(state.assets[0].prompt).not.toContain("Layered paper-cut");
    expect(state.assets[2].prompt).toBe("Calm warm Mandarin narrator voiceover");
  });

  it("rewriteAssetPromptWithAI supports expand and reimagine modes while locking global visual style & character 3-view", async () => {
    const state = createDemoWorkspaceState();
    state.visual_style = createVisualStyleFromPreset("paper_cut");
    state.assets[0].type = "character";
    state.assets[0].asset_id = "sparrow_main";
    state.assets[0].name = "灰褐麻雀";

    let capturedUserPrompt = "";
    const res = await rewriteAssetPromptWithAI(
      state,
      "sparrow_main",
      "reimagine",
      "加入敦煌金箔镂空与朱红尾羽层次",
      MOCK_BYOK,
      {
        callLLM: async (_cfg, messages) => {
          capturedUserPrompt = messages[1].content;
          return JSON.stringify({
            prompt_zh: "多层剪纸镂空金箔灰褐麻雀，朱红尾羽层次分明。",
            prompt: "Intricate layered paper-cut sparrow with gold-leaf filigree and vermilion tail feathers.",
          });
        },
      },
    );

    expect(res.ok).toBe(true);
    expect(capturedUserPrompt).toContain("换方向重写");
    expect(capturedUserPrompt).toContain("敦煌金箔镂空");
    expect(capturedUserPrompt).toContain("纯色棚拍铁律");
    expect(state.assets[0].prompt_zh).toContain("多层剪纸镂空金箔");
    expect(state.assets[0].prompt).toContain("THREE identical full-body standing figures");
    expect(state.assets[0].prompt).toContain("Layered paper-cut");

    // Verify prop also receives strict studio backdrop rule forbidding scenery/mountains/architecture
    state.assets[1].type = "prop";
    state.assets[1].asset_id = "prop_golden_dust";
    state.assets[1].name = "金箔光尘";
    let propPrompt = "";
    const propRes = await rewriteAssetPromptWithAI(
      state,
      "prop_golden_dust",
      "expand",
      "",
      MOCK_BYOK,
      {
        callLLM: async (_cfg, messages) => {
          propPrompt = messages[1].content;
          return JSON.stringify({
            prompt_zh: "纯黑无缝影棚背景，一粒多层剪纸金箔光尘悬浮正中。",
            prompt: "Isolated studio macro shot on a pure solid seamless black studio backdrop, a floating multi-layered paper-cut gold-leaf spark.",
          });
        },
      },
    );
    expect(propRes.ok).toBe(true);
    expect(propPrompt).toContain("纯色棚拍铁律");
    expect(propPrompt).toContain("严禁在背景中描写任何");
  });

  it("analyzeReferenceImageToPrompt parses vision JSON for style and asset modes and reports friendly error on unsupported model", async () => {
    const okRes = await analyzeReferenceImageToPrompt(
      "data:image/jpeg;base64,AAAA",
      "style",
      { projectTitle: "剪纸世界" },
      MOCK_BYOK,
      {
        callVisionLLM: async () =>
          JSON.stringify({
            prompt_zh: "中式青绿山水叠加多层立体剪纸工艺，暖金逆光与宣纸肌理。",
            prompt_en:
              "Chinese blue-green landscape fused with multi-layered 3D paper-cut diorama, warm golden rim light, handmade xuan paper fibers.",
          }),
      },
    );

    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.prompt_zh).toContain("青绿山水");
      expect(okRes.prompt_en).toContain("paper-cut diorama");
    }

    const failRes = await analyzeReferenceImageToPrompt(
      "data:image/jpeg;base64,AAAA",
      "style",
      { projectTitle: "剪纸世界" },
      { ...MOCK_BYOK, model: "deepseek-chat" },
      {
        callVisionLLM: async () => {
          throw new Error("Request failed with status code 400");
        },
      },
    );
    expect(failRes.ok).toBe(false);
    if (!failRes.ok) {
      expect(failRes.error).toMatch(/视觉|多模态|Gemini|Qwen-VL/i);
    }
  });

  it("expandVisualStyleWithAI expands brief Chinese style description into rich bilingual style lock", async () => {
    const state = createDemoWorkspaceState();
    state.visual_style = {
      enabled: true,
      preset_id: "custom",
      name_zh: "剪纸风格",
      prompt_zh: "剪纸风格加三维空间世界，金碧辉煌与青绿山水，经典朱红。",
      prompt_en: "",
    };

    const res = await expandVisualStyleWithAI(state, MOCK_BYOK, {
      callLLM: async () =>
        JSON.stringify({
          prompt_zh:
            "中式三维多层立体纸雕世界，手工宣纸与烫金浮雕肌理，青绿山水叠翠与经典朱红点缀，暖金丁达尔逆光营造微型影盒景深。",
          prompt_en:
            "Chinese 3D multi-layered paper-cut shadow box diorama, handcrafted xuan paper fibers with gold-leaf embossing, mineral blue-green landscape and classic vermilion accents, warm golden rim lighting with tactile miniature depth of field.",
        }),
    });

    expect(res.ok).toBe(true);
    expect(state.visual_style.prompt_zh).toContain("多层立体纸雕");
    expect(state.visual_style.prompt_en).toContain("paper-cut shadow box");
  });

  it("applyVisualStyleToPrompt isolates character/prop studio backgrounds from landscape words in visual_style while keeping full style on scenes", () => {
    const landscapeStyle = {
      enabled: true,
      preset_id: "custom" as const,
      name_zh: "青绿剪纸",
      prompt_zh: "中式多层剪纸风格，青绿山水与朱红宫殿，手工宣纸肌理与金箔浮雕。",
      prompt_en:
        "Chinese multi-layered paper-cut style, mineral blue-green landscape and layered mountains with vermilion palace architecture, handcrafted xuan paper fibers and gold-leaf embossing.",
    };

    const charPrompt =
      "Character turnaround reference sheet, THREE identical full-body standing figures on a plain solid neutral light-gray studio background, vermilion phoenix.";
    const styledChar = applyVisualStyleToPrompt(charPrompt, landscapeStyle, "character");

    // Pure-background character anchor must stay at the very start (highest model attention)
    expect(styledChar.startsWith("Character turnaround reference sheet")).toBe(true);
    // Landscape/architecture words must be stripped from character style injection
    expect(styledChar.toLowerCase()).not.toContain("landscape");
    expect(styledChar.toLowerCase()).not.toContain("mountains");
    expect(styledChar.toLowerCase()).not.toContain("palace");
    expect(styledChar.toLowerCase()).not.toContain("architecture");
    // Craft & material words must be preserved
    expect(styledChar.toLowerCase()).toContain("paper-cut");
    expect(styledChar.toLowerCase()).toContain("gold-leaf");
    expect(styledChar).toContain("STRICT BACKGROUND OVERRIDE");

    // Scenes must still receive full landscape/environment visual style
    const scenePrompt = "Wide establishing vista of misty eaves.";
    const styledScene = applyVisualStyleToPrompt(scenePrompt, landscapeStyle, "scene");
    expect(styledScene).toContain("[Visual Style:");
    expect(styledScene.toLowerCase()).toContain("landscape");
    expect(styledScene.toLowerCase()).toContain("mountains");

    // syncVisualStyleToAssets must be idempotent for characters (no duplicated suffix)
    const state = createDemoWorkspaceState();
    state.assets[0].type = "character";
    state.assets[0].prompt = charPrompt;
    syncVisualStyleToAssets(state.assets, landscapeStyle);
    const once = state.assets[0].prompt;
    syncVisualStyleToAssets(state.assets, landscapeStyle);
    expect(state.assets[0].prompt).toBe(once);
  });
});
