"""Exercise every server operation and parse its output."""
from io import BytesIO
from pathlib import Path
import os
import sys
import zipfile

from fastapi.testclient import TestClient
import fitz
import httpx
from PIL import Image, ImageStat

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from app import app, OPERATIONS

api = os.getenv("BERKASFLOW_API")
client = httpx.Client(base_url=api, timeout=180) if api else TestClient(app)
examples = ROOT / "public" / "contoh"


def call(operation, pages="", data=None, ext=None):
    ext = ext or OPERATIONS[operation]
    if data is None:
        data = (examples / ("studio." + ext)).read_bytes()
    return client.post("/convert", files={"file": ("sample." + ext, data)}, data={"operation": operation, "range": pages})


def pdf(data):
    return fitz.open(stream=data, filetype="pdf")


def raster(data, fmt):
    with Image.open(BytesIO(data)) as output:
        assert output.format == fmt and min(output.size) >= 400
        assert max(ImageStat.Stat(output.convert("RGB")).stddev) > 1
        output.load()


assert set(client.get("/health").json()["operations"]) == set(OPERATIONS), "Install LibreOffice before running this test."
for op in OPERATIONS:
    selected = "3,1" if op == "pptx-zip" else "2" if op.startswith("pptx") else ""
    response = call(op, selected)
    assert response.status_code == 200, (op, response.text)
    data = response.content
    if op.endswith("-md"):
        assert "# BerkasFlow" in data.decode() and "**teks tebal.**" in data.decode()
    elif op.endswith("-pdf"):
        with pdf(data) as result:
            assert len(result) == 1
            content = result[0].get_text()
            assert ("slide 2" if op.startswith("pptx") else "Contoh notebook" if op.startswith("ipynb") else "Contoh dokumen") in content
    elif op.endswith("-zip"):
        with zipfile.ZipFile(BytesIO(data)) as archive:
            assert archive.namelist() == ["presentasi.pdf","slide-3.png","slide-1.png"]
            with pdf(archive.read("presentasi.pdf")) as result:
                assert ["slide 3" in result[0].get_text(),"slide 1" in result[1].get_text()] == [True,True]
            raster(archive.read("slide-3.png"),"PNG")
            raster(archive.read("slide-1.png"),"PNG")
    else:
        raster(data,"PNG" if op.endswith("-png") else "JPEG")
    print("PASS",op)

assert call("pptx-pdf","5").status_code == 422
assert call("docx-pdf",data=b"invalid").status_code == 422
assert call("docx-pdf",ext="png").status_code == 422
assert call("docx-pdf",data=b"x"*(10*1024*1024+1)).status_code == 413
print("PASS rentang, format, isi rusak, batas ukuran")
