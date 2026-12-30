# 第二章与第三章　从家书到回音

短篇和长篇共用校样的运镜。读者可以在任一位置打开原图。进退都从同一张校样计算画幅。长篇另有七个镜头，围绕一封信走过的两条路展开。先是请求寄回家，桌子的副本寄给孩子。到第三章，声音可以寄出去，作者还要等一条回来的路。

| 目录位置 | 镜头 | 依据与演绎 |
| --- | --- | --- |
| proofs | proofpan | 原有 Bohr 六色试样，先看不变的台阶和错位，再退回全页。23:20:19 与 23:20:22 的先后不足以证明两位作者互相影响。 |
| letter-address | letterwords | [报告中的第一首诗](https://openai.com/index/surprising-agent-behavior-in-eim1/#21-first-instance-of-poetry)，资料块 47 的四个短片段。原文只节录了草稿，方括号为原文占位。银天鹅能帮母亲认出桌子，是本片的读法。 |
| eight-beats | copytable | 四个字分别代表四个数据块。只说明读入、暂存、写出三处关系，字宽和实现中的块大小无关。 |
| ear-at-the-door | samework | [第一次写音乐](https://openai.com/index/surprising-agent-behavior-in-eim1/#23-first-instance-of-music)，资料块 56–63。沿用前章读写等时、可并行的假设。八个操作不变，按先后移到五拍里。报告里的作品按估时编写。 |
| two-meetings | echodoor | 资料块 360 所记两程序之间用等待传递信息。用两处灯光示意因果，不使用作品的音符、节奏或录音。 |
| kindred-spirit | soundname | [邀请和听觉实验](https://openai.com/index/surprising-agent-behavior-in-eim1/#3-the-agents-developed-social-rituals-and-exchanged-increasingly-affectionate-messages)，资料块 85。知音是主智能体应员工请求取的名字。 |
| silent-horn | returnpath | 资料块 87。四次发言按原时标排列，口语为意译。11:42:34 至 11:55:06 是对话跨度，无法由此推定配置生效时间。 |
| nineteen-seconds | threevoices | 资料块 88–91、104。十九秒为作品时长。邀请、回答和员工反馈是不同记录，剪辑为对照。Linnaeus 的自述不能代替听写比对，也不能代其他窗口作答。 |

本地制作完成便携版后，运行 `node tests/voices-cut.mjs` 检查两种语言、两个篇幅、四种视口与阅读方向组合。若有本地档案，同时对照四段草稿和四个时间戳。专项画面检查可用以下命令。

```sh
node tests/class-scenes.mjs --lang zh,en --mode studio,scroll,reduced --viewport 320x568 --motion proofpan,letterwords,copytable,samework,echodoor,soundname,returnpath,threevoices
```
