// Paints a laid-out element onto a canvas, so a PNG matches what the page shows. Works offline, with the page's own fonts.
window.PAINT = async (root, scale = 2) => {
  const imgs = new Map(), load = src => { if (!imgs.has(src)) imgs.set(src, new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; })); return imgs.get(src); };
  const got = new Map(), R = root.getBoundingClientRect(), urlOf = s => { const m = /url\("?(.*?)"?\)/.exec(s); return m && m[1]; };
  for (const e of root.querySelectorAll('*')) {
    if (e.tagName === 'IMG') got.set(e, await load(e.src));
    else if (e.tagName === 'svg') { const c = e.cloneNode(true), b = e.getBoundingClientRect(); c.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); c.setAttribute('color', getComputedStyle(e).color); c.setAttribute('width', b.width * scale); c.setAttribute('height', b.height * scale); got.set(e, await load('data:image/svg+xml,' + encodeURIComponent(c.outerHTML))); }
    else { const u = urlOf(getComputedStyle(e).backgroundImage); if (u) got.set(e, await load(u)); }
  }
  const cv = document.createElement('canvas'); cv.width = Math.round(R.width * scale); cv.height = Math.round(R.height * scale); const x = cv.getContext('2d'); x.scale(scale, scale); x.imageSmoothingQuality = 'high';
  const split = s => { const o = []; let d = 0, c = ''; for (const ch of s) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { o.push(c.trim()); c = ''; } else c += ch; } o.push(c.trim()); return o; };
  const box = (r, rad) => { x.beginPath(); rad ? x.roundRect(r.x, r.y, r.w, r.h, rad) : x.rect(r.x, r.y, r.w, r.h); };
  const grad = (s, r) => { const p = split(s.slice(s.indexOf('(') + 1, s.lastIndexOf(')'))); let a = 180; if (/deg$/.test(p[0])) a = parseFloat(p.shift()); a = (a - 90) * Math.PI / 180; const L = (Math.abs(r.w * Math.cos(a)) + Math.abs(r.h * Math.sin(a))) / 2, cx = r.x + r.w / 2, cy = r.y + r.h / 2, g = x.createLinearGradient(cx - Math.cos(a) * L, cy - Math.sin(a) * L, cx + Math.cos(a) * L, cy + Math.sin(a) * L); p.forEach((q, i) => { const m = /\s+([\d.]+)%$/.exec(q); g.addColorStop(m ? Math.min(1, m[1] / 100) : i / (p.length - 1 || 1), m ? q.slice(0, m.index) : q); }); return g; };
  const draw = (im, r, cs) => { const iw = im.naturalWidth, ih = im.naturalHeight, f = cs.backgroundSize, k = f === 'cover' ? Math.max(r.w / iw, r.h / ih) : Math.min(r.w / iw, r.h / ih), w = iw * k, h = ih * k, [px, py] = cs.backgroundPosition.split(' ').map(v => parseFloat(v) / 100); x.drawImage(im, r.x + (r.w - w) * px, r.y + (r.h - h) * py, w, h); };
  const soft = (im, r, n) => { let c = im, w = im.naturalWidth; const step = t => { const d = document.createElement('canvas'); d.width = t; d.height = Math.round(t * im.naturalHeight / im.naturalWidth); const y = d.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(c, 0, 0, d.width, d.height); c = d; }; while (w / 2 > n) { w = Math.round(w / 2); step(w); } step(n); for (let t = n * 2; t < r.w; t *= 2) step(t); const k = Math.max(r.w / c.width, r.h / c.height); x.drawImage(c, r.x + (r.w - c.width * k) / 2, r.y + (r.h - c.height * k) / 2, c.width * k, c.height * k); };
  const text = (n, cs) => { const t = n.data; if (!t.trim()) return; x.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; x.fillStyle = cs.color; x.textBaseline = 'alphabetic'; if ('letterSpacing' in x) x.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing; const m = x.measureText('M'), g = document.createRange(), re = /\S+/g; let w; while ((w = re.exec(t))) { g.setStart(n, w.index); g.setEnd(n, w.index + w[0].length); const l = g.getClientRects(); if (!l.length) continue; const b = l[0]; x.fillText(w[0], b.left - R.left, b.top - R.top + (b.height + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2); } };
  const walk = (e, top) => {
    const cs = getComputedStyle(e), op = Number(cs.opacity); if (cs.display === 'none' || cs.visibility === 'hidden' || !op) return;
    const b = e.getBoundingClientRect(), r = { x: b.left - R.left, y: b.top - R.top, w: b.width, h: b.height }, rad = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.w / 2, r.h / 2);
    if (cs.clipPath !== 'none') return;
    x.save(); x.globalAlpha *= op; const im = got.get(e), bg = cs.backgroundColor;
    if (r.w && r.h) {
      if (e.dataset.glow) { x.save(); x.shadowColor = cs.getPropertyValue('--glow') || '#b04cff'; x.shadowBlur = 50 * scale; x.fillStyle = '#100318'; box(r, rad); x.fill(); x.restore(); }
      if (!/, 0\)$|\/ 0\)$/.test(bg)) { x.fillStyle = bg; box(r, rad); x.fill(); }
      if (cs.overflowX !== 'visible') { box(r, rad); x.clip(); }
      if (cs.backgroundImage.startsWith('linear-gradient')) { x.fillStyle = grad(cs.backgroundImage, r); box(r, rad); x.fill(); }
      else if (im && e.dataset.soft) soft(im, r, Number(e.dataset.soft)); else if (im && (e.tagName === 'IMG' || e.tagName === 'svg')) x.drawImage(im, r.x, r.y, r.w, r.h); else if (im) draw(im, r, cs);
    }
    if (e.tagName !== 'svg') for (const c of e.childNodes) c.nodeType === 3 ? text(c, cs) : c.nodeType === 1 && walk(c);
    if (e.dataset.edge) { x.strokeStyle = e.dataset.edge; x.lineWidth = 1.5; box({ x: r.x + .75, y: r.y + .75, w: r.w - 1.5, h: r.h - 1.5 }, rad); x.stroke(); }
    x.restore();
  };
  walk(root, true);
  return new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('The image could not be created.')), 'image/png'));
};
