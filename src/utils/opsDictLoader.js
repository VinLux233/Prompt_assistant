import baseDictMap from "../data/base_dict.json"

const CATEGORY_ORDER = ["容貌", "绘画", "画面效果", "构图", "质量", "命令"]

const CATEGORY_COLOR_MAP = {
    容貌: "ops_appearance",
    绘画: "ops_style",
    画面效果: "ops_effect",
    构图: "ops_composition",
    质量: "ops_quality",
    命令: "ops_command",
}

/**
 * Parse OPS original localPromptDefineMap.json into its authentic 6-category
 * and 2nd-level collapsible sub-group hierarchy, merging user patches from localStorage.
 *
 * @param {Object} patches
 * @returns {Array<{id: string, name: string, colorType: string, subGroups: Array, totalCount: number}>}
 */
export function loadAuthenticOpsDict(patches = null) {
    const dirMap = {}
    const deletedSet = new Set(patches?.deletedOptionIds || [])
    const editedMap = patches?.editedOptions || {}

    for (const key in baseDictMap) {
        const item = baseDictMap[key]
        if (!item || item.isAlias || !item.dir || !item.text) continue

        const parts = item.dir.split("/")
        const topName = parts[0]
        const subName = parts[1] || "通用"

        if (!dirMap[topName]) {
            dirMap[topName] = {
                id: `ops_cat_${topName}`,
                name: topName,
                colorType: CATEGORY_COLOR_MAP[topName] || "ops_normal",
                subGroupsMap: {},
                totalCount: 0,
            }
        }

        const cat = dirMap[topName]
        if (!cat.subGroupsMap[subName]) {
            cat.subGroupsMap[subName] = {
                id: `ops_sub_${topName}_${subName}`,
                name: subName,
                options: [],
            }
        }

        if (item.subType === "command") {
            const sampleCmds = item.sampleCmds && item.sampleCmds.length ? item.sampleCmds : [""]
            for (const cmd of sampleCmds) {
                const rawText = cmd ? `${item.text} ${cmd}` : item.text
                const id = `ops_dict_${rawText}`
                if (deletedSet.has(id)) continue
                const override = editedMap[id]
                cat.subGroupsMap[subName].options.push({
                    id,
                    label: (override && override.label) || (item.lang_zh ? `${item.lang_zh}${cmd ? ` ${cmd}` : ""}` : rawText),
                    en: (override && override.en) || rawText,
                    desc: item.desc || "",
                    subType: item.subType || "command",
                    colorType: cat.colorType,
                    ...(override ? { _isCustom: true } : {}),
                })
                cat.totalCount++
            }
        } else {
            const id = `ops_dict_${item.text}`
            if (deletedSet.has(id)) continue
            const override = editedMap[id]
            cat.subGroupsMap[subName].options.push({
                id,
                label: (override && override.label) || item.lang_zh || item.text,
                en: (override && override.en) || item.text,
                desc: item.desc || "",
                subType: item.subType || "normal",
                colorType: cat.colorType,
                ...(override ? { _isCustom: true } : {}),
            })
            cat.totalCount++
        }
    }

    // Merge user-added OPS sub-group options
    for (const entry of patches?.addedOpsOptions || []) {
        if (!entry?.option || deletedSet.has(entry.option.id)) continue
        const cat = dirMap[entry.catName]
        if (!cat) continue
        const sub = cat.subGroupsMap[entry.subName]
        if (!sub) continue
        const override = editedMap[entry.option.id]
        sub.options.push({
            ...entry.option,
            ...(override || {}),
            colorType: cat.colorType,
            _isCustom: true,
        })
        cat.totalCount++
    }

    const categories = Object.values(dirMap).map((cat) => ({
        id: cat.id,
        name: cat.name,
        colorType: cat.colorType,
        totalCount: cat.totalCount,
        subGroups: Object.values(cat.subGroupsMap),
    }))

    categories.sort((a, b) => {
        const ia = CATEGORY_ORDER.indexOf(a.name)
        const ib = CATEGORY_ORDER.indexOf(b.name)
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
    })

    return categories
}
