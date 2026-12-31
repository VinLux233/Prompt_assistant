import { describe, it, expect } from "vitest";
import {
  IMAGE_ENGINE_SPECS,
  buildOfficialPromptUserMessage,
  getOfficialPromptSystemPrompt,
  sanitizeCompiledPromptForEngine,
} from "../modelPromptCompiler";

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
});
