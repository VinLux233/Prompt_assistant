<template>
  <div class="concept-studio-shell">
    <!-- 跨页资产工坊联动横幅（从导演台 / 词库 / 无限画板绑定进入时显示） -->
    <div v-if="workshopSession" class="cs-workshop-banner">
      <div class="cs-wb-left">
        <span class="cs-wb-tag">🔗 资产定妆联动中</span>
        <strong>《{{ workshopSession.projectTitle }}》· {{ workshopSession.assetName }}</strong>
        <code class="cs-wb-id">{{ workshopSession.assetId }}</code>
        <span class="cs-wb-tip">抽到满意的图后，点击右栏「🔒 锁定定版并回传无限画板」即可自动更新</span>
      </div>
      <button type="button" class="cs-btn xs" @click="exitWorkshopSession">退出绑定</button>
    </div>

    <div class="concept-studio" :class="{ 'has-banner': Boolean(workshopSession) }">
    <!-- Left Column: Creation & Engine Controls -->
    <aside class="cs-panel cs-left">
      <div class="cs-section cs-bridge-bar">
        <div class="cs-row-between">
          <span class="cs-status-pill" :class="bridgeOnline ? 'online' : 'offline'">
            <span class="cs-dot"></span>
            {{ bridgeOnline ? "本机 ComfyUI 已连接" : "ComfyUI 未连接" }}
          </span>
          <button type="button" class="cs-btn xs" @click="checkBridge" :disabled="checkingBridge">
            {{ checkingBridge ? "检测中..." : "🔄 检测" }}
          </button>
        </div>

        <label class="cs-label">HDD 概念库目录（零写 C 盘）</label>
        <div class="cs-dir-row">
          <input
            v-model="conceptRoot"
            type="text"
            class="cs-input"
            placeholder="例如 X:\AI_Projects\_concept_studio"
            @change="onRootManualChange"
          />
          <button
            type="button"
            class="cs-btn sm"
            title="调用本机文件夹选择器"
            :disabled="!bridgeOnline"
            @click="pickConceptDirectory"
          >
            📂
          </button>
        </div>
      </div>

      <!-- Engine Switcher (3-Engine Matrix: FLUX.2 [dev] / Z-Image-Turbo / MiniMax-H3) -->
      <div class="cs-section">
        <div class="cs-row-between">
          <label class="cs-label">生图引擎</label>
          <span class="cs-protocol-tag" :title="activeEngineSpec.protocolName">
            {{ activeEngineSpec.protocolName }}
          </span>
        </div>
        <div class="cs-engine-grid three-col">
          <button
            v-for="spec in engineSpecs"
            :key="spec.id"
            type="button"
            class="cs-engine-card"
            :class="{ active: engine === spec.id }"
            @click="engine = spec.id"
          >
            <div class="cs-engine-title">{{ spec.label }}</div>
            <div class="cs-engine-sub">{{ spec.sublabel }}</div>
          </button>
        </div>
      </div>

      <!-- Chinese-First Prompt Area -->
      <div class="cs-section cs-prompt-main">
        <div class="cs-row-between">
          <label class="cs-label">中文创意描述（正向主编辑）</label>
          <div class="cs-inline-actions">
            <button
              type="button"
              class="cs-btn xs"
              :disabled="aiBusy || !promptZh.trim()"
              @click="expandPromptWithAI"
              title="使用已配置的 BYOK 大模型扩写画面细节"
            >
              {{ aiBusy ? "处理中..." : "✨ AI 扩写" }}
            </button>
            <button
              type="button"
              class="cs-btn xs primary-soft"
              :disabled="aiBusy || !promptZh.trim()"
              @click="translateZhToEnWithAI"
              title="将中文描述编译为流畅英文自然段（供后台 ComfyUI 调用）"
            >
              🔄 译为英文
            </button>
          </div>
        </div>
        <textarea
          v-model="promptZh"
          class="cs-textarea cs-zh-main-area"
          rows="9"
          placeholder="直接用中文描述你想看的概念画面，例如：中式多层手工剪纸山峦日出，朱红飞檐与青绿层叠纸山，暖金丁达尔光穿透镜深..."
        ></textarea>

        <div class="cs-row-between" style="margin-top: 6px">
          <label class="cs-label cs-neg-label">负向避坑词（中文，不想出现的画面元素）</label>
        </div>
        <textarea
          v-model="negativePromptZh"
          class="cs-textarea cs-neg-area"
          rows="3"
          placeholder="例如：水印、模糊文字、多余手指、畸变、现代建筑..."
        ></textarea>

        <div class="cs-en-collapse">
          <button
            type="button"
            class="cs-en-toggle"
            @click="showLeftEnPrompt = !showLeftEnPrompt"
          >
            <span>{{ showLeftEnPrompt ? "▾" : "▸" }} 后台英文模型词（自动发给 ComfyUI）</span>
            <span class="cs-en-status">{{ promptEn.trim() ? `已就绪 · ${promptEn.trim().length}c` : "出图时直通中文" }}</span>
          </button>
          <textarea
            v-if="showLeftEnPrompt"
            v-model="promptEn"
            class="cs-textarea mono"
            rows="4"
            placeholder="后台英文正向提示词（留空时直接透传中文给 Qwen3 编码器）"
          ></textarea>
        </div>
      </div>

      <!-- Resolution, Batch & Seed -->
      <div class="cs-section">
        <label class="cs-label">画幅与分辨率</label>
        <select v-model="resolutionKey" class="cs-select">
          <option v-for="p in resolutionPresets" :key="p.key" :value="p.key">
            {{ p.label }}
          </option>
        </select>

        <div class="cs-two-col" style="margin-top: 8px">
          <div>
            <label class="cs-label">连抽张数</label>
            <div class="cs-seg">
              <button
                v-for="cnt in [1, 2, 4]"
                :key="cnt"
                type="button"
                class="cs-seg-btn"
                :class="{ active: batchCount === cnt }"
                @click="batchCount = cnt"
              >
                {{ cnt }}张
              </button>
            </div>
          </div>
          <div>
            <label class="cs-label">种子（留空随机）</label>
            <input
              v-model="seedInput"
              type="text"
              class="cs-input"
              placeholder="随机"
            />
          </div>
        </div>
      </div>

      <!-- Project Visual Style Anchors (2 slots: Texture + Color) -->
      <div class="cs-section cs-anchor-box">
        <div class="cs-row-between">
          <label class="cs-label">🔒 全片画风锚点（最多 2 张）</label>
          <label class="cs-anchor-switch" title="开启后出图自动锁定锚点画风并按分工防串构图">
            <input
              v-model="styleAnchors.enabled"
              type="checkbox"
              @change="onStyleAnchorsChanged"
            />
            <span>{{ styleAnchors.enabled ? "已开启" : "已暂停" }}</span>
          </label>
        </div>

        <div class="cs-anchor-slots">
          <div class="cs-anchor-slot" :class="{ filled: Boolean(styleAnchors.texture) }">
            <div class="cs-anchor-slot-head">
              <span>🖌 材质笔触 (图1)</span>
              <button
                v-if="styleAnchors.texture"
                type="button"
                class="cs-anchor-clear"
                title="移除材质锚点"
                @click="clearStyleAnchor('texture')"
              >
                ×
              </button>
            </div>
            <img
              v-if="styleAnchors.texture"
              :src="mediaUrl(styleAnchors.texture.relPath)"
              alt="材质笔触锚点"
              class="cs-anchor-thumb"
            />
            <div v-else class="cs-anchor-empty">右侧选图绑定</div>
          </div>

          <div class="cs-anchor-slot" :class="{ filled: Boolean(styleAnchors.color) }">
            <div class="cs-anchor-slot-head">
              <span>🎨 色彩氛围 (图2)</span>
              <button
                v-if="styleAnchors.color"
                type="button"
                class="cs-anchor-clear"
                title="移除色彩锚点"
                @click="clearStyleAnchor('color')"
              >
                ×
              </button>
            </div>
            <img
              v-if="styleAnchors.color"
              :src="mediaUrl(styleAnchors.color.relPath)"
              alt="色彩氛围锚点"
              class="cs-anchor-thumb"
            />
            <div v-else class="cs-anchor-empty">可选·氛围图</div>
          </div>
        </div>

        <template v-if="hasAnyStyleAnchor && styleAnchors.enabled">
          <div class="cs-seg cs-anchor-mode-seg">
            <button
              type="button"
              class="cs-seg-btn"
              :class="{ active: styleAnchors.targetMode === 'new_scene' }"
              title="仅继承锚点画风材质与配色，弃用锚点原构图，适合画其他场景与道具"
              @click="setStyleTargetMode('new_scene')"
            >
              🏞 新场景/道具
            </button>
            <button
              type="button"
              class="cs-seg-btn"
              :class="{ active: styleAnchors.targetMode === 'character_turnaround' }"
              title="继承锚点画风 + 锁定下方主体参考图五官，纯色底生成正/侧/背三视图"
              @click="setStyleTargetMode('character_turnaround')"
            >
              👤 角色三视图
            </button>
            <button
              type="button"
              class="cs-seg-btn"
              :class="{ active: styleAnchors.targetMode === 'free_evolve' }"
              title="自然融合画风与构图继续演进"
              @click="setStyleTargetMode('free_evolve')"
            >
              🎭 自由演进
            </button>
          </div>
          <div v-if="!activeEngineSpec.supportsRefs" class="cs-anchor-warn">
            <span>Z-Turbo 不支持参考图，画风锚点未生效</span>
            <button type="button" class="cs-btn xs primary-soft" @click="engine = 'flux2_dev'">
              切至 FLUX.2
            </button>
          </div>
        </template>
      </div>

      <!-- Reference Images (FLUX.2 [dev] & MiniMax-H3) -->
      <div v-if="activeEngineSpec.supportsRefs" class="cs-section">
        <div class="cs-row-between">
          <label class="cs-label">
            {{ hasAnyStyleAnchor && styleAnchors.enabled ? "主体 / 锁脸参考图" : "参考图" }}（{{ refRelPaths.length }}/{{ activeEngineSpec.maxRefs }}）
          </label>
          <button
            v-if="refRelPaths.length > 0"
            type="button"
            class="cs-btn xs"
            @click="refRelPaths = []"
          >
            清空
          </button>
        </div>
        <div v-if="refRelPaths.length === 0" class="cs-hint-box">
          点击右侧或画廊任意图上的「🖼 设为参考图」，即可用 {{ activeEngineSpec.label }} 多图融合演化。
        </div>
        <div v-else class="cs-ref-strip">
          <div v-for="(rel, idx) in refRelPaths" :key="rel" class="cs-ref-thumb">
            <img :src="mediaUrl(rel)" :alt="rel" />
            <button
              type="button"
              class="cs-ref-remove"
              title="移除参考图"
              @click="refRelPaths.splice(idx, 1)"
            >
              ×
            </button>
          </div>
        </div>
      </div>

      <!-- Primary Generate Button -->
      <div class="cs-footer-actions">
        <button
          v-if="!generating"
          type="button"
          class="cs-btn generate-btn"
          :disabled="!canGenerate"
          @click="runGenerateBatch"
        >
          🚀 立即出图（{{ activeEngineSpec.badge }} × {{ batchCount }}）
        </button>
        <button
          v-else
          type="button"
          class="cs-btn danger-btn"
          @click="abortRequested = true"
        >
          ⏹ 停止生成（{{ genCurrent }}/{{ genTotal }}）
        </button>

        <div class="cs-sub-links">
          <button type="button" class="cs-link-btn" @click="$emit('switch-mode', 'assistant')">
            📚 词库助手
          </button>
          <button type="button" class="cs-link-btn" @click="$emit('switch-mode', 'canvas')">
            🧩 无限画板
          </button>
        </div>
      </div>

      <div v-if="statusNotice" class="cs-notice" :class="statusNoticeType">
        {{ statusNotice }}
      </div>
    </aside>

    <!-- Center Column: Concept Gallery -->
    <main class="cs-panel cs-center">
      <div class="cs-gallery-header">
        <div class="cs-gallery-title">
          <h3>🎨 概念画廊</h3>
          <span class="cs-count-badge">{{ filteredItems.length }} / {{ items.length }} 张</span>
        </div>
        <div class="cs-filter-bar">
          <button
            type="button"
            class="cs-chip"
            :class="{ active: filterMode === 'all' }"
            @click="filterMode = 'all'"
          >
            全部
          </button>
          <button
            type="button"
            class="cs-chip"
            :class="{ active: filterMode === 'fav' }"
            @click="filterMode = 'fav'"
          >
            ★ 收藏 ({{ favorites.length }})
          </button>
          <button
            type="button"
            class="cs-chip"
            :class="{ active: filterMode === 'flux2_dev' }"
            @click="filterMode = 'flux2_dev'"
          >
            🏆 FLUX.2
          </button>
          <button
            type="button"
            class="cs-chip"
            :class="{ active: filterMode === 'z_image_turbo' }"
            @click="filterMode = 'z_image_turbo'"
          >
            ⚡ Z-Image
          </button>
          <button
            type="button"
            class="cs-chip"
            :class="{ active: filterMode === 'minimax_h3' }"
            @click="filterMode = 'minimax_h3'"
          >
            🎨 H3
          </button>
          <button
            type="button"
            class="cs-btn xs"
            :disabled="!bridgeOnline || !conceptRoot.trim() || loadingGallery"
            @click="refreshGallery"
          >
            {{ loadingGallery ? "刷新中..." : "🔄 刷新" }}
          </button>
        </div>
      </div>

      <div v-if="generating || toolBusy" class="cs-progress-banner">
        <div class="cs-spinner"></div>
        <span v-if="toolBusy">
          正在执行 <strong>{{ toolBusyLabel }}</strong>...
        </span>
        <span v-else>
          正在使用 <strong>{{ activeEngineSpec.label }}</strong>
          渲染第 {{ genCurrent }} / {{ genTotal }} 张概念图...
        </span>
      </div>

      <div v-if="!conceptRoot.trim()" class="cs-empty">
        <div class="cs-empty-icon">📂</div>
        <p>请先在左侧选择一个 HDD 概念库目录，所有出图与提示词元数据将自动保存在本地硬盘。</p>
      </div>
      <div v-else-if="filteredItems.length === 0" class="cs-empty">
        <div class="cs-empty-icon">✨</div>
        <p>当前画廊暂无概念图。在左侧输入灵感描述，点击「🚀 立即出图」即可约 18 秒出图！</p>
      </div>
      <div v-else class="cs-gallery-grid">
        <div
          v-for="item in filteredItems"
          :key="item.concept_id"
          class="cs-card"
          :class="{ selected: selectedId === item.concept_id }"
          @click="selectedId = item.concept_id"
        >
          <div class="cs-card-media" :class="{ 'alpha-checker': isTransparentEngine(item.engine) }">
            <img :src="mediaUrl(item.rel_path)" :alt="item.concept_id" loading="lazy" />
            <span class="cs-engine-badge" :class="item.engine">
              {{ engineBadgeText(item.engine) }}
            </span>
            <button
              type="button"
              class="cs-fav-btn"
              :class="{ active: isFav(item.concept_id) }"
              title="收藏 / 取消收藏"
              @click.stop="onToggleFav(item.concept_id)"
            >
              {{ isFav(item.concept_id) ? "★" : "☆" }}
            </button>
          </div>
          <div class="cs-card-foot">
            <div class="cs-card-text">
              {{ item.prompt_zh || item.prompt || item.concept_id }}
            </div>
            <div class="cs-card-meta">
              <span>{{ item.width && item.height ? `${item.width}×${item.height}` : "" }}</span>
              <span>#{{ item.seed || "-" }}</span>
            </div>
          </div>
        </div>
      </div>
    </main>

    <!-- Right Column: Inspector & Handoff -->
    <aside class="cs-panel cs-right">
      <div v-if="!selectedItem" class="cs-empty">
        <div class="cs-empty-icon">🔍</div>
        <p>点击画廊中的任意一张概念图，在这里查看大图、对比参数、换 H3 精修或送入导演工作台。</p>
      </div>
      <template v-else>
        <div
          class="cs-inspector-preview"
          :class="{ 'alpha-checker': isTransparentEngine(selectedItem.engine) }"
          @click="lightboxOpen = true"
          title="点击放大查看"
        >
          <img :src="mediaUrl(selectedItem.rel_path)" :alt="selectedItem.concept_id" />
        </div>

        <div class="cs-meta-pills">
          <span class="cs-meta-pill">
            {{ engineLabelText(selectedItem.engine) }}
          </span>
          <span v-if="selectedItem.width && selectedItem.height" class="cs-meta-pill">
            {{ selectedItem.width }}×{{ selectedItem.height }}
          </span>
          <span v-if="selectedItem.seed" class="cs-meta-pill">Seed {{ selectedItem.seed }}</span>
        </div>

        <div class="cs-inspector-block" v-if="selectedItem.prompt_zh">
          <div class="cs-row-between">
            <label class="cs-label">中文描述</label>
            <button type="button" class="cs-btn xs" @click="copyText(selectedItem.prompt_zh)">复制</button>
          </div>
          <div class="cs-readonly-box cs-zh-readonly">{{ selectedItem.prompt_zh }}</div>
        </div>

        <div class="cs-inspector-block" v-if="selectedItem.negative_prompt_zh || selectedItem.negative_prompt">
          <label class="cs-label cs-neg-label">负向避坑词</label>
          <div class="cs-readonly-box cs-neg-readonly">
            {{ selectedItem.negative_prompt_zh || selectedItem.negative_prompt }}
          </div>
        </div>

        <div class="cs-en-collapse" v-if="selectedItem.prompt">
          <button
            type="button"
            class="cs-en-toggle"
            @click="showRightEnPrompt = !showRightEnPrompt"
          >
            <span>{{ showRightEnPrompt ? "▾" : "▸" }} 查看后台英文提示词</span>
            <span class="cs-en-status">{{ selectedItem.prompt.length }}c</span>
          </button>
          <div v-if="showRightEnPrompt" class="cs-readonly-box mono">{{ selectedItem.prompt }}</div>
        </div>

        <!-- 进阶精修专项工具（复用本机 D 盘权重：Qwen-Edit 4步 / RGBA 拆层 / BiRefNet 抠图） -->
        <div class="cs-tools-box">
          <label class="cs-label">🛠 进阶精修（当前选中图）</label>
          <div class="cs-tools-grid">
            <button
              type="button"
              class="cs-tool-btn"
              :class="{ active: editDrawerOpen }"
              :disabled="toolBusy || generating || !bridgeOnline"
              title="Qwen-Image-Edit 4步极速局部修图或改字"
              @click="editDrawerOpen = !editDrawerOpen"
            >
              ✏ 定向修图
            </button>
            <button
              type="button"
              class="cs-tool-btn"
              :disabled="toolBusy || generating || !bridgeOnline"
              title="Qwen-Image-Layered 语义拆出 4 张透明 RGBA 图层"
              @click="runSpecialtyTool('split_layers', selectedItem)"
            >
              🧅 拆4层透明
            </button>
            <button
              type="button"
              class="cs-tool-btn"
              :disabled="toolBusy || generating || !bridgeOnline"
              title="BiRefNet 一键抠除背景，输出透明 RGBA PNG"
              @click="runSpecialtyTool('remove_bg', selectedItem)"
            >
              ✂ 一键抠图
            </button>
          </div>
          <div v-if="editDrawerOpen" class="cs-edit-drawer">
            <textarea
              v-model="editInstructionZh"
              class="cs-textarea cs-edit-input"
              rows="2"
              placeholder="中文描述局部修改或改字，例如：把左手武器换成金箔折扇，招牌改为“聚宝阁”，其余保持不变"
            ></textarea>
            <button
              type="button"
              class="cs-btn full primary-soft"
              :disabled="toolBusy || generating || !bridgeOnline || !editInstructionZh.trim()"
              @click="runSpecialtyTool('qwen_edit', selectedItem)"
            >
              {{ toolBusy ? "正在执行 4 步修图..." : "🚀 执行 4 步极速修图 (Qwen-Edit)" }}
            </button>
          </div>
        </div>

        <div class="cs-inspector-actions">
          <button
            v-if="workshopSession"
            type="button"
            class="cs-btn full lock-return-btn"
            :disabled="importingAsset"
            @click="lockAndReturnToCanvas(selectedItem)"
          >
            {{
              importingAsset
                ? "锁定回传中..."
                : `🔒 锁定定版并回传无限画板（${workshopSession.assetName}）`
            }}
          </button>
          <button
            v-else
            type="button"
            class="cs-btn full import-asset-btn"
            @click="openImportModal(selectedItem)"
          >
            📥 送入导演台资产库（免重写词）
          </button>
          <button type="button" class="cs-btn full" @click="loadItemIntoEditor(selectedItem)">
            📋 载入提示词到左侧微调
          </button>
          <button
            type="button"
            class="cs-btn full primary-soft"
            :disabled="generating || !bridgeOnline"
            @click="refineItemWithEngine(selectedItem, 'flux2_dev')"
          >
            🏆 同词换 FLUX.2 [dev] 最高画质重绘
          </button>
          <button
            type="button"
            class="cs-btn full"
            :disabled="generating || !bridgeOnline"
            @click="refineItemWithEngine(selectedItem, 'minimax_h3')"
          >
            🎨 同词换 MiniMax-H3 高精重绘
          </button>
          <div class="cs-anchor-btn-row">
            <button
              type="button"
              class="cs-tool-btn"
              :class="{ active: styleAnchors.texture && styleAnchors.texture.relPath === selectedItem.rel_path }"
              title="锁定为全片材质与笔触风格锚点（参考图 1）"
              @click="setAsStyleAnchor('texture', selectedItem)"
            >
              🖌 设为材质锚点
            </button>
            <button
              type="button"
              class="cs-tool-btn"
              :class="{ active: styleAnchors.color && styleAnchors.color.relPath === selectedItem.rel_path }"
              title="锁定为全片色彩与光影氛围锚点（参考图 2）"
              @click="setAsStyleAnchor('color', selectedItem)"
            >
              🎨 设为色彩锚点
            </button>
          </div>
          <button type="button" class="cs-btn full" @click="addAsReference(selectedItem)">
            🖼 设为{{ hasAnyStyleAnchor && styleAnchors.enabled ? "主体/锁脸" : "" }}参考图
          </button>
          <button type="button" class="cs-btn full director-btn" @click="handoffToDirector(selectedItem)">
            🎬 送入导演工作台立项
          </button>
        </div>
      </template>
    </aside>

    <!-- 方式 A：送入导演台资产库认领弹窗（新建 + 绑定替换二合一） -->
    <div v-if="importModalOpen && selectedItem" class="cs-modal-backdrop" @click.self="importModalOpen = false">
      <div class="cs-modal">
        <div class="cs-row-between">
          <h3>📥 送入导演台资产库</h3>
          <button type="button" class="cs-btn xs" @click="importModalOpen = false">✕</button>
        </div>

        <div class="cs-section">
          <label class="cs-label">目标导演项目</label>
          <select v-model="importProjectId" class="cs-select" @change="onImportProjectChange">
            <option v-for="p in directorProjects" :key="p.project_id" :value="p.project_id">
              {{ p.title }} ({{ p.project_id }})
            </option>
          </select>
        </div>

        <div class="cs-section">
          <label class="cs-label">目标项目 HDD 目录（自动拷贝定版图到 01_assets/）</label>
          <div class="cs-dir-row">
            <input
              v-model="importProjectRoot"
              type="text"
              class="cs-input"
              placeholder="例如 X:\AI_Projects\我的影片"
            />
            <button
              type="button"
              class="cs-btn sm"
              :disabled="!bridgeOnline"
              title="选择目标导演项目文件夹"
              @click="pickImportProjectRoot"
            >
              📂
            </button>
          </div>
        </div>

        <div class="cs-section">
          <label class="cs-label">认领方式</label>
          <div class="cs-engine-grid">
            <button
              type="button"
              class="cs-seg-btn"
              :class="{ active: importMode === 'create' }"
              @click="importMode = 'create'"
            >
              ➕ 作为新资产加入
            </button>
            <button
              type="button"
              class="cs-seg-btn"
              :class="{ active: importMode === 'bind' }"
              :disabled="importTargetAssets.length === 0"
              @click="importMode = 'bind'"
            >
              🔗 绑定已有槽位 ({{ importTargetAssets.length }})
            </button>
          </div>
        </div>

        <template v-if="importMode === 'create'">
          <div class="cs-two-col">
            <div class="cs-section">
              <label class="cs-label">资产类型</label>
              <select v-model="importAssetType" class="cs-select" @change="refreshDefaultAssetId">
                <option value="character">角色 (character)</option>
                <option value="scene">场景 (scene)</option>
                <option value="prop">道具 (prop)</option>
              </select>
            </div>
            <div class="cs-section">
              <label class="cs-label">资产 ID（英文/数字）</label>
              <input v-model="importAssetId" type="text" class="cs-input" placeholder="char_01" />
            </div>
          </div>
          <div class="cs-section">
            <label class="cs-label">资产名称（中文）</label>
            <input v-model="importAssetName" type="text" class="cs-input" placeholder="例如：白衣尖耳少女" />
          </div>
        </template>

        <template v-else>
          <div class="cs-section">
            <label class="cs-label">选择要绑定替换的现有资产槽位</label>
            <select v-model="importBindAssetId" class="cs-select">
              <option v-for="a in importTargetAssets" :key="a.asset_id" :value="a.asset_id">
                [{{ a.type }}] {{ a.name || a.asset_id }} ({{ a.asset_id }})
              </option>
            </select>
          </div>
        </template>

        <div class="cs-modal-footer">
          <button type="button" class="cs-btn" @click="importModalOpen = false">取消</button>
          <button
            type="button"
            class="cs-btn generate-btn"
            style="width: auto; padding: 8px 18px; font-size: 13px"
            :disabled="importingAsset || !importProjectId"
            @click="confirmImportToDirectorAsset"
          >
            {{ importingAsset ? "拷贝定版中..." : "✓ 确认导入并定版" }}
          </button>
        </div>
      </div>
    </div>

    <!-- Fullscreen Lightbox -->
    <div v-if="lightboxOpen && selectedItem" class="cs-lightbox" @click="lightboxOpen = false">
      <img :src="mediaUrl(selectedItem.rel_path)" :alt="selectedItem.concept_id" @click.stop />
      <button type="button" class="cs-lightbox-close" @click="lightboxOpen = false">✕</button>
    </div>
  </div>
  </div>
</template>

<script lang="ts">
import Vue from "vue";
import { isAIConfigured, loadAIConfig } from "../services/nlEngineService";
import {
  DEFAULT_COMFY_BRIDGE_URL,
  buildMediaUrl,
  loadSavedParentDir,
  loadSavedProjectRoot,
  pingBridge,
  pollJobUntilDone,
  requestPickDirectory,
  saveProjectRoot,
} from "./comfyBridge";
import {
  CONCEPT_RESOLUTION_PRESETS,
  DEFAULT_CONCEPT_ENGINE,
  buildConceptId,
  loadConceptFavorites,
  loadSavedConceptRoot,
  loadStyleAnchors,
  requestConceptTool,
  requestGenerateConcept,
  requestImportConceptToAsset,
  requestListConcepts,
  saveConceptRoot,
  saveStyleAnchors,
  toggleConceptFavorite,
  upsertConceptAssetIntoDirectorProject,
  type ConceptEngine,
  type ConceptItem,
  type ConceptToolType,
  type StyleAnchorSlot,
  type StyleAnchorsState,
  type StyleTargetMode,
} from "./conceptBridge";
import {
  IMAGE_ENGINE_SPECS,
  buildOfficialEditUserMessage,
  buildOfficialPromptUserMessage,
  composeStyleAnchorExecution,
  getImageEngineSpec,
  getOfficialEditSystemPrompt,
  getOfficialPromptSystemPrompt,
  sanitizeCompiledPromptForEngine,
  type ImageEngineSpec,
} from "./modelPromptCompiler";
import {
  clearAssetWorkshopSession,
  consumePendingConceptPrompt,
  getAssetWorkshopSession,
  requestOpenCanvasBoard,
  sendPromptToDirector,
  subscribeAssetWorkshopSession,
  subscribeConceptPrompt,
  type AssetWorkshopSession,
  type ConceptBridgePayload,
} from "./promptBridge";
import type { AssetType, ManifestAsset } from "./schema";
import {
  getActiveProjectId,
  listProjects,
  loadProjectSnapshot,
  type ProjectSummary,
} from "./storage";

export default Vue.extend({
  name: "ConceptStudio",
  data() {
    let initialRoot = loadSavedConceptRoot();
    if (!initialRoot) {
      const parentDir = loadSavedParentDir();
      if (parentDir) {
        const sep = parentDir.includes("\\") ? "\\" : "/";
        initialRoot = `${parentDir.replace(/[\\/]+$/, "")}${sep}_concept_studio`;
      }
    }
    return {
      bridgeUrl: DEFAULT_COMFY_BRIDGE_URL,
      bridgeOnline: false,
      checkingBridge: false,
      conceptRoot: initialRoot,
      engine: DEFAULT_CONCEPT_ENGINE as ConceptEngine,
      engineSpecs: IMAGE_ENGINE_SPECS,
      promptZh: "",
      promptEn: "",
      negativePromptZh: "",
      negativePromptEn: "",
      showLeftEnPrompt: false,
      showRightEnPrompt: false,
      resolutionKey: CONCEPT_RESOLUTION_PRESETS[0].key as string,
      resolutionPresets: CONCEPT_RESOLUTION_PRESETS,
      batchCount: 1 as number,
      seedInput: "",
      refRelPaths: [] as string[],
      styleAnchors: loadStyleAnchors(initialRoot) as StyleAnchorsState,
      items: [] as ConceptItem[],
      favorites: loadConceptFavorites(),
      filterMode: "all" as "all" | "fav" | "flux2_dev" | "z_image_turbo" | "minimax_h3",
      selectedId: "",
      loadingGallery: false,
      generating: false,
      abortRequested: false,
      genCurrent: 0,
      genTotal: 0,
      aiBusy: false,
      toolBusy: false,
      toolBusyLabel: "",
      editDrawerOpen: false,
      editInstructionZh: "",
      statusNotice: "",
      statusNoticeType: "info" as "info" | "ok" | "error",
      mediaCacheBust: Date.now(),
      lightboxOpen: false,
      unsubscribeConceptPrompt: null as null | (() => void),
      unsubscribeWorkshop: null as null | (() => void),
      workshopSession: getAssetWorkshopSession() as AssetWorkshopSession | null,
      // 方式 A: 导入到导演台资产库弹窗状态
      importModalOpen: false,
      importingAsset: false,
      directorProjects: [] as ProjectSummary[],
      importProjectId: "",
      importProjectRoot: "",
      importMode: "create" as "create" | "bind",
      importAssetType: "character" as AssetType,
      importAssetId: "",
      importAssetName: "",
      importBindAssetId: "",
      importTargetAssets: [] as ManifestAsset[],
    };
  },
  computed: {
    activeEngineSpec(): ImageEngineSpec {
      return getImageEngineSpec(this.engine);
    },
    hasAnyStyleAnchor(): boolean {
      return Boolean(this.styleAnchors.texture || this.styleAnchors.color);
    },
    activePreset(): (typeof CONCEPT_RESOLUTION_PRESETS)[number] {
      return (
        CONCEPT_RESOLUTION_PRESETS.find((p) => p.key === this.resolutionKey) ||
        CONCEPT_RESOLUTION_PRESETS[0]
      );
    },
    effectivePrompt(): string {
      return (this.promptEn.trim() || this.promptZh.trim());
    },
    canGenerate(): boolean {
      return (
        this.bridgeOnline &&
        !this.generating &&
        Boolean(this.conceptRoot.trim()) &&
        Boolean(this.effectivePrompt)
      );
    },
    filteredItems(): ConceptItem[] {
      if (this.filterMode === "fav") {
        const favSet = new Set(this.favorites);
        return this.items.filter((it) => favSet.has(it.concept_id));
      }
      if (this.filterMode === "flux2_dev" || this.filterMode === "z_image_turbo" || this.filterMode === "minimax_h3") {
        return this.items.filter((it) => it.engine === this.filterMode);
      }
      return this.items;
    },
    selectedItem(): ConceptItem | null {
      if (!this.selectedId) return null;
      return this.items.find((it) => it.concept_id === this.selectedId) || null;
    },
  },
  async mounted() {
    const pending = consumePendingConceptPrompt();
    if (pending) {
      this.applyIncomingConceptPrompt(pending);
    }
    this.unsubscribeConceptPrompt = subscribeConceptPrompt((payload) => {
      if (payload) {
        const consumed = consumePendingConceptPrompt();
        if (consumed) this.applyIncomingConceptPrompt(consumed);
      }
    });
    this.unsubscribeWorkshop = subscribeAssetWorkshopSession((session) => {
      this.workshopSession = session;
      if (session && this.hasAnyStyleAnchor) {
        this.styleAnchors.targetMode = session.assetType === "character" ? "character_turnaround" : "new_scene";
        saveStyleAnchors(this.conceptRoot, this.styleAnchors);
      }
    });
    if (this.workshopSession && this.hasAnyStyleAnchor) {
      this.styleAnchors.targetMode =
        this.workshopSession.assetType === "character" ? "character_turnaround" : "new_scene";
    }
    await this.checkBridge();
    if (this.bridgeOnline && this.conceptRoot.trim()) {
      await this.refreshGallery();
    }
  },
  beforeDestroy() {
    if (this.unsubscribeConceptPrompt) {
      this.unsubscribeConceptPrompt();
      this.unsubscribeConceptPrompt = null;
    }
    if (this.unsubscribeWorkshop) {
      this.unsubscribeWorkshop();
      this.unsubscribeWorkshop = null;
    }
  },
  methods: {
    exitWorkshopSession() {
      clearAssetWorkshopSession();
      this.setNotice("已退出资产定妆联动，当前为自由抽卡模式。", "info");
    },
    async lockAndReturnToCanvas(item: ConceptItem) {
      const session = this.workshopSession;
      if (!session) return;
      const targetRoot = (
        session.projectRoot ||
        loadSavedProjectRoot(session.projectId) ||
        (loadProjectSnapshot(session.projectId) as any)?.local_project_root ||
        ""
      ).trim();

      this.importingAsset = true;
      try {
        let approvedRelPath = `01_assets/${session.assetId}.png`;
        if (this.bridgeOnline && targetRoot && this.conceptRoot.trim()) {
          saveProjectRoot(session.projectId, targetRoot);
          const copyRes = await requestImportConceptToAsset(
            {
              conceptRoot: this.conceptRoot.trim(),
              conceptRelPath: item.rel_path,
              projectRoot: targetRoot,
              assetId: session.assetId,
            },
            this.bridgeUrl,
          );
          approvedRelPath = copyRes.approved_rel_path;
        }

        const res = upsertConceptAssetIntoDirectorProject({
          projectId: session.projectId,
          mode: "bind",
          assetId: session.assetId,
          name: session.assetName || session.assetId,
          type: session.assetType,
          prompt: item.prompt || session.promptEn || "",
          promptZh: item.prompt_zh || session.promptZh || "",
          approvedRelPath,
        });

        if (!res.ok) {
          throw new Error(res.error || "写入导演项目失败");
        }

        clearAssetWorkshopSession();
        requestOpenCanvasBoard();
      } catch (err) {
        this.setNotice(`锁定回传失败：${err instanceof Error ? err.message : String(err)}`, "error");
      } finally {
        this.importingAsset = false;
      }
    },
    applyIncomingConceptPrompt(payload: ConceptBridgePayload) {
      if (payload.promptZh) this.promptZh = payload.promptZh;
      if (payload.promptEn) this.promptEn = payload.promptEn;
      if (payload.negativePromptZh !== undefined) this.negativePromptZh = payload.negativePromptZh;
      if (payload.negativePromptEn !== undefined) this.negativePromptEn = payload.negativePromptEn;
      this.setNotice(`🎨 已接收来自「${payload.source}」的提示词，可直接点击「🚀 立即出图」！`, "ok");
    },
    setNotice(msg: string, type: "info" | "ok" | "error" = "info") {
      this.statusNotice = msg;
      this.statusNoticeType = type;
    },
    mediaUrl(relPath: string): string {
      return buildMediaUrl(this.conceptRoot, relPath, this.bridgeUrl, this.mediaCacheBust);
    },
    isFav(conceptId: string): boolean {
      return this.favorites.includes(conceptId);
    },
    onToggleFav(conceptId: string) {
      this.favorites = toggleConceptFavorite(conceptId);
    },
    onRootManualChange() {
      saveConceptRoot(this.conceptRoot);
      this.styleAnchors = loadStyleAnchors(this.conceptRoot);
      if (this.bridgeOnline && this.conceptRoot.trim()) {
        this.refreshGallery();
      }
    },
    onStyleAnchorsChanged() {
      saveStyleAnchors(this.conceptRoot, this.styleAnchors);
    },
    setStyleTargetMode(mode: StyleTargetMode) {
      this.styleAnchors.targetMode = mode;
      saveStyleAnchors(this.conceptRoot, this.styleAnchors);
    },
    setAsStyleAnchor(slot: StyleAnchorSlot, item: ConceptItem) {
      this.styleAnchors[slot] = { conceptId: item.concept_id, relPath: item.rel_path };
      this.styleAnchors.enabled = true;
      saveStyleAnchors(this.conceptRoot, this.styleAnchors);
      let switchedHint = "";
      if (!this.activeEngineSpec.supportsRefs) {
        this.engine = "flux2_dev";
        switchedHint = "（已自动切换至 🏆 FLUX.2 [dev] 以启用多图画风锁）";
      }
      const slotLabel = slot === "texture" ? "材质笔触锚点 (图1)" : "色彩氛围锚点 (图2)";
      this.setNotice(`🔒 已锁定 ${item.concept_id} 为全片「${slotLabel}」${switchedHint}`, "ok");
    },
    clearStyleAnchor(slot: StyleAnchorSlot) {
      this.styleAnchors[slot] = null;
      saveStyleAnchors(this.conceptRoot, this.styleAnchors);
    },
    async checkBridge() {
      this.checkingBridge = true;
      try {
        const res = await pingBridge(this.bridgeUrl);
        this.bridgeOnline = res.online;
        if (!res.online) {
          this.setNotice("未检测到本机 ComfyUI (127.0.0.1:8188)，请先启动 ComfyUI Desktop。", "error");
        } else if (this.statusNoticeType === "error") {
          this.statusNotice = "";
        }
      } finally {
        this.checkingBridge = false;
      }
    },
    async pickConceptDirectory() {
      try {
        const res = await requestPickDirectory(
          { initial_dir: this.conceptRoot || loadSavedParentDir(), title: "选择概念库保存目录 (建议 HDD)" },
          this.bridgeUrl,
        );
        if (!res.cancelled && res.selected_dir) {
          this.conceptRoot = res.selected_dir;
          saveConceptRoot(this.conceptRoot);
          this.styleAnchors = loadStyleAnchors(this.conceptRoot);
          await this.refreshGallery();
          this.setNotice(`已绑定概念库目录：${this.conceptRoot}`, "ok");
        }
      } catch (err) {
        this.setNotice(`目录选择失败：${err instanceof Error ? err.message : String(err)}`, "error");
      }
    },
    async refreshGallery() {
      if (!this.conceptRoot.trim()) return;
      this.loadingGallery = true;
      try {
        const list = await requestListConcepts(this.conceptRoot.trim(), this.bridgeUrl);
        this.items = list;
        this.mediaCacheBust = Date.now();
        if (!this.selectedId && list.length > 0) {
          this.selectedId = list[0].concept_id;
        }
      } catch (err) {
        this.setNotice(`刷新画廊失败：${err instanceof Error ? err.message : String(err)}`, "error");
      } finally {
        this.loadingGallery = false;
      }
    },
    async callByokChat(systemPrompt: string, userPrompt: string): Promise<string> {
      const cfg = loadAIConfig();
      if (!isAIConfigured(cfg)) {
        throw new Error("请先在「导演工作台」右上角配置 BYOK AI 模型 API Key");
      }
      const baseUrl = cfg.baseUrl.replace(/\/+$/, "");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (cfg.apiKey && cfg.apiKey.trim()) {
        headers.Authorization = `Bearer ${cfg.apiKey.trim()}`;
      }
      const resp = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0.7,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error?.message || `AI HTTP ${resp.status}`);
      }
      const text = String(data?.choices?.[0]?.message?.content || "").trim();
      if (!text) throw new Error("AI 返回空内容");
      return text;
    },
    async expandPromptWithAI() {
      if (!this.promptZh.trim()) return;
      this.aiBusy = true;
      try {
        const expanded = await this.callByokChat(
          "你是电影概念艺术总监。请把用户的简短中文画面想法扩写为 80-150 字极具画面感、材质纹理、光影层次与构图景深的中文描述，直接输出正文，不要加标题或解释。",
          this.promptZh.trim(),
        );
        this.promptZh = expanded;
        this.setNotice("✨ 已扩写中文画面细节，点击「🔄 译为英文」或直接出图。", "ok");
      } catch (err) {
        this.setNotice(err instanceof Error ? err.message : String(err), "error");
      } finally {
        this.aiBusy = false;
      }
    },
    async translateZhToEnWithAI() {
      if (!this.promptZh.trim()) return;
      this.aiBusy = true;
      try {
        const sysPrompt = getOfficialPromptSystemPrompt(this.engine, {
          hasRefs: this.activeEngineSpec.supportsRefs && this.refRelPaths.length > 0,
        });
        const userMsg = buildOfficialPromptUserMessage(this.engine, {
          promptZh: this.promptZh.trim(),
          negativeZh: this.negativePromptZh.trim(),
          refCount: this.activeEngineSpec.supportsRefs ? this.refRelPaths.length : 0,
        });
        const rawEn = await this.callByokChat(sysPrompt, userMsg);
        this.promptEn = sanitizeCompiledPromptForEngine(this.engine, rawEn);
        this.setNotice(`🔄 已按「${this.activeEngineSpec.protocolName}」编译为精准英文提示词。`, "ok");
      } catch (err) {
        this.setNotice(err instanceof Error ? err.message : String(err), "error");
      } finally {
        this.aiBusy = false;
      }
    },
    async runGenerateBatch() {
      if (!this.canGenerate) return;
      saveConceptRoot(this.conceptRoot);
      this.generating = true;
      this.abortRequested = false;
      this.genTotal = this.batchCount;
      this.genCurrent = 0;

      const parsedSeed = this.seedInput.trim() ? Number.parseInt(this.seedInput.trim(), 10) : NaN;
      const baseSeed = Number.isFinite(parsedSeed) && parsedSeed >= 0 ? parsedSeed : null;

      try {
        for (let i = 0; i < this.batchCount; i++) {
          if (this.abortRequested) {
            this.setNotice(`已停止生成（已完成 ${i}/${this.batchCount} 张）`, "info");
            break;
          }
          this.genCurrent = i + 1;
          const conceptId = buildConceptId(this.engine, i);
          const seed = baseSeed !== null ? baseSeed + i : Math.floor(1 + Math.random() * 2147483640);
          const composed = composeStyleAnchorExecution({
            basePrompt: this.effectivePrompt,
            engine: this.engine,
            anchors: this.styleAnchors,
            subjectRefRelPaths: this.activeEngineSpec.supportsRefs ? [...this.refRelPaths] : [],
          });
          const submitted = await requestGenerateConcept(
            {
              conceptRoot: this.conceptRoot.trim(),
              conceptId,
              engine: this.engine,
              prompt: composed.finalPrompt,
              promptZh: this.promptZh.trim(),
              negativePrompt: (this.negativePromptEn.trim() || this.negativePromptZh.trim()),
              negativePromptZh: this.negativePromptZh.trim(),
              width: this.activePreset.width,
              height: this.activePreset.height,
              seed,
              refRelPaths: composed.finalRefRelPaths,
            },
            this.bridgeUrl,
          );

          const job = await pollJobUntilDone(submitted.prompt_id, {
            baseUrl: this.bridgeUrl,
            intervalMs: 1200,
            shouldAbort: () => this.abortRequested,
          });

          if (job.status === "aborted") {
            this.setNotice(`已中止等待（已完成 ${i}/${this.batchCount} 张）`, "info");
            break;
          }
          if (job.status !== "done") {
            throw new Error(job.error || `渲染失败 (${job.status})`);
          }

          await this.refreshGallery();
          this.selectedId = conceptId;
        }
        if (!this.abortRequested) {
          this.setNotice(`✅ 已完成 ${this.batchCount} 张概念图渲染！`, "ok");
        }
      } catch (err) {
        this.setNotice(`出图失败：${err instanceof Error ? err.message : String(err)}`, "error");
      } finally {
        this.generating = false;
      }
    },
    loadItemIntoEditor(item: ConceptItem) {
      if (item.prompt_zh) this.promptZh = item.prompt_zh;
      if (item.prompt) this.promptEn = item.prompt;
      this.negativePromptZh = item.negative_prompt_zh || "";
      this.negativePromptEn = item.negative_prompt || "";
      if (item.seed) this.seedInput = String(item.seed);
      this.setNotice(`已载入 ${item.concept_id} 的提示词与种子到左侧。`, "ok");
    },
    async refineItemWithEngine(item: ConceptItem, targetEngine: ConceptEngine) {
      this.engine = targetEngine;
      this.promptZh = item.prompt_zh || this.promptZh;
      this.promptEn = item.prompt || this.promptEn;
      this.negativePromptZh = item.negative_prompt_zh || this.negativePromptZh;
      this.negativePromptEn = item.negative_prompt || this.negativePromptEn;
      this.seedInput = item.seed ? String(item.seed) : "";
      this.batchCount = 1;
      await this.$nextTick();
      await this.runGenerateBatch();
    },
    addAsReference(item: ConceptItem) {
      if (!this.activeEngineSpec.supportsRefs) {
        this.engine = "flux2_dev";
      }
      const limit = getImageEngineSpec(this.engine).maxRefs || 4;
      if (!this.refRelPaths.includes(item.rel_path)) {
        if (this.refRelPaths.length >= limit) {
          this.refRelPaths.shift();
        }
        this.refRelPaths.push(item.rel_path);
      }
      this.setNotice(`已将 ${item.concept_id} 加入 ${getImageEngineSpec(this.engine).label} 参考图列表。`, "ok");
    },
    handoffToDirector(item: ConceptItem) {
      const text = item.prompt_zh || item.prompt;
      if (text) {
        sendPromptToDirector(text, "概念工作台");
      }
      this.$emit("switch-mode", "director");
    },
    openImportModal(item: ConceptItem) {
      const projects = listProjects();
      this.directorProjects = projects;
      const activeId = getActiveProjectId();
      this.importProjectId =
        (activeId && projects.some((p) => p.project_id === activeId) ? activeId : projects[0]?.project_id) || "";
      this.importMode = "create";
      this.importAssetType = "character";
      const rawName = (item.prompt_zh || item.concept_id || "概念资产").trim().slice(0, 12);
      this.importAssetName = rawName;
      this.syncImportProjectContext();
      this.refreshDefaultAssetId();
      this.importModalOpen = true;
    },
    syncImportProjectContext() {
      if (!this.importProjectId) {
        this.importProjectRoot = "";
        this.importTargetAssets = [];
        this.importBindAssetId = "";
        return;
      }
      const snap = loadProjectSnapshot(this.importProjectId);
      const savedRoot = loadSavedProjectRoot(this.importProjectId);
      this.importProjectRoot = savedRoot || (snap as any)?.local_project_root || "";
      this.importTargetAssets = snap?.assets ? [...snap.assets] : [];
      this.importBindAssetId = this.importTargetAssets[0]?.asset_id || "";
      if (this.importMode === "bind" && this.importTargetAssets.length === 0) {
        this.importMode = "create";
      }
    },
    onImportProjectChange() {
      this.syncImportProjectContext();
      this.refreshDefaultAssetId();
    },
    refreshDefaultAssetId() {
      const prefix =
        this.importAssetType === "character" ? "char" : this.importAssetType === "scene" ? "scene" : "prop";
      const existingIds = new Set(this.importTargetAssets.map((a) => a.asset_id));
      let idx = 1;
      while (existingIds.has(`${prefix}_${String(idx).padStart(2, "0")}`)) {
        idx += 1;
      }
      this.importAssetId = `${prefix}_${String(idx).padStart(2, "0")}`;
    },
    async pickImportProjectRoot() {
      try {
        const res = await requestPickDirectory(
          { initial_dir: this.importProjectRoot || loadSavedParentDir(), title: "选择目标导演项目的 HDD 目录" },
          this.bridgeUrl,
        );
        if (!res.cancelled && res.selected_dir) {
          this.importProjectRoot = res.selected_dir;
          if (this.importProjectId) {
            saveProjectRoot(this.importProjectId, this.importProjectRoot);
          }
        }
      } catch (err) {
        this.setNotice(`选择目录失败：${err instanceof Error ? err.message : String(err)}`, "error");
      }
    },
    async confirmImportToDirectorAsset() {
      const item = this.selectedItem;
      if (!item || !this.importProjectId) return;

      const isBind = this.importMode === "bind" && Boolean(this.importBindAssetId);
      const targetSlot = isBind
        ? this.importTargetAssets.find((a) => a.asset_id === this.importBindAssetId)
        : null;
      const assetId = (targetSlot ? targetSlot.asset_id : this.importAssetId).trim().replace(/[^A-Za-z0-9_-]/g, "_");
      if (!assetId) {
        this.setNotice("请填写合法的英文/数字资产 ID。", "error");
        return;
      }

      this.importingAsset = true;
      try {
        let approvedRelPath = `01_assets/${assetId}.png`;
        if (this.bridgeOnline && this.importProjectRoot.trim() && this.conceptRoot.trim()) {
          saveProjectRoot(this.importProjectId, this.importProjectRoot.trim());
          const copyRes = await requestImportConceptToAsset(
            {
              conceptRoot: this.conceptRoot.trim(),
              conceptRelPath: item.rel_path,
              projectRoot: this.importProjectRoot.trim(),
              assetId,
            },
            this.bridgeUrl,
          );
          approvedRelPath = copyRes.approved_rel_path;
        }

        const res = upsertConceptAssetIntoDirectorProject({
          projectId: this.importProjectId,
          mode: isBind ? "bind" : "create",
          assetId,
          name: targetSlot ? targetSlot.name || assetId : this.importAssetName.trim() || assetId,
          type: targetSlot ? targetSlot.type : this.importAssetType,
          prompt: item.prompt || "",
          promptZh: item.prompt_zh || "",
          approvedRelPath,
        });

        if (!res.ok) {
          throw new Error(res.error || "写入导演项目失败");
        }

        this.importModalOpen = false;
        this.setNotice(
          `✅ 已将概念图导入并定版为导演台资产「${res.asset?.name || assetId}」(${assetId})！`,
          "ok",
        );
      } catch (err) {
        this.setNotice(`导入失败：${err instanceof Error ? err.message : String(err)}`, "error");
      } finally {
        this.importingAsset = false;
      }
    },
    isTransparentEngine(eng: string): boolean {
      return eng === "rgba_layer" || eng === "rmbg";
    },
    engineBadgeText(eng: string): string {
      if (eng === "flux2_dev") return "FLUX.2";
      if (eng === "minimax_h3") return "H3";
      if (eng === "z_image_turbo") return "Z-Turbo";
      if (eng === "qwen_edit") return "Edit";
      if (eng === "rgba_layer") return "RGBA";
      if (eng === "rmbg") return "抠图";
      return "IMG";
    },
    engineLabelText(eng: string): string {
      if (eng === "flux2_dev") return "🏆 FLUX.2 [dev]";
      if (eng === "minimax_h3") return "🎨 MiniMax-H3";
      if (eng === "z_image_turbo") return "⚡ Z-Image-Turbo";
      if (eng === "qwen_edit") return "✏ Qwen-Edit 4步";
      if (eng === "rgba_layer") return "🧅 透明图层 (RGBA)";
      if (eng === "rmbg") return "✂ 一键抠图 (RGBA)";
      return eng || "概念图";
    },
    async runSpecialtyTool(tool: ConceptToolType, item: ConceptItem) {
      if (!this.bridgeOnline || !this.conceptRoot.trim() || this.toolBusy || this.generating) return;
      const toolLabels: Record<ConceptToolType, string> = {
        qwen_edit: "✏ Qwen-Edit 4步定向修图",
        split_layers: "🧅 Qwen-Layered 拆4层透明 RGBA",
        remove_bg: "✂ BiRefNet 一键抠图去背",
      };
      const prefixMap: Record<ConceptToolType, string> = {
        qwen_edit: "edit",
        split_layers: "layer",
        remove_bg: "rmbg",
      };

      const rawZh = this.editInstructionZh.trim();
      if (tool === "qwen_edit" && !rawZh) {
        this.setNotice("请先输入中文定向修图或改字指令。", "error");
        return;
      }

      this.toolBusy = true;
      this.toolBusyLabel = toolLabels[tool];
      try {
        let compiledPrompt = rawZh;
        if (tool === "qwen_edit") {
          const cfg = loadAIConfig();
          if (isAIConfigured(cfg)) {
            try {
              const rawEn = await this.callByokChat(
                getOfficialEditSystemPrompt(),
                buildOfficialEditUserMessage(rawZh),
              );
              compiledPrompt = sanitizeCompiledPromptForEngine("flux2_dev", rawEn) || rawZh;
            } catch {
              // Fallback gracefully to direct Chinese instruction (Qwen2.5-VL 7B natively understands Chinese)
              compiledPrompt = rawZh;
            }
          }
        }

        const now = new Date();
        const stamp = [
          now.getFullYear(),
          String(now.getMonth() + 1).padStart(2, "0"),
          String(now.getDate()).padStart(2, "0"),
          String(now.getHours()).padStart(2, "0"),
          String(now.getMinutes()).padStart(2, "0"),
          String(now.getSeconds()).padStart(2, "0"),
        ].join("");
        const rand = Math.floor(1000 + Math.random() * 9000);
        const outputId = `concept_${prefixMap[tool]}_${stamp}_${rand}`;
        const seed = Math.floor(1 + Math.random() * 2147483640);

        const submitted = await requestConceptTool(
          {
            conceptRoot: this.conceptRoot.trim(),
            sourceRelPath: item.rel_path,
            outputId,
            tool,
            prompt: compiledPrompt,
            promptZh: tool === "qwen_edit" ? rawZh : "",
            layers: 4,
            seed,
          },
          this.bridgeUrl,
        );

        const job = await pollJobUntilDone(submitted.prompt_id, {
          baseUrl: this.bridgeUrl,
          intervalMs: 1200,
        });
        if (job.status !== "done") {
          throw new Error(job.error || `专项工具执行失败 (${job.status})`);
        }

        await this.refreshGallery();
        if (submitted.output_ids && submitted.output_ids.length > 0) {
          this.selectedId = submitted.output_ids[0];
        }
        if (tool === "qwen_edit") {
          this.editDrawerOpen = false;
        }
        const extraMsg =
          tool === "split_layers"
            ? `已拆出 ${submitted.output_ids.length} 张透明 RGBA 图层到画廊！`
            : tool === "remove_bg"
              ? "已输出透明背景 RGBA 抠图到画廊！"
              : "4 步极速定向修图完成，已加入画廊！";
        this.setNotice(`✅ ${extraMsg}`, "ok");
      } catch (err) {
        this.setNotice(`${toolLabels[tool]}失败：${err instanceof Error ? err.message : String(err)}`, "error");
      } finally {
        this.toolBusy = false;
        this.toolBusyLabel = "";
      }
    },
    async copyText(text: string) {
      try {
        await navigator.clipboard.writeText(text);
        this.setNotice("已复制到剪贴板。", "ok");
      } catch {
        this.setNotice("复制失败，请手动选中复制。", "error");
      }
    },
  },
});
</script>

<style lang="scss" scoped>
.concept-studio-shell {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 68px);
}

.cs-workshop-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 8px 14px 0;
  padding: 8px 14px;
  border-radius: 12px;
  background: linear-gradient(135deg, rgba(16, 185, 129, 0.18), rgba(14, 165, 233, 0.2));
  border: 1px solid rgba(52, 211, 153, 0.45);
  font-size: 12.5px;
  color: var(--pa-text-1);

  .cs-wb-left {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .cs-wb-tag {
    font-size: 11px;
    font-weight: 700;
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(16, 185, 129, 0.28);
    color: #6ee7b7;
  }
  .cs-wb-id {
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 6px;
    background: rgba(15, 23, 42, 0.45);
    color: #7dd3fc;
  }
  .cs-wb-tip {
    font-size: 11.5px;
    color: var(--pa-text-muted);
  }
}

.concept-studio {
  display: grid;
  grid-template-columns: 390px minmax(0, 1fr) 370px;
  gap: 12px;
  flex: 1;
  min-height: 0;
  padding: 10px 14px 14px;
  box-sizing: border-box;
  color: var(--pa-text-2);

  @media (max-width: 1180px) {
    grid-template-columns: 340px minmax(0, 1fr);
    height: auto;
    min-height: calc(100vh - 68px);
  }
}

.cs-panel {
  background: var(--pa-glass-island);
  border: 1px solid var(--pa-border);
  border-radius: 16px;
  backdrop-filter: blur(18px);
  box-shadow: var(--pa-shadow-island);
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  overflow-x: hidden;
  min-width: 0;
  padding: 14px;
  gap: 12px;
}

.cs-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex-shrink: 0;
}

.cs-row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.cs-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--pa-text-muted);
}

.cs-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--pa-border);
  background: var(--pa-glass-pill);

  .cs-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #ef4444;
  }

  &.online {
    color: #34d399;
    border-color: rgba(52, 211, 153, 0.35);
    .cs-dot {
      background: #10b981;
      box-shadow: 0 0 8px #10b981;
    }
  }
}

.cs-dir-row {
  display: flex;
  gap: 6px;
}

.cs-input,
.cs-select,
.cs-textarea {
  width: 100%;
  box-sizing: border-box;
  background: var(--pa-glass-input);
  border: 1px solid var(--pa-border);
  border-radius: 10px;
  color: var(--pa-text-1);
  padding: 8px 10px;
  font-size: 12.5px;
  outline: none;

  &:focus {
    border-color: rgba(56, 189, 248, 0.65);
  }
}

.cs-textarea {
  resize: vertical;
  line-height: 1.55;
  &.mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11.5px;
  }
  &.cs-zh-main-area {
    min-height: 185px;
    font-size: 13px;
    line-height: 1.65;
  }
  &.cs-neg-area {
    min-height: 66px;
    font-size: 12.5px;
    border-color: rgba(244, 63, 94, 0.28);
    &:focus {
      border-color: rgba(244, 63, 94, 0.65);
    }
  }
}

.cs-neg-label {
  color: #fda4af;
}

.cs-en-collapse {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
}

.cs-en-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 6px 9px;
  border-radius: 8px;
  border: 1px dashed var(--pa-border);
  background: rgba(15, 23, 42, 0.22);
  color: var(--pa-text-muted);
  font-size: 11.5px;
  cursor: pointer;
  &:hover {
    color: var(--pa-text-1);
    border-color: rgba(56, 189, 248, 0.45);
  }
  .cs-en-status {
    font-size: 10.5px;
    color: #7dd3fc;
  }
}

.cs-protocol-tag {
  font-size: 10.5px;
  color: #38bdf8;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cs-engine-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 8px;
  &.three-col {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }
}

.cs-engine-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  text-align: left;
  min-width: 0;
  min-height: 54px;
  flex-shrink: 0;
  overflow: hidden;
  padding: 9px 11px;
  border-radius: 12px;
  border: 1px solid var(--pa-border);
  background: var(--pa-glass-card);
  color: var(--pa-text-2);
  cursor: pointer;
  transition: all 0.2s ease;

  &.active {
    background: var(--pa-pill-sel-bg);
    border-color: var(--pa-pill-sel-border);
    box-shadow: var(--pa-pill-sel-glow);
    color: var(--pa-pill-sel-text);
  }

  .cs-engine-title {
    font-size: 12.5px;
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }
  .cs-engine-sub {
    font-size: 10.5px;
    color: var(--pa-text-muted);
    margin-top: 3px;
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }
}

.cs-two-col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.cs-seg {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
}

.cs-seg-btn {
  padding: 7px 4px;
  border-radius: 8px;
  border: 1px solid var(--pa-border);
  background: var(--pa-glass-pill);
  color: var(--pa-text-2);
  font-size: 12px;
  cursor: pointer;
  &.active {
    background: var(--pa-pill-sel-bg);
    border-color: var(--pa-pill-sel-border);
    color: var(--pa-pill-sel-text);
    font-weight: 600;
  }
}

.cs-inline-actions {
  display: flex;
  gap: 4px;
}

.cs-btn {
  border: 1px solid var(--pa-border);
  background: var(--pa-glass-pill);
  color: var(--pa-text-1);
  border-radius: 10px;
  padding: 7px 12px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.18s ease;

  &:hover:not(:disabled) {
    background: var(--pa-glass-pill-hover);
    border-color: rgba(56, 189, 248, 0.5);
  }
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  &.xs {
    padding: 3px 8px;
    font-size: 11px;
    border-radius: 7px;
  }
  &.sm {
    padding: 6px 10px;
  }
  &.full {
    width: 100%;
    text-align: center;
  }
  &.primary-soft {
    background: rgba(56, 189, 248, 0.16);
    border-color: rgba(56, 189, 248, 0.45);
  }
  &.generate-btn {
    width: 100%;
    padding: 11px 14px;
    font-size: 14px;
    background: linear-gradient(135deg, #0ea5e9, #8b5cf6);
    border: none;
    color: #fff;
    box-shadow: 0 6px 20px rgba(14, 165, 233, 0.35);
  }
  &.danger-btn {
    width: 100%;
    padding: 11px 14px;
    font-size: 14px;
    background: rgba(239, 68, 68, 0.25);
    border-color: rgba(239, 68, 68, 0.6);
    color: #fecaca;
  }
  &.director-btn {
    background: linear-gradient(135deg, rgba(139, 92, 246, 0.35), rgba(236, 72, 153, 0.32));
    border-color: rgba(167, 139, 250, 0.55);
  }
  &.import-asset-btn {
    background: linear-gradient(135deg, rgba(16, 185, 129, 0.32), rgba(14, 165, 233, 0.32));
    border-color: rgba(52, 211, 153, 0.55);
    color: #ecfdf5;
  }
  &.lock-return-btn {
    padding: 10px 12px;
    font-size: 13px;
    background: linear-gradient(135deg, #10b981, #0ea5e9);
    border: none;
    color: #fff;
    box-shadow: 0 6px 20px rgba(16, 185, 129, 0.35);
  }
}

.cs-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9500;
  background: rgba(2, 6, 23, 0.72);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.cs-modal {
  width: min(480px, 95vw);
  background: var(--pa-glass-modal);
  border: 1px solid var(--pa-border-strong);
  border-radius: 16px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
  h3 {
    margin: 0;
    font-size: 15px;
    color: var(--pa-text-1);
  }
}

.cs-modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 4px;
}

.cs-ref-strip {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}

.cs-ref-thumb {
  position: relative;
  aspect-ratio: 1;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid var(--pa-border);
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .cs-ref-remove {
    position: absolute;
    top: 2px;
    right: 2px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: none;
    background: rgba(0, 0, 0, 0.72);
    color: #fff;
    cursor: pointer;
    font-size: 12px;
    line-height: 1;
  }
}

.cs-hint-box {
  font-size: 11.5px;
  color: var(--pa-text-muted);
  background: var(--pa-glass-card);
  border: 1px dashed var(--pa-border);
  border-radius: 8px;
  padding: 8px;
  line-height: 1.45;
}

.cs-footer-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: auto;
}

.cs-sub-links {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

.cs-link-btn {
  flex: 1;
  padding: 6px 8px;
  font-size: 12px;
  border-radius: 8px;
  border: 1px solid var(--pa-border-subtle);
  background: transparent;
  color: var(--pa-text-muted);
  cursor: pointer;
  &:hover {
    color: var(--pa-text-1);
    background: var(--pa-glass-pill);
  }
}

.cs-notice {
  font-size: 12px;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid var(--pa-border);
  &.ok {
    background: rgba(16, 185, 129, 0.14);
    border-color: rgba(16, 185, 129, 0.4);
    color: #6ee7b7;
  }
  &.error {
    background: rgba(239, 68, 68, 0.16);
    border-color: rgba(239, 68, 68, 0.45);
    color: #fca5a5;
  }
}

.cs-gallery-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}

.cs-gallery-title {
  display: flex;
  align-items: center;
  gap: 8px;
  h3 {
    margin: 0;
    font-size: 15px;
    color: var(--pa-text-1);
  }
}

.cs-count-badge {
  font-size: 11.5px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--pa-glass-pill);
  color: var(--pa-text-muted);
}

.cs-filter-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.cs-chip {
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--pa-border);
  background: var(--pa-glass-pill);
  color: var(--pa-text-3);
  font-size: 11.5px;
  cursor: pointer;
  &.active {
    background: var(--pa-pill-sel-bg);
    border-color: var(--pa-pill-sel-border);
    color: var(--pa-pill-sel-text);
  }
}

.cs-progress-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(56, 189, 248, 0.14);
  border: 1px solid rgba(56, 189, 248, 0.4);
  font-size: 12.5px;
}

.cs-spinner {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid rgba(56, 189, 248, 0.3);
  border-top-color: #38bdf8;
  animation: cs-spin 0.8s linear infinite;
}

@keyframes cs-spin {
  to {
    transform: rotate(360deg);
  }
}

.cs-gallery-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 12px;
}

.cs-card {
  border-radius: 12px;
  overflow: hidden;
  border: 1px solid var(--pa-border);
  background: var(--pa-glass-card);
  cursor: pointer;
  transition: transform 0.16s ease, border-color 0.16s ease;

  &:hover {
    transform: translateY(-2px);
    border-color: rgba(56, 189, 248, 0.5);
  }
  &.selected {
    border-color: #38bdf8;
    box-shadow: 0 0 0 2px rgba(56, 189, 248, 0.35);
  }
}

.cs-card-media {
  position: relative;
  aspect-ratio: 16 / 10;
  background: rgba(0, 0, 0, 0.3);
  &.alpha-checker {
    background-color: #182032;
    background-image:
      linear-gradient(45deg, rgba(255, 255, 255, 0.08) 25%, transparent 25%),
      linear-gradient(-45deg, rgba(255, 255, 255, 0.08) 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, rgba(255, 255, 255, 0.08) 75%),
      linear-gradient(-45deg, transparent 75%, rgba(255, 255, 255, 0.08) 75%);
    background-size: 16px 16px;
    background-position: 0 0, 0 8px, 8px -8px, -8px 0;
  }
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}

.cs-engine-badge {
  position: absolute;
  top: 6px;
  left: 6px;
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.78);
  color: #38bdf8;
  &.flux2_dev {
    color: #fbbf24;
  }
  &.minimax_h3 {
    color: #c084fc;
  }
  &.qwen_edit {
    color: #fb7185;
  }
  &.rgba_layer,
  &.rmbg {
    color: #34d399;
  }
}

.cs-fav-btn {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: none;
  background: rgba(15, 23, 42, 0.72);
  color: #cbd5e1;
  cursor: pointer;
  font-size: 13px;
  &.active {
    color: #facc15;
  }
}

.cs-card-foot {
  padding: 8px 10px;
}

.cs-card-text {
  font-size: 12px;
  color: var(--pa-text-2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: 1.4;
}

.cs-card-meta {
  display: flex;
  justify-content: space-between;
  margin-top: 5px;
  font-size: 10.5px;
  color: var(--pa-text-muted);
}

.cs-empty {
  margin: auto;
  text-align: center;
  color: var(--pa-text-muted);
  max-width: 300px;
  font-size: 13px;
  line-height: 1.6;
  .cs-empty-icon {
    font-size: 32px;
    margin-bottom: 8px;
  }
}

.cs-inspector-preview {
  border-radius: 12px;
  overflow: hidden;
  border: 1px solid var(--pa-border);
  background: rgba(0, 0, 0, 0.35);
  cursor: zoom-in;
  &.alpha-checker {
    background-color: #182032;
    background-image:
      linear-gradient(45deg, rgba(255, 255, 255, 0.08) 25%, transparent 25%),
      linear-gradient(-45deg, rgba(255, 255, 255, 0.08) 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, rgba(255, 255, 255, 0.08) 75%),
      linear-gradient(-45deg, transparent 75%, rgba(255, 255, 255, 0.08) 75%);
    background-size: 16px 16px;
    background-position: 0 0, 0 8px, 8px -8px, -8px 0;
  }
  img {
    width: 100%;
    max-height: 280px;
    object-fit: contain;
    display: block;
  }
}

.cs-meta-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.cs-meta-pill {
  font-size: 11px;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--pa-glass-pill);
  border: 1px solid var(--pa-border-subtle);
  color: var(--pa-text-3);
}

.cs-inspector-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.cs-readonly-box {
  font-size: 12.5px;
  line-height: 1.6;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--pa-glass-input);
  border: 1px solid var(--pa-border-subtle);
  max-height: 150px;
  overflow-y: auto;
  word-break: break-word;
  &.cs-zh-readonly {
    min-height: 130px;
    max-height: 280px;
    font-size: 13px;
    line-height: 1.68;
  }
  &.cs-neg-readonly {
    max-height: 90px;
    border-color: rgba(244, 63, 94, 0.3);
    color: #fecdd3;
  }
  &.mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
  }
}

.cs-tools-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 9px 10px;
  border-radius: 10px;
  border: 1px solid rgba(56, 189, 248, 0.25);
  background: rgba(15, 23, 42, 0.32);
}

.cs-tools-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.cs-tool-btn {
  padding: 6px 6px;
  border-radius: 8px;
  border: 1px solid var(--pa-border);
  background: var(--pa-glass-pill);
  color: var(--pa-text-2);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s ease;

  &:hover:not(:disabled) {
    border-color: rgba(56, 189, 248, 0.55);
    color: var(--pa-text-1);
    background: rgba(56, 189, 248, 0.14);
  }
  &.active {
    border-color: #38bdf8;
    background: rgba(56, 189, 248, 0.22);
    color: #e0f2fe;
  }
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.cs-edit-drawer {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 2px;
}

.cs-edit-input {
  min-height: 54px;
  font-size: 12px;
}

.cs-anchor-box {
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid rgba(168, 85, 247, 0.35);
  background: rgba(88, 28, 135, 0.14);
}

.cs-anchor-switch {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: var(--pa-text-2);
  cursor: pointer;
}

.cs-anchor-slots {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.cs-anchor-slot {
  border-radius: 8px;
  border: 1px dashed rgba(148, 163, 184, 0.35);
  background: rgba(15, 23, 42, 0.4);
  padding: 5px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  &.filled {
    border-style: solid;
    border-color: rgba(192, 132, 252, 0.55);
  }
}

.cs-anchor-slot-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--pa-text-2);
}

.cs-anchor-clear {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: none;
  background: rgba(244, 63, 94, 0.28);
  color: #fecdd3;
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
}

.cs-anchor-thumb {
  width: 100%;
  height: 52px;
  object-fit: cover;
  border-radius: 6px;
  display: block;
}

.cs-anchor-empty {
  height: 52px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10.5px;
  color: var(--pa-text-muted);
}

.cs-anchor-mode-seg {
  margin-top: 2px;
  .cs-seg-btn {
    font-size: 10.5px;
    padding: 4px 4px;
  }
}

.cs-anchor-warn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
  color: #fde68a;
  background: rgba(245, 158, 11, 0.14);
  border: 1px solid rgba(245, 158, 11, 0.35);
  border-radius: 8px;
  padding: 5px 8px;
}

.cs-anchor-btn-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.cs-inspector-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: auto;
}

.cs-lightbox {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: rgba(2, 6, 23, 0.88);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  img {
    max-width: 92vw;
    max-height: 90vh;
    border-radius: 12px;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.7);
  }
  .cs-lightbox-close {
    position: fixed;
    top: 20px;
    right: 24px;
    width: 38px;
    height: 38px;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.25);
    background: rgba(15, 23, 42, 0.85);
    color: #fff;
    font-size: 18px;
    cursor: pointer;
  }
}
</style>
