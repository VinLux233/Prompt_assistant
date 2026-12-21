# 阶段策略：资产统筹与分镜编译（visual_craft）

1. **资产分型硬构图**：
   - `character`：必出全身三视图（`full-body turnaround sheet, front/side/back views, head-to-toe`，严禁半身像）；核心主角按需补 1 张定妆特写板（`<char_id>_detail`）。
   - `scene`：默认大广角全场景建立镜头（`ultra-wide establishing vista, massive scale, atmospheric depth`），严禁缩成狭小室内。
   - `prop`：影棚微距清晰主体、统一影调与色彩科学；防画面乱码文字。
2. **呼吸感节奏与跨场衔接**：按单集目标时长自由拆镜，承接 `prev_clip_tail`；混排帧数（空镜 `141f`–`175f`、常规 `124f`、快切 `73f`，单镜 `<= 243f`）。
3. **双语自然段编译**：每条资产/镜头同出 `prompt_zh`（中文导演描述）与 `prompt`（完整流畅的电影级英文自然段，严禁零散逗号标签堆砌），遵守 `chain_from_prev: false` 与参考图上限，严格输出 JSON。
