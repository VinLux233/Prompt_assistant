# Prompt_assistant

**ComfyUI 本地级联提示词资产库引擎** — 面向游戏美术、概念设计与影视 VFX 管线的双轨正交级联提示词工作台。

---

## 核心特性

- **双轨正交级联架构**：
  - **规则一（支点专属发散）**：覆盖 8 大工业资产管线（角色资产、异形与生物、硬表面机甲与载具、武器与英雄道具、模块化建筑套件、植被与地质扫描、宏大场景与数字绘景、特效与流体元素），支持**多主体并发叠加**（如 `小女孩 + 巨龙 + 建立镜头` 同框串联）。
  - **规则二（全局通用词典）**：内置 6 大一级分类（`容貌`、`绘画`、`画面效果`、`构图`、`质量`、`命令`）及其二级可折叠分组，跨支点切换时常驻复用。
- **全自由创作与随手造词**：
  - 解除所有互斥与单选限制，全维度支持自由多选与 `🎲` 随机灵感抽取。
  - 每个维度卡片末尾均提供 `+ 新增词条` 虚线输入框，输入中文回车自动中译英，永久存入本地词库并同步点亮入队。
- **双引擎编译与自动负向联动**：
  - 支持 **SDXL Tag 模式** 与 **Flux 自然语言模式**（多主体自动使用 `together with` 串联），严格遵循黄金优先级排序。
  - 根据全局资产规范与画风标签自动聚合去重 **Negative Prompt**。
- **本地词库持久化与导入导出**：
  - 支持新增自定义支点/分类、配方模板增删管理，所有修改自动持久化至 `localStorage`，并可一键导出/导入标准 `cascade_tree.json`。

---

## 快速启动

```powershell
# 1. 进入项目根目录
cd D:\AI_Project\Asscet_Obsidian_cwh\30-Local_web_application\Prompt_assistant

# 2. 安装依赖（首次）
npm install

# 3. 启动本地开发服务器
npm run dev

# 4. 生产构建检查
npm run build
```

启动后在浏览器访问：`http://localhost:12833/`（兼容旧路径 `/apps/ops/` 自动重定向至 `/`）。也可直接双击根目录下的 `启动_PromptAssistant.bat` 或桌面快捷方式一键启动。

---

## 目录结构

```text
Prompt_assistant/
├── web/                        # 入口 HTML 与静态资源 (favicon)
│   ├── index.html
│   ├── index.ts
│   └── public/icon.svg
├── src/
│   ├── Boot/                   # Vue 2.7 应用引导
│   ├── Pages/                  # 路由与主页面容器
│   ├── components/             # 核心工作台组件
│   │   └── CascadeAssistant/
│   ├── data/                   # 级联词库与基础词典数据
│   │   ├── cascade_tree.json   # 8 大工业资产管线主词库
│   │   └── base_dict.json      # 通用六大分类基础词典
│   ├── services/               # 中译英翻译服务（支持本地/在线/离线词典）
│   ├── utils/                  # 双模编译器、词典加载器、本地持久化层
│   ├── Style/                  # 全局样式与字体
│   └── Global/                 # TypeScript 类型声明
├── package.json
├── vite.config.ts
└── 启动_PromptAssistant.bat    # Windows 一键启动脚本
```

---

## 词库扩展规范 (`src/data/cascade_tree.json`)

- `domains[].anchors[]`：定义具体资产支点，包含 `id`、`label`、`en`、`flux_template` 及专属 `dimensions[]`。
- `globalAssetPresets[]`：定义全局出图规范（三视图、爆炸图、纯白底、纯黑底 VFX、ZBrush 白模、Kitbash 阵列）及其关联的 `negative` 负向词。
- `quickRecipes[]`：定义常用管线一键配方预设（`anchorId`、`optionIds`、`presetIds`）。

---

## 开源致谢

本项目在基础词典数据与部分胶囊交互灵感上参考自开源项目 [OpenPromptStudio](https://github.com/Moonvy/OpenPromptStudio)，在此致谢。
