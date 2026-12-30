import type { ManifestAsset } from "./schema";

export type VisualStylePresetId =
  | "none"
  | "cinematic_live"
  | "paper_cut"
  | "stop_motion_puppet"
  | "hand_drawn_2d"
  | "ink_line_art"
  | "chinese_ink_wash"
  | "anime_cinematic"
  | "stylized_3d"
  | "custom";

export interface VisualStyleSlots {
  medium: string;
  palette: string;
  lighting: string;
  texture: string;
}

export const STYLE_SLOT_LIMITS = {
  medium: 20,
  palette: 18,
  lighting: 16,
  texture: 16,
} as const;

export const STYLE_SLOT_QUICK_TAGS: Readonly<Record<keyof VisualStyleSlots, readonly string[]>> = {
  medium: ["剪纸", "三维", "国风", "电影写实", "定格偶动画", "水彩手绘", "水墨", "日系动画"],
  palette: ["青绿", "朱红", "暖金", "黛青", "胶片自然色", "高对比冷暖", "克制低饱和"],
  lighting: ["暖金逆光", "柔雾景深", "丁达尔光", "棚拍侧光", "电影暗调", "自然日光"],
  texture: ["手工纸纤维", "金箔边", "35mm胶片", "毛毡织物", "宣纸肌理", "油画厚涂"],
} as const;

export function clampStyleSlots(slots?: Partial<VisualStyleSlots> | null): VisualStyleSlots {
  const s = slots || {};
  return {
    medium: String(s.medium || "").trim().slice(0, STYLE_SLOT_LIMITS.medium),
    palette: String(s.palette || "").trim().slice(0, STYLE_SLOT_LIMITS.palette),
    lighting: String(s.lighting || "").trim().slice(0, STYLE_SLOT_LIMITS.lighting),
    texture: String(s.texture || "").trim().slice(0, STYLE_SLOT_LIMITS.texture),
  };
}

export function composeConciseStyleZh(slots?: Partial<VisualStyleSlots> | null): string {
  const c = clampStyleSlots(slots);
  return [c.medium, c.palette, c.lighting, c.texture].filter(Boolean).join("｜");
}

export interface VisualStyleConfig {
  preset_id: VisualStylePresetId;
  enabled: boolean;
  name_zh: string;
  prompt_zh: string;
  prompt_en: string;
  slots?: VisualStyleSlots;
}

export interface VisualStylePresetDef {
  preset_id: Exclude<VisualStylePresetId, "none" | "custom">;
  name_zh: string;
  short_desc: string;
  slots: VisualStyleSlots;
  prompt_zh: string;
  prompt_en: string;
}

export const VISUAL_STYLE_PRESETS: readonly VisualStylePresetDef[] = [
  {
    preset_id: "cinematic_live",
    name_zh: "电影实拍写实",
    short_desc: "35mm 胶片质感、真实皮肤肌理与自然影调",
    slots: {
      medium: "电影实拍 + 写实",
      palette: "胶片自然色",
      lighting: "自然电影光影",
      texture: "35mm胶片颗粒",
    },
    prompt_zh: "电影实拍 + 写实｜胶片自然色｜自然电影光影｜35mm胶片颗粒",
    prompt_en:
      "Cinematic live-action 35mm film photography, natural color grading, physically grounded lighting, subtle film grain.",
  },
  {
    preset_id: "paper_cut",
    name_zh: "多层剪纸风格",
    short_desc: "立体纸雕阴影盒、手工纸张毛边与层叠景深",
    slots: {
      medium: "剪纸 + 三维 + 国风",
      palette: "青绿 + 朱红 + 暖金",
      lighting: "暖金逆光 + 柔雾景深",
      texture: "手工纸纤维 + 金箔边",
    },
    prompt_zh: "剪纸 + 三维 + 国风｜青绿 + 朱红 + 暖金｜暖金逆光 + 柔雾景深｜手工纸纤维 + 金箔边",
    prompt_en:
      "Layered paper-cut 3D Chinese animation style, vermilion, celadon and warm gold palette, warm rim light, handcrafted paper fibers and crisp cut edges.",
  },
  {
    preset_id: "stop_motion_puppet",
    name_zh: "定格偶动画风格",
    short_desc: "毛毡/黏土/木偶手作质感、微缩实景灯光",
    slots: {
      medium: "定格偶动画 + 微缩",
      palette: "暖调手作色",
      lighting: "微缩棚拍浅景深",
      texture: "毛毡 + 黏土手作",
    },
    prompt_zh: "定格偶动画 + 微缩｜暖调手作色｜微缩棚拍浅景深｜毛毡 + 黏土手作",
    prompt_en:
      "Handcrafted stop-motion puppet animation style, warm handmade palette, miniature practical lighting, tactile felt and matte clay texture.",
  },
  {
    preset_id: "hand_drawn_2d",
    name_zh: "手绘二维水彩风",
    short_desc: "手绘赛璐璐 + 水彩水粉笔触、温润手绘背景",
    slots: {
      medium: "手绘二维 + 水彩",
      palette: "温润绘本色",
      lighting: "柔和通透光影",
      texture: "水彩纸面笔触",
    },
    prompt_zh: "手绘二维 + 水彩｜温润绘本色｜柔和通透光影｜水彩纸面笔触",
    prompt_en:
      "Hand-drawn 2D watercolor animation style, warm storybook palette, soft luminous atmosphere, delicate ink outlines on watercolor paper.",
  },
  {
    preset_id: "ink_line_art",
    name_zh: "极简线条漫画风",
    short_desc: "干净锐利钢笔轮廓线、平涂色块与平面插画感",
    slots: {
      medium: "极简线条 + 漫画",
      palette: "克制低饱和平涂",
      lighting: "平面高反差",
      texture: "锐利钢笔墨线",
    },
    prompt_zh: "极简线条 + 漫画｜克制低饱和平涂｜平面高反差｜锐利钢笔墨线",
    prompt_en:
      "Clean graphic ink line art illustration style, restrained flat color blocks, crisp black pen contours, modern graphic novel aesthetic.",
  },
  {
    preset_id: "chinese_ink_wash",
    name_zh: "传统水墨丹青风",
    short_desc: "宣纸肌理、大面积意境留白与泼墨晕染",
    slots: {
      medium: "传统水墨 + 丹青",
      palette: "墨色 + 矿物淡彩",
      lighting: "东方意境留白",
      texture: "宣纸泼墨肌理",
    },
    prompt_zh: "传统水墨 + 丹青｜墨色 + 矿物淡彩｜东方意境留白｜宣纸泼墨肌理",
    prompt_en:
      "Traditional Chinese ink wash animation style, sumi-e ink with restrained mineral pigments, poetic negative space, textured xuan rice paper.",
  },
  {
    preset_id: "anime_cinematic",
    name_zh: "剧场版日系动画",
    short_desc: "高预算赛璐璐厚涂、通透光束与大气透视",
    slots: {
      medium: "剧场版日系动画",
      palette: "通透清亮冷暖",
      lighting: "丁达尔逆光",
      texture: "利落赛璐璐厚涂",
    },
    prompt_zh: "剧场版日系动画｜通透清亮冷暖｜丁达尔逆光｜利落赛璐璐厚涂",
    prompt_en:
      "Theatrical 2D anime film style, vibrant clear palette, luminous rim light and atmospheric shafts, crisp cel shading.",
  },
  {
    preset_id: "stylized_3d",
    name_zh: "风格化手绘 3D",
    short_desc: "《双城之战》式厚涂笔触 3D 渲染、戏剧化雕塑性光影",
    slots: {
      medium: "风格化手绘 3D",
      palette: "高对比冷暖",
      lighting: "戏剧化雕塑逆光",
      texture: "油画厚涂笔触",
    },
    prompt_zh: "风格化手绘 3D｜高对比冷暖｜戏剧化雕塑逆光｜油画厚涂笔触",
    prompt_en:
      "Stylized painterly 3D animation style, bold warm-versus-cool contrast, dramatic sculpted rim lighting, visible oil-paint brushwork.",
  },
] as const;

export function createDefaultVisualStyle(): VisualStyleConfig {
  return {
    preset_id: "none",
    enabled: false,
    name_zh: "未锁定（随提示词自由发挥）",
    prompt_zh: "",
    prompt_en: "",
    slots: { medium: "", palette: "", lighting: "", texture: "" },
  };
}

export function createVisualStyleFromPreset(presetId: VisualStylePresetId): VisualStyleConfig {
  if (presetId === "none") {
    return createDefaultVisualStyle();
  }
  if (presetId === "custom") {
    return {
      preset_id: "custom",
      enabled: true,
      name_zh: "自定义画面风格",
      prompt_zh: "",
      prompt_en: "",
      slots: { medium: "", palette: "", lighting: "", texture: "" },
    };
  }
  const found = VISUAL_STYLE_PRESETS.find((p) => p.preset_id === presetId);
  if (!found) return createDefaultVisualStyle();
  return {
    preset_id: found.preset_id,
    enabled: true,
    name_zh: found.name_zh,
    prompt_zh: found.prompt_zh,
    prompt_en: found.prompt_en,
    slots: { ...found.slots },
  };
}

const STUDIO_ENV_TERM_RE =
  /\b(?:landscape(?:s)?|mountain(?:s)?|hill(?:s)?|peak(?:s)?|scenery|scenic|environment(?:al|s)?|world(?:s)?|diorama(?:s)?|shadow\s+box(?:es)?|background(?:s)?|sky|skies|cloud(?:s)?|mist(?:y)?|fog(?:gy)?|pavilion(?:s)?|palace(?:s)?|temple(?:s)?|architecture|architectural|building(?:s)?|forest(?:s)?|river(?:s)?|valley(?:s)?|cityscape(?:s)?|room(?:s)?|interior(?:s)?|exterior(?:s)?|miniature\s+set(?:s)?|depth\s+of\s+field|atmospheric\s+perspective)\b/gi;

const SHADOW_PUPPET_HUMAN_TRIGGER_RE = /\b(?:chinese\s+)?shadow[- ]puppet(?:ry|s)?\b/gi;

function neutralizePuppetActorTrigger(styleEn: string): string {
  return (styleEn || "").replace(SHADOW_PUPPET_HUMAN_TRIGGER_RE, "translucent layered Chinese paper-cut craft");
}

export function sanitizeStyleForIsolatedSubject(styleEn: string): string {
  return neutralizePuppetActorTrigger(styleEn)
    .replace(STUDIO_ENV_TERM_RE, "")
    .replace(/\b(?:with|and|of|in|on|over|under|through|against)\s*(?=[,.;]|$)/gi, "")
    .replace(/,\s*,+/g, ",")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s,;]+|[\s,;]+$/g, "")
    .trim();
}

export function applyVisualStyleToPrompt(
  prompt: string,
  style?: VisualStyleConfig | null,
  kind: "asset" | "clip" | "character" | "prop" | "scene" | "voice" = "asset",
): string {
  const raw = (prompt || "").trim();
  if (!raw || !style || !style.enabled || kind === "voice") return raw;
  const styleEn = (style.prompt_en || "").trim();
  if (!styleEn) return raw;

  if (kind === "character" || kind === "prop") {
    const cleanBase = stripVisualStylePrefix(raw);
    if (!cleanBase) return raw;
    const subjectStyle = sanitizeStyleForIsolatedSubject(styleEn) || styleEn;
    const studioSuffix = `[Subject Craft & Material Style ONLY (apply exclusively to the subject body): ${subjectStyle}. STRICT BACKGROUND OVERRIDE: completely empty flat uniform solid neutral studio cyclorama backdrop only, isolated subject.]`;
    return `${cleanBase} ${studioSuffix}`;
  }

  if (kind === "scene") {
    const cleanBase = stripVisualStylePrefix(raw);
    const safeSceneStyle = neutralizePuppetActorTrigger(styleEn);
    const hasHumanIntent = /\b(?:crowd|people|villagers?|soldiers?|pedestrians?|person|woman|man)\b/i.test(cleanBase);
    const emptyGuard = hasHumanIntent
      ? ""
      : " Empty uninhabited architectural and landscape vista, pure environment only.";
    return `[Visual Style: ${safeSceneStyle}] ${cleanBase}${emptyGuard}`;
  }

  const marker = `[Visual Style: ${styleEn}]`;
  if (raw.includes(marker) || raw.toLowerCase().includes(styleEn.toLowerCase())) {
    return raw;
  }

  if (kind === "clip") {
    const headerMatch = /^integrated_multimodal_description:\s*\r?\n?/i.exec(raw);
    if (headerMatch) {
      const header = headerMatch[0];
      const rest = raw.slice(header.length);
      return `${header}${marker}\n${rest}`;
    }
  }

  return `${marker} ${raw}`;
}

export interface CharacterFaceLockRef {
  partnerAssetId: string;
  refRelPath: string;
  direction: "detail_to_turnaround" | "turnaround_to_detail";
}

export function resolveCharacterFaceLockRef(
  asset: Pick<ManifestAsset, "asset_id" | "type">,
  mediaAssets: Record<string, { approved?: string | null }> | undefined,
): CharacterFaceLockRef | null {
  if (!mediaAssets || asset.type !== "character") return null;
  const isDetail = /_detail$/i.test(asset.asset_id);
  const partnerId = isDetail
    ? asset.asset_id.replace(/_detail$/i, "")
    : `${asset.asset_id}_detail`;
  const partnerApproved = mediaAssets[partnerId]?.approved;
  if (!partnerApproved) return null;
  return {
    partnerAssetId: partnerId,
    refRelPath: partnerApproved,
    direction: isDetail ? "turnaround_to_detail" : "detail_to_turnaround",
  };
}

export function createCharacterDetailAsset(charAsset: ManifestAsset): ManifestAsset {
  const baseId = charAsset.asset_id.replace(/_detail$/i, "");
  const detailId = `${baseId}_detail`;
  const displayName = charAsset.name || baseId;
  const cleanEnDesc = (charAsset.prompt || "")
    .replace(/Character turnaround reference sheet[^.]*\./gi, "")
    .replace(/Full-body turnaround character sheet[^.]*\./gi, "")
    .trim();
  const cleanZhDesc = (charAsset.prompt_zh || "").trim();

  return {
    asset_id: detailId,
    name: `${displayName} · 面部定妆特写`,
    type: "character",
    tier: "hero",
    status: "pending",
    prompt_zh: `主体高清面部特写定妆照（头部正面近景，聚焦清晰五官、眼神与表面纹理细节，纯中性浅灰无缝棚拍背景，严禁出现无关人物，用于锁脸参考）。${cleanZhDesc ? `主体特征：${cleanZhDesc}` : ""}`.trim(),
    prompt: `High-detail tight frontal close-up portrait of the subject's head and upper body centered in frame, sharp eyes and surface material texture, clean flat neutral light-gray studio cyclorama backdrop, soft even key lighting for identity lock reference (match the exact species/form of the subject described below). ${cleanEnDesc}`.trim(),
    prompt_zh_dirty: false,
    output_rel_path: `01_assets/${detailId}.png`,
    candidate_prefix: `01_assets/_candidates/${detailId}`,
  };
}

export function sortAssetsForFaceFirstGeneration(assets: ManifestAsset[]): ManifestAsset[] {
  return [...assets].sort((a, b) => {
    const rank = (item: ManifestAsset): number => {
      if (item.type === "character" && /_detail$/i.test(item.asset_id)) return 0;
      if (item.type === "character") return 1;
      if (item.type === "scene") return 2;
      return 3;
    };
    return rank(a) - rank(b);
  });
}

const EN_STYLE_PREFIX_RE = /^\[Visual Style:\s*[^\]]*\]\s*/i;
const EN_SUBJECT_STYLE_SUFFIX_RE = /\s*\[Subject Craft & Material Style ONLY[^\]]*\]\s*$/i;
const ZH_STYLE_PREFIX_RE = /^【画风锁：[^】]*】\s*/;

export function stripVisualStylePrefix(text: string): string {
  return (text || "")
    .trim()
    .replace(EN_STYLE_PREFIX_RE, "")
    .replace(EN_SUBJECT_STYLE_SUFFIX_RE, "")
    .replace(ZH_STYLE_PREFIX_RE, "")
    .trim();
}

export function syncVisualStyleToAssets(
  assets: ManifestAsset[],
  style?: VisualStyleConfig | null,
): number {
  let updated = 0;
  for (const asset of assets) {
    if (asset.type === "voice") continue;

    const cleanEn = stripVisualStylePrefix(asset.prompt || "");
    const cleanZh = stripVisualStylePrefix(asset.prompt_zh || "");

    if (style?.enabled && style.prompt_en?.trim()) {
      asset.prompt = applyVisualStyleToPrompt(cleanEn || asset.name || asset.asset_id, style, asset.type);
    } else if (cleanEn) {
      asset.prompt = cleanEn;
    }

    if (style?.enabled && (style.prompt_zh?.trim() || style.name_zh?.trim())) {
      const zhLabel = (style.name_zh || style.prompt_zh).trim();
      const zhPrefix = `【画风锁：${zhLabel}】`;
      asset.prompt_zh = cleanZh ? `${zhPrefix}${cleanZh}` : `${zhPrefix}${asset.name || asset.asset_id}`;
    } else if (cleanZh) {
      asset.prompt_zh = cleanZh;
    }

    asset.prompt_zh_dirty = false;
    updated += 1;
  }
  return updated;
}

const VIDEO_STYLE_NOISE_SENTENCE_RE =
  /strictly\s+unified|abstract\s+emotion|one\s+shot\s+one\s+primary|head\s+tilt|open\s+beak|lowering\s+head|blink|no\s+smooth\s+cg|no\s+real-?world|no\s+plastic|no\s+digital|never\s+neon|never\s+garish|never\s+glaring/i;

/**
 * Distills a potentially 350-word art-direction memo into a sharp <=220-char pure visual-medium phrase
 * so MiniMax-H3 video DiT keeps >=80% attention on the actual shot action and motion.
 */
export function compressVisualStyleForVideo(style?: VisualStyleConfig | null): string {
  if (!style || !style.enabled) return "";
  const raw = (style.prompt_en || "").trim();
  if (!raw) return "";

  const cleaned = raw
    .replace(/^unified\s+cinematic\s+art-direction\s+lock[^:]*:\s*/i, "")
    .replace(/\bsole\s+medium\s+is\s+/gi, "")
    .replace(/\bcolor\s+system\s*:\s*/gi, "")
    .replace(/\b\d+\s*[–\-~]\s*\d+\s*%\s*(?:of\s+frame)?/gi, "")
    .replace(/\b\d+\s*%\s*(?:of\s+frame)?/gi, "")
    .replace(/\([^)]*\)/g, "")
    .trim();

  const clauses = cleaned
    .split(/[.;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6 && !VIDEO_STYLE_NOISE_SENTENCE_RE.test(s));

  let result = "";
  for (const clause of clauses) {
    const candidate = result ? `${result}, ${clause}` : clause;
    if (candidate.length <= 215) {
      result = candidate;
    } else {
      break;
    }
  }
  if (!result) {
    result = cleaned.slice(0, 215).trim();
  }
  return result.replace(/[,\s;]+$/, "").trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Compiles a raw clip prompt into a clean, single-shot, reference-grounded MiniMax-H3 video prompt:
 * 1. Replaces bloated [Visual Style: ...] essay with concise <=220-char visual-medium lock.
 * 2. Strips [Shot 1]/[Shot 2]/[Shot 3] multi-cut tags into continuous single-shot prose.
 * 3. Replaces raw code asset IDs (e.g. `(sparrow_main)`) with natural reference image indices (`(reference image 1)`).
 * 4. Prepends keyframe continuity lock when driving from an approved M_A first-frame keyframe.
 */
export function compileCleanVideoPromptForH3(
  rawPrompt: string,
  options?: {
    refAssets?: Array<Pick<ManifestAsset, "asset_id" | "name">>;
    style?: VisualStyleConfig | null;
    hasKeyframe?: boolean;
  },
): string {
  let text = (rawPrompt || "").trim();
  if (!text) return "";

  // 1. Strip any existing bloated [Visual Style: ...] block anywhere in the prompt
  text = text.replace(/\[Visual Style:\s*[^\]]*\]\s*/gi, "");

  // 2. Strip [Shot 1] / [Shot 2] / [Shot 3] multi-cut tags to prevent 3-second jump cuts
  text = text.replace(/\[Shot\s*\d+\]\s*/gi, "");

  // 3. Ground code asset IDs -> natural `reference image N` matching exact Ref2VA input slot order
  const offset = options?.hasKeyframe ? 1 : 0;
  const refs = options?.refAssets || [];
  refs.forEach((asset, idx) => {
    if (!asset?.asset_id) return;
    const slotNum = idx + 1 + offset;
    const escapedId = escapeRegExp(asset.asset_id);
    // Replace parenthesized `(asset_id)` or bare word `asset_id`
    const parenRe = new RegExp(`\\(\\s*${escapedId}\\s*\\)`, "gi");
    const bareRe = new RegExp(`\\b${escapedId}\\b`, "gi");
    text = text.replace(parenRe, `(reference image ${slotNum})`);
    text = text.replace(bareRe, `reference image ${slotNum}`);
  });

  // Clean up excessive blank lines inside description
  text = text.replace(/\n{3,}/g, "\n").trim();

  // 4. Build concise prefix (keyframe lock + slim <=220-char visual style)
  const prefixParts: string[] = [];
  if (options?.hasKeyframe) {
    prefixParts.push(
      "Animate seamlessly from reference image 1 preserving its exact composition, scale, and lighting.",
    );
  }
  const slimStyle = compressVisualStyleForVideo(options?.style);
  if (slimStyle) {
    prefixParts.push(`[Style: ${slimStyle}]`);
  }
  const prefix = prefixParts.join(" ");

  if (!prefix) return text;

  const headerMatch = /^(integrated_multimodal_description:\s*\r?\n?)/i.exec(text);
  if (headerMatch) {
    const header = headerMatch[1];
    const rest = text.slice(header.length).trim();
    return `${header}${prefix}\n${rest}`;
  }
  return `${prefix} ${text}`;
}
