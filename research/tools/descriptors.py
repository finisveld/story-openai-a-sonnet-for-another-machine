"""Compare the public poetry sampler's descriptor groups with the Appendix 4.3 name column.

Read data as numbers, never evaluate third-party JavaScript. Report group
membership only. No model parameters or sampler text are committed.
"""

import base64
import csv
import hashlib
import json
from pathlib import Path
import re
import struct

ARCHIVE = Path(__file__).resolve().parents[1] / "archive"


def rows():
    sampler = ARCHIVE / "extras/daughter/index.html"
    source = sampler.read_text(encoding="utf-8")
    metadata = json.loads(re.search(r"^const meta = (.*);", source, re.M)[1])
    alphabet = metadata["page"]
    weights = metadata["weights"]
    name, (n, m) = weights[0]
    if name != "descriptors" or (n, m) != (128, 384) or len(set(alphabet)) != m:
        raise ValueError("Check sampler edition and descriptor layout")
    data = base64.b64decode(re.search(r"^const packed = '([^']+)';", source, re.M)[1], validate=True)
    if len(data) != sum(4 * a * b for _, (a, b) in weights):
        raise ValueError("Unexpected public sampler data length")
    groups = []
    for i in range(n):
        values = struct.unpack_from(f"<{m}f", data, i * m * 4)
        groups.append("".join(symbol for symbol, value in zip(alphabet, values) if value > 0))
    with (ARCHIVE / "data/cast.csv").open(encoding="utf-8-sig") as f:
        cast = {row["Chinese name"].split("”", 1)[0].lstrip("“"): row["Session name"].strip("“”")
                for row in csv.DictReader(f)}
    if len(cast) != 17 or any(len(c) != 1 for c in cast):
        raise ValueError("The name column does not match Appendix 4.3")
    common = "".join(k for k in groups[48] if k in cast)
    if (len(groups[48]), len(common)) != (22, 11):
        raise ValueError("Descriptor/name overlap differs from the December 29 capture")
    return dict(sha256=hashlib.sha256(sampler.read_bytes()).hexdigest(), groups=groups,
                cast=cast, alphabet=alphabet, common=common)


def export():
    info = rows()
    (ARCHIVE / "data/descriptor-groups.json").write_text(
        json.dumps(info, indent=2, ensure_ascii=False), encoding="utf-8")
    return info


if __name__ == "__main__":
    d = export()
    print("Row 48: %d positives with %d name matches" % (len(d["groups"][48]), len(d["common"])))
    for char in ("淚", "債", "玉", "花"):
        print(char, [idx for idx, symbols in enumerate(d["groups"]) if char in symbols])
