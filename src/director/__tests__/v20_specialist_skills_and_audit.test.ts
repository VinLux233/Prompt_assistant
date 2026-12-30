import { describe, expect, it } from "vitest";

import {
  auditProjectCinematicQuality,
  autoFixFilmAuditIssues,
  restoreFilmAuditUndo,
} from "../filmAudit";
import {
  SPECIALIST_SKILL_IDS,
  composeSpecialistSystemPrompt,
  listSpecialistSkills,
} from "../skills";
import { createDemoWorkspaceState } from "../state";

describe("Phase C: 5 specialist film Skills & cinematic pre-render audit gatekeeper", () => {
  it("exposes all 5 dedicated specialist Skills and composes concise stage-isolated system prompts", () => {
    expect(SPECIALIST_SKILL_IDS).toEqual([
      "story_critic",
      "art_director",
      "cinematographer",
      "continuity_gatekeeper",
      "h3_compiler",
    ]);

    const list = listSpecialistSkills();
    expect(list).toHaveLength(5);

    for (const id of SPECIALIST_SKILL_IDS) {
      const prompt = composeSpecialistSystemPrompt({
        specialist: id,
        genre: "short_drama",
      });
      expect(prompt.length).toBeGreaterThan(200);
      expect(prompt.length).toBeLessThanOrEqual(2400);
    }

    const artPrompt = composeSpecialistSystemPrompt({
      specialist: "art_director",
      genre: "film",
    });
    expect(artPrompt).toMatch(/材质|光比|三视图/);

    const dpPrompt = composeSpecialistSystemPrompt({
      specialist: "cinematographer",
      genre: "short_drama",
    });
    expect(dpPrompt).toMatch(/推拉摇移|dolly|tracking|运镜/i);
    expect(dpPrompt).toMatch(/比例尺|小主体/);

    const h3Prompt = composeSpecialistSystemPrompt({
      specialist: "h3_compiler",
      genre: "short_drama",
    });
    expect(h3Prompt).toMatch(/architectural scale|比例尺|real-scale/i);
  });

  it("auditProjectCinematicQuality flags static camera streaks, missing scene refs, monotonous rhythm and missing face-lock detail", () => {
    const state = createDemoWorkspaceState();
    state.assets = [
      {
        asset_id: "lin_yue",
        name: "林越",
        type: "character",
        tier: "hero",
        status: "pending",
        prompt: "Character turnaround",
        output_rel_path: "01_assets/lin_yue.png",
      },
      {
        asset_id: "iron_plaza",
        name: "铁匠广场",
        type: "scene",
        tier: "hero",
        status: "pending",
        prompt: "Wide plaza",
        output_rel_path: "01_assets/iron_plaza.png",
      },
    ];
    state.clips = [
      {
        scene_id: "SC01",
        needs_update: false,
        clip_id: "SH01_C01",
        track: "Ref2VA",
        width: 576,
        height: 1024,
        frames: 124,
        accel_preset: "pdd_8step",
        sampler: "euler",
        steps: 8,
        ref_asset_ids: ["lin_yue"], // missing scene ref!
        previz_rel_path: "03_previz/SH01_C01.mp4",
        final_rel_path: "04_final_shots/SH01_C01.mp4",
        prompt: 'Medium shot of Lin Yue standing still. He says "Hello world".', // static + English dialogue leak!
      },
      {
        scene_id: "SC01",
        needs_update: false,
        clip_id: "SH01_C02",
        track: "Ref2VA",
        width: 576,
        height: 1024,
        frames: 124,
        accel_preset: "pdd_8step",
        sampler: "euler",
        steps: 8,
        ref_asset_ids: ["lin_yue"],
        previz_rel_path: "03_previz/SH01_C02.mp4",
        final_rel_path: "04_final_shots/SH01_C02.mp4",
        prompt: "Close-up of Lin Yue looking at the floor.", // 2nd static shot in a row!
      },
    ];

    const report = auditProjectCinematicQuality(state, "all");
    const codes = report.issues.map((i) => i.code);

    expect(report.score).toBeLessThan(90);
    expect(codes).toContain("STATIC_CAMERA_STREAK");
    expect(codes).toContain("MISSING_SCENE_REF");
    expect(codes).toContain("ENGLISH_DIALOGUE_LEAK");
    expect(codes).toContain("MISSING_FACE_LOCK_DETAIL");

    // Scale proportion risk: tiny sparrow + aerial palace without scale separation
    state.clips.push({
      scene_id: "SC01",
      needs_update: false,
      clip_id: "SH01_C03",
      track: "Ref2VA",
      width: 576,
      height: 1024,
      frames: 124,
      accel_preset: "pdd_8step",
      sampler: "euler",
      steps: 8,
      ref_asset_ids: ["lin_yue", "iron_plaza"],
      previz_rel_path: "03_previz/SH01_C03.mp4",
      final_rel_path: "04_final_shots/SH01_C03.mp4",
      prompt_zh: "航拍大远景俯瞰整座宏伟宫殿集群，一只麻雀站在屋脊上清晰可见羽毛细节。",
      prompt: "Aerial wide shot of monumental palace rooftops, a sparrow perched clearly showing feather detail.",
    });
    const scaleReport = auditProjectCinematicQuality(state, "all");
    expect(scaleReport.issues.map((i) => i.code)).toContain("SCALE_PROPORTION_RISK");

    // One-click auto-fix should resolve all flagged audit issues cleanly to 100/100 and support undo
    const beforeIssueCount = scaleReport.issues.length;
    const fixRes = autoFixFilmAuditIssues(state, "all");
    expect(fixRes.fixedCount).toBeGreaterThanOrEqual(4);

    const afterReport = auditProjectCinematicQuality(state, "all");
    expect(afterReport.issues).toEqual([]);
    expect(afterReport.score).toBe(100);

    // Undo restores previous assets & clips
    expect(restoreFilmAuditUndo(state, fixRes.undoSnapshot)).toBe(true);
    expect(auditProjectCinematicQuality(state, "all").issues.length).toBe(beforeIssueCount);
  });

  it("auditProjectCinematicQuality awards a high score (>= 90) for dynamic, dual-ref, face-locked clips", () => {
    const state = createDemoWorkspaceState();
    state.assets = [
      {
        asset_id: "lin_yue",
        name: "林越",
        type: "character",
        tier: "hero",
        status: "approved",
        prompt: "Turnaround",
        output_rel_path: "01_assets/lin_yue.png",
      },
      {
        asset_id: "lin_yue_detail",
        name: "林越特写",
        type: "character",
        tier: "hero",
        status: "approved",
        prompt: "Close-up",
        output_rel_path: "01_assets/lin_yue_detail.png",
      },
      {
        asset_id: "iron_plaza",
        name: "铁匠广场",
        type: "scene",
        tier: "hero",
        status: "approved",
        prompt: "Wide vista",
        output_rel_path: "01_assets/iron_plaza.png",
      },
    ];
    state.clips = [
      {
        scene_id: "SC01",
        needs_update: false,
        clip_id: "SH01_C01",
        track: "Ref2VA",
        width: 576,
        height: 1024,
        frames: 73,
        accel_preset: "pdd_8step",
        sampler: "euler",
        steps: 8,
        ref_asset_ids: ["lin_yue_detail", "iron_plaza"],
        previz_rel_path: "03_previz/SH01_C01.mp4",
        final_rel_path: "04_final_shots/SH01_C01.mp4",
        narration_zh: "地底三千米，已经七十年没见过太阳。",
        prompt: "Fast dolly-in through falling sparks onto Lin Yue gripping the lever.",
      },
      {
        scene_id: "SC01",
        needs_update: false,
        clip_id: "SH01_C02",
        track: "Ref2VA",
        width: 576,
        height: 1024,
        frames: 141,
        accel_preset: "pdd_8step",
        sampler: "euler",
        steps: 8,
        ref_asset_ids: ["lin_yue", "iron_plaza"],
        previz_rel_path: "03_previz/SH01_C02.mp4",
        final_rel_path: "04_final_shots/SH01_C02.mp4",
        prompt: "Sweeping crane rise revealing the massive iron plaza below.",
      },
    ];

    const report = auditProjectCinematicQuality(state, "all");
    expect(report.score).toBeGreaterThanOrEqual(90);
    expect(report.issues.filter((i) => i.severity === "error")).toHaveLength(0);
  });
});
