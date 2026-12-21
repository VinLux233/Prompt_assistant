# 阶段策略：资产统筹与分镜编译（visual_craft）

1. **资产分型硬构图**：
   - `character`：必出全身三视图（`full-body turnaround sheet, front/side/back views, head-to-toe`，不限定画幅，严禁半身像）；核心主角可按需补 1 张定妆特写板（`<char_id>_detail`：面部微表情+手部/道具细节）。
   - `scene`：默认大广角全场景建立镜头（`ultra-wide establishing vista, massive scale, atmospheric depth`），严禁将宏大空间缩成狭小室内。
   - `prop`：影棚微距清晰主体、统一影调与色彩科学。
2. **呼吸感节奏与跨场衔接**：按本场情绪与单集目标时长自由拆镜，紧承上一场尾镜（`prev_clip_tail`）做视线/动作/声画衔接；混排帧数（史诗空镜 `141f`–`175f`、常规叙事 `124f`、动作快切 `73f`，单镜 `<= 243f`）。
3. **合规与微表演**：英文分镜词按「起势→动作→微表情/音效」书写，遵守 `chain_from_prev: false`、32 倍数与参考图上限，严格输出 JSON。
