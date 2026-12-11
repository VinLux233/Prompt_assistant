<template>
    <div class="IndexPage dark-cascade">
        <div class="ambient-bg" aria-hidden="true">
            <div class="orb orb-cyan"></div>
            <div class="orb orb-violet"></div>
            <div class="orb orb-teal"></div>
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
                        <rect x="1" y="1" width="30" height="30" rx="9" fill="rgba(17,21,31,0.85)" stroke="url(#nav_pa_grad)" stroke-width="1.6" />
                        <path d="M10 9.5H17.5C20.5 9.5 22.5 11.2 22.5 14C22.5 16.8 20.5 18.5 17.5 18.5H13.2V23H10V9.5ZM13.2 12.2V15.8H17.2C18.6 15.8 19.4 15.1 19.4 14C19.4 12.9 18.6 12.2 17.2 12.2H13.2Z" fill="url(#nav_pa_grad)" />
                        <circle cx="22.5" cy="22" r="2.2" fill="#38BDF8" />
                    </svg>
                    <span class="brand-name">Prompt_assistant</span>
                </a>
                <span class="nav-subtitle">ComfyUI 级联提示词资产库</span>

                <div class="nav-right">
                    <button type="button" class="guide-btn" @click="openGuide" title="查看 3 步使用引导与快捷键">
                        <span class="guide-q">?</span>
                        <span>使用指南</span>
                    </button>
                </div>
            </nav>
            <CascadeAssistant ref="cascade" />
        </div>
    </div>
</template>
<style lang="scss">
/* 全局暗色细滚动条 (Dark Liquid Glass) */
::-webkit-scrollbar {
    width: 6px;
    height: 6px;
}
::-webkit-scrollbar-track {
    background: transparent;
}
::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.12);
    border-radius: 999px;
}
::-webkit-scrollbar-thumb:hover {
    background: rgba(255, 255, 255, 0.25);
}

.IndexPage.dark-cascade {
    min-height: 100vh;
    background: #06080D;
    color: #e2e8f0;
    position: relative;
    overflow-x: hidden;

    .ambient-bg {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 0;
        overflow: hidden;

        .orb {
            position: absolute;
            border-radius: 50%;
            filter: blur(110px);
        }

        .orb-cyan {
            width: 680px;
            height: 680px;
            top: -220px;
            left: -120px;
            background: radial-gradient(circle, rgba(56, 189, 248, 0.14), transparent 70%);
        }

        .orb-violet {
            width: 720px;
            height: 720px;
            top: -160px;
            right: -140px;
            background: radial-gradient(circle, rgba(168, 85, 247, 0.14), transparent 70%);
        }

        .orb-teal {
            width: 560px;
            height: 560px;
            bottom: -240px;
            left: 36%;
            background: radial-gradient(circle, rgba(20, 184, 166, 0.1), transparent 70%);
        }
    }

    .app-frame {
        position: relative;
        z-index: 1;
        max-width: 1580px;
        margin: 0 auto;
        padding: 16px 20px;
        min-height: 100vh;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        gap: 16px;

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
        background: rgba(17, 21, 31, 0.62);
        backdrop-filter: blur(24px) saturate(140%);
        -webkit-backdrop-filter: blur(24px) saturate(140%);
        border: 1px solid rgba(255, 255, 255, 0.08);
        box-shadow:
            inset 0 1px 0 0 rgba(255, 255, 255, 0.16),
            0 8px 32px rgba(0, 0, 0, 0.4);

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
                color: #f8fafc;
                font-size: 14.5px;
                font-weight: 700;
                letter-spacing: -0.2px;
            }
        }

        .nav-subtitle {
            margin-left: 12px;
            padding-left: 12px;
            border-left: 1px solid rgba(255, 255, 255, 0.1);
            font-size: 12px;
            color: #94a3b8;

            @media screen and (max-width: 640px) {
                display: none;
            }
        }

        .nav-right {
            margin-left: auto;
            display: flex;
            align-items: center;
            gap: 10px;

            .guide-btn {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                background: rgba(255, 255, 255, 0.05);
                border: 1px solid rgba(255, 255, 255, 0.1);
                border-radius: 999px;
                padding: 5px 12px 5px 8px;
                color: #cbd5e1;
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
                    background: linear-gradient(135deg, rgba(56, 189, 248, 0.3), rgba(168, 85, 247, 0.3));
                    color: #e0f2fe;
                    font-family: "JetBrains Mono", monospace;
                    font-size: 11px;
                    font-weight: 700;
                }

                &:hover {
                    background: rgba(56, 189, 248, 0.14);
                    border-color: rgba(56, 189, 248, 0.45);
                    color: #fff;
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

export default Vue.extend({
    data() {
        return {
            brandClickCount: 0,
            brandClickTimer: null as any,
        }
    },
    mounted() {
        if (this.$route?.query?.admin === "1" || window.location.search.includes("admin=1")) {
            setTimeout(() => {
                window.dispatchEvent(new CustomEvent("open-admin-login"))
            }, 100)
        }
    },
    methods: {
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
        CascadeAssistant: <any>vCascadeAssistant,
    },
})
</script>
