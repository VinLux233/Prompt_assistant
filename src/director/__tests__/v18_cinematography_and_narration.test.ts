import { describe, expect, it } from "vitest";

import { applyNarrationToH3Prompt } from "../agentParser";
import { buildScopedManifest } from "../exporter";
import { lintManifest } from "../linter";
import { composeDirectorSystemPrompt } from "../skills";
import { createDemoWorkspaceState } from "../state";

describe("v1.8 cinematography motion skill & Mandarin narration_zh injection", () => {
  it("visual_craft skill enforces dynamic camera movement, temporal motion arc, continuity, and stays <= 2200 chars", () => {
    const sys = composeDirectorSystemPrompt({
      genre: "short_drama",
      stage: "visual_craft",
    });

    expect(sys.length).toBeLessThanOrEqual(2200);
    expect(sys).toMatch(/推拉摇移|dolly|tracking|whip pan/i);
    expect(sys).toMatch(/起幅|落幅|三段/);
    expect(sys).toContain("narration_zh");
  });

  it("applyNarrationToH3Prompt injects Mandarin Chinese speech when narration_zh is set and suppresses random English when empty", () => {
    const h3Prompt =
      "integrated_multimodal_description:\n[Shot 1] Fast dolly-in on the cockpit window.\n\noverall_soundscape:\nAlarm beeps and hull groans.\n\nnon_diegetic_music:\nLow tense drone.";

    const withNarration = applyNarrationToH3Prompt(h3Prompt, "地底三千米，已经七十年没见过太阳。");
    expect(withNarration).toContain('Mandarin Chinese');
    expect(withNarration).toContain("地底三千米，已经七十年没见过太阳。");
    // Idempotent
    expect(applyNarrationToH3Prompt(withNarration, "地底三千米，已经七十年没见过太阳。")).toBe(withNarration);

    const silent = applyNarrationToH3Prompt(h3Prompt, "");
    expect(silent).toContain("No spoken dialogue");
    expect(applyNarrationToH3Prompt(silent, "")).toBe(silent);
  });

  it("preserves narration_zh in clip manifest export with 0 lint errors", () => {
    const state = createDemoWorkspaceState();
    state.clips[0].narration_zh = "清晨的第一缕光落在青瓷茶罐上。";

    const manifest = buildScopedManifest(state, "all");
    expect(manifest.clips[0].prompt).toContain("清晨的第一缕光落在青瓷茶罐上。");
    const lint = lintManifest(manifest);
    expect(lint.valid).toBe(true);
    expect(lint.errors).toEqual([]);
  });
});
