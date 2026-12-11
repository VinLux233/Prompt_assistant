<template>
    <div class="IndexPage dark-cascade">
        <nav>
            <a class="brand-logo" href="/" @click.prevent="onBrandClick">
                <svg class="brand-svg" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <defs>
                        <linearGradient id="nav_pa_grad" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
                            <stop offset="0%" stop-color="#8B5CF6" />
                            <stop offset="55%" stop-color="#6366F1" />
                            <stop offset="100%" stop-color="#38BDF8" />
                        </linearGradient>
                    </defs>
                    <rect x="1" y="1" width="30" height="30" rx="8" fill="#12151C" stroke="url(#nav_pa_grad)" stroke-width="1.6" />
                    <path d="M10 9.5H17.5C20.5 9.5 22.5 11.2 22.5 14C22.5 16.8 20.5 18.5 17.5 18.5H13.2V23H10V9.5ZM13.2 12.2V15.8H17.2C18.6 15.8 19.4 15.1 19.4 14C19.4 12.9 18.6 12.2 17.2 12.2H13.2Z" fill="url(#nav_pa_grad)" />
                    <circle cx="22.5" cy="22" r="2.2" fill="#14B8A6" />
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
</template>
<style lang="scss">
/* 全局暗色细滚动条 (Linear / Raycast 风格) */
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
    background: #0B0D11;
    color: #e2e8f0;

    > nav {
        height: 46px;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        padding: 0 20px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.06);
        background:
            radial-gradient(520px circle at 12% 0%, rgba(139, 92, 246, 0.14), transparent 70%),
            radial-gradient(420px circle at 88% 0%, rgba(56, 189, 248, 0.08), transparent 70%),
            #0B0D11;

        .brand-logo {
            display: inline-flex;
            align-items: center;
            gap: 9px;
            text-decoration: none;
            user-select: none;
            cursor: pointer;

            .brand-svg {
                width: 24px;
                height: 24px;
                filter: drop-shadow(0 2px 8px rgba(139, 92, 246, 0.35));
            }

            .brand-name {
                font-family: "JetBrains Mono", "Fira Code", monospace;
                color: #f8fafc;
                font-size: 14px;
                font-weight: 700;
                letter-spacing: -0.2px;
            }
        }

        .nav-subtitle {
            margin-left: 12px;
            padding-left: 12px;
            border-left: 1px solid rgba(255, 255, 255, 0.1);
            font-size: 12px;
            color: #64748b;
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
                background: rgba(255, 255, 255, 0.04);
                border: 1px solid rgba(255, 255, 255, 0.09);
                border-radius: 999px;
                padding: 4px 11px 4px 7px;
                color: #cbd5e1;
                font-size: 12px;
                font-weight: 500;
                cursor: pointer;
                transition: all 0.15s ease;

                .guide-q {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    width: 16px;
                    height: 16px;
                    border-radius: 50%;
                    background: rgba(139, 92, 246, 0.25);
                    color: #c4b5fd;
                    font-family: "JetBrains Mono", monospace;
                    font-size: 11px;
                    font-weight: 700;
                }

                &:hover {
                    background: rgba(139, 92, 246, 0.14);
                    border-color: rgba(139, 92, 246, 0.4);
                    color: #fff;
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
