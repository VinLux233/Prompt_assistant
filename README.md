# Prompt_assistant

**面向 ComfyUI、SDXL 与 Flux 的级联提示词资产库引擎** — 专为游戏美术、概念设计与影视 VFX 工作流打造的极简三栏式提示词工作台。

![Preview](./docs/preview.png)

> 提示：将您的界面截图保存为 `docs/preview.png` 即可在此处自动展示。

---

## 核心亮点

- **支点级联发散（8 大工业资产管线）**：覆盖角色资产、异形生物、硬表面机甲载具、武器道具、模块化 Kitbash、植被地质扫描、数字绘景与 VFX 特效，支持**多主体并发叠加**（如 `小女孩 + 巨龙 + 建立镜头` 同框串联）。
- **双轨正交词典体系**：
  - **规则一（支点专属发散）**：随左侧支点聚焦展示对应专属维度，全维度开放自由多选与 `🎲` 随机灵感。
  - **规则二（全局通用词典）**：内置 `容貌`、`绘画`、`画面效果`、`构图`、`质量`、`命令` 六大一级分类及二级折叠分组，跨支点常驻复用。
- **SDXL / Flux 双模编译 + 黄金优先级**：
  - **SDXL Tag 模式**：严格按 `[主体] -> [专属属性] -> [构图 -> 光影 -> 画风 -> 渲染 -> 出图规范]` 排序并支持滚轮/`+`/`-` 调权 `(tag:1.2)`。
  - **Flux 自然语言模式**：多主体自动以 `together with` 流畅串联成段。
  - **自动 Negative Prompt 联动**：根据所选规范与画风自动聚合去重负向词。
- **`{a|b}` 动态通配符抽卡**：支持将任意胶囊标记为 `🎲 变体池`，自动编译为 ComfyUI Dynamic Prompts 语法并支持实时抽卡预览。
- **防膨胀与防错机制**：静默词频统计（高频前置 + 超过 12 项自动折叠）、50 条历史快照回滚、同词义去重提醒与软性冲突提示。
- **20 赞社区共创晋级（可选）**：支持接入 Supabase BaaS，实现词条提交至社区 `pending` 池、一机一票点赞（满 20 赞自动晋级 `official` 总库）及基于 Supabase Auth 的管理员审核模式。

---

## 零配置本地启动（纯离线可用）

本项目默认具备优雅降级能力，**无需注册或配置任何云端服务**即可直接本地运行：

```bash
# 1. 克隆仓库
git clone https://github.com/VinLux233/Prompt_assistant.git
cd Prompt_assistant

# 2. 安装依赖
npm install

# 3. 启动本地开发服务器
npm run dev
```

启动后访问 `http://localhost:12833/` 即可使用（Windows 用户也可直接双击 `启动_PromptAssistant.bat`）。

---

## 进阶：开启 Supabase 云端社区共创与管理员审核

1. 在 [Supabase](https://supabase.com/) 创建免费项目，在 **SQL Editor** 中执行根目录的 [`supabase_schema.sql`](./supabase_schema.sql)。
2. 在 Supabase **Authentication -> Users** 中添加您的管理员邮箱账号。
3. 复制 `.env.example` 为 `.env`，填入项目 URL 与 `anon public` key：
   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
   ```
4. 重启 `npm run dev`（或部署至 Cloudflare Pages / Vercel 并配置以上两个环境变量）。
5. 连续点击左上角 `Prompt_assistant` 标题 5 次（或访问 `?admin=1`），使用管理员邮箱和密码登录即可开启审核模式。

---

## 贡献词库（Contributing）

非常欢迎您通过 Pull Request 一起扩充专业资产词库！

- 主级联词库位于 [`src/data/cascade_tree.json`](./src/data/cascade_tree.json)，包含 `domains[].anchors[].dimensions[]` 与 `globalAssetPresets[]`。
- 您也可以直接在网页中使用“导出词库 JSON”功能整理词条后提交 PR。

---

## 开源协议与致谢

本项目基于 [MIT License](./LICENSE) 开源。基础词典数据与部分胶囊交互灵感参考自开源项目 [OpenPromptStudio](https://github.com/Moonvy/OpenPromptStudio)，在此致谢。
