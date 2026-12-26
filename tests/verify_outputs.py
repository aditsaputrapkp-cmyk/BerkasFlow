"""Open production UI downloads and verify their content."""
import csv
from io import BytesIO
import json
from pathlib import Path
import sys
import zipfile

import fitz
from docx import Document
from openpyxl import load_workbook
from PIL import Image, ImageStat

root = Path(sys.argv[1])
offline_only = "--offline" in sys.argv[2:]


def get(name):
    matches = list(root.glob(name + ".*"))
    assert len(matches) == 1, name
    return matches[0]


def text(name):
    return get(name).read_text(encoding="utf-8")


def docx(name):
    return "\n".join(p.text for p in Document(get(name)).paragraphs)


def pdf(name):
    return fitz.open(get(name))


def image(data, fmt, size=None):
    with Image.open(data) as f:
        assert f.format == fmt and (not size or f.size == size), (f.format, f.size, fmt, size)
        assert max(ImageStat.Stat(f.convert("RGB")).stddev) > 1
        f.load()


for name in ("docx-txt","offline-office"):
    assert "Contoh dokumen" in text(name)
slides = docx("pptx-docx")
assert slides.index("Slide 3") < slides.index("Slide 1") and "Slide 2" not in slides
assert "slide 3" in slides and "slide 1" in slides
if not offline_only:
    assert "# BerkasFlow" in text("docx-md") and "**teks tebal.**" in text("docx-md")
    document = Document(get("md-docx"))
    assert document.paragraphs[0].style.name == "Heading 1"
    assert any(run.bold and run.text == "ekspor dokumen" for p in document.paragraphs for run in p.runs)
    assert document.tables[0].cell(1, 1).text == "PDF atau DOCX"
    for name, phrase in [("md-pdf","Contoh Markdown BerkasFlow"),("docx-pdf","Contoh dokumen"),("pptx-pdf","slide 2"),("ipynb-pdf","Contoh notebook")]:
        with pdf(name) as result:
            assert len(result)==1 and phrase in result[0].get_text()
assert "Slide 3" in text("pptx-txt") and "Slide 1" in text("pptx-txt") and "Slide 2" not in text("pptx-txt")
if not offline_only:
    for fmt in ("PNG","JPEG"):
        image(get("pptx-"+("png" if fmt=="PNG" else "jpg")),fmt)
    with zipfile.ZipFile(get("pptx-zip")) as z,fitz.open(stream=z.read("presentasi.pdf"),filetype="pdf") as pres:
        assert len(pres)==2 and "slide 3" in pres[0].get_text() and "slide 1" in pres[1].get_text()
        image(BytesIO(z.read("slide-3.png")),"PNG")
        image(BytesIO(z.read("slide-1.png")),"PNG")
for name in ("ipynb-md","offline-notebook"):
    assert "# BerkasFlow" in text(name) and "```python" in text(name) and text(name).count("Contoh notebook")>=3
for name in ("csv-json","offline-data"):
    assert json.loads(text(name))[1]=={"nama":"Bima","kota":"Bandar Lampung"}
assert list(csv.reader(text("json-csv").splitlines()))[2]==["Bima","Bandar Lampung"]
book=load_workbook(get("csv-xlsx"),read_only=True)
assert list(book.active.values)[1]==("Ayu","Bandung")
book.close()
with zipfile.ZipFile(get("xlsx-csv")) as z:
    assert [list(csv.reader(z.read(n).decode().splitlines()))[-1] for n in z.namelist()]==[["Ayu","Bandung"],["total","1"]]
with zipfile.ZipFile(get("pdf-png")) as z:
    assert z.namelist()==["studio-halaman-1.png","studio-halaman-3.png"]
    for name in z.namelist():
        image(BytesIO(z.read(name)),"PNG")
image(get("pdf-jpg"),"JPEG")
image(get("offline-pdf"),"PNG")
assert "isi halaman 3" in text("pdf-md")
assert "isi halaman 2" in docx("pdf-docx") and "isi halaman 1" not in docx("pdf-docx")
with pdf("pdf-merge") as result:
    assert len(result)==4 and result[0].get_images() and "halaman 1" in result[1].get_text()
with zipfile.ZipFile(get("pdf-split")) as z:
    assert len(z.namelist())==2 and {n.split("-")[-1] for n in z.namelist()}=={"1.pdf","3.pdf"}
    for name in z.namelist():
        with fitz.open(stream=z.read(name),filetype="pdf") as result:
            assert len(result)==1 and "halaman "+name[-5] in result[0].get_text()
with pdf("pdf-split-range") as result:
    assert len(result)==2 and "halaman 2" in result[0].get_text() and "halaman 3" in result[1].get_text()
with pdf("pdf-rotate") as result:
    assert [p.rotation for p in result]==[0,90,0] and "halaman 2" in result[1].get_text()
for name in ("ocr-pdf","offline-ocr","png-ocr","jpg-ocr","webp-ocr"):
    assert "berkasflow" in docx(name).lower() and "digital paper studio" in docx(name).lower(), (name,docx(name))
fmts={"png":"PNG","jpg":"JPEG","webp":"WEBP"}
for source in fmts:
    for target in fmts:
        if source!=target:
            image(get(source+"-to-"+target),fmts[target],(960,560))
    image(get(source+"-resize"),fmts[source],(240,140))
    image(get(source+"-compress"),fmts[source],(960,560))
    assert get(source+"-compress").stat().st_size <= (Path("public/contoh")/("studio."+source)).stat().st_size
    with pdf(source+"-pdf") as result:
        assert len(result)==1 and result[0].get_images()
with pdf("mixed-images-pdf") as result:
    assert len(result)==2 and all(p.get_images() for p in result)
image(get("offline-image"),"JPEG",(960,560))
if offline_only:
    assert json.loads(text("offline-reinstalled-data")) == json.loads(text("offline-data"))
    image(get("hd-png"),"PNG",(1920,1120))
    image(get("hd-jpg"),"JPEG",(2880,1680))
    image(get("hd-webp"),"WEBP",(1440,840))
    samples = Path("public/contoh")
    with pdf("compress-pdf-text") as output:
        assert len(output)==3 and "isi halaman 2" in output[1].get_text()
        assert get("compress-pdf-text").stat().st_size <= (samples/"studio.pdf").stat().st_size
    with pdf("compress-pdf-scan") as output, fitz.open(samples/"pindai.pdf") as original:
        assert len(output)==len(original) and abs(output[0].rect.height-original[0].rect.height)<0.1
        assert output[0].get_images() and get("compress-pdf-scan").stat().st_size < (samples/"pindai.pdf").stat().st_size
    for name, members in [
        ("zip-one-file",["studio.csv"]),
        ("zip-mixed",["studio.png","studio.csv","studio.docx"]),
        ("zip-sequential",["studio.csv","studio.pdf"]),
    ]:
        with zipfile.ZipFile(get(name)) as archive:
            assert set(archive.namelist())==set(members)
            for member in members:
                assert archive.read(member)==(samples/member).read_bytes()

print(f"PASS isi {sum(path.is_file() for path in root.iterdir())} hasil konversi UI")
