import type { ConceptEngine, StyleAnchorsState, StyleTargetMode } from "./conceptBridge";

export interface ImageEngineSpec {
  id: ConceptEngine;
  label: string;
  badge: string;
  sublabel: string;
  protocolName: string;
  supportsRefs: boolean;
  maxRefs: number;
  defaultSteps: number;
  guidance: number;
}

export const IMAGE_ENGINE_SPECS: readonly ImageEngineSpec[] = [
  {
    id: "flux2_dev",
    label: "🏆 FLUX.2 [dev]",
    badge: "FLUX.2",
    sublabel: "32B 最高画质 · 多图参考",
    protocolName: "BFL FLUX.2 官方自然语言协议",
    supportsRefs: true,
    maxRefs: 6,
    defaultSteps: 28,
    guidance: 3.5,
  },
  {
    id: "z_image_turbo",
    label: "⚡ Z-Image-Turbo",
    badge: "Z-Turbo",
    sublabel: "~18秒极速抽卡",
    protocolName: "通义 Z-Image-Turbo 官方正向边界协议",
    supportsRefs: false,
    maxRefs: 0,
    defaultSteps: 8,
    guidance: 1.0,
  },
  {
    id: "minimax_h3",
    label: "🎨 MiniMax-H3",
    badge: "H3",
    sublabel: "视频同源 · 锁脸参考",
    protocolName: "MiniMax-H3-Image 官方电影自然段协议",
    supportsRefs: true,
    maxRefs: 4,
    defaultSteps: 6,
    guidance: 1.0,
  },
] as const;

export function getImageEngineSpec(engine: ConceptEngine): ImageEngineSpec {
  return IMAGE_ENGINE_SPECS.find((s) => s.id === engine) || IMAGE_ENGINE_SPECS[0];
}

export function getOfficialPromptSystemPrompt(
  engine: ConceptEngine,
  options?: { hasRefs?: boolean },
): string {
  if (engine === "flux2_dev") {
    const refRule = options?.hasRefs
      ? "5. Multi-reference conditioning is ACTIVE: explicitly describe how the subject, outfit, or style from the reference image(s) integrates into the new scene and pose."
      : "5. Establish clear foreground, midground, and background depth with natural camera framing.";
    return [
      "You are an official FLUX.2 [dev] (Black Forest Labs, Mistral 3 Small encoder) image prompt compiler.",
      "Turn the user's Chinese creative brief into ONE fluent, richly descriptive English paragraph written from an observer's perspective describing the finished image.",
      "Official FLUX.2 rules:",
      "1. NEVER use legacy SDXL quality buzzwords or comma tag lists (forbid: masterpiece, best quality, 8k, ultra detailed, trending on artstation).",
      "2. Preserve every fixed user detail verbatim: exact text inside double quotes (\" \"), exact Hex color codes (e.g. #C83E2B), counts, positions, and material craft.",
      "3. Describe sequentially: camera framing & composition -> main subject & pose -> environment & spatial depth -> definitive lighting & color palette -> tactile surface textures & rendering medium.",
      "4. If the user provides negative constraints (things to avoid), weave them naturally as positive visual boundaries or concise exclusion clauses rather than legacy negative tag weights.",
      refRule,
      "Output ONLY the final English paragraph with no markdown fences, titles, or explanations.",
    ].join("\n");
  }

  if (engine === "z_image_turbo") {
    return [
      "You are an official Z-Image-Turbo (Tongyi-MAI 6B S3-DiT, 8-step CFG 1.0) image prompt compiler.",
      "Convert the user's Chinese brief into ONE clear, concrete, descriptive English paragraph.",
      "Official Z-Image-Turbo rules:",
      "1. Z-Image-Turbo runs at CFG 1.0 without traditional negative prompt weighting. Convert any user negative constraints into explicit POSITIVE boundary descriptions (e.g. 'clean uncluttered background', 'anatomically accurate proportions', 'pure visual frame free of logos or text').",
      "2. NEVER use legacy SDXL buzzwords (masterpiece, best quality, 8k). Use concrete camera angle, composition verbs, lighting direction, and tactile material words.",
      "3. Wrap any intentional rendered text strictly in double quotes (\" \") and keep surrounding background clean.",
      "Output ONLY the final English paragraph with no markdown or labels.",
    ].join("\n");
  }

  return [
    "You are an official MiniMax-H3-Image (Qwen3-VL 32B encoder) cinematic concept prompt compiler.",
    "Translate and adapt the user's Chinese visual description into ONE fluent, cinematic English natural-language paragraph.",
    "Rules:",
    "1. Preserve exact art medium, color palette, lighting, framing, and true architectural/subject scale.",
    "2. Never output comma-tag soup or video shot tags ([Shot 1]/[Shot 2]).",
    "3. Keep any negative constraints expressed clearly at the end as clean visual exclusions.",
    "Output ONLY the final English paragraph with no markdown or commentary.",
  ].join("\n");
}

export function buildOfficialPromptUserMessage(
  engine: ConceptEngine,
  input: { promptZh: string; negativeZh?: string; refCount?: number },
): string {
  const spec = getImageEngineSpec(engine);
  const parts = [
    `目标模型：${spec.label}（${spec.protocolName}）`,
    `用户中文画面描述：\n${(input.promptZh || "").trim()}`,
  ];
  if (input.negativeZh && input.negativeZh.trim()) {
    parts.push(`用户明确要求避开/不要出现的元素：\n${input.negativeZh.trim()}`);
  }
  if (input.refCount && input.refCount > 0) {
    parts.push(`当前已挂载参考图数量：${input.refCount} 张（请在提示词中自然承接参考图主体/材质一致性）。`);
  }
  return parts.join("\n\n");
}

const LEGACY_SDXL_BUZZWORDS_RE =
  /\b(?:masterpiece|best quality|worst quality|lowres|8k|4k uhd|ultra[- ]?detailed|highly detailed|trending on artstation|award[- ]?winning)\b\s*,?\s*/gi;

export function sanitizeCompiledPromptForEngine(
  engine: ConceptEngine,
  rawEn: string,
): string {
  let text = String(rawEn || "").trim();
  text = text.replace(/^```[a-zA-Z0-9_-]*\s*\r?\n?/i, "").replace(/\r?\n?```\s*$/i, "").trim();
  if (engine === "flux2_dev" || engine === "z_image_turbo") {
    text = text.replace(LEGACY_SDXL_BUZZWORDS_RE, "");
  }
  return text
    .replace(/^[\s,.;:]+/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function getOfficialEditSystemPrompt(): string {
  return [
    "You are an official Qwen-Image-Edit (Alibaba Qwen-Image-Edit-2511) editing instruction compiler.",
    "Rewrite the user's Chinese local image editing request into ONE concise, unambiguous English editing instruction.",
    "Official Qwen-Image-Edit rules:",
    "1. Specify ONLY the exact object, region, attribute, or text to add, replace, recolor, or remove.",
    "2. Wrap any literal text to render or replace strictly in double quotes (\"...\") and preserve exact Chinese or English characters when requested.",
    "3. End with an explicit preservation anchor such as 'Keep everything else unchanged' so lighting, camera angle, subject identity, and untouched background stay locked.",
    "4. Do NOT invent unrequested changes, style shifts, or legacy SDXL buzzwords.",
    "Output ONLY the final editing instruction with no markdown fences or commentary.",
  ].join("\n");
}

export function buildOfficialEditUserMessage(editZh: string): string {
  return [
    "目标模型：Qwen-Image-Edit-2511（4步极速定向修图/改字）",
    `用户中文修图指令：\n${String(editZh || "").trim()}`,
  ].join("\n\n");
}

export interface ComposeStyleAnchorInput {
  basePrompt: string;
  engine: ConceptEngine;
  anchors: StyleAnchorsState;
  subjectRefRelPaths: string[];
  targetMode?: StyleTargetMode;
}

export interface ComposeStyleAnchorResult {
  finalPrompt: string;
  finalRefRelPaths: string[];
  anchorCount: number;
}

export function composeStyleAnchorExecution(
  input: ComposeStyleAnchorInput,
): ComposeStyleAnchorResult {
  const cleanBase = String(input.basePrompt || "").trim();
  const spec = getImageEngineSpec(input.engine);
  const subjectRefs = (input.subjectRefRelPaths || []).map((p) => String(p || "").trim()).filter(Boolean);

  if (!spec.supportsRefs) {
    return { finalPrompt: cleanBase, finalRefRelPaths: [], anchorCount: 0 };
  }

  const anchors = input.anchors;
  const texPath = anchors?.enabled && anchors.texture?.relPath ? anchors.texture.relPath.trim() : "";
  const colPath = anchors?.enabled && anchors.color?.relPath ? anchors.color.relPath.trim() : "";

  const orderedAnchors: Array<{ slot: "texture" | "color"; path: string }> = [];
  if (texPath) orderedAnchors.push({ slot: "texture", path: texPath });
  if (colPath && colPath !== texPath) orderedAnchors.push({ slot: "color", path: colPath });

  if (orderedAnchors.length === 0) {
    const dedupSubjects = Array.from(new Set(subjectRefs)).slice(0, spec.maxRefs);
    return { finalPrompt: cleanBase, finalRefRelPaths: dedupSubjects, anchorCount: 0 };
  }

  const anchorPathSet = new Set(orderedAnchors.map((a) => a.path));
  const extraSubjects = Array.from(new Set(subjectRefs)).filter((p) => !anchorPathSet.has(p));
  const finalRefs = [...orderedAnchors.map((a) => a.path), ...extraSubjects].slice(0, spec.maxRefs);
  const anchorCount = orderedAnchors.length;
  const subjectStartIdx = anchorCount + 1;
  const hasSubjectRefs = finalRefs.length > anchorCount;

  const anchorClauses: string[] = [];
  orderedAnchors.forEach((a, i) => {
    const imgNum = i + 1;
    if (a.slot === "texture") {
      anchorClauses.push(
        `strictly inherit the artistic medium, handcrafted material craft, surface texture, and brushwork from Image ${imgNum}`,
      );
    } else {
      anchorClauses.push(
        `strictly match the color palette, tonal harmony, and lighting atmosphere from Image ${imgNum}`,
      );
    }
  });
  const styleJoin = anchorClauses.join("; ");
  const mode: StyleTargetMode = input.targetMode || anchors.targetMode || "new_scene";

  let directive = "";
  if (mode === "character_turnaround") {
    const identityClause = hasSubjectRefs
      ? `Preserve the exact facial features, hairstyle, proportions, and costume identity from Image ${subjectStartIdx}${finalRefs.length > subjectStartIdx ? `-${finalRefs.length}` : ""}. `
      : "";
    directive =
      `[Style Anchor Protocol] ${styleJoin}. ${identityClause}` +
      `Completely ignore and discard any background scenery or camera composition from Image 1${anchorCount > 1 ? "-2" : ""}. ` +
      `Render a clean, evenly lit full-body character three-view turnaround sheet (front, side, and back views side-by-side) on a solid neutral studio background with zero clutter. `;
  } else if (mode === "new_scene") {
    const subjectClause = hasSubjectRefs
      ? `Incorporate the subject/prop design from Image ${subjectStartIdx}${finalRefs.length > subjectStartIdx ? `-${finalRefs.length}` : ""}. `
      : "";
    directive =
      `[Style Anchor Protocol] ${styleJoin}. ${subjectClause}` +
      `Do NOT copy the subjects, characters, or camera layout of Image 1${anchorCount > 1 ? "-2" : ""} — discard the anchor composition completely and compose a brand-new scene/prop as described: `;
  } else {
    directive = `[Style Anchor Protocol] ${styleJoin}, while naturally evolving the scene and references as described: `;
  }

  return {
    finalPrompt: `${directive}${cleanBase}`.trim(),
    finalRefRelPaths: finalRefs,
    anchorCount,
  };
}
