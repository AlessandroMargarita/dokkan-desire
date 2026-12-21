// Motore: legge lo schema dal database, importa le carte, genera e prova le patch.
// Nessuna colonna è fissata qui: le INSERT seguono sempre le tabelle del database aperto.
(function (root) {
  const isNode = typeof module !== 'undefined';
  const C = isNode ? require('./codes.js') : root.CODES;
  const E = {};
  const num = v => (v === null || v === undefined || v === '' ? null : Number(v));
  const clone = o => JSON.parse(JSON.stringify(o));
  let uidN = 0;
  E.uid = () => 'u' + Date.now().toString(36) + (uidN++).toString(36);
  E.clone = clone;

  /* ---------- database ---------- */
  E.q = (db, sql, params) => {
    const st = db.prepare(sql), out = [];
    try { if (params) st.bind(params); while (st.step()) out.push(st.getAsObject()); } finally { st.free(); }
    return out;
  };
  E.seed = (SQL, base) => {
    const db = new SQL.Database();
    base.ddl.forEach(x => db.run(x));
    const sc = E.schema(db), now = E.now();
    const ins = (t, list) => list.forEach(d => { const c = sc[t]; db.run(`INSERT INTO "${t}" VALUES(${c.map(() => '?')})`, c.map(x => E.value(x, d[x.name], now))); });
    db.run('BEGIN');
    ins('card_categories', base.cats.map(r => ({ id: r[0], name: r[1], open_at: now })));
    ins('link_skills', base.links.map(r => ({ id: r[0], name: r[1] })));
    ins('transformation_type_names', base.labels.map(r => ({ id: r[0], battle_param_value: r[0], name: r[1] })));
    db.run('COMMIT');
    return db;
  };
  E.schema = db => {
    const s = {};
    for (const { name } of E.q(db, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"))
      s[name] = E.q(db, `PRAGMA table_info("${name.replace(/"/g, '""')}")`).map(c => ({ name: c.name, type: (c.type || '').toLowerCase(), notnull: !!c.notnull, dflt: c.dflt_value, pk: !!c.pk }));
    return s;
  };
  E.now = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
  const has = (s, t, c) => !!s[t] && (!c || s[t].some(x => x.name === c));
  E.has = has;

  /* ---------- come il database collega carte e category ---------- */
  // Non dà per scontata card_card_categories: cerca tutte le tabelle con una colonna carta e una
  // colonna category e sceglie quella che copre le carte più recenti.
  E.catFormat = (db, s) => {
    const cand = [];
    for (const t in s) {
      const cols = s[t].map(c => c.name);
      const cardCol = cols.find(c => c === 'card_id') || cols.find(c => /^cards?_id$|_card_id$/.test(c));
      const catCol = cols.find(c => /categor/.test(c) && /id/.test(c));
      if (cardCol && catCol && t !== 'cards' && !/special_categor|mission|quest|help/.test(catCol + t)) cand.push({ table: t, cardCol, catCol, list: /ids$/.test(catCol) || /json/.test(s[t].find(c => c.name === catCol).type), numCol: cols.find(c => /^(num|priority|order|display_order|sort)$/.test(c)) || null, rows: 0, recent: 0 });
    }
    let recent = [];
    if (has(s, 'cards')) { const o = has(s, 'cards', 'open_at') ? 'open_at DESC, id DESC' : 'id DESC'; recent = E.q(db, `SELECT id FROM cards WHERE rarity>=4 AND id<2000000 ${has(s, 'cards', 'open_at') ? "AND open_at<'2037-01-01'" : ''} ORDER BY ${o} LIMIT 60`).map(r => r.id); }
    for (const c of cand) {
      c.rows = E.q(db, `SELECT count(*) n FROM "${c.table}"`)[0].n;
      if (c.rows && recent.length) c.recent = E.q(db, `SELECT count(DISTINCT "${c.cardCol}") n FROM "${c.table}" WHERE "${c.cardCol}" IN (${recent.join(',')})`)[0].n;
    }
    cand.sort((a, b) => b.recent - a.recent || b.rows - a.rows || (b.table === 'card_card_categories') - (a.table === 'card_card_categories'));
    const inCards = (s.cards || []).filter(c => /categor/.test(c.name)).map(c => c.name);
    const f = cand[0] ? { ...cand[0] } : null;
    if (!f) return { table: null, candidates: cand, inCards, recent: recent.length };
    f.candidates = cand; f.inCards = inCards; f.recentTotal = recent.length;
    f.idRule = 'card';
    if (f.list) f.idRule = 'same';
    else if (f.rows && has(s, f.table, 'id')) {
      const n = f.numCol ? `"${f.numCol}"` : '0';
      const r = E.q(db, `SELECT id, "${f.cardCol}" c, ${n} n FROM "${f.table}" ORDER BY "${f.cardCol}" DESC LIMIT 4000`);
      const ok = r.filter(x => x.id === x.c * 1000 + x.n).length;
      f.idRule = ok > r.length * .6 ? 'card' : 'seq';
      f.max = E.q(db, `SELECT max(id) m FROM "${f.table}"`)[0].m;
    }
    // colonne in più rispetto a quelle note: si ricopia il valore più usato
    f.extra = {};
    for (const c of s[f.table]) {
      if (['id', f.cardCol, f.catCol, f.numCol, 'created_at', 'updated_at'].includes(c.name)) continue;
      const m = f.rows ? E.q(db, `SELECT "${c.name}" v, count(*) n FROM "${f.table}" GROUP BY 1 ORDER BY 2 DESC LIMIT 1`)[0] : null;
      f.extra[c.name] = m ? m.v : null;
    }
    return f;
  };

  /* ---------- condizioni ---------- */
  E.parseExpr = src => {
    const tok = String(src || '').match(/C\d+|\d+|[&|()]|\S/g) || []; let i = 0;
    const bad = m => { throw new Error(m); };
    const atom = () => {
      const t = tok[i++];
      if (t === '(') { const v = or(); if (tok[i++] !== ')') bad('Missing closing parenthesis'); return v; }
      if (t && /^(C?\d+)$/.test(t)) return /^C/.test(t) ? t : Number(t);
      bad(t ? `"${t}" is not valid here` : 'The expression is incomplete');
    };
    const chain = (op, next) => () => { const a = [next()]; while (tok[i] === op) { i++; a.push(next()); } return a.length > 1 ? [op, ...a] : a[0]; };
    const and = chain('&', atom), or = chain('|', and);
    if (!tok.length) return null;
    const r = or(); if (i < tok.length) bad(`"${tok[i]}" is not valid here`);
    return r;
  };
  const walk = (n, f) => Array.isArray(n) ? [n[0], ...n.slice(1).map(x => walk(x, f))] : f(n);
  const leaves = n => n === null ? [] : Array.isArray(n) ? n.slice(1).flatMap(leaves) : [n];
  const jsonList = n => Array.isArray(n) ? '[' + n.map((x, i) => i ? jsonList(x) : `"${x}"`).join(',') + ']' : String(n);
  E.leaves = leaves;
  E.exprJson = (src, resolve) => {
    const t = E.parseExpr(src); if (t === null) return null;
    const c = walk(t, x => typeof x === 'string' ? resolve(x) : x);
    return `{"source":"${String(src).replace(/\s+/g, '').replace(/C\d+/g, m => resolve(m))}","compiled":${jsonList(c)}}`;
  };
  E.exprFromJson = j => { if (j === null || j === undefined || j === '') return ''; try { const o = JSON.parse(j); return o && o.source !== undefined ? String(o.source) : ''; } catch { const m = /"source"\s*:\s*"([^"]*)"/.exec(j); return m ? m[1] : ''; } };

  /* ---------- modello ---------- */
  E.PRESET = {
    4: { rarity: 4, cost: 58, skill_lv_max: 10, price: 29466, exp_type: 15, training_exp: 6045, eball_mod_min: 40, eball_mod_num100: 4, eball_mod_mid: 0, eball_mod_mid_num: 0, eball_mod_max: 140, eball_mod_max_num: 12, _0: { lv_max: 100, grow_type: 40 }, _1: { lv_max: 120, grow_type: 41 } },
    5: { rarity: 5, cost: 77, skill_lv_max: 20, price: 50176, exp_type: 25, training_exp: 7980, eball_mod_min: 40, eball_mod_num100: 3, eball_mod_mid: 150, eball_mod_mid_num: 12, eball_mod_max: 200, eball_mod_max_num: 24, _0: { lv_max: 150, grow_type: 50 }, _1: { lv_max: 150, grow_type: 50 } }
  };
  E.applyRarity = (u, r) => {
    const p = E.PRESET[r]; u.card.rarity = r; if (!p) return;
    for (const k in p) if (k[0] !== '_') u.card[k] = p[k];
    Object.assign(u.card, p._0); Object.assign(u.awk, p._1);
  };
  E.applyElement = (u, e) => { u.card.element = e; u.card.awakening_element_type = e >= 20 ? 2 : e >= 10 ? 1 : null; u.awk.potential_board_id = 20 + (e % 10); };
  const skill = () => ({ set: {}, rows: [] });
  E.newUnit = (base, opt = {}) => {
    const u = {
      uid: E.uid(), base: String(base), edit: false, pair: true, suffix: 1, card: {
        name: '', character_id: '', card_unique_info_id: '', hp_init: 0, hp_max: 0, atk_init: 0, atk_max: 0, def_init: 0, def_max: 0, special_motion: 1,
        link_skill1_id: null, link_skill2_id: null, link_skill3_id: null, link_skill4_id: null, link_skill5_id: null, link_skill6_id: null, link_skill7_id: null,
        max_level_reward_id: 1, max_level_reward_type: '1', collectable_type: 1, face_x: 336, face_y: 769, is_aura_front: 0, is_selling_only: 0, selling_exchange_point: 15000
      }, awk: {}, uniq: { own: true, name: '', kana: '' }, cats: [], leader: skill(), leaderOf: null, passive: skill(), supers: [], active: null, standby: [], finish: [], eza: null, seza: null, ezaSet: ''
    };
    E.applyRarity(u, opt.rarity || 4); E.applyElement(u, opt.element ?? 10); return u;
  };
  E.newSuper = (ki = 12) => ({ set: { name: '', description: 'Causes supreme damage to enemy', aim_target: 0, increase_rate: 150, lv_bonus: 20, is_inactive: 0 }, rows: [], link: { priority: 0, style: ki >= 18 ? 'Hyper' : 'Normal', lv_start: 0, eball_num_start: ki, card_costume_condition_id: 0, special_bonus_id1: 5, special_bonus_lv1: 20, bonus_view_id1: 0, special_bonus_id2: 0, special_bonus_lv2: 0, bonus_view_id2: 0, special_asset_id: null }, view0: 0, view1: 0 });
  E.newProject = () => ({ v: 1, name: 'New project', units: [], conds: [], subs: [], newcats: [], free: [], clean: false });
  E.VAL = { passive_skills: ['eff_value1', 'eff_value2', 'eff_value3'], specials: ['eff_value1', 'eff_value2', 'eff_value3'], active_skills: ['eff_val1', 'eff_val2', 'eff_val3'], leader_skills: null, standby_skills: null, finish_skills: null };
  const arr = r => { try { const a = JSON.parse(r.data.efficacy_values); return Array.isArray(a) ? a : null; } catch { return null; } };
  E.vals = (t, r) => E.VAL[t] ? E.VAL[t].map(k => r.data[k] ?? 0) : (arr(r) || [0, 0, 0]);
  E.setVal = (t, r, i, v) => { if (E.VAL[t]) r.data[E.VAL[t][i]] = v; else { const a = arr(r) || [0, 0, 0]; a[i] = v; r.data.efficacy_values = JSON.stringify(a); } };
  E.newRow = (t, eff = 1, vals = [0, 0, 0], more = {}) => {
    const base = { target_type: 1, calc_option: 2, efficacy_type: eff };
    if (t === 'passive_skills') Object.assign(base, { exec_timing_type: 1, turn: 1, is_once: 0, probability: 100, efficacy_values: '{}' });
    if (t === 'specials') Object.assign(base, { type: 'Special::NormalEfficacySpecial', turn: 1, prob: 100 });
    if (t === 'active_skills') Object.assign(base, { efficacy_values: '{}' });
    if (t === 'leader_skills') Object.assign(base, { exec_timing_type: 1, target_type: 2 });
    if (t === 'standby_skills' || t === 'finish_skills') Object.assign(base, { turn: 1, target_type_values: '{}', calc_option: null });
    const r = { data: { ...base, ...more } }; vals.forEach((v, i) => E.setVal(t, r, i, v)); return r;
  };
  E.cardIds = u => u.pair ? [Number(u.base + '0'), Number(u.base + '1')] : [Number(u.base + u.suffix)];
  E.mainCard = u => Number(u.base + (u.pair ? '1' : u.suffix));
  const KEYS = ['passive_skills', 'passive_skill_sets', 'passive_skill_set_relations', 'leader_skills', 'leader_skill_sets', 'special_sets', 'specials', 'card_specials', 'active_skills', 'active_skill_sets', 'card_active_skills', 'card_unique_infos', 'battle_params', 'skill_causalities'];
  E.isFree = (db, n) => {
    if (E.q(db, 'SELECT 1 FROM cards WHERE id IN (?,?)', [n * 10, n * 10 + 1]).length) return false;
    if (!E.real(db)) return true;
    const ids = [n]; for (let i = 1; i < 60; i++) ids.push(Number(`${i}${n}`));
    return !KEYS.some(t => E.q(db, `SELECT 1 FROM "${t}" WHERE id IN (${ids}) LIMIT 1`).length);
  };
  E.freeBase = (db, p, near) => {
    const used = new Set(p.units.map(u => u.base)); let n = near || 199990;
    for (let k = 0; k < 400 && n < 9999999; n++, k++) if (!used.has(String(n)) && E.isFree(db, n)) return String(n);
    return String(near || 199990);
  };

  /* ---------- leader skill come la scrive il gioco ---------- */
  // Ogni category è una riga a sé che esclude le precedenti, così nessuno prende il bonus due volte.
  E.leaderPlan = o => {
    const rows = [], split = a => a.map((c, i) => [...a.slice(0, i).map(x => [2, x]), [1, c]]);
    const val = (h, a, d) => h === a && a === d ? [82, [31, a, 0], 2] : [104, [h, a, d], 2];
    split(o.cats).forEach(g => { if (o.ki) rows.push({ sub: g, eff: 5, vals: [o.ki, 0, 0], calc: 0 }); const v = val(o.hp, o.atk, o.def); rows.push({ sub: g, eff: v[0], vals: v[1], calc: 2 }); });
    if (o.bonus && o.bonus.length) split(o.bonus).forEach(b => split(o.cats).forEach(g => { const v = val(o.bhp, o.batk, o.bdef); rows.push({ sub: [...b, ...g], eff: v[0], vals: v[1], calc: 2 }); }));
    return rows;
  };
  const orList = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' or ' + a[a.length - 1];
  const statTxt = (h, a, d) => h === a && a === d ? `HP, ATK & DEF +${a}%` : a === d ? `HP +${h}% and ATK & DEF +${a}%` : `HP +${h}%, ATK +${a}% and DEF +${d}%`;
  /* ---------- line breaks, as in official texts ---------- */
  E.WRAP = isNode ? null : root.WRAP;
  const TK = /\{[^}]*\}/g;
  E.width = t => { const c = (E.WRAP || {}).cw || {}; const k = (t.match(TK) || []).length * 2; let n = k; for (const x of t.replace(TK, '')) n += c[x] || 1; return n; };
  E.maxWidth = kind => { const k = (E.WRAP || {})[kind]; return k ? k.greedy || k.max : 56; };
  const strip0 = w => w.toLowerCase().replace(/^[",.;*()]+|[",.;*()]+$/g, '');
  E.lines = (text, kind) => {
    const ws = text.split(/\s+/).filter(Boolean), K = (E.WRAP || {})[kind]; if (!ws.length) return [''];
    if (!K || K.greedy) { const M = E.maxWidth(kind), o = ['']; ws.forEach(w => { const c = o[o.length - 1]; if (c && E.width(c + ' ' + w) > M) o.push(w); else o[o.length - 1] = c ? c + ' ' + w : w; }); return o; }
    let q = 0; const n = ws.length, sp = E.width(' '), W = ws.map(E.width), g = [];
    for (let i = 0; i < n - 1; i++) { const p = ws[i].replace(TK, ''), x = ws[i + 1].replace(TK, ''), e = p.slice(-1); q = (q + (ws[i].match(/"/g) || []).length) % 2; const f = ['n:' + strip0(x), 'p:' + strip0(p), 'e:' + (',;"%).'.includes(e) && e ? e : 'a'), 'q:' + q]; if (x && '"('.includes(x[0])) f.push('s:' + x[0]); if (ws[i].includes('{')) f.push('icon'); g.push(K.b + f.reduce((s, z) => s + (K.w[z] || 0), 0)); }
    const best = [[0, -1]];
    for (let j = 1; j <= n; j++) { let s = -sp, r = [-1e18, j - 1]; for (let i = j - 1; i >= 0; i--) { s += W[i] + sp; if (s > K.max && i < j - 1) break; const c = best[i][0] + (j < n ? g[j - 1] - K.lam * ((s - K.mu) / K.sd) ** 2 / 2 : 0); if (c > r[0]) r = [c, i]; } best[j] = r; }
    const o = []; for (let j = n; j > 0; j = best[j][1]) o.unshift(ws.slice(best[j][1], j).join(' ')); return o;
  };
  // wording as the game writes it: the small slips Auto format fixes on every line (checked against every official passive: none of them changes)
  const FIX = [
    [/\bki\b/gi, 'Ki'], [/\batk\b/gi, 'ATK'], [/\bdef\b/gi, 'DEF'], [/\bhp\b/gi, 'HP'],
    [/\bultra super attacks?\b/gi, m => /s$/i.test(m) ? 'Ultra Super Attacks' : 'Ultra Super Attack'], [/\bsuper attacks?\b/gi, m => /s$/i.test(m) ? 'Super Attacks' : 'Super Attack'], [/\bactive skill\b/gi, 'Active Skill'],
    [/\brainbow ki spheres?\b/gi, m => /s$/i.test(m) ? 'Rainbow Ki Spheres' : 'Rainbow Ki Sphere'], [/\bki spheres?\b/gi, m => /s$/i.test(m) ? 'Ki Spheres' : 'Ki Sphere'], [/\b(super|extreme) class\b/gi, (m, a) => a[0].toUpperCase() + a.slice(1).toLowerCase() + ' Class'],
    [/"\s*category\b/gi, '" Category'], [/\bbasic effect\(s\)/gi, 'Basic effect(s)'], [/\bturns? ?\( ?s ?\)/gi, 'turn(s)'],
    [/\bKi ?\+ ?(\d)/g, 'Ki +$1'], [/\bKi ?- ?(\d)/g, 'Ki -$1'], [/(\d) +%/g, '$1%'], [/\bATK ?& ?DEF\b/g, 'ATK & DEF'], [/ +([,.;])/g, '$1'],
    [/\b(ATK & DEF|ATK|DEF|HP)( & DEF)? ?\+ ?(\d+%)(?=\{passiveImg:(?:up_g|down_y|down_r)\})/g, '$1$2 $3'],
    [/\b([Dd])amage reduction(?! rate)( \d+%)/g, '$1amage reduction rate$2'], [/\bDR ?(\d+%)/g, 'Damage reduction rate $1'],
    [/\badditional attack (?:with|which has|that has) (?:an? )?(high|great|medium) chance (?:of|to) (?:be|being|become|becoming) (?:an? )?Super Attack/gi, 'additional attack that has a $1 chance of becoming a Super Attack'],
    [/\ban (high|great|medium|huge|low) chance\b/gi, 'a $1 chance'], [/\ba additional\b/g, 'an additional'],
    [/\b(?:critical hit chance|crit(?:ical)? chance|chance of (?:a )?crit(?:ical hit)?)( \d+%)/gi, 'chance of performing a critical hit$1'],
    [/\b(?:evasion|dodge) chance( \d+%)/gi, "chance of evading enemy's attack$1"],
    [/(\{passiveImg:(?:up_g|down_y|down_r)\})(?=[A-Za-z(])/g, '$1 ']];
  const TOK = /\{passiveImg:\w+\}/g;
  E.tidy = line => { let t = line; for (const [a, b] of FIX) t = t.replace(a, b);
    // the text after a bullet and its icons starts with a capital
    t = t.replace(/^((?:- )?(?:\{passiveImg:(?:once|forever)\})*)([a-z])/, (m, a, c) => a + c.toUpperCase());
    return t.replace(/ {2,}/g, ' '); };
  // Auto format: joins broken lines, tidies headers, bullets and spaces, then breaks lines like the game does
  E.format = (text, kind) => {
    const t = String(text || '').replace(/\r\n?/g, '\n').replace(/[ \t]/g, ' ').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\{\s*passiveImg\s*:\s*(\w+)\s*\}/gi, '{passiveImg:$1}').replace(/ +(\{passiveImg:(?:up_g|down_y|down_r)\})/g, '$1');
    if (kind !== 'passive') return E.lines(t, kind).join(' \n');
    const out = []; let cur = null; const push = () => { if (cur) out.push(cur); cur = null; };
    t.split('\n').forEach(l => {
      l = l.trim(); if (!l) return push();
      const b = /^[-–•·]\s*(.*)$/.exec(l); if (b) { push(); cur = { k: '-', t: b[1] }; return; }
      if (cur && cur.k === '*' && !cur.end) { cur.t += ' ' + l.replace(/\*+$/, ''); cur.end = /\*$/.test(l); return; }
      if (/^\*/.test(l)) { push(); cur = { k: '*', t: l.replace(/^\*+|\*+$/g, ''), end: /[^*]\*+$/.test(l) }; return; }
      if (cur && cur.k === '*') push();
      if (cur) cur.t += ' ' + l; else cur = { k: '', t: l };
    });
    push();
    E.lastFixes = 0; return out.map(x => { const v0 = x.t.replace(/\s+/g, ' ').trim(), v = E.tidy(v0); if (v !== v0) E.lastFixes++; return E.lines(x.k === '*' ? `*${v}*` : x.k ? '- ' + v : v, 'passive').join('\n'); }).join('\n');
  };
  E.leaderText = (o, nm) => {
    const st = statTxt(o.hp, o.atk, o.def), simple = !/ and .* and |^HP \+/.test(st);
    let t = `${orList(o.cats.map(c => `"${nm(c)}"`))} Category ` + (o.ki ? `Ki +${o.ki}${simple ? ' and ' : ', '}` : '') + st;
    if (o.bonus && o.bonus.length) t += `, plus an additional ${statTxt(o.bhp, o.batk, o.bdef)} for characters who also belong to the ${orList(o.bonus.map(c => `"${nm(c)}"`))} Category`;
    return E.format(t, 'leader');
  };
  E.applyLeader = (p, sk, o) => {
    sk.rows = E.leaderPlan(o).map(r => E.newRow('leader_skills', r.eff, r.vals, { calc_option: r.calc, sub_target_type_set_id: E.subKey(p, r.sub) }));
  };
  E.subKey = (p, items) => {
    const k = JSON.stringify(items), f = p.subs.find(s => JSON.stringify(s.items) === k); if (f) return f.key;
    const key = 'S' + (Math.max(0, ...p.subs.map(s => +s.key.slice(1))) + 1); p.subs.push({ key, items: clone(items) }); return key;
  };

  /* ---------- generazione ---------- */
  E.build = (p, db, s, fmt) => {
    const rows = [], notes = [], cnt = {}, seen = {}, exists = {};
    const note = (lv, msg, uid) => notes.push({ lv, msg, uid });
    const inDb = (t, id) => has(s, t, 'id') && E.q(db, `SELECT 1 FROM "${t}" WHERE id=?`, [id]).length > 0;
    const add = (t, data, own) => { rows.push({ t, data, own }); };
    const del = (t, col, v) => rows.push({ t, del: [col, v] });
    const nid = (t, base, keep, skip) => {
      if (keep) return Number(keep);
      const k = t + '|' + base; let id;
      do { const i = cnt[k] = (cnt[k] ?? -1) + 1; id = Number(i ? `${i}${base}` : base); } while ((skip && inDb(t, id)) || (seen[t] && seen[t].has(id)));
      (seen[t] = seen[t] || new Set()).add(id); return id;
    };
    if (!p.units.length) return { rows, notes: [{ lv: 'err', msg: 'Il progetto non ha carte.' }] };
    const main = p.units[0].base;

    // condizioni e gruppi di bersagli del progetto: gli ID si assegnano solo a quelli usati
    const condId = {}, subId = {};
    const resolve = key => {
      if (condId[key]) return condId[key];
      const c = p.conds.find(x => x.key === key);
      if (!c) { note('err', `Causality ${key} no longer exists.`); return 0; }
      const id = condId[key] = nid('skill_causalities', c.base || main, null, true);
      const v = [c.v1, c.v2, c.v3].map(x => /^S\d+$/.test(x) ? sub(x) : num(x) ?? 0);
      add('skill_causalities', { id, causality_type: num(c.type), cau_val1: v[0], cau_val2: v[1], cau_val3: v[2] }, true); return id;
    };
    const sub = v => {
      if (!/^S\d+$/.test(String(v))) return num(v) ?? 0;
      if (subId[v]) return subId[v];
      const g = p.subs.find(x => x.key === v); if (!g) { note('err', `sub_target_type_set ${v} no longer exists.`); return 0; }
      // se il gioco ha già lo stesso gruppo lo si riusa
      const same = E.findSub(db, s, g.items); if (same) return subId[v] = same;
      const id = subId[v] = nid('sub_target_type_sets', main, null, true); add('sub_target_type_sets', { id }, true);
      g.items.forEach(i => add('sub_target_types', { id: nid('sub_target_types', main, null, true), sub_target_type_set_id: id, target_value_type: i[0], target_value: i[1] }, true)); return id;
    };
    const checked = new Set();
    const expr = (src, u, where) => {
      if (src === null || src === undefined || src === '') return null;
      try {
        const tree = E.parseExpr(src);
        leaves(tree).forEach(l => { if (typeof l === 'number' && !checked.has(l)) { checked.add(l); if (E.real(db) && !inDb('skill_causalities', l)) note('warn', `${where}: skill_causalities ${l} is not in the database.`, u.uid); } });
        return E.exprJson(src, resolve);
      } catch (e) { note('err', `${where}: invalid causality_conditions (${e.message}).`, u.uid); return null; }
    };
    const unit = id => p.units.find(x => x.uid === id);

    for (const u of p.units) {
      const B = u.base, nm = u.card.name || `Card ${B}`;
      if (!/^\d{1,7}$/.test(B)) { note('err', `${nm}: the base ID must be a number (usually 6 digits).`, u.uid); continue; }
      if (p.units.some(x => x !== u && x.base === B)) note('err', `${nm}: base ID ${B} is used by two forms.`, u.uid);
      if (!u.card.name) note('warn', `Card ${B}: name is empty.`, u.uid);
      const clean = p.clean || u.edit, skip = u.edit;
      const N = (t, keep) => nid(t, B, keep, skip);

      // serie di abilità (set + effetti)
      const doRows = (t, setCol, setId, sk, where) => {
        if (clean && setCol) del(t, setCol, setId);
        return sk.rows.map((r, i) => {
          const id = N(t, r.id), d = { ...r.data, id }; if (setCol) d[setCol] = setId;
          if (d.sub_target_type_set_id !== undefined || t === 'passive_skills' || t === 'leader_skills' || t === 'active_skills') d.sub_target_type_set_id = sub(d.sub_target_type_set_id);
          if ('causality_conditions' in d) d.causality_conditions = expr(d.causality_conditions, u, `${nm}, ${where} ${i + 1}`);
          if (typeof d.efficacy_values === 'string' && d.efficacy_values.trim()) { try { JSON.parse(d.efficacy_values); } catch { note('err', `${nm}, ${where} ${i + 1}: efficacy_values is not valid JSON.`, u.uid); } }
          const ef = Number(d.efficacy_type);
          if (r.tf) {
            const to = r.tf.to && unit(r.tf.to), card = to ? E.mainCard(to) : num(r.tf.card);
            if (!card) note('err', `${nm}, ${where} ${i + 1}: choose the card it transforms into.`, u.uid);
            E.setVal(t, { data: d }, 0, card || 0);
            if (!E.VAL[t]) { const q = { data: d }; E.setVal(t, q, 0, card || 0); d.efficacy_values = q.data.efficacy_values; }
            if (ef === 103) {
              const pno = r.tf.param || N('battle_params.param', null), q = { data: d }; E.setVal(t, q, 2, Number(pno)); d.efficacy_values = q.data.efficacy_values; if (E.VAL[t]) d[E.VAL[t][2]] = Number(pno);
              if (r.tf.p) { const ids = r.tf.ids || {}; for (let k = 0; k < Math.max(9, ...Object.keys(r.tf.p).map(x => +x + 1)); k++) add('battle_params', { id: N('battle_params', ids[k]), param_no: Number(pno), idx: k, value: num(k === 6 && (r.tf.p[6] === undefined || r.tf.p[6] === '') ? E.mainCard(u) : r.tf.p[k]) ?? 0 }, !ids[k]); }
            }
            if (r.tf.desc && has(s, 'transformation_descriptions')) add('transformation_descriptions', { id: N('transformation_descriptions', r.tf.descId), skill_type: { passive_skills: 'PassiveSkill', active_skills: 'ActiveSkill', standby_skills: 'StandbySkill', finish_skills: 'FinishSkill' }[t], skill_id: id, description: r.tf.desc }, !r.tf.descId);
          } else if ([79, 103, 131].includes(ef) && !Number(E.vals(t, r)[0])) note('err', `${nm}, ${where} ${i + 1}: the target card is missing.`, u.uid);
          add(t, d, !r.id); return id;
        });
      };
      const doPassive = (sk, where) => {
        const id = N('passive_skill_sets', sk.id); add('passive_skill_sets', { ...sk.set, id }, !sk.id);
        if (clean) del('passive_skill_set_relations', 'passive_skill_set_id', id);
        doRows('passive_skills', null, id, sk, where).forEach((pid, i) => add('passive_skill_set_relations', { id: N('passive_skill_set_relations', sk.rows[i].rel), passive_skill_set_id: id, passive_skill_id: pid }, !sk.rows[i].rel));
        return id;
      };
      const doLeader = (sk, where) => { const id = N('leader_skill_sets', sk.id); add('leader_skill_sets', { description: '', name: nm, ...sk.set, id }, !sk.id); doRows('leader_skills', 'leader_skill_set_id', id, sk, where); return id; };

      // an EZA can overwrite the skills of the official card: same ids, new content
      const ec = u.eza ? E.ezaSetup(db, s, u) : null, over = (a, b) => b && b.rows.length && a.id ? { ...b, id: a.id, rows: b.rows.map((r, i) => ({ ...r, id: a.rows[i] ? a.rows[i].id : undefined, rel: a.rows[i] ? a.rows[i].rel : undefined, ...(r.tf && a.rows[i] && a.rows[i].tf ? { tf: { ...r.tf, ids: a.rows[i].tf.ids, param: a.rows[i].tf.param, descId: a.rows[i].tf.descId } } : {}) })) } : a;
      let ezP = u.eza && u.eza.passive, ezL = u.eza && u.eza.leader, pas = u.passive, lea = u.leader;
      if (u.seza && ec.sameS) { ezP = over(ezP, u.seza.passive); ezL = over(ezL, u.seza.leader); }
      if (E.ezaSame(u)) { pas = over(pas, u.seza && ec.sameS ? u.seza.passive : u.eza.passive); lea = over(lea, u.seza && ec.sameS ? u.seza.leader : u.eza.leader); }
      const own = u.leaderOf && unit(u.leaderOf);
      const pid = num(u.passive.ext) ? num(u.passive.ext) : pas.rows.length || pas.set.name || pas.id ? doPassive(pas, 'passive skill') : null;
      u._leader = own ? null : num(u.leader.ext) ? num(u.leader.ext) : (lea.rows.length || lea.set.name || lea.id ? doLeader(lea, 'leader skill') : null);
      const lid = own ? (own._leader ?? own.leader.id ?? null) : u._leader;
      if (!pid) note('warn', `${nm}: no passive skill.`, u.uid); else if (!num(u.passive.ext) && !u.passive.set.itemized_description) note('warn', `${nm}: the passive has no itemized_description.`, u.uid);
      if (!lid) note('warn', `${nm}: no leader skill.`, u.uid);

      let uq = num(u.card.card_unique_info_id);
      if (u.uniq.own) { uq = N('card_unique_infos', u.uniq.id); add('card_unique_infos', { id: uq, name: u.uniq.name || u.card.name || nm, kana: u.uniq.kana || null }, !u.uniq.id); }
      else if (!uq) note('err', `${nm}: choose a card_unique_info_id or create a new one.`, u.uid);
      if (!num(u.card.character_id)) note('warn', `${nm}: character_id is empty.`, u.uid);

      const ids = E.cardIds(u);
      ids.forEach(cid => {
        const awk = u.pair && cid % 10 === 1 || !u.pair && u.suffix == 1;
        const d = { ...u.card, ...(awk ? u.awk : {}), id: cid, card_unique_info_id: uq, passive_skill_set_id: pid, leader_skill_set_id: lid };
        if (u.eza && awk) d.optimal_awakening_grow_type = num(u.growType) || Number(B);
        add('cards', d, !u.edit);
      });

      // category, nel formato trovato nel database
      const dup = u.cats.filter((c, i) => u.cats.indexOf(c) !== i); if (dup.length) note('err', `${nm}: duplicated category (${dup.join(', ')}).`, u.uid);
      if (!u.cats.length) note('warn', `${nm}: no categories.`, u.uid);
      if (u.cats.length && !fmt.table) note('err', 'No table linking cards and categories was found in the database.');
      if (fmt.table) ids.forEach(cid => {
        if (fmt.list) { if (u.cats.length) add(fmt.table, { ...fmt.extra, id: cid, [fmt.cardCol]: cid, [fmt.catCol]: JSON.stringify(u.cats.map(Number)) }, !u.edit); else if (clean) del(fmt.table, fmt.cardCol, cid); return; }
        if (clean) del(fmt.table, fmt.cardCol, cid);
        u.cats.forEach((c, i) => {
          const d = { ...fmt.extra, [fmt.cardCol]: cid, [fmt.catCol]: c };
          if (fmt.numCol) d[fmt.numCol] = i + 1;
          if (has(s, fmt.table, 'id')) d.id = fmt.idRule === 'card' ? cid * 1000 + i + 1 : (fmt._n = (fmt._n || fmt.max || 0) + 1);
          add(fmt.table, d, !u.edit);
        });
      });

      // super attack
      if (!u.supers.length) note('warn', `${nm}: no special attacks.`, u.uid);
      if (clean) ids.forEach(c => del('card_specials', 'card_id', c));
      const spSeen = {};
      u.supers.forEach((x, i) => {
        let sid = num(x.ext) || (x.id ? Number(x.id) : N('special_sets', null));
        if (!num(x.ext) && !spSeen[sid]) { spSeen[sid] = 1; add('special_sets', { ...x.set, id: sid }, !x.id); doRows('specials', 'special_set_id', sid, x, `special attack ${i + 1}, effect`); }
        if (!x.set.name && !num(x.ext)) note('warn', `${nm}: special attack ${i + 1} has no name.`, u.uid);
        ids.forEach((c, k) => {
          const v = num(c % 10 === 1 ? x.view1 : x.view0) ?? 0;
          if (!v && k === 0) note('warn', `${nm}: special attack "${x.set.name || i + 1}" has no view_id (animation).`, u.uid);
          const csid = N('card_specials', x.linkIds && x.linkIds[c % 10]);
          if (x.extra && x.link.style === 'Extra') add('extra_special_options', { ...x.extra.data, id: N('extra_special_options', x.extra.ids && x.extra.ids[c % 10]), card_special_id: csid }, !(x.extra.ids && x.extra.ids[c % 10]));
          add('card_specials', { ...x.link, id: csid, card_id: c, special_set_id: sid, view_id: v, causality_conditions: expr(x.link.causality_conditions, u, `${nm}, special attack ${i + 1}`) }, !x.linkIds);
        });
      });

      // active, standby, finish
      const doSet = (kind, sk, where) => {
        const K = { active: ['active_skill_sets', 'active_skills', 'active_skill_set_id', 'card_active_skills'], standby: ['standby_skill_sets', 'standby_skills', 'standby_skill_set_id', 'card_standby_skill_set_relations'], finish: ['finish_skill_sets', 'finish_skills', 'finish_skill_set_id', 'card_finish_skill_set_relations'] }[kind];
        const id = N(K[0], sk.id), d = { ...sk.set, id, causality_conditions: expr(sk.set.causality_conditions, u, `${nm}, ${where}`) };
        if (sk.ult) { d.ultimate_special_id = N('ultimate_specials', sk.ult.id); add('ultimate_specials', { ...sk.ult.data, id: d.ultimate_special_id }, !sk.ult.id); }
        if (sk.fin) { d.finish_special_id = N('finish_specials', sk.fin.id); add('finish_specials', { ...sk.fin.data, id: d.finish_special_id }, !sk.fin.id); }
        add(K[0], d, !sk.id); doRows(K[1], K[2], id, sk, where + ', effect');
        ids.forEach(c => { if (clean) del(K[3], 'card_id', c); });
        return { id, K };
      };
      if (clean && !u.active) ids.forEach(c => del('card_active_skills', 'card_id', c));
      if (u.active) { const r = num(u.active.ext) ? { id: num(u.active.ext), K: [0, 0, 0, 'card_active_skills'] } : doSet('active', u.active, 'active skill'); ids.filter(c => !u.active.linkIds || u.active.linkIds[c % 10]).forEach(c => add(r.K[3], { id: N(r.K[3], u.active.linkIds && u.active.linkIds[c % 10]), card_id: c, active_skill_set_id: r.id }, !u.active.linkIds)); }
      const link = [];
      const sb = u.standby.map((x, i) => doSet('standby', x, `standby ${i + 1}`)), fi = u.finish.map((x, i) => doSet('finish', x, `finish ${i + 1}`));
      const lk = (x, r, col) => ids.filter(c => !x.linkIds || x.linkIds[c % 10]).forEach(c => add(r.K[3], { id: N(r.K[3], (x.linkIds || {})[c % 10]), card_id: c, [col]: r.id }, !x.linkIds));
      sb.forEach((r, i) => lk(u.standby[i], r, 'standby_skill_set_id'));
      fi.forEach((r, i) => lk(u.finish[i], r, 'finish_skill_set_id'));
      if (!u.edit) sb.forEach(a => fi.forEach(b => link.push(['standby_skill_set_finish_skill_set_relations', { id: N('standby_skill_set_finish_skill_set_relations', null), standby_skill_set_id: a.id, finish_skill_set_id: b.id }])));
      link.forEach(([t, d]) => add(t, d, true));

      // EZA e Super EZA
      if (u.eza) {
        const gt = num(u.growType) || Number(B), cfg = ec, same = E.ezaSame(u), plan = E.ezaPlan(u), n = plan.length - (u.seza ? 1 : 0), cid = E.mainCard(u), had = u.edit && u.ezaHad || 0, made = {};
        const once = (sk, what, fn, base, id) => { if (sk.id && sk.id === base.id) return id; if (sk.id && made[what + sk.id]) return sk.id; if (!sk.rows.length && !sk.id) return id; if (sk.id) made[what + sk.id] = 1; return fn(sk, what); };
        const ep = same ? pid : once(ezP, 'EZA passive skill', doPassive, u.passive, pid), el = same ? lid : once(ezL, 'EZA leader skill', doLeader, u.leader, lid);
        const sp = u.seza && cfg.sameS ? ep : u.seza && once(u.seza.passive, 'Super EZA passive skill', doPassive, u.eza.passive, ep), sl = u.seza && cfg.sameS ? el : u.seza && once(u.seza.leader, 'Super EZA leader skill', doLeader, u.eza.leader, el);
        if (p.clean && !u.edit) del('optimal_awakening_growths', 'optimal_awakening_grow_type', gt);
        let none = false;
        plan.forEach((x, i) => {
          if (i < had) return; // an official EZA keeps its own steps
          const sup = i >= n, set = N('card_awakening_sets', null), item = E.medalOf(db, s, cfg, x.m), t = `${nm} ${sup ? 'Super EZA' : 'EZA'} step ${i + 1}`.slice(-60);
          add('optimal_awakening_growths', { id: N('optimal_awakening_growths', null), optimal_awakening_grow_type: gt, step: i + 1, lv_max: x.lv, skill_lv_max: x.sa, passive_skill_set_id: sup ? sp : i + 1 >= cfg.pAt ? ep : pid, leader_skill_set_id: sup ? sl : i + 1 >= cfg.lAt ? el : lid }, true);
          add('card_awakening_sets', { id: set, name: t, description: t }, true);
          if (item) add('card_awakenings', { id: N('card_awakenings', null), num: 1, awakening_item_id: item, quantity: num(cfg.q[i]) ?? x.q, card_awakening_set_id: set }, true); else none = true;
          add('card_awakening_routes', { id: N('card_awakening_routes', null), type: 'CardAwakeningRoute::Optimal', card_id: cid, awaked_card_id: cid, num: 1, card_awakening_set_id: set, optimal_awakening_step: i + 1, optimal_awakening_type: sup ? 2 : 1, description: null, priority: 0, open_at: '2020-01-01 00:00:00' }, true);
        });
        if (none) note('warn', `${nm}: the EZA has no medals. Open your database and choose them in EZA.`, u.uid);
        if (!same && !u.supers.some(x => Number(x.link.lv_start) >= 14)) note('warn', `${nm}: the EZA has no stronger special attack. Press "Add EZA special attacks" in EZA.`, u.uid);
        if (!had && u.eza.passive.rows.length && E.bare(u.eza.passive) === E.bare(u.passive)) note('warn', `${nm}: the EZA passive is still the same as the base one.`, u.uid);
      } else if (u.ezaHad) note('info', `${nm}: the EZA already in the game stays as it is.`, u.uid);
    }
    p.units.forEach(u => delete u._leader); delete fmt._n;
    p.newcats.forEach(c => { if (num(c.id) && c.name) add('card_categories', { id: num(c.id), name: c.name, kana: null, priority: num(c.priority) ?? 1 }, true); else note('err', 'A new category has no id or name.'); });
    p.free.forEach(f => { if (f.data.id === '' || f.data.id === undefined) note('err', `Misc Tables: a row of ${f.t} has no id.`); else add(f.t, f.data, !f.edit); });

    // scontri con righe già presenti
    const clash = {};
    if (E.real(db)) for (const r of rows) if (!r.del && r.own && r.data.id && inDb(r.t, r.data.id)) (clash[r.t] = clash[r.t] || []).push(r.data.id);
    for (const t in clash) note('err', `${t}: ${clash[t].length === 1 ? 'row' : clash[t].length + ' rows, including'} ${clash[t][0]} already in the game would be overwritten. Change the base ID.`);
    // valori scritti male
    for (const r of rows) if (!r.del && s[r.t]) for (const c of s[r.t]) { const v = r.data[c.name]; if (/int|float/.test(c.type) && typeof v === 'string' && v !== '' && isNaN(Number(v))) note('err', `${r.t}.${c.name}: "${v}" is not a number.`); }
    const gone = {};
    for (const r of rows) if (!s[r.t]) gone[r.t] = 1; for (const t in gone) note('warn', `Table ${t} is not in the database: its rows were left out.`);
    const same = {}; for (const r of rows) if (!r.del && r.data.id) { const k = r.t + r.data.id; if (same[k] && same[k] !== JSON.stringify(r.data)) note('err', `${r.t}: two different rows share id ${r.data.id}.`); same[k] = JSON.stringify(r.data); }
    return { rows: rows.filter(r => s[r.t]), notes };
  };
  E.real = db => !!db._real;
  E.findSub = (db, s, items) => {
    if (!has(s, 'sub_target_types')) return null;
    const [a] = items; if (!a) return null;
    for (const r of E.q(db, 'SELECT sub_target_type_set_id i FROM sub_target_types WHERE target_value_type=? AND target_value=?', [a[0], a[1]])) {
      const x = E.q(db, 'SELECT target_value_type t, target_value v FROM sub_target_types WHERE sub_target_type_set_id=?', [r.i]);
      if (x.length === items.length && items.every(i => x.some(y => y.t === i[0] && y.v === i[1]))) return r.i;
    }
    return null;
  };

  /* ---------- SQL ---------- */
  const ORDER = ['card_categories', 'characters', 'card_unique_infos', 'sub_target_type_sets', 'sub_target_types', 'skill_causalities', 'leader_skill_sets', 'leader_skills', 'passive_skill_sets', 'passive_skills', 'passive_skill_set_relations', 'special_sets', 'specials', 'ultimate_specials', 'active_skill_sets', 'active_skills', 'finish_specials', 'standby_skill_sets', 'standby_skills', 'finish_skill_sets', 'finish_skills', 'battle_params', 'transformation_descriptions', 'cards', 'card_category_id_aggregations', 'card_card_categories', 'card_specials', 'extra_special_options', 'card_active_skills', 'card_standby_skill_set_relations', 'card_finish_skill_set_relations', 'standby_skill_set_finish_skill_set_relations', 'optimal_awakening_growths', 'card_awakening_sets', 'card_awakenings', 'card_awakening_routes'];
  const lit = v => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
  const undef = d => d === null || d === undefined || /^null$/i.test(d) ? null : d.replace(/^'(.*)'$/s, '$1');
  E.value = (c, v, now) => {
    const isNum = /int|float|real|num|double/.test(c.type);
    if (v === undefined && /^(created_at|updated_at)$/.test(c.name)) return now;
    if (v === '' && (isNum || /json/.test(c.type) || !c.notnull)) v = null;
    if (typeof v === 'boolean') v = v ? 1 : 0;
    if (v === null || v === undefined) {
      const d = undef(c.dflt); if (d !== null) return isNum ? Number(d) : d;
      if (!c.notnull) return null;
      return isNum ? 0 : /date|time/.test(c.type) ? now : /json/.test(c.type) ? '{}' : '';
    }
    return isNum && !isNaN(Number(v)) ? Number(v) : typeof v === 'number' ? v : String(v).replace(/\r\n/g, '\n');
  };
  /* ---------- EZA: steps, medals and quantities as in the official ones ---------- */
  const isLR = u => Number(u.card.rarity) === 5;
  E.ezaPlan = u => (isLR(u) ? [[150, 22, 10, 'r'], [150, 24, 15, 'r'], [150, 25, 20, 'r']] : [[125, 10, 3, 'b'], [125, 11, 5, 'b'], [130, 11, 7, 'b'], [130, 12, 10, 's'], [130, 13, 30, 's'], [135, 14, 30, 'g'], [140, 15, 30, 'r']]).concat(u.seza ? [isLR(u) ? [150, 25, 30, 'x'] : [140, 15, 30, 'x']] : []).map(x => ({ lv: x[0], sa: x[1], q: x[2], m: x[3] }));
  E.ezaLv = u => isLR(u) ? 24 : 14;
  // every official EZA and the medals it asks for
  E.medals = (db, s) => {
    if (db._med) return db._med; const by = new Map();
    if (E.real(db) && has(s, 'card_awakenings') && has(s, 'awakening_items')) for (const r of E.q(db, "SELECT r.card_id c, r.optimal_awakening_step p, r.optimal_awakening_type t, a.awakening_item_id i, w.name n, c.name cn, c.rarity r, c.element e, c.character_id ch, c.card_unique_info_id uq FROM card_awakening_routes r JOIN card_awakenings a ON a.card_awakening_set_id=r.card_awakening_set_id JOIN awakening_items w ON w.id=a.awakening_item_id JOIN cards c ON c.id=r.card_id WHERE r.type LIKE '%Optimal' ORDER BY r.card_id, p, a.num")) {
      const x = by.get(r.c) || { id: r.c, name: r.n.replace(/\s*\[[^\]]*\]\s*$/, ''), card: r.cn, r: r.r, e: r.e, ch: r.ch, uq: r.uq, m: {} }; by.set(r.c, x);
      const k = r.t === 2 ? 'x' : { Bronze: 'b', Silver: 's', Gold: 'g', Rainbow: 'r', SUPER: 'x' }[(/\[([^\]]*)\]/.exec(r.n) || [])[1]] || 'r'; if (!x.m[k]) x.m[k] = r.i;
    }
    return db._med = [...by.values()].filter(x => x.m.r).reverse();
  };
  E.medalOf = (db, s, cfg, k) => { const f = E.medals(db, s).find(x => x.id === Number(cfg.src)), m = f ? f.m : cfg.med || {}; return m[k] || m.r || null; };
  // the EZA writes over the passive and leader skill the card already has
  E.ezaSame = u => !!(u.eza && u.edit && !u.ezaHad && u.ezaCfg && u.ezaCfg.same);
  // fills in what is missing: medals of the same character when the game has them
  E.ezaSetup = (db, s, u) => {
    const pl = E.ezaPlan(u), c = u.ezaCfg || {}, n = pl.length - (u.seza ? 1 : 0), o = { ...c }, q = Array.isArray(c.q) ? c.q : [], same = c.lr === isLR(u), l = E.medals(db, s);
    o.lr = isLR(u); o.q = pl.map((x, i) => same && q[i] !== undefined && q[i] !== null ? q[i] : x.q); o.pAt = same && c.pAt ? Math.min(c.pAt, n) : n; o.lAt = same && c.lAt ? Math.min(c.lAt, n) : n;
    const w = f => l.find(x => f(x) && x.r === Number(u.card.rarity)) || l.find(f), nm = String(u.card.name || '').toLowerCase(), ch = num(u.card.character_id), uq = num(u.card.card_unique_info_id);
    const f = c.src ? l.find(x => x.id === Number(c.src)) : w(x => x.id === Number(u.src)) || (nm && ch && w(x => x.ch === ch && x.card.toLowerCase() === nm)) || (ch && w(x => x.ch === ch)) || (uq && w(x => x.uq === uq)) || (nm && w(x => x.card.toLowerCase() === nm)) || w(() => true);
    if (f) { o.src = f.id; o.med = f.m; } return o;
  };
  // raises the ATK and DEF percentages, rounded like the game's
  E.BOOST = { 1: [0], 2: [0], 3: [0, 1], 59: [0], 60: [0], 61: [0, 1], 98: [0, 1] };
  E.boost = (sk, pct) => { let n = 0; for (const r of sk.rows) { const ix = E.BOOST[Number(r.data.efficacy_type)]; if (!ix || Number(r.data.calc_option) !== 2) continue; const v = E.vals('passive_skills', r); if (Number(r.data.efficacy_type) === 98 && Number(v[2]) > 1) continue; let hit = 0; ix.forEach(i => { const a = Number(v[i]); if (!(a > 0)) return; const b = a * (1 + pct / 100), g = b >= 50 ? 10 : b >= 15 ? 5 : 1, z = Math.max(a, Math.round(b / g) * g); E.setVal('passive_skills', r, i, z); if (z !== a) (sk._was = sk._was || []).push([a, z]); hit = 1; }); n += hit; } return n; };
  // same words, new numbers: only ATK and DEF percentages are touched. Returns null when a new value found no place in the text
  E.boostText = sk => { const was = sk._was || []; delete sk._was; const t = sk.set.itemized_description; if (!t || !was.length) return null; const m = new Map(was), hit = new Set(), to = (x, v) => { const n = m.get(Number(v)); if (n === undefined) return x + v; hit.add(Number(v)); return x + n; };
    const out = t.split('\n').map(l => /ATK|DEF/.test(l) ? l.replace(/((?:ATK|DEF)(?![a-z])[^\d%]{0,14})(\d+)(?=%)/g, (a, x, v) => to(x, v)).replace(/(up to )(\d+)(?=%)/g, (a, x, v) => to(x, v)) : l).join('\n'); return [...m.keys()].every(k => hit.has(k)) ? out : null; };
  // a copy of every special attack of the base card, starting at the official level
  E.ezaSupers = u => { if (u.supers.some(x => Number(x.link.lv_start) >= 14)) return 0; const l = u.supers.filter(x => !Number(x.link.lv_start)); l.forEach(x => { const c = clone(x); delete c.id; delete c.linkIds; if (c.extra) delete c.extra.ids; c.rows.forEach(r => delete r.id); c.link.lv_start = E.ezaLv(u); u.supers.push(c); }); return l.length; };
  // creates the whole EZA in one go: k is 'eza' or 'seza'
  E.makeEza = (db, s, p, u, k, pct, cat, keep) => {
    const src = k === 'seza' ? u.eza : u, o = { passive: clone(src.passive), leader: clone(u.leaderOf ? skill() : src.leader) };
    [o.passive, o.leader].forEach(x => { delete x.id; delete x.ext; x.rows.forEach(r => { delete r.id; delete r.rel; if (r.tf) { delete r.tf.ids; delete r.tf.param; delete r.tf.descId; } }); });
    u[k] = o; const over = !!u.edit && !keep; if (k === 'eza') { u.ezaCfg = { ...u.ezaCfg, same: over && !u.ezaHad ? 1 : 0 }; } else u.ezaCfg = { ...u.ezaCfg, sameS: over ? 1 : 0 }; u.ezaCfg = E.ezaSetup(db, s, u); const n = pct ? E.boost(o.passive, pct) : 0; if (n) o.passive.set.itemized_description = E.boostText(o.passive) || E.passiveText(p, db, u, o.passive, cat); else delete o.passive._was;
    return { boosted: n, supers: k === 'eza' && !u.ezaCfg.same ? E.ezaSupers(u) : 0 };
  };
  E.bare = sk => JSON.stringify(sk.rows.map(r => [r.data, r.tf]));

  E.sql = (p, built, s) => {
    const now = E.now(), by = {}, dropped = {}; let n = 0;
    built.rows.forEach(r => (by[r.t] = by[r.t] || []).push(r));
    const ts = Object.keys(by).sort((a, b) => ((ORDER.indexOf(a) + 1) || 99) - ((ORDER.indexOf(b) + 1) || 99));
    let out = `-- ${p.name.replace(/\n/g, ' ')}\n-- ${p.units.map(u => `${(u.card.name || '').replace(/\n/g, ' ')} (${E.cardIds(u).join(', ')})`).join('; ')}\n-- Created ${now}\n`;
    for (const t of ts) {
      const seen = {}; let body = '';
      [...new Map(by[t].filter(r => r.del).map(r => [r.del.join(), r.del])).values()].forEach(d => { body += `DELETE FROM "main"."${t}" WHERE "${d[0]}" = ${lit(d[1])};\n`; });
      for (const r of by[t]) if (!r.del) {
        for (const k in r.data) if (!s[t].some(c => c.name === k) && r.data[k] !== null && r.data[k] !== '') (dropped[t] = dropped[t] || new Set()).add(k);
        const st = `INSERT OR REPLACE INTO "main"."${t}" (${s[t].map(c => `"${c.name}"`).join(', ')}) VALUES (${s[t].map(c => lit(E.value(c, r.data[c.name], now))).join(', ')});\n`;
        if (!seen[st]) { seen[st] = 1; body += st; n++; }
      }
      out += `\n-- ${t}\n${body}`;
    }
    return { sql: out, n, tables: ts.map(t => [t, by[t].filter(r => !r.del).length]).filter(x => x[1]), dropped };
  };
  // Applica la patch dentro una transazione, controlla i collegamenti, poi annulla tutto.
  E.test = (db, s, p, sql) => {
    const bad = []; db.run('SAVEPOINT prova');
    try {
      db.exec(sql);
      const one = (q, a) => E.q(db, q, a)[0];
      for (const u of p.units) for (const id of E.cardIds(u)) {
        const c = one('SELECT * FROM cards WHERE id=?', [id]); if (!c) { bad.push(`Card ${id} was not created.`); continue; }
        const ref = (t, v, what) => { if (v && has(s, t) && !one(`SELECT 1 x FROM "${t}" WHERE id=?`, [v])) bad.push(`Card ${id}: ${what} ${v} does not exist in ${t}.`); };
        ref('passive_skill_sets', c.passive_skill_set_id, 'passive_skill_set_id'); ref('leader_skill_sets', c.leader_skill_set_id, 'leader_skill_set_id'); ref('card_unique_infos', c.card_unique_info_id, 'card_unique_info_id');
        if (E.real(db)) { ref('characters', c.character_id, 'character_id'); for (let i = 1; i < 8; i++) ref('link_skills', c[`link_skill${i}_id`], 'link_skill_id'); E.q(db, 'SELECT view_id v FROM card_specials WHERE card_id=?', [id]).forEach(r => ref('special_views', r.v, 'view_id')); }
        E.q(db, 'SELECT special_set_id v FROM card_specials WHERE card_id=?', [id]).forEach(r => ref('special_sets', r.v, 'special_set_id'));
        if (c.optimal_awakening_grow_type && has(s, 'optimal_awakening_growths')) {
          const g = E.q(db, 'SELECT * FROM optimal_awakening_growths WHERE optimal_awakening_grow_type=?', [c.optimal_awakening_grow_type]); if (!g.length) bad.push(`Card ${id}: its EZA has no steps.`);
          g.forEach(x => { ref('passive_skill_sets', x.passive_skill_set_id, `EZA step ${x.step} passive`); ref('leader_skill_sets', x.leader_skill_set_id, `EZA step ${x.step} leader skill`); });
          if (has(s, 'card_awakening_sets')) E.q(db, "SELECT card_awakening_set_id v FROM card_awakening_routes WHERE card_id=? AND type LIKE '%Optimal'", [id]).forEach(r => ref('card_awakening_sets', r.v, 'EZA awakening set'));
        }
      }
    } catch (e) { bad.push('SQLite rejected the patch: ' + e.message); }
    db.run('ROLLBACK TO prova'); db.run('RELEASE prova'); return [...new Set(bad)];
  };
  // Un database modificato: copia in memoria + patch
  E.patched = (SQL, db, sql) => { const d = new SQL.Database(db.export()); d.exec(sql); const b = d.export(); d.close(); return b; };

  /* ---------- importazione ---------- */
  const strip = (r, ...k) => { const o = { ...r }; ['id', 'created_at', 'updated_at', ...k].forEach(x => delete o[x]); if ('causality_conditions' in o) o.causality_conditions = E.exprFromJson(o.causality_conditions); return o; };
  E.pairOf = (db, id) => E.q(db, 'SELECT * FROM cards WHERE id IN (?,?) ORDER BY id', [Math.floor(id / 10) * 10, Math.floor(id / 10) * 10 + 1]);
  E.importCard = (db, s, fmt, id, mode) => {
    const edit = mode === 'edit', keep = v => edit ? v : undefined;
    const c = E.q(db, 'SELECT * FROM cards WHERE id=?', [id])[0]; if (!c) throw new Error(`Card ${id} is not in the database.`);
    let pr = E.pairOf(db, id);
    if (edit && pr.length === 2 && (pr[0].passive_skill_set_id !== pr[1].passive_skill_set_id || pr[0].leader_skill_set_id !== pr[1].leader_skill_set_id)) pr = [c];
    if (edit && pr.length === 2) {
      const sig = x => JSON.stringify([E.q(db, 'SELECT special_set_id a,style b,lv_start c,eball_num_start d,priority e,causality_conditions f FROM card_specials WHERE card_id=? ORDER BY 1,2,3,4', [x.id]), fmt.table ? E.q(db, `SELECT "${fmt.catCol}" v FROM "${fmt.table}" WHERE "${fmt.cardCol}"=? ORDER BY 1`, [x.id]) : 0, ...[['active_skill_set_id', 'card_active_skills'], ['standby_skill_set_id', 'card_standby_skill_set_relations'], ['finish_skill_set_id', 'card_finish_skill_set_relations']].map(([c, t]) => has(s, t) ? E.q(db, `SELECT ${c} v FROM ${t} WHERE card_id=? ORDER BY 1`, [x.id]) : 0)]);
      if (sig(pr[0]) !== sig(pr[1])) pr = [c];
    }
    const base = String(Math.floor(id / 10)), u = E.newUnit(base); u.edit = edit; u.src = id;
    u.pair = !edit || pr.length === 2; u.suffix = id % 10;
    const c0 = u.pair ? pr.find(x => x.id % 10 === 0) || c : c, c1 = u.pair ? pr.find(x => x.id % 10 === 1) || c : c;
    const skipCol = ['passive_skill_set_id', 'leader_skill_set_id'];
    // per una carta nuova contano i valori della carta scelta; la differenza tra 0 e 1 resta
    const main = edit ? c0 : { ...(c.id % 10 ? { ...c, lv_max: c0.lv_max, grow_type: c0.grow_type, potential_board_id: c0.potential_board_id } : c) };
    u.card = strip(main, ...skipCol); u.awk = {};
    const ref = edit ? c1 : { ...c, lv_max: c1.lv_max, grow_type: c1.grow_type, potential_board_id: c1.potential_board_id };
    for (const k in ref) if (!['id', 'created_at', 'updated_at', ...skipCol].includes(k) && ref[k] !== u.card[k]) u.awk[k] = ref[k];
    if (!edit) { if (u.card.resource_id == null) u.card.resource_id = id; delete u.card.optimal_awakening_grow_type; delete u.awk.optimal_awakening_grow_type; delete u.awk.resource_id; }
    const uq = E.q(db, 'SELECT * FROM card_unique_infos WHERE id=?', [c.card_unique_info_id])[0];
    u.uniq = edit ? { own: false, name: uq ? uq.name : '', kana: '' } : { own: false, name: uq ? uq.name : c.name, kana: uq ? uq.kana || '' : '' };
    if (fmt.list) { const r = E.q(db, `SELECT "${fmt.catCol}" v FROM "${fmt.table}" WHERE "${fmt.cardCol}"=?`, [id])[0]; try { u.cats = r ? JSON.parse(r.v) : []; } catch { u.cats = []; } }
    else if (fmt.table) u.cats = E.q(db, `SELECT "${fmt.catCol}" v FROM "${fmt.table}" WHERE "${fmt.cardCol}"=? ORDER BY ${fmt.numCol ? `"${fmt.numCol}"` : 1}`, [id]).map(r => r.v);

    const rowsOf = (t, where, v, drop) => E.q(db, `SELECT * FROM "${t}" WHERE "${where}"=? ORDER BY id`, [v]).map(r => ({ id: keep(r.id), _src: r.id, data: strip(r, drop) }));
    const tf = (t, rows) => rows.forEach(r => {
      const ef = Number(r.data.efficacy_type), v = E.vals(t, r);
      if (![79, 103, 131].includes(ef) || !Number(v[0])) return;
      r.tf = { card: Number(v[0]) };
      if (ef === 103 && Number(v[2])) { const bp = E.q(db, 'SELECT * FROM battle_params WHERE param_no=? ORDER BY idx', [v[2]]); r.tf.p = {}; bp.forEach(b => r.tf.p[b.idx] = b.value); if (edit) { r.tf.param = Number(v[2]); r.tf.ids = {}; bp.forEach(b => r.tf.ids[b.idx] = b.id); } else delete r.tf.p[6]; }
      if (has(s, 'transformation_descriptions')) { const d = E.q(db, 'SELECT * FROM transformation_descriptions WHERE skill_id=? AND skill_type=?', [r._src, t === 'passive_skills' ? 'PassiveSkill' : t === 'active_skills' ? 'ActiveSkill' : t === 'standby_skills' ? 'StandbySkill' : 'FinishSkill'])[0]; if (d) { r.tf.desc = d.description; r.tf.descId = keep(d.id); } }
    });
    const done = a => { a.forEach(r => delete r._src); return a; };
    const passive = pid => {
      const o = skill(), x = pid && E.q(db, 'SELECT * FROM passive_skill_sets WHERE id=?', [pid])[0]; if (!x) return o;
      o.id = keep(pid); o.set = strip(x);
      o.rows = E.q(db, 'SELECT p.*, r.id AS _rel FROM passive_skill_set_relations r JOIN passive_skills p ON p.id=r.passive_skill_id WHERE r.passive_skill_set_id=? ORDER BY r.id', [pid]).map(r => ({ id: keep(r.id), rel: keep(r._rel), _src: r.id, data: strip(r, '_rel') }));
      tf('passive_skills', o.rows); done(o.rows); return o;
    };
    const leader = lid => { const o = skill(), x = lid && E.q(db, 'SELECT * FROM leader_skill_sets WHERE id=?', [lid])[0]; if (!x) return o; o.id = keep(lid); o.set = strip(x); o.rows = done(rowsOf('leader_skills', 'leader_skill_set_id', lid, 'leader_skill_set_id')); return o; };
    u.passive = passive(c.passive_skill_set_id); u.leader = leader(c.leader_skill_set_id);

    const other = E.q(db, 'SELECT * FROM card_specials WHERE card_id=?', [id % 10 ? id - 1 : id + 1]);
    u.supers = E.q(db, 'SELECT * FROM card_specials WHERE card_id=? ORDER BY lv_start, eball_num_start, id', [id]).map(cs => {
      const ss = E.q(db, 'SELECT * FROM special_sets WHERE id=?', [cs.special_set_id])[0] || { name: '' };
      const alike = o => !o._used && o.style === cs.style && o.lv_start === cs.lv_start && o.eball_num_start === cs.eball_num_start && o.priority === cs.priority;
      const tw = other.find(o => alike(o) && o.special_set_id === cs.special_set_id && o.causality_conditions === cs.causality_conditions) || (edit ? null : other.find(alike)); if (tw) tw._used = 1;
      const x = { id: keep(cs.special_set_id), set: strip(ss), rows: done(rowsOf('specials', 'special_set_id', cs.special_set_id, 'special_set_id')), link: strip(cs, 'card_id', 'special_set_id', 'view_id') };
      x['view' + id % 10] = cs.view_id; x['view' + (1 - id % 10)] = tw ? tw.view_id : cs.view_id;
      if (edit) { x.linkIds = { [id % 10]: cs.id }; if (tw) x.linkIds[1 - id % 10] = tw.id; }
      if (has(s, 'extra_special_options')) [cs, tw].forEach(o => { const e = o && E.q(db, 'SELECT * FROM extra_special_options WHERE card_special_id=?', [o.id])[0]; if (e) { x.extra = x.extra || { data: strip(e, 'card_special_id') }; if (edit) (x.extra.ids = x.extra.ids || {})[o.card_id % 10] = e.id; } });
      return x;
    });
    const setOf = (T, tr, col, rel) => {
      if (!has(s, rel)) return [];
      return E.q(db, `SELECT * FROM "${rel}" WHERE card_id=? ORDER BY id`, [id]).map(l => {
        const x = E.q(db, `SELECT * FROM "${T}" WHERE id=?`, [l[col]])[0]; if (!x) return null;
        const o = { id: keep(x.id), set: strip(x), rows: rowsOf(tr, col, x.id, col) }; tf(tr, o.rows); done(o.rows);
        if (edit) { o.linkIds = {}; E.q(db, `SELECT * FROM "${rel}" WHERE "${col}"=?`, [x.id]).forEach(r => { if (Math.floor(r.card_id / 10) === Math.floor(id / 10)) o.linkIds[r.card_id % 10] = r.id; }); }
        const ult = x.ultimate_special_id && E.q(db, 'SELECT * FROM ultimate_specials WHERE id=?', [x.ultimate_special_id])[0]; if (ult) o.ult = { id: keep(ult.id), data: strip(ult) };
        const fin = x.finish_special_id && E.q(db, 'SELECT * FROM finish_specials WHERE id=?', [x.finish_special_id])[0]; if (fin) o.fin = { id: keep(fin.id), data: strip(fin) };
        return o;
      }).filter(Boolean);
    };
    u.active = setOf('active_skill_sets', 'active_skills', 'active_skill_set_id', 'card_active_skills')[0] || null;
    u.standby = setOf('standby_skill_sets', 'standby_skills', 'standby_skill_set_id', 'card_standby_skill_set_relations');
    u.finish = setOf('finish_skill_sets', 'finish_skills', 'finish_skill_set_id', 'card_finish_skill_set_relations');

    const gt = c1.optimal_awakening_grow_type || c.optimal_awakening_grow_type;
    if (gt) {
      const g = E.q(db, 'SELECT * FROM optimal_awakening_growths WHERE optimal_awakening_grow_type=? ORDER BY step', [gt]), n = Number(c.rarity) === 5 ? 3 : 7;
      const st = x => x && ({ passive: passive(x.passive_skill_set_id), leader: leader(x.leader_skill_set_id) });
      u.eza = st(g.find(x => x.step === n)) || null; u.seza = u.eza ? st(g.find(x => x.step === n + 1)) || null : null;
      if (u.eza) { if (edit) { u.growType = gt; u.ezaHad = g.length; } u.ezaCfg = E.ezaSetup(db, s, u); }
    }
    return u;
  };
  E.tfRows = u => [u.passive, u.active, ...u.standby, ...u.finish, u.eza && u.eza.passive, u.seza && u.seza.passive].filter(Boolean).flatMap(x => x.rows).filter(r => r.tf);
  // Importa una carta e, se richiesto, tutte le forme collegate, riagganciandole tra loro.
  E.importChain = (db, s, fmt, p, id, mode, chain, base) => {
    const map = {}, out = [], todo = [id];
    while (todo.length && out.length < 12) {
      const cid = todo.shift(), b = Math.floor(cid / 10); if (map[b]) continue;
      let u; try { u = E.importCard(db, s, fmt, cid, mode); } catch (e) { if (cid === id) throw e; continue; }
      map[b] = u; out.push(u);
      if (chain) E.tfRows(u).forEach(r => { if (!map[Math.floor(r.tf.card / 10)]) todo.push(r.tf.card); });
    }
    out.forEach((u, i) => {
      if (mode !== 'edit') { const first = base || E.freeBase(db, p); u.base = i === 0 ? String(first) : E.freeBase(db, { units: [...p.units, ...out.slice(0, i)] }, Number('4' + String(first).slice(1)) + (i - 1 + (String(first)[0] === '4' ? 1 : 0)) * 1000); }
      if (i && mode !== 'edit') { u.leaderOf = out[0].uid; u.leader = skill(); }
    });
    out.forEach(u => E.tfRows(u).forEach(r => { const t = map[Math.floor(r.tf.card / 10)]; if (t) { r.tf.to = t.uid; } }));
    p.units.push(...out); return out;
  };
  // Legge una patch SQL, anche nel vecchio formato: la applica a tabelle vuote senza vincoli e poi la rilegge.
  E.readPatch = (SQL, db, s, text) => {
    const tmp = new SQL.Database(), made = {}, fixed = [], gone = [];
    const mk = (t, cols) => { tmp.run(`CREATE TABLE "${t}" (${cols.map(c => c === 'id' ? '"id" INTEGER PRIMARY KEY' : `"${c}"`).join(', ')})`); made[t] = new Set(cols); };
    for (const t in s) mk(t, s[t].map(c => c.name));
    const re = /INSERT\s+(?:OR\s+\w+\s+)?INTO\s+(?:["`\[]?main["`\]]?\s*\.\s*)?["`\[]?(\w+)["`\]]?\s*\(([^)]*)\)\s*(?:VALUES|SELECT)/gi; let m;
    while ((m = re.exec(text))) {
      const t = m[1], cols = m[2].split(',').map(c => c.trim().replace(/^["`\[]|["`\]]$/g, '')).filter(Boolean);
      if (!made[t]) { mk(t, cols.includes('id') ? cols : ['id', ...cols]); gone.push(t); }
      else cols.forEach(c => { if (!made[t].has(c)) { tmp.run(`ALTER TABLE "${t}" ADD COLUMN "${c}"`); made[t].add(c); if (!fixed.includes(t + '.' + c)) fixed.push(t + '.' + c); } });
    }
    tmp.exec(text.replace(/^﻿/, '').replace(/^\s*(BEGIN|COMMIT|END)(\s+TRANSACTION)?\s*;/gim, '').replace(/^\s*PRAGMA[^;]*;/gim, ''));
    const changes = (text.match(/^\s*UPDATE\s/gim) || []).length, dels = (text.match(/^\s*DELETE\s/gim) || []).length;
    const fmt = E.catFormat(db, s); let cats = 0;
    // vecchie category, una riga ciascuna -> lista unica per carta
    if (fmt.list && made.card_card_categories && gone.includes('card_card_categories')) {
      const by = {}; E.q(tmp, 'SELECT card_id c, card_category_id v FROM card_card_categories ORDER BY card_id, num, id').forEach(r => { const a = by[r.c] = by[r.c] || []; if (!a.includes(r.v)) a.push(r.v); });
      for (const c in by) { tmp.run(`INSERT OR REPLACE INTO "${fmt.table}"(id,"${fmt.cardCol}","${fmt.catCol}") VALUES(?,?,?)`, [Number(c), Number(c), JSON.stringify(by[c])]); cats++; }
      tmp.run('DROP TABLE card_card_categories'); delete made.card_card_categories; gone.splice(gone.indexOf('card_card_categories'), 1);
    }
    const tables = Object.keys(made).filter(t => s[t]).map(t => [t, E.q(tmp, `SELECT count(*) n FROM "${t}"`)[0].n]).filter(x => x[1]);
    return { tmp, cards: E.q(tmp, 'SELECT id,name,rarity,element FROM cards ORDER BY id'), tables, fixed, gone, cats, changes, dels };
  };
  E.patchRows = rp => rp.tables.flatMap(([t]) => E.q(rp.tmp, `SELECT * FROM "${t}"`).map(data => ({ t, data: Object.fromEntries(Object.entries(data).filter(([k]) => !/^(created_at|updated_at)$/.test(k))) })));
  // Converte una patch vecchia nello schema del database aperto.
  E.convert = (SQL, db, s, text) => { const rp = E.readPatch(SQL, db, s, text), r = E.sql({ name: 'Converted patch', units: [] }, { rows: E.patchRows(rp) }, s); rp.tmp.close(); return { ...rp, ...r }; };
  // Riversa le righe della patch nel database aperto (solo in memoria), così si possono importare le carte.
  E.mergePatch = (db, s, rp) => { for (const [t] of rp.tables) { const cols = s[t].map(c => c.name), st = db.prepare(`INSERT OR REPLACE INTO "${t}" (${cols.map(c => `"${c}"`)}) VALUES (${cols.map(() => '?')})`); E.q(rp.tmp, `SELECT * FROM "${t}"`).forEach(r => st.run(s[t].map(c => E.value(c, r[c.name] ?? undefined, E.now())))); st.free(); } rp.tmp.close(); };


  /* ---------- spiegazioni e testo del gioco ---------- */
  const name = (l, id) => { const x = l.find(y => y[0] === Number(id)); return x ? x[1] : `Type ${id}`; };
  E.name = name;
  const bitN = b => { b = Number(b); const n = ['AGL', 'TEQ', 'INT', 'STR', 'PHY']; if (b === 31) return 'all Types'; if (b === 63) return 'any'; const o = n.filter((_, i) => b & (1 << i)); if (b & 32) o.push('Rainbow'); return o.length ? o.join(', ') : String(b); };
  E.condOf = (p, db, k) => { if (/^C/.test(k)) { const c = p.conds.find(x => x.key === k); return c && [num(c.type), c.v1, c.v2, c.v3]; } const r = E.q(db, 'SELECT causality_type t,cau_val1 a,cau_val2 b,cau_val3 c FROM skill_causalities WHERE id=?', [Number(k)])[0]; return r && [r.t, r.a, r.b, r.c]; };
  E.condText = (c, cat) => {
    if (!c) return 'unknown causality'; const [t, a, b, n] = c, W = ['on the team', 'among enemies', 'attacking this turn'];
    switch (Number(t)) {
      case 1: return `HP ≥ ${a}%`; case 2: return `HP ≤ ${a}%`; case 3: return `Ki ≥ ${a}%`; case 4: return `Ki < ${a}%`; case 15: return `${a}+ enemies`; case 16: return Number(a) === 2 ? 'only 1 enemy' : `fewer than ${a} enemies`; case 17: return `enemy HP ≥ ${a}%`; case 18: return `enemy HP ≤ ${a}%`; case 24: return 'after being hit'; case 25: return 'after a final blow'; case 30: return 'after guarding'; case 40: return 'the attack is a Super Attack'; case 43: return 'after evading'; case 61: return 'attacked during the turn';
      case 41: { const x = E.nameSet && E.nameSet(b); return `${n}+ ${x ? `named "${x.q}"` : `of name set ${b}`} ${W[a] || ''}`; }
      case 5: return `from battle turn ${+a + 1}`; case 19: return `attacker slot ${+a + 1}`; case 34: return `${n}+ "${cat(b)}" ${W[a] || ''}`;
      case 42: return `${b}+ Ki Spheres (${bitN(a)})`; case 44: return `after ${b} ${['', 'Super Attacks', 'attacks performed', 'attacks received', 'guards', 'evasions'][a] || 'actions'}`;
      case 46: return `${n}+ ${Number(b) === 32 ? 'Super' : Number(b) === 64 ? 'Extreme' : bitN(b)} ${W[a] || ''}`; case 51: return `for ${a} turns from entry`; case 55: return `from turn ${+a + 1} after entry`;
    }
    const d = C.cau.find(x => x[0] === Number(t)); return (d ? d[1] : `causality_type ${t}`) + (d && d[2].length ? ` (${[a, b, n].slice(0, d[2].length).join(', ')})` : '');
  };
  E.exprText = (p, db, src, cat) => { if (!src) return ''; let t; try { t = E.parseExpr(src); } catch (e) { return e.message; } const f = (n, top) => Array.isArray(n) ? (top ? '' : '(') + n.slice(1).map(x => f(x)).join(n[0] === '&' ? ' and ' : ' or ') + (top ? '' : ')') : E.condText(E.condOf(p, db, String(n)), cat); return t === null ? '' : f(t, true); };
  E.rowText = (p, db, t, r, cat) => {
    const d = r.data, v = E.vals(t, r).map(Number), e = Number(d.efficacy_type), c = Number(d.calc_option), sg = [1, 3].includes(c) ? '−' : c === 4 ? '=' : '+', pc = c === 2 || c === 3 ? '%' : '';
    let w = name(C.eff, e);
    if ([1, 2, 5, 59, 60, 86].includes(e)) w += ` ${sg}${v[0]}${pc}` + (e === 5 && v[1] ? ` to ${v[0] + v[1] - 1}` : ''); else if ([3, 61].includes(e)) w += v[0] === v[1] ? ` ${sg}${v[0]}${pc}` : ` ${sg}${v[0]}${pc} / ${sg}${v[1]}${pc}`;
    else if (e === 13 || e === 27) w += ` ${100 - v[0]}%`; else if (e === 90 || e === 91 || e === 4) w += ` ${v[0]}%`; else if (e === 81) w += `, ${v[2]}% Super`; else if (e === 104) w += ` +${v[0]}%, +${v[1]}%, +${v[2]}%`;
    else if (e === 82 || e === 83) w = (e === 82 ? `HP, ATK & DEF +${v[1]}%` : `Ki +${v[1]}`) + (v[0] === 31 ? '' : ` (${bitN(v[0])})`); else if (e === 98) w = `${['ATK', 'DEF', 'Critical', 'Evasion', 'Damage reduction', 'Ki'][v[2]] || ''} +${v[0]} each time, up to ${v[1]}`;
    else if (e === 68) w = `${['', 'ATK', 'HP', 'DEF', 'Critical', 'Evasion', 'Damage reduction'][v[1]] || ''} +${v[2]} per Ki Sphere (${bitN(v[0])})`; else if (e === 96) w = `Ki +${v[1]} per Ki Sphere (${bitN(v[0])})`; else if ([79, 103, 131].includes(e)) w += r.tf && r.tf.to && p.units.find(u => u.uid === r.tf.to) ? ` into ${p.units.find(u => u.uid === r.tf.to).card.name || 'unnamed form'}` : ` into ${(r.tf && r.tf.card) || v[0] || '…'}`;
    const o = []; if (Number(d.target_type) !== 1) o.push(name(C.target, d.target_type));
    if (d.sub_target_type_set_id && String(d.sub_target_type_set_id) !== '0') o.push(E.subText(p, db, d.sub_target_type_set_id, cat));
    if (d.exec_timing_type !== undefined && t === 'passive_skills') o.push(name(C.timing, d.exec_timing_type));
    const n = Number(d.turn); if (n >= 99) o.push('permanent'); else if (n > 1) o.push(`${n} turns`); if (Number(d.is_once)) o.push('once only');
    const pr = Number(d.probability ?? d.prob ?? 100); if (pr < 100) o.push(`${pr}% chance`);
    const x = E.exprText(p, db, d.causality_conditions, cat); if (x) o.push('if ' + x);
    return [w, o.join(' · ')];
  };
  E.subItems = (p, db, v) => /^S/.test(v) ? (p.subs.find(x => x.key === v) || { items: [] }).items : E.q(db, 'SELECT target_value_type t,target_value v FROM sub_target_types WHERE sub_target_type_set_id=?', [Number(v)]).map(r => [r.t, r.v]);
  E.subText = (p, db, v, cat) => { if (String(v) === '0') return 'no limit'; const i = E.subItems(p, db, v); return i.length ? i.map(x => x[0] === 1 ? `"${cat(x[1])}"` : x[0] === 2 ? `not "${cat(x[1])}"` : `type ${x[0]}: ${x[1]}`).join(' and ') : `set ${v}`; };
  // Bozza del testo inglese mostrato nel gioco, con le icone del formato attuale
  const UP = '{passiveImg:up_g}', DN = '{passiveImg:down_r}';
  const chance = p => p >= 100 ? '' : p >= 70 ? 'Great chance' : p >= 50 ? 'High chance' : p >= 30 ? 'Medium chance' : 'Rare chance';
  E.enRow = (p, db, u, r, cat, step) => {
    const d = r.data, v = E.vals('passive_skills', r).map(Number), e = Number(d.efficacy_type), c = Number(d.calc_option), neg = c === 1 || c === 3, pr = Number(d.probability ?? 100), ar = neg ? DN : UP, P = c === 2 || c === 3 ? '%' : '';
    const who = { 2: 'All allies\' ', 3: "Enemy's ", 4: "All enemies' ", 12: "Super Class allies' ", 13: "Extreme Class allies' ", 14: "Super Class enemies' ", 15: "Extreme Class enemies' ", 16: "All allies' " }[Number(d.target_type)] || '';
    const sub = d.sub_target_type_set_id && String(d.sub_target_type_set_id) !== '0' ? E.subItems(p, db, d.sub_target_type_set_id).filter(x => x[0] === 1).map(x => `"${cat(x[1])}"`).join(' ') : '';
    const W = sub ? `${sub} Category allies' ` : who, ki = n => `Ki ${neg ? '-' : '+'}${n}`;
    const ch = (full, gen) => pr >= 100 ? full : `${chance(pr)} of ${gen}`;
    const o = { 1: `${W}ATK ${v[0]}${P}${ar}`, 2: `${W}DEF ${v[0]}${P}${ar}`, 3: v[0] === v[1] ? `${W}ATK & DEF ${v[0]}${P}${ar}` : `${W}ATK ${v[0]}${P}${ar} and DEF ${v[1]}${P}${ar}`, 4: `Recovers ${v[0]}% HP`, 5: W + ki(v[0]) + (v[1] ? ` to ${v[0] + v[1] - 1} randomly` : ''), 9: ch('Stuns the enemy', 'stunning the enemy'), 13: `${W}Damage reduction rate ${100 - v[0]}%${UP}`, 24: "Disables the enemy's guard", 48: ch("Seals the enemy's Super Attack", "sealing the enemy's Super Attack"), 50: 'Nullifies unfavorable effects', 52: ch('Survives K.O. attacks', 'surviving K.O. attacks'), 59: `ATK ${v[0]}${P}${UP} per Ki Sphere obtained`, 60: `DEF ${v[0]}${P}${UP} per Ki Sphere obtained`, 61: `ATK & DEF ${v[0]}${P}${UP} per Ki Sphere obtained`, 76: ch('Attacks are effective against all Types', 'attacks becoming effective against all Types'), 78: ch('Guards all attacks', 'guarding all attacks'), 90: v[0] >= 100 ? 'Performs a critical hit' : `Chance of performing a critical hit ${v[0]}%${UP}`, 91: v[0] >= 100 ? "Evades enemy's attack (including Super Attack)" : `Chance of evading enemy's attack ${v[0]}%${UP}`, 94: 'Nullifies stun', 100: 'Nullifies Super Attack seal', 28: `Recovers ${v[0]}% of damage dealt as HP`, 71: `The ${v[0] > v[1] ? 'less' : 'more'} HP remaining, the greater the ATK boost within the turn (up to ${Math.max(v[0], v[1])}%${UP})`, 72: `The ${v[0] > v[1] ? 'less' : 'more'} HP remaining, the greater the DEF boost within the turn (up to ${Math.max(v[0], v[1])}%${UP})`, 73: `The ${v[0] > v[1] ? 'less' : 'more'} HP remaining, the greater the ATK & DEF boost within the turn (up to ${Math.max(v[0], v[1])}%${UP})`, 92: 'Attacks guaranteed to hit', 97: `Absorbs it and recovers ${v[0]}% of the damage absorbed as HP`, 114: 'Unable to attack', 119: ch('Nullifies it', 'nullifying it'), 101: "Foresees enemy's Super Attack", 103: 'Transforms', 111: ch("Disables enemy's action", "disabling enemy's action"), 123: 'Draws enemy attacks', 120: `Counters with ${v[1] >= 400 ? 'tremendous' : 'enormous'} power`, 109: `Revives with ${v[0]}% HP recovered`, 131: 'Exchanges' }[e];
    let s2 = o || '';
    if (e === 81) s2 = v[2] >= 100 ? ch('Launches an additional Super Attack', 'launching an additional Super Attack') : v[2] ? `Launches an additional attack that has a ${chance(v[2]).toLowerCase()} of becoming a Super Attack` : 'Launches an additional attack';
    if (e === 96) s2 = `Receives an additional Ki +${v[1]} per ${v[0] === 32 ? 'Rainbow ' : v[0] === 31 ? 'Type ' : ''}Ki Sphere obtained`;
    if (e === 68) s2 = `${['', 'ATK', 'HP', 'DEF', 'Chance of performing a critical hit', "Chance of evading enemy's attack", 'Damage reduction rate'][v[1]]} ${v[2]}%${UP}${/sphere/i.test(r.sec || '') ? '' : ` per ${{ 1: 'AGL ', 2: 'TEQ ', 4: 'INT ', 8: 'STR ', 16: 'PHY ', 31: 'Type ', 32: 'Rainbow ' }[v[0]] || ''}Ki Sphere obtained`}`;
    if (e === 98) s2 = v[2] === 5 ? `Ki +${v[0]} (up to +${v[1]})` : `${['ATK', 'DEF', 'Chance of performing a critical hit', "Chance of evading enemy's attack", 'Damage reduction rate'][v[2]]} ${v[0]}%${UP} (up to ${v[1]}%)`;
    if (e === 98 && d.causality_conditions && { 5: 1, 6: 1, 7: 1 }[Number(d.exec_timing_type)]) s2 += Number(d.exec_timing_type) === 5 ? ' for every attack performed' : ' for every attack received';
    const sph = b => { const l = bitN(b).split(', '); return l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0]; }, T5 = x => ['AGL', 'TEQ', 'INT', 'STR', 'PHY', 'Rainbow'][x];
    if (e === 67) { const T = ['AGL', 'TEQ', 'INT', 'STR', 'PHY'], of = b => T.filter((_, i) => b & (1 << i)), ex = of(31 & ~v[0]), to = v[1] === 32 ? 'Rainbow' : of(v[1]).join(', ').replace(/, (?=\w+$)/, ' or '); s2 = v[0] > 31 || !to ? `Randomly changes ${sph(v[0])} Ki Spheres to ${sph(v[1])} Ki Spheres` : ex.length < 3 ? `Randomly changes Ki Spheres of a certain Type${ex.length ? ` (${ex.join(' & ')} excluded)` : ''} to ${to} Ki Spheres` : of(v[1]).length > 1 ? `Changes Ki Spheres: ${of(v[0]).join(' & ')} to ${to}` : `Randomly changes ${of(v[0]).join(' or ')} Ki Spheres to ${to} Ki Spheres`; } if (e === 51) s2 = `Changes Ki Spheres: ${T5(v[0])} to ${T5(v[1])}`; if (e === 69) s2 = `Changes all Ki Spheres to ${T5(v[0])} Ki Spheres`;
    if (!s2) s2 = `[${name(C.eff, e)} ${v.filter(Boolean).join(', ')}]`;
    if (step) s2 += step(v, e); const n = Number(d.turn); if (Number(d.is_once) && n < 99) s2 = '{passiveImg:once}' + s2; if (n >= 99 || e === 98) s2 = '{passiveImg:forever}' + s2; else if (n > 1) s2 += ` for ${n} turns`; if (Number(d.target_type) === 16) s2 += ' (self excluded)';
    return s2;
  };
  E.enCond = (c, u, cat) => {
    if (!c) return 'when the condition is met'; const [t, a, b, n] = c.map(Number), ki = x => Math.round(x / 100 * (Number(u.card.eball_mod_num100) || 4)), ord = x => x + (['th', 'st', 'nd', 'rd'][x] || 'th'), pl = x => x === 1 ? '' : 's';
    const g = x => x === 32 ? 'Super Class' : x === 64 ? 'Extreme Class' : bitN(x);
    const nm = i => { const x = E.nameSet && E.nameSet(i); return x ? `"${x.q}"${x.ex ? ` (${x.ex})` : ''}` : `set ${i}`; }, TY = x => ({ 1: 'AGL Type', 2: 'TEQ Type', 4: 'INT Type', 8: 'STR Type', 16: 'PHY Type' })[x] || g(x), an = x => (/^[AEIO]/.test(x) ? 'an ' : 'a ') + x;
    return ({ 1: `when HP is ${a}% or more`, 17: `when the enemy's HP is ${a}% or more`, 18: `when the enemy's HP is ${a}% or less`, 33: `when HP is between ${a}% and ${b}%`, 39: `when attacking ${an(TY(a))} enemy`, 41: a === 1 ? `when there is an enemy whose name includes ${nm(b)}` : `when there is an ally whose name includes ${nm(b)} ${a === 2 ? 'attacking in the same turn' : 'on the team'}`, 45: `when there is a "${cat(b)}" Category ${a === 1 ? 'enemy' : 'ally'} whose name includes ${nm(n)}${a === 1 ? '' : a === 2 ? ' attacking in the same turn' : ' on the team'}`, 48: `when receiving an attack from an enemy who is hit by the character's ${{ 2: 'Ultra Super Attack', 3: 'Active Skill', 4: 'Unit Super Attack', 6: 'EX Super Attack' }[a] || 'Super Attack'}`, 49: `when receiving ${{ 1: 'a Ki Blast', 2: 'an Unarmed', 4: 'a Physical' }[a] || 'a'} Super Attack`, 54: "after the character's or an ally's Revival Skill is activated", 58: 'when a Domain is active', 61: 'after receiving an attack', 67: a === 2 ? `when all allies are ${g(b)} characters` : a === 0 ? `when all allies are "${cat(b)}" Category characters` : 'when the condition is met', 68: `when the target enemy is in the following status: ${{ 5: '{passiveImg:atk_down}', 6: '{passiveImg:def_down}', 9: '{passiveImg:stun}', 11: '{passiveImg:astute}' }[a] || a}`, 2: `when HP is ${a}% or less`, 3: ki(a) >= 24 ? 'when attacking with 24 Ki' : `when attacking with ${ki(a)} or more Ki`, 4: `when attacking with ${Math.ceil(a / 100 * (Number(u.card.eball_mod_num100) || 4) - 1e-6) - 1} or less Ki`, 5: `starting from the ${ord(a + 1)} turn from the start of battle`, 14: 'as the 1st attacker in a turn', 15: `when facing ${a} or more enemies`, 16: a <= 2 ? 'when facing only 1 enemy' : `when facing ${a - 1} or less enemies`, 19: `as the ${ord(a + 1)} attacker in a turn`, 24: 'after receiving an attack', 25: 'after delivering a final blow', 30: 'after guard is activated', 40: 'when the attack is a Super Attack', 42: `${b} or more ${{ 1: 'AGL ', 2: 'TEQ ', 4: 'INT ', 8: 'STR ', 16: 'PHY ', 31: 'Type ', 32: 'Rainbow ' }[a] || ''}Ki Sphere${pl(b)} obtained`, 43: 'after evading an attack', 47: "after the character's Revival Skill is activated", 51: `for ${a} turn${pl(a)} from the character's entry turn`, 55: `starting from the ${ord(a + 1)} turn from the character's entry turn`, 56: 'when receiving a normal attack',
      34: a === 1 ? `when there is a "${cat(b)}" Category enemy` : a === 2 ? (n <= 2 ? `when there is another "${cat(b)}" Category ally attacking in the same turn` : `when there are ${n} "${cat(b)}" Category allies attacking in the same turn`) : n === 1 ? `when there is a "${cat(b)}" Category ally on the team` : n === 2 ? `when there is another "${cat(b)}" Category ally on the team` : `when another ${n - 1} or more "${cat(b)}" Category allies are on the team`,
      44: `after ${['', 'performing', 'performing', 'receiving', 'activating guard', 'evading'][a]} ${b} or more ${['', 'Super Attack', 'attack', 'attack', 'time', 'attack'][a]}s in battle`, 46: a === 1 ? `when there is ${an(TY(b))} enemy` : a === 2 ? (n === 1 ? `when there is ${an(TY(b))} ally attacking in the same turn` : `when there are ${n} ${TY(b)} allies attacking in the same turn`) : n === 1 ? `when there is ${an(TY(b))} ally on the team` : `when ${n} or more ${TY(b)} allies are on the team` })[t] || 'when the condition is met';
  };
  E.rowHead = (p, db, u, r, cat) => {
      const d = r.data; let h = '', tr = null; try { tr = E.parseExpr(d.causality_conditions); } catch { tr = null; }
      const f = n => Array.isArray(n) ? n.slice(1).map(f).join(n[0] === '&' ? ' and ' : ', or ') : E.enCond(E.condOf(p, db, String(n)), u, cat);
      if (tr !== null) h = f(tr).replace(/ and (when|if) /g, ' and '); else h = { 3: 'when attacking', 4: 'when attacking', 5: Number(d.efficacy_type) === 98 ? 'for every attack performed' : 'after the attack hits', 6: 'when receiving an attack', 7: Number(d.efficacy_type) === 98 ? 'for every attack received' : 'after receiving an attack', 9: 'at the end of turn' }[Number(d.exec_timing_type)] || '';
      if (Number(r.data.passive_skill_effect_id)) h = 'activates the Entrance Animation ' + (h || "upon the character's entry");
      return h ? h[0].toUpperCase() + h.slice(1) : 'Basic effect(s)';
  };
  // the same boost repeated with 1, 2, 3… allies or Ki Spheres is one line: "Per … ally on the team … (up to …)"
  E.steps = (p, db, u, sk, cat) => {
    const G = new Map(); sk.rows.forEach((r, i) => { let t = null; try { t = E.parseExpr(r.data.causality_conditions); } catch { } if (t === null) return; const l = Array.isArray(t) ? (t[0] === '|' ? t.slice(1) : []) : [t]; if (!l.length || l.some(Array.isArray)) return;
      const c = l.map(k => E.condOf(p, db, String(k))); if (c.some(x => !x)) return; const a = c.map(x => x.map(Number)), n = [34, 46].includes(a[0][0]) ? 3 : a[0][0] === 42 ? 2 : 0; if (!n || a.some(x => ![34, 46, 42].includes(x[0]) || (x[0] === 42 ? 2 : 3) !== n || x[n] !== a[0][n] || x[1] !== a[0][1] && n === 3)) return;
      const d = r.data, k = JSON.stringify([a.map(x => x.slice(0, n)), E.vals('passive_skills', r), d.efficacy_type, d.target_type, d.sub_target_type_set_id, d.exec_timing_type, d.turn, d.is_once, d.probability, d.calc_option, r.sec]); let g = G.get(k); if (!g) G.set(k, g = { a, n, i: [], c: [] }); g.i.push(i); g.c.push(a[0][n]); });
    const M = new Map(); G.forEach(g => { const c = g.c, s = c[1] - c[0]; if (c.length < 2 || c.some((x, i) => i && x - c[i - 1] !== s) || g.n === 3 && (s !== 1 || c[0] > 2) || g.n === 2 && c[0] !== s) return; let h;
      const q = g.a.map(x => x[0] === 34 ? `"${cat(x[2])}"` : x[0] === 46 ? `${{ 32: 'Super Class', 64: 'Extreme Class' }[x[2]] || bitN(x[2]) + ' Type'} ally` : ({ 1: 'AGL', 2: 'TEQ', 4: 'INT', 8: 'STR', 16: 'PHY', 31: 'Type', 32: 'Rainbow' }[x[2 - 1]] || '')), or = q.length > 1 ? q.slice(0, -1).join(', ') + ' or ' + q[q.length - 1] : q[0], two = q.length > 1;
      if (g.n === 2) h = `For every ${s > 1 ? s + ' ' : ''}${or ? or + ' ' : ''}Ki Sphere${s > 1 ? 's' : ''} obtained`; else { const w = g.a[0][1], all = g.a.every(x => x[0] === 34); h = w === 1 ? `Per existing ${all ? or + ' Category' : or.replace(/ ally/g, '')} enemy` : `Per ${all ? or + ' Category ally' : g.a.map((x, i) => x[0] === 34 ? q[i] + ' Category ally' : q[i]).join(' or ')} ${w ? 'attacking in the same turn' : 'on the team'}${c[0] === 2 ? ' (self excluded)' : ''}${two ? ` (depending on which ${all ? 'Category ' : ''}has more members)` : ''}`; }
      const N = c.length; M.set(g.i[0], { h, step: (v, e) => [1, 2, 3, 90, 91].includes(e) ? ` (up to ${v[0] * N}%)` : e === 13 ? ` (up to ${(100 - v[0]) * N}%)` : e === 5 ? ` (up to +${v[0] * N})` : e === 81 ? ` (up to ${N} times within a turn)` : '' }); g.i.slice(1).forEach(i => M.set(i, null)); });
    return M;
  };
  E.passiveText = (p, db, u, sk, cat) => {
    const st = E.steps(p, db, u, sk, cat);
    const g = new Map(), old = E.secs(sk.set.itemized_description).map(x => x.h), rk = h => { const i = old.indexOf(h); return i < 0 ? 99 : i; };
    sk.rows.forEach((r, i) => { const s = st.get(i); if (s === null) return; const h = r.sec || s && s.h || E.rowHead(p, db, u, r, cat); if (!g.has(h)) g.set(h, []); g.get(h).push(E.enRow(p, db, u, r, cat, s && s.step)); });
    const o = [...g].sort((a, b) => /^Activates/.test(b[0]) - /^Activates/.test(a[0]) || (b[0] === 'Basic effect(s)') - (a[0] === 'Basic effect(s)') || rk(a[0]) - rk(b[0]));
    return E.format(o.map(([h, l]) => `*${h}*\n${[...new Set(l)].map(x => '- ' + x).join('\n')}`).join('\n'), 'passive');
  };

  /* ---------- sections of a passive: a *title* and the lines under it ---------- */
  E.secs = t => { const o = []; let cur = null, hd = 0; for (const l of String(t || '').split('\n')) { const x = l.trim();
      if (hd) { cur.r += '\n' + l; if (/\*$/.test(x)) hd = 0; continue; }
      if (x[0] === '*') { cur = { r: l, b: [] }; o.push(cur); hd = !(x.length > 1 && x.endsWith('*')); continue; }
      if (!cur) { if (!x) continue; cur = { r: '', b: [] }; o.push(cur); } cur.b.push(l); }
    return o.map(x => ({ h: x.r.replace(/\s+/g, ' ').trim().replace(/^\*|\*$/g, '').trim(), r: x.r, b: x.b.join('\n') })); };
  // what a title means in code: when the effects run and the condition they need. Conditions are [type, v1, v2, v3]
  E.headCode = (h, u) => { const t = String(h || ''), n100 = Number(u && u.card.eball_mod_num100) || 4; let m, c = []; const tm = /^at the end of turn/i.test(t) ? 9 : /^for every attack (performed|launched)|^for every super attack performed/i.test(t) ? 5 : /^(for every|after) .*(receiv|evad)/i.test(t) ? 7 : /^(when|before) (receiving|evading)/i.test(t) ? 6 : /when receiving/i.test(t) ? 6 : /ki spheres? obtained/i.test(t) ? 15 : /delivering a final blow/i.test(t) ? 14 : /attacking( with|$| as)|before attacking/i.test(t) && !/attacking in the same turn/i.test(t) ? 4 : 1;
    if ((m = /HP is (\d+)% or (more|less)/i.exec(t))) c.push([m[2] === 'more' ? 1 : 2, +m[1], 0, 0]); if ((m = /(\d+) or more Ki|with (24) Ki/i.exec(t)) && tm === 4) c.push([3, Math.round((+m[1] || +m[2]) / n100 * 100), 0, 0]);
    if ((m = /starting from the (\d+)\w+ turn from the character/i.exec(t))) c.push([55, +m[1] - 1, 0, 0]); else if ((m = /starting from the (\d+)\w+ turn/i.exec(t))) c.push([5, +m[1] - 1, 0, 0]); if ((m = /for (\d+) turns? from the character/i.exec(t))) c.push([51, +m[1], 0, 0]); if (/^as the 1st attacker/i.test(t)) c.push([14, 0, 0, 0]); if (/only 1 enemy/i.test(t)) c.push([16, 2, 0, 0]); return { t: tm, c }; };
  E.secHead = h => h ? E.format(`*${h.replace(/\*/g, '')}*`, 'passive') : '';
  E.secJoin = l => l.map(x => [x.r, x.b].filter(y => y !== '').join('\n')).join('\n');
  const KW = { 1: 'ATK', 2: 'DEF', 3: 'ATK|DEF', 4: 'Recover', 5: 'Ki', 9: 'stun', 13: 'damage reduction', 24: 'guard', 27: 'damage reduction', 28: 'absorb|recover', 38: 'link', 47: 'guard', 48: 'seal', 50: 'negative effects|nullif', 51: 'changes', 52: 'K\\.O|survive|revive', 53: 'DEF', 59: 'per .*Ki Sphere|ATK', 60: 'per .*Ki Sphere|DEF', 61: 'per .*Ki Sphere|ATK', 67: 'changes', 68: 'Ki Sphere|ATK|DEF|critical|evad|reduction', 69: 'changes', 71: 'HP', 72: 'HP', 73: 'HP', 76: 'effective against', 78: 'guard', 79: 'transform|giant', 81: 'additional', 90: 'critical', 91: 'evad', 92: 'guaranteed to hit|hit', 94: 'stun', 96: 'Ki', 98: 'up to', 99: 'nullif|reduction', 101: 'foresee', 103: 'transform', 109: 'reviv', 111: 'action', 119: 'nullif', 120: 'counter' };
  const toks = t => new Set(String(t).toLowerCase().replace(/[^a-z0-9%]+/g, ' ').split(' ').filter(x => x && !/^(a|an|the|or|and|is|are|of|in|to|on|there|category|s|effect|attack|attacks|attacking|turn)$/.test(x)));
  // which section each effect belongs to: the one chosen by hand, or the best match by condition and numbers
  E.secOf = (p, db, u, sk, cat, list) => {
    const S = list || E.secs(sk.set.itemized_description), T = S.map(x => ({ h: x.h.toLowerCase(), t: toks(x.h), l: E.format(x.b, 'passive').replace(/\n(?!- )/g, ' ').split('\n') }));
    let prev = -1; return sk.rows.map(r => {
      if (r.sec) { const i = S.findIndex(x => x.h === r.sec); if (i >= 0) return prev = i; }
      const h = E.rowHead(p, db, u, r, cat), hl = h.toLowerCase(), ht = toks(h), basic = h === 'Basic effect(s)', v = E.vals('passive_skills', r).map(Number), e = Number(r.data.efficacy_type), tm = Number(r.data.exec_timing_type), kw = KW[e] && new RegExp(KW[e], 'i'), val = [13, 27].includes(e) ? [100 - v[0], v[0]] : e === 68 ? [v[2]] : v.slice(0, 2).filter(x => x > 0);
      let best = -1, top = 2.5; const tn = Number(r.data.turn); T.forEach((x, i) => {
        let a = i === prev ? .6 : 0; if (x.h === hl) a += 6; else if (basic ? /^basic/.test(x.h) : ht.size) { if (basic) a += 5; else { let n = 0; ht.forEach(k => { if (x.t.has(k)) n++; }); a += 5 * n / Math.max(ht.size, x.t.size); } }
        if (/^for every/.test(x.h) && e !== 98) a -= 1.5; if (tm === 6 || tm === 7) { if (/receiv|evad/.test(x.h)) a += 1.5; } else if (tm === 3 || tm === 4) { if (/^when attacking$/.test(x.h)) a += 1; } if (Number(r.data.passive_skill_effect_id) && /entrance animation/.test(x.h)) a += 6;
        if (/ki sphere/.test(x.h) && /^for every|obtained/.test(x.h) && (e >= 59 && e <= 66 || e === 68 || e === 96)) a += 4; if (basic && Number(r.data.is_once) && /entrance animation/.test(x.h)) a += 3.4; if (e === 110 && i === prev) a += 3;
        let c = 0; x.l.forEach(l => { let k = kw && kw.test(l) ? 1.5 : 0; if (val.some(n => new RegExp(`(^|\\D)${n}(\\D|$)`).test(l))) k += kw && k ? 2.5 : .5; if (k && (tm === 3 || tm === 4) && /when attacking/i.test(l)) k += .7; if (k && tm === 6 && /when receiving/i.test(l)) k += .7; if (k && tn > 1 && tn < 99) k += new RegExp(`for ${tn} turn`).test(l) ? 2 : -1; if (k > c) c = k; });
        a += c; if (a > top) { top = a; best = i; } });
      if (best >= 0) prev = best; return best; });
  };

  if (isNode) module.exports = E; else root.E = E;
})(typeof window !== 'undefined' ? window : globalThis);
