<template>
    <div class="IndexPage dark-cascade">
        <nav>
            <a class="brand-logo" href="/" @click.prevent="onBrandClick">
                <img class="brand-icon" src="/icon.svg" alt="Prompt_assistant" />
                <span class="brand-name">Prompt_assistant</span>
            </a>
            <span class="nav-subtitle">ComfyUI 级联提示词资产库</span>
        </nav>
        <CascadeAssistant ref="cascade" />
    </div>
</template>
<style lang="scss">
.IndexPage.dark-cascade {
    min-height: 100vh;
    background: #0B0D11;
    color: #e2e8f0;

    > nav {
        display: flex;
        align-items: center;
        padding: 10px 20px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.06);
        background: #0B0D11;

        .brand-logo {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            text-decoration: none;
            user-select: none;
            cursor: pointer;

            .brand-icon {
                width: 22px;
                height: 22px;
                border-radius: 5px;
            }

            .brand-name {
                font-family: "JetBrains Mono", monospace;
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
    },
    components: {
        CascadeAssistant: <any>vCascadeAssistant,
    },
})
</script>
