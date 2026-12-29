import type { GenrePreset, HardwareTier } from "../schema";

import baseCraftMd from "./base_craft.md?raw";
import commercialEcomMd from "./genres/commercial_ecom.md?raw";
import commercialTvcMd from "./genres/commercial_tvc.md?raw";
import filmMd from "./genres/film.md?raw";
import shortDramaMd from "./genres/short_drama.md?raw";
import tvSeriesMd from "./genres/tv_series.md?raw";
import coCreateMd from "./stages/co_create.md?raw";
import scriptWriteMd from "./stages/script_write.md?raw";
import visualCraftMd from "./stages/visual_craft.md?raw";
import artDirectorMd from "./specialists/art_director.md?raw";
import cinematographerMd from "./specialists/cinematographer.md?raw";
import continuityGatekeeperMd from "./specialists/continuity_gatekeeper.md?raw";
import h3CompilerMd from "./specialists/h3_compiler.md?raw";
import storyCriticMd from "./specialists/story_critic.md?raw";

export const SKILL_STAGES = ["co_create", "script_write", "visual_craft"] as const;
export type SkillStage = (typeof SKILL_STAGES)[number];

export const SPECIALIST_SKILL_IDS = [
  "story_critic",
  "art_director",
  "cinematographer",
  "continuity_gatekeeper",
  "h3_compiler",
] as const;
export type SpecialistSkillId = (typeof SPECIALIST_SKILL_IDS)[number];

export interface SpecialistSkillMeta {
  id: SpecialistSkillId;
  label: string;
  roleSummary: string;
  content: string;
}

const SPECIALIST_SKILL_MAP: Record<SpecialistSkillId, SpecialistSkillMeta> = {
  story_critic: {
    id: "story_critic",
    label: "Skill 1 · 剧作与共鸣审片官",
    roleSummary: "高分电影欲望阻力、信息差、潜台词与情绪弧线审稿",
    content: storyCriticMd.trim(),
  },
  art_director: {
    id: "art_director",
    label: "Skill 2 · 电影美术总监",
    roleSummary: "资产设定集级材质/磨损/光比/焦段与先定脸再出三视图",
    content: artDirectorMd.trim(),
  },
  cinematographer: {
    id: "cinematographer",
    label: "Skill 3 · 电影摄影指导",
    roleSummary: "6要素运镜调度、推拉摇移升降跟焦与三段动作时间轴",
    content: cinematographerMd.trim(),
  },
  continuity_gatekeeper: {
    id: "continuity_gatekeeper",
    label: "Skill 4 · 剪辑与连续性审片官",
    roleSummary: "渲染前拦截固定镜头堆叠、缺场景参考与轴线/旁白问题",
    content: continuityGatekeeperMd.trim(),
  },
  h3_compiler: {
    id: "h3_compiler",
    label: "Skill 5 · H3 音画自然段编译器",
    roleSummary: "中文描述+画风锁+中文旁白编译为 MiniMax-H3 英文自然段与三段式 IR",
    content: h3CompilerMd.trim(),
  },
};

export function listSpecialistSkills(): SpecialistSkillMeta[] {
  return SPECIALIST_SKILL_IDS.map((id) => SPECIALIST_SKILL_MAP[id]);
}

export function composeSpecialistSystemPrompt(input: {
  specialist: SpecialistSkillId;
  genre: GenrePreset;
  livingSpec?: LivingSpecContext | null;
  customSkill?: string | null;
  schemaInstruction?: string | null;
}): string {
  const g = GENRE_SKILL_MAP[input.genre] || GENRE_SKILL_MAP.commercial_tvc;
  const spec = SPECIALIST_SKILL_MAP[input.specialist];
  const parts: string[] = [g.content, spec.content];

  if (input.livingSpec) {
    const specLines: string[] = [];
    if (input.livingSpec.title?.trim()) specLines.push(`- 标题：${input.livingSpec.title.trim()}`);
    if (input.livingSpec.genre_preset) specLines.push(`- 体裁：${input.livingSpec.genre_preset}`);
    if (input.livingSpec.hardware_tier) {
      const aspect = input.livingSpec.genre_preset === "short_drama" ? "9:16 竖屏" : "16:9 横屏";
      specLines.push(`- 硬件档位与画幅：${input.livingSpec.hardware_tier} / ${aspect}`);
    }
    if (input.livingSpec.creative_brief?.trim()) {
      specLines.push(`- 创意简报：${input.livingSpec.creative_brief.trim()}`);
    }
    if (specLines.length > 0) {
      parts.push(`# 当前项目 Living Spec\n${specLines.join("\n")}`);
    }
  }

  if (input.schemaInstruction?.trim()) {
    parts.push(`# 输出格式约束\n${input.schemaInstruction.trim()}`);
  }

  const custom = (input.customSkill || "").trim();
  if (custom) {
    parts.push(`# 用户自定义编剧 Skill（高优先级叠加）\n${custom}`);
  }

  return parts.join("\n\n");
}

export interface SkillAttribution {
  project: string;
  license: string;
  contribution: string;
}

export const BUILTIN_SKILL_ATTRIBUTIONS: readonly SkillAttribution[] = [
  {
    project: "jtydhr88/screenwriting-skills",
    license: "MIT",
    contribution: "单场价值反转、晚进早出、展示而非告知与潜台词方法论",
  },
  {
    project: "manju-laoli-skill",
    license: "MIT",
    contribution: "AI 视频可拍性四门禁、台词去 AI 腔与反复读准则",
  },
  {
    project: "zenstory-ai/drama-skills",
    license: "MIT",
    contribution: "竖屏短剧前 3 秒冷开场钩子、高频反转与悬念尾钩结构",
  },
  {
    project: "kangarooking/director-skills",
    license: "MIT",
    contribution: "统一影调色彩科学、双语资产词与微表演动作因果链",
  },
] as const;

export interface BuiltinSkillMeta {
  id: string;
  layer: "base" | "genre" | "stage";
  key: string;
  label: string;
  content: string;
}

const GENRE_SKILL_MAP: Record<GenrePreset, { label: string; content: string }> = {
  film: { label: "电影大片 (film)", content: filmMd.trim() },
  tv_series: { label: "剧集叙事 (tv_series)", content: tvSeriesMd.trim() },
  commercial_tvc: { label: "品牌 TVC (commercial_tvc)", content: commercialTvcMd.trim() },
  commercial_ecom: { label: "电商带货 (commercial_ecom)", content: commercialEcomMd.trim() },
  short_drama: { label: "竖屏短剧 (short_drama)", content: shortDramaMd.trim() },
};

const STAGE_SKILL_MAP: Record<SkillStage, { label: string; content: string }> = {
  co_create: { label: "多轮创意共创 (co_create)", content: coCreateMd.trim() },
  script_write: { label: "剧本成稿修订 (script_write)", content: scriptWriteMd.trim() },
  visual_craft: { label: "资产与分镜编译 (visual_craft)", content: visualCraftMd.trim() },
};

export interface LivingSpecContext {
  title?: string;
  genre_preset?: GenrePreset;
  hardware_tier?: HardwareTier;
  creative_brief?: string;
  lockedScenesSummary?: string;
}

export interface ComposeSkillPromptInput {
  genre: GenrePreset;
  stage: SkillStage;
  livingSpec?: LivingSpecContext | null;
  customSkill?: string | null;
  schemaInstruction?: string | null;
}

export function listBuiltinSkills(): BuiltinSkillMeta[] {
  const items: BuiltinSkillMeta[] = [
    {
      id: "base_craft",
      layer: "base",
      key: "base_craft",
      label: "通用编剧与 AI 可拍性底座",
      content: baseCraftMd.trim(),
    },
  ];
  for (const [key, entry] of Object.entries(GENRE_SKILL_MAP)) {
    items.push({
      id: `genre:${key}`,
      layer: "genre",
      key,
      label: entry.label,
      content: entry.content,
    });
  }
  for (const [key, entry] of Object.entries(STAGE_SKILL_MAP)) {
    items.push({
      id: `stage:${key}`,
      layer: "stage",
      key,
      label: entry.label,
      content: entry.content,
    });
  }
  return items;
}

export function getActiveBuiltinSkills(genre: GenrePreset, stage: SkillStage): BuiltinSkillMeta[] {
  const g = GENRE_SKILL_MAP[genre] || GENRE_SKILL_MAP.commercial_tvc;
  const s = STAGE_SKILL_MAP[stage] || STAGE_SKILL_MAP.co_create;
  return [
    {
      id: "base_craft",
      layer: "base",
      key: "base_craft",
      label: "通用编剧与 AI 可拍性底座",
      content: baseCraftMd.trim(),
    },
    {
      id: `genre:${genre}`,
      layer: "genre",
      key: genre,
      label: g.label,
      content: g.content,
    },
    {
      id: `stage:${stage}`,
      layer: "stage",
      key: stage,
      label: s.label,
      content: s.content,
    },
  ];
}

export function composeDirectorSystemPrompt(input: ComposeSkillPromptInput): string {
  const g = GENRE_SKILL_MAP[input.genre] || GENRE_SKILL_MAP.commercial_tvc;
  const s = STAGE_SKILL_MAP[input.stage] || STAGE_SKILL_MAP.co_create;

  const parts: string[] = [baseCraftMd.trim(), g.content, s.content];

  if (input.livingSpec) {
    const specLines: string[] = [];
    if (input.livingSpec.title?.trim()) specLines.push(`- 标题：${input.livingSpec.title.trim()}`);
    if (input.livingSpec.genre_preset) specLines.push(`- 体裁：${input.livingSpec.genre_preset}`);
    if (input.livingSpec.hardware_tier) {
      const aspect = input.livingSpec.genre_preset === "short_drama" ? "9:16 竖屏" : "16:9 横屏";
      specLines.push(`- 硬件档位与画幅：${input.livingSpec.hardware_tier} / ${aspect}`);
    }
    if (input.livingSpec.creative_brief?.trim()) {
      specLines.push(`- 创意简报：${input.livingSpec.creative_brief.trim()}`);
    }
    if (input.livingSpec.lockedScenesSummary?.trim()) {
      specLines.push(`- 已锁定场次（严禁修改）：\n${input.livingSpec.lockedScenesSummary.trim()}`);
    }
    if (specLines.length > 0) {
      parts.push(`# 当前项目 Living Spec\n${specLines.join("\n")}`);
    }
  }

  if (input.schemaInstruction?.trim()) {
    parts.push(`# 输出格式约束\n${input.schemaInstruction.trim()}`);
  }

  const custom = (input.customSkill || "").trim();
  if (custom) {
    parts.push(`# 用户自定义编剧 Skill（高优先级叠加）\n${custom}`);
  }

  return parts.join("\n\n");
}
