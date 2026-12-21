import { describe, expect, it, vi } from "vitest";

import {
  DIRECTOR_AGENT_PROMPTS,
  buildProjectAssetUserPrompt,
  normalizeClipsFromAgent,
} from "../agentParser";
import { lintManifest } from "../linter";
import {
  applyCommittedRefineToState,
  cancelRefineSession,
  commitRefineBackToDirector,
  consumeCommittedRefine,
  getActiveRefineSession,
  startRefineFromDirector,
} from "../promptBridge";
import { GENRE_PRESETS, type GenrePreset } from "../schema";
import { SKILL_STAGES, composeDirectorSystemPrompt, type SkillStage } from "../skills";
import {
  addEpisodeUnit,
  createDemoWorkspaceState,
  generateAllProjectStoryboards,
  removeEpisodeUnit,
  toProjectManifest,
  type DirectorAIConfig,
} from "../state";
import {
  loadProjectSnapshot,
  saveProjectSnapshot,
  type StorageLike,
} from "../storage";

const MOCK_BYOK: DirectorAIConfig = {
  enabled: true,
  baseUrl: "https://example.invalid/v1",
  apiKey: "test-key-not-real",
  model: "mock-v13-model",
};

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

describe("Director v1.3 craft: asset framing, cross-scene continuity, episode units & bidirectional bridge (TDD)", () => {
  it("enforces full-body turnaround for characters, hero detail sheets, wide vistas for scenes, and keeps skill prompt <= 2200 chars", () => {
    const visualPrompt = composeDirectorSystemPrompt({
      genre: "film",
      stage: "visual_craft",
    });
    expect(visualPrompt).toMatch(/全身三视图|turnaround/i);
    expect(visualPrompt).toMatch(/定妆|detail/i);
    expect(visualPrompt).toMatch(/广角|wide|establishing/i);

    expect(DIRECTOR_AGENT_PROMPTS.project_asset_coordinator).toMatch(/全身三视图|turnaround/i);
    expect(DIRECTOR_AGENT_PROMPTS.project_asset_coordinator).toMatch(/_detail/);
    expect(DIRECTOR_AGENT_PROMPTS.project_asset_coordinator).toMatch(/广角|establishing|vista/i);

    const userPrompt = buildProjectAssetUserPrompt({
      title: "山海古刹",
      genre_preset: "film",
      hardware_tier: "flagship_24g",
      creative_brief: "宏大悬崖古刹史诗",
      scenes: [{ scene_id: "SC01", title: "云海古刹", script: "女主立于悬崖石阶远眺云海古刹。" }],
      existingAssetIds: [],
    });
    expect(userPrompt).toMatch(/全身三视图|turnaround/i);

    for (const genre of GENRE_PRESETS as readonly GenrePreset[]) {
      for (const stage of SKILL_STAGES as readonly SkillStage[]) {
        const composed = composeDirectorSystemPrompt({ genre, stage });
        expect(composed.length).toBeLessThanOrEqual(2200);
      }
    }
  });

  it("injects prev_clip_tail continuity into scene N>=2 and supports target_duration_sec with breathing-rhythm frames (73..243)", async () => {
    const state = createDemoWorkspaceState();
    state.target_duration_sec = 120;
    state.clips = [];
    const seenUserPrompts: string[] = [];

    const fakeCallLLM = vi.fn(async (_cfg: DirectorAIConfig, messages: Array<{ role: string; content: string }>) => {
      const userMsg = messages.find((m) => m.role === "user")?.content || "";
      seenUserPrompts.push(userMsg);
      if (userMsg.includes("SC01")) {
        return JSON.stringify({
          clips: [
            {
              clip_id: "SH010_C01",
              track: "Ref2VA",
              width: 1152,
              height: 640,
              frames: 175,
              accel_preset: "pdd_8step",
              sampler: "euler",
              steps: 8,
              residual_forecast: false,
              ref_asset_ids: ["scene_tea_room"],
              prompt: "Ultra-wide slow establishing dolly over sunlit tea room, ending on celadon canister silhouette",
            },
          ],
        });
      }
      return JSON.stringify({
        clips: [
          {
            clip_id: "SH020_C01",
            track: "Ref2VA",
            width: 1152,
            height: 640,
            frames: 124,
            accel_preset: "pdd_8step",
            sampler: "euler",
            steps: 8,
            residual_forecast: false,
            ref_asset_ids: ["prod_tea_can"],
            prompt: "Medium push-in continuing from celadon silhouette, warm steam rising",
          },
          {
            clip_id: "SH020_C02",
            track: "Ref2VA",
            width: 1152,
            height: 640,
            frames: 73,
            accel_preset: "pdd_8step",
            sampler: "euler",
            steps: 8,
            residual_forecast: false,
            ref_asset_ids: ["prod_tea_can"],
            prompt: "Crisp fast cut close-up of tea lid lifting with aromatic steam burst",
          },
        ],
      });
    });

    const res = await generateAllProjectStoryboards(state, MOCK_BYOK, {
      mode: "all",
      callLLM: fakeCallLLM,
    });
    expect(res.processedScenes).toEqual(["SC01", "SC02"]);
    expect(seenUserPrompts.length).toBe(2);
    // Scene 1 carries target_duration_sec
    expect(seenUserPrompts[0]).toContain("120");
    // Scene 2 MUST receive prev_clip_tail from SC01's last clip SH010_C01
    expect(seenUserPrompts[1]).toContain("SH010_C01");
    expect(seenUserPrompts[1]).toContain("ending on celadon canister silhouette");

    // Verify breathing-rhythm frame mix (175 / 124 / 73) and max 243 cap
    expect(state.clips.map((c) => c.frames)).toEqual([175, 124, 73]);
    const capped = normalizeClipsFromAgent(
      [{ clip_id: "SH999_C01", track: "Ref2VA", width: 1152, height: 640, frames: 320, prompt: "Too long" }],
      "flagship_24g",
    );
    expect(capped.clips[0].frames).toBeLessThanOrEqual(243);
    expect((capped.clips[0].frames - 5) % 17).toBe(0);

    const lint = lintManifest(toProjectManifest(state));
    expect(lint.valid).toBe(true);
    expect(lint.errors).toEqual([]);
  });

  it("manages episode_units, active_unit_id, and target_duration_sec with storage persistence and valid v1.1 export", () => {
    const store = createMemoryStorage();
    const state = createDemoWorkspaceState();
    expect(state.target_duration_sec).toBe(90);
    expect(Array.isArray(state.episode_units)).toBe(true);

    const ep1 = addEpisodeUnit(state, { title: "第一集：雨夜来客", summary: "女主携古茶罐现身茶馆。" });
    const ep2 = addEpisodeUnit(state, { title: "第二集：暗纹真相", summary: "沸水冲茶现出密文。" });
    state.active_unit_id = ep2.unit_id;
    state.target_duration_sec = 150;

    saveProjectSnapshot(state, store);
    const loaded = loadProjectSnapshot(state.project_id, store)!;
    expect(loaded.target_duration_sec).toBe(150);
    expect(loaded.episode_units.length).toBe(2);
    expect(loaded.active_unit_id).toBe(ep2.unit_id);

    removeEpisodeUnit(loaded, ep1.unit_id);
    expect(loaded.episode_units.length).toBe(1);

    const manifest = toProjectManifest(loaded);
    expect(lintManifest(manifest).valid).toBe(true);
    expect((manifest as Record<string, unknown>).episode_units).toBeUndefined();
  });

  it("supports bidirectional refinement bridge from Director to CascadeAssistant and commits back to exact asset/clip", () => {
    cancelRefineSession();
    const state = createDemoWorkspaceState();

    // 1. Start refine on an asset
    const session = startRefineFromDirector({
      targetType: "asset",
      targetId: "prod_tea_can",
      label: "青瓷茶罐",
      promptText: "old asset prompt",
    });
    expect(getActiveRefineSession()?.targetId).toBe("prod_tea_can");
    expect(session.promptText).toBe("old asset prompt");

    // 2. Commit refined prompt back from CascadeAssistant
    const committed = commitRefineBackToDirector("refined celadon canister, studio macro rim light");
    expect(committed).not.toBeNull();
    expect(getActiveRefineSession()).toBeNull();

    // 3. Consume and apply to exact asset in state
    const payload = consumeCommittedRefine();
    expect(payload).not.toBeNull();
    const applied = applyCommittedRefineToState(state, payload!);
    expect(applied).toBe(true);
    expect(state.assets.find((a) => a.asset_id === "prod_tea_can")?.prompt).toBe(
      "refined celadon canister, studio macro rim light",
    );
    expect(consumeCommittedRefine()).toBeNull();

    // 4. Also works for clip target
    startRefineFromDirector({
      targetType: "clip",
      targetId: "SH020_C01",
      label: "SH020_C01",
      promptText: "old clip prompt",
    });
    commitRefineBackToDirector("refined cinematic tracking shot across sunlit tea room");
    const clipPayload = consumeCommittedRefine()!;
    expect(applyCommittedRefineToState(state, clipPayload)).toBe(true);
    expect(state.clips.find((c) => c.clip_id === "SH020_C01")?.prompt).toBe(
      "refined cinematic tracking shot across sunlit tea room",
    );
  });
});
