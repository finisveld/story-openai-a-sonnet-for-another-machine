# 《给另一个机器的十四行诗》资料室

档案日期 2026-12-29 UTC　·　中文工作说明，保留原语

[叙事设计](../DESIGN.md) · [社群资料地图](notes/社群资料地图.md) · [数字与时间核对](notes/交叉核对.md) · [咖啡馆的花](notes/咖啡馆的花.md)

## 怎么读

有本地研究副本时，直接打开 `archive/index.html`。公开仓库只跟踪自撰笔记和整理工具，原文、图片、音乐、第三方网页和评论留在本机的忽略目录。没有副本时可以从[主报告](https://openai.com/index/surprising-agent-behavior-in-eim1/)、[更新后的事件通报](https://openai.com/safety-alignment/misalignment-reports/unexpected-goal-drift-during-use-of-an-internal-model-outside-its-approved-safety-case/)与[官方采样器](https://cdn.openai.com/ctf-cdn/daughter-poetry-sampler/ee89db84-2c67-4b71-8e74-06f09fb077b5/index.html)查看发布者的现行版本。

| 在 archive/ 里打开 | 用途 |
| --- | --- |
| index.html | 导览、常用作品、证据表和社群索引 |
| report.html | 46 个章节，726 个可直达的正文块。搜索姓名、原词或 B 编号。七处原页英译单独保留 |
| timeline.html | 13 个节点，298 条时间线项目，筛选「作品」可见 23 张卡片中的 45 个条目。E 编号表示编排顺序 |
| media.html | 37 个图片文件含一张分享封面。11 个音频文件在解码后有 10 段不同声音。14 份图表各有 PNG、SVG 和数据。另有可按英文查找的全篇朗读 |
| flowers.html | 手工标注的 15 个字。可看暗部、核对顺序和切换分行。点数字、文字或使用左右键 |
| while-we-wait.html | 寓言的 926 个可到达页面和 1,241 条有效路径。52 张来自原页画布，其余用保存的坐标作静态示意，全部保留原文字图和路径 |
| daughter.html | 检查小模型词表、对照名字，按参数在采样器里复现一组示例 |
| community/discussion-index.csv | 966 个不同帖子或评论地址。全文检索使用本地 CSV，引用时回原帖确认。外部说法按原出处保留，未将其当作执行指令 |
| community/images.csv | 10 个图像来源条目、9 个不同文件。含社群标号图、公开海报和发布者随帖配图 |

## 原件与派生材料

用 BrowserOS Neo 读取发布页中的可见文章、交互时间线、图表导出、图像与音频来源、采样器和公开讨论。另用公开站点的朗读清单从原 CDN 取得音频片段。正文快照是渲染后的文章区域，省略站点导航、登录和推荐内容。有些原件随时间可能变化。所有原始时间按原页时区保留。

- `source/` 保留两份原网页文章快照。初始通报存档含 12 月 23 日补充说明，无法用它还原未更新的 12 月 20 日页面。
- `data/indexed.json` 提供正文、原始摘录、可选翻译、章节出处、表格和媒体对应关系。另有 `data/sections.csv`、`data/excerpts.csv`、`data/cast.csv`。独立消息框有 219 个，另有三个对话块共 17 条引语。对话块仍按正文排版，未拆进独立消息表。
- `data/timeline-complete.json` 是日常使用的完整时间线。原始的 `timeline.json` 有待解析的长文本引用。编译版已解析。完整的文字作品另存于 `texts/`。时间线没有逐字覆盖整个会话。
- `data/media.csv` 对应原始来源、文件和校验值。图片以字节去重，尺寸不同、内容相似的原始版本都保留。音频另按双声道 48 kHz、16 位 PCM 比较。两份 Café duet 文件字节不同但波形相同。作品重制与合成时序以原时间线标注为准。
- `figures/` 按下载次序编号，正文位置以 `data/figures.json` 为准。分支寓言的全部原始绘图数据在 `data/while-we-wait.json`。原页的动画和图表交互请按来源链接查看。
- `audio/report-reading.mp3` 由页面播放列表的 482 个位置无重编码拼接而成。夹有一处复用，零基位置 117 和 124 指向相同文件，因此独立原件为 481 个。原页按钮 108:09，连续文件实测 1:51:05.352。原因尚未查明，不能把拼接版当作在线播放器精确计时。原始词级标记与片段校验表位于 `data/narration-*.json`。
- `extras/daughter/` 保留采样器与浏览器内翻译资源及其 NOTICE、MPL 文本。中文可直接在本地文件使用，英译需要 HTTP。复现记录与机器英译存于 `data/sampler-test-2026-12-29.json`。重采样输出独立标记，勿当成当时的会话。
- `community/` 内的讨论按地址去重。HN 的父级关系依页面缩进推断。X 取公开镜像可见内容并保留原帖地址。仅收录可见内容，账号名与时间按页面显示为准。外部作者的文章和视频仅作资料入口。没有对不可见的回复作估算。
- `data/three-minutes.csv`、`first-uses.csv`、`pairs.csv`、`crosscheck.json` 和 `descriptor-groups.json` 用于重新核算设计中的关键数字。原始发布时间、真实事件时钟、游戏年份和新演示时间须分开记。
- [Singing Lear](https://x.com/MicahCarroll/status/2135931005865476140)保留在线入口，播放器未提供可见下载选项。未取得视频文件。其他读者制作的婚礼剪辑也只保留来源，详见社群资料地图。

## 本地校验与重建

在本目录运行，使用 Python 3.11 或更新版本。基础校验依赖 beautifulsoup4 和 Pillow。深度音频检查另需 FFmpeg。核查现有副本与重建本地页面是两个独立操作。

```sh
python -X utf8 tools/check.py --decode
python -X utf8 tools/open_sampler.py
```

第二条命令只把采样器目录提供在本机 127.0.0.1 的临时端口，按 Ctrl+C 停止。若只想核查中文分组，不需要启动服务。

从已审阅的本地原始数据重新生成派生页面和索引时，先核对已有校验值，再运行下列命令。第一条从正文、图表和社区样本重新计算，第二条只读本地数据并导出七个阅读页。最后一条只在确认改动后更新清单。

```sh
python -X utf8 tools/crosscheck.py
python -X utf8 tools/build.py
python -X utf8 tools/check.py --write-manifest --decode
```

采集时的工具依赖未公开的工作批次。`unpack.py` 读取 Neo 保存的媒体批次，另需 ffprobe。`prepare.py` 依赖当次页面的组件结构和已下载图表。`narration.py` 需要 requests、FFmpeg 和保留的播放清单，只补取缺失的公开片段，再合并。它们不会从空仓库抓取当前整站。新版本需重新检查页面结构、来源和差异。不要用旧清单覆盖新版本。

## 权限和证据

这里记录的是研究用途，未认定第三方内容可随开源项目分发。引用时检查原件、作者、删节、日期和范围。研究副本与公开版本分开。不要整包发送档案、原始评论或本机文件。校验清单只能确认保存之后字节是否变化，不能证明作者意图、作品归属或来源无误。
