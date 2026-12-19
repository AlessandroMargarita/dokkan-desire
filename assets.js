// Game assets read from the user's own folder. Nothing is uploaded: files are opened on demand and shown locally.
(function (root) {
  const A = { src: null, name: '', ic: {}, font: false, on: () => {} };
  const mem = new Map(), idx = new Map(); let busy = 0; const queue = [];
  const PI = { up_g: 'passive_skill_dialog_arrow01', down_r: 'passive_skill_dialog_arrow02', down_y: 'passive_skill_dialog_arrow03', once: 'passive_skill_dialog_icon_01', forever: 'passive_skill_dialog_icon_02', atk_down: 'passive_icon_st_0011', def_down: 'passive_icon_st_0012', stun: 'passive_icon_st_0100', astute: 'passive_icon_st_0102' };
  // small local cache, so images already seen come back without opening the folder again
  const store = (mode, fn) => new Promise(ok => { try { const r = indexedDB.open('officina-assets', 1); r.onupgradeneeded = () => r.result.createObjectStore('a'); r.onerror = () => ok(null); r.onsuccess = () => { const d = r.result, t = d.transaction('a', mode), q = fn(t.objectStore('a')); t.oncomplete = () => { d.close(); ok(q ? q.result : null); }; t.onerror = t.onabort = () => { d.close(); ok(null); }; }; } catch { ok(null); } });
  const getC = async k => { const v = await store('readonly', o => o.get(k)); return v instanceof ArrayBuffer ? new Blob([v], { type: 'image/png' }) : v; }, putC = async (k, v) => { const raw = v instanceof Blob ? await v.arrayBuffer() : v; return store('readwrite', o => o.put(raw, k)); };

  /* where files come from: a folder handle, a dropped folder, or a chosen list */
  const fromHandle = h => ({ async file(p) { try { const s = p.split('/'), f = s.pop(); let d = h; for (const x of s) d = await d.getDirectoryHandle(x); return await (await d.getFileHandle(f)).getFile(); } catch { return null; } }, async dir(p) { try { let d = h; for (const x of p.split('/')) d = await d.getDirectoryHandle(x); return true; } catch { return false; } } });
  const fromEntry = e => ({ file: p => new Promise(ok => e.getFile(p, {}, f => f.file(ok, () => ok(null)), () => ok(null))), dir: p => new Promise(ok => e.getDirectory(p, {}, () => ok(true), () => ok(false))) });
  const fromList = l => { const m = new Map(), dirs = new Set(); for (const f of l) { const p = f.webkitRelativePath.split('/').slice(1).join('/'); m.set(p, f); dirs.add(p.split('/').slice(0, 2).join('/')); dirs.add(p.split('/')[0]); if (p.startsWith('assets/')) dirs.add(p.split('/').slice(0, 3).join('/')); } return { file: async p => m.get(p) || null, dir: async p => dirs.has(p) }; };
  const connect = async (s, name) => {
    let pre = null; for (const x of ['', 'assets/', 'files/', '1- Template/assets/']) if (await s.dir(x + 'character')) { pre = x; break; }
    if (pre === null && name === 'character' && await s.dir('thumb')) pre = '@';
    if (pre === null) throw new Error('This folder has no "character" folder inside. Choose the "assets" folder.');
    A.src = { file: p => s.file(pre === '@' ? p.replace(/^character\//, '') : pre + p) }; A.name = name; idx.clear();
    for (const [k, v] of mem) if (v === null) mem.delete(k);
    await boot(); A.on();
  };
  // loose files, as picked on a phone: the name says where each one belongs; what it holds is kept on the device
  const WHERE = [[/^card_\d+_thumb\.(cpk|png)$/, 'character/thumb/'], [/^\d{7}\.cpk$/, 'character/card/'], [/^label\.cpk$/, 'card_category/'], [/^(character|ingame)\.cpk$/, 'layout/en/image/'], [/^en\.cpk$/, 'fonts/'], [/^anim_00000\.cpk$/, 'outgame/effect/'], [/^sp_effect_b4_00285\.cpk$/, 'ingame/battle/sp_effect/'], [/^(mypage|gasha)\.cpk$/, 'layout/en/image/']], LAYER = /^card_(\d+)_(bg|effect|character)\.png$/, loosef = new Map();
  A.fromFiles = async l => { const ids = new Set(); let n = 0; for (const f of l) { const m = LAYER.exec(f.name), w = WHERE.find(x => x[0].test(f.name)), p = m ? `character/card/${m[1]}/${f.name}` : w && w[1] + f.name; if (!p) continue; n++; loosef.set(p, f); const id = /\d{5,}/.exec(f.name); if (id) ids.add(id[0]); }
    if (!n) throw new Error('None of these files is a game asset I know.'); await connect({ file: async p => loosef.get(p) || null, dir: async p => p === 'character' }, `${loosef.size} files`);
    (async () => { for (const n of ['ball', 'bolt', 'burst', 'beam', 'roar', 'dragon', 'glow', 'ghost']) await A.blob('D:' + n).catch(() => null); for (const i of [...ids].slice(0, 80)) for (const k of 'tbep') await A.blob(`${k}:${i}`).catch(() => null); for (let c = 1; c < 140 && loosef.has('card_category/label.cpk'); c++) await A.blob('c:' + c).catch(() => null); for (const r of [0, 1, 2, 3, 4, 5]) for (const e of [0, 1, 2, 3, 4]) await A.blob(`L:character_thumb_bg/cha_base_0${e}_0${r}.png`).catch(() => null); })(); };
  A.fromList = l => connect(fromList(l), (l[0].webkitRelativePath || '').split('/')[0]);
  // desktop app: the folder is read from disk each time, so edited images show at once
  A.fromDesk = async n => { for (const v of mem.values()) v.then(u => u && URL.revokeObjectURL(u)); mem.clear(); A.ic = {}; await connect(window.DESK.src, n); };
  A.fromHandle = async h => { await connect(fromHandle(h), h.name); putC('handle', h); };
  // called inside a drop event: the folder must be taken before any await
  A.fromDrop = dt => { const it = [...dt.items].find(i => i.kind === 'file'); if (!it) return null; const e = it.webkitGetAsEntry && it.webkitGetAsEntry(); if (!e || !e.isDirectory) return null; if (window.DESK) return window.DESK.d.setAssets(window.DESK.path(it.getAsFile() || dt.files[0])).then(A.fromDesk); const hp = it.getAsFileSystemHandle ? it.getAsFileSystemHandle().catch(() => null) : Promise.resolve(null); return hp.then(h => h && h.kind === 'directory' ? A.fromHandle(h) : connect(fromEntry(e), e.name)); };

  const pack = async p => { if (idx.has(p)) return idx.get(p); const job = (async () => { const f = A.src && await A.src.file(p); if (!f) return null; try { const l = await CPK.list(f), m = new Map(l.map(e => [e.name, e])); return { f, m }; } catch { return null; } })(); idx.set(p, job); if (idx.size > 260) idx.delete(idx.keys().next().value); return job; };
  // desktop app: DokkanDB has the same folders as the game, with each archive already opened. An edited image in the user's folder wins, then the site, then the user's archives
  const site = async p => { const d = root.DESK && root.DESK.d; if (!d || !d.site) return null; try { const b = await d.site(p); return b ? new Blob([b], { type: /png$/.test(p) ? 'image/png' : 'font/otf' }) : null; } catch { return null; } };
  const inside = async (p, name) => { const w = await site(`${p.slice(0, -4)}_folder/${name}`); if (w) return w; const k = await pack(p), e = k && k.m.get(name); return e ? CPK.blob(k.f, e) : null; };
  const loose = async p => { const f = A.src && await A.src.file(p); return f ? f instanceof Blob ? f : new Blob([await f.slice(0, f.size).arrayBuffer()], { type: 'image/png' }) : null; };
  // Dragon Ball pieces cut out of the game's own sheets: file, image, x, y, width, height
  const W = 'outgame/effect/anim_00000.cpk', M = 'layout/en/image/mypage.cpk', CUT = { b1: [W, 'anim_00000-3.png', 259, 131, 114, 114], b2: [W, 'anim_00000-3.png', 260, 249, 114, 114], b3: [W, 'anim_00000-3.png', 377, 131, 114, 114], b4: [W, 'anim_00000-3.png', 384, 2, 114, 114], b5: [W, 'anim_00000-3.png', 260, 367, 114, 114], b6: [W, 'anim_00000-3.png', 2, 389, 114, 114], b7: [W, 'anim_00000-3.png', 120, 389, 114, 114],
    bolt: [W, 'anim_00000-3.png', 0, 0, 252, 251], burst: [W, 'anim_00000-1.png', 530, 147, 442, 480], beam: [W, 'anim_00000-2.png', 634, 149, 146, 514], roar: [W, 'anim_00000-1.png', 0, 2, 514, 726], dragon: ['ingame/battle/sp_effect/sp_effect_b4_00285.cpk', 'en/sp_effect_b4_00285_b_1.png', 2, 2, 822, 652], ghost: [M, 'myp_dragon_1.png'], radar: [M, 'myp_dragon_radar.png'], target: ['layout/en/image/gasha.cpk', 'gas_scouter_target.png'] };
  const sheets = new Map(), sheet = (f, n) => { const k = f + '|' + n; if (!sheets.has(k)) { sheets.set(k, inside(f, n).then(b => b && createImageBitmap(b))); setTimeout(() => sheets.delete(k), 8000); } return sheets.get(k); };
  const cut = async n => { const c = document.createElement('canvas'), big = n === 'ball', d = CUT[big ? 'b4' : n === 'glow' ? 'dragon' : n], i = d && await sheet(d[0], d[1]); if (!i) return null; const [, , x = 0, y = 0, w = i.width, h = i.height] = d, k = big ? 4 : 1; c.width = w * k; c.height = h * k; const g = c.getContext('2d', { willReadFrequently: big }); g.imageSmoothingQuality = 'high';
    if (big) g.filter = 'blur(3px)'; if (n === 'dragon') g.filter = 'brightness(1.95) saturate(1.35)'; if (n === 'glow') { g.filter = 'blur(5px)'; } g.drawImage(i, x, y, w, h, 0, 0, w * k, h * k); g.filter = 'none';
    if (n === 'glow') { g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff1a8'; g.fillRect(0, 0, w, h); }
    if (big) { // the game's ball is small: enlarge it and bring the edges back
      const W4 = w * k, o = g.getImageData(0, 0, W4, W4), b = document.createElement('canvas'); b.width = b.height = W4; const bg = b.getContext('2d', { willReadFrequently: true }); for (let p = 0; p < 2; p++) { bg.clearRect(0, 0, W4, W4); bg.filter = 'blur(6px)'; bg.drawImage(c, 0, 0); const q = bg.getImageData(0, 0, W4, W4).data, s = o.data; for (let j = 0; j < s.length; j += 4) if (s[j + 3] > 200) for (let t = 0; t < 3; t++) s[j + t] = s[j + t] + (s[j + t] - q[j + t]) * .8; g.putImageData(o, 0, 0); } }
    return new Promise(ok => c.toBlob(ok, 'image/png')); };
  const find = async key => { const [k, v] = [key[0], key.slice(2)];
    if (k === 'D') return cut(v); if (k === 'L') return inside('layout/en/image/character.cpk', v); if (k === 'I') return inside('layout/en/image/ingame.cpk', v); if (k === 'F') return inside('fonts/en.cpk', v);
    if (k === 'm') { const n = `thumb_awaken_items_${v.padStart(5, '0')}`; return inside(`item/awaken/en/thumb/${n}.cpk`, n + '.png'); } if (k === 'M') return inside('layout/en/image/item.cpk', `awaken/awaken_thumb_bg/thumb_awaken_${v}.png`);
    if (k === 'c') return inside('card_category/label.cpk', `card_category_label_${v.padStart(4, '0')}_b_on.png`);
    for (const id of v.split('|').filter(Boolean)) for (const i of [...new Set([String(Math.floor(id / 10) * 10), String(id)])]) {
      const n = k === 't' ? `card_${i}_thumb.png` : `card_${i}_${{ b: 'bg', e: 'effect', p: 'character' }[k]}.png`;
      const x = k === 't' ? await loose(`character/thumb/${n}`) || await inside(`character/thumb/card_${i}_thumb.cpk`, n) : await loose(`character/card/${i}/${n}`) || await inside(`character/card/${i}.cpk`, n); if (x) return x;
    } return null; };
  const pump = () => { while (busy < 6 && queue.length) { const j = queue.shift(); busy++; j().finally(() => { busy--; pump(); }); } };
  A.blob = async key => { const k = !window.DESK || key[0] === 'D'; if (k) { const c = await getC(key); if (c) return c; } if (!A.src) return null; const b = await find(key); if (b && k) putC(key, b); return b; };
  A.url = key => { if (!mem.has(key)) mem.set(key, new Promise(ok => { queue.push(async () => { let u = null; try { const b = await A.blob(key); u = b ? URL.createObjectURL(b) : null; } catch (e) { console.warn(e); } if (!u) mem.delete(key); ok(u); }); pump(); })); return mem.get(key); };
  const put = async el => { const k = el.dataset.im, u = await A.url(k); if (el.dataset.im !== k) return; if (u) { el.style.backgroundImage = `url(${u})`; el.classList.add('in1'); } if (u) for (const q of ['.art', '.tilt', '.th', '.cl', '#kj']) { const p = el.closest(q); if (p) p.classList.add('got'); } };
  const io = new IntersectionObserver(l => l.forEach(x => { if (x.isIntersecting) { io.unobserve(x.target); put(x.target); } }), { rootMargin: '160px' });
  A.show = (r, now) => r.querySelectorAll('[data-im]:not([data-s])').forEach(e => { e.dataset.s = 1; now ? put(e) : io.observe(e); });
  A.all = r => Promise.all([...r.querySelectorAll('[data-im]')].map(e => { e.dataset.s = 1; return put(e); }));
  A.intro = async () => { const o = {}; await Promise.all(['ball', 'bolt', 'burst', 'beam', 'roar', 'dragon', 'glow'].map(async n => { o[n] = await A.url('D:' + n); })); return o; };
  // the seven balls and the radar as CSS images, so every part of the page can use them
  const theme = async () => { const r = document.documentElement, l = await Promise.all(['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'radar', 'target'].map(async n => [n, await A.url('D:' + n)])); for (const [n, u] of l) u ? r.style.setProperty('--' + n, `url(${u})`) : r.style.removeProperty('--' + n); r.classList.toggle('dbs', !!l[0][1]); r.classList.toggle('rad', !!l[7][1]); };
  const boot = async () => { theme(); for (const k in PI) { const u = await A.url(`I:battle/skill_dialog/${PI[k]}.png`); if (u) A.ic[k] = u; }
    if (!A.font) try { const b = await A.blob('F:bold.otf'); if (b) { const f = new FontFace('Game', await b.arrayBuffer()); await f.load(); document.fonts.add(f); A.font = true; document.body.classList.add('gf'); } } catch (e) { console.warn(e); } };
  A.start = async () => { if (window.DESK) { const n = await window.DESK.d.lastAssets(); if (n) try { await A.fromDesk(n); } catch (e) { console.warn(e); } return; } await boot(); if (Object.keys(A.ic).length) A.on(); const h = await getC('handle'); if (!h || !h.queryPermission) return; try { if (await h.queryPermission({ mode: 'read' }) === 'granted') await A.fromHandle(h); else A.pending = h; } catch { /* not allowed in this frame */ } A.on(); };
  A.resume = async () => { const h = A.pending; if (!h) return false; if (await h.requestPermission({ mode: 'read' }) !== 'granted') return false; A.pending = null; await A.fromHandle(h); return true; };
  A.forget = async () => { await store('readwrite', o => o.clear()); if (window.DESK) await window.DESK.d.setAssets(null); A.src = null; A.pending = null; A.ic = {}; mem.clear(); A.on(); };
  root.ASSETS = A;
})(window);
