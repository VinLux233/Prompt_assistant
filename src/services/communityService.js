import { createClient } from "@supabase/supabase-js"

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/$/, "")
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || ""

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

export const supabase = isCloudEnabled()
    ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          auth: {
              persistSession: true,
              autoRefreshToken: true,
          },
      })
    : null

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

/**
 * Supabase Auth: 管理员邮箱密码登录
 */
export async function signInAdmin(email, password) {
    if (!supabase) {
        return { ok: false, error: "当前为纯本地模式，请先配置 Supabase 环境变量" }
    }
    const { data, error } = await supabase.auth.signInWithPassword({
        email: (email || "").trim(),
        password: password || "",
    })
    if (error) {
        return { ok: false, error: error.message || "邮箱或密码错误" }
    }
    return { ok: true, user: data?.user || null }
}

/**
 * Supabase Auth: 退出管理员登录
 */
export async function signOutAdmin() {
    if (!supabase) return
    await supabase.auth.signOut().catch(() => {})
}

/**
 * Supabase Auth: 监听登录态变化并同步初始 session
 */
export function onAdminAuthChange(callback) {
    if (!supabase) {
        callback(null)
        return () => {}
    }
    supabase.auth.getSession().then(({ data }) => {
        callback(data?.session?.user || null)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
        callback(session?.user || null)
    })
    return () => {
        data?.subscription?.unsubscribe()
    }
}

/**
 * 拉取当前支点（及 __OPS__ 全局词典）的社区词条与本机投票状态
 */
export async function fetchCommunityContext(anchorId) {
    if (!supabase) {
        return { tags: [], votedIds: new Set(), online: false }
    }
    try {
        const deviceId = getDeviceId()
        const anchorIds = anchorId ? [anchorId, "__OPS__"] : ["__OPS__"]
        const [tagsRes, votesRes] = await Promise.all([
            supabase
                .from("community_tags")
                .select("*")
                .in("anchor_id", anchorIds)
                .in("status", ["pending", "official"])
                .order("votes", { ascending: false })
                .order("created_at", { ascending: false }),
            supabase
                .from("tag_votes")
                .select("tag_id")
                .eq("device_id", deviceId),
        ])

        if (tagsRes.error) throw tagsRes.error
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
 * 按票数加权随机抽取 2~3 条待审社区词条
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
 * 提交新词条至社区 pending 池 (votes = 1)
 */
export async function submitCommunityTag({ domain_id, anchor_id, dim_id, label, en, negative = "", author_name }) {
    if (!supabase) {
        return { ok: false, offline: true }
    }
    try {
        const deviceId = getDeviceId()
        const cleanAuthor = saveAuthorName(author_name)
        const { data, error } = await supabase
            .from("community_tags")
            .insert({
                domain_id: domain_id || "custom",
                anchor_id,
                dim_id,
                label,
                en,
                negative: negative || "",
                author_name: cleanAuthor,
                votes: 1,
                status: "pending",
            })
            .select()
            .single()

        if (error) throw error
        if (data?.id) {
            await supabase
                .from("tag_votes")
                .insert({ tag_id: data.id, device_id: deviceId })
                .then(() => {})
                .catch(() => {})
        }
        return { ok: true, tag: data }
    } catch (err) {
        console.warn("[communityService] Submit failed, saved locally only:", err?.message)
        return { ok: false, offline: true }
    }
}

/**
 * 原子点赞/取消点赞（满 20 赞自动晋级 official）
 */
export async function toggleCommunityVote(tagId) {
    if (!supabase) return null
    try {
        const deviceId = getDeviceId()
        const { data, error } = await supabase.rpc("toggle_tag_vote", {
            p_tag_id: tagId,
            p_device_id: deviceId,
        })
        if (error) throw error
        return data
    } catch (err) {
        console.warn("[communityService] Toggle vote failed:", err?.message)
        return null
    }
}

/**
 * 管理员：拉取全库待审核词条
 */
export async function fetchAllPendingTags() {
    if (!supabase) return []
    try {
        const { data, error } = await supabase
            .from("community_tags")
            .select("*")
            .eq("status", "pending")
            .order("votes", { ascending: false })
            .order("created_at", { ascending: false })
        if (error) throw error
        return Array.isArray(data) ? data : []
    } catch {
        return []
    }
}

/**
 * 管理员：破格录用或编辑后录用（受 RLS auth.role() = 'authenticated' 保护）
 */
export async function adminApproveTag(tagId, patch = {}) {
    if (!supabase) return false
    try {
        const { error } = await supabase
            .from("community_tags")
            .update({ ...patch, status: "official" })
            .eq("id", tagId)
        return !error
    } catch {
        return false
    }
}

/**
 * 管理员：拒绝屏蔽（受 RLS auth.role() = 'authenticated' 保护）
 */
export async function adminRejectTag(tagId) {
    if (!supabase) return false
    try {
        const { error } = await supabase
            .from("community_tags")
            .update({ status: "rejected" })
            .eq("id", tagId)
        return !error
    } catch {
        return false
    }
}
