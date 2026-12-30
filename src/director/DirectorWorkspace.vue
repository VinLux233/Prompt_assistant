<template>
  <div class="DirectorWorkspace" :class="{ 'canvas-mode': viewMode === 'canvas' && !showProjectHub }">
    <!-- 第一层：立项与工程启动大厅（首次切入导演工作台或点击「项目大厅/+ 新建」展示） -->
    <section v-if="showProjectHub" class="dw-hub-shell">
      <div class="dw-hub-grid">
        <!-- 左侧：已有工程列表 -->
        <div class="glass-island dw-hub-panel">
          <div class="dw-hub-head">
            <h2>📂 已有本地工程</h2>
            <button type="button" class="dw-btn small accent" @click="triggerImportFile">
              导入已有 JSON
            </button>
            <input
              ref="importInput"
              type="file"
              accept=".json,application/json"
              style="display: none"
              @change="onImportFileSelected"
            />
          </div>
          <div v-if="projects.length === 0" class="empty-state-box">
            暂无已有工程，请在右侧填好名称与工程目录立项。
          </div>
          <div v-else class="dw-hub-project-list">
            <button
              v-for="p in projects"
              :key="p.project_id"
              type="button"
              class="dw-hub-project-card"
              :class="{ active: p.project_id === state.project_id }"
              @click="onOpenProjectFromHub(p.project_id)"
            >
              <div class="hub-proj-top">
                <strong>{{ p.title || p.project_id }}</strong>
                <span class="mono-tag">{{ p.project_id }}</span>
              </div>
              <div class="hub-proj-meta">
                <span>{{ genreLabels[p.genre_preset] || p.genre_preset }}</span>
                <span>更新 {{ formatSavedTime(p.updatedAt) }}</span>
              </div>
              <div v-if="getSavedRootForProject(p.project_id)" class="hub-proj-path">
                📁 {{ getSavedRootForProject(p.project_id) }}
              </div>
            </button>
          </div>
          <div class="dw-hub-footer">
            <button
              v-if="state.project_id"
              type="button"
              class="dw-btn small"
              @click="showProjectHub = false"
            >
              直接继续当前工程 ({{ state.title || state.project_id }}) →
            </button>
          </div>
        </div>

        <!-- 右侧：新建工程立项写盘（只填一次，后续全程自动记忆） -->
        <div class="glass-island dw-hub-panel">
          <div class="dw-hub-head">
            <h2>🚀 新建工程立项</h2>
            <span
              class="status-pill"
              :class="hubBridgeOnline ? 'ok' : 'muted'"
              style="cursor: pointer"
              @click="refreshHubBridgePing"
            >
              {{ hubBridgeOnline ? "● 本机 ComfyUI 已连接（可直接建盘）" : "○ 离线模式（点击重试连接）" }}
            </span>
          </div>

          <div class="dw-hub-form">
            <label class="hub-field">
              <span>项目标题</span>
              <input
                v-model="hubForm.title"
                type="text"
                class="inline-input"
                placeholder="例如：地底太阳"
              />
            </label>
            <label class="hub-field">
              <span>项目 ID（英文/数字/下划线，用作工程文件夹名）</span>
              <input
                v-model="hubForm.project_id"
                type="text"
                class="inline-input"
                placeholder="例如：solar_underground"
              />
            </label>
            <div class="hub-row-2">
              <label class="hub-field">
                <span>体裁 Preset</span>
                <select v-model="hubForm.genre_preset" class="mini-select">
                  <option v-for="g in genrePresets" :key="g" :value="g">{{ genreLabels[g] }}</option>
                </select>
              </label>
              <label class="hub-field">
                <span>全局画面风格（可随时改）</span>
                <select v-model="hubForm.visual_style_preset" class="mini-select">
                  <option value="custom">✨ 自定义风格（手动输入）</option>
                  <option
                    v-for="preset in visualStylePresets"
                    :key="preset.preset_id"
                    :value="preset.preset_id"
                  >
                    {{ preset.name_zh }}
                  </option>
                  <option value="none">不锁定风格</option>
                </select>
              </label>
            </div>
            <label v-if="hubForm.visual_style_preset === 'custom'" class="hub-field">
              <span>自定义画面风格描述（创建后自动带入项目「🎨 风格」强设定）</span>
              <input
                v-model="hubForm.custom_style_text"
                type="text"
                class="inline-input"
                placeholder="例如：中式皮影戏与多层剪纸质感，暖色煤油灯侧逆光，手工纸纤维纹理..."
              />
            </label>
            <label class="hub-field">
              <span>HDD 工程存放父目录（设置一次后自动记忆，无需每次导 ZIP）</span>
              <div class="hub-dir-row">
                <input
                  v-model="hubForm.parent_dir"
                  type="text"
                  class="inline-input"
                  placeholder="点击右侧「浏览文件夹」选择硬盘目录，或手动粘贴路径"
                />
                <button
                  type="button"
                  class="dw-btn small accent"
                  :disabled="!hubBridgeOnline || hubPickingDir"
                  :title="hubBridgeOnline ? '打开本机系统文件夹选择框' : '请先启动本机 ComfyUI'"
                  @click="onPickHubParentDir"
                >
                  {{ hubPickingDir ? "选择中..." : "📂 浏览文件夹" }}
                </button>
              </div>
              <small v-if="hubForm.parent_dir.trim() && hubForm.project_id.trim()" class="hub-path-preview">
                将自动创建工程目录：<code>{{ hubForm.parent_dir.trim().replace(/[\\/]+$/, "") }}\{{ hubForm.project_id.trim() }}</code>
              </small>
            </label>

            <div v-if="hubError" class="dw-float-banner danger">{{ hubError }}</div>

            <div class="hub-submit-row">
              <button
                type="button"
                class="dw-btn primary"
                :disabled="hubCreating"
                @click="onCreateProjectFromHub(true)"
              >
                {{
                  hubCreating
                    ? "正在创建工程目录..."
                    : hubBridgeOnline && hubForm.parent_dir.trim()
                      ? "📁 创建本地工程文件夹并进入 →"
                      : "✨ 创建工程并进入工作台 →"
                }}
              </button>
              <button
                v-if="hubBridgeOnline && hubForm.parent_dir.trim()"
                type="button"
                class="dw-btn small"
                :disabled="hubCreating"
                @click="onCreateProjectFromHub(false)"
              >
                仅在浏览器创建（暂不写盘）
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <template v-else>
    <!-- 顶部合一工具栏（1 行紧凑玻璃条） -->
    <header class="dw-topbar glass-island">
      <div class="topbar-left">
        <span class="dw-badge">🎬 v1.1</span>
        <button type="button" class="dw-btn small" title="返回立项与工程启动大厅" @click="openProjectHub">
          📂 项目大厅
        </button>
        <select
          class="draft-select"
          :value="state.project_id"
          aria-label="切换本地项目草稿"
          @change="onSelectProject"
        >
          <option v-for="p in projects" :key="p.project_id" :value="p.project_id">
            {{ p.title }} ({{ p.project_id }}) · {{ formatSavedTime(p.updatedAt) }}
          </option>
        </select>
        <span v-if="autoSaveLabel" class="autosave-hint">{{ autoSaveLabel }}</span>
        <div class="topbar-divider" />
        <button type="button" class="dw-btn small" @click="onCreateBlankProject">+ 新建</button>
        <button type="button" class="dw-btn small accent" @click="triggerImportFile">导入 JSON</button>
        <input
          ref="importInput"
          type="file"
          accept=".json,application/json"
          style="display: none"
          @change="onImportFileSelected"
        />
        <button type="button" class="dw-btn small" @click="onDuplicateProject">复制</button>
        <button type="button" class="dw-btn small danger" @click="onDeleteProject">删除</button>
      </div>

      <div class="topbar-right">
        <button
          type="button"
          class="dw-btn small"
          :class="customSkill ? 'accent' : ''"
          title="查看内置三层编剧 Skill 或上传自定义 .md 规则"
          @click="openSkillModal"
        >
          📜 编剧 Skill{{ customSkill ? " (已叠加)" : "" }}
        </button>
        <button
          type="button"
          class="dw-engine-btn"
          :class="{ active: byokEnabled }"
          :title="byokEnabled ? `点击修改 AI 模型配置（当前：${aiConfig.model}）` : '点击配置 BYOK API Key 以启用真实 AI 共创与分镜'"
          @click="openByokModal"
        >
          {{ byokEnabled ? `✓ AI 已连接 · ${aiConfig.model}` : "⚙ 配置 AI 模型（未连接）" }}
        </button>
        <button
          v-if="state.lastAgentUndo"
          type="button"
          class="dw-btn small warn"
          @click="onUndoAgent"
        >
          ↩ 撤销 ({{ state.lastAgentUndo.scene_id }})
        </button>
        <span
          class="status-pill"
          :class="lintResult.valid ? (lintResult.warnings.length > 0 ? 'warn' : 'ok') : 'danger'"
        >
          {{
            lintResult.valid
              ? lintResult.warnings.length > 0
                ? `✓ 0错 · ⚠ ${lintResult.warnings.length}预警`
                : "✓ 0错"
              : `✗ ${lintResult.errors.length}错`
          }}
        </span>
        <button
          v-if="hubBridgeOnline"
          type="button"
          class="dw-btn small primary"
          :disabled="!lintResult.valid || savingToDisk"
          :title="activeProjectRoot ? `直接写入 ${activeProjectRoot}` : '选择本地工程目录并直接写入'"
          @click="saveProjectDirectToDisk"
        >
          {{ savingToDisk ? "写盘中..." : "💾 写入工程目录" }}
        </button>
        <button
          v-else
          type="button"
          class="dw-btn small primary"
          :disabled="!lintResult.valid"
          @click="downloadZip"
        >
          导出 ZIP
        </button>
      </div>
    </header>

    <!-- 轻量化浮条区（无内容时不占高度） -->
    <div v-if="pendingImportConflict" class="dw-float-banner warn glass-island">
      <span>
        ⚠ 草稿箱已存在同名项目 <strong>{{ pendingImportConflict.existingProjectId }}</strong>，请选择处理方式：
      </span>
      <div class="inline-actions">
        <button type="button" class="dw-btn small warn" @click="resolveImportConflict('overwrite')">
          覆盖原项目
        </button>
        <button type="button" class="dw-btn small accent" @click="resolveImportConflict('copy')">
          保存为副本 ({{ pendingImportConflict.suggestedCopyId }})
        </button>
        <button type="button" class="dw-btn small" @click="pendingImportConflict = null">取消</button>
      </div>
    </div>

    <div v-if="importErrors.length > 0" class="dw-float-banner danger glass-island">
      <span>⚠ 导入失败（当前草稿未被覆盖）：{{ importErrors.join("；") }}</span>
      <button type="button" class="dw-btn small" @click="importErrors = []">关闭</button>
    </div>

    <div v-if="pendingBridge" class="dw-float-banner info glass-island">
      <div class="bridge-info">
        <span class="mono-tag">来自{{ pendingBridge.source }}</span>
        <span class="bridge-preview" :title="pendingBridge.prompt">{{ pendingBridge.prompt }}</span>
      </div>
      <div class="inline-actions">
        <select v-model="bridgeTargetKey" class="mini-select" aria-label="选择要填入的目标">
          <optgroup label="资产 (Assets)">
            <option
              v-for="asset in state.assets"
              :key="`asset:${asset.asset_id}`"
              :value="`asset:${asset.asset_id}`"
            >
              资产 · {{ asset.name || asset.asset_id }} ({{ asset.asset_id }})
            </option>
          </optgroup>
          <optgroup label="镜头 (Clips)">
            <option
              v-for="clip in state.clips"
              :key="`clip:${clip.clip_id}`"
              :value="`clip:${clip.clip_id}`"
            >
              镜头 · {{ clip.clip_id }} ({{ clip.track }})
            </option>
          </optgroup>
        </select>
        <button
          type="button"
          class="dw-btn small primary"
          :disabled="!bridgeTargetKey"
          @click="applyBridgePrompt"
        >
          填入所选目标
        </button>
        <button type="button" class="dw-btn small" @click="dismissBridgePrompt">忽略</button>
      </div>
    </div>

    <div v-if="state.lastAgentError" class="dw-float-banner danger glass-island">
      <div class="err-main">
        <span>⚠ {{ state.lastAgentError.message }}</span>
        <div class="inline-actions">
          <button
            v-if="state.lastAgentError.rawText"
            type="button"
            class="dw-btn small warn"
            @click="showRawOutput = !showRawOutput"
          >
            {{ showRawOutput ? "收起原始输出" : "查看模型原始输出" }}
          </button>
          <button
            v-if="state.lastAgentError.rawText"
            type="button"
            class="dw-btn small"
            @click="copyRawOutput"
          >
            复制原文
          </button>
          <button type="button" class="dw-btn small accent" @click="retryLastAgent">重试</button>
          <button
            type="button"
            class="dw-btn small"
            @click="state.lastAgentError = null; showRawOutput = false"
          >
            关闭
          </button>
        </div>
      </div>
      <pre v-if="showRawOutput && state.lastAgentError.rawText" class="raw-output-box">{{ state.lastAgentError.rawText }}</pre>
    </div>

    <!-- 主工作区：一屏三栏 IDE Grid / 无限视觉画板 -->
    <DirectorCanvasBoard
      v-if="viewMode === 'canvas'"
      :state="state"
      :active-unit-id="state.active_unit_id"
      :active-assets="state.assets"
      :active-clips="visibleClips"
      :active-scenes="visibleScenes"
      :ai-config="aiConfig"
      @update-layout="onCanvasLayoutUpdate"
      @edit-asset-prompt="onCanvasEditAsset"
      @edit-clip-prompt="onCanvasEditClip"
      @create-detail-asset="onCreateCharacterDetail"
      @update-visual-style="onUpdateVisualStyle"
      @update-project-root="onUpdateProjectRoot"
    />
    <div v-else class="dw-ide-grid">
      <!-- 【左栏】① 创意共创与 Living Spec -->
      <aside class="ide-col ide-left glass-island">
        <!-- 顶部可折叠 Living Spec 设定卡 -->
        <div class="spec-panel" :class="{ collapsed: specCollapsed }">
          <div class="panel-head">
            <span class="sec-num">①</span>
            <h3>项目设定 (Living Spec)</h3>
            <button
              type="button"
              class="dw-btn small ml-auto"
              @click="specCollapsed = !specCollapsed"
            >
              {{ specCollapsed ? "展开设定" : "折叠设定" }}
            </button>
          </div>
          <div v-if="!specCollapsed" class="spec-body">
            <div class="spec-grid-2">
              <label class="field">
                <span>项目 ID</span>
                <input v-model="state.project_id" type="text" placeholder="my_project" />
              </label>
              <label class="field">
                <span>项目标题</span>
                <input v-model="state.title" type="text" placeholder="未命名项目" />
              </label>
              <label class="field">
                <span>体裁 Preset</span>
                <select v-model="state.genre_preset">
                  <option v-for="g in genrePresets" :key="g" :value="g">
                    {{ genreLabels[g] }}
                  </option>
                </select>
              </label>
              <label class="field">
                <span>硬件档位</span>
                <select :value="state.hardware_tier" @change="onHardwareTierChange">
                  <option v-for="h in hardwareTiers" :key="h" :value="h">
                    {{ hardwareLabels[h] }}
                  </option>
                </select>
              </label>
              <label class="field">
                <span>单集目标时长</span>
                <select v-model.number="state.target_duration_sec">
                  <option v-for="sec in targetDurationOptions" :key="sec" :value="sec">
                    {{ sec }} 秒 (~{{ Math.round(sec / 5) }} 镜)
                  </option>
                </select>
              </label>
            </div>
            <label class="field">
              <span>创意简报（Creative Brief）</span>
              <textarea
                v-model="state.creative_brief"
                rows="2"
                placeholder="输入核心视觉风格、节奏与产品卖点..."
              />
            </label>
          </div>
          <div v-else class="spec-summary-line">
            <span class="mono-tag">{{ state.project_id }}</span>
            <span>{{ state.genre_preset }} · {{ state.hardware_tier }}</span>
          </div>
        </div>

        <!-- 下方 Flex 撑满的多轮创意共创对话框 -->
        <div class="co-chat-panel">
          <div class="co-chat-head">
            <span class="mono-tag">多轮创意共创</span>
            <span v-if="syncFeedback" class="co-feedback">{{ syncFeedback }}</span>
            <button
              v-if="state.coCreationMessages.length > 0"
              type="button"
              class="dw-btn small ml-auto"
              :disabled="coCreationBusy"
              @click="onClearChat"
            >
              清空
            </button>
          </div>

          <div v-if="!byokEnabled" class="byok-guide-card">
            <div class="byok-guide-title">未连接 AI 模型</div>
            <p class="byok-guide-desc">
              请先配置 BYOK API Key（支持 DeepSeek / 硅基流动 / 本地 Ollama，仅存浏览器本地），即可激活三层编剧 Skill 进行真实多轮共创与成稿。
            </p>
            <button type="button" class="dw-btn small primary" @click="openByokModal">
              ⚙ 立即配置 AI 模型
            </button>
          </div>

          <div class="co-messages-scroll">
            <div v-if="state.coCreationMessages.length === 0" class="co-empty">
              输入你的短片构思、产品卖点或镜头节奏，与 AI 导演多轮共创后，点击下方「同步单元目录」或「展开本集剧本」自动生成场次（已锁定场次绝对安全，不会被覆盖）。
            </div>
            <div
              v-for="msg in state.coCreationMessages"
              :key="msg.id"
              class="co-msg"
              :class="msg.role"
            >
              <div class="co-msg-meta">
                <strong>{{ msg.role === "user" ? "我" : "AI 导演" }}</strong>
                <span
                  v-if="msg.engine"
                  class="status-pill"
                  :class="msg.engine === 'byok' ? 'ok' : 'muted'"
                >
                  {{ msg.engine === "byok" ? "BYOK" : "离线" }}
                </span>
                <span class="mono-tag">{{ msg.timestamp }}</span>
              </div>
              <p class="co-msg-text">{{ msg.content }}</p>
            </div>
          </div>

          <div class="co-chat-footer">
            <input
              v-model="coCreationInput"
              type="text"
              class="co-input"
              placeholder="输入创意方向、风格或节奏要求，回车发送..."
              :disabled="coCreationBusy"
              @keyup.enter="onSendCoCreation"
            />
            <div class="co-footer-btns">
              <button
                type="button"
                class="dw-btn small primary"
                :disabled="coCreationBusy || !coCreationInput.trim()"
                @click="onSendCoCreation"
              >
                {{ coCreationBusy && !expandRunning ? "思考中..." : "发送" }}
              </button>
              <button
                type="button"
                class="dw-btn small"
                :disabled="coCreationBusy || expandRunning"
                title="从共创对话提炼唯一真相设定与二级剧集/单元目录（不污染场次）"
                @click="onSyncEpisodeUnits"
              >
                同步单元目录
              </button>
              <button
                type="button"
                class="dw-btn small accent"
                :disabled="coCreationBusy || expandRunning"
                title="围绕当前选中单元（或单集简报）执行：定本集骨架 → 逐场串行扩写完整剧本"
                @click="onExpandUnitScript(null)"
              >
                {{ expandProgressLabel || "展开本集剧本" }}
              </button>
              <button
                v-if="expandRunning"
                type="button"
                class="dw-btn small danger"
                @click="onStopExpandScript"
              >
                停止
              </button>
            </div>
          </div>
        </div>
      </aside>

      <!-- 【中栏】核心主编区（3 分段 Tab 一键切换，零长滚屏） -->
      <main class="ide-col ide-center glass-island">
        <div class="center-header">
          <div class="center-tabs" role="tablist" aria-label="核心主编区切换">
            <button
              type="button"
              class="tab-btn"
              :class="{ active: activeCenterTab === 'style' }"
              @click="activeCenterTab = 'style'"
            >
              <span>🎨 风格{{ activeVisualStyle.enabled ? ` · ${activeVisualStyle.name_zh}` : "" }}</span>
            </button>
            <button
              type="button"
              class="tab-btn"
              :class="{ active: activeCenterTab === 'scenes' }"
              @click="activeCenterTab = 'scenes'"
            >
              <span>剧本 ({{ state.scenes.length }})</span>
              <span v-if="dirtySceneCount > 0" class="dirty-dot" title="有待更新场次" />
            </button>
            <button
              type="button"
              class="tab-btn"
              :class="{ active: activeCenterTab === 'assets' }"
              @click="activeCenterTab = 'assets'"
            >
              <span>资产 ({{ state.assets.length }})</span>
            </button>
            <button
              type="button"
              class="tab-btn"
              :class="{ active: activeCenterTab === 'clips' }"
              @click="activeCenterTab = 'clips'"
            >
              <span>分镜 ({{ state.clips.length }})</span>
              <span v-if="dirtyClipCount > 0" class="dirty-dot" title="有待重编镜头" />
            </button>
          </div>

          <!-- 当前 Tab 专属动作条（含全局折叠/展开与显性撤销） -->
          <div class="inline-actions">
            <button
              type="button"
              class="dw-btn small"
              :title="allCardsCollapsed ? '展开全部卡片正文' : '折叠全部卡片以便快速扫读'"
              @click="allCardsCollapsed = !allCardsCollapsed"
            >
              {{ allCardsCollapsed ? "⊞ 全部展开" : "⊟ 全部折叠" }}
            </button>
            <button
              v-if="state.lastAgentUndo"
              type="button"
              class="dw-btn small warn"
              @click="onUndoAgent"
            >
              ↩ 撤销
            </button>
            <template v-if="activeCenterTab === 'scenes'">
              <button type="button" class="dw-btn small" @click="onAddScene">+ 新增场次</button>
            </template>
            <template v-else-if="activeCenterTab === 'assets'">
              <button
                v-if="dirtyAssetZhCount > 0 || (zhSyncRunning && zhSyncTargetType === 'asset')"
                type="button"
                class="dw-btn small warn"
                :disabled="Boolean(busyAgentKey) || zhSyncRunning"
                title="批量将已修改的中文资产描述编译为完整流畅的英文自然段"
                @click="onBatchSyncZhToEn('asset')"
              >
                {{
                  zhSyncRunning && zhSyncTargetType === "asset"
                    ? zhSyncProgressLabel || "同步中..."
                    : `🔄 同步 ${dirtyAssetZhCount} 条中文到英文`
                }}
              </button>
              <button
                v-if="zhSyncRunning && zhSyncTargetType === 'asset'"
                type="button"
                class="dw-btn small danger"
                @click="onStopBatchZhSync"
              >
                停止
              </button>
              <button type="button" class="dw-btn small" @click="onAddAsset">+ 新增资产</button>
              <button
                v-if="activeVisualStyle.enabled && visualAssets.length > 0"
                type="button"
                class="dw-btn small primary"
                :disabled="Boolean(busyAgentKey) || Boolean(styleActionBusy)"
                title="把当前全局画风同步写入全部视觉资产的中英文提示词（自动替换旧风格前缀）"
                @click="onSyncStyleToAllAssets"
              >
                {{ styleActionBusy === "sync_style" ? "同步画风中..." : `⚡ 同步画风 (${visualAssets.length})` }}
              </button>
            </template>
            <template v-else-if="activeCenterTab === 'clips'">
              <button
                v-if="dirtyClipZhCount > 0 || (zhSyncRunning && zhSyncTargetType === 'clip')"
                type="button"
                class="dw-btn small warn"
                :disabled="Boolean(busyAgentKey) || zhSyncRunning"
                title="批量将已修改的中文分镜描述编译为完整流畅的英文自然段"
                @click="onBatchSyncZhToEn('clip')"
              >
                {{
                  zhSyncRunning && zhSyncTargetType === "clip"
                    ? zhSyncProgressLabel || "同步中..."
                    : `🔄 同步 ${dirtyClipZhCount} 条中文到英文`
                }}
              </button>
              <button
                v-if="zhSyncRunning && zhSyncTargetType === 'clip'"
                type="button"
                class="dw-btn small danger"
                @click="onStopBatchZhSync"
              >
                停止
              </button>
              <button type="button" class="dw-btn small" @click="onAddClip">+ 新增镜头</button>
              <button
                v-if="storyboardRunning"
                type="button"
                class="dw-btn small danger"
                @click="onStopBatchStoryboard"
              >
                停止
              </button>
            </template>
          </div>
        </div>

        <!-- 轻量三步流程引导条 -->
        <div class="flow-stepper">
          <button
            type="button"
            class="flow-step"
            :class="{ done: state.scenes.length > 0, active: activeCenterTab === 'scenes' }"
            @click="activeCenterTab = 'scenes'"
          >
            ① 写剧本 ({{ visibleScenes.length }}/{{ state.scenes.length }})
          </button>
          <span class="flow-arrow">→</span>
          <button
            type="button"
            class="flow-step"
            :class="{ done: state.assets.length > 0, active: activeCenterTab === 'assets' }"
            @click="activeCenterTab = 'assets'"
          >
            ② 提取资产 ({{ state.assets.length }})
          </button>
          <button
            v-if="state.scenes.length > 0"
            type="button"
            class="dw-btn small accent"
            :disabled="Boolean(busyAgentKey)"
            title="增量提取当前集视觉资产并入全剧共享资产池"
            @click="onExtractAssets('active_unit')"
          >
            {{ busyAgentKey === "extract_assets:active_unit" ? "提取中..." : "提取本集" }}
          </button>
          <button
            v-if="state.scenes.length > 0 && state.episode_units.length > 1"
            type="button"
            class="dw-btn small"
            :disabled="Boolean(busyAgentKey)"
            title="通读全剧提取全部核心角色/场景/道具"
            @click="onExtractAssets('all')"
          >
            提取全剧
          </button>
          <span class="flow-arrow">→</span>
          <button
            type="button"
            class="flow-step"
            :class="{ done: state.clips.length > 0, active: activeCenterTab === 'clips' }"
            @click="activeCenterTab = 'clips'"
          >
            ③ 拆解分镜 ({{ visibleClips.length }}/{{ state.clips.length }})
          </button>
          <button
            v-if="state.scenes.length > 0"
            type="button"
            class="dw-btn small accent"
            :disabled="Boolean(busyAgentKey)"
            title="只拆解当前集分镜，不影响其他集数"
            @click="onGenerateStoryboards('active_unit', 'missing_or_dirty')"
          >
            {{ storyboardProgressLabel || "拆解本集" }}
          </button>
          <button
            v-if="state.scenes.length > 0 && state.episode_units.length > 1 && !storyboardRunning"
            type="button"
            class="dw-btn small"
            :disabled="Boolean(busyAgentKey)"
            title="串行拆解全剧所有集数分镜"
            @click="onGenerateStoryboards('all', 'missing_or_dirty')"
          >
            拆解全剧
          </button>
          <button
            v-if="storyboardRunning"
            type="button"
            class="dw-btn small danger"
            @click="onStopBatchStoryboard"
          >
            停止
          </button>
        </div>

        <!-- 中栏紧凑 1 行步进选集条（在「剧本」和「分镜」Tab 下同步展示并联动） -->
        <div
          v-if="activeCenterTab === 'scenes' || activeCenterTab === 'clips'"
          class="episode-stepper-wrap"
        >
          <div class="episode-stepper-row">
            <div class="stepper-left">
              <button
                type="button"
                class="dw-btn small step-arrow-btn"
                :disabled="!prevUnitId"
                title="上一集"
                @click="onStepUnit(-1)"
              >
                ◀
              </button>
              <button
                type="button"
                class="ep-main-trigger"
                :title="activeUnitObj ? '点击打开多列选集网格' : '点击新增或选择剧集单元'"
                @click="openEpisodeGrid"
              >
                <span
                  v-if="activeUnitObj"
                  class="unit-dot"
                  :class="getUnitStatus(activeUnitObj.unit_id)"
                />
                <template v-if="activeUnitObj">
                  <strong>{{ activeUnitObj.unit_id }}</strong>
                  <span class="ep-main-title">{{ activeUnitObj.title }}</span>
                  <span class="ep-stat">({{ formatUnitStats(activeUnitObj.unit_id) }})</span>
                </template>
                <template v-else>
                  <span>未建剧集单元（单集模式）</span>
                </template>
                <span class="ep-caret">▾</span>
              </button>
              <button
                type="button"
                class="dw-btn small step-arrow-btn"
                :disabled="!nextUnitId"
                title="下一集"
                @click="onStepUnit(1)"
              >
                ▶
              </button>
            </div>

            <div class="stepper-right">
              <button
                type="button"
                class="dw-btn small"
                title="打开多列悬浮选集网格"
                @click="openEpisodeGrid"
              >
                选集 ({{ state.episode_units.length }})
              </button>
              <button
                v-if="activeUnitObj"
                type="button"
                class="dw-btn small"
                :class="{ accent: editingActiveUnit }"
                title="编辑当前集标题或删除单元"
                @click="editingActiveUnit = !editingActiveUnit"
              >
                ✎
              </button>
              <button type="button" class="dw-btn small" @click="onAddEpisodeUnit">+ 单元</button>
              <button
                v-if="activeUnitObj"
                type="button"
                class="dw-btn small primary"
                :disabled="coCreationBusy || expandRunning || Boolean(busyAgentKey)"
                @click="onExpandUnitScript(activeUnitObj.unit_id)"
              >
                {{ expandProgressLabel || `展开 ${activeUnitObj.unit_id} 剧本` }}
              </button>
            </div>
          </div>

          <!-- 点击 ✎ 后按需展开的当前集改名与删除轻量条 -->
          <div v-if="editingActiveUnit && activeUnitObj" class="episode-edit-inline">
            <span class="mono-tag">{{ activeUnitObj.unit_id }}</span>
            <input
              v-model="activeUnitObj.title"
              type="text"
              class="inline-input ep-title-input"
              placeholder="修改当前集标题..."
              aria-label="当前集标题"
            />
            <button
              type="button"
              class="dw-btn small danger"
              @click="onConfirmRemoveUnit(activeUnitObj.unit_id)"
            >
              删除单元
            </button>
            <button type="button" class="dw-btn small" @click="editingActiveUnit = false">
              完成
            </button>
          </div>
        </div>

        <!-- 中栏独立垂直滚动区 -->
        <div class="center-scroll">
          <!-- Tab 0: 全局画面风格强设定 -->
          <div v-if="activeCenterTab === 'style'" class="style-panel">
            <div class="tab-tip">
              全局画面风格锁会同时注入 <strong>AI 提示词生成</strong>、<strong>本地 ComfyUI 生图/视频</strong> 与 <strong>v1.1 清单导出</strong>。切换风格后，现有资产与分镜无需重拆，直接重抽即可统一画风。
            </div>
            <div class="glass-card style-lock-card">
              <div class="card-top">
                <strong>全局画面风格强锁</strong>
                <label class="style-toggle">
                  <input
                    type="checkbox"
                    :checked="activeVisualStyle.enabled"
                    @change="onToggleVisualStyleEnabled($event)"
                  />
                  <span>{{ activeVisualStyle.enabled ? "已开启（全剧生效）" : "未开启（自由发挥）" }}</span>
                </label>
              </div>
              <div class="style-preset-grid">
                <button
                  v-for="preset in visualStylePresets"
                  :key="preset.preset_id"
                  type="button"
                  class="style-preset-card"
                  :class="{ active: activeVisualStyle.enabled && activeVisualStyle.preset_id === preset.preset_id }"
                  @click="onSelectVisualStylePreset(preset.preset_id)"
                >
                  <strong>{{ preset.name_zh }}</strong>
                  <span>{{ preset.short_desc }}</span>
                </button>
                <button
                  type="button"
                  class="style-preset-card"
                  :class="{ active: activeVisualStyle.enabled && activeVisualStyle.preset_id === 'custom' }"
                  @click="onSelectVisualStylePreset('custom')"
                >
                  <strong>✨ 自定义风格</strong>
                  <span>自由填写专属画风描述与英文锁词</span>
                </button>
              </div>
              <div class="style-action-bar">
                <input
                  ref="styleRefImageInput"
                  type="file"
                  accept="image/*"
                  style="display: none"
                  @change="onStyleRefImageSelected"
                />
                <button
                  type="button"
                  class="dw-btn small accent"
                  :disabled="Boolean(styleActionBusy)"
                  title="上传一张风格参考图，由多模态视觉模型反推简短画风锁词"
                  @click="triggerStyleRefImageUpload"
                >
                  {{ styleActionBusy === "ref_style" ? "视觉反推中..." : "🖼 参考图反推画风" }}
                </button>
                <button
                  v-if="activeVisualStyle.enabled"
                  type="button"
                  class="dw-btn small"
                  :disabled="Boolean(styleActionBusy) || !(activeVisualStyle.prompt_zh || '').trim()"
                  title="将下方 4 个极简风格槽位编译为精炼英文画风锁词（≤25词，不抢占分镜主提示词）"
                  @click="onTranslateStyleZhToEn"
                >
                  {{ styleActionBusy === "translate_style" ? "编译中..." : "🌐 编译英文锁词" }}
                </button>
                <button
                  v-if="activeVisualStyle.enabled && visualAssets.length > 0"
                  type="button"
                  class="dw-btn small primary"
                  :disabled="Boolean(styleActionBusy)"
                  title="立即把当前画风同步更新到全部视觉资产"
                  @click="onSyncStyleToAllAssets"
                >
                  {{ styleActionBusy === "sync_style" ? "同步中..." : `⚡ 同步到资产 (${visualAssets.length})` }}
                </button>
              </div>
              <div v-if="styleRefPreviewUrl || styleActionStatus" class="style-ref-feedback">
                <img v-if="styleRefPreviewUrl" :src="styleRefPreviewUrl" alt="风格参考图" class="style-ref-thumb" />
                <span v-if="styleActionStatus" class="style-ref-msg">{{ styleActionStatus }}</span>
              </div>
              <div v-if="activeVisualStyle.enabled" class="style-slots-wrap">
                <div class="style-slot-grid">
                  <div class="style-slot-box">
                    <div class="slot-head">
                      <label>① 视觉风格 / 媒介</label>
                      <span class="slot-limit">{{ activeStyleSlots.medium.length }}/{{ styleSlotLimits.medium }}</span>
                    </div>
                    <input
                      type="text"
                      class="inline-input"
                      :maxlength="styleSlotLimits.medium"
                      :value="activeStyleSlots.medium"
                      placeholder="如：剪纸 + 三维 + 国风"
                      @input="onEditStyleSlot('medium', $event)"
                    />
                    <div class="slot-quick-tags">
                      <button
                        v-for="tag in styleSlotQuickTags.medium"
                        :key="`m-${tag}`"
                        type="button"
                        class="slot-tag-btn"
                        :class="{ active: activeStyleSlots.medium.includes(tag) }"
                        @click="toggleStyleSlotTag('medium', tag)"
                      >
                        {{ tag }}
                      </button>
                    </div>
                  </div>

                  <div class="style-slot-box">
                    <div class="slot-head">
                      <label>② 主色调配色</label>
                      <span class="slot-limit">{{ activeStyleSlots.palette.length }}/{{ styleSlotLimits.palette }}</span>
                    </div>
                    <input
                      type="text"
                      class="inline-input"
                      :maxlength="styleSlotLimits.palette"
                      :value="activeStyleSlots.palette"
                      placeholder="如：青绿 + 朱红 + 暖金"
                      @input="onEditStyleSlot('palette', $event)"
                    />
                    <div class="slot-quick-tags">
                      <button
                        v-for="tag in styleSlotQuickTags.palette"
                        :key="`p-${tag}`"
                        type="button"
                        class="slot-tag-btn"
                        :class="{ active: activeStyleSlots.palette.includes(tag) }"
                        @click="toggleStyleSlotTag('palette', tag)"
                      >
                        {{ tag }}
                      </button>
                    </div>
                  </div>

                  <div class="style-slot-box">
                    <div class="slot-head">
                      <label>③ 光影氛围</label>
                      <span class="slot-limit">{{ activeStyleSlots.lighting.length }}/{{ styleSlotLimits.lighting }}</span>
                    </div>
                    <input
                      type="text"
                      class="inline-input"
                      :maxlength="styleSlotLimits.lighting"
                      :value="activeStyleSlots.lighting"
                      placeholder="如：暖金逆光 + 柔雾景深"
                      @input="onEditStyleSlot('lighting', $event)"
                    />
                    <div class="slot-quick-tags">
                      <button
                        v-for="tag in styleSlotQuickTags.lighting"
                        :key="`l-${tag}`"
                        type="button"
                        class="slot-tag-btn"
                        :class="{ active: activeStyleSlots.lighting.includes(tag) }"
                        @click="toggleStyleSlotTag('lighting', tag)"
                      >
                        {{ tag }}
                      </button>
                    </div>
                  </div>

                  <div class="style-slot-box">
                    <div class="slot-head">
                      <label>④ 材质质感</label>
                      <span class="slot-limit">{{ activeStyleSlots.texture.length }}/{{ styleSlotLimits.texture }}</span>
                    </div>
                    <input
                      type="text"
                      class="inline-input"
                      :maxlength="styleSlotLimits.texture"
                      :value="activeStyleSlots.texture"
                      placeholder="如：手工纸纤维 + 金箔边"
                      @input="onEditStyleSlot('texture', $event)"
                    />
                    <div class="slot-quick-tags">
                      <button
                        v-for="tag in styleSlotQuickTags.texture"
                        :key="`t-${tag}`"
                        type="button"
                        class="slot-tag-btn"
                        :class="{ active: activeStyleSlots.texture.includes(tag) }"
                        @click="toggleStyleSlotTag('texture', tag)"
                      >
                        {{ tag }}
                      </button>
                    </div>
                  </div>
                </div>

                <div class="style-composed-preview">
                  <span class="scp-label">当前精简风格锁：</span>
                  <span class="scp-text">{{ activeVisualStyle.prompt_zh || "点选上方标签或输入简短关键词..." }}</span>
                </div>

                <details class="dw-collapsible">
                  <summary>查看后台英文画风锁词（自动用于 ComfyUI，{{ (activeVisualStyle.prompt_en || '').length }}c）</summary>
                  <textarea
                    :value="activeVisualStyle.prompt_en"
                    rows="2"
                    class="script-area comfy-area en-prompt-area"
                    style="margin-top: 6px"
                    placeholder="点击上方「🌐 编译英文锁词」自动生成精简英文锁词..."
                    @input="onEditVisualStyleField('prompt_en', $event)"
                  />
                </details>
              </div>
            </div>
          </div>

          <!-- Tab 1: 剧本场次（支持「通篇连贯写作」与「分场卡片」双视图） -->
          <div v-else-if="activeCenterTab === 'scenes'" class="scene-list">
            <div class="unified-mode-bar">
              <div class="dw-view-switch" role="tablist" aria-label="剧本编辑模式">
                <button
                  type="button"
                  class="dw-view-btn"
                  :class="{ active: scriptViewMode === 'unified' }"
                  @click="switchScriptViewMode('unified')"
                >
                  📄 通篇连贯剧本
                </button>
                <button
                  type="button"
                  class="dw-view-btn"
                  :class="{ active: scriptViewMode === 'cards' }"
                  @click="switchScriptViewMode('cards')"
                >
                  🗂 分场卡片 ({{ visibleScenes.length }})
                </button>
              </div>
              <div v-if="scriptViewMode === 'unified'" class="inline-actions">
                <button
                  type="button"
                  class="dw-btn small"
                  title="把当前已有分场卡片汇总为一份通篇剧本"
                  @click="onLoadScenesIntoUnifiedScript"
                >
                  ↩ 从分场汇总
                </button>
                <button
                  type="button"
                  class="dw-btn small primary"
                  :disabled="parsedUnifiedScript.stats.sceneCount === 0"
                  title="纯前端正则秒级解析：0 Token 拆出场次与标注资产，绝不覆盖已锁定场次"
                  @click="onApplyUnifiedScriptToState"
                >
                  ⚡ 0-Token 拆出场次与资产 ({{ parsedUnifiedScript.stats.sceneCount }}场/{{ parsedUnifiedScript.stats.assetCount }}资产)
                </button>
                <button
                  type="button"
                  class="dw-btn small warn"
                  title="以当前通篇连贯剧本 + 全局画风为唯一基准，清空并按最新规则重建下游资产与分镜（旧图安全归档，支持撤销）"
                  @click="showResetValveModal = true"
                >
                  🔄 以剧本重置下游
                </button>
              </div>
            </div>

            <!-- 通篇连贯剧本编辑器 -->
            <div v-if="scriptViewMode === 'unified'" class="unified-editor-wrap glass-card">
              <div class="markup-toolbar">
                <span class="markup-tip">快捷标注：</span>
                <button
                  v-for="item in scriptMarkupSnippets"
                  :key="item.label"
                  type="button"
                  class="dw-btn small"
                  @click="insertScriptSnippet(item.snippet)"
                >
                  {{ item.label }}
                </button>
                <span class="markup-stats">
                  实时识别：{{ parsedUnifiedScript.stats.sceneCount }} 场 ·
                  {{ parsedUnifiedScript.stats.assetCount }} 资产 ·
                  {{ parsedUnifiedScript.stats.narrationCount }} 旁白
                </span>
              </div>

              <div v-if="parsedUnifiedScript.assets.length > 0" class="parsed-asset-pills">
                <span
                  v-for="a in parsedUnifiedScript.assets"
                  :key="a.asset_id"
                  class="parsed-pill"
                  :class="`kind-${a.type}`"
                >
                  [{{ a.type }}] {{ a.name }} ({{ a.asset_id }})
                </span>
              </div>

              <textarea
                ref="unifiedScriptEl"
                :value="state.unified_script || ''"
                rows="18"
                class="script-area unified-textarea"
                placeholder="在此通篇连贯写剧本（避免前言不搭后语），用 ## SC01 标题 分场，用 @角色[lin_yue|林越] / @场景[iron_plaza|铁匠广场] / @道具[rod|能量棒] 标注资产，用 > 旁白：... 写中文旁白。写完点右上角「⚡ 0-Token 拆出场次与资产」！"
                @input="onUnifiedScriptInput($event)"
              />
            </div>

            <!-- 分场卡片视图 -->
            <template v-else>
            <div class="tab-tip">
              修改已锁定场次剧本后，仅将该场关联镜头标为 <code>needs_update</code>，绝不污染其他场次或集数。
            </div>
            <div v-if="visibleScenes.length === 0" class="empty-state-box">
              {{
                activeUnitObj
                  ? `${activeUnitObj.unit_id}（${activeUnitObj.title}）尚未展开剧本。点击上方「展开 ${activeUnitObj.unit_id} 剧本」或右上角「+ 新增场次」。`
                  : "当前暂无剧本场次。在左侧创意共创台输入想法后点击「同步单元目录」或「展开本集剧本」，也可手动新增。"
              }}
            </div>
            <div
              v-for="scene in visibleScenes"
              :key="scene.scene_id"
              class="glass-card scene-card"
              :class="{ dirty: scene.needs_update, compact: allCardsCollapsed }"
            >
              <div class="card-top">
                <span class="mono-tag">{{ scene.scene_id }}</span>
                <input v-model="scene.title" type="text" class="inline-title" />
                <span v-if="scene.needs_update" class="status-pill danger">needs_update</span>
                <span v-else-if="scene.locked" class="status-pill ok">已锁定</span>
                <span v-else class="status-pill muted">草稿</span>
                <button
                  type="button"
                  class="dw-btn small"
                  title="放大至宽屏专注编辑弹窗"
                  @click="openFocusModal('scene', scene.scene_id, `${scene.scene_id} · ${scene.title}`, scene.script)"
                >
                  ⤢
                </button>
                <button type="button" class="dw-btn small" @click="onToggleLock(scene.scene_id)">
                  {{ scene.locked ? "解锁" : "锁定" }}
                </button>
                <button
                  type="button"
                  class="dw-btn small accent"
                  :disabled="Boolean(busyAgentKey)"
                  @click="triggerAgent('screenwriter', scene.scene_id)"
                >
                  {{ busyAgentKey === `screenwriter:${scene.scene_id}` ? "润色中..." : "创意编剧 Agent" }}
                </button>
                <button
                  type="button"
                  class="dw-btn small"
                  :disabled="Boolean(busyAgentKey)"
                  title="仅重拆本场分镜"
                  @click="triggerAgent('storyboard_director', scene.scene_id)"
                >
                  {{ busyAgentKey === `storyboard_director:${scene.scene_id}` ? "拆镜中..." : "拆本场分镜" }}
                </button>
              </div>
              <div v-if="allCardsCollapsed" class="collapsed-preview">{{ scene.script }}</div>
              <template v-else>
                <textarea
                  :value="scene.script"
                  rows="4"
                  class="script-area comfy-area"
                  @input="onScriptInputWithResize(scene.scene_id, $event)"
                  @focus="autoResizeTextarea($event)"
                />
                <div v-if="!scene.locked" class="scene-rewrite-wrap">
                  <div class="quick-polish-pills">
                    <button
                      v-for="pill in quickPolishPills"
                      :key="pill"
                      type="button"
                      class="polish-pill"
                      @click="applyQuickPolishPill(scene.scene_id, pill)"
                    >
                      + {{ pill }}
                    </button>
                  </div>
                  <div class="scene-rewrite-bar">
                    <input
                      v-model="sceneRewriteNotes[scene.scene_id]"
                      type="text"
                      class="inline-input rewrite-input"
                      placeholder="输入本场定向修改意见（或点上方快捷润色胶囊）..."
                      :disabled="Boolean(busyAgentKey)"
                      @keyup.enter="onRewriteScene(scene.scene_id)"
                    />
                    <button
                      type="button"
                      class="dw-btn small accent"
                      :disabled="Boolean(busyAgentKey) || !(sceneRewriteNotes[scene.scene_id] || '').trim()"
                      @click="onRewriteScene(scene.scene_id)"
                    >
                      {{ busyAgentKey === `rewrite:${scene.scene_id}` ? "改写中..." : "改写本场" }}
                    </button>
                  </div>
                </div>
              </template>
            </div>
            </template>
          </div>

          <!-- Tab 2: 资产统筹（2 列自适应网格） -->
          <div v-else-if="activeCenterTab === 'assets'" class="assets-tab-wrap">
            <input
              ref="assetRefImageInput"
              type="file"
              accept="image/*"
              style="display: none"
              @change="onAssetRefImageSelected"
            />
            <div class="tab-tip">
              <code>type == voice</code> 在 ComfyUI 视觉出图阶段自动跳过，仅作音频参考；删除资产会自动清理悬空引用。改完画风后可点右上角 <strong>⚡ 同步画风</strong> 一键刷新全部资产。
            </div>
            <div v-if="state.assets.length === 0" class="empty-state-box">
              当前暂无资产。完成剧本后点击上方流程栏「提取本集」，或点击右上角「+ 新增资产」手动创建。
            </div>
            <div class="asset-grid">
              <div v-for="asset in state.assets" :key="asset.asset_id" class="glass-card asset-card">
                <div class="card-top">
                  <span class="mono-tag">{{ asset.asset_id }}</span>
                  <select
                    :value="asset.type"
                    class="mini-select"
                    aria-label="资产类型"
                    @change="onAssetTypeChange(asset, $event)"
                  >
                    <option v-for="t in assetTypes" :key="t" :value="t">{{ t }}</option>
                  </select>
                  <select v-model="asset.tier" class="mini-select" aria-label="资产级别">
                    <option v-for="tier in assetTiers" :key="tier" :value="tier">{{ tier }}</option>
                  </select>
                  <span
                    class="status-pill"
                    :class="asset.status === 'approved' ? 'ok' : 'muted'"
                    style="margin-left: auto"
                  >
                    {{ asset.status === "approved" ? "✓ 已定版" : "待定妆" }}
                  </span>
                  <button
                    type="button"
                    class="dw-btn small danger"
                    @click="onRemoveAsset(asset.asset_id)"
                  >
                    删除
                  </button>
                </div>
                <div v-if="allCardsCollapsed" class="collapsed-preview">
                  <strong>{{ asset.name || asset.asset_id }}</strong> · {{ asset.prompt_zh || asset.prompt || "待前往词库/概念台定妆" }}
                </div>
                <template v-else>
                  <div class="asset-edit-row">
                    <input
                      v-model="asset.name"
                      type="text"
                      class="inline-input"
                      placeholder="资产显示名称"
                    />
                    <button
                      v-if="asset.type === 'character' && !/_detail$/i.test(asset.asset_id) && !hasDetailAsset(asset.asset_id)"
                      type="button"
                      class="dw-btn small accent"
                      title="先生成面部定妆特写锁脸，再参考生成全身三视图"
                      @click="onCreateCharacterDetail(asset)"
                    >
                      + 面部特写卡
                    </button>
                    <span v-if="asset.type === 'voice'" class="voice-tip">跳过出图</span>
                  </div>
                  <code class="rel-path">{{ asset.output_rel_path }}</code>
                  <div class="asset-summary-line">
                    {{ asset.prompt_zh || asset.prompt || "尚未定妆：点击下方前往「📚 词库助手」写词，或直达「🎨 概念工作台」抽卡定版。" }}
                  </div>
                  <div v-if="asset.type !== 'voice'" class="asset-workshop-actions">
                    <button
                      type="button"
                      class="dw-btn small"
                      title="携带当前资产前往「词库助手」自定义编写提示词，再送入概念台出图"
                      @click="openAssetInWorkshop(asset, 'assistant')"
                    >
                      📚 去词库写词
                    </button>
                    <button
                      type="button"
                      class="dw-btn small primary"
                      title="携带当前资产直达「概念工作台」抽卡、精修并锁定回传至无限画板"
                      @click="openAssetInWorkshop(asset, 'concept')"
                    >
                      🎨 去概念出图
                    </button>
                  </div>
                </template>
              </div>
            </div>
          </div>

          <!-- Tab 3: 分镜编译（按当前集隔离展示） -->
          <div v-else class="clip-list">
            <div class="tab-tip">
              支持 <code>↑/↓</code> 调整粗剪播放顺序、可视化勾选视觉参考图（受当前硬件档位上限保护），默认 <code>chain_from_prev: false</code>。
            </div>
            <div v-if="visibleClips.length === 0" class="empty-state-box">
              {{
                activeUnitObj
                  ? `${activeUnitObj.unit_id} 当前暂无分镜镜头。点击上方「拆解本集」或右上角「+ 新增镜头」。`
                  : "当前暂无分镜镜头。先完成剧本与资产，再点击「拆解本集」编译，或点击右上角「+ 新增镜头」手动创建。"
              }}
            </div>
            <div
              v-for="(clip, idx) in visibleClips"
              :key="clip.clip_id"
              class="glass-card clip-card"
              :class="{ dirty: clip.needs_update, compact: allCardsCollapsed }"
            >
              <div class="card-top">
                <span class="mono-tag">#{{ idx + 1 }} {{ clip.clip_id }}</span>
                <span class="status-pill muted">{{ clip.scene_id }}</span>
                <select
                  v-model="clip.track"
                  class="mini-select"
                  aria-label="镜头轨道"
                  @change="onClipConstraintChange(clip)"
                >
                  <option v-for="tr in clipTracks" :key="tr" :value="tr">{{ tr }}</option>
                </select>
                <select
                  v-model="clip.accel_preset"
                  class="mini-select"
                  aria-label="加速预设"
                  @change="onClipConstraintChange(clip)"
                >
                  <option
                    v-for="ap in accelPresets"
                    :key="ap"
                    :value="ap"
                    :disabled="state.hardware_tier === 'entry_8g' && ap === 'accel_cache_only'"
                  >
                    {{ ap }}
                  </option>
                </select>
                <span v-if="clip.needs_update" class="status-pill danger">needs_update</span>
                <span v-else class="status-pill ok">synced</span>
                <div class="inline-actions ml-auto">
                  <button
                    v-if="clip.prompt_zh_dirty || busyAgentKey === `sync_zh:clip:${clip.clip_id}`"
                    type="button"
                    class="dw-btn small warn"
                    :disabled="Boolean(busyAgentKey) || zhSyncRunning"
                    title="将修改后的中文分镜描述编译为流畅英文自然段"
                    @click="onSyncSingleZhToEn('clip', clip.clip_id)"
                  >
                    {{
                      busyAgentKey === `sync_zh:clip:${clip.clip_id}`
                        ? "编译中..."
                        : "🔄 同步转英文"
                    }}
                  </button>
                  <button
                    type="button"
                    class="dw-btn small"
                    :disabled="idx === 0"
                    title="上移顺序"
                    @click="onMoveClip(clip.clip_id, 'up')"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    class="dw-btn small"
                    :disabled="idx === state.clips.length - 1"
                    title="下移顺序"
                    @click="onMoveClip(clip.clip_id, 'down')"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    class="dw-btn small"
                    title="放大至宽屏专注编辑弹窗"
                    @click="openFocusModal('clip', clip.clip_id, `镜头 · ${clip.clip_id} (${clip.track})`, clip.prompt)"
                  >
                    ⤢
                  </button>
                  <button
                    type="button"
                    class="dw-btn small accent"
                    title="带入提示词助手用专业词库精修后一键回填"
                    @click="onStartRefine('clip', clip.clip_id, clip.clip_id, clip.prompt)"
                  >
                    ✨ 提示词助手精修
                  </button>
                  <button
                    type="button"
                    class="dw-btn small danger"
                    @click="onRemoveClip(clip.clip_id)"
                  >
                    删除
                  </button>
                </div>
              </div>

              <div v-if="allCardsCollapsed" class="collapsed-preview">
                {{ clip.width }}×{{ clip.height }} · {{ clip.frames }}f · {{ clip.prompt_zh || clip.prompt }}
              </div>
              <template v-else>
              <div class="clip-params-row">
                <label class="param-chip">
                  <span>预设</span>
                  <select
                    class="mini-select"
                    :value="`${clip.width}x${clip.height}`"
                    @change="onResolutionPresetChange(clip, $event)"
                  >
                    <option :value="`${clip.width}x${clip.height}`">
                      {{ clip.width }}×{{ clip.height }}
                    </option>
                    <option
                      v-for="preset in resolutionPresets"
                      :key="preset.label"
                      :value="`${preset.width}x${preset.height}`"
                    >
                      {{ preset.label }}
                    </option>
                  </select>
                </label>
                <label class="param-chip">
                  <span>宽</span>
                  <input
                    v-model.number="clip.width"
                    type="number"
                    step="32"
                    min="64"
                    class="num-input"
                    @change="onClipConstraintChange(clip)"
                  />
                </label>
                <label class="param-chip">
                  <span>高</span>
                  <input
                    v-model.number="clip.height"
                    type="number"
                    step="32"
                    min="64"
                    class="num-input"
                    @change="onClipConstraintChange(clip)"
                  />
                </label>
                <label class="param-chip">
                  <span>帧数</span>
                  <select
                    v-model.number="clip.frames"
                    class="mini-select"
                    @change="onClipConstraintChange(clip)"
                  >
                    <option v-if="!validFramePresets.includes(clip.frames)" :value="clip.frames">
                      {{ clip.frames }}f
                    </option>
                    <option v-for="f in validFramePresets" :key="f" :value="f">{{ f }}f</option>
                  </select>
                </label>
                <span class="status-pill muted">{{ clip.sampler }} · {{ clip.steps }}步</span>
              </div>

              <div class="clip-refs-editor">
                <div class="ref-check-group">
                  <span class="ref-label">
                    视觉参考 ({{ (clip.ref_asset_ids || []).length }}/{{ maxVisualRefs }}):
                  </span>
                  <span v-if="clip.track === 'FL2VA'" class="voice-tip">FL2VA 禁 ref_asset_ids</span>
                  <template v-else>
                    <label
                      v-for="va in visualAssets"
                      :key="va.asset_id"
                      class="ref-checkbox"
                      :class="{ checked: (clip.ref_asset_ids || []).includes(va.asset_id) }"
                    >
                      <input
                        type="checkbox"
                        :checked="(clip.ref_asset_ids || []).includes(va.asset_id)"
                        :disabled="
                          !(clip.ref_asset_ids || []).includes(va.asset_id) &&
                          (clip.ref_asset_ids || []).length >= maxVisualRefs
                        "
                        @change="toggleClipRefAsset(clip, va.asset_id)"
                      />
                      <span>{{ va.name || va.asset_id }}</span>
                    </label>
                    <span v-if="visualAssets.length === 0" class="voice-tip">请先新增视觉资产</span>
                  </template>
                </div>
                <label class="param-chip">
                  <span>音频</span>
                  <select
                    class="mini-select"
                    :value="clip.voice_ref_asset_id || ''"
                    @change="onVoiceRefChange(clip, $event)"
                  >
                    <option value="">无音频 (null)</option>
                    <option v-for="vo in voiceAssets" :key="vo.asset_id" :value="vo.asset_id">
                      {{ vo.name || vo.asset_id }}
                    </option>
                  </select>
                </label>
              </div>

              <div class="clip-paths">
                <code>{{ clip.previz_rel_path }}</code>
                <code>{{ clip.final_rel_path }}</code>
              </div>
              <label class="narration-field">
                <span>🎙 中文旁白/台词</span>
                <input
                  v-model="clip.narration_zh"
                  type="text"
                  class="inline-input"
                  placeholder="填写该镜头中文旁白或台词（留空则纯环境音，防止 H3 乱说英文）"
                />
              </label>
              <textarea
                :value="clip.prompt_zh || ''"
                rows="3"
                class="script-area comfy-area"
                placeholder="可在此输入中文分镜画面与声音描述，点击上方「🔄 同步转英文」编译为电影级英文自然段..."
                @input="onClipPromptZhInput(clip, $event)"
                @focus="autoResizeTextarea($event)"
              />
              <div class="en-prompt-drawer">
                <button
                  type="button"
                  class="en-drawer-toggle"
                  @click="toggleEnPrompt(`clip:${clip.clip_id}`, !clip.prompt_zh)"
                >
                  <span>{{ isEnPromptExpanded(`clip:${clip.clip_id}`, !clip.prompt_zh) ? "▾" : "▸" }}</span>
                  <span>英文模型提示词（发给 ComfyUI）</span>
                  <span v-if="clip.prompt_zh_dirty" class="en-dirty-tag">待同步</span>
                </button>
                <button
                  v-if="!clip.prompt_zh && clip.prompt"
                  type="button"
                  class="dw-btn small accent"
                  :disabled="zhSyncRunning"
                  @click="onSingleEnToZh('clip', clip.clip_id)"
                >
                  🌐 译为中文
                </button>
                <textarea
                  v-if="isEnPromptExpanded(`clip:${clip.clip_id}`, !clip.prompt_zh)"
                  v-model="clip.prompt"
                  rows="3"
                  class="script-area comfy-area en-prompt-area"
                  placeholder="英文单镜提示词..."
                  @input="autoResizeTextarea($event)"
                  @focus="autoResizeTextarea($event)"
                />
              </div>
              </template>
            </div>
          </div>
        </div>
      </main>

      <!-- 【右栏】⑤ 常驻质检与交付控制台 -->
      <aside class="ide-col ide-right glass-island">
        <div class="panel-head">
          <span class="sec-num">⑤</span>
          <h3>质检与交付台</h3>
        </div>

        <div class="right-scroll">
          <!-- 区块 A：实时 Linter 校验结果 -->
          <!-- 模块 1：核心交付与健康状态（置顶极简卡） -->
          <div class="console-block glass-card delivery-hero-card">
            <div class="block-title">核心交付与工程状态</div>
            <div class="lint-summary">
              <span class="status-pill" :class="lintResult.valid ? 'ok' : 'danger'">
                {{ lintResult.valid ? "✓ 0 错误" : `✗ ${lintResult.errors.length} 错误` }}
              </span>
              <span
                class="status-pill"
                :class="filmAuditReport.score >= 85 ? 'ok' : filmAuditReport.score >= 60 ? 'warn' : 'danger'"
              >
                审片 {{ filmAuditReport.score }}/100
              </span>
              <span class="status-pill info">
                运镜 {{ Math.round(filmAuditReport.dynamicCameraRatio * 100) }}%
              </span>
            </div>

            <ul v-if="lintResult.errors.length > 0" class="issue-list errors">
              <li v-for="(err, i) in lintResult.errors" :key="`err-${i}`">
                <strong>[{{ err.code }}]</strong> {{ err.message }}
              </li>
            </ul>

            <div v-if="state.episode_units.length > 0" class="export-scope-row">
              <span class="scope-label">范围：</span>
              <div class="scope-switch">
                <button
                  type="button"
                  class="scope-btn"
                  :class="{ active: exportScope === 'active_unit' }"
                  @click="exportScope = 'active_unit'"
                >
                  当前集 ({{ state.active_unit_id || 'EP01' }})
                </button>
                <button
                  type="button"
                  class="scope-btn"
                  :class="{ active: exportScope === 'all' }"
                  @click="exportScope = 'all'"
                >
                  全剧
                </button>
              </div>
            </div>

            <div v-if="hubBridgeOnline" class="disk-bind-box">
              <div class="disk-bind-row">
                <span class="disk-bind-label" :title="activeProjectRoot || '未绑定本地工程目录'">
                  {{ activeProjectRoot ? `📁 ${activeProjectRoot}` : "⚠ 尚未绑定硬盘目录" }}
                </span>
                <button
                  type="button"
                  class="dw-btn small accent"
                  :disabled="hubPickingDir"
                  @click="onPickActiveProjectRoot"
                >
                  {{ hubPickingDir ? "..." : activeProjectRoot ? "更改" : "📂 绑定" }}
                </button>
              </div>
            </div>

            <button
              v-if="hubBridgeOnline"
              type="button"
              class="dw-btn primary full-btn"
              :disabled="!lintResult.valid || savingToDisk"
              :title="activeProjectRoot ? `直接写入 ${activeProjectRoot}/project_manifest.json 与 script.md` : '点击先选择本地工程目录并直接写入'"
              @click="saveProjectDirectToDisk"
            >
              {{
                savingToDisk
                  ? "正在写入工程目录..."
                  : activeProjectRoot
                    ? "💾 直接写入工程目录"
                    : "📂 选择目录并写入工程"
              }}
            </button>
            <div v-if="exportMessage" class="export-msg">{{ exportMessage }}</div>
          </div>

          <!-- 模块 2：智能审片与一键修复（紧凑摘要 + 折叠清单） -->
          <div class="console-block glass-card">
            <div class="block-title">🎬 智能审片门禁 (0-Token)</div>
            <div v-if="multiShotLongClipCount > 0 || filmAuditReport.issues.length > 0 || lastAuditUndo" class="vertical-btns">
              <button
                v-if="filmAuditReport.issues.length > 0"
                type="button"
                class="dw-btn small primary full-btn"
                title="0-Token 一键自动补挂场景参考图、注入小主体真实比例尺锚点、补充动态运镜、清理英文对白泄漏与补建锁脸卡（支持撤销）"
                @click="onAutoFixFilmAudit"
              >
                ✨ 一键修复审片问题 ({{ filmAuditReport.issues.length }})
              </button>
              <button
                v-if="multiShotLongClipCount > 0"
                type="button"
                class="dw-btn small accent full-btn"
                @click="onSplitMultiShotLongClips"
              >
                ✂ 一键拆分多镜长镜头 ({{ multiShotLongClipCount }})
              </button>
              <button
                v-if="lastAuditUndo"
                type="button"
                class="dw-btn small full-btn"
                @click="onUndoFilmAuditFix"
              >
                ↩ 撤销上次审片修复
              </button>
            </div>
            <div v-if="filmAuditReport.issues.length === 0 && lintResult.warnings.length === 0" class="ok-hint">
              ✓ 运镜、参考图、锁脸与中文旁白均已通过门禁。
            </div>
            <details v-if="filmAuditReport.issues.length > 0" class="dw-collapsible">
              <summary>查看 {{ filmAuditReport.issues.length }} 条审片建议</summary>
              <ul class="issue-list warnings">
                <li
                  v-for="(item, idx) in filmAuditReport.issues.slice(0, 8)"
                  :key="`audit-${idx}`"
                  class="audit-item"
                  @click="onJumpToAuditIssue(item)"
                >
                  <strong>[{{ item.targetId }}]</strong> {{ item.message }}
                  <div class="audit-suggest">💡 {{ item.suggestion }}</div>
                </li>
              </ul>
            </details>
            <details v-if="lintResult.warnings.length > 0" class="dw-collapsible">
              <summary>查看 {{ lintResult.warnings.length }} 条 Linter 预警</summary>
              <ul class="issue-list warnings">
                <li v-for="(warn, i) in lintResult.warnings" :key="`warn-${i}`">
                  <strong>[{{ warn.code }}]</strong> {{ warn.message }}
                </li>
              </ul>
            </details>
          </div>

          <!-- 模块 3：高级工具、备份与日志（默认折叠，保持视界纯净） -->
          <details class="console-block glass-card dw-collapsible-card">
            <summary class="block-title-summary">⚙ 实机防坑与下游重置</summary>
            <div class="collapsible-body">
              <div class="preflight-metrics">
                <span>FL2VA：<strong>{{ preflightStats.fl2vaCount }}</strong></span>
                <span>音频引用：<strong>{{ preflightStats.voiceRefCount }}</strong></span>
              </div>
              <div class="export-scope-row">
                <span class="scope-label">词包：</span>
                <div class="scope-switch">
                  <button
                    type="button"
                    class="scope-btn"
                    :class="{ active: exportMode === 'bilingual' }"
                    @click="exportMode = 'bilingual'"
                  >
                    双语标准
                  </button>
                  <button
                    type="button"
                    class="scope-btn"
                    :class="{ active: exportMode === 'zh_only' }"
                    @click="exportMode = 'zh_only'"
                  >
                    纯中文
                  </button>
                </div>
              </div>
              <div class="vertical-btns">
                <button
                  type="button"
                  class="dw-btn small warn full-btn"
                  @click="showResetValveModal = true"
                >
                  🔄 以通篇剧本重置下游阀门
                </button>
                <button
                  v-if="lastValveUndo"
                  type="button"
                  class="dw-btn small full-btn"
                  @click="onUndoResetValve"
                >
                  ↩ 撤销上次下游重置
                </button>
                <button
                  type="button"
                  class="dw-btn small accent full-btn"
                  :disabled="visualAssets.length === 0 || state.clips.length === 0"
                  @click="onAutoBindClipRefs"
                >
                  🔗 一键自动挂载分镜参考图
                </button>
                <button
                  type="button"
                  class="dw-btn small accent full-btn"
                  :disabled="Boolean(busyAgentKey)"
                  @click="triggerAgent('qa_reviewer', activeSceneId)"
                >
                  {{ busyAgentKey === `qa_reviewer:${activeSceneId}` ? "质检中..." : "🤖 质检校对 Agent" }}
                </button>
                <button
                  type="button"
                  class="dw-btn small warn full-btn"
                  :disabled="preflightStats.fl2vaCount === 0"
                  @click="onConvertAllToRef2VA"
                >
                  一键全转 Ref2VA
                </button>
                <button
                  type="button"
                  class="dw-btn small warn full-btn"
                  :disabled="preflightStats.voiceRefCount === 0"
                  @click="onClearVoiceRefs"
                >
                  一键清空音频引用
                </button>
                <button
                  v-if="lastPreflightUndo"
                  type="button"
                  class="dw-btn small full-btn"
                  @click="onUndoPreflight"
                >
                  ↩ 撤销「{{ lastPreflightUndo.actionLabel }}」
                </button>
              </div>
            </div>
          </details>

          <details class="console-block glass-card dw-collapsible-card">
            <summary class="block-title-summary">📦 离线备份与项目清理</summary>
            <div class="collapsible-body vertical-btns">
              <button
                type="button"
                class="dw-btn small full-btn"
                :disabled="!lintResult.valid"
                @click="downloadJson"
              >
                下载 project_manifest.json
              </button>
              <button
                type="button"
                class="dw-btn small full-btn"
                :disabled="!lintResult.valid"
                @click="downloadZip"
              >
                下载 ZIP 备份 (JSON+MD+CSV)
              </button>
              <button type="button" class="dw-btn small danger full-btn" @click="clearCurrentProject">
                清空当前项目
              </button>
            </div>
          </details>

          <details v-if="state.agent_logs.length > 0" class="console-block glass-card dw-collapsible-card">
            <summary class="block-title-summary">📜 Agent 执行记录 ({{ state.agent_logs.length }})</summary>
            <div class="collapsible-body">
              <div v-for="(log, idx) in state.agent_logs.slice(0, 6)" :key="idx" class="log-row">
                <div class="log-meta">
                  <span class="mono-tag">{{ log.timestamp }}</span>
                  <span class="status-pill info">{{ log.role }}</span>
                  <span class="status-pill" :class="log.engine === 'byok' ? 'ok' : 'muted'">
                    {{ log.engine === "byok" ? "BYOK" : "离线" }}
                  </span>
                </div>
                <div class="log-summary">{{ log.summary }}</div>
              </div>
            </div>
          </details>
        </div>
      </aside>
    </div>

    <!-- 通篇剧本下游重置阀门弹窗（安全归档 + 撤销保护） -->
    <div v-if="showResetValveModal" class="dw-modal-backdrop" @click.self="showResetValveModal = false">
      <div class="dw-modal glass-island">
        <div class="modal-head">
          <h3>🔄 以通篇连贯剧本为基准重置下游（安全归档）</h3>
          <button type="button" class="dw-btn small" @click="showResetValveModal = false">关闭</button>
        </div>
        <div class="modal-body">
          <p class="valve-desc">
            严格保留 <strong>通篇连贯剧本</strong>、<strong>全局画风设定</strong> 与 <strong>共创对话</strong> 为唯一真相源；硬盘中已生成的旧图片与视频全部安全归档保留（绝不删除），仅在无限画布标记为 <strong>⚠ 待重绘</strong>，且随时支持一键撤销。
          </p>
          <div class="valve-stats">
            <span>当前场次：<strong>{{ state.scenes.length }}</strong></span>
            <span>当前资产：<strong>{{ state.assets.length }}</strong></span>
            <span>当前分镜：<strong>{{ state.clips.length }}</strong></span>
          </div>
          <div class="vertical-btns">
            <button
              type="button"
              class="dw-btn primary full-btn"
              @click="onExecuteResetValve('clips_only')"
            >
              🎬 模式 1：保留现有定版资产，仅清空并重置下游分镜
            </button>
            <button
              type="button"
              class="dw-btn warn full-btn"
              @click="onExecuteResetValve('assets_and_clips')"
            >
              ♻ 模式 2：按最新画风与通篇剧本全量重建资产 + 清空分镜（旧图安全归档）
            </button>
          </div>
        </div>
        <div class="modal-foot">
          <button type="button" class="dw-btn small" @click="showResetValveModal = false">取消</button>
        </div>
      </div>
    </div>

    <!-- BYOK AI 模型配置弹窗（与提示词助手共用 pa_ai_config） -->
    <div v-if="showByokModal" class="dw-modal-backdrop" @click.self="showByokModal = false">
      <div class="dw-modal glass-island">
        <div class="modal-head">
          <h3>⚙ 配置 AI 模型（BYOK · 仅存浏览器本地）</h3>
          <button type="button" class="dw-btn small" @click="showByokModal = false">关闭</button>
        </div>
        <div class="modal-body">
          <div class="preset-row">
            <span class="preset-label">快捷预设：</span>
            <button
              v-for="p in aiPresets"
              :key="p.id"
              type="button"
              class="dw-btn small"
              @click="applyAiPreset(p)"
            >
              {{ p.name }}
            </button>
          </div>
          <label class="field">
            <span>API Base URL（OpenAI 兼容接口）</span>
            <input v-model="byokDraft.baseUrl" type="text" placeholder="https://api.deepseek.com/v1" />
          </label>
          <label class="field">
            <span>模型名称（Model）</span>
            <input v-model="byokDraft.model" type="text" placeholder="deepseek-chat" />
          </label>
          <label class="field">
            <span>API Key（本地 Ollama 可留空；绝不写入导出 JSON/ZIP）</span>
            <input v-model="byokDraft.apiKey" type="password" placeholder="sk-..." autocomplete="off" />
          </label>
          <label class="checkbox-row">
            <input v-model="byokDraft.enabled" type="checkbox" />
            <span>启用 BYOK AI 模型（与「提示词助手」共用配置）</span>
          </label>
        </div>
        <div class="modal-foot">
          <button type="button" class="dw-btn small" @click="showByokModal = false">取消</button>
          <button type="button" class="dw-btn small primary" @click="saveByokModal">保存并连接</button>
        </div>
      </div>
    </div>

    <!-- 三层编剧 Skill 查看与自定义 .md 槽位弹窗 -->
    <div v-if="showSkillModal" class="dw-modal-backdrop" @click.self="showSkillModal = false">
      <div class="dw-modal wide glass-island">
        <div class="modal-head">
          <h3>📜 三层内置编剧 Skill &amp; 自定义 .md 槽位</h3>
          <button type="button" class="dw-btn small" @click="showSkillModal = false">关闭</button>
        </div>
        <div class="modal-body">
          <div class="skill-stage-bar">
            <span class="preset-label">预览当前激活组合（{{ state.genre_preset }}）：</span>
            <button
              v-for="st in skillStages"
              :key="st"
              type="button"
              class="dw-btn small"
              :class="{ accent: skillPreviewStage === st }"
              @click="skillPreviewStage = st"
            >
              {{ st }}
            </button>
          </div>
          <div class="builtin-skill-list">
            <div v-for="sk in activeBuiltinSkills" :key="sk.id" class="glass-card skill-card">
              <div class="skill-card-head">
                <span class="mono-tag">{{ sk.layer.toUpperCase() }}</span>
                <strong>{{ sk.label }}</strong>
              </div>
              <pre class="skill-pre">{{ sk.content }}</pre>
            </div>
          </div>

          <div class="specialist-skills-section">
            <div class="skill-card-head">
              <strong>🎬 5 大专职电影 Skill 矩阵（按阶段自动精准挂载，零上下文浪费）</strong>
            </div>
            <div class="builtin-skill-list">
              <div v-for="sp in specialistSkills" :key="sp.id" class="glass-card skill-card">
                <div class="skill-card-head">
                  <span class="mono-tag">{{ sp.id }}</span>
                  <strong>{{ sp.label }}</strong>
                </div>
                <pre class="skill-pre">{{ sp.content }}</pre>
              </div>
            </div>
          </div>

          <div class="custom-skill-section">
            <div class="skill-card-head">
              <strong>用户自定义叠加 Skill（.md，仅存浏览器 localStorage）</strong>
              <div class="inline-actions ml-auto">
                <button type="button" class="dw-btn small accent" @click="triggerCustomSkillUpload">
                  上传本地 .md 文件
                </button>
                <input
                  ref="customSkillInput"
                  type="file"
                  accept=".md,.txt,text/markdown"
                  style="display: none"
                  @change="onCustomSkillFileSelected"
                />
                <button type="button" class="dw-btn small danger" @click="onClearCustomSkill">
                  清空
                </button>
              </div>
            </div>
            <textarea
              v-model="customSkillDraft"
              rows="5"
              class="script-area"
              placeholder="在此粘贴或上传自定义编剧规范（如个人文风、品牌禁用词、特殊镜头节奏），将作为高优先级规则追加到所有编剧/分镜 Prompt 尾部..."
            />
          </div>

          <div class="skill-attributions">
            <span>内置方法论致谢（MIT）：</span>
            <span v-for="att in skillAttributions" :key="att.project" class="mono-tag">
              {{ att.project }}
            </span>
          </div>
        </div>
        <div class="modal-foot">
          <button type="button" class="dw-btn small" @click="showSkillModal = false">取消</button>
          <button type="button" class="dw-btn small primary" @click="onSaveCustomSkill">
            保存自定义 Skill
          </button>
        </div>
      </div>
    </div>

    <!-- 多列悬浮选集网格弹窗（根级 fixed + 高 z-index，不被父容器裁切，支持 Esc 与遮罩关闭） -->
    <div v-if="showEpisodeGrid" class="dw-modal-backdrop ep-grid-backdrop" @click.self="closeEpisodeGrid">
      <div class="dw-modal wide glass-island ep-grid-modal">
        <div class="modal-head">
          <h3>🎬 剧集 / 单元总览（共 {{ state.episode_units.length }} 集）</h3>
          <div class="ep-legend">
            <span><i class="unit-dot ready" /> 已拆镜</span>
            <span><i class="unit-dot scripted" /> 已写剧本</span>
            <span><i class="unit-dot empty" /> 待展开</span>
          </div>
          <button type="button" class="dw-btn small ml-auto" @click="closeEpisodeGrid">
            关闭 (Esc)
          </button>
        </div>
        <div v-if="state.episode_units.length >= 6" class="ep-search-row">
          <input
            v-model="episodeSearchQuery"
            type="text"
            class="inline-input ep-search-input"
            placeholder="搜集号或标题...（如 EP08 / 08 / 点火）"
            aria-label="搜索剧集单元"
          />
          <button
            v-if="episodeSearchQuery"
            type="button"
            class="dw-btn small"
            @click="episodeSearchQuery = ''"
          >
            清空
          </button>
        </div>
        <div class="ep-grid-scroll">
          <div v-if="filteredEpisodeUnits.length === 0" class="empty-state-box">
            {{
              state.episode_units.length === 0
                ? "当前暂无剧集单元，点击下方「+ 新增单元」或在左栏共创后点击「同步单元目录」。"
                : `未找到匹配「${episodeSearchQuery}」的剧集单元。`
            }}
          </div>
          <div v-else class="ep-grid-cards">
            <button
              v-for="u in filteredEpisodeUnits"
              :key="u.unit_id"
              type="button"
              class="ep-grid-cell"
              :class="{ active: state.active_unit_id === u.unit_id }"
              @click="selectUnitFromGrid(u.unit_id)"
            >
              <div class="ep-cell-top">
                <span class="unit-dot" :class="getUnitStatus(u.unit_id)" />
                <strong>{{ u.unit_id }}</strong>
                <span class="ep-cell-stat">{{ formatUnitStats(u.unit_id) }}</span>
              </div>
              <div class="ep-cell-title" :title="u.title">{{ u.title }}</div>
            </button>
          </div>
        </div>
        <div class="modal-foot">
          <button
            type="button"
            class="dw-btn small accent"
            @click="onAddEpisodeUnit(); closeEpisodeGrid()"
          >
            + 新增单元
          </button>
          <button type="button" class="dw-btn small" @click="closeEpisodeGrid">关闭</button>
        </div>
      </div>
    </div>

    <!-- 宽屏专注编辑弹窗（支持实时字数统计与 Esc 关闭） -->
    <div v-if="focusModal" class="dw-modal-backdrop" @click.self="closeFocusModal">
      <div class="dw-modal wide glass-island">
        <div class="modal-head">
          <h3>⤢ 专注编辑 · {{ focusModal.title }}</h3>
          <span class="mono-tag">{{ focusModal.value.length }} 字</span>
          <button type="button" class="dw-btn small ml-auto" @click="closeFocusModal">
            完成 (Esc)
          </button>
        </div>
        <div class="modal-body">
          <textarea
            v-model="focusModal.value"
            rows="14"
            class="script-area focus-textarea"
            @input="syncFocusModalValue"
          />
        </div>
      </div>
    </div>
    </template>
  </div>
</template>

<script lang="ts">
import Vue from "vue";

import {
  AI_PRESETS,
  isAIConfigured,
  loadAIConfig,
  saveAIConfig,
} from "../services/nlEngineService";
import DirectorCanvasBoard from "./DirectorCanvasBoard.vue";
import type { CanvasLayoutState } from "./canvasLayout";
import {
  DEFAULT_COMFY_BRIDGE_URL,
  loadSavedParentDir,
  loadSavedProjectRoot,
  pingBridge,
  pollJobUntilDone,
  requestGenerateAsset,
  requestInitProject,
  requestPickDirectory,
  requestSaveProject,
  saveParentDir,
  saveProjectRoot,
} from "./comfyBridge";
import { enforceCharacterTurnaroundPrompt } from "./agentParser";
import {
  auditProjectCinematicQuality,
  autoFixFilmAuditIssues,
  restoreFilmAuditUndo,
  type FilmAuditIssue,
  type FilmAuditReport,
  type FilmAuditUndoSnapshot,
} from "./filmAudit";
import {
  SCRIPT_MARKUP_SNIPPETS,
  applyParsedScriptToState,
  parseUnifiedScript,
  serializeScenesToUnifiedScript,
  type ParsedUnifiedScript,
} from "./scriptMarkup";
import {
  STYLE_SLOT_LIMITS,
  STYLE_SLOT_QUICK_TAGS,
  VISUAL_STYLE_PRESETS,
  applyVisualStyleToPrompt,
  clampStyleSlots,
  composeConciseStyleZh,
  createCharacterDetailAsset,
  createDefaultVisualStyle,
  createVisualStyleFromPreset,
  syncVisualStyleToAssets,
  type VisualStyleConfig,
  type VisualStylePresetId,
  type VisualStyleSlots,
} from "./visualStyle";
import {
  filterEpisodeUnits,
  getAdjacentUnitId,
  getUnitProgressStatus,
  type UnitProgressStatus,
} from "./episodeNav";
import {
  buildScopedManifest,
  exportManifestJson,
  exportProjectZip,
  type ExportScope,
} from "./exporter";
import {
  clearAssetStale,
  markAssetsStale,
  resetDownstreamFromUnifiedScript,
  restorePipelineValveUndo,
  type PipelineResetMode,
  type PipelineValveUndoSnapshot,
} from "./pipelineValve";
import { lintManifest } from "./linter";
import {
  COMMON_RESOLUTION_PRESETS,
  VALID_FRAME_PRESETS,
  addAsset,
  addClip,
  autoBindClipRefAssets,
  clearUnreadyVoiceRefs,
  convertAllClipsToRef2VA,
  enforceClipConstraints,
  getPreflightStats,
  moveClipOrder,
  removeAsset,
  removeClip,
  restorePreflightUndo,
  splitMultiShotLongClips,
  updateAssetType,
  type PreflightStats,
  type PreflightUndoSnapshot,
} from "./preflight";
import {
  applyCommittedRefineToState,
  clearPendingBridgePrompt,
  consumeCommittedRefine,
  consumePendingBridgePrompt,
  getPendingBridgePrompt,
  startAssetWorkshopSession,
  startRefineFromDirector,
  subscribeBridgePrompt,
  subscribeCommittedRefine,
  type BridgePromptPayload,
  type RefineTargetType,
} from "./promptBridge";
import {
  ACCEL_PRESETS,
  ASSET_TIERS,
  ASSET_TYPES,
  CLIP_TRACKS,
  GENRE_PRESETS,
  HARDWARE_TIERS,
  REF2VA_MAX_REFS,
  type AssetType,
  type GenrePreset,
  type HardwareTier,
  type LintResult,
  type ManifestAsset,
  type ManifestExportMode,
} from "./schema";
import {
  BUILTIN_SKILL_ATTRIBUTIONS,
  SKILL_STAGES,
  getActiveBuiltinSkills,
  listSpecialistSkills,
  type BuiltinSkillMeta,
  type SkillStage,
} from "./skills";
import {
  GENRE_LABELS,
  HARDWARE_LABELS,
  TARGET_DURATION_OPTIONS,
  addEpisodeUnit,
  addScene,
  analyzeReferenceImageToPrompt,
  applyHardwareTier,
  batchSyncDirtyZhToEn,
  clearCoCreationMessages,
  expandUnitToFullScript,
  expandVisualStyleWithAI,
  extractProjectAssets,
  generateAllProjectStoryboards,
  generateOutlineFromCoCreation,
  getClipsForUnit,
  getScenesForUnit,
  removeEpisodeUnit,
  rewriteAssetPromptWithAI,
  rewriteSingleScene,
  runAgentForScene,
  sendCoCreationMessage,
  syncCoCreationToEpisodeUnits,
  syncSingleItemEnToZh,
  syncSingleItemZhToEn,
  toggleSceneLock,
  translateVisualStyleZhToEn,
  undoLastAgentRewrite,
  updateSceneScript,
  type DirectorAIConfig,
  type DirectorAgentRole,
  type DirectorClip,
  type DirectorScene,
  type DirectorWorkspaceState,
  type EpisodeUnit,
} from "./state";
import {
  createBlankProject,
  deleteProject,
  duplicateProject,
  importManifestToWorkspaceState,
  listProjects,
  loadCustomSkill,
  loadInitialWorkspaceState,
  loadProjectSnapshot,
  saveCustomSkill,
  saveProjectSnapshot,
  type ProjectSummary,
} from "./storage";

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function readImageFileAsCompressedDataUrl(file: File, maxDim = 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("读取图片文件失败"));
    reader.onload = () => {
      const rawUrl = String(reader.result || "");
      const img = new Image();
      img.onerror = () => resolve(rawUrl);
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export default Vue.extend({
  name: "DirectorWorkspace",
  props: {
    forcedViewMode: {
      type: String as () => "list" | "canvas" | "",
      default: "",
    },
  },
  components: {
    DirectorCanvasBoard,
  },
  data() {
    const initial = loadInitialWorkspaceState();
    const aiConfig = loadAIConfig() as DirectorAIConfig;
    return {
      state: initial as DirectorWorkspaceState,
      projects: listProjects() as ProjectSummary[],
      showProjectHub: true as boolean,
      hubBridgeOnline: false as boolean,
      hubCreating: false as boolean,
      hubPickingDir: false as boolean,
      savingToDisk: false as boolean,
      hubError: "" as string,
      hubForm: {
        title: "" as string,
        project_id: `proj_${new Date().toISOString().slice(5, 10).replace("-", "")}` as string,
        genre_preset: "short_drama" as GenrePreset,
        visual_style_preset: "cinematic_live" as VisualStylePresetId,
        custom_style_text: "" as string,
        parent_dir: loadSavedParentDir() as string,
      },
      viewMode: (this.forcedViewMode === "canvas" ? "canvas" : "list") as "list" | "canvas",
      activeCenterTab: "scenes" as "style" | "scenes" | "assets" | "clips",
      scriptViewMode: "unified" as "unified" | "cards",
      scriptMarkupSnippets: SCRIPT_MARKUP_SNIPPETS,
      visualStylePresets: VISUAL_STYLE_PRESETS,
      styleSlotLimits: STYLE_SLOT_LIMITS,
      styleSlotQuickTags: STYLE_SLOT_QUICK_TAGS,
      specCollapsed: false as boolean,
      allCardsCollapsed: false as boolean,
      showEpisodeGrid: false as boolean,
      episodeSearchQuery: "" as string,
      editingActiveUnit: false as boolean,
      exportScope: (initial.episode_units && initial.episode_units.length > 0 ? "active_unit" : "all") as ExportScope,
      exportMode: "bilingual" as ManifestExportMode,
      quickPolishPills: ["丰富动作细节", "加强冲突反转", "台词更口语", "补情绪留白"] as string[],
      focusModal: null as {
        kind: "scene" | "asset" | "clip";
        id: string;
        title: string;
        value: string;
      } | null,
      targetDurationOptions: TARGET_DURATION_OPTIONS,
      activeSceneId: initial.scenes[0]?.scene_id || "SC01",
      busyAgentKey: "" as string,
      coCreationBusy: false as boolean,
      coCreationInput: "" as string,
      syncFeedback: "" as string,
      exportMessage: "" as string,
      autoSaveLabel: "已自动保存" as string,
      autoSaveTimer: null as number | null,
      suppressAutoSave: false as boolean,
      importErrors: [] as string[],
      pendingImportConflict: null as {
        rawJson: string;
        existingProjectId: string;
        suggestedCopyId: string;
      } | null,
      aiConfig,
      aiPresets: AI_PRESETS,
      showByokModal: false as boolean,
      byokDraft: { ...aiConfig } as DirectorAIConfig,
      customSkill: loadCustomSkill() as string,
      customSkillDraft: loadCustomSkill() as string,
      showSkillModal: false as boolean,
      skillStages: SKILL_STAGES,
      skillPreviewStage: "co_create" as SkillStage,
      skillAttributions: BUILTIN_SKILL_ATTRIBUTIONS,
      specialistSkills: listSpecialistSkills(),
      sceneRewriteNotes: {} as Record<string, string>,
      assetRewriteDirections: {} as Record<string, string>,
      styleActionBusy: "" as string,
      styleRefPreviewUrl: "" as string,
      styleActionStatus: "" as string,
      pendingRefUploadAssetId: "" as string,
      showRawOutput: false as boolean,
      storyboardRunning: false as boolean,
      storyboardAbortRequested: false as boolean,
      storyboardProgressLabel: "" as string,
      expandRunning: false as boolean,
      expandAbortRequested: false as boolean,
      expandProgressLabel: "" as string,
      expandedEnPrompts: {} as Record<string, boolean>,
      zhSyncRunning: false as boolean,
      zhSyncAbortRequested: false as boolean,
      zhSyncTargetType: "" as "" | "asset" | "clip",
      zhSyncProgressLabel: "" as string,
      pendingBridge: getPendingBridgePrompt() as BridgePromptPayload | null,
      bridgeTargetKey: (initial.assets[0]
        ? `asset:${initial.assets[0].asset_id}`
        : initial.clips[0]
          ? `clip:${initial.clips[0].clip_id}`
          : "") as string,
      unsubscribeBridge: null as (() => void) | null,
      unsubscribeCommittedRefine: null as (() => void) | null,
      lastPreflightUndo: null as PreflightUndoSnapshot | null,
      lastAuditUndo: null as FilmAuditUndoSnapshot | null,
      lastValveUndo: null as PipelineValveUndoSnapshot | null,
      showResetValveModal: false as boolean,
      genrePresets: GENRE_PRESETS,
      hardwareTiers: HARDWARE_TIERS,
      assetTypes: ASSET_TYPES,
      assetTiers: ASSET_TIERS,
      clipTracks: CLIP_TRACKS,
      accelPresets: ACCEL_PRESETS,
      resolutionPresets: COMMON_RESOLUTION_PRESETS,
      validFramePresets: VALID_FRAME_PRESETS,
      genreLabels: GENRE_LABELS,
      hardwareLabels: HARDWARE_LABELS,
    };
  },
  mounted(): void {
    this.refreshHubBridgePing();
    this.unsubscribeBridge = subscribeBridgePrompt((payload) => {
      this.pendingBridge = payload;
      if (payload && !this.bridgeTargetKey) {
        this.bridgeTargetKey = this.pickDefaultBridgeTarget();
      }
    });
    const pendingCommit = consumeCommittedRefine();
    if (pendingCommit) {
      this.handleCommittedRefine(pendingCommit);
    }
    this.unsubscribeCommittedRefine = subscribeCommittedRefine((payload) => {
      if (payload) {
        const consumed = consumeCommittedRefine();
        if (consumed) this.handleCommittedRefine(consumed);
      }
    });
    window.addEventListener("keydown", this.onGlobalKeydown);
    window.addEventListener("director-asset-imported", this.onExternalAssetImported as EventListener);
  },
  watch: {
    forcedViewMode(next: "list" | "canvas" | ""): void {
      if (next === "canvas" || next === "list") {
        this.viewMode = next;
        if (next === "canvas") {
          this.showProjectHub = false;
        }
      }
    },
    state: {
      deep: true,
      handler(): void {
        if (this.suppressAutoSave) return;
        this.scheduleAutoSave();
      },
    },
  },
  beforeDestroy(): void {
    if (this.autoSaveTimer !== null) {
      window.clearTimeout(this.autoSaveTimer);
      this.autoSaveTimer = null;
    }
    if (this.unsubscribeBridge) {
      this.unsubscribeBridge();
      this.unsubscribeBridge = null;
    }
    if (this.unsubscribeCommittedRefine) {
      this.unsubscribeCommittedRefine();
      this.unsubscribeCommittedRefine = null;
    }
    window.removeEventListener("keydown", this.onGlobalKeydown);
    window.removeEventListener("director-asset-imported", this.onExternalAssetImported as EventListener);
  },
  computed: {
    byokEnabled(): boolean {
      return isAIConfigured(this.aiConfig);
    },
    activeVisualStyle(): VisualStyleConfig {
      return this.state.visual_style || createDefaultVisualStyle();
    },
    activeStyleSlots(): VisualStyleSlots {
      const style = this.activeVisualStyle;
      if (style.slots) return clampStyleSlots(style.slots);
      return { medium: "", palette: "", lighting: "", texture: "" };
    },
    activeProjectRoot(): string {
      const explicit = (this.state.local_project_root || "").trim();
      if (explicit) return explicit;
      const saved = loadSavedProjectRoot(this.state.project_id);
      if (saved) return saved;
      const parent = loadSavedParentDir();
      if (parent && this.state.project_id) {
        return `${parent.replace(/[\\/]+$/, "")}\\${this.state.project_id}`;
      }
      return "";
    },
    parsedUnifiedScript(): ParsedUnifiedScript {
      return parseUnifiedScript(this.state.unified_script || "", {
        unitId: this.state.active_unit_id,
      });
    },
    activeUnitObj(): EpisodeUnit | null {
      if (!this.state.episode_units || this.state.episode_units.length === 0) return null;
      return (
        this.state.episode_units.find((u) => u.unit_id === this.state.active_unit_id) ||
        this.state.episode_units[0] ||
        null
      );
    },
    prevUnitId(): string | null {
      return getAdjacentUnitId(this.state.episode_units, this.activeUnitObj?.unit_id, -1);
    },
    nextUnitId(): string | null {
      return getAdjacentUnitId(this.state.episode_units, this.activeUnitObj?.unit_id, 1);
    },
    filteredEpisodeUnits(): EpisodeUnit[] {
      return filterEpisodeUnits(this.state.episode_units, this.episodeSearchQuery);
    },
    visibleScenes(): DirectorScene[] {
      if (!this.state.episode_units || this.state.episode_units.length === 0) {
        return this.state.scenes;
      }
      return getScenesForUnit(this.state, this.state.active_unit_id);
    },
    visibleClips(): DirectorClip[] {
      if (!this.state.episode_units || this.state.episode_units.length === 0) {
        return this.state.clips;
      }
      return getClipsForUnit(this.state, this.state.active_unit_id);
    },
    compiledManifest() {
      const scope: ExportScope =
        this.state.episode_units.length > 0 ? this.exportScope : "all";
      return buildScopedManifest(this.state, scope, this.exportMode);
    },
    lintResult(): LintResult {
      return lintManifest(this.compiledManifest);
    },
    filmAuditReport(): FilmAuditReport {
      const scope = this.state.episode_units.length > 0 ? this.exportScope : "all";
      return auditProjectCinematicQuality(this.state, scope);
    },
    visualAssets(): ManifestAsset[] {
      return this.state.assets.filter((a) => a.type !== "voice");
    },
    voiceAssets(): ManifestAsset[] {
      return this.state.assets.filter((a) => a.type === "voice");
    },
    maxVisualRefs(): number {
      return REF2VA_MAX_REFS[this.state.hardware_tier];
    },
    preflightStats(): PreflightStats {
      return getPreflightStats(this.state);
    },
    dirtySceneCount(): number {
      return this.state.scenes.filter((s) => s.needs_update).length;
    },
    dirtyClipCount(): number {
      return this.state.clips.filter((c) => c.needs_update).length;
    },
    multiShotLongClipCount(): number {
      return this.lintResult.warnings.filter((w) => w.code === "MULTI_SHOT_LONG_CLIP").length;
    },
    dirtyAssetZhCount(): number {
      return this.state.assets.filter((a) => Boolean(a.prompt_zh_dirty) && Boolean(a.prompt_zh?.trim())).length;
    },
    dirtyClipZhCount(): number {
      return this.visibleClips.filter((c) => Boolean(c.prompt_zh_dirty) && Boolean(c.prompt_zh?.trim())).length;
    },
    activeBuiltinSkills(): BuiltinSkillMeta[] {
      return getActiveBuiltinSkills(this.state.genre_preset, this.skillPreviewStage);
    },
  },
  methods: {
    onCanvasLayoutUpdate(layout: CanvasLayoutState): void {
      this.$set(this.state, "canvas_layout", layout);
    },
    switchScriptViewMode(mode: "unified" | "cards"): void {
      if (mode === "unified" && !(this.state.unified_script || "").trim() && this.visibleScenes.length > 0) {
        this.$set(this.state, "unified_script", serializeScenesToUnifiedScript(this.visibleScenes));
      }
      this.scriptViewMode = mode;
    },
    onUnifiedScriptInput(event: Event): void {
      this.$set(this.state, "unified_script", (event.target as HTMLTextAreaElement).value);
    },
    insertScriptSnippet(snippet: string): void {
      const el = this.$refs.unifiedScriptEl as HTMLTextAreaElement | undefined;
      const current = this.state.unified_script || "";
      if (el && typeof el.selectionStart === "number") {
        const start = el.selectionStart;
        const end = el.selectionEnd ?? start;
        const next = `${current.slice(0, start)}${snippet}${current.slice(end)}`;
        this.$set(this.state, "unified_script", next);
        this.$nextTick(() => {
          el.focus();
          const pos = start + snippet.length;
          el.setSelectionRange(pos, pos);
        });
      } else {
        this.$set(this.state, "unified_script", `${current}${snippet}`);
      }
    },
    onLoadScenesIntoUnifiedScript(): void {
      this.$set(this.state, "unified_script", serializeScenesToUnifiedScript(this.visibleScenes));
      this.exportMessage = `已将当前 ${this.visibleScenes.length} 个场次汇总到通篇剧本编辑器`;
    },
    onApplyUnifiedScriptToState(): void {
      const res = applyParsedScriptToState(this.state, this.parsedUnifiedScript);
      this.exportMessage = `0-Token 解析完成：同步 ${res.updatedScenes} 场、新增 ${res.addedAssets} 个资产（保留 ${res.preservedLockedScenes} 个已锁定场次）`;
    },
    onJumpToAuditIssue(issue: FilmAuditIssue): void {
      if (issue.targetType === "asset") {
        this.activeCenterTab = "assets";
      } else if (issue.targetType === "clip") {
        this.activeCenterTab = "clips";
      }
    },
    async onAutoFixFilmAudit(): Promise<void> {
      const res = autoFixFilmAuditIssues(this.state, this.exportScope);
      if (res.fixedCount > 0) {
        this.lastAuditUndo = res.undoSnapshot;
        const extra =
          res.createdAssetIds.length > 0
            ? `（已真实派生 ${res.createdAssetIds.length} 张待出图资产：${res.createdAssetIds.join(", ")}，切到无限画布点「⚡ 重绘待更新资产」即可出图）`
            : "";
        const baseMsg = `✓ 审片一键修复完成（评分 ${res.beforeScore} → ${res.afterScore}）：${res.summary.join("、")}${extra}`;
        this.exportMessage = baseMsg;
        if (this.hubBridgeOnline && this.activeProjectRoot) {
          await this.saveProjectDirectToDisk(true);
          this.exportMessage = `${baseMsg} · 已自动同步写盘`;
        }
      } else {
        this.exportMessage = "当前审片门禁已全部通过，无需修复";
      }
    },
    onUndoFilmAuditFix(): void {
      if (restoreFilmAuditUndo(this.state, this.lastAuditUndo)) {
        this.lastAuditUndo = null;
        this.exportMessage = "已撤销上次审片一键修复";
      }
    },
    async onExecuteResetValve(mode: PipelineResetMode): Promise<void> {
      const res = resetDownstreamFromUnifiedScript(this.state, mode);
      this.lastValveUndo = res.undoSnapshot;
      this.showResetValveModal = false;
      const baseMsg =
        mode === "assets_and_clips"
          ? `✓ 已以通篇剧本重置下游：重建 ${res.sceneCount} 场 / ${res.assetCount} 个资产（全部标为待重绘，旧图安全归档），清空 ${res.clearedClipCount} 个旧分镜。`
          : `✓ 已以通篇剧本重置下游分镜：保留 ${res.assetCount} 个现有资产，清空 ${res.clearedClipCount} 个旧分镜，可直接点「拆解本集」按最新摄影 Skill 重拆。`;
      this.exportMessage = baseMsg;
      if (this.hubBridgeOnline && this.activeProjectRoot) {
        await this.saveProjectDirectToDisk(true);
        this.exportMessage = `${baseMsg}（已自动同步写盘）`;
      }
    },
    onUndoResetValve(): void {
      if (restorePipelineValveUndo(this.state, this.lastValveUndo)) {
        this.lastValveUndo = null;
        this.exportMessage = "已撤销上次下游重置，恢复原有资产与分镜";
      }
    },
    async refreshHubBridgePing(): Promise<void> {
      const res = await pingBridge(DEFAULT_COMFY_BRIDGE_URL);
      this.hubBridgeOnline = res.online;
    },
    openProjectHub(): void {
      this.projects = listProjects();
      this.hubError = "";
      this.hubForm.parent_dir = loadSavedParentDir() || this.hubForm.parent_dir;
      this.showProjectHub = true;
      this.refreshHubBridgePing();
    },
    getSavedRootForProject(projectId: string): string {
      return loadSavedProjectRoot(projectId);
    },
    async onPickHubParentDir(): Promise<void> {
      if (!this.hubBridgeOnline || this.hubPickingDir) return;
      this.hubPickingDir = true;
      this.hubError = "";
      try {
        const res = await requestPickDirectory(
          {
            initial_dir: this.hubForm.parent_dir.trim(),
            title: "选择工程存放父目录（将在此目录下新建项目文件夹）",
          },
          DEFAULT_COMFY_BRIDGE_URL,
        );
        if (!res.cancelled && res.selected_dir) {
          this.hubForm.parent_dir = res.selected_dir;
          saveParentDir(res.selected_dir);
        }
      } catch (err) {
        this.hubError = `打开系统文件夹浏览器失败：${err instanceof Error ? err.message : String(err)}`;
      } finally {
        this.hubPickingDir = false;
      }
    },
    onOpenProjectFromHub(projectId: string): void {
      this.persistCurrentStateNow();
      const loaded = loadProjectSnapshot(projectId);
      if (loaded) {
        this.applyLoadedState(loaded, `已打开工程：${loaded.title || loaded.project_id}`);
      }
      this.showProjectHub = false;
    },
    async onCreateProjectFromHub(writeToDisk: boolean): Promise<void> {
      this.hubError = "";
      const cleanId = (this.hubForm.project_id || "").trim().replace(/[^A-Za-z0-9_-]+/g, "_");
      if (!cleanId) {
        this.hubError = "请填写合法的项目 ID（仅限英文、数字、下划线或短横线）";
        return;
      }
      const title = (this.hubForm.title || "").trim() || cleanId;
      const blank = createBlankProject(cleanId);
      blank.title = title;
      blank.genre_preset = this.hubForm.genre_preset;
      const baseStyle = createVisualStyleFromPreset(this.hubForm.visual_style_preset);
      if (this.hubForm.visual_style_preset === "custom" && this.hubForm.custom_style_text.trim()) {
        const customText = this.hubForm.custom_style_text.trim();
        baseStyle.prompt_zh = customText;
        baseStyle.prompt_en = customText;
        baseStyle.name_zh = customText.slice(0, 12);
      }
      blank.visual_style = baseStyle;

      const parentDir = (this.hubForm.parent_dir || "").trim();
      if (parentDir) {
        saveParentDir(parentDir);
        const fallbackRoot = `${parentDir.replace(/[\\/]+$/, "")}\\${cleanId}`;
        blank.local_project_root = fallbackRoot;
        saveProjectRoot(cleanId, fallbackRoot);
      }

      if (writeToDisk && this.hubBridgeOnline && parentDir) {
        this.hubCreating = true;
        try {
          const manifest = buildScopedManifest(blank, "all");
          const res = await requestInitProject(
            {
              parent_dir: parentDir,
              project_id: cleanId,
              manifest: manifest as unknown as Record<string, unknown>,
              script_md: `# ${title}\n`,
            },
            DEFAULT_COMFY_BRIDGE_URL,
          );
          blank.local_project_root = res.project_root;
          saveProjectRoot(cleanId, res.project_root);
        } catch (err) {
          this.hubError = `本地建盘失败：${err instanceof Error ? err.message : String(err)}`;
          this.hubCreating = false;
          return;
        } finally {
          this.hubCreating = false;
        }
      }

      this.suppressAutoSave = true;
      this.state = blank;
      saveProjectSnapshot(blank);
      this.projects = listProjects();
      this.activeSceneId = "SC01";
      this.showProjectHub = false;
      this.$nextTick(() => {
        this.suppressAutoSave = false;
      });
    },
    onUpdateVisualStyle(style: VisualStyleConfig): void {
      this.$set(this.state, "visual_style", style);
    },
    onUpdateProjectRoot(rootPath: string): void {
      const clean = (rootPath || "").trim();
      this.$set(this.state, "local_project_root", clean);
      if (clean) {
        saveProjectRoot(this.state.project_id, clean);
      }
    },
    async onPickActiveProjectRoot(): Promise<string> {
      if (!this.hubBridgeOnline || this.hubPickingDir) return "";
      this.hubPickingDir = true;
      try {
        const res = await requestPickDirectory(
          {
            initial_dir: this.activeProjectRoot || loadSavedParentDir(),
            title: "选择当前项目的本地工程文件夹",
          },
          DEFAULT_COMFY_BRIDGE_URL,
        );
        if (!res.cancelled && res.selected_dir) {
          this.onUpdateProjectRoot(res.selected_dir);
          this.exportMessage = `已绑定工程目录：${res.selected_dir}`;
          return res.selected_dir;
        }
        return "";
      } catch (err) {
        this.exportMessage = `打开文件夹选择框失败：${err instanceof Error ? err.message : String(err)}`;
        return "";
      } finally {
        this.hubPickingDir = false;
      }
    },
    onSelectVisualStylePreset(presetId: VisualStylePresetId): void {
      this.$set(this.state, "visual_style", createVisualStyleFromPreset(presetId));
    },
    onToggleVisualStyleEnabled(event: Event): void {
      const checked = (event.target as HTMLInputElement).checked;
      const curr = this.state.visual_style || createDefaultVisualStyle();
      this.$set(this.state, "visual_style", {
        ...curr,
        enabled: checked,
        ...(checked && curr.preset_id === "none" ? createVisualStyleFromPreset("cinematic_live") : {}),
      });
    },
    onEditVisualStyleField(field: "prompt_zh" | "prompt_en", event: Event): void {
      const value = (event.target as HTMLTextAreaElement).value;
      const curr = this.state.visual_style || createVisualStyleFromPreset("custom");
      const nextNameZh =
        field === "prompt_zh" && curr.preset_id === "custom"
          ? value.trim().slice(0, 12) || "自定义画面风格"
          : curr.name_zh;
      this.$set(this.state, "visual_style", {
        ...curr,
        name_zh: nextNameZh,
        [field]: value,
      });
    },
    onEditStyleSlot(slotKey: keyof VisualStyleSlots, event: Event): void {
      const value = (event.target as HTMLInputElement).value;
      const curr = this.state.visual_style || createVisualStyleFromPreset("custom");
      const nextSlots = clampStyleSlots({
        ...this.activeStyleSlots,
        [slotKey]: value,
      });
      const composedZh = composeConciseStyleZh(nextSlots);
      this.$set(this.state, "visual_style", {
        ...curr,
        enabled: true,
        preset_id: curr.preset_id === "none" ? "custom" : curr.preset_id,
        name_zh: curr.preset_id === "custom" ? nextSlots.medium || "自定义画面风格" : curr.name_zh,
        slots: nextSlots,
        prompt_zh: composedZh,
      });
    },
    toggleStyleSlotTag(slotKey: keyof VisualStyleSlots, tag: string): void {
      const curr = this.state.visual_style || createVisualStyleFromPreset("custom");
      const raw = this.activeStyleSlots[slotKey] || "";
      const parts = raw
        .split(/[+＋、,，]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const nextList = parts.includes(tag) ? parts.filter((p) => p !== tag) : [...parts, tag];
      const nextSlots = clampStyleSlots({
        ...this.activeStyleSlots,
        [slotKey]: nextList.join(" + "),
      });
      const composedZh = composeConciseStyleZh(nextSlots);
      this.$set(this.state, "visual_style", {
        ...curr,
        enabled: true,
        preset_id: curr.preset_id === "none" ? "custom" : curr.preset_id,
        name_zh: curr.preset_id === "custom" ? nextSlots.medium || "自定义画面风格" : curr.name_zh,
        slots: nextSlots,
        prompt_zh: composedZh,
      });
    },
    async onExpandVisualStyle(): Promise<void> {
      const curr = this.activeVisualStyle;
      if (!curr.enabled || this.styleActionBusy) return;
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      if (!isAIConfigured(this.aiConfig)) {
        this.openByokModal();
        return;
      }
      this.$set(this.state, "visual_style", { ...curr });
      this.styleActionBusy = "expand_style";
      this.styleActionStatus = "正在用电影美术总监 AI 扩写画风材质、配色与光影细节...";
      try {
        const res = await expandVisualStyleWithAI(this.state, this.aiConfig);
        if (res.ok) {
          this.$set(this.state, "visual_style", { ...(this.state.visual_style || curr) });
          this.styleActionStatus = "✓ 已扩写中英文画风细节！点击「⚡ 一键同步到全部资产」即可应用到全剧资产。";
          this.exportMessage = "已用 AI 扩写全局画面风格细节";
        } else {
          this.styleActionStatus = `⚠ ${res.error || "画风扩写失败"}`;
        }
      } finally {
        this.styleActionBusy = "";
      }
    },
    async onTranslateStyleZhToEn(): Promise<void> {
      const curr = this.activeVisualStyle;
      if (!curr.prompt_zh.trim() || this.styleActionBusy) return;
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      if (!isAIConfigured(this.aiConfig)) {
        this.openByokModal();
        return;
      }
      this.$set(this.state, "visual_style", { ...curr });
      this.styleActionBusy = "translate_style";
      this.styleActionStatus = "";
      try {
        const res = await translateVisualStyleZhToEn(this.state, this.aiConfig);
        if (res.ok && res.prompt_en) {
          this.$set(this.state, "visual_style", {
            ...curr,
            prompt_en: res.prompt_en,
          });
          this.styleActionStatus = "✓ 已将中文风格编译为英文画风锁词，可点击「⚡ 一键同步到全部资产」生效。";
          this.exportMessage = "已将中文风格编译为英文画风锁词";
        } else {
          this.styleActionStatus = `⚠ ${res.error || "风格翻译失败"}`;
        }
      } finally {
        this.styleActionBusy = "";
      }
    },
    async onSyncStyleToAllAssets(): Promise<void> {
      if (this.styleActionBusy) return;
      let curr = { ...this.activeVisualStyle };
      if (!curr.enabled) {
        this.exportMessage = "请先开启「全局画面风格强锁」";
        return;
      }
      if (curr.preset_id === "custom" && curr.prompt_zh.trim()) {
        curr.name_zh = curr.prompt_zh.trim().slice(0, 12);
      }
      this.$set(this.state, "visual_style", curr);
      this.styleActionBusy = "sync_style";
      this.styleActionStatus = "";
      try {
        // 如果英文画风锁词为空或包含中文，且已连接 BYOK，自动先译为英文锁词再同步
        const needsEnTranslate =
          Boolean(curr.prompt_zh.trim()) &&
          (!curr.prompt_en.trim() || /[\u4e00-\u9fff]/.test(curr.prompt_en));
        if (needsEnTranslate) {
          this.aiConfig = loadAIConfig() as DirectorAIConfig;
          if (isAIConfigured(this.aiConfig)) {
            const tr = await translateVisualStyleZhToEn(this.state, this.aiConfig);
            if (tr.ok && tr.prompt_en) {
              curr = { ...curr, prompt_en: tr.prompt_en };
              this.$set(this.state, "visual_style", curr);
            }
          }
        }
        const updatedCount = syncVisualStyleToAssets(this.state.assets, curr);
        markAssetsStale(
          this.state,
          this.state.assets.filter((a) => a.type !== "voice").map((a) => a.asset_id),
        );
        const msg = `✓ 已将画风「${curr.name_zh}」同步至 ${updatedCount} 个视觉资产（已自动替换旧风格前缀，画布已标为待重绘）`;
        this.styleActionStatus = msg;
        this.exportMessage = msg;
      } finally {
        this.styleActionBusy = "";
      }
    },
    triggerStyleRefImageUpload(): void {
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      if (!isAIConfigured(this.aiConfig)) {
        this.openByokModal();
        return;
      }
      const input = this.$refs.styleRefImageInput as HTMLInputElement | undefined;
      if (input) {
        input.value = "";
        input.click();
      }
    },
    async onStyleRefImageSelected(event: Event): Promise<void> {
      const input = event.target as HTMLInputElement;
      const file = input.files && input.files[0];
      if (!file) return;
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      this.styleActionBusy = "ref_style";
      this.styleActionStatus = "正在用多模态视觉模型解析参考图画风...";
      try {
        const dataUrl = await readImageFileAsCompressedDataUrl(file);
        this.styleRefPreviewUrl = dataUrl;
        const res = await analyzeReferenceImageToPrompt(
          dataUrl,
          "style",
          { projectTitle: this.state.title },
          this.aiConfig,
        );
        if (res.ok && (res.prompt_zh || res.prompt_en)) {
          const nextName = (res.prompt_zh.slice(0, 12) || "参考图画风").trim();
          this.$set(this.state, "visual_style", {
            enabled: true,
            preset_id: "custom",
            name_zh: nextName,
            prompt_zh: res.prompt_zh,
            prompt_en: res.prompt_en,
          });
          this.styleActionStatus = `✓ 已从参考图提取画风「${nextName}」！点击「⚡ 一键同步到全部资产」即可应用到现有资产。`;
          this.exportMessage = `已从参考图反推全局画风：${nextName}`;
        } else {
          this.styleActionStatus = `⚠ ${res.ok ? "参考图画风反推失败" : res.error}`;
        }
      } catch (err) {
        this.styleActionStatus = `⚠ 读取或解析参考图失败：${err instanceof Error ? err.message : String(err)}`;
      } finally {
        this.styleActionBusy = "";
      }
    },
    async onRewriteAsset(assetId: string, mode: "expand" | "reimagine"): Promise<void> {
      if (this.busyAgentKey) return;
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      if (!isAIConfigured(this.aiConfig)) {
        this.openByokModal();
        return;
      }
      this.busyAgentKey = `rewrite_asset:${mode}:${assetId}`;
      this.showRawOutput = false;
      try {
        const direction = (this.assetRewriteDirections[assetId] || "").trim();
        const res = await rewriteAssetPromptWithAI(this.state, assetId, mode, direction, this.aiConfig);
        if (res.ok) {
          markAssetsStale(this.state, [assetId]);
          this.exportMessage =
            mode === "expand"
              ? `✓ 已为资产 ${assetId} 完成 AI 细节扩写（保留全局画风锁）`
              : `✓ 已为资产 ${assetId} 换方向重写提示词（保留全局画风锁）`;
        }
      } finally {
        this.busyAgentKey = "";
      }
    },
    triggerAssetRefImageUpload(assetId: string): void {
      if (this.busyAgentKey) return;
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      if (!isAIConfigured(this.aiConfig)) {
        this.openByokModal();
        return;
      }
      this.pendingRefUploadAssetId = assetId;
      const input = this.$refs.assetRefImageInput as HTMLInputElement | undefined;
      if (input) {
        input.value = "";
        input.click();
      }
    },
    async onAssetRefImageSelected(event: Event): Promise<void> {
      const input = event.target as HTMLInputElement;
      const file = input.files && input.files[0];
      const assetId = this.pendingRefUploadAssetId;
      this.pendingRefUploadAssetId = "";
      if (!file || !assetId) return;
      const asset = this.state.assets.find((a) => a.asset_id === assetId);
      if (!asset) return;
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      this.busyAgentKey = `ref_asset:${assetId}`;
      this.showRawOutput = false;
      try {
        const dataUrl = await readImageFileAsCompressedDataUrl(file);
        const res = await analyzeReferenceImageToPrompt(
          dataUrl,
          "asset",
          {
            projectTitle: this.state.title,
            assetName: asset.name || asset.asset_id,
            assetType: asset.type,
            currentStyle: this.activeVisualStyle.enabled
              ? this.activeVisualStyle.prompt_zh || this.activeVisualStyle.name_zh
              : "",
          },
          this.aiConfig,
        );
        if (res.ok) {
          asset.prompt_zh = res.prompt_zh;
          asset.prompt = applyVisualStyleToPrompt(res.prompt_en, this.state.visual_style, asset.type);
          asset.prompt_zh_dirty = false;
          markAssetsStale(this.state, [assetId]);
          this.exportMessage = `✓ 已从参考图反推资产 ${assetId} 的中英文提示词（并已叠加当前全局画风）`;
        } else {
          this.state.lastAgentError = {
            role: "asset_coordinator",
            scene_id: null,
            message: res.error,
          };
        }
      } catch (err) {
        this.state.lastAgentError = {
          role: "asset_coordinator",
          scene_id: null,
          message: `参考图反推失败：${err instanceof Error ? err.message : String(err)}`,
        };
      } finally {
        this.busyAgentKey = "";
      }
    },
    async onRefreshSingleAssetInTab(asset: ManifestAsset): Promise<void> {
      if (this.busyAgentKey || !this.hubBridgeOnline || !this.activeProjectRoot) return;
      const rawPrompt = (asset.prompt || asset.prompt_zh || "").trim();
      if (!rawPrompt) {
        this.exportMessage = `资产 ${asset.asset_id} 提示词为空，无法出图`;
        return;
      }
      this.busyAgentKey = `gen_asset:${asset.asset_id}`;
      try {
        const turnaroundPrompt = enforceCharacterTurnaroundPrompt(asset.type, asset.asset_id, rawPrompt);
        const promptText = applyVisualStyleToPrompt(turnaroundPrompt, this.state.visual_style, asset.type);
        const isDetailPortrait = asset.type === "character" && /_detail$/i.test(asset.asset_id);
        const width = isDetailPortrait ? 2048 : 2560;
        const height = isDetailPortrait ? 2048 : 1440;
        const submitted = await requestGenerateAsset(
          {
            project_root: this.activeProjectRoot,
            asset_id: asset.asset_id,
            prompt: promptText,
            width,
            height,
            ref_rel_paths: [],
            auto_approve: false,
          },
          DEFAULT_COMFY_BRIDGE_URL,
        );
        this.exportMessage = `已提交 ${asset.name || asset.asset_id} 到本机 ComfyUI 出图，等待完成...`;
        const job = await pollJobUntilDone(submitted.prompt_id, {
          baseUrl: DEFAULT_COMFY_BRIDGE_URL,
        });
        if (job.status === "error") {
          throw new Error(job.error || "ComfyUI 出图失败");
        }
        clearAssetStale(this.state, asset.asset_id);
        this.exportMessage = `✓ 资产 ${asset.name || asset.asset_id} 已单独刷新出图！切到「无限画板」即可对比新旧候选并定版。`;
      } catch (err) {
        this.exportMessage = `单独刷新出图失败：${err instanceof Error ? err.message : String(err)}`;
      } finally {
        this.busyAgentKey = "";
      }
    },
    hasDetailAsset(assetId: string): boolean {
      const detailId = `${assetId.replace(/_detail$/i, "")}_detail`;
      return this.state.assets.some((a) => a.asset_id === detailId);
    },
    onCreateCharacterDetail(charAsset: ManifestAsset): void {
      if (this.hasDetailAsset(charAsset.asset_id)) return;
      const detail = createCharacterDetailAsset(charAsset);
      const idx = this.state.assets.findIndex((a) => a.asset_id === charAsset.asset_id);
      if (idx >= 0) {
        this.state.assets.splice(idx, 0, detail);
      } else {
        this.state.assets.unshift(detail);
      }
    },
    onCanvasEditAsset(_assetId: string): void {
      this.viewMode = "list";
      this.activeCenterTab = "assets";
    },
    onCanvasEditClip(_clipId: string): void {
      this.viewMode = "list";
      this.activeCenterTab = "clips";
    },
    async onSingleEnToZh(itemType: "asset" | "clip", itemId: string): Promise<void> {
      this.zhSyncRunning = true;
      try {
        await syncSingleItemEnToZh(this.state, itemType, itemId, this.aiConfig);
      } finally {
        this.zhSyncRunning = false;
      }
    },
    async saveProjectDirectToDisk(quiet = false): Promise<void> {
      let root = this.activeProjectRoot;
      if (!root) {
        if (quiet) return;
        root = await this.onPickActiveProjectRoot();
        if (!root) {
          this.exportMessage = "已取消选择工程目录";
          return;
        }
      }
      this.savingToDisk = true;
      try {
        const manifest = this.compiledManifest;
        const scriptMd =
          (this.state.unified_script || "").trim() ||
          [
            `# ${this.state.title || this.state.project_id}`,
            "",
            ...(this.state.scenes || []).map((s) => `## ${s.scene_id} · ${s.title}\n\n${s.script}`),
          ].join("\n\n");
        const res = await requestSaveProject(
          {
            project_root: root,
            manifest: manifest as unknown as Record<string, unknown>,
            script_md: scriptMd,
          },
          DEFAULT_COMFY_BRIDGE_URL,
        );
        this.$set(this.state, "local_project_root", res.project_root);
        saveProjectRoot(this.state.project_id, res.project_root);
        if (!quiet) {
          this.exportMessage = `✓ 已直接写入工程目录：${res.project_root}\\project_manifest.json 与 script.md`;
        }
      } catch (err) {
        if (!quiet) {
          this.exportMessage = `写入工程目录失败：${err instanceof Error ? err.message : String(err)}`;
        }
      } finally {
        this.savingToDisk = false;
      }
    },
    formatSavedTime(iso: string): string {
      if (!iso) return "";
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return iso.slice(11, 19);
      return d.toTimeString().slice(0, 8);
    },
    scheduleAutoSave(): void {
      if (this.autoSaveTimer !== null) {
        window.clearTimeout(this.autoSaveTimer);
      }
      this.autoSaveTimer = window.setTimeout(() => {
        this.persistCurrentStateNow();
      }, 400);
    },
    persistCurrentStateNow(): void {
      const snap = saveProjectSnapshot(this.state);
      this.projects = listProjects();
      this.autoSaveLabel = `已自动保存 ${this.formatSavedTime(snap.updatedAt)}`;
    },
    applyLoadedState(nextState: DirectorWorkspaceState, feedback?: string): void {
      this.suppressAutoSave = true;
      this.state = nextState;
      this.activeSceneId = nextState.scenes[0]?.scene_id || "SC01";
      this.syncFeedback = "";
      // Clear project-scoped undo snapshots & transient UI buffers to prevent cross-project overwrites
      this.lastPreflightUndo = null;
      this.lastAuditUndo = null;
      this.lastValveUndo = null;
      this.styleRefPreviewUrl = "";
      this.styleActionStatus = "";
      this.sceneRewriteNotes = {};
      this.assetRewriteDirections = {};
      if (feedback) this.exportMessage = feedback;
      this.$nextTick(() => {
        this.suppressAutoSave = false;
        this.projects = listProjects();
      });
    },
    onSelectProject(event: Event): void {
      const targetId = (event.target as HTMLSelectElement).value;
      if (!targetId || targetId === this.state.project_id) return;
      this.persistCurrentStateNow();
      const loaded = loadProjectSnapshot(targetId);
      if (loaded) {
        this.applyLoadedState(loaded, `已切换至项目：${loaded.title}`);
        this.autoSaveLabel = "已加载本地草稿";
      }
    },
    onCreateBlankProject(): void {
      this.persistCurrentStateNow();
      const stamp = new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 12);
      const blank = createBlankProject(`project_${stamp}`, "未命名项目");
      saveProjectSnapshot(blank);
      this.applyLoadedState(blank, `已新建空白项目：${blank.project_id}`);
      this.autoSaveLabel = `已自动保存 ${this.formatSavedTime(new Date().toISOString())}`;
    },
    onDuplicateProject(): void {
      this.persistCurrentStateNow();
      const copy = duplicateProject(this.state);
      this.applyLoadedState(copy, `已复制项目副本：${copy.project_id}`);
      this.autoSaveLabel = `已自动保存 ${this.formatSavedTime(new Date().toISOString())}`;
    },
    onDeleteProject(): void {
      const targetId = this.state.project_id;
      const targetTitle = this.state.title || targetId;
      const confirmed = window.confirm(
        `确定要删除本地草稿「${targetTitle} (${targetId})」吗？\n若为最后 1 个草稿，将自动重置为干净空白项目。`,
      );
      if (!confirmed) return;
      const res = deleteProject(targetId);
      this.applyLoadedState(
        res.activeState,
        res.fallbackUsed
          ? "已触发最后项目保护，自动重置为干净空白项目"
          : `已删除项目 ${targetId}，已切换至 ${res.activeState.title}`,
      );
      this.autoSaveLabel = `已自动保存 ${this.formatSavedTime(new Date().toISOString())}`;
    },
    triggerImportFile(): void {
      const input = this.$refs.importInput as HTMLInputElement | undefined;
      if (input) {
        input.value = "";
        input.click();
      }
    },
    async onImportFileSelected(event: Event): Promise<void> {
      const input = event.target as HTMLInputElement;
      const file = input.files && input.files[0];
      if (!file) return;
      this.importErrors = [];
      this.pendingImportConflict = null;
      const rawText = await file.text();
      const res = importManifestToWorkspaceState(rawText, {
        existingIds: this.projects.map((p) => p.project_id),
        conflictStrategy: "check",
      });
      if (res.ok) {
        saveProjectSnapshot(res.state);
        this.applyLoadedState(res.state, `已成功导入 ${res.resolvedProjectId}`);
        this.showProjectHub = false;
        this.hubError = "";
        this.autoSaveLabel = `已自动保存 ${this.formatSavedTime(new Date().toISOString())}`;
      } else if (res.conflict) {
        this.pendingImportConflict = {
          rawJson: rawText,
          existingProjectId: res.existingProjectId,
          suggestedCopyId: res.suggestedCopyId,
        };
        this.showProjectHub = false;
      } else {
        this.importErrors = res.errors;
        if (this.showProjectHub) {
          this.hubError = `导入失败：${res.errors.join("；")}`;
        }
      }
    },
    resolveImportConflict(strategy: "overwrite" | "copy"): void {
      if (!this.pendingImportConflict) return;
      const { rawJson } = this.pendingImportConflict;
      this.pendingImportConflict = null;
      const res = importManifestToWorkspaceState(rawJson, {
        existingIds: this.projects.map((p) => p.project_id),
        conflictStrategy: strategy,
      });
      if (res.ok) {
        saveProjectSnapshot(res.state);
        this.applyLoadedState(
          res.state,
          strategy === "copy"
            ? `已作为副本导入：${res.resolvedProjectId}`
            : `已覆盖导入项目：${res.resolvedProjectId}`,
        );
        this.autoSaveLabel = `已自动保存 ${this.formatSavedTime(new Date().toISOString())}`;
      } else {
        this.importErrors = res.errors;
      }
    },
    clearCurrentProject(): void {
      const confirmed = window.confirm(
        `确定要清空当前项目「${this.state.title || this.state.project_id}」的所有场次、资产、分镜与共创记录吗？`,
      );
      if (!confirmed) return;
      const blank = createBlankProject(this.state.project_id || "my_project", "未命名项目");
      saveProjectSnapshot(blank);
      this.applyLoadedState(blank, "已清空当前项目，恢复为干净空白状态");
      this.autoSaveLabel = `已自动保存 ${this.formatSavedTime(new Date().toISOString())}`;
    },
    onHardwareTierChange(event: Event): void {
      const val = (event.target as HTMLSelectElement).value as HardwareTier;
      applyHardwareTier(this.state, val);
    },
    onGlobalKeydown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        if (this.showEpisodeGrid) {
          this.closeEpisodeGrid();
        } else if (this.focusModal) {
          this.closeFocusModal();
        }
      }
    },
    onExternalAssetImported(event: Event): void {
      const detail = (event as CustomEvent)?.detail;
      if (!detail || detail.projectId !== this.state.project_id) return;
      const fresh = loadProjectSnapshot(this.state.project_id);
      if (!fresh) return;
      this.suppressAutoSave = true;
      this.state.assets = fresh.assets;
      this.state.stale_asset_ids = fresh.stale_asset_ids;
      this.$nextTick(() => {
        this.suppressAutoSave = false;
      });
      this.showNotice(`🔒 已锁定同步来自概念工作台的定版资产 (${detail.assetId})`);
    },
    openAssetInWorkshop(asset: ManifestAsset, targetTab: "assistant" | "concept"): void {
      const root =
        loadSavedProjectRoot(this.state.project_id) ||
        (this.state as any).local_project_root ||
        "";
      startAssetWorkshopSession(
        {
          projectId: this.state.project_id,
          projectTitle: this.state.title || this.state.project_id,
          projectRoot: root,
          assetId: asset.asset_id,
          assetName: asset.name || asset.asset_id,
          assetType: asset.type,
          promptZh: asset.prompt_zh || "",
          promptEn: asset.prompt || "",
        },
        targetTab,
      );
    },
    getUnitStatus(unitId: string): UnitProgressStatus {
      const scCount = getScenesForUnit(this.state, unitId).length;
      const clCount = getClipsForUnit(this.state, unitId).length;
      return getUnitProgressStatus(scCount, clCount);
    },
    onStepUnit(delta: -1 | 1): void {
      const nextId = getAdjacentUnitId(this.state.episode_units, this.activeUnitObj?.unit_id, delta);
      if (nextId) {
        this.state.active_unit_id = nextId;
        this.editingActiveUnit = false;
      }
    },
    openEpisodeGrid(): void {
      this.episodeSearchQuery = "";
      this.showEpisodeGrid = true;
    },
    closeEpisodeGrid(): void {
      this.showEpisodeGrid = false;
    },
    selectUnitFromGrid(unitId: string): void {
      this.state.active_unit_id = unitId;
      this.editingActiveUnit = false;
      this.showEpisodeGrid = false;
    },
    autoResizeTextarea(event: Event): void {
      const el = event.target as HTMLTextAreaElement | null;
      if (!el) return;
      el.style.height = "auto";
      el.style.height = `${Math.min(460, Math.max(84, el.scrollHeight + 2))}px`;
    },
    onScriptInputWithResize(sceneId: string, event: Event): void {
      this.onScriptInput(sceneId, event);
      this.autoResizeTextarea(event);
    },
    openFocusModal(
      kind: "scene" | "asset" | "clip",
      id: string,
      title: string,
      value: string,
    ): void {
      this.focusModal = { kind, id, title, value: value || "" };
    },
    syncFocusModalValue(): void {
      if (!this.focusModal) return;
      const { kind, id, value } = this.focusModal;
      if (kind === "scene") {
        updateSceneScript(this.state, id, value);
      } else if (kind === "asset") {
        const target = this.state.assets.find((a) => a.asset_id === id);
        if (target) target.prompt = value;
      } else if (kind === "clip") {
        const target = this.state.clips.find((c) => c.clip_id === id);
        if (target) target.prompt = value;
      }
    },
    closeFocusModal(): void {
      this.syncFocusModalValue();
      this.focusModal = null;
    },
    applyQuickPolishPill(sceneId: string, pill: string): void {
      const prev = (this.sceneRewriteNotes[sceneId] || "").trim();
      const next = prev ? `${prev}；${pill}` : pill;
      this.$set(this.sceneRewriteNotes, sceneId, next);
    },
    formatUnitStats(unitId: string): string {
      const scCount = getScenesForUnit(this.state, unitId).length;
      const clCount = getClipsForUnit(this.state, unitId).length;
      if (scCount === 0 && clCount === 0) return "待展开";
      return `${scCount}场/${clCount}镜`;
    },
    onAddEpisodeUnit(): void {
      const created = addEpisodeUnit(this.state);
      this.state.active_unit_id = created.unit_id;
      this.exportMessage = `已新增剧集单元 ${created.unit_id}`;
    },
    onConfirmRemoveUnit(unitId: string): void {
      const confirmed = window.confirm(`确定要删除剧集单元「${unitId}」吗？`);
      if (!confirmed) return;
      removeEpisodeUnit(this.state, unitId);
      this.editingActiveUnit = false;
    },
    onStartRefine(
      targetType: RefineTargetType,
      targetId: string,
      label: string,
      promptText: string,
    ): void {
      this.persistCurrentStateNow();
      startRefineFromDirector({ targetType, targetId, label, promptText });
    },
    handleCommittedRefine(payload: {
      targetType: RefineTargetType;
      targetId: string;
      label: string;
      refinedPrompt: string;
      timestamp: string;
    }): void {
      if (applyCommittedRefineToState(this.state, payload)) {
        this.activeCenterTab = payload.targetType === "asset" ? "assets" : "clips";
        this.exportMessage = `✓ 已从提示词助手回填：${payload.label}`;
      }
    },
    onAddScene(): void {
      const created = addScene(this.state);
      this.activeSceneId = created.scene_id;
    },
    onToggleLock(sceneId: string): void {
      toggleSceneLock(this.state, sceneId);
    },
    onScriptInput(sceneId: string, event: Event): void {
      const value = (event.target as HTMLTextAreaElement).value;
      updateSceneScript(this.state, sceneId, value);
    },
    pickDefaultBridgeTarget(): string {
      if (this.state.assets[0]) return `asset:${this.state.assets[0].asset_id}`;
      if (this.state.clips[0]) return `clip:${this.state.clips[0].clip_id}`;
      return "";
    },
    applyBridgePrompt(): void {
      const payload = consumePendingBridgePrompt();
      if (!payload || !this.bridgeTargetKey) return;
      const [kind, id] = this.bridgeTargetKey.split(":");
      if (kind === "asset") {
        const target = this.state.assets.find((a) => a.asset_id === id);
        if (target) {
          target.prompt = payload.prompt;
          this.activeCenterTab = "assets";
          this.exportMessage = `已将提示词填入资产 ${target.name || target.asset_id}`;
        }
      } else if (kind === "clip") {
        const target = this.state.clips.find((c) => c.clip_id === id);
        if (target) {
          target.prompt = payload.prompt;
          this.activeCenterTab = "clips";
          this.exportMessage = `已将提示词填入镜头 ${target.clip_id}`;
        }
      }
      this.pendingBridge = null;
    },
    dismissBridgePrompt(): void {
      clearPendingBridgePrompt();
      this.pendingBridge = null;
    },
    onAddAsset(): void {
      const created = addAsset(this.state);
      this.exportMessage = `已新增资产 ${created.asset_id}`;
    },
    onAssetTypeChange(asset: ManifestAsset, event: Event): void {
      const nextType = (event.target as HTMLSelectElement).value as AssetType;
      updateAssetType(asset, nextType);
    },
    onRemoveAsset(assetId: string): void {
      if (removeAsset(this.state, assetId)) {
        this.exportMessage = `已删除资产 ${assetId} 并自动清理悬空引用`;
      }
    },
    onAddClip(): void {
      const created = addClip(this.state, this.activeSceneId);
      this.exportMessage = `已新增镜头 ${created.clip_id}`;
    },
    onRemoveClip(clipId: string): void {
      if (removeClip(this.state, clipId)) {
        this.exportMessage = `已删除镜头 ${clipId}`;
      }
    },
    onMoveClip(clipId: string, direction: "up" | "down"): void {
      moveClipOrder(this.state, clipId, direction);
    },
    onClipConstraintChange(clip: DirectorClip): void {
      enforceClipConstraints(clip, this.state.hardware_tier);
    },
    onResolutionPresetChange(clip: DirectorClip, event: Event): void {
      const raw = (event.target as HTMLSelectElement).value;
      const [w, h] = raw.split("x").map((n) => Number(n));
      if (Number.isFinite(w) && Number.isFinite(h)) {
        clip.width = w;
        clip.height = h;
        enforceClipConstraints(clip, this.state.hardware_tier);
      }
    },
    toggleClipRefAsset(clip: DirectorClip, assetId: string): void {
      const current = Array.isArray(clip.ref_asset_ids) ? [...clip.ref_asset_ids] : [];
      if (current.includes(assetId)) {
        clip.ref_asset_ids = current.filter((id) => id !== assetId);
      } else if (current.length < this.maxVisualRefs) {
        clip.ref_asset_ids = [...current, assetId];
      }
    },
    onVoiceRefChange(clip: DirectorClip, event: Event): void {
      const val = (event.target as HTMLSelectElement).value;
      clip.voice_ref_asset_id = val ? val : null;
    },
    onAutoBindClipRefs(): void {
      const res = autoBindClipRefAssets(this.state);
      if (res.boundCount > 0) {
        this.lastPreflightUndo = res.undoSnapshot;
        this.exportMessage = `✓ 已自动为 ${res.boundCount} 个 Ref2VA 镜头匹配并挂载视觉参考图`;
      } else {
        this.exportMessage = "全部 Ref2VA 镜头均已挂载有效视觉参考图，无需补挂";
      }
    },
    async onSplitMultiShotLongClips(): Promise<void> {
      const res = splitMultiShotLongClips(this.state);
      if (res.splitCount > 0) {
        this.lastPreflightUndo = res.undoSnapshot;
        const baseMsg = `✓ 已将 ${res.splitCount} 个多镜长镜头拆分为独立单镜（新增 ${res.addedClipCount} 镜，Linter 预警已清零）`;
        this.exportMessage = baseMsg;
        if (this.hubBridgeOnline && this.activeProjectRoot) {
          await this.saveProjectDirectToDisk(true);
          this.exportMessage = `${baseMsg} · 已自动同步写盘`;
        }
      }
    },
    onConvertAllToRef2VA(): void {
      const res = convertAllClipsToRef2VA(this.state);
      if (res.convertedCount > 0) {
        this.lastPreflightUndo = res.undoSnapshot;
        this.exportMessage = `已将 ${res.convertedCount} 个 FL2VA 镜头一键转为 Ref2VA`;
      }
    },
    onClearVoiceRefs(): void {
      const res = clearUnreadyVoiceRefs(this.state);
      if (res.clearedCount > 0) {
        this.lastPreflightUndo = res.undoSnapshot;
        this.exportMessage = `已一键清空 ${res.clearedCount} 个镜头的音频引用`;
      }
    },
    onUndoPreflight(): void {
      if (restorePreflightUndo(this.state, this.lastPreflightUndo)) {
        const label = this.lastPreflightUndo?.actionLabel || "预检修改";
        this.lastPreflightUndo = null;
        this.exportMessage = `已撤销「${label}」`;
      }
    },
    openByokModal(): void {
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      this.byokDraft = {
        enabled: true,
        baseUrl: this.aiConfig.baseUrl || "https://api.deepseek.com/v1",
        apiKey: this.aiConfig.apiKey || "",
        model: this.aiConfig.model || "deepseek-chat",
      };
      this.showByokModal = true;
    },
    applyAiPreset(preset: { baseUrl: string; model: string }): void {
      this.byokDraft.baseUrl = preset.baseUrl;
      this.byokDraft.model = preset.model;
      this.byokDraft.enabled = true;
    },
    saveByokModal(): void {
      const nextCfg: DirectorAIConfig = {
        enabled: Boolean(this.byokDraft.enabled),
        baseUrl: (this.byokDraft.baseUrl || "").trim(),
        apiKey: (this.byokDraft.apiKey || "").trim(),
        model: (this.byokDraft.model || "").trim(),
      };
      saveAIConfig(nextCfg);
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      this.showByokModal = false;
      this.exportMessage = isAIConfigured(this.aiConfig)
        ? `已连接 AI 模型：${this.aiConfig.model}`
        : "已保存配置（尚未启用或缺少 API Key）";
    },
    openSkillModal(): void {
      this.customSkillDraft = this.customSkill;
      this.showSkillModal = true;
    },
    triggerCustomSkillUpload(): void {
      const input = this.$refs.customSkillInput as HTMLInputElement | undefined;
      if (input) {
        input.value = "";
        input.click();
      }
    },
    async onCustomSkillFileSelected(event: Event): Promise<void> {
      const input = event.target as HTMLInputElement;
      const file = input.files && input.files[0];
      if (!file) return;
      this.customSkillDraft = await file.text();
    },
    onSaveCustomSkill(): void {
      saveCustomSkill(this.customSkillDraft);
      this.customSkill = loadCustomSkill();
      this.showSkillModal = false;
      this.exportMessage = this.customSkill
        ? "已保存自定义编剧 Skill（仅存浏览器本地）"
        : "已清空自定义编剧 Skill";
    },
    onClearCustomSkill(): void {
      this.customSkillDraft = "";
      saveCustomSkill("");
      this.customSkill = "";
      this.exportMessage = "已清空自定义编剧 Skill";
    },
    async copyRawOutput(): Promise<void> {
      const raw = this.state.lastAgentError?.rawText;
      if (!raw) return;
      try {
        await navigator.clipboard.writeText(raw);
        this.exportMessage = "已复制模型原始输出到剪贴板";
      } catch {
        this.showRawOutput = true;
      }
    },
    async onExtractAssets(scope: "active_unit" | "all"): Promise<void> {
      if (this.busyAgentKey || this.state.scenes.length === 0) return;
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      if (!isAIConfigured(this.aiConfig)) {
        this.openByokModal();
        return;
      }
      this.busyAgentKey = `extract_assets:${scope}`;
      this.activeCenterTab = "assets";
      this.showRawOutput = false;
      try {
        const res = await extractProjectAssets(this.state, this.aiConfig, {
          scope,
          customSkill: this.customSkill,
        });
        if (res.addedCount > 0 || res.skippedExistingCount > 0) {
          const scopeLabel = scope === "active_unit" ? `本集(${this.state.active_unit_id || "EP01"})` : "全剧";
          this.exportMessage = `${scopeLabel}资产提取完成：新增 ${res.addedCount} 个（角色 ${res.countsByType.character} / 场景 ${res.countsByType.scene} / 道具 ${res.countsByType.prop}），保留已有 ${res.skippedExistingCount} 个`;
        }
      } finally {
        this.busyAgentKey = "";
      }
    },
    async onGenerateStoryboards(
      scope: "active_unit" | "all",
      mode: "missing_or_dirty" | "all",
    ): Promise<void> {
      if (this.busyAgentKey || this.state.scenes.length === 0) return;
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      if (!isAIConfigured(this.aiConfig)) {
        this.openByokModal();
        return;
      }
      this.busyAgentKey = "batch_storyboard";
      this.storyboardRunning = true;
      this.storyboardAbortRequested = false;
      this.storyboardProgressLabel = "准备拆解...";
      this.activeCenterTab = "clips";
      this.showRawOutput = false;
      try {
        const res = await generateAllProjectStoryboards(this.state, this.aiConfig, {
          scope,
          customSkill: this.customSkill,
          mode,
          shouldAbort: () => this.storyboardAbortRequested,
          onProgress: ({ current, total, sceneId }) => {
            this.storyboardProgressLabel = `拆解中 ${current}/${total} (${sceneId})...`;
          },
        });
        const scopeLabel = scope === "active_unit" ? `本集(${this.state.active_unit_id || "EP01"})` : "全剧";
        if (res.aborted) {
          this.exportMessage = `已停止${scopeLabel}拆镜，已保留完成的 ${res.processedScenes.length} 场（共 ${res.totalClipsGenerated} 条镜头）`;
        } else if (res.processedScenes.length === 0 && res.skippedScenes.length > 0) {
          this.exportMessage = `${scopeLabel}全部 ${res.skippedScenes.length} 场已有分镜且无脏标记`;
        } else {
          this.exportMessage = `${scopeLabel}拆镜完成：处理 ${res.processedScenes.length} 场、跳过 ${res.skippedScenes.length} 场，共生成 ${res.totalClipsGenerated} 条镜头`;
        }
      } finally {
        this.busyAgentKey = "";
        this.storyboardRunning = false;
        this.storyboardAbortRequested = false;
        this.storyboardProgressLabel = "";
      }
    },
    onStopBatchStoryboard(): void {
      this.storyboardAbortRequested = true;
      this.storyboardProgressLabel = "正在停止...";
    },
    async onRewriteScene(sceneId: string): Promise<void> {
      const note = (this.sceneRewriteNotes[sceneId] || "").trim();
      if (!note || this.busyAgentKey) return;
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      if (!isAIConfigured(this.aiConfig)) {
        this.openByokModal();
        return;
      }
      this.busyAgentKey = `rewrite:${sceneId}`;
      this.showRawOutput = false;
      try {
        const ok = await rewriteSingleScene(
          this.state,
          sceneId,
          note,
          this.aiConfig,
          this.customSkill,
        );
        if (ok) {
          this.$set(this.sceneRewriteNotes, sceneId, "");
          this.exportMessage = `已定向改写 ${sceneId}（可点击顶部撤销恢复）`;
        }
      } finally {
        this.busyAgentKey = "";
      }
    },
    async onSendCoCreation(): Promise<void> {
      const text = this.coCreationInput.trim();
      if (!text || this.coCreationBusy) return;
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      if (!isAIConfigured(this.aiConfig)) {
        this.openByokModal();
        return;
      }
      this.coCreationInput = "";
      this.coCreationBusy = true;
      this.showRawOutput = false;
      try {
        await sendCoCreationMessage(this.state, text, this.aiConfig, this.customSkill);
      } finally {
        this.coCreationBusy = false;
      }
    },
    onClearChat(): void {
      clearCoCreationMessages(this.state);
      this.syncFeedback = "";
    },
    async onSyncEpisodeUnits(): Promise<void> {
      if (this.coCreationBusy || this.expandRunning) return;
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      if (!isAIConfigured(this.aiConfig)) {
        this.openByokModal();
        return;
      }
      this.coCreationBusy = true;
      this.showRawOutput = false;
      try {
        const res = await syncCoCreationToEpisodeUnits(this.state, this.aiConfig, {
          customSkill: this.customSkill,
        });
        if (res.unitCount > 0) {
          this.exportScope = "active_unit";
          this.syncFeedback = `已同步 ${res.unitCount} 个单元（当前 ${res.activeUnitId || "EP01"}）`;
          this.exportMessage = `已冻结唯一真相设定并同步 ${res.unitCount} 个剧集单元`;
        }
      } finally {
        this.coCreationBusy = false;
      }
    },
    async onExpandUnitScript(unitId: string | null): Promise<void> {
      if (this.coCreationBusy || this.expandRunning) return;
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      if (!isAIConfigured(this.aiConfig)) {
        this.openByokModal();
        return;
      }
      this.coCreationBusy = true;
      this.expandRunning = true;
      this.expandAbortRequested = false;
      this.expandProgressLabel = "正在定本集骨架...";
      this.activeCenterTab = "scenes";
      this.showRawOutput = false;
      try {
        const res = await expandUnitToFullScript(this.state, unitId, this.aiConfig, {
          customSkill: this.customSkill,
          shouldAbort: () => this.expandAbortRequested,
          onProgress: (ev) => {
            if (ev.phase === "outline") {
              this.expandProgressLabel = `正在定 ${ev.sceneId} 骨架...`;
            } else {
              this.expandProgressLabel = `正在逐场扩写 ${ev.current}/${ev.total} (${ev.sceneId})...`;
            }
          },
        });
        if (res.aborted) {
          this.syncFeedback = `${res.unitId} 已停止，保留 ${res.expandedSceneIds.length} 场`;
          this.exportMessage = `已中止扩写，保留已完成的 ${res.expandedSceneIds.length} 场完整剧本`;
        } else if (res.expandedSceneIds.length > 0) {
          this.syncFeedback = `${res.unitId} 已展开 ${res.expandedSceneIds.length} 场完整剧本`;
          this.exportMessage = `${res.unitId} 剧本展开完成：共 ${res.expandedSceneIds.length} 场（支持顶部一键撤销）`;
        }
      } finally {
        this.coCreationBusy = false;
        this.expandRunning = false;
        this.expandAbortRequested = false;
        this.expandProgressLabel = "";
      }
    },
    onStopExpandScript(): void {
      this.expandAbortRequested = true;
      this.expandProgressLabel = "正在停止...";
    },
    async onGenerateOutline(): Promise<void> {
      if (this.coCreationBusy) return;
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      if (!isAIConfigured(this.aiConfig)) {
        this.openByokModal();
        return;
      }
      this.coCreationBusy = true;
      this.showRawOutput = false;
      try {
        const res = await generateOutlineFromCoCreation(
          this.state,
          this.aiConfig,
          this.customSkill,
        );
        const parts: string[] = [];
        if (res.addedSceneIds.length > 0) parts.push(`新增 ${res.addedSceneIds.join(", ")}`);
        if (res.updatedSceneIds.length > 0) parts.push(`更新 ${res.updatedSceneIds.join(", ")}`);
        if (res.skippedLockedSceneIds.length > 0) {
          parts.push(`跳过锁定 ${res.skippedLockedSceneIds.join(", ")}`);
        }
        this.syncFeedback = parts.length > 0 ? parts.join(" · ") : "已同步至 Living Spec";
      } finally {
        this.coCreationBusy = false;
      }
    },
    async triggerAgent(role: DirectorAgentRole, sceneId: string): Promise<void> {
      this.busyAgentKey = `${role}:${sceneId}`;
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      this.showRawOutput = false;
      try {
        await runAgentForScene(this.state, role, sceneId, this.aiConfig, this.customSkill);
      } finally {
        this.busyAgentKey = "";
      }
    },
    async retryLastAgent(): Promise<void> {
      const err = this.state.lastAgentError;
      if (!err) return;
      if (err.role === "co_creation") {
        await this.onGenerateOutline();
      } else {
        await this.triggerAgent(err.role, err.scene_id || this.activeSceneId);
      }
    },
    onUndoAgent(): void {
      if (undoLastAgentRewrite(this.state)) {
        this.exportMessage = "已撤销上次 Agent 改写";
      }
    },
    isEnPromptExpanded(key: string, defaultOpen: boolean): boolean {
      if (Object.prototype.hasOwnProperty.call(this.expandedEnPrompts, key)) {
        return Boolean(this.expandedEnPrompts[key]);
      }
      return defaultOpen;
    },
    toggleEnPrompt(key: string, defaultOpen: boolean): void {
      const next = !this.isEnPromptExpanded(key, defaultOpen);
      this.$set(this.expandedEnPrompts, key, next);
    },
    onAssetPromptZhInput(asset: ManifestAsset, event: Event): void {
      const val = (event.target as HTMLTextAreaElement).value;
      this.$set(asset, "prompt_zh", val);
      this.$set(asset, "prompt_zh_dirty", true);
      this.autoResizeTextarea(event);
    },
    onClipPromptZhInput(clip: DirectorClip, event: Event): void {
      const val = (event.target as HTMLTextAreaElement).value;
      this.$set(clip, "prompt_zh", val);
      this.$set(clip, "prompt_zh_dirty", true);
      this.autoResizeTextarea(event);
    },
    async onSyncSingleZhToEn(itemType: "asset" | "clip", itemId: string): Promise<void> {
      if (this.busyAgentKey || this.zhSyncRunning) return;
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      if (!isAIConfigured(this.aiConfig)) {
        this.openByokModal();
        return;
      }
      this.busyAgentKey = `sync_zh:${itemType}:${itemId}`;
      this.showRawOutput = false;
      try {
        const res = await syncSingleItemZhToEn(
          this.state,
          itemType,
          itemId,
          this.aiConfig,
          { customSkill: this.customSkill },
        );
        if (res.ok) {
          this.exportMessage = `已同步编译 ${itemId} 为流畅英文自然段`;
        }
      } finally {
        this.busyAgentKey = "";
      }
    },
    async onBatchSyncZhToEn(itemType: "asset" | "clip"): Promise<void> {
      if (this.busyAgentKey || this.zhSyncRunning) return;
      this.aiConfig = loadAIConfig() as DirectorAIConfig;
      if (!isAIConfigured(this.aiConfig)) {
        this.openByokModal();
        return;
      }
      this.zhSyncRunning = true;
      this.zhSyncAbortRequested = false;
      this.zhSyncTargetType = itemType;
      this.zhSyncProgressLabel = "同步中...";
      this.showRawOutput = false;
      try {
        const res = await batchSyncDirtyZhToEn(this.state, this.aiConfig, {
          itemType,
          scope: itemType === "clip" && this.state.episode_units.length > 0 ? "active_unit" : "all",
          customSkill: this.customSkill,
          shouldAbort: () => this.zhSyncAbortRequested,
          onProgress: (ev) => {
            this.zhSyncProgressLabel = `同步中 ${ev.current}/${ev.total}`;
          },
        });
        this.exportMessage = res.aborted
          ? `已停止批量同步，已完成 ${res.syncedCount} 条`
          : `批量中文转英文完成：成功 ${res.syncedCount} 条${res.failedIds.length > 0 ? `，失败 ${res.failedIds.length} 条` : ""}`;
      } finally {
        this.zhSyncRunning = false;
        this.zhSyncAbortRequested = false;
        this.zhSyncTargetType = "";
        this.zhSyncProgressLabel = "";
      }
    },
    onStopBatchZhSync(): void {
      this.zhSyncAbortRequested = true;
      this.zhSyncProgressLabel = "正在停止...";
    },
    downloadJson(): void {
      const jsonText = exportManifestJson(this.compiledManifest);
      const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
      triggerBrowserDownload(blob, "project_manifest.json");
      this.exportMessage = "已导出 project_manifest.json";
    },
    downloadZip(): void {
      const zipBytes = exportProjectZip(this.compiledManifest);
      const copy = new Uint8Array(zipBytes.byteLength);
      copy.set(zipBytes);
      const blob = new Blob([copy.buffer], { type: "application/zip" });
      triggerBrowserDownload(blob, `${this.state.project_id || "director_project"}_bundle.zip`);
      this.exportMessage = "已导出可读 ZIP（JSON + MD + CSV）";
    },
  },
});
</script>

<style lang="scss" scoped>
.DirectorWorkspace {
  flex: 1;
  min-height: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow: hidden;
  color: var(--pa-text-2);
}

.glass-island {
  background: var(--pa-glass-island);
  backdrop-filter: blur(26px) saturate(180%);
  -webkit-backdrop-filter: blur(26px) saturate(180%);
  border: 1px solid var(--pa-border);
  border-radius: 16px;
  box-shadow: inset 0 1px 0 0 var(--pa-inset-highlight), var(--pa-shadow-island);
}

.glass-card {
  background: var(--pa-glass-card);
  border: 1px solid var(--pa-border-subtle);
  border-radius: 12px;
  padding: 10px 12px;
  transition: border-color 0.2s ease;

  &.dirty {
    border-color: rgba(244, 63, 94, 0.72);
    box-shadow: 0 0 0 1px rgba(244, 63, 94, 0.25);
  }
}

/* 顶部合一工具栏 */
.dw-topbar {
  flex: none;
  padding: 8px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;

  .topbar-left,
  .topbar-right {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .topbar-divider {
    width: 1px;
    height: 18px;
    background: var(--pa-border-subtle);
  }
}

.dw-badge {
  font-family: "JetBrains Mono", monospace;
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--pa-pill-sel-bg);
  border: 1px solid var(--pa-pill-sel-border);
  color: var(--pa-pill-sel-text);
  white-space: nowrap;
}

.draft-select {
  max-width: 300px;
  padding: 5px 10px;
  border-radius: 9px;
  border: 1px solid var(--pa-border-subtle);
  background: var(--pa-glass-input);
  color: var(--pa-text-1);
  font-size: 12px;
  outline: none;
}

.autosave-hint {
  font-size: 11px;
  color: #34d399;
  white-space: nowrap;
}

.dw-engine-btn {
  font-size: 11.5px;
  font-weight: 600;
  padding: 4px 11px;
  border-radius: 999px;
  background: rgba(251, 191, 36, 0.16);
  border: 1px solid rgba(251, 191, 36, 0.55);
  color: #fbbf24;
  white-space: nowrap;
  cursor: pointer;
  transition: all 0.16s ease;

  &:hover {
    filter: brightness(1.08);
  }

  &.active {
    background: rgba(16, 185, 129, 0.16);
    color: #34d399;
    border-color: rgba(52, 211, 153, 0.5);
  }
}

.err-main {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.raw-output-box {
  width: 100%;
  max-height: 180px;
  overflow: auto;
  margin: 6px 0 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.25);
  color: var(--pa-text-1);
  font-family: "JetBrains Mono", monospace;
  font-size: 11px;
  white-space: pre-wrap;
  word-break: break-word;
}

.byok-guide-card {
  flex: none;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(251, 191, 36, 0.45);
  background: rgba(251, 191, 36, 0.08);
  display: flex;
  flex-direction: column;
  gap: 6px;

  .byok-guide-title {
    font-size: 12px;
    font-weight: 700;
    color: #fbbf24;
  }

  .byok-guide-desc {
    margin: 0;
    font-size: 11.5px;
    line-height: 1.45;
    color: var(--pa-text-2);
  }
}

.flow-stepper {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 6px 8px;
  border-radius: 10px;
  background: var(--pa-glass-card);
  border: 1px solid var(--pa-border-subtle);

  .flow-step {
    border: 1px solid transparent;
    background: transparent;
    color: var(--pa-text-muted);
    font-size: 11.5px;
    font-weight: 600;
    padding: 3px 8px;
    border-radius: 7px;
    cursor: pointer;

    &.done {
      color: #34d399;
    }

    &.active {
      background: var(--pa-pill-sel-bg);
      border-color: var(--pa-pill-sel-border);
      color: var(--pa-pill-sel-text);
    }
  }

  .flow-arrow {
    font-size: 11px;
    color: var(--pa-text-muted);
  }
}

.scene-rewrite-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;

  .rewrite-input {
    flex: 1;
    min-width: 0;
  }
}

.dw-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: rgba(10, 14, 24, 0.62);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.dw-modal {
  width: min(520px, 100%);
  max-height: 86vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 16px;
  gap: 12px;

  &.wide {
    width: min(760px, 100%);
  }

  .modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;

    h3 {
      margin: 0;
      font-size: 14px;
      color: var(--pa-text-1);
    }
  }

  .modal-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-right: 4px;
  }

  .modal-foot {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
}

.preset-row,
.skill-stage-bar,
.skill-attributions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 11.5px;
  color: var(--pa-text-muted);
}

.checkbox-row {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--pa-text-1);
  cursor: pointer;
}

.builtin-skill-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.skill-card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--pa-text-1);
}

.skill-pre {
  margin: 0;
  max-height: 150px;
  overflow-y: auto;
  font-family: inherit;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--pa-text-2);
  white-space: pre-wrap;
}

.custom-skill-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* 轻量化浮条 */
.dw-float-banner {
  flex: none;
  padding: 7px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;

  &.warn {
    border-color: rgba(251, 191, 36, 0.55);
    color: #fbbf24;
  }

  &.danger {
    border-color: rgba(244, 63, 94, 0.55);
    color: #fda4af;
  }

  &.info {
    border-color: rgba(56, 189, 248, 0.55);
  }

  .bridge-info {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1;
  }

  .bridge-preview {
    color: var(--pa-text-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

/* 一屏三栏 IDE Grid */
.dw-ide-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(300px, 28%) minmax(480px, 1fr) minmax(260px, 24%);
  gap: 12px;
  overflow: hidden;
}

.ide-col {
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 12px;
  gap: 10px;
}

.panel-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;

  h3 {
    margin: 0;
    font-size: 13.5px;
    font-weight: 700;
    color: var(--pa-text-1);
  }
}

.sec-num {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11.5px;
  font-weight: 700;
  background: var(--pa-pill-sel-bg);
  color: var(--pa-pill-sel-text);
  border: 1px solid var(--pa-pill-sel-border);
  flex: none;
}

/* 左栏：Living Spec + 多轮共创对话 */
.spec-panel {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--pa-border-subtle);

  .spec-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .spec-grid-2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .spec-summary-line {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 11.5px;
    color: var(--pa-text-muted);
  }
}

.episode-stepper-wrap {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 10px;
  background: var(--pa-glass-card);
  border: 1px solid var(--pa-border-subtle);
}

.episode-stepper-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.stepper-left,
.stepper-right {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  min-width: 0;
}

.step-arrow-btn {
  padding: 4px 8px;
}

.ep-main-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 340px;
  padding: 4px 10px;
  border-radius: 9px;
  border: 1px solid var(--pa-pill-sel-border);
  background: var(--pa-pill-sel-bg);
  color: var(--pa-pill-sel-text);
  font-size: 12px;
  cursor: pointer;
  transition: filter 0.14s ease;

  &:hover {
    filter: brightness(1.08);
  }

  .ep-main-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ep-stat {
    font-family: "JetBrains Mono", monospace;
    font-size: 10.5px;
    opacity: 0.82;
    white-space: nowrap;
  }

  .ep-caret {
    font-size: 11px;
    opacity: 0.8;
  }
}

.episode-edit-inline {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-top: 6px;
  border-top: 1px dashed var(--pa-border-subtle);

  .ep-title-input {
    flex: 1;
    min-width: 140px;
  }
}

.unit-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;

  &.ready {
    background: #34d399;
    box-shadow: 0 0 6px rgba(52, 211, 153, 0.65);
  }

  &.scripted {
    background: #38bdf8;
    box-shadow: 0 0 6px rgba(56, 189, 248, 0.55);
  }

  &.empty {
    background: rgba(148, 163, 184, 0.55);
  }
}

.ep-grid-backdrop {
  z-index: 1300;
}

.ep-grid-modal {
  .ep-legend {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 11px;
    color: var(--pa-text-muted);

    span {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
  }

  .ep-search-row {
    display: flex;
    align-items: center;
    gap: 6px;

    .ep-search-input {
      flex: 1;
    }
  }

  .ep-grid-scroll {
    max-height: 60vh;
    overflow-y: auto;
    padding-right: 4px;
  }

  .ep-grid-cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
    gap: 8px;
  }

  .ep-grid-cell {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 9px 10px;
    border-radius: 10px;
    border: 1px solid var(--pa-border-subtle);
    background: var(--pa-glass-card);
    color: var(--pa-text-1);
    text-align: left;
    cursor: pointer;
    transition: all 0.14s ease;

    &:hover {
      border-color: var(--pa-pill-sel-border);
      background: var(--pa-glass-pill);
    }

    &.active {
      border-color: var(--pa-pill-sel-border);
      background: var(--pa-pill-sel-bg);
      color: var(--pa-pill-sel-text);
      box-shadow: 0 0 0 1px var(--pa-pill-sel-border);
    }

    .ep-cell-top {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
    }

    .ep-cell-stat {
      margin-left: auto;
      font-family: "JetBrains Mono", monospace;
      font-size: 10.5px;
      opacity: 0.78;
    }

    .ep-cell-title {
      font-size: 12px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      opacity: 0.92;
    }
  }
}

.comfy-area {
  line-height: 1.65;
  min-height: 84px;
}

.focus-textarea {
  line-height: 1.7;
  font-size: 13px;
  min-height: 320px;
}

.collapsed-preview {
  font-size: 12px;
  color: var(--pa-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.scene-rewrite-wrap {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 6px;
}

.quick-polish-pills {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.polish-pill {
  border: 1px solid var(--pa-border-subtle);
  background: var(--pa-glass-pill);
  color: var(--pa-text-2);
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  cursor: pointer;
  transition: all 0.14s ease;

  &:hover {
    border-color: var(--pa-pill-sel-border);
    background: var(--pa-pill-sel-bg);
    color: var(--pa-pill-sel-text);
  }
}

.export-scope-row {
  display: flex;
  flex-direction: column;
  gap: 5px;

  .scope-label {
    font-size: 11px;
    color: var(--pa-text-muted);
  }

  .scope-switch {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
    padding: 3px;
    border-radius: 9px;
    background: var(--pa-glass-input);
    border: 1px solid var(--pa-border-subtle);
  }

  .scope-btn {
    border: 1px solid transparent;
    background: transparent;
    color: var(--pa-text-muted);
    font-size: 11px;
    font-weight: 600;
    padding: 4px 6px;
    border-radius: 7px;
    cursor: pointer;

    &.active {
      background: var(--pa-pill-sel-bg);
      border-color: var(--pa-pill-sel-border);
      color: var(--pa-pill-sel-text);
    }
  }
}

.co-chat-panel {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.co-chat-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;

  .co-feedback {
    font-size: 11px;
    color: #34d399;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.co-messages-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-right: 4px;
}

.co-empty {
  font-size: 12px;
  line-height: 1.55;
  color: var(--pa-text-muted);
  padding: 12px;
  border-radius: 10px;
  border: 1px dashed var(--pa-border-subtle);
}

.co-msg {
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid var(--pa-border-subtle);
  background: var(--pa-glass-card);

  &.user {
    border-color: var(--pa-pill-sel-border);
    background: var(--pa-pill-sel-bg);
  }

  .co-msg-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    color: var(--pa-text-muted);
    margin-bottom: 4px;

    strong {
      color: var(--pa-text-1);
    }
  }

  .co-msg-text {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--pa-text-1);
    white-space: pre-wrap;
  }
}

.co-chat-footer {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--pa-border-subtle);

  .co-input {
    width: 100%;
    box-sizing: border-box;
    padding: 7px 10px;
    border-radius: 9px;
    border: 1px solid var(--pa-border-subtle);
    background: var(--pa-glass-input);
    color: var(--pa-text-1);
    font-size: 12px;
    outline: none;
  }

  .co-footer-btns {
    display: flex;
    gap: 6px;
    justify-content: flex-end;
  }
}

/* 中栏：分段 Tab + 独立滚动 */
.center-header {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--pa-border-subtle);
}

.center-tabs {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px;
  border-radius: 11px;
  background: var(--pa-glass-card);
  border: 1px solid var(--pa-border-subtle);

  .tab-btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--pa-text-muted);
    font-size: 12px;
    font-weight: 600;
    padding: 5px 12px;
    border-radius: 8px;
    cursor: pointer;
    transition: all 0.16s ease;

    &.active {
      background: var(--pa-pill-sel-bg);
      border-color: var(--pa-pill-sel-border);
      color: var(--pa-pill-sel-text);
    }

    .dirty-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #f43f5e;
      box-shadow: 0 0 6px rgba(244, 63, 94, 0.7);
    }
  }
}

.center-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-right: 4px;
}

.tab-tip {
  font-size: 11.5px;
  color: var(--pa-text-muted);
  margin-bottom: 8px;

  code {
    font-family: "JetBrains Mono", monospace;
    color: var(--pa-accent-text);
  }
}

.empty-state-box {
  padding: 28px 18px;
  border-radius: 12px;
  border: 1px dashed var(--pa-border-subtle);
  background: var(--pa-glass-card);
  color: var(--pa-text-muted);
  font-size: 12.5px;
  line-height: 1.6;
  text-align: center;
}

.scene-list,
.clip-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: 1;
  min-height: 0;
}

.asset-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
  gap: 10px;
}

.card-top {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}

.inline-title {
  flex: 1;
  min-width: 120px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--pa-text-1);
  font-size: 13px;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 6px;

  &:focus {
    outline: none;
    border-color: var(--pa-border);
    background: var(--pa-glass-input);
  }
}

.asset-edit-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;

  .inline-input {
    flex: 1;
    min-width: 100px;
  }
}

.rel-path {
  display: block;
  font-family: "JetBrains Mono", monospace;
  font-size: 10.5px;
  color: var(--pa-text-muted);
  margin-bottom: 6px;
  word-break: break-all;
}

.clip-params-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}

.param-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  color: var(--pa-text-muted);
}

.clip-refs-editor {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}

.ref-check-group {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;

  .ref-label {
    font-size: 11.5px;
    color: var(--pa-text-muted);
  }
}

.ref-checkbox {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  border: 1px solid var(--pa-border-subtle);
  background: var(--pa-glass-pill);
  color: var(--pa-text-2);
  cursor: pointer;

  &.checked {
    border-color: var(--pa-pill-sel-border);
    background: var(--pa-pill-sel-bg);
    color: var(--pa-pill-sel-text);
  }
}

.clip-paths {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  font-family: "JetBrains Mono", monospace;
  font-size: 10.5px;
  color: var(--pa-text-muted);
  margin-bottom: 6px;
}

/* 右栏：常驻质检与交付控制台 */
.right-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-right: 4px;
}

.console-block {
  display: flex;
  flex-direction: column;
  gap: 8px;

  .block-title {
    font-size: 12px;
    font-weight: 700;
    color: var(--pa-text-1);
  }
}

.lint-summary {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.ok-hint {
  font-size: 11.5px;
  color: #34d399;
}

.issue-list {
  margin: 0;
  padding-left: 16px;
  font-size: 11.5px;
  line-height: 1.5;

  &.errors {
    color: #fda4af;
  }

  &.warnings {
    color: #fbbf24;
  }
}

.preflight-metrics {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--pa-text-2);
}

.vertical-btns {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.full-btn {
  width: 100%;
  text-align: center;
}

.export-msg {
  font-size: 11.5px;
  color: #34d399;
  line-height: 1.4;
}

.log-row {
  padding-top: 6px;
  border-top: 1px dashed var(--pa-border-subtle);
  display: flex;
  flex-direction: column;
  gap: 3px;

  .log-meta {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }

  .log-summary {
    font-size: 11.5px;
    color: var(--pa-text-2);
    line-height: 1.4;
  }
}

/* 通用表单与按钮控件 */
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;

  span {
    font-size: 11px;
    color: var(--pa-text-muted);
  }

  input,
  select,
  textarea {
    width: 100%;
    box-sizing: border-box;
    padding: 6px 8px;
    border-radius: 8px;
    border: 1px solid var(--pa-border-subtle);
    background: var(--pa-glass-input);
    color: var(--pa-text-1);
    font-size: 12px;
    font-family: inherit;
    outline: none;
  }
}

.script-area {
  width: 100%;
  box-sizing: border-box;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid var(--pa-border-subtle);
  background: var(--pa-glass-input);
  color: var(--pa-text-1);
  font-size: 12px;
  line-height: 1.5;
  resize: vertical;
  outline: none;
}

.mini-select,
.inline-input,
.num-input {
  padding: 4px 7px;
  border-radius: 7px;
  border: 1px solid var(--pa-border-subtle);
  background: var(--pa-glass-input);
  color: var(--pa-text-1);
  font-size: 11.5px;
  outline: none;
}

.num-input {
  width: 62px;
}

.mono-tag {
  font-family: "JetBrains Mono", monospace;
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--pa-glass-pill);
  border: 1px solid var(--pa-border-subtle);
  color: var(--pa-text-1);
  white-space: nowrap;
}

.voice-tip {
  font-size: 11px;
  color: #fbbf24;
}

.status-pill {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 999px;
  white-space: nowrap;

  &.ok {
    background: rgba(16, 185, 129, 0.16);
    color: #34d399;
    border: 1px solid rgba(16, 185, 129, 0.35);
  }

  &.danger {
    background: rgba(244, 63, 94, 0.16);
    color: #fda4af;
    border: 1px solid rgba(244, 63, 94, 0.4);
  }

  &.warn {
    background: rgba(251, 191, 36, 0.16);
    color: #fbbf24;
    border: 1px solid rgba(251, 191, 36, 0.4);
  }

  &.info {
    background: rgba(56, 189, 248, 0.15);
    color: var(--pa-accent-text);
    border: 1px solid rgba(56, 189, 248, 0.35);
  }

  &.muted {
    background: var(--pa-glass-pill);
    color: var(--pa-text-muted);
    border: 1px solid var(--pa-border-subtle);
  }
}

.dw-btn {
  border: 1px solid var(--pa-border-subtle);
  background: var(--pa-glass-pill);
  color: var(--pa-text-1);
  font-size: 12px;
  font-weight: 600;
  padding: 6px 11px;
  border-radius: 9px;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.16s ease;

  &.small {
    font-size: 11.5px;
    padding: 4px 9px;
  }

  &.primary {
    background: linear-gradient(135deg, #38bdf8, #8b5cf6);
    border-color: transparent;
    color: #ffffff;
  }

  &.accent {
    background: var(--pa-pill-sel-bg);
    border-color: var(--pa-pill-sel-border);
    color: var(--pa-pill-sel-text);
  }

  &.warn {
    background: rgba(251, 191, 36, 0.16);
    border-color: rgba(251, 191, 36, 0.45);
    color: #fbbf24;
  }

  &.danger {
    background: rgba(244, 63, 94, 0.14);
    border-color: rgba(244, 63, 94, 0.38);
    color: #fda4af;
  }

  &:disabled {
    opacity: 0.42;
    cursor: not-allowed;
  }
}

.inline-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.ml-auto {
  margin-left: auto;
}

.en-prompt-drawer {
  margin-top: 6px;
  border-top: 1px dashed var(--pa-border-subtle);
  padding-top: 5px;
  display: flex;
  flex-direction: column;
  gap: 5px;

  .en-drawer-toggle {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    border: none;
    background: transparent;
    padding: 2px 4px;
    font-size: 11px;
    color: var(--pa-text-muted);
    cursor: pointer;
    border-radius: 5px;

    &:hover {
      color: var(--pa-text-1);
      background: rgba(148, 163, 184, 0.1);
    }
  }

  .en-dirty-tag {
    font-size: 10px;
    padding: 0 5px;
    border-radius: 999px;
    background: rgba(245, 158, 11, 0.16);
    border: 1px solid rgba(245, 158, 11, 0.35);
    color: #fbbf24;
  }

  .en-prompt-area {
    font-size: 11.5px;
    opacity: 0.92;
  }
}

/* 窄屏（< 1280px）平滑降级为单栏流式布局 */
@media screen and (max-width: 1279px) {
  .DirectorWorkspace {
    height: auto;
    overflow: visible;
  }

  .dw-ide-grid {
    grid-template-columns: 1fr;
    overflow: visible;
  }

  .ide-col {
    overflow: visible;
  }

  .co-messages-scroll {
    max-height: 260px;
  }

  .center-scroll,
  .right-scroll {
    overflow: visible;
  }
}

.dw-view-switch {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(15, 23, 42, 0.28);
  gap: 2px;
}

.dw-view-btn {
  padding: 3px 9px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  opacity: 0.72;
}

.dw-view-btn.active {
  background: rgba(56, 189, 248, 0.24);
  color: #7dd3fc;
  opacity: 1;
}

.DirectorWorkspace.canvas-mode {
  position: fixed;
  top: 68px;
  left: 12px;
  right: 12px;
  bottom: 10px;
  width: auto;
  height: auto;
  max-width: none;
  z-index: 40;
  overflow: visible;
}

.style-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.style-lock-card {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.style-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  cursor: pointer;
}

.style-preset-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(185px, 1fr));
  gap: 10px;
}

.style-preset-card {
  height: auto !important;
  min-height: 78px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  background: rgba(255, 255, 255, 0.04);
  color: inherit;
  text-align: left;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-start;
  gap: 5px;
  white-space: normal;
  line-height: 1.4;
  box-sizing: border-box;
  cursor: pointer;
}

.style-preset-card strong {
  font-size: 12px;
}

.style-preset-card span {
  font-size: 11px;
  opacity: 0.72;
  line-height: 1.35;
}

.style-preset-card.active {
  border-color: rgba(56, 189, 248, 0.7);
  background: rgba(56, 189, 248, 0.16);
}

.style-editor {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.narration-field {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #fde68a;
}

.narration-field span {
  white-space: nowrap;
}

.dw-hub-shell {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px 12px;
  min-height: 0;
  overflow-y: auto;
}

.dw-hub-grid {
  width: 100%;
  max-width: 1120px;
  display: grid;
  grid-template-columns: minmax(320px, 1fr) minmax(380px, 1.25fr);
  gap: 16px;
}

.dw-hub-panel {
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.dw-hub-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.dw-hub-head h2 {
  margin: 0;
  font-size: 16px;
}

.dw-hub-project-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 360px;
  overflow-y: auto;
}

.dw-hub-project-card {
  flex-shrink: 0;
  height: auto !important;
  min-height: 62px;
  width: 100%;
  box-sizing: border-box;
  white-space: normal;
  text-align: left;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  background: rgba(255, 255, 255, 0.04);
  color: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
}

.hub-dir-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.hub-dir-row .inline-input {
  flex: 1;
  min-width: 0;
}

.dw-hub-project-card:hover,
.dw-hub-project-card.active {
  border-color: rgba(56, 189, 248, 0.65);
  background: rgba(56, 189, 248, 0.12);
}

.hub-proj-top,
.hub-proj-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
}

.hub-proj-meta {
  opacity: 0.72;
  font-size: 11px;
}

.hub-proj-path {
  font-size: 11px;
  font-family: monospace;
  opacity: 0.78;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dw-hub-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.hub-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
}

.hub-row-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.hub-path-preview {
  font-size: 11px;
  opacity: 0.8;
}

.hub-submit-row,
.dw-hub-footer {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.unified-mode-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}

.unified-editor-wrap {
  padding: 12px;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  gap: 10px;
}

.markup-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.markup-tip {
  font-size: 11px;
  opacity: 0.72;
}

.markup-stats {
  margin-left: auto;
  font-size: 11px;
  color: #34d399;
}

.parsed-asset-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.parsed-pill {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.16);
}

.parsed-pill.kind-character {
  background: rgba(236, 72, 153, 0.2);
  color: #f9a8d4;
}

.parsed-pill.kind-scene {
  background: rgba(16, 185, 129, 0.2);
  color: #6ee7b7;
}

.parsed-pill.kind-prop {
  background: rgba(245, 158, 11, 0.2);
  color: #fcd34d;
}

.parsed-pill.kind-voice {
  background: rgba(56, 189, 248, 0.2);
  color: #7dd3fc;
}

.unified-textarea {
  flex: 1;
  min-height: calc(100vh - 380px);
  font-size: 13.5px;
  line-height: 1.72;
  resize: vertical;
}

.dw-collapsible {
  margin-top: 6px;
  summary {
    cursor: pointer;
    font-size: 12px;
    color: var(--pa-text-muted);
    padding: 5px 8px;
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.24);
    border: 1px dashed var(--pa-border-subtle);
    user-select: none;
    &:hover {
      color: var(--pa-text-1);
      border-color: rgba(56, 189, 248, 0.45);
    }
  }
}

.dw-collapsible-card {
  .block-title-summary {
    cursor: pointer;
    font-size: 12.5px;
    font-weight: 700;
    color: var(--pa-text-2);
    list-style: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    user-select: none;
    &::after {
      content: "▾";
      font-size: 11px;
      color: var(--pa-text-muted);
      transition: transform 0.2s ease;
    }
  }
  &:not([open]) .block-title-summary::after {
    transform: rotate(-90deg);
  }
  .collapsible-body {
    margin-top: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
}

.audit-item {
  cursor: pointer;
}

.audit-suggest {
  font-size: 11px;
  opacity: 0.78;
  margin-top: 2px;
}

.specialist-skills-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
}

.disk-bind-box {
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid rgba(56, 189, 248, 0.28);
  background: rgba(56, 189, 248, 0.08);
}

.disk-bind-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.disk-bind-label {
  font-size: 11px;
  font-family: monospace;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}

.style-action-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}

.style-ref-feedback {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid rgba(56, 189, 248, 0.28);
  background: rgba(56, 189, 248, 0.08);
}

.style-ref-thumb {
  width: 56px;
  height: 56px;
  object-fit: cover;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  flex: none;
}

.style-ref-msg {
  font-size: 12px;
  line-height: 1.45;
  color: var(--pa-text-1);
}

.asset-ai-craft-bar {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 7px 8px;
  border-radius: 8px;
  border: 1px dashed rgba(148, 163, 184, 0.26);
  background: rgba(15, 23, 42, 0.22);
}

.asset-dir-input {
  width: 100%;
  box-sizing: border-box;
}

.asset-ai-craft-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.valve-desc {
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--pa-text-2);
  margin: 0;
}

.valve-stats {
  display: flex;
  gap: 14px;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.3);
  border: 1px solid var(--pa-border-subtle);
  font-size: 12px;
}

.asset-summary-line {
  font-size: 12px;
  line-height: 1.5;
  color: var(--pa-text-muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  padding: 6px 8px;
  border-radius: 8px;
  background: var(--pa-glass-input);
  border: 1px solid var(--pa-border-subtle);
}

.asset-workshop-actions {
  display: flex;
  gap: 8px;
  margin-top: 4px;
  .dw-btn {
    flex: 1;
    justify-content: center;
  }
}

.style-slots-wrap {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 10px;
}

.style-slot-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  @media (max-width: 900px) {
    grid-template-columns: 1fr;
  }
}

.style-slot-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.28);
  border: 1px solid var(--pa-border-subtle);

  .slot-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12px;
    font-weight: 600;
    color: var(--pa-text-2);
  }
  .slot-limit {
    font-size: 10.5px;
    color: var(--pa-text-muted);
    font-family: ui-monospace, monospace;
  }
  .slot-quick-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .slot-tag-btn {
    padding: 2px 8px;
    border-radius: 999px;
    border: 1px solid var(--pa-border-subtle);
    background: var(--pa-glass-pill);
    color: var(--pa-text-3);
    font-size: 11px;
    cursor: pointer;
    transition: all 0.15s ease;
    &:hover {
      border-color: rgba(56, 189, 248, 0.5);
      color: var(--pa-text-1);
    }
    &.active {
      background: var(--pa-pill-sel-bg);
      border-color: var(--pa-pill-sel-border);
      color: var(--pa-pill-sel-text);
    }
  }
}

.style-composed-preview {
  padding: 8px 12px;
  border-radius: 10px;
  background: rgba(56, 189, 248, 0.1);
  border: 1px solid rgba(56, 189, 248, 0.3);
  font-size: 12.5px;
  line-height: 1.5;
  .scp-label {
    color: #7dd3fc;
    font-weight: 600;
  }
  .scp-text {
    color: var(--pa-text-1);
  }
}
</style>
