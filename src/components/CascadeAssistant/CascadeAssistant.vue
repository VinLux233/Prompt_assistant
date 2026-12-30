<template>
    <div class="CascadeAssistantShell">
        <!-- 导演台资产工坊联动顶栏（从导演台/无限画板点「去词库写词」进入时显示） -->
        <div v-if="assetWorkshopSession" class="director-refine-bar">
            <span class="drb-tag">🔗 资产工坊联动</span>
            <strong class="drb-label">
                《{{ assetWorkshopSession.projectTitle }}》· {{ assetWorkshopSession.assetName }} ({{ assetWorkshopSession.assetId }})
            </strong>
            <span class="drb-origin">拼好词后点击右侧按钮，将带着资产绑定直达「🎨 概念工作台」出图</span>
            <div class="drb-actions">
                <button
                    type="button"
                    class="drb-btn primary"
                    :disabled="!displayOutput && !chineseDescription"
                    @click="doSendToConceptStudio"
                >
                    🎨 带词前往概念工作台
                </button>
                <button type="button" class="drb-btn" @click="doCancelAssetWorkshop">退出绑定</button>
            </div>
        </div>

        <!-- 导演工作台双向精修轻量顶栏（仅从导演台携带待精修卡片进入时显示） -->
        <div v-if="directorRefineSession" class="director-refine-bar">
            <span class="drb-tag">🎬 正在精修导演台</span>
            <strong class="drb-label">{{ directorRefineSession.label }}</strong>
            <span class="drb-origin" :title="directorRefineSession.promptText">
                原词：{{ directorRefineSession.promptText || "(空)" }}
            </span>
            <div class="drb-actions">
                <button
                    type="button"
                    class="drb-btn primary"
                    :disabled="!displayOutput && !directorRefineSession.promptText"
                    @click="doCommitRefineToDirector"
                >
                    ✓ 一键回填导演台
                </button>
                <button type="button" class="drb-btn" @click="doCancelDirectorRefine">取消</button>
            </div>
        </div>

        <!-- 全局毛玻璃 Toast 悬浮通知 -->
        <transition name="toast-slide">
            <div v-if="toastMessage" class="pa-toast" :class="`toast-${toastType}`">
                <span>{{ toastMessage }}</span>
            </div>
        </transition>

        <!-- 3 步轻量新手引导气泡 -->
        <div v-if="showOnboarding" class="onboarding-card">
            <div class="ob-head">
                <span class="ob-badge">✨ 快速上手 ({{ onboardingStep }}/3)</span>
                <button type="button" class="ob-close" title="跳过引导 (Esc)" @click="dismissOnboarding">×</button>
            </div>
            <div class="ob-body">
                <template v-if="onboardingStep === 1">
                    <h4>1. 左侧选择或叠加主体支点</h4>
                    <p>在左侧 8 大资产管线中点击任意支点（如“青年女性”、“巨龙”）。连续点击多个支点可实现<b>多主体同框叠加</b>，右侧会自动串联！</p>
                </template>
                <template v-else-if="onboardingStep === 2">
                    <h4>2. 中间自由挑词与随手造词</h4>
                    <p>规则一为当前支点专属属性，规则二为跨支点复用的全局词典。找不到想要的词？直接点击卡片末尾 <code>+ 新增词条</code> 输入中文回车自动翻译入库。</p>
                </template>
                <template v-else>
                    <h4>3. 右侧调权、抽卡与一键复制</h4>
                    <p>鼠标滚轮调整权重 <code>(tag:1.2)</code>，点击 <code>🎲</code> 设为通配符变体池，点击 <code>🚫</code> 一键拉黑到负向词。按 <code>/</code> 或 <code>Ctrl+K</code> 可随时快速搜索。</p>
                </template>
            </div>
            <div class="ob-foot">
                <button v-if="onboardingStep > 1" type="button" class="ob-btn-sec" @click="onboardingStep--">上一步</button>
                <button
                    v-if="onboardingStep < 3"
                    type="button"
                    class="ob-btn-pri"
                    @click="onboardingStep++"
                >
                    下一步
                </button>
                <button v-else type="button" class="ob-btn-pri" @click="dismissOnboarding">开始创作</button>
            </div>
        </div>

        <div class="CascadeAssistant4">
        <!-- 1. 左侧栏 (~224px)：配方管理 + 精简树形导航 + 底部词库管理折叠菜单 -->
        <aside class="nav-sidebar">
            <div class="recipe-section" v-if="tree.quickRecipes">
                <div class="sidebar-label">
                    <Icon icon="radix-icons:lightning-bolt" />
                    <span>管线一键配方</span>
                    <span class="rec-count">{{ tree.quickRecipes.length }}</span>
                </div>
                <button
                    type="button"
                    class="recipe-palette-trigger"
                    @click="openRecipePalette"
                    title="打开配方模板库 (支持搜索与一键加载)"
                >
                    <span class="rpt-text">{{ currentRecipeLabel || "⚡ 选择预设 / 我的模板" }}</span>
                    <Icon icon="radix-icons:caret-sort" class="rpt-icon" />
                </button>
            </div>

            <div class="tree-scroll">
                <div class="sidebar-label">
                    <Icon icon="radix-icons:layers" />
                    <span>资产管线</span>
                    <span class="ver-tag">v{{ tree.version }}</span>
                </div>
                <div v-for="domain in tree.domains" :key="domain.domain_id" class="domain-block">
                    <button
                        type="button"
                        class="domain-btn"
                        :class="{ expanded: isDomainExpanded(domain.domain_id) }"
                        @click="toggleDomain(domain.domain_id)"
                    >
                        <Icon
                            class="chev"
                            :icon="
                                isDomainExpanded(domain.domain_id)
                                    ? 'radix-icons:chevron-down'
                                    : 'radix-icons:chevron-right'
                            "
                        />
                        <span class="dom-name">{{ domain.domain_name }}</span>
                    </button>
                    <div v-if="isDomainExpanded(domain.domain_id)" class="anchor-children">
                        <button
                            v-for="(anchor, aIdx) in domain.anchors"
                            :key="anchor.id"
                            type="button"
                            class="anchor-btn"
                            :style="{ '--stagger-index': aIdx }"
                            :class="{
                                active: selectedAnchorId === anchor.id,
                                'in-queue': isAnchorInQueue(anchor.id),
                            }"
                            @click="selectAnchor(anchor, domain)"
                        >
                            <Icon
                                :icon="isAnchorInQueue(anchor.id) ? 'radix-icons:check-circled' : 'radix-icons:dot-filled'"
                                class="anc-icon"
                            />
                            <span class="anc-label">{{ anchor.label }}</span>
                        </button>
                    </div>
                </div>
            </div>

            <!-- 底部：⚙️ 词库管理折叠菜单 -->
            <div class="lib-manager-footer">
                <div v-show="showLibMenu" class="lib-menu-drawer">
                    <button type="button" class="lib-menu-item primary" @click="openAnchorModal(); showLibMenu = false">
                        <Icon icon="radix-icons:plus" /> 新增支点 / 分类
                    </button>
                    <button type="button" class="lib-menu-item" @click="exportTreeJson(); showLibMenu = false">
                        <Icon icon="radix-icons:download" /> 导出词库 JSON
                    </button>
                    <button type="button" class="lib-menu-item" @click="triggerImportJson(); showLibMenu = false">
                        <Icon icon="radix-icons:upload" /> 导入词库 JSON
                    </button>
                    <button
                        v-if="hasLocalPatches"
                        type="button"
                        class="lib-menu-item danger"
                        @click="doResetLocalPatches(); showLibMenu = false"
                    >
                        <Icon icon="radix-icons:trash" /> 重置本地修改
                    </button>
                </div>
                <button
                    type="button"
                    class="lib-manager-trigger"
                    :class="{ open: showLibMenu }"
                    @click="showLibMenu = !showLibMenu"
                >
                    <Icon icon="radix-icons:gear" />
                    <span>词库管理</span>
                    <Icon
                        class="trigger-chev"
                        :icon="showLibMenu ? 'radix-icons:chevron-down' : 'radix-icons:chevron-up'"
                    />
                </button>
                <input
                    ref="importFileInput"
                    type="file"
                    accept=".json,application/json"
                    style="display: none"
                    @change="onImportFileChange"
                />
            </div>
        </aside>

        <!-- 中间双栏组：大屏(>=1360px)为第2栏与第3栏独立悬浮岛；小屏(<1360px)自动合并为 Tab 切换 -->
        <div class="mid-islands-group">
            <div class="compact-mid-tabs">
                <button
                    type="button"
                    class="cm-tab"
                    :class="{ active: compactMidTab === 'anchor' }"
                    @click="compactMidTab = 'anchor'"
                >
                    <span>规则一 · 支点专属</span>
                </button>
                <button
                    type="button"
                    class="cm-tab"
                    :class="{ active: compactMidTab === 'global' }"
                    @click="compactMidTab = 'global'"
                >
                    <span>规则二 · 全局通用</span>
                    <span v-if="selectedGlobalCount > 0" class="cm-cnt">{{ selectedGlobalCount }}</span>
                </button>
            </div>

        <!-- 2. 第 2 栏（支点专属发散）：管理员状态条 + 搜索栏 + 规则一 -->
        <section class="center-canvas" :class="{ 'mid-panel-hidden': compactMidTab !== 'anchor' }">
            <!-- 隐藏管理员审核模式状态条 -->
            <div v-if="isAdminMode" class="admin-status-bar">
                <div class="admin-left">
                    <span class="admin-badge">🛡️ 管理员审核模式</span>
                    <span class="admin-hint">{{ adminUserEmail || "已认证管理员" }}</span>
                </div>
                <div class="admin-right">
                    <button type="button" class="admin-pool-btn" @click="openAdminDrawer">
                        📋 社区待审池总览 ({{ allPendingTags.length }})
                    </button>
                    <button type="button" class="admin-exit-btn" @click="exitAdminMode">退出管理</button>
                </div>
            </div>

            <header class="canvas-topbar">
                <div class="search-action-row">
                    <div class="search-wrap">
                        <Icon icon="radix-icons:magnifying-glass" class="s-icon" />
                        <input
                            ref="searchInput"
                            v-model="searchQuery"
                            type="text"
                            class="s-input"
                            placeholder="搜索支点专属或全局通用词条 (按 / 或 Ctrl+K 聚焦)..."
                        />
                        <button v-if="searchQuery" type="button" class="s-clear" @click="searchQuery = ''">×</button>
                    </div>
                    <span
                        class="cloud-status-pill"
                        :class="{ online: cloudOnline }"
                        :title="cloudOnline ? '已连接 Supabase 社区共创池' : '未配置云端密钥或离线，当前为纯本地模式'"
                    >
                        {{ cloudOnline ? "☁️ 云端共创" : "💾 本地模式" }}
                    </span>
                    <button type="button" class="quick-add-btn" @click="openAnchorModal()">
                        <Icon icon="radix-icons:plus" /> 新增支点
                    </button>
                </div>
            </header>

            <div v-if="selectedAnchor" class="canvas-scroll">
                <!-- 区块一：规则一（支点专属发散） -->
                <div class="track-section">
                    <div class="track-header">
                        <span class="track-badge track1">规则一</span>
                        <span class="track-title">支点专属发散</span>
                        <span class="track-crumb">{{ selectedDomainName }} › <b>{{ selectedAnchor.label }}</b></span>
                        <span class="track-meta">
                            {{ searchQuery ? `匹配 ${track1MatchedCount} 项` : `${selectedAnchor.dimensions.length} 个专属维度` }}
                        </span>
                        <button
                            type="button"
                            class="collapse-canvas-btn"
                            @click="collapseCanvas"
                            title="收起画布，返回 8 大资产域快捷启动矩阵"
                        >
                            <Icon icon="radix-icons:double-arrow-up" />
                            <span>收起画布</span>
                        </button>
                    </div>

                    <div class="dimensions-stack bento-grid">
                        <div
                            v-for="(dim, dimIdx) in visibleDimensions"
                            :key="`${selectedAnchorId}_${dim.dim_id}`"
                            class="dim-card bento-wave-card"
                            :style="{ '--dim-color': getColor(dim.dim_id), '--stagger-index': dimIdx }"
                        >
                            <div class="dim-card-head">
                                <span class="dim-dot"></span>
                                <h3 class="dim-title">{{ dim.dim_name }}</h3>
                                <span class="dim-type">自由多选</span>
                                <button
                                    type="button"
                                    class="dice-btn"
                                    title="随机灵感：从当前维度随机抽取一个词条"
                                    @click="pickRandomFromList(dim.dim_id, dim.dim_id, getFilteredSortedOptions(dim))"
                                >
                                    🎲
                                </button>
                            </div>
                            <div class="tag-pills-flow">
                                <div
                                    v-for="(opt, optIdx) in getTrack1DisplayOptions(dim)"
                                    :key="opt.id"
                                    class="tag-pill-wrap"
                                    :style="{ '--pill-index': optIdx }"
                                    :class="{ 'is-custom': opt._isCustom }"
                                >
                                    <button
                                        type="button"
                                        class="tag-pill"
                                        :class="{
                                            selected: isOptionSelected(opt.id),
                                            recommended: opt._recommended,
                                        }"
                                        v-tooltip="formatOptionTooltip(opt)"
                                        @click="toggleOption(dim.dim_id, dim.dim_id, opt)"
                                    >
                                        <span class="pill-label">{{ opt.label }}</span>
                                        <span v-if="opt._recommended" class="pill-rec">推</span>
                                        <span v-if="opt._isCustom" class="pill-custom-dot" title="自定义词条"></span>
                                    </button>
                                    <div v-if="opt._isCustom" class="pill-crud">
                                        <button
                                            type="button"
                                            class="crud-btn"
                                            title="加入负向排除"
                                            @click.stop="addToNegativeBlacklist(opt)"
                                        >
                                            🚫
                                        </button>
                                        <button
                                            type="button"
                                            class="crud-btn"
                                            title="编辑词条"
                                            @click.stop="openEditOptionModal(dim, opt)"
                                        >
                                            ✎
                                        </button>
                                        <button
                                            type="button"
                                            class="crud-btn del"
                                            title="删除词条"
                                            @click.stop="deleteCustomOption(opt)"
                                        >
                                            ×
                                        </button>
                                    </div>
                                    <div v-else class="pill-crud">
                                        <button
                                            type="button"
                                            class="crud-btn"
                                            title="加入负向排除"
                                            @click.stop="addToNegativeBlacklist(opt)"
                                        >
                                            🚫
                                        </button>
                                    </div>
                                </div>
                                <!-- 社区待审词条随机推荐 (Track 1) -->
                                <div
                                    v-for="ctag in getCommunityPendingForDim(selectedAnchorId, dim.dim_id)"
                                    :key="ctag.id"
                                    class="community-pill-wrap"
                                >
                                    <button
                                        type="button"
                                        class="tag-pill community-pending-pill"
                                        :class="{ selected: isOptionSelected(ctag.id) }"
                                        v-tooltip="formatOptionTooltip(ctag)"
                                        @click="toggleOption(dim.dim_id, dim.dim_id, ctag)"
                                    >
                                        <span class="pill-label">{{ ctag.label }}</span>
                                        <span
                                            class="vote-chip"
                                            :class="{ voted: votedTagIds.has(ctag.id) }"
                                            title="点赞助力（满 20 赞自动晋级总库）"
                                            @click.stop="onToggleCommunityVote(ctag)"
                                        >
                                            {{ votedTagIds.has(ctag.id) ? "★" : "☆" }} {{ ctag.votes }}/20
                                        </span>
                                    </button>
                                    <span v-if="isAdminMode" class="admin-inline-ops">
                                        <button type="button" class="adm-op ok" title="破格录用" @click.stop="doAdminApprove(ctag)">✓</button>
                                        <button type="button" class="adm-op edit" title="编辑后录用" @click.stop="openAdminEditModal(ctag)">✎</button>
                                        <button type="button" class="adm-op rej" title="拒绝屏蔽" @click.stop="doAdminReject(ctag)">✕</button>
                                    </span>
                                </div>
                                <button
                                    v-if="hasMorePendingForDim(selectedAnchorId, dim.dim_id)"
                                    type="button"
                                    class="reroll-pending-btn"
                                    title="换一批社区推荐词条"
                                    @click="communityRollSeed++"
                                >
                                    🔄 换一批
                                </button>

                                <!-- 维度卡片内随手造词虚线框 + 社区共创开关 -->
                                <div class="dim-inline-add">
                                    <div
                                        v-if="inlineDimKey === `t1_${selectedAnchorId}_${dim.dim_id}`"
                                        class="dim-inline-panel"
                                    >
                                        <input
                                            ref="dimInlineInput"
                                            v-model="dimInlineText"
                                            type="text"
                                            class="dim-inline-input"
                                            :disabled="isDimTranslating"
                                            placeholder="输入中/英文，回车入库..."
                                            @keydown.enter.prevent="submitDimInlineAdd('track1', { dimId: dim.dim_id })"
                                            @keydown.esc="cancelDimInlineAdd"
                                        />
                                        <label class="share-check" title="提交至云端社区待审池，满20赞自动进总库">
                                            <input type="checkbox" v-model="shareToCommunity" />
                                            <span>☁️ 共享</span>
                                        </label>
                                        <input
                                            v-if="shareToCommunity"
                                            v-model="authorName"
                                            type="text"
                                            class="author-mini-input"
                                            placeholder="昵称"
                                            title="贡献者昵称（本地记忆）"
                                        />
                                        <button
                                            type="button"
                                            class="inline-ok-btn"
                                            @click="submitDimInlineAdd('track1', { dimId: dim.dim_id })"
                                        >
                                            ✓
                                        </button>
                                        <button type="button" class="inline-cancel-btn" @click="cancelDimInlineAdd">×</button>
                                    </div>
                                    <button
                                        v-else
                                        type="button"
                                        class="dim-inline-trigger"
                                        @click="startDimInlineAdd(`t1_${selectedAnchorId}_${dim.dim_id}`)"
                                    >
                                        + 新增词条
                                    </button>
                                </div>
                                <button
                                    v-if="!searchQuery.trim() && getFilteredSortedOptions(dim).length > 12"
                                    type="button"
                                    class="fold-toggle-btn"
                                    @click="toggleCardExpand(`t1_${selectedAnchorId}_${dim.dim_id}`)"
                                >
                                    {{
                                        isCardExpanded(`t1_${selectedAnchorId}_${dim.dim_id}`)
                                            ? "收起低频词条 ▴"
                                            : `展开其余 ${getFilteredSortedOptions(dim).length - 12} 个词条 ▾`
                                    }}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                <div v-if="searchQuery && visibleDimensions.length === 0" class="empty-search">
                    <Icon icon="radix-icons:magnifying-glass" class="empty-icon" />
                    <div class="empty-title">当前支点未找到匹配 “{{ searchQuery }}” 的专属词条</div>
                    <div class="empty-sub">可查看右侧【全局通用补充库】匹配结果，或在维度末尾点击【+ 新增词条】</div>
                    <button type="button" class="empty-reset-btn" @click="searchQuery = ''">清空搜索条件</button>
                </div>
            </div>

            <!-- 初始全收起沉浸态：8 大资产域快捷启动玻璃卡片矩阵 -->
            <div v-else class="canvas-scroll landing-scroll">
                <div class="quick-launch-landing">
                    <div class="ql-header">
                        <span class="ql-eyebrow">ZERO-CLUTTER WORKSPACE</span>
                        <h2 class="ql-title">选择资产大类，开启级联创作</h2>
                        <p class="ql-sub">点击下方任意资产管线展开支点，或直接在左侧树形目录点选主体；支持多主体同框叠加。</p>
                    </div>

                    <div class="ql-grid">
                        <button
                            v-for="(dom, dIdx) in tree.domains"
                            :key="dom.domain_id"
                            type="button"
                            class="ql-card"
                            :class="{ active: landingDomainId === dom.domain_id }"
                            :style="{ '--stagger-index': dIdx }"
                            @click="selectLandingDomain(dom)"
                        >
                            <div class="ql-card-top">
                                <span class="ql-index">{{ String(dIdx + 1).padStart(2, "0") }}</span>
                                <span class="ql-count">{{ (dom.anchors || []).length }} 支点</span>
                            </div>
                            <div class="ql-card-name">{{ dom.domain_name }}</div>
                        </button>
                    </div>

                    <!-- 选中大类后展开的支点快捷浮现区 -->
                    <div v-if="activeLandingDomain" class="ql-anchors-panel">
                        <div class="ql-ap-head">
                            <span class="ql-ap-title">{{ activeLandingDomain.domain_name }} · 选择具体支点</span>
                            <button type="button" class="ql-ap-close" @click="landingDomainId = ''">收起</button>
                        </div>
                        <div class="ql-ap-pills">
                            <button
                                v-for="(anc, aIdx) in activeLandingDomain.anchors"
                                :key="anc.id"
                                type="button"
                                class="ql-anchor-pill"
                                :style="{ '--pill-index': aIdx }"
                                @click="selectAnchor(anc, activeLandingDomain)"
                            >
                                <span>{{ anc.label }}</span>
                                <span class="ql-ap-arrow">→</span>
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        <!-- 3. 第 3 栏（独立全局通用补充库）：常驻复用 OPS 词典 + PBR 材质 + 资产出图规范 -->
        <section class="global-island" :class="{ 'mid-panel-hidden': compactMidTab !== 'global' }">
            <header class="global-island-head">
                <div class="gih-title-row">
                    <span class="track-badge track2">规则二</span>
                    <span class="gih-title">全局通用补充库</span>
                    <span class="gih-meta">
                        {{ searchQuery ? `匹配 ${track2MatchedCount} 项` : `已选 ${selectedGlobalCount} 项` }}
                    </span>
                </div>
                <div class="global-tabs" v-show="!searchQuery.trim()">
                    <button
                        v-for="cat in opsCategories"
                        :key="cat.id"
                        type="button"
                        class="global-tab"
                        :class="{ active: activeGlobalTabId === cat.id }"
                        :style="{ '--tab-color': getColor(cat.colorType) }"
                        @click="activeGlobalTabId = cat.id"
                    >
                        <span class="gt-dot"></span>
                        <span>{{ cat.name }}</span>
                        <span v-if="countSelectedInOpsCat(cat) > 0" class="gt-cnt">
                            {{ countSelectedInOpsCat(cat) }}
                        </span>
                    </button>
                    <button
                        type="button"
                        class="global-tab"
                        :class="{ active: activeGlobalTabId === 'pbr_material_tab' }"
                        :style="{ '--tab-color': getColor('pbr_material') }"
                        @click="activeGlobalTabId = 'pbr_material_tab'"
                    >
                        <span class="gt-dot"></span>
                        <span>PBR 材质</span>
                        <span v-if="countSelectedInPbr() > 0" class="gt-cnt">
                            {{ countSelectedInPbr() }}
                        </span>
                    </button>
                    <button
                        type="button"
                        class="global-tab"
                        :class="{ active: activeGlobalTabId === 'asset_spec_tab' }"
                        :style="{ '--tab-color': getColor('asset_spec') }"
                        @click="activeGlobalTabId = 'asset_spec_tab'"
                    >
                        <span class="gt-dot"></span>
                        <span>出图规范</span>
                        <span v-if="countSelectedInPresets() > 0" class="gt-cnt">
                            {{ countSelectedInPresets() }}
                        </span>
                    </button>
                </div>
            </header>

            <div class="global-scroll">

                    <!-- OPS 原版二级折叠分组 -->
                    <div class="dimensions-stack">
                        <div
                            v-for="cat in visibleOpsCategories"
                            :key="cat.id"
                            class="ops-cat-group"
                            :style="{ '--dim-color': getColor(cat.colorType) }"
                        >
                            <div
                                v-for="sub in getVisibleOpsSubGroups(cat)"
                                :key="sub.id"
                                class="dim-card ops-sub-card"
                            >
                                <div class="dim-card-head ops-sub-head" @click="toggleOpsSub(sub.id)">
                                    <Icon
                                        class="sub-chev"
                                        :icon="
                                            isOpsSubExpanded(sub.id)
                                                ? 'radix-icons:chevron-down'
                                                : 'radix-icons:chevron-right'
                                        "
                                    />
                                    <span class="dim-dot"></span>
                                    <h3 class="dim-title">{{ cat.name }} / {{ sub.name }}</h3>
                                    <span class="dim-type">{{ getFilteredOpsOptions(sub).length }} 词条</span>
                                    <button
                                        type="button"
                                        class="dice-btn"
                                        title="随机灵感：从当前分组随机抽取一个词条"
                                        @click.stop="pickRandomFromList(cat.colorType, cat.colorType, getFilteredOpsOptions(sub))"
                                    >
                                        🎲
                                    </button>
                                </div>
                                <div v-if="isOpsSubExpanded(sub.id) || !!searchQuery.trim()" class="tag-pills-flow">
                                    <div
                                        v-for="(opt, optIdx) in getOpsDisplayOptions(sub)"
                                        :key="opt.id"
                                        class="tag-pill-wrap"
                                        :style="{ '--pill-index': optIdx }"
                                        :class="{ 'is-custom': opt._isCustom }"
                                    >
                                        <button
                                            type="button"
                                            class="tag-pill"
                                            :class="{ selected: isOptionSelected(opt.id) }"
                                            v-tooltip="formatOptionTooltip(opt)"
                                            @click="toggleOption(cat.colorType, cat.colorType, opt)"
                                        >
                                            <span class="pill-label">{{ opt.label }}</span>
                                            <span v-if="opt._isCustom" class="pill-custom-dot" title="自定义词条"></span>
                                        </button>
                                        <div v-if="opt._isCustom" class="pill-crud">
                                            <button
                                                type="button"
                                                class="crud-btn"
                                                title="加入负向排除"
                                                @click.stop="addToNegativeBlacklist(opt)"
                                            >
                                                🚫
                                            </button>
                                            <button
                                                type="button"
                                                class="crud-btn del"
                                                title="删除词条"
                                                @click.stop="deleteOpsCustomOption(opt)"
                                            >
                                                ×
                                            </button>
                                        </div>
                                        <div v-else class="pill-crud">
                                            <button
                                                type="button"
                                                class="crud-btn"
                                                title="加入负向排除"
                                                @click.stop="addToNegativeBlacklist(opt)"
                                            >
                                                🚫
                                            </button>
                                        </div>
                                    </div>
                                    <!-- 社区待审词条随机推荐 (Track 2 OPS) -->
                                    <div
                                        v-for="ctag in getCommunityPendingForDim('__OPS__', `${cat.name}/${sub.name}`)"
                                        :key="ctag.id"
                                        class="community-pill-wrap"
                                    >
                                        <button
                                            type="button"
                                            class="tag-pill community-pending-pill"
                                            :class="{ selected: isOptionSelected(ctag.id) }"
                                            v-tooltip="formatOptionTooltip(ctag)"
                                            @click="toggleOption(cat.colorType, cat.colorType, ctag)"
                                        >
                                            <span class="pill-label">{{ ctag.label }}</span>
                                            <span
                                                class="vote-chip"
                                                :class="{ voted: votedTagIds.has(ctag.id) }"
                                                title="点赞助力（满 20 赞自动晋级总库）"
                                                @click.stop="onToggleCommunityVote(ctag)"
                                            >
                                                {{ votedTagIds.has(ctag.id) ? "★" : "☆" }} {{ ctag.votes }}/20
                                            </span>
                                        </button>
                                        <span v-if="isAdminMode" class="admin-inline-ops">
                                            <button type="button" class="adm-op ok" title="破格录用" @click.stop="doAdminApprove(ctag)">✓</button>
                                            <button type="button" class="adm-op edit" title="编辑后录用" @click.stop="openAdminEditModal(ctag)">✎</button>
                                            <button type="button" class="adm-op rej" title="拒绝屏蔽" @click.stop="doAdminReject(ctag)">✕</button>
                                        </span>
                                    </div>
                                    <button
                                        v-if="hasMorePendingForDim('__OPS__', `${cat.name}/${sub.name}`)"
                                        type="button"
                                        class="reroll-pending-btn"
                                        title="换一批社区推荐词条"
                                        @click="communityRollSeed++"
                                    >
                                        🔄 换一批
                                    </button>

                                    <!-- 分组内随手造词虚线框 + 社区共创开关 -->
                                    <div class="dim-inline-add">
                                        <div
                                            v-if="inlineDimKey === `ops_${cat.name}_${sub.name}`"
                                            class="dim-inline-panel"
                                        >
                                            <input
                                                ref="dimInlineInput"
                                                v-model="dimInlineText"
                                                type="text"
                                                class="dim-inline-input"
                                                :disabled="isDimTranslating"
                                                placeholder="输入中/英文，回车入库..."
                                                @keydown.enter.prevent="submitDimInlineAdd('ops', { catName: cat.name, subName: sub.name, colorType: cat.colorType })"
                                                @keydown.esc="cancelDimInlineAdd"
                                            />
                                            <label class="share-check">
                                                <input type="checkbox" v-model="shareToCommunity" />
                                                <span>☁️ 共享</span>
                                            </label>
                                            <input
                                                v-if="shareToCommunity"
                                                v-model="authorName"
                                                type="text"
                                                class="author-mini-input"
                                                placeholder="昵称"
                                            />
                                            <button
                                                type="button"
                                                class="inline-ok-btn"
                                                @click="submitDimInlineAdd('ops', { catName: cat.name, subName: sub.name, colorType: cat.colorType })"
                                            >
                                                ✓
                                            </button>
                                            <button type="button" class="inline-cancel-btn" @click="cancelDimInlineAdd">×</button>
                                        </div>
                                        <button
                                            v-else
                                            type="button"
                                            class="dim-inline-trigger"
                                            @click="startDimInlineAdd(`ops_${cat.name}_${sub.name}`)"
                                        >
                                            + 新增词条
                                        </button>
                                    </div>
                                    <button
                                        v-if="!searchQuery.trim() && getFilteredOpsOptions(sub).length > 12"
                                        type="button"
                                        class="fold-toggle-btn"
                                        @click="toggleCardExpand(`ops_${cat.name}_${sub.name}`)"
                                    >
                                        {{
                                            isCardExpanded(`ops_${cat.name}_${sub.name}`)
                                                ? "收起低频词条 ▴"
                                                : `展开其余 ${getFilteredOpsOptions(sub).length - 12} 个词条 ▾`
                                        }}
                                    </button>
                                </div>
                            </div>
                        </div>

                        <!-- PBR 物理材质与表面肌理库卡片（从各支点去重归并至此） -->
                        <div
                            v-if="showPbrCard"
                            class="dim-card"
                            :style="{ '--dim-color': getColor('pbr_material') }"
                        >
                            <div class="dim-card-head">
                                <span class="dim-dot"></span>
                                <h3 class="dim-title">PBR 物理材质与表面肌理库</h3>
                                <span class="dim-type">跨支点复用</span>
                                <button
                                    type="button"
                                    class="dice-btn"
                                    title="随机材质灵感"
                                    @click="pickRandomFromList('pbr_material', 'pbr_material', filteredPbrMaterials)"
                                >
                                    🎲
                                </button>
                            </div>
                            <div class="tag-pills-flow">
                                <div
                                    v-for="mat in filteredPbrMaterials"
                                    :key="mat.id"
                                    class="tag-pill-wrap"
                                >
                                    <button
                                        type="button"
                                        class="tag-pill"
                                        :class="{ selected: isOptionSelected(mat.id) }"
                                        v-tooltip="formatOptionTooltip(mat)"
                                        @click="toggleOption('pbr_material', 'pbr_material', mat)"
                                    >
                                        <span class="pill-label">{{ mat.label }}</span>
                                    </button>
                                    <div class="pill-crud">
                                        <button
                                            type="button"
                                            class="crud-btn"
                                            title="加入负向排除"
                                            @click.stop="addToNegativeBlacklist(mat)"
                                        >
                                            🚫
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- 资产出图规范卡片 -->
                        <div
                            v-if="showAssetSpecCard"
                            class="dim-card"
                            :style="{ '--dim-color': getColor('asset_spec') }"
                        >
                            <div class="dim-card-head">
                                <span class="dim-dot"></span>
                                <h3 class="dim-title">资产出图规范 (三视图 / 纯白底 / 黑底VFX / 白模)</h3>
                                <span class="dim-type">自由多选</span>
                                <button
                                    type="button"
                                    class="dice-btn"
                                    title="随机灵感"
                                    @click="pickRandomFromList('asset_spec', 'asset_spec', filteredAssetPresets)"
                                >
                                    🎲
                                </button>
                            </div>
                            <div class="tag-pills-flow">
                                <button
                                    v-for="preset in filteredAssetPresets"
                                    :key="preset.id"
                                    type="button"
                                    class="tag-pill"
                                    :class="{ selected: isOptionSelected(preset.id) }"
                                    v-tooltip="formatOptionTooltip(preset)"
                                    @click="toggleGlobalPreset(preset)"
                                >
                                    <span class="pill-label">{{ preset.label }}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                <div v-if="searchQuery && visibleOpsCategories.length === 0 && !showPbrCard && !showAssetSpecCard" class="empty-search">
                    <Icon icon="radix-icons:magnifying-glass" class="empty-icon" />
                    <div class="empty-title">全局库未找到匹配 “{{ searchQuery }}” 的词条</div>
                </div>
            </div>
        </section>
        </div>

        <!-- 4. 第 4 栏（输出检视台）：三段式自然语言桥梁 + 负向工作区 -->
        <aside class="right-inspector">
            <div class="inspector-head">
                <span class="ins-title">输出检视台</span>
                <div class="ins-head-actions">
                    <button
                        type="button"
                        class="ins-btn-ai"
                        :class="{ active: aiActive }"
                        @click="showAISettingsModal = true"
                        :title="aiActive ? `BYOK AI 已启用 (${aiConfig.model})` : '配置可选的 BYOK 大模型润色 API'"
                    >
                        <span>⚙️</span>
                        <span>{{ aiActive ? "AI 已启用" : "AI 润色" }}</span>
                    </button>
                    <button
                        type="button"
                        class="ins-btn-history"
                        :class="{ active: showHistoryDrawer }"
                        @click="showHistoryDrawer = !showHistoryDrawer"
                        title="查看最近 50 条提示词历史快照"
                    >
                        🕒 ({{ promptHistory.length }})
                    </button>
                    <button
                        type="button"
                        class="ins-btn-star"
                        :disabled="capsules.length === 0"
                        @click="openSaveTemplateModal"
                        title="将当前胶囊组合与中文描述存为常用管线配方"
                    >
                        <Icon icon="radix-icons:star" /> 存模板
                    </button>
                    <button
                        v-if="capsules.length > 0 || chineseDescription.trim()"
                        type="button"
                        class="ins-btn-clear"
                        @click="clearCanvas"
                        title="清空右侧全部已选胶囊与中文描述"
                    >
                        <Icon icon="radix-icons:trash" /> 清空
                    </button>
                </div>
            </div>

            <!-- 历史记录快照抽屉 -->
            <div v-if="showHistoryDrawer" class="history-drawer">
                <div class="hd-head">
                    <span>提示词历史快照 (最近 {{ promptHistory.length }}/50)</span>
                    <div class="hd-actions">
                        <button v-if="promptHistory.length > 0" type="button" class="hd-clear" @click="doClearHistory">
                            清空
                        </button>
                        <button type="button" class="hd-close" @click="showHistoryDrawer = false">×</button>
                    </div>
                </div>
                <div v-if="promptHistory.length > 0" class="hd-list">
                    <div v-for="item in promptHistory" :key="item.id" class="hd-item">
                        <div class="hd-meta">
                            <span class="hd-anchor">{{ item.anchorLabel }}</span>
                            <span class="hd-mode">{{ item.outputMode.toUpperCase() }}</span>
                            <span class="hd-time">{{ formatHistoryTime(item.timestamp) }}</span>
                        </div>
                        <div class="hd-prompt">{{ item.positivePrompt }}</div>
                        <div class="hd-btns">
                            <button type="button" class="hd-btn" @click="copyHistoryText(item.positivePrompt)">
                                复制文本
                            </button>
                            <button type="button" class="hd-btn restore" @click="restoreHistorySnapshot(item)">
                                恢复此状态
                            </button>
                        </div>
                    </div>
                </div>
                <div v-else class="hd-empty">点击【一键复制】后将自动保存历史快照</div>
            </div>

            <!-- 翻译引擎选择器 -->
            <div class="translate-bar">
                <span class="tr-label">
                    <Icon icon="ic:baseline-g-translate" /> 翻译引擎
                </span>
                <select v-model="translateServer" class="tr-select">
                    <option value="mymemory">公网免费翻译 (MyMemory + 词典)</option>
                    <option value="offline">纯离线词典直译</option>
                    <option value="http://localhost:39011/prompt-studio">本地翻译接口 (39011)</option>
                    <option value="https://indexfs.moonvy.com:19213/prompt-studio">腾讯翻译</option>
                </select>
            </div>

            <!-- 已选语义胶囊区 + 原版 OPS 虚框行内输入 -->
            <div class="inspector-capsules">
                <div class="sub-hint">滚轮调权 · 拖拽排序 · 点击 🎲 设变体 · 点击 🚫 转负向</div>
                <div class="glass-capsule-list">
                    <div
                        v-for="(cap, idx) in capsules"
                        :key="cap.id"
                        class="glass-capsule"
                        :class="{
                            disabled: cap.disabled,
                            dragging: dragIndex === idx,
                            wildcard: cap.isWildcard,
                            'has-conflict': !!softConflicts[cap.id],
                        }"
                        :style="glassCapsuleStyle(cap.colorType)"
                        draggable="true"
                        @dragstart="onDragStart(idx, $event)"
                        @dragover.prevent="onDragOver(idx)"
                        @dragend="onDragEnd"
                        @wheel.prevent="onCapsuleWheel(cap, $event)"
                        @click="toggleCapsuleDisabled(cap)"
                        v-tooltip="cap.en"
                    >
                        <span
                            v-if="softConflicts[cap.id]"
                            class="gc-warn"
                            v-tooltip="softConflicts[cap.id].join('；')"
                            @click.stop
                        >
                            !
                        </span>
                        <span v-if="cap.dimId === 'custom' && cap.en !== cap.label" class="gc-bilingual">
                            <span class="gc-en">{{ cap.en }}</span>
                            <span class="gc-sep">|</span>
                            <span class="gc-zh">{{ cap.label }}</span>
                        </span>
                        <span v-else class="gc-zh">{{ cap.label }}</span>
                        <span v-if="cap.weight !== 1" class="gc-weight">{{ formatWeight(cap.weight) }}</span>
                        <span class="gc-ctrl" @click.stop>
                            <button
                                type="button"
                                class="gc-btn gc-dice"
                                :class="{ active: cap.isWildcard }"
                                title="设为随机变体池 (Dynamic Prompts)"
                                @click.stop="toggleWildcard(cap)"
                            >
                                🎲
                            </button>
                            <button
                                type="button"
                                class="gc-btn gc-ban"
                                title="拉黑：加入负向提示词"
                                @click.stop="addToNegativeBlacklist(cap, true)"
                            >
                                🚫
                            </button>
                            <button type="button" class="gc-btn" @click.stop="adjustWeight(cap, -0.1)">-</button>
                            <button type="button" class="gc-btn" @click.stop="adjustWeight(cap, 0.1)">+</button>
                            <button type="button" class="gc-btn rm" @click.stop="removeCapsule(cap)">×</button>
                        </span>
                    </div>

                    <!-- 行内虚线边框输入框 -->
                    <div class="inline-dashed-wrap">
                        <input
                            v-if="isInlineAdding"
                            ref="inlineInput"
                            v-model="inlineInputText"
                            type="text"
                            class="inline-dashed-input"
                            :disabled="isTranslating"
                            placeholder="输入中文(如: 骑在龙背上)或英文，回车..."
                            @keydown.enter.prevent="submitInlineInput"
                            @keydown.esc="cancelInlineInput"
                            @blur="onInlineBlur"
                        />
                        <button
                            v-else
                            type="button"
                            class="inline-dashed-trigger"
                            @click="startInlineInput"
                        >
                            <Icon icon="radix-icons:plus" />
                            <span>虚框输入中文/英文</span>
                        </button>
                    </div>
                </div>
            </div>

            <!-- 第二段：正向中文自然语言精修（大尺寸主编辑区） -->
            <div class="inspector-nl-bridge">
                <div class="nl-head">
                    <span class="nl-title">
                        <span>② 中文自然语言精修</span>
                        <span class="nl-engine-badge" :class="{ ai: nlEngineUsed === 'ai' }">
                            {{ nlEngineUsed === "ai" ? "AI 润色" : "本地句法" }}
                        </span>
                    </span>
                    <button
                        type="button"
                        class="compose-zh-btn"
                        :disabled="capsules.length === 0 || isComposingChinese"
                        @click="triggerComposeChinese"
                        title="将上方已选胶囊智能串连为通顺的中文画面描述"
                    >
                        <span>{{ isComposingChinese ? "串连中..." : "✨ 串连为中文" }}</span>
                    </button>
                </div>
                <textarea
                    v-model="chineseDescription"
                    class="nl-textarea"
                    rows="9"
                    placeholder="点击「✨ 串连为中文」自动编织画面描述，或直接在此输入/补充动作、空间关系与细节..."
                ></textarea>
            </div>

            <!-- 第三段：负向提示词中文精修（大尺寸中文避坑区 + 快捷预设） -->
            <div class="inspector-nl-bridge neg-nl-bridge">
                <div class="nl-head">
                    <span class="nl-title neg-title">
                        <span>③ 负向提示词中文精修</span>
                        <span class="neg-cnt">{{ negativeTokenCount }}</span>
                    </span>
                    <div class="neg-head-right">
                        <label class="auto-neg-toggle" title="根据所选支点、画风与出图规范自动推导负向词">
                            <input type="checkbox" v-model="autoNegativeEnabled" />
                            <span>自动推导</span>
                        </label>
                    </div>
                </div>
                <div class="neg-presets-row">
                    <button
                        v-for="np in negativePresets"
                        :key="np.id"
                        type="button"
                        class="neg-preset-btn"
                        :class="{ active: isNegPresetActive(np.id) }"
                        :title="np.en"
                        @click="toggleNegativePreset(np)"
                    >
                        {{ np.label }}
                    </button>
                </div>
                <textarea
                    v-model="negativeChineseDescription"
                    class="nl-textarea neg-nl-textarea"
                    rows="4"
                    placeholder="用中文写不想出现的画面元素（如：水印、模糊文字、多余手指、人物畸变、现代高楼...），将随同发送到概念工作台并生效..."
                ></textarea>
            </div>

            <!-- 第四段：极简双按钮输出（后台编译英文，前端只管中文） -->
            <div class="inspector-output inspector-output-compact">
                <div class="out-bar out-bar-two-col">
                    <button
                        type="button"
                        class="compile-nl-btn out-primary-btn"
                        :disabled="(!chineseDescription.trim() && capsules.length === 0) || isCompilingNL"
                        @click="triggerCompileNL"
                        title="在后台结合中文精修与选中胶囊，编译为 ComfyUI 英文提示词"
                    >
                        <span>{{ isCompilingNL ? "编译中..." : "⚡ 转为 ComfyUI 提示词" }}</span>
                    </button>
                    <button
                        type="button"
                        class="send-director-btn out-primary-btn"
                        :disabled="!displayOutput && !chineseDescription"
                        title="携带正向+负向中英文提示词直达概念工作台出图"
                        @click="doSendToConceptStudio"
                    >
                        <span>🎨 发送到概念工作台</span>
                    </button>
                </div>
                <div class="out-backend-bar">
                    <span class="out-backend-status">
                        {{ displayOutput ? `✓ 后台英文词已就绪 (${displayOutput.length}c)` : "尚未编译英文（也可直接透传中文）" }}
                    </span>
                    <button
                        v-if="displayOutput"
                        type="button"
                        class="out-peek-btn"
                        @click="showBackendEnPreview = !showBackendEnPreview"
                    >
                        {{ showBackendEnPreview ? "收起英文" : "查看英文" }}
                    </button>
                </div>
                <div v-if="showBackendEnPreview && displayOutput" class="out-preview">
                    {{ displayOutput }}
                </div>
            </div>

            <!-- 折叠式负向胶囊细节（需要微调权重时可展开） -->
            <div class="inspector-negative">
                <div class="neg-bar" @click="negativeExpanded = !negativeExpanded">
                    <div class="neg-left">
                        <Icon :icon="negativeExpanded ? 'radix-icons:chevron-down' : 'radix-icons:chevron-right'" />
                        <span>高级负向胶囊与权重</span>
                        <span class="neg-cnt">{{ negativeTokenCount }}</span>
                    </div>
                </div>

                <div v-show="negativeExpanded" class="neg-workspace">
                    <div v-if="outputMode === 'flux'" class="flux-neg-hint">
                        Flux 模式通常无需负向词（已默认关闭自动推导，仍可手动添加）
                    </div>

                    <!-- 暗红色玻璃态负向胶囊 + 虚框输入 -->
                    <div class="neg-capsule-list">
                        <div
                            v-for="nc in negativeCapsules"
                            :key="nc.id"
                            class="neg-glass-capsule"
                            :class="{ disabled: nc.disabled }"
                            @wheel.prevent="onNegCapsuleWheel(nc, $event)"
                            @click="nc.disabled = !nc.disabled"
                            v-tooltip="nc.en"
                        >
                            <span v-if="nc.en !== nc.label" class="ng-label">{{ nc.label }}</span>
                            <span v-else class="ng-label">{{ nc.en }}</span>
                            <span v-if="nc.weight !== 1" class="ng-weight">{{ formatWeight(nc.weight) }}</span>
                            <span class="ng-ctrl" @click.stop>
                                <button type="button" class="ng-btn" @click.stop="adjustNegWeight(nc, -0.1)">-</button>
                                <button type="button" class="ng-btn" @click.stop="adjustNegWeight(nc, 0.1)">+</button>
                                <button type="button" class="ng-btn rm" @click.stop="removeNegativeCapsule(nc)">×</button>
                            </span>
                        </div>

                        <!-- 自动推导负向标签（只读提示） -->
                        <span
                            v-for="ad in autoDerivedSummaryChips"
                            :key="ad.reason"
                            class="neg-auto-chip"
                            :title="ad.tokens.join(', ')"
                        >
                            ⚡ {{ ad.reason }}
                        </span>

                        <!-- 负向专属虚框输入 -->
                        <div class="neg-inline-wrap">
                            <input
                                v-if="isNegInlineAdding"
                                ref="negInlineInput"
                                v-model="negInlineText"
                                type="text"
                                class="neg-inline-input"
                                :disabled="isNegTranslating"
                                placeholder="输入要排除的中文/英文，回车..."
                                @keydown.enter.prevent="submitNegInlineInput"
                                @keydown.esc="cancelNegInlineInput"
                                @blur="onNegInlineBlur"
                            />
                            <button
                                v-else
                                type="button"
                                class="neg-inline-trigger"
                                @click="startNegInlineInput"
                            >
                                + 输入要排除的中文/英文...
                            </button>
                        </div>
                    </div>

                    <div class="neg-preview" :class="{ empty: !compiledNegative }">
                        {{ compiledNegative || "点击上方预设、虚框输入或 🚫 拉黑词条以生成 Negative Prompt..." }}
                    </div>
                </div>
            </div>
        </aside>

        <!-- 弹窗 1：+ 录入词库 / 编辑词条 -->
        <div v-if="showEntryModal" class="modal-backdrop" @click.self="showEntryModal = false">
            <div class="modal-card">
                <div class="modal-header">
                    <h3>{{ editingOptionId ? "编辑自定义词条" : "录入新词条到词库" }}</h3>
                    <button type="button" class="modal-close" @click="showEntryModal = false">×</button>
                </div>
                <div class="modal-body">
                    <div class="form-row-3">
                        <div class="form-field">
                            <label>目标资产大类</label>
                            <select v-model="modalDomainId" :disabled="!!editingOptionId" @change="onModalDomainChange">
                                <option value="__GLOBAL__">🌐 全局通用规则 (Track 2)</option>
                                <option v-for="d in tree.domains" :key="d.domain_id" :value="d.domain_id">
                                    {{ d.domain_name }}
                                </option>
                            </select>
                        </div>
                        <div class="form-field">
                            <label>目标支点</label>
                            <select v-model="modalAnchorId" :disabled="!!editingOptionId || modalDomainId === '__GLOBAL__'" @change="onModalAnchorChange">
                                <option v-if="modalDomainId === '__GLOBAL__'" value="__GLOBAL__">全局跨支点通用</option>
                                <option v-for="a in modalAnchors" :key="a.id" :value="a.id">
                                    {{ a.label }}
                                </option>
                            </select>
                        </div>
                        <div class="form-field">
                            <label>目标维度</label>
                            <select v-model="modalDimId" :disabled="!!editingOptionId">
                                <option v-for="dim in modalDimensions" :key="dim.dim_id" :value="dim.dim_id">
                                    {{ dim.dim_name }}
                                </option>
                            </select>
                        </div>
                    </div>

                    <div v-if="!editingOptionId" class="entry-mode-switch">
                        <button type="button" :class="{ active: !batchMode }" @click="batchMode = false">
                            单条录入
                        </button>
                        <button type="button" :class="{ active: batchMode }" @click="batchMode = true">
                            批量录入 (每行一条)
                        </button>
                    </div>

                    <template v-if="!batchMode">
                        <div class="form-field">
                            <label>中文名称 *</label>
                            <input v-model="entryLabel" type="text" placeholder="例如：赛博全息面罩" />
                        </div>
                        <div class="form-field">
                            <label>英文 Prompt *</label>
                            <textarea
                                v-model="entryEn"
                                rows="2"
                                placeholder="例如：glowing holographic cyber mask, translucent HUD visor"
                            ></textarea>
                        </div>
                        <div class="form-field">
                            <label>负向词 (可选，英文逗号分隔)</label>
                            <input v-model="entryNegative" type="text" placeholder="例如：blurry, opaque plastic" />
                        </div>
                    </template>
                    <template v-else>
                        <div class="form-field">
                            <label>批量词条列表（格式：<code>中文名 | 英文Prompt | 负向词(可选)</code>）</label>
                            <textarea
                                v-model="batchText"
                                rows="6"
                                placeholder="赛博全息面罩 | glowing holographic cyber mask | opaque plastic&#10;钛合金义肢臂 | brushed titanium prosthetic arm"
                            ></textarea>
                        </div>
                    </template>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn-secondary" @click="showEntryModal = false">取消</button>
                    <button type="button" class="btn-primary" @click="saveEntryModal">
                        {{ editingOptionId ? "保存修改" : batchMode ? "批量写入词库" : "保存到本地词库" }}
                    </button>
                </div>
            </div>
        </div>

        <!-- 弹窗 2：★ 存为模板 -->
        <div v-if="showTemplateModal" class="modal-backdrop" @click.self="showTemplateModal = false">
            <div class="modal-card modal-card-sm">
                <div class="modal-header">
                    <h3>存为常用管线配方</h3>
                    <button type="button" class="modal-close" @click="showTemplateModal = false">×</button>
                </div>
                <div class="modal-body">
                    <div class="form-field">
                        <label>模板名称 *</label>
                        <input
                            v-model="templateName"
                            type="text"
                            placeholder="例如：我的赛博角色三视图配方"
                            @keydown.enter.prevent="saveTemplateModal"
                        />
                    </div>
                    <p class="template-summary">
                        将保存当前支点（{{ selectedAnchor ? selectedAnchor.label : "-" }}）及已选胶囊组合，加入左侧【管线一键配方】。
                    </p>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn-secondary" @click="showTemplateModal = false">取消</button>
                    <button type="button" class="btn-primary" :disabled="!templateName.trim()" @click="saveTemplateModal">
                        保存配方
                    </button>
                </div>
            </div>
        </div>

        <!-- 弹窗：BYOK AI 润色设置 -->
        <div v-if="showAISettingsModal" class="modal-backdrop" @click.self="showAISettingsModal = false">
            <div class="modal-card ai-settings-modal">
                <div class="modal-header">
                    <h3>⚙️ AI 自然语言润色设置 (BYOK)</h3>
                    <button type="button" class="modal-close" @click="showAISettingsModal = false">×</button>
                </div>
                <div class="modal-body">
                    <label class="ai-enable-row">
                        <input type="checkbox" v-model="aiConfig.enabled" />
                        <span>启用外部大模型润色（未启用或失败时自动回退本地句法引擎）</span>
                    </label>

                    <div class="ai-presets-bar">
                        <span class="ap-label">一键预设：</span>
                        <button
                            v-for="p in aiPresets"
                            :key="p.id"
                            type="button"
                            class="ap-btn"
                            @click="applyAIPreset(p)"
                        >
                            {{ p.name }}
                        </button>
                    </div>

                    <div class="form-field">
                        <label>API Base URL (OpenAI 兼容)</label>
                        <input
                            v-model="aiConfig.baseUrl"
                            type="text"
                            placeholder="https://api.deepseek.com/v1"
                        />
                    </div>
                    <div class="form-field">
                        <label>API Key (本地 Ollama 可留空)</label>
                        <div class="key-input-wrap">
                            <input
                                v-model="aiConfig.apiKey"
                                :type="showApiKeyText ? 'text' : 'password'"
                                placeholder="sk-..."
                            />
                            <button
                                type="button"
                                class="key-toggle-btn"
                                @click="showApiKeyText = !showApiKeyText"
                            >
                                {{ showApiKeyText ? "隐藏" : "显示" }}
                            </button>
                        </div>
                    </div>
                    <div class="form-field">
                        <label>模型名称 (Model)</label>
                        <input
                            v-model="aiConfig.model"
                            type="text"
                            placeholder="deepseek-chat / qwen2.5"
                        />
                    </div>
                    <p class="ai-privacy-note">
                        🔒 所有 API Key 与配置仅保存在当前浏览器 localStorage，绝不会上传至任何服务器。
                    </p>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn-secondary" @click="showAISettingsModal = false">取消</button>
                    <button type="button" class="btn-primary" @click="saveAISettings">保存设置</button>
                </div>
            </div>
        </div>

        <!-- 弹窗 3：+ 新增支点 / 分类 -->
        <div v-if="showAnchorModal" class="modal-backdrop" @click.self="showAnchorModal = false">
            <div class="modal-card">
                <div class="modal-header">
                    <h3>新增支点 / 资产分类</h3>
                    <button type="button" class="modal-close" @click="showAnchorModal = false">×</button>
                </div>
                <div class="modal-body">
                    <div class="form-row-2">
                        <div class="form-field">
                            <label>归属资产大类 *</label>
                            <select v-model="newAnchorDomainId">
                                <option v-for="d in tree.domains" :key="d.domain_id" :value="d.domain_id">
                                    {{ d.domain_name }}
                                </option>
                                <option value="__NEW_DOMAIN__">+ 新建资产大类...</option>
                            </select>
                        </div>
                        <div v-if="newAnchorDomainId === '__NEW_DOMAIN__'" class="form-field">
                            <label>新资产大类名称 *</label>
                            <input v-model="newDomainName" type="text" placeholder="例如：09. 飞行器与空天载具" />
                        </div>
                    </div>

                    <div class="form-row-2">
                        <div class="form-field">
                            <label>新支点名称 *</label>
                            <input v-model="newAnchorLabel" type="text" placeholder="例如：蒸汽朋克飞艇" />
                        </div>
                        <div class="form-field">
                            <label>支点基础英文词 *</label>
                            <input v-model="newAnchorEn" type="text" placeholder="例如：steampunk airship, brass and wood" />
                        </div>
                    </div>

                    <div class="form-field">
                        <label>预设默认维度（可多选）</label>
                        <div class="preset-dims-checks">
                            <label v-for="pd in presetDimTemplates" :key="pd.dim_id" class="dim-check-pill">
                                <input type="checkbox" v-model="newAnchorDimIds" :value="pd.dim_id" />
                                <span>{{ pd.dim_name }}</span>
                            </label>
                        </div>
                    </div>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn-secondary" @click="showAnchorModal = false">取消</button>
                    <button
                        type="button"
                        class="btn-primary"
                        :disabled="!newAnchorLabel.trim() || !newAnchorEn.trim() || (newAnchorDomainId === '__NEW_DOMAIN__' && !newDomainName.trim())"
                        @click="saveAnchorModal"
                    >
                        创建支点并切换
                    </button>
                </div>
            </div>
        </div>
        <!-- 弹窗 4：同词义/重复英文词条轻量确认 -->
        <div v-if="showDuplicateModal" class="modal-backdrop" @click.self="cancelDuplicateAdd">
            <div class="modal-card modal-card-sm">
                <div class="modal-header">
                    <h3>检测到重复英文词条</h3>
                    <button type="button" class="modal-close" @click="cancelDuplicateAdd">×</button>
                </div>
                <div class="modal-body" v-if="pendingDuplicateEntry">
                    <p class="dup-msg">
                        词库中 <b>[{{ pendingDuplicateEntry.duplicateInfo.location }}]</b> 已存在相同英文词条：
                    </p>
                    <div class="dup-preview">
                        <div>中文：{{ pendingDuplicateEntry.duplicateInfo.label }}</div>
                        <div>英文：<code>{{ pendingDuplicateEntry.duplicateInfo.en }}</code></div>
                    </div>
                    <p class="template-summary">是否仍要添加新词条到当前维度？</p>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn-secondary" @click="cancelDuplicateAdd">取消</button>
                    <button type="button" class="btn-primary" @click="confirmDuplicateAdd">仍然添加</button>
                </div>
            </div>
        </div>

        <!-- 弹窗：居中毛玻璃配方模板库 (Command Palette 风格) -->
        <div
            v-if="showRecipeModal"
            class="modal-backdrop recipe-palette-backdrop"
            @click.self="showRecipeModal = false"
        >
            <div class="modal-card recipe-palette-card">
                <div class="rp-search-header">
                    <Icon icon="radix-icons:magnifying-glass" class="rp-search-icon" />
                    <input
                        ref="recipeSearchInput"
                        v-model="recipeSearchQuery"
                        type="text"
                        class="rp-search-input"
                        placeholder="搜索官方管线预设或我保存的模板（支持名称/关键词筛选）..."
                    />
                    <span class="rp-esc-hint">Esc</span>
                    <button type="button" class="modal-close" @click="showRecipeModal = false">×</button>
                </div>

                <div class="rp-body">
                    <!-- 分区 1：⚡ 官方精选管线预设 -->
                    <div class="rp-section">
                        <div class="rp-sec-head">
                            <span class="rp-sec-title">⚡ 官方精选管线预设</span>
                            <span class="rp-sec-count">{{ officialRecipes.length }}</span>
                        </div>
                        <div v-if="officialRecipes.length > 0" class="rp-grid">
                            <div
                                v-for="rec in officialRecipes"
                                :key="rec.id"
                                class="rp-card"
                                :class="{ active: selectedRecipeId === rec.id }"
                                @click="selectRecipeItem(rec)"
                            >
                                <div class="rp-card-top">
                                    <span class="rp-card-title">{{ rec.label }}</span>
                                    <span class="rp-model-badge" :class="getRecipeModelTag(rec).toLowerCase()">
                                        {{ getRecipeModelTag(rec) }}
                                    </span>
                                </div>
                                <div class="rp-chips">
                                    <span
                                        v-for="(chip, cIdx) in getRecipePreviewChips(rec)"
                                        :key="cIdx"
                                        class="rp-chip"
                                    >
                                        {{ chip }}
                                    </span>
                                </div>
                            </div>
                        </div>
                        <div v-else class="rp-empty">未找到匹配的官方管线预设</div>
                    </div>

                    <!-- 分区 2：★ 我保存的模板 -->
                    <div class="rp-section">
                        <div class="rp-sec-head">
                            <span class="rp-sec-title">★ 我保存的模板</span>
                            <span class="rp-sec-count">{{ customRecipesList.length }}</span>
                        </div>
                        <div v-if="customRecipesList.length > 0" class="rp-grid">
                            <div
                                v-for="rec in customRecipesList"
                                :key="rec.id"
                                class="rp-card custom"
                                :class="{ active: selectedRecipeId === rec.id }"
                                @click="selectRecipeItem(rec)"
                            >
                                <div class="rp-card-top">
                                    <span class="rp-card-title">{{ rec.label }}</span>
                                    <div class="rp-card-right">
                                        <span class="rp-model-badge" :class="getRecipeModelTag(rec).toLowerCase()">
                                            {{ getRecipeModelTag(rec) }}
                                        </span>
                                        <button
                                            type="button"
                                            class="rp-del-btn"
                                            title="删除此模板"
                                            @click.stop="deleteRecipe(rec)"
                                        >
                                            <Icon icon="radix-icons:trash" />
                                        </button>
                                    </div>
                                </div>
                                <div class="rp-chips">
                                    <span
                                        v-for="(chip, cIdx) in getRecipePreviewChips(rec)"
                                        :key="cIdx"
                                        class="rp-chip"
                                    >
                                        {{ chip }}
                                    </span>
                                </div>
                            </div>
                        </div>
                        <div v-else class="rp-empty">
                            {{ recipeSearchQuery.trim() ? "未找到匹配的自定义模板" : "暂无自定义模板，可在右侧输出检视台点击【★ 存模板】保存当前组合" }}
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- 弹窗 5：管理员 Supabase Auth 邮箱密码验证 -->
        <div v-if="showAdminLoginModal" class="modal-backdrop" @click.self="showAdminLoginModal = false">
            <div class="modal-card modal-card-sm">
                <div class="modal-header">
                    <h3>🛡️ 管理员账号登录</h3>
                    <button type="button" class="modal-close" @click="showAdminLoginModal = false">×</button>
                </div>
                <div class="modal-body">
                    <div class="form-field">
                        <label>管理员邮箱 (Email) *</label>
                        <input
                            v-model="adminEmailInput"
                            type="email"
                            placeholder="admin@example.com"
                            @keydown.enter.prevent="submitAdminLogin"
                        />
                    </div>
                    <div class="form-field">
                        <label>登录密码 (Password) *</label>
                        <input
                            v-model="adminPasswordInput"
                            type="password"
                            placeholder="请输入 Supabase 管理员密码"
                            @keydown.enter.prevent="submitAdminLogin"
                        />
                    </div>
                    <p v-if="adminLoginError" class="admin-err">{{ adminLoginError }}</p>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn-secondary" @click="showAdminLoginModal = false">取消</button>
                    <button type="button" class="btn-primary" :disabled="isAdminLoggingIn" @click="submitAdminLogin">
                        {{ isAdminLoggingIn ? "验证中..." : "登录管理模式" }}
                    </button>
                </div>
            </div>
        </div>

        <!-- 弹窗 6：社区待审池总览抽屉 (管理员) -->
        <div v-if="showAdminDrawer" class="modal-backdrop" @click.self="showAdminDrawer = false">
            <div class="modal-card">
                <div class="modal-header">
                    <h3>📋 社区待审池总览 ({{ allPendingTags.length }} 条待审)</h3>
                    <button type="button" class="modal-close" @click="showAdminDrawer = false">×</button>
                </div>
                <div class="modal-body admin-drawer-body">
                    <div v-if="!cloudOnline" class="hd-empty">当前为纯本地模式，配置 Supabase 环境变量后可查看云端待审池。</div>
                    <div v-else-if="allPendingTags.length === 0" class="hd-empty">暂无待审核的社区词条 🎉</div>
                    <div v-else class="admin-pending-list">
                        <div v-for="pt in allPendingTags" :key="pt.id" class="admin-pending-row">
                            <div class="apr-info">
                                <div class="apr-top">
                                    <b>{{ pt.label }}</b>
                                    <span class="apr-meta">{{ pt.anchor_id }} / {{ pt.dim_id }}</span>
                                    <span class="apr-votes">☆ {{ pt.votes }}/20</span>
                                    <span class="apr-author">@{{ pt.author_name }}</span>
                                </div>
                                <div class="apr-en">{{ pt.en }}</div>
                            </div>
                            <div class="apr-actions">
                                <button type="button" class="adm-btn ok" @click="doAdminApprove(pt)">✓ 破格录用</button>
                                <button type="button" class="adm-btn edit" @click="openAdminEditModal(pt)">✎ 编辑录用</button>
                                <button type="button" class="adm-btn rej" @click="doAdminReject(pt)">✕ 拒绝</button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- 弹窗 7：管理员编辑后录用 -->
        <div v-if="showAdminEditModal" class="modal-backdrop" @click.self="showAdminEditModal = false">
            <div class="modal-card modal-card-sm">
                <div class="modal-header">
                    <h3>✎ 编辑并录用为正式词条</h3>
                    <button type="button" class="modal-close" @click="showAdminEditModal = false">×</button>
                </div>
                <div class="modal-body">
                    <div class="form-field">
                        <label>中文名称 *</label>
                        <input v-model="adminEditLabel" type="text" />
                    </div>
                    <div class="form-field">
                        <label>英文 Prompt *</label>
                        <textarea v-model="adminEditEn" rows="2"></textarea>
                    </div>
                    <div class="form-field">
                        <label>负向词 (可选)</label>
                        <input v-model="adminEditNegative" type="text" />
                    </div>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn-secondary" @click="showAdminEditModal = false">取消</button>
                    <button type="button" class="btn-primary" @click="submitAdminEditApprove">保存并录用</button>
                </div>
            </div>
        </div>
        </div>

        <!-- 底部 28px 状态微条 -->
        <footer class="bottom-status-bar">
            <div class="bsb-left">
                <span>支点: <b>{{ totalAnchorCount }}</b></span>
                <span class="bsb-sep">·</span>
                <span>词条: <b>{{ totalOptionCount }}</b></span>
            </div>
            <div class="bsb-center">
                快捷键：<code>/</code> 或 <code>Ctrl+K</code> 快速搜索 · <code>Esc</code> 关闭弹窗
            </div>
            <div class="bsb-right">
                <a href="https://github.com/VinLux233/Prompt_assistant" target="_blank">MIT Open Source · GitHub</a>
            </div>
        </footer>
    </div>
</template>

<script lang="ts">
import Vue from "vue"
import { useClipboard } from "@vueuse/core"
import cascadeTreeStatic from "../../data/cascade_tree.json"
import {
    compilePrompt,
    compileNegative,
    deriveSmartNegatives,
    NEGATIVE_PRESETS,
    rollWildcardPreview,
    TRACK2_GLOBAL_PRIORITY,
} from "../../utils/promptCompiler.js"
import { loadAuthenticOpsDict } from "../../utils/opsDictLoader.js"
import { translateCascadePhrase, getDefaultTranslateServer } from "../../services/translateService.js"
import {
    loadUsageStats,
    recordTagUsage,
    sortOptionsByUsage,
    loadPromptHistory,
    pushHistorySnapshot,
    clearPromptHistory,
} from "../../utils/usageAndHistory.js"
import { findDuplicateOption, detectSoftConflicts } from "../../utils/conflictDetector.js"
import {
    cancelRefineSession,
    clearAssetWorkshopSession,
    commitRefineBackToDirector,
    getActiveRefineSession,
    getAssetWorkshopSession,
    sendPromptToConceptStudio,
    subscribeAssetWorkshopSession,
    subscribeRefineSession,
    type AssetWorkshopSession,
    type RefineSession,
} from "../../director/promptBridge"
import {
    isCloudEnabled,
    getSavedAuthorName,
    signInAdmin,
    signOutAdmin,
    onAdminAuthChange,
    fetchCommunityContext,
    pickWeightedRandomPending,
    submitCommunityTag,
    toggleCommunityVote,
    fetchAllPendingTags,
    adminApproveTag,
    adminRejectTag,
} from "../../services/communityService.js"
import {
    loadPatches,
    savePatches,
    resetPatches,
    buildMergedTree,
    cleanTreeForExport,
} from "../../utils/treeStorage.js"
import {
    AI_PRESETS,
    loadAIConfig,
    saveAIConfig,
    isAIConfigured,
    composeChineseDescription,
    compileNLToComfyUI,
} from "../../services/nlEngineService.js"

const ONBOARDING_KEY = "prompt_assistant_onboarded_v1"
const { copy } = useClipboard({ legacy: true })

function hexToRgb(hex: string): [number, number, number] {
    const clean = (hex || "#6366F1").replace("#", "")
    const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean
    const num = parseInt(full, 16)
    if (Number.isNaN(num)) return [99, 102, 241]
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

export interface INegativeCapsule {
    id: string
    label: string
    en: string
    weight: number
    disabled: boolean
    source?: "preset" | "custom" | "blacklist"
}

export interface ICascadeCapsule {
    id: string
    anchorId?: string
    dimId: string
    colorType: string
    label: string
    en: string
    weight: number
    disabled: boolean
    isWildcard?: boolean
    negative?: string | string[]
    tags?: string[]
    recommends?: string[]
    excludes?: string[]
}

export default Vue.extend({
    name: "CascadeAssistant",
    data() {
        const patches = loadPatches()
        const treeData = buildMergedTree(cascadeTreeStatic, patches) as any
        const opsCategories = loadAuthenticOpsDict(patches)
        const initialExpanded: Record<string, boolean> = {}
        for (const d of treeData.domains || []) {
            initialExpanded[d.domain_id] = false
        }
        const initialOpsSubs: Record<string, boolean> = {}
        for (const cat of opsCategories) {
            for (const sub of cat.subGroups || []) {
                initialOpsSubs[sub.id] = false
            }
        }
        return {
            patches,
            tree: treeData,
            opsCategories,
            expandedDomains: initialExpanded,
            expandedOpsSubs: initialOpsSubs,
            landingDomainId: "" as string,
            selectedDomainId: "" as string,
            selectedAnchorId: "" as string,
            selectedRecipeId: "" as string,
            compactMidTab: "anchor" as "anchor" | "global",
            activeGlobalTabId: (opsCategories[0] && opsCategories[0].id) || "asset_spec_tab",
            capsules: [] as ICascadeCapsule[],
            chineseDescription: "" as string,
            negativeChineseDescription: "" as string,
            showBackendEnPreview: false as boolean,
            nlEngineUsed: "local" as "local" | "ai",
            isComposingChinese: false,
            isCompilingNL: false,
            manualCompiledOutput: null as string | null,
            aiConfig: loadAIConfig(),
            showAISettingsModal: false,
            showApiKeyText: false,
            aiPresets: AI_PRESETS,
            outputMode: "sdxl" as "sdxl" | "flux",
            translateServer: getDefaultTranslateServer() as string,
            isInlineAdding: false,
            inlineInputText: "" as string,
            isTranslating: false,
            searchQuery: "" as string,
            dragIndex: null as number | null,
            justCopied: false,
            directorRefineSession: getActiveRefineSession() as RefineSession | null,
            assetWorkshopSession: getAssetWorkshopSession() as AssetWorkshopSession | null,
            unsubDirectorRefine: null as (() => void) | null,
            copyTimer: null as any,
            negativeExpanded: false,
            autoNegativeEnabled: true,
            negativePresets: NEGATIVE_PRESETS,
            negativeCapsules: [] as INegativeCapsule[],
            isNegInlineAdding: false,
            negInlineText: "" as string,
            isNegTranslating: false,
            justCopiedNeg: false,
            copyNegTimer: null as any,
            showLibMenu: false,
            // CRUD 弹窗
            showEntryModal: false,
            editingOptionId: null as string | null,
            modalDomainId: "" as string,
            modalAnchorId: "" as string,
            modalDimId: "" as string,
            batchMode: false,
            entryLabel: "" as string,
            entryEn: "" as string,
            entryNegative: "" as string,
            batchText: "" as string,
            // 配方命令面板
            showRecipeModal: false,
            recipeSearchQuery: "" as string,
            // 维度内随手造词
            inlineDimKey: "" as string,
            dimInlineText: "" as string,
            isDimTranslating: false,
            // 新增支点/分类弹窗
            showAnchorModal: false,
            newAnchorDomainId: "" as string,
            newDomainName: "" as string,
            newAnchorLabel: "" as string,
            newAnchorEn: "" as string,
            newAnchorDimIds: ["sub_type", "outfit_material", "scene_env"] as string[],
            presetDimTemplates: [
                { dim_id: "sub_type", dim_name: "类型与特征" },
                { dim_id: "mech_structure", dim_name: "结构与细节" },
                { dim_id: "outfit_material", dim_name: "材质与工艺" },
                { dim_id: "surface_wear", dim_name: "表面磨损度" },
                { dim_id: "pose_action", dim_name: "姿态与动态" },
                { dim_id: "scene_env", dim_name: "环境与场景" },
            ],
            // 词频、折叠与历史快照
            usageStats: loadUsageStats(),
            expandedCards: {} as Record<string, boolean>,
            promptHistory: loadPromptHistory(),
            showHistoryDrawer: false,
            wildcardRollSeed: 0,
            // 重复词条检测确认弹窗
            showDuplicateModal: false,
            pendingDuplicateEntry: null as any,
            // 云端社区共创状态
            cloudOnline: isCloudEnabled(),
            shareToCommunity: true,
            authorName: getSavedAuthorName(),
            communityTags: [] as any[],
            votedTagIds: new Set<string>(),
            communityRollSeed: 0,
            // 管理员审核模式 (Supabase Auth)
            isAdminMode: false,
            adminUserEmail: "",
            unsubAdminAuth: null as any,
            showAdminLoginModal: false,
            adminEmailInput: "",
            adminPasswordInput: "",
            adminLoginError: "",
            isAdminLoggingIn: false,
            showAdminDrawer: false,
            allPendingTags: [] as any[],
            showAdminEditModal: false,
            adminEditingTag: null as any,
            adminEditLabel: "",
            adminEditEn: "",
            adminEditNegative: "",
            // Toast 与新手引导
            toastMessage: "",
            toastType: "success" as "success" | "info",
            toastTimer: null as any,
            showOnboarding: false,
            onboardingStep: 1,
            // 词库统计与模板弹窗
            showTemplateModal: false,
            templateName: "" as string,
        }
    },
    computed: {
        selectedDomain(): any {
            return (this.tree.domains || []).find((d: any) => d.domain_id === this.selectedDomainId) || null
        },
        activeLandingDomain(): any {
            if (!this.landingDomainId) return null
            return (this.tree.domains || []).find((d: any) => d.domain_id === this.landingDomainId) || null
        },
        selectedDomainName(): string {
            return this.selectedDomain ? this.selectedDomain.domain_name : ""
        },
        selectedAnchor(): any {
            for (const domain of this.tree.domains || []) {
                const found = (domain.anchors || []).find((a: any) => a.id === this.selectedAnchorId)
                if (found) return found
            }
            return null
        },
        activeCapsules(): ICascadeCapsule[] {
            return this.capsules.filter((c) => !c.disabled)
        },
        activeOptionIds(): Set<string> {
            return new Set(this.activeCapsules.map((c) => c.id))
        },
        activeTags(): Set<string> {
            const tags = new Set<string>()
            for (const cap of this.activeCapsules) {
                if (Array.isArray(cap.tags)) {
                    cap.tags.forEach((t) => tags.add(t))
                }
            }
            return tags
        },
        excludedIds(): Set<string> {
            const set = new Set<string>()
            for (const cap of this.activeCapsules) {
                if (Array.isArray(cap.excludes)) {
                    cap.excludes.forEach((id) => set.add(id))
                }
            }
            return set
        },
        recommendedIds(): Set<string> {
            const set = new Set<string>()
            for (const cap of this.activeCapsules) {
                if (Array.isArray(cap.recommends)) {
                    cap.recommends.forEach((id) => set.add(id))
                }
            }
            return set
        },
        anchorsMap(): Record<string, any> {
            const map: Record<string, any> = {}
            for (const d of this.tree.domains || []) {
                for (const a of d.anchors || []) {
                    map[a.id] = a
                }
            }
            return map
        },
        aiActive(): boolean {
            return isAIConfigured(this.aiConfig)
        },
        compiledOutput(): string {
            return compilePrompt(this.outputMode, this.selectedAnchor, this.capsules, this.anchorsMap)
        },
        displayOutput(): string {
            return this.manualCompiledOutput !== null ? this.manualCompiledOutput : this.compiledOutput
        },
        hasWildcardSyntax(): boolean {
            return /\{[^{}]+\|[^{}]+\}/.test(this.displayOutput)
        },
        wildcardPreviewText(): string {
            // 依赖 wildcardRollSeed 触发抽卡刷新
            void this.wildcardRollSeed
            if (!this.hasWildcardSyntax) return ""
            return rollWildcardPreview(this.displayOutput)
        },
        softConflicts(): Record<string, string[]> {
            return detectSoftConflicts(this.capsules)
        },
        compiledNegative(): string {
            return compileNegative(this.capsules, this.negativeCapsules, {
                autoDerive: this.autoNegativeEnabled,
            })
        },
        autoDerivedSummaryChips(): Array<{ reason: string; tokens: string[] }> {
            if (!this.autoNegativeEnabled) return []
            const derived = deriveSmartNegatives(this.capsules)
            const byReason: Record<string, string[]> = {}
            for (const item of derived) {
                if (!byReason[item.reason]) byReason[item.reason] = []
                byReason[item.reason].push(item.token)
            }
            return Object.entries(byReason).map(([reason, tokens]) => ({ reason, tokens }))
        },
        negativeTokenCount(): number {
            if (!this.compiledNegative) return 0
            return this.compiledNegative.split(",").filter((s) => s.trim()).length
        },
        officialRecipes(): any[] {
            const customIds = new Set((this.patches.customRecipes || []).map((r: any) => r.id))
            const list = (this.tree.quickRecipes || []).filter((r: any) => !customIds.has(r.id))
            return this.filterRecipesByQuery(list)
        },
        customRecipesList(): any[] {
            const customIds = new Set((this.patches.customRecipes || []).map((r: any) => r.id))
            const list = (this.tree.quickRecipes || []).filter((r: any) => customIds.has(r.id))
            return this.filterRecipesByQuery(list)
        },
        currentRecipeLabel(): string {
            if (!this.selectedRecipeId) return ""
            const found = (this.tree.quickRecipes || []).find((r: any) => r.id === this.selectedRecipeId)
            return found ? found.label : ""
        },
        hasLocalPatches(): boolean {
            const p = this.patches
            return !!(
                p.importedTree ||
                (p.addedDomains && p.addedDomains.length > 0) ||
                (p.addedAnchors && p.addedAnchors.length > 0) ||
                (p.addedOptions && p.addedOptions.length > 0) ||
                (p.addedOpsOptions && p.addedOpsOptions.length > 0) ||
                (p.editedOptions && Object.keys(p.editedOptions).length > 0) ||
                (p.deletedOptionIds && p.deletedOptionIds.length > 0) ||
                (p.customRecipes && p.customRecipes.length > 0) ||
                (p.deletedRecipeIds && p.deletedRecipeIds.length > 0)
            )
        },
        visibleDimensions(): any[] {
            if (!this.selectedAnchor) return []
            const dims = this.selectedAnchor.dimensions || []
            if (!this.searchQuery.trim()) return dims
            return dims.filter((dim: any) => this.getFilteredSortedOptions(dim).length > 0)
        },
        track1MatchedCount(): number {
            return this.visibleDimensions.reduce(
                (acc: number, dim: any) => acc + this.getFilteredSortedOptions(dim).length,
                0
            )
        },
        visibleOpsCategories(): any[] {
            const q = this.searchQuery.trim()
            if (q) {
                return this.opsCategories.filter((cat: any) => this.getVisibleOpsSubGroups(cat).length > 0)
            }
            const active = this.opsCategories.find((c: any) => c.id === this.activeGlobalTabId)
            return active ? [active] : []
        },
        filteredPbrMaterials(): any[] {
            const list = this.tree.pbrMaterials || []
            const q = this.searchQuery.trim().toLowerCase()
            if (!q) return list
            return list.filter(
                (m: any) =>
                    (m.label && m.label.toLowerCase().includes(q)) ||
                    (m.en && m.en.toLowerCase().includes(q))
            )
        },
        showPbrCard(): boolean {
            if (this.searchQuery.trim()) {
                return this.filteredPbrMaterials.length > 0
            }
            return this.activeGlobalTabId === "pbr_material_tab"
        },
        filteredAssetPresets(): any[] {
            const list = this.tree.globalAssetPresets || []
            const q = this.searchQuery.trim().toLowerCase()
            if (!q) return list
            return list.filter(
                (p: any) =>
                    (p.label && p.label.toLowerCase().includes(q)) ||
                    (p.en && p.en.toLowerCase().includes(q))
            )
        },
        showAssetSpecCard(): boolean {
            if (this.searchQuery.trim()) {
                return this.filteredAssetPresets.length > 0
            }
            return this.activeGlobalTabId === "asset_spec_tab"
        },
        track2MatchedCount(): number {
            const opsCount = this.opsCategories.reduce((acc: number, cat: any) => {
                return (
                    acc +
                    cat.subGroups.reduce((sAcc: number, sub: any) => sAcc + this.getFilteredOpsOptions(sub).length, 0)
                )
            }, 0)
            return opsCount + this.filteredPbrMaterials.length + this.filteredAssetPresets.length
        },
        selectedGlobalCount(): number {
            const track2Set = new Set(TRACK2_GLOBAL_PRIORITY)
            return this.capsules.filter((c) => !c.disabled && track2Set.has(c.dimId)).length
        },
        totalAnchorCount(): number {
            return (this.tree.domains || []).reduce((acc: number, d: any) => acc + (d.anchors ? d.anchors.length : 0), 0)
        },
        totalOptionCount(): number {
            let count = 0
            for (const d of this.tree.domains || []) {
                for (const a of d.anchors || []) {
                    for (const dim of a.dimensions || []) {
                        count += (dim.options || []).length
                    }
                }
            }
            for (const cat of this.opsCategories || []) {
                count += cat.totalCount || 0
            }
            count += (this.tree.pbrMaterials || []).length
            count += (this.tree.globalAssetPresets || []).length
            return count
        },
        modalAnchors(): any[] {
            if (this.modalDomainId === "__GLOBAL__") return []
            const dom = (this.tree.domains || []).find((d: any) => d.domain_id === this.modalDomainId)
            return dom ? dom.anchors || [] : []
        },
        modalDimensions(): any[] {
            if (this.modalDomainId === "__GLOBAL__") {
                return this.tree.globalDimensions || []
            }
            const anc = this.modalAnchors.find((a: any) => a.id === this.modalAnchorId)
            return anc ? anc.dimensions || [] : []
        },
    },
    watch: {
        capsules: {
            deep: true,
            handler() {
                this.manualCompiledOutput = null
            },
        },
        outputMode(val: "sdxl" | "flux") {
            this.autoNegativeEnabled = val === "sdxl"
            if (this.manualCompiledOutput !== null && this.chineseDescription.trim()) {
                this.triggerCompileNL()
            }
        },
    },
    created() {
        const isFirstVisit = !localStorage.getItem(ONBOARDING_KEY) && this.promptHistory.length === 0
        if (isFirstVisit) {
            this.showOnboarding = true
        }
    },
    mounted() {
        window.addEventListener("open-admin-login", this.openAdminLogin)
        window.addEventListener("open-onboarding-guide", this.reopenOnboarding)
        window.addEventListener("keydown", this.onGlobalKeydown)
        this.unsubDirectorRefine = subscribeRefineSession((session) => {
            this.directorRefineSession = session
            if (session && session.promptText && !this.chineseDescription) {
                this.chineseDescription = session.promptText
            }
        })
        this.unsubAssetWorkshop = subscribeAssetWorkshopSession((session) => {
            this.assetWorkshopSession = session
            if (session && session.promptZh && !this.chineseDescription) {
                this.chineseDescription = session.promptZh
            }
        })
        this.unsubAdminAuth = onAdminAuthChange(async (user: any) => {
            if (user) {
                this.isAdminMode = true
                this.adminUserEmail = user.email || ""
                this.allPendingTags = await fetchAllPendingTags()
            } else {
                this.isAdminMode = false
                this.adminUserEmail = ""
                this.showAdminDrawer = false
            }
        })
        if (window.location.search.includes("admin=1")) {
            this.openAdminLogin()
        }
    },
    beforeDestroy() {
        window.removeEventListener("open-admin-login", this.openAdminLogin)
        window.removeEventListener("open-onboarding-guide", this.reopenOnboarding)
        window.removeEventListener("keydown", this.onGlobalKeydown)
        if (typeof this.unsubAdminAuth === "function") {
            this.unsubAdminAuth()
        }
        if (typeof this.unsubDirectorRefine === "function") {
            this.unsubDirectorRefine()
        }
        if (typeof this.unsubAssetWorkshop === "function") {
            this.unsubAssetWorkshop()
        }
    },
    methods: {
        showToast(msg: string, type: "success" | "info" = "success") {
            this.toastMessage = msg
            this.toastType = type
            clearTimeout(this.toastTimer)
            this.toastTimer = setTimeout(() => {
                this.toastMessage = ""
            }, 2400)
        },
        initColdStartSample() {
            const humDom = (this.tree.domains || []).find((d: any) => d.domain_id === "dom_characters")
            const femAnc = humDom && (humDom.anchors || []).find((a: any) => a.id === "anc_female_adult")
            if (humDom && femAnc) {
                this.selectAnchor(femAnc, humDom)
                const outfitDim = (femAnc.dimensions || []).find((d: any) => d.dim_id === "outfit_material")
                const scifiOpt = outfitDim && (outfitDim.options || []).find((o: any) => o.id === "out_f_scifi")
                if (scifiOpt) {
                    this.toggleOption("outfit_material", "outfit_material", scifiOpt)
                }
            }
            const dofOpt = this.findOpsOptionById("ops_dict_depth of field")
            if (dofOpt) this.toggleOption("ops_effect", "ops_effect", dofOpt)
            const cineOpt = this.findOpsOptionById("ops_dict_cinematic lighting")
            if (cineOpt) this.toggleOption("ops_effect", "ops_effect", cineOpt)
            if (this.negativePresets && this.negativePresets[0]) {
                this.toggleNegativePreset(this.negativePresets[0])
            }
        },
        findOpsOptionById(optId: string) {
            for (const cat of this.opsCategories || []) {
                for (const sub of cat.subGroups || []) {
                    const found = (sub.options || []).find((o: any) => o.id === optId)
                    if (found) return found
                }
            }
            return null
        },
        dismissOnboarding() {
            this.showOnboarding = false
            localStorage.setItem(ONBOARDING_KEY, "1")
        },
        reopenOnboarding() {
            this.onboardingStep = 1
            this.showOnboarding = true
        },
        onGlobalKeydown(e: KeyboardEvent) {
            const target = e.target as HTMLElement | null
            const isTyping =
                target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")

            if ((e.key === "/" && !isTyping) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
                e.preventDefault()
                const input = this.$refs.searchInput as HTMLInputElement | undefined
                if (input) {
                    input.focus()
                    input.select()
                }
                return
            }

            if (e.key === "Escape") {
                this.showOnboarding = false
                this.showEntryModal = false
                this.showTemplateModal = false
                this.showAnchorModal = false
                this.showDuplicateModal = false
                this.showAdminLoginModal = false
                this.showAdminDrawer = false
                this.showAdminEditModal = false
                this.showHistoryDrawer = false
                this.showRecipeModal = false
                this.showAISettingsModal = false
                this.showLibMenu = false
                this.cancelInlineInput()
                this.cancelNegInlineInput()
                this.cancelDimInlineAdd()
            }
        },
        getColor(colorType: string): string {
            return (this.tree.categoryColors && this.tree.categoryColors[colorType]) || "#6366F1"
        },
        glassCapsuleStyle(colorType: string) {
            const hex = this.getColor(colorType)
            const [r, g, b] = hexToRgb(hex)
            // 15% 透明度彩色背景 + 30% 透明度同色边框 + 柔和提亮文字
            const lr = Math.min(255, Math.round(r + (255 - r) * 0.55))
            const lg = Math.min(255, Math.round(g + (255 - g) * 0.55))
            const lb = Math.min(255, Math.round(b + (255 - b) * 0.55))
            return {
                backgroundColor: `rgba(${r}, ${g}, ${b}, 0.15)`,
                borderColor: `rgba(${r}, ${g}, ${b}, 0.32)`,
                color: `rgb(${lr}, ${lg}, ${lb})`,
            }
        },
        formatOptionTooltip(opt: any): string {
            const lines = []
            if (opt._disabledReason) lines.push(`[不可选] ${opt._disabledReason}`)
            if (opt.en) lines.push(opt.en)
            if (opt.negative) {
                const neg = Array.isArray(opt.negative) ? opt.negative.join(", ") : opt.negative
                lines.push(`Negative: ${neg}`)
            }
            if (opt.author_name) {
                lines.push(`贡献者：@${opt.author_name}`)
            }
            return lines.join("\n")
        },
        isDomainExpanded(domainId: string): boolean {
            return !!this.expandedDomains[domainId]
        },
        toggleDomain(domainId: string) {
            this.$set(this.expandedDomains, domainId, !this.expandedDomains[domainId])
        },
        formatWeight(w: number): string {
            return (Math.round(w * 10) / 10).toFixed(1)
        },
        isAnchorInQueue(anchorId: string): boolean {
            return this.capsules.some((c) => c.dimId === "anchor" && c.id === anchorId && !c.disabled)
        },
        selectAnchor(anchor: any, domain?: any) {
            if (domain) {
                this.selectedDomainId = domain.domain_id
                this.$set(this.expandedDomains, domain.domain_id, true)
            }
            this.selectedAnchorId = anchor.id

            // 7.0 多主体并发叠加：严禁清空已有胶囊，若队列中尚未包含该支点则追加
            const alreadyHas = this.capsules.some((c) => c.dimId === "anchor" && c.id === anchor.id)
            if (!alreadyHas) {
                const newAnchorCap: ICascadeCapsule = {
                    id: anchor.id,
                    anchorId: anchor.id,
                    dimId: "anchor",
                    colorType: "anchor",
                    label: anchor.label,
                    en: anchor.en,
                    weight: 1,
                    disabled: false,
                }
                const track2Set = new Set(TRACK2_GLOBAL_PRIORITY)
                const insertIdx = this.capsules.findIndex((c) => track2Set.has(c.dimId) || c.dimId === "custom")
                if (insertIdx !== -1) {
                    this.capsules.splice(insertIdx, 0, newAnchorCap)
                } else {
                    this.capsules.push(newAnchorCap)
                }
            }
            this.loadCommunityForAnchor(anchor.id)
        },
        async loadCommunityForAnchor(anchorId: string) {
            if (!isCloudEnabled()) {
                this.cloudOnline = false
                return
            }
            const res = await fetchCommunityContext(anchorId)
            this.cloudOnline = res.online
            this.communityTags = res.tags
            this.votedTagIds = res.votedIds
        },
        getCommunityOfficialForDim(anchorId: string, dimId: string) {
            return this.communityTags
                .filter((t) => t.status === "official" && t.anchor_id === anchorId && t.dim_id === dimId)
                .map((t) => ({
                    ...t,
                    _isCommunityOfficial: true,
                }))
        },
        getCommunityPendingForDim(anchorId: string, dimId: string) {
            void this.communityRollSeed
            const pending = this.communityTags.filter(
                (t) => t.status === "pending" && t.anchor_id === anchorId && t.dim_id === dimId
            )
            return pickWeightedRandomPending(pending, 3)
        },
        hasMorePendingForDim(anchorId: string, dimId: string): boolean {
            const pending = this.communityTags.filter(
                (t) => t.status === "pending" && t.anchor_id === anchorId && t.dim_id === dimId
            )
            return pending.length > 3
        },
        async onToggleCommunityVote(ctag: any) {
            const res = await toggleCommunityVote(ctag.id)
            if (!res) return
            if (res.voted) {
                this.votedTagIds.add(ctag.id)
            } else {
                this.votedTagIds.delete(ctag.id)
            }
            this.votedTagIds = new Set(this.votedTagIds)
            ctag.votes = res.votes
            if (res.promoted || res.votes >= 20) {
                ctag.status = "official"
            }
        },
        openAdminLogin() {
            if (this.isAdminMode) {
                this.openAdminDrawer()
                return
            }
            this.adminPasswordInput = ""
            this.adminLoginError = ""
            this.showAdminLoginModal = true
        },
        async submitAdminLogin() {
            if (!this.adminEmailInput.trim() || !this.adminPasswordInput) {
                this.adminLoginError = "请输入邮箱和密码"
                return
            }
            this.isAdminLoggingIn = true
            this.adminLoginError = ""
            try {
                const res = await signInAdmin(this.adminEmailInput, this.adminPasswordInput)
                if (!res.ok) {
                    this.adminLoginError = res.error || "登录失败"
                    return
                }
                this.isAdminMode = true
                this.adminUserEmail = res.user?.email || this.adminEmailInput.trim()
                this.showAdminLoginModal = false
                this.allPendingTags = await fetchAllPendingTags()
            } finally {
                this.isAdminLoggingIn = false
            }
        },
        async exitAdminMode() {
            await signOutAdmin()
            this.isAdminMode = false
            this.adminUserEmail = ""
            this.showAdminDrawer = false
        },
        async openAdminDrawer() {
            this.showAdminDrawer = true
            this.allPendingTags = await fetchAllPendingTags()
        },
        async doAdminApprove(tag: any) {
            const ok = await adminApproveTag(tag.id)
            if (ok) {
                tag.status = "official"
                this.allPendingTags = this.allPendingTags.filter((t) => t.id !== tag.id)
            }
        },
        openAdminEditModal(tag: any) {
            this.adminEditingTag = tag
            this.adminEditLabel = tag.label || ""
            this.adminEditEn = tag.en || ""
            this.adminEditNegative = tag.negative || ""
            this.showAdminEditModal = true
        },
        async submitAdminEditApprove() {
            if (!this.adminEditingTag) return
            const patch = {
                label: this.adminEditLabel.trim() || this.adminEditingTag.label,
                en: this.adminEditEn.trim() || this.adminEditingTag.en,
                negative: this.adminEditNegative.trim(),
            }
            const ok = await adminApproveTag(this.adminEditingTag.id, patch)
            if (ok) {
                Object.assign(this.adminEditingTag, patch, { status: "official" })
                this.allPendingTags = this.allPendingTags.filter((t) => t.id !== this.adminEditingTag.id)
                this.showAdminEditModal = false
                this.adminEditingTag = null
            }
        },
        async doAdminReject(tag: any) {
            const ok = await adminRejectTag(tag.id)
            if (ok) {
                this.communityTags = this.communityTags.filter((t) => t.id !== tag.id)
                this.allPendingTags = this.allPendingTags.filter((t) => t.id !== tag.id)
            }
        },
        toggleGlobalPreset(preset: any) {
            const idx = this.capsules.findIndex((c) => c.id === preset.id)
            if (idx !== -1) {
                this.capsules.splice(idx, 1)
            } else {
                this.capsules.push({
                    id: preset.id,
                    dimId: "asset_spec",
                    colorType: preset.colorType || "asset_spec",
                    label: preset.label,
                    en: preset.en,
                    weight: 1,
                    disabled: false,
                    negative: preset.negative,
                })
            }
        },
        openRecipePalette() {
            this.recipeSearchQuery = ""
            this.showRecipeModal = true
            this.$nextTick(() => {
                const el = this.$refs.recipeSearchInput as HTMLInputElement | undefined
                if (el) el.focus()
            })
        },
        filterRecipesByQuery(list: any[]): any[] {
            const q = (this.recipeSearchQuery || "").trim().toLowerCase()
            if (!q) return list
            return list.filter((rec: any) => {
                if ((rec.label || "").toLowerCase().includes(q)) return true
                const chips = this.getRecipePreviewChips(rec)
                return chips.some((c: string) => c.toLowerCase().includes(q))
            })
        },
        getRecipeModelTag(rec: any): string {
            if (rec.outputMode === "flux") return "Flux"
            if (rec.outputMode === "sdxl") return "SDXL"
            const txt = `${rec.id || ""} ${rec.label || ""}`.toLowerCase()
            if (txt.includes("flux")) return "Flux"
            return "SDXL"
        },
        getRecipePreviewChips(rec: any): string[] {
            const chips: string[] = []
            const anc = this.anchorsMap[rec.anchorId]
            if (anc && anc.label) chips.push(anc.label)
            const idSet = new Set([...(rec.optionIds || []), ...(rec.presetIds || [])])
            if (anc && anc.dimensions) {
                for (const dim of anc.dimensions) {
                    for (const opt of dim.options || []) {
                        if (idSet.has(opt.id) && chips.length < 6) {
                            chips.push(opt.label)
                        }
                    }
                }
            }
            for (const preset of this.tree.globalAssetPresets || []) {
                if (idSet.has(preset.id) && chips.length < 6) {
                    chips.push(preset.label)
                }
            }
            for (const mat of this.tree.pbrMaterials || []) {
                if (idSet.has(mat.id) && chips.length < 6) {
                    chips.push(mat.label)
                }
            }
            if (rec.chineseDescription && chips.length < 6) {
                const snippet = rec.chineseDescription.slice(0, 14) + (rec.chineseDescription.length > 14 ? "…" : "")
                chips.push(`💬 ${snippet}`)
            }
            return chips
        },
        selectRecipeItem(rec: any) {
            this.selectedRecipeId = rec.id
            this.showRecipeModal = false
            this.applyRecipe(rec)
            this.showToast(`⚡ 已加载配方「${rec.label}」`)
        },
        deleteRecipe(rec: any) {
            const cIdx = (this.patches.customRecipes || []).findIndex((r: any) => r.id === rec.id)
            if (cIdx !== -1) {
                this.patches.customRecipes.splice(cIdx, 1)
            } else {
                if (!Array.isArray(this.patches.deletedRecipeIds)) this.patches.deletedRecipeIds = []
                if (!this.patches.deletedRecipeIds.includes(rec.id)) {
                    this.patches.deletedRecipeIds.push(rec.id)
                }
            }
            if (this.selectedRecipeId === rec.id) {
                this.selectedRecipeId = ""
            }
            this.refreshTreeFromPatches()
        },
        applyRecipe(recipe: any) {
            let targetDomain: any = null
            let targetAnchor: any = null
            for (const d of this.tree.domains || []) {
                const found = (d.anchors || []).find((a: any) => a.id === recipe.anchorId)
                if (found) {
                    targetDomain = d
                    targetAnchor = found
                    break
                }
            }
            if (!targetAnchor || !targetDomain) return

            this.selectedDomainId = targetDomain.domain_id
            this.$set(this.expandedDomains, targetDomain.domain_id, true)
            this.selectedAnchorId = targetAnchor.id

            const nextCapsules: ICascadeCapsule[] = [
                {
                    id: targetAnchor.id,
                    anchorId: targetAnchor.id,
                    dimId: "anchor",
                    colorType: "anchor",
                    label: targetAnchor.label,
                    en: targetAnchor.en,
                    weight: 1,
                    disabled: false,
                },
            ]

            const optIdSet = new Set([...(recipe.optionIds || []), ...(recipe.presetIds || [])])
            for (const dim of targetAnchor.dimensions || []) {
                for (const opt of dim.options || []) {
                    if (optIdSet.has(opt.id)) {
                        nextCapsules.push({
                            id: opt.id,
                            anchorId: targetAnchor.id,
                            dimId: dim.dim_id,
                            colorType: dim.dim_id,
                            label: opt.label,
                            en: opt.en,
                            weight: 1,
                            disabled: false,
                            negative: opt.negative,
                            tags: opt.tags,
                            recommends: opt.recommends,
                            excludes: opt.excludes,
                        })
                    }
                }
            }

            // 匹配 Track 2 全局资产规范与 OPS 词典
            for (const preset of this.tree.globalAssetPresets || []) {
                if (optIdSet.has(preset.id)) {
                    nextCapsules.push({
                        id: preset.id,
                        dimId: "asset_spec",
                        colorType: preset.colorType || "asset_spec",
                        label: preset.label,
                        en: preset.en,
                        weight: 1,
                        disabled: false,
                        negative: preset.negative,
                    })
                }
            }

            this.capsules = nextCapsules
            this.chineseDescription = recipe.chineseDescription || ""
            this.manualCompiledOutput = null
            if (recipe.outputMode === "sdxl" || recipe.outputMode === "flux") {
                this.outputMode = recipe.outputMode
            }
            if (Array.isArray(recipe.negativeCapsules)) {
                this.negativeCapsules = JSON.parse(JSON.stringify(recipe.negativeCapsules))
            }
            if (typeof recipe.autoNegativeEnabled === "boolean") {
                this.autoNegativeEnabled = recipe.autoNegativeEnabled
            }
        },
        startInlineInput() {
            this.isInlineAdding = true
            this.inlineInputText = ""
            this.$nextTick(() => {
                const el = this.$refs.inlineInput as HTMLInputElement
                if (el) el.focus()
            })
        },
        cancelInlineInput() {
            this.isInlineAdding = false
            this.inlineInputText = ""
        },
        onInlineBlur() {
            if (this.inlineInputText.trim()) {
                this.submitInlineInput()
            } else {
                this.isInlineAdding = false
            }
        },
        async submitInlineInput() {
            const raw = this.inlineInputText.trim()
            if (!raw || this.isTranslating) {
                this.isInlineAdding = false
                return
            }
            this.isTranslating = true
            try {
                const { en, zh } = await translateCascadePhrase(raw, this.translateServer)
                if (en) {
                    const id = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
                    this.capsules.push({
                        id,
                        dimId: "custom",
                        colorType: "custom",
                        label: zh || en,
                        en,
                        weight: 1,
                        disabled: false,
                    })
                }
            } finally {
                this.isTranslating = false
                this.inlineInputText = ""
                this.isInlineAdding = false
            }
        },
        selectLandingDomain(dom: any) {
            if (!dom) return
            const isSame = this.landingDomainId === dom.domain_id
            this.landingDomainId = isSame ? "" : dom.domain_id
            if (!isSame) {
                this.$set(this.expandedDomains, dom.domain_id, true)
            }
        },
        collapseCanvas() {
            this.selectedAnchorId = ""
            this.landingDomainId = ""
        },
        clearCanvas() {
            this.capsules = []
            this.negativeCapsules = []
            this.chineseDescription = ""
            this.manualCompiledOutput = null
            this.selectedAnchorId = ""
            this.selectedDomainId = ""
            this.landingDomainId = ""
            for (const k of Object.keys(this.expandedDomains)) {
                this.$set(this.expandedDomains, k, false)
            }
            for (const k of Object.keys(this.expandedOpsSubs)) {
                this.$set(this.expandedOpsSubs, k, false)
            }
        },
        countSelectedInPbr(): number {
            const ids = new Set((this.tree.pbrMaterials || []).map((m: any) => m.id))
            return this.capsules.filter((c) => !c.disabled && ids.has(c.id)).length
        },
        applyAIPreset(preset: any) {
            if (!preset) return
            this.aiConfig.baseUrl = preset.baseUrl
            this.aiConfig.model = preset.model
        },
        saveAISettings() {
            saveAIConfig(this.aiConfig)
            this.showAISettingsModal = false
            this.showToast(
                this.aiActive
                    ? `✓ 已启用 BYOK AI 润色 (${this.aiConfig.model})`
                    : "已保存设置（当前使用本地零配置句法引擎）"
            )
        },
        async triggerComposeChinese() {
            if (this.capsules.length === 0 || this.isComposingChinese) return
            this.isComposingChinese = true
            try {
                const res = await composeChineseDescription(this.capsules, this.aiConfig)
                this.chineseDescription = res.text || ""
                this.nlEngineUsed = res.engine === "ai" ? "ai" : "local"
                if (res.engine === "local-fallback" && res.error) {
                    this.showToast(`AI 请求失败，已回退本地句法：${res.error}`, "info")
                } else {
                    this.showToast(
                        res.engine === "ai" ? "✨ AI 已润色中文画面描述" : "✨ 已串连为中文画面描述"
                    )
                }
            } finally {
                this.isComposingChinese = false
            }
        },
        async triggerCompileNL() {
            if ((!this.chineseDescription.trim() && this.capsules.length === 0) || this.isCompilingNL) return
            this.isCompilingNL = true
            try {
                const res = await compileNLToComfyUI(
                    this.chineseDescription,
                    this.capsules,
                    this.outputMode,
                    this.translateServer,
                    this.aiConfig,
                    this.selectedAnchor,
                    this.anchorsMap
                )
                this.manualCompiledOutput = res.text || ""
                this.nlEngineUsed = res.engine === "ai" ? "ai" : "local"
                if (res.engine === "local-fallback" && res.error) {
                    this.showToast(`AI 编译失败，已回退本地引擎：${res.error}`, "info")
                } else {
                    this.showToast(
                        `⚡ 已编译为 ${this.outputMode.toUpperCase()} ComfyUI 提示词`
                    )
                }
            } finally {
                this.isCompilingNL = false
            }
        },
        isOptionSelected(optId: string): boolean {
            return this.capsules.some((c) => c.id === optId)
        },
        evaluateOptionState(opt: any) {
            // 6.0 彻底解除限制：所有词条永远可用，仅保留推荐排序高亮
            const recommended = this.recommendedIds.has(opt.id)
            return {
                ...opt,
                _disabled: false,
                _disabledReason: "",
                _recommended: recommended,
            }
        },
        getSortedOptions(dim: any) {
            const officialCommunity = this.getCommunityOfficialForDim(this.selectedAnchorId, dim.dim_id)
            const merged = [...(dim.options || []), ...officialCommunity]
            const evaluated = merged.map((opt: any) => this.evaluateOptionState(opt))
            const byUsage = sortOptionsByUsage(evaluated, this.usageStats)
            return byUsage.sort((a: any, b: any) => {
                if (a._recommended !== b._recommended) return a._recommended ? -1 : 1
                return 0
            })
        },
        getFilteredSortedOptions(dim: any) {
            const list = this.getSortedOptions(dim)
            const q = this.searchQuery.trim().toLowerCase()
            if (!q) return list
            return list.filter(
                (opt: any) =>
                    (opt.label && opt.label.toLowerCase().includes(q)) ||
                    (opt.en && opt.en.toLowerCase().includes(q))
            )
        },
        isCardExpanded(key: string): boolean {
            return !!this.expandedCards[key]
        },
        toggleCardExpand(key: string) {
            this.$set(this.expandedCards, key, !this.expandedCards[key])
        },
        getTrack1DisplayOptions(dim: any) {
            const list = this.getFilteredSortedOptions(dim)
            if (this.searchQuery.trim()) return list
            const key = `t1_${this.selectedAnchorId}_${dim.dim_id}`
            if (list.length > 12 && !this.expandedCards[key]) {
                return list.slice(0, 12)
            }
            return list
        },
        isOpsSubExpanded(subId: string): boolean {
            return !!this.expandedOpsSubs[subId]
        },
        toggleOpsSub(subId: string) {
            this.$set(this.expandedOpsSubs, subId, !this.expandedOpsSubs[subId])
        },
        getFilteredOpsOptions(sub: any) {
            const subKey = sub.id.replace(/^ops_sub_/, "")
            const officialCommunity = this.getCommunityOfficialForDim("__OPS__", subKey)
            const sorted = sortOptionsByUsage([...(sub.options || []), ...officialCommunity], this.usageStats)
            const q = this.searchQuery.trim().toLowerCase()
            if (!q) return sorted
            return sorted.filter(
                (opt: any) =>
                    (opt.label && opt.label.toLowerCase().includes(q)) ||
                    (opt.en && opt.en.toLowerCase().includes(q))
            )
        },
        getOpsDisplayOptions(sub: any) {
            const list = this.getFilteredOpsOptions(sub)
            if (this.searchQuery.trim()) return list
            const key = sub.id.replace(/^ops_sub_/, "ops_")
            if (list.length > 12 && !this.expandedCards[key]) {
                return list.slice(0, 12)
            }
            return list
        },
        getVisibleOpsSubGroups(cat: any) {
            const subs = cat.subGroups || []
            if (!this.searchQuery.trim()) return subs
            return subs.filter((sub: any) => this.getFilteredOpsOptions(sub).length > 0)
        },
        countSelectedInOpsCat(cat: any): number {
            const ids = new Set(this.capsules.filter((c) => !c.disabled).map((c) => c.id))
            let count = 0
            for (const sub of cat.subGroups || []) {
                for (const opt of sub.options || []) {
                    if (ids.has(opt.id)) count++
                }
            }
            return count
        },
        countSelectedInPresets(): number {
            const ids = new Set(this.capsules.filter((c) => !c.disabled).map((c) => c.id))
            return (this.tree.globalAssetPresets || []).filter((p: any) => ids.has(p.id)).length
        },
        pickRandomFromList(dimId: string, colorType: string, list: any[]) {
            if (!list || list.length === 0) return
            const listIds = new Set(list.map((o) => o.id))
            // 若当前分组已有选中项，随机挑一个不同的（若只有1项则保持/选中）
            const candidates = list.length > 1 ? list.filter((o) => !this.isOptionSelected(o.id)) : list
            const pool = candidates.length > 0 ? candidates : list
            const chosen = pool[Math.floor(Math.random() * pool.length)]
            // 替换该列表中已选的旧项以实现“随机抽取/替换”灵感碰撞
            this.capsules = this.capsules.filter((c) => !listIds.has(c.id))
            this.toggleOption(dimId, colorType, chosen)
        },
        refreshTreeFromPatches() {
            savePatches(this.patches)
            this.tree = buildMergedTree(cascadeTreeStatic, this.patches)
            this.opsCategories = loadAuthenticOpsDict(this.patches)
        },
        startDimInlineAdd(key: string) {
            this.inlineDimKey = key
            this.dimInlineText = ""
            this.$nextTick(() => {
                const refInput = this.$refs.dimInlineInput as any
                const el = Array.isArray(refInput) ? refInput[0] : refInput
                if (el) el.focus()
            })
        },
        cancelDimInlineAdd() {
            if (this.isDimTranslating) return
            this.inlineDimKey = ""
            this.dimInlineText = ""
        },
        async submitDimInlineAdd(track: "track1" | "ops", target: any) {
            const raw = this.dimInlineText.trim()
            if (!raw || this.isDimTranslating) {
                this.cancelDimInlineAdd()
                return
            }
            this.isDimTranslating = true
            try {
                const { en, zh } = await translateCascadePhrase(raw, this.translateServer)
                if (!en) return
                const label = zh || en
                const newId = `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
                const newOpt = { id: newId, label, en }

                // 重复词条检测（非强制阻断）
                const dup = findDuplicateOption(en, this.tree, this.opsCategories)
                if (dup) {
                    this.pendingDuplicateEntry = { track, target, newOpt, duplicateInfo: dup }
                    this.showDuplicateModal = true
                    return
                }

                this.commitDimInlineAdd(track, target, newOpt)
            } finally {
                this.isDimTranslating = false
                this.inlineDimKey = ""
                this.dimInlineText = ""
            }
        },
        async commitDimInlineAdd(track: "track1" | "ops", target: any, newOpt: any) {
            if (track === "track1") {
                this.patches.addedOptions.push({
                    anchorId: this.selectedAnchorId,
                    dimId: target.dimId,
                    option: newOpt,
                })
                this.refreshTreeFromPatches()
                this.toggleOption(target.dimId, target.dimId, { ...newOpt, _isCustom: true })
                if (this.shareToCommunity && this.cloudOnline) {
                    const res = await submitCommunityTag({
                        domain_id: this.selectedDomainId,
                        anchor_id: this.selectedAnchorId,
                        dim_id: target.dimId,
                        label: newOpt.label,
                        en: newOpt.en,
                        author_name: this.authorName,
                    })
                    if (res.ok) this.showToast("☁️ 词条已提交至社区待审池", "info")
                    this.loadCommunityForAnchor(this.selectedAnchorId)
                }
            } else {
                if (!Array.isArray(this.patches.addedOpsOptions)) this.patches.addedOpsOptions = []
                this.patches.addedOpsOptions.push({
                    catName: target.catName,
                    subName: target.subName,
                    option: newOpt,
                })
                this.refreshTreeFromPatches()
                this.toggleOption(target.colorType, target.colorType, { ...newOpt, _isCustom: true })
                if (this.shareToCommunity && this.cloudOnline) {
                    const res = await submitCommunityTag({
                        domain_id: "__OPS__",
                        anchor_id: "__OPS__",
                        dim_id: `${target.catName}/${target.subName}`,
                        label: newOpt.label,
                        en: newOpt.en,
                        author_name: this.authorName,
                    })
                    if (res.ok) this.showToast("☁️ 词条已提交至社区待审池", "info")
                    this.loadCommunityForAnchor(this.selectedAnchorId)
                }
            }
        },
        confirmDuplicateAdd() {
            if (this.pendingDuplicateEntry) {
                const { track, target, newOpt } = this.pendingDuplicateEntry
                this.commitDimInlineAdd(track, target, newOpt)
            }
            this.pendingDuplicateEntry = null
            this.showDuplicateModal = false
        },
        cancelDuplicateAdd() {
            this.pendingDuplicateEntry = null
            this.showDuplicateModal = false
        },
        toggleWildcard(cap: ICascadeCapsule) {
            this.$set(cap, "isWildcard", !cap.isWildcard)
            this.wildcardRollSeed++
        },
        refreshWildcardRoll() {
            this.wildcardRollSeed++
        },
        formatHistoryTime(ts: number): string {
            const d = new Date(ts)
            const hh = String(d.getHours()).padStart(2, "0")
            const mm = String(d.getMinutes()).padStart(2, "0")
            const ss = String(d.getSeconds()).padStart(2, "0")
            return `${hh}:${mm}:${ss}`
        },
        copyHistoryText(text: string) {
            if (text) copy(text)
        },
        restoreHistorySnapshot(item: any) {
            if (!item) return
            this.capsules = JSON.parse(JSON.stringify(item.capsules || []))
            this.chineseDescription = item.chineseDescription || ""
            this.manualCompiledOutput = null
            if (Array.isArray(item.negativeCapsules)) {
                this.negativeCapsules = JSON.parse(JSON.stringify(item.negativeCapsules))
            } else {
                this.negativeCapsules = []
            }
            if (typeof item.autoNegativeEnabled === "boolean") {
                this.autoNegativeEnabled = item.autoNegativeEnabled
            }
            if (item.outputMode === "sdxl" || item.outputMode === "flux") {
                this.outputMode = item.outputMode
            }
            if (item.anchorId && this.anchorsMap[item.anchorId]) {
                this.selectedAnchorId = item.anchorId
            }
            this.showHistoryDrawer = false
        },
        isNegPresetActive(presetId: string): boolean {
            return this.negativeCapsules.some((nc) => nc.id === presetId && !nc.disabled)
        },
        toggleNegativePreset(np: any) {
            const idx = this.negativeCapsules.findIndex((nc) => nc.id === np.id)
            if (idx !== -1) {
                this.negativeCapsules.splice(idx, 1)
            } else {
                this.negativeCapsules.push({
                    id: np.id,
                    label: np.label,
                    en: np.en,
                    weight: 1,
                    disabled: false,
                    source: "preset",
                })
            }
        },
        adjustNegWeight(nc: INegativeCapsule, delta: number) {
            nc.weight = Math.min(2.0, Math.max(0.1, Math.round((nc.weight + delta) * 10) / 10))
        },
        onNegCapsuleWheel(nc: INegativeCapsule, e: WheelEvent) {
            this.adjustNegWeight(nc, e.deltaY < 0 ? 0.1 : -0.1)
        },
        removeNegativeCapsule(nc: INegativeCapsule) {
            this.negativeCapsules = this.negativeCapsules.filter((c) => c.id !== nc.id)
        },
        addToNegativeBlacklist(opt: any, removeFromPositive = false) {
            const en = (opt.en || "").trim()
            if (!en) return
            const exists = this.negativeCapsules.some((nc) => nc.en.toLowerCase() === en.toLowerCase())
            if (!exists) {
                this.negativeCapsules.push({
                    id: `neg_ban_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    label: opt.label || en,
                    en,
                    weight: 1,
                    disabled: false,
                    source: "blacklist",
                })
            }
            if (removeFromPositive && opt.id) {
                this.capsules = this.capsules.filter((c) => c.id !== opt.id)
            }
            this.negativeExpanded = true
        },
        startNegInlineInput() {
            this.isNegInlineAdding = true
            this.negInlineText = ""
            this.$nextTick(() => {
                const el = this.$refs.negInlineInput as HTMLInputElement
                if (el) el.focus()
            })
        },
        cancelNegInlineInput() {
            this.isNegInlineAdding = false
            this.negInlineText = ""
        },
        onNegInlineBlur() {
            if (this.negInlineText.trim()) {
                this.submitNegInlineInput()
            } else {
                this.isNegInlineAdding = false
            }
        },
        async submitNegInlineInput() {
            const raw = this.negInlineText.trim()
            if (!raw || this.isNegTranslating) {
                this.isNegInlineAdding = false
                return
            }
            this.isNegTranslating = true
            try {
                const { en, zh } = await translateCascadePhrase(raw, this.translateServer)
                if (en) {
                    const exists = this.negativeCapsules.some((nc) => nc.en.toLowerCase() === en.toLowerCase())
                    if (!exists) {
                        this.negativeCapsules.push({
                            id: `neg_usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                            label: zh || en,
                            en,
                            weight: 1,
                            disabled: false,
                            source: "custom",
                        })
                    }
                }
            } finally {
                this.isNegTranslating = false
                this.negInlineText = ""
                this.isNegInlineAdding = false
            }
        },
        doClearHistory() {
            this.promptHistory = clearPromptHistory()
        },
        deleteOpsCustomOption(opt: any) {
            const idx = (this.patches.addedOpsOptions || []).findIndex((e: any) => e.option && e.option.id === opt.id)
            if (idx !== -1) {
                this.patches.addedOpsOptions.splice(idx, 1)
            } else if (!this.patches.deletedOptionIds.includes(opt.id)) {
                this.patches.deletedOptionIds.push(opt.id)
            }
            this.capsules = this.capsules.filter((c) => c.id !== opt.id)
            this.refreshTreeFromPatches()
        },
        openAnchorModal() {
            this.newAnchorDomainId = this.selectedDomainId || (this.tree.domains[0] && this.tree.domains[0].domain_id) || "__NEW_DOMAIN__"
            this.newDomainName = ""
            this.newAnchorLabel = ""
            this.newAnchorEn = ""
            this.newAnchorDimIds = ["sub_type", "outfit_material", "scene_env"]
            this.showAnchorModal = true
        },
        saveAnchorModal() {
            const label = this.newAnchorLabel.trim()
            const en = this.newAnchorEn.trim()
            if (!label || !en) return

            let targetDomainId = this.newAnchorDomainId
            if (targetDomainId === "__NEW_DOMAIN__") {
                const domName = this.newDomainName.trim()
                if (!domName) return
                targetDomainId = `dom_usr_${Date.now()}`
                if (!Array.isArray(this.patches.addedDomains)) this.patches.addedDomains = []
                this.patches.addedDomains.push({
                    domain_id: targetDomainId,
                    domain_name: domName,
                })
            }

            const dims = this.presetDimTemplates
                .filter((t) => this.newAnchorDimIds.includes(t.dim_id))
                .map((t) => ({
                    dim_id: t.dim_id,
                    dim_name: t.dim_name,
                    multiSelect: true,
                    options: [],
                }))

            if (dims.length === 0) {
                dims.push({
                    dim_id: "sub_type",
                    dim_name: "类型与特征",
                    multiSelect: true,
                    options: [],
                })
            }

            const newAnchor = {
                id: `anc_usr_${Date.now()}`,
                label,
                en,
                flux_template: `A detailed asset of ${en}, ${dims.map((d) => `{${d.dim_id}}`).join(", ")}.`,
                dimensions: dims,
            }

            if (!Array.isArray(this.patches.addedAnchors)) this.patches.addedAnchors = []
            this.patches.addedAnchors.push({
                domainId: targetDomainId,
                anchor: newAnchor,
            })

            this.refreshTreeFromPatches()
            const domObj = (this.tree.domains || []).find((d: any) => d.domain_id === targetDomainId)
            const ancObj = domObj && (domObj.anchors || []).find((a: any) => a.id === newAnchor.id)
            if (domObj && ancObj) {
                this.selectAnchor(ancObj, domObj)
            }
            this.showAnchorModal = false
        },
        openEntryModal() {
            this.editingOptionId = null
            this.batchMode = false
            this.entryLabel = ""
            this.entryEn = ""
            this.entryNegative = ""
            this.batchText = ""
            this.modalDomainId = this.selectedDomainId || (this.tree.domains[0] && this.tree.domains[0].domain_id) || ""
            this.modalAnchorId = this.selectedAnchorId || (this.modalAnchors[0] && this.modalAnchors[0].id) || ""
            this.modalDimId = (this.modalDimensions[0] && this.modalDimensions[0].dim_id) || ""
            this.showEntryModal = true
        },
        openEditOptionModal(dim: any, opt: any, isGlobal = false) {
            this.editingOptionId = opt.id
            this.batchMode = false
            this.modalDomainId = isGlobal ? "__GLOBAL__" : this.selectedDomainId
            this.modalAnchorId = isGlobal ? "__GLOBAL__" : this.selectedAnchorId
            this.modalDimId = dim.dim_id
            this.entryLabel = opt.label || ""
            this.entryEn = opt.en || ""
            this.entryNegative = Array.isArray(opt.negative) ? opt.negative.join(", ") : opt.negative || ""
            this.showEntryModal = true
        },
        onModalDomainChange() {
            if (this.modalDomainId === "__GLOBAL__") {
                this.modalAnchorId = "__GLOBAL__"
                this.modalDimId = (this.modalDimensions[0] && this.modalDimensions[0].dim_id) || ""
                return
            }
            this.modalAnchorId = (this.modalAnchors[0] && this.modalAnchors[0].id) || ""
            this.modalDimId = (this.modalDimensions[0] && this.modalDimensions[0].dim_id) || ""
        },
        onModalAnchorChange() {
            this.modalDimId = (this.modalDimensions[0] && this.modalDimensions[0].dim_id) || ""
        },
        saveEntryModal() {
            if (this.editingOptionId) {
                const label = this.entryLabel.trim()
                const en = this.entryEn.trim()
                if (!label || !en) return
                const neg = this.entryNegative.trim()
                this.$set(this.patches.editedOptions, this.editingOptionId, {
                    label,
                    en,
                    ...(neg ? { negative: neg } : {}),
                })
                const cap = this.capsules.find((c) => c.id === this.editingOptionId)
                if (cap) {
                    cap.label = label
                    cap.en = en
                    cap.negative = neg || undefined
                }
                this.refreshTreeFromPatches()
                this.showEntryModal = false
                return
            }

            if (!this.modalAnchorId || !this.modalDimId) return

            if (this.batchMode) {
                const lines = this.batchText
                    .split(/\r?\n/)
                    .map((l) => l.trim())
                    .filter(Boolean)
                if (lines.length === 0) return
                for (const line of lines) {
                    const parts = line.split("|").map((p) => p.trim())
                    const label = parts[0]
                    const en = parts[1]
                    const neg = parts[2] || ""
                    if (!label || !en) continue
                    this.patches.addedOptions.push({
                        anchorId: this.modalAnchorId,
                        dimId: this.modalDimId,
                        option: {
                            id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                            label,
                            en,
                            ...(neg ? { negative: neg } : {}),
                        },
                    })
                }
            } else {
                const label = this.entryLabel.trim()
                const en = this.entryEn.trim()
                const neg = this.entryNegative.trim()
                if (!label || !en) return
                this.patches.addedOptions.push({
                    anchorId: this.modalAnchorId,
                    dimId: this.modalDimId,
                    option: {
                        id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                        label,
                        en,
                        ...(neg ? { negative: neg } : {}),
                    },
                })
            }

            this.refreshTreeFromPatches()
            this.showEntryModal = false
        },
        deleteCustomOption(opt: any) {
            const idx = this.patches.addedOptions.findIndex((e: any) => e.option && e.option.id === opt.id)
            if (idx !== -1) {
                this.patches.addedOptions.splice(idx, 1)
            } else if (!this.patches.deletedOptionIds.includes(opt.id)) {
                this.patches.deletedOptionIds.push(opt.id)
            }
            this.capsules = this.capsules.filter((c) => c.id !== opt.id)
            this.refreshTreeFromPatches()
        },
        exportTreeJson() {
            const clean = cleanTreeForExport(this.tree)
            const blob = new Blob([JSON.stringify(clean, null, 2)], { type: "application/json;charset=utf-8" })
            const url = URL.createObjectURL(blob)
            const a = document.createElement("a")
            a.href = url
            a.download = `cascade_tree_v${clean.version || "3.1.0"}.json`
            document.body.appendChild(a)
            a.click()
            document.body.removeChild(a)
            URL.revokeObjectURL(url)
        },
        triggerImportJson() {
            const input = this.$refs.importFileInput as HTMLInputElement
            if (input) input.click()
        },
        onImportFileChange(e: Event) {
            const input = e.target as HTMLInputElement
            const file = input.files && input.files[0]
            if (!file) return
            const reader = new FileReader()
            reader.onload = () => {
                try {
                    const parsed = JSON.parse(String(reader.result || ""))
                    if (!parsed || !Array.isArray(parsed.domains)) {
                        alert("无效的词库 JSON：缺少 domains 字段")
                        return
                    }
                    this.patches = {
                        importedTree: parsed,
                        addedOptions: [],
                        editedOptions: {},
                        deletedOptionIds: [],
                        customRecipes: this.patches.customRecipes || [],
                    }
                    this.refreshTreeFromPatches()
                    const firstDom = this.tree.domains[0]
                    const firstAnc = firstDom && firstDom.anchors && firstDom.anchors[0]
                    if (firstDom && firstAnc) {
                        this.selectAnchor(firstAnc, firstDom)
                    }
                } catch (err) {
                    console.error(err)
                    alert("解析 JSON 失败，请检查文件格式")
                } finally {
                    input.value = ""
                }
            }
            reader.readAsText(file)
        },
        doResetLocalPatches() {
            if (!confirm("确定要清除所有本地新增/修改的词条与模板，恢复初始词库吗？")) return
            this.patches = resetPatches()
            this.tree = buildMergedTree(cascadeTreeStatic, this.patches)
            this.opsCategories = loadAuthenticOpsDict(this.patches)
            const firstDom = this.tree.domains[0]
            const firstAnc = firstDom && firstDom.anchors && firstDom.anchors[0]
            if (firstDom && firstAnc) {
                this.selectAnchor(firstAnc, firstDom)
            }
        },
        openSaveTemplateModal() {
            this.templateName = ""
            this.showTemplateModal = true
        },
        saveTemplateModal() {
            const name = this.templateName.trim()
            if (!name || !this.selectedAnchorId) return
            const track2Set = new Set(TRACK2_GLOBAL_PRIORITY)
            const optionIds = this.capsules
                .filter((c) => !c.disabled && c.dimId !== "anchor" && c.dimId !== "custom" && !track2Set.has(c.dimId))
                .map((c) => c.id)
            const presetIds = this.capsules
                .filter((c) => !c.disabled && track2Set.has(c.dimId))
                .map((c) => c.id)

            const recipe = {
                id: `usr_rec_${Date.now()}`,
                label: `★ ${name}`,
                anchorId: this.selectedAnchorId,
                optionIds,
                presetIds,
                negativeCapsules: JSON.parse(JSON.stringify(this.negativeCapsules)),
                autoNegativeEnabled: this.autoNegativeEnabled,
                outputMode: this.outputMode,
                chineseDescription: this.chineseDescription || "",
            }
            this.patches.customRecipes.push(recipe)
            this.refreshTreeFromPatches()
            this.selectedRecipeId = recipe.id
            this.showTemplateModal = false
            this.showToast(`★ 已保存配方「${name}」`)
        },
        toggleOption(dimId: string, colorType: string, opt: any) {
            const existingIdx = this.capsules.findIndex((c) => c.id === opt.id)
            if (existingIdx !== -1) {
                this.capsules.splice(existingIdx, 1)
                return
            }
            const track2Set = new Set(TRACK2_GLOBAL_PRIORITY)
            const isTrack2 = track2Set.has(dimId)
            const newCap: ICascadeCapsule = {
                id: opt.id,
                anchorId: isTrack2 ? undefined : this.selectedAnchorId,
                dimId,
                colorType: opt.colorType || colorType,
                label: opt.label,
                en: opt.en,
                weight: 1,
                disabled: false,
                negative: opt.negative,
                tags: opt.tags,
                recommends: opt.recommends,
                excludes: opt.excludes,
            }
            const firstTrack2Idx = this.capsules.findIndex((c) => track2Set.has(c.dimId))
            if (!isTrack2 && firstTrack2Idx !== -1) {
                this.capsules.splice(firstTrack2Idx, 0, newCap)
            } else {
                this.capsules.push(newCap)
            }
        },
        toggleCapsuleDisabled(cap: ICascadeCapsule) {
            cap.disabled = !cap.disabled
        },
        adjustWeight(cap: ICascadeCapsule, delta: number) {
            const next = Math.min(2.0, Math.max(0.1, Math.round((cap.weight + delta) * 10) / 10))
            cap.weight = next
        },
        onCapsuleWheel(cap: ICascadeCapsule, e: WheelEvent) {
            const delta = e.deltaY < 0 ? 0.1 : -0.1
            this.adjustWeight(cap, delta)
        },
        removeCapsule(cap: ICascadeCapsule) {
            this.capsules = this.capsules.filter((c) => c.id !== cap.id)
            if (cap.dimId === "anchor") {
                this.selectedAnchorId = ""
            }
        },
        onDragStart(idx: number, e: DragEvent) {
            this.dragIndex = idx
            if (e.dataTransfer) {
                e.dataTransfer.effectAllowed = "move"
                e.dataTransfer.setData("text/plain", String(idx))
            }
        },
        onDragOver(targetIdx: number) {
            if (this.dragIndex === null || this.dragIndex === targetIdx) return
            const moved = this.capsules.splice(this.dragIndex, 1)[0]
            this.capsules.splice(targetIdx, 0, moved)
            this.dragIndex = targetIdx
        },
        onDragEnd() {
            this.dragIndex = null
        },
        resetAll() {
            if (this.selectedAnchor) {
                this.capsules = [
                    {
                        id: this.selectedAnchor.id,
                        dimId: "anchor",
                        colorType: "anchor",
                        label: this.selectedAnchor.label,
                        en: this.selectedAnchor.en,
                        weight: 1,
                        disabled: false,
                    },
                ]
            } else {
                this.capsules = []
            }
        },
        doCopyOutput() {
            const textToCopy = this.displayOutput
            if (!textToCopy) return
            copy(textToCopy)
            // 1. 静默词频统计 +1
            this.usageStats = recordTagUsage(this.capsules)
            // 2. 自动记录历史快照 (最多 50 条)
            const anchorCaps = this.capsules.filter((c) => !c.disabled && c.dimId === "anchor")
            const anchorLabel =
                anchorCaps.length > 0
                    ? anchorCaps.map((c) => c.label).join(" + ")
                    : (this.selectedAnchor && this.selectedAnchor.label) || "自定义组合"
            this.promptHistory = pushHistorySnapshot({
                anchorLabel,
                anchorId: this.selectedAnchorId,
                positivePrompt: textToCopy,
                negativePrompt: this.compiledNegative,
                outputMode: this.outputMode,
                capsules: this.capsules,
                negativeCapsules: this.negativeCapsules,
                autoNegativeEnabled: this.autoNegativeEnabled,
                chineseDescription: this.chineseDescription || "",
            })
            this.justCopied = true
            this.showToast("✓ 已复制正向 Prompt，可直接粘贴至 ComfyUI")
            clearTimeout(this.copyTimer)
            this.copyTimer = setTimeout(() => {
                this.justCopied = false
            }, 1800)
        },
        doSendToConceptStudio() {
            const promptEn = (this.displayOutput || "").trim()
            const promptZh = (this.chineseDescription || "").trim()
            if (!promptEn && !promptZh) return
            const negZhParts: string[] = []
            if (this.negativeChineseDescription.trim()) {
                negZhParts.push(this.negativeChineseDescription.trim())
            }
            const activeNegLabels = (this.negativeCapsules || [])
                .filter((c: any) => !c.disabled)
                .map((c: any) => c.label || c.en)
                .filter(Boolean)
            if (activeNegLabels.length > 0 && negZhParts.length === 0) {
                negZhParts.push(activeNegLabels.join("，"))
            }
            const negativePromptZh = negZhParts.join("，")
            const negEnParts: string[] = []
            if (this.compiledNegative && this.compiledNegative.trim()) {
                negEnParts.push(this.compiledNegative.trim())
            }
            if (this.negativeChineseDescription.trim()) {
                negEnParts.push(this.negativeChineseDescription.trim())
            }
            const negativePromptEn = negEnParts.join(", ")
            sendPromptToConceptStudio({
                promptZh,
                promptEn,
                negativePromptZh,
                negativePromptEn,
                source: "词库助手",
            })
            this.showToast("🎨 已发送正向+负向提示词至概念工作台")
        },
        doCommitRefineToDirector() {
            if (!this.directorRefineSession) return
            const refined = (this.displayOutput || this.directorRefineSession.promptText || "").trim()
            if (!refined) return
            commitRefineBackToDirector(refined)
            this.showToast("✓ 已回填精修提示词至导演工作台")
        },
        doCancelDirectorRefine() {
            cancelRefineSession()
            this.showToast("已退出导演台精修模式", "info")
        },
        doCancelAssetWorkshop() {
            clearAssetWorkshopSession()
            this.showToast("已退出资产工坊联动", "info")
        },
        doCopyNegative() {
            if (!this.compiledNegative) return
            copy(this.compiledNegative)
            this.justCopiedNeg = true
            this.showToast("✓ 已复制 Negative Prompt")
            clearTimeout(this.copyNegTimer)
            this.copyNegTimer = setTimeout(() => {
                this.justCopiedNeg = false
            }, 1800)
        },
    },
})
</script>

<style lang="scss">
.CascadeAssistantShell {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    height: 100%;
    overflow: hidden;
    gap: 12px;
    background: transparent;
    color: #e2e8f0;
    position: relative;

    @media screen and (max-width: 1080px) {
        height: auto;
        overflow: visible;
    }

    .recipe-palette-backdrop {
        background: rgba(15, 23, 42, 0.32);
    }

    .recipe-palette-card {
        background: rgba(255, 255, 255, 0.94);
        border-color: rgba(15, 23, 42, 0.12);
        box-shadow: 0 28px 70px rgba(15, 23, 42, 0.18);

        .rp-search-header {
            border-bottom-color: rgba(15, 23, 42, 0.08);
            .rp-search-input {
                background: transparent;
                color: #0f172a;
            }
            .rp-esc-hint {
                color: #64748b;
                border-color: rgba(15, 23, 42, 0.15);
            }
            .modal-close:hover {
                color: #0f172a;
            }
        }

        .rp-section {
            .rp-sec-head .rp-sec-title {
                color: #0f172a;
            }
            .rp-sec-head .rp-sec-count {
                background: rgba(14, 165, 233, 0.14);
                color: #0369a1;
            }
            .rp-card {
                background: rgba(248, 250, 252, 0.9);
                border-color: rgba(15, 23, 42, 0.1);
                &:hover {
                    background: rgba(224, 242, 254, 0.7);
                    border-color: rgba(14, 165, 233, 0.45);
                }
                .rp-card-top .rp-card-title {
                    color: #0f172a;
                }
                .rp-card-top .rp-model-badge {
                    background: rgba(14, 165, 233, 0.14);
                    color: #0369a1;
                    &.flux {
                        background: rgba(139, 92, 246, 0.14);
                        color: #5b21b6;
                    }
                }
                .rp-chips .rp-chip {
                    background: rgba(15, 23, 42, 0.05);
                    border-color: rgba(15, 23, 42, 0.08);
                    color: #334155;
                }
            }
            .rp-empty {
                border-color: rgba(15, 23, 42, 0.12);
                color: #64748b;
            }
        }
    }

    .pa-toast {
        position: fixed;
        top: 14px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 400;
        background: rgba(18, 21, 28, 0.86);
        backdrop-filter: blur(12px);
        border: 1px solid rgba(16, 185, 129, 0.45);
        color: #a7f3d0;
        padding: 8px 16px;
        border-radius: 999px;
        font-size: 12.5px;
        font-weight: 600;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
        pointer-events: none;

        &.toast-info {
            border-color: rgba(56, 189, 248, 0.45);
            color: #bae6fd;
        }
    }

    .toast-slide-enter-active,
    .toast-slide-leave-active {
        transition: all 0.22s ease;
    }
    .toast-slide-enter,
    .toast-slide-leave-to {
        opacity: 0;
        transform: translate(-50%, -10px);
    }

    .onboarding-card {
        position: fixed;
        bottom: 42px;
        left: 50%;
        transform: translateX(-50%);
        width: 440px;
        max-width: calc(100vw - 32px);
        z-index: 350;
        background: rgba(18, 21, 28, 0.92);
        backdrop-filter: blur(16px);
        border: 1px solid rgba(139, 92, 246, 0.45);
        border-radius: 12px;
        padding: 14px 16px;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(255, 255, 255, 0.06);

        .ob-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 8px;

            .ob-badge {
                font-size: 11.5px;
                font-weight: 700;
                color: #c4b5fd;
                background: rgba(139, 92, 246, 0.18);
                padding: 2px 8px;
                border-radius: 999px;
            }

            .ob-close {
                border: none;
                background: transparent;
                color: #64748b;
                font-size: 18px;
                cursor: pointer;
                &:hover {
                    color: #fff;
                }
            }
        }

        .ob-body {
            h4 {
                margin: 0 0 5px;
                font-size: 14px;
                color: #f8fafc;
            }
            p {
                margin: 0;
                font-size: 12.5px;
                line-height: 1.55;
                color: #94a3b8;
            }
            code {
                background: #181C25;
                padding: 1px 5px;
                border-radius: 4px;
                color: #38bdf8;
                font-family: "JetBrains Mono", monospace;
                font-size: 11.5px;
            }
        }

        .ob-foot {
            display: flex;
            justify-content: flex-end;
            gap: 8px;
            margin-top: 12px;

            .ob-btn-sec {
                background: transparent;
                border: 1px solid rgba(255, 255, 255, 0.12);
                color: #cbd5e1;
                font-size: 12px;
                padding: 5px 11px;
                border-radius: 6px;
                cursor: pointer;
            }
            .ob-btn-pri {
                background: rgba(139, 92, 246, 0.3);
                border: 1px solid rgba(139, 92, 246, 0.6);
                color: #f3e8ff;
                font-size: 12px;
                font-weight: 600;
                padding: 5px 13px;
                border-radius: 6px;
                cursor: pointer;
                &:hover {
                    background: rgba(139, 92, 246, 0.45);
                }
            }
        }
    }

    .bottom-status-bar {
        height: 28px;
        flex: none;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 18px;
        background: var(--pa-glass-status);
        backdrop-filter: blur(24px) saturate(180%);
        -webkit-backdrop-filter: blur(24px) saturate(180%);
        border: 1px solid var(--pa-border);
        border-radius: 999px;
        box-shadow: inset 0 1px 0 0 var(--pa-inset-highlight);
        font-size: 11px;
        color: var(--pa-text-dim);

        b {
            color: var(--pa-text-muted);
            font-family: "JetBrains Mono", monospace;
        }

        .bsb-sep {
            margin: 0 6px;
        }

        .bsb-center {
            @media screen and (max-width: 760px) {
                display: none;
            }
            code {
                background: var(--pa-glass-pill);
                border: 1px solid var(--pa-border-subtle);
                padding: 0 4px;
                border-radius: 3px;
                color: var(--pa-text-muted);
                font-family: "JetBrains Mono", monospace;
                font-size: 10px;
            }
        }

        .bsb-right a {
            color: var(--pa-text-dim);
            text-decoration: none;
            &:hover {
                color: var(--pa-text-2);
            }
        }
    }
}

.CascadeAssistant4 {
    display: flex;
    flex: 1;
    min-height: 0;
    gap: 15px;
    background: transparent;
    color: var(--pa-text-2);
    overflow: hidden;
    box-sizing: border-box;

    *,
    *::before,
    *::after {
        box-sizing: border-box;
    }

    @media screen and (max-width: 1080px) {
        flex-direction: column;
        height: auto;
        overflow: visible;
        gap: 14px;
    }

    /* 1. 第 1 栏：左侧悬浮玻璃岛 (210px) */
    .nav-sidebar {
        width: 210px;
        flex: none;
        position: relative;
        background: var(--pa-glass-island);
        backdrop-filter: blur(28px) saturate(185%);
        -webkit-backdrop-filter: blur(28px) saturate(185%);
        border: 1px solid var(--pa-border);
        border-radius: 22px;
        box-shadow:
            inset 0 1px 0 0 var(--pa-inset-highlight),
            var(--pa-shadow-island);
        display: flex;
        flex-direction: column;
        height: 100%;
        overflow: hidden;

        @media screen and (max-width: 1080px) {
            width: 100%;
            height: auto;
        }

        .sidebar-label {
            display: flex;
            align-items: center;
            gap: 6px;
            font-size: 11px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            color: #64748b;
            margin-bottom: 6px;

            .ver-tag {
                margin-left: auto;
                font-family: "JetBrains Mono", monospace;
                font-size: 10px;
                color: #8b5cf6;
            }
        }

        .recipe-section {
            padding: 12px 12px 10px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.06);
            position: relative;

            .rec-count {
                margin-left: auto;
                font-family: "JetBrains Mono", monospace;
                font-size: 10px;
                color: #94a3b8;
            }

            .recipe-palette-trigger {
                width: 100%;
                height: auto;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 6px;
                background: var(--pa-glass-pill);
                border: 1px solid var(--pa-border-subtle);
                border-radius: 999px;
                padding: 7px 12px;
                font-size: 12px;
                font-weight: 500;
                color: var(--pa-text-2);
                cursor: pointer;
                text-align: left;
                transition: all 0.2s cubic-bezier(0.22, 1, 0.36, 1);

                .rpt-text {
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }

                .rpt-icon {
                    flex: none;
                    color: var(--pa-text-muted);
                }

                &:hover {
                    background: var(--pa-glass-pill-hover);
                    border-color: rgba(56, 189, 248, 0.48);
                    color: var(--pa-text-1);
                }

                &:active {
                    transform: scale(0.97);
                }
            }

            .recipe-menu {
                position: absolute;
                left: 0;
                right: 0;
                top: calc(100% + 4px);
                background: #181C25;
                border: 1px solid rgba(255, 255, 255, 0.12);
                border-radius: 8px;
                padding: 4px;
                z-index: 40;
                box-shadow: 0 12px 30px rgba(0, 0, 0, 0.6);
                max-height: 240px;
                overflow-y: auto;

                .recipe-item {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 6px;
                    padding: 6px 8px;
                    border-radius: 5px;
                    font-size: 12px;
                    color: #cbd5e1;
                    cursor: pointer;

                    &:hover {
                        background: rgba(255, 255, 255, 0.06);
                        color: #fff;
                    }

                    &.active {
                        background: rgba(139, 92, 246, 0.18);
                        color: #e9d5ff;
                    }

                    .rec-item-label {
                        overflow: hidden;
                        text-overflow: ellipsis;
                        white-space: nowrap;
                        flex: 1;
                    }

                    .rec-del-btn {
                        border: none;
                        background: transparent;
                        color: #64748b;
                        padding: 2px 4px;
                        border-radius: 4px;
                        cursor: pointer;
                        display: inline-flex;
                        flex: none;

                        &:hover {
                            background: rgba(244, 63, 94, 0.2);
                            color: #fda4af;
                        }
                    }
                }

                .recipe-empty {
                    padding: 10px 8px;
                    font-size: 11.5px;
                    color: #64748b;
                    text-align: center;
                }
            }
        }

        .tree-scroll {
            flex: 1;
            overflow-y: auto;
            padding: 12px 10px;

            &::-webkit-scrollbar {
                width: 4px;
            }
            &::-webkit-scrollbar-thumb {
                background: rgba(255, 255, 255, 0.1);
                border-radius: 4px;
            }
        }

        .domain-block {
            margin-bottom: 6px;
        }

        .domain-btn {
            width: 100%;
            display: flex;
            align-items: center;
            gap: 6px;
            background: transparent;
            border: none;
            color: #94a3b8;
            padding: 6px;
            border-radius: 6px;
            font-size: 12px;
            font-weight: 600;
            text-align: left;
            cursor: pointer;
            transition: all 0.14s ease;

            &:hover {
                background: rgba(255, 255, 255, 0.04);
                color: #f1f5f9;
            }

            .chev {
                font-size: 12px;
                color: #475569;
                flex: none;
            }

            .dom-name {
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
        }

        .anchor-children {
            display: flex;
            flex-direction: column;
            gap: 2px;
            padding: 2px 0 4px 14px;
        }

        .anchor-btn {
            display: flex;
            align-items: center;
            gap: 7px;
            width: 100%;
            background: transparent;
            border: 1px solid transparent;
            border-radius: 6px;
            padding: 6px 8px;
            color: #94a3b8;
            font-size: 12.5px;
            font-weight: 500;
            text-align: left;
            cursor: pointer;
            transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), background 0.14s ease, color 0.14s ease;
            animation: anchorFanSlide 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
            animation-delay: calc(var(--stagger-index, 0) * 35ms);

            &:active {
                transform: scale(0.98);
            }

            .anc-icon {
                font-size: 10px;
                color: #475569;
                flex: none;
            }

            .anc-label {
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }

            &:hover {
                background: rgba(255, 255, 255, 0.04);
                color: #f1f5f9;
            }

            &.in-queue:not(.active) {
                color: #c4b5fd;

                .anc-icon {
                    color: #10b981;
                }
            }

            &.active {
                background: rgba(139, 92, 246, 0.14);
                border-color: rgba(139, 92, 246, 0.32);
                color: #e9d5ff;

                .anc-icon {
                    color: #a78bfa;
                }
            }
        }

        .lib-manager-footer {
            border-top: 1px solid rgba(255, 255, 255, 0.06);
            padding: 8px 10px;
            position: relative;

            .lib-menu-drawer {
                display: flex;
                flex-direction: column;
                gap: 4px;
                margin-bottom: 8px;
                background: #181C25;
                border: 1px solid rgba(255, 255, 255, 0.08);
                border-radius: 8px;
                padding: 6px;

                .lib-menu-item {
                    display: flex;
                    align-items: center;
                    gap: 7px;
                    width: 100%;
                    background: transparent;
                    border: none;
                    border-radius: 5px;
                    padding: 6px 8px;
                    font-size: 12px;
                    color: #cbd5e1;
                    cursor: pointer;
                    text-align: left;

                    &:hover {
                        background: rgba(255, 255, 255, 0.06);
                        color: #fff;
                    }

                    &.primary {
                        color: #a5b4fc;
                    }

                    &.danger {
                        color: #fda4af;
                    }
                }
            }

            .lib-manager-trigger {
                width: 100%;
                display: flex;
                align-items: center;
                gap: 8px;
                background: #181C25;
                border: 1px solid rgba(255, 255, 255, 0.06);
                border-radius: 7px;
                padding: 7px 10px;
                color: #94a3b8;
                font-size: 12.5px;
                font-weight: 600;
                cursor: pointer;

                &:hover,
                &.open {
                    color: #f1f5f9;
                    border-color: rgba(255, 255, 255, 0.14);
                }

                .trigger-chev {
                    margin-left: auto;
                }
            }
        }
    }

    /* 中间双栏组：>=1360px 时 display:contents 拆为两块独立悬浮岛；<1360px 自动合并为 Tab 切换 */
    .mid-islands-group {
        display: contents;

        .compact-mid-tabs {
            display: none;
        }

        @media screen and (max-width: 1359px) {
            display: flex;
            flex-direction: column;
            flex: 1;
            min-width: 0;
            height: 100%;
            gap: 10px;
            overflow: hidden;

            .compact-mid-tabs {
                display: flex;
                flex: none;
                gap: 6px;
                padding: 4px;
                background: var(--pa-glass-island);
                backdrop-filter: blur(22px) saturate(160%);
                border: 1px solid var(--pa-border);
                border-radius: 999px;

                .cm-tab {
                    flex: 1;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 6px;
                    padding: 6px 12px;
                    border-radius: 999px;
                    border: none;
                    background: transparent;
                    color: var(--pa-text-muted);
                    font-size: 12px;
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 0.2s ease;

                    &.active {
                        background: linear-gradient(135deg, rgba(56, 189, 248, 0.24), rgba(168, 85, 247, 0.24));
                        color: var(--pa-text-1);
                        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2);
                    }

                    .cm-cnt {
                        font-family: "JetBrains Mono", monospace;
                        font-size: 10.5px;
                        padding: 0 5px;
                        border-radius: 999px;
                        background: rgba(56, 189, 248, 0.22);
                        color: var(--pa-accent-text);
                    }
                }
            }

            .center-canvas,
            .global-island {
                width: 100% !important;
                flex: 1 !important;
                min-height: 0 !important;
            }

            .mid-panel-hidden {
                display: none !important;
            }
        }
    }

    /* 2. 第 2 栏：支点专属发散悬浮玻璃岛 */
    .center-canvas {
        flex: 1;
        min-width: 320px;
        position: relative;
        display: flex;
        flex-direction: column;
        height: 100%;
        background: var(--pa-glass-island);
        backdrop-filter: blur(28px) saturate(185%);
        -webkit-backdrop-filter: blur(28px) saturate(185%);
        border: 1px solid var(--pa-border);
        border-radius: 22px;
        box-shadow:
            inset 0 1px 0 0 var(--pa-inset-highlight),
            var(--pa-shadow-island);
        overflow: hidden;

        .admin-status-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 8px;
            padding: 8px 20px;
            background: rgba(139, 92, 246, 0.14);
            border-bottom: 1px solid rgba(139, 92, 246, 0.35);

            .admin-left {
                display: flex;
                align-items: center;
                gap: 10px;
                .admin-badge {
                    font-size: 12px;
                    font-weight: 700;
                    color: #e9d5ff;
                }
                .admin-hint {
                    font-size: 11.5px;
                    color: #c4b5fd;
                }
            }

            .admin-right {
                display: flex;
                align-items: center;
                gap: 8px;
                .admin-pool-btn {
                    border: 1px solid rgba(56, 189, 248, 0.4);
                    background: rgba(56, 189, 248, 0.16);
                    color: #7dd3fc;
                    font-size: 11.5px;
                    font-weight: 600;
                    padding: 4px 10px;
                    border-radius: 6px;
                    cursor: pointer;
                }
                .admin-exit-btn {
                    border: 1px solid rgba(255, 255, 255, 0.14);
                    background: #181C25;
                    color: #cbd5e1;
                    font-size: 11.5px;
                    padding: 4px 10px;
                    border-radius: 6px;
                    cursor: pointer;
                }
            }
        }

        .canvas-topbar {
            padding: 14px 20px;
            background: rgba(255, 255, 255, 0.02);
            border-bottom: 1px solid rgba(255, 255, 255, 0.06);
            display: flex;
            flex-direction: column;
            gap: 10px;

            .global-presets-row {
                display: flex;
                align-items: center;
                flex-wrap: wrap;
                gap: 8px;

                .row-tag {
                    font-size: 11px;
                    font-weight: 700;
                    color: #64748b;
                    letter-spacing: 0.4px;
                }

                .presets-list {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 6px;
                }

                .preset-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    background: #181C25;
                    border: 1px solid rgba(255, 255, 255, 0.07);
                    color: #94a3b8;
                    font-size: 12px;
                    padding: 4px 10px;
                    border-radius: 999px;
                    cursor: pointer;
                    transition: all 0.14s ease;

                    .p-dot {
                        width: 6px;
                        height: 6px;
                        border-radius: 50%;
                        background: #475569;
                    }

                    &:hover {
                        border-color: rgba(20, 184, 166, 0.4);
                        color: #f1f5f9;
                    }

                    &.in-queue:not(.active) {
                color: #c4b5fd;

                .anc-icon {
                    color: #10b981;
                }
            }

            &.active {
                        background: rgba(20, 184, 166, 0.15);
                        border-color: rgba(20, 184, 166, 0.35);
                        color: #5eead4;

                        .p-dot {
                            background: #14b8a6;
                        }
                    }
                }
            }

            .search-action-row {
                display: flex;
                align-items: center;
                gap: 12px;
                width: 100%;

                .search-wrap {
                    position: relative;
                    flex: 1;
                    min-width: 0;
                    display: flex;
                    align-items: center;

                    .s-icon {
                        position: absolute;
                        left: 10px;
                        color: #64748b;
                        font-size: 13px;
                        pointer-events: none;
                    }

                    .s-input {
                        width: 100%;
                        box-sizing: border-box;
                        background: rgba(255, 255, 255, 0.05);
                        backdrop-filter: blur(12px);
                        border: 1px solid rgba(255, 255, 255, 0.1);
                        border-radius: 999px;
                        padding: 8px 32px 8px 34px;
                        font-size: 12.5px;
                        color: #f1f5f9;
                        outline: none;
                        transition: all 0.2s ease;

                        &::placeholder {
                            color: #64748b;
                        }

                        &:focus {
                            border-color: rgba(56, 189, 248, 0.55);
                            background: rgba(255, 255, 255, 0.08);
                            box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.12);
                        }
                    }

                    .s-clear {
                        position: absolute;
                        right: 8px;
                        border: none;
                        background: transparent;
                        color: #94a3b8;
                        font-size: 14px;
                        cursor: pointer;
                    }
                }

                .cloud-status-pill {
                    font-size: 11.5px;
                    font-weight: 600;
                    padding: 6px 12px;
                    border-radius: 999px;
                    background: rgba(255, 255, 255, 0.05);
                    border: 1px solid rgba(255, 255, 255, 0.09);
                    color: #94a3b8;
                    flex-shrink: 0;
                    white-space: nowrap;

                    &.online {
                        background: rgba(16, 185, 129, 0.16);
                        border-color: rgba(16, 185, 129, 0.35);
                        color: #6ee7b7;
                    }
                }

                .quick-add-btn {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    background: linear-gradient(135deg, rgba(99, 102, 241, 0.22), rgba(168, 85, 247, 0.22));
                    border: 1px solid rgba(139, 92, 246, 0.4);
                    color: #e9d5ff;
                    font-size: 12px;
                    font-weight: 600;
                    padding: 6px 14px;
                    border-radius: 999px;
                    cursor: pointer;
                    flex-shrink: 0;
                    white-space: nowrap;
                    transition: all 0.2s cubic-bezier(0.22, 1, 0.36, 1);

                    &:hover {
                        border-color: rgba(168, 85, 247, 0.7);
                        box-shadow: 0 0 14px rgba(139, 92, 246, 0.3);
                        color: #fff;
                    }
                    &:active {
                        transform: scale(0.95);
                    }
                }
            }
        }

        .canvas-scroll {
            flex: 1;
            width: 100%;
            min-height: 0;
            overflow-y: auto;
            padding: 16px 20px 32px;

            &::-webkit-scrollbar {
                width: 6px;
            }
            &::-webkit-scrollbar-thumb {
                background: rgba(255, 255, 255, 0.08);
                border-radius: 4px;
            }
        }

        .canvas-breadcrumb {
            display: flex;
            align-items: center;
            gap: 7px;
            font-size: 12.5px;
            color: #64748b;
            margin-bottom: 14px;

            .bc-anc {
                color: #f1f5f9;
                font-weight: 600;
            }

            .bc-meta {
                margin-left: auto;
                font-family: "JetBrains Mono", monospace;
                font-size: 11px;
            }
        }

        .track-section {
            margin-bottom: 22px;
        }

        .track2-section {
            padding-top: 18px;
            border-top: 1px solid rgba(255, 255, 255, 0.06);
        }

        .track-header {
            display: flex;
            align-items: center;
            gap: 8px;
            margin-bottom: 12px;
            flex-wrap: wrap;

            .track-badge {
                font-size: 10.5px;
                font-weight: 700;
                padding: 2px 7px;
                border-radius: 5px;
                letter-spacing: 0.4px;

                &.track1 {
                    background: rgba(139, 92, 246, 0.18);
                    color: #c4b5fd;
                    border: 1px solid rgba(139, 92, 246, 0.32);
                }

                &.track2 {
                    background: rgba(20, 184, 166, 0.16);
                    color: #5eead4;
                    border: 1px solid rgba(20, 184, 166, 0.32);
                }
            }

            .track-title {
                font-size: 13px;
                font-weight: 700;
                color: #f1f5f9;
            }

            .track-crumb {
                font-size: 12px;
                color: #64748b;

                b {
                    color: #cbd5e1;
                    font-weight: 600;
                }
            }

            .track-meta {
                margin-left: auto;
                font-family: "JetBrains Mono", monospace;
                font-size: 11px;
                color: #64748b;
            }
        }
    }

    .center-canvas,
    .global-island {
        .global-tabs {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            margin-bottom: 12px;

            .global-tab {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                background: #12151C;
                border: 1px solid rgba(255, 255, 255, 0.06);
                border-radius: 8px;
                padding: 6px 11px;
                font-size: 12px;
                font-weight: 600;
                color: #94a3b8;
                cursor: pointer;
                transition: all 0.14s ease;

                .gt-dot {
                    width: 6px;
                    height: 6px;
                    border-radius: 50%;
                    background: var(--tab-color, #14b8a6);
                    opacity: 0.7;
                }

                .gt-cnt {
                    font-family: "JetBrains Mono", monospace;
                    font-size: 10.5px;
                    background: rgba(255, 255, 255, 0.12);
                    color: #f8fafc;
                    padding: 0 5px;
                    border-radius: 999px;
                }

                &:hover {
                    color: #f1f5f9;
                    border-color: rgba(255, 255, 255, 0.16);
                }

                &.in-queue:not(.active) {
                color: #c4b5fd;

                .anc-icon {
                    color: #10b981;
                }
            }

            &.active {
                    background: #181C25;
                    border-color: var(--tab-color, #14b8a6);
                    color: #ffffff;

                    .gt-dot {
                        opacity: 1;
                    }
                }
            }
        }

        .pill-ops {
            font-family: "JetBrains Mono", monospace;
            font-size: 9.5px;
            padding: 1px 4px;
            border-radius: 3px;
            background: rgba(56, 189, 248, 0.15);
            color: #7dd3fc;
        }

        .dimensions-stack {
            display: flex;
            flex-direction: column;
            gap: 14px;

            &.bento-grid {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 16px;

                @media screen and (max-width: 1279px) {
                    grid-template-columns: 1fr;
                }
            }
        }

        .dim-card {
            background: rgba(255, 255, 255, 0.03);
            backdrop-filter: blur(16px);
            border: 1px solid rgba(255, 255, 255, 0.08);
            border-radius: 16px;
            box-shadow: inset 0 1px 0 0 rgba(255, 255, 255, 0.1);
            padding: 20px;

            .dim-card-head {
                display: flex;
                align-items: center;
                gap: 8px;
                margin-bottom: 12px;

                .dim-dot {
                    width: 7px;
                    height: 7px;
                    border-radius: 2px;
                    background: var(--dim-color, #6366f1);
                }

                .dim-title {
                    margin: 0;
                    font-size: 13px;
                    font-weight: 600;
                    color: #f1f5f9;
                }

                .dim-type {
                    margin-left: auto;
                    font-size: 11px;
                    color: #64748b;
                }

                .dice-btn {
                    border: 1px solid rgba(255, 255, 255, 0.08);
                    background: #181C25;
                    border-radius: 5px;
                    padding: 2px 6px;
                    font-size: 12px;
                    line-height: 1.2;
                    cursor: pointer;
                    transition: all 0.14s ease;

                    &:hover {
                        border-color: rgba(139, 92, 246, 0.5);
                        background: rgba(139, 92, 246, 0.16);
                        transform: rotate(15deg);
                    }
                }
            }

            &.ops-sub-card {
                margin-bottom: 10px;
            }

            .ops-sub-head {
                cursor: pointer;
                user-select: none;
                margin-bottom: 0;

                .sub-chev {
                    color: #64748b;
                    font-size: 13px;
                }
            }

            .tag-pills-flow {
                margin-top: 12px;
                display: flex;
                flex-wrap: wrap;
                gap: 10px;
                align-items: center;
            }

            .dim-inline-add {
                display: inline-flex;
                align-items: center;

                .dim-inline-panel {
                    display: inline-flex;
                    align-items: center;
                    flex-wrap: wrap;
                    gap: 6px;
                    background: #181C25;
                    border: 1px dashed rgba(139, 92, 246, 0.6);
                    border-radius: 10px;
                    padding: 4px 8px;

                    .share-check {
                        display: inline-flex;
                        align-items: center;
                        gap: 4px;
                        font-size: 11.5px;
                        color: #a5b4fc;
                        cursor: pointer;
                    }

                    .author-mini-input {
                        width: 78px;
                        background: #12151C;
                        border: 1px solid rgba(255, 255, 255, 0.12);
                        border-radius: 5px;
                        padding: 3px 6px;
                        font-size: 11.5px;
                        color: #f1f5f9;
                        outline: none;
                    }

                    .inline-ok-btn {
                        border: none;
                        background: rgba(16, 185, 129, 0.22);
                        color: #6ee7b7;
                        border-radius: 5px;
                        padding: 3px 7px;
                        font-size: 12px;
                        font-weight: 700;
                        cursor: pointer;
                    }

                    .inline-cancel-btn {
                        border: none;
                        background: transparent;
                        color: #64748b;
                        font-size: 14px;
                        cursor: pointer;
                    }
                }

                .dim-inline-trigger {
                    background: transparent;
                    border: 1px dashed rgba(255, 255, 255, 0.2);
                    border-radius: 999px;
                    padding: 5px 12px;
                    font-size: 12px;
                    color: #64748b;
                    cursor: pointer;
                    transition: all 0.14s ease;

                    &:hover {
                        border-color: rgba(139, 92, 246, 0.6);
                        color: #e9d5ff;
                        background: rgba(139, 92, 246, 0.08);
                    }
                }

                .dim-inline-input {
                    min-width: 190px;
                    background: #181C25;
                    border: 1px dashed rgba(139, 92, 246, 0.75);
                    border-radius: 999px;
                    padding: 5px 12px;
                    font-size: 12px;
                    color: #f8fafc;
                    outline: none;

                    &::placeholder {
                        color: #64748b;
                    }
                }
            }

            .community-pill-wrap {
                display: inline-flex;
                align-items: center;
                gap: 4px;

                .community-pending-pill {
                    border-style: dashed;
                    border-color: rgba(56, 189, 248, 0.45);
                    background: rgba(56, 189, 248, 0.08);
                    padding-right: 8px;

                    .vote-chip {
                        font-family: "JetBrains Mono", monospace;
                        font-size: 10.5px;
                        padding: 1px 6px;
                        border-radius: 999px;
                        background: rgba(255, 255, 255, 0.08);
                        color: #94a3b8;
                        cursor: pointer;

                        &.voted {
                            background: rgba(245, 158, 11, 0.22);
                            color: #fbbf24;
                        }
                    }
                }

                .admin-inline-ops {
                    display: inline-flex;
                    gap: 2px;

                    .adm-op {
                        border: 1px solid rgba(255, 255, 255, 0.14);
                        background: #181C25;
                        color: #cbd5e1;
                        width: 20px;
                        height: 20px;
                        border-radius: 4px;
                        font-size: 11px;
                        padding: 0;
                        cursor: pointer;

                        &.ok:hover {
                            background: #10b981;
                            color: #fff;
                        }
                        &.edit:hover {
                            background: #3b82f6;
                            color: #fff;
                        }
                        &.rej:hover {
                            background: #ef4444;
                            color: #fff;
                        }
                    }
                }
            }

            .reroll-pending-btn {
                border: 1px dashed rgba(56, 189, 248, 0.35);
                background: transparent;
                color: #7dd3fc;
                font-size: 11px;
                padding: 4px 9px;
                border-radius: 999px;
                cursor: pointer;

                &:hover {
                    background: rgba(56, 189, 248, 0.12);
                }
            }

            .fold-toggle-btn {
                background: rgba(255, 255, 255, 0.04);
                border: 1px solid rgba(255, 255, 255, 0.08);
                border-radius: 999px;
                padding: 5px 12px;
                font-size: 11.5px;
                color: #94a3b8;
                cursor: pointer;
                transition: all 0.14s ease;

                &:hover {
                    background: rgba(255, 255, 255, 0.08);
                    color: #f1f5f9;
                }
            }

            .tag-pill-wrap {
                position: relative;
                display: inline-flex;
                animation: pillRipplePop 0.26s cubic-bezier(0.22, 1, 0.36, 1) both;
                animation-delay: min(calc(var(--pill-index, 0) * 18ms), 260ms);

                .pill-crud {
                    position: absolute;
                    top: -7px;
                    right: -5px;
                    display: none;
                    gap: 3px;
                    z-index: 5;

                    .crud-btn {
                        width: 17px;
                        height: 17px;
                        border-radius: 50%;
                        border: 1px solid rgba(255, 255, 255, 0.18);
                        background: #181C25;
                        color: #cbd5e1;
                        font-size: 10px;
                        line-height: 15px;
                        text-align: center;
                        padding: 0;
                        cursor: pointer;

                        &:hover {
                            background: #334155;
                            color: #fff;
                        }
                        &.del:hover {
                            background: #ef4444;
                            border-color: #ef4444;
                        }
                    }
                }

                &:hover .pill-crud {
                    display: inline-flex;
                }
            }

            .tag-pill {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                background: var(--pa-glass-pill);
                backdrop-filter: blur(12px) saturate(160%);
                -webkit-backdrop-filter: blur(12px) saturate(160%);
                border: 1px solid var(--pa-border-subtle);
                border-radius: 999px;
                padding: 6px 14px;
                color: var(--pa-text-3);
                font-size: 12.5px;
                font-weight: 500;
                cursor: pointer;
                transition: all 0.2s cubic-bezier(0.22, 1, 0.36, 1);

                &:hover:not(:disabled) {
                    background: var(--pa-glass-pill-hover);
                    border-color: var(--pa-border-strong);
                    color: var(--pa-text-1);
                    transform: translateY(-1px);
                }

                &:active:not(:disabled) {
                    transform: scale(0.95);
                }

                &.selected {
                    background: linear-gradient(135deg, rgba(56, 189, 248, 0.22), rgba(168, 85, 247, 0.22));
                    border-color: var(--dim-color, #38bdf8);
                    color: #ffffff;
                    box-shadow:
                        inset 0 1px 0 0 rgba(255, 255, 255, 0.22),
                        0 0 16px rgba(139, 92, 246, 0.28);
                }

                &.recommended {
                    border-color: rgba(245, 158, 11, 0.45);
                    background: rgba(245, 158, 11, 0.08);
                }

                &.disabled {
                    opacity: 0.38;
                    cursor: not-allowed;
                }

                .pill-rec {
                    font-size: 10px;
                    padding: 1px 5px;
                    border-radius: 4px;
                    background: rgba(245, 158, 11, 0.22);
                    color: #fbbf24;
                    font-weight: 700;
                }

                .pill-custom-dot {
                    width: 5px;
                    height: 5px;
                    border-radius: 50%;
                    background: #a855f7;
                }

                .pill-lock {
                    font-size: 11px;
                    color: #64748b;
                    display: inline-flex;
                }
            }
        }

        .empty-search {
            background: #12151C;
            border: 1px dashed rgba(255, 255, 255, 0.1);
            border-radius: 10px;
            padding: 32px 20px;
            text-align: center;
            color: #64748b;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 8px;

            .empty-icon {
                font-size: 26px;
                color: #475569;
                opacity: 0.7;
            }
            .empty-title {
                font-size: 13.5px;
                font-weight: 600;
                color: #94a3b8;
            }
            .empty-sub {
                font-size: 12px;
                color: #64748b;
            }
            .empty-reset-btn {
                margin-top: 4px;
                background: #181C25;
                border: 1px solid rgba(255, 255, 255, 0.1);
                color: #cbd5e1;
                font-size: 12px;
                padding: 5px 12px;
                border-radius: 6px;
                cursor: pointer;
                &:hover {
                    border-color: rgba(139, 92, 246, 0.5);
                    color: #fff;
                }
            }
        }
    }

    /* 3. 第 3 栏：独立全局通用补充库悬浮玻璃岛 (350px / xl 380px) */
    .global-island {
        width: 350px;
        flex: none;
        position: relative;
        display: flex;
        flex-direction: column;
        height: 100%;
        background: var(--pa-glass-island);
        backdrop-filter: blur(28px) saturate(185%);
        -webkit-backdrop-filter: blur(28px) saturate(185%);
        border: 1px solid var(--pa-border);
        border-radius: 22px;
        box-shadow:
            inset 0 1px 0 0 var(--pa-inset-highlight),
            var(--pa-shadow-island);
        overflow: hidden;

        @media screen and (min-width: 1480px) {
            width: 380px;
        }

        .global-island-head {
            flex: none;
            padding: 13px 16px 10px;
            border-bottom: 1px solid var(--pa-border-subtle);
            display: flex;
            flex-direction: column;
            gap: 9px;

            .gih-title-row {
                display: flex;
                align-items: center;
                gap: 8px;

                .track-badge.track2 {
                    font-size: 10.5px;
                    font-weight: 700;
                    padding: 2px 8px;
                    border-radius: 999px;
                    background: rgba(56, 189, 248, 0.16);
                    border: 1px solid rgba(56, 189, 248, 0.35);
                    color: #7dd3fc;
                }

                .gih-title {
                    font-size: 13px;
                    font-weight: 700;
                    color: var(--pa-text-1);
                }

                .gih-meta {
                    margin-left: auto;
                    font-size: 11px;
                    color: var(--pa-text-muted);
                    font-family: "JetBrains Mono", monospace;
                }
            }

            .global-tabs {
                display: flex;
                flex-wrap: wrap;
                gap: 6px;
            }
        }

        .global-scroll {
            flex: 1;
            min-height: 0;
            overflow-y: auto;
            padding: 14px 16px;
            display: flex;
            flex-direction: column;
            gap: 12px;

            .dimensions-stack {
                display: flex;
                flex-direction: column;
                gap: 12px;
            }

            .ops-cat-group {
                display: flex;
                flex-direction: column;
                gap: 12px;
            }

            .dim-card {
                padding: 14px 16px;
            }
        }
    }

    /* 4. 第 4 栏：输出检视台悬浮玻璃岛 (390px / xl 410px) */
    .right-inspector {
        width: 390px;
        flex: none;
        position: relative;
        background: var(--pa-glass-island);
        backdrop-filter: blur(28px) saturate(185%);
        -webkit-backdrop-filter: blur(28px) saturate(185%);
        border: 1px solid var(--pa-border);
        border-radius: 22px;
        box-shadow:
            inset 0 1px 0 0 var(--pa-inset-highlight),
            var(--pa-shadow-island);
        display: flex;
        flex-direction: column;
        height: 100%;
        overflow-y: auto;
        padding: 14px;
        gap: 10px;

        @media screen and (min-width: 1480px) {
            width: 410px;
        }

        @media screen and (max-width: 1080px) {
            width: 100%;
            height: auto;
        }

        .inspector-capsules .glass-capsule-list {
            max-height: 148px;
            overflow-y: auto;
            padding-right: 2px;
        }

        .ins-btn-ai {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            background: var(--pa-glass-pill);
            border: 1px solid var(--pa-border-subtle);
            color: var(--pa-text-3);
            font-size: 11px;
            font-weight: 600;
            padding: 4px 8px;
            border-radius: 999px;
            cursor: pointer;
            transition: all 0.2s ease;

            &:hover {
                border-color: rgba(56, 189, 248, 0.45);
                color: var(--pa-text-1);
            }

            &.active {
                background: linear-gradient(135deg, rgba(56, 189, 248, 0.22), rgba(168, 85, 247, 0.22));
                border-color: rgba(167, 139, 250, 0.55);
                color: #e0f2fe;
                box-shadow: 0 0 12px rgba(139, 92, 246, 0.25);
            }
        }

        /* 第二段：中文自然语言描述台 */
        .inspector-nl-bridge {
            background: var(--pa-glass-card);
            border: 1px solid var(--pa-border-subtle);
            border-radius: 16px;
            padding: 10px 12px;
            display: flex;
            flex-direction: column;
            gap: 8px;

            .nl-head {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 6px;

                .nl-title {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    font-size: 12px;
                    font-weight: 700;
                    color: var(--pa-text-2);

                    .nl-engine-badge {
                        font-size: 10px;
                        font-weight: 600;
                        padding: 1px 6px;
                        border-radius: 999px;
                        background: rgba(148, 163, 184, 0.16);
                        color: var(--pa-text-muted);

                        &.ai {
                            background: rgba(168, 85, 247, 0.22);
                            color: #e9d5ff;
                        }
                    }
                }

                .compose-zh-btn {
                    display: inline-flex;
                    align-items: center;
                    gap: 4px;
                    background: linear-gradient(135deg, rgba(168, 85, 247, 0.26), rgba(56, 189, 248, 0.22));
                    border: 1px solid rgba(167, 139, 250, 0.5);
                    color: #f3e8ff;
                    font-size: 11.5px;
                    font-weight: 600;
                    padding: 4px 10px;
                    border-radius: 999px;
                    cursor: pointer;
                    transition: all 0.2s ease;

                    &:hover:not(:disabled) {
                        background: linear-gradient(135deg, rgba(168, 85, 247, 0.4), rgba(56, 189, 248, 0.34));
                        transform: translateY(-1px);
                    }

                    &:active:not(:disabled) {
                        transform: scale(0.95);
                    }

                    &:disabled {
                        opacity: 0.45;
                        cursor: not-allowed;
                    }
                }
            }

            .nl-textarea {
                width: 100%;
                min-height: 200px;
                max-height: 360px;
                resize: vertical;
                background: var(--pa-glass-input);
                border: 1px solid var(--pa-border-subtle);
                border-radius: 10px;
                padding: 10px 12px;
                font-size: 13px;
                line-height: 1.65;
                color: var(--pa-text-1);
                outline: none;
                font-family: inherit;
                box-sizing: border-box;

                &:focus {
                    border-color: rgba(167, 139, 250, 0.6);
                }

                &::placeholder {
                    color: var(--pa-text-dim);
                }
            }

            &.neg-nl-bridge {
                .neg-title {
                    color: #fda4af;
                }
                .neg-head-right {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    font-size: 11px;
                    color: var(--pa-text-muted);
                }
                .neg-presets-row {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 6px;
                    margin: 2px 0 6px;
                }
                .neg-preset-btn {
                    display: inline-flex;
                    align-items: center;
                    gap: 4px;
                    padding: 4px 10px;
                    border-radius: 999px;
                    border: 1px solid rgba(244, 63, 94, 0.28);
                    background: rgba(244, 63, 94, 0.08);
                    color: #fecdd3;
                    font-size: 11.5px;
                    font-weight: 500;
                    cursor: pointer;
                    transition: all 0.18s ease;
                    &:hover {
                        background: rgba(244, 63, 94, 0.18);
                        border-color: rgba(244, 63, 94, 0.55);
                        color: #fff;
                    }
                    &.active {
                        background: linear-gradient(135deg, rgba(244, 63, 94, 0.38), rgba(225, 29, 72, 0.32));
                        border-color: rgba(251, 113, 133, 0.8);
                        color: #fff;
                        box-shadow: 0 0 12px rgba(244, 63, 94, 0.25);
                    }
                }
                .neg-nl-textarea {
                    min-height: 92px;
                    max-height: 180px;
                    border-color: rgba(244, 63, 94, 0.28);
                    &:focus {
                        border-color: rgba(244, 63, 94, 0.65);
                    }
                }
            }
        }

        .inspector-output-compact {
            .out-bar-two-col {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 8px;
            }
            .out-primary-btn {
                justify-content: center;
                padding: 9px 10px;
                font-size: 12.5px;
                border-radius: 10px;
            }
            .out-backend-bar {
                display: flex;
                align-items: center;
                justify-content: space-between;
                margin-top: 6px;
                font-size: 11px;
                color: var(--pa-text-muted);
            }
            .out-peek-btn {
                background: transparent;
                border: 1px dashed var(--pa-border);
                border-radius: 6px;
                padding: 2px 8px;
                color: #7dd3fc;
                font-size: 11px;
                cursor: pointer;
                &:hover {
                    border-color: #38bdf8;
                }
            }
        }

        .compile-nl-btn {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            background: rgba(56, 189, 248, 0.16);
            border: 1px solid rgba(56, 189, 248, 0.42);
            color: #bae6fd;
            font-size: 11px;
            font-weight: 600;
            padding: 4px 9px;
            border-radius: 999px;
            cursor: pointer;
            transition: all 0.2s ease;
            white-space: nowrap;

            &:hover:not(:disabled) {
                background: rgba(56, 189, 248, 0.28);
                color: #fff;
            }

            &:active:not(:disabled) {
                transform: scale(0.95);
            }

            &:disabled {
                opacity: 0.45;
                cursor: not-allowed;
            }
        }

        &::-webkit-scrollbar {
            width: 4px;
        }
        &::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.1);
            border-radius: 4px;
        }

        .inspector-head {
            display: flex;
            align-items: center;
            justify-content: space-between;

            .ins-title {
                font-size: 13px;
                font-weight: 700;
                color: #f1f5f9;
            }

            .ins-head-actions {
                display: flex;
                align-items: center;
                gap: 6px;

                .ins-btn-history {
                    display: inline-flex;
                    align-items: center;
                    gap: 3px;
                    background: #181C25;
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    color: #cbd5e1;
                    font-size: 11px;
                    font-weight: 600;
                    padding: 4px 8px;
                    border-radius: 6px;
                    cursor: pointer;

                    &:hover,
                    &.active {
                        border-color: rgba(56, 189, 248, 0.5);
                        color: #7dd3fc;
                    }
                }

                .ins-btn-star {
                    display: inline-flex;
                    align-items: center;
                    gap: 4px;
                    background: rgba(245, 158, 11, 0.14);
                    border: 1px solid rgba(245, 158, 11, 0.32);
                    color: #fbbf24;
                    font-size: 11.5px;
                    font-weight: 600;
                    padding: 4px 9px;
                    border-radius: 6px;
                    cursor: pointer;

                    &:disabled {
                        opacity: 0.4;
                        cursor: not-allowed;
                    }
                }

                .ins-btn-clear {
                    display: inline-flex;
                    align-items: center;
                    gap: 4px;
                    background: rgba(244, 63, 94, 0.12);
                    border: 1px solid rgba(244, 63, 94, 0.28);
                    color: #fda4af;
                    font-size: 11.5px;
                    font-weight: 600;
                    padding: 4px 8px;
                    border-radius: 6px;
                    cursor: pointer;

                    &:hover {
                        background: rgba(244, 63, 94, 0.24);
                        color: #fff;
                    }
                }
            }
        }

        .history-drawer {
            background: #181C25;
            border: 1px solid rgba(56, 189, 248, 0.25);
            border-radius: 10px;
            padding: 10px;
            display: flex;
            flex-direction: column;
            gap: 8px;
            max-height: 260px;
            overflow-y: auto;

            .hd-head {
                display: flex;
                align-items: center;
                justify-content: space-between;
                font-size: 11.5px;
                font-weight: 700;
                color: #7dd3fc;

                .hd-actions {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                }

                .hd-clear {
                    border: none;
                    background: rgba(244, 63, 94, 0.14);
                    color: #fda4af;
                    font-size: 11px;
                    padding: 2px 7px;
                    border-radius: 4px;
                    cursor: pointer;
                }

                .hd-close {
                    border: none;
                    background: transparent;
                    color: #94a3b8;
                    font-size: 16px;
                    cursor: pointer;
                }
            }

            .hd-list {
                display: flex;
                flex-direction: column;
                gap: 6px;
            }

            .hd-item {
                background: #12151C;
                border: 1px solid rgba(255, 255, 255, 0.06);
                border-radius: 7px;
                padding: 8px;
                display: flex;
                flex-direction: column;
                gap: 5px;

                .hd-meta {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    font-size: 11px;

                    .hd-anchor {
                        color: #e2e8f0;
                        font-weight: 600;
                        overflow: hidden;
                        text-overflow: ellipsis;
                        white-space: nowrap;
                        flex: 1;
                    }

                    .hd-mode {
                        font-family: "JetBrains Mono", monospace;
                        font-size: 10px;
                        padding: 1px 4px;
                        border-radius: 3px;
                        background: rgba(139, 92, 246, 0.2);
                        color: #c4b5fd;
                    }

                    .hd-time {
                        font-family: "JetBrains Mono", monospace;
                        font-size: 10px;
                        color: #64748b;
                    }
                }

                .hd-prompt {
                    font-family: "JetBrains Mono", monospace;
                    font-size: 11px;
                    color: #94a3b8;
                    display: -webkit-box;
                    -webkit-line-clamp: 2;
                    -webkit-box-orient: vertical;
                    overflow: hidden;
                }

                .hd-btns {
                    display: flex;
                    gap: 6px;
                    justify-content: flex-end;

                    .hd-btn {
                        border: 1px solid rgba(255, 255, 255, 0.1);
                        background: #181C25;
                        color: #cbd5e1;
                        font-size: 11px;
                        padding: 3px 8px;
                        border-radius: 5px;
                        cursor: pointer;

                        &.restore {
                            border-color: rgba(16, 185, 129, 0.35);
                            background: rgba(16, 185, 129, 0.14);
                            color: #6ee7b7;
                        }
                    }
                }
            }

            .hd-empty {
                font-size: 11.5px;
                color: #64748b;
                text-align: center;
                padding: 10px 0;
            }
        }

        .translate-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            background: #181C25;
            border: 1px solid rgba(255, 255, 255, 0.06);
            border-radius: 8px;
            padding: 6px 10px;

            .tr-label {
                display: inline-flex;
                align-items: center;
                gap: 5px;
                font-size: 11.5px;
                color: #94a3b8;
                font-weight: 600;
            }

            .tr-select {
                background: #12151C;
                border: 1px solid rgba(255, 255, 255, 0.08);
                border-radius: 5px;
                padding: 3px 7px;
                font-size: 11.5px;
                color: #e2e8f0;
                outline: none;
                cursor: pointer;
            }
        }

        .inspector-capsules {
            background: #181C25;
            border: 1px solid rgba(255, 255, 255, 0.06);
            border-radius: 10px;
            padding: 10px;
            display: flex;
            flex-direction: column;
            gap: 10px;

            .sub-hint {
                font-size: 11px;
                color: #64748b;
            }

            .glass-capsule-list {
                display: flex;
                flex-wrap: wrap;
                gap: 6px;
                max-height: 220px;
                overflow-y: auto;
            }

            .glass-capsule {
                display: inline-flex;
                align-items: center;
                gap: 5px;
                border: 1px solid;
                border-radius: 6px;
                padding: 4px 7px;
                font-size: 12px;
                font-weight: 500;
                cursor: grab;
                user-select: none;
                backdrop-filter: blur(8px);
                transition: opacity 0.14s ease, transform 0.14s ease;

                &:hover {
                    transform: translateY(-1px);
                }

                &.disabled {
                    opacity: 0.38;
                    text-decoration: line-through;
                }

                &.dragging {
                    opacity: 0.5;
                }

                &.wildcard {
                    box-shadow: 0 0 0 1px rgba(56, 189, 248, 0.55);
                }

                &.has-conflict {
                    box-shadow: 0 0 0 1px rgba(245, 158, 11, 0.65);
                }

                .gc-warn {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    width: 15px;
                    height: 15px;
                    border-radius: 50%;
                    background: #f59e0b;
                    color: #0b0d11;
                    font-size: 10.5px;
                    font-weight: 800;
                    flex: none;
                    cursor: help;
                }

                .gc-dice {
                    font-size: 10px;
                    opacity: 0.55;

                    &.active {
                        opacity: 1;
                        background: rgba(56, 189, 248, 0.35) !important;
                    }
                }

                .gc-bilingual {
                    display: inline-flex;
                    align-items: center;
                    gap: 4px;

                    .gc-en {
                        font-family: "JetBrains Mono", monospace;
                        font-size: 11.5px;
                        max-width: 145px;
                        overflow: hidden;
                        text-overflow: ellipsis;
                        white-space: nowrap;
                    }

                    .gc-sep {
                        opacity: 0.45;
                    }
                }

                .gc-zh {
                    max-width: 140px;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }

                .gc-weight {
                    font-family: "JetBrains Mono", monospace;
                    font-size: 10.5px;
                    font-weight: 700;
                    background: rgba(255, 255, 255, 0.14);
                    padding: 0 4px;
                    border-radius: 3px;
                }

                .gc-ctrl {
                    display: inline-flex;
                    gap: 2px;

                    .gc-btn {
                        border: none;
                        background: rgba(255, 255, 255, 0.1);
                        color: inherit;
                        width: 16px;
                        height: 16px;
                        line-height: 15px;
                        text-align: center;
                        border-radius: 3px;
                        font-size: 11px;
                        padding: 0;
                        cursor: pointer;

                        &:hover {
                            background: rgba(255, 255, 255, 0.25);
                        }
                        &.rm:hover {
                            background: #ef4444;
                            color: #fff;
                        }
                    }
                }
            }

            .capsules-placeholder {
                font-size: 12px;
                color: #475569;
                padding: 8px 0;
            }

            .inline-dashed-wrap {
                display: inline-flex;
                align-items: center;

                .inline-dashed-trigger {
                    display: inline-flex;
                    align-items: center;
                    gap: 4px;
                    background: transparent;
                    border: 1px dashed rgba(255, 255, 255, 0.22);
                    border-radius: 6px;
                    padding: 4px 10px;
                    font-size: 11.5px;
                    color: #94a3b8;
                    cursor: pointer;
                    transition: all 0.14s ease;

                    &:hover {
                        border-color: rgba(168, 85, 247, 0.6);
                        color: #e9d5ff;
                        background: rgba(168, 85, 247, 0.08);
                    }
                }

                .inline-dashed-input {
                    min-width: 210px;
                    background: #12151C;
                    border: 1px dashed rgba(168, 85, 247, 0.7);
                    border-radius: 6px;
                    padding: 4px 9px;
                    font-size: 12px;
                    color: #f8fafc;
                    outline: none;

                    &::placeholder {
                        color: #64748b;
                    }
                }
            }
        }

        .inspector-output {
            background: #0B0D11;
            border: 1px solid rgba(255, 255, 255, 0.06);
            border-radius: 10px;
            padding: 10px 12px;
            display: flex;
            flex-direction: column;
            gap: 10px;

            .out-bar {
                display: flex;
                align-items: center;
                flex-wrap: wrap;
                gap: 6px;

                .mode-pills {
                    display: inline-flex;
                    background: rgba(255, 255, 255, 0.05);
                    border: 1px solid rgba(255, 255, 255, 0.08);
                    padding: 2px;
                    border-radius: 999px;

                    .m-pill {
                        border: none;
                        background: transparent;
                        color: #94a3b8;
                        font-size: 11.5px;
                        font-weight: 600;
                        padding: 4px 11px;
                        border-radius: 999px;
                        cursor: pointer;
                        transition: all 0.2s cubic-bezier(0.22, 1, 0.36, 1);

                        &:active {
                            transform: scale(0.95);
                        }

                        &.active {
                            background: linear-gradient(135deg, rgba(56, 189, 248, 0.25), rgba(139, 92, 246, 0.25));
                            color: #ffffff;
                            box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2);
                        }
                    }
                }

                .out-chars {
                    margin-left: auto;
                    font-family: "JetBrains Mono", monospace;
                    font-size: 11px;
                    color: #475569;
                }

                .roll-btn {
                    border: 1px solid rgba(56, 189, 248, 0.35);
                    background: rgba(56, 189, 248, 0.14);
                    color: #7dd3fc;
                    font-size: 11px;
                    font-weight: 600;
                    padding: 4px 8px;
                    border-radius: 6px;
                    cursor: pointer;

                    &:hover {
                        background: rgba(56, 189, 248, 0.25);
                    }
                }

                .copy-btn {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    white-space: nowrap;
                    flex-shrink: 0;
                    border: 1px solid rgba(56, 189, 248, 0.5);
                    background: linear-gradient(135deg, #06b6d4, #3b82f6);
                    color: #ffffff;
                    font-size: 11.5px;
                    font-weight: 600;
                    padding: 6px 13px;
                    border-radius: 999px;
                    cursor: pointer;
                    box-shadow:
                        inset 0 1px 0 rgba(255, 255, 255, 0.3),
                        0 4px 16px rgba(56, 189, 248, 0.32);
                    transition: all 0.2s cubic-bezier(0.22, 1, 0.36, 1);

                    &:hover:not(:disabled) {
                        filter: brightness(1.1);
                        box-shadow:
                            inset 0 1px 0 rgba(255, 255, 255, 0.35),
                            0 6px 20px rgba(56, 189, 248, 0.45);
                    }

                    &:active:not(:disabled) {
                        transform: scale(0.95);
                    }

                    &.copied {
                        background: linear-gradient(135deg, #10b981, #059669);
                        border-color: rgba(16, 185, 129, 0.5);
                        color: #fff;
                    }
                    &.disabled {
                        opacity: 0.4;
                        cursor: not-allowed;
                    }
                }
            }

            .out-preview {
                font-family: "JetBrains Mono", monospace;
                font-size: 12px;
                line-height: 1.55;
                color: #86efac;
                word-break: break-word;
                max-height: 180px;
                overflow-y: auto;

                &.empty {
                    color: #475569;
                    font-style: italic;
                }
            }

            .wildcard-roll-box {
                border-top: 1px dashed rgba(56, 189, 248, 0.25);
                padding-top: 8px;
                display: flex;
                flex-direction: column;
                gap: 4px;

                .roll-tag {
                    align-self: flex-start;
                    font-size: 10px;
                    font-weight: 700;
                    padding: 1px 6px;
                    border-radius: 4px;
                    background: rgba(56, 189, 248, 0.18);
                    color: #7dd3fc;
                }

                .roll-text {
                    font-family: "JetBrains Mono", monospace;
                    font-size: 11.5px;
                    line-height: 1.5;
                    color: #bae6fd;
                    word-break: break-word;
                }
            }
        }

        .inspector-negative {
            background: #0B0D11;
            border: 1px solid rgba(244, 63, 94, 0.24);
            border-radius: 10px;
            overflow: hidden;

            .neg-bar {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 6px;
                padding: 8px 12px;
                background: rgba(244, 63, 94, 0.06);
                cursor: pointer;
                user-select: none;

                .neg-left {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    font-size: 12px;
                    font-weight: 600;
                    color: #fda4af;

                    .neg-cnt {
                        font-family: "JetBrains Mono", monospace;
                        font-size: 10.5px;
                        color: #94a3b8;
                    }
                }

                .neg-right-actions {
                    display: flex;
                    align-items: center;
                    gap: 8px;

                    .auto-neg-toggle {
                        display: inline-flex;
                        align-items: center;
                        gap: 4px;
                        font-size: 11px;
                        color: #cbd5e1;
                        cursor: pointer;
                    }
                }

                .copy-neg {
                    border: 1px solid rgba(244, 63, 94, 0.35);
                    background: rgba(244, 63, 94, 0.14);
                    color: #fecdd3;
                    font-size: 11px;
                    font-weight: 600;
                    padding: 3px 8px;
                    border-radius: 5px;
                    cursor: pointer;

                    &.copied {
                        border-color: rgba(59, 130, 246, 0.4);
                        background: rgba(59, 130, 246, 0.2);
                        color: #93c5fd;
                    }
                    &.disabled {
                        opacity: 0.4;
                        cursor: not-allowed;
                    }
                }
            }

            .neg-workspace {
                padding: 10px 12px;
                border-top: 1px solid rgba(244, 63, 94, 0.12);
                display: flex;
                flex-direction: column;
                gap: 8px;

                .flux-neg-hint {
                    font-size: 11px;
                    color: #94a3b8;
                    background: rgba(255, 255, 255, 0.04);
                    padding: 4px 8px;
                    border-radius: 5px;
                }

                .neg-presets-row {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 5px;

                    .neg-preset-btn {
                        border: 1px solid rgba(244, 63, 94, 0.22);
                        background: #181C25;
                        color: #fda4af;
                        font-size: 11px;
                        padding: 3px 8px;
                        border-radius: 6px;
                        cursor: pointer;
                        transition: all 0.14s ease;

                        &:hover {
                            border-color: rgba(244, 63, 94, 0.5);
                        }

                        &.active {
                            background: rgba(244, 63, 94, 0.22);
                            border-color: rgba(244, 63, 94, 0.65);
                            color: #fff;
                        }
                    }
                }

                .neg-capsule-list {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 6px;
                    align-items: center;
                }

                .neg-glass-capsule {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    background: rgba(244, 63, 94, 0.14);
                    border: 1px solid rgba(244, 63, 94, 0.34);
                    color: #fecdd3;
                    border-radius: 6px;
                    padding: 3px 7px;
                    font-size: 11.5px;
                    cursor: pointer;
                    user-select: none;

                    &.disabled {
                        opacity: 0.38;
                        text-decoration: line-through;
                    }

                    .ng-label {
                        max-width: 140px;
                        overflow: hidden;
                        text-overflow: ellipsis;
                        white-space: nowrap;
                    }

                    .ng-weight {
                        font-family: "JetBrains Mono", monospace;
                        font-size: 10px;
                        font-weight: 700;
                        background: rgba(255, 255, 255, 0.14);
                        padding: 0 4px;
                        border-radius: 3px;
                    }

                    .ng-ctrl {
                        display: inline-flex;
                        gap: 2px;

                        .ng-btn {
                            border: none;
                            background: rgba(255, 255, 255, 0.12);
                            color: inherit;
                            width: 15px;
                            height: 15px;
                            line-height: 14px;
                            text-align: center;
                            border-radius: 3px;
                            font-size: 10.5px;
                            padding: 0;
                            cursor: pointer;

                            &.rm:hover {
                                background: #ef4444;
                                color: #fff;
                            }
                        }
                    }
                }

                .neg-auto-chip {
                    font-size: 10.5px;
                    padding: 2px 7px;
                    border-radius: 999px;
                    background: rgba(244, 63, 94, 0.08);
                    border: 1px dashed rgba(244, 63, 94, 0.25);
                    color: #fda4af;
                    cursor: help;
                }

                .neg-inline-wrap {
                    display: inline-flex;

                    .neg-inline-trigger {
                        background: transparent;
                        border: 1px dashed rgba(244, 63, 94, 0.35);
                        border-radius: 6px;
                        padding: 3px 8px;
                        font-size: 11px;
                        color: #fda4af;
                        cursor: pointer;

                        &:hover {
                            background: rgba(244, 63, 94, 0.1);
                        }
                    }

                    .neg-inline-input {
                        min-width: 190px;
                        background: #12151C;
                        border: 1px dashed rgba(244, 63, 94, 0.65);
                        border-radius: 6px;
                        padding: 3px 8px;
                        font-size: 11.5px;
                        color: #f8fafc;
                        outline: none;
                    }
                }
            }

            .neg-preview {
                padding: 8px 10px;
                background: #12151C;
                border-radius: 6px;
                border: 1px solid rgba(244, 63, 94, 0.14);
                font-family: "JetBrains Mono", monospace;
                font-size: 11px;
                line-height: 1.5;
                color: #fda4af;
                word-break: break-word;
                max-height: 110px;
                overflow-y: auto;

                &.empty {
                    color: #475569;
                    font-style: italic;
                }
            }
        }
    }

    .recipe-palette-backdrop {
        z-index: 9999;
        background: rgba(3, 6, 14, 0.68);
        backdrop-filter: blur(10px);
    }

    .recipe-palette-card {
        max-width: 760px;
        max-height: 82vh;
        display: flex;
        flex-direction: column;
        background: rgba(15, 20, 32, 0.92);
        backdrop-filter: blur(32px) saturate(180%);
        -webkit-backdrop-filter: blur(32px) saturate(180%);
        border: 1px solid rgba(255, 255, 255, 0.14);
        border-radius: 20px;
        box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.18),
            0 28px 70px rgba(0, 0, 0, 0.72);

        .rp-search-header {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 14px 18px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);

            .rp-search-icon {
                color: #38bdf8;
                font-size: 16px;
                flex: none;
            }

            .rp-search-input {
                flex: 1;
                min-width: 0;
                background: transparent;
                border: none;
                outline: none;
                font-size: 13.5px;
                color: #f8fafc;

                &::placeholder {
                    color: #64748b;
                }
            }

            .rp-esc-hint {
                font-family: "JetBrains Mono", monospace;
                font-size: 10.5px;
                color: #64748b;
                border: 1px solid rgba(255, 255, 255, 0.12);
                border-radius: 5px;
                padding: 1px 6px;
            }

            .modal-close {
                background: transparent;
                border: none;
                color: #94a3b8;
                font-size: 20px;
                line-height: 1;
                cursor: pointer;
                padding: 0 4px;
                &:hover {
                    color: #fff;
                }
            }
        }

        .rp-body {
            flex: 1;
            min-height: 0;
            overflow-y: auto;
            padding: 16px 18px 20px;
            display: flex;
            flex-direction: column;
            gap: 18px;
        }

        .rp-section {
            display: flex;
            flex-direction: column;
            gap: 10px;

            .rp-sec-head {
                display: flex;
                align-items: center;
                gap: 8px;

                .rp-sec-title {
                    font-size: 12.5px;
                    font-weight: 700;
                    color: #e2e8f0;
                }

                .rp-sec-count {
                    font-family: "JetBrains Mono", monospace;
                    font-size: 10.5px;
                    color: #7dd3fc;
                    background: rgba(56, 189, 248, 0.14);
                    padding: 1px 7px;
                    border-radius: 999px;
                }
            }

            .rp-grid {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 10px;

                @media screen and (max-width: 640px) {
                    grid-template-columns: 1fr;
                }
            }

            .rp-card {
                background: rgba(255, 255, 255, 0.045);
                border: 1px solid rgba(255, 255, 255, 0.09);
                border-radius: 14px;
                padding: 12px 14px;
                cursor: pointer;
                display: flex;
                flex-direction: column;
                gap: 8px;
                transition: all 0.2s cubic-bezier(0.22, 1, 0.36, 1);

                &:hover {
                    transform: translateY(-2px);
                    background: rgba(56, 189, 248, 0.1);
                    border-color: rgba(56, 189, 248, 0.45);
                    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.32);
                }

                &:active {
                    transform: scale(0.98);
                }

                &.active {
                    background: linear-gradient(135deg, rgba(56, 189, 248, 0.18), rgba(168, 85, 247, 0.18));
                    border-color: rgba(167, 139, 250, 0.65);
                }

                .rp-card-top {
                    display: flex;
                    align-items: flex-start;
                    justify-content: space-between;
                    gap: 8px;

                    .rp-card-title {
                        font-size: 13px;
                        font-weight: 600;
                        color: #f8fafc;
                        line-height: 1.35;
                    }

                    .rp-card-right {
                        display: inline-flex;
                        align-items: center;
                        gap: 6px;
                        flex: none;
                    }

                    .rp-model-badge {
                        flex: none;
                        font-family: "JetBrains Mono", monospace;
                        font-size: 10px;
                        font-weight: 700;
                        padding: 2px 7px;
                        border-radius: 999px;
                        background: rgba(56, 189, 248, 0.16);
                        color: #7dd3fc;
                        border: 1px solid rgba(56, 189, 248, 0.35);

                        &.flux {
                            background: rgba(168, 85, 247, 0.18);
                            color: #e9d5ff;
                            border-color: rgba(168, 85, 247, 0.42);
                        }
                    }

                    .rp-del-btn {
                        width: 22px;
                        height: 22px;
                        padding: 0;
                        border-radius: 6px;
                        border: 1px solid rgba(244, 63, 94, 0.25);
                        background: rgba(244, 63, 94, 0.12);
                        color: #fda4af;
                        display: inline-flex;
                        align-items: center;
                        justify-content: center;
                        cursor: pointer;

                        &:hover {
                            background: #ef4444;
                            border-color: #ef4444;
                            color: #fff;
                        }
                    }
                }

                .rp-chips {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 5px;

                    .rp-chip {
                        font-size: 11px;
                        color: #cbd5e1;
                        background: rgba(255, 255, 255, 0.06);
                        border: 1px solid rgba(255, 255, 255, 0.08);
                        border-radius: 999px;
                        padding: 2px 8px;
                    }
                }
            }

            .rp-empty {
                font-size: 12px;
                color: #64748b;
                padding: 12px;
                border: 1px dashed rgba(255, 255, 255, 0.1);
                border-radius: 12px;
                text-align: center;
            }
        }
    }

    /* Linear Dark 弹窗 */
    .modal-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.72);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 200;
        padding: 16px;
    }

    .modal-card {
        width: 100%;
        max-width: 600px;
        background: #12151C;
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 12px;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7);
        overflow: hidden;
        color: #f1f5f9;

        &.modal-card-sm {
            max-width: 420px;
        }

        .modal-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 14px 18px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.06);

            h3 {
                margin: 0;
                font-size: 14.5px;
                font-weight: 700;
            }

            .modal-close {
                border: none;
                background: transparent;
                color: #64748b;
                font-size: 20px;
                cursor: pointer;

                &:hover {
                    color: #fff;
                }
            }
        }

        .modal-body {
            padding: 16px 18px;
            display: flex;
            flex-direction: column;
            gap: 12px;

            .form-row-2 {
                display: grid;
                grid-template-columns: repeat(2, 1fr);
                gap: 10px;

                @media screen and (max-width: 600px) {
                    grid-template-columns: 1fr;
                }
            }

            .preset-dims-checks {
                display: flex;
                flex-wrap: wrap;
                gap: 8px;

                .dim-check-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    background: #181C25;
                    border: 1px solid rgba(255, 255, 255, 0.08);
                    border-radius: 6px;
                    padding: 5px 9px;
                    font-size: 12px;
                    color: #cbd5e1;
                    cursor: pointer;
                }
            }

            .form-row-3 {
                display: grid;
                grid-template-columns: repeat(3, 1fr);
                gap: 10px;

                @media screen and (max-width: 600px) {
                    grid-template-columns: 1fr;
                }
            }

            .form-field {
                display: flex;
                flex-direction: column;
                gap: 5px;

                label {
                    font-size: 11.5px;
                    font-weight: 600;
                    color: #94a3b8;

                    code {
                        background: #181C25;
                        padding: 1px 5px;
                        border-radius: 4px;
                        color: #38bdf8;
                    }
                }

                input,
                select,
                textarea {
                    background: #181C25;
                    border: 1px solid rgba(255, 255, 255, 0.08);
                    border-radius: 6px;
                    padding: 7px 10px;
                    font-size: 12.5px;
                    color: #f8fafc;
                    outline: none;
                    font-family: inherit;

                    &:focus {
                        border-color: rgba(139, 92, 246, 0.6);
                    }
                    &:disabled {
                        opacity: 0.55;
                    }
                }

                textarea {
                    font-family: "JetBrains Mono", monospace;
                    font-size: 12px;
                    resize: vertical;
                }
            }

            .entry-mode-switch {
                display: inline-flex;
                background: #181C25;
                padding: 3px;
                border-radius: 7px;
                align-self: flex-start;
                gap: 4px;

                button {
                    border: none;
                    background: transparent;
                    color: #94a3b8;
                    font-size: 12px;
                    font-weight: 600;
                    padding: 5px 12px;
                    border-radius: 5px;
                    cursor: pointer;

                    &.in-queue:not(.active) {
                color: #c4b5fd;

                .anc-icon {
                    color: #10b981;
                }
            }

            &.active {
                        background: #272d3b;
                        color: #f8fafc;
                    }
                }
            }

            .template-summary {
                margin: 0;
                font-size: 12px;
                color: #64748b;
                line-height: 1.5;
            }

            .dup-msg {
                margin: 0;
                font-size: 13px;
                color: #e2e8f0;
            }

            .dup-preview {
                background: #181C25;
                border: 1px solid rgba(245, 158, 11, 0.3);
                border-radius: 8px;
                padding: 10px 12px;
                font-size: 12px;
                color: #cbd5e1;
                display: flex;
                flex-direction: column;
                gap: 4px;

                code {
                    font-family: "JetBrains Mono", monospace;
                    color: #fbbf24;
                }
            }

            .admin-err {
                margin: 0;
                font-size: 12px;
                color: #fda4af;
            }

            &.admin-drawer-body {
                max-height: 60vh;
                overflow-y: auto;
            }

            .admin-pending-list {
                display: flex;
                flex-direction: column;
                gap: 8px;
            }

            .admin-pending-row {
                background: #181C25;
                border: 1px solid rgba(255, 255, 255, 0.08);
                border-radius: 8px;
                padding: 10px 12px;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                flex-wrap: wrap;

                .apr-info {
                    flex: 1;
                    min-width: 220px;

                    .apr-top {
                        display: flex;
                        align-items: center;
                        gap: 8px;
                        flex-wrap: wrap;
                        font-size: 12.5px;
                        margin-bottom: 3px;

                        .apr-meta {
                            font-family: "JetBrains Mono", monospace;
                            font-size: 10.5px;
                            color: #64748b;
                        }
                        .apr-votes {
                            font-size: 11px;
                            color: #fbbf24;
                        }
                        .apr-author {
                            font-size: 11px;
                            color: #a5b4fc;
                        }
                    }

                    .apr-en {
                        font-family: "JetBrains Mono", monospace;
                        font-size: 11px;
                        color: #94a3b8;
                    }
                }

                .apr-actions {
                    display: flex;
                    gap: 6px;

                    .adm-btn {
                        border: 1px solid rgba(255, 255, 255, 0.14);
                        background: #12151C;
                        color: #e2e8f0;
                        font-size: 11.5px;
                        font-weight: 600;
                        padding: 5px 9px;
                        border-radius: 6px;
                        cursor: pointer;

                        &.ok:hover {
                            background: #10b981;
                            border-color: #10b981;
                            color: #fff;
                        }
                        &.edit:hover {
                            background: #3b82f6;
                            border-color: #3b82f6;
                            color: #fff;
                        }
                        &.rej:hover {
                            background: #ef4444;
                            border-color: #ef4444;
                            color: #fff;
                        }
                    }
                }
            }
        }

        .modal-footer {
            display: flex;
            justify-content: flex-end;
            gap: 10px;
            padding: 12px 18px;
            border-top: 1px solid rgba(255, 255, 255, 0.06);

            .btn-secondary {
                background: transparent;
                border: 1px solid rgba(255, 255, 255, 0.12);
                color: #cbd5e1;
                padding: 6px 14px;
                border-radius: 6px;
                font-size: 12.5px;
                cursor: pointer;
            }

            .btn-primary {
                background: rgba(139, 92, 246, 0.25);
                border: 1px solid rgba(139, 92, 246, 0.5);
                color: #e9d5ff;
                padding: 6px 16px;
                border-radius: 6px;
                font-size: 12.5px;
                font-weight: 600;
                cursor: pointer;

                &:hover:not(:disabled) {
                    background: rgba(139, 92, 246, 0.4);
                    color: #fff;
                }

                &:disabled {
                    opacity: 0.45;
                    cursor: not-allowed;
                }
            }
        }
    }
}

/* 磨砂玻璃微噪点质感层 (Frosted Glass Grain) */
.glass-nav::before,
.nav-sidebar::before,
.center-canvas::before,
.global-island::before,
.right-inspector::before {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    z-index: 0;
    opacity: var(--pa-frost-noise-opacity, 0.035);
    background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
}

.glass-nav > *,
.nav-sidebar > *,
.center-canvas > *,
.global-island > *,
.right-inspector > * {
    position: relative;
    z-index: 1;
}

/* ===== macOS 三层错峰级联铺开动效 (Staggered Spring Cascade) ===== */
@keyframes anchorFanSlide {
    from {
        opacity: 0;
        transform: translateY(-8px);
    }
    to {
        opacity: 1;
        transform: translateY(0);
    }
}

@keyframes bentoCardWave {
    from {
        opacity: 0;
        transform: scale(0.95) translateY(14px);
    }
    to {
        opacity: 1;
        transform: scale(1) translateY(0);
    }
}

@keyframes pillRipplePop {
    from {
        opacity: 0;
        transform: scale(0.88);
    }
    to {
        opacity: 1;
        transform: scale(1);
    }
}

.CascadeAssistant4 {
    .bento-wave-card {
        animation: bentoCardWave 0.38s cubic-bezier(0.22, 1, 0.36, 1) both;
        animation-delay: calc(var(--stagger-index, 0) * 55ms);
    }

    .collapse-canvas-btn {
        margin-left: auto;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        background: var(--pa-glass-pill);
        border: 1px solid var(--pa-border-subtle);
        color: var(--pa-text-muted);
        font-size: 11px;
        font-weight: 600;
        padding: 3px 10px;
        border-radius: 999px;
        cursor: pointer;
        transition: all 0.2s cubic-bezier(0.22, 1, 0.36, 1);

        &:hover {
            background: var(--pa-glass-pill-hover);
            border-color: var(--pa-border-strong);
            color: var(--pa-text-1);
            transform: translateY(-1px);
        }

        &:active {
            transform: scale(0.96);
        }
    }

    .ops-sub-head {
        transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), color 0.18s ease;
        &:hover {
            transform: translateY(-1px);
        }
        &:active {
            transform: scale(0.98);
        }
    }

    /* 初始全收起沉浸态：8 大资产域快捷启动玻璃卡片矩阵 */
    .landing-scroll {
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .quick-launch-landing {
        width: 100%;
        max-width: 760px;
        margin: auto;
        padding: 12px 8px;
        display: flex;
        flex-direction: column;
        gap: 20px;

        .ql-header {
            text-align: center;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 6px;

            .ql-eyebrow {
                font-family: "JetBrains Mono", monospace;
                font-size: 10px;
                letter-spacing: 1.6px;
                color: var(--pa-accent-text);
                background: rgba(56, 189, 248, 0.12);
                border: 1px solid rgba(56, 189, 248, 0.28);
                padding: 2px 10px;
                border-radius: 999px;
            }

            .ql-title {
                margin: 2px 0 0;
                font-size: 20px;
                font-weight: 700;
                color: var(--pa-text-1);
                letter-spacing: -0.3px;
            }

            .ql-sub {
                margin: 0;
                font-size: 12.5px;
                color: var(--pa-text-muted);
            }
        }

        .ql-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;

            @media screen and (min-width: 1480px) {
                grid-template-columns: repeat(4, minmax(0, 1fr));
            }

            @media screen and (max-width: 640px) {
                grid-template-columns: 1fr;
            }
        }

        .ql-card {
            width: 100%;
            height: auto;
            min-height: 92px;
            background: var(--pa-glass-card);
            backdrop-filter: blur(18px) saturate(160%);
            -webkit-backdrop-filter: blur(18px) saturate(160%);
            border: 1px solid var(--pa-border-subtle);
            border-radius: 16px;
            padding: 14px 16px;
            text-align: left;
            cursor: pointer;
            display: flex;
            flex-direction: column;
            align-items: stretch;
            justify-content: space-between;
            gap: 10px;
            box-shadow: inset 0 1px 0 0 var(--pa-inset-highlight), var(--pa-shadow-card);
            transition: all 0.22s cubic-bezier(0.22, 1, 0.36, 1);
            animation: bentoCardWave 0.38s cubic-bezier(0.22, 1, 0.36, 1) both;
            animation-delay: calc(var(--stagger-index, 0) * 40ms);

            .ql-card-top {
                width: 100%;
                display: flex;
                align-items: center;
                justify-content: space-between;

                .ql-index {
                    font-family: "JetBrains Mono", monospace;
                    font-size: 11px;
                    font-weight: 700;
                    color: var(--pa-accent-text);
                }

                .ql-count {
                    font-size: 10.5px;
                    color: var(--pa-text-dim);
                    background: var(--pa-glass-pill);
                    padding: 1px 7px;
                    border-radius: 999px;
                }
            }

            .ql-card-name {
                font-size: 13.5px;
                font-weight: 600;
                color: var(--pa-text-1);
                line-height: 1.35;
                overflow-wrap: anywhere;
            }

            &:hover {
                transform: translateY(-2px);
                border-color: rgba(56, 189, 248, 0.45);
                background: var(--pa-glass-pill-hover);
                box-shadow:
                    inset 0 1px 0 0 var(--pa-inset-highlight),
                    0 10px 26px rgba(56, 189, 248, 0.14);
            }

            &:active {
                transform: scale(0.98);
            }

            &.active {
                border-color: rgba(167, 139, 250, 0.65);
                background: var(--pa-pill-sel-bg);
                box-shadow: var(--pa-pill-sel-glow);
            }
        }

        .ql-anchors-panel {
            background: var(--pa-glass-card);
            backdrop-filter: blur(20px) saturate(170%);
            border: 1px solid rgba(167, 139, 250, 0.35);
            border-radius: 18px;
            padding: 14px 16px;
            display: flex;
            flex-direction: column;
            gap: 12px;
            animation: bentoCardWave 0.3s cubic-bezier(0.22, 1, 0.36, 1) both;

            .ql-ap-head {
                display: flex;
                align-items: center;
                justify-content: space-between;

                .ql-ap-title {
                    font-size: 13px;
                    font-weight: 700;
                    color: var(--pa-text-1);
                }

                .ql-ap-close {
                    border: 1px solid var(--pa-border-subtle);
                    background: var(--pa-glass-pill);
                    color: var(--pa-text-muted);
                    font-size: 11px;
                    padding: 3px 10px;
                    border-radius: 999px;
                    cursor: pointer;

                    &:hover {
                        color: var(--pa-text-1);
                    }
                }
            }

            .ql-ap-pills {
                display: flex;
                flex-wrap: wrap;
                gap: 8px;
            }

            .ql-anchor-pill {
                height: auto;
                display: inline-flex;
                align-items: center;
                gap: 6px;
                background: var(--pa-glass-pill);
                border: 1px solid var(--pa-border-subtle);
                border-radius: 999px;
                padding: 7px 14px;
                color: var(--pa-text-2);
                font-size: 12.5px;
                font-weight: 500;
                cursor: pointer;
                transition: all 0.2s cubic-bezier(0.22, 1, 0.36, 1);
                animation: pillRipplePop 0.26s cubic-bezier(0.22, 1, 0.36, 1) both;
                animation-delay: min(calc(var(--pill-index, 0) * 18ms), 260ms);

                .ql-ap-arrow {
                    font-size: 11px;
                    opacity: 0.6;
                    transition: transform 0.2s ease;
                }

                &:hover {
                    transform: translateY(-2px);
                    background: linear-gradient(135deg, rgba(56, 189, 248, 0.2), rgba(168, 85, 247, 0.2));
                    border-color: rgba(56, 189, 248, 0.55);
                    color: var(--pa-text-1);

                    .ql-ap-arrow {
                        transform: translateX(2px);
                        opacity: 1;
                    }
                }

                &:active {
                    transform: scale(0.96);
                }
            }
        }
    }
}

.ai-settings-modal {
    max-width: 480px;

    .ai-enable-row {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 12.5px;
        font-weight: 600;
        color: var(--pa-text-2);
        cursor: pointer;
    }

    .ai-presets-bar {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;

        .ap-label {
            font-size: 11.5px;
            color: var(--pa-text-muted);
        }

        .ap-btn {
            background: var(--pa-glass-pill);
            border: 1px solid var(--pa-border-subtle);
            color: var(--pa-text-2);
            font-size: 11.5px;
            padding: 3px 10px;
            border-radius: 999px;
            cursor: pointer;

            &:hover {
                border-color: rgba(56, 189, 248, 0.5);
                color: var(--pa-text-1);
            }
        }
    }

    .key-input-wrap {
        display: flex;
        gap: 6px;

        input {
            flex: 1;
        }

        .key-toggle-btn {
            background: var(--pa-glass-pill);
            border: 1px solid var(--pa-border-subtle);
            color: var(--pa-text-muted);
            font-size: 11.5px;
            padding: 0 10px;
            border-radius: 8px;
            cursor: pointer;
        }
    }

    .ai-privacy-note {
        margin: 0;
        font-size: 11.5px;
        color: #6ee7b7;
        background: rgba(16, 185, 129, 0.1);
        border: 1px solid rgba(16, 185, 129, 0.25);
        padding: 7px 10px;
        border-radius: 8px;
    }
}

/* ===== 清晨磨砂玻璃主题 (Morning Frosted Glass) 全局细节适配 ===== */
.IndexPage.theme-light {
    .CascadeAssistant4 {
        .dim-card {
            background: var(--pa-glass-card);
            backdrop-filter: blur(18px) saturate(160%);
            -webkit-backdrop-filter: blur(18px) saturate(160%);
            border-color: var(--pa-border);
            box-shadow: inset 0 1px 0 0 var(--pa-inset-highlight), var(--pa-shadow-card);
        }

        .dim-card-head .dim-title,
        .right-inspector .inspector-head .ins-title,
        .modal-card .modal-header .mh-title,
        .anchor-node.active .an-label,
        .domain-head:hover {
            color: #0f172a;
        }

        .domain-head,
        .anchor-node,
        .sidebar-label,
        .dim-card-head .dim-type,
        .track-header .track-sub,
        .track-header .track-title,
        .ops-sub-head .sub-chev {
            color: #334155;
        }

        .anchor-node {
            color: #334155;
            &:hover {
                background: rgba(15, 23, 42, 0.05);
                color: #0f172a;
            }
            &.active {
                background: linear-gradient(135deg, rgba(14, 165, 233, 0.16), rgba(139, 92, 246, 0.14));
                border-color: rgba(14, 165, 233, 0.35);
                color: #0369a1;
            }
        }

        .recipe-trigger,
        .sidebar-gear-trigger,
        .gear-menu,
        .s-input,
        .global-tab,
        .inline-add-btn,
        .inline-add-input,
        .preset-chip,
        .mode-pills,
        .translate-bar,
        .tr-select,
        .inspector-capsules,
        .inspector-output,
        .out-preview,
        .history-drawer,
        .hd-item,
        .rec-dropdown,
        .gear-popover,
        .ins-btn-history,
        .dice-btn {
            background: rgba(255, 255, 255, 0.68);
            border-color: rgba(15, 23, 42, 0.11);
            color: #1e293b;
        }

        .nav-sidebar .lib-manager-footer {
            background: rgba(255, 255, 255, 0.35);
            border-top-color: rgba(15, 23, 42, 0.08);
            .lib-manager-trigger {
                background: rgba(255, 255, 255, 0.72);
                border-color: rgba(15, 23, 42, 0.12);
                color: #334155;
                &:hover {
                    background: rgba(255, 255, 255, 0.94);
                    color: #0f172a;
                }
            }
        }

        .center-canvas .dim-card .dim-card-head .dice-btn {
            background: rgba(255, 255, 255, 0.72);
            border-color: rgba(15, 23, 42, 0.12);
            color: #334155;
            &:hover {
                background: rgba(14, 165, 233, 0.14);
                border-color: rgba(14, 165, 233, 0.45);
                color: #0369a1;
            }
        }

        .center-canvas .canvas-topbar .quick-add-btn {
            background: rgba(139, 92, 246, 0.14);
            border-color: rgba(139, 92, 246, 0.42);
            color: #5b21b6;
            &:hover {
                background: rgba(139, 92, 246, 0.24);
                color: #4c1d95;
            }
        }

        .center-canvas .canvas-topbar .cloud-status-pill {
            background: rgba(16, 185, 129, 0.16);
            border-color: rgba(16, 185, 129, 0.42);
            color: #065f46;
            &.online {
                background: rgba(16, 185, 129, 0.18);
                border-color: rgba(5, 150, 105, 0.45);
                color: #065f46;
            }
        }

        .global-island .global-island-head .gih-title-row .track-badge.track2 {
            background: rgba(14, 165, 233, 0.14);
            border-color: rgba(14, 165, 233, 0.35);
            color: #0369a1;
        }

        .right-inspector .inspector-head .ins-btn-ai {
            background: rgba(255, 255, 255, 0.78);
            border-color: rgba(15, 23, 42, 0.12);
            color: #334155;
            &.active {
                background: linear-gradient(135deg, rgba(14, 165, 233, 0.2), rgba(139, 92, 246, 0.2));
                border-color: rgba(99, 102, 241, 0.5);
                color: #1e1b4b;
            }
        }

        .right-inspector .inspector-nl-bridge {
            background: rgba(255, 255, 255, 0.56);
            border-color: rgba(15, 23, 42, 0.1);
            .nl-head .nl-title {
                color: #0f172a;
                .nl-engine-badge {
                    background: rgba(15, 23, 42, 0.08);
                    color: #475569;
                    &.ai {
                        background: rgba(139, 92, 246, 0.18);
                        color: #5b21b6;
                    }
                }
            }
            .nl-head .compose-zh-btn {
                background: linear-gradient(135deg, rgba(139, 92, 246, 0.18), rgba(14, 165, 233, 0.18));
                border-color: rgba(139, 92, 246, 0.45);
                color: #4c1d95;
            }
            .nl-textarea {
                background: rgba(255, 255, 255, 0.78);
                border-color: rgba(15, 23, 42, 0.12);
                color: #0f172a;
            }
        }

        .right-inspector .compile-nl-btn {
            background: rgba(14, 165, 233, 0.15);
            border-color: rgba(14, 165, 233, 0.42);
            color: #0369a1;
            &:hover:not(:disabled) {
                background: rgba(14, 165, 233, 0.25);
                color: #0c4a6e;
            }
        }

        .right-inspector .inspector-head .ins-btn-history {
            background: rgba(255, 255, 255, 0.78);
            border-color: rgba(15, 23, 42, 0.12);
            color: #334155;
            &:hover {
                background: rgba(14, 165, 233, 0.14);
                color: #0f172a;
            }
        }

        .right-inspector .inspector-head .ins-btn-clear {
            background: rgba(244, 63, 94, 0.12);
            border-color: rgba(244, 63, 94, 0.32);
            color: #be123c;
            &:hover {
                background: rgba(244, 63, 94, 0.22);
                color: #881337;
            }
        }

        .translate-bar {
            .tr-label {
                color: #475569;
            }
            .tr-select {
                background: rgba(255, 255, 255, 0.85);
                color: #0f172a;
            }
        }

        .inspector-capsules {
            .sub-hint {
                color: #475569;
            }
            .glass-capsule {
                background: rgba(255, 255, 255, 0.82) !important;
                border-color: rgba(15, 23, 42, 0.14) !important;
                color: #0f172a !important;
                .gc-label,
                .cap-zh {
                    color: #0f172a;
                }
                .gc-en,
                .cap-en {
                    color: #475569;
                }
                .gc-w,
                .cap-w {
                    color: #0284c7;
                }
            }
            .dashed-add-box {
                background: rgba(255, 255, 255, 0.55);
                border-color: rgba(15, 23, 42, 0.22);
                color: #475569;
                &:hover {
                    border-color: rgba(14, 165, 233, 0.55);
                    color: #0369a1;
                }
            }
        }

        .inspector-output {
            .out-chars {
                color: #475569;
            }
            .out-preview {
                background: rgba(255, 255, 255, 0.78);
                color: #0f172a;
                &.empty {
                    color: #64748b;
                }
            }
            .roll-btn {
                background: rgba(139, 92, 246, 0.14);
                border-color: rgba(139, 92, 246, 0.35);
                color: #5b21b6;
            }
            .wildcard-roll-box {
                background: rgba(245, 243, 255, 0.85);
                border-color: rgba(139, 92, 246, 0.25);
                color: #4c1d95;
            }
        }

        .right-inspector .inspector-negative {
            background: rgba(254, 242, 242, 0.72);
            border: 1px solid rgba(239, 68, 68, 0.26);
            border-radius: 16px;
            .neg-bar {
                border-bottom-color: rgba(239, 68, 68, 0.14);
            }
            .neg-left,
            .neg-left span {
                color: #b91c1c;
            }
            .neg-cnt {
                background: rgba(239, 68, 68, 0.14);
                color: #991b1b;
            }
            .auto-neg-toggle {
                color: #7f1d1d;
            }
            .copy-neg {
                background: rgba(239, 68, 68, 0.14);
                border-color: rgba(239, 68, 68, 0.35);
                color: #991b1b;
                &:hover:not(:disabled) {
                    background: rgba(239, 68, 68, 0.24);
                    color: #7f1d1d;
                }
            }
            .neg-presets-row .neg-preset-btn {
                background: rgba(255, 255, 255, 0.85);
                border-color: rgba(239, 68, 68, 0.26);
                color: #7f1d1d;
                &:hover {
                    background: rgba(254, 226, 226, 0.9);
                    border-color: rgba(239, 68, 68, 0.45);
                }
                &.active {
                    background: rgba(239, 68, 68, 0.18);
                    border-color: rgba(239, 68, 68, 0.55);
                    color: #7f1d1d;
                }
            }
            .neg-capsule {
                background: rgba(254, 226, 226, 0.88);
                border-color: rgba(239, 68, 68, 0.34);
                color: #7f1d1d;
            }
            .neg-dashed-box,
            .neg-dashed-input {
                background: rgba(255, 255, 255, 0.72);
                border-color: rgba(239, 68, 68, 0.3);
                color: #7f1d1d;
            }
            .neg-preview {
                background: rgba(255, 255, 255, 0.78);
                border-color: rgba(239, 68, 68, 0.2);
                color: #7f1d1d;
                &.empty {
                    color: #991b1b;
                    opacity: 0.75;
                }
            }
        }

        .s-input::placeholder,
        .inline-add-input::placeholder,
        .neg-inline-input::placeholder {
            color: #64748b;
        }

        .global-tab {
            color: #334155;
            &.active {
                background: linear-gradient(135deg, rgba(14, 165, 233, 0.16), rgba(139, 92, 246, 0.14));
                border-color: rgba(56, 189, 248, 0.45);
                color: #0f172a;
            }
        }

        .tag-pill.selected {
            background: var(--pa-pill-sel-bg);
            border-color: var(--pa-pill-sel-border);
            color: var(--pa-pill-sel-text);
            box-shadow: var(--pa-pill-sel-glow);
        }

        .preset-chip.active {
            background: linear-gradient(135deg, rgba(14, 165, 233, 0.2), rgba(139, 92, 246, 0.18));
            border-color: rgba(99, 102, 241, 0.5);
            color: #1e1b4b;
        }

        .mode-pills .m-pill {
            color: #475569;
            &.active {
                background: linear-gradient(135deg, #0ea5e9, #6366f1);
                color: #ffffff;
            }
        }

        .cloud-status-pill {
            background: rgba(16, 185, 129, 0.16);
            border-color: rgba(16, 185, 129, 0.42);
            color: #065f46;
        }

        .canvas-topbar {
            background: rgba(255, 255, 255, 0.25);
            border-bottom-color: var(--pa-border-subtle);
        }

        .rec-item:hover,
        .gear-item:hover {
            background: rgba(14, 165, 233, 0.12);
            color: #0f172a;
        }
    }

    .modal-card,
    .onboarding-card {
        background: var(--pa-glass-modal);
        backdrop-filter: blur(28px) saturate(180%);
        border-color: var(--pa-border-strong);
        color: #0f172a;

        h4,
        .mh-title {
            color: #0f172a;
        }
        p,
        label {
            color: #475569;
        }
        input,
        textarea,
        select {
            background: rgba(241, 245, 249, 0.9);
            border-color: rgba(15, 23, 42, 0.15);
            color: #0f172a;
        }
    }

    .recipe-palette-backdrop {
        background: rgba(15, 23, 42, 0.32);
    }

    .recipe-palette-card {
        background: rgba(255, 255, 255, 0.94);
        border-color: rgba(15, 23, 42, 0.12);
        box-shadow: 0 28px 70px rgba(15, 23, 42, 0.18);

        .rp-search-header {
            border-bottom-color: rgba(15, 23, 42, 0.08);
            .rp-search-input {
                background: transparent;
                color: #0f172a;
            }
            .rp-esc-hint {
                color: #64748b;
                border-color: rgba(15, 23, 42, 0.15);
            }
            .modal-close:hover {
                color: #0f172a;
            }
        }

        .rp-section {
            .rp-sec-head .rp-sec-title {
                color: #0f172a;
            }
            .rp-sec-head .rp-sec-count {
                background: rgba(14, 165, 233, 0.14);
                color: #0369a1;
            }
            .rp-card {
                background: rgba(248, 250, 252, 0.9);
                border-color: rgba(15, 23, 42, 0.1);
                &:hover {
                    background: rgba(224, 242, 254, 0.7);
                    border-color: rgba(14, 165, 233, 0.45);
                }
                .rp-card-top .rp-card-title {
                    color: #0f172a;
                }
                .rp-card-top .rp-model-badge {
                    background: rgba(14, 165, 233, 0.14);
                    color: #0369a1;
                    &.flux {
                        background: rgba(139, 92, 246, 0.14);
                        color: #5b21b6;
                    }
                }
                .rp-chips .rp-chip {
                    background: rgba(15, 23, 42, 0.05);
                    border-color: rgba(15, 23, 42, 0.08);
                    color: #334155;
                }
            }
            .rp-empty {
                border-color: rgba(15, 23, 42, 0.12);
                color: #64748b;
            }
        }
    }

    .pa-toast {
        background: rgba(255, 255, 255, 0.88);
        border-color: rgba(14, 165, 233, 0.45);
        color: #0f172a;
        box-shadow: 0 12px 32px rgba(15, 23, 42, 0.14);
    }
}

.send-director-btn {
    border: 1px solid var(--pa-border-subtle, rgba(148, 163, 184, 0.28));
    background: var(--pa-glass-pill, rgba(56, 189, 248, 0.12));
    color: var(--pa-text-1, #e2e8f0);
    font-size: 11.5px;
    font-weight: 600;
    padding: 5px 10px;
    border-radius: 9px;
    cursor: pointer;
    white-space: nowrap;
    transition: all 0.16s ease;

    &:hover:not(:disabled) {
        border-color: var(--pa-accent, #38bdf8);
        background: var(--pa-pill-sel-bg, rgba(56, 189, 248, 0.2));
    }

    &:disabled {
        opacity: 0.42;
        cursor: not-allowed;
    }
}

.director-refine-bar {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    padding: 8px 14px;
    margin-bottom: 8px;
    border-radius: 12px;
    background: var(--pa-pill-sel-bg, rgba(56, 189, 248, 0.14));
    border: 1px solid var(--pa-pill-sel-border, rgba(56, 189, 248, 0.48));
    color: var(--pa-text-1, #e2e8f0);
    font-size: 12px;

    .drb-tag {
        font-weight: 700;
        color: var(--pa-accent-text, #38bdf8);
        white-space: nowrap;
    }

    .drb-label {
        white-space: nowrap;
    }

    .drb-origin {
        flex: 1;
        min-width: 140px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        opacity: 0.82;
        font-size: 11.5px;
    }

    .drb-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-left: auto;
    }

    .drb-btn {
        border: 1px solid var(--pa-border-subtle, rgba(148, 163, 184, 0.3));
        background: var(--pa-glass-pill, rgba(255, 255, 255, 0.08));
        color: var(--pa-text-1, #e2e8f0);
        font-size: 11.5px;
        font-weight: 600;
        padding: 4px 10px;
        border-radius: 8px;
        cursor: pointer;

        &.primary {
            background: linear-gradient(135deg, #38bdf8, #8b5cf6);
            border-color: transparent;
            color: #ffffff;
        }
    }
}
</style>
