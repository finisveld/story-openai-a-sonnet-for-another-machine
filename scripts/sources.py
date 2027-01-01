"""Sync only the reviewed Sonnet source inventory, never a directory or a web release."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parents[1]
BUCKET = "finisveld-story-sources"
SLUG = "openai-a-sonnet-for-another-machine"
ART = ROOT / "public" / SLUG / "assets"
CLI = shutil.which("cf")


def inventory():
    rows = json.loads((ART / "index.json").read_bytes())
    items = {}
    for row in rows:
        name = row["path"]
        if not re.fullmatch(r"(?:community|report)/[a-zA-Z0-9_-]+\.(?:png|jpg)", name):
            raise ValueError("Unexpected source path")
        if name in items:
            raise ValueError("Duplicate image")
        items[name] = ART / name, row["sha256"]
    items["text/sonnet-excerpts.json"] = (ROOT / "private/sonnet-excerpts.json",
        json.loads((ROOT / "scripts/excerpts.json").read_bytes())["sha256"])
    for name, (path, digest) in items.items():
        if not re.fullmatch("[a-f0-9]{64}", digest) or path.resolve() != path:
            raise ValueError("Invalid digest or redirected source path for " + name)
        group, file = name.split("/")
        yield path, digest, f"{SLUG}/{group}/{digest}/{file}"


def check(data, digest, name):
    if sha256(data).hexdigest() != digest:
        raise ValueError(f"Source mismatch for {name}. Refusing to overwrite it.")


def remote(key):
    result = subprocess.run([CLI, "r2", "objects", "get", key, "--bucket-name", BUCKET],
                            capture_output=True)
    if not result.returncode:
        return result.stdout
    try:
        error = json.loads(result.stderr)["error"]
        if error.get("status") == 404 and any(e["code"] == 10007 for e in error["errors"]):
            return None
    except (KeyError, ValueError, TypeError):
        pass
    raise RuntimeError(f"R2 read failed for {key}. Check cf authentication and bucket access.")


def pull(item):
    path, digest, key = item
    if path.exists():
        check(path.read_bytes(), digest, path.name)
        return
    data = remote(key)
    if data is None:
        raise FileNotFoundError(key)
    check(data, digest, path.name)
    path.parent.mkdir(exist_ok=True, parents=True)
    with NamedTemporaryFile(dir=path.parent, delete=False, suffix=".tmp") as tmp:
        tmp.write(data)
    try:
        path.hardlink_to(tmp.name)
    finally:
        Path(tmp.name).unlink()


def push(item):
    path, digest, key = item
    data = remote(key)
    if data is None:
        mime = {".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json"}
        subprocess.run([CLI, "r2", "objects", "put", key, "--bucket-name", BUCKET,
                        "--content-type", mime[path.suffix], "--file", str(path)],
                       stdout=subprocess.DEVNULL, check=True)
        data = remote(key)
    if data is None:
        raise RuntimeError("R2 did not return " + key)
    check(data, digest, key)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["pull", "push", "verify"])
    action = parser.parse_args().action
    items = list(inventory())
    if action != "verify" and not CLI:
        parser.error("Install Cloudflare CLI (cf) and sign in first.")
    for path, digest, _ in items:
        if action != "pull" or path.exists():
            check(path.read_bytes(), digest, path.name)
    if action != "verify":
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(pull if action == "pull" else push, items))
    print(f"{action} verified {len(items) - 1} images and the excerpt file")


if __name__ == "__main__":
    main()
