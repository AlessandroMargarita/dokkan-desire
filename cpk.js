// Reads CRI CPK archives (the container used for the game's assets) straight from a File, without loading all of it.
(function (root) {
  const td = new TextDecoder('utf-8');
  // @UTF table -> rows
  const utf = (u8, base = 0) => {
    const v = new DataView(u8.buffer, u8.byteOffset + base, u8.byteLength - base);
    if (v.getUint32(0) !== 0x40555446) throw new Error('not an @UTF table');
    const o = 8, rowsAt = v.getUint16(o + 2) + o, strAt = v.getUint32(o + 4) + o, datAt = v.getUint32(o + 8) + o, nc = v.getUint16(o + 16), rl = v.getUint16(o + 18), nr = v.getUint32(o + 20);
    const str = p => { let e = strAt + p; while (v.getUint8(e)) e++; return td.decode(u8.subarray(base + strAt + p, base + e)); };
    const val = (t, p) => { switch (t) { case 0: return [v.getUint8(p), 1]; case 1: return [v.getInt8(p), 1]; case 2: return [v.getUint16(p), 2]; case 3: return [v.getInt16(p), 2]; case 4: return [v.getUint32(p), 4]; case 5: return [v.getInt32(p), 4]; case 6: case 7: return [Number(v.getBigUint64(p)), 8]; case 8: return [v.getFloat32(p), 4]; case 9: return [v.getFloat64(p), 8]; case 10: return [str(v.getUint32(p)), 4]; case 11: return [[v.getUint32(p) + datAt, v.getUint32(p + 4)], 8]; } throw new Error('column type ' + t); };
    const cols = []; let p = o + 24;
    for (let i = 0; i < nc; i++) { let f = v.getUint8(p); p++; if (!f) { p += 3; f = v.getUint8(p); p++; } const c = { name: str(v.getUint32(p)), t: f & 15, s: f & 0xf0 }; p += 4; if (c.s === 0x30) { const [x, n] = val(c.t, p); c.k = x; p += n; } cols.push(c); }
    const rows = [];
    for (let r = 0; r < nr; r++) { let q = rowsAt + r * rl; const row = {}; for (const c of cols) { if (c.s === 0x30) row[c.name] = c.k; else if (c.s === 0x50) { const [x, n] = val(c.t, q); row[c.name] = x; q += n; } else row[c.name] = null; } rows.push(row); }
    return rows;
  };
  // CRILAYLA decompression (used by a few files inside the archives)
  const layla = u => {
    const v = new DataView(u.buffer, u.byteOffset, u.byteLength), size = v.getUint32(8, true), hd = v.getUint32(12, true), out = new Uint8Array(size + 256);
    out.set(u.subarray(16 + hd, 16 + hd + 256)); let ip = 16 + hd - 1, pool = 0, left = 0;
    const bits = n => { let o = 0, got = 0; while (got < n) { if (!left) { pool = u[ip--]; left = 8; } const k = Math.min(left, n - got); o = (o << k) | ((pool >> (left - k)) & ((1 << k) - 1)); left -= k; got += k; } return o; };
    const end = 256 + size - 1, lv = [2, 3, 5, 8]; let w = 0;
    while (w < size) {
      if (bits(1)) { let b = end - w + bits(13) + 3, len = 3, i = 0, x; for (; i < 4; i++) { x = bits(lv[i]); len += x; if (x !== (1 << lv[i]) - 1) break; } if (i === 4) do { x = bits(8); len += x; } while (x === 255); for (let j = 0; j < len && w < size; j++) { out[end - w] = out[b--]; w++; } }
      else { out[end - w] = bits(8); w++; }
    }
    return out;
  };
  const part = async (f, a, n) => new Uint8Array(await f.slice(a, a + n).arrayBuffer());
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
  const list = async f => {
    const h = await part(f, 0, 2048); if (td.decode(h.subarray(0, 3)) !== 'CPK') throw new Error('not a CPK file');
    const H = utf(h, 16)[0], toc = H.TocOffset, t = await part(f, toc, H.TocSize + 16), add = H.ContentOffset ? Math.min(H.ContentOffset, toc) : toc;
    return utf(t, 16).map(r => ({ name: (r.DirName ? r.DirName + '/' : '') + r.FileName, at: r.FileOffset + add, size: r.FileSize, full: r.ExtractSize }));
  };
  const read = async (f, e) => { const b = await part(f, e.at, e.size); return e.full > e.size || td.decode(b.subarray(0, 8)) === 'CRILAYLA' ? layla(b) : b; };
  const blob = async (f, e) => new Blob([await read(f, e)], { type: MIME[e.name.split('.').pop().toLowerCase()] || '' });
  const CPK = { list, read, blob };
  if (typeof module !== 'undefined') module.exports = CPK; else root.CPK = CPK;
})(typeof window !== 'undefined' ? window : globalThis);
