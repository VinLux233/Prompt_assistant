import { getClipsForUnit, type DirectorWorkspaceState } from "./state";

export type FilmAuditIssueCode =
  | "STATIC_CAMERA_STREAK"
  | "MISSING_SCENE_REF"
  | "EMPTY_REFS"
  | "ENGLISH_DIALOGUE_LEAK"
  | "MONOTONOUS_RHYTHM"
  | "MISSING_FACE_LOCK_DETAIL"
  | "SCALE_PROPORTION_RISK";

export interface FilmAuditIssue {
  code: FilmAuditIssueCode;
  severity: "error" | "warn";
  targetType: "asset" | "clip" | "project";
  targetId: string;
  message: string;
  suggestion: string;
}

export interface FilmAuditReport {
  score: number;
  clipCount: number;
  dynamicCameraRatio: number;
  issues: FilmAuditIssue[];
}

const CAMERA_MOTION_RE =
  /dolly|track(?:ing)?|pan(?:ning)?|tilt(?:ing)?|crane|push(?:-?in)?|pull(?:-?out|back)?|orbit|handheld|rack\s*focus|zoom|whip|steadicam|sweeping|glid(?:e|ing)|推近|推进|拉远|摇镜|横摇|跟拍|跟焦|移镜|升降|环绕|手持|俯冲|甩镜/i;

const ENGLISH_QUOTE_SPEECH_RE =
  /(?:says?|speaks?|whispers?|shouts?|yells?|mutters?|replies?)\s*[:：]?\s*["“]([A-Za-z][^"”\u4e00-\u9fff]{2,})["”]/i;

const SMALL_SUBJECT_RE = /麻雀|小鸟|飞鸟|雏鸟|蝴蝶|萤火虫|蚂蚁|昆虫|蜜蜂|sparrow|tiny\s+bird|butterfly|insect|firefly/i;
const MONUMENTAL_WIDE_RE =
  /航拍|大远景|鸟瞰|俯瞰整座|宫殿集群|群山全景|aerial\s+wide|bird'?s[- ]eye\s+wide|monumental\s+palace\s+rooftops?|entire\s+palace|sprawling\s+palace/i;
const SCALE_SEPARATION_RE =
  /less\s+than|speck-sized|single\s+massive|wider\s+than|softly\s+blurred\s+far|极小|微光点|剪影|虚化远景|局部|比它身体还宽|真实比例/i;

export function auditProjectCinematicQuality(
  state: DirectorWorkspaceState,
  scope: "active_unit" | "all" = "active_unit",
): FilmAuditReport {
  const clips =
    scope === "active_unit" && state.episode_units && state.episode_units.length > 0
      ? getClipsForUnit(state, state.active_unit_id)
      : state.clips;

  const assetById = new Map(state.assets.map((a) => [a.asset_id, a]));
  const hasAnySceneAsset = state.assets.some((a) => a.type === "scene");
  const issues: FilmAuditIssue[] = [];

  // 1. Check hero characters without _detail face-lock card
  for (const asset of state.assets) {
    if (asset.type === "character" && asset.tier === "hero" && !/_detail$/i.test(asset.asset_id)) {
      const detailId = `${asset.asset_id}_detail`;
      if (!assetById.has(detailId)) {
        issues.push({
          code: "MISSING_FACE_LOCK_DETAIL",
          severity: "warn",
          targetType: "asset",
          targetId: asset.asset_id,
          message: `主角 ${asset.name || asset.asset_id} 缺少面部定妆特写卡 (${detailId})`,
          suggestion: "点击角色卡上的「+ 面部特写卡」，先定脸再参考生成三视图，显著提升五官稳定性。",
        });
      }
    }
  }

  let dynamicCount = 0;
  let staticStreak = 0;
  let sameFrameStreak = 1;
  let prevFrames: number | null = null;
  let rhythmFlagged = false;

  for (const clip of clips) {
    const combinedText = `${clip.prompt || ""} ${clip.prompt_zh || ""}`;
    const hasMotion = CAMERA_MOTION_RE.test(combinedText);
    if (hasMotion) {
      dynamicCount += 1;
      staticStreak = 0;
    } else {
      staticStreak += 1;
      if (staticStreak >= 2) {
        issues.push({
          code: "STATIC_CAMERA_STREAK",
          severity: "warn",
          targetType: "clip",
          targetId: clip.clip_id,
          message: `分镜 ${clip.clip_id} 连续出现静态/缺运镜描述（第 ${staticStreak} 镜）`,
          suggestion: "补充推拉摇移升降跟焦（如 fast dolly-in / low-angle tracking / rack focus）增强电影感。",
        });
      }
    }

    if (clip.track === "Ref2VA") {
      const refs = clip.ref_asset_ids || [];
      if (refs.length === 0) {
        issues.push({
          code: "EMPTY_REFS",
          severity: "error",
          targetType: "clip",
          targetId: clip.clip_id,
          message: `Ref2VA 镜头 ${clip.clip_id} 未挂载任何视觉参考图`,
          suggestion: "至少勾选 1 张主体角色或场景资产参考图，否则 ComfyUI 渲染会阻断。",
        });
      } else if (hasAnySceneAsset) {
        const hasSceneRef = refs.some((id) => assetById.get(id)?.type === "scene");
        if (!hasSceneRef) {
          issues.push({
            code: "MISSING_SCENE_REF",
            severity: "warn",
            targetType: "clip",
            targetId: clip.clip_id,
            message: `镜头 ${clip.clip_id} 未挂载场景参考图（仅挂角色/道具）`,
            suggestion: "补勾 1 张所在场景资产参考图，可大幅降低背景漂移与风格割裂。",
          });
        }
      }
    }

    if (!clip.narration_zh?.trim() && ENGLISH_QUOTE_SPEECH_RE.test(clip.prompt || "")) {
      issues.push({
        code: "ENGLISH_DIALOGUE_LEAK",
        severity: "warn",
        targetType: "clip",
        targetId: clip.clip_id,
        message: `镜头 ${clip.clip_id} 英文提示词含英文对白引号且未填中文旁白`,
        suggestion: "在「🎙 中文旁白/台词」栏填写中文原句，或删除英文对白引号，防止视频说出英文。",
      });
    }

    if (
      SMALL_SUBJECT_RE.test(combinedText) &&
      MONUMENTAL_WIDE_RE.test(combinedText) &&
      !SCALE_SEPARATION_RE.test(combinedText)
    ) {
      issues.push({
        code: "SCALE_PROPORTION_RISK",
        severity: "warn",
        targetType: "clip",
        targetId: clip.clip_id,
        message: `镜头 ${clip.clip_id} 同时包含「小主体」与「航拍/宏伟建筑全景」，存在主体被放大成巨兽的比例失调风险`,
        suggestion:
          "建议拆为前景大瓦当近景（远处宫殿虚化）或在航拍远景中注明小主体仅占画面极小剪影（<3%），并避免在近景挂航拍全景参考图。",
      });
    }

    if (prevFrames !== null && clip.frames === prevFrames) {
      sameFrameStreak += 1;
      if (sameFrameStreak >= 4 && !rhythmFlagged) {
        rhythmFlagged = true;
        issues.push({
          code: "MONOTONOUS_RHYTHM",
          severity: "warn",
          targetType: "project",
          targetId: clip.clip_id,
          message: `连续 ${sameFrameStreak} 个镜头均为相同帧数 (${clip.frames}f)，剪辑节奏偏平`,
          suggestion: "混排 73f 快切冲击、124f 标准叙事与 141f–175f 情绪空镜，拉出呼吸感。",
        });
      }
    } else {
      sameFrameStreak = 1;
    }
    prevFrames = clip.frames;
  }

  let penalty = 0;
  for (const issue of issues) {
    penalty += issue.severity === "error" ? 15 : 6;
  }
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const dynamicCameraRatio = clips.length > 0 ? Number((dynamicCount / clips.length).toFixed(2)) : 1;

  return {
    score,
    clipCount: clips.length,
    dynamicCameraRatio,
    issues,
  };
}
