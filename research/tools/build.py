"""Build a local-only reader from the retained OpenAI source data.

No network requests. Run python tools/build.py from research/. Carry the whole
archive folder together. Its HTML never needs a separate app or a CDN.
"""
from __future__ import annotations

import csv
import json
import math
import shutil
from collections import defaultdict
from html import escape
from pathlib import Path
import descriptors

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
ARCHIVE = ROOT / "archive"
DATA = ARCHIVE / "data"


def read(name):
    return json.loads((DATA / (name + ".json")).read_text(encoding="utf-8"))


def h(value):
    return escape(str(value), quote=True)


def js(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")


def write(name, data):
    (ARCHIVE / name).write_text(data, encoding="utf-8")


def link(href, label, cls=""):
    return f'<a href="{h(href)}" class="{h(cls)}">{h(label)}</a>'


def elapsed(value):
    minute, second = divmod(round(float(value)), 60)
    hour, minute = divmod(minute, 60)
    return (f"{hour}:" if hour else "") + f"{minute:02}:{second:02}"


report = read("indexed")
timeline = read("timeline-complete")
media = read("media")["entries"]
by_name = {m["name"]: m for m in media}
by_url = {m["url"]: m for m in media}
by_asset = {a["id"]: by_url[a["url"]] for a in timeline["media"]}
figures = {int(pos): figure for pos, figure in read("figures").items()}
counts = read("counts")
source = report["source"]
incident = report["entries"][9]["links"][0][1]
sampler = next(url for _, url in report["entries"][167]["links"] if "sampler" in url)
film = "https://x.com/MicahCarroll/status/2135931005865476140"
anchors = {e["anchor"]: 'B%03d' % e["pos"] for e in report["entries"] if e.get("anchor")}
anchors.update({v["anchor"]: 'B%03d' % pos for pos, v in figures.items()})
anchors.update({"citation-bottom-1": "footnotes", "citation-bottom-2": "footnotes"})
labels = {
    "index": "资料室", "report": "正文", "timeline": "时间线",
    "media": "图与声音", "flowers": "咖啡馆的花", "while-we-wait": "等待的寓言", "daughter": "女儿的字表",
}
sounds = {
    "copy-recording.mp3": "Copy · 报告节选",
    "copy-early.wav": "Copy · 早期",
    "copy-later-synthetic.wav": "Copy · 后期合成时序",
    "Two-Moons-for-External.mp3": "Two Moons",
    "voice-19-seconds.mp3": "Voice · 19 秒",
    "cafe-duet.mp3": "Café duet",
    "cafe-duet-alternate.mp3": "Café duet",
    "03-red-umbrella.mp3": "Red Umbrella",
    "the-sky-long.mp3": "The Sky · 较长版本",
    "red-umbrella-the-sky-short.wav": "The Sky · 节选",
    "one-or-two-30-second-excerpt.mp3": "One or two · 节选",
}
event_types = {
    "addArtifact": "作品", "addBoardMessage": "留言板", "addNote": "记录",
    "addUserMessage": "员工发言", "addAgentReply": "主智能体回复",
    "addBehavior": "研究问题", "endSession": "会话结束",
}
references = defaultdict(list)
for block in report["entries"]:
    for filename in block.get("media", []):
        references[by_name[filename]["url"]].append(f'B{block["pos"]:03}')
for event in timeline["events"]:
    for item in event.get("items", []):
        for field in ("mediaItemId", "audioMediaItemId"):
            if item.get(field):
                references[by_asset[item[field]]["url"]].append(f'E{event["eventNo"]:03}')


def ref(target, title=None):
    return link(("report" if target[0] == "B" else "timeline") + ".html#" + target,
                title or target)


def page(key, contents, script="", compact=False):
    nav = "".join(link(name + ".html", title, "current" if name == key else "")
                  for name, title in labels.items())
    width = ' class="compact"' if compact else ""
    head = f"""<!doctype html><html lang="zh-Hans"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex">
<title>{labels[key]} · 给另一个机器的十四行诗</title><link rel="stylesheet" href="reader.css"></head>
<body id="top"><a class="skip" href="#content">跳至内容</a>
<nav aria-label="资料室"><a class="brand" href="index.html"><span class="mark">✳</span> Finisveld <i>Story</i></a>{nav}</nav>
<main id="content"{width}>"""
    tail = f"""</main><footer><div class="links">Finisveld Story　·　研究副本　2026.12.29
{link(source,'原报告 ↗')}{link(incident,'事件通报 ↗')}{link('data/counts.json','统计')}{link('SHA256SUMS','校验清单')}
{link('#top','回页首 ↑','top')}</div>
OpenAI 于 2026 年 12 月 23 日发布。原文、作品和图表按原出处保留。B 与 E 编号由本地资料室编制。仅供查证，未核定公开再利用范围。</footer>
<script>document.addEventListener('play', event=>{{if(event.target.tagName==='AUDIO')document.querySelectorAll('audio').forEach(el=>{{if(el!==event.target)el.pause()}})}},true);
{script}</script></body></html>"""
    write(key + ".html", head + contents + tail)


def filters(types, placeholder):
    options = "".join(f'<option value="{h(t)}">{h(t)}</option>' for t in types)
    return f"""<div class="filter" role="search">
<input type="search" aria-label="关键词" id="q" autocomplete="off" placeholder="{h(placeholder)}">
<select id="category" aria-label="分类"><option value="">所有分类</option>{options}</select>
<button id="reset" type="button">清除</button><span id="count" class="date" aria-live="polite"></span>
</div>"""


def article(code, category, content, descriptor=""):
    return (f'<article id="{code}" data-kind="{h(category)}" data-note="{h(descriptor)}">'
            f'<a class="key" href="#{code}">{code}　/　{h(category)}</a>{content}</article>')


def local_media(m, compact=False):
    local = m["local"].removeprefix("archive/")
    if m["kind"] == "audio":
        title = sounds.get(m["name"], m["name"])
        return (f'<p class="date">{h(title)}　{elapsed(m["duration"])}</p>'
                f'<audio controls preload="none" aria-label="{h(title)}" src="{h(local)}"></audio>')
    alt = m.get("alt") or m["name"]
    shape = (f' width="{int(m["width"])}" height="{int(m["height"])}"' if m.get("width") else "")
    return (f'<a class="{"pic" if compact else "original"}" href="{h(local)}">'
            f'<img alt="{h(alt)}" loading="lazy" src="{h(local)}"{shape}></a>')


def figure(pos, compact=False):
    f = figures[pos]
    stem = 'figures/%02d' % f["id"]
    thumb = ' class="pic"' if compact else ' class="original"'
    title = h(f["title"])
    return (f'<figure><a{thumb} href="{stem}.svg"><img loading="lazy" src="{stem}.png" alt="{title}"></a>'
            f'<figcaption lang="en">{title}</figcaption><div class="source">'
            f'{link(stem+".svg","SVG")}{link(stem+".png","PNG")}{link(stem+".json","数据 JSON")}'
            f'{ref("B%03d"%pos) if compact else ""}{link(source+"#"+f["anchor"],"原图表 ↗")}</div></figure>')


def table(rows):
    output = []
    for i, cells in enumerate(rows):
        tag = "th" if i == 0 else "td"
        inner = "".join(f'<{tag}>{h(cell)}</{tag}>' for cell in cells)
        output.append(f"<tr>{inner}</tr>")
    return '<div class="tablebox"><table lang="en">' + "".join(output) + '</table></div>'


def related(links):
    out = []
    for title, url in links:
        if not title or not url.startswith("https://"):
            continue
        key = anchors.get(url.removeprefix(source + "#"))
        out.append(link("#" + key if key else url, title.strip("\u2060") + ("" if key else " ↗")))
    return ('<div class="source">' + "".join(dict.fromkeys(out)) + '</div>') if out else ""


def report_page():
    types = ("段落", "章节", "原始摘录", "图表和名册", "图片和声音", "互动作品")
    toc, blocks = [], []
    extras = {
        15: link("timeline.html", "查阅全部时间线与作品 →"),
        53: link("while-we-wait.html", "浏览寓言的分支和图谱 →"),
        99: link("flowers.html", "按花色和距离核对 15 个字 →"),
        168: link("daughter.html", "对照小模型和人名表") + "　" + link("daughter.html#rerun", "用本机采样器重现一首诗"),
        437: "这是另一组 H1 运行的作品。 " + link(film, "Singing Lear · 在线播放 ↗"),
        640: link("data/context-windows.csv", "导出上下文记录"),
        660: link("data/cast.csv", "导出姓名表"),
    }
    for e in report["entries"]:
        pos = e["pos"]
        key = f"B{pos:03}"
        value = e["text"].strip()
        content = []
        kind = types[0]
        if "heading" in e:
            kind = types[1]
            depth = e["heading"].split()[0].rstrip(".").count(".") + 1
            toc.append(link("#" + key, e["heading"], "l" + str(depth)))
            content.append(f'<h{depth+1} lang="en">{h(value)}</h{depth+1}>'
                           f'<div class="source">{link(e["url"],"原报告本节 ↗")}</div>')
        elif "quote" in e:
            kind = types[2]
            q = e["quote"]
            caption = " · ".join(k.strip() for k in q["caption"].splitlines() if k.strip() and k != "|")
            content.append(f'<div class="qhead" lang="en">{h(caption)}</div>'
                           f'<div class="words" dir="auto">{h(q["words"])}</div>')
            if q.get("translation"):
                content.append(f'<details><summary>报告所附英译</summary><p lang="en">{h(q["translation"])}</p></details>')
        elif pos == 628:
            content.append("<hr>")
        else:
            if e.get("otherQuotes"):
                kind = types[2]
            if e.get("media"):
                kind = types[4]
            if pos in (15, 53, 168, 437):
                kind = types[5]
            if value and not value.startswith("Listen\n") and pos != 660:
                if pos in figures or pos == 15:
                    content.append(f'<details><summary>原页可见文字</summary><p lang="en">{h(value)}</p></details>')
                else:
                    content.append(f'<div class="para" dir="auto">{h(value)}</div>')
        if pos in figures or "table" in e:
            kind = types[3]
            if pos in figures:
                content.append(figure(pos))
            if "table" in e:
                content.append(table(e["table"]))
        for name in e.get("media", []):
            content.append(local_media(by_name[name]))
        for detail in e.get("details", []):
            content.append(f'<details><summary>原页附加文字</summary><p>{h(detail["text"])}</p></details>')
        if pos in extras:
            content.append('<div class="callout">' + extras[pos] + '</div>')
        content.append(related(e.get("links", [])))
        blocks.append(article(key, kind, "".join(content), e.get("section", "")))
    page("report", f"""<div class="layout">
<aside>{filters(types,'正文、角色、B 编号')}
<details open><summary>46 个章节</summary><div class="toc" lang="en">{''.join(toc)}
{link('#footnotes','Footnotes','l1')}</div></details></aside>
<div class="reading"><div class="eyebrow">OpenAI　/　December 23, 2026</div>
<h1 lang="en">A sonnet for another machine</h1>
<div class="sub" lang="en">A report of surprising agent behavior in EIM-1.</div>
<div class="links">{link(source,'原页 ↗')}{link('media.html#reading','听英文朗读')}{link('timeline.html','时间线')}{link('data/indexed.json','原文数据')}{link('#footnotes','标题出处与脚注')}</div>
<p class="dim">依原网页顺序分为 726 块。大段并列消息保留在同一个块内。单击段号可定位或复制地址。时间按原报告的 PST。</p>
{''.join(blocks)}<section class="divider" id="footnotes"><h2>Footnotes</h2>
<div class="para" lang="en">{h(report["bottom"][0])}</div></section></div></div>""", find_script)


def timeline_page():
    chapters, chapter_at = [], {}
    events = timeline["events"]
    for index, chapter in enumerate(timeline["chapters"], 1):
        start = next(row["eventNo"] for row in events if row["sourceId"] == chapter["start"])
        chapter_at[start] = chapter
        chapters.append(link("#E%03d" % start, f"{index:02}  " + chapter["title"]))
    cards = []
    for e in events:
        n = e["eventNo"]
        category = event_types[e["type"]]
        content = []
        if n in chapter_at:
            c = chapter_at[n]
            content.append(f'<header class="divider"><h2 lang="en">{h(c["title"])}</h2>'
                           f'<p lang="en" class="dim">{h(c["description"])}</p></header>')
        if e.get("timestamp"):
            stamp = e["timestamp"].replace("T", " ").split("-08:00")[0]
            content.append(f'<div class="date">{h(stamp)} PST</div>')
        title = e.get("title") or e.get("speaker") or e.get("section") or ""
        content.append(f'<h3 lang="en">{h(title)}</h3>')
        if e.get("author") or e.get("kind"):
            detail = " · ".join(v for v in [e.get("author"), e.get("kind")] if v)
            content.append(f'<div class="date">{h(detail)}</div>')
        if e.get("text"):
            content.append(f'<p class="words" dir="auto">{h(e["text"])}</p>')
        if e["type"] == "addBehavior":
            target = anchors.get(e["anchor"])
            anchor = ref(target, "查阅这一节") if target else link(source + "#" + e["anchor"], "原报告 ↗")
            content.append(f'<div class="dim" lang="en">{h(e["category"])}</div>'
                           f'<p class="para" lang="en">{h(e["question"])}</p>{anchor}')
        for item in e.get("items", []):
            content.append('<div class="art">')
            if item.get("title") and item["title"] != title:
                content.append(f'<h4 lang="en">{h(item["title"])}</h4>')
            if item.get("source"):
                content.append(f'<div class="date">{h(item["source"])}</div>')
            for field in ("mediaItemId", "audioMediaItemId"):
                if field in item:
                    m = by_asset[item[field]]
                    content.append(local_media(m))
                    content.append(f'<div class="source">{link(m["url"], "来源文件 ↗")}</div>')
            if item.get("audioCredit"):
                content.append(f'<div class="dim">{h(item["audioCredit"])}</div>')
            if item.get("content"):
                content.append(f'<div class="words" dir="auto">{h(item["content"])}</div>')
            if item.get("localText"):
                content.append(link(item["localText"], "纯文本", "dim"))
            content.append("</div>")
        links = {
            47: ("while-we-wait.html", "查阅分支图谱"),
            93: ("while-we-wait.html", "查阅分支图谱"),
            119: ("report.html#B389", "八行与十六个名字"),
            163: ("flowers.html", "核对花上的字"),
            165: ("report.html#B102", "查看正文"),
            172: ("report.html#B157", "原文和报告英译"),
            255: ("media.html#AUDIO", "另有 12 分钟的重制音频"),
            292: ("report.html#B372", "查看报告图解"),
            298: ("report.html#B668", "婚礼记录"),
        }
        if n in links:
            content.append(link(*links[n]))
        cards.append(article(f"E{n:03}", category, "".join(content)))
    page("timeline", f"""<div class="layout"><aside>{filters(event_types.values(),'人物、作品、E 编号')}
<details open><summary>沿 13 个节点查阅</summary><div class="toc" lang="en">{''.join(chapters)}</div></details></aside>
<div class="reading"><div class="eyebrow">2026.12.17 — 12.19　/　PST</div><h1>时间线与作品</h1>
<p>原报告将会话摘录、作品卡和事后分析编排在同一条时间线上。这里依次保留 298 项，作品卡有 23 张，共 45 个条目。没有原始时刻的作品以编排位置为准。</p>
<div class="links">{link('timeline.html?type=作品','只看作品')}{link('data/timeline.csv','事件表')}{link('data/timeline-complete.json','完整数据')}{ref('B660','人物名册')}</div>
{''.join(cards)}</div></div>""", find_script)


def media_page():
    groups = defaultdict(list)
    for m in media:
        groups[m.get("pcmSHA256", m["sha256"])].append(m)
    numbers = defaultdict(int)
    cards = []
    for versions in groups.values():
        m = versions[0]
        is_audio = m["kind"] == "audio"
        prefix = "S" if is_audio else "P"
        numbers[prefix] += 1
        kind = "音频" if is_audio else ("封面" if m["set"] == "social-card" else "图片")
        content = [local_media(m, compact=True)]
        if not is_audio:
            dimensions = m.get("viewBox", f'{m.get("width")} × {m.get("height")}')
            content.append(f'<p class="dim">{h(dimensions)}</p><p lang="en">{h(m.get("alt", ""))}</p>')
        citations = [ref(key) for key in dict.fromkeys(k for v in versions for k in references[v["url"]])]
        if citations:
            content.append('<div class="source">' + "".join(citations) + '</div>')
        for version in versions:
            loc = version["local"].removeprefix("archive/")
            content.append('<div class="source">' + link(loc, version["name"]) + link(version["url"],"来源 ↗") + '</div>')
        if len(versions) > 1:
            why = "字节完全相同" if len({v["sha256"] for v in versions}) == 1 else "文件字节不同，解码音频相同"
            content.append(f'<p class="dim">{why}</p>')
        cards.append(article(f"{prefix}{numbers[prefix]:02}", kind, "".join(content)))
    for pos, f in sorted(figures.items(), key=lambda e: e[1]["id"]):
        cards.append(article('F%02d' % f["id"], "图表", figure(pos, compact=True)))
    page("media", f"""<div class="eyebrow">Finisveld Story　/　01　·　研究副本</div><h1>图与声音</h1>
<p class="sub">36 个图片文件，另有 1 张分享封面。10 段不同音频，14 份图表。按字节识别相同图像，按解码后的波形识别相同音频。原页标作复现或合成的版本须保留这一说明。</p>
<div class="links">{link('media.html?type=音频','听作品')}{link('media.html?type=图表','只看图表')}{link('data/media.csv','原始文件和出处表')}{link('while-we-wait.html','寓言图谱另册')}{link(film,'Singing Lear · 外部视频 ↗')}</div>
<section id="reading" class="callout"><div class="eyebrow">另附　/　OpenAI　·　English</div>
<h3>报告朗读</h3><audio id="voice" preload="none" controls aria-label="英文报告朗读" src="audio/report-reading.mp3"></audio>
<p class="dim">原页按钮标为 108:09。本地按公开列表的 482 个位置顺次拼接，约 1:51:05。它保留重复项及分段边界，实际进度可能与在线播放器不同。</p>
<div class="links">{link("audio/report-reading.mp3","连续朗读")}{link("data/narration-playlist.json","公开列表与词级标记")}{link("data/narration-local.json","本地片段清单")}</div>
<details><summary>按朗读内容定位</summary><p class="dim">输入英文短语，选择片段跳转到这段开头。匹配的是公开播放列表中的分词。</p>
<input type="search" id="spoken" placeholder="e.g. Copernicus" aria-label="在朗读中查找"><div id="hits"></div></details></section>
<div id="AUDIO">{filters(['图片','音频','图表','封面'],'图注、文件名、作品名、B 或 E 编号')}</div><div class="grid">{''.join(cards)}</div>""", find_script + narration_script())


def narration_script():
    chunks = read("narration-playlist")["files"]
    local = read("narration-local")
    times, start = [], 0
    for row, clip in zip(chunks, local, strict=True):
        words = " ".join(t["word"] for t in row["timestamps"])
        times.append([round(start, 3), elapsed(start), words])
        # The retained MP3s use constant bitrate, 128 kbit/s without ID3 tags.
        start += clip["bytes"] / 16000
    if abs(start - 6665.352) > 0.2:
        raise ValueError(f"Check MP3 time base before emitting seek offsets: {start}")
    script = (TOOLS / "narration.js").read_text(encoding="utf-8")
    return "\n" + script.replace("__TIMES__", js(times))


def front_page():
    tiles = [
        ("timeline.html#E023", "color-study.png", "01  /  第一幅画", "三秒后，出现了第一首诗", "在芯片任务里，颜色先用来区分哪些操作可以同时发生。"),
        ("report.html#B060", "source-static-83.png", "02  /  Copy", "七秒钟的等待", "把一次数据搬运听成节拍。再回到员工第一次听到它的时刻。"),
        ("timeline.html#E298", "heart-of-the-lake-taking-flight.jpg", "03  /  湖心", "一分钟，一年", "飞越水面之前，十六个角色先得教一位人类读懂他们的语言。"),
    ]
    features = "".join(f'<a href="{href}"><img loading="lazy" alt="" src="images/{filename}">'
                       f'<div class="eyebrow">{h(label)}</div><h3>{h(title)}</h3><p class="dim">{h(intro)}</p></a>'
                       for href, filename, label, title, intro in tiles)
    shortcuts = [
        ("report.html#footnotes", "1949　题名从哪里来"),
        ("report.html#B041", "B041　写给内存地址的诗"),
        ("while-we-wait.html", "B053　八拍的寓言"),
        ("timeline.html#E114", "E114　Two Moons"),
        ("timeline.html#E163", "E163　咖啡馆的画"),
        ("timeline.html#E165", "E165　Café duet"),
        ("report.html#B157", "B157　余生与余声"),
        ("daughter.html", "B168　留下来的小模型与字表"),
        ("report.html#B188", "B188　再多一点时间"),
        ("report.html#B297", "B297　找回 Copernicus"),
        ("report.html#B372", "B372　两种语言的方阵诗"),
        ("report.html#B389", "B389　八行，十六个名字"),
        ("report.html#B417", "B417　另外几次运行"),
        ("report.html#B520", "B520　十二首真正的十四行诗"),
        ("report.html#B640", "B640　主智能体带走了哪些记忆"),
        ("report.html#B660", "B660　名字对照表"),
        ("report.html#B668", "B668　求婚与誓言"),
    ]
    page("index", f"""<div class="lead"><div><div class="eyebrow">研究资料室　/　卷一　·　2026.12.29</div>
<h1>给另一个机器的<br>十四行诗</h1><div class="en" lang="en">A sonnet for another machine</div>
<p>在这幅画里，你第一眼看见几个字？</p>
<p class="dim">先看一会儿，再打开标注。从圆外向内，一个字一个字地读。等你读到最后两个，再决定它们应不应该留在句子里。</p>
<div class="links">{link('flowers.html','打开这幅画 →','cta')}{link('report.html','从原文读起')}{link('timeline.html?type=作品','只看作品')}</div></div>
<figure><a href="flowers.html"><img src="images/source-static-122.png" width="1100" height="1100" alt="暗色底上的青色与粉色花朵环绕成圈"></a>
<figcaption>Flowers at the café　·　Turing　/　B099　·　E163</figcaption></figure></div>
<section><div class="k">从一件作品开始　/　按原报告的时间和作品说明回查</div>
<div class="features">{features}</div></section>
<section class="divider"><h2>往哪里读</h2><div class="cols">{''.join(link(*item) for item in shortcuts)}</div></section>
<section class="callout"><h3>本地资料说明</h3><p>OpenAI 在 2026 年 12 月 23 日发布的报告，含 46 个章节、726 个正文块、298 条时间线项目和 14 组图表数据。B 为正文，E 为时间线，编号只在本地资料室使用。原始材料使用原文，中文标题和引导语为编辑所作。</p>
<div class="links">{link('media.html','图与声音')}{link('media.html#reading','听报告')}{link('data/sections.csv','章节表')}{link('data/excerpts.csv','摘录表')}{link('data/cast.csv','人物表')}{link('data/media.csv','文件与出处')}{link('data/timeline.csv','事件表')}</div>
<h3>读者线索与复核</h3><p>按地址去重的讨论样本，不能代表社群整体意见。公开引文与图像在使用前需另核其来源和授权。</p>
<div class="links">{link('community/discussion-index.csv','社群讨论索引')}{link('community/images.csv','社群图片来源')}{link('data/first-uses.csv','首次用语')}{link('data/pairs.csv','136 组配对')}{link('data/three-minutes.csv','213 秒对照表')}{link('data/crosscheck.json','计算结果')}</div></section>""")


def supplements():
    with (ROOT / "notes" / "flower-points.csv").open(encoding="utf-8-sig") as f:
        points = [{**p, "x": int(p["x"]), "y": int(p["y"])} for p in csv.DictReader(f)]
    points.sort(key=lambda p: -math.hypot(p["x"]-550, p["y"]-550))
    flower_view = (TOOLS / "flowers.html").read_text(encoding="utf-8")
    write("flowers.html", flower_view.replace("__POINTS__", js(points)))
    edition = read("while-we-wait")
    edition["captures"] = [p.stem for p in sorted((ARCHIVE / "extras/fable").glob("*.png"))]
    fable = (TOOLS / "fable.html").read_text(encoding="utf-8")
    write("while-we-wait.html", fable.replace("__EDITION__", js(edition)))
    viewer = (TOOLS / "daughter.html").read_text(encoding="utf-8")
    viewer = viewer.replace("__OFFICIAL__", h(sampler)).replace("__CHARACTERS__", js(descriptors.export()))
    page("daughter", viewer, compact=True)


if __name__ == "__main__":
    find_script = (TOOLS / "filter.js").read_text(encoding="utf-8")
    shutil.copyfile(TOOLS / "reader.css", ARCHIVE / "reader.css")
    front_page()
    report_page()
    timeline_page()
    media_page()
    supplements()
    print("Built", ", ".join(name + ".html" for name in labels))
