import axios from "axios"
import { compilePrompt, formatWeightedTag } from "../utils/promptCompiler"
import { translateCascadePhrase, hasChinese } from "./translateService"

const AI_CONFIG_KEY = "pa_ai_config"

export const AI_PRESETS = [
    {
        id: "deepseek",
        name: "DeepSeek",
        baseUrl: "https://api.deepseek.com/v1",
        model: "deepseek-chat",
    },
    {
        id: "gemini",
        name: "Google Gemini",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
        model: "gemini-2.5-flash",
    },
    {
        id: "siliconflow",
        name: "硅基流动 SiliconFlow",
        baseUrl: "https://api.siliconflow.cn/v1",
        model: "Qwen/Qwen2.5-7B-Instruct",
    },
    {
        id: "ollama",
        name: "本地 Ollama",
        baseUrl: "http://localhost:11434/v1",
        model: "qwen2.5",
    },
]

export function loadAIConfig() {
    try {
        const raw = localStorage.getItem(AI_CONFIG_KEY)
        if (raw) {
            const parsed = JSON.parse(raw)
            return {
                enabled: Boolean(parsed.enabled),
                baseUrl: parsed.baseUrl || "https://api.deepseek.com/v1",
                apiKey: parsed.apiKey || "",
                model: parsed.model || "deepseek-chat",
            }
        }
    } catch (e) {}
    return {
        enabled: false,
        baseUrl: "https://api.deepseek.com/v1",
        apiKey: "",
        model: "deepseek-chat",
    }
}

export function saveAIConfig(cfg) {
    try {
        localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(cfg))
    } catch (e) {}
}

export function isAIConfigured(cfg) {
    if (!cfg || !cfg.enabled) return false
    const url = (cfg.baseUrl || "").trim()
    const model = (cfg.model || "").trim()
    const key = (cfg.apiKey || "").trim()
    if (!url || !model) return false
    const isLocal = url.includes("localhost") || url.includes("127.0.0.1")
    return isLocal || key.length > 0
}

function formatCapsuleChinese(cap) {
    const label = (cap.label || cap.en || "").trim()
    if (!label) return ""
    return label
}

function groupCapsulesForNL(capsules = []) {
    const active = capsules.filter((c) => !c.disabled && (c.label || c.en))
    const buckets = {
        composition: [],
        anchors: [],
        subjectDetails: [],
        environment: [],
        optics: [],
        styleAndRender: [],
    }

    const compSet = new Set(["global_composition", "ops_composition"])
    const envSet = new Set(["scene_env", "vfx_dynamics"])
    const optSet = new Set(["global_optics", "ops_effect"])
    const styleSet = new Set([
        "global_style",
        "ops_style",
        "pbr_material",
        "global_render",
        "ops_quality",
        "ops_normal",
        "global_asset_spec",
        "asset_spec",
        "ops_command",
    ])

    // Merge wildcard groups in same (anchorId, dimId) into `{A|B}` notation
    const wildcardMap = new Map()
    const collapsed = []
    for (const c of active) {
        if (!c.isWildcard) {
            collapsed.push(c)
            continue
        }
        const key = `${c.anchorId || ""}::${c.dimId || c.colorType}`
        if (!wildcardMap.has(key)) {
            const holder = { ...c, _wildLabels: [formatCapsuleChinese(c)] }
            wildcardMap.set(key, holder)
            collapsed.push(holder)
        } else {
            wildcardMap.get(key)._wildLabels.push(formatCapsuleChinese(c))
        }
    }

    for (const c of collapsed) {
        const text = c._wildLabels ? `{${c._wildLabels.join("|")}}` : formatCapsuleChinese(c)
        if (!text) continue
        const dim = c.dimId || ""
        const col = c.colorType || ""

        if (dim === "anchor") {
            buckets.anchors.push(text)
        } else if (compSet.has(dim) || compSet.has(col)) {
            buckets.composition.push(text)
        } else if (envSet.has(dim) || envSet.has(col)) {
            buckets.environment.push(text)
        } else if (optSet.has(dim) || optSet.has(col)) {
            buckets.optics.push(text)
        } else if (styleSet.has(dim) || styleSet.has(col)) {
            buckets.styleAndRender.push(text)
        } else {
            buckets.subjectDetails.push(text)
        }
    }

    return buckets
}

/**
 * 本地零配置中文句法组装引擎：
 * 按 [构图视角] + [主体支点] + [特征/服饰/姿态] + [环境特效] + [光影光学] + [画风/材质/渲染/规范] 编织自然中文描述
 */
export function composeChineseLocally(capsules = []) {
    const b = groupCapsulesForNL(capsules)
    const parts = []

    if (b.composition.length > 0) {
        parts.push(`采用${b.composition.join("、")}视角构图`)
    }

    if (b.anchors.length > 0) {
        const subj = b.anchors.length > 1 ? b.anchors.join("与") + "同框" : b.anchors[0]
        parts.push(`画面主体为${subj}`)
    }

    if (b.subjectDetails.length > 0) {
        parts.push(`具有${b.subjectDetails.join("、")}特征`)
    }

    if (b.environment.length > 0) {
        parts.push(`身处${b.environment.join("、")}之中`)
    }

    if (b.optics.length > 0) {
        parts.push(`呈现${b.optics.join("、")}光影氛围`)
    }

    if (b.styleAndRender.length > 0) {
        parts.push(`整体为${b.styleAndRender.join("、")}风格与渲染质感`)
    }

    if (parts.length === 0) return ""
    return parts.join("，") + "。"
}

async function callOpenAICompatible(cfg, systemPrompt, userPrompt) {
    const base = cfg.baseUrl.replace(/\/+$/, "")
    const url = `${base}/chat/completions`
    const headers = { "Content-Type": "application/json" }
    if (cfg.apiKey && cfg.apiKey.trim()) {
        headers.Authorization = `Bearer ${cfg.apiKey.trim()}`
    }
    const res = await axios.post(
        url,
        {
            model: cfg.model,
            temperature: 0.4,
            messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: userPrompt },
            ],
        },
        { headers, timeout: 18000 }
    )
    const content = res?.data?.choices?.[0]?.message?.content
    return (content || "").trim()
}

/**
 * 第一步 -> 第二步：将胶囊串连为中文自然语言描述（优先 BYOK AI，否则本地引擎）
 */
export async function composeChineseDescription(capsules = [], aiConfig = null) {
    const active = capsules.filter((c) => !c.disabled && (c.label || c.en))
    if (active.length === 0) {
        return { text: "", engine: "local" }
    }

    const localText = composeChineseLocally(active)
    if (!isAIConfigured(aiConfig)) {
        return { text: localText, engine: "local" }
    }

    const tagSummary = active
        .map((c) => {
            const w = c.weight && Math.abs(c.weight - 1) > 0.01 ? `(权重:${c.weight})` : ""
            const wild = c.isWildcard ? "[通配符变体]" : ""
            return `- ${c.label || c.en} (${c.en})${w}${wild}`
        })
        .join("\n")

    const systemPrompt =
        "你是资深 AI 视觉概念导演。请将用户提供的零散画面关键词串连成一段通顺、有画面感、镜头语言精准的中文画面描述（1~3句，不超过160字）。必须保留所有主体和关键视觉要素；如果存在通配符变体，请保留 {选项A|选项B} 写法。只输出中文描述正文，不要任何解释、标题或引号。"
    const userPrompt = `已选视觉关键词：\n${tagSummary}\n\n请串连润色为中文画面描述：`

    try {
        const aiText = await callOpenAICompatible(aiConfig, systemPrompt, userPrompt)
        if (aiText) {
            return { text: aiText, engine: "ai" }
        }
    } catch (err) {
        return {
            text: localText,
            engine: "local-fallback",
            error: err?.response?.data?.error?.message || err?.message || "AI 请求失败，已回退本地引擎",
        }
    }
    return { text: localText, engine: "local" }
}

const BOILERPLATE_RE = /^(采用|视角构图|画面主体为|具有|特征|身处|之中|呈现|光影氛围|整体为|风格与渲染质感|同框)+$/

function extractCustomChineseClauses(chineseText, capsules = []) {
    if (!chineseText || !chineseText.trim()) return []
    const knownLabels = capsules
        .filter((c) => !c.disabled)
        .map((c) => (c.label || "").trim().toLowerCase())
        .filter(Boolean)

    // Strip standard structural prefixes/suffixes so we can inspect remaining segments
    const rawClauses = chineseText
        .split(/[，,。；;！!\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)

    const extra = []
    for (let clause of rawClauses) {
        let stripped = clause
            .replace(/^采用/, "")
            .replace(/视角构图$/, "")
            .replace(/^画面主体为/, "")
            .replace(/同框$/, "")
            .replace(/^具有/, "")
            .replace(/特征$/, "")
            .replace(/^身处/, "")
            .replace(/之中$/, "")
            .replace(/^呈现/, "")
            .replace(/光影氛围$/, "")
            .replace(/^整体为/, "")
            .replace(/风格与渲染质感$/, "")
            .trim()

        if (!stripped || BOILERPLATE_RE.test(stripped)) continue

        // Split sub-items by顿号 '、' and keep only items not matching existing capsule labels
        const subItems = stripped
            .split(/[、]+/)
            .map((s) => s.trim())
            .filter(Boolean)

        const novelParts = subItems.filter((item) => {
            const lower = item.toLowerCase()
            if (lower.startsWith("{") && lower.endsWith("}")) return false
            return !knownLabels.some((lbl) => lower === lbl || lbl.includes(lower) || lower.includes(lbl))
        })

        // If user rewrote a whole sentence with connectors like "与" or action verbs, keep novelParts joined
        if (novelParts.length > 0) {
            extra.push(novelParts.join("，"))
        }
    }
    return extra
}

/**
 * 第二步 -> 第三步：将中文自然语言 + 胶囊编译为 ComfyUI (SDXL / Flux) 英文 Prompt
 */
export async function compileNLToComfyUI(
    chineseText = "",
    capsules = [],
    outputMode = "sdxl",
    translateServer = "mymemory",
    aiConfig = null,
    selectedAnchor = null,
    anchorsMap = {}
) {
    const active = capsules.filter((c) => !c.disabled && c.en && c.en.trim())
    const cleanZh = (chineseText || "").trim()

    if (isAIConfigured(aiConfig) && cleanZh) {
        const weightedTags = active
            .map((c) => `${c.label || c.en}: ${formatWeightedTag(c.en, c.weight ?? 1)}${c.isWildcard ? " [wildcard]" : ""}`)
            .join("\n")

        const systemPrompt =
            outputMode === "flux"
                ? "You are an expert ComfyUI & Flux.1 prompt engineer. Convert the user's refined Chinese scene description (along with the reference English visual tags) into a single, cohesive, vivid natural-language English prompt optimized for Flux. Faithfully preserve all actions, spatial relationships, camera angles, and details added in the Chinese text. If there are wildcard choices, preserve `{optionA|optionB}` syntax. Output ONLY the final English prompt."
                : "You are an expert ComfyUI & SDXL prompt engineer. Combine the weighted English tags and any new visual elements/actions from the user's Chinese description into a clean, comma-separated SDXL prompt. Preserve exact weights like `(tag:1.2)` and `{optionA|optionB}` wildcard syntax. Translate any newly added Chinese details into concise English booru/SDXL tags. Output ONLY the final comma-separated English prompt."

        const userPrompt = `中文精修描述：\n${cleanZh}\n\n参考选中胶囊：\n${weightedTags || "(无)"}`

        try {
            const aiOut = await callOpenAICompatible(aiConfig, systemPrompt, userPrompt)
            if (aiOut) {
                return { text: aiOut, engine: "ai" }
            }
        } catch (err) {
            const localRes = await compileLocallyWithDelta(
                cleanZh,
                active,
                outputMode,
                translateServer,
                selectedAnchor,
                anchorsMap
            )
            return {
                text: localRes,
                engine: "local-fallback",
                error: err?.response?.data?.error?.message || err?.message || "AI 编译失败，已回退本地引擎",
            }
        }
    }

    const localOut = await compileLocallyWithDelta(
        cleanZh,
        active,
        outputMode,
        translateServer,
        selectedAnchor,
        anchorsMap
    )
    return { text: localOut, engine: "local" }
}

async function compileLocallyWithDelta(
    cleanZh,
    activeCapsules,
    outputMode,
    translateServer,
    selectedAnchor = null,
    anchorsMap = {}
) {
    const baseCompiled = compilePrompt(outputMode, selectedAnchor, activeCapsules, anchorsMap)
    if (!cleanZh) return baseCompiled

    const extraClauses = extractCustomChineseClauses(cleanZh, activeCapsules)
    if (extraClauses.length === 0) return baseCompiled

    const translatedExtras = []
    for (const clause of extraClauses) {
        if (!hasChinese(clause)) {
            translatedExtras.push(clause)
        } else {
            const res = await translateCascadePhrase(clause, translateServer)
            if (res && res.en) translatedExtras.push(res.en)
        }
    }

    const cleanExtras = translatedExtras.map((s) => s.trim()).filter(Boolean)
    if (cleanExtras.length === 0) return baseCompiled

    if (outputMode === "flux") {
        const extraSentence = cleanExtras.join(", ")
        if (!baseCompiled) return extraSentence
        return baseCompiled.endsWith(".")
            ? `${baseCompiled.slice(0, -1)}, ${extraSentence}.`
            : `${baseCompiled}, ${extraSentence}`
    }

    // SDXL mode: merge comma-separated tags
    return baseCompiled ? `${baseCompiled}, ${cleanExtras.join(", ")}` : cleanExtras.join(", ")
}
