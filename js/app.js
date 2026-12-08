/*__EXCEL_BUNDLE__*/
(function (global) {
  'use strict';

  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8');

  // ---------- CRC32 Table ----------
  const CRC_TABLE = (function () {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function xmlEsc(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function colIndexToLetters(idx) {
    let n = idx + 1;
    let s = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function colLettersToIndex(letters) {
    let idx = 0;
    const up = String(letters || '').toUpperCase();
    for (let i = 0; i < up.length; i++) {
      idx = idx * 26 + (up.charCodeAt(i) - 64);
    }
    return idx - 1;
  }

  function sanitizeSheetName(name, usedNames) {
    let base = String(name || 'Sheet')
      .replace(/[\\/*?:[\]]/g, ' ')
      .trim()
      .slice(0, 31) || 'Sheet';
    let candidate = base;
    let suffix = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      const tag = ' (' + suffix + ')';
      candidate = base.slice(0, 31 - tag.length) + tag;
      suffix++;
    }
    usedNames.add(candidate.toLowerCase());
    return candidate;
  }

  // ---------- ZIP Writer (Method 0 STORE â€” Zero External Deps) ----------
  function buildZipBytes(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    entries.forEach((entry) => {
      const nameBytes = encoder.encode(entry.name);
      const dataBytes = typeof entry.data === 'string' ? encoder.encode(entry.data) : entry.data;
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);       // version needed
      lv.setUint16(6, 0x0800, true);   // UTF-8 filename flag
      lv.setUint16(8, 0, true);        // compression 0 = STORE
      lv.setUint16(10, 0, true);       // mod time
      lv.setUint16(12, 0x5421, true);  // mod date
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      localHeader.set(nameBytes, 30);

      localParts.push(localHeader, dataBytes);

      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true);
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

      centralParts.push(centralHeader);
      offset += localHeader.length + size;
    });

    let centralSize = 0;
    centralParts.forEach((p) => { centralSize += p.length; });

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
    const out = new Uint8Array(totalLen);
    let pos = 0;
    localParts.forEach((p) => { out.set(p, pos); pos += p.length; });
    centralParts.forEach((p) => { out.set(p, pos); pos += p.length; });
    out.set(eocd, pos);
    return out;
  }

  // ---------- OpenXML Styles & Worksheet Builder ----------
  const STYLES_XML =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="1">' +
    '<numFmt numFmtId="164" formatCode="#,##0.00"/>' +
    '</numFmts>' +
    '<fonts count="4">' +
    '<font><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="13"/><color rgb="FF064E3B"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FF064E3B"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="4">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF059669"/><bgColor indexed="64"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFECFDF5"/><bgColor indexed="64"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="3">' +
    '<border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border>' +
    '<left style="thin"><color rgb="FFCBD5E1"/></left>' +
    '<right style="thin"><color rgb="FFCBD5E1"/></right>' +
    '<top style="thin"><color rgb="FFCBD5E1"/></top>' +
    '<bottom style="thin"><color rgb="FFCBD5E1"/></bottom>' +
    '</border>' +
    '<border>' +
    '<left style="thin"><color rgb="FF059669"/></left>' +
    '<right style="thin"><color rgb="FF059669"/></right>' +
    '<top style="thin"><color rgb="FF059669"/></top>' +
    '<bottom style="double"><color rgb="FF064E3B"/></bottom>' +
    '</border>' +
    '</borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="9">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="3" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    '<xf numFmtId="164" fontId="3" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    '</cellXfs>' +
    '</styleSheet>';

  function renderCellXml(ref, cell) {
    if (cell === null || cell === undefined) {
      return '<c r="' + ref + '" s="4"/>';
    }
    if (typeof cell === 'object' && cell !== null && 'formula' in cell) {
      const style = cell.style !== undefined ? cell.style : 7;
      const valTag = cell.value !== undefined && cell.value !== '' ? '<v>' + Number(cell.value) + '</v>' : '';
      return '<c r="' + ref + '" s="' + style + '"><f>' + xmlEsc(cell.formula) + '</f>' + valTag + '</c>';
    }
    if (typeof cell === 'object' && cell !== null && 'v' in cell) {
      const style = cell.style !== undefined ? cell.style : (cell.type === 'n' ? 5 : 4);
      if (cell.type === 'n') {
        const num = Number(cell.v);
        if (!Number.isFinite(num)) {
          return '<c r="' + ref + '" t="inlineStr" s="' + style + '"><is><t>' + xmlEsc(String(cell.v || '')) + '</t></is></c>';
        }
        return '<c r="' + ref + '" t="n" s="' + style + '"><v>' + num + '</v></c>';
      }
      return '<c r="' + ref + '" t="inlineStr" s="' + style + '"><is><t>' + xmlEsc(String(cell.v || '')) + '</t></is></c>';
    }
    if (typeof cell === 'number' && Number.isFinite(cell)) {
      return '<c r="' + ref + '" t="n" s="5"><v>' + cell + '</v></c>';
    }
    return '<c r="' + ref + '" t="inlineStr" s="4"><is><t>' + xmlEsc(String(cell)) + '</t></is></c>';
  }

  function buildWorksheetXml(sheet) {
    const cols = (sheet.columns || []).map((c) => (typeof c === 'string' ? { key: c, label: c } : c));
    const rows = (sheet.rows || []).map((r) => {
      if (Array.isArray(r)) return r;
      if (r && typeof r === 'object') return cols.map((c, i) => (c && c.key in r) ? r[c.key] : (r[i] !== undefined ? r[i] : ''));
      return [];
    });
    const widths = cols.map((c) => Math.max(12, String((c && c.label) || c || '').length + 6));

    const allRowsXml = [];
    let rowIdx = 1;

    // Optional Title & Metadata lines above the table
    if (Array.isArray(sheet.titleLines) && sheet.titleLines.length) {
      sheet.titleLines.forEach((line, idx) => {
        const style = idx === 0 ? 1 : 2;
        if (Array.isArray(line)) {
          const cells = line
            .map((val, cIdx) => {
              if (val === '' || val === null || val === undefined) return '';
              widths[cIdx] = Math.min(54, Math.max(widths[cIdx] || 12, String(val).length + 3));
              return renderCellXml(colIndexToLetters(cIdx) + rowIdx, { v: String(val), style });
            })
            .filter(Boolean)
            .join('');
          allRowsXml.push('<row r="' + rowIdx + '">' + cells + '</row>');
        } else {
          allRowsXml.push(
            '<row r="' + rowIdx + '">' +
            renderCellXml('A' + rowIdx, { v: String(line), style }) +
            '</row>'
          );
        }
        rowIdx++;
      });
      rowIdx++; // blank spacer row before table header
    }

    const headerRowNum = rowIdx;
    if (cols.length) {
      const hCells = cols
        .map((c, cIdx) => {
          const label = typeof c === 'object' ? c.label : String(c);
          return renderCellXml(colIndexToLetters(cIdx) + rowIdx, { v: label, style: 3 });
        })
        .join('');
      allRowsXml.push('<row r="' + rowIdx + '" ht="24" customHeight="1">' + hCells + '</row>');
      rowIdx++;
    }

    const dataStartRow = rowIdx;
    rows.forEach((r) => {
      const cells = [];
      for (let cIdx = 0; cIdx < Math.max(cols.length, r.length); cIdx++) {
        const val = r[cIdx];
        const colDef = cols[cIdx] || {};
        const colType = typeof colDef === 'object' ? colDef.type : null;
        let cellObj;
        if (val && typeof val === 'object' && ('v' in val || 'formula' in val)) {
          cellObj = val;
        } else if (colType === 'money' || colType === 'number' || colType === 'qty') {
          const cleaned = String(val === null || val === undefined ? '' : val).replace(/[â‚±,\s]/g, '');
          const num = cleaned !== '' ? Number(cleaned) : NaN;
          if (Number.isFinite(num)) {
            cellObj = { type: 'n', v: num, style: colType === 'money' ? 5 : 8 };
          } else {
            cellObj = { v: String(val || ''), style: 4 };
          }
        } else {
          cellObj = { v: val === null || val === undefined ? '' : String(val), style: 4 };
        }
        const textLen = cellObj && cellObj.v !== undefined ? String(cellObj.v).length : 10;
        widths[cIdx] = Math.min(54, Math.max(widths[cIdx] || 12, textLen + 3));
        cells.push(renderCellXml(colIndexToLetters(cIdx) + rowIdx, cellObj));
      }
      allRowsXml.push('<row r="' + rowIdx + '">' + cells.join('') + '</row>');
      rowIdx++;
    });
    const dataEndRow = rowIdx - 1;

    // Optional Total Row with live Excel SUM() formulas
    if (sheet.totalRow && cols.length && dataEndRow >= dataStartRow) {
      const tCells = cols
        .map((colDef, cIdx) => {
          const ref = colIndexToLetters(cIdx) + rowIdx;
          if (cIdx === (sheet.totalLabelCol !== undefined ? sheet.totalLabelCol : 0)) {
            return renderCellXml(ref, { v: sheet.totalLabel || 'Grand Total', style: 6 });
          }
          const isSum = Array.isArray(sheet.sumCols) && sheet.sumCols.indexOf(cIdx) !== -1;
          if (isSum) {
            const colLetter = colIndexToLetters(cIdx);
            const sumVal = rows.reduce((acc, r) => {
              const raw = r[cIdx];
              const v = raw && typeof raw === 'object' && 'v' in raw ? raw.v : raw;
              const num = Number(String(v === null || v === undefined ? '' : v).replace(/[â‚±,\s]/g, ''));
              return Number.isFinite(num) ? acc + num : acc;
            }, 0);
            return renderCellXml(ref, {
              formula: 'SUM(' + colLetter + dataStartRow + ':' + colLetter + dataEndRow + ')',
              value: sumVal,
              style: 7,
            });
          }
          return renderCellXml(ref, { v: '', style: 6 });
        })
        .join('');
      allRowsXml.push('<row r="' + rowIdx + '" ht="22" customHeight="1">' + tCells + '</row>');
    }

    const colsXml = widths.length
      ? '<cols>' +
        widths
          .map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + Math.max(10, Math.min(52, w)) + '" customWidth="1"/>')
          .join('') +
        '</cols>'
      : '';

    // Freeze header row when there are columns
    const sheetViews = cols.length
      ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="' + headerRowNum + '" topLeftCell="A' + (headerRowNum + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
      : '';

    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      sheetViews +
      colsXml +
      '<sheetData>' +
      allRowsXml.join('') +
      '</sheetData>' +
      '</worksheet>'
    );
  }

  function buildXlsxBytes(sheets) {
    const usedNames = new Set();
    const cleanSheets = (Array.isArray(sheets) && sheets.length ? sheets : [{ name: 'Sheet1', columns: [], rows: [] }])
      .map((s) => Object.assign({}, s, { safeName: sanitizeSheetName(s.name, usedNames) }));

    const contentTypesXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      cleanSheets
        .map((_, idx) => '<Override PartName="/xl/worksheets/sheet' + (idx + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>')
        .join('') +
      '</Types>';

    const rootRelsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>';

    const workbookXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets>' +
      cleanSheets
        .map((s, idx) => '<sheet name="' + xmlEsc(s.safeName) + '" sheetId="' + (idx + 1) + '" r:id="rId' + (idx + 1) + '"/>')
        .join('') +
      '</sheets>' +
      '</workbook>';

    const workbookRelsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      cleanSheets
        .map((_, idx) => '<Relationship Id="rId' + (idx + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (idx + 1) + '.xml"/>')
        .join('') +
      '<Relationship Id="rId' + (cleanSheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>';

    const entries = [
      { name: '[Content_Types].xml', data: contentTypesXml },
      { name: '_rels/.rels', data: rootRelsXml },
      { name: 'xl/workbook.xml', data: workbookXml },
      { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
      { name: 'xl/styles.xml', data: STYLES_XML },
    ];

    cleanSheets.forEach((s, idx) => {
      entries.push({
        name: 'xl/worksheets/sheet' + (idx + 1) + '.xml',
        data: buildWorksheetXml(s),
      });
    });

    return buildZipBytes(entries);
  }

  function buildXlsxBlob(sheets) {
    const bytes = buildXlsxBytes(sheets);
    return new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
  }

  // ---------- ZIP Reader & .xlsx Parser (supports STORE=0 and DEFLATE=8) ----------
  async function inflateRawBytes(compressedBytes) {
    if (typeof DecompressionStream === 'function') {
      const ds = new DecompressionStream('deflate-raw');
      const stream = new Blob([compressedBytes]).stream().pipeThrough(ds);
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    }
    throw new Error('Browser does not support DecompressionStream for compressed .xlsx files.');
  }

  async function unzipEntries(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const dv = new DataView(arrayBuffer);

    // Find End of Central Directory (0x06054b50) scanning backwards
    let eocdOffset = -1;
    const minOffset = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minOffset; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error('Invalid .xlsx file (not a valid ZIP archive).');
    }

    const totalEntries = dv.getUint16(eocdOffset + 10, true);
    let cdOffset = dv.getUint32(eocdOffset + 16, true);
    const files = {};

    for (let i = 0; i < totalEntries; i++) {
      if (dv.getUint32(cdOffset, true) !== 0x02014b50) break;
      const method = dv.getUint16(cdOffset + 10, true);
      const compSize = dv.getUint32(cdOffset + 20, true);
      const nameLen = dv.getUint16(cdOffset + 28, true);
      const extraLen = dv.getUint16(cdOffset + 30, true);
      const commentLen = dv.getUint16(cdOffset + 32, true);
      const localOffset = dv.getUint32(cdOffset + 42, true);
      const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
      cdOffset += 46 + nameLen + extraLen + commentLen;

      if (name.endsWith('/')) continue;
      if (dv.getUint32(localOffset, true) !== 0x04034b50) continue;
      const lhNameLen = dv.getUint16(localOffset + 26, true);
      const lhExtraLen = dv.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + lhNameLen + lhExtraLen;
      const compBytes = bytes.subarray(dataStart, dataStart + compSize);

      let rawBytes;
      if (method === 0) {
        rawBytes = compBytes;
      } else if (method === 8) {
        rawBytes = await inflateRawBytes(compBytes);
      } else {
        continue;
      }
      files[name] = rawBytes;
    }

    return files;
  }

  function decodeXmlEntities(str) {
    return String(str || '')
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  function parseXmlDom(xmlText) {
    if (typeof DOMParser === 'function') {
      return new DOMParser().parseFromString(xmlText, 'application/xml');
    }
    return null;
  }

  function parseSharedStrings(xmlText) {
    const list = [];
    if (!xmlText) return list;
    const doc = parseXmlDom(xmlText);
    if (doc) {
      const sis = doc.getElementsByTagName('si');
      for (let i = 0; i < sis.length; i++) {
        const ts = sis[i].getElementsByTagName('t');
        let text = '';
        for (let j = 0; j < ts.length; j++) {
          text += ts[j].textContent || '';
        }
        list.push(text);
      }
      return list;
    }
    const siMatches = xmlText.match(/<si\b[^>]*>[\s\S]*?<\/si>/g) || [];
    siMatches.forEach((si) => {
      const tMatches = si.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || [];
      const joined = tMatches.map((t) => decodeXmlEntities(t.replace(/<t\b[^>]*>/, '').replace(/<\/t>$/, ''))).join('');
      list.push(joined);
    });
    return list;
  }

  function parseDateNumFormats(stylesXml) {
    const dateStyleIndices = new Set();
    if (!stylesXml) return dateStyleIndices;
    const customDateFmtIds = new Set(['14', '15', '16', '17', '22']);
    const doc = parseXmlDom(stylesXml);
    if (doc) {
      const numFmts = doc.getElementsByTagName('numFmt');
      for (let i = 0; i < numFmts.length; i++) {
        const id = numFmts[i].getAttribute('numFmtId');
        const code = String(numFmts[i].getAttribute('formatCode') || '').toLowerCase();
        if (/[ymd]/.test(code) && !/\[h\]/.test(code)) {
          customDateFmtIds.add(id);
        }
      }
      const cellXfs = doc.getElementsByTagName('cellXfs')[0];
      if (cellXfs) {
        const xfs = cellXfs.getElementsByTagName('xf');
        for (let i = 0; i < xfs.length; i++) {
          const fmtId = xfs[i].getAttribute('numFmtId');
          if (customDateFmtIds.has(fmtId)) dateStyleIndices.add(String(i));
        }
      }
    }
    return dateStyleIndices;
  }

  function excelSerialToDateString(serial) {
    const n = Number(serial);
    if (!Number.isFinite(n) || n < 1) return String(serial);
    const utcDays = Math.floor(n) - 25569;
    const d = new Date(utcDays * 86400 * 1000);
    if (Number.isNaN(d.getTime())) return String(serial);
    return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + '/' + d.getUTCFullYear();
  }

  function parseSheetRows(xmlText, sharedStrings, dateStyles) {
    const rowsMap = new Map();
    let maxCol = 0;

    function recordCell(ref, type, style, rawVal, inlineText) {
      const m = /^([A-Z]+)(\d+)$/i.exec(ref || '');
      if (!m) return;
      const colIdx = colLettersToIndex(m[1]);
      const rowNum = parseInt(m[2], 10);
      if (colIdx > maxCol) maxCol = colIdx;

      let value = '';
      if (type === 's') {
        const idx = parseInt(rawVal, 10);
        value = sharedStrings[idx] !== undefined ? sharedStrings[idx] : '';
      } else if (type === 'inlineStr') {
        value = inlineText;
      } else if (type === 'str' || type === 'e') {
        value = rawVal;
      } else if (type === 'b') {
        value = rawVal === '1' ? 'TRUE' : 'FALSE';
      } else if (rawVal !== '') {
        if (dateStyles.has(String(style)) && /^\d+(\.\d+)?$/.test(rawVal)) {
          value = excelSerialToDateString(rawVal);
        } else {
          value = rawVal;
        }
      }

      if (!rowsMap.has(rowNum)) rowsMap.set(rowNum, []);
      rowsMap.get(rowNum)[colIdx] = value;
    }

    const doc = parseXmlDom(xmlText);
    if (doc) {
      const cells = doc.getElementsByTagName('c');
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        const ref = c.getAttribute('r');
        const type = c.getAttribute('t') || '';
        const style = c.getAttribute('s') || '';
        const vEl = c.getElementsByTagName('v')[0];
        const rawVal = vEl ? (vEl.textContent || '') : '';
        let inlineText = '';
        if (type === 'inlineStr') {
          const ts = c.getElementsByTagName('t');
          for (let j = 0; j < ts.length; j++) inlineText += ts[j].textContent || '';
        }
        recordCell(ref, type, style, rawVal, inlineText);
      }
    } else {
      const cellMatches = xmlText.match(/<c\b[^>]*>[\s\S]*?<\/c>/g) || [];
      cellMatches.forEach((cXml) => {
        const rMatch = /\br="([A-Z]+\d+)"/.exec(cXml);
        if (!rMatch) return;
        const tMatch = /\bt="([^"]+)"/.exec(cXml);
        const sMatch = /\bs="([^"]+)"/.exec(cXml);
        const vMatch = /<v>([\s\S]*?)<\/v>/.exec(cXml);
        const tTagMatches = cXml.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || [];
        const inlineText = tTagMatches
          .map((t) => decodeXmlEntities(t.replace(/<t\b[^>]*>/, '').replace(/<\/t>$/, '')))
          .join('');
        recordCell(
          rMatch[1],
          tMatch ? tMatch[1] : '',
          sMatch ? sMatch[1] : '',
          vMatch ? decodeXmlEntities(vMatch[1]) : '',
          inlineText
        );
      });
    }

    const sortedRowNums = Array.from(rowsMap.keys()).sort((a, b) => a - b);
    return sortedRowNums.map((rn) => {
      const arr = rowsMap.get(rn);
      const out = [];
      for (let c = 0; c <= maxCol; c++) {
        out.push(arr[c] !== undefined ? String(arr[c]) : '');
      }
      return out;
    });
  }

  async function parseXlsxFile(arrayBuffer) {
    const files = await unzipEntries(arrayBuffer);
    const sharedStrings = files['xl/sharedStrings.xml']
      ? parseSharedStrings(decoder.decode(files['xl/sharedStrings.xml']))
      : [];
    const dateStyles = files['xl/styles.xml']
      ? parseDateNumFormats(decoder.decode(files['xl/styles.xml']))
      : new Set();

    const wbText = files['xl/workbook.xml'] ? decoder.decode(files['xl/workbook.xml']) : '';
    const relsText = files['xl/_rels/workbook.xml.rels'] ? decoder.decode(files['xl/_rels/workbook.xml.rels']) : '';

    const relTargets = {};
    const relMatches = relsText.match(/<Relationship\b[^>]*>/g) || [];
    relMatches.forEach((tag) => {
      const idM = /\bId="([^"]+)"/.exec(tag);
      const targetM = /\bTarget="([^"]+)"/.exec(tag);
      if (idM && targetM) {
        let target = targetM[1].replace(/^\/?/, '');
        if (!target.startsWith('xl/')) target = 'xl/' + target;
        relTargets[idM[1]] = target;
      }
    });

    const sheets = [];
    const sheetTags = wbText.match(/<sheet\b[^>]*>/g) || [];
    sheetTags.forEach((tag, idx) => {
      const nameM = /\bname="([^"]+)"/.exec(tag);
      const ridM = /\br:id="([^"]+)"/.exec(tag);
      const target = (ridM && relTargets[ridM[1]]) || ('xl/worksheets/sheet' + (idx + 1) + '.xml');
      if (files[target]) {
        const rows = parseSheetRows(decoder.decode(files[target]), sharedStrings, dateStyles);
        sheets.push({
          name: nameM ? decodeXmlEntities(nameM[1]) : 'Sheet' + (idx + 1),
          rows,
        });
      }
    });

    if (!sheets.length) {
      Object.keys(files)
        .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
        .sort()
        .forEach((k, idx) => {
          sheets.push({
            name: 'Sheet' + (idx + 1),
            rows: parseSheetRows(decoder.decode(files[k]), sharedStrings, dateStyles),
          });
        });
    }

    return { sheets };
  }

  function parseSpreadsheetXml(xmlText) {
    const doc = parseXmlDom(xmlText);
    if (!doc) return { sheets: [] };
    const wsList = doc.getElementsByTagName('Worksheet');
    const sheets = [];
    for (let w = 0; w < wsList.length; w++) {
      const ws = wsList[w];
      const name = ws.getAttribute('ss:Name') || ws.getAttribute('Name') || ('Sheet' + (w + 1));
      const rowEls = ws.getElementsByTagName('Row');
      const rows = [];
      for (let r = 0; r < rowEls.length; r++) {
        const cells = rowEls[r].getElementsByTagName('Cell');
        const rowArr = [];
        let colPtr = 0;
        for (let c = 0; c < cells.length; c++) {
          const idxAttr = cells[c].getAttribute('ss:Index') || cells[c].getAttribute('Index');
          if (idxAttr) colPtr = parseInt(idxAttr, 10) - 1;
          const dataEl = cells[c].getElementsByTagName('Data')[0];
          rowArr[colPtr] = dataEl ? (dataEl.textContent || '') : '';
          colPtr++;
        }
        rows.push(rowArr.map((v) => (v === undefined ? '' : v)));
      }
      sheets.push({ name, rows });
    }
    return { sheets };
  }

  const api = {
    buildXlsxBytes,
    buildXlsxBlob,
    parseXlsxFile,
    parseSpreadsheetXml,
    excelSerialToDateString,
  };
  globalThis.GamExcel = api;
  if (typeof window !== 'undefined') window.GamExcel = api;
})(typeof window !== 'undefined' ? window : globalThis);


﻿(function (global) {
  'use strict';

  const STORAGE_KEY_STATES = 'gam_forms_states_v1';
  const STORAGE_KEY_DRAFTS = 'gam_forms_drafts_v1';
  const STORAGE_KEY_DEFAULTS = 'gam_forms_defaults_v1';
  const STORAGE_KEY_ACTIVE = 'gam_forms_active_id_v1';
  const STORAGE_KEY_LOCKED = 'gam_forms_locked_v1';
  const STORAGE_KEY_SAMPLE_SEEDED = 'gam_forms_rci_2026_06_seeded_v4';
  const STORAGE_KEY_DB_SEEDED = 'gam_forms_db_rci_seeded_v4';

  const KEPT_FORM_IDS = ['appendix61', 'appendix60', 'appendix32'];
  const DASHBOARD_FORM_IDS = KEPT_FORM_IDS;
  const formsList = (global.GAM_FORMS || []).filter((f) => KEPT_FORM_IDS.indexOf(f.id) !== -1);
  const sampleMap = global.GAM_SAMPLE_DATA || {};
  const sampleRecords = global.GAM_SAMPLE_RECORDS || [];
  const sampleSets = global.GAM_SAMPLE_SETS || {};
  const sampleCursorByForm = {};
  const { autoResizeTextarea, esc, formatNumberInputWithCaret, formatMoneyInput } = global.GamUtils;

  const els = {
    sidebar: document.getElementById('sidebar'),
    formNav: document.getElementById('formNav'),
    availableFormsLabel: document.getElementById('availableFormsLabel'),
    openSidebarBtn: document.getElementById('openSidebarBtn'),
    closeSidebarBtn: document.getElementById('closeSidebarBtn'),
    toolbarAppendix: document.getElementById('toolbarAppendix'),
    toolbarTitle: document.getElementById('toolbarTitle'),
    saveIndicator: document.getElementById('saveIndicator'),
    dbStatusBadge: document.getElementById('dbStatusBadge'),
    pdfLockBadge: document.getElementById('pdfLockBadge'),
    paperSizeSelect: document.getElementById('paperSizeSelect'),
    orientationSelect: document.getElementById('orientationSelect'),
    autoCalcToggle: document.getElementById('autoCalcToggle'),
    loadSampleBtn: document.getElementById('loadSampleBtn'),
    saveRecordBtn: document.getElementById('saveRecordBtn'),
    recordsBtn: document.getElementById('recordsBtn'),
    recordsCount: document.getElementById('recordsCount'),
    sideRecordsBtn: document.getElementById('sideRecordsBtn'),
    sideRecordsCount: document.getElementById('sideRecordsCount'),
    sideLoadSampleBtn: document.getElementById('sideLoadSampleBtn'),
    sideSaveRecordBtn: document.getElementById('sideSaveRecordBtn'),
    sidePrintBtn: document.getElementById('sidePrintBtn'),
    exportExcelBtn: document.getElementById('exportExcelBtn'),
    exportExcelRecordsBtn: document.getElementById('exportExcelRecordsBtn'),
    exportJsonBtn: document.getElementById('exportJsonBtn'),
    importJsonBtn: document.getElementById('importJsonBtn'),
    importFileInput: document.getElementById('importFileInput'),
    clearFormBtn: document.getElementById('clearFormBtn'),
    unlockEditBtn: document.getElementById('unlockEditBtn'),
    printPdfBtn: document.getElementById('printPdfBtn'),
    statusBar: document.getElementById('statusBar'),
    toastBanner: document.getElementById('toastBanner'),
    paperSheet: document.getElementById('paperSheet'),
    formContainer: document.getElementById('formContainer'),
    dynamicPageStyle: document.getElementById('dynamic-page-style'),
    globalEntityName: document.getElementById('globalEntityName'),
    globalFundCluster: document.getElementById('globalFundCluster'),
    applyDefaultsBtn: document.getElementById('applyDefaultsBtn'),
    recordsModal: document.getElementById('recordsModal'),
    recordsModalSub: document.getElementById('recordsModalSub'),
    closeRecordsModalBtn: document.getElementById('closeRecordsModalBtn'),
    recordLabelInput: document.getElementById('recordLabelInput'),
    updateRecordBtn: document.getElementById('updateRecordBtn'),
    saveNewRecordBtn: document.getElementById('saveNewRecordBtn'),
    recordsSearchInput: document.getElementById('recordsSearchInput'),
    recordsFilterSelect: document.getElementById('recordsFilterSelect'),
    seedDbBtn: document.getElementById('seedDbBtn'),
    recordsBreakdown: document.getElementById('recordsBreakdown'),
    exportBackupBtn: document.getElementById('exportBackupBtn'),
    exportCsvBtn: document.getElementById('exportCsvBtn'),
    importRecordsBtn: document.getElementById('importRecordsBtn'),
    recordsList: document.getElementById('recordsList'),
  };

  let appState = {
    activeFormId: 'dashboard',
    autoCalc: true,
    statesByForm: {},
    defaults: { entityName: '', fundCluster: '' },
    localDrafts: [],
    pagePrefsByForm: {},
    lockedByForm: {},
    dbConnected: false,
    dbRecords: [],
    dbAllRecords: [],
    loadedRecordByForm: {},
  };

  function safeJsonParse(raw, fallback) {
    try {
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  let toastTimer = null;
  function showToast(message, tone) {
    els.toastBanner.textContent = message;
    els.toastBanner.className = 'toast-banner no-print toast-' + (tone || 'ok');
    els.toastBanner.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toastBanner.hidden = true;
    }, 3200);
  }

  function stateHasEntries(state) {
    if (!state || typeof state !== 'object') return false;
    const collections = ['items', 'accountingRows'];
    for (let c = 0; c < collections.length; c++) {
      const rows = state[collections[c]];
      if (Array.isArray(rows) && rows.some((row) => Object.values(row || {}).some((v) => String(v || '').trim() !== ''))) {
        return true;
      }
    }
    const keys = [
      'reportNo', 'poNo', 'prNo', 'dvNo', 'jevNo', 'serialNo',
      'uacsCode', 'glCode', 'itemCode', 'stockNo',
      'supplier', 'payee', 'claimantName', 'accountOf',
    ];
    return keys.some((key) => String(state[key] || '').trim() !== '');
  }

  function loadStorage() {
    appState.defaults = safeJsonParse(localStorage.getItem(STORAGE_KEY_DEFAULTS), {
      entityName: '',
      fundCluster: '',
    });
    appState.statesByForm = safeJsonParse(localStorage.getItem(STORAGE_KEY_STATES), {});
    appState.localDrafts = safeJsonParse(localStorage.getItem(STORAGE_KEY_DRAFTS), []);
    appState.lockedByForm = safeJsonParse(localStorage.getItem(STORAGE_KEY_LOCKED), {});
    const savedActive = localStorage.getItem(STORAGE_KEY_ACTIVE);
    if (savedActive && (savedActive === 'dashboard' || getFormDef(savedActive))) {
      appState.activeFormId = savedActive;
    }

    const needsV4Upgrade = !localStorage.getItem(STORAGE_KEY_SAMPLE_SEEDED);

    formsList.forEach((def) => {
      const existing = appState.statesByForm[def.id];
      const hasEntries = existing && stateHasEntries(existing);
      const nonEmptyRows = existing && Array.isArray(existing.items)
        ? existing.items.filter((row) => Object.values(row || {}).some((v) => String(v || '').trim() !== '')).length
        : 0;
      const shouldUpgradeOldSample = needsV4Upgrade && !appState.lockedByForm[def.id] && nonEmptyRows < 5;
      if ((!existing || !hasEntries || shouldUpgradeOldSample) && sampleMap[def.id]) {
        appState.statesByForm[def.id] = mergeSampleIntoState(def, sampleMap[def.id]);
      }
    });

    if (needsV4Upgrade && sampleRecords.length) {
      seedLocalSampleRecords({ silent: true, updateExisting: true });
      writeStatesNow();
    }

    els.globalEntityName.value = appState.defaults.entityName || '';
    els.globalFundCluster.value = appState.defaults.fundCluster || '';
  }

  function seedLocalSampleRecords(options) {
    const silent = Boolean(options && options.silent);
    const updateExisting = Boolean(options && options.updateExisting);
    const existingIdxByKey = new Map();
    appState.localDrafts.forEach((d, idx) => {
      const k = String(d.formId || '') + '|' + String(d.name || '');
      if (!existingIdxByKey.has(k)) existingIdxByKey.set(k, idx);
    });
    let added = 0;
    for (let i = sampleRecords.length - 1; i >= 0; i--) {
      const rec = sampleRecords[i];
      const def = getFormDef(rec.formId);
      if (!def) continue;
      const key = def.id + '|' + rec.label;
      const merged = mergeSampleIntoState(def, rec.data);
      if (existingIdxByKey.has(key)) {
        if (updateExisting) {
          const existingIdx = existingIdxByKey.get(key);
          appState.localDrafts[existingIdx] = {
            name: rec.label,
            formId: def.id,
            savedAt: rec.savedAt || '06/2026',
            data: merged,
          };
          added++;
        }
        continue;
      }
      existingIdxByKey.set(key, -1);
      appState.localDrafts.unshift({
        name: rec.label,
        formId: def.id,
        savedAt: rec.savedAt || '06/2026',
        data: merged,
      });
      added++;
    }
    try {
      localStorage.setItem(STORAGE_KEY_SAMPLE_SEEDED, '1');
    } catch (_) {}
    if (added > 0) {
      persistLocalDrafts();
    }
    if (!silent) {
      showToast(
        added > 0
          ? 'Added ' + added + ' June 2026 sample record(s) to Records.'
          : 'All June 2026 sample records are already loaded.',
        'ok'
      );
    }
    return added;
  }

  function mergeSampleIntoState(def, sample) {
    const fresh = def.createInitialState(appState.defaults);
    const itemCount = Array.isArray(fresh.items) ? fresh.items.length : 0;
    const accountingRowCount = Array.isArray(fresh.accountingRows) ? fresh.accountingRows.length : 0;
    const merged = Object.assign(fresh, clone(sample));
    if (Array.isArray(sample.items)) {
      merged.items = clone(sample.items);
      while (merged.items.length < itemCount) {
        merged.items.push(def.rowFactory());
      }
    }
    if (Array.isArray(sample.accountingRows)) {
      merged.accountingRows = clone(sample.accountingRows);
      while (merged.accountingRows.length < accountingRowCount) {
        merged.accountingRows.push(def.accountingRowFactory());
      }
    }
    if (typeof def.recalculate === 'function') {
      def.recalculate(merged);
    }
    return merged;
  }

  let persistTimer = null;

  function writeStatesNow() {
    try {
      localStorage.setItem(STORAGE_KEY_STATES, JSON.stringify(appState.statesByForm));
      localStorage.setItem(STORAGE_KEY_ACTIVE, appState.activeFormId);
      localStorage.setItem(STORAGE_KEY_LOCKED, JSON.stringify(appState.lockedByForm));
      flashSaved();
    } catch (_) {}
  }

  function flushStatePersistence() {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    writeStatesNow();
  }

  function persistStates(options) {
    const debounce = Boolean(options && options.debounce);
    if (!debounce) {
      if (persistTimer) {
        clearTimeout(persistTimer);
        persistTimer = null;
      }
      writeStatesNow();
      return;
    }
    // Typing can fire dozens of times per second; write localStorage once the
    // keystrokes settle instead of serializing every form on every key.
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      persistTimer = null;
      writeStatesNow();
    }, 200);
  }

  global.addEventListener('pagehide', flushStatePersistence);

  function persistDefaults() {
    try {
      localStorage.setItem(STORAGE_KEY_DEFAULTS, JSON.stringify(appState.defaults));
    } catch (_) {}
  }

  function persistLocalDrafts() {
    try {
      localStorage.setItem(STORAGE_KEY_DRAFTS, JSON.stringify(appState.localDrafts));
      updateRecordsBadge();
    } catch (_) {}
  }

  let saveTimer = null;
  function flashSaved(label) {
    els.saveIndicator.textContent = label || 'Saved';
    els.saveIndicator.style.opacity = '1';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      els.saveIndicator.style.opacity = '0.85';
    }, 1200);
  }

  function getFormDef(id) {
    return formsList.find((f) => f.id === id);
  }

  function getActiveFormDef() {
    if (appState.activeFormId === 'dashboard') {
      return {
        id: 'dashboard',
        appendix: 'Overview',
        title: 'Dashboard',
        category: 'System',
        defaultPaper: 'A4',
        defaultOrientation: 'portrait',
        createInitialState: () => ({}),
        render: () => '',
      };
    }
    return getFormDef(appState.activeFormId);
  }

  function getActiveState() {
    const def = getActiveFormDef();
    if (!appState.statesByForm[def.id]) {
      appState.statesByForm[def.id] = def.createInitialState(appState.defaults);
    }
    return appState.statesByForm[def.id];
  }

  function getActiveStateByFormId(formId) {
    const def = getFormDef(formId);
    if (!def) return null;
    if (!appState.statesByForm[def.id]) {
      appState.statesByForm[def.id] = def.createInitialState(appState.defaults);
    }
    return appState.statesByForm[def.id];
  }

  function isCurrentFormLocked() {
    return Boolean(appState.lockedByForm[appState.activeFormId]);
  }

  function applyPdfLockState() {
    const locked = isCurrentFormLocked();
    els.paperSheet.classList.toggle('pdf-locked-sheet', locked);
    els.pdfLockBadge.hidden = !locked;
    els.unlockEditBtn.hidden = false;
    els.unlockEditBtn.textContent = locked ? 'Unlock to Edit' : 'Lock';
    els.unlockEditBtn.title = locked ? 'Unlock form to resume editing' : 'Lock form as read-only / for PDF export';

    els.loadSampleBtn.disabled = locked;
    els.importJsonBtn.disabled = locked;
    els.clearFormBtn.disabled = locked;
    els.applyDefaultsBtn.disabled = locked;
    els.autoCalcToggle.disabled = locked;

    const fields = els.formContainer.querySelectorAll('input, textarea, select, button');
    fields.forEach((el) => {
      if (locked) {
        el.setAttribute('data-was-disabled', el.disabled ? '1' : '0');
        el.disabled = true;
        if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
          el.readOnly = true;
        }
      } else {
        if (el.getAttribute('data-was-disabled') !== '1' && !el.classList.contains('computed-field')) {
          el.disabled = false;
          el.readOnly = false;
        }
      }
    });
  }

  function getByPath(obj, path) {
    const parts = path.split('.');
    let cur = obj;
    for (let i = 0; i < parts.length; i++) {
      if (cur === null || cur === undefined) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function setByPath(obj, path, value) {
    const parts = path.split('.');
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (cur[parts[i]] === undefined) return;
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
  }

  let navBuilt = false;

  function renderNav() {
    if (!navBuilt) {
      els.formNav.innerHTML =
        '<button type="button" class="nav-item" data-form-id="dashboard">' +
        '<div class="nav-item-main">' +
        '<span class="nav-item-title">Dashboard</span>' +
        '<span class="nav-item-sub">Overview</span>' +
        '</div>' +
        '<span class="nav-appx">HOME</span>' +
        '</button>' +
        formsList.filter((f) => DASHBOARD_FORM_IDS.indexOf(f.id) !== -1)
          .map((form) => {
            return (
              '<button type="button" class="nav-item" data-form-id="' + form.id + '">' +
              '<div class="nav-item-main">' +
              '<span class="nav-item-title">' + form.title + '</span>' +
              '<span class="nav-item-sub">' + form.category + '</span>' +
              '</div>' +
              '<span class="nav-appx">' + form.appendix.replace('Appendix ', 'App. ') + '</span>' +
              '</button>'
            );
          })
          .join('');
      navBuilt = true;
    }

    els.formNav.querySelectorAll('[data-form-id]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-form-id') === appState.activeFormId);
    });

    if (els.availableFormsLabel) {
      els.availableFormsLabel.textContent = 'Available Forms (' + formsList.length + ')';
    }
  }

  function populateFilterDropdown() {
    els.recordsFilterSelect.innerHTML =
      '<option value="">All Forms</option>' +
      formsList
        .map((f) => '<option value="' + f.id + '">' + esc(f.appendix + ' â€” ' + f.title) + '</option>')
        .join('');
  }

  function updatePageSetup() {
    const def = getActiveFormDef();
    const prefs = appState.pagePrefsByForm[def.id] || {
      paper: def.defaultPaper || 'A4',
      orientation: def.defaultOrientation || 'portrait',
    };
    appState.pagePrefsByForm[def.id] = prefs;

    els.paperSizeSelect.value = prefs.paper;
    els.orientationSelect.value = prefs.orientation;
    els.paperSheet.setAttribute('data-paper', prefs.paper);
    els.paperSheet.setAttribute('data-orientation', prefs.orientation);

    // margin:0 removes browser date/title/URL headers-footers from the printed PDF.
    // .paper-sheet padding provides the printable margin instead.
    els.dynamicPageStyle.textContent =
      '@page { size: ' + prefs.paper + ' ' + prefs.orientation + '; margin: 0; }' +
      '@media print { body { margin: 0 !important; background: #fff !important; } .paper-sheet, .paper-sheet.appendix61-sheet { margin: 0 auto !important; box-shadow: none !important; border: none !important; padding: 12mm 14mm !important; box-sizing: border-box !important; } }';
  }

  function updateStatusBar(status) {
    if (!status) {
      els.statusBar.hidden = true;
      els.statusBar.textContent = '';
      return;
    }
    els.statusBar.hidden = false;
    els.statusBar.className = 'status-bar no-print status-' + (status.type || 'info');
    els.statusBar.textContent = status.text;
  }

  function updateSaveButtonLabel() {
    const loaded = appState.loadedRecordByForm[appState.activeFormId];
    if (appState.dbConnected && loaded && loaded.id) {
      els.saveRecordBtn.textContent = 'Update #' + loaded.id;
      els.saveRecordBtn.title = 'Update loaded MySQL record: ' + loaded.label;
    } else {
      els.saveRecordBtn.textContent = appState.dbConnected ? 'Save to DB' : 'Save';
      els.saveRecordBtn.title = appState.dbConnected
        ? 'Save current form to MySQL (coa_gam_system)'
        : 'Save current form as local draft';
    }
  }

  function resizeAllTextareas() {
    const areas = els.formContainer.querySelectorAll('textarea.f-textarea');
    areas.forEach(autoResizeTextarea);
  }

  function renderDashboard() {
    els.paperSheet.classList.add('dashboard-mode');
    els.toolbarAppendix.textContent = 'Overview';
    els.toolbarTitle.textContent = 'Dashboard';
    updatePageSetup();
    updateSaveButtonLabel();
    renderNav();

    els.formContainer.innerHTML = buildDashboardHtml();

    updateStatusBar(null);
    resizeAllTextareas();
    applyPdfLockState();
  }

  const FORM_VISUALS = {
    appendix61: {
      accent: 'blue',
      desc: 'Issue purchase orders with supplier details, itemized costs, and signatories.',
      icon:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/>' +
        '<path d="M14 3v5h5"/><path d="M9 12h6"/><path d="M9 16h6"/></svg>',
    },
    appendix60: {
      accent: 'violet',
      desc: 'Prepare purchase requests with item specifications, quantities, and estimated costs.',
      icon:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1z"/>' +
        '<path d="M8 6H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-2"/>' +
        '<path d="M8 12h8"/><path d="M8 16h5"/></svg>',
    },
    appendix32: {
      accent: 'emerald',
      desc: 'Process disbursement vouchers with payee details, accounting entries, and approvals.',
      icon:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
        '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/>' +
        '<path d="M2.5 10h19"/><path d="M6 15h4"/></svg>',
    },
  };

  function getFormVisual(id) {
    return FORM_VISUALS[id] || { accent: 'slate', desc: '', icon: '' };
  }

  const STAT_ICONS = {
    forms:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M12 3 3 7.5 12 12l9-4.5L12 3z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/></svg>',
    records:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<ellipse cx="12" cy="5.5" rx="7.5" ry="3"/><path d="M4.5 5.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6"/>' +
      '<path d="M4.5 11.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6"/></svg>',
    storage:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/>' +
      '<path d="M7 7.5h.01"/><path d="M7 16.5h.01"/></svg>',
    pdf:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M12 3 5 6v5c0 4.4 3 8.3 7 10 4-1.7 7-5.6 7-10V6l-7-3z"/><path d="m9 12 2 2 4-4"/></svg>',
  };

  function dashStat(label, value, tone, sub, icon) {
    return (
      '<div class="dash-stat dash-stat-' + tone + '">' +
      '<span class="dash-stat-icon">' + (icon || '') + '</span>' +
      '<div class="dash-stat-body">' +
      '<div class="dash-stat-value">' + esc(String(value)) + '</div>' +
      '<div class="dash-stat-label">' + esc(label) + '</div>' +
      (sub ? '<div class="dash-stat-sub">' + esc(sub) + '</div>' : '') +
      '</div>' +
      '</div>'
    );
  }

  function buildDashboardHtml() {
    const visibleForms = formsList.filter((f) => DASHBOARD_FORM_IDS.indexOf(f.id) !== -1);
    const recordCount = appState.dbConnected
      ? appState.dbRecords.length
      : appState.localDrafts.filter((d) => KEPT_FORM_IDS.indexOf(d.formId) !== -1).length;
    const storageLabel = appState.dbConnected ? 'MySQL' : 'Local';
    const storageSub = appState.dbConnected ? 'coa_gam_system' : 'Browser storage';

    const cards = visibleForms
      .map((form) => {
        const visual = getFormVisual(form.id);
        const safeTitle = esc(form.title);
        const safeAppendix = esc(form.appendix.replace('Appendix ', 'App. '));
        const safeCategory = esc(form.category);
        const safeDesc = esc(visual.desc || 'Open this form to create, edit, and print its PDF.');
        const paper = form.defaultPaper || 'A4';
        const orientation = form.defaultOrientation === 'landscape' ? 'Landscape' : 'Portrait';
        return (
          '<article class="dash-card dash-accent-' + visual.accent + '">' +
          '<div class="dash-card-top">' +
          '<span class="dash-appendix">' + safeAppendix + '</span>' +
          '<span class="dash-category">' + safeCategory + '</span>' +
          '</div>' +
          '<span class="dash-card-icon">' + visual.icon + '</span>' +
          '<h3 class="dash-title">' + safeTitle + '</h3>' +
          '<p class="dash-desc">' + safeDesc + '</p>' +
          '<div class="dash-meta">' +
          '<span class="dash-meta-item">' + esc(paper) + '</span>' +
          '<span class="dash-meta-item">' + esc(orientation) + '</span>' +
          '<span class="dash-meta-item">PDF ready</span>' +
          '</div>' +
          '<button type="button" class="btn btn-primary dash-open" data-form-id="' + esc(form.id) + '">' +
          'Open Form<span class="dash-open-arrow" aria-hidden="true">&#8594;</span>' +
          '</button>' +
          '</article>'
        );
      })
      .join('');

    const now = new Date();
    const hour = now.getHours();
    const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const today = now.toLocaleDateString('en-US', {
      weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
    });

    const localVisible = appState.localDrafts
      .map((d, idx) => ({ d, idx }))
      .filter(({ d }) => KEPT_FORM_IDS.indexOf(d.formId) !== -1);
    const recent = appState.dbConnected
      ? appState.dbRecords.slice(0, 6)
      : localVisible.slice(0, 6);
    const recentTotal = appState.dbConnected ? appState.dbRecords.length : localVisible.length;
    const recentHtml = recent.length
      ? '<section class="dash-recent">' +
        '<div class="dash-section-head">' +
        '<h3>Recent Records</h3>' +
        '<span>' + recent.length + ' of ' + recentTotal + ' &bull; click to open</span>' +
        '</div>' +
        '<div class="dash-recent-list">' +
        recent
          .map((item) => {
            if (appState.dbConnected) {
              const rec = item;
              const visual = getFormVisual(rec.form_id);
              const appendix = String(rec.appendix || '').replace('Appendix ', 'App. ');
              const meta = [appendix, '#' + rec.id, rec.reference_no].filter(Boolean).join(' â€¢ ');
              return (
                '<button type="button" class="dash-recent-item dash-accent-' + visual.accent + '" data-open-record="' + esc(String(rec.id)) + '">' +
                '<span class="dash-recent-icon">' + visual.icon + '</span>' +
                '<span class="dash-recent-main">' +
                '<span class="dash-recent-title">' + esc(rec.record_label || 'Untitled record') + '</span>' +
                '<span class="dash-recent-sub">' + esc(meta) + '</span>' +
                '</span>' +
                '<span class="dash-recent-arrow" aria-hidden="true">&#8594;</span>' +
                '</button>'
              );
            }
            const d = item.d;
            const def = getFormDef(d.formId);
            const visual = getFormVisual(d.formId);
            const appendix = def ? def.appendix.replace('Appendix ', 'App. ') : d.formId;
            const amtRaw = (d.data && (d.data.grandTotal || d.data.amountDue || d.data.totalAmount || d.data.totalDebit)) || '';
            const meta = [appendix, amtRaw ? 'â‚±' + amtRaw : '', d.savedAt].filter(Boolean).join(' â€¢ ');
            return (
              '<button type="button" class="dash-recent-item dash-accent-' + visual.accent + '" data-open-local-record="' + item.idx + '">' +
              '<span class="dash-recent-icon">' + visual.icon + '</span>' +
              '<span class="dash-recent-main">' +
              '<span class="dash-recent-title">' + esc(d.name || 'Untitled draft') + '</span>' +
              '<span class="dash-recent-sub">' + esc(meta) + '</span>' +
              '</span>' +
              '<span class="dash-recent-arrow" aria-hidden="true">&#8594;</span>' +
              '</button>'
            );
          })
          .join('') +
        '</div>' +
        '</section>'
      : '';

    return (
      '<div class="dash-wrap">' +
      '<section class="dash-hero">' +
      '<div class="dash-aurora" aria-hidden="true"><span></span><span></span><span></span></div>' +
      '<div class="dash-hero-top">' +
      '<div class="dash-eyebrow"><span class="dash-eyebrow-dot"></span>COA GAM Forms Suite</div>' +
      '<div class="dash-date"><span class="dash-live-dot"></span>' + esc(today) + '</div>' +
      '</div>' +
      '<h2 class="dash-main-title">Document Dashboard</h2>' +
      '<p class="dash-subtitle">' + esc(greeting) + ' â€” everything you need to prepare, review, and print official COA forms.</p>' +
      '<div class="dash-stats">' +
      dashStat('Active forms', visibleForms.length, 'blue', 'Focused set', STAT_ICONS.forms) +
      dashStat('Saved records', recordCount, 'emerald', appState.dbConnected ? 'In database' : 'In browser', STAT_ICONS.records) +
      dashStat('Storage', storageLabel, 'violet', storageSub, STAT_ICONS.storage) +
      dashStat('PDF mode', 'Locked', 'amber', 'Print-ready', STAT_ICONS.pdf) +
      '</div>' +
      '</section>' +
      '<div class="dash-section-head">' +
      '<h3>Available Forms</h3>' +
      '<span>' + visibleForms.length + ' official documents</span>' +
      '</div>' +
      '<div class="dash-grid">' + cards + '</div>' +
      recentHtml +
      '<div class="dash-footer">Print / Save PDF produces a locked, non-editable document.</div>' +
      '</div>'
    );
  }

  function renderActiveForm() {
    const def = getActiveFormDef();
    if (def.id === 'dashboard') {
      renderDashboard();
      return;
    }
    const state = getActiveState();
    els.paperSheet.classList.remove('dashboard-mode');
    let status = null;
    if (appState.autoCalc && typeof def.recalculate === 'function') {
      status = def.recalculate(state);
    }

    els.toolbarAppendix.textContent = def.appendix;
    els.toolbarTitle.textContent = def.title;
    updatePageSetup();
    updateSaveButtonLabel();
    renderNav();

    els.paperSheet.classList.toggle('appendix61-sheet', def.id === 'appendix61');
    els.formContainer.innerHTML = buildFormLetterhead() + def.render(state, appState.autoCalc);
    updateStatusBar(status);
    resizeAllTextareas();
    applyPdfLockState();
  }

  function buildFormLetterhead() {
    return (
      '<div class="form-letterhead">' +
      '<img class="form-letterhead-logo" src="logo.jpg" alt="Agusan del Sur State University logo" />' +
      '<div class="form-letterhead-text">' +
      '<div class="form-letterhead-republic">Republic of the Philippines</div>' +
      '<div class="form-letterhead-name">Agusan del Sur State University</div>' +
      '</div>' +
      '</div>'
    );
  }

  function syncComputedDom(state) {
    const inputs = els.formContainer.querySelectorAll('[data-path]');
    inputs.forEach((el) => {
      if (el === document.activeElement) return;
      const path = el.getAttribute('data-path');
      const val = getByPath(state, path);
      if (el.type === 'checkbox') {
        el.checked = Boolean(val);
      } else {
        const strVal = val === null || val === undefined ? '' : String(val);
        if (el.value !== strVal) {
          el.value = strVal;
          if (el.tagName === 'TEXTAREA') autoResizeTextarea(el);
        }
      }
    });
  }

  function handleFormInput(e) {
    if (isCurrentFormLocked()) return;
    const target = e.target;
    if (!target || !target.hasAttribute('data-path')) return;

    const path = target.getAttribute('data-path');
    const def = getActiveFormDef();
    const state = getActiveState();

    let value = target.type === 'checkbox' ? target.checked : target.value;

    // Auto-insert thousand separators in numeric fields (e.g. 41200 -> 41,200).
    // On blur, money fields are normalized to 2 decimals (e.g. 41,200.00).
    const isNumericField =
      typeof value === 'string' &&
      !target.readOnly &&
      target.classList.contains('f-input') &&
      target.classList.contains('right');
    const isQty = /(^|\.)(quantity|qty|recQty|issQty|balQty)$/i.test(path || '');

    if (isNumericField) {
      const formatted = formatNumberInputWithCaret(value, target.selectionStart);
      value = formatted.value;
      if (e.type === 'change' && !isQty) {
        value = formatMoneyInput(value);
      }
      if (target.value !== value) {
        target.value = value;
        if (e.type !== 'change') {
          try {
            target.setSelectionRange(formatted.caret, formatted.caret);
          } catch (_) {}
        }
      }
    }

    setByPath(state, path, value);

    if (def.id === 'appendix61' && path === 'totalAmountWords') {
      state.wordsManual = Boolean(String(value).trim());
    }

    if (target.tagName === 'TEXTAREA') {
      autoResizeTextarea(target);
    }

    if (appState.autoCalc && typeof def.recalculate === 'function') {
      const status = def.recalculate(state);
      syncComputedDom(state);
      updateStatusBar(status);
    }

    persistStates({ debounce: true });
  }

  function addRowsToTable(tableKey, count) {
    if (isCurrentFormLocked()) return;
    const def = getActiveFormDef();
    const state = getActiveState();
    const factory = tableKey === 'accountingRows' ? def.accountingRowFactory : def.rowFactory;
    if (!factory || !Array.isArray(state[tableKey])) return;

    for (let i = 0; i < count; i++) {
      state[tableKey].push(factory());
    }
    persistStates();
    renderActiveForm();
  }

  function removeRowFromTable(tableKey, idx) {
    if (isCurrentFormLocked()) return;
    const state = getActiveState();
    if (!Array.isArray(state[tableKey]) || state[tableKey].length <= 1) {
      showToast('At least 1 row must remain in the table.', 'warn');
      return;
    }
    state[tableKey].splice(idx, 1);
    persistStates();
    renderActiveForm();
  }

  function suggestRecordLabel(def, state) {
    const ref =
      state.reportNo ||
      state.poNo ||
      state.prNo ||
      state.dvNo ||
      state.jevNo ||
      state.serialNo ||
      state.uacsCode ||
      state.glCode ||
      state.itemCode ||
      state.stockNo ||
      '';
    const party =
      state.supplier ||
      state.payee ||
      state.claimantName ||
      state.accountTitle ||
      state.accountOf ||
      state.item ||
      '';
    const parts = [def.appendix];
    if (ref) parts.push(ref);
    if (party) parts.push(party);
    if (parts.length === 1) parts.push(new Date().toLocaleDateString());
    return parts.join(' â€” ');
  }

  async function apiRequest(url, options) {
    const resp = await fetch(url, Object.assign({
      headers: { 'Content-Type': 'application/json' },
    }, options || {}));
    const json = await resp.json();
    if (!resp.ok || !json.ok) {
      throw new Error(json.error || 'API request failed (' + resp.status + ')');
    }
    return json;
  }

  async function detectBackend() {
    if (window.location.protocol === 'file:') {
      setDbMode(false);
      return;
    }
    try {
      const res = await apiRequest('api/health.php');
      setDbMode(true, res.records);

      if (sampleRecords.length && (res.records === 0 || !localStorage.getItem(STORAGE_KEY_DB_SEEDED))) {
        try {
          await seedAllSampleDataToDb({ silent: true });
          localStorage.setItem(STORAGE_KEY_DB_SEEDED, '1');
        } catch (_) {}
      }

      // Settings and the records list are independent; run them together
      // instead of one round trip after another.
      const results = await Promise.allSettled([
        loadDbSettings(),
        fetchDbRecords(),
      ]);
      const settingsChanged = results[0].status === 'fulfilled' && results[0].value === true;

      if (settingsChanged) {
        const state = getActiveState();
        if (!String(state.entityName || '').trim()) {
          state.entityName = appState.defaults.entityName || '';
          renderActiveForm();
        }
      }

      // Refresh dashboard stats once the database mode/records are known.
      if (appState.activeFormId === 'dashboard') {
        renderDashboard();
      }
    } catch (_) {
      setDbMode(false);
    }
  }

  function setDbMode(connected, count) {
    appState.dbConnected = connected;
    if (connected) {
      els.dbStatusBadge.textContent = 'MySQL: coa_gam_system';
      els.dbStatusBadge.className = 'db-badge db-mysql';
      els.dbStatusBadge.title = 'Connected to PHP + MySQL (coa_gam_system)';
      els.seedDbBtn.hidden = false;
      els.seedDbBtn.textContent = 'Seed Sample DB';
      els.seedDbBtn.title = 'Insert June 2026 sample records into MySQL';
      els.recordsModalSub.textContent = 'Connected to MySQL (coa_gam_system) â€” Save, update, load, search & delete';
      if (typeof count === 'number') {
        els.recordsCount.textContent = String(count);
      }
      syncSideRecordsCount();
    } else {
      els.dbStatusBadge.textContent = 'Local Mode';
      els.dbStatusBadge.className = 'db-badge db-local';
      els.dbStatusBadge.title = 'Offline browser storage (run on localhost PHP + MySQL for DB sync)';
      els.seedDbBtn.hidden = false;
      els.seedDbBtn.textContent = 'Seed Sample Records';
      els.seedDbBtn.title = 'Restore all June 2026 sample records into browser storage';
      els.recordsModalSub.textContent = 'Offline Local Mode â€” Saved in browser storage';
      updateRecordsBadge();
    }
    updateSaveButtonLabel();
  }

  async function loadDbSettings() {
    try {
      const res = await apiRequest('api/settings.php');
      if (!res.settings) return false;

      let changed = false;
      if (res.settings.entityName && res.settings.entityName !== appState.defaults.entityName) {
        appState.defaults.entityName = res.settings.entityName;
        changed = true;
      }
      if (res.settings.fundCluster && res.settings.fundCluster !== appState.defaults.fundCluster) {
        appState.defaults.fundCluster = res.settings.fundCluster;
        changed = true;
      }

      els.globalEntityName.value = appState.defaults.entityName || '';
      els.globalFundCluster.value = appState.defaults.fundCluster || '';
      if (changed) persistDefaults();
      return changed;
    } catch (_) {
      return false;
    }
  }

  async function fetchDbRecords() {
    if (!appState.dbConnected) return;
    const q = encodeURIComponent(els.recordsSearchInput.value.trim());
    const f = encodeURIComponent(els.recordsFilterSelect.value);
    const res = await apiRequest('api/forms.php?q=' + q + '&form_id=' + f);
    appState.dbRecords = (res.records || []).filter(
      (rec) => KEPT_FORM_IDS.indexOf(rec.form_id) !== -1
    );
    if (!q && !f) {
      appState.dbAllRecords = appState.dbRecords.slice();
      els.recordsCount.textContent = String(appState.dbRecords.length);
      syncSideRecordsCount();
    }
  }

  function syncSideRecordsCount() {
    if (els.sideRecordsCount) {
      els.sideRecordsCount.textContent = els.recordsCount.textContent;
    }
  }

  async function loadDbRecord(id) {
    const res = await apiRequest('api/forms.php?id=' + id);
    const rec = res.record;
    const def = getFormDef(rec.form_id);
    if (!def) {
      showToast('This record belongs to a removed form.', 'error');
      return;
    }
    appState.statesByForm[def.id] = Object.assign(
      def.createInitialState(appState.defaults),
      rec.data || {}
    );
    appState.loadedRecordByForm[def.id] = { id: rec.id, label: rec.record_label };
    appState.lockedByForm[def.id] = false;
    appState.activeFormId = def.id;
    persistStates();
    renderActiveForm();
    els.recordsModal.hidden = true;
    showToast('Loaded record #' + rec.id + '.', 'ok');
  }

  function updateRecordsBadge() {
    if (appState.dbConnected) {
      els.recordsCount.textContent = String(appState.dbRecords.length);
    } else {
      els.recordsCount.textContent = String(
        appState.localDrafts.filter((d) => KEPT_FORM_IDS.indexOf(d.formId) !== -1).length
      );
    }
    syncSideRecordsCount();
  }

  async function saveNewToDbOrLocal(label) {
    const def = getActiveFormDef();
    const state = getActiveState();
    if (appState.autoCalc && typeof def.recalculate === 'function') {
      def.recalculate(state);
    }

    if (appState.dbConnected) {
      const res = await apiRequest('api/forms.php', {
        method: 'POST',
        body: JSON.stringify({
          form_id: def.id,
          appendix: def.appendix,
          form_title: def.title,
          record_label: label,
          data: state,
        }),
      });
      appState.loadedRecordByForm[def.id] = { id: res.id, label };
      await fetchDbRecords();
      updateSaveButtonLabel();
      flashSaved('Saved #' + res.id);
      showToast('Saved record #' + res.id + ' to MySQL.', 'ok');
    } else {
      appState.localDrafts.unshift({
        name: label,
        formId: def.id,
        savedAt: new Date().toLocaleString(),
        data: clone(state),
      });
      persistLocalDrafts();
      flashSaved('Draft Saved');
      showToast('Saved local draft.', 'ok');
    }
  }

  async function updateLoadedInDb(label) {
    const def = getActiveFormDef();
    const loaded = appState.loadedRecordByForm[def.id];
    if (!appState.dbConnected || !loaded || !loaded.id) return;
    const state = getActiveState();
    if (appState.autoCalc && typeof def.recalculate === 'function') {
      def.recalculate(state);
    }

    await apiRequest('api/forms.php?id=' + loaded.id, {
      method: 'PUT',
      body: JSON.stringify({
        form_id: def.id,
        appendix: def.appendix,
        form_title: def.title,
        record_label: label || loaded.label,
        data: state,
      }),
    });
    loaded.label = label || loaded.label;
    await fetchDbRecords();
    updateSaveButtonLabel();
    flashSaved('Updated #' + loaded.id);
    showToast('Updated record #' + loaded.id + ' in MySQL.', 'ok');
  }

  async function seedAllSampleDataToDb(options) {
    if (!appState.dbConnected) return;
    const silent = Boolean(options && options.silent);
    const sourceList = sampleRecords.length
      ? sampleRecords
      : formsList
          .filter((def) => Boolean(sampleMap[def.id]))
          .map((def) => ({
            formId: def.id,
            label: null,
            data: sampleMap[def.id],
          }));

    const records = [];
    sourceList.forEach((item) => {
      const def = getFormDef(item.formId);
      if (!def) return;
      const state = mergeSampleIntoState(def, item.data);
      const ref =
        state.reportNo || state.poNo || state.prNo || state.dvNo || state.jevNo ||
        state.serialNo || state.uacsCode || state.glCode || state.itemCode || state.stockNo || '';
      const party =
        state.supplier || state.payee || state.claimantName || state.accountTitle ||
        state.accountOf || state.item || 'Various Payees';
      const amt =
        state.grandTotal || state.totalAmount || state.amountDue || state.totalSpent ||
        state.totalDebit || state.endingBalance || '0';
      records.push({
        form_id: def.id,
        appendix: def.appendix,
        form_title: def.title,
        record_label: item.label || suggestRecordLabel(def, state),
        reference_no: ref,
        entity_name: state.entityName || '',
        fund_cluster: state.fundCluster || '',
        payee_or_party: party,
        record_date: state.date || state.periodCovered || '',
        total_amount: amt,
        data: state,
      });
    });

    const res = await apiRequest('api/seed.php', {
      method: 'POST',
      body: JSON.stringify({ records }),
    });
    await fetchDbRecords();
    renderRecordsList();
    if (appState.activeFormId === 'dashboard') {
      renderDashboard();
    }
    if (!silent) {
      showToast('Seeded ' + res.inserted + ' new record(s) (Total: ' + res.total_records + ').', 'ok');
    }
  }

  function renderRecordsBreakdown() {
    if (!els.recordsBreakdown) return;
    const dbSource = appState.dbAllRecords.length ? appState.dbAllRecords : appState.dbRecords;
    const source = appState.dbConnected
      ? dbSource.map((r) => r.form_id)
      : appState.localDrafts
          .filter((d) => KEPT_FORM_IDS.indexOf(d.formId) !== -1)
          .map((d) => d.formId);

    const counts = {};
    KEPT_FORM_IDS.forEach((id) => { counts[id] = 0; });
    source.forEach((fid) => {
      if (fid in counts) counts[fid]++;
    });

    const activeFilter = els.recordsFilterSelect.value;
    const pills = [
      '<button type="button" class="records-filter-pill' + (activeFilter === '' ? ' active' : '') + '" data-filter-form="">All (' + source.length + ')</button>',
    ].concat(
      formsList.map((f) => {
        const shortLabel = f.appendix.replace('Appendix ', 'App. ');
        const isActive = activeFilter === f.id;
        return (
          '<button type="button" class="records-filter-pill' + (isActive ? ' active' : '') + '" data-filter-form="' + esc(f.id) + '">' +
          esc(shortLabel) + ' (' + (counts[f.id] || 0) + ')' +
          '</button>'
        );
      })
    );
    els.recordsBreakdown.innerHTML = pills.join('');
  }

  function renderRecordsList() {
    renderRecordsBreakdown();
    if (appState.dbConnected) {
      const list = appState.dbRecords;
      if (!list.length) {
        els.recordsList.innerHTML =
          '<div class="empty-state">No matching records in MySQL. Click <strong>Save as New</strong> or <strong>Seed Sample DB</strong> to populate sample records.</div>';
        return;
      }
      els.recordsList.innerHTML = list
        .map((rec) => {
          const amtNum = Number(rec.total_amount || 0);
          const amtText = amtNum > 0 ? ' &bull; â‚±' + amtNum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
          return (
            '<div class="draft-item">' +
            '<div>' +
            '<div class="draft-meta-title">#' + rec.id + ' &mdash; ' + esc(rec.record_label) + '</div>' +
            '<div class="draft-meta-sub">' +
            esc(rec.appendix + ' (' + rec.form_title + ')') +
            (rec.reference_no ? ' &bull; Ref: ' + esc(rec.reference_no) : '') +
            amtText +
            ' &bull; ' + esc(rec.updated_at || '') +
            '</div>' +
            '</div>' +
            '<div class="draft-actions">' +
            '<button type="button" class="btn btn-secondary btn-sm" data-load-db="' + rec.id + '">Load</button>' +
            '<button type="button" class="btn btn-danger-outline btn-sm" data-del-db="' + rec.id + '">Delete</button>' +
            '</div>' +
            '</div>'
          );
        })
        .join('');
      return;
    }

    const q = els.recordsSearchInput.value.trim().toLowerCase();
    const f = els.recordsFilterSelect.value;
    const filtered = appState.localDrafts
      .map((d, idx) => ({ d, idx }))
      .filter(({ d }) => {
        if (KEPT_FORM_IDS.indexOf(d.formId) === -1) return false;
        if (f && d.formId !== f) return false;
        if (!q) return true;
        return (
          (d.name || '').toLowerCase().includes(q) ||
          JSON.stringify(d.data || {}).toLowerCase().includes(q)
        );
      });

    if (filtered.length === 0) {
      els.recordsList.innerHTML =
        '<div class="empty-state">No saved local drafts match your search.</div>';
      return;
    }

    els.recordsList.innerHTML = filtered
      .map(({ d, idx }) => {
        const def = getFormDef(d.formId);
        const label = def ? def.appendix + ' â€” ' + def.title : d.formId;
        const amtRaw = (d.data && (d.data.grandTotal || d.data.amountDue || d.data.totalAmount || d.data.totalDebit)) || '';
        const amtText = amtRaw ? ' &bull; â‚±' + esc(String(amtRaw)) : '';
        return (
          '<div class="draft-item">' +
          '<div>' +
          '<div class="draft-meta-title">' + esc(d.name) + '</div>' +
          '<div class="draft-meta-sub">' + esc(label) + amtText + ' &bull; ' + esc(d.savedAt) + '</div>' +
          '</div>' +
          '<div class="draft-actions">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-load-local="' + idx + '">Load</button>' +
          '<button type="button" class="btn btn-danger-outline btn-sm" data-del-local="' + idx + '">Delete</button>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');
  }

  function openRecordsModal(focusLabel) {
    const def = getActiveFormDef();
    const state = getActiveState();
    const loaded = appState.loadedRecordByForm[def.id];

    els.recordLabelInput.value = loaded && loaded.label ? loaded.label : suggestRecordLabel(def, state);
    els.updateRecordBtn.hidden = !(appState.dbConnected && loaded && loaded.id);
    if (!els.updateRecordBtn.hidden) {
      els.updateRecordBtn.textContent = 'Update #' + loaded.id;
    }

    els.recordsModal.hidden = false;
    if (focusLabel) {
      setTimeout(() => {
        els.recordLabelInput.focus();
        els.recordLabelInput.select();
      }, 30);
    }

    if (appState.dbConnected) {
      fetchDbRecords().then(renderRecordsList).catch((err) => showToast(err.message, 'error'));
    } else {
      renderRecordsList();
    }
  }

  function bindEvents() {
    els.formNav.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-form-id]');
      if (!btn) return;
      appState.activeFormId = btn.getAttribute('data-form-id');
      persistStates();
      renderActiveForm();
      els.sidebar.classList.remove('open');
    });

    els.openSidebarBtn.addEventListener('click', () => els.sidebar.classList.add('open'));
    els.closeSidebarBtn.addEventListener('click', () => els.sidebar.classList.remove('open'));

    els.formContainer.addEventListener('input', handleFormInput);
    els.formContainer.addEventListener('change', handleFormInput);

    els.formContainer.addEventListener('click', (e) => {
      if (isCurrentFormLocked()) return;
      const delBtn = e.target.closest('[data-del-table]');
      if (delBtn) {
        const tableKey = delBtn.getAttribute('data-del-table');
        const idx = Number(delBtn.getAttribute('data-del-idx'));
        removeRowFromTable(tableKey, idx);
        return;
      }

      const addBtn = e.target.closest('[data-add-table]');
      if (addBtn) {
        addRowsToTable(addBtn.getAttribute('data-add-table'), 1);
      }
    });

    els.formContainer.addEventListener('click', (e) => {
      const openBtn = e.target.closest('[data-form-id]');
      if (openBtn) {
        appState.activeFormId = openBtn.getAttribute('data-form-id');
        persistStates();
        renderActiveForm();
        els.sidebar.classList.remove('open');
        return;
      }


      const recordBtn = e.target.closest('[data-open-record]');
      if (recordBtn) {
        const id = Number(recordBtn.getAttribute('data-open-record'));
        recordBtn.classList.add('is-loading');
        loadDbRecord(id)
          .catch((err) => showToast('Load failed: ' + err.message, 'error'))
          .finally(() => recordBtn.classList.remove('is-loading'));
        return;
      }

      const localBtn = e.target.closest('[data-open-local-record]');
      if (localBtn) {
        const idx = Number(localBtn.getAttribute('data-open-local-record'));
        const draft = appState.localDrafts[idx];
        if (!draft || !getFormDef(draft.formId)) return;
        const def = getFormDef(draft.formId);
        appState.statesByForm[def.id] = Object.assign(
          def.createInitialState(appState.defaults),
          clone(draft.data)
        );
        appState.lockedByForm[def.id] = false;
        appState.activeFormId = def.id;
        persistStates();
        renderActiveForm();
        showToast('Loaded ' + draft.name + '.', 'ok');
      }
    });

    els.paperSizeSelect.addEventListener('change', () => {
      const def = getActiveFormDef();
      appState.pagePrefsByForm[def.id] = {
        paper: els.paperSizeSelect.value,
        orientation: els.orientationSelect.value,
      };
      updatePageSetup();
    });

    els.orientationSelect.addEventListener('change', () => {
      const def = getActiveFormDef();
      appState.pagePrefsByForm[def.id] = {
        paper: els.paperSizeSelect.value,
        orientation: els.orientationSelect.value,
      };
      updatePageSetup();
    });

    els.autoCalcToggle.addEventListener('change', () => {
      appState.autoCalc = els.autoCalcToggle.checked;
      renderActiveForm();
    });

    els.loadSampleBtn.addEventListener('click', () => {
      if (appState.activeFormId === 'dashboard') {
        formsList.forEach((def) => {
          if (!appState.lockedByForm[def.id] && sampleMap[def.id]) {
            appState.statesByForm[def.id] = mergeSampleIntoState(def, sampleMap[def.id]);
            delete appState.loadedRecordByForm[def.id];
          }
        });
        if (!appState.dbConnected && sampleRecords.length) {
          seedLocalSampleRecords({ silent: true, updateExisting: true });
        }
        persistStates();
        renderDashboard();
        flashSaved('Samples Loaded');
        showToast('Loaded 5-row sample data across all ' + formsList.length + ' forms & Records.', 'ok');
        return;
      }

      if (isCurrentFormLocked()) return;
      const def = getActiveFormDef();
      const sets = Array.isArray(sampleSets[def.id]) && sampleSets[def.id].length ? sampleSets[def.id] : null;
      if (sets) {
        const nextIdx = ((sampleCursorByForm[def.id] ?? -1) + 1) % sets.length;
        sampleCursorByForm[def.id] = nextIdx;
        const chosen = sets[nextIdx];
        appState.statesByForm[def.id] = mergeSampleIntoState(def, chosen.data);
        delete appState.loadedRecordByForm[def.id];
        persistStates();
        renderActiveForm();
        flashSaved('Sample ' + (nextIdx + 1) + '/' + sets.length);
        showToast('Loaded Sample ' + (nextIdx + 1) + ' of ' + sets.length + ': ' + chosen.label, 'ok');
        return;
      }

      const sample = sampleMap[def.id];
      if (!sample) {
        showToast('No sample preset found for ' + def.appendix, 'warn');
        return;
      }
      appState.statesByForm[def.id] = mergeSampleIntoState(def, sample);
      delete appState.loadedRecordByForm[def.id];
      persistStates();
      renderActiveForm();
      flashSaved('Sample Loaded');
      showToast('Loaded sample data for ' + def.appendix + '.', 'ok');
    });

    els.saveRecordBtn.addEventListener('click', async () => {
      const def = getActiveFormDef();
      const loaded = appState.loadedRecordByForm[def.id];
      try {
        if (appState.dbConnected && loaded && loaded.id) {
          await updateLoadedInDb(loaded.label);
        } else {
          openRecordsModal(true);
        }
      } catch (err) {
        showToast('Save error: ' + err.message, 'error');
      }
    });

    els.applyDefaultsBtn.addEventListener('click', async () => {
      if (isCurrentFormLocked()) return;
      appState.defaults.entityName = els.globalEntityName.value.trim();
      appState.defaults.fundCluster = els.globalFundCluster.value.trim();
      persistDefaults();

      if (appState.dbConnected) {
        try {
          await apiRequest('api/settings.php', {
            method: 'POST',
            body: JSON.stringify(appState.defaults),
          });
        } catch (_) {}
      }

      const state = getActiveState();
      if ('entityName' in state && appState.defaults.entityName) {
        state.entityName = appState.defaults.entityName;
      }
      if ('fundCluster' in state && appState.defaults.fundCluster) {
        state.fundCluster = appState.defaults.fundCluster;
      }
      persistStates();
      renderActiveForm();
      showToast('Applied global defaults.', 'ok');
    });

    els.clearFormBtn.addEventListener('click', () => {
      if (isCurrentFormLocked()) return;
      const def = getActiveFormDef();
      if (!confirm('Clear all fields in ' + def.appendix + ' (' + def.title + ')?')) return;
      appState.statesByForm[def.id] = def.createInitialState(appState.defaults);
      delete appState.loadedRecordByForm[def.id];
      persistStates();
      renderActiveForm();
      showToast('Cleared ' + def.appendix + '.', 'ok');
    });

    els.unlockEditBtn.addEventListener('click', () => {
      if (isCurrentFormLocked()) {
        appState.lockedByForm[appState.activeFormId] = false;
        persistStates();
        renderActiveForm();
        showToast('Form unlocked for editing.', 'ok');
      } else {
        appState.lockedByForm[appState.activeFormId] = true;
        persistStates();
        resizeAllTextareas();
        applyPdfLockState();
        showToast('Form locked for PDF / read-only editing.', 'warn');
      }
    });

    const originalTitle = document.title;
    window.addEventListener('beforeprint', () => {
      // Blank title prevents the browser from printing date/title in the PDF header.
      document.title = ' ';
    });
    window.addEventListener('afterprint', () => {
      document.title = originalTitle;
    });

    els.printPdfBtn.addEventListener('click', () => {
      appState.lockedByForm[appState.activeFormId] = true;
      persistStates();
      resizeAllTextareas();
      applyPdfLockState();
      showToast('Form locked as Read-Only for PDF.', 'warn');
      requestAnimationFrame(() => {
        window.print();
      });
    });

    // ---------- Sidebar Quick Actions ----------
    function requireOpenForm() {
      if (appState.activeFormId === 'dashboard') {
        showToast('Open a form first, then use this action.', 'warn');
        return false;
      }
      return true;
    }

    function closeSidebarOnMobile() {
      els.sidebar.classList.remove('open');
    }

    if (els.sideRecordsBtn) {
      els.sideRecordsBtn.addEventListener('click', () => {
        openRecordsModal(false);
        closeSidebarOnMobile();
      });
    }

    if (els.sideLoadSampleBtn) {
      els.sideLoadSampleBtn.addEventListener('click', () => {
        closeSidebarOnMobile();
        els.loadSampleBtn.click();
      });
    }

    if (els.sideSaveRecordBtn) {
      els.sideSaveRecordBtn.addEventListener('click', () => {
        if (!requireOpenForm()) return;
        closeSidebarOnMobile();
        els.saveRecordBtn.click();
      });
    }

    if (els.sidePrintBtn) {
      els.sidePrintBtn.addEventListener('click', () => {
        if (!requireOpenForm()) return;
        closeSidebarOnMobile();
        els.printPdfBtn.click();
      });
    }

    function downloadTextFile(filename, content, mimeType) {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    }

    function csvCell(val) {
      const s = String(val === null || val === undefined ? '' : val);
      return '"' + s.replace(/"/g, '""') + '"';
    }

    function downloadBlob(filename, blob) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    function excelStamp() {
      return new Date().toISOString().slice(0, 10);
    }

    function formColumns(def) {
      if (def.id === 'appendix61') return [
        { key: 'stockProperty', label: 'Stock/Property No.' },
        { key: 'unit', label: 'Unit' },
        { key: 'description', label: 'Description' },
        { key: 'quantity', label: 'Quantity', type: 'qty' },
        { key: 'unitCost', label: 'Unit Cost', type: 'money' },
        { key: 'amount', label: 'Amount', type: 'money' },
      ];
      if (def.id === 'appendix60') return [
        { key: 'stockNo', label: 'Stock No.' },
        { key: 'unit', label: 'Unit' },
        { key: 'description', label: 'Item Description' },
        { key: 'quantity', label: 'Quantity', type: 'qty' },
        { key: 'unitCost', label: 'Unit Cost', type: 'money' },
        { key: 'totalCost', label: 'Total Cost', type: 'money' },
      ];
      if (def.id === 'appendix32') return [
        { key: 'particulars', label: 'Particulars' },
        { key: 'rc', label: 'Responsibility Center' },
        { key: 'mfoPap', label: 'MFO/PAP' },
        { key: 'amount', label: 'Amount', type: 'money' },
      ];

      const sampleRow = def.rowFactory ? def.rowFactory() : {};
      return Object.keys(sampleRow).map((k) => ({ key: k, label: k }));
    }

    function formMetaLines(def, state) {
      const lines = [
        titleOverrideSafe(def, state),
        'Entity: ' + (state.entityName || appState.defaults.entityName || '') + '    Fund Cluster: ' + (state.fundCluster || appState.defaults.fundCluster || ''),
      ];
      const meta = [];
      function add(label, val){ if(val !== undefined && val !== null && String(val).trim() !== '') meta.push(label + ': ' + String(val)); }
      if (def.id === 'appendix61') { add('Supplier', state.supplier); add('PO No.', state.poNo); add('Date', state.date); add('Mode of Procurement', state.mode); add('Place of Delivery', state.placeOfDelivery); add('Delivery Term', state.deliveryTerm); add('Payment Term', state.paymentTerm); add('Total Amount', state.totalAmount); }
      if (def.id === 'appendix60') { add('Office/Section', state.officeSection); add('PR No.', state.prNo); add('Date', state.date); add('Responsibility Center Code', state.rcc); add('Purpose', state.purpose); add('Total', state.grandTotal); }
      if (def.id === 'appendix32') { add('Payee', state.payee); add('DV No.', state.dvNo); add('Date', state.date); add('ORS/BURS No.', state.orsBursNo); add('Address', state.address); add('Responsibility Center', state.responsibilityCenter); add('Amount Due', state.amountDue); }
      if (meta.length) lines.push(meta.join('    '));
      return lines;
    }

    function titleOverrideSafe(def) {
      return def.appendix + ' - ' + def.title;
    }

    function buildFormSheet(def, state, titleOverride) {
      const cols = formColumns(def);
      const items = Array.isArray(state.items) ? state.items : [];
      const rows = items
        .map((row) => {
          const obj = {};
          cols.forEach((c) => { obj[c.key] = row ? row[c.key] : ''; });
          return obj;
        })
        .filter((r) => cols.some((c) => String(r[c.key] == null ? '' : r[c.key]).trim() !== ''));
      const finalRows = rows.length ? rows : items.map((row) => {
        const obj = {}; cols.forEach((c) => { obj[c.key] = row ? row[c.key] : ''; }); return obj;
      });
      const titleLines = formMetaLines(def, state);
      if (titleOverride) titleLines[0] = titleOverride;
      return {
        name: def.appendix + ' ' + def.title,
        titleLines: titleLines,
        columns: cols,
        rows: finalRows,
        totalRow: true,
        totalLabel: 'Total / Grand Total',
      };
    }

    function exportCurrentFormExcel() {
      if (appState.activeFormId === 'dashboard') {
        exportAllFormsWorkbook();
        return;
      }
      const def = getActiveFormDef();
      const state = getActiveState();
      const Gx = window.GamExcel || globalThis.GamExcel;
      if (!Gx || !Gx.buildXlsxBlob) {
        showToast('Excel module not loaded. Refresh the page (Ctrl + F5).', 'error');
        return;
      }
      const sheet = buildFormSheet(def, state);
      const blob = Gx.buildXlsxBlob([sheet]);
      const ref = String(state.reportNo || state.poNo || state.prNo || state.dvNo || state.jevNo || '').replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-|-$/g,'');
      downloadBlob(def.id + (ref ? '-' + ref : '') + '-' + excelStamp() + '.xlsx', blob);
      showToast('Exported ' + def.appendix + ' to Excel (.xlsx).', 'ok');
    }

    function exportAllFormsWorkbook() {
      const Gx = window.GamExcel || globalThis.GamExcel;
      if (!Gx || !Gx.buildXlsxBlob) {
        showToast('Excel module not loaded. Refresh the page (Ctrl + F5).', 'error');
        return;
      }
      const sheets = [];
      // one combined workbook with one sheet per form + one summary sheet
      formsList.forEach((def) => {
        const state = getActiveStateByFormId(def.id) || def.createInitialState(appState.defaults);
        sheets.push(buildFormSheet(def, state));
      });
      sheets.unshift({
        name: 'Summary',
        titleLines: ['COA GAM Forms System - Workbook Export', 'Exported: ' + new Date().toLocaleString()],
        columns: [
          { key: 'appendix', label: 'Appendix' },
          { key: 'title', label: 'Form Title' },
          { key: 'rows', label: 'Item Rows', type: 'qty' },
          { key: 'total', label: 'Total/Amount', type: 'money' },
        ],
        rows: formsList.map((def) => {
          const s = getActiveStateByFormId(def.id) || {};
          const items = Array.isArray(s.items) ? s.items : [];
          return { appendix: def.appendix, title: def.title, rows: items.length, total: s.grandTotal || s.totalAmount || s.amountDue || s.totalDebit || '' };
        }),
        totalRow: false,
      });
      const blob = Gx.buildXlsxBlob(sheets);
      downloadBlob('coa-gam-forms-workbook-' + excelStamp() + '.xlsx', blob);
      showToast('Exported Excel workbook (' + (sheets.length - 1) + ' forms).', 'ok');
    }

    function exportRecordsExcel() {
      const Gx = window.GamExcel || globalThis.GamExcel;
      if (!Gx || !Gx.buildXlsxBlob) {
        showToast('Excel module not loaded. Refresh the page (Ctrl + F5).', 'error');
        return;
      }
      const f = els.recordsFilterSelect.value;
      const q = els.recordsSearchInput.value.trim().toLowerCase();
      let rows;
      if (appState.dbConnected) {
        rows = appState.dbAllRecords.length ? appState.dbAllRecords : appState.dbRecords;
        rows = rows.filter((r) => (!f || r.form_id === f) && (!q || JSON.stringify(r).toLowerCase().includes(q)))
          .map((r) => ({ label:r.record_label, appendix:r.appendix, title:r.form_title, ref:r.reference_no, party:r.payee_or_party, date:r.record_date, amount:r.total_amount }));
      } else {
        rows = appState.localDrafts
          .filter((d) => KEPT_FORM_IDS.indexOf(d.formId) !== -1)
          .filter((d) => (!f || d.formId === f) && (!q || (d.name||'').toLowerCase().includes(q) || JSON.stringify(d.data||{}).toLowerCase().includes(q)))
          .map((d) => {
            const def = getFormDef(d.formId); const data = d.data || {};
            return { label:d.name, appendix:def?def.appendix:d.formId, title:def?def.title:'', ref:data.reportNo||data.poNo||data.prNo||data.dvNo||data.jevNo||'', party:data.supplier||data.payee||data.officeSection||'', date:data.date||data.periodCovered||d.savedAt||'', amount:data.grandTotal||data.amountDue||data.totalAmount||data.totalDebit||'' };
          });
      }
      const blob = Gx.buildXlsxBlob([{
        name: 'Saved Records',
        titleLines: ['COA GAM System - Saved Records', 'Exported: ' + new Date().toLocaleString()],
        columns: [
          { key:'label', label:'Record Label' },
          { key:'appendix', label:'Appendix' },
          { key:'title', label:'Form Title' },
          { key:'ref', label:'Reference No.' },
          { key:'party', label:'Payee / Party' },
          { key:'date', label:'Date / Period' },
          { key:'amount', label:'Amount', type:'money' },
        ],
        rows,
        totalRow: true,
        totalLabel: 'TOTAL',
      }]);
      downloadBlob('coa-gam-records-' + excelStamp() + '.xlsx', blob);
      showToast('Exported ' + rows.length + ' record(s) to Excel.', 'ok');
    }

    function parseCsvLines(text) {
      const rows = [];
      let row = [];
      let cell = '';
      let inQuotes = false;
      const clean = String(text || '').replace(/^\uFEFF/, '');
      for (let i = 0; i < clean.length; i++) {
        const ch = clean[i];
        if (inQuotes) {
          if (ch === '"' && clean[i + 1] === '"') {
            cell += '"';
            i++;
          } else if (ch === '"') {
            inQuotes = false;
          } else {
            cell += ch;
          }
        } else if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(cell);
          cell = '';
        } else if (ch === '\r' || ch === '\n') {
          if (ch === '\r' && clean[i + 1] === '\n') i++;
          row.push(cell);
          if (row.some((v) => v.trim() !== '')) rows.push(row);
          row = [];
          cell = '';
        } else {
          cell += ch;
        }
      }
      if (cell.length || row.length) {
        row.push(cell);
        if (row.some((v) => v.trim() !== '')) rows.push(row);
      }
      return rows;
    }

    function detectFormIdFromData(obj) {
      if (!obj || typeof obj !== 'object') return null;
      if (obj.poNo || obj.supplier) return 'appendix61';
      if (obj.prNo || obj.officeSection) return 'appendix60';
      if (obj.dvNo || obj.payee || obj.accountingRows) return 'appendix32';

      return null;
    }

    async function exportFullBackup() {
      let exportedRecords = [];
      if (appState.dbConnected) {
        const list = appState.dbAllRecords.length ? appState.dbAllRecords : appState.dbRecords;
        const full = await Promise.all(
          list.map((r) => apiRequest('api/forms.php?id=' + r.id).catch(() => null))
        );
        exportedRecords = full
          .filter((res) => res && res.record)
          .map((res) => ({
            formId: res.record.form_id,
            label: res.record.record_label,
            savedAt: res.record.record_date || res.record.updated_at || '',
            data: res.record.data || {},
          }));
      } else {
        exportedRecords = appState.localDrafts
          .filter((d) => KEPT_FORM_IDS.indexOf(d.formId) !== -1)
          .map((d) => clone(d));
      }

      const payload = {
        type: 'nexus-gam-backup',
        version: 2,
        exportedAt: new Date().toISOString(),
        defaults: appState.defaults,
        statesByForm: appState.statesByForm,
        records: exportedRecords,
      };
      const stamp = new Date().toISOString().slice(0, 10);
      downloadTextFile('nexus-gam-backup-' + stamp + '.json', JSON.stringify(payload, null, 2), 'application/json');
      showToast('Exported full backup (' + exportedRecords.length + ' records & all forms).', 'ok');
    }

    function exportRecordsCsv() {
      const f = els.recordsFilterSelect.value;
      const q = els.recordsSearchInput.value.trim().toLowerCase();
      let rows;
      if (appState.dbConnected) {
        rows = appState.dbRecords.map((r) => ({
          label: r.record_label,
          appendix: r.appendix,
          title: r.form_title,
          ref: r.reference_no,
          party: r.payee_or_party,
          date: r.record_date,
          amount: r.total_amount,
        }));
      } else {
        rows = appState.localDrafts
          .filter((d) => {
            if (KEPT_FORM_IDS.indexOf(d.formId) === -1) return false;
            if (f && d.formId !== f) return false;
            if (!q) return true;
            return (d.name || '').toLowerCase().includes(q) || JSON.stringify(d.data || {}).toLowerCase().includes(q);
          })
          .map((d) => {
            const def = getFormDef(d.formId);
            const data = d.data || {};
            return {
              label: d.name,
              appendix: def ? def.appendix : d.formId,
              title: def ? def.title : '',
              ref: data.reportNo || data.poNo || data.prNo || data.dvNo || data.jevNo || '',
              party: data.supplier || data.payee || data.officeSection || '',
              date: data.date || data.periodCovered || d.savedAt || '',
              amount: data.grandTotal || data.amountDue || data.totalAmount || data.totalDebit || '',
            };
          });
      }

      const header = ['Record Label', 'Appendix', 'Form Title', 'Reference No.', 'Payee / Party', 'Date / Period', 'Amount'];
      const lines = [header.map(csvCell).join(',')].concat(
        rows.map((r) => [r.label, r.appendix, r.title, r.ref, r.party, r.date, r.amount].map(csvCell).join(','))
      );
      const stamp = new Date().toISOString().slice(0, 10);
      downloadTextFile('nexus-gam-records-' + stamp + '.csv', '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8');
      showToast('Exported ' + rows.length + ' record(s) to CSV for Excel.', 'ok');
    }

    async function saveImportedRecordEntry(def, state, label) {
      if (appState.dbConnected) {
        await apiRequest('api/forms.php', {
          method: 'POST',
          body: JSON.stringify({
            form_id: def.id,
            appendix: def.appendix,
            form_title: def.title,
            record_label: label,
            data: state,
          }),
        });
        await fetchDbRecords();
      } else {
        const exists = appState.localDrafts.some((d) => d.formId === def.id && d.name === label);
        if (!exists) {
          appState.localDrafts.unshift({
            name: label,
            formId: def.id,
            savedAt: state.date || new Date().toLocaleDateString(),
            data: clone(state),
          });
          persistLocalDrafts();
        }
      }
    }

    async function importBatchRecords(recordsArray) {
      let importedCount = 0;
      if (appState.dbConnected) {
        const payloadRecords = [];
        recordsArray.forEach((rec) => {
          const fid = rec.formId || rec.form_id;
          const def = getFormDef(fid);
          if (!def) return;
          const state = mergeSampleIntoState(def, rec.data || {});
          const ref = state.reportNo || state.poNo || state.prNo || state.dvNo || state.jevNo || '';
          const party = state.supplier || state.payee || state.officeSection || 'Various Payees';
          const amt = state.grandTotal || state.totalAmount || state.amountDue || state.totalDebit || '0';
          payloadRecords.push({
            form_id: def.id,
            appendix: def.appendix,
            form_title: def.title,
            record_label: rec.label || rec.name || rec.record_label || suggestRecordLabel(def, state),
            reference_no: ref,
            entity_name: state.entityName || '',
            fund_cluster: state.fundCluster || '',
            payee_or_party: party,
            record_date: state.date || state.periodCovered || '',
            total_amount: amt,
            data: state,
          });
        });
        if (payloadRecords.length) {
          const res = await apiRequest('api/seed.php', {
            method: 'POST',
            body: JSON.stringify({ records: payloadRecords }),
          });
          importedCount = Number(res.inserted || 0);
          await fetchDbRecords();
        }
      } else {
        const existingKeys = new Set(
          appState.localDrafts.map((d) => String(d.formId || '') + '|' + String(d.name || ''))
        );
        for (let i = recordsArray.length - 1; i >= 0; i--) {
          const rec = recordsArray[i];
          const fid = rec.formId || rec.form_id;
          const def = getFormDef(fid);
          if (!def) continue;
          const state = mergeSampleIntoState(def, rec.data || {});
          const label = rec.label || rec.name || rec.record_label || suggestRecordLabel(def, state);
          const key = def.id + '|' + label;
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);
          appState.localDrafts.unshift({
            name: label,
            formId: def.id,
            savedAt: rec.savedAt || state.date || new Date().toLocaleDateString(),
            data: state,
          });
          importedCount++;
        }
        if (importedCount > 0) persistLocalDrafts();
      }
      return importedCount;
    }

    if (els.exportExcelBtn) {
      els.exportExcelBtn.addEventListener('click', () => {
        try {
          exportCurrentFormExcel();
        } catch (err) {
          showToast('Excel export failed: ' + err.message, 'error');
        }
      });
    }

    if (els.exportExcelRecordsBtn) {
      els.exportExcelRecordsBtn.addEventListener('click', () => {
        try {
          exportRecordsExcel();
        } catch (err) {
          showToast('Excel export failed: ' + err.message, 'error');
        }
      });
    }

    els.exportJsonBtn.addEventListener('click', () => {
      if (appState.activeFormId === 'dashboard') {
        exportFullBackup().catch((err) => showToast('Export failed: ' + err.message, 'error'));
        return;
      }
      const def = getActiveFormDef();
      const state = getActiveState();
      const payload = {
        formId: def.id,
        appendix: def.appendix,
        title: def.title,
        exportedAt: new Date().toISOString(),
        data: state,
      };
      const refSlug = String(state.reportNo || state.poNo || state.prNo || state.dvNo || state.jevNo || '')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-|-$/g, '');
      const filename = def.id + (refSlug ? '-' + refSlug : '') + '-' + new Date().toISOString().slice(0, 10) + '.json';
      downloadTextFile(filename, JSON.stringify(payload, null, 2), 'application/json');
      showToast('Exported ' + def.appendix + ' (' + def.title + ') as JSON for backup or sharing.', 'ok');
    });

    if (els.exportBackupBtn) {
      els.exportBackupBtn.addEventListener('click', () => {
        exportFullBackup().catch((err) => showToast('Backup export failed: ' + err.message, 'error'));
      });
    }

    if (els.exportCsvBtn) {
      els.exportCsvBtn.addEventListener('click', () => {
        exportRecordsCsv();
      });
    }

    if (els.importRecordsBtn) {
      els.importRecordsBtn.addEventListener('click', () => {
        els.importFileInput.value = '';
        els.importFileInput.click();
      });
    }

    els.importJsonBtn.addEventListener('click', () => {
      if (appState.activeFormId !== 'dashboard' && isCurrentFormLocked()) return;
      els.importFileInput.value = '';
      els.importFileInput.click();
    });

    els.importFileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const isExcel = /\.(xlsx|xlsm|xltx|xltm)$/i.test(file.name);
      const isCsv = /\.csv$/i.test(file.name);
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          let rows = null;
          let text = '';
          if (isExcel) {
            const Gx = window.GamExcel || globalThis.GamExcel;
            if (!Gx || !Gx.parseXlsxFile) throw new Error('Excel module not loaded. Refresh the page (Ctrl + F5).');
            const wb = await Gx.parseXlsxFile(reader.result);
            const sheet = (wb.sheets || []).find((sh) => (sh.rows || []).some((r) => (r || []).some((c) => String(c||'').trim() !== ''))) || (wb.sheets || [])[0];
            rows = (sheet && sheet.rows) ? sheet.rows : [];
          } else {
            text = String(reader.result || '');
          }
          if (rows || isCsv) {
            if (!rows) rows = parseCsvLines(text);
            if (rows.length < 2) throw new Error('File has no data rows.');
            let headerIdx = 0;
            for (let i = 0; i < Math.min(rows.length, 10); i++) {
              const joined = (rows[i] || []).join(' ').toLowerCase();
              if (joined.includes('payee') || joined.includes('amount') || joined.includes('particular') || joined.includes('serial') || joined.includes('description') || joined.includes('check') || joined.includes('quantity')) { headerIdx = i; break; }
            }
            const headers = (rows[headerIdx] || []).map((h) => String(h || '').trim().toLowerCase());
            const bodyRows = rows.slice(headerIdx + 1).filter((r) => {
              const cells = (r || []).map((c) => String(c == null ? '' : c).trim());
              if (!cells.some((c) => c !== '')) return false;
              const first = (cells[0] || '').toLowerCase();
              if (['total / grand total','total','grand total','totals','total / amount','total amount'].includes(first)) return false;
              if (first.startsWith('exported:') || first.startsWith('entity:') || first.startsWith('generated:')) return false;
              return true;
            });

            if (appState.activeFormId === 'dashboard') {
              throw new Error('Open a form first, then import the CSV/Excel data into it.');
            }
            const def = getActiveFormDef();
            const state = getActiveState();
            if (Array.isArray(state.items)) {
              state.items = bodyRows.map((cols) => {
                const row = def.rowFactory();
                Object.keys(row).forEach((key, idx) => {
                  row[key] = cols[idx] !== undefined ? cols[idx] : '';
                });
                return row;
              });
              if (typeof def.recalculate === 'function') def.recalculate(state);
              persistStates();
              renderActiveForm();
              showToast('Imported ' + bodyRows.length + ' CSV row(s) into ' + def.appendix + '.', 'ok');
              return;
            }
            throw new Error('Active form does not accept CSV rows.');
          }

          const parsed = JSON.parse(String(reader.result || ''));

          // 1. Full system backup or records list bundle
          const backupList = Array.isArray(parsed)
            ? parsed
            : Array.isArray(parsed.records)
              ? parsed.records
              : null;

          if (parsed && (parsed.type === 'nexus-gam-backup' || parsed.statesByForm || backupList)) {
            if (parsed.defaults && typeof parsed.defaults === 'object') {
              appState.defaults = Object.assign(appState.defaults, parsed.defaults);
              els.globalEntityName.value = appState.defaults.entityName || '';
              els.globalFundCluster.value = appState.defaults.fundCluster || '';
              persistDefaults();
            }
            if (parsed.statesByForm && typeof parsed.statesByForm === 'object') {
              formsList.forEach((def) => {
                if (parsed.statesByForm[def.id]) {
                  appState.statesByForm[def.id] = mergeSampleIntoState(def, parsed.statesByForm[def.id]);
                  appState.lockedByForm[def.id] = false;
                }
              });
              persistStates();
            }
            const added = backupList ? await importBatchRecords(backupList) : 0;
            renderActiveForm();
            if (!els.recordsModal.hidden) renderRecordsList();
            showToast('Imported backup (' + added + ' new record(s) added to Records).', 'ok');
            return;
          }

          // 2. Single form JSON (wrapped { formId, data } or raw legacy form JSON)
          const rawData = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
          let targetId = parsed.formId && getFormDef(parsed.formId) ? parsed.formId : detectFormIdFromData(rawData);
          if (!targetId && appState.activeFormId !== 'dashboard' && getFormDef(appState.activeFormId)) {
            targetId = appState.activeFormId;
          }
          const def = getFormDef(targetId);
          if (!def) {
            throw new Error('Could not recognize which form this JSON belongs to.');
          }

          const merged = mergeSampleIntoState(def, rawData);
          appState.statesByForm[def.id] = merged;
          appState.lockedByForm[def.id] = false;
          delete appState.loadedRecordByForm[def.id];
          appState.activeFormId = def.id;
          persistStates();
          await saveImportedRecordEntry(def, merged, 'Imported â€” ' + suggestRecordLabel(def, merged));
          renderActiveForm();
          if (!els.recordsModal.hidden) renderRecordsList();
          showToast('Imported into ' + def.appendix + ' and saved to Records.', 'ok');
        } catch (err) {
          showToast('Import failed: ' + err.message, 'error');
        }
      };
            if (isExcel) reader.readAsArrayBuffer(file); else reader.readAsText(file);
    });

    els.recordsBtn.addEventListener('click', () => openRecordsModal(false));
    els.closeRecordsModalBtn.addEventListener('click', () => {
      els.recordsModal.hidden = true;
    });
    els.recordsModal.addEventListener('click', (e) => {
      if (e.target === els.recordsModal) {
        els.recordsModal.hidden = true;
        return;
      }
      const pill = e.target.closest('[data-filter-form]');
      if (pill) {
        els.recordsFilterSelect.value = pill.getAttribute('data-filter-form') || '';
        if (appState.dbConnected) {
          fetchDbRecords().then(renderRecordsList).catch(() => {});
        } else {
          renderRecordsList();
        }
      }
    });

    let searchTimer = null;
    els.recordsSearchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        if (appState.dbConnected) {
          fetchDbRecords().then(renderRecordsList).catch(() => {});
        } else {
          renderRecordsList();
        }
      }, 220);
    });

    els.recordsFilterSelect.addEventListener('change', () => {
      if (appState.dbConnected) {
        fetchDbRecords().then(renderRecordsList).catch(() => {});
      } else {
        renderRecordsList();
      }
    });

    els.saveNewRecordBtn.addEventListener('click', async () => {
      const label = els.recordLabelInput.value.trim();
      if (!label) {
        showToast('Please enter a record label.', 'warn');
        els.recordLabelInput.focus();
        return;
      }
      try {
        await saveNewToDbOrLocal(label);
        renderRecordsList();
        els.updateRecordBtn.hidden = !appState.dbConnected;
        const loaded = appState.loadedRecordByForm[appState.activeFormId];
        if (loaded && loaded.id) {
          els.updateRecordBtn.textContent = 'Update #' + loaded.id;
        }
      } catch (err) {
        showToast('Save failed: ' + err.message, 'error');
      }
    });

    els.updateRecordBtn.addEventListener('click', async () => {
      const label = els.recordLabelInput.value.trim();
      try {
        await updateLoadedInDb(label);
        renderRecordsList();
      } catch (err) {
        showToast('Update failed: ' + err.message, 'error');
      }
    });

    els.seedDbBtn.addEventListener('click', async () => {
      try {
        if (appState.dbConnected) {
          await seedAllSampleDataToDb();
        } else {
          seedLocalSampleRecords();
          renderRecordsList();
          if (appState.activeFormId === 'dashboard') {
            renderDashboard();
          }
        }
      } catch (err) {
        showToast('Seed failed: ' + err.message, 'error');
      }
    });

    els.recordsList.addEventListener('click', async (e) => {
      const loadDbBtn = e.target.closest('[data-load-db]');
      if (loadDbBtn) {
        const id = Number(loadDbBtn.getAttribute('data-load-db'));
        try {
          await loadDbRecord(id);
        } catch (err) {
          showToast('Load failed: ' + err.message, 'error');
        }
        return;
      }

      const delDbBtn = e.target.closest('[data-del-db]');
      if (delDbBtn) {
        const id = Number(delDbBtn.getAttribute('data-del-db'));
        if (!confirm('Delete MySQL record #' + id + '?')) return;
        try {
          await apiRequest('api/forms.php?id=' + id, { method: 'DELETE' });
          Object.keys(appState.loadedRecordByForm).forEach((fid) => {
            if (appState.loadedRecordByForm[fid].id === id) {
              delete appState.loadedRecordByForm[fid];
            }
          });
          await fetchDbRecords();
          updateSaveButtonLabel();
          renderRecordsList();
          showToast('Deleted record #' + id + '.', 'ok');
        } catch (err) {
          showToast('Delete failed: ' + err.message, 'error');
        }
        return;
      }

      const loadLocalBtn = e.target.closest('[data-load-local]');
      if (loadLocalBtn) {
        const idx = Number(loadLocalBtn.getAttribute('data-load-local'));
        const draft = appState.localDrafts[idx];
        if (!draft || !getFormDef(draft.formId)) return;
        const def = getFormDef(draft.formId);
        appState.statesByForm[def.id] = Object.assign(
          def.createInitialState(appState.defaults),
          clone(draft.data)
        );
        appState.lockedByForm[def.id] = false;
        appState.activeFormId = def.id;
        persistStates();
        renderActiveForm();
        els.recordsModal.hidden = true;
        showToast('Loaded local draft.', 'ok');
        return;
      }

      const delLocalBtn = e.target.closest('[data-del-local]');
      if (delLocalBtn) {
        const idx = Number(delLocalBtn.getAttribute('data-del-local'));
        appState.localDrafts.splice(idx, 1);
        persistLocalDrafts();
        renderRecordsList();
        showToast('Deleted local draft.', 'ok');
      }
    });
  }

  function init() {
    populateFilterDropdown();
    loadStorage();
    updateRecordsBadge();
    bindEvents();
    renderActiveForm();
    detectBackend();
  }

  init();
})(window);


