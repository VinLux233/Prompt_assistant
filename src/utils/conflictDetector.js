/**
 * Duplicate English tag detector & non-blocking Soft Conflict Warning engine.
 */

/**
 * Scan Track 1 tree and Track 2 OPS dictionary for matching English prompt text.
 * Returns { location, label, en } if found, or null.
 */
export function findDuplicateOption(enText, tree, opsCategories = []) {
    const target = (enText || "").trim().toLowerCase()
    if (!target) return null

    for (const dom of tree?.domains || []) {
        for (const anc of dom.anchors || []) {
            for (const dim of anc.dimensions || []) {
                for (const opt of dim.options || []) {
                    if ((opt.en || "").trim().toLowerCase() === target) {
                        return {
                            location: `${anc.label} / ${dim.dim_name}`,
                            label: opt.label,
                            en: opt.en,
                        }
                    }
                }
            }
        }
    }

    for (const cat of opsCategories || []) {
        for (const sub of cat.subGroups || []) {
            for (const opt of sub.options || []) {
                if ((opt.en || "").trim().toLowerCase() === target) {
                    return {
                        location: `${cat.name} / ${sub.name}`,
                        label: opt.label,
                        en: opt.en,
                    }
                }
            }
        }
    }

    return null
}

/**
 * Detect soft semantic/parameter conflicts among active non-wildcard capsules.
 * Never blocks or removes capsules; returns a map: { [capsuleId]: string[] }.
 */
export function detectSoftConflicts(capsules = []) {
    const warnings = {}
    const addWarn = (id, msg) => {
        if (!warnings[id]) warnings[id] = []
        if (!warnings[id].includes(msg)) warnings[id].push(msg)
    }

    const active = capsules.filter((c) => !c.disabled && !c.isWildcard)
    const byId = new Map(active.map((c) => [c.id, c]))

    // 1. Pure white background vs Pure black background
    if (byId.has("spec_white_bg") && byId.has("spec_black_bg")) {
        const msg = "同时包含纯白无影底与纯黑底设定，可能导致出图背景灰暗"
        addWarn("spec_white_bg", msg)
        addWarn("spec_black_bg", msg)
    }

    // 2. ZBrush clay sculpt vs Color film / watercolor / impasto
    const clayCaps = active.filter((c) => c.id === "spec_zbrush_clay" || c.id === "gl_rp_zbrush")
    const colorStyleCaps = active.filter((c) =>
        ["gl_opt_portra", "gl_opt_cinestill", "gl_sty_watercolor", "gl_sty_impasto"].includes(c.id) ||
        c.dimId === "ops_style"
    )
    if (clayCaps.length > 0 && colorStyleCaps.length > 0) {
        const msg = "白模泥塑与彩色绘画/胶片风格并存，可能削弱纯白模质感"
        clayCaps.forEach((c) => addWarn(c.id, msg))
        colorStyleCaps.forEach((c) => addWarn(c.id, msg))
    }

    // 3. Multiple non-wildcard scene_env capsules
    const sceneCaps = active.filter((c) => c.dimId === "scene_env")
    if (sceneCaps.length > 1) {
        const msg = "同时选中多个环境场景（非变体池），可能导致背景融合混乱"
        sceneCaps.forEach((c) => addWarn(c.id, msg))
    }

    // 4. Conflicting shot framing (Close-up vs Wide / Establishing / Full body)
    const closeCaps = active.filter(
        (c) => /close-?up|macro|特写/i.test(`${c.en} ${c.label}`)
    )
    const wideCaps = active.filter(
        (c) => /establishing|wide shot|full body|全景|远景|全身/i.test(`${c.en} ${c.label}`)
    )
    if (closeCaps.length > 0 && wideCaps.length > 0) {
        const msg = "同时包含特写镜头与远景/全景构图，可能导致景别构图冲突"
        closeCaps.forEach((c) => addWarn(c.id, msg))
        wideCaps.forEach((c) => addWarn(c.id, msg))
    }

    // 5. Explicit excludes metadata in tree
    for (const c of active) {
        if (Array.isArray(c.excludes)) {
            for (const exId of c.excludes) {
                if (byId.has(exId)) {
                    const other = byId.get(exId)
                    const msg = `与「${other.label}」存在语义互斥，建议确认或设为 🎲 变体`
                    addWarn(c.id, msg)
                    addWarn(other.id, msg)
                }
            }
        }
    }

    return warnings
}
