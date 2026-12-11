import axios from "axios"

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/$/, "")
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || ""
const ADMIN_PASSWORD = import.meta.env.VITE_ADMIN_PASSWORD || "admin123"

const DEVICE_UUID_KEY = "prompt_assistant_device_uuid"
const AUTHOR_NAME_KEY = "prompt_assistant_author_name"

export const PROMOTE_VOTE_THRESHOLD = 20

export function isCloudEnabled() {
    return Boolean(
        SUPABASE_URL &&
            SUPABASE_ANON_KEY &&
            !SUPABASE_URL.includes("your-project-id") &&
            !SUPABASE_ANON_KEY.includes("your-supabase-anon-key")
    )
}

export function getDeviceId() {
    let id = localStorage.getItem(DEVICE_UUID_KEY)
    if (!id) {
        id =
            typeof crypto !== "undefined" && crypto.randomUUID
                ? crypto.randomUUID()
                : `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
        localStorage.setItem(DEVICE_UUID_KEY, id)
    }
    return id
}

export function getSavedAuthorName() {
    return localStorage.getItem(AUTHOR_NAME_KEY) || "匿名画师"
}

export function saveAuthorName(name) {
    const clean = (name || "").trim() || "匿名画师"
    localStorage.setItem(AUTHOR_NAME_KEY, clean)
    return clean
}

export function verifyAdminPassword(inputPwd) {
    return String(inputPwd || "") === String(ADMIN_PASSWORD)
}

function getHeaders(extra = {}) {
    return {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json",
        ...extra,
    }
}

/**
 * Fetch community tags (pending & official) for an anchor (and __OPS__ global dict),
 * along with the current device's voted tag IDs.
 * Gracefully degrades to empty arrays when offline or unconfigured.
 */
export async function fetchCommunityContext(anchorId) {
    if (!isCloudEnabled()) {
        return { tags: [], votedIds: new Set(), online: false }
    }
    try {
        const deviceId = getDeviceId()
        const anchorFilter = anchorId ? `in.(${anchorId},__OPS__)` : `eq.__OPS__`
        const [tagsRes, votesRes] = await Promise.all([
            axios.get(`${SUPABASE_URL}/rest/v1/community_tags`, {
                headers: getHeaders(),
                params: {
                    anchor_id: anchorFilter,
                    status: "in.(pending,official)",
                    order: "votes.desc,created_at.desc",
                },
                timeout: 4000,
            }),
            axios.get(`${SUPABASE_URL}/rest/v1/tag_votes`, {
                headers: getHeaders(),
                params: {
                    device_id: `eq.${deviceId}`,
                    select: "tag_id",
                },
                timeout: 4000,
            }),
        ])
        const votedIds = new Set((votesRes.data || []).map((v) => v.tag_id))
        return {
            tags: Array.isArray(tagsRes.data) ? tagsRes.data : [],
            votedIds,
            online: true,
        }
    } catch (err) {
        console.warn("[communityService] Cloud unavailable, degrading to local mode:", err?.message)
        return { tags: [], votedIds: new Set(), online: false }
    }
}

/**
 * Weighted random selection of 2-3 pending community tags for a dimension.
 * Higher votes = higher selection probability.
 */
export function pickWeightedRandomPending(pendingList = [], limit = 3) {
    if (pendingList.length <= limit) return pendingList.slice()
    const pool = pendingList.map((t) => ({
        tag: t,
        weight: Math.max(1, (t.votes || 1) + 1),
    }))
    const picked = []
    while (picked.length < limit && pool.length > 0) {
        const total = pool.reduce((s, p) => s + p.weight, 0)
        let r = Math.random() * total
        let idx = 0
        for (let i = 0; i < pool.length; i++) {
            r -= pool[i].weight
            if (r <= 0) {
                idx = i
                break
            }
        }
        picked.push(pool[idx].tag)
        pool.splice(idx, 1)
    }
    return picked
}

/**
 * Submit a new community tag (status: pending, votes: 1) and record creator's initial vote.
 */
export async function submitCommunityTag({ domain_id, anchor_id, dim_id, label, en, negative = "", author_name }) {
    if (!isCloudEnabled()) {
        return { ok: false, offline: true }
    }
    try {
        const deviceId = getDeviceId()
        const cleanAuthor = saveAuthorName(author_name)
        const res = await axios.post(
            `${SUPABASE_URL}/rest/v1/community_tags`,
            {
                domain_id: domain_id || "custom",
                anchor_id,
                dim_id,
                label,
                en,
                negative: negative || "",
                author_name: cleanAuthor,
                votes: 1,
                status: "pending",
            },
            {
                headers: getHeaders({ Prefer: "return=representation" }),
                timeout: 4000,
            }
        )
        const created = Array.isArray(res.data) ? res.data[0] : res.data
        if (created?.id) {
            await axios
                .post(
                    `${SUPABASE_URL}/rest/v1/tag_votes`,
                    { tag_id: created.id, device_id: deviceId },
                    { headers: getHeaders(), timeout: 3000 }
                )
                .catch(() => {})
        }
        return { ok: true, tag: created }
    } catch (err) {
        console.warn("[communityService] Submit failed, saved locally only:", err?.message)
        return { ok: false, offline: true }
    }
}

/**
 * Toggle vote for a community tag via atomic RPC (auto-promotes to official at 20 votes).
 */
export async function toggleCommunityVote(tagId) {
    if (!isCloudEnabled()) return null
    try {
        const deviceId = getDeviceId()
        const res = await axios.post(
            `${SUPABASE_URL}/rest/v1/rpc/toggle_tag_vote`,
            { p_tag_id: tagId, p_device_id: deviceId },
            { headers: getHeaders(), timeout: 4000 }
        )
        return res.data
    } catch (err) {
        console.warn("[communityService] Toggle vote failed:", err?.message)
        return null
    }
}

/**
 * Admin: fetch all pending community tags across all domains/anchors.
 */
export async function fetchAllPendingTags() {
    if (!isCloudEnabled()) return []
    try {
        const res = await axios.get(`${SUPABASE_URL}/rest/v1/community_tags`, {
            headers: getHeaders(),
            params: {
                status: "eq.pending",
                order: "votes.desc,created_at.desc",
            },
            timeout: 4000,
        })
        return Array.isArray(res.data) ? res.data : []
    } catch {
        return []
    }
}

/**
 * Admin: approve (promote to official) with optional edited label/en/negative via RPC.
 */
export async function adminApproveTag(tagId, patch = {}) {
    if (!isCloudEnabled()) return false
    try {
        await axios.post(
            `${SUPABASE_URL}/rest/v1/rpc/admin_review_tag`,
            {
                p_tag_id: tagId,
                p_status: "official",
                p_label: patch.label ?? null,
                p_en: patch.en ?? null,
                p_negative: patch.negative ?? null,
            },
            { headers: getHeaders(), timeout: 4000 }
        )
        return true
    } catch {
        return false
    }
}

/**
 * Admin: reject/hide a community tag via RPC.
 */
export async function adminRejectTag(tagId) {
    if (!isCloudEnabled()) return false
    try {
        await axios.post(
            `${SUPABASE_URL}/rest/v1/rpc/admin_review_tag`,
            {
                p_tag_id: tagId,
                p_status: "rejected",
            },
            { headers: getHeaders(), timeout: 4000 }
        )
        return true
    } catch {
        return false
    }
}
