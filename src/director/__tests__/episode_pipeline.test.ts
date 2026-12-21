import { describe, expect, it, vi } from "vitest";

import { lintManifest } from "../linter";
import {
  createDemoWorkspaceState,
  expandUnitToFullScript,
  syncCoCreationToEpisodeUnits,
  toProjectManifest,
  undoLastAgentRewrite,
  type DirectorAIConfig,
  type ExpandProgressEvent,
} from "../state";

const MOCK_BYOK: DirectorAIConfig = {
  enabled: true,
  baseUrl: "https://example.invalid/v1",
  apiKey: "test-key-not-real",
  model: "mock-v131-model",
};

describe("v1.3.1 two-stage episode pipeline: syncCoCreationToEpisodeUnits & expandUnitToFullScript (TDD)", () => {
  it("syncCoCreationToEpisodeUnits freezes canonical creative_brief, populates EP01..EP06, selects EP01, and never pollutes scenes[]", async () => {
    const state = createDemoWorkspaceState();
    state.creative_brief = "旧草稿设定：茶馆恋爱喜剧（已被推翻）";
    const scenesBefore = state.scenes.map((s) => ({ ...s }));
    state.coCreationMessages = [
      { id: "m1", role: "user", content: "推翻旧设定，改成6集民国悬疑短剧：雨夜茶馆密文青瓷案。", timestamp: "21:00:00" },
      { id: "m2", role: "assistant", content: "确认新设定：EP01雨夜验真、EP02账本追踪、EP03码头对峙、EP04内鬼曝光、EP05古窑火海、EP06终极反转。", engine: "byok", timestamp: "21:00:10" },
    ];

    const fakeCallLLM = vi.fn(async () =>
      JSON.stringify({
        title: "雨夜茶馆：青瓷密文",
        genre_preset: "short_drama",
        creative_brief: "唯一真相设定：民国雨夜江南茶馆，女主林晚借沸水显影青瓷暗纹追查六年前灭门真相。",
        episode_units: [
          { unit_id: "EP01", title: "雨夜验真", summary: "林晚携裂纹玉佩闯入茶馆，沸水验出假茶罐暗纹。", hook: "门外警笛突响，真茶罐不知所踪。" },
          { unit_id: "EP02", title: "账本追踪", summary: "林晚潜入账房截获密账。", hook: "账本最后一页竟是父亲笔迹。" },
          { unit_id: "EP03", title: "码头对峙", summary: "雾夜码头截货遭伏击。", hook: "蒙面人摘下面罩竟是管家。" },
          { unit_id: "EP04", title: "内鬼曝光", summary: "茶会设局逼出幕后金主。", hook: "金主反手亮出林家旧印。" },
          { unit_id: "EP05", title: "古窑火海", summary: "火烧龙窑抢救最后母模。", hook: "火光中出现失踪多年的兄长。" },
          { unit_id: "EP06", title: "终极反转", summary: "公堂对质揭开全部真相。", hook: "真正幕后黑手仍在暗处微笑。" },
        ],
      }),
    );

    const res = await syncCoCreationToEpisodeUnits(state, MOCK_BYOK, { callLLM: fakeCallLLM });
    expect(fakeCallLLM).toHaveBeenCalledTimes(1);
    expect(res.unitCount).toBe(6);
    expect(state.creative_brief).toContain("唯一真相设定");
    expect(state.creative_brief).not.toContain("恋爱喜剧");
    expect(state.episode_units.length).toBe(6);
    expect(state.episode_units[0].unit_id).toBe("EP01");
    expect(state.episode_units[0].hook).toContain("警笛");
    expect(state.active_unit_id).toBe("EP01");

    // Critical assertion: NEVER stuff EP01..EP06 into scenes[]
    expect(state.scenes).toEqual(scenesBefore);
  });

  it("expandUnitToFullScript clears old unlocked scenes, preserves locked scenes, injects prev_scene_text serially, supports undo & passes lintManifest", async () => {
    const state = createDemoWorkspaceState();
    state.creative_brief = "唯一真相设定：民国雨夜江南茶馆，女主林晚沸水显影青瓷暗纹。";
    state.target_duration_sec = 90;
    state.episode_units = [
      { unit_id: "EP01", title: "雨夜验真", summary: "林晚闯入茶馆揭穿假茶罐。", hook: "门外警笛突响。" },
      { unit_id: "EP02", title: "账本追踪", summary: "潜入账房查密账。", hook: "父亲笔迹现身。" },
    ];
    state.active_unit_id = "EP01";

    // Lock SC01, unlock SC02, and add an old stale unlocked scene SC09
    state.scenes[0].locked = true;
    const lockedScript = state.scenes[0].script;
    state.scenes[1].locked = false;
    state.scenes.push({
      scene_id: "SC09",
      title: "旧草稿残留场次",
      script: "旧设定恋爱喜剧残留内容，必须被彻底清空。",
      locked: false,
      needs_update: false,
    });
    const prevSceneIds = state.scenes.map((s) => s.scene_id);

    const progressEvents: ExpandProgressEvent[] = [];
    const capturedUserPrompts: string[] = [];
    let callIdx = 0;

    const fakeCallLLM = vi.fn(async (_cfg: DirectorAIConfig, messages: Array<{ role: string; content: string }>) => {
      callIdx += 1;
      const userPrompt = messages.find((m) => m.role === "user")?.content || "";
      capturedUserPrompts.push(userPrompt);

      // Call 1: Phase A beat outline for EP01 (3 scenes)
      if (callIdx === 1) {
        return JSON.stringify({
          beats: [
            { scene_id: "SC02", title: "推门入局", beat_goal: "暴雨推门，林晚冷眼对峙周老板。", handoff_to_next: "周老板轻蔑推来假青瓷罐。" },
            { scene_id: "SC03", title: "沸水显纹", beat_goal: "铜壶滚水冲淋茶罐，暗纹浮现。", handoff_to_next: "周老板脸色骤变欲夺罐。" },
            { scene_id: "SC04", title: "警笛尾钩", beat_goal: "林晚亮出玉佩，窗外警灯红蓝扫过。", handoff_to_next: "悬念收尾接 EP02。" },
          ],
        });
      }

      // Calls 2..4: Phase B serial full-script expansion for each beat
      const idx = callIdx - 1;
      return JSON.stringify({
        title: `第${idx}场完整剧本`,
        script: `【第${idx}场完整可拍正文】暴雨拍打木窗，暖黄油灯与冷青雨光交错。林晚指尖轻叩青瓷茶罐边缘，水汽升腾间釉面密文逐字浮现。周老板瞳孔微缩，压低声音：“你到底是谁？”林晚抬眼冷笑：“六年前失火那夜，你漏烧了一件东西。”窗外雷声滚过，茶杯微震。`,
      });
    });

    const res = await expandUnitToFullScript(state, "EP01", MOCK_BYOK, {
      onProgress: (ev) => progressEvents.push(ev),
      callLLM: fakeCallLLM,
    });

    expect(res.aborted).toBe(false);
    expect(fakeCallLLM).toHaveBeenCalledTimes(4); // 1 outline + 3 serial expands
    expect(progressEvents[0].phase).toBe("outline");
    expect(progressEvents.filter((e) => e.phase === "expand").length).toBe(3);

    // Phase A prompt must focus on EP01 + target_duration_sec 90
    expect(capturedUserPrompts[0]).toContain("EP01");
    expect(capturedUserPrompts[0]).toContain("90");

    // Phase B prompt for scene 2 (call index 2) MUST include full text of previous expanded scene (SC02)
    expect(capturedUserPrompts[2]).toContain("【第1场完整可拍正文】");
    expect(capturedUserPrompts[3]).toContain("【第2场完整可拍正文】");

    // Stale SC09 cleared; locked SC01 preserved untouched; 3 new expanded scenes present
    expect(state.scenes.some((s) => s.scene_id === "SC09")).toBe(false);
    expect(state.scenes[0].scene_id).toBe("SC01");
    expect(state.scenes[0].script).toBe(lockedScript);
    expect(state.scenes.map((s) => s.scene_id)).toEqual(["SC01", "SC02", "SC03", "SC04"]);
    expect(state.scenes[1].script).toContain("【第1场完整可拍正文】");

    // Export contract valid (0 errors)
    const lint = lintManifest(toProjectManifest(state));
    expect(lint.valid).toBe(true);
    expect(lint.errors).toEqual([]);

    // Undo restores exact pre-expansion scenes (including SC09)
    expect(undoLastAgentRewrite(state)).toBe(true);
    expect(state.scenes.map((s) => s.scene_id)).toEqual(prevSceneIds);
  });

  it("supports single-episode fallback (empty episode_units) and shouldAbort preserving completed scenes", async () => {
    const state = createDemoWorkspaceState();
    state.episode_units = [];
    state.active_unit_id = null;
    state.scenes = [];
    state.clips = [];
    state.creative_brief = "单集 60 秒独立茶罐广告片。";
    state.target_duration_sec = 60;

    let expandCount = 0;
    const fakeCallLLM = vi.fn(async () => {
      if (expandCount === 0 && fakeCallLLM.mock.calls.length === 1) {
        return JSON.stringify({
          beats: [
            { scene_id: "SC01", title: "晨雾茶室", beat_goal: "开场建置", handoff_to_next: "切特写" },
            { scene_id: "SC02", title: "青瓷特写", beat_goal: "产品高光", handoff_to_next: "切尾镜" },
            { scene_id: "SC03", title: "品牌定版", beat_goal: "落版收口", handoff_to_next: "结束" },
          ],
        });
      }
      expandCount += 1;
      return JSON.stringify({
        title: `扩写场次 ${expandCount}`,
        script: `完整扩写剧本内容 ${expandCount}：晨光透过木格窗洒在青瓷茶罐上，热气袅袅上升，画面质感通透。`,
      });
    });

    // Abort after 2 expanded scenes -> SC01 & SC02 have full expanded scripts, SC03 keeps beat skeleton
    const res = await expandUnitToFullScript(state, null, MOCK_BYOK, {
      shouldAbort: () => expandCount >= 2,
      callLLM: fakeCallLLM,
    });
    expect(res.aborted).toBe(true);
    expect(res.expandedSceneIds).toEqual(["SC01", "SC02"]);
    expect(state.scenes.length).toBe(3);
    expect(state.scenes[0].script).toContain("完整扩写剧本内容 1");
    expect(state.scenes[1].script).toContain("完整扩写剧本内容 2");
  });
});
