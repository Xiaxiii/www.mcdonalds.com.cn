"""Reproducible unpacked MV3 extension archive, using the same parsers as the app."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
root = Path(__file__).resolve().parent.parent
src = root / "src/maintenance"
six = (src / "sixai.js").read_text(encoding="utf8")
parser = six[six.index("function sixParse("):six.index("// END SIX PARSER")] + (src / "monitor-parser.js").read_text(encoding="utf8")
out = root / "dist"
out.mkdir(exist_ok=True)
with ZipFile(out / "site-reader-1.0.0.zip", "w") as archive:
    for name in ("manifest.json", "page.js", "popup.html", "popup.js", "worker.js", "parser.js"):
        data = parser.encode("utf8") if name == "parser.js" else (root / "site-reader" / name).read_bytes()
        archive.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)
