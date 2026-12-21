import { describe, expect, it, vi } from "vitest";

import { buildScopedManifest, exportProjectZip } from "../exporter";
import { lintManifest } from "../linter";
import {
  createDemoWorkspaceState,
  expandUnitToFullScript,
  extractProjectAssets,
  generateAllProjectStoryboards,
  getClipsForUnit,
  getScenesForUnit,
  type DirectorAIConfig,
} from "../state";

const MOCK_BYOK: DirectorAIConfig = {
  enabled: true,
  baseUrl: "https://example.invalid/v1",
  apiKey: "test-key-not-real",
  model: "mock-v14-model",
};

function createTwoEpisodeState() {
  const state = createDemoWorkspaceState();
  state.scenes = [];
  state.clips = [];
  state.creative_brief = "唯一真相设定：两集连载古风悬疑短剧。";
  state.episode_units = [
    { unit_id: "EP01", title: "坠入熔光", summary: "第一集开场危机" },
    { unit_id: "EP02", title: "暗纹真相", summary: "第二集深入追查" },
  ];
  state.active_unit_id = "EP01";
  return state;
}

describe("v1.4 multi-episode middle-bar workspace, scoped extraction/storyboards & scoped export (TDD)", () => {
  it("keeps EP01 and EP02 scripts isolated without overwriting each other and filters cleanly by active_unit_id", async () => {
    const state = createTwoEpisodeState();

    // 1. Expand EP01 -> 3 scenes
    let ep1Calls = 0;
    const ep1LLM = vi.fn(async () => {
      ep1Calls += 1;
      if (ep1Calls === 1) {
        return JSON.stringify({
          beats: [
            { title: "EP01开场", beat_goal: "目标1", handoff_to_next: "接2" },
            { title: "EP01冲突", beat_goal: "目标2", handoff_to_next: "接3" },
            { title: "EP01尾钩", beat_goal: "目标3", handoff_to_next: "接EP02" },
          ],
        });
      }
      return JSON.stringify({ title: `EP01第${ep1Calls - 1}场`, script: `EP01 完整剧本正文 ${ep1Calls - 1}` });
    });

    await expandUnitToFullScript(state, "EP01", MOCK_BYOK, { callLLM: ep1LLM });
    expect(getScenesForUnit(state, "EP01").length).toBe(3);

    // 2. Switch to EP02 and expand -> 4 scenes
    let ep2Calls = 0;
    const ep2LLM = vi.fn(async () => {
      ep2Calls += 1;
      if (ep2Calls === 1) {
        return JSON.stringify({
          beats: [
            { title: "EP02开场", beat_goal: "目标1", handoff_to_next: "接2" },
            { title: "EP02潜入", beat_goal: "目标2", handoff_to_next: "接3" },
            { title: "EP02对峙", beat_goal: "目标3", handoff_to_next: "接4" },
            { title: "EP02反转", beat_goal: "目标4", handoff_to_next: "结束" },
          ],
        });
      }
      return JSON.stringify({ title: `EP02第${ep2Calls - 1}场`, script: `EP02 完整剧本正文 ${ep2Calls - 1}` });
    });

    await expandUnitToFullScript(state, "EP02", MOCK_BYOK, { callLLM: ep2LLM });

    // EP01's 3 scenes must remain completely intact!
    expect(state.scenes.length).toBe(7);
    const ep1Scenes = getScenesForUnit(state, "EP01");
    const ep2Scenes = getScenesForUnit(state, "EP02");
    expect(ep1Scenes.length).toBe(3);
    expect(ep2Scenes.length).toBe(4);
    expect(ep1Scenes.every((s) => s.unit_id === "EP01")).toBe(true);
    expect(ep2Scenes.every((s) => s.unit_id === "EP02")).toBe(true);
    // All 7 scene_ids must be globally unique
    expect(new Set(state.scenes.map((s) => s.scene_id)).size).toBe(7);
  });

  it("extractProjectAssets with scope='active_unit' feeds only active unit scenes and merges idempotently into shared assets", async () => {
    const state = createTwoEpisodeState();
    state.scenes = [
      { scene_id: "EP01_SC01", unit_id: "EP01", title: "EP01独有场", script: "EP01_SECRET_MARKER", locked: false, needs_update: false },
      { scene_id: "EP02_SC01", unit_id: "EP02", title: "EP02账房场", script: "EP02_LEDGER_MARKER", locked: false, needs_update: false },
    ];
    state.active_unit_id = "EP02";

    let capturedUserPrompt = "";
    const fakeLLM = vi.fn(async (_cfg: DirectorAIConfig, messages: Array<{ role: string; content: string }>) => {
      capturedUserPrompt = messages.find((m) => m.role === "user")?.content || "";
      return JSON.stringify({
        assets: [
          { asset_id: "prod_tea_can", name: "重复茶罐", type: "prop", tier: "hero", prompt: "SHOULD_NOT_OVERWRITE" },
          { asset_id: "prop_ep02_seal", name: "林家旧印", type: "prop", tier: "hero", prompt: "Carved jade seal on dark desk" },
        ],
      });
    });

    const originalTeaPrompt = state.assets.find((a) => a.asset_id === "prod_tea_can")!.prompt;
    const res = await extractProjectAssets(state, MOCK_BYOK, {
      scope: "active_unit",
      callLLM: fakeLLM,
    });

    // Only EP02's scene sent to LLM, NOT EP01's
    expect(capturedUserPrompt).toContain("EP02_LEDGER_MARKER");
    expect(capturedUserPrompt).not.toContain("EP01_SECRET_MARKER");
    // Existing asset preserved, new asset merged
    expect(state.assets.find((a) => a.asset_id === "prod_tea_can")!.prompt).toBe(originalTeaPrompt);
    expect(res.addedCount).toBe(1);
    expect(state.assets.some((a) => a.asset_id === "prop_ep02_seal")).toBe(true);
  });

  it("generateAllProjectStoryboards with scope='active_unit' isolates EP01 clips without touching EP02 clips, and buildScopedManifest passes lintManifest for both scopes", async () => {
    const state = createTwoEpisodeState();
    state.scenes = [
      { scene_id: "EP01_SC01", unit_id: "EP01", title: "EP01场1", script: "EP01剧本1", locked: false, needs_update: false },
      { scene_id: "EP02_SC01", unit_id: "EP02", title: "EP02场1", script: "EP02剧本1", locked: false, needs_update: false },
    ];
    // Pre-existing EP02 clip
    state.clips = [
      {
        clip_id: "EP02_SH010_C01",
        scene_id: "EP02_SC01",
        unit_id: "EP02",
        needs_update: false,
        track: "Ref2VA",
        chain_from_prev: false,
        width: 1152,
        height: 640,
        frames: 124,
        accel_preset: "pdd_8step",
        sampler: "euler",
        steps: 8,
        residual_forecast: false,
        ref_asset_ids: ["scene_tea_room"],
        voice_ref_asset_id: null,
        first_frame_rel_path: null,
        last_frame_rel_path: null,
        previz_rel_path: "03_previz/EP02_SH010_C01.mp4",
        final_rel_path: "04_final_shots/EP02_SH010_C01.mp4",
        prompt: "Existing EP02 clip",
      },
    ];
    state.active_unit_id = "EP01";

    const fakeLLM = vi.fn(async () =>
      JSON.stringify({
        clips: [
          {
            clip_id: "EP01_SH010_C01",
            track: "Ref2VA",
            width: 1152,
            height: 640,
            frames: 124,
            accel_preset: "pdd_8step",
            sampler: "euler",
            steps: 8,
            residual_forecast: false,
            ref_asset_ids: ["prod_tea_can"],
            prompt: "EP01 shot 1",
          },
          {
            clip_id: "EP01_SH010_C02",
            track: "Ref2VA",
            width: 1152,
            height: 640,
            frames: 73,
            accel_preset: "pdd_8step",
            sampler: "euler",
            steps: 8,
            residual_forecast: false,
            ref_asset_ids: ["prod_tea_can"],
            prompt: "EP01 shot 2",
          },
        ],
      }),
    );

    const res = await generateAllProjectStoryboards(state, MOCK_BYOK, {
      scope: "active_unit",
      mode: "all",
      callLLM: fakeLLM,
    });

    // Only EP01_SC01 processed; EP02's existing clip untouched!
    expect(fakeLLM).toHaveBeenCalledTimes(1);
    expect(res.processedScenes).toEqual(["EP01_SC01"]);
    expect(getClipsForUnit(state, "EP01").length).toBe(2);
    expect(getClipsForUnit(state, "EP02").length).toBe(1);
    expect(state.clips.length).toBe(3);

    // Scoped export: active_unit (EP01) -> only 2 clips, valid v1.1 manifest
    const ep1Manifest = buildScopedManifest(state, "active_unit");
    expect(ep1Manifest.clips.length).toBe(2);
    expect(ep1Manifest.clips.every((c) => c.clip_id.startsWith("EP01"))).toBe(true);
    expect(lintManifest(ep1Manifest).valid).toBe(true);
    expect(lintManifest(ep1Manifest).errors).toEqual([]);

    // Scoped export: all -> all 3 clips, valid v1.1 manifest + ZIP generation works
    const allManifest = buildScopedManifest(state, "all");
    expect(allManifest.clips.length).toBe(3);
    expect(lintManifest(allManifest).valid).toBe(true);
    expect(lintManifest(allManifest).errors).toEqual([]);
    expect(exportProjectZip(ep1Manifest).byteLength).toBeGreaterThan(100);
  });
});
