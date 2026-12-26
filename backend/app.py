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
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.enum.text import PP_ALIGN
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph as PdfParagraph, SimpleDocTemplate, Spacer, Table as PdfTable, TableStyle

from markdown_export import markdown_document

ON_VERCEL = bool(os.getenv("VERCEL"))
LIMIT_MB = 4 if ON_VERCEL else 10
MAX_OUTPUT_MB = 4 if ON_VERCEL else 40
LIMIT = LIMIT_MB * 1024 * 1024
MAX_OUTPUT = MAX_OUTPUT_MB * 1024 * 1024
SOFFICE = os.getenv("BERKASFLOW_SOFFICE") or shutil.which("soffice") or shutil.which("libreoffice")
OPERATIONS = {
    "docx-md": "docx", "docx-pdf": "docx", "pptx-pdf": "pptx",
    "pptx-png": "pptx", "pptx-jpg": "pptx", "pptx-zip": "pptx",
    "ipynb-pdf": "ipynb", "md-docx": "md", "md-pdf": "md",
}
BUSY = threading.BoundedSemaphore(2)
MIME = {"pdf": "application/pdf", "md": "text/markdown", "png": "image/png",
        "jpg": "image/jpeg", "zip": "application/zip",
        "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"}


class BodyLimit:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].endswith("/convert"):
            return await self.app(scope, receive, send)
        limit = LIMIT + 64 * 1024
        length = dict(scope["headers"]).get(b"content-length", b"")
        if length.isdigit() and int(length) > limit:
            return await JSONResponse({"detail": f"Ukuran berkas melebihi batas {LIMIT_MB} MB."}, 413)(scope, receive, send)
        seen = 0
        exceeded = False

        async def limited_receive():
            nonlocal seen, exceeded
            event = await receive()
            seen += len(event.get("body", b""))
            if seen > limit:
                exceeded = True
                raise HTTPException(413, f"Ukuran berkas melebihi batas {LIMIT_MB} MB.")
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
    return {"status": "ok", "operations": list(OPERATIONS)}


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


def docx_pdf(data):
    return document_pdf(Document(io.BytesIO(data)))


def document_pdf(doc, markdown=False):
    styles = getSampleStyleSheet()
    base = ParagraphStyle("doc-base", parent=styles["BodyText"], fontName="Helvetica", fontSize=11, leading=15)
    cell = ParagraphStyle("doc-cell", parent=base, fontSize=9, leading=12)
    heading_sizes = {"Title": 24, "Heading 1": 20, "Heading 2": 16, "Heading 3": 14, "Heading 4": 12, "Heading 5": 11, "Heading 6": 11}
    flow = []
    for block in doc.iter_inner_content():
        if isinstance(block, Paragraph):
            markup = _docx_paragraph_markup(block).strip()
            if not markup:
                continue
            style_name = block.style.name if block.style else ""
            if style_name in heading_sizes:
                size = heading_sizes[style_name]
                style = ParagraphStyle("doc-h", parent=base, fontName="Helvetica-Bold", fontSize=size, leading=size * 1.3,
                                       spaceBefore=6 if style_name != "Title" else 0, spaceAfter=6)
            elif markdown and style_name == "Markdown Code":
                style = ParagraphStyle("md-code", parent=base, fontName="Courier", fontSize=9, leading=13,
                                       backColor=colors.HexColor("#f1f5f9"), spaceBefore=5)
            elif markdown and style_name == "Quote":
                style = ParagraphStyle("md-quote", parent=base, leftIndent=14, textColor=colors.HexColor("#475569"))
            elif style_name.startswith("List Bullet"):
                markup = "• " + markup
                style = ParagraphStyle("doc-li", parent=base, leftIndent=14, bulletIndent=4)
            elif style_name.startswith("List Number"):
                markup = "1. " + markup
                style = ParagraphStyle("doc-ol", parent=base, leftIndent=16, bulletIndent=4)
            else:
                style = base
            if markdown and block.paragraph_format.left_indent:
                style = ParagraphStyle("md-indent", parent=style, leftIndent=block.paragraph_format.left_indent.pt)
            flow.append(PdfParagraph(markup, style))
        elif isinstance(block, Table):
            rows = []
            for row in block.rows:
                cells = [PdfParagraph(
                    "<br/>".join(_docx_paragraph_markup(p) for p in item.paragraphs) if markdown
                    else html.escape(item.text, quote=False).replace("\n", "<br/>"), cell
                ) for item in row.cells]
                if cells:
                    rows.append(cells)
            if rows:
                columns = max(len(row) for row in rows)
                for row in rows:
                    row.extend([""] * (columns - len(row)))
                table = PdfTable(rows, colWidths=[(A4[0] - 112) / columns] * columns, repeatRows=1, splitInRow=int(markdown))
                table.setStyle(TableStyle([
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f1f5f9")),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 5),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ]))
                flow.extend([Spacer(1, 4), table, Spacer(1, 6)])
    if not flow:
        raise HTTPException(422, "Dokumen tidak berisi teks yang dapat diekspor.")
    output = io.BytesIO()
    SimpleDocTemplate(output, pagesize=A4, leftMargin=56, rightMargin=56, topMargin=56, bottomMargin=56, title="BerkasFlow").build(flow)
    return output.getvalue()


def _docx_paragraph_markup(paragraph):
    parts = []
    for part in paragraph.iter_inner_content():
        if hasattr(part, "runs"):
            label = html.escape(part.text, quote=False).replace("\n", "<br/>")
            url = getattr(part, "url", "")
            if url and re.match(r"^https?://[^\s()<>]+$", url):
                parts.append(f'<link href="{html.escape(url, quote=True)}" color="#1d4ed8">{label}</link>')
            else:
                parts.append(label)
            continue
        if part.font.name == "Courier New":
            text = html.escape(part.text.expandtabs(4), quote=False).replace(" ", "&#160;").replace("\n", "<br/>")
            parts.append(f'<font name="Courier">{text}</font>')
            continue
        text = html.escape(part.text, quote=False).replace("\n", "<br/>")
        if not text:
            continue
        if part.bold:
            text = f"<b>{text}</b>"
        if part.italic:
            text = f"<i>{text}</i>"
        if part.underline:
            text = f"<u>{text}</u>"
        parts.append(text)
    return "".join(parts)


EMU_PER_PT = 12700


def _emu(value):
    return float(value or 0) / EMU_PER_PT


def _rgb(color, default=None):
    try:
        value = color.rgb
        if value is not None:
            return tuple(int(channel) / 255 for channel in value)
    except Exception:
        pass
    return default


def _pptx_fill(shape):
    try:
        if shape.fill.type is not None:
            return _rgb(shape.fill.fore_color)
    except Exception:
        pass
    return None


def _pptx_stroke(shape):
    try:
        color = _rgb(shape.line.color)
        width = _emu(shape.line.width) if shape.line.width is not None else 1.0
        return color, max(0.5, width)
    except Exception:
        pass
    return None, 0


def _wrap_pptx_text(text, font, size, width):
    lines = []
    for raw in str(text).replace("\r", "").split("\n"):
        words = raw.split()
        if not words:
            lines.append("")
            continue
        current = words[0]
        for word in words[1:]:
            candidate = current + " " + word
            if stringWidth(candidate, font, size) <= width:
                current = candidate
            else:
                lines.append(current)
                current = word
        lines.append(current)
    return lines


def _draw_pptx_text(c, shape, left, top, width, height, page_h):
    frame = shape.text_frame
    margin_left = _emu(getattr(frame, "margin_left", 0) or 0)
    margin_right = _emu(getattr(frame, "margin_right", 0) or 0)
    margin_top = _emu(getattr(frame, "margin_top", 0) or 0)
    box_left = left + margin_left
    box_width = max(1.0, width - margin_left - margin_right)
    cursor = page_h - top - margin_top
    for paragraph in frame.paragraphs:
        runs = [run for run in paragraph.runs if run.text]
        text = "".join(run.text for run in runs) if runs else getattr(paragraph, "text", "")
        if not text.strip():
            cursor -= 8
            continue
        first = runs[0] if runs else None
        size, bold, color = 18.0, False, (0.07, 0.09, 0.12)
        if first is not None:
            try:
                if first.font.size is not None:
                    size = float(first.font.size.pt)
            except Exception:
                pass
            try:
                bold = bool(first.font.bold) or bool(first.font.name and "bold" in first.font.name.lower())
            except Exception:
                pass
            try:
                color = _rgb(first.font.color, color)
            except Exception:
                pass
        size = max(6.0, size)
        font = "Helvetica-Bold" if bold else "Helvetica"
        line_height = size * 1.25
        lines = _wrap_pptx_text(text, font, size, box_width)
        alignment = getattr(paragraph, "alignment", None)
        cursor -= size
        for line in lines:
            if cursor < 0:
                break
            line_width = stringWidth(line, font, size)
            if alignment == PP_ALIGN.CENTER:
                x = box_left + (box_width - line_width) / 2
            elif alignment == PP_ALIGN.RIGHT:
                x = box_left + box_width - line_width
            else:
                x = box_left
            c.setFont(font, size)
            c.setFillColorRGB(*color)
            c.drawString(x, cursor, line)
            cursor -= line_height
        cursor -= size * 0.25


def _draw_pptx_table(c, table, left, top, width, height, page_h):
    rows, columns = len(table.rows), len(table.columns)
    if not rows or not columns:
        return
    column_width, row_height = width / columns, height / rows
    c.setStrokeColorRGB(0.75, 0.78, 0.82)
    c.setLineWidth(0.5)
    for row_index, row in enumerate(table.rows):
        for column_index, cell in enumerate(row.cells):
            x = left + column_index * column_width
            y_top = top + row_index * row_height
            bottom = page_h - y_top - row_height
            c.rect(x, bottom, column_width, row_height, stroke=1, fill=0)
            text = cell.text.strip()
            if not text:
                continue
            lines = _wrap_pptx_text(text, "Helvetica", 10, max(1, column_width - 6))
            cursor = page_h - y_top - 14
            c.setFont("Helvetica", 10)
            c.setFillColorRGB(0.07, 0.09, 0.12)
            for line in lines[:max(1, int(row_height // 12))]:
                c.drawString(x + 3, cursor, line)
                cursor -= 12


def _draw_pptx_shape(c, shape, page_h):
    if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
        for child in shape.shapes:
            _draw_pptx_shape(c, child, page_h)
        return
    left, top = _emu(getattr(shape, "left", 0)), _emu(getattr(shape, "top", 0))
    width, height = _emu(getattr(shape, "width", 0)), _emu(getattr(shape, "height", 0))
    if width <= 0 or height <= 0:
        return
    bottom = page_h - top - height
    fill = _pptx_fill(shape)
    stroke, stroke_width = _pptx_stroke(shape)
    if fill or stroke:
        if fill:
            c.setFillColorRGB(*fill)
        if stroke:
            c.setStrokeColorRGB(*stroke)
            c.setLineWidth(stroke_width)
        try:
            shape_name = str(getattr(shape, "auto_shape_type", "")).upper()
            if "OVAL" in shape_name:
                c.ellipse(left, bottom, left + width, bottom + height, stroke=1 if stroke else 0, fill=1 if fill else 0)
            elif "ROUND" in shape_name:
                c.roundRect(left, bottom, width, height, min(width, height) * 0.08, stroke=1 if stroke else 0, fill=1 if fill else 0)
            else:
                c.rect(left, bottom, width, height, stroke=1 if stroke else 0, fill=1 if fill else 0)
        except Exception:
            c.rect(left, bottom, width, height, stroke=1 if stroke else 0, fill=1 if fill else 0)
    if shape.shape_type == MSO_SHAPE_TYPE.PICTURE:
        try:
            c.drawImage(ImageReader(io.BytesIO(shape.image.blob)), left, bottom, width, height, preserveAspectRatio=True, mask="auto")
        except Exception:
            pass
    if getattr(shape, "has_table", False):
        _draw_pptx_table(c, shape.table, left, top, width, height, page_h)
    elif getattr(shape, "has_text_frame", False) and shape.text_frame.text.strip():
        _draw_pptx_text(c, shape, left, top, width, height, page_h)


def pptx_pdf(data):
    presentation = Presentation(io.BytesIO(data))
    slides = list(presentation.slides)
    if not slides:
        raise HTTPException(422, "Presentasi kosong.")
    width = _emu(presentation.slide_width) or 960.0
    height = _emu(presentation.slide_height) or 540.0
    output = io.BytesIO()
    pdf = canvas.Canvas(output, pagesize=(width, height))
    for slide in slides:
        pdf.setPageSize((width, height))
        try:
            if slide.background.fill.type is not None:
                background = _rgb(slide.background.fill.fore_color)
                if background:
                    pdf.setFillColorRGB(*background)
                    pdf.rect(0, 0, width, height, stroke=0, fill=1)
        except Exception:
            pass
        for shape in slide.shapes:
            _draw_pptx_shape(pdf, shape, height)
        pdf.showPage()
    pdf.save()
    return output.getvalue()


def render_office(data, kind):
    if not SOFFICE:
        if kind == "docx":
            return docx_pdf(data)
        if kind == "pptx":
            return pptx_pdf(data)
        raise HTTPException(503, "Format Office tidak didukung di server ini.")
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
                raise HTTPException(422, f"Hasil melebihi {MAX_OUTPUT_MB} MB.")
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
                        raise HTTPException(422, f"Hasil melebihi {MAX_OUTPUT_MB} MB. Pilih lebih sedikit slide.")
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
    ext = (file.filename or "").rsplit(".", 1)[-1].lower()
    if ext == "markdown":
        ext = "md"
    if not kind or ext != kind:
        raise HTTPException(422, "Format input tidak cocok dengan operasi.")
    if not BUSY.acquire(blocking=False):
        raise HTTPException(503, "Server sedang sibuk. Coba lagi.")
    try:
        data = file.file.read(LIMIT + 1)
        if len(data) > LIMIT:
            raise HTTPException(413, f"Ukuran berkas melebihi batas {LIMIT_MB} MB.")
        if not data:
            raise HTTPException(422,"Berkas kosong.")
        if kind in ("docx","pptx"):
            check_package(data,kind)
        if operation == "docx-md":
            name, output = "README.md", docx_markdown(data)
        elif operation == "ipynb-pdf":
            name, output = "notebook.pdf", notebook_pdf(data)
        elif kind == "md":
            document = markdown_document(data)
            if operation == "md-docx":
                buffer = io.BytesIO()
                document.save(buffer)
                name, output = "markdown.docx", buffer.getvalue()
            else:
                name, output = "markdown.pdf", document_pdf(document, markdown=True)
        else:
            output = render_office(data,kind)
            name = "dokumen.pdf"
            if kind == "pptx":
                name, output = pptx_output(output,operation,range,quality)
        if not output or len(output) > MAX_OUTPUT:
            raise HTTPException(422, f"Hasil kosong atau melebihi {MAX_OUTPUT_MB} MB.")
        return Response(output,media_type=MIME[name.rsplit(".",1)[1]],headers={
            "Content-Disposition":f'attachment; filename="{name}"', "Cache-Control":"no-store"})
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(422,"Berkas tidak dapat dibaca atau dikonversi.") from exc
    finally:
        file.file.close()
        BUSY.release()
