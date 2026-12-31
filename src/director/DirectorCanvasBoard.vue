<template>
  <div class="DirectorCanvasBoard" :class="{ fullscreen: isFullscreen }">
    <!-- 顶部画布控制浮栏 -->
    <div class="cb-toolbar glass-island">
      <div class="cb-toolbar-left">
        <span
          class="cb-conn-pill"
          :class="bridgeOnline ? 'online' : 'offline'"
          :title="bridgeStatusDetail"
          @click="refreshBridgePing"
        >
          <span class="cb-dot" />
          {{ bridgeOnline ? `本机 ComfyUI 已连接` : "离线策划模式（仅预览与导出）" }}
        </span>

        <label class="cb-root-field">
          <span class="cb-root-label">HDD 项目目录</span>
          <input
            v-model="projectRoot"
            type="text"
            class="cb-root-input"
            placeholder="输入本机 HDD 项目文件夹路径（仅存本机浏览器）"
            @change="onProjectRootChange"
          />
          <button
            type="button"
            class="cb-btn"
            :disabled="!bridgeOnline || pickingRootDir"
            title="打开系统文件夹浏览器选择项目目录"
            @click="onPickCanvasProjectRoot"
          >
            {{ pickingRootDir ? "..." : "📂" }}
          </button>
        </label>

        <button
          type="button"
          class="cb-btn accent"
          :disabled="!bridgeOnline || !projectRoot.trim() || scanning"
          @click="onScanProject"
        >
          {{ scanning ? "扫描中..." : "🔄 同步磁盘" }}
        </button>

        <button
          type="button"
          class="cb-btn"
          :disabled="!bridgeOnline || !projectRoot.trim() || savingProject"
          title="在指定 HDD 目录直接创建或同步写入 project_manifest.json 与 script.md（无需手动导出解压 ZIP）"
          @click="onSaveOrInitProjectToDisk"
        >
          {{ savingProject ? "写盘中..." : "💾 立项/写盘" }}
        </button>

        <button
          v-if="staleClips.length > 0"
          type="button"
          class="cb-btn warn"
          :disabled="!bridgeOnline || !projectRoot.trim() || batchRunning"
          :title="`仅重绘 ${staleClips.length} 个审片修复或已校准比例的待更新分镜`"
          @click="onBatchGenerateStaleClips"
        >
          ⚡ 重绘待更新分镜 ({{ staleClips.length }})
        </button>

        <button
          type="button"
          class="cb-btn accent"
          :disabled="!bridgeOnline || !projectRoot.trim() || batchRunning || activeClips.length === 0"
          :title="activeClips.length ? `串行生成/重抽全部 ${activeClips.length} 个分镜镜头（保留历史抽卡版本）` : '当前无分镜镜头'"
          @click="onBatchGenerateClips"
        >
          🎬 一键生成所有分镜 ({{ activeClips.length }})
        </button>

        <button
          v-if="missingZhCount > 0"
          type="button"
          class="cb-btn accent"
          :disabled="zhBackfillRunning || !aiConfig || !aiConfig.apiKey"
          :title="aiConfig && aiConfig.apiKey ? `将 ${missingZhCount} 条英文提示词一键翻译补齐为中文` : '请先在右上角配置 AI 模型 API Key'"
          @click="onBatchBackfillZh"
        >
          {{ zhBackfillRunning ? `译中文中 ${zhBackfillProgress}...` : `🌐 补齐中文 (${missingZhCount})` }}
        </button>

        <button
          v-if="batchRunning"
          type="button"
          class="cb-btn danger"
          @click="onAbortQueue"
        >
          ⏹ 停止队列 ({{ batchProgressText }})
        </button>
      </div>

      <div class="cb-toolbar-right">
        <select v-model="assetResolution" class="cb-stage-select" aria-label="资产出图分辨率">
          <option value="2560x1440">出图 4MP (2560×1440)</option>
          <option value="2048x2048">出图 1:1 (2048×2048)</option>
          <option value="1920x1088">出图 2K (1920×1088)</option>
        </select>
        <select
          class="cb-stage-select"
          aria-label="一键统一视频尺寸"
          :value="currentVideoPresetKey"
          @change="onApplyVideoResolutionPreset($event)"
        >
          <option value="" disabled>一键视频尺寸...</option>
          <option v-for="vp in videoResolutionPresets" :key="vp.key" :value="vp.key">
            {{ vp.label }}
          </option>
        </select>
        <select v-model="keyframeEngine" class="cb-stage-select" aria-label="首帧生成引擎">
          <option value="flux2_dev">🏆 FLUX.2 首帧 (32B 最高画质)</option>
          <option value="minimax_h3">🎨 MiniMax-H3 首帧 (6步同源)</option>
        </select>
        <select v-model="videoEngine" class="cb-stage-select" aria-label="视频生成引擎">
          <option value="minimax_h3">🎬 MiniMax-H3 (多图+音画)</option>
          <option value="wan22_i2v">🎞 Wan 2.2 I2V 14B (电影大片·无声)</option>
        </select>
        <select v-model="renderStage" class="cb-stage-select" aria-label="视频生成阶段">
          <option value="previz">预览抽卡 (PDD 8步)</option>
          <option value="final">精修高质 (20步 Balanced)</option>
          <option value="ultra">极致无损 (25步 无跳步)</option>
        </select>
        <button type="button" class="cb-btn" @click="onAutoArrange">⊞ 一键整理</button>
        <button type="button" class="cb-btn" @click="onFitView">⊡ 适应画布</button>
        <button
          type="button"
          class="cb-btn"
          :class="{ accent: isFullscreen }"
          :title="isFullscreen ? '退出全屏 (Esc)' : '全屏沉浸画布'"
          @click="toggleFullscreen"
        >
          {{ isFullscreen ? "✕ 退出全屏" : "⛶ 全屏画布" }}
        </button>
        <div class="cb-zoom-group">
          <button type="button" class="cb-btn icon" @click="adjustZoom(-0.15)">−</button>
          <span class="cb-zoom-val">{{ Math.round(layout.viewport.zoom * 100) }}%</span>
          <button type="button" class="cb-btn icon" @click="adjustZoom(0.15)">+</button>
        </div>
      </div>
    </div>

    <div v-if="noticeText" class="cb-notice" :class="noticeKind">
      <span>{{ noticeText }}</span>
      <button type="button" class="cb-notice-close" @click="noticeText = ''">✕</button>
    </div>

    <!-- 无限画布视口 -->
    <div
      ref="viewportEl"
      class="cb-viewport"
      :class="{ panning: isPanning }"
      @pointerdown="onViewportPointerDown"
      @wheel.prevent="onViewportWheel"
    >
      <div class="cb-grid-bg" :style="gridStyle" />

      <div class="cb-stage" :style="stageTransformStyle">
        <!-- SVG 贝塞尔引用曲线层（动态覆盖全画布，绝不裁切） -->
        <svg
          class="cb-wires-svg"
          :width="stageBounds.width"
          :height="stageBounds.height"
          :viewBox="`0 0 ${stageBounds.width} ${stageBounds.height}`"
        >
          <path
            v-for="wire in wires"
            :key="wire.id"
            :d="wire.path"
            :class="['cb-wire', wire.kind]"
          />
        </svg>

        <!-- 资产分类 / 场次分排 视觉分组标题栏 -->
        <div
          v-for="hdr in groupHeaders"
          :key="hdr.id"
          class="cb-group-banner"
          :class="hdr.kind"
          :style="{
            transform: `translate3d(${Math.round(hdr.x)}px, ${Math.round(hdr.y)}px, 0)`,
            width: `${Math.round(hdr.width)}px`,
          }"
        >
          <span class="cb-group-label">{{ hdr.label }}</span>
          <span class="cb-group-count">{{ hdr.count }} 项</span>
        </div>

        <!-- 卡片 1：项目总览 & 风格设定卡 (Living Spec) -->
        <section
          v-if="layout.cards.spec"
          class="cb-card cb-card-spec glass-card"
          :style="cardStyle('spec', 360)"
        >
          <header class="cb-card-head" @pointerdown.stop="startCardDrag('spec', $event)">
            <span class="cb-card-badge spec">项目总览</span>
            <strong class="cb-card-title">{{ state.title || state.project_id }}</strong>
            <span class="cb-spec-tag">{{ state.project_id }}</span>
          </header>
          <div class="cb-card-body">
            <div class="cb-meta-chips">
              <span class="cb-chip">{{ state.genre_preset }}</span>
              <span class="cb-chip">{{ state.hardware_tier }}</span>
              <span class="cb-chip">{{ state.target_duration_sec || 90 }}s 目标</span>
              <span class="cb-chip">{{ activeUnitId || "全剧" }}</span>
            </div>

            <!-- 4 格实时生产进度仪表盘 -->
            <div class="cb-kpi-grid">
              <div class="cb-kpi-cell">
                <span class="cb-kpi-num">{{ activeScenes.length }}</span>
                <span class="cb-kpi-lbl">剧本场次</span>
              </div>
              <div class="cb-kpi-cell">
                <span class="cb-kpi-num">{{ approvedVisualAssetCount }}/{{ allVisualAssets.length }}</span>
                <span class="cb-kpi-lbl">视觉定版</span>
              </div>
              <div class="cb-kpi-cell">
                <span class="cb-kpi-num">{{ readyClipRelPaths.length }}/{{ activeClips.length }}</span>
                <span class="cb-kpi-lbl">分镜出片</span>
              </div>
              <div class="cb-kpi-cell" :class="{ warn: staleVisualAssets.length + staleClips.length > 0 }">
                <span class="cb-kpi-num">{{ staleVisualAssets.length + staleClips.length }}</span>
                <span class="cb-kpi-lbl">待重绘项</span>
              </div>
            </div>

            <!-- 资产分类明细 -->
            <div class="cb-asset-breakdown">
              <span class="cb-bd-pill type-character">角色 {{ assetTypeCounts.character }}</span>
              <span class="cb-bd-pill type-scene">场景 {{ assetTypeCounts.scene }}</span>
              <span class="cb-bd-pill type-prop">道具 {{ assetTypeCounts.prop }}</span>
              <span v-if="assetTypeCounts.voice > 0" class="cb-bd-pill type-voice">音色 {{ assetTypeCounts.voice }}</span>
            </div>

            <label class="cb-style-row" @pointerdown.stop>
              <span>🎨 全局画风</span>
              <select
                class="cb-style-select"
                :value="state.visual_style && state.visual_style.enabled ? state.visual_style.preset_id : 'none'"
                @change="onCanvasStylePresetChange($event)"
              >
                <option value="none">未锁定（自由发挥）</option>
                <option
                  v-for="preset in visualStylePresets"
                  :key="preset.preset_id"
                  :value="preset.preset_id"
                >
                  {{ preset.name_zh }}
                </option>
                <option value="custom">自定义风格</option>
              </select>
            </label>
            <div
              v-if="state.visual_style && state.visual_style.enabled && state.visual_style.prompt_zh"
              class="cb-style-summary"
              :title="state.visual_style.prompt_zh"
            >
              {{ state.visual_style.prompt_zh }}
            </div>

            <div class="cb-brief-block" @pointerdown.stop>
              <div class="cb-brief-label">创意简报 / 世界观</div>
              <p class="cb-brief-text">
                {{ state.creative_brief || "尚未填写创意简述，可在「列表工作台」左侧共创台补充。" }}
              </p>
            </div>
          </div>
        </section>

        <!-- 卡片 2：结构化分镜脚本表卡 -->
        <section
          v-if="layout.cards.script"
          class="cb-card cb-card-script glass-card"
          :style="cardStyle('script', 580)"
        >
          <header class="cb-card-head" @pointerdown.stop="startCardDrag('script', $event)">
            <span class="cb-card-badge script">分镜脚本表</span>
            <strong class="cb-card-title">共 {{ activeScenes.length }} 场 · {{ activeClips.length }} 镜</strong>
            <span class="cb-spec-tag">已出片 {{ readyClipRelPaths.length }}/{{ activeClips.length }}</span>
          </header>
          <div class="cb-card-body cb-script-table-wrap" @pointerdown.stop>
            <div v-if="activeScenes.length === 0" class="cb-empty-hint">
              当前暂无场次剧本，可切回「列表工作台」生成或新增。
            </div>
            <table v-else class="cb-script-table">
              <thead>
                <tr>
                  <th style="width: 62px">场次</th>
                  <th style="width: 112px">标题</th>
                  <th>剧本内容概要</th>
                  <th style="width: 58px; text-align: center">镜数</th>
                  <th style="width: 64px; text-align: center">状态</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="sc in sceneTableRows" :key="sc.scene_id">
                  <td><span class="cb-mono">{{ sc.scene_id }}</span></td>
                  <td class="cb-td-title" :title="sc.title">{{ sc.title }}</td>
                  <td class="cb-td-script" :title="sc.script">{{ sc.snippet }}</td>
                  <td class="cb-td-center">
                    <span class="cb-mono">{{ sc.doneClips }}/{{ sc.totalClips }}</span>
                  </td>
                  <td class="cb-td-center">
                    <span v-if="sc.needs_update" class="cb-tbl-pill warn">待更新</span>
                    <span v-else-if="sc.locked" class="cb-tbl-pill ok">🔒 锁定</span>
                    <span v-else class="cb-tbl-pill muted">草稿</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 卡片 3：资产墙（图片 / 候选图切换 / 音色播放器） -->
        <section
          v-for="asset in activeAssets"
          :key="`asset:${asset.asset_id}`"
          class="cb-card cb-card-asset glass-card"
          :class="{ busy: runningCardId === `asset:${asset.asset_id}`, stale: isAssetStale(asset.asset_id) }"
          :style="cardStyle(`asset:${asset.asset_id}`, 280)"
        >
          <header
            class="cb-card-head"
            @pointerdown.stop="startCardDrag(`asset:${asset.asset_id}`, $event)"
          >
            <span class="cb-card-badge" :class="`type-${asset.type}`">{{ asset.type }}</span>
            <strong class="cb-card-title" :title="asset.asset_id">{{ asset.name || asset.asset_id }}</strong>
            <span v-if="isAssetStale(asset.asset_id)" class="cb-stale-tag" title="提示词/画风或审片已更新，建议重绘（旧图已安全归档）">⚠ 待重绘</span>
            <span v-else-if="assetHasApproved(asset.asset_id)" class="cb-ok-dot" title="磁盘已定版">✓</span>
          </header>

          <div class="cb-card-body">
            <!-- 音色资产 -->
            <div v-if="asset.type === 'voice'" class="cb-media-box voice">
              <audio
                v-if="assetPreviewUrl(asset.asset_id)"
                :src="assetPreviewUrl(asset.asset_id)"
                controls
                class="cb-audio"
              />
              <div v-else class="cb-placeholder">
                🎙 尚未放入音频文件<br />
                <code>{{ asset.output_rel_path }}</code>
              </div>
            </div>

            <!-- 视觉资产 -->
            <div v-else class="cb-media-box">
              <img
                v-if="assetPreviewUrl(asset.asset_id)"
                :src="assetPreviewUrl(asset.asset_id)"
                :alt="asset.name || asset.asset_id"
                class="cb-thumb"
                draggable="false"
              />
              <div v-else class="cb-placeholder">
                <span>尚未出图</span>
                <code>{{ asset.output_rel_path }}</code>
              </div>

              <div v-if="assetCandidates(asset.asset_id).length > 1" class="cb-cand-bar">
                <button
                  type="button"
                  class="cb-mini-btn"
                  @click="cycleCandidate(asset.asset_id, -1)"
                >
                  ◀
                </button>
                <span class="cb-cand-label">
                  候选 {{ (selectedCandidateIdx[asset.asset_id] || 0) + 1 }}/{{ assetCandidates(asset.asset_id).length }}
                </span>
                <button
                  type="button"
                  class="cb-mini-btn"
                  @click="cycleCandidate(asset.asset_id, 1)"
                >
                  ▶
                </button>
              </div>
            </div>

            <p class="cb-prompt-preview" :title="asset.prompt_zh || asset.prompt">
              {{ (asset.prompt_zh || asset.prompt || "").slice(0, 72) }}
            </p>

            <div v-if="asset.type === 'character'" class="cb-facelock-bar">
              <span v-if="faceLockForAsset(asset)" class="cb-facelock-pill ok">
                📎 锁脸参考: {{ faceLockForAsset(asset).partnerAssetId }}
              </span>
              <span
                v-else-if="!/_detail$/i.test(asset.asset_id) && hasDetailAsset(asset.asset_id)"
                class="cb-facelock-pill hint"
              >
                💡 建议先定版 {{ asset.asset_id }}_detail 锁脸
              </span>
              <button
                v-else-if="!/_detail$/i.test(asset.asset_id)"
                type="button"
                class="cb-mini-btn accent"
                @click="$emit('create-detail-asset', asset)"
              >
                + 面部特写卡
              </button>
            </div>

            <div class="cb-card-actions">
              <button
                v-if="asset.type !== 'voice' && activeCandidateRelPath(asset.asset_id)"
                type="button"
                class="cb-mini-btn accent"
                :disabled="!bridgeOnline || !projectRoot.trim() || !!runningCardId"
                @click="onApproveAsset(asset.asset_id)"
              >
                ✓ 设为定版
              </button>
              <button
                v-if="asset.type !== 'voice'"
                type="button"
                class="cb-mini-btn primary"
                title="携带该资产前往「概念工作台」重新抽卡定版并自动回传"
                @click="onOpenAssetInWorkshop(asset, 'concept')"
              >
                🎨 概念重绘
              </button>
              <button
                v-if="asset.type !== 'voice'"
                type="button"
                class="cb-mini-btn"
                title="携带该资产前往「词库助手」改写提示词后再出图"
                @click="onOpenAssetInWorkshop(asset, 'assistant')"
              >
                📚 词库改词
              </button>
            </div>
          </div>
          <span class="cb-port cb-port-out" />
        </section>

        <!-- 卡片 4：分镜视频墙 -->
        <section
          v-for="clip in activeClips"
          :key="`clip:${clip.clip_id}`"
          class="cb-card cb-card-clip glass-card"
          :class="{ busy: runningCardId === `clip:${clip.clip_id}`, stale: isClipStale(clip.clip_id) }"
          :style="cardStyle(`clip:${clip.clip_id}`, 320)"
        >
          <span class="cb-port cb-port-in" />
          <header
            class="cb-card-head"
            @pointerdown.stop="startCardDrag(`clip:${clip.clip_id}`, $event)"
          >
            <span class="cb-card-badge clip">{{ clip.track }}</span>
            <strong class="cb-card-title">{{ clip.clip_id }}</strong>
            <span class="cb-spec-tag">{{ clip.width }}×{{ clip.height }} · {{ clip.frames }}f</span>
            <span v-if="clipKeyframeRelPath(clip.clip_id)" class="cb-kf-pill" title="已定版 M_A 首帧图，出视频将优先锁定此构图与比例">🖼 首帧</span>
            <span v-if="isClipStale(clip.clip_id)" class="cb-stale-tag" title="参考图或比例尺提示词已校准，建议重新生成">⚠ 待重绘</span>
            <span v-else-if="clipHasApproved(clip.clip_id)" class="cb-ok-dot" title="已定版">✓</span>
          </header>

          <div class="cb-card-body">
            <div class="cb-media-box video" :class="{ portrait: clip.height > clip.width }">
              <div
                v-if="clipVideoUrl(clip.clip_id) && clipKeyframeUrl(clip.clip_id)"
                class="cb-view-toggle"
                @pointerdown.stop
              >
                <button
                  type="button"
                  class="cb-vt-btn"
                  :class="{ active: effectiveClipViewMode(clip.clip_id) === 'keyframe' }"
                  @click="setClipViewMode(clip.clip_id, 'keyframe')"
                >
                  🖼 首帧
                </button>
                <button
                  type="button"
                  class="cb-vt-btn"
                  :class="{ active: effectiveClipViewMode(clip.clip_id) === 'video' }"
                  @click="setClipViewMode(clip.clip_id, 'video')"
                >
                  🎬 视频
                </button>
              </div>
              <video
                v-if="effectiveClipViewMode(clip.clip_id) === 'video' && clipVideoUrl(clip.clip_id)"
                :src="clipVideoUrl(clip.clip_id)"
                controls
                preload="metadata"
                class="cb-video"
              />
              <img
                v-else-if="clipKeyframeUrl(clip.clip_id)"
                :src="clipKeyframeUrl(clip.clip_id)"
                :alt="`${clip.clip_id} 首帧`"
                class="cb-thumb"
                draggable="false"
              />
              <div v-else class="cb-placeholder">
                <span>尚未生成视频 ({{ renderStage }})</span>
                <span v-if="missingRefIdsForClip(clip).length > 0" class="cb-warn-text">
                  缺定版参考图：{{ missingRefIdsForClip(clip).join(", ") }}
                </span>
              </div>

              <div v-if="clipCandidates(clip.clip_id).length > 1" class="cb-cand-bar">
                <button
                  type="button"
                  class="cb-mini-btn"
                  @click="cycleClipCandidate(clip.clip_id, -1)"
                >
                  ◀
                </button>
                <span class="cb-cand-label">
                  抽卡 {{ (selectedClipCandidateIdx[clip.clip_id] || 0) + 1 }}/{{ clipCandidates(clip.clip_id).length }}
                </span>
                <button
                  type="button"
                  class="cb-mini-btn"
                  @click="cycleClipCandidate(clip.clip_id, 1)"
                >
                  ▶
                </button>
              </div>
            </div>

            <div class="cb-narration-row" @pointerdown.stop>
              <span class="cb-narration-label">🎙 旁白</span>
              <input
                v-model="clip.narration_zh"
                type="text"
                class="cb-narration-input"
                placeholder="中文旁白/台词（留空=纯环境音）"
              />
              <button
                type="button"
                class="cb-mini-btn accent"
                :disabled="!bridgeOnline || !projectRoot.trim() || !clip.narration_zh || !clip.narration_zh.trim() || !!runningCardId"
                title="使用本机 D 盘 Kokoro 离线配音（0 显存）生成 WAV 旁白并测算时长"
                @click="onGenerateClipNarration(clip)"
              >
                {{ runningCardId === `tts:${clip.clip_id}` ? "配音中..." : "🎙 配音" }}
              </button>
            </div>

            <div v-if="clipAudioUrl(clip.clip_id)" class="cb-audio-strip" @pointerdown.stop>
              <audio
                :src="clipAudioUrl(clip.clip_id)"
                controls
                preload="metadata"
                class="cb-mini-audio"
              />
              <span v-if="clipAudioMeta[clip.clip_id]" class="cb-audio-dur">
                {{ clipAudioMeta[clip.clip_id].duration_sec.toFixed(1) }}s
              </span>
              <button
                v-if="clipAudioMeta[clip.clip_id] && clipAudioMeta[clip.clip_id].recommended_frames > clip.frames"
                type="button"
                class="cb-mini-btn primary"
                title="语音时长超过当前镜头帧数，一键按实测语速校准帧数"
                @click="applyRecommendedFrames(clip)"
              >
                ⏱ 校准 {{ Math.ceil(clipAudioMeta[clip.clip_id].recommended_frames / 24) }}s
              </button>
            </div>

            <p class="cb-prompt-preview" :title="clip.prompt_zh || clip.prompt">
              {{ (clip.prompt_zh || clip.prompt || "").slice(0, 78) }}
            </p>

            <div class="cb-card-actions">
              <button
                type="button"
                class="cb-mini-btn accent"
                :disabled="!bridgeOnline || !projectRoot.trim() || !!runningCardId"
                title="先用旗舰生图模型合成构图与比例 100% 正确的首帧，满意后再驱动视频"
                @click="onClickGenerateClipKeyframe(clip)"
              >
                {{
                  runningCardId === `kf:${clip.clip_id}`
                    ? "出首帧..."
                    : clipKeyframeRelPath(clip.clip_id)
                      ? "🏆 重抽首帧"
                      : "🏆 生成首帧"
                }}
              </button>
              <button
                v-if="prevClipVideoRelPath(clip.clip_id)"
                type="button"
                class="cb-mini-btn"
                :disabled="!bridgeOnline || !projectRoot.trim() || !!runningCardId"
                title="用 FFmpeg 抽取上一镜已渲染视频的最后一帧作为本镜首帧，实现无跳切连贯"
                @click="onExtractPrevLastFrame(clip)"
              >
                {{ runningCardId === `ext:${clip.clip_id}` ? "抽尾帧..." : "⏮ 接上镜尾帧" }}
              </button>
              <button
                v-if="clipKeyframeRelPath(clip.clip_id)"
                type="button"
                class="cb-mini-btn"
                :class="{ accent: editingKfClipId === clip.clip_id }"
                :disabled="!bridgeOnline || !projectRoot.trim() || !!runningCardId"
                title="使用 Qwen-Edit 4步极速原地微调当前首帧（自动备份旧版）"
                @click="toggleEditKeyframeDrawer(clip.clip_id)"
              >
                {{ runningCardId === `edkf:${clip.clip_id}` ? "修首帧..." : "✏ 4步修首帧" }}
              </button>
              <button
                type="button"
                class="cb-mini-btn primary"
                :disabled="!bridgeOnline || !projectRoot.trim() || !!runningCardId"
                @click="onClickGenerateSingleClip(clip)"
              >
                {{
                  runningCardId === `clip:${clip.clip_id}`
                    ? "渲染中..."
                    : clipKeyframeRelPath(clip.clip_id)
                      ? "▶ 首帧驱动"
                      : "▶ 抽卡/重抽"
                }}
              </button>
              <button
                v-if="activeClipCandidateRelPath(clip.clip_id)"
                type="button"
                class="cb-mini-btn accent"
                :disabled="!bridgeOnline || !projectRoot.trim() || !!runningCardId"
                @click="onApproveClip(clip.clip_id)"
              >
                ✓ 设为定版
              </button>
              <button
                type="button"
                class="cb-mini-btn"
                @click="$emit('edit-clip-prompt', clip.clip_id)"
              >
                编辑词
              </button>
              <button
                v-if="!clip.prompt_zh && clip.prompt"
                type="button"
                class="cb-mini-btn accent"
                :disabled="zhBackfillRunning || !aiConfig || !aiConfig.apiKey"
                @click="onSingleBackfillZh('clip', clip.clip_id)"
              >
                🌐 译中文
              </button>
            </div>

            <div v-if="editingKfClipId === clip.clip_id" class="cb-kf-edit-bar" @pointerdown.stop>
              <input
                v-model="editingKfPromptZh"
                type="text"
                class="cb-narration-input"
                placeholder="中文修首帧指令，例如：把麻雀移到屋檐右侧，加上一根发光金羽"
                @keyup.enter="onRunEditClipKeyframe(clip)"
              />
              <button
                type="button"
                class="cb-mini-btn primary"
                :disabled="!editingKfPromptZh.trim() || !!runningCardId"
                @click="onRunEditClipKeyframe(clip)"
              >
                执行
              </button>
            </div>
          </div>
          <span class="cb-port cb-port-out rough-cut-port" />
        </section>

        <!-- 卡片 5：粗剪成片 (Rough Cut) -->
        <section
          v-if="layout.cards.rough_cut"
          class="cb-card cb-card-roughcut glass-card"
          :class="{ busy: roughCutRunning }"
          :style="cardStyle('rough_cut', 380)"
        >
          <span class="cb-port cb-port-in rough-cut-port" />
          <header
            class="cb-card-head"
            @pointerdown.stop="startCardDrag('rough_cut', $event)"
          >
            <span class="cb-card-badge roughcut">粗剪成片</span>
            <strong class="cb-card-title">06_export/rough_cut_preview.mp4</strong>
            <span class="cb-spec-tag">{{ readyClipRelPaths.length }}/{{ activeClips.length }} 镜就绪</span>
          </header>

          <div class="cb-card-body">
            <div class="cb-media-box roughcut-video">
              <video
                v-if="roughCutVideoUrl"
                :src="roughCutVideoUrl"
                controls
                preload="metadata"
                class="cb-video"
              />
              <div v-else class="cb-placeholder">
                <span>尚未拼接粗剪成片</span>
                <span>按分镜顺序无损拼接已生成的镜头，无需等待全集渲染完成即可随时预览节奏。</span>
              </div>
            </div>

            <div class="cb-tts-bar" @pointerdown.stop>
              <select v-model.number="narrationSpeakerId" class="cb-stage-select cb-tts-sel" aria-label="本地离线旁白音色">
                <option v-for="vp in narrationVoicePresets" :key="vp.id" :value="vp.speakerId">
                  {{ vp.label }}
                </option>
              </select>
              <select v-model.number="narrationSpeed" class="cb-stage-select cb-tts-spd" aria-label="旁白语速">
                <option :value="0.9">0.9× 舒缓</option>
                <option :value="1.0">1.0× 标准</option>
                <option :value="1.1">1.1× 紧凑</option>
                <option :value="1.2">1.2× 快节奏</option>
              </select>
              <button
                type="button"
                class="cb-mini-btn accent"
                :disabled="!bridgeOnline || !projectRoot.trim() || batchRunning || !!runningCardId || narratedClips.length === 0"
                title="用本机 D 盘 Kokoro 离线批量合成所有含旁白镜头的 WAV 并自动校准帧数"
                @click="onBatchGenerateAllNarrations"
              >
                🎙 全集配音 ({{ narratedClips.length }})
              </button>
            </div>

            <div class="cb-card-actions">
              <button
                type="button"
                class="cb-mini-btn primary"
                :disabled="!bridgeOnline || !projectRoot.trim() || roughCutRunning || readyClipRelPaths.length === 0"
                title="一键输出带旁白粗剪 MP4 + 毫秒级 SRT 字幕 + 剪映 12.2 / 达芬奇 FCPXML 多轨工程至 05_post_package/"
                @click="onExportPostPackage"
              >
                {{ roughCutRunning ? "导出中..." : `📦 导出剪映剪辑包 (${readyClipRelPaths.length}镜)` }}
              </button>
              <button
                type="button"
                class="cb-mini-btn"
                :disabled="!bridgeOnline || !projectRoot.trim() || roughCutRunning || readyClipRelPaths.length === 0"
                @click="onBuildRoughCut(false)"
              >
                🎬 无损拼接
              </button>
              <button
                type="button"
                class="cb-mini-btn accent"
                :disabled="!bridgeOnline || !projectRoot.trim() || roughCutRunning || readyClipRelPaths.length === 0"
                title="将全部定版镜头 2× 超分至 2K 后无损拼接输出至 06_export/rough_cut_2k.mp4"
                @click="onBuildRoughCut(true)"
              >
                ✨ 2K超分
              </button>
            </div>

            <div v-if="mediaScan.post_package" class="cb-post-pkg-hint">
              ✓ 剪映剪辑包已就绪：<code>05_post_package/timeline.fcpxml</code> · <code>subtitles.srt</code> · <code>rough_cut_narrated.mp4</code>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import Vue, { type PropType } from "vue";

import {
  applyNarrationToH3Prompt,
  enforceCharacterTurnaroundPrompt,
} from "./agentParser";
import {
  VISUAL_STYLE_PRESETS,
  applyVisualStyleToPrompt,
  compileCleanVideoPromptForH3,
  createVisualStyleFromPreset,
  resolveCharacterFaceLockRef,
  sortAssetsForFaceFirstGeneration,
  type CharacterFaceLockRef,
  type VisualStylePresetId,
} from "./visualStyle";
import {
  buildAutoCanvasLayout,
  clampZoom,
  computeCanvasGroupHeaders,
  computeCanvasStageBounds,
  computeCanvasStructureKey,
  computeFitViewport,
  computeReferenceWires,
  mergeCanvasLayout,
  type CanvasGroupHeader,
  type CanvasLayoutState,
  type CanvasWire,
} from "./canvasLayout";
import {
  DEFAULT_COMFY_BRIDGE_URL,
  NARRATION_VOICE_PRESETS,
  VIDEO_RESOLUTION_PRESETS,
  applyVideoResolutionPresetToClips,
  buildMediaUrl,
  loadSavedParentDir,
  loadSavedProjectRoot,
  pingBridge,
  pollJobUntilDone,
  requestApproveAsset,
  requestApproveClip,
  requestEditClipKeyframe,
  requestExportPostPackage,
  requestExtractLastFrame,
  requestGenerateAsset,
  requestGenerateClip,
  requestGenerateClipKeyframe,
  requestGenerateNarration,
  requestPickDirectory,
  requestRoughCut,
  requestSaveProject,
  runSerialQueue,
  saveProjectRoot,
  scanProjectMedia,
  type KeyframeEngine,
  type PostPackageClipItem,
  type ProjectMediaScan,
} from "./comfyBridge";
import {
  buildOfficialEditUserMessage,
  getOfficialEditSystemPrompt,
  sanitizeCompiledPromptForEngine,
} from "./modelPromptCompiler";
import { buildScopedManifest } from "./exporter";
import { clearAssetStale, clearClipStale } from "./pipelineValve";
import { autoBindClipRefAssets, matchVisualAssetsForClip } from "./preflight";
import { startAssetWorkshopSession } from "./promptBridge";
import { REF2VA_MAX_REFS, type ManifestAsset } from "./schema";
import {
  batchBackfillMissingZh,
  syncSingleItemEnToZh,
  type DirectorAIConfig,
  type DirectorClip,
  type DirectorScene,
  type DirectorWorkspaceState,
} from "./state";

export default Vue.extend({
  name: "DirectorCanvasBoard",
  props: {
    state: {
      type: Object as PropType<DirectorWorkspaceState>,
      required: true,
    },
    activeUnitId: {
      type: String as PropType<string | null>,
      default: null,
    },
    activeAssets: {
      type: Array as PropType<ManifestAsset[]>,
      required: true,
    },
    activeClips: {
      type: Array as PropType<DirectorClip[]>,
      required: true,
    },
    activeScenes: {
      type: Array as PropType<DirectorScene[]>,
      required: true,
    },
    aiConfig: {
      type: Object as PropType<DirectorAIConfig | null>,
      default: null,
    },
  },
  data() {
    return {
      layout: mergeCanvasLayout(
        this.state.canvas_layout,
        this.activeAssets,
        this.activeClips,
      ) as CanvasLayoutState,
      bridgeUrl: DEFAULT_COMFY_BRIDGE_URL,
      bridgeOnline: false as boolean,
      bridgeStatusDetail: "点击重新检测本机 ComfyUI (127.0.0.1:8188)" as string,
      projectRoot: (
        this.state.local_project_root ||
        loadSavedProjectRoot(this.state.project_id) ||
        (loadSavedParentDir() && this.state.project_id
          ? `${loadSavedParentDir().replace(/[\\/]+$/, "")}\\${this.state.project_id}`
          : "")
      ) as string,
      mediaScan: { project_root: "", assets: {}, clips: {}, rough_cut: null } as ProjectMediaScan,
      mediaCacheBust: Date.now() as number,
      isFullscreen: false as boolean,
      roughCutRunning: false as boolean,
      selectedCandidateIdx: {} as Record<string, number>,
      selectedClipCandidateIdx: {} as Record<string, number>,
      assetResolution: "2560x1440" as "2560x1440" | "2048x2048" | "1920x1088",
      videoResolutionPresets: VIDEO_RESOLUTION_PRESETS,
      renderStage: "previz" as "previz" | "final" | "ultra",
      keyframeEngine: "flux2_dev" as KeyframeEngine,
      videoEngine: "minimax_h3" as "minimax_h3" | "wan22_i2v",
      clipViewMode: {} as Record<string, "keyframe" | "video">,
      editingKfClipId: "" as string,
      editingKfPromptZh: "" as string,
      narrationVoicePresets: NARRATION_VOICE_PRESETS,
      narrationSpeakerId: 58 as number,
      narrationSpeed: 1.0 as number,
      clipAudioMeta: {} as Record<string, { duration_sec: number; recommended_frames: number }>,
      scanning: false as boolean,
      savingProject: false as boolean,
      pickingRootDir: false as boolean,
      runningCardId: "" as string,
      batchRunning: false as boolean,
      batchAbortRequested: false as boolean,
      batchProgressText: "" as string,
      zhBackfillRunning: false as boolean,
      zhBackfillProgress: "" as string,
      visualStylePresets: VISUAL_STYLE_PRESETS,
      noticeText: "" as string,
      noticeKind: "info" as "info" | "ok" | "warn" | "danger",
      isPanning: false as boolean,
      panOrigin: { x: 0, y: 0, vpX: 0, vpY: 0 },
      draggingCardId: "" as string,
      dragOrigin: { x: 0, y: 0, cardX: 0, cardY: 0 },
    };
  },
  computed: {
    canvasStructureKey(): string {
      return computeCanvasStructureKey(this.activeAssets, this.activeClips);
    },
    stageBounds(): { width: number; height: number } {
      return computeCanvasStageBounds(this.layout.cards);
    },
    groupHeaders(): CanvasGroupHeader[] {
      return computeCanvasGroupHeaders(
        this.layout.cards,
        this.activeAssets,
        this.activeClips,
        this.activeScenes,
      );
    },
    assetTypeCounts(): Record<"character" | "scene" | "prop" | "voice", number> {
      const counts = { character: 0, scene: 0, prop: 0, voice: 0 };
      for (const a of this.activeAssets) {
        if (a.type in counts) {
          counts[a.type] += 1;
        }
      }
      return counts;
    },
    approvedVisualAssetCount(): number {
      return this.allVisualAssets.filter((a) => this.assetHasApproved(a.asset_id)).length;
    },
    sceneTableRows(): Array<{
      scene_id: string;
      title: string;
      script: string;
      snippet: string;
      locked: boolean;
      needs_update: boolean;
      totalClips: number;
      doneClips: number;
    }> {
      return this.activeScenes.map((sc) => {
        const sceneClips = this.activeClips.filter((c) => c.scene_id === sc.scene_id);
        const doneClips = sceneClips.filter((c) => Boolean(this.clipVideoRelPath(c.clip_id))).length;
        const clean = (sc.script || "").replace(/\s+/g, " ").trim();
        return {
          scene_id: sc.scene_id,
          title: sc.title || sc.scene_id,
          script: sc.script || "",
          snippet: clean.length > 72 ? `${clean.slice(0, 72)}…` : clean || "（空）",
          locked: Boolean(sc.locked),
          needs_update: Boolean(sc.needs_update),
          totalClips: sceneClips.length,
          doneClips,
        };
      });
    },
    wires(): CanvasWire[] {
      return computeReferenceWires(this.layout.cards, this.activeAssets, this.activeClips);
    },
    stageTransformStyle(): Record<string, string> {
      const { x, y, zoom } = this.layout.viewport;
      return {
        transform: `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) scale(${zoom})`,
      };
    },
    gridStyle(): Record<string, string> {
      const { x, y, zoom } = this.layout.viewport;
      const step = Math.max(12, Math.round(28 * zoom));
      return {
        backgroundSize: `${step}px ${step}px`,
        backgroundPosition: `${Math.round(x)}px ${Math.round(y)}px`,
      };
    },
    allVisualAssets(): ManifestAsset[] {
      const visual = this.activeAssets.filter((a) => a.type !== "voice");
      return sortAssetsForFaceFirstGeneration(visual);
    },
    staleVisualAssets(): ManifestAsset[] {
      const staleSet = new Set(this.state.stale_asset_ids || []);
      const targets = this.activeAssets.filter(
        (a) => a.type !== "voice" && (staleSet.has(a.asset_id) || !this.assetHasApproved(a.asset_id)),
      );
      return staleSet.size > 0 ? sortAssetsForFaceFirstGeneration(targets) : [];
    },
    staleClips(): DirectorClip[] {
      const staleSet = new Set(this.state.stale_clip_ids || []);
      if (staleSet.size === 0) return [];
      return this.activeClips.filter((c) => staleSet.has(c.clip_id));
    },
    missingVisualAssets(): ManifestAsset[] {
      const missing = this.activeAssets.filter(
        (a) => a.type !== "voice" && !this.assetHasApproved(a.asset_id),
      );
      return sortAssetsForFaceFirstGeneration(missing);
    },
    missingClips(): DirectorClip[] {
      return this.activeClips.filter((c) => !this.clipHasApproved(c.clip_id));
    },
    currentVideoPresetKey(): string {
      const first = this.activeClips[0];
      if (!first) return "";
      const key = `${first.width}x${first.height}`;
      return this.videoResolutionPresets.some((p) => p.key === key) ? key : "";
    },
    readyClipRelPaths(): string[] {
      return this.activeClips
        .map((c) => {
          const entry = this.mediaScan.clips?.[c.clip_id];
          if (entry) {
            const approved =
              (this.renderStage === "final" ? entry.final : entry.previz) ||
              entry.final ||
              entry.previz;
            if (approved) return approved;
          }
          return this.clipVideoRelPath(c.clip_id);
        })
        .filter((p): p is string => Boolean(p));
    },
    roughCutVideoUrl(): string {
      const targetRel = this.mediaScan.post_package?.mp4 || this.mediaScan.rough_cut;
      if (!this.bridgeOnline || !this.projectRoot.trim() || !targetRel) return "";
      return buildMediaUrl(
        this.projectRoot.trim(),
        targetRel,
        this.bridgeUrl,
        this.mediaCacheBust,
      );
    },
    missingZhCount(): number {
      const aCount = this.activeAssets.filter((a) => !a.prompt_zh?.trim() && Boolean(a.prompt?.trim())).length;
      const cCount = this.activeClips.filter((c) => !c.prompt_zh?.trim() && Boolean(c.prompt?.trim())).length;
      return aCount + cCount;
    },
    narratedClips(): DirectorClip[] {
      return this.activeClips.filter((c) => Boolean(c.narration_zh && c.narration_zh.trim()));
    },
  },
  watch: {
    "state.project_id"(newId: string) {
      const parent = loadSavedParentDir();
      this.projectRoot =
        this.state.local_project_root ||
        loadSavedProjectRoot(newId) ||
        (parent && newId ? `${parent.replace(/[\\/]+$/, "")}\\${newId}` : "");
      this.mediaScan = { project_root: "", assets: {}, clips: {}, rough_cut: null };
      this.syncLayoutFromProps();
      if (this.bridgeOnline && this.projectRoot.trim()) {
        this.onScanProject();
      }
    },
    "state.local_project_root"(newRoot: string) {
      if (newRoot && newRoot.trim() && newRoot.trim() !== this.projectRoot.trim()) {
        this.projectRoot = newRoot.trim();
        if (this.bridgeOnline) {
          this.onScanProject();
        }
      }
    },
    canvasStructureKey(newKey: string, oldKey: string) {
      if (newKey && newKey !== oldKey) {
        this.syncLayoutFromProps(true);
      }
    },
    activeAssets() {
      this.syncLayoutFromProps();
    },
    activeClips() {
      this.syncLayoutFromProps();
    },
  },
  mounted(): void {
    window.addEventListener("pointermove", this.onGlobalPointerMove);
    window.addEventListener("pointerup", this.onGlobalPointerUp);
    window.addEventListener("keydown", this.onCanvasKeydown);
    window.addEventListener("director-asset-imported", this.onCanvasAssetImported as EventListener);
    // Auto-sync layout if list view added/removed/re-grouped assets or clips since last visit
    const currentKey = this.canvasStructureKey;
    if (this.layout.structure_key !== currentKey) {
      this.syncLayoutFromProps(true);
    }
    this.refreshBridgePing();
  },
  beforeDestroy(): void {
    window.removeEventListener("pointermove", this.onGlobalPointerMove);
    window.removeEventListener("pointerup", this.onGlobalPointerUp);
    window.removeEventListener("keydown", this.onCanvasKeydown);
    window.removeEventListener("director-asset-imported", this.onCanvasAssetImported as EventListener);
  },
  methods: {
    onCanvasAssetImported(event: Event): void {
      const detail = (event as CustomEvent)?.detail;
      if (!detail || detail.projectId !== this.state.project_id) return;
      if (this.bridgeOnline && this.projectRoot.trim()) {
        this.onScanProject();
      }
    },
    onOpenAssetInWorkshop(asset: ManifestAsset, targetTab: "assistant" | "concept"): void {
      startAssetWorkshopSession(
        {
          projectId: this.state.project_id,
          projectTitle: this.state.title || this.state.project_id,
          projectRoot: this.projectRoot.trim(),
          assetId: asset.asset_id,
          assetName: asset.name || asset.asset_id,
          assetType: asset.type,
          promptZh: asset.prompt_zh || "",
          promptEn: asset.prompt || "",
        },
        targetTab,
      );
    },
    setNotice(text: string, kind: "info" | "ok" | "warn" | "danger" = "info"): void {
      this.noticeText = text;
      this.noticeKind = kind;
    },
    syncLayoutFromProps(forceRearrange = false): void {
      const currentKey = this.canvasStructureKey;
      const shouldRearrange =
        forceRearrange ||
        (Boolean(this.layout.structure_key) && this.layout.structure_key !== currentKey);
      if (shouldRearrange) {
        this.layout = {
          viewport: this.layout.viewport || { x: 24, y: 24, zoom: 0.72 },
          cards: buildAutoCanvasLayout(this.activeAssets, this.activeClips),
          structure_key: currentKey,
        };
        this.emitLayout();
      } else {
        const merged = mergeCanvasLayout(
          this.state.canvas_layout || this.layout,
          this.activeAssets,
          this.activeClips,
        );
        merged.structure_key = currentKey;
        this.layout = merged;
      }
    },
    emitLayout(): void {
      this.$emit("update-layout", JSON.parse(JSON.stringify(this.layout)) as CanvasLayoutState);
    },
    cardStyle(cardId: string, width: number): Record<string, string> {
      const pos = this.layout.cards[cardId] || { x: 40, y: 60 };
      return {
        transform: `translate3d(${Math.round(pos.x)}px, ${Math.round(pos.y)}px, 0)`,
        width: `${width}px`,
      };
    },
    onViewportPointerDown(event: PointerEvent): void {
      if (event.button !== 0 && event.button !== 1) return;
      this.isPanning = true;
      this.panOrigin = {
        x: event.clientX,
        y: event.clientY,
        vpX: this.layout.viewport.x,
        vpY: this.layout.viewport.y,
      };
    },
    startCardDrag(cardId: string, event: PointerEvent): void {
      if (event.button !== 0) return;
      const pos = this.layout.cards[cardId] || { x: 0, y: 0 };
      this.draggingCardId = cardId;
      this.dragOrigin = {
        x: event.clientX,
        y: event.clientY,
        cardX: pos.x,
        cardY: pos.y,
      };
    },
    onGlobalPointerMove(event: PointerEvent): void {
      if (this.draggingCardId) {
        const dx = (event.clientX - this.dragOrigin.x) / this.layout.viewport.zoom;
        const dy = (event.clientY - this.dragOrigin.y) / this.layout.viewport.zoom;
        this.$set(this.layout.cards, this.draggingCardId, {
          x: Math.round(this.dragOrigin.cardX + dx),
          y: Math.round(this.dragOrigin.cardY + dy),
        });
        return;
      }
      if (this.isPanning) {
        this.layout.viewport.x = Math.round(this.panOrigin.vpX + (event.clientX - this.panOrigin.x));
        this.layout.viewport.y = Math.round(this.panOrigin.vpY + (event.clientY - this.panOrigin.y));
      }
    },
    onGlobalPointerUp(): void {
      if (this.draggingCardId || this.isPanning) {
        this.draggingCardId = "";
        this.isPanning = false;
        this.emitLayout();
      }
    },
    onViewportWheel(event: WheelEvent): void {
      const el = this.$refs.viewportEl as HTMLElement | undefined;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cursorX = event.clientX - rect.left;
      const cursorY = event.clientY - rect.top;
      const oldZoom = this.layout.viewport.zoom;
      const factor = event.deltaY < 0 ? 1.1 : 0.9;
      const newZoom = clampZoom(oldZoom * factor);
      if (newZoom === oldZoom) return;

      const stageX = (cursorX - this.layout.viewport.x) / oldZoom;
      const stageY = (cursorY - this.layout.viewport.y) / oldZoom;
      this.layout.viewport = {
        zoom: newZoom,
        x: Math.round(cursorX - stageX * newZoom),
        y: Math.round(cursorY - stageY * newZoom),
      };
      this.emitLayout();
    },
    adjustZoom(delta: number): void {
      this.layout.viewport.zoom = clampZoom(this.layout.viewport.zoom + delta);
      this.emitLayout();
    },
    onAutoArrange(): void {
      this.layout.cards = buildAutoCanvasLayout(this.activeAssets, this.activeClips);
      this.layout.structure_key = this.canvasStructureKey;
      this.onFitView();
    },
    onFitView(): void {
      const el = this.$refs.viewportEl as HTMLElement | undefined;
      const width = el?.clientWidth || 1280;
      const height = el?.clientHeight || 720;
      this.layout.viewport = computeFitViewport(this.layout.cards, width, height);
      this.emitLayout();
    },
    toggleFullscreen(): void {
      this.isFullscreen = !this.isFullscreen;
      this.$nextTick(() => this.onFitView());
    },
    onCanvasKeydown(event: KeyboardEvent): void {
      if (event.key === "Escape" && this.isFullscreen) {
        this.isFullscreen = false;
      }
    },
    clipAudioUrl(clipId: string): string {
      const rel = this.mediaScan.clips?.[clipId]?.audio;
      if (!rel || !this.projectRoot.trim()) return "";
      return buildMediaUrl(this.projectRoot, rel, this.bridgeUrl, this.mediaCacheBust);
    },
    applyRecommendedFrames(clip: DirectorClip): void {
      const meta = this.clipAudioMeta[clip.clip_id];
      if (!meta) return;
      clip.frames = meta.recommended_frames;
      this.setNotice(
        `✓ 已按实测旁白时长 (${meta.duration_sec.toFixed(1)}s) 将 ${clip.clip_id} 帧数校准为 ${meta.recommended_frames} 帧`,
        "ok",
      );
    },
    async onGenerateClipNarration(clip: DirectorClip): Promise<void> {
      const text = (clip.narration_zh || "").trim();
      if (!text || !this.bridgeOnline || !this.projectRoot.trim()) return;
      this.runningCardId = `tts:${clip.clip_id}`;
      try {
        const res = await requestGenerateNarration(
          {
            project_root: this.projectRoot.trim(),
            clip_id: clip.clip_id,
            text,
            speaker_id: this.narrationSpeakerId,
            speed: this.narrationSpeed,
            fps: 24,
          },
          this.bridgeUrl,
        );
        this.$set(this.clipAudioMeta, clip.clip_id, {
          duration_sec: res.duration_sec,
          recommended_frames: res.recommended_frames,
        });
        await this.onScanProject();
        const overHint =
          res.recommended_frames > clip.frames
            ? `（建议点「⏱ 校准」升至 ${res.recommended_frames} 帧以防截断）`
            : "";
        this.setNotice(`✓ ${clip.clip_id} 离线旁白生成完毕（${res.duration_sec.toFixed(1)}s）${overHint}`, "ok");
      } catch (err) {
        this.setNotice(`本地配音失败：${err instanceof Error ? err.message : String(err)}`, "danger");
        throw err;
      } finally {
        this.runningCardId = "";
      }
    },
    async onBatchGenerateAllNarrations(): Promise<void> {
      const targets = [...this.narratedClips];
      if (targets.length === 0 || !this.bridgeOnline || !this.projectRoot.trim()) return;
      this.batchRunning = true;
      this.batchAbortRequested = false;
      let syncedCount = 0;
      try {
        const res = await runSerialQueue(
          targets,
          async (clip, idx) => {
            this.batchProgressText = `本地离线配音 ${idx + 1}/${targets.length}：${clip.clip_id}`;
            await this.onGenerateClipNarration(clip);
            const meta = this.clipAudioMeta[clip.clip_id];
            if (meta && meta.recommended_frames > clip.frames) {
              clip.frames = meta.recommended_frames;
              syncedCount += 1;
            }
          },
          { shouldAbort: () => this.batchAbortRequested },
        );
        this.setNotice(
          `✓ 全集离线旁白完成 ${res.completed}/${targets.length} 镜${syncedCount > 0 ? `，已自动校准 ${syncedCount} 镜帧数` : ""}`,
          "ok",
        );
      } finally {
        this.batchRunning = false;
        this.batchProgressText = "";
      }
    },
    async onExportPostPackage(): Promise<void> {
      if (!this.bridgeOnline || !this.projectRoot.trim()) return;
      const items: PostPackageClipItem[] = [];
      for (const clip of this.activeClips) {
        const entry = this.mediaScan.clips?.[clip.clip_id];
        const videoRel =
          entry?.final ||
          entry?.previz ||
          (entry?.final_candidates && entry.final_candidates[entry.final_candidates.length - 1]) ||
          (entry?.previz_candidates && entry.previz_candidates[entry.previz_candidates.length - 1]) ||
          "";
        if (!videoRel) continue;
        items.push({
          clip_id: clip.clip_id,
          video_rel_path: videoRel,
          audio_rel_path: entry?.audio || null,
          narration_zh: (clip.narration_zh || "").trim(),
        });
      }
      if (items.length === 0) {
        this.setNotice("尚无已生成的镜头视频，无法导出剪辑包", "warn");
        return;
      }
      this.roughCutRunning = true;
      try {
        const firstClip = this.activeClips[0];
        this.setNotice(`正在打包 ${items.length} 条镜头（带声粗剪 MP4 + SRT 字幕 + 剪映 12.2 FCPXML）...`, "info");
        const res = await requestExportPostPackage(
          {
            project_root: this.projectRoot.trim(),
            project_title: this.state.title || this.state.project_id,
            fps: 24,
            width: firstClip?.width || 576,
            height: firstClip?.height || 1024,
            clips: items,
          },
          this.bridgeUrl,
        );
        await this.onScanProject();
        this.setNotice(
          `✓ 剪映剪辑包已导出至 05_post_package/（${res.clip_count} 镜 · ${res.total_duration_sec.toFixed(1)}s），剪映 12.2 直接导入 timeline.fcpxml 与 subtitles.srt 即可！`,
          "ok",
        );
      } catch (err) {
        this.setNotice(`导出剪辑包失败：${err instanceof Error ? err.message : String(err)}`, "danger");
      } finally {
        this.roughCutRunning = false;
      }
    },
    async onBuildRoughCut(upscale2k = false): Promise<void> {
      if (!this.bridgeOnline || !this.projectRoot.trim()) return;
      const paths = this.readyClipRelPaths;
      if (paths.length === 0) {
        this.setNotice("当前尚无已生成的镜头视频，请先生成至少 1 条分镜视频", "warn");
        return;
      }
      this.roughCutRunning = true;
      try {
        if (upscale2k) {
          this.setNotice(`正在将 ${paths.length} 条镜头 2× 超分至 2K 并拼接，请稍候...`, "info");
        }
        const res = await requestRoughCut(
          {
            project_root: this.projectRoot.trim(),
            clip_rel_paths: paths,
            output_filename: upscale2k ? "rough_cut_2k.mp4" : "rough_cut_preview.mp4",
            upscale_2k: upscale2k,
          },
          this.bridgeUrl,
        );
        await this.onScanProject();
        this.setNotice(
          upscale2k
            ? `2K 超分粗剪完成（共 ${res.included_count} 镜）→ ${res.output_rel_path}`
            : `粗剪拼接完成（共 ${res.included_count} 镜）→ ${res.output_rel_path}`,
          "ok",
        );
      } catch (err) {
        this.setNotice(`粗剪拼接失败：${err instanceof Error ? err.message : String(err)}`, "danger");
      } finally {
        this.roughCutRunning = false;
      }
    },
    onProjectRootChange(): void {
      const clean = this.projectRoot.trim();
      saveProjectRoot(this.state.project_id, clean);
      this.$emit("update-project-root", clean);
      if (this.bridgeOnline && clean) {
        this.onScanProject();
      }
    },
    async onPickCanvasProjectRoot(): Promise<void> {
      if (!this.bridgeOnline || this.pickingRootDir) return;
      this.pickingRootDir = true;
      try {
        const res = await requestPickDirectory(
          { initial_dir: this.projectRoot.trim(), title: "选择项目工程目录" },
          this.bridgeUrl,
        );
        if (!res.cancelled && res.selected_dir) {
          this.projectRoot = res.selected_dir;
          this.onProjectRootChange();
        }
      } catch (err) {
        this.setNotice(`打开文件夹选择框失败：${err instanceof Error ? err.message : String(err)}`, "danger");
      } finally {
        this.pickingRootDir = false;
      }
    },
    async refreshBridgePing(): Promise<void> {
      const res = await pingBridge(this.bridgeUrl);
      this.bridgeOnline = res.online;
      if (res.online) {
        this.bridgeStatusDetail = `Bridge v${res.version || "1.0"} · 引擎: ${(res.engines || []).join(", ")} · 运行中 ${res.queueRunning || 0} / 排队 ${res.queuePending || 0}`;
        if (this.projectRoot.trim()) {
          await this.onScanProject();
        }
      } else {
        this.bridgeStatusDetail = `未检测到本机 ComfyUI (${res.error || "离线"})，请启动 ComfyUI 并确认已挂载 director_json_parser`;
      }
    },
    async onScanProject(): Promise<void> {
      if (!this.bridgeOnline || !this.projectRoot.trim()) return;
      this.scanning = true;
      try {
        this.mediaScan = await scanProjectMedia(this.projectRoot.trim(), this.bridgeUrl);
        this.mediaCacheBust = Date.now();
        this.setNotice(
          `已同步磁盘：${Object.keys(this.mediaScan.assets).length} 个资产，${Object.keys(this.mediaScan.clips).length} 个视频`,
          "ok",
        );
      } catch (err) {
        this.setNotice(`扫描项目目录失败：${err instanceof Error ? err.message : String(err)}`, "danger");
      } finally {
        this.scanning = false;
      }
    },
    assetHasApproved(assetId: string): boolean {
      return Boolean(this.mediaScan.assets?.[assetId]?.approved);
    },
    assetCandidates(assetId: string): string[] {
      return this.mediaScan.assets?.[assetId]?.candidates || [];
    },
    activeCandidateRelPath(assetId: string): string | null {
      const list = this.assetCandidates(assetId);
      if (list.length === 0) return null;
      const idx = Math.max(0, Math.min(list.length - 1, this.selectedCandidateIdx[assetId] || 0));
      return list[idx] || null;
    },
    cycleCandidate(assetId: string, delta: number): void {
      const list = this.assetCandidates(assetId);
      if (list.length === 0) return;
      const curr = this.selectedCandidateIdx[assetId] || 0;
      const next = (curr + delta + list.length) % list.length;
      this.$set(this.selectedCandidateIdx, assetId, next);
    },
    assetPreviewUrl(assetId: string): string {
      if (!this.bridgeOnline || !this.projectRoot.trim()) return "";
      const entry = this.mediaScan.assets?.[assetId];
      if (!entry) return "";
      const chosen =
        this.selectedCandidateIdx[assetId] !== undefined
          ? this.activeCandidateRelPath(assetId)
          : entry.approved || this.activeCandidateRelPath(assetId);
      if (!chosen) return "";
      return buildMediaUrl(this.projectRoot.trim(), chosen, this.bridgeUrl, this.mediaCacheBust);
    },
    clipHasApproved(clipId: string): boolean {
      const entry = this.mediaScan.clips?.[clipId];
      if (!entry) return false;
      return Boolean(this.renderStage === "final" ? entry.final : entry.previz);
    },
    clipCandidates(clipId: string): string[] {
      const entry = this.mediaScan.clips?.[clipId];
      if (!entry) return [];
      return (this.renderStage === "final" ? entry.final_candidates : entry.previz_candidates) || [];
    },
    activeClipCandidateRelPath(clipId: string): string | null {
      const list = this.clipCandidates(clipId);
      if (list.length === 0) return null;
      const idx = Math.max(0, Math.min(list.length - 1, this.selectedClipCandidateIdx[clipId] || 0));
      return list[idx] || null;
    },
    cycleClipCandidate(clipId: string, delta: number): void {
      const list = this.clipCandidates(clipId);
      if (list.length === 0) return;
      const curr = this.selectedClipCandidateIdx[clipId] || 0;
      const next = (curr + delta + list.length) % list.length;
      this.$set(this.selectedClipCandidateIdx, clipId, next);
    },
    clipKeyframeRelPath(clipId: string): string | null {
      const entry = this.mediaScan.clips?.[clipId];
      if (!entry) return null;
      return entry.keyframe || (entry.keyframe_candidates && entry.keyframe_candidates[entry.keyframe_candidates.length - 1]) || null;
    },
    clipKeyframeUrl(clipId: string): string {
      if (!this.bridgeOnline || !this.projectRoot.trim()) return "";
      const rel = this.clipKeyframeRelPath(clipId);
      if (!rel) return "";
      return buildMediaUrl(this.projectRoot.trim(), rel, this.bridgeUrl, this.mediaCacheBust);
    },
    clipVideoRelPath(clipId: string): string | null {
      const entry = this.mediaScan.clips?.[clipId];
      if (!entry) return null;
      if (this.selectedClipCandidateIdx[clipId] !== undefined) {
        const cand = this.activeClipCandidateRelPath(clipId);
        if (cand) return cand;
      }
      return (
        (this.renderStage !== "previz" ? entry.final || entry.previz : entry.previz || entry.final) ||
        this.activeClipCandidateRelPath(clipId)
      );
    },
    clipVideoUrl(clipId: string): string {
      if (!this.bridgeOnline || !this.projectRoot.trim()) return "";
      const rel = this.clipVideoRelPath(clipId);
      if (!rel) return "";
      return buildMediaUrl(this.projectRoot.trim(), rel, this.bridgeUrl, this.mediaCacheBust);
    },
    onApplyVideoResolutionPreset(event: Event): void {
      const key = (event.target as HTMLSelectElement).value;
      const count = applyVideoResolutionPresetToClips(this.activeClips, key);
      this.setNotice(`已一键将 ${count} 条分镜分辨率同步为 ${key}`, "ok");
    },
    async onSaveOrInitProjectToDisk(): Promise<void> {
      if (!this.bridgeOnline || !this.projectRoot.trim()) return;
      this.savingProject = true;
      try {
        const manifest = buildScopedManifest(this.state, "all");
        const scriptMd = [
          `# ${this.state.title || this.state.project_id}`,
          "",
          ...(this.state.scenes || []).map((s) => `## ${s.scene_id} · ${s.title}\n\n${s.script}`),
        ].join("\n\n");
        const res = await requestSaveProject(
          {
            project_root: this.projectRoot.trim(),
            manifest: manifest as unknown as Record<string, unknown>,
            script_md: scriptMd,
          },
          this.bridgeUrl,
        );
        saveProjectRoot(this.state.project_id, res.project_root);
        this.setNotice(`工程目录与 project_manifest.json / script.md 已落盘：${res.project_root}`, "ok");
        await this.onScanProject();
      } catch (err) {
        this.setNotice(`工程写盘失败：${err instanceof Error ? err.message : String(err)}`, "danger");
      } finally {
        this.savingProject = false;
      }
    },
    async onApproveClip(clipId: string): Promise<void> {
      const candidate = this.activeClipCandidateRelPath(clipId);
      if (!candidate || !this.projectRoot.trim()) return;
      try {
        await requestApproveClip(
          {
            project_root: this.projectRoot.trim(),
            clip_id: clipId,
            candidate_rel_path: candidate,
            render_stage: this.renderStage === "previz" ? "previz" : "final",
          },
          this.bridgeUrl,
        );
        await this.onScanProject();
        this.setNotice(`已将 ${clipId} 当前抽卡设为 ${this.renderStage} 定版`, "ok");
      } catch (err) {
        this.setNotice(`分镜定版失败：${err instanceof Error ? err.message : String(err)}`, "danger");
      }
    },
    missingRefIdsForClip(clip: DirectorClip): string[] {
      return (clip.ref_asset_ids || []).filter((id) => !this.assetHasApproved(id));
    },
    hasDetailAsset(assetId: string): boolean {
      const detailId = `${assetId.replace(/_detail$/i, "")}_detail`;
      return this.activeAssets.some((a) => a.asset_id === detailId);
    },
    faceLockForAsset(asset: ManifestAsset): CharacterFaceLockRef | null {
      return resolveCharacterFaceLockRef(asset, this.mediaScan.assets);
    },
    onCanvasStylePresetChange(event: Event): void {
      const presetId = (event.target as HTMLSelectElement).value as VisualStylePresetId;
      this.$emit("update-visual-style", createVisualStyleFromPreset(presetId));
    },
    isAssetStale(assetId: string): boolean {
      return Boolean(this.state.stale_asset_ids?.includes(assetId));
    },
    isClipStale(clipId: string): boolean {
      return Boolean(this.state.stale_clip_ids?.includes(clipId));
    },
    onClickGenerateSingleAsset(asset: ManifestAsset): void {
      this.onGenerateSingleAsset(asset).catch(() => {
        // Error already displayed in canvas notice bar
      });
    },
    onClickGenerateClipKeyframe(clip: DirectorClip): void {
      this.onGenerateClipKeyframe(clip).catch(() => {
        // Error already displayed in canvas notice bar
      });
    },
    onClickGenerateSingleClip(clip: DirectorClip): void {
      this.onGenerateSingleClip(clip).catch(() => {
        // Error already displayed in canvas notice bar
      });
    },
    async onGenerateClipKeyframe(clip: DirectorClip): Promise<void> {
      if (!this.bridgeOnline || !this.projectRoot.trim()) return;
      this.runningCardId = `kf:${clip.clip_id}`;
      try {
        const rawClipPrompt = (clip.prompt || clip.prompt_zh || "").trim();
        if (!rawClipPrompt) throw new Error(`分镜 ${clip.clip_id} 提示词为空`);
        const refIds = clip.ref_asset_ids || [];
        const refRelPaths = refIds
          .map((id) => this.mediaScan.assets?.[id]?.approved)
          .filter((p): p is string => Boolean(p));
        const refAssets = refIds
          .map((id) => this.activeAssets.find((a) => a.asset_id === id))
          .filter((a): a is ManifestAsset => Boolean(a));
        // Strip audio sections for still-frame M_A keyframe synthesis
        const visualOnly = rawClipPrompt
          .replace(/^integrated_multimodal_description:\s*/i, "")
          .split(/\boverall_soundscape\s*:/i)[0]
          .trim();
        const kfPrompt = compileCleanVideoPromptForH3(visualOnly, {
          refAssets,
          style: this.state.visual_style,
          hasKeyframe: false,
        });
        const submitted = await requestGenerateClipKeyframe(
          {
            project_root: this.projectRoot.trim(),
            clip_id: clip.clip_id,
            engine: this.keyframeEngine,
            prompt: `Cinematic still film frame, single frozen moment of the opening shot: ${kfPrompt}`,
            width: clip.width,
            height: clip.height,
            ref_rel_paths: refRelPaths,
            auto_approve: true,
          },
          this.bridgeUrl,
        );
        const kfEngineLabel = this.keyframeEngine === "flux2_dev" ? "FLUX.2 [dev]" : "MiniMax-H3";
        this.setNotice(`已提交分镜 ${clip.clip_id} 首帧（${kfEngineLabel}），等待本机 3090 Ti 完成...`, "info");
        const job = await pollJobUntilDone(submitted.prompt_id, {
          baseUrl: this.bridgeUrl,
          shouldAbort: () => this.batchAbortRequested,
        });
        if (job.status === "error") {
          throw new Error(job.error || "首帧关键帧生成失败");
        }
        await this.onScanProject();
        this.$set(this.clipViewMode, clip.clip_id, "keyframe");
        this.setNotice(`✓ 分镜 ${clip.clip_id} 首帧已定版！可点击「✏ 4步修首帧」或「▶ 首帧驱动」出视频`, "ok");
      } catch (err) {
        this.setNotice(`首帧生成失败：${err instanceof Error ? err.message : String(err)}`, "danger");
        throw err;
      } finally {
        this.runningCardId = "";
      }
    },
    effectiveClipViewMode(clipId: string): "keyframe" | "video" {
      const explicit = this.clipViewMode[clipId];
      if (explicit === "keyframe" && this.clipKeyframeUrl(clipId)) return "keyframe";
      if (explicit === "video" && this.clipVideoUrl(clipId)) return "video";
      if (this.clipVideoUrl(clipId)) return "video";
      return "keyframe";
    },
    setClipViewMode(clipId: string, mode: "keyframe" | "video"): void {
      this.$set(this.clipViewMode, clipId, mode);
    },
    prevClipVideoRelPath(clipId: string): string {
      const idx = this.activeClips.findIndex((c) => c.clip_id === clipId);
      if (idx <= 0) return "";
      const prevClip = this.activeClips[idx - 1];
      if (!prevClip) return "";
      const entry = this.mediaScan.clips?.[prevClip.clip_id];
      if (entry?.approved) return entry.approved;
      if (entry?.candidates && entry.candidates.length > 0) {
        return entry.candidates[entry.candidates.length - 1];
      }
      return "";
    },
    toggleEditKeyframeDrawer(clipId: string): void {
      if (this.editingKfClipId === clipId) {
        this.editingKfClipId = "";
        this.editingKfPromptZh = "";
      } else {
        this.editingKfClipId = clipId;
        this.editingKfPromptZh = "";
      }
    },
    async onExtractPrevLastFrame(clip: DirectorClip): Promise<void> {
      const srcVideo = this.prevClipVideoRelPath(clip.clip_id);
      if (!srcVideo || !this.bridgeOnline || !this.projectRoot.trim()) return;
      this.runningCardId = `ext:${clip.clip_id}`;
      try {
        await requestExtractLastFrame(
          {
            project_root: this.projectRoot.trim(),
            source_video_rel_path: srcVideo,
            target_clip_id: clip.clip_id,
          },
          this.bridgeUrl,
        );
        await this.onScanProject();
        this.$set(this.clipViewMode, clip.clip_id, "keyframe");
        this.setNotice(`✓ 已抽取上一镜尾帧作为 ${clip.clip_id} 首帧，可直接驱动连续镜头！`, "ok");
      } catch (err) {
        this.setNotice(`抽尾帧失败：${err instanceof Error ? err.message : String(err)}`, "danger");
      } finally {
        this.runningCardId = "";
      }
    },
    async onRunEditClipKeyframe(clip: DirectorClip): Promise<void> {
      const rawZh = this.editingKfPromptZh.trim();
      if (!rawZh || !this.bridgeOnline || !this.projectRoot.trim()) return;
      this.runningCardId = `edkf:${clip.clip_id}`;
      try {
        let compiledPrompt = rawZh;
        if (this.aiConfig && this.aiConfig.baseUrl && this.aiConfig.model) {
          try {
            const headers: Record<string, string> = { "Content-Type": "application/json" };
            if (this.aiConfig.apiKey && this.aiConfig.apiKey.trim()) {
              headers.Authorization = `Bearer ${this.aiConfig.apiKey.trim()}`;
            }
            const resp = await fetch(`${this.aiConfig.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
              method: "POST",
              headers,
              body: JSON.stringify({
                model: this.aiConfig.model,
                temperature: 0.4,
                messages: [
                  { role: "system", content: getOfficialEditSystemPrompt() },
                  { role: "user", content: buildOfficialEditUserMessage(rawZh) },
                ],
              }),
            });
            const data = await resp.json();
            const rawEn = String(data?.choices?.[0]?.message?.content || "").trim();
            if (resp.ok && rawEn) {
              compiledPrompt = sanitizeCompiledPromptForEngine("flux2_dev", rawEn) || rawZh;
            }
          } catch {
            compiledPrompt = rawZh;
          }
        }
        const submitted = await requestEditClipKeyframe(
          {
            project_root: this.projectRoot.trim(),
            clip_id: clip.clip_id,
            prompt: compiledPrompt,
            prompt_zh: rawZh,
          },
          this.bridgeUrl,
        );
        this.setNotice(`正在使用 Qwen-Edit 4步极速微调 ${clip.clip_id} 首帧...`, "info");
        const job = await pollJobUntilDone(submitted.prompt_id, {
          baseUrl: this.bridgeUrl,
          shouldAbort: () => this.batchAbortRequested,
        });
        if (job.status === "error") {
          throw new Error(job.error || "4步修首帧失败");
        }
        await this.onScanProject();
        this.$set(this.clipViewMode, clip.clip_id, "keyframe");
        this.editingKfClipId = "";
        this.editingKfPromptZh = "";
        this.setNotice(`✓ ${clip.clip_id} 首帧微调完成（旧版已自动备份到 _history）！`, "ok");
      } catch (err) {
        this.setNotice(`修首帧失败：${err instanceof Error ? err.message : String(err)}`, "danger");
      } finally {
        this.runningCardId = "";
      }
    },
    async onGenerateSingleAsset(asset: ManifestAsset): Promise<void> {
      if (!this.bridgeOnline || !this.projectRoot.trim()) return;
      this.runningCardId = `asset:${asset.asset_id}`;
      try {
        const rawPrompt = (asset.prompt || asset.prompt_zh || "").trim();
        if (!rawPrompt) throw new Error(`资产 ${asset.asset_id} 提示词为空`);
        const turnaroundPrompt = enforceCharacterTurnaroundPrompt(asset.type, asset.asset_id, rawPrompt);
        const promptText = applyVisualStyleToPrompt(turnaroundPrompt, this.state.visual_style, asset.type);
        const faceLock = this.faceLockForAsset(asset);
        const isDetailPortrait = asset.type === "character" && /_detail$/i.test(asset.asset_id);
        const [widthStr, heightStr] = this.assetResolution.split("x");
        const width = isDetailPortrait && this.assetResolution === "2560x1440" ? 2048 : Number(widthStr) || 2560;
        const height = isDetailPortrait && this.assetResolution === "2560x1440" ? 2048 : Number(heightStr) || 1440;
        const submitted = await requestGenerateAsset(
          {
            project_root: this.projectRoot.trim(),
            asset_id: asset.asset_id,
            prompt: promptText,
            width,
            height,
            ref_rel_paths: faceLock ? [faceLock.refRelPath] : [],
            auto_approve: !this.assetHasApproved(asset.asset_id),
          },
          this.bridgeUrl,
        );
        this.setNotice(
          faceLock
            ? `已提交资产 ${asset.asset_id}（已挂锁脸参考 ${faceLock.partnerAssetId}），等待 3090 Ti 完成...`
            : `已提交资产 ${asset.asset_id}（M_A），等待本机 3090 Ti 完成...`,
          "info",
        );
        const job = await pollJobUntilDone(submitted.prompt_id, {
          baseUrl: this.bridgeUrl,
          shouldAbort: () => this.batchAbortRequested,
        });
        if (job.status === "error") {
          throw new Error(job.error || "ComfyUI 生成失败");
        }
        await this.onScanProject();
        clearAssetStale(this.state, asset.asset_id);
        const cands = this.assetCandidates(asset.asset_id);
        if (cands.length > 0) {
          this.$set(this.selectedCandidateIdx, asset.asset_id, cands.length - 1);
        }
        this.setNotice(`资产 ${asset.asset_id} 已完成并同步画布`, "ok");
      } catch (err) {
        this.setNotice(`资产生成失败：${err instanceof Error ? err.message : String(err)}`, "danger");
        throw err;
      } finally {
        this.runningCardId = "";
      }
    },
    async onApproveAsset(assetId: string): Promise<void> {
      const candidate = this.activeCandidateRelPath(assetId);
      if (!candidate || !this.projectRoot.trim()) return;
      try {
        await requestApproveAsset(
          {
            project_root: this.projectRoot.trim(),
            asset_id: assetId,
            candidate_rel_path: candidate,
          },
          this.bridgeUrl,
        );
        await this.onScanProject();
        this.setNotice(`已将 ${assetId} 设为定版资产`, "ok");
      } catch (err) {
        this.setNotice(`定版失败：${err instanceof Error ? err.message : String(err)}`, "danger");
      }
    },
    async onGenerateSingleClip(clip: DirectorClip): Promise<void> {
      if (!this.bridgeOnline || !this.projectRoot.trim()) return;
      this.runningCardId = `clip:${clip.clip_id}`;
      try {
        const rawClipPrompt = (clip.prompt || clip.prompt_zh || "").trim();
        if (!rawClipPrompt) throw new Error(`分镜 ${clip.clip_id} 提示词为空`);
        let boundIds = (clip.ref_asset_ids || []).filter((id) => Boolean(this.mediaScan.assets?.[id]?.approved));
        let refRelPaths = boundIds
          .map((id) => this.mediaScan.assets?.[id]?.approved)
          .filter((p): p is string => Boolean(p));
        if (refRelPaths.length === 0) {
          // 自动兜底：按分镜提示词从已定版的磁盘资产中智能匹配并回写挂载，避免因清理旧资产后空引用阻断
          const approvedAssets = this.activeAssets.filter(
            (a) => a.type !== "voice" && Boolean(this.mediaScan.assets?.[a.asset_id]?.approved),
          );
          if (approvedAssets.length > 0) {
            const matchedIds = matchVisualAssetsForClip(
              clip,
              approvedAssets,
              Math.min(4, REF2VA_MAX_REFS[this.state.hardware_tier]),
            );
            if (matchedIds.length > 0) {
              this.$set(clip, "ref_asset_ids", matchedIds);
              boundIds = matchedIds;
              refRelPaths = matchedIds
                .map((id) => this.mediaScan.assets?.[id]?.approved)
                .filter((p): p is string => Boolean(p));
            }
          }
        }
        // Keyframe-first lock: if an approved M_A keyframe exists, put it first as reference image 1!
        const keyframeRel = this.clipKeyframeRelPath(clip.clip_id);
        const hasKeyframe = Boolean(keyframeRel);
        const finalRefRelPaths = keyframeRel ? [keyframeRel, ...refRelPaths].slice(0, 9) : refRelPaths;
        if (finalRefRelPaths.length === 0) {
          throw new Error(`分镜 ${clip.clip_id} 缺少已定版的视觉参考图，请先生成并定版关联资产`);
        }
        const refAssets = boundIds
          .map((id) => this.activeAssets.find((a) => a.asset_id === id))
          .filter((a): a is ManifestAsset => Boolean(a));
        const cleanVideoPrompt = compileCleanVideoPromptForH3(rawClipPrompt, {
          refAssets,
          style: this.state.visual_style,
          hasKeyframe,
        });
        const promptText = applyNarrationToH3Prompt(cleanVideoPrompt, clip.narration_zh);
        const voiceRel = clip.voice_ref_asset_id
          ? this.mediaScan.assets?.[clip.voice_ref_asset_id]?.approved || null
          : null;
        const submitted = await requestGenerateClip(
          {
            project_root: this.projectRoot.trim(),
            clip_id: clip.clip_id,
            prompt: promptText,
            width: clip.width,
            height: clip.height,
            frames: clip.frames,
            ref_rel_paths: finalRefRelPaths,
            voice_rel_path: voiceRel,
            render_stage: this.renderStage,
            video_engine: this.videoEngine,
            use_candidate_path: true,
            auto_approve: !this.clipHasApproved(clip.clip_id),
          },
          this.bridgeUrl,
        );
        const stageLabel =
          this.renderStage === "ultra"
            ? "Ref2VA 25步极致无损"
            : this.renderStage === "final"
              ? "Ref2VA 20步精修"
              : "Ref2VA PDD 8步抽卡";
        this.setNotice(
          `已提交分镜 ${clip.clip_id}（${stageLabel}${hasKeyframe ? " · 已锁首帧" : ""}），渲染中...`,
          "info",
        );
        const job = await pollJobUntilDone(submitted.prompt_id, {
          baseUrl: this.bridgeUrl,
          shouldAbort: () => this.batchAbortRequested,
        });
        if (job.status === "error") {
          throw new Error(job.error || "ComfyUI 视频渲染失败");
        }
        await this.onScanProject();
        clearClipStale(this.state, clip.clip_id);
        const takes = this.clipCandidates(clip.clip_id);
        if (takes.length > 0) {
          this.$set(this.selectedClipCandidateIdx, clip.clip_id, takes.length - 1);
        }
        this.$set(this.clipViewMode, clip.clip_id, "video");
        this.setNotice(`分镜 ${clip.clip_id} 抽卡完成（共 ${takes.length || 1} 版）`, "ok");
      } catch (err) {
        this.setNotice(`分镜渲染失败：${err instanceof Error ? err.message : String(err)}`, "danger");
        throw err;
      } finally {
        this.runningCardId = "";
      }
    },
    async onBatchGenerateStaleAssets(): Promise<void> {
      const targets = [...this.staleVisualAssets];
      if (targets.length === 0) return;
      this.batchRunning = true;
      this.batchAbortRequested = false;
      const res = await runSerialQueue(
        targets,
        async (asset) => {
          await this.onGenerateSingleAsset(asset);
        },
        {
          shouldAbort: () => this.batchAbortRequested,
          onProgress: ({ current, total }) => {
            this.batchProgressText = `${current}/${total}`;
          },
        },
      );
      this.batchRunning = false;
      this.batchProgressText = "";
      if (res.aborted) {
        this.setNotice(`已停止待更新资产重绘，已完成 ${res.completed} 项`, "warn");
      } else if (res.failedIndex !== null) {
        this.setNotice(`待更新资产重绘在第 ${res.failedIndex + 1} 项中止：${res.error}`, "danger");
      } else {
        this.setNotice(`全部 ${res.completed} 项待更新资产已重绘完成（历史候选安全归档）`, "ok");
      }
    },
    async onBatchGenerateStaleClips(): Promise<void> {
      const targets = [...this.staleClips];
      if (targets.length === 0) return;
      this.batchRunning = true;
      this.batchAbortRequested = false;
      const res = await runSerialQueue(
        targets,
        async (clip) => {
          await this.onGenerateSingleClip(clip);
        },
        {
          shouldAbort: () => this.batchAbortRequested,
          onProgress: ({ current, total }) => {
            this.batchProgressText = `${current}/${total}`;
          },
        },
      );
      this.batchRunning = false;
      this.batchProgressText = "";
      if (res.aborted) {
        this.setNotice(`已停止待更新分镜重绘，已完成 ${res.completed} 镜`, "warn");
      } else if (res.failedIndex !== null) {
        this.setNotice(`待更新分镜重绘在第 ${res.failedIndex + 1} 镜中止：${res.error}`, "danger");
      } else {
        this.setNotice(`全部 ${res.completed} 个待更新分镜已重新渲染完成`, "ok");
      }
    },
    async onBatchGenerateAssets(): Promise<void> {
      const targets = [...this.allVisualAssets];
      if (targets.length === 0) return;
      this.batchRunning = true;
      this.batchAbortRequested = false;
      const res = await runSerialQueue(
        targets,
        async (asset) => {
          await this.onGenerateSingleAsset(asset);
        },
        {
          shouldAbort: () => this.batchAbortRequested,
          onProgress: ({ current, total }) => {
            this.batchProgressText = `${current}/${total}`;
          },
        },
      );
      this.batchRunning = false;
      this.batchProgressText = "";
      if (res.aborted) {
        this.setNotice(`已停止资产批跑，已完成 ${res.completed} 项`, "warn");
      } else if (res.failedIndex !== null) {
        this.setNotice(`资产批跑在第 ${res.failedIndex + 1} 项中止：${res.error}`, "danger");
      } else {
        this.setNotice(`全部 ${res.completed} 项视觉资产已生成完毕（历史候选均已保留，可翻页挑选定版）`, "ok");
      }
    },
    async onBatchGenerateClips(): Promise<void> {
      const targets = [...this.activeClips];
      if (targets.length === 0) return;
      // 批跑前自动为尚未挂载参考图的 Ref2VA 镜头匹配已定版资产，并同步连线显示
      const approvedIds = new Set(
        this.activeAssets
          .filter((a) => a.type !== "voice" && Boolean(this.mediaScan.assets?.[a.asset_id]?.approved))
          .map((a) => a.asset_id),
      );
      if (approvedIds.size > 0) {
        const bound = autoBindClipRefAssets(this.state, { approvedAssetIds: approvedIds });
        if (bound.boundCount > 0) {
          this.setNotice(`已自动为 ${bound.boundCount} 个分镜挂载对应已定版参考图，开始渲染...`, "info");
        }
      }
      this.batchRunning = true;
      this.batchAbortRequested = false;
      const res = await runSerialQueue(
        targets,
        async (clip) => {
          await this.onGenerateSingleClip(clip);
        },
        {
          shouldAbort: () => this.batchAbortRequested,
          onProgress: ({ current, total }) => {
            this.batchProgressText = `${current}/${total}`;
          },
        },
      );
      this.batchRunning = false;
      this.batchProgressText = "";
      if (res.aborted) {
        this.setNotice(`已停止分镜批跑，已完成 ${res.completed} 镜`, "warn");
      } else if (res.failedIndex !== null) {
        this.setNotice(`分镜批跑在第 ${res.failedIndex + 1} 镜中止：${res.error}`, "danger");
      } else {
        this.setNotice(`全部 ${res.completed} 镜已渲染完成（历史抽卡版本均已保留）`, "ok");
      }
    },
    onAbortQueue(): void {
      this.batchAbortRequested = true;
      this.setNotice("正在停止队列，当前步骤结束后将不再提交后续任务...", "warn");
    },
    async onSingleBackfillZh(itemType: "asset" | "clip", itemId: string): Promise<void> {
      if (!this.aiConfig?.apiKey) {
        this.setNotice("请先在右上角「配置 AI 模型」填入 API Key 再翻译中文", "warn");
        return;
      }
      this.zhBackfillRunning = true;
      this.zhBackfillProgress = "1/1";
      try {
        const res = await syncSingleItemEnToZh(this.state, itemType, itemId, this.aiConfig);
        if (res.ok) {
          this.setNotice(`已补齐 ${itemId} 的中文描述`, "ok");
        } else {
          this.setNotice(res.error || "翻译失败", "danger");
        }
      } finally {
        this.zhBackfillRunning = false;
        this.zhBackfillProgress = "";
      }
    },
    async onBatchBackfillZh(): Promise<void> {
      if (!this.aiConfig?.apiKey) {
        this.setNotice("请先在右上角「配置 AI 模型」填入 API Key 再批量补齐中文", "warn");
        return;
      }
      this.zhBackfillRunning = true;
      this.zhBackfillProgress = "0/0";
      try {
        const res = await batchBackfillMissingZh(this.state, this.aiConfig, {
          itemType: "all",
          scope: this.activeUnitId ? "active_unit" : "all",
          onProgress: ({ current, total }) => {
            this.zhBackfillProgress = `${current}/${total}`;
          },
        });
        this.setNotice(
          res.failedIds.length > 0
            ? `已补齐 ${res.syncedCount} 条中文，${res.failedIds.length} 条失败`
            : `已为全部 ${res.syncedCount} 条缺失项补齐中文描述`,
          res.failedIds.length > 0 ? "warn" : "ok",
        );
      } finally {
        this.zhBackfillRunning = false;
        this.zhBackfillProgress = "";
      }
    },
  },
});
</script>

<style scoped>
.DirectorCanvasBoard {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1;
  width: 100%;
  min-height: 0;
  gap: 8px;
}

.DirectorCanvasBoard.fullscreen {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100vh;
  margin: 0;
  padding: 10px;
  z-index: 80;
  background: #090d16;
  box-sizing: border-box;
}

.cb-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 6px 12px;
  border-radius: 12px;
  z-index: 5;
}

.cb-toolbar-left,
.cb-toolbar-right {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.cb-conn-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid rgba(255, 255, 255, 0.14);
}
.cb-conn-pill.online {
  background: rgba(16, 185, 129, 0.16);
  color: #34d399;
  border-color: rgba(52, 211, 153, 0.35);
}
.cb-conn-pill.offline {
  background: rgba(148, 163, 184, 0.14);
  color: var(--text-muted, #94a3b8);
}
.cb-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
}

.cb-root-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}
.cb-root-label {
  opacity: 0.8;
  white-space: nowrap;
}
.cb-root-input {
  width: 240px;
  padding: 4px 8px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(15, 23, 42, 0.28);
  color: inherit;
  font-size: 12px;
}

.cb-stage-select {
  padding: 4px 8px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(15, 23, 42, 0.35);
  color: inherit;
  font-size: 12px;
}

.cb-btn {
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  font-size: 12px;
  cursor: pointer;
}
.cb-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.14);
}
.cb-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
.cb-btn.accent {
  border-color: rgba(56, 189, 248, 0.45);
  background: rgba(56, 189, 248, 0.16);
}
.cb-btn.danger {
  border-color: rgba(248, 113, 113, 0.5);
  background: rgba(248, 113, 113, 0.18);
  color: #fca5a5;
}
.cb-btn.icon {
  padding: 3px 8px;
  font-weight: 700;
}

.cb-zoom-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.cb-zoom-val {
  min-width: 40px;
  text-align: center;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.cb-notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  border-radius: 10px;
  font-size: 12px;
}
.cb-notice.info {
  background: rgba(56, 189, 248, 0.14);
  border: 1px solid rgba(56, 189, 248, 0.3);
}
.cb-notice.ok {
  background: rgba(16, 185, 129, 0.15);
  border: 1px solid rgba(16, 185, 129, 0.35);
}
.cb-notice.warn {
  background: rgba(245, 158, 11, 0.16);
  border: 1px solid rgba(245, 158, 11, 0.35);
}
.cb-notice.danger {
  background: rgba(239, 68, 68, 0.16);
  border: 1px solid rgba(239, 68, 68, 0.4);
}
.cb-notice-close {
  background: transparent;
  border: none;
  color: inherit;
  cursor: pointer;
}

.cb-viewport {
  position: relative;
  flex: 1;
  min-height: 520px;
  overflow: hidden;
  border-radius: 14px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(10, 14, 24, 0.42);
  cursor: grab;
  user-select: none;
}
.cb-viewport.panning {
  cursor: grabbing;
}

.cb-grid-bg {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-image: radial-gradient(rgba(148, 163, 184, 0.22) 1px, transparent 1px);
}

.cb-stage {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: 0 0;
  will-change: transform;
}

.cb-wires-svg {
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: none;
  overflow: visible;
}

.cb-wire {
  fill: none;
  stroke-width: 2;
  opacity: 0.72;
}
.cb-wire.visual {
  stroke: #38bdf8;
}
.cb-wire.voice {
  stroke: #fbbf24;
  stroke-dasharray: 6 4;
}
.cb-wire.rough_cut {
  stroke: #34d399;
  opacity: 0.65;
}

.cb-card {
  position: absolute;
  top: 0;
  left: 0;
  border-radius: 12px;
  border: 1px solid rgba(148, 163, 184, 0.26);
  background: rgba(15, 23, 42, 0.76);
  backdrop-filter: blur(12px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.26);
  display: flex;
  flex-direction: column;
  overflow: visible;
}
.cb-card.busy {
  border-color: rgba(56, 189, 248, 0.75);
  box-shadow: 0 0 0 2px rgba(56, 189, 248, 0.25);
}

.cb-card-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.16);
  cursor: move;
}

.cb-card-badge {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 6px;
  text-transform: uppercase;
  background: rgba(148, 163, 184, 0.22);
}
.cb-card-badge.spec {
  background: rgba(139, 92, 246, 0.26);
  color: #c4b5fd;
}
.cb-card-badge.script {
  background: rgba(59, 130, 246, 0.26);
  color: #93c5fd;
}
.cb-card-badge.type-character {
  background: rgba(236, 72, 153, 0.24);
  color: #f9a8d4;
}
.cb-card-badge.type-scene {
  background: rgba(16, 185, 129, 0.24);
  color: #6ee7b7;
}
.cb-card-badge.type-prop {
  background: rgba(245, 158, 11, 0.24);
  color: #fcd34d;
}
.cb-card-badge.type-voice {
  background: rgba(251, 191, 36, 0.24);
  color: #fde68a;
}
.cb-card-badge.clip {
  background: rgba(14, 165, 233, 0.26);
  color: #7dd3fc;
}
.cb-card-badge.roughcut {
  background: rgba(16, 185, 129, 0.26);
  color: #6ee7b7;
}
.cb-media-box.roughcut-video {
  height: 210px;
}
.rough-cut-port {
  background: #34d399;
}

.cb-card-title {
  font-size: 12px;
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cb-spec-tag {
  font-size: 10px;
  opacity: 0.72;
  font-family: monospace;
}
.cb-ok-dot {
  color: #34d399;
  font-weight: 700;
  font-size: 12px;
}

.cb-card-body {
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cb-meta-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.cb-chip {
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.08);
}

.cb-brief-text {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  opacity: 0.88;
  max-height: 180px;
  overflow-y: auto;
  user-select: text;
}

.cb-script-list {
  max-height: 270px;
  overflow-y: auto;
}
.cb-scene-row {
  padding: 6px 8px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.04);
}
.cb-scene-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
}
.cb-mono {
  font-family: monospace;
  font-size: 11px;
  opacity: 0.75;
}
.cb-scene-title {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cb-scene-snippet {
  margin: 4px 0 0;
  font-size: 11px;
  opacity: 0.76;
  line-height: 1.4;
}

.cb-media-box {
  position: relative;
  width: 100%;
  height: 152px;
  border-radius: 8px;
  overflow: hidden;
  background: rgba(0, 0, 0, 0.32);
  display: flex;
  align-items: center;
  justify-content: center;
}
.cb-media-box.voice {
  height: 84px;
  padding: 8px;
}
.cb-media-box.video.portrait {
  height: 270px;
}
.cb-thumb {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.cb-video {
  width: 100%;
  height: 100%;
  object-fit: contain;
  background: #000;
  display: block;
}
.cb-narration-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.cb-narration-label {
  font-size: 11px;
  white-space: nowrap;
  color: #fde68a;
}
.cb-narration-input {
  flex: 1;
  min-width: 0;
  padding: 3px 6px;
  border-radius: 6px;
  border: 1px solid rgba(251, 191, 36, 0.3);
  background: rgba(15, 23, 42, 0.45);
  color: inherit;
  font-size: 11px;
}
.cb-audio {
  width: 100%;
}
.cb-placeholder {
  text-align: center;
  font-size: 11px;
  opacity: 0.7;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.cb-placeholder code {
  font-size: 10px;
  opacity: 0.85;
  word-break: break-all;
}
.cb-warn-text {
  color: #fbbf24;
}

.cb-cand-bar {
  position: absolute;
  bottom: 6px;
  left: 50%;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 6px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.65);
  font-size: 11px;
}

.cb-prompt-preview {
  margin: 0;
  font-size: 11px;
  line-height: 1.4;
  opacity: 0.82;
  min-height: 30px;
}

.cb-card-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.cb-mini-btn {
  padding: 3px 8px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  font-size: 11px;
  cursor: pointer;
}
.cb-mini-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.16);
}
.cb-mini-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
.cb-mini-btn.primary {
  background: rgba(56, 189, 248, 0.22);
  border-color: rgba(56, 189, 248, 0.5);
}
.cb-mini-btn.accent {
  background: rgba(16, 185, 129, 0.2);
  border-color: rgba(16, 185, 129, 0.48);
}

.cb-port {
  position: absolute;
  top: 42%;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #38bdf8;
  border: 2px solid #0f172a;
}
.cb-port-out {
  right: -5px;
}
.cb-port-in {
  left: -5px;
}

.cb-empty-hint {
  font-size: 12px;
  opacity: 0.68;
  padding: 12px 4px;
}

.cb-style-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
}

.cb-style-select {
  flex: 1;
  padding: 3px 6px;
  border-radius: 6px;
  border: 1px solid rgba(56, 189, 248, 0.35);
  background: rgba(15, 23, 42, 0.45);
  color: inherit;
  font-size: 11px;
}

.cb-facelock-bar {
  display: flex;
  align-items: center;
  gap: 6px;
}

.cb-facelock-pill {
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 6px;
}

.cb-facelock-pill.ok {
  background: rgba(16, 185, 129, 0.16);
  color: #6ee7b7;
  border: 1px solid rgba(16, 185, 129, 0.35);
}

.cb-facelock-pill.hint {
  background: rgba(245, 158, 11, 0.14);
  color: #fcd34d;
  border: 1px solid rgba(245, 158, 11, 0.3);
}

.cb-card.stale {
  border-color: rgba(251, 191, 36, 0.72);
  box-shadow: 0 0 0 1px rgba(251, 191, 36, 0.25);
}

.cb-stale-tag {
  font-size: 10.5px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(251, 191, 36, 0.18);
  color: #fbbf24;
  border: 1px solid rgba(251, 191, 36, 0.45);
  white-space: nowrap;
}

.cb-btn.warn {
  border-color: rgba(251, 191, 36, 0.5);
  background: rgba(251, 191, 36, 0.16);
  color: #fde68a;
}

.cb-group-banner {
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 12px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
  pointer-events: none;
  box-sizing: border-box;
  border: 1px solid rgba(148, 163, 184, 0.24);
  background: rgba(15, 23, 42, 0.72);
  color: #e2e8f0;
}

.cb-group-banner.asset_group {
  border-color: rgba(168, 85, 247, 0.42);
  background: rgba(88, 28, 135, 0.28);
  color: #e9d5ff;
}

.cb-group-banner.scene_group {
  border-color: rgba(56, 189, 248, 0.42);
  background: rgba(12, 74, 110, 0.34);
  color: #bae6fd;
}

.cb-group-count {
  font-family: "JetBrains Mono", monospace;
  font-size: 11px;
  opacity: 0.85;
}

.cb-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}

.cb-kpi-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 6px 4px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(15, 23, 42, 0.42);
}

.cb-kpi-cell.warn {
  border-color: rgba(251, 191, 36, 0.45);
  background: rgba(251, 191, 36, 0.12);
}

.cb-kpi-num {
  font-family: "JetBrains Mono", monospace;
  font-size: 13px;
  font-weight: 700;
  color: #f8fafc;
}

.cb-kpi-lbl {
  font-size: 10px;
  color: #94a3b8;
  margin-top: 2px;
}

.cb-asset-breakdown {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.cb-bd-pill {
  font-size: 10.5px;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid rgba(148, 163, 184, 0.25);
  background: rgba(30, 41, 59, 0.6);
  color: #cbd5e1;
}

.cb-bd-pill.type-character {
  border-color: rgba(236, 72, 153, 0.4);
  color: #f9a8d4;
}

.cb-bd-pill.type-scene {
  border-color: rgba(16, 185, 129, 0.4);
  color: #6ee7b7;
}

.cb-bd-pill.type-prop {
  border-color: rgba(245, 158, 11, 0.4);
  color: #fcd34d;
}

.cb-bd-pill.type-voice {
  border-color: rgba(56, 189, 248, 0.4);
  color: #7dd3fc;
}

.cb-style-summary {
  font-size: 11px;
  line-height: 1.45;
  color: #cbd5e1;
  padding: 6px 8px;
  border-radius: 7px;
  background: rgba(56, 189, 248, 0.08);
  border: 1px solid rgba(56, 189, 248, 0.2);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.cb-brief-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.cb-brief-label {
  font-size: 10.5px;
  font-weight: 600;
  color: #94a3b8;
}

.cb-brief-block .cb-brief-text {
  max-height: 130px;
  overflow-y: auto;
  margin: 0;
  padding-right: 4px;
}

.cb-script-table-wrap {
  max-height: 460px;
  overflow-y: auto;
  padding: 0 !important;
}

.cb-script-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11.5px;
}

.cb-script-table thead th {
  position: sticky;
  top: 0;
  z-index: 2;
  background: rgba(15, 23, 42, 0.94);
  color: #94a3b8;
  font-weight: 600;
  text-align: left;
  padding: 7px 8px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.25);
}

.cb-script-table tbody tr {
  border-bottom: 1px solid rgba(148, 163, 184, 0.12);
}

.cb-script-table tbody tr:nth-child(even) {
  background: rgba(15, 23, 42, 0.26);
}

.cb-script-table tbody td {
  padding: 7px 8px;
  vertical-align: top;
  color: #e2e8f0;
  line-height: 1.45;
}

.cb-td-title {
  font-weight: 600;
  color: #f8fafc;
}

.cb-td-script {
  color: #cbd5e1;
}

.cb-td-center {
  text-align: center;
  white-space: nowrap;
}

.cb-tbl-pill {
  display: inline-block;
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 999px;
}

.cb-tbl-pill.ok {
  background: rgba(16, 185, 129, 0.16);
  color: #34d399;
}

.cb-tbl-pill.warn {
  background: rgba(251, 191, 36, 0.16);
  color: #fbbf24;
}

.cb-tbl-pill.muted {
  background: rgba(148, 163, 184, 0.16);
  color: #94a3b8;
}

.cb-kf-pill {
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.18);
  color: #6ee7b7;
  border: 1px solid rgba(16, 185, 129, 0.4);
  white-space: nowrap;
}

.cb-view-toggle {
  position: absolute;
  top: 6px;
  left: 6px;
  z-index: 4;
  display: inline-flex;
  gap: 3px;
  padding: 2px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.78);
  border: 1px solid rgba(148, 163, 184, 0.25);
}

.cb-vt-btn {
  padding: 2px 7px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: #cbd5e1;
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
  &.active {
    background: rgba(56, 189, 248, 0.28);
    color: #e0f2fe;
  }
}

.cb-kf-edit-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  padding: 6px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.55);
  border: 1px solid rgba(56, 189, 248, 0.35);
}

.cb-audio-strip {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  padding: 4px 6px;
  border-radius: 8px;
  background: rgba(16, 185, 129, 0.1);
  border: 1px solid rgba(16, 185, 129, 0.28);
}

.cb-mini-audio {
  height: 24px;
  flex: 1;
  min-width: 110px;
}

.cb-audio-dur {
  font-size: 10.5px;
  font-weight: 600;
  color: #6ee7b7;
  white-space: nowrap;
}

.cb-tts-bar {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}

.cb-tts-sel {
  flex: 1;
  min-width: 140px;
}

.cb-tts-spd {
  width: 88px;
}

.cb-post-pkg-hint {
  margin-top: 6px;
  padding: 6px 8px;
  border-radius: 8px;
  font-size: 11px;
  line-height: 1.5;
  color: #a7f3d0;
  background: rgba(16, 185, 129, 0.14);
  border: 1px solid rgba(16, 185, 129, 0.35);
  word-break: break-all;
}
</style>
