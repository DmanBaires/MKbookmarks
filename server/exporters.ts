import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import PDFDocument from 'pdfkit';
import type { BookmarkRow } from './db.ts';

function csvEscape(val: string): string {
  const s = (val ?? '').replace(/"/g, '""');
  return `"${s}"`;
}

export function buildCsvBuffer(bookmarks: BookmarkRow[]): Buffer {
  const headers = ['Folder Category', 'Bookmark Name', 'URL', 'Tags', 'Description', 'Updated At'];
  const lines = [headers.map(csvEscape).join(',')];
  for (const b of bookmarks) {
    lines.push(
      [
        b.folder_path,
        b.title,
        b.url,
        b.tags.join(', '),
        b.description,
        b.updated_at,
      ]
        .map(csvEscape)
        .join(','),
    );
  }
  return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8');
}

function xmlEscape(str: string): string {
  return (str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function buildOdsBuffer(bookmarks: BookmarkRow[]): Promise<Buffer> {
  const zip = new JSZip();

  zip.file('mimetype', 'application/vnd.oasis.opendocument.spreadsheet', {
    compression: 'STORE',
  });

  zip.file(
    'META-INF/manifest.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
  <manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`,
  );

  zip.file(
    'styles.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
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
</office:document-styles>`,
  );

  const headers = ['Folder Category', 'Bookmark Name', 'URL', 'Tags', 'Description', 'Updated At'];
  const headerXml = `<table:table-row>${headers
    .map(
      (h) =>
        `<table:table-cell table:style-name="HeaderCell" office:value-type="string"><text:p>${xmlEscape(h)}</text:p></table:table-cell>`,
    )
    .join('')}</table:table-row>`;

  const bodyXml = bookmarks
    .map((b) => {
      const vals = [
        b.folder_path,
        b.title,
        b.url,
        b.tags.join(', '),
        b.description,
        b.updated_at,
      ];
      const cells = vals
        .map(
          (v) =>
            `<table:table-cell table:style-name="BodyCell" office:value-type="string"><text:p>${xmlEscape(v)}</text:p></table:table-cell>`,
        )
        .join('');
      return `<table:table-row>${cells}</table:table-row>`;
    })
    .join('');

  zip.file(
    'content.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">
  <office:automatic-styles>
    <style:style style:name="colMed" style:family="table-column">
      <style:table-column-properties style:column-width="4.5cm"/>
    </style:style>
    <style:style style:name="colWide" style:family="table-column">
      <style:table-column-properties style:column-width="7.0cm"/>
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
        ${headerXml}
        ${bodyXml}
      </table:table>
    </office:spreadsheet>
  </office:body>
</office:document-content>`,
  );

  return zip.generateAsync({ type: 'nodebuffer' });
}

function resolveImageBuffer(thumbnailUrl: string): Buffer | null {
  if (!thumbnailUrl) return null;
  if (thumbnailUrl.startsWith('data:image/')) {
    const commaIdx = thumbnailUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const meta = thumbnailUrl.slice(0, commaIdx).toLowerCase();
    if (meta.includes('svg')) return null;
    try {
      return Buffer.from(thumbnailUrl.slice(commaIdx + 1), 'base64');
    } catch {
      return null;
    }
  }
  if (thumbnailUrl.startsWith('/src/assets/')) {
    const cleanRel = thumbnailUrl.replace(/^\/+/, '');
    const candidates = [
      path.resolve(process.cwd(), cleanRel),
      path.resolve(process.cwd(), 'dist', cleanRel),
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        try {
          return fs.readFileSync(p);
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export function buildPdfBuffer(bookmarks: BookmarkRow[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, autoFirstPage: false });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    if (bookmarks.length === 0) {
      doc.addPage();
      doc.font('Helvetica-Bold').fontSize(16).fillColor('#0F172A').text('No bookmarks to export.');
      doc.end();
      return;
    }

    const total = bookmarks.length;
    bookmarks.forEach((b, index) => {
      doc.addPage();
      const pageW = doc.page.width - 96;
      let y = 48;

      // Folder Category Banner at the beginning of each page
      doc.save();
      doc.rect(48, y, pageW, 34).fillAndStroke('#F1F5F9', '#CBD5E1');
      doc
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .fillColor('#1E293B')
        .text(`Folder Category: ${b.folder_path || 'Uncategorized'}`, 60, y + 10, {
          width: pageW - 24,
        });
      doc.restore();
      y += 50;

      // Bookmark Name
      doc
        .font('Helvetica-Bold')
        .fontSize(20)
        .fillColor('#0F172A')
        .text(b.title || 'Untitled Bookmark', 48, y, { width: pageW });
      y = doc.y + 10;

      // Clickable URL
      const safeUrl = /^https?:\/\//i.test(b.url) ? b.url : `https://${b.url}`;
      doc
        .font('Courier')
        .fontSize(10)
        .fillColor('#0369A1')
        .text(b.url, 48, y, { width: pageW, link: safeUrl, underline: true });
      y = doc.y + 12;

      // Hierarchical Tags
      const tagText = b.tags.length ? b.tags.map((t) => `#${t}`).join('   ·   ') : 'None';
      doc
        .font('Helvetica')
        .fontSize(9.5)
        .fillColor('#475569')
        .text(`Tags: ${tagText}`, 48, y, { width: pageW });
      y = doc.y + 18;

      // Thumbnail Frame (Panel 3 equivalent)
      const boxH = 220;
      doc.save();
      doc.rect(48, y, pageW, boxH).fillAndStroke('#F8FAFC', '#CBD5E1');
      doc.restore();

      const imgBuf = resolveImageBuffer(b.thumbnail_url);
      let imgDrawn = false;
      if (imgBuf) {
        try {
          doc.image(imgBuf, 54, y + 6, {
            fit: [pageW - 12, boxH - 12],
            align: 'center',
            valign: 'center',
          });
          imgDrawn = true;
        } catch {
          imgDrawn = false;
        }
      }
      if (!imgDrawn) {
        doc
          .font('Helvetica')
          .fontSize(10)
          .fillColor('#64748B')
          .text('No image thumbnail attached', 48, y + boxH / 2 - 6, {
            width: pageW,
            align: 'center',
          });
      }
      y += boxH + 22;

      // Description & Notes
      const footerY = doc.page.height - 62;
      doc
        .font('Helvetica-Bold')
        .fontSize(11)
        .fillColor('#0F172A')
        .text('Description & Notes', 48, y, { width: pageW });
      y = doc.y + 6;
      const maxDescH = Math.max(24, footerY - y - 10);
      doc
        .font('Helvetica')
        .fontSize(10.5)
        .fillColor('#334155')
        .text(b.description?.trim() || 'No description recorded.', 48, y, {
          width: pageW,
          height: maxDescH,
          ellipsis: true,
          lineGap: 3,
        });

      // Footer
      doc
        .moveTo(48, footerY)
        .lineTo(48 + pageW, footerY)
        .strokeColor('#E2E8F0')
        .stroke();
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor('#64748B')
        .text(
          `MarkTree Bookmark Export  ·  Updated ${b.updated_at}  ·  Page ${index + 1} of ${total}`,
          48,
          footerY + 8,
          { width: pageW },
        );
    });

    doc.end();
  });
}
