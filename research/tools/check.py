"""Verify the 2026-12-29 local packet. Run from any directory with Python 3.11+."""
import argparse
import csv
import gzip
import hashlib
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import urlsplit, unquote

from bs4 import BeautifulSoup
from PIL import Image

A = Path(__file__).resolve().parents[1] / "archive"
SUMS = A / "SHA256SUMS"


def get(name):
    return json.loads((A / name).read_text("utf-8"))


def digest(p):
    with p.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def check_files():
    for entry in get("data/media.json")["entries"] + get("community/images.json"):
        path = A.parent / entry["local"]
        assert path.is_relative_to(A)
        assert path.stat().st_size == entry["bytes"] and digest(path) == entry["sha256"], path
    for p in A.rglob("*"):
        if p.suffix.lower() in (".png", ".jpg", ".webp"):
            with Image.open(p) as img:
                img.verify()
        if p.suffix.lower() == ".svg":
            markup = p.read_text(encoding="utf-8").lower()
            assert "<svg" in markup and "<script" not in markup, p
    clip_rows = get("data/narration-local.json")
    score = get("data/narration-playlist.json")["files"]
    assert len(score) == len(clip_rows) == 482
    assert len({c["file"] for c in clip_rows}) == 481
    assert sum(len(s["timestamps"]) for s in score) == 17940
    for c, s in zip(clip_rows, score):
        p = A / "audio/reading" / c["file"]
        assert digest(p) == c["sha256"] and p.stat().st_size == c["bytes"]
        assert c["seq"] == s["i"]
    mt = A / "extras/daughter/mt"
    manifest = (mt / "assets.js").read_text(encoding="utf-8")
    parts, checks = [json.loads(o) for o in re.findall(r"const \w+ = (\{.*?\});", manifest, re.S)]
    for name, files in parts.items():
        compressed = b"".join((mt / obj["file"]).read_bytes() for obj in files)
        assert len(compressed) == sum(f["size"] for f in files)
        assert hashlib.sha256(gzip.decompress(compressed)).hexdigest() == checks[name], name
    sample = get("data/sampler-test-2026-12-29.json")
    assert sample["matchPosterAtSeed2"] and sample["externalRequests"] == 0
    assert [row["seed"] for row in sample["results"]] == ["Seed 2", "Seed 3", "Seed 4"]
    assert len({row["original"] for row in sample["results"]}) == 3
    assert all(len(row["original"]) == 16 for row in sample["results"])
    for i in range(1, 15):
        for ext in ("svg", "png", "json"):
            assert (A / f"figures/{i:02}.{ext}").is_file()
    print("Checked original media, charts, 482 reading positions and five translation bundles.")


def check_pages():
    pages = {p: BeautifulSoup(p.read_text("utf-8"), "html.parser") for p in A.glob("*.html")}
    assert len(pages) == 7, list(pages)
    ids = {p: {element["id"] for element in dom.select("[id]")} for p, dom in pages.items()}
    branches = get("data/while-we-wait.json")["pages"]
    seen, todo = set(), ["opening"]
    while todo:
        key = todo.pop()
        if key not in seen:
            seen.add(key)
            todo.extend(item["to"] for item in branches[key]["choices"] if item["to"] is not None)
    assert len(seen) == len(branches) == 926
    for p, dom in pages.items():
        assert len(ids[p]) == len(dom.select("[id]")), f"Duplicate id in {p}"
        for el in dom.select("[href], [src]"):
            value = el.get("href", el.get("src"))
            u = urlsplit(value)
            if u.scheme or u.netloc:
                assert u.scheme == "https" and el.name == "a", (p.name, value)
                continue
            target = (p.parent / unquote(u.path)).resolve() if u.path else p
            assert target.is_file(), (p.name, value)
            if target in ids and u.fragment:
                accepted = ids[target] | (seen if target.name == "while-we-wait.html" else set())
                assert unquote(u.fragment) in accepted, (p.name, value)
    b = pages[A / "report.html"].select("article")
    e = pages[A / "timeline.html"].select("article")
    assert [node["id"] for node in b] == [f"B{j+1:03d}" for j in range(726)]
    assert [node["id"] for node in e] == [f"E{j+1:03d}" for j in range(298)]
    assert len(pages[A / "media.html"].select("article")) == 61
    for block, node in zip(get("data/indexed.json")["entries"], b):
        if "quote" in block:
            assert block["quote"]["words"] == node.select_one(".words").get_text(), block["pos"]
            if "translation" in block["quote"]:
                assert block["quote"]["translation"] in node.get_text(), block["pos"]
    for event, node in zip(get("data/timeline-complete.json")["events"], e):
        assert event.get("text", "") in node.get_text()
        for item in event.get("items", []):
            if item.get("localText"):
                assert item["content"] == (A / item["localText"]).read_text("utf-8")
                assert item["content"] in node.get_text()
    with (A / "community/discussion-index.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == len(set(row["URL"] for row in rows)) == 966
    print("Checked seven views, local links, message bodies, work texts, discussions and 926 reachable states.")


def full_audio():
    files = list((A / "audio").glob("*.wav")) + list((A / "audio").glob("*.mp3"))
    for f in files:
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-i", str(f),
                        "-map", "0:a:0", "-f", "null", "-"], check=True)
    print("Decoded", len(files), "audio files, including the full reading.")


def checksums(write=False):
    paths = sorted(p for p in A.rglob("*") if p.is_file() and p != SUMS and
                   p.name.lower() not in ("desktop.ini", "thumbs.db", ".ds_store"))
    contents = "".join(f"{digest(p)}  {p.relative_to(A).as_posix()}\n" for p in paths)
    if write:
        SUMS.write_text(contents, encoding="utf-8", newline="\n")
    elif not SUMS.is_file() or contents != SUMS.read_text("utf-8"):
        raise ValueError("The packet differs from SHA256SUMS. Review files before updating the manifest.")
    print("Wrote" if write else "Verified", len(paths), "SHA-256 records.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write-manifest", action="store_true", help="After review, record the current packet")
    parser.add_argument("--decode", action="store_true", help="Decode all works and the joined reading using ffmpeg")
    args = parser.parse_args()
    if not __debug__:
        raise SystemExit("Run without Python optimization so assertions are active.")
    check_files()
    if args.write_manifest and not SUMS.exists():
        SUMS.touch()
    check_pages()
    if args.decode:
        full_audio()
    checksums(args.write_manifest)
