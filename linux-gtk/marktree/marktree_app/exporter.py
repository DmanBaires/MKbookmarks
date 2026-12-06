import csv
import html
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List

import gi

gi.require_version("Gdk", "3.0")
gi.require_version("GdkPixbuf", "2.0")
gi.require_version("Pango", "1.0")
gi.require_version("PangoCairo", "1.0")
import cairo  # noqa: E402
from gi.repository import Gdk, GdkPixbuf, Pango, PangoCairo  # noqa: E402


def export_csv(bookmarks: List[Dict[str, Any]], output_path: str) -> None:
    with open(output_path, "w", newline="", encoding="utf-8-sig") as f:
        writer = csv.writer(f)
        writer.writerow(
            ["Folder Category", "Bookmark Name", "URL", "Tags", "Description", "Updated At"]
        )
        for b in bookmarks:
            writer.writerow(
                [
                    b.get("folder_path", ""),
                    b.get("title", ""),
                    b.get("url", ""),
                    ", ".join(b.get("tags", [])),
                    b.get("description", ""),
                    b.get("updated_at", ""),
                ]
            )


def _xml_esc(value: str) -> str:
    return html.escape(value or "", quote=True)


def export_ods(bookmarks: List[Dict[str, Any]], output_path: str) -> None:
    """Export bookmarks as a valid OpenDocument Spreadsheet (.ods) compatible with LibreOffice Calc."""
    manifest_xml = """<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
  <manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
</manifest:manifest>"""

    styles_xml = """<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">
  <office:styles>
    <style:style style:name="HeaderCell" style:family="table-cell">
      <style:table-cell-properties fo:background-color="#1E293B" fo:padding="2mm"/>
      <style:text-properties fo:color="#FFFFFF" fo:font-weight="bold" fo:font-size="10pt"/>
    </style:style>
    <style:style style:name="BodyCell" style:family="table-cell">
      <style:table-cell-properties fo:padding="1.8mm" fo:wrap-option="wrap"/>
      <style:text-properties fo:color="#0F172A" fo:font-size="10pt"/>
    </style:style>
  </office:styles>
</office:document-styles>"""

    headers = ["Folder Category", "Bookmark Name", "URL", "Tags", "Description", "Updated At"]
    rows_xml = []
    header_cells = "".join(
        f'<table:table-cell table:style-name="HeaderCell" office:value-type="string"><text:p>{_xml_esc(h)}</text:p></table:table-cell>'
        for h in headers
    )
    rows_xml.append(f"<table:table-row>{header_cells}</table:table-row>")

    for b in bookmarks:
        vals = [
            b.get("folder_path", ""),
            b.get("title", ""),
            b.get("url", ""),
            ", ".join(b.get("tags", [])),
            b.get("description", ""),
            b.get("updated_at", ""),
        ]
        cells = "".join(
            f'<table:table-cell table:style-name="BodyCell" office:value-type="string"><text:p>{_xml_esc(v)}</text:p></table:table-cell>'
            for v in vals
        )
        rows_xml.append(f"<table:table-row>{cells}</table:table-row>")

    content_xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">
  <office:automatic-styles>
    <style:style style:name="colWide" style:family="table-column">
      <style:table-column-properties style:column-width="6.5cm"/>
    </style:style>
    <style:style style:name="colMed" style:family="table-column">
      <style:table-column-properties style:column-width="4.5cm"/>
    </style:style>
  </office:automatic-styles>
  <office:body>
    <office:spreadsheet>
      <table:table table:name="Bookmarks">
        <table:table-column table:style-name="colMed"/>
        <table:table-column table:style-name="colMed"/>
        <table:table-column table:style-name="colWide"/>
        <table:table-column table:style-name="colMed"/>
        <table:table-column table:style-name="colWide"/>
        <table:table-column table:style-name="colMed"/>
        {''.join(rows_xml)}
      </table:table>
    </office:spreadsheet>
  </office:body>
</office:document-content>"""

    with zipfile.ZipFile(output_path, "w") as zf:
        zf.writestr(
            "mimetype",
            "application/vnd.oasis.opendocument.spreadsheet",
            compress_type=zipfile.ZIP_STORED,
        )
        zf.writestr("META-INF/manifest.xml", manifest_xml, compress_type=zipfile.ZIP_DEFLATED)
        zf.writestr("styles.xml", styles_xml, compress_type=zipfile.ZIP_DEFLATED)
        zf.writestr("content.xml", content_xml, compress_type=zipfile.ZIP_DEFLATED)


def _draw_pango_text(
    cr: cairo.Context,
    text: str,
    x: float,
    y: float,
    max_width: float,
    font_desc_str: str,
    rgb: tuple[float, float, float],
    max_height: float | None = None,
) -> float:
    layout = PangoCairo.create_layout(cr)
    layout.set_width(int(max_width * Pango.SCALE))
    layout.set_wrap(Pango.WrapMode.WORD_CHAR)
    if max_height is not None:
        layout.set_height(int(max_height * Pango.SCALE))
        layout.set_ellipsize(Pango.EllipsizeMode.END)
    layout.set_font_description(Pango.FontDescription(font_desc_str))
    layout.set_text(text or "", -1)
    cr.save()
    cr.set_source_rgb(*rgb)
    cr.move_to(x, y)
    PangoCairo.show_layout(cr, layout)
    cr.restore()
    _, height = layout.get_pixel_size()
    return float(height)


def export_pdf(bookmarks: List[Dict[str, Any]], output_path: str) -> None:
    """Export bookmarks to PDF with ONE individual page per bookmark, including Folder Category header and Thumbnail."""
    width, height = 595.28, 841.89  # A4 in points
    margin = 48.0
    content_w = width - 2 * margin
    surface = cairo.PDFSurface(output_path, width, height)
    cr = cairo.Context(surface)

    total = len(bookmarks)
    if total == 0:
        _draw_pango_text(cr, "No bookmarks to export.", margin, margin, content_w, "Sans Bold 14", (0.1, 0.1, 0.1))
        surface.finish()
        return

    for idx, b in enumerate(bookmarks, start=1):
        y = margin
        # Folder Category Header Banner at top of page
        cr.set_source_rgb(0.95, 0.96, 0.98)
        cr.rectangle(margin, y, content_w, 34)
        cr.fill()
        cr.set_source_rgb(0.84, 0.87, 0.91)
        cr.set_line_width(1.0)
        cr.rectangle(margin, y, content_w, 34)
        cr.stroke()

        _draw_pango_text(
            cr,
            f"Folder Category: {b.get('folder_path', 'Uncategorized')}",
            margin + 12,
            y + 9,
            content_w - 24,
            "Sans Bold 10.5",
            (0.12, 0.16, 0.23),
        )
        y += 50

        # Bookmark Name
        h_title = _draw_pango_text(
            cr,
            b.get("title", "Untitled Bookmark"),
            margin,
            y,
            content_w,
            "Sans Bold 19",
            (0.06, 0.09, 0.16),
        )
        y += h_title + 10

        # URL
        h_url = _draw_pango_text(
            cr,
            b.get("url", ""),
            margin,
            y,
            content_w,
            "Monospace 10",
            (0.11, 0.39, 0.78),
        )
        y += h_url + 14

        # Tags
        tags = ", ".join(b.get("tags", [])) or "None"
        h_tags = _draw_pango_text(
            cr,
            f"Tags: {tags}",
            margin,
            y,
            content_w,
            "Sans 9.5",
            (0.35, 0.41, 0.49),
        )
        y += h_tags + 18

        # Thumbnail Frame (4:3 preview)
        thumb_w = content_w
        thumb_h = 240.0
        cr.set_source_rgb(0.97, 0.98, 0.99)
        cr.rectangle(margin, y, thumb_w, thumb_h)
        cr.fill()
        cr.set_source_rgb(0.84, 0.87, 0.91)
        cr.rectangle(margin, y, thumb_w, thumb_h)
        cr.stroke()

        thumb_path = b.get("thumbnail_path", "")
        drew_image = False
        if thumb_path and Path(thumb_path).is_file():
            try:
                pixbuf = GdkPixbuf.Pixbuf.new_from_file(thumb_path)
                pw, ph = pixbuf.get_width(), pixbuf.get_height()
                if pw > 0 and ph > 0:
                    scale = min((thumb_w - 8) / pw, (thumb_h - 8) / ph)
                    dw, dh = int(pw * scale), int(ph * scale)
                    scaled = pixbuf.scale_simple(max(1, dw), max(1, dh), GdkPixbuf.InterpType.BILINEAR)
                    ix = margin + (thumb_w - dw) / 2.0
                    iy = y + (thumb_h - dh) / 2.0
                    cr.save()
                    Gdk.cairo_set_source_pixbuf(cr, scaled, ix, iy)
                    cr.paint()
                    cr.restore()
                    drew_image = True
            except Exception:
                drew_image = False

        if not drew_image:
            _draw_pango_text(
                cr,
                "No custom thumbnail attached",
                margin + 20,
                y + thumb_h / 2 - 8,
                thumb_w - 40,
                "Sans 10.5",
                (0.45, 0.51, 0.59),
            )
        y += thumb_h + 22

        # Description Section
        _draw_pango_text(
            cr,
            "Description & Notes",
            margin,
            y,
            content_w,
            "Sans Bold 11",
            (0.12, 0.16, 0.23),
        )
        y += 20
        desc = b.get("description", "").strip() or "No description recorded."
        avail_desc_h = max(30.0, (height - margin - 30.0) - y)
        _draw_pango_text(
            cr,
            desc,
            margin,
            y,
            content_w,
            "Sans 10.5",
            (0.20, 0.25, 0.33),
            max_height=avail_desc_h,
        )

        # Page Footer
        cr.set_source_rgb(0.84, 0.87, 0.91)
        cr.move_to(margin, height - margin - 18)
        cr.line_to(width - margin, height - margin - 18)
        cr.stroke()
        _draw_pango_text(
            cr,
            f"MarkTree Export · {datetime.now().strftime('%Y-%m-%d')} · Page {idx} of {total}",
            margin,
            height - margin - 10,
            content_w,
            "Sans 8.5",
            (0.45, 0.51, 0.59),
        )
        cr.show_page()

    surface.finish()
