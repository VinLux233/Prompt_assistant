/**
 * Dual-engine prompt compiler (Multi-Subject + Orthogonal Dual-Track + Dynamic Prompts Wildcards).
 */

export const TRACK2_GLOBAL_PRIORITY = [
    "ops_appearance",
    "pbr_material",
    "global_composition",
    "ops_composition",
    "global_optics",
    "ops_effect",
    "global_style",
    "ops_style",
    "ops_normal",
    "global_render",
    "ops_quality",
    "global_asset_spec",
    "asset_spec",
    "ops_command",
]

export const TRACK1_DIM_PRIORITY = [
    "anchor",
    "sub_type",
    "appearance",
    "anatomy_surface",
    "mech_structure",
    "outfit_material",
    "pbr_material",
    "surface_wear",
    "pose_action",
    "scene_env",
    "vfx_dynamics",
]

export const SDXL_CATEGORY_PRIORITY = [
    "domain",
    ...TRACK1_DIM_PRIORITY,
    "custom",
    ...TRACK2_GLOBAL_PRIORITY,
]

const TRACK2_SET = new Set(TRACK2_GLOBAL_PRIORITY)

export function formatWeightedTag(text, weight = 1) {
    const cleanText = (text || "").trim()
    if (!cleanText) return ""
    const normalized = Math.round(Number(weight) * 100) / 100
    if (!normalized || Math.abs(normalized - 1) < 0.001) {
        return cleanText
    }
    return `(${cleanText}:${normalized})`
}

/**
 * Collapse wildcard capsules sharing the same (subject, dimId) into `{A|B|C}` tokens
 * while keeping normal capsules intact.
 */
function collapseWildcardGroups(list) {
    const out = []
    const wildcardGroups = new Map()

    for (const c of list) {
        if (!c.isWildcard) {
            out.push({
                ...c,
                _compiledText: formatWeightedTag(c.en, c.weight ?? 1),
            })
            continue
        }
        const groupKey = `${c.anchorId || ""}::${c.dimId || c.colorType}`
        if (!wildcardGroups.has(groupKey)) {
            const placeholder = {
                ...c,
                _wildcardItems: [formatWeightedTag(c.en, c.weight ?? 1)],
                _compiledText: "",
            }
            wildcardGroups.set(groupKey, placeholder)
            out.push(placeholder)
        } else {
            wildcardGroups.get(groupKey)._wildcardItems.push(formatWeightedTag(c.en, c.weight ?? 1))
        }
    }

    for (const item of out) {
        if (item._wildcardItems) {
            const items = item._wildcardItems.filter(Boolean)
            item._compiledText = items.length > 0 ? `{${items.join("|")}}` : ""
        }
    }
    return out
}

/**
 * Compile active capsules into SDXL Tag mode string with Dynamic Prompts `{A|B}` support.
 */
export function compileSDXL(capsules = []) {
    const active = capsules
        .map((c, idx) => ({ ...c, _idx: idx }))
        .filter((c) => !c.disabled && c.en && c.en.trim())

    const anchorOrder = []
    for (const c of active) {
        if (c.dimId === "anchor" && !anchorOrder.includes(c.id)) {
            anchorOrder.push(c.id)
        }
    }

    const track1 = []
    const custom = []
    const track2 = []

    for (const c of active) {
        if (c.dimId === "custom" || c.colorType === "custom") {
            custom.push(c)
        } else if (TRACK2_SET.has(c.dimId) || TRACK2_SET.has(c.colorType)) {
            track2.push(c)
        } else {
            track1.push(c)
        }
    }

    track1.sort((a, b) => {
        const sa = anchorOrder.indexOf(a.anchorId || a.id)
        const sb = anchorOrder.indexOf(b.anchorId || b.id)
        const rankSA = sa === -1 ? 999 : sa
        const rankSB = sb === -1 ? 999 : sb
        if (rankSA !== rankSB) return rankSA - rankSB

        const pa = TRACK1_DIM_PRIORITY.indexOf(a.dimId)
        const pb = TRACK1_DIM_PRIORITY.indexOf(b.dimId)
        const rankPA = pa === -1 ? 500 : pa
        const rankPB = pb === -1 ? 500 : pb
        if (rankPA !== rankPB) return rankPA - rankPB
        return a._idx - b._idx
    })

    track2.sort((a, b) => {
        const pa = TRACK2_GLOBAL_PRIORITY.indexOf(a.dimId || a.colorType)
        const pb = TRACK2_GLOBAL_PRIORITY.indexOf(b.dimId || b.colorType)
        const rankA = pa === -1 ? 500 : pa
        const rankB = pb === -1 ? 500 : pb
        if (rankA !== rankB) return rankA - rankB
        return a._idx - b._idx
    })

    const collapsed = [
        ...collapseWildcardGroups(track1),
        ...collapseWildcardGroups(custom),
        ...collapseWildcardGroups(track2),
    ]

    return collapsed
        .map((c) => c._compiledText)
        .filter(Boolean)
        .join(", ")
}

function compileSingleSubjectFlux(anchorObj, subjectCapsules) {
    if (!anchorObj || !anchorObj.flux_template) {
        return collapseWildcardGroups(subjectCapsules)
            .map((c) => c._compiledText)
            .filter(Boolean)
            .join(", ")
    }

    const byDim = {}
    for (const c of subjectCapsules) {
        if (c.dimId === "anchor") continue
        if (!byDim[c.dimId]) byDim[c.dimId] = []
        byDim[c.dimId].push(c)
    }

    let text = anchorObj.flux_template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) => {
        const caps = byDim[key]
        if (!caps || caps.length === 0) return "__EMPTY__"
        const normal = caps.filter((c) => !c.isWildcard).map((c) => c.en.trim())
        const wild = caps.filter((c) => c.isWildcard).map((c) => c.en.trim())
        const parts = [...normal]
        if (wild.length > 0) parts.push(`{${wild.join("|")}}`)
        return parts.join(", ")
    })

    text = text
        .replace(/,\s*(?:featuring|wearing|in|placed on|crafted from|with|at|on|of)\s*__EMPTY__/gi, "")
        .replace(/(?:featuring|wearing|in|placed on|crafted from|with|at|on|of)\s*__EMPTY__\s*,?/gi, "")
        .replace(/__EMPTY__/g, "")
        .replace(/\s+([,.!?])/g, "$1")
        .replace(/,\s*,+/g, ",")
        .replace(/,\s*\./g, ".")
        .replace(/\s{2,}/g, " ")
        .trim()
        .replace(/^,\s*/, "")
        .replace(/[,.]\s*$/, "")

    return text
}

/**
 * Compile active capsules into Flux Natural Language mode string with Dynamic Prompts `{A|B}` support.
 */
export function compileFlux(focusedAnchor, capsules = [], anchorsMap = {}) {
    const active = capsules.filter((c) => !c.disabled && c.en && c.en.trim())
    if (active.length === 0) return ""

    const anchorCaps = active.filter((c) => c.dimId === "anchor")
    const customCaps = active.filter((c) => c.dimId === "custom" || c.colorType === "custom")
    const globalCaps = active
        .map((c, idx) => ({ ...c, _idx: idx }))
        .filter((c) => TRACK2_SET.has(c.dimId) || TRACK2_SET.has(c.colorType))
        .sort((a, b) => {
            const pa = TRACK2_GLOBAL_PRIORITY.indexOf(a.dimId || a.colorType)
            const pb = TRACK2_GLOBAL_PRIORITY.indexOf(b.dimId || b.colorType)
            if (pa !== pb) return pa - pb
            return a._idx - b._idx
        })

    const track1NonAnchor = active.filter(
        (c) => c.dimId !== "anchor" && c.dimId !== "custom" && !TRACK2_SET.has(c.dimId) && !TRACK2_SET.has(c.colorType)
    )

    let subjectText = ""
    if (anchorCaps.length > 1) {
        const clauses = anchorCaps
            .map((ac) => {
                const anchorDef = anchorsMap[ac.id] || (focusedAnchor && focusedAnchor.id === ac.id ? focusedAnchor : null)
                const ownCaps = track1NonAnchor.filter(
                    (c) => (c.anchorId || (focusedAnchor && focusedAnchor.id)) === ac.id
                )
                const clause = compileSingleSubjectFlux(anchorDef || { flux_template: ac.en }, ownCaps)
                return clause || ac.en.trim()
            })
            .filter(Boolean)

        if (clauses.length > 1) {
            const last = clauses.pop()
            subjectText = `${clauses.join(", together with ")}, together with ${last}`
        } else {
            subjectText = clauses[0] || ""
        }
    } else if (anchorCaps.length === 1) {
        const ac = anchorCaps[0]
        const anchorDef = anchorsMap[ac.id] || (focusedAnchor && focusedAnchor.id === ac.id ? focusedAnchor : null)
        subjectText = compileSingleSubjectFlux(anchorDef, track1NonAnchor)
    } else {
        subjectText = collapseWildcardGroups(track1NonAnchor)
            .map((c) => c._compiledText)
            .filter(Boolean)
            .join(", ")
    }

    const extraParts = [
        ...collapseWildcardGroups(customCaps).map((c) => c._compiledText),
        ...collapseWildcardGroups(globalCaps).map((c) => c._compiledText),
    ].filter(Boolean)

    let finalStr = subjectText
    if (extraParts.length > 0) {
        finalStr = finalStr ? `${finalStr}, ${extraParts.join(", ")}` : extraParts.join(", ")
    }

    finalStr = finalStr.replace(/\s+([,.!?])/g, "$1").trim()
    if (finalStr && !/[.!?]$/.test(finalStr)) {
        finalStr += "."
    }
    return finalStr
}

/**
 * Roll one random concrete realization from Dynamic Prompts `{A|B|C}` syntax.
 */
export function rollWildcardPreview(text = "") {
    return String(text).replace(/\{([^{}]+\|[^{}]+)\}/g, (_, group) => {
        const choices = group.split("|").map((s) => s.trim()).filter(Boolean)
        if (choices.length === 0) return ""
        return choices[Math.floor(Math.random() * choices.length)]
    })
}

export const NEGATIVE_PRESETS = [
    {
        id: "neg_preset_quality",
        label: "🛡️ 通用防崩坏",
        en: "worst quality, low quality, normal quality, blurry, bad anatomy, bad hands, extra fingers, deformed",
    },
    {
        id: "neg_preset_watermark",
        label: "🚫 去文字水印",
        en: "text, watermark, logo, signature, username, artist name, frame, border",
    },
    {
        id: "neg_preset_clean_bg",
        label: "🧹 背景纯净无杂物",
        en: "clutter, messy background, distracting objects, crowd",
    },
    {
        id: "neg_preset_no_cgi",
        label: "🎭 拒绝塑料/CGI感",
        en: "plastic skin, overly smooth, airbrushed, uncanny valley, CGI",
    },
]

const HUMAN_ANCHOR_IDS = new Set([
    "anc_male_adult",
    "anc_female_adult",
    "anc_child",
    "anc_elderly",
    "anc_archetype",
])

/**
 * Derive smart negative tokens based on active positive capsules.
 * @param {Array} capsules
 * @returns {Array<{token: string, reason: string}>}
 */
export function deriveSmartNegatives(capsules = []) {
    const active = capsules.filter((c) => !c.disabled)
    if (active.length === 0) return []

    const derived = []
    const seen = new Set()
    const pushTokens = (rawStr, reason) => {
        const parts = Array.isArray(rawStr) ? rawStr : String(rawStr).split(",")
        for (const p of parts) {
            const token = p.trim()
            if (!token) continue
            const key = token.toLowerCase()
            if (!seen.has(key)) {
                seen.add(key)
                derived.push({ token, reason })
            }
        }
    }

    // 1. Explicit negative fields from active positive capsules (e.g., globalAssetPresets)
    for (const c of active) {
        if (c.negative) {
            pushTokens(c.negative, c.label || "预设规范")
        }
    }

    // 2. Human vs Non-human anchor derivation
    const anchorCaps = active.filter((c) => c.dimId === "anchor")
    const hasHuman = anchorCaps.some(
        (c) => HUMAN_ANCHOR_IDS.has(c.id) || /\b(1boy|1girl|1child|elderly|man|woman)\b/i.test(c.en || "")
    )
    const hasNonHuman = anchorCaps.some(
        (c) => !HUMAN_ANCHOR_IDS.has(c.id) && /\bno humans\b/i.test(c.en || "")
    )

    if (hasHuman) {
        pushTokens("bad anatomy, bad hands, extra fingers, missing fingers, extra limbs, malformed face", "人物解剖防崩坏")
    } else if (hasNonHuman && !hasHuman) {
        pushTokens("human, person, people", "无人类主体规范")
    }

    // 3. Photorealistic vs 2D/Anime style mutual derivation
    const allText = active.map((c) => `${c.en || ""} ${c.label || ""}`).join(" ")
    const isPhotoreal = /\b(photorealistic|85mm|100mm|Portra|CineStill|Unreal Engine|Octane|Redshift|Megascans|photography)\b/i.test(
        allText
    )
    const is2DAnime = /\b(anime|cel-?shaded|watercolor|impasto|ink wash|sumi-e|2d|illustration)\b/i.test(allText) ||
        /赛璐璐|水彩|厚涂|水墨|二次元/.test(allText)

    if (isPhotoreal && !is2DAnime) {
        pushTokens("anime, cartoon, 2d illustration, sketch", "写实摄影排除二次元")
    } else if (is2DAnime && !isPhotoreal) {
        pushTokens("photorealistic, photo, 3d render", "二次元/绘画排除写实")
    }

    return derived
}

/**
 * Compile final Negative Prompt string from manual/preset negative capsules + optional smart derivation.
 * Manual weighted capsules take precedence over plain derived tokens when deduplicating.
 */
export function compileNegative(capsules = [], negativeCapsules = [], options = { autoDerive: true }) {
    const seen = new Set()
    const result = []

    // 1. Manual / Preset / Blacklist negative capsules (with weight support)
    for (const nc of negativeCapsules) {
        if (nc.disabled || !nc.en || !nc.en.trim()) continue
        const weight = nc.weight ?? 1
        const parts = String(nc.en)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)

        if (parts.length === 1) {
            const key = parts[0].toLowerCase()
            if (!seen.has(key)) {
                seen.add(key)
                result.push(formatWeightedTag(parts[0], weight))
            }
        } else {
            // Multi-token preset: if weighted != 1, wrap whole or each; keeping clean weighted group or tokens
            for (const p of parts) {
                const key = p.toLowerCase()
                if (!seen.has(key)) {
                    seen.add(key)
                    result.push(formatWeightedTag(p, weight))
                }
            }
        }
    }

    // 2. Smart auto-derived negative tokens
    if (options?.autoDerive) {
        const derived = deriveSmartNegatives(capsules)
        for (const item of derived) {
            const key = item.token.toLowerCase()
            if (!seen.has(key)) {
                seen.add(key)
                result.push(item.token)
            }
        }
    }

    return result.join(", ")
}

export function compilePrompt(mode, anchor, capsules, anchorsMap = {}) {
    if (mode === "flux") {
        return compileFlux(anchor, capsules, anchorsMap)
    }
    return compileSDXL(capsules)
}
