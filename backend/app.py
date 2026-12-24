import html
import io
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import zipfile
from pathlib import Path

import fitz
from PIL import Image
from docx import Document
from docx.table import Table
from docx.text.paragraph import Paragraph
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph as PdfParagraph, SimpleDocTemplate, Spacer

LIMIT = 10 * 1024 * 1024
MAX_OUTPUT = 40 * 1024 * 1024
SOFFICE = os.getenv("BERKASFLOW_SOFFICE") or shutil.which("soffice") or shutil.which("libreoffice")
OPERATIONS = {
    "docx-md": "docx", "docx-pdf": "docx", "pptx-pdf": "pptx",
    "pptx-png": "pptx", "pptx-jpg": "pptx", "pptx-zip": "pptx",
    "ipynb-pdf": "ipynb",
}
BUSY = threading.BoundedSemaphore(2)
MIME = {"pdf": "application/pdf", "md": "text/markdown", "png": "image/png",
        "jpg": "image/jpeg", "zip": "application/zip"}


class BodyLimit:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].endswith("/convert"):
            return await self.app(scope, receive, send)
        limit = LIMIT + 64 * 1024
        length = dict(scope["headers"]).get(b"content-length", b"")
        if length.isdigit() and int(length) > limit:
            return await JSONResponse({"detail": "Ukuran berkas melebihi batas 10 MB."}, 413)(scope, receive, send)
        seen = 0
        exceeded = False

        async def limited_receive():
            nonlocal seen, exceeded
            event = await receive()
            seen += len(event.get("body", b""))
            if seen > limit:
                exceeded = True
                raise HTTPException(413, "Ukuran berkas melebihi batas 10 MB.")
            return event

        async def limited_send(event):
            if event["type"] == "http.response.start" and exceeded:
                event["status"] = 413
            await send(event)

        await self.app(scope, limited_receive, limited_send)


app = FastAPI(title="BerkasFlow API", version="1.0.0")
app.add_middleware(BodyLimit)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in os.getenv("BERKASFLOW_ORIGINS", "http://localhost:5173,http://localhost:4173,http://127.0.0.1:5173,http://127.0.0.1:4173").split(",") if origin.strip()],
    allow_methods=["GET", "POST"], allow_headers=["Content-Type"],
    expose_headers=["Content-Disposition"],
)


@app.get("/health")
def health():
    return {"status": "ok", "operations": [key for key in OPERATIONS if SOFFICE or key in ("docx-md", "ipynb-pdf")]}


def check_package(data, kind):
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as pkg:
            entries = pkg.infolist()
            main = "word/document.xml" if kind == "docx" else "ppt/presentation.xml"
            if main not in pkg.namelist() or sum(item.file_size for item in entries) > 100 * 1024 * 1024:
                raise ValueError
    except (zipfile.BadZipFile, ValueError) as exc:
        raise HTTPException(422, "Isi paket Office tidak valid atau melebihi batas ekstraksi.") from exc


def indices(spec, count):
    if not spec.strip():
        return list(range(count))
    values = {}
    for segment in spec.split(","):
        match = re.fullmatch(r"\s*(\d{1,6})(?:\s*-\s*(\d{1,6}))?\s*", segment)
        if not match:
            raise HTTPException(422, "Rentang tidak valid. Gunakan 1-3 atau 1,3,5.")
        first, last = int(match[1]), int(match[2] or match[1])
        if not 1 <= first <= last <= count:
            raise HTTPException(422, f"Rentang harus berada antara 1 dan {count}.")
        values.update((idx, None) for idx in range(first - 1, last))
    return list(values)


def safe_markdown(text):
    return re.sub(r"([\\`*_{}\[\]<>|])", r"\\\1", text)


def docx_markdown(data):
    doc = Document(io.BytesIO(data))
    content = []
    for item in doc.iter_inner_content():
        if isinstance(item, Paragraph):
            parts = []
            for part in item.iter_inner_content():
                if hasattr(part,"runs"):
                    label = safe_markdown(part.text)
                    url = part.url
                    if re.match(r"^https?://[^\s()<>]+$", url):
                        label = f"[{label}]({url})"
                    parts.append(label)
                else:
                    txt = safe_markdown(part.text)
                    if txt.strip() and part.bold:
                        txt = f"**{txt}**"
                    if txt.strip() and part.italic:
                        txt = f"*{txt}*"
                    parts.append(txt)
            paragraph = "".join(parts).strip()
            if not paragraph:
                continue
            style = item.style.name if item.style else ""
            heading = re.fullmatch(r"Heading ([1-6])", style)
            if heading:
                paragraph = "#" * int(heading[1]) + " " + paragraph
            elif style == "Title":
                paragraph = "# " + paragraph
            elif style.startswith("List Bullet"):
                paragraph = "- " + paragraph
            elif style.startswith("List Number"):
                paragraph = "1. " + paragraph
            content.append(paragraph)
        elif isinstance(item, Table):
            rows = [[safe_markdown(cell.text).replace("\n", " ") for cell in row.cells] for row in item.rows]
            if rows and rows[0]:
                rows.insert(1, ["---"] * len(rows[0]))
                content.append("\n".join("| " + " | ".join(row) + " |" for row in rows))
    if not content:
        raise HTTPException(422,"Dokumen tidak berisi teks yang dapat diekspor.")
    return ("\n\n".join(content) + "\n").encode()


def text_value(value):
    if isinstance(value, list):
        return "".join(part for part in value if isinstance(part, str))
    return value if isinstance(value, str) else ""


def notebook_pdf(data):
    notebook = json.loads(data.decode("utf-8-sig"))
    if not isinstance(notebook, dict) or not isinstance(notebook.get("cells"), list):
        raise HTTPException(422, "Struktur IPYNB tidak valid.")
    output = io.BytesIO()
    doc = SimpleDocTemplate(output, title="Notebook · BerkasFlow")
    styles = getSampleStyleSheet()
    sans, mono = "Helvetica", "Courier"
    fonts = Path(os.getenv("BERKASFLOW_FONT_DIR", "/usr/share/fonts/truetype/dejavu"))
    if (fonts / "DejaVuSans.ttf").is_file() and (fonts / "DejaVuSansMono.ttf").is_file():
        sans,mono = "NotebookSans","NotebookMono"
        pdfmetrics.registerFont(TTFont(sans, str(fonts / "DejaVuSans.ttf")))
        pdfmetrics.registerFont(TTFont(mono, str(fonts / "DejaVuSansMono.ttf")))
    normal = ParagraphStyle("isi",parent=styles["BodyText"],fontName=sans,leading=14)
    code = ParagraphStyle("kode",parent=normal,fontName=mono,fontSize=9,leading=12,backColor=colors.HexColor("#F0EEFF"))
    elements = [PdfParagraph("Notebook", styles["Title"])]
    for cell in notebook["cells"]:
        if not isinstance(cell, dict):
            raise HTTPException(422,"Sel notebook tidak valid.")
        source = text_value(cell.get("source"))
        is_code = cell.get("cell_type") == "code"
        elements.append(PdfParagraph(html.escape(source).replace("\n", "<br/>") or " ", code if is_code else normal))
        for entry in cell.get("outputs") if isinstance(cell.get("outputs"), list) else []:
            if not isinstance(entry, dict):
                continue
            media = entry.get("data")
            plain = text_value(entry.get("text")) or (text_value(media.get("text/plain")) if isinstance(media,dict) else "") or text_value(entry.get("traceback"))
            if plain:
                elements.append(PdfParagraph(html.escape(plain).replace("\n", "<br/>"), code))
        elements.append(Spacer(1, 12))
    doc.build(elements)
    return output.getvalue()


def render_office(data, kind):
    if not SOFFICE:
        raise HTTPException(503, "LibreOffice belum dipasang di server.")
    with tempfile.TemporaryDirectory(prefix="berkasflow-") as folder:
        root = Path(folder)
        source = root / ("input." + kind)
        source.write_bytes(data)
        try:
            subprocess.run([SOFFICE, "-env:UserInstallation=" + (root / "profile").as_uri(),
                            "--headless", "--convert-to", "pdf", "--outdir", folder, str(source)],
                           cwd=folder, capture_output=True, timeout=90, check=True)
            path = root / "input.pdf"
            if not path.is_file():
                raise HTTPException(422, "LibreOffice tidak dapat membaca berkas.")
            if path.stat().st_size > MAX_OUTPUT:
                raise HTTPException(422, "Hasil melebihi 40 MB.")
            return path.read_bytes()
        except subprocess.TimeoutExpired as exc:
            raise HTTPException(504,"Konversi Office melewati batas waktu.") from exc
        except subprocess.CalledProcessError as exc:
            raise HTTPException(422,"Konversi Office gagal.") from exc


def pptx_output(pdf_bytes, operation, spec, quality):
    with fitz.open(stream=pdf_bytes,filetype="pdf") as deck:
        selected = indices(spec, deck.page_count)
        if not selected:
            raise HTTPException(422, "Presentasi kosong.")
        with fitz.open() as result:
            for index in selected:
                result.insert_pdf(deck,from_page=index,to_page=index)
            if operation == "pptx-pdf":
                return "presentasi.pdf", result.tobytes(garbage=3,deflate=True)
            ext = "jpg" if operation == "pptx-jpg" else "png"
            if len(selected) == 1 and operation != "pptx-zip":
                return f"slide-{selected[0]+1}.{ext}", render_slide(result[0],ext,quality)
            bundle = io.BytesIO()
            with zipfile.ZipFile(bundle,"w",zipfile.ZIP_DEFLATED,compresslevel=2) as archive:
                if operation == "pptx-zip":
                    archive.writestr("presentasi.pdf",result.tobytes(garbage=3,deflate=True))
                for i,index in enumerate(selected):
                    archive.writestr(f"slide-{index+1}.{ext}",render_slide(result[i],ext,quality))
                    if bundle.tell() > MAX_OUTPUT:
                        raise HTTPException(422, "Hasil melebihi 40 MB. Pilih lebih sedikit slide.")
            return "presentasi.zip",bundle.getvalue()


def render_slide(page, ext, quality):
    scale = min(1.6,3200/max(page.rect.width,page.rect.height))
    picture = page.get_pixmap(matrix=fitz.Matrix(scale,scale),colorspace=fitz.csRGB)
    if ext == "png":
        return picture.tobytes("png")
    result = io.BytesIO()
    Image.frombytes("RGB",(picture.width,picture.height),picture.samples).save(result,"JPEG",quality=quality)
    return result.getvalue()


@app.post("/convert")
def convert(file: UploadFile = File(...), operation: str = Form(...),
            range: str = Form("",max_length=2000), quality: int = Form(85,ge=1,le=100)):
    kind = OPERATIONS.get(operation)
    if not kind or not file.filename or file.filename.rsplit(".",1)[-1].lower() != kind:
        raise HTTPException(422, "Format input tidak cocok dengan operasi.")
    if not BUSY.acquire(blocking=False):
        raise HTTPException(503, "Server sedang sibuk. Coba lagi.")
    try:
        data = file.file.read(LIMIT + 1)
        if len(data) > LIMIT:
            raise HTTPException(413,"Ukuran berkas melebihi batas 10 MB.")
        if not data:
            raise HTTPException(422,"Berkas kosong.")
        if kind in ("docx","pptx"):
            check_package(data,kind)
        if operation == "docx-md":
            name, output = "README.md", docx_markdown(data)
        elif operation == "ipynb-pdf":
            name, output = "notebook.pdf", notebook_pdf(data)
        else:
            output = render_office(data,kind)
            name = "dokumen.pdf"
            if kind == "pptx":
                name, output = pptx_output(output,operation,range,quality)
        if not output or len(output) > MAX_OUTPUT:
            raise HTTPException(422,"Hasil kosong atau melebihi 40 MB.")
        return Response(output,media_type=MIME[name.rsplit(".",1)[1]],headers={
            "Content-Disposition":f'attachment; filename="{name}"', "Cache-Control":"no-store"})
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(422,"Berkas tidak dapat dibaca atau dikonversi.") from exc
    finally:
        file.file.close()
        BUSY.release()
