#!/usr/bin/env python3
"""
Zero-dependency Multi-Sheet Excel (.xlsx) Bug Tracker Generator for GitFolio AI.

Reads:  agent/test_reports/BUG_TRACKER.csv
Writes: agent/test_reports/BUG_TRACKER.xlsx

Generates:
  - "Summary" sheet: per-task counts by Severity and Status + grand total
  - One sheet per task ("Task-01", "Task-02", ...) matching the QA tracker format
"""

from __future__ import annotations

import csv
import re
import sys
import zipfile
from collections import OrderedDict
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
CSV_PATH = ROOT / "agent" / "test_reports" / "BUG_TRACKER.csv"
XLSX_PATH = ROOT / "agent" / "test_reports" / "BUG_TRACKER.xlsx"

COLUMNS = [
    ("bug_id", "Bug ID", 13),
    ("task_id", "Task", 11),
    ("test_case_id", "Test Case", 16),
    ("severity", "Severity", 12),
    ("status", "Status", 12),
    ("title", "Title", 34),
    ("file_location", "File / Line", 28),
    ("violated_spec", "Violated Spec", 16),
    ("description_repro", "Description & Repro", 44),
    ("expected_behavior", "Expected", 32),
    ("actual_behavior", "Actual", 32),
    ("found_date", "Found Date", 13),
    ("fixed_commit", "Fix Commit", 13),
    ("verified_date", "Verified Date", 14),
    ("reporter", "Reporter", 20),
]

SUMMARY_COLUMNS = [
    ("Task", 14),
    ("Total Bugs", 13),
    ("Critical", 11),
    ("High", 10),
    ("Medium", 11),
    ("Low", 10),
    ("OPEN", 10),
    ("FIXED", 10),
    ("VERIFIED", 12),
    ("WONT_FIX", 12),
]

ILLEGAL_XML_RE = re.compile(r"[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]")


def clean_text(val: object) -> str:
    return ILLEGAL_XML_RE.sub("", str(val if val is not None else "")).strip()


def col_letter(idx_1based: int) -> str:
    out = ""
    n = idx_1based
    while n > 0:
        n, rem = divmod(n - 1, 26)
        out = chr(65 + rem) + out
    return out


def sanitize_sheet_name(name: str) -> str:
    cleaned = re.sub(r"[:\\/?*\[\]]", "-", name).strip()
    return (cleaned or "Sheet")[:31]


def cell_xml(row_idx: int, col_idx: int, value: object, style: int = 0, numeric: bool = False) -> str:
    ref = f"{col_letter(col_idx)}{row_idx}"
    if numeric:
        return f'<c r="{ref}" s="{style}"><v>{value}</v></c>'
    text = escape(clean_text(value))
    return f'<c r="{ref}" t="inlineStr" s="{style}"><is><t xml:space="preserve">{text}</t></is></c>'


def style_for_cell(col_key: str, raw_val: str) -> int:
    val = raw_val.strip().upper()
    if col_key == "severity":
        if val in ("CRITICAL", "HIGH"):
            return 2
        if val == "MEDIUM":
            return 3
        if val == "LOW":
            return 4
    if col_key == "status":
        if val == "OPEN":
            return 2
        if val == "FIXED":
            return 3
        if val == "VERIFIED":
            return 5
        if val == "WONT_FIX":
            return 4
    return 0


def build_sheet_xml(headers: list[tuple[str, int]], rows: list[list[tuple[object, int, bool]]]) -> str:
    cols_xml = "".join(
        f'<col min="{i}" max="{i}" width="{width}" customWidth="1"/>'
        for i, (_, width) in enumerate(headers, start=1)
    )

    row_xml_parts = []
    # Header row (row 1)
    header_cells = "".join(
        cell_xml(1, i, title, style=1, numeric=False)
        for i, (title, _) in enumerate(headers, start=1)
    )
    row_xml_parts.append(f'<row r="1" ht="24" customHeight="1">{header_cells}</row>')

    # Data rows
    for r_offset, row in enumerate(rows, start=2):
        cells = "".join(
            cell_xml(r_offset, c_idx, val, style=style, numeric=is_num)
            for c_idx, (val, style, is_num) in enumerate(row, start=1)
        )
        row_xml_parts.append(f'<row r="{r_offset}">{cells}</row>')

    last_col = col_letter(len(headers))
    last_row = max(1, len(rows) + 1)
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        "<sheetViews>"
        '<sheetView workbookViewId="0">'
        '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'
        "</sheetView>"
        "</sheetViews>"
        '<sheetFormatPr defaultRowHeight="20"/>'
        f"<cols>{cols_xml}</cols>"
        f'<sheetData>{"".join(row_xml_parts)}</sheetData>'
        f'<autoFilter ref="A1:{last_col}{last_row}"/>'
        "</worksheet>"
    )


STYLES_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="3">
    <font><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
  </fonts>
  <fills count="7">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF4F46E5"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFEDEA"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFEEDE"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFBEFFDB"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFE2E8F0"/></left>
      <right style="thin"><color rgb="FFE2E8F0"/></right>
      <top style="thin"><color rgb="FFE2E8F0"/></top>
      <bottom style="thin"><color rgb="FFE2E8F0"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="7">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
    <xf numFmtId="0" fontId="2" fillId="4" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
    <xf numFmtId="0" fontId="0" fillId="5" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
    <xf numFmtId="0" fontId="2" fillId="6" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
    <xf numFmtId="0" fontId="2" fillId="5" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
  </cellXfs>
</styleSheet>
"""


def read_bugs(csv_path: Path) -> list[dict[str, str]]:
    if not csv_path.exists():
        return []
    with csv_path.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        return [
            {k: (v or "").strip() for k, v in row.items() if k}
            for row in reader
            if any((v or "").strip() for v in row.values())
        ]


def generate_xlsx(csv_path: Path, xlsx_path: Path) -> list[str]:
    bugs = read_bugs(csv_path)

    grouped: OrderedDict[str, list[dict[str, str]]] = OrderedDict()
    for bug in bugs:
        task = bug.get("task_id") or "Task-01"
        grouped.setdefault(task, []).append(bug)

    if not grouped:
        grouped["Task-01"] = []

    # Sort Task-01, Task-02, ... numerically when possible
    def sort_key(name: str) -> tuple[int, str]:
        m = re.search(r"(\d+)", name)
        return (int(m.group(1)) if m else 999, name)

    sorted_tasks = sorted(grouped.keys(), key=sort_key)

    # Build Summary sheet
    summary_rows: list[list[tuple[object, int, bool]]] = []
    totals = [0] * 9
    for task in sorted_tasks:
        items = grouped[task]
        counts = [
            len(items),
            sum(1 for b in items if b.get("severity", "").upper() == "CRITICAL"),
            sum(1 for b in items if b.get("severity", "").upper() == "HIGH"),
            sum(1 for b in items if b.get("severity", "").upper() == "MEDIUM"),
            sum(1 for b in items if b.get("severity", "").upper() == "LOW"),
            sum(1 for b in items if b.get("status", "").upper() == "OPEN"),
            sum(1 for b in items if b.get("status", "").upper() == "FIXED"),
            sum(1 for b in items if b.get("status", "").upper() == "VERIFIED"),
            sum(1 for b in items if b.get("status", "").upper() == "WONT_FIX"),
        ]
        for idx, c in enumerate(counts):
            totals[idx] += c
        summary_rows.append(
            [(task, 6, False)] + [(c, 0, True) for c in counts]
        )

    summary_rows.append(
        [("TOTAL", 6, False)] + [(t, 6, True) for t in totals]
    )

    sheets: list[tuple[str, str]] = [
        ("Summary", build_sheet_xml(SUMMARY_COLUMNS, summary_rows))
    ]

    task_headers = [(label, width) for _, label, width in COLUMNS]
    for task in sorted_tasks:
        rows_xml_data: list[list[tuple[object, int, bool]]] = []
        for bug in grouped[task]:
            row_cells: list[tuple[object, int, bool]] = []
            for key, _, _ in COLUMNS:
                val = bug.get(key, "")
                row_cells.append((val, style_for_cell(key, val), False))
            rows_xml_data.append(row_cells)
        sheets.append((sanitize_sheet_name(task), build_sheet_xml(task_headers, rows_xml_data)))

    # Write OOXML package
    xlsx_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(xlsx_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        content_overrides = "".join(
            f'<Override PartName="/xl/worksheets/sheet{i}.xml" '
            'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            for i in range(1, len(sheets) + 1)
        )
        zf.writestr(
            "[Content_Types].xml",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
            f"{content_overrides}"
            "</Types>",
        )
        zf.writestr(
            "_rels/.rels",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            "</Relationships>",
        )
        sheet_defs = "".join(
            f'<sheet name="{escape(name)}" sheetId="{i}" r:id="rId{i}"/>'
            for i, (name, _) in enumerate(sheets, start=1)
        )
        zf.writestr(
            "xl/workbook.xml",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            f"<sheets>{sheet_defs}</sheets>"
            "</workbook>",
        )
        sheet_rels = "".join(
            f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>'
            for i in range(1, len(sheets) + 1)
        )
        styles_rid = len(sheets) + 1
        zf.writestr(
            "xl/_rels/workbook.xml.rels",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            f"{sheet_rels}"
            f'<Relationship Id="rId{styles_rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
            "</Relationships>",
        )
        zf.writestr("xl/styles.xml", STYLES_XML)
        for i, (_, xml_body) in enumerate(sheets, start=1):
            zf.writestr(f"xl/worksheets/sheet{i}.xml", xml_body)

    return [name for name, _ in sheets]


def main() -> int:
    sheet_names = generate_xlsx(CSV_PATH, XLSX_PATH)
    print(f"Generated {XLSX_PATH.relative_to(ROOT)} with sheets: {', '.join(sheet_names)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
