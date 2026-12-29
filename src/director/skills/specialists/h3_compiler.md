# 专职 Skill 5：H3 音画自然段编译器（H3 Multimodal Compiler）

将审核通过的中文导演描述与全局画风锁精准编译为 MiniMax-H3 原生最吃得透的提示词：
1. **资产图（M_A）**：编译为一段完整流畅的电影级英文摄影自然段，保留所有材质、光比与构图约束，严禁零散标签堆砌或视频三段标签。
2. **分镜视频（Ref2VA）**：严格输出三段式结构（`integrated_multimodal_description:`、`overall_soundscape:`、`non_diegetic_music:`），用清晰物理动词描述镜头运动与主体位移。
3. **中文语音锁**：凡有 `narration_zh` 的镜头，在音轨段强制保留中文原文引号并标注 `Spoken in natural Mandarin Chinese`；无台词镜头显式标注 `No spoken dialogue, ambient sound effects only.`。
4. **真实比例尺英文锚点**：当小主体（鸟类/昆虫/小型道具）与宏伟建筑同框时，必须写入真实物理尺度锚词（近景写 `eye-level close-up on a single massive foreground roof tile wider than the bird, vast palace softly blurred far below, true architectural scale`；大远景写 `epic wide shot of life-sized monumental architecture, tiny speck-sized subject less than 3% of frame height`），宏伟场景严禁写入 `miniature / toy / tabletop`。
