import { enforceCharacterTurnaroundPrompt } from "./agentParser";
import type { AssetType, ManifestAsset } from "./schema";
import type { DirectorScene, DirectorWorkspaceState } from "./state";

export interface ParsedScriptScene {
  scene_id: string;
  unit_id?: string;
  title: string;
  script: string;
  asset_ids: string[];
  narrations: string[];
}

export interface ParsedScriptAsset {
  asset_id: string;
  name: string;
  type: AssetType;
  tier: "hero" | "transient";
  scene_ids: string[];
}

export interface ParsedUnifiedScript {
  scenes: ParsedScriptScene[];
  assets: ParsedScriptAsset[];
  stats: {
    sceneCount: number;
    assetCount: number;
    narrationCount: number;
  };
}

export const SCRIPT_MARKUP_SNIPPETS = [
  { label: "+ 场次", snippet: "\n## SC01 新场次标题\n" },
  { label: "+ @角色", snippet: "@角色[char_01|角色名]" },
  { label: "+ @场景", snippet: "@场景[scene_01|场景名]" },
  { label: "+ @道具", snippet: "@道具[prop_01|道具名]" },
  { label: "+ @旁白音色", snippet: "@旁白[voice_lead|旁白音色]" },
  { label: "+ > 旁白台词", snippet: "\n> 旁白：在这里填写中文旁白或台词。\n" },
] as const;

const TYPE_LABEL_MAP: Record<string, AssetType> = {
  角色: "character",
  character: "character",
  场景: "scene",
  scene: "scene",
  道具: "prop",
  prop: "prop",
  旁白: "voice",
  音色: "voice",
  voice: "voice",
};

const ASSET_TAG_RE = /@(角色|场景|道具|旁白|音色|character|scene|prop|voice)\[([^\]]+)\]/gi;
const SCENE_HEADER_RE = /^##\s+(?:([A-Za-z0-9_-]+)\s*[·:：\-\s]*)?(.+?)\s*$/;
const NARRATION_LINE_RE = /^>\s*(?:旁白|台词|解说|对白)\s*[:：]\s*(.+)$/;

function sanitizeAssetId(raw: string, fallbackPrefix: string, counter: number): string {
  const ascii = raw
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (ascii && /^[A-Za-z0-9_-]+$/.test(ascii)) {
    return ascii;
  }
  return `${fallbackPrefix}_${String(counter).padStart(2, "0")}`;
}

export function parseUnifiedScript(
  rawText: string,
  options?: { unitId?: string | null },
): ParsedUnifiedScript {
  const text = (rawText || "").replace(/\r\n/g, "\n").trim();
  if (!text) {
    return {
      scenes: [],
      assets: [],
      stats: { sceneCount: 0, assetCount: 0, narrationCount: 0 },
    };
  }

  const lines = text.split("\n");
  const rawBlocks: Array<{ scene_id: string; title: string; bodyLines: string[] }> = [];
  let autoSceneCounter = 1;

  for (const line of lines) {
    const headerMatch = SCENE_HEADER_RE.exec(line.trim());
    if (headerMatch) {
      const explicitId = headerMatch[1]?.trim() || "";
      const restTitle = (headerMatch[2] || "").trim();
      const sceneId =
        explicitId && /^[A-Za-z0-9_-]+$/.test(explicitId)
          ? explicitId
          : `SC${String(autoSceneCounter).padStart(2, "0")}`;
      autoSceneCounter += 1;
      rawBlocks.push({
        scene_id: sceneId,
        title: restTitle || sceneId,
        bodyLines: [],
      });
    } else {
      if (rawBlocks.length === 0) {
        rawBlocks.push({
          scene_id: `SC${String(autoSceneCounter).padStart(2, "0")}`,
          title: "场次 1",
          bodyLines: [],
        });
        autoSceneCounter += 1;
      }
      rawBlocks[rawBlocks.length - 1].bodyLines.push(line);
    }
  }

  const assetMap = new Map<string, ParsedScriptAsset>();
  const nameToIdMap = new Map<string, string>();
  const scenes: ParsedScriptScene[] = [];
  let autoAssetCounter = 1;
  let totalNarrations = 0;

  for (const block of rawBlocks) {
    const body = block.bodyLines.join("\n").trim();
    const sceneAssetIds: string[] = [];
    const seenInScene = new Set<string>();
    const narrations: string[] = [];

    for (const bodyLine of block.bodyLines) {
      const narMatch = NARRATION_LINE_RE.exec(bodyLine.trim());
      if (narMatch && narMatch[1].trim()) {
        narrations.push(narMatch[1].trim());
        totalNarrations += 1;
      }
    }

    ASSET_TAG_RE.lastIndex = 0;
    let tagMatch: RegExpExecArray | null;
    while ((tagMatch = ASSET_TAG_RE.exec(body)) !== null) {
      const rawKind = tagMatch[1].toLowerCase();
      const assetType: AssetType = TYPE_LABEL_MAP[rawKind] || TYPE_LABEL_MAP[tagMatch[1]] || "prop";
      const inner = tagMatch[2].trim();
      const parts = inner.split("|").map((s) => s.trim());

      const rawIdPart = parts[0] || "";
      const displayName = (parts.length >= 2 ? parts[1] : parts[0]) || rawIdPart;
      const dedupKey = `${assetType}:${displayName.toLowerCase()}`;
      const existingIdByName = nameToIdMap.get(dedupKey);

      let assetId: string;
      if (existingIdByName) {
        assetId = existingIdByName;
      } else {
        assetId = sanitizeAssetId(rawIdPart, assetType, autoAssetCounter);
        if (!assetMap.has(assetId)) {
          autoAssetCounter += 1;
        }
        nameToIdMap.set(dedupKey, assetId);
      }

      if (!seenInScene.has(assetId)) {
        seenInScene.add(assetId);
        sceneAssetIds.push(assetId);
      }

      const existing = assetMap.get(assetId);
      if (existing) {
        if (!existing.scene_ids.includes(block.scene_id)) {
          existing.scene_ids.push(block.scene_id);
        }
      } else {
        assetMap.set(assetId, {
          asset_id: assetId,
          name: displayName,
          type: assetType,
          tier: "hero",
          scene_ids: [block.scene_id],
        });
      }
    }

    scenes.push({
      scene_id: block.scene_id,
      ...(options?.unitId ? { unit_id: options.unitId } : {}),
      title: block.title,
      script: body,
      asset_ids: sceneAssetIds,
      narrations,
    });
  }

  const assets = Array.from(assetMap.values());
  return {
    scenes,
    assets,
    stats: {
      sceneCount: scenes.length,
      assetCount: assets.length,
      narrationCount: totalNarrations,
    },
  };
}

export function serializeScenesToUnifiedScript(scenes: DirectorScene[]): string {
  return (scenes || [])
    .map((s) => `## ${s.scene_id} ${s.title || ""}\n${(s.script || "").trim()}`.trim())
    .join("\n\n");
}

function buildStarterAssetFromTag(tag: ParsedScriptAsset): ManifestAsset {
  if (tag.type === "voice") {
    return {
      asset_id: tag.asset_id,
      name: tag.name,
      type: "voice",
      tier: tag.tier,
      status: "pending",
      prompt_zh: `${tag.name}：自然电影感中文配音音色参考。`,
      prompt: `Natural cinematic Mandarin Chinese voiceover reference for ${tag.name}`,
      prompt_zh_dirty: false,
      output_rel_path: `01_assets/${tag.asset_id}.wav`,
    };
  }

  const rawPrompt =
    tag.type === "character"
      ? `Detailed character design for ${tag.name}, cohesive wardrobe textures, realistic lighting.`
      : tag.type === "scene"
        ? `Ultra-wide establishing vista of ${tag.name}, massive architectural scale, atmospheric depth, consistent cinematic lighting.`
        : `Studio macro hero product shot of ${tag.name}, sharp tactile materials, clean lighting, no text.`;

  const prompt = enforceCharacterTurnaroundPrompt(tag.type, tag.asset_id, rawPrompt);
  const promptZh =
    tag.type === "character"
      ? `${tag.name} 角色全身三视图设定（正面/90度侧面/背面，等高头到脚入画，纯灰棚拍背景）。`
      : tag.type === "scene"
        ? `${tag.name} 大广角全场景建立镜头，展现空间纵深与环境氛围光影。`
        : `${tag.name} 核心道具微距特写，材质纹理清晰，无画面文字。`;

  return {
    asset_id: tag.asset_id,
    name: tag.name,
    type: tag.type,
    tier: tag.tier,
    status: "pending",
    prompt_zh: promptZh,
    prompt,
    prompt_zh_dirty: false,
    output_rel_path: `01_assets/${tag.asset_id}.png`,
    candidate_prefix: `01_assets/_candidates/${tag.asset_id}`,
  };
}

export function applyParsedScriptToState(
  state: DirectorWorkspaceState,
  parsed: ParsedUnifiedScript,
): {
  updatedScenes: number;
  addedAssets: number;
  preservedLockedScenes: number;
} {
  let updatedScenes = 0;
  let preservedLockedScenes = 0;
  let addedAssets = 0;

  for (const ps of parsed.scenes) {
    const existing = state.scenes.find((s) => s.scene_id === ps.scene_id);
    if (existing) {
      if (existing.locked) {
        preservedLockedScenes += 1;
        continue;
      }
      existing.title = ps.title;
      existing.script = ps.script;
      if (ps.unit_id) existing.unit_id = ps.unit_id;
      updatedScenes += 1;
    } else {
      state.scenes.push({
        scene_id: ps.scene_id,
        ...(ps.unit_id ? { unit_id: ps.unit_id } : {}),
        title: ps.title,
        script: ps.script,
        locked: false,
        needs_update: false,
      });
      updatedScenes += 1;
    }
  }

  const existingAssetIds = new Set(state.assets.map((a) => a.asset_id));
  for (const tag of parsed.assets) {
    if (existingAssetIds.has(tag.asset_id)) continue;
    existingAssetIds.add(tag.asset_id);
    state.assets.push(buildStarterAssetFromTag(tag));
    addedAssets += 1;
  }

  return { updatedScenes, addedAssets, preservedLockedScenes };
}

export function refreshAssetsFromUnifiedScript(
  state: DirectorWorkspaceState,
): { addedCount: number; skippedCount: number } {
  const sourceText = (state.unified_script || "").trim() || serializeScenesToUnifiedScript(state.scenes);
  const parsed = parseUnifiedScript(sourceText, {
    unitId: state.active_unit_id || undefined,
  });

  const existingIds = new Set(state.assets.map((a) => a.asset_id.trim().toLowerCase()));
  const existingNames = new Set(
    state.assets
      .map((a) => (a.name || "").trim().toLowerCase())
      .filter(Boolean),
  );

  let addedCount = 0;
  let skippedCount = 0;
  for (const tag of parsed.assets) {
    const idKey = tag.asset_id.trim().toLowerCase();
    const nameKey = (tag.name || "").trim().toLowerCase();
    if (existingIds.has(idKey) || (nameKey && existingNames.has(nameKey))) {
      skippedCount += 1;
      continue;
    }
    state.assets.push(buildStarterAssetFromTag(tag));
    existingIds.add(idKey);
    if (nameKey) existingNames.add(nameKey);
    addedCount += 1;
  }

  return { addedCount, skippedCount };
}

export function createNamedAsset(
  state: DirectorWorkspaceState,
  input: { name: string; type: AssetType },
): ManifestAsset {
  const cleanName = String(input.name || "").trim() || "未命名资产";
  const type: AssetType = input.type || "prop";
  const existingIds = new Set(state.assets.map((a) => a.asset_id));
  let idx = 1;
  let assetId = `${type}_01`;
  while (existingIds.has(assetId)) {
    idx += 1;
    assetId = `${type}_${String(idx).padStart(2, "0")}`;
  }
  const starter = buildStarterAssetFromTag({
    asset_id: assetId,
    name: cleanName,
    type,
    tier: "hero",
    scene_ids: [],
  });
  state.assets.push(starter);
  return starter;
}

export function applyCoCreationScriptToScenes(
  state: DirectorWorkspaceState,
  rawText: string,
): { ok: boolean; blockedByLock?: boolean; sceneCount: number; error?: string } {
  const targetUnitId = state.active_unit_id || null;
  const activeScenes = targetUnitId
    ? state.scenes.filter((s) => (s.unit_id || targetUnitId) === targetUnitId)
    : state.scenes;
  if (activeScenes.some((s) => s.locked)) {
    return {
      ok: false,
      blockedByLock: true,
      sceneCount: activeScenes.length,
      error: "剧本已锁定（绝对阀门已开启），请先点右上角「🔓 解锁剧本」再写入。",
    };
  }

  const trimmed = String(rawText || "").trim();
  if (!trimmed) {
    return { ok: false, sceneCount: activeScenes.length, error: "待写入的剧本内容为空。" };
  }

  const parsed = parseUnifiedScript(trimmed, { unitId: targetUnitId || undefined });
  const nextScenes: DirectorScene[] =
    parsed.scenes.length > 0
      ? parsed.scenes.map((ps) => ({
          scene_id: ps.scene_id,
          ...(targetUnitId ? { unit_id: targetUnitId } : {}),
          title: ps.title,
          script: ps.script,
          locked: false,
          needs_update: false,
        }))
      : [
          {
            scene_id: targetUnitId ? `${targetUnitId}_SC01` : "SC01",
            ...(targetUnitId ? { unit_id: targetUnitId } : {}),
            title: "第一场",
            script: trimmed,
            locked: false,
            needs_update: false,
          },
        ];

  const otherScenes = targetUnitId
    ? state.scenes.filter((s) => (s.unit_id || targetUnitId) !== targetUnitId)
    : [];
  state.scenes = [...otherScenes, ...nextScenes];
  state.unified_script = serializeScenesToUnifiedScript(nextScenes);
  return { ok: true, sceneCount: nextScenes.length };
}
