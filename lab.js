// Calculators and random ideas. No interface here: plain functions, so they can be tested alone.
(root => {
  const n = v => { const x = Number(v); return Number.isFinite(x) ? x : 0; }, fl = x => Math.floor(x + 1e-6), ce = x => Math.ceil(x - 1e-6), L = {};

  /* ---------- damage, in the order the game uses: each group adds up inside, then multiplies, rounding down at every step ---------- */
  const chain = base => { const s = [{ l: 'Base', v: fl(n(base)) }]; return { s, get v() { return s[s.length - 1].v; }, mul(l, pct, up) { const p = n(pct); if (p) s.push({ l, x: 1 + p / 100, v: (up ? ce : fl)(this.v * (1 + p / 100)) }); return this; }, by(l, pct, up) { s.push({ l, x: pct / 100, v: (up ? ce : fl)(this.v * pct / 100) }); return this; } }; };
  const groups = (c, i) => c.mul('Leader Skills', n(i.lead) + n(i.friend)).mul('Passive, start of turn', i.sot).mul('Link Skills', i.links).mul('Active Skill', i.act).mul('Domain', i.field).mul('Items and Support Memories', i.items);
  L.KIND = { u: 'Ultra Super Attack', s: 'Super Attack', n: 'Normal attack' };
  // Ki multiplier between 12 and 24 Ki is a straight line
  L.ki = (ki, k12, k24) => { ki = Math.max(12, Math.min(24, n(ki))); return n(k12) + (ki - 12) * ((n(k24) || n(k12)) - n(k12)) / 12; };
  L.atk = i => {
    const c = groups(chain(i.base), i), turn = c.v, out = []; let up = n(i.stacks);
    (i.seq || ['s']).forEach((k, j) => {
      const b = chain(turn), ki = j ? n(i.ki12) : L.ki(i.ki, i.ki12, i.ki24), a = i[k] || {}; b.s[0].l = 'ATK shown at the start of turn';
      b.by(`Ki multiplier, ${j ? 12 : n(i.ki)} Ki`, ki, 1).mul('Passive, when attacking', i.atkb);
      if (k !== 'n') up += n(a.raise); const m = (k === 'n' ? 100 : n(a.mul) + n(a.boost) + 5 * n(i.hipo)) + up; b.by(k === 'n' ? 'ATK raises already active' : 'Super Attack', m); out.push({ k, s: b.s, m, up, v: b.v });
    }); return { s: c.s, turn, out, total: out.reduce((a, x) => a + x.v, 0) };
  };
  L.def = i => {
    const c = groups(chain(i.base), i), turn = c.v, out = []; let up = n(i.stacks);
    const add = (l, k) => { const b = chain(turn); b.s[0].l = 'DEF shown at the start of turn'; b.mul(k === '' ? 'Passive, when attacked' : 'Passive, when attacked and attacking', n(i.recv) + (k === '' ? 0 : n(i.atkb))).mul('Super Attack raises', up); out.push({ k, l, s: b.s, up, v: b.v }); };
    add('Before attacking', ''); (i.seq || ['s']).forEach((k, j) => { if (k !== 'n') up += n((i[k] || {}).raise); add(`After attack ${j + 1}`, k); }); return { s: c.s, turn, out };
  };
  // type multiplier and guard multiplier of each matchup
  L.MATCH = { dis: ['Enemy has Type advantage', 1.5, 1.25], neu: ['Neutral Type', 1.15, 1], adv: ['You have Type advantage', 1, .9] };
  // AGL 0, TEQ 1, INT 2, STR 3, PHY 4: each beats the next one in this list
  L.WHEEL = { 0: 3, 3: 4, 4: 2, 2: 1, 1: 0 };
  L.match = (me, foe) => L.WHEEL[me] === foe ? 'adv' : L.WHEEL[foe] === me ? 'dis' : 'neu';
  L.hit = i => {
    const s = [], push = (l, x, v) => s.push({ l, x, v }), sup = !!n(i.sa) && n(i.mul) !== 100 || !!i.isSa, noDown = !!n(i.nodown); let v = n(i.atk); push('Enemy ATK', null, v);
    if (n(i.up)) { v *= 1 + n(i.up) / 100; push('Its own ATK boosts', 1 + n(i.up) / 100, v); }
    const m = (sup ? n(i.mul) : 100) - (noDown ? 0 : n(i.dsa)); v *= m / 100; push(sup ? 'Super Attack' : 'Normal attack', m / 100, v);
    if (n(i.crit)) { v *= 1.5; push('Critical hit', 1.5, v); }
    if (n(i.ditem)) { const x = 1 - n(i.ditem) / 100; v *= x; push('ATK lowered by items', x, v); } if (n(i.dpas) && !noDown) { const x = 1 - n(i.dpas) / 100; v *= x; push('ATK lowered by passives', x, v); }
    if (n(i.dr)) { const x = Math.max(0, 1 - n(i.dr) / 100); v *= x; push('Damage reduction', x, v); } if (n(i.drn) && !sup) { const x = Math.max(0, 1 - n(i.drn) / 100); v *= x; push('Damage reduction, normal attacks', x, v); }
    const M = L.match(n(i.me), n(i.foe)), same = n(i.cls) === n(i.fcls), gd = !!n(i.guard), lv = Math.max(0, Math.min(15, n(i.tdb))); let t = gd ? .8 : L.MATCH[M][same ? 2 : 1]; if (M === 'adv') t -= lv / 100;
    v *= t; push(`${gd ? 'Guard' : L.MATCH[M][0]}, ${same ? 'same' : 'opposite'} Class`, +t.toFixed(4), v); const g = gd || M === 'adv' ? .5 : 1, df = fl(n(i.def) * (1 - Math.min(100, n(i.ddef)) / 100)), end = r => Math.max(0, fl((v * r - df) * g)), r = n(i.roll) || 1.015;
    push('Random roll', r, v * r); push('Minus your DEF', null, v * r - df); if (g !== 1) push('Guard halves the rest', g, (v * r - df) * g);
    return { s, v: end(r), min: end(1), max: end(1.03), need: Math.max(0, ce(v * 1.03 / (1 - Math.min(99, n(i.ddef)) / 100))), g, t, M };
  };
  // damage tiers: base and gain per Super Attack level, plus the level 20 bonus of LR cards
  L.TIER = [['Low', 30, 10], ['Damage', 70, 10], ['Huge', 100, 10], ['Extreme', 120, 15], ['Mass', 120, 15], ['Supreme', 150, 20], ['Immense', 180, 25], ['Colossal', 200, 5, 1], ['Mega-Colossal', 250, 10, 1], ['Ultimate', 550, 10]];
  L.tier = (t, lv, raise) => { const x = L.TIER[t]; return x ? 100 + x[1] + x[2] * (n(lv) - 1) + (x[3] && n(lv) >= 20 ? 30 : 0) - n(raise) : 100; };

  /* ---------- random ideas. Values and limits measured on the official passives of 2025 and 2026 ---------- */
  const LIM = { newLR: [500, 700, 950, 450, 700, 900], newUR: [240, 450, 1050, 250, 450, 900], ezaLR: [280, 500, 820, 210, 420, 720], ezaUR: [200, 320, 650, 200, 300, 600], sezaLR: [400, 600, 900, 400, 600, 850], sezaUR: [300, 480, 900, 300, 460, 800] };
  const V = { newLR: { b: [200, 250, 300, 350], a: [150, 200, 250, 300], d: [150, 200, 250, 300], c: [50, 70, 100, 150], ki: [3, 3, 4, 5], dr: [20, 30, 40, 50], sup: [30, 40, 50] }, newUR: { b: [100, 150, 200, 250], a: [100, 150, 200, 250], d: [100, 150, 200, 250], c: [50, 50, 100, 150], ki: [1, 2, 2, 3], dr: [10, 20, 30, 40], sup: [20, 30, 40] }, ezaLR: { b: [150, 200, 250, 300], a: [100, 150, 200, 250], d: [100, 150, 200, 250], c: [30, 50, 77, 100], ki: [3, 4, 5, 6], dr: [10, 20, 30, 40], sup: [20, 30, 50] }, ezaUR: { b: [100, 150, 200, 250], a: [100, 120, 150, 200], d: [100, 120, 150, 200], c: [40, 50, 60, 100], ki: [2, 2, 3, 4], dr: [10, 20, 30, 40], sup: [20, 30, 40] } };
  V.sezaLR = { ...V.newLR, b: [200, 250, 300, 350], ki: [4, 5, 5, 6] }; V.sezaUR = { ...V.ezaUR, b: [150, 200, 250, 300], a: [120, 150, 200, 250], d: [120, 150, 200, 250], ki: [3, 3, 4, 5] };
  L.LIM = LIM; L.rng = s => () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 1831565813 | 0, ((s ^ s >>> 13) >>> 0) / 4294967296);
  const ROLE = { atk: { atk: 4, stackA: 3, cat: 3, enemy: 2, time: 2, slot: 2, ki: 2, def: 1, hp: 1 }, tank: { def: 4, stackD: 3, cat: 3, enemy: 1, time: 2, hp: 2, slot: 2, atk: 1 }, dodge: { def: 2, dodge: 4, cat: 3, stackD: 1, time: 2, atk: 2, enemy: 1 }, support: { ally: 5, cat: 3, time: 2, def: 1, atk: 1, ki: 1, slot: 1 }, any: { atk: 2, def: 2, cat: 3, stackA: 1, stackD: 1, time: 2, hp: 1, enemy: 1.5, slot: 1, ally: 1.5, dodge: 1, ki: 1 } };
  L.ROLES = [['any', 'Anything'], ['atk', 'Attacker'], ['tank', 'Tank'], ['dodge', 'Dodger'], ['support', 'Support']];
  /** o: kind new|eza|seza, lr, role, str 0-2, cats [ids], foes [ids of enemy categories], n100, keep [sections] */
  L.idea = (o, rnd = Math.random) => {
    const key = o.kind + (o.lr ? 'LR' : 'UR'), T = V[key], lim = LIM[key], str = n(o.str), one = a => a[Math.floor(rnd() * a.length)], lev = a => { const c = str * .5, i = Math.round((a.length - 1) * Math.min(1, Math.max(0, c + (rnd() - .5) * .7))); return a[i]; }, ok = p => rnd() < p, wt = w => { const e = Object.entries(w).filter(x => x[1] > 0); let r = rnd() * e.reduce((a, x) => a + x[1], 0); for (const x of e) if ((r -= x[1]) <= 0) return x[0]; return e[e.length - 1][0]; };
    const R = (e, v, m = {}) => ({ e, v, calc: 2, target: 1, turn: 1, once: 0, prob: 100, ...m }), ki12 = k => Math.round(k / n(o.n100 || 4) * 100), cats = (o.cats || []).filter(Boolean), foes = (o.foes || []).filter(x => !cats.includes(x)), two = () => cats.length > 1 && ok(.45) ? [...cats].sort(() => rnd() - .5).slice(0, 2) : cats.length ? [one(cats)] : [];
    const perk = (kind, used) => { const l = { atk: [['crit', () => R(90, [lev([10, 20, 30, 50]), 0, 0])], ['add', () => R(81, [0, 0, lev([50, 70, 100])], { calc: 0 })], ['eff', () => R(76, [0, 0, 0], { calc: 0 })], ['ki', () => R(5, [lev(T.ki.map(x => Math.max(1, x - 1))), 0, 0], { calc: 0 })]], def: [['dr', () => R(13, [100 - lev(T.dr), 0, 0])], ['guard', () => R(78, [0, 0, 0], { calc: 0 })], ['see', () => R(101, [0, 0, 0], { calc: 0 })]], dodge: [['ev', () => R(91, [lev([10, 20, 30, 50]), 0, 0])]] }[kind].filter(x => !used.has(x[0]) || ['crit', 'dr', 'ev', 'add'].includes(x[0]) && ok(.35)); if (!l.length) return null; const p = one(l); used.add(p[0]); return p[1](); };
    const main = o.role === 'any' ? one(['atk', 'tank', 'atk', 'tank', 'dodge', 'support']) : o.role, pk = () => main === 'dodge' ? one(['dodge', 'dodge', 'atk', 'def']) : main === 'tank' ? one(['def', 'def', 'atk']) : main === 'atk' ? one(['atk', 'atk', 'def']) : one(['atk', 'def']);
    const own = (v, side) => side === 'a' ? R(1, [v, 0, 0]) : side === 'd' ? R(2, [v, 0, 0]) : R(3, [v, v, 0]), side = () => main === 'atk' ? one(['a', 'b', 'b']) : main === 'tank' ? one(['d', 'b', 'b']) : 'b', allies = () => { const g = two(); return { target: ok(.5) ? 2 : 16, sub: g.length ? g.slice(0, 1) : null }; };
    const MAKE = {
      atk: u => { const k = o.lr ? one([12, 18, 18, 24]) : 12, r = [R(1, [lev(T.a), 0, 0], { t: 4 })], p = perk('atk', u); if (p) r.push({ ...p, t: 4 }); return { c: ok(.6) ? [[3, ki12(k), 0, 0]] : [], t: 4, r }; },
      def: u => { const r = [R(2, [lev(T.d), 0, 0], { t: 6 })]; if (ok(.55)) r.push(R(13, [100 - lev(T.dr.slice(0, 3)), 0, 0], { t: 6 })); u.add('dr'); return { c: [], t: 6, r }; },
      dodge: u => { u.add('ev'); return { c: [[44, 5, one([1, 2, 3]), 0]], t: 1, r: [own(lev(T.c), 'b'), R(91, [lev([10, 20, 30]), 0, 0])] }; },
      stackA: () => { const e = lev([20, 30, 40, 50]); return { h: 'For every attack performed', c: [], t: 5, r: [R(98, [e, e * one([3, 4, 5]), 0], { turn: 999, t: 5 }), ...(ok(.35) ? [R(98, [5, 5 * one([3, 4, 5]), 2], { turn: 999, t: 5 })] : [])] }; },
      stackD: () => { const e = lev([20, 30, 40, 50]); return { h: 'For every attack received', c: [], t: 7, r: [R(98, [e, e * one([3, 4, 5]), 1], { turn: 999, t: 7 }), ...(ok(.35) ? [R(98, [5, 5 * one([3, 4]), 4], { turn: 999, t: 7 })] : [])] }; },
      cat: u => { const g = two(); if (!g.length) return MAKE.slot(u); const w = one([0, 0, 2]), k = w === 2 ? 2 : one([2, 3, 4, 5]); const r = [own(lev(T.c), side())], p = perk(pk(), u); if (p) r.push(p); if (ok(.4)) r.unshift(R(5, [lev(T.ki.map(x => Math.max(1, x - 1))), 0, 0], { calc: 0 })); return { c: g.map(x => [34, w, x, k]), op: '|', t: 1, r }; },
      enemy: u => { const r = [own(lev(T.c), side())], p = perk(pk(), u); if (p) r.push(p); return foes.length && ok(.65) ? { c: [[34, 1, one(foes), 1]], t: 1, r } : { c: [one([[16, 2, 0, 0], [15, 2, 0, 0]])], t: 1, r }; },
      time: u => { const r = [own(lev(T.c), side())], p = perk(pk(), u); if (p) r.push(p); return { c: [one([[51, one([3, 4, 5, 7]), 0, 0], [55, one([2, 3, 4, 5]), 0, 0], [5, one([3, 4, 5]), 0, 0]])], t: 1, r }; },
      hp: u => { const r = [own(lev(T.c), side())], p = perk(pk(), u); if (p) r.push(p); return { c: [one([[1, one([50, 70, 80]), 0, 0], [2, one([50, 77, 80]), 0, 0]])], t: 1, r }; },
      slot: u => { const r = [own(lev(T.c), side())], p = perk(pk(), u); if (p) r.push(p); return { c: [one([[14, 0, 0, 0], [19, 1, 0, 0], [19, 2, 0, 0]])], t: 1, r }; },
      ki: () => ({ h: 'For every Ki Sphere obtained', c: [], t: 15, r: [R(68, [63, main === 'tank' ? 3 : 1, lev([10, 15, 20, 30])], { t: 15 }), ...(ok(.5) ? [R(96, [63, 1, 0], { calc: 0, t: 1 })] : [])] }),
      ally: u => { u.add('ally'); const a = allies(), g = two(), r = [R(3, [lev(T.sup), lev(T.sup), 0], a)]; r[0].v[1] = r[0].v[0]; if (ok(.6)) r.unshift(R(5, [lev([1, 2, 3]), 0, 0], { ...a, calc: 0 })); if (ok(.35)) r.push(R(90, [lev([7, 10, 20]), 0, 0], a)); return g.length && ok(.5) ? { c: g.map(x => [34, 0, x, one([2, 3, 4])]), op: '|', t: 1, r } : { c: [one([[51, one([3, 5, 7]), 0, 0], [14, 0, 0, 0], [55, 3, 0, 0]])], t: 1, r }; } };
    const basic = u => { u.add('ki'); const r = [R(5, [lev(T.ki), 0, 0], { calc: 0 }), own(lev(T.b), 'b')], p = perk(pk(), u); if (p) r.push(p); if (ok(.35)) { const q = perk(pk(), u); if (q) r.push(q); } if (main === 'support') r.push(R(3, [T.sup[0], T.sup[0], 0], allies())); return { c: [], t: 1, r }; };
    const keep = (o.keep || []).map(x => ({ ...x, lock: 1 })); let best = null;
    for (let i = 0; i < 60; i++) {
      const u = new Set(), S = [...keep]; if (!keep.some(x => x.a === 'basic')) S.unshift({ a: 'basic', ...basic(u) }); const w = { ...ROLE[main] }; keep.forEach(x => { delete w[x.a]; }); const size = Math.max(S.length, one(o.lr ? [5, 6, 7] : [4, 5, 5, 6]));
      while (S.length < size && Object.keys(w).length) { const a = wt(w); delete w[a]; if (a === 'dodge') delete w.hp; const s = { a, ...MAKE[a](u) }, k = x => x.h || JSON.stringify(x.c) + (x.c.length ? '' : x.t); if (!S.some(x => k(x) === k(s))) S.push(s); }
      const x = L.sum(S), goal = [[.8 * lim[0], lim[1]], [(lim[0] + lim[1]) / 2, (lim[1] + lim[2]) / 2], [lim[1], lim[2] * 1.05]][str], gd = [[.8 * lim[3], lim[4]], [(lim[3] + lim[4]) / 2, (lim[4] + lim[5]) / 2], [lim[4], lim[5] * 1.05]][str], off = (v, g) => v < g[0] ? g[0] - v : v > g[1] ? v - g[1] : 0, bad = off(x.a, goal) * (main === 'tank' ? .5 : 1) + off(x.d, gd) * (main === 'atk' ? .5 : 1);
      if (!best || bad < best.bad) best = { S, bad, ...x }; if (!bad) break; }
    const ord = ['basic', 'ally', 'cat', 'enemy', 'slot', 'time', 'hp', 'ki', 'atk', 'stackA', 'def', 'stackD', 'dodge']; best.S.sort((a, b) => ord.indexOf(a.a) - ord.indexOf(b.a)); return { S: best.S, main, a: best.a, d: best.d, lim, key };
  };
  L.sum = S => { let a = 0, d = 0; S.forEach(s => s.r.forEach(r => { if (r.target !== 1) return; if (r.e === 1 || r.e === 3) a += r.v[0]; if (r.e === 2) d += r.v[0]; if (r.e === 3) d += r.v[1]; })); return { a, d }; };
  L.leaderIdea = (o, rnd = Math.random) => { const one = a => a[Math.floor(rnd() * a.length)], c = [...(o.cats || [])].sort(() => rnd() - .5), v = o.lr ? [[4, 220, 220, 0], [3, 200, 200, 20], [3, 180, 180, 40], [3, 170, 170, 50]] : [[3, 190, 190, 0], [3, 170, 170, 30], [3, 200, 170, 50], [3, 150, 150, 50]], x = one(v); if (!c.length) return null; const k = Math.min(c.length - (x[3] && c.length > 1 ? 1 : 0), one([1, 2, 2])); const bonus = x[3] ? c.slice(k, k + 1) : []; return { cats: c.slice(0, k), ki: x[0], hp: x[1], atk: x[2], def: x[2], bonus, bhp: bonus.length ? x[3] : 0, batk: bonus.length ? x[3] : 0, bdef: bonus.length ? x[3] : 0 }; };
  L.superIdea = (o, rnd = Math.random) => { const one = a => a[Math.floor(rnd() * a.length)], big = o.ki >= 18, st = { atk: 1, tank: 2, dodge: one([2, 3]), support: 3 }[o.main] || one([1, 2, 3]), v = big || o.kind !== 'new' ? one([50, 50, 100]) : one([30, 30, 50]), val = st === 3 ? Math.min(50, v) : v, word = { 30: 'Raises', 50: 'Greatly raises', 100: 'Massively raises' }[val], nm = ['', 'ATK', 'DEF', 'ATK & DEF'][st], perm = rnd() < .2, turns = perm ? 999 : one([1, 1, 1, 3]);
    const dmg = o.lr ? big ? ['mega-colossal', 250, 10] : ['colossal', 200, 5] : o.kind === 'new' ? ['supreme', 150, 20] : ['immense', 180, 25], rows = [{ e: st, v: [val, st === 3 ? val : 0, 0], calc: 2, target: 1, turn: turns, prob: 100 }], cut = st === 2 ? 0 : val; let head = `${word} ${nm}${perm ? '' : ` for ${turns} turn${turns > 1 ? 's' : ''}`}`, t; const x = one(['', '', 'down', 'stun', 'seal']);
    if (x === 'down') { const z = one([1, 2, 3]), w = one([20, 30]); rows.push({ e: z, v: [w, z === 3 ? w : 0, 0], calc: 3, target: 3, turn: 3, prob: 100 }); t = `${head}, causes ${dmg[0]} damage to enemy and lowers ${['', 'ATK', 'DEF', 'ATK & DEF'][z]}`; }
    else if (x === 'stun') { const p = one([30, 50]); rows.push({ e: 9, v: [0, 0, 0], calc: 0, target: 3, turn: 2, prob: p, x: 1 }); t = `${head} and causes ${dmg[0]} damage with a ${p === 30 ? 'medium' : 'high'} chance of stunning the enemy`; }
    else if (x === 'seal') { rows.push({ e: 48, v: [0, 0, 0], calc: 0, target: 3, turn: 2, prob: 100, x: 1 }); t = `${head}, causes ${dmg[0]} damage to enemy and seals Super Attack`; } else t = `${head} and causes ${dmg[0]} damage to enemy`;
    return { ki: o.ki, rows, t, rate: dmg[1] - cut, gain: dmg[2] }; };

  if (typeof module !== 'undefined' && module.exports) module.exports = L; else root.LAB = L;
})(typeof window !== 'undefined' ? window : globalThis);
