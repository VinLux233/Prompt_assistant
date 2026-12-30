import { markAssetsStale, markClipsStale } from "./pipelineValve";
import {
  detectTimeSplitInClipPrompt,
  matchVisualAssetsForClip,
  stripTimeSplitsToSingleShot,
} from "./preflight";
import { REF2VA_MAX_REFS, type ManifestAsset } from "./schema";
import { getClipsForUnit, type DirectorClip, type DirectorWorkspaceState } from "./state";
import {
  applyVisualStyleToPrompt,
  createCharacterDetailAsset,
  type VisualStyleConfig,
} from "./visualStyle";

export type FilmAuditIssueCode =
  | "STATIC_CAMERA_STREAK"
  | "MISSING_SCENE_REF"
  | "EMPTY_REFS"
  | "ENGLISH_DIALOGUE_LEAK"
  | "MONOTONOUS_RHYTHM"
  | "MISSING_FACE_LOCK_DETAIL"
  | "SCALE_PROPORTION_RISK"
  | "SINGLE_SHOT_TIME_SPLIT";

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
  /航拍|大远景|大广角俯瞰|鸟瞰|俯瞰|宫殿集群|群山全景|aerial\s+wide|bird'?s[- ]eye\s+wide|monumental\s+(?:chinese\s+)?palace\s+rooftops?|entire\s+palace|sprawling\s+palace/i;
const SCALE_SEPARATION_RE =
  /less\s+than|speck-sized|single\s+massive|wider\s+than|softly\s+blurred\s+far|极小|微光点|剪影|虚化远景|近景局部|比它身体还宽|真实比例/i;

function isAerialWideSceneAsset(asset: ManifestAsset | undefined): asset is ManifestAsset {
  if (!asset || asset.type !== "scene") return false;
  if (/_closeup$/i.test(asset.asset_id)) return false;
  const text = `${asset.prompt || ""} ${asset.prompt_zh || ""}`;
  return MONUMENTAL_WIDE_RE.test(text);
}

function createForegroundCloseupSceneAsset(
  sourceScene: ManifestAsset,
  style?: VisualStyleConfig | null,
): ManifestAsset {
  const baseId = sourceScene.asset_id.replace(/_closeup$/i, "");
  const closeupId = `${baseId}_closeup`;
  const displayName = (sourceScene.name || baseId).replace(/\s*·\s*近景局部$/, "");
  const rawEn = `Eye-level foreground close-up architectural detail of ${displayName}: a single massive curved roof tile and eave edge filling the lower foreground at true life-sized architectural scale (wider than a small bird), while distant monumental rooftops softly blur far below in deep perspective, empty foreground stage with no characters or birds.`;
  return {
    asset_id: closeupId,
    name: `${displayName} · 近景局部`,
    type: "scene",
    tier: "hero",
    status: "pending",
    prompt_zh: `${displayName}近景局部场景（纯空镜无角色）：单块超大前景建筑局部（如弧形瓦当边缘与细密瓦缝，真实建筑尺度远大于小鸟体型）占据画面前景，远处宏伟宫殿群与山峦在极深远景中柔和虚化。`,
    prompt: applyVisualStyleToPrompt(rawEn, style, "scene"),
    prompt_zh_dirty: false,
    output_rel_path: `01_assets/${closeupId}.png`,
    candidate_prefix: `01_assets/_candidates/${closeupId}`,
  };
}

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

    if (detectTimeSplitInClipPrompt(combinedText)) {
      issues.push({
        code: "SINGLE_SHOT_TIME_SPLIT",
        severity: "warn",
        targetType: "clip",
        targetId: clip.clip_id,
        message: `镜头 ${clip.clip_id} 包含多段时间切镜（如 0-2s / 2-5s 或 [Shot 2]），单镜生成极易画面崩坏`,
        suggestion: "删去时间段切分，保持单镜一镜到底；需要切换机位或景别请拆成下一张独立分镜。",
      });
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

    const mountedAerialScene = (clip.ref_asset_ids || []).find((id) =>
      isAerialWideSceneAsset(assetById.get(id)),
    );
    if (
      SMALL_SUBJECT_RE.test(combinedText) &&
      (MONUMENTAL_WIDE_RE.test(combinedText) || Boolean(mountedAerialScene)) &&
      !SCALE_SEPARATION_RE.test(combinedText)
    ) {
      issues.push({
        code: "SCALE_PROPORTION_RISK",
        severity: "warn",
        targetType: "clip",
        targetId: clip.clip_id,
        message: mountedAerialScene
          ? `镜头 ${clip.clip_id} 含小主体且挂载了航拍全景场景 (${mountedAerialScene})，Ref2VA 极易把主体放大成巨兽`
          : `镜头 ${clip.clip_id} 同时包含「小主体」与「航拍/宏伟建筑全景」，存在主体被放大成巨兽的比例失调风险`,
        suggestion:
          "点击一键修复将自动派生「近景局部场景资产」并替换本镜参考图绑定（或在航拍远景中移除特写锁脸卡并注入 <3% 比例锚点）。",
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
  stale_asset_ids: string[];
  stale_clip_ids: string[];
}

export interface FilmAuditAutoFixResult {
  fixedCount: number;
  beforeScore: number;
  afterScore: number;
  createdAssetIds: string[];
  affectedClipIds: string[];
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
    stale_asset_ids: [...(state.stale_asset_ids || [])],
    stale_clip_ids: [...(state.stale_clip_ids || [])],
  };

  const before = auditProjectCinematicQuality(state, scope);
  if (before.issues.length === 0) {
    return {
      fixedCount: 0,
      beforeScore: before.score,
      afterScore: before.score,
      createdAssetIds: [],
      affectedClipIds: [],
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
  const createdAssetIds: string[] = [];
  const affectedClipIdsSet = new Set<string>();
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
        createdAssetIds.push(detailId);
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
        affectedClipIdsSet.add(clip.clip_id);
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
          affectedClipIdsSet.add(clip.clip_id);
          bump("补挂场景参考图");
        }
      }
    } else if (issue.code === "SCALE_PROPORTION_RISK") {
      const combined = `${clip.prompt || ""} ${clip.prompt_zh || ""}`;
      const isAerialWideClip = MONUMENTAL_WIDE_RE.test(combined);
      const currRefs = Array.isArray(clip.ref_asset_ids) ? [...clip.ref_asset_ids] : [];

      if (isAerialWideClip) {
        // Pure aerial wide shot: strip close-up _detail face cards so Ref2VA doesn't enlarge the tiny bird
        const cleanedRefs = currRefs.filter((id) => !/_detail$/i.test(id));
        if (cleanedRefs.length > 0) {
          clip.ref_asset_ids = cleanedRefs;
        } else if (sceneAssets.length > 0) {
          clip.ref_asset_ids = [matchVisualAssetsForClip(clip, sceneAssets, 1)[0] || sceneAssets[0].asset_id];
        }
      } else {
        // Foreground/close-up small-subject shot: derive real <scene_id>_closeup asset & swap ref binding!
        const nextRefs: string[] = [];
        for (const refId of currRefs) {
          const refAsset = state.assets.find((a) => a.asset_id === refId);
          if (isAerialWideSceneAsset(refAsset)) {
            const closeupId = `${refAsset.asset_id.replace(/_closeup$/i, "")}_closeup`;
            if (!state.assets.some((a) => a.asset_id === closeupId)) {
              const closeup = createForegroundCloseupSceneAsset(refAsset, state.visual_style);
              const srcIdx = state.assets.findIndex((a) => a.asset_id === refAsset.asset_id);
              if (srcIdx >= 0) {
                state.assets.splice(srcIdx + 1, 0, closeup);
              } else {
                state.assets.push(closeup);
              }
              createdAssetIds.push(closeupId);
              bump("派生近景局部场景资产");
            }
            if (!nextRefs.includes(closeupId)) {
              nextRefs.push(closeupId);
            }
          } else if (!nextRefs.includes(refId)) {
            nextRefs.push(refId);
          }
        }
        clip.ref_asset_ids = nextRefs;
      }

      if (!SCALE_SEPARATION_RE.test(combined)) {
        const zhAnchor = isAerialWideClip
          ? "（真实比例尺：宏伟建筑尺度，小主体仅占画面极小剪影 <3%）"
          : "（真实比例尺：前景局部超大建筑元素特写，远处建筑群柔和虚化远景）";
        const enAnchor = isAerialWideClip
          ? "True architectural scale, life-sized monumental architecture, tiny speck-sized subject less than 3% of frame height."
          : "True architectural scale, eye-level close-up on a single massive foreground architectural detail wider than the subject, vast scenery softly blurred far below.";
        if (clip.prompt_zh?.trim()) {
          clip.prompt_zh = `${clip.prompt_zh.trim()} ${zhAnchor}`;
        }
        if (clip.prompt?.trim()) {
          clip.prompt = `${clip.prompt.trim()} ${enAnchor}`;
        }
      }
      affectedClipIdsSet.add(clip.clip_id);
      bump("校准小主体比例与参考图绑定");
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
      affectedClipIdsSet.add(clip.clip_id);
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
        affectedClipIdsSet.add(clip.clip_id);
        bump("清理英文对白泄漏");
      }
    } else if (issue.code === "SINGLE_SHOT_TIME_SPLIT") {
      if (clip.prompt_zh?.trim()) {
        clip.prompt_zh = stripTimeSplitsToSingleShot(clip.prompt_zh);
      }
      if (clip.prompt?.trim()) {
        clip.prompt = stripTimeSplitsToSingleShot(clip.prompt);
      }
      affectedClipIdsSet.add(clip.clip_id);
      bump("清理单镜时间切分");
    } else if (issue.code === "MONOTONOUS_RHYTHM") {
      const altFrames = clip.frames === 124 ? 73 : clip.frames === 73 ? 124 : clip.frames === 141 ? 73 : 124;
      clip.frames = altFrames;
      affectedClipIdsSet.add(clip.clip_id);
      bump("调节镜头帧数节奏");
    }
  }

  const affectedClipIds = Array.from(affectedClipIdsSet);
  if (createdAssetIds.length > 0) {
    markAssetsStale(state, createdAssetIds);
  }
  if (affectedClipIds.length > 0) {
    markClipsStale(state, affectedClipIds);
  }

  const after = auditProjectCinematicQuality(state, scope);
  const summary = Object.entries(counts).map(([k, v]) => `${k} ×${v}`);
  return {
    fixedCount,
    beforeScore: before.score,
    afterScore: after.score,
    createdAssetIds,
    affectedClipIds,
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
  state.stale_asset_ids = [...(snapshot.stale_asset_ids || [])];
  state.stale_clip_ids = [...(snapshot.stale_clip_ids || [])];
  return true;
}
