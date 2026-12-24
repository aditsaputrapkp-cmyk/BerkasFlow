from io import BytesIO
from pathlib import Path
import json

import fitz
from docx import Document
from openpyxl import Workbook
from PIL import Image, ImageDraw, ImageFont
from pptx import Presentation
from pptx.util import Inches

root = Path(__file__).resolve().parents[1] / "public"
examples = root / "contoh"
examples.mkdir(exist_ok=True)

for size in (192, 512):
    image = Image.new("RGB", (size, size), "#4338CA")
    pen = ImageDraw.Draw(image)
    for points in ([(.30,.39),(.70,.39),(.60,.29)],[(.70,.39),(.60,.49)],[(.70,.61),(.30,.61),(.40,.51)],[(.30,.61),(.40,.71)]):
        pen.line([(round(x*size),round(y*size)) for x,y in points],fill="white",width=round(size*.055),joint="curve")
    image.save(root / f"icon-{size}.png")

image = Image.new("RGB",(960,560),"#eae8ff")
pen = ImageDraw.Draw(image)
pen.rounded_rectangle((30,30,930,530),radius=40,fill="white")
font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
try:
    fonts = [ImageFont.truetype(font_path,size) for size in (54,33,25)]
except OSError:
    fonts = [ImageFont.load_default(size=size) for size in (54,33,25)]
pen.text((95,110),"BERKASFLOW",fill="#292163",font=fonts[0])
pen.text((95,230),"Konversi berkas dengan mudah.",fill="#172033",font=fonts[1])
pen.text((95,315),"Hello from Digital Paper Studio.",fill="#4338CA",font=fonts[1])
pen.text((95,405),"Contoh untuk uji OCR Indonesia dan Inggris",fill="#545970",font=fonts[2])
for ext in ("png","jpg","webp"):
    image.save(examples / f"studio.{ext}")

pdf = fitz.open()
for i in (1,2,3):
    page = pdf.new_page()
    page.insert_text((72,100),f"BerkasFlow halaman {i}",fontsize=24)
    page.insert_text((72,144),f"Contoh PDF - isi halaman {i}.",fontsize=14)
pdf.save(examples / "studio.pdf")
scan = fitz.open()
buffer = BytesIO()
image.save(buffer,format="PNG")
scan.new_page(width=960,height=560).insert_image(fitz.Rect(0,0,960,560),stream=buffer.getvalue())
scan.save(examples / "pindai.pdf")

doc = Document()
doc.add_heading("BerkasFlow",level=1)
doc.add_paragraph("Contoh dokumen untuk menguji isi konversi.")
doc.add_paragraph("Satu paragraf dengan ",style="Normal").add_run("teks tebal.").bold=True
doc.save(examples / "studio.docx")
deck = Presentation()
for i in (1,2,3):
    slide = deck.slides.add_slide(deck.slide_layouts[5])
    slide.shapes.title.text = f"BerkasFlow slide {i}"
    slide.shapes.add_textbox(Inches(1), Inches(2.5), Inches(7), Inches(1)).text = f"Isi presentasi halaman {i}."
deck.save(examples / "studio.pptx")
(examples/"studio.ipynb").write_text(json.dumps({
    "cells":[{"cell_type":"markdown","source":["# BerkasFlow\n","Contoh notebook."]},
             {"cell_type":"code","source":["print('Contoh notebook')"],"outputs":[{"output_type":"stream","name":"stdout","text":["Contoh notebook\n"]}],"execution_count":1}],
    "metadata":{"language_info":{"name":"python"}},"nbformat":4,"nbformat_minor":5},indent=2),encoding="utf-8")
(examples/"studio.csv").write_text('nama,kota\nAyu,Bandung\nBima,"Bandar Lampung"\n',encoding="utf-8")
(examples/"studio.json").write_text(json.dumps([{"nama":"Ayu","kota":"Bandung"},{"nama":"Bima","kota":"Bandar Lampung"}],indent=2),encoding="utf-8")
book = Workbook()
book.active.title = "Siswa"
book.active.append(["nama","kota"])
book.active.append(["Ayu","Bandung"])
book.create_sheet("Jumlah").append(["total",1])
book.save(examples / "studio.xlsx")
