import axios from "axios"
import baseDictMap from "../data/base_dict.json"

// 从基础词典构建中文 -> 英文反向索引
const zhToEnDict = {}
for (const key in baseDictMap) {
    const item = baseDictMap[key]
    if (item && !item.isAlias && item.lang_zh && item.text) {
        const zh = item.lang_zh.trim()
        if (zh && !zhToEnDict[zh]) {
            zhToEnDict[zh] = item.text.trim()
        }
    }
}

// 内置常见 AIGC 动作/场景短语离线兜底词库
const OFFLINE_PHRASE_MAP = {
    "骑在龙背上": "riding on the dragon's back",
    "站在悬崖边": "standing on the edge of a cliff",
    "手持长剑": "holding a longsword",
    "魔法森林": "enchanted magic forest",
    "神秘森林": "mystical forest",
    "森林场景": "forest scene",
    "暴风雨": "heavy thunderstorm",
    "仰望星空": "gazing up at the starry night sky",
    "并肩作战": "fighting side by side",
    "漂浮在空中": "floating in mid-air",
    "发光的眼睛": "glowing eyes",
    "废墟之中": "amidst ancient ruins",
    "霓虹灯闪烁": "flickering neon lights",
    "飞跃": "leaping through the air",
}

export function hasChinese(text) {
    return /[\u4e00-\u9fa5]/.test(text || "")
}

/**
 * 获取当前环境推荐的默认翻译源：
 * 公网 HTTPS 环境优先使用 MyMemory 免费公网 API + 本地词典，避免请求本地 39011 端口失败。
 */
export function getDefaultTranslateServer() {
    if (typeof window !== "undefined") {
        const { protocol, hostname } = window.location
        if (protocol === "https:" && hostname !== "localhost" && hostname !== "127.0.0.1") {
            return "mymemory"
        }
    }
    return "mymemory"
}

/**
 * 中译英翻译服务：
 * 1. 本地基础词典精确匹配
 * 2. MyMemory 公网免费 HTTPS API / 自建翻译接口
 * 3. 离线短语兜底替换
 *
 * @param {string} rawText
 * @param {string} serverUrl - "mymemory" | "offline" | custom server URL
 * @returns {Promise<{en: string, zh: string}>}
 */
export async function translateCascadePhrase(rawText, serverUrl = "mymemory") {
    const clean = (rawText || "").trim()
    if (!clean) return { en: "", zh: "" }

    if (!hasChinese(clean)) {
        return { en: clean, zh: clean }
    }

    // 1. 本地基础词典精确匹配
    if (zhToEnDict[clean]) {
        return { en: zhToEnDict[clean], zh: clean }
    }

    // 2. 公网免费 MyMemory API (HTTPS + CORS)
    if (serverUrl === "mymemory") {
        try {
            const res = await axios.get("https://api.mymemory.translated.net/get", {
                params: { q: clean, langpair: "zh-CN|en" },
                timeout: 3500,
            })
            const translated = res?.data?.responseData?.translatedText
            if (translated && !hasChinese(translated)) {
                return { en: translated.trim().toLowerCase(), zh: clean }
            }
        } catch {
            // 断网或超时时平滑降级到离线短语兜底
        }
    } else if (serverUrl && serverUrl !== "offline") {
        // 3. 本地或第三方翻译服务接口
        try {
            const res = await axios.post(
                `${serverUrl}/translate/prompts`,
                { words: [clean], to: "en" },
                { timeout: 2500 }
            )
            if (Array.isArray(res.data) && res.data[0] && !hasChinese(res.data[0])) {
                return { en: res.data[0].trim(), zh: clean }
            }
        } catch {
            // 平滑降级
        }
    }

    // 4. 离线短语库兜底
    if (OFFLINE_PHRASE_MAP[clean]) {
        return { en: OFFLINE_PHRASE_MAP[clean], zh: clean }
    }

    let translated = clean
    const allPairs = [
        ...Object.entries(OFFLINE_PHRASE_MAP),
        ...Object.entries(zhToEnDict),
    ].sort((a, b) => b[0].length - a[0].length)

    for (const [zhKey, enVal] of allPairs) {
        if (zhKey.length >= 2 && translated.includes(zhKey)) {
            translated = translated.split(zhKey).join(` ${enVal} `)
        }
    }
    translated = translated.replace(/\s+/g, " ").trim()

    return {
        en: translated,
        zh: clean,
    }
}
