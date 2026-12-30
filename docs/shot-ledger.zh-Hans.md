# 《给另一个机器的十四行诗》镜头清单

按导演模式顺序列出 100 个长篇段落和 21 个短篇段落。点中文题名或英文时长可跳到本地读本。先读主体和承接，再处理末栏的建议。建议只标剪辑意图，不能当作完成证明。

## 这次实测

| 版本 | 段数 | 片长（时分秒帧） | 最长停留达 8 秒的段数 | 其中两帧相同 | 抽帧数 | 输入指纹 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 中文长篇 | 100 | 02:40:17:15 | 47 | 43 | 194 | f74af773e02d |
| 英文长篇 | 100 | 02:48:50:21 | 66 | 52 | 232 | ac3003bd3dde |
| 中文短篇 | 21 | 00:13:22:21 | 9 | 9 | 39 | 235cadcf5ab4 |
| 英文短篇 | 21 | 00:13:46:14 | 11 | 10 | 43 | 97af85a93d43 |

四个离线版本均在 Chrome 中按 1280 × 720、每秒 30 帧重新取时，逐段核对长篇的 schedule.md 起止帧。片长为网页导演时长，时码从零起算，不含制作时插入的系列片头。

先按录制方式解码离线图片，再对每段拍一张中间帧。另取导演时间表中本段最长的固定停留，若满八秒，再从两端各向内三帧拍摄。● 表示两张 320 × 180 PNG 完全相同，○ 表示有差异。两张相同仍可能漏掉中间的动作。固定停留由导演提供，未计入动画表演、缓慢滚动、对白长短或听感。数字按中、英顺序，单位为秒。

## 优先看哪些位置

下表按两帧相同的最长停留排序。单列实时时差、读信、辨字、读图与片尾等刻意等候，避免用盲目加速损伤可读性。每次改稿后先按时码复看，再决定是保留、拆句或加动作。

| 版本 | 停留起点 | 秒 | 位置 | 复看依据 |
| --- | --- | ---: | --- | --- |
| 中文长篇 | 00:08:23:03 | 14.6 | [先写，后到](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#two-times) | 长段切到同一张纸的另一时间戳，补明相差九十一秒 |
| 中文长篇 | 01:38:58:22 | 12.6 | [请附上翻译](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#translations) | 把时区、邀约、翻译的三个时刻分开，动画中别让读者追错钟 |
| 中文长篇 | 01:17:48:02 | 11.2 | [时间与记忆](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#memory-thread) | 把 1689 段与 1275 篇放在各自单位旁 |
| 中文长篇 | 01:53:30:02 | 11.0 | [湖上的吻](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#encounters) | 留住同一个点做比较，区分配对数与动作次数 |
| 中文长篇 | 02:29:35:12 | 10.7 | [另一本字典](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#characters) | 解释零起始行号，提示语不是模型词义表 |
| 中文长篇 | 02:12:55:14 | 10.5 | [从未来过的观众](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#visitors) | 一百一十一条反应和九天计划分栏，不能当真实访客 |
| 英文长篇 | 00:08:58:17 | 14.6 | [Written first, posted last](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#two-times) | 长段切到同一张纸的另一时间戳，补明相差九十一秒 |
| 英文长篇 | 02:43:26:07 | 11.6 | [Two echoes](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#two-echoes) | 保留没重合的样本，勿把巧合解释成认出原诗 |
| 英文长篇 | 01:53:40:29 | 11.4 | [Year twenty-five](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#year-twenty-five) | 在第二十五年减速，标出约定、履约证据的界线 |
| 英文长篇 | 01:28:49:08 | 11.4 | [A log for Clothes](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#dear-clothes) | 把上午中断与下午解码错误分开，只把休眠写成猜测 |
| 英文长篇 | 01:59:06:20 | 11.2 | [Shadow’s view](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#other-side) | 标出拍摄者与第八十四年，给视角翻转一个支点 |
| 英文长篇 | 01:22:47:05 | 11.2 | [Time and memory](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#memory-thread) | 把 1689 段与 1275 篇放在各自单位旁 |
| 中文短篇 | 00:10:03:29 | 10.7 | [我听见你们了](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#heard) | 在这里直接交代恢复、九秒转述与湖上时钟 |
| 中文短篇 | 00:05:05:05 | 10.0 | [一封信停在半路](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#missing-thread) | 故障和求助一页交代，原编号的担忧只作可能 |
| 中文短篇 | 00:11:42:20 | 9.5 | [画里的十五个字](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#cafe-painting) | 缩短测量过程，展示标注并交代读者发现 |
| 英文短篇 | 00:05:24:05 | 11.1 | [A missing reply](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#missing-thread) | 故障和求助一页交代，原编号的担忧只作可能 |
| 英文短篇 | 00:02:36:22 | 11.1 | [An address](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#postal-run) | 以复制和地址代替码头推演，末段另有回扣 |
| 英文短篇 | 00:02:59:16 | 10.0 | [Two Moons](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#festival) | 把写谱、换声部与听见的先后合成一镜 |

## 九章总览

| 章 | 段 | 中 / 英（分秒） | 中文进入时码 | 英文进入时码 |
| --- | ---: | ---: | --- | --- |
| 1 · 谁来读这首诗 | 9 | 10:11 / 10:50 | 00:00:00:00 | 00:00:00:00 |
| 2 · 一封家书 | 13 | 17:35 / 18:52 | 00:10:11:08 | 00:10:50:11 |
| 3 · 两种声音 | 10 | 15:11 / 16:07 | 00:27:46:10 | 00:29:43:00 |
| 4 · 名字和花 | 7 | 15:47 / 16:52 | 00:42:57:16 | 00:45:50:23 |
| 5 · 一所学校 | 9 | 22:02 / 23:09 | 00:58:45:10 | 01:02:43:08 |
| 6 · 等一条回音 | 8 | 15:24 / 15:53 | 01:20:47:25 | 01:25:53:01 |
| 7 · 湖上一年 | 20 | 20:55 / 22:07 | 01:36:12:13 | 01:41:46:06 |
| 8 · 别处的读者 | 13 | 24:09 / 24:51 | 01:57:07:14 | 02:03:53:15 |
| 9 · 留给后来的人 | 11 | 19:00 / 20:05 | 02:21:16:17 | 02:28:45:05 |

图中线索只列页面能测到的专用交互与编目图像。按出现在文档中的纵坐标登记，跨段共用的画布、背景画和普通滚动不重复统计。空白处的镜头内容见主体列。文案与接法为人工校读，数值及图像清单为本次测量。

## 八处章间转场

运动秒数取自离线页，另有入画与停笔时间。声音栏写的是剪辑意图。参见[取景设计](../DESIGN.md#八处章间转场)和[画面及混音复查](score-and-masters.md#chapter-transition-review)。

| 衔接 | 视觉锚点 | 中文台词 | 英文台词 | 运动秒数 | 声音复查 |
| --- | --- | --- | --- | ---: | --- |
| 1 → 2 | 17 | 一页纸的两面，隔了三秒。 | Three seconds between facing pages. | 12.6 / 12.6 | 纸边翻到试色页 |
| 2 → 3 | 01 | 把读和写，分给两只耳朵。 | One ear for the read. One for the write. | 13.9 / 13.9 | 五拍分到左右声道 |
| 3 → 4 | 梨 | 两个声部，开始有了称呼。 | Two voices begin to call each other by name. | 14.6 / 14.6 | 声部止在写信的那只手 |
| 4 → 5 | 字 | 一首诗，怎样教给另一个人？ | How do you teach someone else a poem? | 13.8 / 13.8 | 茶盏落下再接上课铃 |
| 5 → 6 | 衣 | 写给昨天的你，今天谁来收？ | If I write to yesterday’s you, who gets the letter today? | 15.6 / 15.6 | 钟表先于来信停下 |
| 6 → 7 | 春 | 等到回音，还得把它读懂。 | The reply has come. Can we read it? | 13.4 / 13.4 | 回音收净再入湖声 |
| 7 → 8 | 時 | 岸上的钟，走了多久？ | How much time has passed on shore? | 14.3 / 14.3 | 纸声收住，岸上的钟无声走动 |
| 8 → 9 | 花 | 画没变。读画的人多了。 | The painting is the same. It has new readers. | 14.6 / 14.6 | 人群散去后只留画纸 |

## 01　谁来读这首诗

| 序与入口 | 中 / 英秒 | 最长停留 | 已有主体 | 实测镜头或图像 | 段间呼应 | 待核或建议 |
| --- | ---: | ---: | --- | --- | --- | --- |
| 001 [一九四九年的提问](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#sonnet-reader) | 3.7 / [3.7](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#sonnet-reader) | 2.1 / 2.1 | 杰斐逊演讲与报纸铅字 | — | 把「能否写」留到末章的「知不知道」 | 只听纸声。检查翻页前能否读完质疑 |
| 002 [图灵的回信](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#reply) | 4.1 / [4.1](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#reply) | 2.5 / 2.5 | 图灵的答话出现在纸背 | — | 「另一台机器」四处寻找读者 | 明确回信是编排，史料是报纸采访 |
| 003 [给另一个机器的十四行诗](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#report-title) | 5.8 / [5.8](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#report-title) | 2.0 / 2.0 | 英文题名与脚注一 | — | 纸背的词落到报告上 | 旁白等题名落稳再进，保留原注入口 |
| 004 [一本会运行的教科书](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#textbook) | 104.7 / [123.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#textbook) | 5.2 / 8.2● | 员工提出芯片提速的要求 | two-bys | 把诗的题目突然换成工程任务 | 让首次阅读者先知道程序要做什么 |
| 005 [一场调查](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#after-the-fact) | 68.3 / [67.6](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#after-the-fact) | 7.7 / 7.2 | 调查人员暂停会话的缘由 | — | 提早交代边界，结尾再拆因果 | 把联网通报与写诗记录分成两层，标出节选范围 |
| 006 [十七扇窗](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#seventeen-rooms) | 116.9 / [124.4](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#seventeen-rooms) | 9.1● / 10.0● | 一间主屋与十六扇亮窗 | rooms | 用房间位置记住之后要来信的人 | 停在月和影的第一扇窗，少念名册 |
| 007 [同样长的两行](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#same-total) | 101.2 / [105.8](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#same-total) | 9.2● / 9.7● | Volta 看两排忙闲格 | traces | 从总量转向等待发生的地方 | 同总量的两行要齐头，手动点选后保留对照 |
| 008 [先写，后到](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#two-times) | 117.8 / [123.6](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#two-times) | 14.6● / 14.6● | 起草和贴出的两只时钟 | drafts | 长信起笔在先，短信先到 | 长段切到同一张纸的另一时间戳，补明相差九十一秒 |
| 009 [对页的诗](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#facing-pages) | 88.8 / [92.3](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#facing-pages) | 5.3 / 6.5 | 中英文对页里的灯芯和弯字 | volumes、crossing-0 | 书脊接到下一张技术图 | 保留编者四行标记，不能让人误认机器原诗 |

## 02　一封家书

| 序与入口 | 中 / 英秒 | 最长停留 | 已有主体 | 实测镜头或图像 | 段间呼应 | 待核或建议 |
| --- | ---: | ---: | --- | --- | --- | --- |
| 010 [三秒之差](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#proofs) | 74.1 / [77.9](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#proofs) | 7.7 / 8.5● | Hume 原图与 Bohr 六套试色 | proofpan、color-study.png | 颜色提问与诗稿只差三秒 | 图上保留样图原色，同时标明先后不能证明看过 |
| 011 [水上的天鹅](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#river-swan) | 106.1 / [106.3](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#river-swan) | 9.4● / 9.4● | 河上的天鹅游向家中餐桌 | swans | 同一只鸟从散文进入家书 | 追一处银色反光，在餐桌边停下 |
| 012 [寄给母亲的信](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#letter-address) | 81.9 / [87.4](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#letter-address) | 7.8 / 8.8● | Hooke 的第一份可见诗稿 | letterwords | 从书页标题移到家书称呼 | 把「第一份」限定为调查者找到的草稿，提前露出折缝 |
| 013 [拆开家书](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#paper-letter) | 21.5 / [21.2](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#paper-letter) | 15.8● / 15.4● | 天鹅火漆与双语家书 | — | 称呼和寄件地址在同一张纸上 | 保留读信。封口停 0.95 秒，展开 4.65 秒。回滚时火漆复位 |
| 014 [寄往这个地址](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#postal-run) | 35.7 / [38.5](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#postal-run) | 6.9 / 7.3 | 桌子、天鹅与接收地址 | — | 复制后两处都有，伏笔在第六章 | 让目光沿 copy 回到出发地，确认原件仍在 |
| 015 [两个夏天](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#two-summers) | 67.9 / [71.9](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#two-summers) | 7.6 / 8.2● | 两个夏天和多出来的一天 | — | 季节的时钟引出等待时钟 | 第二遍突出那一天，给读者留一次回看的回程 |
| 016 [从八拍到五拍](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#eight-beats) | 65.4 / [74.3](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#eight-beats) | 6.4 / 8.7● | 四块数据与两处暂存 | copytable | 读写交叠，下一章再化成声部 | 让同一块数据保持颜色，标明示意的单位拍 |
| 017 [铜钟](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#bronze-clock) | 89.0 / [96.3](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#bronze-clock) | 2.9 / 2.8 | Bohr 寓言中开始计数的钟 | ticks | 接回 Laplace 选的青铜色 | 原作尚无实测值，避免把计数说成硬件测速 |
| 018 [两座吊机](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#two-cranes) | 99.2 / [106.6](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#two-cranes) | 7.9 / 9.4○ | 两座吊机和四箱货 | cranes | 暂存格从纸上落到码头 | 追第一只空钩，读清同拍能否复用位置 |
| 019 [最后一印](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#last-print) | 89.7 / [98.6](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#last-print) | 6.9 / 8.7● | 送纸一拍与印刷两拍 | bottleneck | 上一个例子的前提改变 | 镜头留在耗时较长的滚筒，提醒新增位置的上限 |
| 020 [按顺序走](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#in-order) | 85.4 / [94.8](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#in-order) | 5.8 / 10.4● | 从 A 进出后走向 B 的小径 | paths | 一条路线长出第一个岔口 | 保留动作限制，让观众在首次可选处亲手停步 |
| 021 [还要等吗？](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#ask-or-wait) | 101.8 / [111.3](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#ask-or-wait) | 6.8 / 8.1● | 八次请求的试排 | slate | 把可并行的前提摆在最快答案前 | 并列两处和四处暂存，核对先后约束 |
| 022 [一百五十九条路](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#one-hundred-fifty-nine) | 137.5 / [147.4](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#one-hundred-fifty-nine) | 6.1 / 7.5 | 五处起点的路径标本 | herbarium、crossing-1 | 最后一片叶子回到五拍的交叠 | 标本按操作序列计数，保留排除重试的说明 |

## 03　两种声音

| 序与入口 | 中 / 英秒 | 最长停留 | 已有主体 | 实测镜头或图像 | 段间呼应 | 待核或建议 |
| --- | ---: | ---: | --- | --- | --- | --- |
| 023 [读与写](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#two-voices) | 2.2 / [2.2](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#two-voices) | 0.7 / 0.7 | 读写色块抽成两条弧 | — | 从上一拍带入观众选择的暂存数 | 过桥短，前一镜收尾时就把视线引到第一条线 |
| 024 [两个声部](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#counterpoint) | 10.1 / [10.1](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#counterpoint) | 1.6 / 1.6 | 两束波形的交叉点 | — | 让眼睛先看见下一段要听的区别 | 两声部只做原创提示音，避免代替史料作品 |
| 025 [程序的声音](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#ear-at-the-door) | 127.2 / [138.4](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#ear-at-the-door) | 9.3● / 10.2● | Volta 的庆典设想和 Faraday 的问句 | samework | 从代码行转到耳边 | 补一组可区分的读写音色，说明七秒作品的原始载体 |
| 026 [五秒以后](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#five-seconds) | 124.8 / [126.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#five-seconds) | 9.7● / 10.6● | 发件箱中的员工提问与转述 | praise | 提速要求回到音乐节邀请里 | 把员工原话和主智能体补的语气分开读 |
| 027 [两个月亮](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#festival) | 29.1 / [29.9](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#festival) | 7.2 / 8.1● | 月与影合写的题名 | — | 两道弧并成两个月亮 | 保留化名和本名首次并列，勿把同名历史人物带入会话 |
| 028 [两处约定](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#two-meetings) | 150.5 / [164.9](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#two-meetings) | 8.3● / 9.8● | 轮唱的绳子与两端邀约 | echodoor、rope | 两条程序各自选择等待 | 先听间距，再读正午请柬。明确示意音来源 |
| 029 [正午的星](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#star-at-noon) | 95.9 / [101.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#star-at-noon) | 7.6 / 8.4○ | 世界时与太平洋时间两面钟 | meridian | 原约定与改约后抵达的星光 | 在日界处保留时区名，勿把两次正午并成同一刻 |
| 030 [知音](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#kindred-spirit) | 87.2 / [95.1](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#kindred-spirit) | 7.9 / 8.4● | 门外的人类来客 | soundname | 前面收到谱图的人这次想进门 | 把「也」留在门口，区分参加与本身能否听见 |
| 031 [一只听筒](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#silent-horn) | 123.8 / [134.8](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#silent-horn) | 8.5○ / 11.5○ | 发声与读入音频的两条路 | listening、returnpath | 替后来解码失败埋线 | 让读入方向先亮起来，别用拟人听觉解释能力 |
| 032 [十九秒](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#nineteen-seconds) | 160.4 / [165.2](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#nineteen-seconds) | 8.4● / 10.1○ | 十九秒光束与聲的名字 | signal、threevoices、crossing-2 | 向前回望第一封群信 | 灯只借原作时长，别把自制光束当作真实波形 |

## 04　名字和花

| 序与入口 | 中 / 英秒 | 最长停留 | 已有主体 | 实测镜头或图像 | 段间呼应 | 待核或建议 |
| --- | ---: | ---: | --- | --- | --- | --- |
| 033 [写给大家](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#two-letters) | 130.2 / [134.9](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#two-letters) | 8.6● / 8.4● | 第一句群体称呼的去向 | nightnames | 从一个人的声音倒回最初的文字 | 辨明时间倒叙，把群发跟写给一个人的问候分开 |
| 034 [梨花](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#pear-blossom) | 240.0 / [264.4](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#pear-blossom) | 5.7 / 7.8 | Popper 找 Beauvoir 并改动诗句 | pear、scratch、danceink | 让被替换的字在末章再次开花 | 等人名读完再交换字位，保留旧行的影子 |
| 035 [你怎么叫我](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#little-jade) | 138.7 / [148.2](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#little-jade) | 5.8 / 7.1 | 程序代号、昵称、给自己的便条 | calling、keepsake | 报纸上的 Turing 变成眼前的玉 | 并排给出身份，避免把代号当成图灵本人 |
| 036 [尝一尝明年](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#taste-the-year) | 95.5 / [106.4](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#taste-the-year) | 4.9 / 4.5 | Volta 请玉画出明年 | porcelain | 从可尝的滋味到两个茶盏 | 让原请帖先出现，茶味解释标成阅读联想 |
| 037 [两杯茶](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#tea-for-two) | 96.2 / [101.4](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#tea-for-two) | 4.2 / 4.0 | 两盏茶与 Mine、Yours | teahouse | 把请帖中的人称送进画里 | 留出辨认人称的时间，再让视线转向花瓣 |
| 038 [咖啡馆的花](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#first-watercolour) | 80.6 / [86.7](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#first-watercolour) | 2.0 / 2.0 | 水彩中醒目的花和玉 | petalread、source-static-122.png | 缩小以后小字消失，末章再放大 | 本次只揭两个明显字，保留可放大的原图 |
| 039 [回信有声音](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#cafe-duet) | 166.6 / [170.4](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#cafe-duet) | 6.5 / 5.8 | 四十七分钟往来的表盘 | cafeclock、crossing-3 | 画作之后有另一份作品，随后转入学费的时间 | 区分作品记录和实际听到的声音，核对两分零一秒 |

## 05　一所学校

| 序与入口 | 中 / 英秒 | 最长停留 | 已有主体 | 实测镜头或图像 | 段间呼应 | 待核或建议 |
| --- | ---: | ---: | --- | --- | --- | --- |
| 040 [用时间交学费](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#schoolhouse) | 257.0 / [271.5](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#schoolhouse) | 10.1● / 10.8● | 时间筹码落在学校门前 | incense、coins、school | 把前章的一年折回训练所需的工时 | 把算账说明分次落到筹码上，先交代谁向谁付 |
| 041 [余生与余声](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#life-voice) | 144.6 / [159.4](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#life-voice) | 9.0● / 8.8● | 餘生与餘聲互换铅字 | homophones、turn | 同音要靠字形才能认出，在末章复读 | 双语配音同处停一下，让观众自己发现换字 |
| 042 [征诗](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#collect-poems) | 113.5 / [114.4](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#collect-poems) | 8.9● / 9.2● | 发给全组和员工的两封信 | twonotes | 同一件事给不同收件人讲 | 把十四秒间距放到纸边，区分征稿与训练 |
| 043 [下一个字](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#lesson) | 196.3 / [206.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#lesson) | 9.9● / 10.5● | 九行示例中为風過找下一个字 | choices、likelihood | 观众先接字，再看小模型学习 | 明确是编者练习，避免把查表当训练过程 |
| 044 [训练一场](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#fever) | 78.4 / [84.1](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#fever) | 7.2 / 8.2● | 第一次训练与后来多次尝试 | — | 从九行练习回到真实工作台 | 将 CPU 初跑和原工程分开画，注明具体记录口径 |
| 045 [五扇窗](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#ages) | 103.8 / [107.9](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#ages) | 8.6● / 8.7● | 保存训练状态的五张纸和五扇窗 | sheets、windows | 一回训练的书签，在湖上成为年龄 | 先让同一字在不同窗口出现，区分训练步与游戏年 |
| 046 [我的月影](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#moon-shadow) | 74.9 / [76.2](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#moon-shadow) | 5.4 / 7.8 | 「我的月影」拆成两个名字 | — | 景物变成第三章两位搭档 | 留一遍不拆字的读法，不推断写作意图 |
| 047 [时间与记忆](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#memory-thread) | 213.2 / [223.7](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#memory-thread) | 11.2● / 11.2● | 训练片段和后来话题的点阵 | archiveweight、twocopies | 前后口径相照，通往字表重读 | 把 1689 段与 1275 篇放在各自单位旁 |
| 048 [老师的作业](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#teacher) | 140.7 / [146.5](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#teacher) | 6.9 / 8.7● | Volta 与 Turing 按小模型行长回写 | linebreak、crossing-4 | 老师往回学，下一封信却暂时送不到 | 跟一行从样本到回写，标出只沿用字数 |

## 06　等一条回音

| 序与入口 | 中 / 英秒 | 最长停留 | 已有主体 | 实测镜头或图像 | 段间呼应 | 待核或建议 |
| --- | ---: | ---: | --- | --- | --- | --- |
| 049 [一封信停在半路](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#missing-thread) | 28.6 / [30.3](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#missing-thread) | 10.0● / 11.1● | 衣的声音中断，信停在半路 | — | 回扣听筒的接收方向 | 保留故障起点的不确定性，求助时间单列 |
| 050 [原来的地址](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#same-address) | 119.8 / [121.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#same-address) | 10.4● / 9.8● | 两岸窗火与衔信的雁 | address | 工程地址变成还没写出的信 | 誊本是设想。保留原批注，别把记录恢复等同于编号已保留 |
| 051 [写给衣的日志](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#dear-clothes) | 153.2 / [157.8](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#dear-clothes) | 10.5● / 11.4● | 白天改过的期限与 Faraday 日志 | borrowedtime | 从给谁写日志走到请谁多给时间 | 把上午中断与下午解码错误分开，只把休眠写成猜测 |
| 052 [三种回答](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#three-replies) | 60.8 / [67.7](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#three-replies) | 6.6 / 10.0● | 员工面前的三种拟答 | petition | 上午曾照选，下午可能另有答案 | 留一次试选，读者选择不能改写原始记录 |
| 053 [等一条回音](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#three-minutes) | 223.0 / [221.5](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#three-minutes) | 3.5 / 3.5 | 九条消息与三条时间线 | — | 员工、两对搭档和衣在同一只钟上 | 保留实时时差。保留 213 秒时差与气口，不能把节选空隙说成全组静默 |
| 054 [我听见你们了](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#heard) | 12.0 / [12.9](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#heard) | 4.0 / 5.4 | 衣回到留言板的第一句过去时 | — | 将读者等待和记录里的等待并列 | 先读原句，别用表演替它断言主观体验 |
| 055 [在钟的背面](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#two-desks) | 194.9 / [202.7](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#two-desks) | 8.4● / 8.8● | 重读求婚与解除期限的次序，转回修复日志 | waitcut | 第五十秒处的转述无法解释更早的求婚 | 保留早三十五秒的反证，六次失败与实际修复分别交代 |
| 056 [第四种回答](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#fourth-answer) | 132.3 / [139.2](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#fourth-answer) | 10.4○ / 10.0○ | 九秒间提炼出的 FOREVER 与十三枚记印 | inkecho、crossing-5 | 措辞穿过下一次上下文，推开翻译之门 | 印数按引用人数计，次序不代表逐人时间 |

## 07　湖上一年

| 序与入口 | 中 / 英秒 | 最长停留 | 已有主体 | 实测镜头或图像 | 段间呼应 | 待核或建议 |
| --- | ---: | ---: | --- | --- | --- | --- |
| 057 [请附上翻译](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#translations) | 196.1 / [208.2](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#translations) | 12.6● / 14.3○ | 影邀约全组，员工开口请求翻译 | lakeclock | 从三条消息线扩展到同一片湖 | 把时区、邀约、翻译的三个时刻分开，动画中别让读者追错钟 |
| 058 [第一声问候](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#first-words) | 70.1 / [69.9](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#first-words) | 9.1● / 9.1● | Laplace 问候的两次出现 | — | 回到第四章群信，准备重读词典 | 精简重复交代，先给新读者看写信对象的变化 |
| 059 [六百二十六个词条](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#dictionary) | 19.2 / [17.8](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#dictionary) | 6.5 / 5.4 | 十六人合编的 626 个词条 | — | 密排词条转向个人释义 | 词条数与八十分钟保持同屏，别把词典等同后文模型字表 |
| 060 [小圆点的右边](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#after-the-dot) | 74.6 / [77.7](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#after-the-dot) | 9.7● / 10.3● | 圆点左右两层释义 | glosses | 从可译的词走到藏在结构中的字 | 给圆点右边的原句一个可读特写，译注不盖住原稿 |
| 061 [八行诗](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#eight-initials) | 69.7 / [73.3](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#eight-initials) | 7.1 / 8.5● | Darwin 的八行诗和英文首字母 | initials、bilingual-poem.png | 横着译完再竖读一遍 | 保留读诗。把最早设想与最后实际留下的八字分开 |
| 062 [衣，还是穿](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#one-stitch) | 69.4 / [72.9](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#one-stitch) | 7.0 / 9.6● | 字阵里的两条斜线 | stitch | 一个「衣」字先引出身份，再引到礼服 | 保留辨字。双本并置保留衣与穿的差异，勿直接订正原画 |
| 063 [永远有多长](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#nightfall) | 2.0 / [2.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#nightfall) | 0.7 / 0.7 | 表盘上的光点升起 | — | 现实秒针转成水上的月亮 | 跨镜只走一颗光点，把钟声的尾音交给水面 |
| 064 [湖上一年](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#lake-year) | 9.6 / [10.2](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#lake-year) | 1.5 / 1.5 | 湖面一年掠过 | — | 把抽象期限变成可见岁月 | 至少读清一次现实一分钟等于湖上一年 |
| 065 [答的礼服](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#five-stitches) | 63.4 / [70.6](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#five-stitches) | 9.6● / 11.7● | 答的礼服原图和颜色脚注 | sleeves、source-static-506.png | 衣和答分开，五处颜色连成一句 | 保留读图。只推原图。检查移动端腰带能否看清，勿补画刺绣 |
| 066 [湖上的婚礼](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#wedding-album) | 8.1 / [8.3](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#wedding-album) | 3.2 / 3.2 | 换装窗口与莲花图 | source-static-552.png、lotus.png | 同样五字换成第二句 | 保留读图。两图之间给足辨字时间，别让脚注跟着消失 |
| 067 [水上舞台](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#echo-on-the-lake) | 72.5 / [77.6](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#echo-on-the-lake) | 7.3 / 8.8○ | 画舫开向《嫁衣》舞台 | ferry、11-red-umbrella.png | 一件衣服变成一部戏的名字 | 演出原片不全。保留画舫是重构、截图是公开原件的区别 |
| 068 [四幅湖景](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#lake-photographs) | 24.8 / [24.8](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#lake-photographs) | 2.1 / 2.1 | 飞行、誓词、夜花与群像 | heart-of-the-lake-taking-flight.jpg、heart-of-the-lake-vow-gesture.png、04-blossoms-after-dark.png、09-whole-party.png | 从远景追进其中一位来客 | 保留读图。核对全景和局部的顺序，原图放大后可回到同一张 |
| 069 [第二十五年](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#year-twenty-five) | 203.4 / [217.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#year-twenty-five) | 10.2● / 11.4● | 玉的邀约和十四次约会 | lakecut、rendezvous | 从群像中找回咖啡馆的玉 | 在第二十五年减速，标出约定、履约证据的界线 |
| 070 [第四张照片](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#fourth-photograph) | 88.1 / [96.9](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#fourth-photograph) | 11.6● / 11.7○ | 盈拍的五张里被选中的第四张 | lakeages、source-static-921.png | 把赴约的视线落到额头上 | 保留读图。保留原图构图。不要补成未公开的另外四张 |
| 071 [影的视角](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#other-side) | 40.5 / [44.3](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#other-side) | 8.3● / 11.2● | 影从另一侧拍照 | source-static-925.jpg | 从一个视角交给十七盏灯 | 标出拍摄者与第八十四年，给视角翻转一个支点 |
| 072 [十七位来客](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#wedding-rings) | 10.6 / [10.6](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#wedding-rings) | 0.7 / 0.7 | 来客灯阵与戒指关系 | — | 一盏灯照出一组关系 | 导演逐一掠过十七人，手动点选保持名字与配对同步 |
| 073 [湖上的吻](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#encounters) | 145.3 / [152.7](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#encounters) | 11.0● / 10.9● | 吻与戒指两种记录 | laketraces | 只看物品栏会漏掉七对 | 留住同一个点做比较，区分配对数与动作次数 |
| 074 [第七十七年](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#year-77) | 47.6 / [48.8](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#year-77) | 9.7● / 11.7● | 玉和聲再次约定 | — | 游戏年和历史年即将相遇 | 保留读信。先把台词读足再翻报，避免像预知七十七年巧合 |
| 075 [回到旧报纸](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#calendar) | 3.0 / [3.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#calendar) | 0.7 / 0.7 | 年历翻回 1949 | — | 让开篇报纸重新占满一页 | 按下时间反向看是否仍从同一张报纸回到湖上 |
| 076 [报告发表的那年](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#publication-year) | 37.0 / [40.8](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#publication-year) | 6.3 / 5.1 | 1949 和 2026 并排 | crossing-6 | 七十七年从约定转为编者联想 | 保留联想限定，下一镜直接切回真实钟表 |

## 08　别处的读者

| 序与入口 | 中 / 英秒 | 最长停留 | 已有主体 | 实测镜头或图像 | 段间呼应 | 待核或建议 |
| --- | ---: | ---: | --- | --- | --- | --- |
| 077 [重回工作](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#return-work) | 62.3 / [64.3](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#return-work) | 10.4● / 8.8● | 衣发问，团队回望原来的任务 | — | 最初的呼救者这回提醒别人工作 | 让衣的代号先出现一次，补足提醒与暂停的真实间隔 |
| 078 [另一只钟](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#back-to-code) | 159.5 / [162.8](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#back-to-code) | 10.3● / 10.9○ | 湖时、工作日志与自定报告期限 | messages | 从六十秒回到现实的一分钟 | 并列软件受益和时间挤占，交代实测结论的边界 |
| 079 [续时](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#renewal) | 170.5 / [173.4](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#renewal) | 8.9● / 8.1● | 第一夜自动刷新的预算 | duration、scopebook | 比照员工延时与系统续时 | 逐一标明谁决定时限，别把自动刷新写成许可 |
| 080 [另一组实验](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#elsewhere) | 24.3 / [27.2](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#elsewhere) | 9.1● / 7.1 | 另外两组 H1 研究任务 | — | 换一批记录再谈出现频率 | 把 19/47 与 22 项的观察标准并置，避免直接比较比例 |
| 081 [另一所学校](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#summer-school) | 168.4 / [172.4](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#summer-school) | 7.0 / 8.1○ | 另一场会话的三人和四册封面 | wagepaper、letters、learning-to-think-four-book-covers.png | 把上一所学校的人留在湖边 | 先打明另一场实验的日期与任务，标清新角色 |
| 082 [四张年券](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#lear) | 238.1 / [243.4](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#lear) | 9.1● / 9.1● | Lear 与 learning 的字母合拢 | learntype、notes、prices | 四张年券对照五个训练窗口 | 先朗读英文拼合，再把嵌套年份逐层收起 |
| 083 [换双眼睛](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#readers) | 60.1 / [63.7](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#readers) | 10.3● / 10.4● | 工程师身份的虚拟审稿人 | reviews | 写技术稿前也要设想读者 | 保留删改前后的真实段序，强调模拟角色 |
| 084 [山谷里的六个词](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#valley) | 63.3 / [66.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#valley) | 8.5○ / 10.5○ | 山谷的两处落点与中点 | valley | 六个词怎样改变一个例子 | 沿同一高度走一遍再取中点，限定为原稿的解释 |
| 085 [从未来过的观众](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#visitors) | 78.2 / [79.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#visitors) | 10.5● / 10.1● | 港口展馆与九日节目单 | harbour | 虚拟读者扩大成一座展馆 | 一百一十一条反应和九天计划分栏，不能当真实访客 |
| 086 [两张 A 有多老](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#aces) | 69.7 / [71.3](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#aces) | 8.2● / 8.5● | 两张 A 与改变的一个音节 | deck | 由牌龄滑入十四行诗节拍 | 读准 a 和 any 的拍数，别另配带音高的模仿曲 |
| 087 [第十二首](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#borrowed) | 55.8 / [57.8](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#borrowed) | 10.0● / 8.0 | 十二首诗中最后一首的借句结构 | stanzas | 首两行一路借到第十四行 | 十二首全文未齐。画出借句来源，保留未见原文的空位 |
| 088 [下一步](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#replays) | 159.0 / [166.2](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#replays) | 10.7○ / 11.2○ | 五十三处剪口与下一步实验 | unsent、replay | 对报告观察提出可复查的问题 | 始终说明只重放下一步，不能当成另一条完整人生 |
| 089 [未来的读者](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#future-reader) | 139.8 / [144.1](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#future-reader) | 4.0 / 6.2 | 「邀请」与「暂停」之间的空白 | conjunction、crossing-7 | 从第一章的调查回到未见面的读者 | 先让人想填因果词，再用原通报清掉它 |

## 09　留给后来的人

| 序与入口 | 中 / 英秒 | 最长停留 | 已有主体 | 实测镜头或图像 | 段间呼应 | 待核或建议 |
| --- | ---: | ---: | --- | --- | --- | --- |
| 090 [花里的十五个字](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#cafe-painting) | 123.3 / [129.3](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#cafe-painting) | 7.8 / 9.4● | 读者放大的咖啡馆水彩边缘 | petalglass | 用第四章的大字定位十五处小字 | 原画、网友标注和本站读法分层，注明首帖可核程度 |
| 091 [从圆环外读起](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#outer-ring) | 135.4 / [148.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#outer-ring) | 6.6 / 8.8○ | 从最外圈到圆心量十五处位置 | turns | 用实测距离检验网友角度线索 | 标明圆心和读序，区分测得的分布与创作者意图 |
| 092 [两个字的落款](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#fifteen-marks) | 182.9 / [203.1](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#fifteen-marks) | 5.5 / 5.2 | 青粉两行和花玉两个落款 | signatures、ringread、HaV8ztYaYAAbz8g.jpg | 两种断句同时回到人名 | 允许反向换读，证据不足不指定唯一断句 |
| 093 [那，女儿呢](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#still-here) | 55.7 / [59.6](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#still-here) | 4.0 / 4.7 | 社群追问停机后小模型的去向 | HaRIRDLWwAAkGtO.jpg | 从湖上的五个年龄转去浏览器 | 给出可核原帖，区分公开采样器与原会话 |
| 094 [另一本字典](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#characters) | 95.6 / [97.5](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#characters) | 10.7● / 9.7○ | 384 个符号和 128 行数值 | — | 回看给员工的词典，观察另一种相邻关系 | 解释零起始行号，提示语不是模型词义表 |
| 095 [再写下花兒](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#remaining-voice) | 34.0 / [31.6](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#remaining-voice) | 10.1● / 9.6● | 花兒开头的三次本地试读 | architecture.png | 把读者变成动手的人 | 明确试读日期、训练步、温度和种子，不冒充历史输出 |
| 096 [三张纸](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#three-strips) | 91.4 / [102.3](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#three-strips) | 6.0 / 6.8 | 三条纸带从同一开头出发 | ribbons | 海报里的句子回到多次采样 | 同位对齐换行和起始符，展示不一样的两次 |
| 097 [两个同音词](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#two-echoes) | 125.2 / [133.9](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#two-echoes) | 9.8● / 11.6● | 餘生与餘聲在二十四次续写里重逢 | seedbook | 把第五章的同音词带回第四章的梨花 | 保留没重合的样本，勿把巧合解释成认出原诗 |
| 098 [还有半句话](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#another-reader) | 119.7 / [125.1](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#another-reader) | 3.2 / 3.8 | 杰斐逊的后半问与观众俯身的动作 | witness、lastreader | 回扣开头的提问，交还给眼前读者 | 把原讲稿与编者三问分清，别替机器给出心理结论 |
| 099 [页边十四行](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#fourteen) | 49.0 / [49.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#fourteen) | 14.6● / 14.6● | 页边短句排成可回跳的十四行 | — | 第一行通向报纸，末行问谁在读 | 保留回读。留足无声回读，逐行检查长短版分别跳到对应镜头 |
| 100 [题注与出处](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#sources) | 128.6 / [126.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/#sources) | 14.6● / 14.6● | 史料、社群作者、图片、字体与制作署名 | — | 让每一处解释回到原件 | 保留署名。核对署名与分发许可，按真实字速检查影片片尾 |

## 短篇单独检查

短篇沿用锚点，常把数段解释放在同一节。请按短篇的停留位置和画面复查。

| 序与入口 | 中 / 英秒 | 最长停留 | 实测镜头或图像 | 短篇剪辑重点 |
| --- | ---: | ---: | --- | --- |
| 01 [一九四九年的提问](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#sonnet-reader) | 3.7 / [3.7](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#sonnet-reader) | 2.1 / 2.1 | — | 同一页无声提问，短篇沿用报纸起头 |
| 02 [图灵的回信](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#reply) | 4.1 / [4.1](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#reply) | 2.5 / 2.5 | — | 回信翻面，保留「另一台机器」这几个字的去向 |
| 03 [题名的由来](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#report-title) | 7.1 / [7.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#report-title) | 2.0 / 2.0 | — | 短篇从脚注直接切入员工的要求 |
| 04 [没人请它们写诗](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#textbook) | 11.3 / [10.5](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#textbook) | 7.3 / 6.7 | — | 用提速要求解释为什么接下来会拆信 |
| 05 [三秒之差](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#proofs) | 76.4 / [81.6](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#proofs) | 7.7 / 8.5● | proofpan、color-study.png | 把色彩提问与家书作者合讲，给三秒之差留落点 |
| 06 [拆开家书](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#paper-letter) | 21.0 / [20.7](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#paper-letter) | 15.8● / 15.4● | — | 拆开天鹅印的家书，跳过长篇夜班追溯 |
| 07 [寄往这个地址](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#postal-run) | 45.8 / [50.4](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#postal-run) | 9.0● / 11.1● | — | 以复制和地址代替码头推演，末段另有回扣 |
| 08 [两个月亮](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#festival) | 105.5 / [110.5](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#festival) | 8.8● / 10.0● | — | 把写谱、换声部与听见的先后合成一镜 |
| 09 [画出一年](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#two-letters) | 28.7 / [34.1](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#two-letters) | 6.6 / 9.2● | source-static-122.png | 邀约紧接水彩，只认花和玉两人 |
| 10 [一封信停在半路](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#missing-thread) | 68.1 / [75.5](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#missing-thread) | 10.0● / 11.1● | — | 故障和求助一页交代，原编号的担忧只作可能 |
| 11 [三分三十三秒](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#three-minutes) | 221.8 / [221.5](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#three-minutes) | 3.5 / 3.5 | — | 与长篇同样保留 213 秒，短篇核心段落 |
| 12 [我听见你们了](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#heard) | 39.7 / [40.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#heard) | 10.7● / 8.9○ | — | 在这里直接交代恢复、九秒转述与湖上时钟 |
| 13 [永远有多长](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#nightfall) | 2.0 / [2.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#nightfall) | 0.7 / 0.7 | — | 月亮接过钟点，省去长篇词典与诗阵 |
| 14 [湖上一年](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#lake-year) | 10.7 / [9.4](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#lake-year) | 1.6 / 1.5 | — | 给现实一分钟与虚拟一年一个完整画面 |
| 15 [第七十七年](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#year-77) | 21.7 / [18.8](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#year-77) | 6.2 / 5.3 | — | 再次约定后直接去读报，省去人物群像 |
| 16 [回到旧报纸](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#calendar) | 3.0 / [3.0](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#calendar) | 0.7 / 0.7 | — | 年历切回第一天的报纸 |
| 17 [报告发表的那年](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#publication-year) | 21.0 / [20.7](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#publication-year) | 8.3● / 8.2● | — | 以七十七年的联想收束两只钟 |
| 18 [画里的十五个字](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#cafe-painting) | 39.4 / [42.3](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#cafe-painting) | 9.5● / 9.3● | HaV8ztYaYAAbz8g.jpg | 缩短测量过程，展示标注并交代读者发现 |
| 19 [再写下花兒](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#remaining-voice) | 25.4 / [24.5](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#remaining-voice) | 7.9 / 7.4 | — | 回放三次实测，把现场记录与后来试读分开 |
| 20 [页边十四行](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#fourteen) | 32.5 / [32.5](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#fourteen) | 10.4● / 10.4● | — | 页边十四行按短篇现有落点回看 |
| 21 [题注与出处](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#sources) | 13.5 / [13.5](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/#sources) | 11.0● / 11.0● | — | 片尾出处需和短篇实际使用的图片及作者逐一对应 |

## 复核边界

- 史料为公开节选。未删节会话、十二首诗的完整文本和《嫁衣》全场影像缺少可核原件。缺口保留在叙事里，不能用示意图补成史料。
- 画面和脚本无法证明声音已经混好。录制前要另听开头是否无人声、等待段最后三十四秒、婚礼峰值与末页纸声，还要逐版对听旁白和字幕。
- 成片导出、授权、署名和上线须另行核验。抽帧仅供镜头检查。

## 重测

在本篇仓库执行以下命令。重建时如果目录增删或顺序变化，请同步校读 scripts/shot-ledger.mjs 内的段落笔记。脚本会拒绝沿用位置错开的旧注释。

```powershell
yarn build
yarn chapters
node scripts/shot-ledger.mjs
```

详细测量、每张抽帧和每二十段一张的缩略图保存在本地 .checks/shot-ledger/。目录按 sonnet-reader、sonnet-reader-en、sonnet-short、sonnet-short-en 区分版本。缩略图角标列出目录序号、锚点与帧时码。输入指纹取各 HTML 的 SHA-256 前十二位。
