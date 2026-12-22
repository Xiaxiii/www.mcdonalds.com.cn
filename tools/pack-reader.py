"""Reproducible unpacked MV3 extension archive, using the same parsers as the app."""
from pathlib import Path
import json
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
root = Path(__file__).resolve().parent.parent
src = root / "src/maintenance"
six = (src / "sixai.js").read_text(encoding="utf8")
parser = six[six.index("function sixKey("):six.index("// END SIX PARSER")] + (src / "monitor-parser.js").read_text(encoding="utf8")
out = root / "dist"
out.mkdir(exist_ok=True)
manifest = json.loads((root / "site-reader/manifest.json").read_text(encoding="utf8"))
version = manifest["version"]
legacy = version.startswith("1.0.")
prefix = "site-reader" if legacy else manifest["name"]
with ZipFile(out / f"{prefix}-{version}.zip", "w") as archive:
    for name in ("manifest.json", "icon.png", "page.js", "popup.html", "popup.js", "worker.js", "parser.js"):
        if name == "icon.png" and legacy:
            continue
        data = parser.encode("utf8") if name == "parser.js" else (root / "site-reader" / name).read_bytes()
        if name in ("popup.js","worker.js") and not legacy:
            data = (root / "site-reader/shared.js").read_text(encoding="utf-8-sig").encode("utf8") + b"\n" + data
        archive.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)
