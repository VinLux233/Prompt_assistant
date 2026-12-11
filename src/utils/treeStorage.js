/**
 * LocalStorage persistence & deep-merge layer for cascade_tree.json (Stage 3 + 8.0).
 */

export const STORAGE_KEY = "prompt_assistant_patches_v1"
const LEGACY_STORAGE_KEY = "ops_cascade_tree_patches_v3"

export function getEmptyPatches() {
    return {
        importedTree: null,
        addedDomains: [],
        addedAnchors: [],
        addedOptions: [],
        addedOpsOptions: [],
        editedOptions: {},
        deletedOptionIds: [],
        customRecipes: [],
        deletedRecipeIds: [],
    }
}

export function loadPatches() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY)
        if (!raw) return getEmptyPatches()
        const parsed = JSON.parse(raw)
        return {
            ...getEmptyPatches(),
            ...parsed,
            addedDomains: Array.isArray(parsed.addedDomains) ? parsed.addedDomains : [],
            addedAnchors: Array.isArray(parsed.addedAnchors) ? parsed.addedAnchors : [],
            addedOptions: Array.isArray(parsed.addedOptions) ? parsed.addedOptions : [],
            addedOpsOptions: Array.isArray(parsed.addedOpsOptions) ? parsed.addedOpsOptions : [],
            editedOptions: parsed.editedOptions && typeof parsed.editedOptions === "object" ? parsed.editedOptions : {},
            deletedOptionIds: Array.isArray(parsed.deletedOptionIds) ? parsed.deletedOptionIds : [],
            customRecipes: Array.isArray(parsed.customRecipes) ? parsed.customRecipes : [],
            deletedRecipeIds: Array.isArray(parsed.deletedRecipeIds) ? parsed.deletedRecipeIds : [],
        }
    } catch (e) {
        console.error("[treeStorage] Failed to load patches:", e)
        return getEmptyPatches()
    }
}

export function savePatches(patches) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(patches))
    } catch (e) {
        console.error("[treeStorage] Failed to save patches:", e)
    }
}

export function resetPatches() {
    localStorage.removeItem(STORAGE_KEY)
    localStorage.removeItem(LEGACY_STORAGE_KEY)
    return getEmptyPatches()
}

export function buildMergedTree(staticTree, patches) {
    const base = JSON.parse(JSON.stringify(patches?.importedTree || staticTree))
    const deletedSet = new Set(patches?.deletedOptionIds || [])
    const editedMap = patches?.editedOptions || {}

    if (!Array.isArray(base.domains)) base.domains = []

    // Merge user-added domains
    for (const dom of patches?.addedDomains || []) {
        if (!dom?.domain_id) continue
        if (!base.domains.some((d) => d.domain_id === dom.domain_id)) {
            base.domains.push({ ...dom, anchors: [], _isCustom: true })
        }
    }

    // Merge user-added anchors into domains
    for (const entry of patches?.addedAnchors || []) {
        if (!entry?.anchor || !entry?.domainId) continue
        const targetDom = base.domains.find((d) => d.domain_id === entry.domainId)
        if (targetDom) {
            if (!Array.isArray(targetDom.anchors)) targetDom.anchors = []
            if (!targetDom.anchors.some((a) => a.id === entry.anchor.id)) {
                targetDom.anchors.push({ ...entry.anchor, _isCustom: true })
            }
        }
    }

    for (const domain of base.domains) {
        for (const anchor of domain.anchors || []) {
            for (const dim of anchor.dimensions || []) {
                dim.options = (dim.options || [])
                    .filter((opt) => !deletedSet.has(opt.id))
                    .map((opt) => {
                        if (editedMap[opt.id]) {
                            return { ...opt, ...editedMap[opt.id], _isCustom: true }
                        }
                        return opt
                    })
            }
        }
    }

    for (const gd of base.globalDimensions || []) {
        gd.options = (gd.options || [])
            .filter((opt) => !deletedSet.has(opt.id))
            .map((opt) => {
                if (editedMap[opt.id]) {
                    return { ...opt, ...editedMap[opt.id], _isCustom: true }
                }
                return opt
            })
    }

    // Append user-added options
    for (const entry of patches?.addedOptions || []) {
        if (!entry?.option || deletedSet.has(entry.option.id)) continue
        if (entry.anchorId === "__GLOBAL__") {
            const gdim = (base.globalDimensions || []).find((d) => d.dim_id === entry.dimId)
            if (gdim) {
                const override = editedMap[entry.option.id]
                gdim.options.push({ ...entry.option, ...(override || {}), _isCustom: true })
            }
            continue
        }
        for (const domain of base.domains) {
            const anchor = (domain.anchors || []).find((a) => a.id === entry.anchorId)
            if (!anchor) continue
            const dim = (anchor.dimensions || []).find((d) => d.dim_id === entry.dimId)
            if (!dim) continue
            const override = editedMap[entry.option.id]
            dim.options.push({ ...entry.option, ...(override || {}), _isCustom: true })
            break
        }
    }

    // Merge quickRecipes with deletedRecipeIds & customRecipes
    const deletedRecSet = new Set(patches?.deletedRecipeIds || [])
    if (!Array.isArray(base.quickRecipes)) base.quickRecipes = []
    base.quickRecipes = base.quickRecipes.filter((r) => !deletedRecSet.has(r.id))
    for (const rec of patches?.customRecipes || []) {
        if (!deletedRecSet.has(rec.id)) {
            base.quickRecipes.push({ ...rec, _isCustom: true })
        }
    }

    return base
}

export function cleanTreeForExport(mergedTree) {
    const clean = JSON.parse(JSON.stringify(mergedTree))
    for (const domain of clean.domains || []) {
        delete domain._isCustom
        for (const anchor of domain.anchors || []) {
            delete anchor._isCustom
            for (const dim of anchor.dimensions || []) {
                dim.options = (dim.options || []).map((opt) => {
                    const copy = { ...opt }
                    delete copy._isCustom
                    delete copy._disabled
                    delete copy._disabledReason
                    delete copy._recommended
                    return copy
                })
            }
        }
    }
    for (const gd of clean.globalDimensions || []) {
        gd.options = (gd.options || []).map((opt) => {
            const copy = { ...opt }
            delete copy._isCustom
            delete copy._disabled
            delete copy._disabledReason
            delete copy._recommended
            return copy
        })
    }
    if (Array.isArray(clean.quickRecipes)) {
        clean.quickRecipes = clean.quickRecipes.map((r) => {
            const copy = { ...r }
            delete copy._isCustom
            return copy
        })
    }
    return clean
}
