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

