import { describe, expect, it } from "vitest";

import { extractJsonPayload, normalizeClipsFromAgent } from "../agentParser";
import { lintManifest } from "../linter";
import {
  clearCoCreationMessages,
  createDemoWorkspaceState,
  runAgentForScene,
  sendCoCreationMessage,
  syncCoCreationToSpecAndScenes,
  toProjectManifest,
  undoLastAgentRewrite,
} from "../state";

describe("agentParser: extractJsonPayload", () => {
  it("extracts JSON from markdown ```json fenced block surrounded by chatter", () => {
    const raw =
      "好的，这是我为你生成的分镜 JSON：\n```json\n{\"clip_id\": \"SH010_C01\", \"width\": 1152}\n```\n希望你喜欢！";
    const res = extractJsonPayload<{ clip_id: string; width: number }>(raw);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toEqual({ clip_id: "SH010_C01", width: 1152 });
    }
  });

  it("extracts unfenced JSON object embedded in conversational prose", () => {
    const raw = "以下是结构化结果 {\"title\": \"茶罐广告\", \"scenes\": [{\"scene_id\": \"SC01\"}]} 请查收。";
    const res = extractJsonPayload<{ title: string; scenes: Array<{ scene_id: string }> }>(raw);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.title).toBe("茶罐广告");
      expect(res.data.scenes[0].scene_id).toBe("SC01");
    }
  });

  it("returns structured error without throwing on invalid or empty text", () => {
    const res1 = extractJsonPayload("这里没有任何 JSON 内容");
    expect(res1.ok).toBe(false);
    if (!res1.ok) {
      expect(res1.error.length).toBeGreaterThan(0);
    }

    const res2 = extractJsonPayload("```json\n{broken: true}\n```");
    expect(res2.ok).toBe(false);
  });
});

describe("agentParser: normalizeClipsFromAgent", () => {
  it("snaps width/height to multiple of 32, frames to 17k+5, fixes pdd_8step, and truncates entry_8g refs", () => {
    const rawClips = [
      {
        clip_id: "SH010_C01",
        track: "Ref2VA",
        chain_from_prev: true,
        width: 1000,
        height: 650,
        frames: 120,
        accel_preset: "pdd_8step",
        sampler: "dpmpp_2m",
        steps: 12,
        residual_forecast: true,
        ref_asset_ids: ["a1", "a2", "a3", "a4", "a5"],
        prompt: "Test clip",
      },
      {
        clip_id: "SH020_C01",
        track: "FL2VA",
        width: 832,
        height: 480,
        frames: 73,
        accel_preset: "accel_cache_only",
        sampler: "euler",
        steps: 20,
        ref_asset_ids: ["a1"],
        prompt: "FL2VA clip on entry_8g",
      },
    ];

    const { clips, warnings } = normalizeClipsFromAgent(rawClips, "entry_8g");
    expect(clips.length).toBe(2);
    expect(warnings.length).toBeGreaterThanOrEqual(4);

    const c0 = clips[0];
    expect(c0.chain_from_prev).toBe(false);
    expect(c0.width % 32).toBe(0);
    expect(c0.height % 32).toBe(0);
    expect(c0.frames >= 22 && (c0.frames - 5) % 17 === 0).toBe(true);
    expect(c0.sampler).toBe("euler");
    expect([4, 6, 8]).toContain(c0.steps);
    expect(c0.residual_forecast).toBe(false);
    expect(c0.ref_asset_ids?.length).toBe(3); // truncated to entry_8g limit 3

    const c1 = clips[1];
    expect(c1.accel_preset).not.toBe("accel_cache_only"); // forbidden on entry_8g
    expect(c1.ref_asset_ids).toEqual([]); // FL2VA forbids refs
  });
});

describe("Co-Creation, Lock Protection & Agent Undo", () => {
  it("supports multi-turn co-creation chat in offline mock mode and never silently overwrites locked scenes", async () => {
    const state = createDemoWorkspaceState();
    const originalLockedScript = state.scenes[0].script;
    expect(state.scenes[0].locked).toBe(true);

    await sendCoCreationMessage(state, "我想做一个青瓷茶罐的极简东方广告，两场戏。", null);
    expect(state.coCreationMessages.length).toBe(2);
    expect(state.coCreationMessages[0].role).toBe("user");
    expect(state.coCreationMessages[1].role).toBe("assistant");
    expect(state.coCreationMessages[1].engine).toBe("mock");

    // Attempt to sync an update targeting locked SC01 + a brand new SC03
    const syncRes = syncCoCreationToSpecAndScenes(state, {
      title: "青瓷茶罐·新标题",
      scenes: [
        { scene_id: "SC01", title: "试图覆盖锁定场次", script: "被强行覆盖的剧本" },
        { scene_id: "SC03", title: "场次 3：片尾品牌定版", script: "茶雾散去，浮现青瓷茶罐与品牌徽标。" },
      ],
    });

    expect(syncRes.skippedLockedSceneIds).toEqual(["SC01"]);
    expect(syncRes.addedSceneIds).toEqual(["SC03"]);
    expect(state.scenes[0].script).toBe(originalLockedScript); // locked scene untouched!
    expect(state.scenes.some((s) => s.scene_id === "SC03")).toBe(true);

    clearCoCreationMessages(state);
    expect(state.coCreationMessages).toEqual([]);
  });

  it("saves snapshot before explicit Agent rewrite and restores cleanly via undoLastAgentRewrite", async () => {
    const state = createDemoWorkspaceState();
    const beforeScript = state.scenes[0].script;
    const beforeOtherDirty = state.scenes[1].needs_update;

    await runAgentForScene(state, "screenwriter", "SC01", null);
    expect(state.scenes[0].script).not.toBe(beforeScript);
    expect(state.scenes[0].needs_update).toBe(true);
    expect(state.scenes[1].needs_update).toBe(beforeOtherDirty);
    expect(state.lastAgentUndo).not.toBeNull();

    const undone = undoLastAgentRewrite(state);
    expect(undone).toBe(true);
    expect(state.scenes[0].script).toBe(beforeScript);
    expect(state.lastAgentUndo).toBeNull();

    const manifest = toProjectManifest(state);
    expect(lintManifest(manifest).valid).toBe(true);
  });
});
