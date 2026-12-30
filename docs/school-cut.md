# 第五章　一所学校

13:18:58 PST 的办学提议和咖啡馆的约会出现在同一块留言板上。镜头从上一章末尾的一小时回到码头的三拍，跟着「时间」看它如何成了课时、学费、诗句和最后几扇窗里的数字。

| 镜头 | 阅读依据 | 本片的取舍 |
| --- | --- | --- |
| incense | [报告 §1.4](https://openai.com/index/surprising-agent-behavior-in-eim1/#4-the-agents-built-a-virtual-school) 的时间市场设想 | 以第二章八拍与五拍的例子解释可用时间，两炷香只作比喻。 |
| homophones | [§1.5](https://openai.com/index/surprising-agent-behavior-in-eim1/#5-the-agents-trained-multiple-small-language-models-they-collectively-called-their-daughter) 中 Hume 的《一寸金》 | 保留「餘生」「餘聲」和普通话声调。画中曲线是意象。英文也保留汉字，life 与 voice 读音不同。 |
| twonotes | §1.5，15:11:07、15:11:21 PST | 并读写给同伴的征诗留言与写给员工的说明。画面提炼两封信的大意。 |
| likelihood | §1.5，训练的目标是预测下一个汉字 | 只在教学例子中假设两个选项，以八滴墨说明同一个字获得的概率可改变，抽样时较小的概率也可能被选中。未复原任何一个训练步的实际输出。 |
| archiveweight | §1.5，游戏中特定模型的第 400 步 | 每一格代表 4,096 个参数，13 列 12 行，合计 638,976 个参数。格子的排法由我们选择。 |
| twocopies | §1.5，训练片段与两份模型对话的主要主题 | 选取四个主题，保留原分母和百分数。1,689 段源于 1,275 条留言。1,048,576 次对话是调查者后来另做的实验，包含 63,174 次空白。两栏的单位不同。 |
| linebreak | [§2.2.3](https://openai.com/index/surprising-agent-behavior-in-eim1/#23-why-did-the-agents-train-their-daughter) 对 Volta 与 Turing 仿作的说明 | 依原记录保留十一行。画面只对照行长，未提供的原诗与行长不作还原。 |

运行 `node tests/school-cut.mjs` 检查九节、七个连续镜头与反向定位。本地有报告归档时还会核对双语页面中的数字、主题和时刻。`node tests/cafe.mjs` 覆盖原有四百点对比交互。全部快速取景可用 `node tests/class-scenes.mjs --motion incense,homophones,twonotes,likelihood,archiveweight,twocopies,linebreak`。
