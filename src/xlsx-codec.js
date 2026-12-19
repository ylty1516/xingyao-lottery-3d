/**
 * 星耀年会 3D - 纯本地零依赖 Excel (.xlsx) & CSV/TXT 编解码器
 * 支持：
 * 1. 读取标准 .xlsx（兼容 Microsoft Excel / WPS / Numbers / openpyxl，支持 Store & Deflate 压缩、富文本 sharedStrings、稀疏列）
 * 2. 生成带精美样式的 .xlsx（表头配色、冻结首行、边框、自动中文列宽）
 * 3. 解析 CSV / TXT / 直接粘贴文本（自动识别 UTF-8 / GB18030 编码、表头列映射、引号转义）
 * 4. 导出带 UTF-8 BOM 的 .csv（Windows Excel 直接双击不乱码）
 */
(function (global) {
  'use strict';

  const textEncoder = new TextEncoder();
  const utf8Decoder = new TextDecoder('utf-8', { fatal: false });

  // ==================== CRC-32 ====================
  const CRC_TABLE = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC_TABLE[n] = c >>> 0;
  }

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  // ==================== Pure JS RFC 1951 Inflate ====================
  const LEN_BASE = [
    3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31,
    35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258
  ];
  const LEN_EXTRA = [
    0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2,
    3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0
  ];
  const DIST_BASE = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193,
    257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577
  ];
  const DIST_EXTRA = [
    0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6,
    7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13
  ];
  const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

  function buildHuffmanTable(lengths) {
    let maxBits = 0;
    for (let i = 0; i < lengths.length; i++) {
      if (lengths[i] > maxBits) maxBits = lengths[i];
    }
    if (maxBits === 0) return { maxBits: 0, table: new Int32Array(1) };

    const blCount = new Int32Array(maxBits + 1);
    for (let i = 0; i < lengths.length; i++) {
      if (lengths[i] > 0) blCount[lengths[i]]++;
    }

    const nextCode = new Int32Array(maxBits + 1);
    let code = 0;
    for (let bits = 1; bits <= maxBits; bits++) {
      code = (code + blCount[bits - 1]) << 1;
      nextCode[bits] = code;
    }

    const tableSize = 1 << maxBits;
    const table = new Int32Array(tableSize);
    table.fill(-1);

    for (let sym = 0; sym < lengths.length; sym++) {
      const len = lengths[sym];
      if (len === 0) continue;
      const c = nextCode[len]++;
      // Reverse bits for LSB-first bitstream reading
      let rev = 0;
      for (let b = 0; b < len; b++) {
        rev = (rev << 1) | ((c >>> b) & 1);
      }
      const fillStep = 1 << len;
      const entry = (sym << 5) | len;
      for (let idx = rev; idx < tableSize; idx += fillStep) {
        table[idx] = entry;
      }
    }
    return { maxBits: maxBits, mask: tableSize - 1, table: table };
  }

  const FIXED_LIT_LENGTHS = new Uint8Array(288);
  for (let i = 0; i <= 143; i++) FIXED_LIT_LENGTHS[i] = 8;
  for (let i = 144; i <= 255; i++) FIXED_LIT_LENGTHS[i] = 9;
  for (let i = 256; i <= 279; i++) FIXED_LIT_LENGTHS[i] = 7;
  for (let i = 280; i <= 287; i++) FIXED_LIT_LENGTHS[i] = 8;
  const FIXED_DIST_LENGTHS = new Uint8Array(32);
  FIXED_DIST_LENGTHS.fill(5);
  const FIXED_LIT_TABLE = buildHuffmanTable(FIXED_LIT_LENGTHS);
  const FIXED_DIST_TABLE = buildHuffmanTable(FIXED_DIST_LENGTHS);

  function inflateRaw(src, expectedSize) {
    let pos = 0;
    let bitBuf = 0;
    let bitCount = 0;

    function needBits(n) {
      while (bitCount < n) {
        if (pos >= src.length) {
          bitBuf |= 0;
          bitCount += 8;
        } else {
          bitBuf |= src[pos++] << bitCount;
          bitCount += 8;
        }
      }
    }

    function readBits(n) {
      if (n === 0) return 0;
      needBits(n);
      const val = bitBuf & ((1 << n) - 1);
      bitBuf >>>= n;
      bitCount -= n;
      return val;
    }

    function decodeSym(huff) {
      needBits(huff.maxBits);
      const entry = huff.table[bitBuf & huff.mask];
      if (entry < 0) throw new Error('Invalid Huffman code in XLSX stream');
      const len = entry & 31;
      bitBuf >>>= len;
      bitCount -= len;
      return entry >>> 5;
    }

    let out = new Uint8Array(Math.max(expectedSize || 4096, 1024));
    let outPos = 0;

    function ensureCap(add) {
      if (outPos + add <= out.length) return;
      let newLen = out.length * 2;
      while (newLen < outPos + add) newLen *= 2;
      const next = new Uint8Array(newLen);
      next.set(out.subarray(0, outPos));
      out = next;
    }

    let bfinal = 0;
    while (!bfinal) {
      bfinal = readBits(1);
      const btype = readBits(2);

      if (btype === 0) {
        // Uncompressed block: discard remaining bits in current byte
        const drop = bitCount & 7;
        bitBuf >>>= drop;
        bitCount -= drop;
        // Rewind byte buffer if over-read
        while (bitCount >= 8) {
          pos--;
          bitCount -= 8;
        }
        bitBuf = 0;
        bitCount = 0;
        const len = src[pos] | (src[pos + 1] << 8);
        pos += 4; // skip len & nlen
        ensureCap(len);
        out.set(src.subarray(pos, pos + len), outPos);
        pos += len;
        outPos += len;
      } else if (btype === 1 || btype === 2) {
        let litTable = FIXED_LIT_TABLE;
        let distTable = FIXED_DIST_TABLE;

        if (btype === 2) {
          const hlit = readBits(5) + 257;
          const hdist = readBits(5) + 1;
          const hclen = readBits(4) + 4;
          const clLens = new Uint8Array(19);
          for (let i = 0; i < hclen; i++) {
            clLens[CL_ORDER[i]] = readBits(3);
          }
          const clTable = buildHuffmanTable(clLens);
          const total = hlit + hdist;
          const lengths = new Uint8Array(total);
          let idx = 0;
          while (idx < total) {
            const sym = decodeSym(clTable);
            if (sym < 16) {
              lengths[idx++] = sym;
            } else if (sym === 16) {
              const rep = readBits(2) + 3;
              const prev = idx > 0 ? lengths[idx - 1] : 0;
              for (let r = 0; r < rep && idx < total; r++) lengths[idx++] = prev;
            } else if (sym === 17) {
              const rep = readBits(3) + 3;
              for (let r = 0; r < rep && idx < total; r++) lengths[idx++] = 0;
            } else if (sym === 18) {
              const rep = readBits(7) + 11;
              for (let r = 0; r < rep && idx < total; r++) lengths[idx++] = 0;
            }
          }
          litTable = buildHuffmanTable(lengths.subarray(0, hlit));
          distTable = buildHuffmanTable(lengths.subarray(hlit));
        }

        while (true) {
          const sym = decodeSym(litTable);
          if (sym < 256) {
            ensureCap(1);
            out[outPos++] = sym;
          } else if (sym === 256) {
            break;
          } else {
            const lenIdx = sym - 257;
            const length = LEN_BASE[lenIdx] + readBits(LEN_EXTRA[lenIdx]);
            const distSym = decodeSym(distTable);
            const dist = DIST_BASE[distSym] + readBits(DIST_EXTRA[distSym]);
            ensureCap(length);
            for (let i = 0; i < length; i++) {
              out[outPos] = out[outPos - dist];
              outPos++;
            }
          }
        }
      } else {
        throw new Error('Unsupported DEFLATE block type: ' + btype);
      }
    }

    return out.subarray(0, outPos);
  }

  // ==================== ZIP Reader & Writer ====================
  function readZip(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Find EOCD signature 0x06054b50 from end
    let eocdOffset = -1;
    const minOffset = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minOffset; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset < 0) {
      throw new Error('无效的 .xlsx 文件（未找到 ZIP 索引）');
    }

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);

    const files = Object.create(null);
    let ptr = cdOffset;

    for (let i = 0; i < totalEntries; i++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) break;
      const method = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const uncompSize = view.getUint32(ptr + 24, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localHeaderOffset = view.getUint32(ptr + 42, true);

      const nameBytes = bytes.subarray(ptr + 46, ptr + 46 + nameLen);
      const fileName = utf8Decoder.decode(nameBytes).replace(/\\/g, '/');

      ptr += 46 + nameLen + extraLen + commentLen;

      if (fileName.endsWith('/')) continue;

      // Read local file header to find exact data offset
      if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue;
      const localNameLen = view.getUint16(localHeaderOffset + 26, true);
      const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const rawData = bytes.subarray(dataStart, dataStart + compSize);

      if (method === 0) {
        files[fileName] = rawData;
      } else if (method === 8) {
        files[fileName] = inflateRaw(rawData, uncompSize);
      } else {
        throw new Error('不支持的 ZIP 压缩方式: ' + method);
      }
    }

    return files;
  }

  function writeZip(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    const now = new Date();
    const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff;
    const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const nameBytes = textEncoder.encode(entry.name);
      const dataBytes = typeof entry.data === 'string' ? textEncoder.encode(entry.data) : entry.data;
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      // Local file header (30 + nameLen)
      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);      // version needed
      lv.setUint16(6, 0x0800, true);  // UTF-8 filename flag
      lv.setUint16(8, 0, true);       // method 0 = Store
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      // Central directory header (46 + nameLen)
      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);      // version made by
      cv.setUint16(6, 20, true);      // version needed
      cv.setUint16(8, 0x0800, true);  // UTF-8 filename flag
      cv.setUint16(10, 0, true);      // method 0 = Store
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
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
      ch.set(nameBytes, 46);

      centralParts.push(ch);
      offset += lh.length + dataBytes.length;
    }

    let cdSize = 0;
    for (let i = 0; i < centralParts.length; i++) cdSize += centralParts[i].length;

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + cdSize + 22;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (let i = 0; i < localParts.length; i++) {
      out.set(localParts[i], pos);
      pos += localParts[i].length;
    }
    for (let i = 0; i < centralParts.length; i++) {
      out.set(centralParts[i], pos);
      pos += centralParts[i].length;
    }
    out.set(eocd, pos);
    return out;
  }

  // ==================== XML Helpers ====================
  function decodeXmlEntities(str) {
    if (!str) return '';
    return str
      .replace(/&#x([0-9a-fA-F]+);/g, function (_, hex) {
        return String.fromCodePoint(parseInt(hex, 16));
      })
      .replace(/&#(\d+);/g, function (_, dec) {
        return String.fromCodePoint(parseInt(dec, 10));
      })
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  function escapeXml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function colLettersToIndex(letters) {
    let idx = 0;
    for (let i = 0; i < letters.length; i++) {
      idx = idx * 26 + (letters.charCodeAt(i) - 64);
    }
    return idx - 1;
  }

  function indexToColLetters(index) {
    let s = '';
    let n = index + 1;
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  // ==================== XLSX Reader ====================
  function parseSharedStrings(xml) {
    const list = [];
    const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let m;
    while ((m = siRegex.exec(xml)) !== null) {
      const siBody = m[1];
      let text = '';
      const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
      let tm;
      while ((tm = tRegex.exec(siBody)) !== null) {
        text += decodeXmlEntities(tm[1]);
      }
      list.push(text);
    }
    return list;
  }

  function findFirstSheetPath(files) {
    if (files['xl/workbook.xml'] && files['xl/_rels/workbook.xml.rels']) {
      const wbXml = utf8Decoder.decode(files['xl/workbook.xml']);
      const relsXml = utf8Decoder.decode(files['xl/_rels/workbook.xml.rels']);
      const sheetMatch = /<sheet\b[^>]*r:id="([^"]+)"/.exec(wbXml);
      if (sheetMatch) {
        const rid = sheetMatch[1];
        const relRegex = /<Relationship\b[^>]*>/g;
        let rm;
        while ((rm = relRegex.exec(relsXml)) !== null) {
          const tag = rm[0];
          const idM = /\bId="([^"]+)"/.exec(tag);
          const targetM = /\bTarget="([^"]+)"/.exec(tag);
          if (idM && targetM && idM[1] === rid) {
            let target = targetM[1].replace(/^\/+/, '');
            if (!target.startsWith('xl/')) target = 'xl/' + target;
            if (files[target]) return target;
          }
        }
      }
    }
    if (files['xl/worksheets/sheet1.xml']) return 'xl/worksheets/sheet1.xml';
    const keys = Object.keys(files).filter(function (k) {
      return /^xl\/worksheets\/sheet\d+\.xml$/i.test(k);
    }).sort();
    return keys[0] || null;
  }

  function parseXlsxRows(arrayBuffer) {
    const files = readZip(arrayBuffer);
    const sharedStrings = files['xl/sharedStrings.xml']
      ? parseSharedStrings(utf8Decoder.decode(files['xl/sharedStrings.xml']))
      : [];

    const sheetPath = findFirstSheetPath(files);
    if (!sheetPath || !files[sheetPath]) {
      throw new Error('未在 Excel 文件中找到有效工作表');
    }

    const sheetXml = utf8Decoder.decode(files[sheetPath]);
    const rows = [];
    const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
    let rm;

    while ((rm = rowRegex.exec(sheetXml)) !== null) {
      const rowXml = rm[1];
      const cells = [];
      let autoCol = 0;
      const cellRegex = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let cm;

      while ((cm = cellRegex.exec(rowXml)) !== null) {
        const attrs = cm[1] || '';
        const body = cm[2] || '';
        const refM = /\br="([A-Z]+)\d+"/i.exec(attrs);
        const colIdx = refM ? colLettersToIndex(refM[1].toUpperCase()) : autoCol;
        autoCol = colIdx + 1;

        const typeM = /\bt="([^"]+)"/.exec(attrs);
        const cellType = typeM ? typeM[1] : '';
        let val = '';

        if (cellType === 's') {
          const vm = /<v>([\s\S]*?)<\/v>/.exec(body);
          if (vm) {
            const idx = parseInt(vm[1].trim(), 10);
            val = sharedStrings[idx] != null ? sharedStrings[idx] : '';
          }
        } else if (cellType === 'inlineStr') {
          const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
          let tm;
          while ((tm = tRegex.exec(body)) !== null) {
            val += decodeXmlEntities(tm[1]);
          }
        } else if (cellType === 'b') {
          const vm = /<v>([\s\S]*?)<\/v>/.exec(body);
          val = vm && vm[1].trim() === '1' ? 'TRUE' : 'FALSE';
        } else {
          const vm = /<v>([\s\S]*?)<\/v>/.exec(body);
          if (vm) {
            val = decodeXmlEntities(vm[1]);
          } else {
            const tm = /<t\b[^>]*>([\s\S]*?)<\/t>/.exec(body);
            if (tm) val = decodeXmlEntities(tm[1]);
          }
        }

        while (cells.length < colIdx) cells.push('');
        cells[colIdx] = String(val).trim();
      }

      if (cells.some(function (c) { return c !== ''; })) {
        rows.push(cells);
      }
    }

    return rows;
  }

  // ==================== XLSX Styled Writer ====================
  function calcDisplayWidth(str) {
    let w = 0;
    const s = String(str == null ? '' : str);
    for (let i = 0; i < s.length; i++) {
      const code = s.charCodeAt(i);
      w += code > 127 ? 2.1 : 1.08;
    }
    return w;
  }

  function buildXlsxBytes(sheetName, headers, dataRows) {
    const safeSheet = escapeXml((sheetName || '名单').slice(0, 31));
    const allRows = [headers].concat(dataRows || []);
    const colCount = headers.length;

    // Auto-calculate comfortable column widths (Chinese double-width aware)
    const colWidths = [];
    for (let c = 0; c < colCount; c++) {
      let maxW = calcDisplayWidth(headers[c]) + 4;
      for (let r = 0; r < dataRows.length; r++) {
        const w = calcDisplayWidth(dataRows[r][c]) + 3;
        if (w > maxW) maxW = w;
      }
      colWidths.push(Math.min(48, Math.max(11, Math.ceil(maxW))));
    }

    // Build shared strings table for crisp compatibility
    const ssMap = new Map();
    const ssList = [];
    function internString(val) {
      const s = String(val == null ? '' : val);
      if (ssMap.has(s)) return ssMap.get(s);
      const idx = ssList.length;
      ssList.push(s);
      ssMap.set(s, idx);
      return idx;
    }

    let sheetRowsXml = '';
    for (let r = 0; r < allRows.length; r++) {
      const row = allRows[r];
      const rowNum = r + 1;
      const isHeader = r === 0;
      const styleId = isHeader ? 1 : (r % 2 === 0 ? 3 : 2);
      const heightAttr = isHeader ? ' ht="26" customHeight="1"' : ' ht="21" customHeight="1"';
      sheetRowsXml += '<row r="' + rowNum + '"' + heightAttr + '>';
      for (let c = 0; c < colCount; c++) {
        const cellRef = indexToColLetters(c) + rowNum;
        const raw = row[c] == null ? '' : row[c];
        if (!isHeader && typeof raw === 'number' && Number.isFinite(raw)) {
          sheetRowsXml += '<c r="' + cellRef + '" s="' + styleId + '"><v>' + raw + '</v></c>';
        } else {
          const sIdx = internString(raw);
          sheetRowsXml += '<c r="' + cellRef + '" t="s" s="' + styleId + '"><v>' + sIdx + '</v></c>';
        }
      }
      sheetRowsXml += '</row>';
    }

    let colsXml = '<cols>';
    for (let c = 0; c < colWidths.length; c++) {
      colsXml += '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + colWidths[c] + '" customWidth="1"/>';
    }
    colsXml += '</cols>';

    const lastRef = indexToColLetters(Math.max(0, colCount - 1)) + Math.max(1, allRows.length);

    const contentTypesXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
      '</Types>';

    const relsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>';

    const workbookXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="' + safeSheet + '" sheetId="1" r:id="rId1"/></sheets>' +
      '</workbook>';

    const wbRelsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>' +
      '</Relationships>';

    const stylesXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="2">' +
      '<font><sz val="11"/><color rgb="FF1F2937"/><name val="Microsoft YaHei"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FFFFF7E0"/><name val="Microsoft YaHei"/></font>' +
      '</fonts>' +
      '<fills count="4">' +
      '<fill><patternFill patternType="none"/></fill>' +
      '<fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF8B1A24"/><bgColor indexed="64"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFBF2"/><bgColor indexed="64"/></patternFill></fill>' +
      '</fills>' +
      '<borders count="2">' +
      '<border><left/><right/><top/><bottom/><diagonal/></border>' +
      '<border>' +
      '<left style="thin"><color rgb="FFE5E7EB"/></left>' +
      '<right style="thin"><color rgb="FFE5E7EB"/></right>' +
      '<top style="thin"><color rgb="FFE5E7EB"/></top>' +
      '<bottom style="thin"><color rgb="FFE5E7EB"/></bottom>' +
      '<diagonal/>' +
      '</border>' +
      '</borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="4">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
      '</cellXfs>' +
      '</styleSheet>';

    let ssXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="' + ssList.length + '" uniqueCount="' + ssList.length + '">';
    for (let i = 0; i < ssList.length; i++) {
      ssXml += '<si><t xml:space="preserve">' + escapeXml(ssList[i]) + '</t></si>';
    }
    ssXml += '</sst>';

    const sheetXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<dimension ref="A1:' + lastRef + '"/>' +
      '<sheetViews><sheetView tabSelected="1" workbookViewId="0">' +
      '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
      '</sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="21"/>' +
      colsXml +
      '<sheetData>' + sheetRowsXml + '</sheetData>' +
      '</worksheet>';

    return writeZip([
      { name: '[Content_Types].xml', data: contentTypesXml },
      { name: '_rels/.rels', data: relsXml },
      { name: 'xl/workbook.xml', data: workbookXml },
      { name: 'xl/_rels/workbook.xml.rels', data: wbRelsXml },
      { name: 'xl/styles.xml', data: stylesXml },
      { name: 'xl/sharedStrings.xml', data: ssXml },
      { name: 'xl/worksheets/sheet1.xml', data: sheetXml }
    ]);
  }

  // ==================== CSV / TXT Smart Decoder & Roster Mapper ====================
  function decodeBytesSmart(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    // Check UTF-8 BOM
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      return utf8Decoder.decode(bytes.subarray(3));
    }
    // Check UTF-16 LE/BE BOM
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
      return new TextDecoder('utf-16le').decode(bytes.subarray(2));
    }
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    }
    // Try strict UTF-8 first, fallback to GB18030 for Windows Excel CSVs
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (e) {
      try {
        return new TextDecoder('gb18030', { fatal: false }).decode(bytes);
      } catch (e2) {
        return utf8Decoder.decode(bytes);
      }
    }
  }

  function parseCsvLine(line, delimiter) {
    const cells = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"') {
          if (line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          cur += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          cells.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
    }
    cells.push(cur.trim());
    return cells;
  }

  function parseTextToRows(text) {
    const clean = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const lines = clean.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    if (!lines.length) return [];

    // Detect delimiter across first 5 lines
    const sample = lines.slice(0, 5).join('\n');
    let delimiter = null;
    if (sample.indexOf('\t') >= 0) delimiter = '\t';
    else if (sample.indexOf(',') >= 0) delimiter = ',';
    else if (sample.indexOf('，') >= 0) delimiter = '，';
    else if (sample.indexOf(';') >= 0) delimiter = ';';
    else if (sample.indexOf('|') >= 0) delimiter = '|';

    return lines.map(function (line) {
      if (delimiter === ',' || delimiter === ';') {
        return parseCsvLine(line, delimiter);
      }
      if (delimiter) {
        return line.split(delimiter).map(function (s) { return s.trim(); });
      }
      // Split by multiple spaces if present, otherwise single column
      if (/\s{2,}/.test(line)) {
        return line.split(/\s{2,}/).map(function (s) { return s.trim(); });
      }
      if (line.indexOf(' ') >= 0) {
        return line.split(/\s+/).map(function (s) { return s.trim(); });
      }
      return [line];
    });
  }

  function rowsToParticipants(rows, options) {
    const dedupe = !options || options.dedupe !== false;
    if (!rows || !rows.length) return [];

    let nameCol = 0;
    let deptCol = 1;
    let empNoCol = 2;
    let startRow = 0;

    // Detect header row intelligently
    const firstRow = rows[0].map(function (c) { return String(c || '').trim().toLowerCase(); });
    const headerPattern = /^(姓名|名字|员工姓名|员工|人员|参与者|name|full\s*name|employee)$/;
    const deptPattern = /^(部门|团队|小组|中心|事业部|dept|department|team)$/;
    const idPattern = /^(工号|员工编号|编号|学号|手机号|号码|id|emp\s*no|employee\s*id|no\.?|code)$/;

    let matchedHeader = false;
    let foundName = -1, foundDept = -1, foundId = -1;
    for (let c = 0; c < firstRow.length; c++) {
      const h = firstRow[c];
      if (foundName < 0 && headerPattern.test(h)) { foundName = c; matchedHeader = true; }
      else if (foundDept < 0 && deptPattern.test(h)) { foundDept = c; matchedHeader = true; }
      else if (foundId < 0 && idPattern.test(h)) { foundId = c; matchedHeader = true; }
    }

    if (matchedHeader) {
      startRow = 1;
      nameCol = foundName >= 0 ? foundName : 0;
      deptCol = foundDept >= 0 ? foundDept : (nameCol === 0 ? 1 : 0);
      empNoCol = foundId >= 0 ? foundId : -1;
      if (empNoCol < 0) {
        for (let c = 0; c < firstRow.length; c++) {
          if (c !== nameCol && c !== deptCol) { empNoCol = c; break; }
        }
      }
    } else if (firstRow.length >= 2) {
      // Heuristic: if col 0 looks like an employee ID (e.g. QZ-001 or pure digits) and col 1 looks like Chinese name
      const sample0 = String(rows[0][0] || '').trim();
      const sample1 = String(rows[0][1] || '').trim();
      if (/^[A-Za-z0-9_-]{3,}$/.test(sample0) && /[\u4e00-\u9fa5]{2,4}/.test(sample1)) {
        empNoCol = 0;
        nameCol = 1;
        deptCol = 2;
      }
    }

    const seen = new Set();
    const list = [];
    for (let r = startRow; r < rows.length; r++) {
      const row = rows[r];
      const name = String((row[nameCol] != null ? row[nameCol] : '') || '').trim();
      if (!name) continue;
      const dept = deptCol >= 0 && row[deptCol] != null ? String(row[deptCol]).trim() : '';
      const empNo = empNoCol >= 0 && row[empNoCol] != null ? String(row[empNoCol]).trim() : '';

      const dedupeKey = (empNo ? empNo.toLowerCase() + '|' : '') + name.toLowerCase() + '|' + dept.toLowerCase();
      if (dedupe && seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      list.push({
        id: 'p_' + (list.length + 1) + '_' + Math.random().toString(36).slice(2, 7),
        name: name,
        dept: dept || '未分组',
        empNo: empNo || ('NO-' + String(list.length + 1).padStart(3, '0'))
      });
    }

    return list;
  }

  function buildCsvString(headers, dataRows) {
    function csvCell(val) {
      const s = String(val == null ? '' : val);
      if (/[",\r\n]/.test(s)) {
        return '"' + s.replace(/"/g, '""') + '"';
      }
      return s;
    }
    const lines = [headers.map(csvCell).join(',')];
    for (let i = 0; i < dataRows.length; i++) {
      lines.push(dataRows[i].map(csvCell).join(','));
    }
    return '\uFEFF' + lines.join('\r\n');
  }

  global.XY_XLSX = {
    parseXlsxRows: parseXlsxRows,
    buildXlsxBytes: buildXlsxBytes,
    decodeBytesSmart: decodeBytesSmart,
    parseTextToRows: parseTextToRows,
    rowsToParticipants: rowsToParticipants,
    buildCsvString: buildCsvString,
    writeZip: writeZip,
    readZip: readZip
  };
})(typeof window !== 'undefined' ? window : globalThis);
