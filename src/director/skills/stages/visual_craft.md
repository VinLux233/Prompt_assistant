# 阶段策略：资产统筹、电影摄影与分镜编译（visual_craft）

1. **资产分型硬构图**：
   - `character`：必出 16:9 横向全身三视图（`full-body turnaround sheet, front/side/back views, head-to-toe`，禁半身像）；核心主角补 `<char_id>_detail` 面部定妆特写板（先定脸再出三视图）。
   - `scene`：默认大广角全场景建立镜头（`ultra-wide establishing vista, massive scale, atmospheric depth`）。
   - `prop`：微距清晰主体、统一影调与色彩科学；禁画面乱码文字。
2. **电影摄影与动态运镜铁律（严禁站桩固定镜头）**：
   - 每镜必须包含明确物理运镜动词（`fast dolly-in` / `low-angle tracking` / `whip pan` / `crane rise` / `handheld shake` / `rack focus` / `orbit`，推拉摇移升降跟焦交替使用），严禁连续固定镜头。
   - **单镜一镜到底禁切铁律**：每镜必须是单一连续机位的一镜到底，起幅自然承接 `prev_clip_tail`、落幅留出视线方向，严禁在单镜内写 `0-1.5s / 1.5-3.5s`、`0-2秒 / 2-5秒` 或 `[Shot 1]/[Shot 2]` 等多段时间切分（需要切镜必须拆为下一张独立分镜）；优先同时挂载「角色 + 场景」双参考图，混排帧数（空镜 `141f`–`175f`、常规 `124f`、快切 `73f`）。
3. **双语自然段与中文旁白（`narration_zh`）**：每条资产/镜头同出 `prompt_zh`、`prompt`（流畅英文自然段）与 `narration_zh`（该镜中文旁白或台词原文，无台词留空，严禁写成英文对白），遵守 `chain_from_prev: false`，严格输出 JSON。
