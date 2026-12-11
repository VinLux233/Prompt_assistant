/**
 * Lightweight localStorage persistence for:
 * 1. Tag usage frequency stats (tag_usage_stats)
 * 2. Prompt history snapshots (max 50 entries)
 */

const USAGE_KEY = "prompt_assistant_tag_usage_v1"
const HISTORY_KEY = "prompt_assistant_history_v1"
const MAX_HISTORY = 50

export function loadUsageStats() {
    try {
        const raw = localStorage.getItem(USAGE_KEY)
        return raw ? JSON.parse(raw) : {}
    } catch {
        return {}
    }
}

export function recordTagUsage(capsules = []) {
    const stats = loadUsageStats()
    const now = Date.now()
    for (const c of capsules) {
        if (c.disabled || !c.id) continue
        const prev = stats[c.id] || { count: 0, updatedAt: now }
        stats[c.id] = {
            count: (prev.count || 0) + 1,
            updatedAt: now,
        }
    }
    try {
        localStorage.setItem(USAGE_KEY, JSON.stringify(stats))
    } catch (e) {
        console.error("[usageStats] Save failed:", e)
    }
    return stats
}

/**
 * Sort options by usage frequency (descending).
 * Newly added custom entries (_isCustom with 0 usage) get a protection boost
 * so they appear at the front for immediate testing.
 */
export function sortOptionsByUsage(options = [], usageStats = {}) {
    return options
        .map((opt, idx) => {
            const stat = usageStats[opt.id]
            const count = stat ? stat.count || 0 : 0
            // New custom entries with 0 count get protection priority (+0.5) over unused built-in entries
            const score = count > 0 ? count : opt._isCustom ? 0.5 : 0
            return { opt, idx, score }
        })
        .sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score
            return a.idx - b.idx
        })
        .map((x) => x.opt)
}

export function loadPromptHistory() {
    try {
        const raw = localStorage.getItem(HISTORY_KEY)
        const list = raw ? JSON.parse(raw) : []
        return Array.isArray(list) ? list : []
    } catch {
        return []
    }
}

export function pushHistorySnapshot(snapshot) {
    const list = loadPromptHistory()
    const entry = {
        id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        anchorLabel: snapshot.anchorLabel || "未命名支点",
        anchorId: snapshot.anchorId || "",
        positivePrompt: snapshot.positivePrompt || "",
        negativePrompt: snapshot.negativePrompt || "",
        outputMode: snapshot.outputMode || "sdxl",
        capsules: JSON.parse(JSON.stringify(snapshot.capsules || [])),
        negativeCapsules: JSON.parse(JSON.stringify(snapshot.negativeCapsules || [])),
        autoNegativeEnabled: snapshot.autoNegativeEnabled !== false,
    }

    // Avoid duplicating identical consecutive snapshot
    if (
        list.length > 0 &&
        list[0].positivePrompt === entry.positivePrompt &&
        list[0].negativePrompt === entry.negativePrompt &&
        list[0].outputMode === entry.outputMode
    ) {
        return list
    }

    const next = [entry, ...list].slice(0, MAX_HISTORY)
    try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
    } catch (e) {
        console.error("[promptHistory] Save failed:", e)
    }
    return next
}

export function clearPromptHistory() {
    localStorage.removeItem(HISTORY_KEY)
    return []
}
