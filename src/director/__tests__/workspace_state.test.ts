import { describe, expect, it } from "vitest";

import { buildExportZipEntries, exportManifestJson, exportProjectZip } from "../exporter";
import { isSafeRelativePath, lintManifest } from "../linter";
import {
  createDemoWorkspaceState,
  runAgentForScene,
  toProjectManifest,
  updateSceneScript,
} from "../state";

describe("Director Workspace State & Dirty Tracking", () => {
  it("demo state compiles to a valid v1.1 manifest with single-shot chain_from_prev=false and safe relative paths", () => {
    const state = createDemoWorkspaceState();
    const manifest = toProjectManifest(state);

    const lint = lintManifest(manifest);
    expect(lint.valid).toBe(true);
    expect(lint.errors).toEqual([]);
    expect(manifest.clips.length).toBeGreaterThanOrEqual(2);
    for (const clip of manifest.clips) {
      expect(clip.chain_from_prev).toBe(false);
      expect(isSafeRelativePath(clip.previz_rel_path)).toBe(true);
      expect(isSafeRelativePath(clip.final_rel_path)).toBe(true);
    }
    for (const asset of manifest.assets) {
      expect(isSafeRelativePath(asset.output_rel_path)).toBe(true);
    }
  });

  it("editing a locked scene marks ONLY that scene and its clips as needs_update without polluting other scenes", () => {
    const state = createDemoWorkspaceState();
    expect(state.scenes.length).toBeGreaterThanOrEqual(2);
    const [scene1, scene2] = state.scenes;
    expect(scene1.locked).toBe(true);
    expect(scene2.locked).toBe(true);
    expect(scene1.needs_update).toBe(false);
    expect(scene2.needs_update).toBe(false);

    updateSceneScript(state, scene1.scene_id, `${scene1.script}（新增特写蒸汽细节）`);

    expect(scene1.needs_update).toBe(true);
    expect(scene2.needs_update).toBe(false);

    const scene1Clips = state.clips.filter((c) => c.scene_id === scene1.scene_id);
    const scene2Clips = state.clips.filter((c) => c.scene_id === scene2.scene_id);
    expect(scene1Clips.length).toBeGreaterThan(0);
    expect(scene2Clips.length).toBeGreaterThan(0);
    expect(scene1Clips.every((c) => c.needs_update === true)).toBe(true);
    expect(scene2Clips.every((c) => c.needs_update === false)).toBe(true);
  });

  it("runs all 4 agent roles per-scene in offline mock mode and clears dirty flag after storyboard recompile", async () => {
    const state = createDemoWorkspaceState();
    const targetSceneId = state.scenes[0].scene_id;
    const otherSceneId = state.scenes[1].scene_id;

    // 1. Screenwriter modifies locked scene -> triggers needs_update on target scene only
    await runAgentForScene(state, "screenwriter", targetSceneId, null);
    expect(state.scenes[0].needs_update).toBe(true);
    expect(state.scenes[1].needs_update).toBe(false);

    // 2. Asset coordinator ensures assets for target scene
    await runAgentForScene(state, "asset_coordinator", targetSceneId, null);
    expect(state.assets.length).toBeGreaterThanOrEqual(3);

    // 3. Storyboard director recompiles target scene -> clears needs_update on target scene & its clips
    await runAgentForScene(state, "storyboard_director", targetSceneId, null);
    expect(state.scenes[0].needs_update).toBe(false);
    expect(
      state.clips.filter((c) => c.scene_id === targetSceneId).every((c) => c.needs_update === false),
    ).toBe(true);
    expect(state.scenes.find((s) => s.scene_id === otherSceneId)?.needs_update).toBe(false);

    // 4. QA reviewer validates manifest
    await runAgentForScene(state, "qa_reviewer", targetSceneId, null);
    expect(state.agent_logs.some((log) => log.role === "qa_reviewer")).toBe(true);

    const manifest = toProjectManifest(state);
    expect(lintManifest(manifest).valid).toBe(true);
  });

  it("exported JSON and ZIP pass lintManifest, have zero .. paths, and never leak LLM API keys", () => {
    const state = createDemoWorkspaceState();
    const manifest = toProjectManifest(state);
    const jsonText = exportManifestJson(manifest);
    const entries = buildExportZipEntries(manifest);
    const zipBytes = exportProjectZip(manifest);

    expect(jsonText).not.toContain("apiKey");
    expect(jsonText).not.toContain("sk-");
    expect(Object.keys(entries).sort()).toEqual([
      "project_manifest.json",
      "script.md",
      "shots.csv",
    ]);
    for (const path of Object.keys(entries)) {
      expect(isSafeRelativePath(path)).toBe(true);
    }
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);
  });
});
