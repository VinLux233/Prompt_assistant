import { describe, it, expect, vi, afterEach } from "vitest";
import {
  IMAGE_ENGINE_SPECS,
  buildOfficialEditUserMessage,
  buildOfficialPromptUserMessage,
  composeStyleAnchorExecution,
  getOfficialEditSystemPrompt,
  getOfficialPromptSystemPrompt,
  sanitizeCompiledPromptForEngine,
} from "../modelPromptCompiler";
import {
  loadStyleAnchors,
  requestConceptTool,
  saveStyleAnchors,
} from "../conceptBridge";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("v2.7 Official per-model prompt compiler", () => {
  it("exposes official specs for flux2_dev, z_image_turbo, and minimax_h3", () => {
    const ids = IMAGE_ENGINE_SPECS.map((s) => s.id);
    expect(ids).toContain("flux2_dev");
    expect(ids).toContain("z_image_turbo");
    expect(ids).toContain("minimax_h3");
    const flux2 = IMAGE_ENGINE_SPECS.find((s) => s.id === "flux2_dev")!;
    expect(flux2.supportsRefs).toBe(true);
    expect(flux2.maxRefs).toBeGreaterThanOrEqual(4);
  });

  it("routes distinct official system prompts per engine", () => {
    const fluxSys = getOfficialPromptSystemPrompt("flux2_dev", { hasRefs: true });
    const zSys = getOfficialPromptSystemPrompt("z_image_turbo");
    const h3Sys = getOfficialPromptSystemPrompt("minimax_h3");

    expect(fluxSys).toMatch(/FLUX\.2|natural/i);
    expect(fluxSys).toMatch(/hex|color/i);
    expect(fluxSys).toMatch(/reference/i);

    expect(zSys).toMatch(/Z-Image-Turbo/i);
    expect(zSys).toMatch(/positive|boundary|negative/i);

    expect(h3Sys).toMatch(/MiniMax-H3/i);
    expect(fluxSys).not.toBe(zSys);
  });

  it("builds structured user messages incorporating Chinese brief and negative constraints", () => {
    const msg = buildOfficialPromptUserMessage("flux2_dev", {
      promptZh: "中式多层剪纸山峦日出，朱红 #C83E2B 飞檐与青绿远山",
      negativeZh: "水印，多余文字，塑料感",
      refCount: 2,
    });
    expect(msg).toContain("中式多层剪纸");
    expect(msg).toContain("#C83E2B");
    expect(msg).toContain("水印，多余文字，塑料感");
    expect(msg).toContain("2");
  });

  it("sanitizes markdown fences and legacy SDXL buzzwords for FLUX.2 and Z-Image-Turbo", () => {
    const raw =
      '```text\nmasterpiece, best quality, 8k, A wide cinematic shot of a vermilion paper-cut pavilion at dawn, ultra detailed.\n```';
    const cleaned = sanitizeCompiledPromptForEngine("flux2_dev", raw);
    expect(cleaned).not.toContain("```");
    expect(cleaned.toLowerCase()).not.toContain("masterpiece");
    expect(cleaned.toLowerCase()).not.toContain("best quality");
    expect(cleaned).toContain("vermilion paper-cut pavilion at dawn");
  });

  it("provides official Qwen-Image-Edit system prompt and user message builder", () => {
    const sys = getOfficialEditSystemPrompt();
    expect(sys).toMatch(/Qwen-Image-Edit/i);
    expect(sys).toContain("Keep everything else unchanged");
    expect(sys).toMatch(/double quotes/i);

    const userMsg = buildOfficialEditUserMessage("把左手武器换成金箔折扇，招牌文字改为“聚宝阁”");
    expect(userMsg).toContain("金箔折扇");
    expect(userMsg).toContain("聚宝阁");
  });

  it("calls POST /director_bridge/concept_tool via requestConceptTool", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        prompt_id: "pid-tool-1",
        tool: "qwen_edit",
        output_ids: ["concept_edit_1"],
        expected_output_rel_paths: ["01_assets/concept_edit_1.png"],
        seed: 77,
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const res = await requestConceptTool(
      {
        conceptRoot: "D:\\concepts",
        sourceRelPath: "01_assets/base_01.png",
        outputId: "concept_edit_1",
        tool: "qwen_edit",
        prompt: "Replace the sword with a gold-foil folding fan. Keep everything else unchanged.",
        promptZh: "把左手武器换成金箔折扇",
        seed: 77,
      },
      "http://127.0.0.1:8188",
    );

    expect(res.ok).toBe(true);
    expect(res.prompt_id).toBe("pid-tool-1");
    expect(res.expected_output_rel_paths).toEqual(["01_assets/concept_edit_1.png"]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe("http://127.0.0.1:8188/director_bridge/concept_tool");
    const body = JSON.parse(init.body);
    expect(body.concept_root).toBe("D:\\concepts");
    expect(body.source_rel_path).toBe("01_assets/base_01.png");
    expect(body.output_id).toBe("concept_edit_1");
    expect(body.tool).toBe("qwen_edit");
    expect(body.prompt).toContain("Keep everything else unchanged");
  });

  it("persists 2-slot style anchors per conceptRoot in storage", () => {
    const map = new Map<string, string>();
    const memStorage = {
      getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    };

    const empty = loadStyleAnchors("./root_a", memStorage);
    expect(empty.enabled).toBe(true);
    expect(empty.texture).toBeNull();
    expect(empty.color).toBeNull();
    expect(empty.targetMode).toBe("new_scene");

    saveStyleAnchors(
      "./root_a",
      {
        enabled: true,
        texture: { conceptId: "c1", relPath: "01_assets/c1.png" },
        color: { conceptId: "c2", relPath: "01_assets/c2.png" },
        targetMode: "character_turnaround",
      },
      memStorage,
    );

    const loadedA = loadStyleAnchors("./root_a", memStorage);
    expect(loadedA.texture?.relPath).toBe("01_assets/c1.png");
    expect(loadedA.color?.relPath).toBe("01_assets/c2.png");
    expect(loadedA.targetMode).toBe("character_turnaround");

    const loadedB = loadStyleAnchors("./root_b", memStorage);
    expect(loadedB.texture).toBeNull();
  });

  it("composes role-split multi-ref instructions for new_scene and character_turnaround without leaking composition", () => {
    const anchors = {
      enabled: true,
      texture: { conceptId: "tex_01", relPath: "01_assets/tex_01.png" },
      color: { conceptId: "col_02", relPath: "01_assets/col_02.png" },
      targetMode: "new_scene" as const,
    };

    // Unsupported engine passes through unchanged
    const passThru = composeStyleAnchorExecution({
      basePrompt: "A misty bamboo bridge",
      engine: "z_image_turbo",
      anchors,
      subjectRefRelPaths: [],
    });
    expect(passThru.anchorCount).toBe(0);
    expect(passThru.finalRefRelPaths).toEqual([]);
    expect(passThru.finalPrompt).toBe("A misty bamboo bridge");

    // New scene with 2 anchors discards anchor composition
    const sceneRes = composeStyleAnchorExecution({
      basePrompt: "An ancient wooden harbor under lantern light",
      engine: "flux2_dev",
      anchors,
      subjectRefRelPaths: [],
    });
    expect(sceneRes.anchorCount).toBe(2);
    expect(sceneRes.finalRefRelPaths).toEqual(["01_assets/tex_01.png", "01_assets/col_02.png"]);
    expect(sceneRes.finalPrompt).toContain("Image 1");
    expect(sceneRes.finalPrompt).toContain("Image 2");
    expect(sceneRes.finalPrompt).toMatch(/discard|ignore|do NOT copy/i);
    expect(sceneRes.finalPrompt).toContain("An ancient wooden harbor under lantern light");

    // Character turnaround with 2 anchors + 1 face ref locks style (1-2), identity (3), and neutral studio background
    const charRes = composeStyleAnchorExecution({
      basePrompt: "Young swordswoman in vermilion cloak",
      engine: "flux2_dev",
      anchors: { ...anchors, targetMode: "character_turnaround" },
      subjectRefRelPaths: ["01_assets/face_01.png", "01_assets/tex_01.png"], // duplicate should be deduped
    });
    expect(charRes.anchorCount).toBe(2);
    expect(charRes.finalRefRelPaths).toEqual([
      "01_assets/tex_01.png",
      "01_assets/col_02.png",
      "01_assets/face_01.png",
    ]);
    expect(charRes.finalPrompt).toContain("Image 1");
    expect(charRes.finalPrompt).toContain("Image 2");
    expect(charRes.finalPrompt).toContain("Image 3");
    expect(charRes.finalPrompt).toMatch(/turnaround|three-view|front, side, and back/i);
    expect(charRes.finalPrompt).toMatch(/neutral|plain|solid/i);
  });
});
