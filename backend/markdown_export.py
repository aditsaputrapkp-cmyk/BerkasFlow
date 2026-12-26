"""Convert a Markdown token tree to an editable Word document."""

import html

import mistune
from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.shared import Pt


def markdown_document(data):
    source = data.decode("utf-8-sig")
    if any(ord(ch) < 32 and ch not in "\t\n\r" for ch in source):
        raise ValueError("Markdown must be UTF-8 text")
    blocks = mistune.create_markdown(renderer="ast", plugins=["table"])(source)
    doc = Document()
    doc.core_properties.title = "Markdown - BerkasFlow"
    code = doc.styles.add_style("Markdown Code", WD_STYLE_TYPE.PARAGRAPH)
    code.base_style = doc.styles["Normal"]
    code.font.name = "Courier New"
    code.font.size = Pt(9)
    _write_blocks(doc, blocks)
    if not doc.tables and not any(paragraph.text.strip() for paragraph in doc.paragraphs):
        raise ValueError("Markdown has no document content")
    return doc


def _inline(paragraph, tokens, *, bold=False, italic=False):
    for token in tokens:
        kind = token["type"]
        children = token.get("children", [])
        if kind == "image":
            paragraph.add_run("[Gambar: ")
            _inline(paragraph, children, bold=bold, italic=italic)
            paragraph.add_run("]")
        elif children:
            _inline(paragraph, children, bold=bold or kind == "strong", italic=italic or kind == "emphasis")
            if kind == "link":
                url = html.unescape(token["attrs"]["url"])
                if url.startswith(("https://", "http://")) and url != "".join(child.get("raw", "") for child in children):
                    paragraph.add_run(f" ({url})")
        elif kind == "linebreak":
            paragraph.add_run().add_break()
        elif kind == "softbreak":
            paragraph.add_run(" ")
        elif "raw" in token:
            text = html.unescape(token["raw"]) if kind == "text" else token["raw"]
            run = paragraph.add_run(text)
            if bold:
                run.bold = True
            if italic:
                run.italic = True
            if kind == "codespan":
                run.font.name = "Courier New"


def _write_blocks(doc, blocks, *, indent=0, quote=False, marker=None):
    for block in blocks:
        kind = block["type"]
        children = block.get("children", [])
        if kind == "blank_line":
            continue
        if kind == "list":
            ordered = block["attrs"]["ordered"]
            start = block["attrs"].get("start", 1)
            for number, item in enumerate(children, start):
                prefix = f"{number}. " if ordered else "\u2022 "
                _write_blocks(doc, item["children"], indent=indent + 14, quote=quote, marker=prefix)
            continue
        if kind == "block_quote":
            _write_blocks(doc, children, indent=indent + 14, quote=True, marker=marker)
            marker = None
            continue
        if kind == "table":
            _write_table(doc, children)
            continue

        style = "Quote" if quote else "Normal"
        if kind == "heading":
            style = f"Heading {block['attrs']['level']}"
        elif kind == "block_code":
            style = "Markdown Code"
        paragraph = doc.add_paragraph(style=style)
        if indent:
            paragraph.paragraph_format.left_indent = Pt(indent)
        if marker:
            paragraph.add_run(marker)
            marker = None
        if kind == "block_code":
            run = paragraph.add_run(block["raw"].rstrip("\n"))
            run.font.name = "Courier New"
        elif kind == "thematic_break":
            paragraph.add_run("\u2014 " * 4)
        elif children:
            _inline(paragraph, children)
        elif "raw" in block:
            paragraph.add_run(block["raw"].rstrip("\n"))


def _write_table(doc, sections):
    header, body = sections
    rows = [header["children"], *(row["children"] for row in body.get("children", []))]
    table = doc.add_table(rows=0, cols=len(rows[0]))
    table.style = "Table Grid"
    for index, row in enumerate(rows):
        for cell, token in zip(table.add_row().cells, row):
            _inline(cell.paragraphs[0], token.get("children", []), bold=index == 0)
