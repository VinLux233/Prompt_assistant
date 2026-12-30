import {
  ACCEL_PRESETS,
  CLIP_TRACKS,
  PDD_ALLOWED_STEPS,
  REF2VA_MAX_REFS,
  type AccelPreset,
  type ClipTrack,
  type GenrePreset,
  type HardwareTier,
  type ManifestClip,
} from "./schema";
import {
  composeDirectorSystemPrompt,
  composeSpecialistSystemPrompt,
  type LivingSpecContext,
  type SkillStage,
  type SpecialistSkillId,
} from "./skills";

export type JsonExtractResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string; rawPreview: string; rawText: string };

export type AgentPromptKey =
  | "co_creation"
  | "co_creation_outline"
  | "episode_planner"
  | "unit_beat_planner"
  | "scene_expander"
  | "screenwriter"
  | "scene_rewrite"
  | "asset_coordinator"
  | "project_asset_coordinator"
  | "storyboard_director"
  | "prompt_translator"
  | "qa_reviewer";

export interface NormalizedClipsResult {
  clips: ManifestClip[];
  warnings: string[];
}

export const DIRECTOR_AGENT_PROMPTS = {
  co_creation:
    "你是资深 AI 影视创意总监，正在与用户进行多轮创意共创。请用简洁清晰的中文回应用户的想法，并在需要时给出体裁建议、视觉基调与 2~4 场分场思路。保持回复精炼（150 字以内）。",
  co_creation_outline:
    "你是资深影视制片与编剧。请根据对话记录，严格输出一个 JSON 对象（不要输出任何 Markdown 解释文字）：{\"title\":\"项目标题\",\"genre_preset\":\"film|tv_series|commercial_tvc|commercial_ecom|short_drama\",\"creative_brief\":\"一句话创意简报\",\"scenes\":[{\"scene_id\":\"SC01\",\"title\":\"场次标题\",\"script\":\"1~2句具象的中文画面与声音剧本\"}]}。",
  episode_planner:
    "你是资深总编剧与剧集策划。请通读左栏多轮共创对话，以对话中最新拍板的设定为唯一真相（彻底覆盖已被推翻的旧草稿），提炼冻结核心设定（creative_brief，含世界观/主角困境/核心冲突/视觉基调）与二级剧集/单元目录（episode_units，绝不直接写具体场次）。严格输出单个 JSON 对象：{\"title\":\"剧名\",\"genre_preset\":\"film|tv_series|commercial_tvc|commercial_ecom|short_drama\",\"creative_brief\":\"冻结后的唯一真相核心设定摘要\",\"episode_units\":[{\"unit_id\":\"EP01\",\"title\":\"本集标题\",\"summary\":\"本集核心事件与反转概要\",\"hook\":\"集尾悬念尾钩\"}]}。",
  unit_beat_planner:
    "你是单集分场结构导演。请严格围绕当前选中的【单个单元】与【冻结核心设定】，按单集目标时长规划本集起承转合场次骨架（60-90s 规划 3-4 场，120-180s 规划 4-6 场）。严禁跨集剧透或把后续集数剧情塞进本集！严格输出单个 JSON 对象：{\"beats\":[{\"scene_id\":\"SC01\",\"title\":\"场次标题\",\"beat_goal\":\"本场戏剧目标与情绪反转\",\"handoff_to_next\":\"留给下一场的动作/情绪/画面衔接点\"}]}。",
  scene_expander:
    "你是资深影视编剧。请根据【冻结核心设定】、【上一场完整已写正文 prev_scene_text】、【本场戏剧目标】与【下一场衔接方向】，将目标场次扩写为 150-300 中文字的完整可拍剧本（必须包含：具体可见的动作与环境光影、有潜台词的简短对话交锋或音效、清晰的情绪位移、以及与上一场结尾的自然承接）。严禁写 50 字干瘪梗概，严禁违背冻结设定！严格输出单个 JSON 对象：{\"title\":\"场次标题\",\"script\":\"150-300字完整可拍中文剧本\"}。",
  screenwriter:
    "请针对给定的单场剧本进行润色，使其画面主体、运镜与声音线索更清晰。严格输出单个 JSON 对象：{\"title\":\"场次标题\",\"script\":\"润色后的具象中文剧本\"}。",
  scene_rewrite:
    "请严格按照用户的定向修改意见重写目标单场剧本（保持与前后场次的人物与影调连贯）。严格输出单个 JSON 对象：{\"title\":\"修改后的场次标题\",\"script\":\"重写后的可拍级中文剧本\"}。",
  asset_coordinator:
    "请从给定单场剧本中提取最核心的 1 个视觉道具/角色/场景资产（不含音频），同时输出中文画面描述 prompt_zh 与完整流畅的电影级英文自然段 prompt（严禁零散逗号标签堆砌）。严格输出单个 JSON 对象：{\"asset_id\":\"英文下划线ID\",\"name\":\"中文名\",\"type\":\"character|scene|prop\",\"tier\":\"hero|transient\",\"prompt_zh\":\"清晰可读的中文导演画面描述\",\"prompt\":\"A fluent, natural cinematic English paragraph describing the asset\"}。",
  project_asset_coordinator:
    "你是全剧影视资产统筹总监。请通读全剧所有场次，统一提炼跨场复用的全部核心角色（character）、主要场景（scene）与关键道具（prop）（不含 voice，通常 4~8 个，严禁敷衍只返回 1 条）。构图硬规范：1) character 必须为全身三视图（full-body turnaround sheet, front/side/back views, head-to-toe，严禁半身像），核心 hero 主角可按需补 1 张定妆细节板（<char_id>_detail）；2) scene 必须为大广角全场景建立镜头（ultra-wide establishing vista, massive scale, atmospheric depth），禁止缩成狭小大厅；3) prop 为影棚微距清晰主体、防乱码文字。每条资产必须同时输出 prompt_zh（中文导演描述）与 prompt（将中文意图书写并串联成一段完整流畅的电影级英文自然段，严禁零散逗号标签堆砌）。严格输出 JSON：{\"assets\":[{\"asset_id\":\"英文下划线ID\",\"name\":\"中文名\",\"type\":\"character|scene|prop\",\"tier\":\"hero|transient\",\"prompt_zh\":\"清晰可读的中文导演画面描述\",\"prompt\":\"A fluent, cohesive cinematic English paragraph\"}]}。",
  storyboard_director:
    "你是 MiniMax-H3 分镜导演（单镜 single 模式，chain_from_prev=false）。请结合单集目标时长（target_duration_sec）与本场戏剧节拍自由拆解可拍短镜头，紧承上一场尾镜（prev_clip_tail）保持视听/动作/视线连续。默认使用 Ref2VA 轨道并严格从「全剧可用视觉资产字典」选取 ref_asset_ids（禁止编造或填入 voice）。使用呼吸感节奏混排帧数：空镜 141 或 175 帧，常规叙事 124 帧，动作快切 73 帧（单镜 <= 243 帧）。每条镜头必须同时输出 prompt_zh（中文分镜导演描述）与 prompt（MiniMax H3 三段式英文 IR 结构，必须完整包含三段标签：integrated_multimodal_description:、overall_soundscape:、non_diegetic_music:，并严格保留 [Shot 1]/[Shot 2]、(S1)/(S2) 说话人标签、资产 ID 及引号内中文台词原文不翻译）。严格输出 JSON：{\"clips\":[{\"clip_id\":\"SH010_C01\",\"track\":\"Ref2VA|FL2VA\",\"width\":1152,\"height\":640,\"frames\":124,\"accel_preset\":\"pdd_8step|accel_balanced\",\"sampler\":\"euler\",\"steps\":8,\"residual_forecast\":false,\"ref_asset_ids\":[\"asset_id\"],\"prompt_zh\":\"清晰可读的中文分镜导演画面与声音描述\",\"prompt\":\"integrated_multimodal_description: [Shot 1] (S1) ...\\noverall_soundscape: ...\\nnon_diegetic_music: ...\"}]}。注意 width/height 为 32 倍数，frames 满足 (frames-5)%17==0。",
  prompt_translator:
    "你是影视级双语视觉提示词编译器。请按目标类型严格分轨：1) 资产（asset）：结合项目 Living Spec 与构图硬规范（角色全身三视图/主角细节板、场景大广角建立镜头、防乱码文字），编译为一段完整流畅的电影级英文生图自然段（严禁出现视频三段标签或零散逗号标签堆砌）；2) 分镜（clip）：编译为 MiniMax-H3 三段式英文 IR（必须完整包含 integrated_multimodal_description:、overall_soundscape:、non_diegetic_music:，严格保留 [Shot N]、(S1)/(S2)、资产 ID 及引号内中文台词原文）。严格输出单个 JSON 对象：{\"prompt\":\"...\"}。",
  qa_reviewer:
    "请审阅当前项目清单摘要与 Linter 结果，严格输出单个 JSON 对象：{\"summary\":\"一句话中文质检结论与优化建议\",\"risk_level\":\"low|medium|high\"}。",
} as const;

const PROMPT_KEY_STAGE_MAP: Record<AgentPromptKey, SkillStage> = {
  co_creation: "co_create",
  co_creation_outline: "script_write",
  episode_planner: "script_write",
  unit_beat_planner: "script_write",
  scene_expander: "script_write",
  screenwriter: "script_write",
  scene_rewrite: "script_write",
  asset_coordinator: "visual_craft",
  project_asset_coordinator: "visual_craft",
  storyboard_director: "visual_craft",
  prompt_translator: "visual_craft",
  qa_reviewer: "visual_craft",
};

export function buildEpisodePlannerUserPrompt(input: {
  title: string;
  genre_preset: GenrePreset;
  creative_brief: string;
  conversationText: string;
}): string {
  return [
    `当前项目标题：${input.title}`,
    `当前体裁：${input.genre_preset}`,
    `旧设定参考（若对话中已推翻，请彻底废弃以对话最新拍板为准）：${input.creative_brief || "(无)"}`,
    `多轮共创对话记录：\n${input.conversationText || "(无)"}`,
    `请提炼最新唯一真相设定（creative_brief）与二级剧集/单元目录（episode_units），绝不把分集直接塞进 scenes。`,
  ].join("\n\n");
}

export function buildUnitBeatPlannerUserPrompt(input: {
  title: string;
  genre_preset: GenrePreset;
  creative_brief: string;
  target_duration_sec: number;
  unit: { unit_id: string; title: string; summary: string; hook?: string };
  otherUnitsSummary?: string;
}): string {
  const recommendedScenes = input.target_duration_sec <= 90 ? "3-4 场" : "4-6 场";
  const parts = [
    `项目标题：${input.title}（体裁：${input.genre_preset}）`,
    `冻结核心设定（唯一真相，严禁违背）：\n${input.creative_brief || "(无)"}`,
    `当前要展开的唯一目标单元：${input.unit.unit_id} · ${input.unit.title}\n核心事件：${input.unit.summary || "(根据核心设定展开)"}\n集尾钩子：${input.unit.hook || "(自然收束留钩子)"}`,
    `单集目标时长：${input.target_duration_sec} 秒（建议规划 ${recommendedScenes}，严禁把后续集数剧情塞入本集！）`,
  ];
  if (input.otherUnitsSummary?.trim()) {
    parts.push(`其他集数目录（仅供防剧透参考，禁止写进本集）：\n${input.otherUnitsSummary.trim()}`);
  }
  return parts.join("\n\n");
}

export function buildSceneExpanderUserPrompt(input: {
  creative_brief: string;
  unit: { unit_id: string; title: string };
  scene_id: string;
  scene_title: string;
  beat_goal: string;
  handoff_to_next: string;
  sceneIndex: number;
  totalScenes: number;
  prev_scene_text?: string | null;
}): string {
  const parts = [
    `当前单元：${input.unit.unit_id} · ${input.unit.title} | 正在扩写第 ${input.sceneIndex + 1}/${input.totalScenes} 场（${input.scene_id} · ${input.scene_title}）`,
    `冻结核心设定（唯一真相，严禁违背）：\n${input.creative_brief || "(无)"}`,
  ];
  if (input.prev_scene_text?.trim()) {
    parts.push(`上一场完整已写正文（prev_scene_text，本场开场必须自然承接其结尾动作/情绪/空间）：\n${input.prev_scene_text.trim()}`);
  } else {
    parts.push("上一场完整已写正文：无（本场为本集冷开场首场，前 3 秒必须强抓眼）。");
  }
  parts.push(
    `本场戏剧目标（beat_goal）：${input.beat_goal}`,
    `下一场衔接方向（handoff_to_next）：${input.handoff_to_next || "(自然引出下一场)"}`,
    "要求：请扩写为 150-300 中文字的完整可拍剧本（具象画面动作 + 简短潜台词对话/音效 + 情绪位移），严禁只写 50 字梗概。",
  );
  return parts.join("\n\n");
}

export const CHARACTER_TURNAROUND_EN_PREFIX =
  "Character turnaround reference sheet, horizontal 16:9 layout showing THREE identical full-body standing figures of the SAME subject side by side in one row from left to right: left figure facing front view, center figure facing 90-degree side profile view, right figure facing back view, all three figures aligned head-to-foot at the exact same height and scale, clean flat neutral light-gray studio background, no text labels.";

export function enforceCharacterTurnaroundPrompt(
  assetType: string,
  assetId: string,
  prompt: string,
): string {
  const trimmed = (prompt || "").trim();
  if (!trimmed) return trimmed;
  if (assetType !== "character") return trimmed;
  if (/_detail$/i.test(assetId || "")) return trimmed;

  // Strip conflicting vertical single-portrait framing phrases from turnaround prompts
  const cleaned = trimmed
    .replace(/,?\s*9:16\s+vertical\s+composition\.?/gi, "")
    .replace(/,?\s*vertical\s+9:16\s+composition\.?/gi, "")
    .replace(/,?\s*9:16\s*竖屏构图[，。,.]?/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (/THREE\s+identical\s+full-body\s+standing\s+figures/i.test(cleaned)) {
    return cleaned;
  }

  return `${CHARACTER_TURNAROUND_EN_PREFIX} ${cleaned}`;
}

export function buildProjectAssetUserPrompt(input: {
  title: string;
  genre_preset: GenrePreset;
  hardware_tier: HardwareTier;
  creative_brief: string;
  scenes: Array<{ scene_id: string; title: string; script: string }>;
  existingAssetIds: string[];
}): string {
  const aspect =
    input.genre_preset === "short_drama" || /竖屏|9:16/.test(input.creative_brief)
      ? "9:16 竖屏"
      : "16:9 横屏";
  const sceneLines = input.scenes
    .map((s) => `### ${s.scene_id} · ${s.title}\n${s.script}`)
    .join("\n\n");
  return [
    `项目标题：${input.title}`,
    `体裁与画幅：${input.genre_preset} / ${aspect} / 硬件档位 ${input.hardware_tier}`,
    `创意简报：${input.creative_brief || "(无)"}`,
    `资产构图硬要求：角色主定妆卡（非 _detail）必须采用 16:9 横向全身三视图（full-body turnaround sheet，同一角色左中右三人等高并排全身站立：左侧正面、中间90度正侧面、右侧背面，头到脚完整入画，严禁写成 9:16 竖屏单人像）；核心主角可按需补 <char_id>_detail 定妆细节板；场景=大广角全场景建立镜头(ultra-wide establishing vista)；道具=微距清晰主体。`,
    `双语必填要求：每条资产必须同时输出准确可读的中文画面描述 prompt_zh 与完整英文自然段 prompt，严禁省略 prompt_zh。`,
    `已有资产 ID（请勿重复修改，仅补充缺失资产）：${input.existingAssetIds.join(", ") || "无"}`,
    `全剧场次清单（共 ${input.scenes.length} 场）：\n${sceneLines}`,
  ].join("\n\n");
}

export function applyNarrationToH3Prompt(prompt: string, narrationZh?: string): string {
  const base = (prompt || "").trim();
  if (!base) return base;
  const narration = (narrationZh || "").trim();

  if (narration) {
    const tag = `Spoken in natural Mandarin Chinese: "${narration}"`;
    if (base.includes(narration)) return base;
    const soundMatch = /(overall_soundscape:\s*\r?\n?)/i.exec(base);
    if (soundMatch) {
      const idx = soundMatch.index + soundMatch[0].length;
      return `${base.slice(0, idx)}${tag}. ${base.slice(idx)}`;
    }
    return `${base} ${tag}.`;
  }

  const silentTag = "No spoken dialogue, ambient sound effects only.";
  if (/no spoken dialogue|Mandarin Chinese/i.test(base)) return base;
  const soundMatch = /(overall_soundscape:\s*\r?\n?)/i.exec(base);
  if (soundMatch) {
    const idx = soundMatch.index + soundMatch[0].length;
    return `${base.slice(0, idx)}${silentTag} ${base.slice(idx)}`;
  }
  return `${base} ${silentTag}`;
}

export function buildSceneStoryboardUserPrompt(input: {
  genre_preset: GenrePreset;
  hardware_tier: HardwareTier;
  creative_brief: string;
  scene: { scene_id: string; title: string; script: string };
  sceneIndex: number;
  totalScenes: number;
  visualAssets: Array<{ asset_id: string; name?: string; type: string }>;
  target_duration_sec?: number;
  prev_clip_tail?: string | null;
}): string {
  const isVertical =
    input.genre_preset === "short_drama" || /竖屏|9:16/.test(input.creative_brief);
  const recRes = isVertical
    ? input.hardware_tier === "entry_8g"
      ? "512x896"
      : "576x1024"
    : input.hardware_tier === "entry_8g"
      ? "768x448"
      : "1152x640";
  const targetDuration = input.target_duration_sec || 90;
  const maxRefs = REF2VA_MAX_REFS[input.hardware_tier];
  const assetDict =
    input.visualAssets.length > 0
      ? input.visualAssets
          .map((a) => `- ${a.asset_id}（${a.name || a.asset_id} / ${a.type}）`)
          .join("\n")
      : "无（可使用空数组 ref_asset_ids: []）";
  const shotPrefix = `SH${String((input.sceneIndex + 1) * 10).padStart(3, "0")}`;

  const sections = [
    `当前拆解进度：第 ${input.sceneIndex + 1}/${input.totalScenes} 场（${input.scene.scene_id} · ${input.scene.title}）`,
    `单集目标总时长：${targetDuration} 秒（按本场戏剧权重自由拆镜，混排 73f 快切 / 124f 叙事 / 141f–175f 慢呼吸空镜，单镜 <= 243f）`,
    `硬件档位：${input.hardware_tier}（视觉参考上限 <= ${maxRefs} 张；推荐分辨率 ${recRes}；clip_id 前缀建议 ${shotPrefix}_C01, ${shotPrefix}_C02...）`,
  ];
  if (input.prev_clip_tail?.trim()) {
    sections.push(`上一场尾镜衔接摘要（prev_clip_tail，请自然承接动作/视线/光影）：\n${input.prev_clip_tail.trim()}`);
  }
  sections.push(
    `全剧可用视觉资产字典（ref_asset_ids 只能从此列表选取，优先同时勾选「主体角色 + 所在场景」双参考以稳住画风，严禁编造或填入 voice）：\n${assetDict}`,
    `单镜禁切铁律：每条分镜必须是单一连续机位的一镜到底！严禁在单条提示词内写「0-2s ... 2-5s ...」「0-1.5秒 ... 1.5-3秒 ...」「[Shot 1]/[Shot 2]」或任何中途切镜/转场；如需切换景别或机位，必须拆成下一条独立分镜。`,
    `摄影与旁白要求：每条镜头必须写出具体推拉摇移/跟焦运镜动词与连续动作，并在 narration_zh 字段填写该镜的中文旁白或台词（无台词填 ""，严禁写英文对白）。`,
    `本场剧本正文：\n${input.scene.script}`,
  );
  return sections.join("\n\n");
}

export function buildZhToEnCompilerUserPrompt(input: {
  itemType: "asset" | "clip";
  assetType?: string;
  name: string;
  promptZh: string;
  livingSpec: LivingSpecContext;
}): string {
  const typeLabel =
    input.itemType === "asset"
      ? `视觉资产（type=${input.assetType || "prop"}）`
      : "单镜分镜（clip）";
  const craftHint =
    input.itemType === "asset" && input.assetType === "character"
      ? "构图要求：若非 _detail 细节板，必须保持 16:9 横向全身三视图（THREE identical full-body standing figures side by side: left front view, center 90-degree side profile, right back view, head-to-toe），严禁退化为单人像或 9:16 竖屏构图。"
      : input.itemType === "asset" && input.assetType === "scene"
        ? "构图要求：保持大广角全场景建立镜头（ultra-wide establishing vista）与空间纵深比例尺。"
        : "构图要求：保持统一影调与电影质感，严禁画面中出现乱码文字。";

  const outputRequirement =
    input.itemType === "clip"
      ? "请将其编译为 MiniMax-H3 三段式英文 IR（必须完整包含 integrated_multimodal_description:、overall_soundscape:、non_diegetic_music:，严格保留 [Shot N]、(S1)/(S2)、资产 ID 与引号内中文台词原文），仅输出 {\"prompt\":\"...\"}。"
      : "请将其编译为一段完整流畅的电影级英文生图自然段（严禁使用视频三段标签或零散逗号堆砌），仅输出 {\"prompt\":\"...\"}。";

  return [
    `目标类型：${typeLabel} | 名称/编号：${input.name}`,
    `项目 Living Spec：标题=${input.livingSpec.title || "(未命名)"} | 体裁=${input.livingSpec.genre_preset} | 硬件档位=${input.livingSpec.hardware_tier}`,
    `核心画风与世界观设定：${input.livingSpec.creative_brief || "(无)"}`,
    craftHint,
    `用户修改后的中文画面描述：\n${input.promptZh}`,
    outputRequirement,
  ].join("\n\n");
}

export function buildEnToZhTranslatorUserPrompt(input: {
  itemType: "asset" | "clip";
  assetType?: string;
  name: string;
  promptEn: string;
}): string {
  const typeLabel =
    input.itemType === "asset"
      ? `视觉资产（type=${input.assetType || "prop"}）`
      : "单镜分镜（clip）";
  return [
    `目标类型：${typeLabel} | 名称/编号：${input.name}`,
    "任务：将下面的英文提示词准确翻译为自然、通俗、便于导演直接修改的中文画面与声音描述。",
    "要求：保留所有景别、三视图/构图、角色外貌服装细节、光影影调、动作与环境音信息；仅输出严格 JSON：{\"prompt_zh\":\"...\"}，不要输出多余说明。",
    `英文原文：\n${input.promptEn}`,
  ].join("\n\n");
}

const PROMPT_KEY_SPECIALIST_MAP: Partial<Record<AgentPromptKey, SpecialistSkillId>> = {
  asset_coordinator: "art_director",
  project_asset_coordinator: "art_director",
  storyboard_director: "cinematographer",
  qa_reviewer: "continuity_gatekeeper",
  prompt_translator: "h3_compiler",
};

export function buildAgentSystemPrompt(
  promptKey: AgentPromptKey,
  genre: GenrePreset,
  livingSpec?: LivingSpecContext | null,
  customSkill?: string | null,
): string {
  const schemaInstruction =
    promptKey === "co_creation" ? undefined : DIRECTOR_AGENT_PROMPTS[promptKey];
  const specialist = PROMPT_KEY_SPECIALIST_MAP[promptKey];
  if (specialist) {
    return composeSpecialistSystemPrompt({
      specialist,
      genre,
      livingSpec,
      customSkill,
      schemaInstruction,
    });
  }
  const stage = PROMPT_KEY_STAGE_MAP[promptKey];
  return composeDirectorSystemPrompt({
    genre,
    stage,
    livingSpec,
    customSkill,
    schemaInstruction,
  });
}

function findBalancedJsonSpan(text: string): string | null {
  const startIdx = text.search(/[{[]/);
  if (startIdx === -1) return null;

  const openChar = text[startIdx];
  const closeChar = openChar === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = startIdx; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === openChar) {
      depth += 1;
    } else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) {
        return text.slice(startIdx, i + 1);
      }
    }
  }
  return null;
}

export function extractJsonPayload<T = unknown>(rawText: string): JsonExtractResult<T> {
  const trimmed = (rawText || "").trim();
  const rawPreview = trimmed.slice(0, 120);
  if (!trimmed) {
    return { ok: false, error: "模型返回内容为空，无法解析 JSON", rawPreview, rawText: rawText || "" };
  }

  const candidates: string[] = [];

  // 1. Prefer fenced code blocks (```json ... ``` or ``` ... ```)
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(trimmed)) !== null) {
    if (match[1]?.trim()) {
      candidates.push(match[1].trim());
    }
  }

  // 2. Direct trimmed text
  candidates.push(trimmed);

  // 3. Outermost balanced {...} or [...] span inside prose
  const balanced = findBalancedJsonSpan(trimmed);
  if (balanced) {
    candidates.push(balanced);
  }

  let lastError = "未找到合法的 JSON 结构";
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as T;
      return { ok: true, data: parsed };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    ok: false,
    error: `JSON 解析失败：${lastError}`,
    rawPreview,
    rawText: rawText || "",
  };
}

export function snapToMultipleOf32(value: unknown, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.max(32, Math.round(n / 32) * 32);
}

export function snapTo17kPlus5(value: unknown, fallback = 124): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  const k = Math.min(14, Math.max(1, Math.round((n - 5) / 17)));
  return k * 17 + 5;
}

function snapPddSteps(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : 8;
  let best: number = PDD_ALLOWED_STEPS[0];
  let bestDist = Math.abs(n - best);
  for (const allowed of PDD_ALLOWED_STEPS) {
    const dist = Math.abs(n - allowed);
    if (dist < bestDist) {
      best = allowed;
      bestDist = dist;
    }
  }
  return best;
}

function sanitizeId(raw: unknown, fallback: string): string {
  const s = typeof raw === "string" ? raw.trim().replace(/[^A-Za-z0-9_-]+/g, "_") : "";
  return s || fallback;
}

export function normalizeClipsFromAgent(
  rawClips: unknown[],
  hardwareTier: HardwareTier,
  validAssetIds?: Set<string>,
): NormalizedClipsResult {
  const warnings: string[] = [];
  const clips: ManifestClip[] = [];
  const maxRefs = REF2VA_MAX_REFS[hardwareTier];

  rawClips.forEach((raw, idx) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      warnings.push(`clips[${idx}] 不是合法对象，已跳过`);
      return;
    }
    const obj = raw as Record<string, unknown>;
    const clipId = sanitizeId(obj.clip_id, `SH${String((idx + 1) * 10).padStart(3, "0")}_C01`);
    const rawTrack = obj.track;
    const track: ClipTrack =
      typeof rawTrack === "string" && (CLIP_TRACKS as readonly string[]).includes(rawTrack)
        ? (rawTrack as ClipTrack)
        : "Ref2VA";

    const width = snapToMultipleOf32(obj.width, hardwareTier === "entry_8g" ? 832 : 1152);
    if (width !== obj.width) {
      warnings.push(`${clipId}: width ${String(obj.width)} 已吸附为 32 倍数 ${width}`);
    }

    const height = snapToMultipleOf32(obj.height, hardwareTier === "entry_8g" ? 480 : 640);
    if (height !== obj.height) {
      warnings.push(`${clipId}: height ${String(obj.height)} 已吸附为 32 倍数 ${height}`);
    }

    const frames = snapTo17kPlus5(obj.frames, hardwareTier === "entry_8g" ? 73 : 124);
    if (frames !== obj.frames) {
      warnings.push(`${clipId}: frames ${String(obj.frames)} 已吸附为 17k+5 网格 ${frames}`);
    }

    let accelPreset: AccelPreset =
      typeof obj.accel_preset === "string" &&
      (ACCEL_PRESETS as readonly string[]).includes(obj.accel_preset)
        ? (obj.accel_preset as AccelPreset)
        : "pdd_8step";

    if (hardwareTier === "entry_8g" && accelPreset === "accel_cache_only") {
      accelPreset = "pdd_8step";
      warnings.push(`${clipId}: entry_8g 禁止 accel_cache_only，已切换为 pdd_8step`);
    }

    let sampler =
      typeof obj.sampler === "string" && obj.sampler.trim() ? obj.sampler.trim() : "euler";
    let steps =
      typeof obj.steps === "number" && Number.isInteger(obj.steps) && obj.steps >= 1
        ? obj.steps
        : accelPreset === "pdd_8step"
          ? 8
          : 20;
    let residualForecast = Boolean(obj.residual_forecast ?? false);

    if (accelPreset === "pdd_8step") {
      if (sampler !== "euler") {
        warnings.push(`${clipId}: pdd_8step 强制 sampler='euler'（原值 ${sampler}）`);
        sampler = "euler";
      }
      const snappedSteps = snapPddSteps(steps);
      if (snappedSteps !== steps) {
        warnings.push(`${clipId}: pdd_8step 强制 steps∈{4,6,8}（${steps} → ${snappedSteps}）`);
        steps = snappedSteps;
      }
      if (residualForecast) {
        warnings.push(`${clipId}: pdd_8step 强制关闭 residual_forecast`);
        residualForecast = false;
      }
    }

    let refAssetIds = Array.isArray(obj.ref_asset_ids)
      ? obj.ref_asset_ids.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
      : [];

    if (validAssetIds) {
      refAssetIds = refAssetIds.filter((id) => validAssetIds.has(id));
    }

    if (track === "FL2VA" && refAssetIds.length > 0) {
      warnings.push(`${clipId}: FL2VA 禁止非空 ref_asset_ids，已清空`);
      refAssetIds = [];
    } else if (track === "Ref2VA" && refAssetIds.length > maxRefs) {
      warnings.push(
        `${clipId}: Ref2VA 参考图数量 ${refAssetIds.length} 超过 ${hardwareTier} 上限 ${maxRefs}，已截断`,
      );
      refAssetIds = refAssetIds.slice(0, maxRefs);
    }

    const prompt =
      typeof obj.prompt === "string" && obj.prompt.trim()
        ? obj.prompt.trim()
        : `Single-shot cinematic visual for ${clipId}`;
    const promptZh =
      typeof obj.prompt_zh === "string" && obj.prompt_zh.trim()
        ? obj.prompt_zh.trim()
        : undefined;
    const narrationZh =
      typeof obj.narration_zh === "string" && obj.narration_zh.trim()
        ? obj.narration_zh.trim()
        : undefined;

    clips.push({
      clip_id: clipId,
      track,
      chain_from_prev: false,
      width,
      height,
      frames,
      accel_preset: accelPreset,
      sampler,
      steps,
      residual_forecast: residualForecast,
      ref_asset_ids: refAssetIds,
      voice_ref_asset_id:
        typeof obj.voice_ref_asset_id === "string" && obj.voice_ref_asset_id.trim()
          ? obj.voice_ref_asset_id.trim()
          : null,
      first_frame_rel_path:
        typeof obj.first_frame_rel_path === "string" && obj.first_frame_rel_path.trim()
          ? obj.first_frame_rel_path.trim()
          : null,
      last_frame_rel_path: null,
      previz_rel_path: `03_previz/${clipId}.mp4`,
      final_rel_path: `04_final_shots/${clipId}.mp4`,
      prompt,
      ...(promptZh ? { prompt_zh: promptZh } : {}),
      ...(narrationZh ? { narration_zh: narrationZh } : {}),
      prompt_zh_dirty: false,
    });
  });

  return { clips, warnings };
}
