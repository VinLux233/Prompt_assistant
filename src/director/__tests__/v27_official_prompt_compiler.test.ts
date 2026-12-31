import { describe, it, expect, vi, afterEach } from "vitest";
import {
  IMAGE_ENGINE_SPECS,
  buildOfficialEditUserMessage,
  buildOfficialPromptUserMessage,
  getOfficialEditSystemPrompt,
  getOfficialPromptSystemPrompt,
  sanitizeCompiledPromptForEngine,
} from "../modelPromptCompiler";
import { requestConceptTool } from "../conceptBridge";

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
});
