#!/usr/bin/env python3
"""Build the approved Chinese CV Scenario Studio specification as a polished DOCX."""

from __future__ import annotations

import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


BLUE = "2E74B5"
DARK_BLUE = "1F4D78"
INK = "162536"
MUTED = "667085"
LIGHT_BLUE = "E8EEF5"
LIGHT_GRAY = "F2F4F7"
CALLOUT = "F4F6F9"
BORDER = "C9D2DC"
WHITE = "FFFFFF"
ACCENT = "12A9C8"
BODY_FONT = "Arial"
CJK_FONT = "Microsoft YaHei"
MONO_FONT = "Menlo"

CONTENT_WIDTH_DXA = 9360
TABLE_INDENT_DXA = 120


def set_cell_shading(cell, fill: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def set_cell_margins(cell, top: int = 80, start: int = 120, bottom: int = 80, end: int = 120) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for side, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{side}"))
        if node is None:
            node = OxmlElement(f"w:{side}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_run_font(run, *, name: str = BODY_FONT, east_asia: str = CJK_FONT, size: float | None = None,
                 color: str | None = None, bold: bool | None = None, italic: bool | None = None) -> None:
    run.font.name = name
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.rFonts
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.insert(0, rfonts)
    rfonts.set(qn("w:ascii"), name)
    rfonts.set(qn("w:hAnsi"), name)
    rfonts.set(qn("w:eastAsia"), east_asia)
    rfonts.set(qn("w:cs"), name)
    lang = rpr.find(qn("w:lang"))
    if lang is None:
        lang = OxmlElement("w:lang")
        rpr.append(lang)
    lang.set(qn("w:val"), "zh-CN")
    lang.set(qn("w:eastAsia"), "zh-CN")
    if size is not None:
        run.font.size = Pt(size)
    if color is not None:
        run.font.color.rgb = RGBColor.from_string(color)
    if bold is not None:
        run.bold = bold
    if italic is not None:
        run.italic = italic


def set_style_font(style, name: str, east_asia: str, size: float, color: str = INK, bold: bool = False) -> None:
    style.font.name = name
    style.font.size = Pt(size)
    style.font.color.rgb = RGBColor.from_string(color)
    style.font.bold = bold
    rpr = style.element.get_or_add_rPr()
    rfonts = rpr.rFonts
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.insert(0, rfonts)
    rfonts.set(qn("w:ascii"), name)
    rfonts.set(qn("w:hAnsi"), name)
    rfonts.set(qn("w:eastAsia"), east_asia)
    rfonts.set(qn("w:cs"), name)
    lang = rpr.find(qn("w:lang"))
    if lang is None:
        lang = OxmlElement("w:lang")
        rpr.append(lang)
    lang.set(qn("w:val"), "zh-CN")
    lang.set(qn("w:eastAsia"), "zh-CN")


def set_paragraph_border(paragraph, *, bottom: str = BORDER, size: int = 8, space: int = 6) -> None:
    ppr = paragraph._p.get_or_add_pPr()
    pbdr = ppr.find(qn("w:pBdr"))
    if pbdr is None:
        pbdr = OxmlElement("w:pBdr")
        ppr.append(pbdr)
    edge = pbdr.find(qn("w:bottom"))
    if edge is None:
        edge = OxmlElement("w:bottom")
        pbdr.append(edge)
    edge.set(qn("w:val"), "single")
    edge.set(qn("w:sz"), str(size))
    edge.set(qn("w:space"), str(space))
    edge.set(qn("w:color"), bottom)


def add_page_field(paragraph) -> None:
    run = paragraph.add_run()
    fld_begin = OxmlElement("w:fldChar")
    fld_begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "
    fld_sep = OxmlElement("w:fldChar")
    fld_sep.set(qn("w:fldCharType"), "separate")
    fld_end = OxmlElement("w:fldChar")
    fld_end.set(qn("w:fldCharType"), "end")
    run._r.extend([fld_begin, instr, fld_sep, fld_end])
    set_run_font(run, size=9, color=MUTED)


def configure_styles(doc: Document) -> None:
    normal = doc.styles["Normal"]
    set_style_font(normal, BODY_FONT, CJK_FONT, 10.5)
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.space_after = Pt(5)
    normal.paragraph_format.line_spacing = 1.20
    normal.paragraph_format.widow_control = True

    specs = {
        "Heading 1": (16, BLUE, 18, 10),
        "Heading 2": (13, BLUE, 14, 7),
        "Heading 3": (12, DARK_BLUE, 10, 5),
    }
    for name, (size, color, before, after) in specs.items():
        style = doc.styles[name]
        set_style_font(style, BODY_FONT, CJK_FONT, size, color, True)
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.line_spacing = 1.0
        style.paragraph_format.keep_with_next = True
        style.paragraph_format.keep_together = True

    if "Spec Callout" not in doc.styles:
        callout = doc.styles.add_style("Spec Callout", WD_STYLE_TYPE.PARAGRAPH)
    else:
        callout = doc.styles["Spec Callout"]
    set_style_font(callout, BODY_FONT, CJK_FONT, 10.5, DARK_BLUE, False)
    callout.paragraph_format.left_indent = Inches(0.2)
    callout.paragraph_format.right_indent = Inches(0.1)
    callout.paragraph_format.space_before = Pt(6)
    callout.paragraph_format.space_after = Pt(9)
    callout.paragraph_format.line_spacing = 1.25

    if "Code Block" not in doc.styles:
        code = doc.styles.add_style("Code Block", WD_STYLE_TYPE.PARAGRAPH)
    else:
        code = doc.styles["Code Block"]
    set_style_font(code, MONO_FONT, CJK_FONT, 8.5, INK, False)
    code.paragraph_format.left_indent = Inches(0.18)
    code.paragraph_format.right_indent = Inches(0.1)
    code.paragraph_format.space_before = Pt(3)
    code.paragraph_format.space_after = Pt(3)
    code.paragraph_format.line_spacing = 1.05

    if "Table Text" not in doc.styles:
        table_text = doc.styles.add_style("Table Text", WD_STYLE_TYPE.PARAGRAPH)
    else:
        table_text = doc.styles["Table Text"]
    set_style_font(table_text, BODY_FONT, CJK_FONT, 9, INK, False)
    table_text.paragraph_format.space_before = Pt(0)
    table_text.paragraph_format.space_after = Pt(2)
    table_text.paragraph_format.line_spacing = 1.1


def configure_section(section) -> None:
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = Inches(1.0)
    section.bottom_margin = Inches(1.15)
    section.left_margin = Inches(1.0)
    section.right_margin = Inches(1.0)
    section.header_distance = Inches(0.492)
    section.footer_distance = Inches(0.492)


def set_table_geometry(table, widths: list[int]) -> None:
    table.autofit = False
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    tbl_pr = table._tbl.tblPr
    tbl_w = tbl_pr.find(qn("w:tblW"))
    if tbl_w is None:
        tbl_w = OxmlElement("w:tblW")
        tbl_pr.append(tbl_w)
    tbl_w.set(qn("w:w"), str(sum(widths)))
    tbl_w.set(qn("w:type"), "dxa")
    tbl_ind = tbl_pr.find(qn("w:tblInd"))
    if tbl_ind is None:
        tbl_ind = OxmlElement("w:tblInd")
        tbl_pr.append(tbl_ind)
    tbl_ind.set(qn("w:w"), str(TABLE_INDENT_DXA))
    tbl_ind.set(qn("w:type"), "dxa")
    layout = tbl_pr.find(qn("w:tblLayout"))
    if layout is None:
        layout = OxmlElement("w:tblLayout")
        tbl_pr.append(layout)
    layout.set(qn("w:type"), "fixed")

    grid = table._tbl.tblGrid
    for node in list(grid):
        grid.remove(node)
    for width in widths:
        col = OxmlElement("w:gridCol")
        col.set(qn("w:w"), str(width))
        grid.append(col)

    for row in table.rows:
        for index, cell in enumerate(row.cells):
            width = widths[min(index, len(widths) - 1)]
            tc_pr = cell._tc.get_or_add_tcPr()
            tc_w = tc_pr.find(qn("w:tcW"))
            if tc_w is None:
                tc_w = OxmlElement("w:tcW")
                tc_pr.append(tc_w)
            tc_w.set(qn("w:w"), str(width))
            tc_w.set(qn("w:type"), "dxa")
            set_cell_margins(cell)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER


def set_table_borders(table) -> None:
    tbl_pr = table._tbl.tblPr
    borders = tbl_pr.find(qn("w:tblBorders"))
    if borders is None:
        borders = OxmlElement("w:tblBorders")
        tbl_pr.append(borders)
    for edge_name in ("top", "left", "bottom", "right", "insideH", "insideV"):
        edge = borders.find(qn(f"w:{edge_name}"))
        if edge is None:
            edge = OxmlElement(f"w:{edge_name}")
            borders.append(edge)
        edge.set(qn("w:val"), "single")
        edge.set(qn("w:sz"), "4")
        edge.set(qn("w:space"), "0")
        edge.set(qn("w:color"), BORDER)


def mark_header_row(row) -> None:
    tr_pr = row._tr.get_or_add_trPr()
    header = OxmlElement("w:tblHeader")
    header.set(qn("w:val"), "true")
    tr_pr.append(header)


def add_inline_runs(paragraph, text: str, *, size: float | None = None, color: str = INK) -> None:
    pattern = re.compile(r"(`[^`]+`|\*\*[^*]+\*\*)")
    pos = 0
    for match in pattern.finditer(text):
        if match.start() > pos:
            run = paragraph.add_run(text[pos:match.start()])
            set_run_font(run, size=size, color=color)
        token = match.group(0)
        if token.startswith("`"):
            run = paragraph.add_run(token[1:-1])
            set_run_font(run, name=MONO_FONT, east_asia=CJK_FONT, size=(size or 10.5) - 0.5,
                         color=DARK_BLUE)
            run.font.highlight_color = None
        else:
            run = paragraph.add_run(token[2:-2])
            set_run_font(run, size=size, color=color, bold=True)
        pos = match.end()
    if pos < len(text):
        run = paragraph.add_run(text[pos:])
        set_run_font(run, size=size, color=color)


def ensure_numbering(doc: Document) -> tuple[int, int, int, int]:
    numbering = doc.part.numbering_part.element
    abstract_ids = [int(x.get(qn("w:abstractNumId"))) for x in numbering.findall(qn("w:abstractNum"))]
    num_ids = [int(x.get(qn("w:numId"))) for x in numbering.findall(qn("w:num"))]
    next_abs = max(abstract_ids, default=0) + 1
    next_num = max(num_ids, default=0) + 1

    def add_abstract(abs_id: int, fmt: str, text: str, font: str | None = None) -> None:
        abstract = OxmlElement("w:abstractNum")
        abstract.set(qn("w:abstractNumId"), str(abs_id))
        multi = OxmlElement("w:multiLevelType")
        multi.set(qn("w:val"), "singleLevel")
        abstract.append(multi)
        lvl = OxmlElement("w:lvl")
        lvl.set(qn("w:ilvl"), "0")
        start = OxmlElement("w:start")
        start.set(qn("w:val"), "1")
        lvl.append(start)
        num_fmt = OxmlElement("w:numFmt")
        num_fmt.set(qn("w:val"), fmt)
        lvl.append(num_fmt)
        lvl_text = OxmlElement("w:lvlText")
        lvl_text.set(qn("w:val"), text)
        lvl.append(lvl_text)
        suff = OxmlElement("w:suff")
        suff.set(qn("w:val"), "tab")
        lvl.append(suff)
        ppr = OxmlElement("w:pPr")
        tabs = OxmlElement("w:tabs")
        tab = OxmlElement("w:tab")
        tab.set(qn("w:val"), "num")
        tab.set(qn("w:pos"), "540")
        tabs.append(tab)
        ppr.append(tabs)
        ind = OxmlElement("w:ind")
        ind.set(qn("w:left"), "540")
        ind.set(qn("w:hanging"), "271")
        ppr.append(ind)
        spacing = OxmlElement("w:spacing")
        spacing.set(qn("w:after"), "60")
        spacing.set(qn("w:line"), "288")
        spacing.set(qn("w:lineRule"), "auto")
        ppr.append(spacing)
        lvl.append(ppr)
        if font:
            rpr = OxmlElement("w:rPr")
            rfonts = OxmlElement("w:rFonts")
            rfonts.set(qn("w:ascii"), font)
            rfonts.set(qn("w:hAnsi"), font)
            rpr.append(rfonts)
            lvl.append(rpr)
        abstract.append(lvl)
        numbering.append(abstract)

    def add_num(num_id: int, abs_id: int) -> None:
        num = OxmlElement("w:num")
        num.set(qn("w:numId"), str(num_id))
        abstract_ref = OxmlElement("w:abstractNumId")
        abstract_ref.set(qn("w:val"), str(abs_id))
        num.append(abstract_ref)
        numbering.append(num)

    bullet_abs = next_abs
    decimal_abs = next_abs + 1
    bullet_num = next_num
    decimal_num = next_num + 1
    add_abstract(bullet_abs, "bullet", "•", "Arial")
    add_abstract(decimal_abs, "decimal", "%1.")
    add_num(bullet_num, bullet_abs)
    add_num(decimal_num, decimal_abs)
    return bullet_abs, decimal_abs, bullet_num, decimal_num


def new_number_instance(doc: Document, abstract_id: int) -> int:
    numbering = doc.part.numbering_part.element
    num_ids = [int(x.get(qn("w:numId"))) for x in numbering.findall(qn("w:num"))]
    num_id = max(num_ids, default=0) + 1
    num = OxmlElement("w:num")
    num.set(qn("w:numId"), str(num_id))
    ref = OxmlElement("w:abstractNumId")
    ref.set(qn("w:val"), str(abstract_id))
    num.append(ref)
    override = OxmlElement("w:lvlOverride")
    override.set(qn("w:ilvl"), "0")
    start_override = OxmlElement("w:startOverride")
    start_override.set(qn("w:val"), "1")
    override.append(start_override)
    num.append(override)
    numbering.append(num)
    return num_id


def set_numbering(paragraph, num_id: int, level: int = 0) -> None:
    ppr = paragraph._p.get_or_add_pPr()
    num_pr = ppr.find(qn("w:numPr"))
    if num_pr is None:
        num_pr = OxmlElement("w:numPr")
        ppr.append(num_pr)
    ilvl = OxmlElement("w:ilvl")
    ilvl.set(qn("w:val"), str(level))
    num_id_el = OxmlElement("w:numId")
    num_id_el.set(qn("w:val"), str(num_id))
    num_pr.extend([ilvl, num_id_el])
    paragraph.paragraph_format.space_before = Pt(0)
    paragraph.paragraph_format.space_after = Pt(3)
    paragraph.paragraph_format.line_spacing = 1.20


def table_widths(col_count: int, first_row: list[str]) -> list[int]:
    if col_count == 2:
        first = 2700 if max(len(cell) for cell in first_row[:1]) > 8 else 2400
        return [first, CONTENT_WIDTH_DXA - first]
    if col_count == 3:
        return [2100, 3180, 4080]
    if col_count == 4:
        return [1500, 2380, 2520, 2960]
    base = CONTENT_WIDTH_DXA // col_count
    widths = [base] * col_count
    widths[-1] += CONTENT_WIDTH_DXA - sum(widths)
    return widths


def add_markdown_table(doc: Document, rows: list[list[str]]) -> None:
    col_count = max(len(row) for row in rows)
    normalized = [row + [""] * (col_count - len(row)) for row in rows]
    table = doc.add_table(rows=len(normalized), cols=col_count)
    widths = table_widths(col_count, normalized[0])
    set_table_geometry(table, widths)
    set_table_borders(table)
    mark_header_row(table.rows[0])
    for row_index, values in enumerate(normalized):
        for col_index, value in enumerate(values):
            cell = table.cell(row_index, col_index)
            if row_index == 0:
                set_cell_shading(cell, LIGHT_BLUE)
            elif row_index % 2 == 0:
                set_cell_shading(cell, "F8FAFC")
            p = cell.paragraphs[0]
            p.style = doc.styles["Table Text"]
            add_inline_runs(p, value.strip(), size=8.8 if col_count >= 3 else 9)
            if row_index == 0:
                for run in p.runs:
                    run.bold = True
                    run.font.color.rgb = RGBColor.from_string(DARK_BLUE)
    after = doc.add_paragraph()
    after.paragraph_format.space_after = Pt(1)


def add_callout(doc: Document, text: str) -> None:
    table = doc.add_table(rows=1, cols=1)
    set_table_geometry(table, [CONTENT_WIDTH_DXA])
    cell = table.cell(0, 0)
    set_cell_shading(cell, CALLOUT)
    set_cell_margins(cell, top=120, start=180, bottom=120, end=180)
    tc_pr = cell._tc.get_or_add_tcPr()
    borders = OxmlElement("w:tcBorders")
    left = OxmlElement("w:left")
    left.set(qn("w:val"), "single")
    left.set(qn("w:sz"), "18")
    left.set(qn("w:color"), ACCENT)
    borders.append(left)
    tc_pr.append(borders)
    p = cell.paragraphs[0]
    p.style = doc.styles["Spec Callout"]
    add_inline_runs(p, text, size=10.5, color=DARK_BLUE)
    after = doc.add_paragraph()
    after.paragraph_format.space_after = Pt(1)


def add_code_block(doc: Document, lines: list[str], language: str) -> None:
    if language == "mermaid":
        add_callout(
            doc,
            "架构主链路：用户命令与打包订单绑定 → 确定性 reducer → 单一 RuntimeState → "
            "Side / Top / Driver Dashboard / Signal-I/O / Event Log / Audio 同步投影。",
        )
        return
    table = doc.add_table(rows=1, cols=1)
    set_table_geometry(table, [CONTENT_WIDTH_DXA])
    cell = table.cell(0, 0)
    set_cell_shading(cell, LIGHT_GRAY)
    set_cell_margins(cell, top=100, start=140, bottom=100, end=140)
    p = cell.paragraphs[0]
    p.style = doc.styles["Code Block"]
    for index, line in enumerate(lines):
        if index:
            p.add_run("\n")
        run = p.add_run(line)
        set_run_font(run, name=MONO_FONT, east_asia=CJK_FONT, size=8.5, color=INK)
    after = doc.add_paragraph()
    after.paragraph_format.space_after = Pt(1)


def add_running_furniture(doc: Document) -> None:
    section = doc.sections[0]
    header = section.header
    table = header.add_table(rows=1, cols=2, width=Inches(6.5))
    set_table_geometry(table, [4680, 4680])
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    for cell in table.rows[0].cells:
        set_cell_margins(cell, top=0, start=0, bottom=0, end=0)
    left = table.cell(0, 0).paragraphs[0]
    left.alignment = WD_ALIGN_PARAGRAPH.LEFT
    run = left.add_run("CV SCENARIO STUDIO")
    set_run_font(run, size=8.5, color=MUTED, bold=True)
    right = table.cell(0, 1).paragraphs[0]
    right.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = right.add_run("产品与精简 MVP 架构设计规范")
    set_run_font(run, size=8.5, color=MUTED)
    set_paragraph_border(header.paragraphs[0], bottom=BORDER, size=4, space=3)

    footer = section.footer
    table = footer.add_table(rows=1, cols=2, width=Inches(6.5))
    set_table_geometry(table, [6500, 2860])
    for cell in table.rows[0].cells:
        set_cell_margins(cell, top=0, start=0, bottom=0, end=0)
    left = table.cell(0, 0).paragraphs[0]
    run = left.add_run("已批准 · Prototype / M1 规范 · 2026-08-31")
    set_run_font(run, size=8.5, color=MUTED)
    right = table.cell(0, 1).paragraphs[0]
    right.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = right.add_run("第 ")
    set_run_font(run, size=8.5, color=MUTED)
    add_page_field(right)
    run = right.add_run(" 页")
    set_run_font(run, size=8.5, color=MUTED)


def add_title_page(doc: Document) -> None:
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(26)

    kicker = doc.add_paragraph()
    kicker.paragraph_format.space_after = Pt(8)
    run = kicker.add_run("PRODUCT / ARCHITECTURE SPECIFICATION")
    set_run_font(run, size=10, color=ACCENT, bold=True)

    title = doc.add_paragraph()
    title.paragraph_format.space_after = Pt(7)
    run = title.add_run("CV Scenario Studio")
    set_run_font(run, size=27, color=INK, bold=True)

    subtitle = doc.add_paragraph()
    subtitle.paragraph_format.space_after = Pt(20)
    run = subtitle.add_run("产品与精简 MVP 架构设计规范")
    set_run_font(run, size=16, color=DARK_BLUE, bold=True)

    meta = [
        ("文档状态", "已批准，可进入 M1 计划编制"),
        ("规范范围", "Prototype 与 M1"),
        ("主要读者", "产品负责人、应用工程师、产品设计与实施团队"),
        ("决策日期", "2026-08-31"),
        ("架构原则", "Customer Demo first · deterministic reducer · offline browser package"),
    ]
    table = doc.add_table(rows=len(meta), cols=2)
    set_table_geometry(table, [1800, 7560])
    set_table_borders(table)
    for row_index, (label, value) in enumerate(meta):
        left, right = table.rows[row_index].cells
        set_cell_shading(left, LIGHT_BLUE)
        p = left.paragraphs[0]
        p.style = doc.styles["Table Text"]
        run = p.add_run(label)
        set_run_font(run, size=9.5, color=DARK_BLUE, bold=True)
        p = right.paragraphs[0]
        p.style = doc.styles["Table Text"]
        add_inline_runs(p, value, size=9.5)

    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(24)
    p.paragraph_format.space_after = Pt(4)
    set_paragraph_border(p, bottom=ACCENT, size=14, space=5)

    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(14)
    p.paragraph_format.space_after = Pt(8)
    run = p.add_run("本版决策")
    set_run_font(run, size=10.5, color=DARK_BLUE, bold=True)

    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(6)
    add_inline_runs(
        p,
        "M1 只验证应用工程师能否清晰演示客户订单特定的乘客请求行为。"
        "配置、发布、持久化与集成基础设施只有在后续证据触发时才进入设计。",
        size=10.5,
    )

    doc.add_page_break()


def add_document_map(doc: Document) -> None:
    h = doc.add_paragraph("文档导读", style="Heading 1")
    h.paragraph_format.space_before = Pt(0)
    add_callout(
        doc,
        "核心验证流程：选择订单 → 选择乘客请求 → Press Trigger → 观察车辆状态 → "
        "改变 Door State → 观察 STOP 灯、蜂鸣器、仪表、驾驶员提醒、Signal / I/O 与 Event Log → 复位并重复。",
    )
    p = doc.add_paragraph()
    add_inline_runs(p, "本规范按四个阅读层次组织：", size=10.5)
    items = [
        "第 1–6 节：产品定位、用户、范围与 Customer Demo 体验。",
        "第 7–12 节：三视图、最小领域模型、配置与确定性运行时。",
        "第 13–15 节：离线打包、测试与 M1 验收。",
        "第 16–20 节：里程碑、延后架构、明确不做事项与 ADR。",
    ]
    _, _, bullet_num, _ = ensure_numbering(doc)
    for item in items:
        p = doc.add_paragraph()
        set_numbering(p, bullet_num)
        add_inline_runs(p, item, size=10.5)
    doc.add_page_break()


def parse_markdown(doc: Document, markdown: str) -> None:
    lines = markdown.splitlines()
    bullet_abs, decimal_abs, bullet_num, _ = ensure_numbering(doc)
    index = 0
    in_code = False
    code_language = ""
    code_lines: list[str] = []
    number_num_id: int | None = None
    paragraph_parts: list[str] = []

    def flush_paragraph() -> None:
        nonlocal paragraph_parts
        if paragraph_parts:
            text = " ".join(part.strip() for part in paragraph_parts).strip()
            if text:
                p = doc.add_paragraph()
                add_inline_runs(p, text, size=10.5)
            paragraph_parts = []

    while index < len(lines):
        raw = lines[index]
        stripped = raw.strip()

        if in_code:
            if stripped.startswith("```"):
                add_code_block(doc, code_lines, code_language)
                in_code = False
                code_language = ""
                code_lines = []
            else:
                code_lines.append(raw)
            index += 1
            continue

        if stripped.startswith("```"):
            flush_paragraph()
            in_code = True
            code_language = stripped[3:].strip()
            number_num_id = None
            index += 1
            continue

        if index < 8 and (stripped.startswith("# ") or stripped.startswith("**文档") or
                          stripped.startswith("**决策") or stripped.startswith("**主要") or
                          stripped.startswith("**规范") or stripped.startswith("**语言")):
            index += 1
            continue

        if stripped in ("---", ""):
            flush_paragraph()
            if stripped == "---":
                number_num_id = None
            index += 1
            continue

        if stripped.startswith("## "):
            flush_paragraph()
            title = stripped[3:].strip()
            if title.startswith("附录"):
                doc.add_page_break()
            doc.add_paragraph(title, style="Heading 1")
            number_num_id = None
            index += 1
            continue

        if stripped.startswith("### "):
            flush_paragraph()
            doc.add_paragraph(stripped[4:].strip(), style="Heading 2")
            number_num_id = None
            index += 1
            continue

        if stripped.startswith("#### "):
            flush_paragraph()
            doc.add_paragraph(stripped[5:].strip(), style="Heading 3")
            number_num_id = None
            index += 1
            continue

        if stripped.startswith("> "):
            flush_paragraph()
            add_callout(doc, stripped[2:].strip())
            number_num_id = None
            index += 1
            continue

        if stripped.startswith("|") and index + 1 < len(lines) and re.match(r"^\s*\|?\s*:?-+", lines[index + 1]):
            flush_paragraph()
            table_rows: list[list[str]] = []
            table_rows.append([cell.strip() for cell in stripped.strip("|").split("|")])
            index += 2
            while index < len(lines) and lines[index].strip().startswith("|"):
                table_rows.append([cell.strip() for cell in lines[index].strip().strip("|").split("|")])
                index += 1
            add_markdown_table(doc, table_rows)
            number_num_id = None
            continue

        nested_match = re.match(r"^\s{2,}-\s+(.*)$", raw)
        if nested_match:
            flush_paragraph()
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Inches(0.62)
            p.paragraph_format.first_line_indent = Inches(-0.18)
            p.paragraph_format.space_after = Pt(2)
            run = p.add_run("– ")
            set_run_font(run, size=10, color=MUTED)
            add_inline_runs(p, nested_match.group(1).strip(), size=10)
            index += 1
            continue

        bullet_match = re.match(r"^-\s+(.*)$", raw)
        if bullet_match:
            flush_paragraph()
            p = doc.add_paragraph()
            set_numbering(p, bullet_num)
            add_inline_runs(p, bullet_match.group(1).strip(), size=10.5)
            number_num_id = None
            index += 1
            continue

        number_match = re.match(r"^\s*(\d+)\.\s+(.*)$", raw)
        if number_match:
            flush_paragraph()
            if number_num_id is None:
                number_num_id = new_number_instance(doc, decimal_abs)
            p = doc.add_paragraph()
            set_numbering(p, number_num_id)
            add_inline_runs(p, number_match.group(2).strip(), size=10.5)
            index += 1
            continue

        if stripped.startswith("**") and stripped.endswith("**") and stripped.count("**") == 2:
            flush_paragraph()
            p = doc.add_paragraph()
            p.paragraph_format.space_before = Pt(4)
            p.paragraph_format.space_after = Pt(4)
            run = p.add_run(stripped[2:-2])
            set_run_font(run, size=10.5, color=DARK_BLUE, bold=True)
            number_num_id = None
            index += 1
            continue

        paragraph_parts.append(stripped)
        number_num_id = None
        index += 1

    flush_paragraph()
    if in_code:
        add_code_block(doc, code_lines, code_language)


def remove_empty_header_footer_paragraphs(doc: Document) -> None:
    for section in doc.sections:
        for container in (section.header, section.footer):
            for p in list(container.paragraphs):
                if not p.text and len(p._p) <= 1:
                    p._element.getparent().remove(p._element)


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: build_zh_spec_docx.py INPUT.md OUTPUT.docx", file=sys.stderr)
        return 2
    source = Path(sys.argv[1])
    output = Path(sys.argv[2])
    markdown = source.read_text(encoding="utf-8")

    doc = Document()
    configure_section(doc.sections[0])
    configure_styles(doc)
    add_running_furniture(doc)
    add_title_page(doc)
    add_document_map(doc)
    parse_markdown(doc, markdown)
    remove_empty_header_footer_paragraphs(doc)

    core = doc.core_properties
    core.title = "CV Scenario Studio — 产品与精简 MVP 架构设计规范"
    core.subject = "Customer Demo first 的精简 MVP 产品与架构规范"
    core.author = "CV Scenario Studio Product Team"
    core.keywords = "CV Scenario Studio, Customer Demo, MVP, 商用车, 乘客请求, 架构"
    core.comments = "Approved specification for Prototype and M1 planning."

    output.parent.mkdir(parents=True, exist_ok=True)
    doc.save(output)
    print(output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
