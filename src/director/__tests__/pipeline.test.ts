import { describe, expect, it, vi } from "vitest";

import { lintManifest } from "../linter";
import {
  extractAllProjectAssets,
  generateAllProjectStoryboards,
  toProjectManifest,
  type DirectorAIConfig,
  type DirectorWorkspaceState,
} from "../state";

const MOCK_BYOK_CONFIG: DirectorAIConfig = {
  enabled: true,
  baseUrl: "https://example.invalid/v1",
  apiKey: "test-key-not-real",
  model: "mock-director-model",
};

function createSixSceneShortDramaState(): DirectorWorkspaceState {
  return {
    project_id: "midnight_teahouse_ep01",
    title: "午夜茶馆反转短剧",
    genre_preset: "short_drama",
    hardware_tier: "entry_8g",
    creative_brief: "9:16 竖屏悬疑反转短剧：雨夜茶馆内，女主揭穿假茶商阴谋。",
    target_duration_sec: 90,
    episode_units: [],
    active_unit_id: null,
    scenes: [
      { scene_id: "SC01", title: "场次 1：雨夜推门", script: "暴雨倾盆，林晚推开木门走进茶馆，手里攥着一枚裂纹玉佩。", locked: false, needs_update: false },
      { scene_id: "SC02", title: "场次 2：茶商挑衅", script: "周老板轻蔑地将假青瓷茶罐推到桌中央，冷笑质疑林晚身份。", locked: false, needs_update: false },
      { scene_id: "SC03", title: "场次 3：沸水验真", script: "林晚提起铜壶冲入滚水，茶罐釉面瞬间浮现隐藏暗纹。", locked: false, needs_update: false },
      { scene_id: "SC04", title: "场次 4：账本曝光", script: "林晚甩出泛黄账本，周老板脸色大变欲伸手抢夺。", locked: false, needs_update: false },
      { scene_id: "SC05", title: "场次 5：门外脚步", script: "茶馆门铃骤响，黑衣保镖拦在门口，镜头急速推近林晚冷峻眼神。", locked: false, needs_update: false },
      { scene_id: "SC06", title: "场次 6：尾钩反转", script: "林晚按下桌下暗铃，窗外警灯红蓝光扫过雨幕，周老板僵在原地。", locked: false, needs_update: false },
    ],
    assets: [
      {
        asset_id: "char_linwan",
        name: "林晚（用户手工精修）",
        type: "character",
        tier: "hero",
        status: "approved",
        prompt: "USER_CUSTOM_EDITED_PROMPT_DO_NOT_OVERWRITE",
        output_rel_path: "01_assets/char_linwan.png",
        candidate_prefix: "01_assets/_candidates/char_linwan",
      },
      {
        asset_id: "voice_narrator",
        name: "悬疑旁白",
        type: "voice",
        tier: "hero",
        status: "pending",
        prompt: "Tense low-pitched Mandarin voiceover",
        output_rel_path: "01_assets/voice_narrator.wav",
      },
    ],
    clips: [],
    agent_logs: [],
    coCreationMessages: [],
    lastAgentUndo: null,
    lastAgentError: null,
  };
}

describe("Full-script asset extraction & batch storyboard pipeline (TDD)", () => {
  it("extractAllProjectAssets sends all 6 scenes to LLM, merges multi-assets idempotently without overwriting manual edits", async () => {
    const state = createSixSceneShortDramaState();
    const capturedMessages: Array<Array<{ role: string; content: string }>> = [];

    const fakeCallLLM = vi.fn(async (_cfg: DirectorAIConfig, messages: Array<{ role: string; content: string }>) => {
      capturedMessages.push(messages);
      return JSON.stringify({
        assets: [
          {
            asset_id: "char_linwan",
            name: "林晚（模型重复返回）",
            type: "character",
            tier: "hero",
            prompt: "MODEL_SHOULD_NOT_OVERWRITE_THIS",
          },
          {
            asset_id: "char_boss_zhou",
            name: "周老板",
            type: "character",
            tier: "hero",
            prompt: "Middle-aged shrewd tea merchant in dark silk tang suit, moody warm tungsten rim light",
          },
          {
            asset_id: "scene_rainy_teahouse",
            name: "雨夜茶馆内景",
            type: "scene",
            tier: "hero",
            prompt: "Traditional wooden Jiangnan teahouse at midnight, rain streaming down lattice windows, cinematic teal and amber lighting",
          },
          {
            asset_id: "prop_fake_tea_can",
            name: "暗纹青瓷茶罐",
            type: "prop",
            tier: "hero",
            prompt: "Celadon ceramic tea canister with faint glowing hidden watermark under steam, macro studio lighting",
          },
          {
            asset_id: "prop_old_ledger",
            name: "泛黄账本",
            type: "prop",
            tier: "transient",
            prompt: "Weathered yellowed paper ledger with ink stamps on dark wood table, dramatic side lighting",
          },
        ],
      });
    });

    const result = await extractAllProjectAssets(state, MOCK_BYOK_CONFIG, { callLLM: fakeCallLLM });
    expect(fakeCallLLM).toHaveBeenCalledTimes(1);

    // User prompt MUST include all 6 scenes (SC01..SC06) titles & scripts
    const userMsg = capturedMessages[0].find((m) => m.role === "user")?.content || "";
    for (const sc of state.scenes) {
      expect(userMsg).toContain(sc.scene_id);
      expect(userMsg).toContain(sc.title);
      expect(userMsg).toContain(sc.script);
    }

    // Existing manual asset char_linwan must NOT be overwritten
    const linwan = state.assets.find((a) => a.asset_id === "char_linwan")!;
    expect(linwan.prompt).toBe("USER_CUSTOM_EDITED_PROMPT_DO_NOT_OVERWRITE");

    // 4 new assets added with valid relative paths
    expect(result.addedCount).toBe(4);
    expect(result.skippedExistingCount).toBe(1);
    expect(state.assets.length).toBe(6); // 2 existing + 4 new
    const boss = state.assets.find((a) => a.asset_id === "char_boss_zhou")!;
    expect(boss.output_rel_path).toBe("01_assets/char_boss_zhou.png");
    expect(boss.candidate_prefix).toBe("01_assets/_candidates/char_boss_zhou");
  });

  it("generateAllProjectStoryboards processes all 6 scenes serially, cleans hallucinated/voice refs, obeys entry_8g limits, and passes lintManifest", async () => {
    const state = createSixSceneShortDramaState();
    // Populate 4 visual assets + 1 voice asset
    state.assets.push(
      {
        asset_id: "char_boss_zhou",
        name: "周老板",
        type: "character",
        tier: "hero",
        status: "pending",
        prompt: "Shrewd tea merchant",
        output_rel_path: "01_assets/char_boss_zhou.png",
        candidate_prefix: "01_assets/_candidates/char_boss_zhou",
      },
      {
        asset_id: "scene_rainy_teahouse",
        name: "雨夜茶馆",
        type: "scene",
        tier: "hero",
        status: "pending",
        prompt: "Rainy teahouse",
        output_rel_path: "01_assets/scene_rainy_teahouse.png",
        candidate_prefix: "01_assets/_candidates/scene_rainy_teahouse",
      },
      {
        asset_id: "prop_fake_tea_can",
        name: "青瓷茶罐",
        type: "prop",
        tier: "hero",
        status: "pending",
        prompt: "Celadon tea canister",
        output_rel_path: "01_assets/prop_fake_tea_can.png",
        candidate_prefix: "01_assets/_candidates/prop_fake_tea_can",
      },
      {
        asset_id: "prop_old_ledger",
        name: "泛黄账本",
        type: "prop",
        tier: "transient",
        status: "pending",
        prompt: "Yellowed ledger",
        output_rel_path: "01_assets/prop_old_ledger.png",
        candidate_prefix: "01_assets/_candidates/prop_old_ledger",
      },
    );

    const progressEvents: Array<{ current: number; total: number; sceneId: string }> = [];
    const seenPrompts: string[] = [];

    const fakeCallLLM = vi.fn(async (_cfg: DirectorAIConfig, messages: Array<{ role: string; content: string }>) => {
      const userContent = messages.find((m) => m.role === "user")?.content || "";
      seenPrompts.push(userContent);
      const match = userContent.match(/SC0(\d)/);
      const num = match ? match[1] : "1";
      return JSON.stringify({
        clips: [
          {
            clip_id: `SH0${num}0_C01`,
            track: "Ref2VA",
            width: 512,
            height: 896,
            frames: 73,
            accel_preset: "pdd_8step",
            sampler: "euler",
            steps: 8,
            residual_forecast: false,
            // Include hallucinated ID, voice ID, and 4 real visual IDs (entry_8g limit is 3!)
            ref_asset_ids: [
              "char_linwan",
              "hallucinated_ghost_id",
              "voice_narrator",
              "char_boss_zhou",
              "scene_rainy_teahouse",
              "prop_fake_tea_can",
            ],
            prompt: `Vertical shot 1 for SC0${num}, tense cinematic push-in`,
          },
          {
            clip_id: `SH0${num}0_C02`,
            track: "FL2VA",
            width: 510, // non-32 multiple -> should snap
            height: 900, // non-32 multiple -> should snap
            frames: 70, // non-17k+5 -> should snap
            accel_preset: "accel_cache_only", // forbidden on entry_8g -> should fix
            sampler: "euler",
            steps: 8,
            residual_forecast: false,
            ref_asset_ids: ["char_linwan"], // FL2VA forbids refs -> must clear
            prompt: `Vertical shot 2 for SC0${num}, dramatic reaction close-up`,
          },
        ],
      });
    });

    const summary = await generateAllProjectStoryboards(state, MOCK_BYOK_CONFIG, {
      mode: "all",
      onProgress: (ev) => progressEvents.push(ev),
      callLLM: fakeCallLLM,
    });

    // Must iterate all 6 scenes serially and generate >= 12 clips
    expect(fakeCallLLM).toHaveBeenCalledTimes(6);
    expect(summary.processedScenes).toEqual(["SC01", "SC02", "SC03", "SC04", "SC05", "SC06"]);
    expect(progressEvents.length).toBe(6);
    expect(progressEvents[0]).toEqual({ current: 1, total: 6, sceneId: "SC01" });
    expect(progressEvents[5]).toEqual({ current: 6, total: 6, sceneId: "SC06" });
    expect(state.clips.length).toBe(12);

    // Every scene prompt must inject visual asset IDs
    for (const p of seenPrompts) {
      expect(p).toContain("char_linwan");
      expect(p).toContain("scene_rainy_teahouse");
    }

    // Verify hallucinated ID & voice ID stripped, entry_8g <= 3 enforced, FL2VA refs cleared
    for (const clip of state.clips) {
      expect(clip.ref_asset_ids).not.toContain("hallucinated_ghost_id");
      expect(clip.ref_asset_ids).not.toContain("voice_narrator");
      if (clip.track === "Ref2VA") {
        expect((clip.ref_asset_ids || []).length).toBeLessThanOrEqual(3);
      } else {
        expect(clip.ref_asset_ids).toEqual([]);
      }
    }

    // End-to-end v1.1 contract gate: 0 errors!
    const lint = lintManifest(toProjectManifest(state));
    expect(lint.valid).toBe(true);
    expect(lint.errors).toEqual([]);
  });

  it("supports shouldAbort cancellation keeping completed scenes and incremental missing_or_dirty mode", async () => {
    const state = createSixSceneShortDramaState();
    let callCount = 0;

    const fakeCallLLM = vi.fn(async (_cfg: DirectorAIConfig, messages: Array<{ role: string; content: string }>) => {
      callCount += 1;
      const userContent = messages.find((m) => m.role === "user")?.content || "";
      const match = userContent.match(/SC0(\d)/);
      const num = match ? match[1] : String(callCount);
      return JSON.stringify({
        clips: [
          {
            clip_id: `SH0${num}0_C01`,
            track: "Ref2VA",
            width: 512,
            height: 896,
            frames: 73,
            accel_preset: "pdd_8step",
            sampler: "euler",
            steps: 8,
            residual_forecast: false,
            ref_asset_ids: ["char_linwan"],
            prompt: `Shot 1 for SC0${num}`,
          },
          {
            clip_id: `SH0${num}0_C02`,
            track: "Ref2VA",
            width: 512,
            height: 896,
            frames: 73,
            accel_preset: "pdd_8step",
            sampler: "euler",
            steps: 8,
            residual_forecast: false,
            ref_asset_ids: ["char_linwan"],
            prompt: `Shot 2 for SC0${num}`,
          },
        ],
      });
    });

    // Abort after 2 scenes complete -> SC01 & SC02 clips preserved!
    const res1 = await generateAllProjectStoryboards(state, MOCK_BYOK_CONFIG, {
      mode: "all",
      shouldAbort: () => callCount >= 2,
      callLLM: fakeCallLLM,
    });
    expect(res1.aborted).toBe(true);
    expect(res1.processedScenes).toEqual(["SC01", "SC02"]);
    expect(state.clips.length).toBe(4);

    // Mark SC01 as dirty, leave SC02 clean -> incremental mode skips SC02 and processes SC01 + SC03..SC06 (5 scenes)
    state.scenes[0].needs_update = true;
    fakeCallLLM.mockClear();
    const res2 = await generateAllProjectStoryboards(state, MOCK_BYOK_CONFIG, {
      mode: "missing_or_dirty",
      callLLM: fakeCallLLM,
    });
    expect(res2.aborted).toBe(false);
    expect(res2.skippedScenes).toEqual(["SC02"]);
    expect(res2.processedScenes).toEqual(["SC01", "SC03", "SC04", "SC05", "SC06"]);
    expect(fakeCallLLM).toHaveBeenCalledTimes(5);
    expect(state.scenes[0].needs_update).toBe(false);
    expect(state.clips.length).toBe(12);
  });
});
