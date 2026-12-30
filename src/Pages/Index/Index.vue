<template>
    <div class="IndexPage" :class="`theme-${theme}`">
        <div class="ambient-bg" aria-hidden="true">
            <div class="ambient-mesh"></div>
            <div class="orb orb-1"></div>
            <div class="orb orb-2"></div>
            <div class="orb orb-3"></div>
            <div class="orb orb-4"></div>
        </div>
        <div class="app-frame">
            <nav class="glass-nav">
                <a class="brand-logo" href="/" @click.prevent="onBrandClick">
                    <svg class="brand-svg" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <defs>
                            <linearGradient id="nav_pa_grad" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
                                <stop offset="0%" stop-color="#38BDF8" />
                                <stop offset="50%" stop-color="#8B5CF6" />
                                <stop offset="100%" stop-color="#EC4899" />
                            </linearGradient>
                        </defs>
                        <rect
                            x="1"
                            y="1"
                            width="30"
                            height="30"
                            rx="9"
                            :fill="theme === 'dark' ? 'rgba(17,21,31,0.85)' : 'rgba(255,255,255,0.92)'"
                            stroke="url(#nav_pa_grad)"
                            stroke-width="1.6"
                        />
                        <path d="M10 9.5H17.5C20.5 9.5 22.5 11.2 22.5 14C22.5 16.8 20.5 18.5 17.5 18.5H13.2V23H10V9.5ZM13.2 12.2V15.8H17.2C18.6 15.8 19.4 15.1 19.4 14C19.4 12.9 18.6 12.2 17.2 12.2H13.2Z" fill="url(#nav_pa_grad)" />
                        <circle cx="22.5" cy="22" r="2.2" fill="#38BDF8" />
                    </svg>
                    <span class="brand-name">Prompt_assistant</span>
                </a>
                <span class="nav-subtitle">ComfyUI 级联提示词资产库</span>

                <div class="mode-switch" role="tablist" aria-label="工作模式切换">
                    <button
                        type="button"
                        class="mode-btn"
                        :class="{ active: activeMode === 'director' }"
                        @click="activeMode = 'director'"
                    >
                        🎬 导演工作台
                    </button>
                    <button
                        type="button"
                        class="mode-btn"
                        :class="{ active: activeMode === 'assistant' }"
                        @click="activeMode = 'assistant'"
                    >
                        📚 词库助手
                    </button>
                    <button
                        type="button"
                        class="mode-btn"
                        :class="{ active: activeMode === 'concept' }"
                        @click="activeMode = 'concept'"
                    >
                        🎨 概念工作台
                    </button>
                    <button
                        type="button"
                        class="mode-btn"
                        :class="{ active: activeMode === 'canvas' }"
                        @click="activeMode = 'canvas'"
                    >
                        🧩 无限画板
                    </button>
                </div>

                <div class="nav-right">
                    <button
                        type="button"
                        class="theme-toggle-btn"
                        @click="toggleTheme"
                        :title="theme === 'dark' ? '切换为清晨磨砂玻璃版' : '切换为暗夜磨砂玻璃版'"
                    >
                        <span class="tt-icon">{{ theme === "dark" ? "🌙" : "☀️" }}</span>
                        <span class="tt-label">{{ theme === "dark" ? "暗夜版" : "清晨版" }}</span>
                    </button>
                    <button type="button" class="guide-btn" @click="openGuide" title="查看 3 步使用引导与快捷键">
                        <span class="guide-q">?</span>
                        <span>使用指南</span>
                    </button>
                </div>
            </nav>
            <ConceptStudio v-if="activeMode === 'concept'" @switch-mode="onSwitchMode" />
            <CascadeAssistant v-show="activeMode === 'assistant'" ref="cascade" />
            <DirectorWorkspace
                v-show="activeMode === 'director' || activeMode === 'canvas'"
                :forced-view-mode="activeMode === 'canvas' ? 'canvas' : 'list'"
            />
        </div>
    </div>
</template>
<style lang="scss">
html,
body {
    margin: 0;
    padding: 0;
    height: 100%;
}

/* 全局细滚动条 */
::-webkit-scrollbar {
    width: 6px;
    height: 6px;
}
::-webkit-scrollbar-track {
    background: transparent;
}
::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.16);
    border-radius: 999px;
}
::-webkit-scrollbar-thumb:hover {
    background: rgba(255, 255, 255, 0.3);
}
:root[data-theme="light"] ::-webkit-scrollbar-thumb {
    background: rgba(15, 23, 42, 0.16);
}
:root[data-theme="light"] ::-webkit-scrollbar-thumb:hover {
    background: rgba(15, 23, 42, 0.3);
}

.IndexPage {
    height: 100vh;
    height: 100dvh;
    width: 100vw;
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    transition: background 0.35s ease, color 0.25s ease;

    @media screen and (max-width: 1080px) {
        height: auto;
        min-height: 100dvh;
        overflow-y: auto;
        overflow-x: hidden;
    }

    /* ===== 暗夜磨砂玻璃主题 (Dark Frosted Glass) ===== */
    &.theme-dark {
        --pa-bg-base: #060913;
        --pa-text-1: #f8fafc;
        --pa-text-2: #e2e8f0;
        --pa-text-3: #cbd5e1;
        --pa-text-muted: #94a3b8;
        --pa-text-dim: #64748b;

        --pa-glass-island: rgba(14, 19, 34, 0.42);
        --pa-glass-nav: rgba(14, 19, 34, 0.46);
        --pa-glass-card: rgba(255, 255, 255, 0.038);
        --pa-glass-pill: rgba(255, 255, 255, 0.055);
        --pa-glass-pill-hover: rgba(255, 255, 255, 0.11);
        --pa-glass-input: rgba(8, 12, 22, 0.42);
        --pa-glass-popover: rgba(14, 19, 34, 0.86);
        --pa-glass-modal: rgba(15, 20, 35, 0.9);
        --pa-glass-status: rgba(14, 19, 34, 0.44);

        --pa-border: rgba(255, 255, 255, 0.13);
        --pa-border-subtle: rgba(255, 255, 255, 0.08);
        --pa-border-strong: rgba(255, 255, 255, 0.22);
        --pa-inset-highlight: rgba(255, 255, 255, 0.2);
        --pa-shadow-island: 0 14px 40px rgba(0, 0, 0, 0.48);
        --pa-shadow-card: 0 6px 20px rgba(0, 0, 0, 0.22);
        --pa-frost-noise-opacity: 0.038;

        --pa-accent-text: #7dd3fc;
        --pa-pill-sel-bg: linear-gradient(135deg, rgba(56, 189, 248, 0.26), rgba(168, 85, 247, 0.26));
        --pa-pill-sel-border: rgba(167, 139, 250, 0.68);
        --pa-pill-sel-text: #f8fafc;
        --pa-pill-sel-glow: 0 0 18px rgba(139, 92, 246, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.24);

        background: var(--pa-bg-base);
        color: var(--pa-text-2);

        .ambient-mesh {
            background:
                radial-gradient(ellipse 80% 55% at 15% 10%, rgba(14, 165, 233, 0.22), transparent 60%),
                radial-gradient(ellipse 70% 50% at 85% 15%, rgba(168, 85, 247, 0.22), transparent 60%),
                radial-gradient(ellipse 75% 55% at 50% 90%, rgba(20, 184, 166, 0.18), transparent 60%);
        }

        .orb-1 {
            background: radial-gradient(circle, rgba(56, 189, 248, 0.42), rgba(56, 189, 248, 0.08) 55%, transparent 72%);
        }
        .orb-2 {
            background: radial-gradient(circle, rgba(168, 85, 247, 0.4), rgba(236, 72, 153, 0.12) 55%, transparent 72%);
        }
        .orb-3 {
            background: radial-gradient(circle, rgba(20, 184, 166, 0.34), rgba(59, 130, 246, 0.1) 55%, transparent 72%);
        }
        .orb-4 {
            background: radial-gradient(circle, rgba(99, 102, 241, 0.32), rgba(14, 165, 233, 0.08) 55%, transparent 72%);
        }
    }

    /* ===== 清晨磨砂玻璃主题 (Morning Frosted Glass) ===== */
    &.theme-light {
        --pa-bg-base: linear-gradient(135deg, #e2eeff 0%, #eef4fb 45%, #fceef6 100%);
        --pa-text-1: #0f172a;
        --pa-text-2: #1e293b;
        --pa-text-3: #334155;
        --pa-text-muted: #475569;
        --pa-text-dim: #64748b;

        --pa-glass-island: rgba(255, 255, 255, 0.48);
        --pa-glass-nav: rgba(255, 255, 255, 0.54);
        --pa-glass-card: rgba(255, 255, 255, 0.52);
        --pa-glass-pill: rgba(255, 255, 255, 0.66);
        --pa-glass-pill-hover: rgba(255, 255, 255, 0.92);
        --pa-glass-input: rgba(255, 255, 255, 0.68);
        --pa-glass-popover: rgba(255, 255, 255, 0.92);
        --pa-glass-modal: rgba(255, 255, 255, 0.95);
        --pa-glass-status: rgba(255, 255, 255, 0.52);

        --pa-border: rgba(255, 255, 255, 0.82);
        --pa-border-subtle: rgba(15, 23, 42, 0.09);
        --pa-border-strong: rgba(15, 23, 42, 0.16);
        --pa-inset-highlight: rgba(255, 255, 255, 0.95);
        --pa-shadow-island: 0 14px 38px rgba(15, 23, 42, 0.08);
        --pa-shadow-card: 0 4px 16px rgba(15, 23, 42, 0.045);
        --pa-frost-noise-opacity: 0.025;

        --pa-accent-text: #0284c7;
        --pa-pill-sel-bg: linear-gradient(135deg, rgba(14, 165, 233, 0.2), rgba(139, 92, 246, 0.2));
        --pa-pill-sel-border: rgba(99, 102, 241, 0.55);
        --pa-pill-sel-text: #1e1b4b;
        --pa-pill-sel-glow: 0 4px 14px rgba(56, 189, 248, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.9);

        background: var(--pa-bg-base);
        color: var(--pa-text-2);

        .ambient-mesh {
            background:
                radial-gradient(ellipse 80% 55% at 12% 10%, rgba(56, 189, 248, 0.38), transparent 60%),
                radial-gradient(ellipse 70% 50% at 88% 15%, rgba(244, 114, 182, 0.28), transparent 60%),
                radial-gradient(ellipse 75% 55% at 50% 92%, rgba(45, 212, 191, 0.28), transparent 60%);
        }

        .orb-1 {
            background: radial-gradient(circle, rgba(56, 189, 248, 0.55), rgba(125, 211, 252, 0.18) 55%, transparent 72%);
        }
        .orb-2 {
            background: radial-gradient(circle, rgba(167, 139, 250, 0.45), rgba(244, 114, 182, 0.18) 55%, transparent 72%);
        }
        .orb-3 {
            background: radial-gradient(circle, rgba(45, 212, 191, 0.42), rgba(56, 189, 248, 0.12) 55%, transparent 72%);
        }
        .orb-4 {
            background: radial-gradient(circle, rgba(251, 191, 36, 0.34), rgba(251, 146, 60, 0.12) 55%, transparent 72%);
        }
    }

    .ambient-bg {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 0;
        overflow: hidden;

        .ambient-mesh {
            position: absolute;
            inset: 0;
        }

        .orb {
            position: absolute;
            border-radius: 50%;
            filter: blur(55px);
            will-change: transform;
        }

        .orb-1 {
            width: 560px;
            height: 560px;
            top: -120px;
            left: 2%;
        }

        .orb-2 {
            width: 600px;
            height: 600px;
            top: -80px;
            right: 4%;
        }

        .orb-3 {
            width: 520px;
            height: 520px;
            bottom: -140px;
            left: 34%;
        }

        .orb-4 {
            width: 440px;
            height: 440px;
            top: 38%;
            left: 52%;
            transform: translate(-50%, -50%);
        }
    }

    .app-frame {
        position: relative;
        z-index: 1;
        width: 100%;
        max-width: 1880px;
        margin: 0 auto;
        padding: 14px 16px;
        flex: 1;
        min-height: 0;
        height: 100%;
        overflow: hidden;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        gap: 14px;

        @media screen and (max-width: 1080px) {
            height: auto;
            overflow: visible;
        }

        @media screen and (max-width: 768px) {
            padding: 10px 12px;
            gap: 12px;
        }
    }

    .glass-nav {
        height: 50px;
        flex: none;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        padding: 0 18px;
        border-radius: 18px;
        position: relative;
        overflow: hidden;
        background: var(--pa-glass-nav);
        backdrop-filter: blur(28px) saturate(185%);
        -webkit-backdrop-filter: blur(28px) saturate(185%);
        border: 1px solid var(--pa-border);
        box-shadow:
            inset 0 1px 0 0 var(--pa-inset-highlight),
            var(--pa-shadow-island);

        .brand-logo {
            display: inline-flex;
            align-items: center;
            gap: 10px;
            text-decoration: none;
            user-select: none;
            cursor: pointer;

            .brand-svg {
                width: 26px;
                height: 26px;
                filter: drop-shadow(0 2px 10px rgba(56, 189, 248, 0.35));
            }

            .brand-name {
                font-family: "JetBrains Mono", "Fira Code", monospace;
                color: var(--pa-text-1);
                font-size: 14.5px;
                font-weight: 700;
                letter-spacing: -0.2px;
            }
        }

        .nav-subtitle {
            margin-left: 12px;
            padding-left: 12px;
            border-left: 1px solid var(--pa-border-subtle);
            font-size: 12px;
            color: var(--pa-text-muted);

            @media screen and (max-width: 640px) {
                display: none;
            }
        }

        .mode-switch {
            margin-left: 14px;
            display: inline-flex;
            align-items: center;
            padding: 3px;
            border-radius: 999px;
            background: var(--pa-glass-pill);
            border: 1px solid var(--pa-border-subtle);
            gap: 2px;

            .mode-btn {
                height: auto;
                padding: 4px 12px;
                border-radius: 999px;
                background: transparent;
                border: 1px solid transparent;
                color: var(--pa-text-muted);
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                transition: all 0.2s ease;

                &.active {
                    background: var(--pa-pill-sel-bg);
                    border-color: var(--pa-pill-sel-border);
                    color: var(--pa-pill-sel-text);
                    box-shadow: var(--pa-pill-sel-glow);
                }

                &:hover:not(.active) {
                    color: var(--pa-text-1);
                }
            }
        }

        .nav-right {
            margin-left: auto;
            display: flex;
            align-items: center;
            gap: 8px;

            .theme-toggle-btn {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                background: var(--pa-glass-pill);
                border: 1px solid var(--pa-border);
                border-radius: 999px;
                padding: 5px 12px;
                color: var(--pa-text-2);
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                transition: all 0.2s cubic-bezier(0.22, 1, 0.36, 1);

                .tt-icon {
                    font-size: 13px;
                    line-height: 1;
                }

                &:hover {
                    background: var(--pa-glass-pill-hover);
                    border-color: rgba(56, 189, 248, 0.45);
                }

                &:active {
                    transform: scale(0.95);
                }
            }

            .guide-btn {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                background: var(--pa-glass-pill);
                border: 1px solid var(--pa-border);
                border-radius: 999px;
                padding: 5px 12px 5px 8px;
                color: var(--pa-text-3);
                font-size: 12px;
                font-weight: 500;
                cursor: pointer;
                transition: all 0.2s cubic-bezier(0.22, 1, 0.36, 1);

                .guide-q {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    width: 17px;
                    height: 17px;
                    border-radius: 50%;
                    background: linear-gradient(135deg, rgba(56, 189, 248, 0.35), rgba(168, 85, 247, 0.35));
                    color: var(--pa-text-1);
                    font-family: "JetBrains Mono", monospace;
                    font-size: 11px;
                    font-weight: 700;
                }

                &:hover {
                    background: rgba(56, 189, 248, 0.16);
                    border-color: rgba(56, 189, 248, 0.45);
                    color: var(--pa-text-1);
                }

                &:active {
                    transform: scale(0.95);
                }
            }
        }
    }
}
</style>
<script lang="ts">
import Vue from "vue"
import vCascadeAssistant from "../../components/CascadeAssistant/CascadeAssistant.vue"
import ConceptStudio from "../../director/ConceptStudio.vue"
import DirectorWorkspace from "../../director/DirectorWorkspace.vue"

export default Vue.extend({
    data() {
        const savedTheme = localStorage.getItem("pa_theme") === "light" ? "light" : "dark"
        return {
            theme: savedTheme as "dark" | "light",
            activeMode: "director" as "director" | "assistant" | "concept" | "canvas",
            brandClickCount: 0,
            brandClickTimer: null as any,
        }
    },
    mounted() {
        document.documentElement.setAttribute("data-theme", this.theme)
        window.addEventListener("app-switch-mode", this.onAppSwitchMode as EventListener)
        window.addEventListener("concept-open-with-prompt", this.onOpenConceptWithPrompt)
        window.addEventListener("director-open-with-prompt", this.onOpenDirectorWithPrompt)
        window.addEventListener("director-open-assistant-refine", this.onOpenAssistantRefine)
        window.addEventListener("director-commit-refine", this.onOpenDirectorWithPrompt)
        if (this.$route?.query?.admin === "1" || window.location.search.includes("admin=1")) {
            setTimeout(() => {
                window.dispatchEvent(new CustomEvent("open-admin-login"))
            }, 100)
        }
    },
    beforeDestroy() {
        window.removeEventListener("app-switch-mode", this.onAppSwitchMode as EventListener)
        window.removeEventListener("concept-open-with-prompt", this.onOpenConceptWithPrompt)
        window.removeEventListener("director-open-with-prompt", this.onOpenDirectorWithPrompt)
        window.removeEventListener("director-open-assistant-refine", this.onOpenAssistantRefine)
        window.removeEventListener("director-commit-refine", this.onOpenDirectorWithPrompt)
    },
    methods: {
        onSwitchMode(mode: "director" | "assistant" | "concept" | "canvas") {
            if (mode === "director" || mode === "assistant" || mode === "concept" || mode === "canvas") {
                this.activeMode = mode
            }
        },
        onAppSwitchMode(event: Event) {
            const mode = (event as CustomEvent)?.detail?.mode
            if (mode === "director" || mode === "assistant" || mode === "concept" || mode === "canvas") {
                this.activeMode = mode
            }
        },
        onOpenConceptWithPrompt() {
            this.activeMode = "concept"
        },
        onOpenDirectorWithPrompt() {
            this.activeMode = "director"
        },
        onOpenAssistantRefine() {
            this.activeMode = "assistant"
        },
        toggleTheme() {
            this.theme = this.theme === "dark" ? "light" : "dark"
            localStorage.setItem("pa_theme", this.theme)
            document.documentElement.setAttribute("data-theme", this.theme)
        },
        onBrandClick() {
            this.brandClickCount++
            clearTimeout(this.brandClickTimer)
            this.brandClickTimer = setTimeout(() => {
                this.brandClickCount = 0
            }, 2500)
            if (this.brandClickCount >= 5) {
                this.brandClickCount = 0
                window.dispatchEvent(new CustomEvent("open-admin-login"))
            }
        },
        openGuide() {
            window.dispatchEvent(new CustomEvent("open-onboarding-guide"))
        },
    },
    components: {
        CascadeAssistant: vCascadeAssistant,
        ConceptStudio,
        DirectorWorkspace,
    },
})
</script>
