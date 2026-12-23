/**
 * Dependency-free binary document generators for MENTORA exports:
 *  - buildExcelXlsx(): Standards-compliant OpenXML (.xlsx) workbook supporting UTF-8 INR (₹) & numeric cells
 *  - buildTablePdf(): Multi-page landscape PDF 1.4 tabular report with exact xref offsets
 */

const textEncoder = new TextEncoder();

// Lazy CRC-32 lookup table for ZIP Store (.xlsx)
let crcTable: Uint32Array | null = null;
function getCrcTable(): Uint32Array {
  if (crcTable) return crcTable;
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  crcTable = table;
  return table;
}

function crc32(bytes: Uint8Array): number {
  const table = getCrcTable();
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function escapeXml(value: unknown): string {
  const cleaned = String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ");
  return cleaned
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function excelColName(zeroBasedIndex: number): string {
  let n = zeroBasedIndex + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function createZipStore(entries: Array<{ name: string; content: string }>): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = textEncoder.encode(entry.name);
    const dataBytes = textEncoder.encode(entry.content);
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Compression: 0 (store)
    lv.setUint16(10, 0, true); // Mod time
    lv.setUint16(12, 0x5421, true); // Mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory header signature
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, dataBytes);
    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const result = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of localParts) {
    result.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    result.set(part, pos);
    pos += part.length;
  }
  result.set(eocd, pos);
  return result;
}

export function buildExcelXlsx(opts: {
  sheetName?: string;
  headers: string[];
  rows: Array<Array<unknown>>;
}): Uint8Array {
  const safeSheet = (opts.sheetName || "MentoraReport").replace(/[\\/*?:[\]]/g, "").slice(0, 31) || "Report";
  const colWidths = opts.headers.map((hdr, colIdx) => {
    let maxLen = hdr.length;
    for (let r = 0; r < Math.min(opts.rows.length, 200); r++) {
      const len = String(opts.rows[r]?.[colIdx] ?? "").length;
      if (len > maxLen) maxLen = len;
    }
    return Math.min(42, Math.max(12, maxLen + 3));
  });

  const colsXml = colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("");

  const headerCells = opts.headers
    .map(
      (hdr, cIdx) =>
        `<c r="${excelColName(cIdx)}1" t="inlineStr" s="1"><is><t xml:space="preserve">${escapeXml(hdr)}</t></is></c>`
    )
    .join("");
  const rowXmlParts = [`<row r="1">${headerCells}</row>`];

  opts.rows.forEach((row, rIdx) => {
    const rowNum = rIdx + 2;
    const cells = opts.headers
      .map((_, cIdx) => {
        const val = row[cIdx];
        const cellRef = `${excelColName(cIdx)}${rowNum}`;
        if (typeof val === "number" && Number.isFinite(val)) {
          return `<c r="${cellRef}" t="n"><v>${val}</v></c>`;
        }
        return `<c r="${cellRef}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(val)}</t></is></c>`;
      })
      .join("");
    rowXmlParts.push(`<row r="${rowNum}">${cells}</row>`);
  });

  const lastCol = excelColName(Math.max(0, opts.headers.length - 1));
  const lastRow = opts.rows.length + 1;

  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<dimension ref="A1:${lastCol}${lastRow}"/>` +
    `<cols>${colsXml}</cols>` +
    `<sheetData>${rowXmlParts.join("")}</sheetData>` +
    `</worksheet>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>` +
    `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill></fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>` +
    `</styleSheet>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `</Types>`;

  const relsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets><sheet name="${escapeXml(safeSheet)}" sheetId="1" r:id="rId1"/></sheets>` +
    `</workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  return createZipStore([
    { name: "[Content_Types].xml", content: contentTypesXml },
    { name: "_rels/.rels", content: relsXml },
    { name: "xl/workbook.xml", content: workbookXml },
    { name: "xl/_rels/workbook.xml.rels", content: workbookRelsXml },
    { name: "xl/styles.xml", content: stylesXml },
    { name: "xl/worksheets/sheet1.xml", content: sheetXml },
  ]);
}

function toPdfAscii(value: unknown): string {
  return String(value ?? "")
    .replace(/\u20B9/g, "INR ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "*")
    .replace(/\u2264/g, "<=")
    .replace(/\u2265/g, ">=")
    .replace(/[^\x20-\x7E]/g, " ");
}

function escapePdfText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function fitCellText(raw: string, colWidthPt: number, fontSizePt: number): string {
  const approxMaxChars = Math.max(3, Math.floor((colWidthPt - 6) / (fontSizePt * 0.52)));
  if (raw.length <= approxMaxChars) return raw;
  return `${raw.slice(0, Math.max(1, approxMaxChars - 2))}..`;
}

export function buildTablePdf(opts: {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: Array<Array<unknown>>;
}): Uint8Array {
  const pageWidth = 792; // Landscape US Letter
  const pageHeight = 612;
  const margin = 28;
  const usableWidth = pageWidth - margin * 2;
  const rowHeight = 18;
  const headerHeight = 20;
  const topStartY = pageHeight - 86;
  const bottomLimitY = 44;
  const rowsPerPage = Math.max(1, Math.floor((topStartY - headerHeight - bottomLimitY) / rowHeight));

  const rawWeights = opts.headers.map((hdr, cIdx) => {
    let w = Math.max(hdr.length, 5);
    for (let r = 0; r < Math.min(opts.rows.length, 60); r++) {
      const len = toPdfAscii(opts.rows[r]?.[cIdx] ?? "").length;
      if (len > w) w = len;
    }
    return Math.min(30, w);
  });
  const totalWeight = rawWeights.reduce((s, w) => s + w, 0) || 1;
  const colWidths = rawWeights.map((w) => (w / totalWeight) * usableWidth);

  const chunks: Array<Array<Array<unknown>>> = [];
  if (opts.rows.length === 0) {
    chunks.push([]);
  } else {
    for (let i = 0; i < opts.rows.length; i += rowsPerPage) {
      chunks.push(opts.rows.slice(i, i + rowsPerPage));
    }
  }

  const totalPages = chunks.length;
  const titleAscii = escapePdfText(toPdfAscii(opts.title));
  const subtitleAscii = escapePdfText(
    toPdfAscii(opts.subtitle || `Generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`)
  );

  const pageStreams = chunks.map((pageRows, pageIndex) => {
    const ops: string[] = [];

    // Header band
    ops.push("0.118 0.227 0.541 rg");
    ops.push(`${margin} ${pageHeight - 54} ${usableWidth} 32 re f`);
    ops.push("BT /F2 13 Tf 1 1 1 rg");
    ops.push(`1 0 0 1 ${margin + 10} ${pageHeight - 40} Tm (${titleAscii}) Tj ET`);
    ops.push("BT /F1 8.5 Tf 0.35 0.42 0.52 rg");
    ops.push(`1 0 0 1 ${margin} ${pageHeight - 69} Tm (${subtitleAscii}) Tj ET`);

    // Table column header bar
    const headerBottomY = topStartY - headerHeight;
    ops.push("0.92 0.95 1 rg");
    ops.push(`${margin} ${headerBottomY} ${usableWidth} ${headerHeight} re f`);
    ops.push("0.75 0.83 0.95 RG 0.6 w");
    ops.push(`${margin} ${headerBottomY} m ${margin + usableWidth} ${headerBottomY} l S`);

    let curX = margin;
    opts.headers.forEach((hdr, cIdx) => {
      const colW = colWidths[cIdx];
      const txt = escapePdfText(fitCellText(toPdfAscii(hdr), colW, 8));
      ops.push("BT /F2 8 Tf 0.08 0.14 0.32 rg");
      ops.push(`1 0 0 1 ${(curX + 3).toFixed(1)} ${(headerBottomY + 6).toFixed(1)} Tm (${txt}) Tj ET`);
      curX += colW;
    });

    if (pageRows.length === 0) {
      ops.push("BT /F1 10 Tf 0.4 0.45 0.55 rg");
      ops.push(`1 0 0 1 ${margin + 6} ${(headerBottomY - 24).toFixed(1)} Tm (No records found for this report.) Tj ET`);
    } else {
      pageRows.forEach((row, rIdx) => {
        const rowBottomY = headerBottomY - (rIdx + 1) * rowHeight;
        if (rIdx % 2 === 1) {
          ops.push("0.97 0.98 1 rg");
          ops.push(`${margin} ${rowBottomY.toFixed(1)} ${usableWidth} ${rowHeight} re f`);
        }
        ops.push("0.90 0.93 0.97 RG 0.3 w");
        ops.push(`${margin} ${rowBottomY.toFixed(1)} m ${margin + usableWidth} ${rowBottomY.toFixed(1)} l S`);

        let cellX = margin;
        opts.headers.forEach((_, cIdx) => {
          const colW = colWidths[cIdx];
          const txt = escapePdfText(fitCellText(toPdfAscii(row[cIdx] ?? ""), colW, 7.5));
          ops.push("BT /F1 7.5 Tf 0.12 0.16 0.24 rg");
          ops.push(`1 0 0 1 ${(cellX + 3).toFixed(1)} ${(rowBottomY + 5).toFixed(1)} Tm (${txt}) Tj ET`);
          cellX += colW;
        });
      });
    }

    // Footer
    const footerText = escapePdfText(`MENTORA Official Export  |  Page ${pageIndex + 1} of ${totalPages}`);
    ops.push("BT /F1 8 Tf 0.45 0.50 0.60 rg");
    ops.push(`1 0 0 1 ${margin} 22 Tm (${footerText}) Tj ET`);

    return ops.join("\n");
  });

  // Objects: 1=Catalog, 2=Pages, 3=Helvetica, 4=Helvetica-Bold, 5..=Page+Stream pairs
  const objects: string[] = [];
  const pageObjNumbers: number[] = [];

  pageStreams.forEach((streamContent, idx) => {
    const pageObjNum = 5 + idx * 2;
    const contentObjNum = pageObjNum + 1;
    pageObjNumbers.push(pageObjNum);

    const streamByteLen = textEncoder.encode(streamContent).length;
    objects[pageObjNum] =
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`;
    objects[contentObjNum] =
      `${contentObjNum} 0 obj\n<< /Length ${streamByteLen} >>\nstream\n${streamContent}\nendstream\nendobj\n`;
  });

  objects[1] = "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n";
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjNumbers.map((n) => `${n} 0 R`).join(" ")}] /Count ${totalPages} >>\nendobj\n`;
  objects[3] = "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n";
  objects[4] = "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n";

  const chunksOut: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteCursor = 0;

  const pushStr = (s: string) => {
    const bytes = textEncoder.encode(s);
    chunksOut.push(bytes);
    byteCursor += bytes.length;
  };

  pushStr("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n");
  for (let i = 1; i < objects.length; i++) {
    offsets[i] = byteCursor;
    pushStr(objects[i]);
  }

  const xrefOffset = byteCursor;
  pushStr(`xref\n0 ${objects.length}\n0000000000 65535 f \n`);
  for (let i = 1; i < objects.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const finalBytes = new Uint8Array(byteCursor);
  let cursor = 0;
  for (const part of chunksOut) {
    finalBytes.set(part, cursor);
    cursor += part.length;
  }
  return finalBytes;
}
