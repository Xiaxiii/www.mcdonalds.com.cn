from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
root = Path(__file__).resolve().parent.parent
src = (root / "src/maintenance/sixai.js").read_text(encoding="utf8")
out = root / "dist"
out.mkdir(exist_ok=True)
with ZipFile(out / "SixAI-reader.zip", "w", ZIP_DEFLATED) as archive:
    for name in ["manifest.json", "reader.js", "worker.js"]:
        archive.write(root / "sixai-reader" / name, name)
    archive.writestr("parser.js", src[src.index("function sixParse("):src.index("// END SIX PARSER")])
