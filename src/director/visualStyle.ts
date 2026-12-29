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

export interface VisualStyleConfig {
  preset_id: VisualStylePresetId;
  enabled: boolean;
  name_zh: string;
  prompt_zh: string;
  prompt_en: string;
}

export interface VisualStylePresetDef {
  preset_id: Exclude<VisualStylePresetId, "none" | "custom">;
  name_zh: string;
  short_desc: string;
  prompt_zh: string;
  prompt_en: string;
}

export const VISUAL_STYLE_PRESETS: readonly VisualStylePresetDef[] = [
  {
    preset_id: "cinematic_live",
    name_zh: "电影实拍写实",
    short_desc: "35mm 胶片质感、真实皮肤肌理与自然影调",
    prompt_zh: "电影实拍写实风格，35mm 胶片颗粒质感，自然皮肤毛孔与织物纹理，电影级光学景深与真实物理光影。",
    prompt_en:
      "Cinematic live-action film photography, 35mm anamorphic lens, natural skin pores and tactile fabric weave, physically grounded lighting, subtle film grain, consistent theatrical color grading.",
  },
  {
    preset_id: "paper_cut",
    name_zh: "多层剪纸风格",
    short_desc: "立体纸雕阴影盒、手工纸张毛边与层叠景深",
    prompt_zh: "多层立体剪纸与纸雕动画风格，手工宣纸与卡纸纤维纹理，清晰剪裁纸边与层叠投影景深，温暖棚拍侧逆光。",
    prompt_en:
      "Layered paper-cut shadow box animation style, handcrafted textured cardstock and matte paper fibers, crisp cut-paper edges with physical multi-plane drop shadows, tactile craft lighting, zero photorealistic skin.",
  },
  {
    preset_id: "stop_motion_puppet",
    name_zh: "定格偶动画风格",
    short_desc: "毛毡/黏土/木偶手作质感、微缩实景灯光",
    prompt_zh: "定格偶动画风格，手工毛毡、陶土与细布缝制人偶质感，可见细微手作指印与织物毛绒，微缩实景棚拍浅景深。",
    prompt_en:
      "Handcrafted stop-motion puppet animation style, tactile felt, matte clay and stitched fabric miniature figures, subtle handmade surface imperfections, miniature practical set lighting, shallow macro depth of field.",
  },
  {
    preset_id: "hand_drawn_2d",
    name_zh: "手绘二维水彩风",
    short_desc: "手绘赛璐璐 + 水彩水粉笔触、温润手绘背景",
    prompt_zh: "手绘二维动画与水彩水粉风格，细腻铅笔与墨线轮廓，通透水彩晕染上色，温润手绘纸面肌理与绘本光影。",
    prompt_en:
      "Hand-drawn 2D cel and watercolor animation style, expressive delicate ink outlines, painterly gouache and watercolor wash shading on cold-press paper texture, warm storybook atmosphere.",
  },
  {
    preset_id: "ink_line_art",
    name_zh: "极简线条漫画风",
    short_desc: "干净锐利钢笔轮廓线、平涂色块与平面插画感",
    prompt_zh: "极简线条与钢笔速写漫画风格，干净锐利的黑色单线轮廓，克制的低饱和平涂色块与网点排线，现代平面插画美学。",
    prompt_en:
      "Clean graphic ink line art illustration style, bold crisp black pen contour lines, restrained flat cel color blocks with subtle cross-hatching, modern European graphic novel aesthetic.",
  },
  {
    preset_id: "chinese_ink_wash",
    name_zh: "传统水墨丹青风",
    short_desc: "宣纸肌理、大面积意境留白与泼墨晕染",
    prompt_zh: "传统中式水墨丹青动画风格，生宣纸纤维肌理，浓淡枯湿毛笔笔触与泼墨晕染，克制矿物颜料点染与东方留白意境。",
    prompt_en:
      "Traditional Chinese ink wash painting animation style, textured xuan rice paper grain, expressive sumi-e ink gradients and dry-brush calligraphy strokes, restrained mineral pigment accents, poetic negative space.",
  },
  {
    preset_id: "anime_cinematic",
    name_zh: "剧场版日系动画",
    short_desc: "高预算赛璐璐厚涂、通透光束与大气透视",
    prompt_zh: "高预算剧场版日系二维动画风格，利落赛璐璐明暗交界与通透逆光发丝，丰富云层与大气丁达尔光影。",
    prompt_en:
      "High-budget theatrical 2D anime film style, crisp cel shading with luminous rim lighting, detailed atmospheric perspective, rich painterly backgrounds, clean anime character linework.",
  },
  {
    preset_id: "stylized_3d",
    name_zh: "风格化手绘 3D",
    short_desc: "《双城之战》式厚涂笔触 3D 渲染、戏剧化雕塑性光影",
    prompt_zh: "风格化手绘笔触 3D 动画风格，油画厚涂贴图与锐利体块明暗，戏剧化冷暖对比光影，极具电影雕塑质感。",
    prompt_en:
      "Stylized painterly 3D animation style, visible oil-paint brushwork baked onto sculpted forms, bold graphic shadow shapes, dramatic warm-versus-cool rim lighting, Arcane-inspired art direction.",
  },
] as const;

export function createDefaultVisualStyle(): VisualStyleConfig {
  return {
    preset_id: "none",
    enabled: false,
    name_zh: "未锁定（随提示词自由发挥）",
    prompt_zh: "",
    prompt_en: "",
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
  };
}

const STUDIO_ENV_TERM_RE =
  /\b(?:landscape(?:s)?|mountain(?:s)?|hill(?:s)?|peak(?:s)?|scenery|scenic|environment(?:al|s)?|world(?:s)?|diorama(?:s)?|shadow\s+box(?:es)?|background(?:s)?|sky|skies|cloud(?:s)?|mist(?:y)?|fog(?:gy)?|pavilion(?:s)?|palace(?:s)?|temple(?:s)?|architecture|architectural|building(?:s)?|forest(?:s)?|river(?:s)?|valley(?:s)?|cityscape(?:s)?|room(?:s)?|interior(?:s)?|exterior(?:s)?|miniature\s+set(?:s)?|depth\s+of\s+field|atmospheric\s+perspective)\b/gi;

export function sanitizeStyleForIsolatedSubject(styleEn: string): string {
  return (styleEn || "")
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
    prompt_zh: `角色高清面部特写定妆照（头肩正面近景，聚焦清晰五官、眼神、发型与皮肤细节，自然中性棚拍浅灰背景，用于锁脸参考）。${cleanZhDesc ? `角色特征：${cleanZhDesc}` : ""}`.trim(),
    prompt: `High-detail close-up portrait headshot of the character, head-and-shoulders front view centered in frame, sharp facial features, clear eyes, hair texture and collar details, clean neutral light-gray studio background, soft key lighting for face identity reference. ${cleanEnDesc}`.trim(),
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
