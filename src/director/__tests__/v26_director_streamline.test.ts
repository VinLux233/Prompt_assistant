import { describe, it, expect } from "vitest";
import { createBlankProject } from "../storage";
import {
  applyCoCreationScriptToScenes,
  createNamedAsset,
  refreshAssetsFromUnifiedScript,
} from "../scriptMarkup";
import { resetDownstreamFromUnifiedScript } from "../pipelineValve";
import {
  CLIP_DURATION_SECONDS_PRESETS,
  detectTimeSplitInClipPrompt,
  framesToNearestSeconds,
  secondsToValidFrames,
} from "../preflight";
import { auditProjectCinematicQuality, autoFixFilmAuditIssues } from "../filmAudit";
import { buildSceneStoryboardUserPrompt } from "../agentParser";

describe("v2.6 Director Workspace streamline", () => {
  it("refreshAssetsFromUnifiedScript incrementally adds new assets while deduplicating by ID and name without overwriting approved assets", () => {
    const state = createBlankProject("proj_v26", "剪纸世界");
    state.assets = [
      {
        asset_id: "char_sparrow",
        name: "灰褐麻雀",
        type: "character",
        tier: "hero",
        status: "approved",
        prompt: "Approved turnaround prompt",
        prompt_zh: "已定版麻雀描述",
        output_rel_path: "01_assets/char_sparrow.png",
      },
    ];
    state.unified_script = [
      "## SC01 瓦缝漏光",
      "@角色[sparrow_alias|灰褐麻雀] 蹲在 @场景[eaves|朱红瓦当] 上，盯着 @道具[dust|金箔光尘]。",
    ].join("\n");

    const res = refreshAssetsFromUnifiedScript(state);
    expect(res.addedCount).toBe(2); // eaves + dust only; sparrow deduplicated by Chinese name!
    expect(res.skippedCount).toBe(1);
    expect(state.assets).toHaveLength(3);

    // Existing approved asset must remain untouched
    const existing = state.assets.find((a) => a.asset_id === "char_sparrow");
    expect(existing?.status).toBe("approved");
    expect(existing?.prompt_zh).toBe("已定版麻雀描述");

    // New assets added cleanly
    expect(state.assets.some((a) => a.name === "朱红瓦当" && a.type === "scene")).toBe(true);
    expect(state.assets.some((a) => a.name === "金箔光尘" && a.type === "prop")).toBe(true);
  });

  it("createNamedAsset creates a user-named asset with unique safe ID", () => {
    const state = createBlankProject("proj_v26", "测试");
    const a1 = createNamedAsset(state, { name: "白衣剑客", type: "character" });
    const a2 = createNamedAsset(state, { name: "竹林古寺", type: "scene" });
    expect(a1.name).toBe("白衣剑客");
    expect(a1.asset_id).toMatch(/^character_[0-9]+$/);
    expect(a2.name).toBe("竹林古寺");
    expect(a2.asset_id).toMatch(/^scene_[0-9]+$/);
    expect(state.assets).toHaveLength(2);
  });

  it("maps clip duration seconds <-> valid 17k+5 H3 frame counts", () => {
    expect(CLIP_DURATION_SECONDS_PRESETS.map((p) => p.seconds)).toEqual([3, 5, 6, 7, 10]);
    expect(secondsToValidFrames(3)).toBe(73);
    expect(secondsToValidFrames(5)).toBe(124);
    expect(secondsToValidFrames(6)).toBe(141);
    expect(secondsToValidFrames(7)).toBe(175);
    expect(secondsToValidFrames(10)).toBe(243);
    expect(framesToNearestSeconds(124)).toBe(5);
    expect(framesToNearestSeconds(175)).toBe(7);
  });

  it("detects forbidden multi-segment time splits (0-2s / 2-5s) in clip prompts and flags them in audit", () => {
    expect(detectTimeSplitInClipPrompt("0-2s 麻雀低头啄米；2-5s 镜头切至金箔光尘飞起")).toBe(true);
    expect(detectTimeSplitInClipPrompt("0-1.5秒 特写眼神，1.5-3秒 切远景宫殿")).toBe(true);
    expect(detectTimeSplitInClipPrompt("[Shot 1] Wide shot. [Shot 2] Close up.")).toBe(true);
    expect(detectTimeSplitInClipPrompt("缓慢推镜头，麻雀抬头望向瓦缝间飘落的金箔光尘，暖金逆光。")).toBe(false);

    const state = createBlankProject("proj_v26", "测试");
    state.clips = [
      {
        clip_id: "SH010_C01",
        scene_id: "SC01",
        track: "Ref2VA",
        width: 576,
        height: 1024,
        frames: 124,
        accel_preset: "pdd_8step",
        sampler: "euler",
        steps: 8,
        ref_asset_ids: [],
        previz_rel_path: "03_previz/SH010_C01.mp4",
        final_rel_path: "04_final_shots/SH010_C01.mp4",
        prompt: "0-2s sparrow looks down; 2-5s cut to golden dust rising.",
        prompt_zh: "0-2秒 麻雀低头；2-5秒 切至金箔升起",
        needs_update: false,
      },
    ];
    const report = auditProjectCinematicQuality(state);
    expect(report.issues.some((i) => i.code === "SINGLE_SHOT_TIME_SPLIT")).toBe(true);

    // One-click auto-fix must actually resolve SINGLE_SHOT_TIME_SPLIT and raise score!
    const fixed = autoFixFilmAuditIssues(state);
    expect(fixed.fixedCount).toBeGreaterThan(0);
    expect(fixed.afterScore).toBeGreaterThan(fixed.beforeScore);
    expect(detectTimeSplitInClipPrompt(state.clips[0].prompt_zh || "")).toBe(false);
    expect(detectTimeSplitInClipPrompt(state.clips[0].prompt || "")).toBe(false);
    const afterReport = auditProjectCinematicQuality(state);
    expect(afterReport.issues.some((i) => i.code === "SINGLE_SHOT_TIME_SPLIT")).toBe(false);
  });

  it("instructs storyboard LLM prompt to strictly forbid multi-second time cuts within one clip", () => {
    const state = createBlankProject("proj_v26", "测试");
    const scene = {
      scene_id: "SC01",
      title: "瓦缝漏光",
      script: "麻雀抬头望向瓦缝中的金箔光尘。",
      locked: false,
      needs_update: false,
    };
    const prompt = buildSceneStoryboardUserPrompt({
      scene,
      sceneIndex: 0,
      totalScenes: 1,
      visualAssets: [],
      hardware_tier: state.hardware_tier,
      genre_preset: state.genre_preset,
      creative_brief: state.creative_brief,
      target_duration_sec: state.target_duration_sec,
    });
    expect(prompt).toContain("严禁");
    expect(prompt).toMatch(/0-2s|几秒到几秒|单镜/);
  });

  it("clear_all_downstream resets assets and clips strictly to zero without auto-recreating 3 assets", () => {
    const state = createBlankProject("proj_v26", "剪纸世界");
    state.unified_script = "## SC01 瓦缝漏光\n@场景[eaves|朱红瓦当] @角色[sparrow|灰褐麻雀] @道具[dust|金箔光尘]";
    state.assets = [
      createNamedAsset(state, { name: "灰褐麻雀", type: "character" }),
      createNamedAsset(state, { name: "朱红瓦当", type: "scene" }),
    ];
    state.clips = [
      {
        clip_id: "SH010_C01",
        scene_id: "SC01",
        track: "Ref2VA",
        width: 576,
        height: 1024,
        frames: 124,
        accel_preset: "pdd_8step",
        sampler: "euler",
        steps: 8,
        ref_asset_ids: [],
        previz_rel_path: "03_previz/SH010_C01.mp4",
        final_rel_path: "04_final_shots/SH010_C01.mp4",
        prompt: "Wide shot",
        prompt_zh: "广角镜头",
        needs_update: false,
      },
    ];

    const res = resetDownstreamFromUnifiedScript(state, "clear_all_downstream");
    expect(res.assetCount).toBe(0);
    expect(state.assets).toEqual([]);
    expect(state.clips).toEqual([]);
  });

  it("applyCoCreationScriptToScenes enforces absolute script lock valve and writes unlocked script cleanly", () => {
    const state = createBlankProject("proj_v26", "剪纸世界");
    state.scenes = [
      {
        scene_id: "SC01",
        title: "已锁定旧场次",
        script: "不可覆盖的锁定正文",
        locked: true,
        needs_update: false,
      },
    ];

    // Absolute valve: blocked when locked!
    const blocked = applyCoCreationScriptToScenes(state, "## SC01 新标题\n新正文");
    expect(blocked.ok).toBe(false);
    expect(blocked.blockedByLock).toBe(true);
    expect(state.scenes[0].script).toBe("不可覆盖的锁定正文");

    // Unlock and write cleanly
    state.scenes[0].locked = false;
    const written = applyCoCreationScriptToScenes(
      state,
      "## SC01 瓦缝漏光\n麻雀抬头看光。\n\n## SC02 撞破纸墙\n麻雀冲出纸墙。",
    );
    expect(written.ok).toBe(true);
    expect(written.sceneCount).toBe(2);
    expect(state.scenes.map((s) => s.title)).toEqual(["瓦缝漏光", "撞破纸墙"]);
  });
});
