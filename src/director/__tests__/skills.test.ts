import { describe, expect, it } from "vitest";

import { extractJsonPayload } from "../agentParser";
import { GENRE_PRESETS, type GenrePreset } from "../schema";
import {
  BUILTIN_SKILL_ATTRIBUTIONS,
  SKILL_STAGES,
  composeDirectorSystemPrompt,
  listBuiltinSkills,
  type SkillStage,
} from "../skills";
import {
  createDemoWorkspaceState,
  syncCoCreationToSpecAndScenes,
  undoLastAgentRewrite,
} from "../state";
import {
  CUSTOM_SKILL_STORAGE_KEY,
  loadCustomSkill,
  saveCustomSkill,
  type StorageLike,
} from "../storage";

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

describe("3-layer screenwriting skills engine (TDD)", () => {
  it("routes all 5 genres x 3 stages accurately and keeps built-in prompt <= 2200 chars", () => {
    expect(BUILTIN_SKILL_ATTRIBUTIONS.length).toBeGreaterThanOrEqual(3);
    expect(listBuiltinSkills().length).toBe(9); // 1 base + 5 genres + 3 stages

    const seenPrompts = new Set<string>();
    for (const genre of GENRE_PRESETS as readonly GenrePreset[]) {
      for (const stage of SKILL_STAGES as readonly SkillStage[]) {
        const prompt = composeDirectorSystemPrompt({ genre, stage });
        expect(prompt.length).toBeGreaterThan(200);
        expect(prompt.length).toBeLessThanOrEqual(2200);
        seenPrompts.add(prompt);
      }
    }
    // Every (genre, stage) pair must produce a distinct composed system prompt
    expect(seenPrompts.size).toBe(15);
  });

  it("appends customSkill to prompt tail and persists via saveCustomSkill / loadCustomSkill", () => {
    const store = createMemoryStorage();
    expect(loadCustomSkill(store)).toBe("");

    const custom = "# 我的专属短剧风格\n- 每句台词不超过 12 字\n- 结尾必留悬念反转";
    saveCustomSkill(custom, store);
    expect(store.getItem(CUSTOM_SKILL_STORAGE_KEY)).toBe(custom);
    expect(loadCustomSkill(store)).toBe(custom);

    const baseOnly = composeDirectorSystemPrompt({ genre: "short_drama", stage: "co_create" });
    const withCustom = composeDirectorSystemPrompt({
      genre: "short_drama",
      stage: "co_create",
      customSkill: custom,
    });
    expect(withCustom.startsWith(baseOnly)).toBe(true);
    expect(withCustom.endsWith(custom)).toBe(true);

    // Clearing custom skill removes it cleanly
    saveCustomSkill("", store);
    expect(loadCustomSkill(store)).toBe("");
  });

  it("replaces unlocked scenes as a whole on outline regeneration, preserves locked scenes, and supports full undo", () => {
    const state = createDemoWorkspaceState();
    // Lock SC01, unlock SC02, and add an unlocked SC03
    state.scenes[0].locked = true;
    const lockedScript = state.scenes[0].script;
    state.scenes[1].locked = false;
    state.scenes.push({
      scene_id: "SC03",
      title: "旧未锁定场次 3",
      script: "旧剧本内容 3",
      locked: false,
      needs_update: false,
    });

    // First regeneration: sends SC01 (locked -> skipped) + new SC02 & SC03
    const res1 = syncCoCreationToSpecAndScenes(state, {
      title: "新版茶罐短剧",
      scenes: [
        { scene_id: "SC01", title: "试图覆盖锁定", script: "绝不能覆盖" },
        { scene_id: "SC02", title: "新版场次 2", script: "新版剧本 2" },
        { scene_id: "SC03", title: "新版场次 3", script: "新版剧本 3" },
      ],
    });
    expect(res1.skippedLockedSceneIds).toEqual(["SC01"]);
    expect(state.scenes[0].script).toBe(lockedScript);
    expect(state.scenes.map((s) => s.scene_id)).toEqual(["SC01", "SC02", "SC03"]);

    // Second regeneration: replaces unlocked scenes instead of appending duplicate SC04/SC05
    syncCoCreationToSpecAndScenes(state, {
      scenes: [
        { scene_id: "SC02", title: "二版场次 2", script: "二版剧本 2" },
      ],
    });
    expect(state.scenes.map((s) => s.scene_id)).toEqual(["SC01", "SC02"]);
    expect(state.scenes[0].script).toBe(lockedScript);
    expect(state.scenes[1].script).toBe("二版剧本 2");

    // Undo restores previous scenes cleanly
    expect(undoLastAgentRewrite(state)).toBe(true);
    expect(state.scenes.map((s) => s.scene_id)).toEqual(["SC01", "SC02", "SC03"]);
    expect(state.scenes[1].script).toBe("新版剧本 2");
  });

  it("preserves full rawText when extractJsonPayload fails on non-standard LLM output", () => {
    const raw = "这是一段模型自由发挥的长剧本回复，忘记输出 JSON 了。\n第一场：茶室晨雾，主角推门而入。";
    const res = extractJsonPayload(raw);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.rawText).toBe(raw);
      expect(res.error.length).toBeGreaterThan(0);
    }
  });
});
