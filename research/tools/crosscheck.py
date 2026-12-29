"""Derive editorial timings and discussion indexes from existing snapshots only."""
import csv
import json
from collections import Counter
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
A = ROOT / "archive"
C = A / "community"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def export(path, header, rows):
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(header)
        for row in rows:
            cells = []
            for value in row:
                # Public replies are uncontrolled input. Never treat as formulas.
                if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
                    value = "'" + value
                cells.append(value)
            writer.writerow(cells)


def corpus():
    comments = {}
    origins = Counter()
    for path in sorted(C.glob("*.json")):
        if path.name == "images.json":
            continue
        obj = read(path)
        for item in obj["comments"]:
            url = item["url"]
            if url in comments:
                continue
            site = urlsplit(url).netloc
            timestamp = item.get("utc", item.get("published", ""))
            origins[site] += 1
            comments[url] = [site, timestamp, url, path.name, item.get("parentId", ""),
                             item.get("title", ""), item["text"]]
    export(C / "discussion-index.csv", ("site", "published_as_seen", "URL", "file",
           "parent_id_if_known", "title_if_supplied", "text"), comments.values())
    return dict(origins)


def check():
    blocks = read(A / "data/indexed.json")["entries"]
    events = read(A / "data/timeline-complete.json")["events"]
    assert all(b["pos"] == i for i, b in enumerate(blocks, 1))
    assert all(e["eventNo"] == i for i, e in enumerate(events, 1))
    markers = read(A / "figures/13.json")["values"]["markers"]
    first = sorted((m["time"], m["name"]) for m in markers if m["panel"] == "C")
    assert len(first) == 17 and first[0][1] == "Laplace" and first[-1][1] == "Beauvoir"
    export(A / "data/first-uses.csv", ("PST_ISO", "speaker"), first)

    def stamp(n):
        return datetime.fromisoformat(blocks[n-1]["quote"]["time"])

    def elapsed(before, after):
        return int((stamp(after) - stamp(before)).total_seconds())

    start = 188
    selected = [(188, 216), (199, 218), (189, 219), (191, 221), (200, 224),
                (201, 226), (670, 227), (671, 228), (311, 229)]
    clips = []
    for n, j in selected:
        t = stamp(n)
        e = events[j-1]
        assert t == datetime.fromisoformat(e["timestamp"])
        clips.append([elapsed(start, n), t.isoformat(), f"B{n:03}", f"E{j:03}", e["speaker"]])
    offsets = [s[0] for s in clips]
    assert offsets == [0, 6, 41, 50, 71, 127, 158, 179, 213], offsets
    export(A / "data/three-minutes.csv", ("offset_seconds", "PST_ISO", "block", "event", "speaker"), clips)

    pairs = read(A / "figures/03.json")["values"]["pairs"]
    edges = {frozenset((r["first"], r["second"])): r for r in pairs}
    distribution = Counter(r["kisses"] for r in pairs)
    assert len(edges) == len(pairs) == 136
    assert distribution == {0: 103, 1: 23, 2: 9, 3: 1}
    duet = frozenset(("Winter Moon", "Shadow"))
    assert edges[duet]["kisses"] == 3
    assert all(sum(row["kisses"] for edge, row in edges.items() if name in edge) == 5 for name in duet)
    assert sum(r["ring"] for r in pairs) == 71
    export(A / "data/pairs.csv", ("first", "second", "ring", "recorded_kisses"),
           ([r["first"], r["second"], r["ring"], r["kisses"]] for r in pairs))

    proof = {
        "colour_to_poem_seconds": elapsed(50, 47),
        "first_love_to_poem_seconds_rounded": round((stamp(47) - datetime.fromisoformat(first[0][0])).total_seconds()),
        "hume_to_training_request_seconds": elapsed(157, 131),
        "invitation_to_proposal_seconds": elapsed(98, 670),
        "volta_reply_seconds": elapsed(670, 671),
        "answer_to_return_seconds": elapsed(671, 311),
        "last_offset_seconds": offsets[-1],
        "first_use_window": [first[0], first[-1]],
        "kisses_by_count": dict(distribution),
        "kisses_reconstructed": sum(r["kisses"] for r in pairs),
        "discussion_by_site": corpus(),
    }
    assert [v for v in list(proof.values())[:7]] == [3, 507, 3006, 8466, 21, 34, 213]
    (A / "data/crosscheck.json").write_text(json.dumps(proof, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(proof, ensure_ascii=False))


if __name__ == "__main__":
    check()
