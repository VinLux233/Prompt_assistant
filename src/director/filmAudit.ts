import { matchVisualAssetsForClip } from "./preflight";
import { REF2VA_MAX_REFS, type ManifestAsset } from "./schema";
import { getClipsForUnit, type DirectorClip, type DirectorWorkspaceState } from "./state";
import { createCharacterDetailAsset } from "./visualStyle";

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

export interface FilmAuditUndoSnapshot {
  assets: ManifestAsset[];
  clips: DirectorClip[];
}

export interface FilmAuditAutoFixResult {
  fixedCount: number;
  beforeScore: number;
  afterScore: number;
  summary: string[];
  undoSnapshot: FilmAuditUndoSnapshot;
}

const CAMERA_MOTION_PREFIXES = [
  "Slow cinematic dolly-in, ",
  "Smooth low-angle tracking shot, ",
  "Gentle rack focus with subtle camera glide, ",
];

export function autoFixFilmAuditIssues(
  state: DirectorWorkspaceState,
  scope: "active_unit" | "all" = "active_unit",
): FilmAuditAutoFixResult {
  const undoSnapshot: FilmAuditUndoSnapshot = {
    assets: JSON.parse(JSON.stringify(state.assets || [])) as ManifestAsset[],
    clips: JSON.parse(JSON.stringify(state.clips || [])) as DirectorClip[],
  };

  const before = auditProjectCinematicQuality(state, scope);
  if (before.issues.length === 0) {
    return {
      fixedCount: 0,
      beforeScore: before.score,
      afterScore: before.score,
      summary: [],
      undoSnapshot,
    };
  }

  const maxRefs = REF2VA_MAX_REFS[state.hardware_tier] ?? 4;
  const visualAssets = state.assets.filter((a) => a.type !== "voice");
  const sceneAssets = state.assets.filter((a) => a.type === "scene");
  const clipById = new Map(state.clips.map((c) => [c.clip_id, c]));

  let fixedCount = 0;
  let motionIdx = 0;
  const counts: Record<string, number> = {};
  const bump = (label: string) => {
    fixedCount += 1;
    counts[label] = (counts[label] || 0) + 1;
  };

  for (const issue of before.issues) {
    if (issue.code === "MISSING_FACE_LOCK_DETAIL") {
      const charAsset = state.assets.find((a) => a.asset_id === issue.targetId);
      const detailId = `${issue.targetId}_detail`;
      if (charAsset && !state.assets.some((a) => a.asset_id === detailId)) {
        const detail = createCharacterDetailAsset(charAsset);
        const idx = state.assets.findIndex((a) => a.asset_id === charAsset.asset_id);
        if (idx >= 0) {
          state.assets.splice(idx, 0, detail);
        } else {
          state.assets.unshift(detail);
        }
        bump("补建面部特写锁脸卡");
      }
      continue;
    }

    const clip = clipById.get(issue.targetId);
    if (!clip) continue;

    if (issue.code === "EMPTY_REFS") {
      const matched = matchVisualAssetsForClip(clip, visualAssets, Math.min(4, maxRefs));
      if (matched.length > 0) {
        clip.ref_asset_ids = matched;
        bump("补挂视觉参考图");
      }
    } else if (issue.code === "MISSING_SCENE_REF") {
      if (sceneAssets.length > 0) {
        const bestScene = matchVisualAssetsForClip(clip, sceneAssets, 1)[0] || sceneAssets[0].asset_id;
        const curr = Array.isArray(clip.ref_asset_ids) ? [...clip.ref_asset_ids] : [];
        if (!curr.includes(bestScene)) {
          if (curr.length >= maxRefs) {
            curr[curr.length - 1] = bestScene;
          } else {
            curr.push(bestScene);
          }
          clip.ref_asset_ids = curr;
          bump("补挂场景参考图");
        }
      }
    } else if (issue.code === "SCALE_PROPORTION_RISK") {
      const combined = `${clip.prompt || ""} ${clip.prompt_zh || ""}`;
      if (!SCALE_SEPARATION_RE.test(combined)) {
        const isAerialWide = /航拍|大远景|鸟瞰|俯瞰|aerial/i.test(combined);
        const zhAnchor = isAerialWide
          ? "（真实比例尺：宏伟建筑尺度，小主体仅占画面极小剪影 <3%）"
          : "（真实比例尺：前景局部超大建筑元素特写，远处建筑群柔和虚化远景）";
        const enAnchor = isAerialWide
          ? "True architectural scale, life-sized monumental architecture, tiny speck-sized subject less than 3% of frame height."
          : "True architectural scale, eye-level close-up on a single massive foreground architectural detail wider than the subject, vast scenery softly blurred far below.";
        if (clip.prompt_zh?.trim()) {
          clip.prompt_zh = `${clip.prompt_zh.trim()} ${zhAnchor}`;
        }
        if (clip.prompt?.trim()) {
          clip.prompt = `${clip.prompt.trim()} ${enAnchor}`;
        }
        bump("注入真实比例尺锚点");
      }
    } else if (issue.code === "STATIC_CAMERA_STREAK") {
      const prefix = CAMERA_MOTION_PREFIXES[motionIdx % CAMERA_MOTION_PREFIXES.length];
      motionIdx += 1;
      if (clip.prompt?.trim() && !CAMERA_MOTION_RE.test(clip.prompt)) {
        const headerMatch = /^(integrated_multimodal_description:\s*\r?\n?)/i.exec(clip.prompt);
        if (headerMatch) {
          clip.prompt = `${headerMatch[1]}${prefix}${clip.prompt.slice(headerMatch[1].length)}`;
        } else {
          clip.prompt = `${prefix}${clip.prompt}`;
        }
      }
      if (clip.prompt_zh?.trim() && !CAMERA_MOTION_RE.test(clip.prompt_zh)) {
        clip.prompt_zh = `电影感缓慢推进运镜，${clip.prompt_zh.trim()}`;
      }
      bump("补充动态运镜");
    } else if (issue.code === "ENGLISH_DIALOGUE_LEAK") {
      if (clip.prompt?.trim()) {
        clip.prompt = clip.prompt.replace(
          ENGLISH_QUOTE_SPEECH_RE,
          "expresses silently without spoken words",
        );
        if (!/No spoken dialogue/i.test(clip.prompt)) {
          clip.prompt = `${clip.prompt.trim()} No spoken dialogue, ambient sound effects only.`;
        }
        bump("清理英文对白泄漏");
      }
    } else if (issue.code === "MONOTONOUS_RHYTHM") {
      const altFrames = clip.frames === 124 ? 73 : clip.frames === 73 ? 124 : clip.frames === 141 ? 73 : 124;
      clip.frames = altFrames;
      bump("调节镜头帧数节奏");
    }
  }

  const after = auditProjectCinematicQuality(state, scope);
  const summary = Object.entries(counts).map(([k, v]) => `${k} ×${v}`);
  return {
    fixedCount,
    beforeScore: before.score,
    afterScore: after.score,
    summary,
    undoSnapshot,
  };
}

export function restoreFilmAuditUndo(
  state: DirectorWorkspaceState,
  snapshot: FilmAuditUndoSnapshot | null,
): boolean {
  if (!snapshot) return false;
  state.assets = JSON.parse(JSON.stringify(snapshot.assets)) as ManifestAsset[];
  state.clips = JSON.parse(JSON.stringify(snapshot.clips)) as DirectorClip[];
  return true;
}
