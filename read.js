// Reads a passive written in words and turns it into effects. No interface here: plain functions, so they can be tested alone.
(root => {
  const SPH = { agl: 1, teq: 2, int: 4, str: 8, phy: 16, rainbow: 32 }, TI = { agl: 0, teq: 1, int: 2, str: 3, phy: 4, rainbow: 5 }, CLS = { super: 32, extreme: 64 };
  const CH = { rare: 15, low: 15, small: 15, medium: 30, high: 50, great: 70, 'very high': 70 }, W = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
  const R = {};

  /* ---------- 1. tidy words: names in quotes become @0, @1… and the game's symbols become short marks ---------- */
  const tidy = (t, x) => {
    t = String(t || '').replace(/[“”«»]/g, '"').replace(/[‘’`]/g, "'").replace(/\{\s*passiveImg\s*:\s*(\w+)\s*\}/gi, ' <$1> ').replace(/<up_g>|<down_y>/g, m => m === '<up_g>' ? ' ' : ' <dn> ').replace(/<down_r>/g, ' <dn> ').replace(/\s+/g, ' ');
    if (x.catRe) t = t.split(/("[^"]*")/).map((s, i) => i % 2 ? s : s.replace(x.catRe, '"$1"')).join('').replace(/""+/g, '"');
    t = t.replace(/"([^"]*)"/g, (m, n) => { x.names.push({ q: n.replace(/\s+/g, ' ').trim(), ex: '' }); return ` @${x.names.length - 1} `; });
    t = t.replace(/@(\d+)\s*\(([^)]*?excluded)\)/gi, (m, i, e) => { x.names[i].ex = e.replace(/@(\d+)/g, (a, j) => x.names[j].q); return '@' + i; });
    t = t.toLowerCase().replace(/[–—−]/g, '-').replace(/turn\(s\)/g, 'turns').replace(/\(s\)/g, 's').replace(/≥|>=/g, ' at least ').replace(/≤|<=/g, ' at most ').replace(/\bki blasts?\b/g, 'kiblast').replace(/\b(ki )?orbs?\b/g, 'ki spheres').replace(/\bki spheres?\b/g, 'sphere').replace(/(?<!\bki )\bspheres?\b(?! k)/g, 'sphere').replace(/\bultra super attack\b/g, 'ultrasuper').replace(/\bunit super attack\b/g, 'unitsuper').replace(/\bex super attack\b/g, 'exsuper').replace(/\bsuper attacks?\b/g, 'superattack').replace(/\b(super)\b(?= (and|&|,))/g, '$1').replace(/\bcategories\b/g, 'category');
    t = t.replace(/\b(one|two|three|four|five|six|seven)\b/g, m => W[m]).replace(/(\d+)\s*\+(?=\s*(ki|sphere|rainbow|agl|teq|int|str|phy|type|super|extreme|@|enem|all(y|ies)|attack))/g, '$1 or more ').replace(/\bplus (\d+)/g, '+$1').replace(/\bfirst(?= (?:attacker|slot|or|position|to))/g, '1st').replace(/\bsecond(?= (?:attacker|slot|or|position|to))/g, '2nd').replace(/\bthird(?= (?:attacker|slot|position|to))/g, '3rd').replace(/\b(from|after) turn (\d+)(?: onwards?)?/g, '$1 the $2th turn').replace(/\bas (1st|2nd|3rd)/g, 'as the $1').replace(/\b(hp|health) (?:drops?|falls?|goes|gets|is) (?:to )?(?=below|under|above|over|at |to )/g, 'hp is ').replace(/\b(?:collecting|getting|holding) (?=\d+ or more|an? )/g, 'with ').replace(/^once (?=hp|the |there|\d)/, 'when ').replace(/(\d+)% chance (?:of|to) (?:do |deal |land )?(?:a )?crit(?:ical)?(?: hits?)?(?=$|[ ,.;)])/g, '$1% chance of performing a critical hit').replace(/(\d+)% chance (?:of|to) (?:dodg(?:e|ing)|evade)(?: (?:an? |the )?(?:enemy's? )?attacks?)?/g, '$1% chance of evading').replace(/(\d+)% (crit(?:ical)?(?: hit)?|dodge|evasion|evade) (?:chance|rate)/g, '$2 chance $1%');
    t = t.replace(/\(depending on [^)]*\)/g, ' ').replace(/\(whichever [^)]*\)/g, ' ');
    t = t.replace(/\s+/g, ' ').replace(/\(count starts [^)]*\)/g, ' ').replace(/when the name of an ally who is attacking in the same turn or an enemy includes (@\d+)/g, 'when there is an ally whose name includes $1 attacking in the same turn or an enemy whose name includes $1').replace(/meets up with .*? and (?=can perform)/g, '').replace(/(type sphere) obtained (\([a-z &,]+ excluded\))/g, '$1 $2 obtained').replace(/\bnon-(agl|teq|int|str|phy) sphere/g, 'non$1 sphere').replace(/after the enemy launches a superattack at the character|for every superattack the enemy launches at the character/g, m => m[0] === 'a' ? 'after receiving or evading a superattack' : 'for every superattack received or evaded');
    return t.replace(/\s+([,)%])/g, '$1').replace(/\s+/g, ' ').trim();
  };

  /* ---------- 2. conditions ---------- */
  const LIST = '@\\d+(?:(?:\\s*,\\s*(?:or\\s+)?|\\s+(?:or|and)\\s+|\\s*/\\s*)@\\d+)*', TYL = '(?:agl|teq|int|str|phy|rainbow|type)(?:(?:\\s*,\\s*(?:or\\s+)?|\\s+or\\s+|\\s*/\\s*)(?:agl|teq|int|str|phy|rainbow))*';
  const ids = s => (String(s || '').match(/@\d+/g) || []).map(y => +y.slice(1)), N = s => Number(s), or = l => l.length === 1 ? l[0] : ['|', ...l], and = l => l.length === 1 ? l[0] : ['&', ...l];
  const ENT = new RegExp(`(?:(another|no other|other|no|an|a|all|any)\\s+)?(?:(\\d+)\\s+(?:or\\s+(more|less|fewer)\\s+)?)?(?:(existing|other)\\s+)?(?:(super|extreme)(?:\\s+class)?\\s+)?(?:(agl|teq|int|str|phy)(?:\\s+type)?\\s+)?(?:(${LIST})\\s+(?:category\\s+)?)?(?:(super|extreme)\\s+class\\s+)?(all(?:y|ies)|enem(?:y|ies)|members?|characters)\\b(?:\\s+(?:whose\\s+names?\\s+(?:includes?|contains?)|named|with)\\s+(${LIST}))?(?:\\s+(?:is |are )?(on the team|in the team|on your team|attacking in the same turn|attacking in the turn|in the same turn|on the same turn|attacking this turn|this turn|in the same rotation))?`);
  const AT = [
    [/after receiving or evading a superattack|for every superattack received or evaded/, (m, x) => { x.post = 1; return and([or([[24, 0, 0, 0], [43, 0, 0, 0]]), [40, 0, 0, 0]]); }],
    [/on the (\d+(?:st|nd|rd|th)(?:(?:, | & | and |, & )\d+(?:st|nd|rd|th))*) turns? from (?:the )?character's entry turn/, m => or(m[1].match(/\d+/g).map(n => N(n) === 1 ? [51, 1, 0, 0] : and([[55, N(n) - 1, 0, 0], [51, N(n), 0, 0]])))],
    [/(?<=(?:performing|receiving|evading|performs|receives) .*\bor )(receiv|evad|perform)(?:ing|es|s) (\d+)(?: or more)? attacks?(?: in battle)?/, (m, x) => [44, { receiv: 3, evad: 5, perform: 2 }[m[1]], N(m[2]), 0]],
    [/from the (\d+)\w* to the (\d+)\w* turns? (?:from|of|after) (?:the )?(?:character'?s? )?(?:entry|appearance)(?: turn)?/, m => and([[55, N(m[1]) - 1, 0, 0], [51, N(m[2]), 0, 0]])],
    [/(?:starting )?(?:from|after) the (\d+)\w* turn(?: onwards?)? (?:from|of|after) (?:the )?(?:start of (?:the )?)?battle(?: start)?/, m => [5, N(m[1]) - 1, 0, 0]],
    [/(?:starting )?(?:from|after) the (\d+)\w* turn(?: onwards?)?(?: (?:from|of|after) (?:the )?(?:character'?s? )?(?:entry|appearance|start)(?: turn)?)?/, m => [55, N(m[1]) - 1, 0, 0]],
    [/(?:for|within|during|in)(?: the)?(?: first)? (\d+) turns? (?:from|of|after) (?:the )?(?:character'?s? )?(?:entry|appearance|start)(?: turn)?/, m => [51, N(m[1]), 0, 0]],
    [/(?:for|during) the first (\d+) turns?/, m => [51, N(m[1]), 0, 0]],
    [/(?:if |when )?(?:the |that )?(?:(?:target )?enemy'?s?|an enemy whose|enemies whose) hp is (\d+)% or (less|more|below|above)|(?<=following status: (?:(?:<\w+>|or|,)\s*)*)hp is (\d+)% or (less|more)/, m => [/less|below/.test(m[2] || m[4]) ? 18 : 17, N(m[1] || m[3]), 0, 0]],
    [/hp is (?:between )?(\d+)% (?:and|to|-) (\d+)%/, m => [33, N(m[1]), N(m[2]), 0]],
    [/(?:hp|health) (?:is |at )?(?:at )?(\d+)% or (more|less|above|below|higher|lower|over|under)|(\d+)% or (more|less) (?:of )?hp/, m => [/less|below|lower|under/.test(m[2] || m[4]) ? 2 : 1, N(m[1] || m[3]), 0, 0]],
    [/(?:hp|health) (?:is |at )?(at least|at most|above|below|over|under|more than|less than|higher than|lower than|>|<) ?(\d+)%/, m => [/most|below|under|less|lower|</.test(m[1]) ? 2 : 1, N(m[2]), 0, 0]],
    [/hp is full|full hp|max hp/, () => [1, 100, 0, 0]],
    [new RegExp(`(?:with )?(?:(at least )?(\\d+)(?: or (more|less|fewer))?|an?) (?:(sweet treat|${TYL}) )?sphere(?: \\(([a-z &,]+) excluded\\))?(?: is| are)?(?: obtained| collected)?`), (m, x) => { if (m[0].length < 8) return null; const n = N(m[2] || 1), t = m[4] || '', ex = (m[5] || '').match(/agl|teq|int|str|phy/g) || [], l = /sweet/.test(t) ? [448] : t === 'type' ? (ex.length ? Object.keys(SPH).slice(0, 5).filter(k => !ex.includes(k)).map(k => SPH[k]) : [31]) : t ? (t.match(/agl|teq|int|str|phy|rainbow/g) || []).map(k => SPH[k]) : [63]; x.sph = 1; return or(l.map(b => [42, b, n, 0])); }],
    [/(?:as )?(?:the )?(?:character is )?(?:the )?(\d)(?:st|nd|rd)(?:(?:,| or|\/)? (?:the )?(\d)(?:st|nd|rd))* (?:attacker|to attack|to obtain sphere|to collect sphere|slot|position)(?: in (?:a|the) turn)?(?: at the start of (?:the )?turn)?/, (m, x) => { const l = [...m[0].matchAll(/(\d)(?:st|nd|rd)/g)].map(y => [19, N(y[1]) - 1, 0, 0]); x.slot = 1; return or(l); }],
    [/(?:in |as )?(?:the )?(?:first|1st) slot|as (?:the )?first attacker/, (m, x) => { x.slot = 1; return [19, 0, 0, 0]; }],
    [/(?:kiblast|unarmed|physical|melee) superattack/, (m, x) => { x.it = 1; return [49, /kib/.test(m[0]) ? 1 : /unarm|melee/.test(m[0]) ? 2 : 4, 0, 0]; }],
    [/(?:a |the )?normal attack/, () => [56, 0, 0, 0]],
    [/(?:from an enemy who is |by an enemy |the attacker (?:is|was) )?hit by the character's (superattack|ultrasuper|unitsuper|exsuper|active skill)(?: or (superattack|ultrasuper|unitsuper|exsuper|active skill))?/, m => { const k = { superattack: 1, ultrasuper: 2, 'active skill': 3, unitsuper: 4, exsuper: 6 }; return or([m[1], m[2]].filter(Boolean).map(y => [48, k[y], 0, 0])); }],
    [/after (?:the character )?(?:perform|launch)(?:s|ing)? (\d+)(?: or more)? (superattack|attacks?)(?: in (?:the |a )?battle)?|every time (?:the character |you )?(?:performs?|launch(?:es)?) (\d+)(?: or more)? (superattack|attacks?)(?: in (?:the |a )?battle)?/, (m, x) => { x.cnt = 5; return [44, /super/.test(m[2] || m[4]) ? 1 : 2, N(m[1] || m[3]), 0]; }],
    [/(?:after|every time|before)(?: the character)?(?: is| has)? (receiv|evad|dodg)(?:es|ing|ed|e)?(?:,? (?:or|and) (receiv|evad|dodg)(?:es|ing|ed|e)?)? (?:a total of )?(\d+)(?: or more)? attacks?(?: in (?:the |a )?battle)?/, (m, x) => { x.cnt = 7; if (/^before/.test(m[0])) x.bad = 'before receiving N attacks'; return or([m[1], m[2]].filter(Boolean).map(y => [44, y === 'receiv' ? 3 : 5, N(m[3]), 0])); }],
    [/(?:(?:for every|each|every|after|whenever) (?:time (?:the character )?)?(?:an )?(?:attack )?|when an attack is )(receiv|evad|dodg|get(?:ting)? hit)(?:ing|ed|es|e|s)?(?: (?:or|and) (receiv|evad|dodg)(?:ing|ed|es|e)?)?(?: an)?(?: attack)?(?! a )|after (?:being|getting) hit/, (m, x) => { x.post = 1; const l = [m[1] || 'receiv', m[2]].filter(Boolean).map(y => /evad|dodg/.test(y) ? [43, 0, 0, 0] : [24, 0, 0, 0]); return or(l); }],
    [/(?:whenever|after|when|for every time) (?:the )?guard(?:ing)?(?: is)?(?: activated| successful)?(?: an attack)?/, (m, x) => { x.grd = 1; return [30, 0, 0, 0]; }],
    [/(?:for every|after|at the end of the turn in which|when|by)? ?(?:an? )?(?:delivering an? |the )?(?:final blow|k\.?o\.?(?:ing)? an enemy|defeating an enemy)(?: is)?(?: delivered)?/, (m, x) => { x.kill = 1; return [25, 0, 0, 0]; }],
    [/(?:after )?(the character's or an ally's|an ally's|the character's|a)? ?revival skill is activated/, m => [/ally/.test(m[1] || '') ? 54 : 47, 0, 0, 0]],
    [/(?:the )?domain (@\d+)(?: is active)?/, (m, x) => { const d = x.domain(x.names[ids(m[1])[0]].q); return d ? [57, d, 0, 0] : (x.bad = `the Domain "${x.names[ids(m[1])[0]].q}"`, null); }],
    [/(?:a |any )?domain is active/, () => [58, 1, 0, 0]],
    [/(?:the character is |being )?the only .*?(?: in the (?:same )?turn|on the team|$)/, (m, x) => { x.bad = 'being "the only" one'; return null; }],
    [/facing only 1 enemy|(?:there is )?only 1 enemy|against 1 enemy/, () => [16, 2, 0, 0]],
    [/facing (\d+) or (more|less|fewer) (?:(super|extreme) class )?enemies|(\d+) or (more|less) enemies/, m => { const n = N(m[1] || m[4]), mo = (m[2] || m[5]) === 'more'; return m[3] ? [46, 1, CLS[m[3]], n] : mo ? [15, n, 0, 0] : [16, n + 1, 0, 0]; }],
    [/attacking an? (super|extreme) class enemy/, m => [39, CLS[m[1]], 0, 0]],
    [/attacking an? (agl|teq|int|str|phy) type enemy/, m => [39, SPH[m[1]], 0, 0]],
    [/(?:the )?(?:target )?enem(?:y|ies) (?:is|are) (?:in the following status: )?(?=<|stunned|sealed)|(?:the )?target enemy is in the following status: ?/, (m, x) => { x.st = 1; return 0; }],
    [/<atk_down>|atk (?:is )?(?:lowered|down)/, m => [68, 5, 0, 0]], [/<def_down>|def (?:is )?(?:lowered|down)/, () => [68, 6, 0, 0]], [/<stun>|stunned/, () => [68, 9, 0, 0]], [/<astute>|sealed/, () => [68, 11, 0, 0]],
    [/(?:with |have |has )?(\d+) or (more|less) ki\b(?! sphere)|\bki (?:is )?(\d+) or (more|less)|(?:with )?(at least|at most) (\d+) ki\b|(?:with )(\d+) ki\b|\bki is (\d+)/, (m, x) => { const n = N(m[1] || m[3] || m[6] || m[7] || m[8]), le = /less|most/.test(m[2] || m[4] || m[5] || ''); x.kic = 1; return [le ? 4 : 3, Math.floor((n + (le ? 1 : 0)) * 100 / x.n100 + 1e-6), 0, 0]; }],
    [/all allies (?:on the team )?are (?:(super|extreme) class|(@\d+) category)(?: characters| allies)?/, (m, x) => m[1] ? [67, 2, CLS[m[1]], 0] : [67, 0, x.cat(ids(m[2])[0]), 0]],
    [/(?:the )?team includes all 5 extreme types/, () => and([17, 18, 19, 20, 21].map(b => [46, 0, 2 ** b, 1]))],
    [new RegExp(`(?:your|the) team (?:has|includes) (${LIST})( attacking in the same turn)?`), (m, x) => or(ids(m[1]).map(i => [41, m[2] ? 2 : 0, x.name(i), 1]))],
    [/after performing (?:a |each )?superattack|after (?:a |each )?superattack/, (m, x) => { x.cnt = 5; return [40, 0, 0, 0]; }],
    [/(@\d+) is (?:an enemy|on the team|among)/, (m, x) => [41, /enemy/.test(m[0]) ? 1 : 0, x.name(ids(m[1])[0]), 1]],
    [/(?:receiving |from |of )?(?:a |the )?(?:enemy'?s? )?superattack/, (m, x) => { x.it = 1; return [40, 0, 0, 0]; }],
    [ENT, (m, x) => {
      const [, q, n, ml, , c1, ty, cl, c2, w, nm, loc] = m, en = /^enem/.test(w), k = { ent: 1, en, loc: en ? 1 : loc ? (/team/.test(loc) ? 0 : 2) : null, many: N(n) || 0 };
      const cls = c1 || c2; if (!cls && !ty && !cl && !nm) { if (/^(a|an|all)$/.test(q || '') || !q) return k.bare = 1, k; }
      if (q === 'no' || q === 'no other') x.bad = 'conditions with "there are no…"'; if (ml && ml !== 'more') x.bad = '"or less" for allies';
      k.oth = q === 'another' || q === 'other' || x.notMe ? 1 : 0; k.n = N(n) || 1; k.cls = cls; k.ty = ty; k.cl = ids(cl); k.nm = ids(nm); return k; }],
  ];
  const STOP = /\b(when|if|there|is|are|the|a|an|as|at|in|of|on|to|and|or|with|while|during|by|for|after|before|per|every|each|attack|attacks|attacking|receiving|turn|start|end|character|character's|performed|obtained|activating|active skill|activates|entrance animation|upon|entry|self excluded|depending on which( category)? has more members|category|its|which|has|more|members|whichever|sphere is collected will be counted|next|then|also|superattack|from|launched|onwards?|existing|superattacks|enemy|1st|time|within|battle|passed|passing|ko d|performs|that|starting|hits|is a)\b/g;
  R.cond = (s, x0) => {
    const x = Object.assign(Object.create(x0), {  bad: '', sph: 0, slot: 0, post: 0, cnt: 0, kill: 0, grd: 0, st: 0, kic: 0, it: 0, notMe: /self excluded/.test(s) && !/\bper\b/.test(s) });
    const best = x0.best, src = s, out = []; let pos = 0, rest = '';
    while (pos < s.length) {
      let best = null; for (const [re, f] of AT) { const g = new RegExp(re.source, 'g'); g.lastIndex = pos; let m = g.exec(s); if (!m || !m[0].trim()) continue; if (!best || m.index < best.m.index || m.index === best.m.index && m[0].length > best.m[0].length) best = { m, f }; }
      if (!best) { rest += ' ' + s.slice(pos); break; }
      const gap = s.slice(pos, best.m.index), v = best.f(best.m, x); if (v === null) { rest += gap + ' ' + best.m[0]; pos = best.m.index + best.m[0].length; out.pend = (out.pend || '') + gap + best.m[0]; continue; }
      if (v) out.push({ g: (out.pend || '') + gap, v }); else out.pend = (out.pend || '') + gap; if (v) out.pend = ''; rest += ' ' + gap; pos = best.m.index + best.m[0].length;
    }
    // allies and enemies: fill the place and the group from the following one when it is only written once
    const E = out.filter(o => o.v && o.v.ent); for (let i = E.length - 1; i >= 0; i--) { const a = E[i].v, b = E[i + 1] && E[i + 1].v; if (a.loc === null) a.loc = b && !b.en ? b.loc : b && b.en && E[i + 2] ? E[i + 2].v.loc : null; if (a.loc === null || a.loc === undefined) a.loc = /same turn|this turn/.test(s) ? 2 : 0; if (a.bare && b && !b.bare && /^\s*or\s*$/.test(E[i + 1].g)) { const loc = a.loc, en = a.en; Object.assign(a, b, { loc, en, bare: 0 }); } }
    const atoms = []; out.forEach(o => {
      if (o.v.ent) { const k = o.v; if (k.bare) { rest += ''; return; } k.base = k.n;
        const mk = (n, oth = k.oth) => { const l = k.loc, me = oth && !k.en ? x.self || (() => true) : null, plus = y => me && me(y) ? 1 : 0, g = k.ty ? [46, l, SPH[k.ty], n + plus({ ty: k.ty })] : k.cls ? [46, l, CLS[k.cls], n + plus({ cls: k.cls })] : null, nm = k.nm.length ? or(k.nm.map(i => [41, l, x.name(i), n + plus({ name: x.names[i] })])) : null, c = k.cl.length ? or(k.cl.map(i => [34, l, x.cat(i), n + (me ? me({ cat: x.cat(i) }) ? 1 : 0 : 0)])) : null; return and([g, c, nm].filter(Boolean)); };
        o.mk = mk; o.v = mk(k.n); o.loc = k.loc; o.k = k; } atoms.push(o); });
    // how they are joined: "or" between two names binds first, then "and", then ", or when…"
    const low = [], hi = /^[\s,]*or\s*$/; let A = [], cur = null; const endA = () => { if (cur) A.push(cur); cur = null; if (A.length) low.push(A); A = []; };
    const comma = /,\s*or (when|if|starting|for|as|after|at|with|\d)/.test(s);
    atoms.forEach((o, i) => { const g = o.g; if (!i) { cur = [o]; return; } if (/\bor\b/.test(g) && !hi.test(g.replace(/\b(a|an|the|with|there is|there are)\b/g, '')) || comma && /,\s*(when|if|starting|for|as|after)\b/.test(g) || comma && /,\s*or\s*$/.test(g)) { endA(); cur = [o]; } else if (/\bor\b|^\s*,\s*$/.test(g)) cur.push(o); else { A.push(cur); cur = [o]; } });
    endA(); const tree = f => low.length ? or(low.map(a => and(a.map(o => or(o.map(y => f ? f(y) : y.v)))))) : null;
    const left = rest.replace(/<\w+>/g, ' ').replace(/'s\b/g, '').replace(/[^a-z@0-9 ]/g, ' ').replace(/\s+/g, ' ').replace(STOP, ' ').replace(/\s+/g, ' ').trim();
    let t = 1; const has = r => r.test(s);
    const acc = has(/^at the start of (?:each|every) turn/) || has(/^(?:for every|each|every|whenever)\b(?!.*\d+ or more attacks).*(attack|super|guard|final blow|evad|receiv)/) && !has(/^(?:for every|each|every) (?:\d+ )?(?:\w+ )*(sphere|ki|turn)\b/);
    if (x.kill) t = has(/end of (the )?turn/) ? 9 : 14; else if (has(/at the end of (the |each |a )?turn/)) t = 9; else if (x.sph && !has(/when attacking|when receiving/)) t = 15; else if (has(/attacks?(?:es)? performed|superattack performed|for every (superattack|attack)(?! (received|evaded))|after performing|every time the character performs|after the character performs/) && !has(/when attacking/)) t = 5; else if (has(/after the attack hits/)) t = 5; else if (x.post || x.cnt === 7) t = 7; else if (x.grd) t = 6; else if (has(/(?:when|if .* when|before|upon|while) (?:receiving|evading|being attacked)|receiving (?:a|an)\b/)) t = 6; else if (x.slot && has(/to (obtain|collect)/)) t = 15;
    else if (has(/when attacking|(?:or|while) attacking (with|as)|^attacking|when the character attacks|activating the active skill/) || x.st || x.kic && !has(/receiving/)) t = 4; else if (x.slot && !has(/at the start of/)) t = 11; else if (atoms.some(o => o.v[0] === 39 || o.v[0] === 18 || o.v[0] === 17)) t = 4;
    if (x.cnt === 5 && has(/every time/) === false && has(/next (attacking )?turn/)) t = 1; if (has(/(at the start of|on) the character's next attacking turn/)) t = 1;
    let k = tree(); if (acc && x.it && has(/superattack performed|for every superattack/) && !k) k = [40, 0, 0, 0];
    const per = has(/^per\b|\bper\b/) ? 1 : 0, o0 = { k, t, acc: acc ? 1 : 0, cnt: x.cnt, left, bad: x.bad, entry: has(/entrance animation|upon (the character's )?entry/) ? 1 : 0, first: has(/1st time/) ? 1 : 0 };
    const sx = has(/for every|each|\bper\b/) && /(?:for every|each|per|for each) (?:(\d+) )?(?:((?:agl|teq|int|str|phy|rainbow|type|non(?:agl|teq|int|str|phy))(?:(?:,? or |, )(?:agl|teq|int|str|phy|rainbow))*) )?sphere/.exec(s);
    if (sx) { o0.left = o0.left.replace(/\b(agl|teq|int|str|phy|rainbow|type|sphere|non\w+)\b/g, '').trim(); const l = /^non/.test(sx[2] || '') ? [63 - SPH[sx[2].slice(3)]] : sx[2] === 'type' ? [31] : sx[2] ? sx[2].match(/agl|teq|int|str|phy|rainbow/g).map(y => SPH[y]) : [63]; o0.sc = { by: 'sph', step: N(sx[1]) || 1, l }; const others = atoms.filter(o => !(Array.isArray(o.v) && (o.v[0] === 42 || o.v[0] === '|' && o.v[1][0] === 42))); o0.k = others.length ? and(others.map(o => o.v)) : null; }
    else { const kx = /(?:for every|per) (?:(\d+) )?ki\b(?! ?sphere)/.exec(s); if (kx) { o0.sc = { by: 'ki', step: N(kx[1]) || 1 }; o0.k = null; o0.left = ''; if (o0.t === 1) o0.t = 4; } else if (/(?:for every|per|each) (?:(\d+) )?turns? (?:passed|passing)?/.test(s)) { o0.sc = { by: 'turn', step: N((/(\d+) turns?/.exec(s) || [])[1]) || 1 }; o0.k = null; o0.acc = 0; o0.t = 1; } else if (per && atoms.some(o => o.mk)) o0.sc = { by: 'ent', oth: has(/self excluded/) ? 1 : 0, max: atoms.some(o => o.mk && o.loc === 2) ? 3 : atoms.some(o => o.mk && o.loc === 1) ? 3 : 7, f: n => tree(o => !o.mk ? o.v : o.k.cl.length > 1 && o.k.cl.length < 4 && !best && !o.k.nm.length && !o.k.cls ? R.sum(o.k.cl.map(i => x.cat(i)), o.loc, n) : o.mk(n, o0.sc.oth)) }; }
    if (/more hp|higher (?:the )?hp/.test(s)) { o0.hp = 1; o0.left = ''; } else if (/less hp|lower (?:the )?hp/.test(s)) { o0.hp = 2; o0.left = ''; }
    if (/^basic/.test(s) || !s) o0.left = ''; o0.src = src; return o0;
  };

  // "A" or "B" allies counted together: every way to reach n
  R.sum = (cats, l, n) => { const o = [], go = (i, left, a) => { if (i === cats.length) { if (!left && a.length) o.push(and(a)); return; } for (let c = left; c >= 0; c--) go(i + 1, left - c, c ? [...a, [34, l, cats[i], c]] : a); }; go(0, n, []); return or(o); };
  /* ---------- 3. effects ---------- */
  const ST = [[/^(?:the )?chances? of (?:performing|landing) (?:a )?crit(?:ical)?(?: hits?)?|^crit(?:ical)?(?: hit)?(?: chance| rate)?/, 'c'], [/^(?:the )?chances? of evading(?: an?)?(?: the)?(?: enemy'?s?)?(?: attacks?)?|^(?:evasion|dodge|evade|dodging)(?: chance| rate)?/, 'e'], [/^damage reduction(?: rate)?|^dr\b|^damage reduced|^reduces? damage(?: received)?(?: by)?/, 'r'], [/^atk\b/, 'a'], [/^def\b/, 'd'], [/^ki\b(?! ?\+)/, 'k']];
  const CHW = '(rare|low|small|medium|very high|high|great|\\d+%)';
  const tys = s => (String(s).match(/agl|teq|int|str|phy|rainbow/g) || []);
  const FX = [
    [/^(?:ki \+? ?(\d+)(?: to (\d+)(?: randomly)?)?(?! or (?:more|less))|\+ ?(\d+) ki\b)/, m => ({ s: 'k', x: N(m[1] || m[3]), r: m[2] ? N(m[2]) : 0 })],
    [/^receives? an additional ki \+(\d+) per (?:((?:agl|teq|int|str|phy|rainbow|type)(?:(?:,? or |, )(?:agl|teq|int|str|phy|rainbow))*) )?sphere(?: obtained)?|^receives? an additional ki \+(\d+) per non(agl|teq|int|str|phy) sphere(?: obtained)?|^ki \+(\d+) per (?:(agl|teq|int|str|phy|rainbow|type) )?sphere(?: obtained)?/, m => { const t = m[2] || m[6], l = m[4] ? 63 - SPH[m[4]] : t === 'type' ? 31 : t ? tys(t).reduce((a, k) => a + SPH[k], 0) : 63; return { e: 96, v: [l, N(m[1] || m[3] || m[5]), 0], c: 0 }; }],
    [/^chang(?:es?|ing) (?:sphere(?: for (\d+) turns?)?: ?)?all (?:types? )?(?:sphere )?(?:to|into) ((?:agl|teq|int|str|phy|rainbow)(?:(?:, (?:or )?| or | & | and )(?:agl|teq|int|str|phy|rainbow))*)(?: sphere)?/, m => ({ e: 67, v: [31, tys(m[2]).reduce((a, k) => a + SPH[k], 0), 0], c: 0, ...(m[1] ? { n: N(m[1]) } : {}) })],
    [/^(agl|teq|int|str|phy) to (agl|teq|int|str|phy|rainbow)\b/, m => ({ e: 51, v: [TI[m[1]], TI[m[2]], 0], c: 0 })],
    [/^turns into (?:a )?giant (?:form|ape)/, () => ({ e: 79, v: [0, 0, 0], c: 0, tf: 1, note: 'Choose the Giant Form card.' })],
    [new RegExp(`^(?:(?:launch(?:es|ing)?|performs?) )?(?:(\\d+) |an(?:other)? )?additional (superattack|attacks?)(?:,? (?:each of which|that|which|with)(?: has| have)? an? ${CHW} chance (?:of|to)(?: becoming| become| being)? a superattack)?`), m => { const n = N(m[1]) || 1, sp = /super/.test(m[2]), p = m[3] ? (CH[m[3]] || N(m[3].replace('%', ''))) : sp ? 100 : 0; return { e: 81, v: [0, n === 1 ? 0 : 100, p], c: 0, many: n > 2 ? n : 0 }; }],
    [/^(?:always )?guard(?:s|ing)?(?: all)?(?: enem(?:y|ies)(?:'s)?)?(?: attacks?)?(?: activated)?/, () => ({ e: 78, v: [0, 0, 0], c: 0 })],
    [/^(?:(?:their |the character's )?attacks? (?:are |being |become |is )?)?(?:super[- ]?)?effective against all types/, () => ({ e: 76, v: [0, 0, 0], c: 0 })],
    [new RegExp(`^(?:an? )?${CHW} chance of evading(?: an?)?(?: enemy'?s?)?(?: attacks?)?`), m => ({ e: 91, v: [CH[m[1]] || parseInt(m[1]), 0, 0] })],
    [new RegExp(`^(?:an? )?${CHW} chance of (?:performing|landing) (?:a )?critical(?: hits?)?`), m => ({ e: 90, v: [CH[m[1]] || parseInt(m[1]), 0, 0] })],
    [/^(?:always )?(?:performs?|performing|lands?) (?:a )?critical(?: hits?)?/, () => ({ e: 90, v: [100, 0, 0] })],
    [/^(?:always )?(?:evades?|evading|dodges?) (?:an? |all )?(?:enemy'?s? )?attacks?/, () => ({ e: 91, v: [100, 0, 0] })],
    [/^(?:foresees?|foreseeing) (?:an? |the )?(?:enemy'?s? |enemies' )?superattack/, () => ({ e: 101, v: [0, 0, 0], c: 2 })],
    [/^(?:recovers?|recovering|restores?) (\d+)% of (?:the )?damage dealt(?: as hp)?/, m => ({ e: 28, v: [N(m[1]), 0, 0], t: 5 })],
    [/^(?:fully recovers? hp|recovers? all hp)/, () => ({ e: 4, v: [100, 0, 0] })],
    [/^(?:recovers?|recovering|restores?|heals?) (\d+)% (?:of )?(?:hp)?/, m => ({ e: 4, v: [N(m[1]), 0, 0], heal: 1 })],
    [/^recovers? hp with sweet treats/, () => ({ e: 68, v: [448, 2, 2] })],
    [/^(?:can )?nullif(?:y|ies) attacks (?:that are )?guaranteed to hit(?:, making it possible to evade these attacks)?/, () => ({ e: 129, v: [0, 0, 0], c: 0 })],
    [/^(?:recovers?|restores?) (\d+) hp/, m => ({ e: 4, v: [N(m[1]), 0, 0], c: 0, flat: 1 })],
    [/^randomly chang(?:es?|ing) (?:sphere of a certain type|(?:all |any )?(?:type )?sphere|((?:agl|teq|int|str|phy)(?:(?:,? or |,? and |, )(?:agl|teq|int|str|phy))*) sphere)(?: \(([a-z &,]+) excluded\))? (?:to|into) ([a-z ,&]*?)(?: sphere)(?=$|[ ,.(])/, m => { const ex = tys(m[2]), fr = m[1] ? tys(m[1]).reduce((a, k) => a + SPH[k], 0) : 31 - ex.reduce((a, k) => a + SPH[k], 0), to = tys(m[3]).reduce((a, k) => a + SPH[k], 0); return to ? { e: 67, v: [fr, to, 0], c: 0 } : null; }],
    [/^chang(?:es?|ing) (?:sphere(?: for (\d+) turns?)?: ?)?((?:agl|teq|int|str|phy)(?:(?: ?& ?|, | and | or )(?:agl|teq|int|str|phy))*)(?: sphere)? (?:to|into) ((?:agl|teq|int|str|phy|rainbow)(?:(?:, (?:or )?| or | & )(?:agl|teq|int|str|phy|rainbow))*)(?: sphere)?/, m => { const a = tys(m[2]), b = tys(m[3]), q = m[1] ? { n: N(m[1]) } : {}; return b.length > 1 ? { e: 67, v: [a.reduce((s, k) => s + SPH[k], 0), b.reduce((s, k) => s + SPH[k], 0), 0], c: 0, ...q } : { multi: a.map(k => ({ e: 51, v: [TI[k], TI[b[0]], 0], c: 0, ...q })) }; }],
    [/^disabl(?:es?|ing) (?:the )?(?:attacked )?(?:enemy'?s?|enemies') guard/, () => ({ e: 24, v: [0, 0, 0], c: 0, g: 3, t: 4 })],
    [/^stun(?:s|ning)? (all (?:(super|extreme) class )?enemies|(?:the )?(?:attacked )?enemy)/, m => ({ e: 9, v: [0, 0, 0], c: 0, g: m[2] ? (m[2] === 'super' ? 14 : 15) : /all/.test(m[1]) ? 4 : 3, t: /all/.test(m[1]) ? 0 : 5 })],
    [/^character will be stunned/, () => ({ e: 9, v: [0, 0, 0], c: 0, g: 1 })],
    [/^seal(?:s|ing)? (all enemies'?|(?:the )?(?:attacked )?enemy'?s?) superattack/, m => ({ e: 48, v: [0, 0, 0], c: 0, g: /all/.test(m[1]) ? 4 : 3, t: /all/.test(m[1]) ? 0 : 5 })],
    [/^(?:the )?character's superattack will be sealed/, () => ({ e: 48, v: [0, 0, 0], c: 0, g: 1 })],
    [/^(?:interrupt(?:s|ing)?|cancel(?:s|ing)?|disabl(?:es?|ing)) (?:the )?(?:attacked )?enemy(?:'s action)?/, () => ({ e: 111, v: [0, 0, 0], c: 0, g: 3, t: 5 })],
    [/^surviv(?:es?|ing) (?:an? )?k\.?o\.? attacks?/, () => ({ e: 52, v: [0, 0, 0], c: 0 })],
    [/^nullif(?:ies|ying|y) negative effects/, () => ({ e: 50, v: [0, 0, 0], c: 0 })],
    [/^nullif(?:ies|ying|y) (kiblast|unarmed|physical)? ?(?:it|the attack|(?:enemy'?s? )?(?:superattack|attacks?))(?: directed at the character)?(?:,? (?:and )?counter(?:s|ing)? with (tremendous|ferocious|enormous|great|massive) power)?/, m => ({ nul: 1, cnt: m[2] ? (m[2] === 'ferocious' ? 400 : 300) : 0, ks: m[1] ? { kiblast: 1, unarmed: 2, physical: 4 }[m[1]] : 0 })],
    [/^counter(?:s|ing)? with (tremendous|ferocious|enormous|great|massive) power/, m => ({ e: 120, v: [0, m[1] === 'ferocious' ? 400 : 300, 0], c: 0, t: 6, anim: 1 })],
    [/^absorb(?:s|ing)? (?:it|the attack)(?:,? and)? recovers? (\d+)% of the damage absorbed(?: as hp)?/, m => ({ e: 97, v: [N(m[1]), 1, 0], t: 6, anim: 1 })],
    [/^(?:their |the character's )?attacks? (?:are |is )?(?:guaranteed|always|certain) to hit|^attacks? always hits?/, () => ({ e: 92, v: [0, 0, 0] })],
    [/^unable to attack|^cannot attack/, () => ({ e: 114, v: [0, 0, 0], c: 0 })],
    [/^reviv(?:es?|ing) with (?:hp fully recovered|(\d+)% (?:of )?hp(?: recovered)?)/, m => ({ e: 109, v: [N(m[1] || 100), 0, 0], note: 'Choose the revival animation in the values.' })],
    [/^(?:transforms?(?: into [^,]+)?|evolves?|turns into (?!giant)[^,]+|fuses?(?: with [^,]+)?|changes into [a-z ]+|performs? [a-z]+ fusion|absorbs? android[ #\d]*|receives a morale boost)(?=$|[ ,.(])/, () => ({ e: 103, v: [0, 0, 0], c: 0, tf: 1, note: 'Choose the card it transforms into.' })],
    [/^(?:can )?(?:perform )?(?:reversible )?exchanges?(?: with [a-z #@\d]+)?(?=$|[ ,.(])/, () => ({ e: 131, v: [0, 0, 0], c: 0, tf: 1, note: 'Choose the card it is exchanged with.' })],
  ];
  const STATVAL = /^ ?(?:by |is )?(?:([+-]) ?)?(\d+)(%)?(?: ?(<dn>|down|lower(?:ed)?|up|boost))?/, VAL1 = /^([+-]?)(\d+)(%)? (?=(?:atk|def|crit|evas|dodg|damage|dr\b|chance))/;
  const SEP = /^(?:\s|,|;|\.|&|\+(?!\d)|\band\b|\bwith\b(?! (?:at least|an? |\d|type))|\balso\b|\bthen\b|\bplus\b(?! an? additional)|\bhas\b|\bgains?\b|\bgets?\b|\bis\b)+/;
  const statList = s => { let p = 0, l = []; for (;;) { const r = s.slice(p), f = ST.find(([re]) => re.test(r)); if (!f) break; l.push(f[1]); p += f[0].exec(r)[0].length; const j = /^(?:\s*(?:,\s*(?:and\s+|&\s+)?|&|\band\b|\/)\s*)/.exec(s.slice(p)); if (!j || !ST.some(([re]) => re.test(s.slice(p + j[0].length)))) break; p += j[0].length; } return l.length ? { l, p } : null; };
  const effect = s => { // one effect at the start of s → [items, length]
    const v1 = VAL1.exec(s); if (v1) { const q = statList(s.slice(v1[0].length)); if (q) return [q.l.map(k => ({ s: k, x: N(v1[2]), flat: !v1[3], dn: v1[1] === '-' })), v1[0].length + q.p]; }
    for (const [re, f] of FX) { const m = re.exec(s); if (m) { const o = f(m); if (o) return [o.multi || [o], m[0].length]; } }
    const q = statList(s); if (q) { const r = s.slice(q.p), v = STATVAL.exec(r); if (v) { const tail = !v[4] && /^ ?<dn>/.test(r.slice(v[0].length)); const dn = v[1] === '-' || /dn|down|lower/.test(v[4] || '') || tail; return [q.l.map(k => ({ s: k, x: N(v[2]), flat: !v[3] && k !== 'k', dn })), q.p + v[0].length]; } const b = /^(?: ?(<dn>))? ?(?=\(up to|\(max|$)/.exec(r); if (b) return [q.l.map(k => ({ s: k, x: 0, open: 1, dn: !!b[1] })), q.p + b[0].length]; }
    return null;
  };
  const TGT = [
    [/^((?:agl|teq|int|str|phy)(?:(?:, | & | and | or )(?:agl|teq|int|str|phy))*) type allies(?:'s?)? /, m => ({ g: 2, ty: tys(m[1]).reduce((a, k) => a + SPH[k], 0) })],
    [/^(?:all )?allies'? /, () => ({ g: 2 })],
    [new RegExp(`^(?:(super|extreme)(?: class)? )?(${LIST}) (?:category )?(?:(super|extreme) class )?allies(?:'s?)? `), (m, x) => ({ g: m[1] || m[3] ? (/super/.test(m[1] || m[3]) ? 12 : 13) : 2, c: ids(m[2]).map(i => x.cat(i)) })],
    [/^(super|extreme)(?: class)? allies(?:'s?)? /, m => ({ g: m[1] === 'super' ? 12 : 13 })],
    [/^all (?:of the )?enemies(?:'s?)? /, () => ({ g: 4 })], [/^(super|extreme)(?: class)? enemies(?:'s?)? /, m => ({ g: m[1] === 'super' ? 14 : 15 })],
    [/^(?:the )?(?:attacked|target) enemy'?s? |^(?:the )?enemy'?s? (?=atk|def)/, () => ({ g: 3, t: 5 })],
    [/^(?:the character's|its|his|her|their own|self:?) /, () => ({ g: 1 })], [/^their /, (m, x, cur) => cur],
  ];
  const CSTART = /^(?:and )?(?:when|if|whenever|as the|starting from|from the|per|for every|for each|for \d+ turns? from|for the first|after|with (?:at least|an?|\d)|at the (?:start|end) of|while|during|within the character's next|within the character's|upon|every time|only when|before receiving|on the character's|with \d)\b/;
  R.line = (raw, sec, x) => {
    const items = [], bad = [], notes = []; let s = raw.replace(/^[-•*·]\s*/, ''), once = 0, forever = 0;
    s = s.replace(/<once>|\(once only\)|\(once\)|\bonce only\b/g, () => (once = 1, ' ')).replace(/<forever>|\bpermanently\b|\(permanent\)|\bfor the rest of (?:the )?battle\b|\bforever\b/g, () => (forever = 1, ' ')).replace(/\s+/g, ' ').replace(/^ /, '').replace(/ ?\.$/, '');
    if (!s) return { items, bad, notes };
    let tgt = { g: 1 }, prob = 100, open = [], next = null, add = 0, grp = [], all = [], hold = null, lead = null; const fresh = () => { open = []; };
    const put = it => { const o = { once, forever, prob, tgt: { ...tgt, ...(it.g ? { g: it.g } : {}) }, conds: [lead, next].filter(Boolean), add, ...it }; all.push(o); open.push(o); grp.push(o); };
    const hpw = /^the (more|less|higher|lower) hp(?: remaining)?,? (?:the )?(?:greater|higher|more) (?:the )?(.*?)(?: boost)?(?: within the turn)? \(up to (\d+)%[^)]*\)/.exec(s); if (hpw) { const q = statList(hpw[2]); if (q) { q.l.forEach(k => put({ s: k, x: 0, open: 1, hp: /more|higher/.test(hpw[1]) ? 1 : 2, cap: N(hpw[3]) })); s = s.slice(hpw[0].length); } }
    let guard = 0, newGrp = false, sepAnd = false;
    while (s && guard++ < 60) {
      let m; const p0 = s; m = SEP.exec(s); sepAnd = !!m && /and/.test(m[0]); if (m) { if (/[,&+]|and|plus/.test(m[0])) newGrp = true; s = s.slice(m[0].length); if (!s) break; }
      // brackets
      if ((m = /^\(self excluded\)/.exec(s))) { all.forEach(o => { if (o.tgt.g === 2) o.tgt.g = 16; else if (o.tgt.g === 12 || o.tgt.g === 13) o.selfx = 1; }); s = s.slice(m[0].length); continue; }
      if ((m = /^\((?:up to|max(?:imum)?(?: of)?|no more than) ?([^)]*)\)/.exec(s))) { const b = m[1], ki = /\+ ?(\d+)(?!%|\d)/.exec(b), pc = /(\d+)(?:<\w+>|\s)*%/.exec(b), fl = /^[-+]?(\d+)$/.exec(b.trim()), tm = /(\d+) times?|(once)/.exec(b); if (tm) open.forEach(o => { o.times = tm[2] ? 1 : N(tm[1]); if (/within/.test(b) === false && !tm[2]) o.tot = 1; }); else { const l = grp.length ? grp : open; l.forEach(o => { if (!o.s) return; if (o.s === 'k') o.cap = ki ? N(ki[1]) : fl ? N(fl[1]) : o.cap; else o.cap = pc ? N(pc[1]) : fl ? N(fl[1]) : o.cap; }); } s = s.slice(m[0].length); continue; }
      if ((m = /^\([^)]*\)/.exec(s))) { if (!/times|excluded|sphere/.test(m[0])) notes.push(m[0]); s = s.slice(m[0].length); continue; }
      // how long it lasts
      if ((m = /^for (\d+) turns?\b(?! (?:from|of|after) (?:the )?(?:character|entry|start))(?: from the character's next attacking turn)?/.exec(s))) { const also = /^,? for characters who/.test(s.slice(m[0].length)); all.filter(o => !o.n && (!also || o.add)).forEach(o => o.n = N(m[1])); s = s.slice(m[0].length); if (/^ and (?!atk|def|ki|chance|damage)/.test(s)) tgt = { g: 1 }; continue; }
      if ((m = /^within the (?:same )?turn|^(?:for|during) (?:the|this) turn|^this turn/.exec(s))) { all.forEach(o => o.wt = 1); s = s.slice(m[0].length); continue; }
      if ((m = /^temporarily(?: upon the character's next attack)?/.exec(s))) { all.forEach(o => o.tmp = 1); s = s.slice(m[0].length); continue; }
      if ((m = /^before attacking/.exec(s))) { grp.length && grp.forEach(o => { if (o.t0 === undefined) o.tmp = 2; }); s = s.slice(m[0].length); continue; }
      if ((m = /^(?:at|by) (?:the )?end of (?:the |each |every )?(?:character's attacking )?turn/.exec(s))) { open.forEach(o => o.t0 = 9); s = s.slice(m[0].length); fresh(); continue; }
      if ((m = /^at the start of (?:each|every) turn/.exec(s))) { open.forEach(o => o.conds.push({ t: 1, k: null, acc: 1, src: m[0] })); s = s.slice(m[0].length); fresh(); continue; }
      if ((m = /^(?:at|from|on) (?:the )?start of (?:the |each |every )?(?:character's (?:next )?attacking )?turn/.exec(s))) { open.forEach(o => o.t0 = 1); s = s.slice(m[0].length); fresh(); continue; }
      if ((m = /^(?:starting from |from |within |on |in )the (?:character's )?next (?:attacking )?turn(?: onward)?/.exec(s))) { open.forEach(o => o.t0 = 1); s = s.slice(m[0].length); fresh(); continue; }
      if ((m = /^within the character's attacking turn/.exec(s))) { s = s.slice(m[0].length); continue; }
      // who else gets it
      if ((m = new RegExp(`^for characters who (?:also belong to the (${LIST}) category|are also (super|extreme) class)`).exec(s))) { let l = all.filter(o => o.add && !o.who); if (!l.length) l = (open.length ? open : grp).filter(o => !o.who).slice(-1); l.forEach(o => { o.who = 1; if (m[1]) o.tgt.also = ids(m[1]).map(i => x.cat(i)); else o.tgt.g = m[2] === 'super' ? 12 : 13; }); s = s.slice(m[0].length); fresh(); continue; }
      if ((m = new RegExp(`^for (the character and )?(?:(?:all )?allies (?:whose names? includes? |named ))?(${LIST})(?! category)`).exec(s))) { const l = all.filter(o => !o.who && o.tgt.g === 1), nm = [...new Set(ids(m[2]).map(i => x.name(i)))]; l.forEach(o => { o.who = 1; if (m[1]) all.push({ ...o, tgt: { g: 1 } }); o.tgt = { g: 2, nm }; }); if (!m[1] && /^,? and their/.test(s.slice(m[0].length))) tgt = { g: 2, nm }; s = s.slice(m[0].length); fresh(); continue; }
      if ((m = /^plus an? additional |^an? additional (?=ki|atk|def|chance|damage)/.exec(s))) { add = 1; if (!hold) next = null; hold = null; prob = 100; s = s.slice(m[0].length); fresh(); grp = []; newGrp = false; continue; }
      // target, chance, effect
      let hit = false; for (const [re, f] of TGT) if ((m = re.exec(s))) { const rest = s.slice(m[0].length); if (effect(rest) || /^(?:guard|attacks|chance|\w+ chance)/.test(rest)) { tgt = f(m, x, tgt); s = rest; hit = true; break; } } if (hit) continue;
      m = effect(s); if (m) { if (newGrp && !(m[0][0].s && grp.length && grp[grp.length - 1].s && !grp[grp.length - 1].cap)) grp = []; newGrp = false; m[0].forEach(put); s = s.slice(m[1]); continue; }
      m = new RegExp(`^(?:an? )?${CHW} chance (?:of |to )(?:launching |recovering )?`).exec(s); if (m) { let r = s.slice(m[0].length); if (/launching $/.test(m[0])) r = 'launches ' + r; if (/recovering $/.test(m[0])) r = 'recovers ' + r; if (effect(r) || TGT.some(([re]) => re.test(r))) { prob = CH[m[1]] || parseInt(m[1]); s = r; continue; } }
      // a condition inside the line
      if (CSTART.test(s)) {
        let cut = s.length, c = null; const seps = [...s.matchAll(/,\s*(?:plus an? additional )?|\s(?:and|then)\s|: ?|\s(?=\((?:up to|no more|max|self))|\s(?=plus an? additional)|\s(?=for \d+ turns?(?! from))|\s(?=temporarily)|\s(?=within the (?:same )?turn)/g)];
        for (const q of seps) { const r = s.slice(q.index).replace(SEP, '').replace(/^: ?/, ''); if (/^\(|^plus an? add|^for \d+ turn|^temporarily|^within the/.test(r) || effect(r) || TGT.some(([re]) => re.test(r) && effect(r.replace(re, ''))) || new RegExp(`^(?:an? )?${CHW} chance of`).test(r)) { const k = R.cond(s.slice(0, q.index).trim(), x); if (k.k || k.sc || k.t !== 1 || k.hp) { cut = q.index; c = k; break; } } }
        if (!c) c = R.cond(s.trim(), x);
        if (c.k || c.sc || c.t !== 1 || c.entry || c.acc || c.hp) {
          if (c.bad) bad.push(c.bad); if (c.left) bad.push(c.left); const r = s.slice(cut).replace(/^[ ,:]+/, ''), fwd = !open.length || sepAnd && /^(?:if|when|for every|per)/.test(s) && (/^plus an? additional/.test(r) || /^for every turn/.test(s));
          if (fwd && !all.length) { lead = c; fresh(); } else if (fwd) { next = c; hold = 1; if (!/^plus/.test(r)) fresh(); } else { open.forEach(o => o.conds.push(c)); fresh(); } s = s.slice(cut).replace(/^:/, ''); if (s === p0) break; continue;
        }
      }
      // not understood: skip to the next piece
      m = /^.+?(?=,| and |$)/.exec(s); const w = (m ? m[0] : s).trim(); if (w && !/^(the|a|an|to|of|is)$/.test(w)) bad.push(w); s = s.slice(m ? m[0].length : s.length); if (s === p0) break;
    }
    return { items: all, bad, notes };
  };

  /* ---------- 4. from what was understood to rows ---------- */
  const STAT = { a: 1, d: 2, c: 90, e: 91, r: 13, k: 5 }, ACC = { a: 0, d: 1, c: 2, e: 3, r: 4, k: 5 }, SP = { a: 1, d: 3, c: 4, e: 5, r: 6 };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const join = l => { const a = []; l.filter(Boolean).forEach(y => { (y[0] === '&' ? y.slice(1) : [y]).forEach(z => { if (!a.some(w => same(w, z))) a.push(z); }); }); return a.length ? and(a) : null; };
  const subs = t => { // "A" or "B" Category allies: one row for A, one for those of B that are not in A
    const L = t.nm ? t.nm.map((v, i) => [[4, v], ...t.nm.slice(0, i).map(y => [5, y])]) : t.c ? t.c.map((v, i) => [[1, v], ...t.c.slice(0, i).map(y => [2, y])]) : [null];
    if (!t.also) return L; const o = []; t.also.forEach((v, i) => L.forEach(b => o.push([[1, v], ...t.also.slice(0, i).map(y => [2, y]), ...(b || [])]))); return o;
  };
  R.rows = (items, sec, x) => {
    const out = [], notes = [];
    // ATK and DEF written together share one effect
    const L = []; for (let i = 0; i < items.length; i++) { const a = items[i], b = items[i + 1]; if (a.s === 'a' && b && b.s === 'd' && same(a.tgt, b.tgt) && same(a.conds.map(c => c.src), b.conds.map(c => c.src)) && a.flat === b.flat && a.dn === b.dn && a.cap === b.cap && a.t0 === b.t0 && a.prob === b.prob && a.add === b.add) { L.push({ ...a, s: 'ad', y: b.x }); i++; } else L.push(a); }
    for (const it of L) {
      const cs = [sec, ...it.conds], sc = cs.map(c => c.sc).filter(Boolean)[0], acc = cs.some(c => c.acc), hp = it.hp || cs.map(c => c.hp).filter(Boolean)[0]; let t = it.t0 || cs.reduce((a, c, i) => c.t !== 1 || !i ? c.t : a, 1), k = join(cs.filter(c => !c.sc || c.k).map(c => c.sc && c.sc.by === 'ent' ? null : c.k));
      if (it.t0 === 9 && k) k = join([k]); if (it.t && !it.t0) t = it.t; if (it.tgt.t && !it.t0) t = it.tgt.t; if (it.heal && cs.some(c => /final blow/.test(c.src || ''))) t = 9; if (it.t0 === 9) { const f = v => Array.isArray(v) ? v[0] === 24 ? [61, 0, 0, 0] : typeof v[0] === 'string' ? [v[0], ...v.slice(1).map(f)] : v : v; k = f(k); }
      if (it.tmp === 2 && t === 1) t = it.s === 'r' || it.e === 13 ? 15 : 1; const cnt = cs.some(c => c.cnt || (c.src && /battle/.test(c.src) && c.k && c.k[0] === 44)), turn = it.n || (it.forever ? 999 : 1), once = it.once || (cs.some(c => c.entry) ? 1 : 0) || (cnt && it.forever && it.s ? 1 : 0) ? 1 : 0;
      const row = (e, v, o = {}) => subs(it.tgt).forEach(sb => out.push({ e, v, calc: 2, target: it.tgt.g, sub: sb, turn, once, prob: it.prob, t, k, ...(it.who ? { who: 1 } : {}), ...o }));
      const enemy = [3, 4, 14, 15].includes(it.tgt.g), calc = it.s === 'k' ? 0 : (it.dn ? (it.flat ? 1 : 3) : it.flat ? 0 : 2);
      const base = xv => it.s === 'ad' ? [3, [xv, it.y ?? xv, 0]] : it.s === 'r' ? [13, [it.dn ? 100 + xv : 100 - xv, 0, 0]] : [STAT[it.s], [xv, it.r ? it.r - it.x + 1 : 0, 0]];
      if (it.nul) { const k1 = it.ks ? join([k, [49, it.ks, 0, 0]]) : k, kk = /"?49,/.test(JSON.stringify(k1)) ? join([k1, [40, 0, 0, 0]]) : k1; row(119, [0, 0, 0], { calc: 0, t: 6, k: kk }); if (it.cnt) row(120, [0, it.cnt, 0], { calc: 0, t: 6, k: kk }); notes.push('Choose the animation number of the nullify / counter.'); continue; }
      if (it.note) notes.push(it.note); if (it.anim) notes.push('Choose the animation number.'); if (it.tmp === 1) notes.push('"Temporarily": the game removes it with a Cancel ability row, to add by hand.');
      const st = it.s === 'ad' ? ['a', 'd'] : [it.s];
      if (it.tgt.ty) { if (it.s === 'k') row(83, [it.tgt.ty, it.x, 0], { calc: 0 }); else if (it.s === 'ad' && it.x === it.y) row(82, [it.tgt.ty, it.x, 0], { calc }); else notes.push('!Allies of a Type can only get Ki or ATK & DEF.'); continue; }
      if (it.s && hp) { const cap = it.cap || it.x; if (['a', 'd', 'ad'].includes(it.s)) row({ a: 71, d: 72, ad: 73 }[it.s], hp === 1 ? [10, cap, 1100] : [cap, 20, 1100]); else notes.push('Only ATK and DEF can follow the HP remaining.'); continue; }
      if (it.s && acc && it.dn && it.forever && it.tgt.g === 1) { notes.push('!A bonus that shrinks with every attack has to be coded by hand.'); continue; }
      if (it.s && sc && sc.by === 'turn') { const cap = it.cap || it.x * 5, n = Math.round(cap / it.x); if (it.dn) { it.dn = 0; for (let i = 1; i <= n; i++) row(...base(it.x), { calc: 2, turn: i * sc.step, once: 1, t: 1, dec: cap }); out.dec = (out.dec || []).concat(st.map(s => [s, cap])); } else st.forEach(s => row(98, [it.x, it.cap || 99999, ACC[s]], { calc: it.s === 'k' ? 0 : 2, turn: 999, once: 0, t: 1 })); continue; }
      if (it.s && it.tgt.g === 1 && acc && !it.open) { if (it.forever || it.cap || it.wt || it.n) { st.forEach(s => row(98, [it.x, it.cap || (s === 'k' ? 99 : /[cer]/.test(s) ? 100 : 99999), ACC[s]], { calc: s === 'k' ? 0 : 2, turn: it.forever ? 999 : it.n || 1, once: it.once ? 1 : 0 })); continue; } }
      if (it.s && it.tgt.g === 1 && !acc && !sc && it.cap && cs.some(c => /every|whenever/.test(c.src || ''))) { st.forEach(s => row(98, [it.x, it.cap, ACC[s]], { calc: s === 'k' ? 0 : 2 })); continue; }
      if (it.heal !== 1 && it.e === 4 && it.flat && sc && sc.by === 'sph') { row(68, [sc.l.reduce((a, y) => a + y, 0), 2, it.v[0]], { calc: 0, t: t === 15 ? 1 : t }); continue; }
      const many = sc && (sc.by === 'ent' || it.cap || it.times || sc.step > 1 || sc.l && sc.l.length > 1 || it.tgt.g !== 1 || !it.s);
      if (sc && many && !(it.heal && sc.by === 'x')) {
        let n = it.times || (it.cap ? Math.max(1, Math.ceil(it.cap / (it.x || 1) - 1e-6)) : sc.by === 'ent' ? sc.max - sc.oth : sc.by === 'ki' ? Math.floor((x.n100 === 3 ? 24 : 12) / sc.step) : it.s ? 10 : 7); n = Math.min(n, 30); const tt = sc.by === 'sph' && t !== 4 && t !== 6 && t !== 9 ? 15 : t;
        for (let i = 1; i <= n; i++) { const kk = join([k, sc.by === 'ent' ? sc.f(i) : sc.by === 'ki' ? [3, Math.floor(i * sc.step * 100 / x.n100 + 1e-6), 0, 0] : or(sc.l.map(b => [42, b, i * sc.step, 0]))]), tx = sc.by === 'ki' && t === 1 ? 4 : tt; const last = i === n && it.s !== 'ad' && it.cap && it.cap % it.x && it.cap < it.x * n ? it.cap % it.x : it.x; if (it.s) row(...base(last), { calc, t: tx, k: kk }); else row(it.e, it.v, { calc: it.c ?? 2, t: tx, k: kk }); }
        continue; }
      if (it.s && sc && sc.by === 'sph') { const b = sc.l.reduce((a, y) => a + y, 0), tx = t === 15 ? 1 : t; if (it.s === 'k') row(96, [b, it.x, 0], { calc: 0, t: tx }); else if (b === 63 && it.s === 'ad' && !it.flat) row(61, [it.x, it.y, 0], { t: tx }); else st.forEach(s => row(68, [b, SP[s], s === 'd' && it.y ? it.y : it.x], { t: tx, calc: it.flat ? 0 : 2 })); continue; }
      if (it.s) { if (it.open && !it.x) { notes.push('!The amount is missing.'); continue; } row(...base(it.x), { calc }); continue; }
      const reps = it.many ? Math.ceil(it.many / 2) : 1; for (let i = 0; i < reps; i++) { const v = [...it.v]; if (it.many && it.many % 2 && i === reps - 1) v[1] = 0; row(it.e, v, { calc: it.c ?? 2, ...(it.tf ? { tf: 1 } : {}) }); }
    }
    return { rows: out, notes: [...new Set(notes)] };
  };

  /* ---------- 5. the whole passive ---------- */
  // ctx: { n100, cats: [[id, name]], name(q, excluded) → id of the set of names, domain(name) → id, E }
  R.read = (text, ctx) => {
    const E = ctx.E, low = new Map(ctx.cats.map(([i, n]) => [n.toLowerCase().replace(/[^a-z0-9]/g, ''), i])), miss = new Set();
    const nm = ctx.cats.map(c => c[1]).sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    const x = { names: [], n100: ctx.n100 || 4, catRe: nm ? new RegExp(`(?<![\\w"])(${nm})(?=(?:\\s*(?:,|or|and|/)\\s*(?:"[^"]*"|${nm}))*\\s+(?:Category|allies|enem))`, 'gi') : null,
      cat: i => { const q = x.names[i].q, k = q.toLowerCase().replace(/[^a-z0-9]/g, ''), v = low.get(k) || low.get(k + 's') || low.get(k.replace(/s$/, '')); if (!v) miss.add(`Category "${q}"`); return v || 0; },
      name: i => { const v = ctx.name(x.names[i].q, x.names[i].ex); if (!v) miss.add(`characters named "${x.names[i].q}"`); return v || 0; }, domain: q => ctx.domain ? ctx.domain(q) : 0, self: ctx.self, best: 0 };
    // sections: the game's *titles*, or a line that only says when, followed by effects
    const S = []; let src = String(text || '').replace(/\r/g, ''); const secs = E.secs(src);
    secs.forEach(s => { const body = s.r || /^\s*-/m.test(s.b) ? E.format(s.b, 'passive').replace(/\n(?!- )/g, ' ') : s.b; let cur = { h: s.h, l: [] }; S.push(cur);
      body.split('\n').forEach(l => { const q = l.trim(); if (!q) return; if (!/^-/.test(q)) { const z = tidy(q, x), c = /:$/.test(z) || /^(when|if|after|for every|as the|starting|per|at the (start|end)|with|basic|for \d+ turn|activates|whenever|every time|\d+ or more)\b/.test(z) ? z.replace(/:$/, '') : ''; if (c && !effects(c, x)) { cur = { h: q.replace(/:$/, ''), l: [] }; S.push(cur); return; } } cur.l.push(q); }); });
    const out = []; S.forEach(s => {
      x.best = /depending on which/i.test(s.h) ? 1 : 0; const h = tidy(s.h, x), c = R.cond(h, x), sec = { h: s.h, t: c.t, k: c.k, bad: [], lines: [], rows: [] }; if (!s.l.length && !s.h) return; c.k = c.sc && c.sc.by === 'ent' ? null : c.k; if (c.bad) sec.bad.push(c.bad); if (c.left) sec.bad.push(c.left); if (c.entry) sec.entry = 1;
      s.l.forEach(q => { x.best = /depending on which/i.test(q) ? 1 : 0; let z = tidy(q, x).replace(/^- ?/, ''); miss.forEach(m => sec.bad.includes(m) || sec.bad.push(m)); miss.clear(); const r = R.line(z, c, x), g = R.rows(r.items, c, x), L = { text: q.replace(/^- ?/, ''), rows: g.rows, bad: r.bad, notes: g.notes.filter(n => n[0] !== '!') }; g.notes.filter(n => n[0] === '!').forEach(n => L.bad.push(n.slice(1))); miss.forEach(m => L.bad.push(m)); miss.clear(); if (g.rows.dec) L.dec = g.rows.dec; if (sec.bad.length && c.bad) L.rows = []; if (!L.rows.length && !L.bad.length) L.bad.push(L.text); sec.lines.push(L); sec.rows.push(...L.rows); });
      miss.forEach(m => sec.bad.push(m)); miss.clear(); out.push(sec); });
    // a bonus that shrinks over the turns: the fixed part starts lower, the rest fades away
    const allR = out.flatMap(s => s.rows); out.forEach(s => s.lines.forEach(L => (L.dec || []).forEach(([k, cap]) => { const f = r => !r.dec && r.target === 1 && r.calc === 2 && r.turn >= 1 && (k === 'r' ? r.e === 13 && 100 - r.v[0] >= cap : k === 'c' ? r.e === 90 && r.v[0] >= cap : k === 'e' ? r.e === 91 && r.v[0] >= cap : k === 'a' ? (r.e === 1 || r.e === 3) && r.v[0] >= cap : (r.e === 2 && r.v[0] >= cap || r.e === 3 && r.v[1] >= cap)); const r = s.rows.find(f) || allR.find(f); if (!r) return; if (k === 'r') r.v[0] += cap; else if (k === 'd' && r.e === 3) r.v[1] -= cap; else r.v[0] -= cap; })));
    out.forEach(s => { const z = r => r.e === 13 ? r.v[0] === 100 : [1, 2, 90, 91].includes(r.e) ? r.v[0] === 0 : r.e === 3 ? r.v[0] === 0 && r.v[1] === 0 : 0; s.lines.forEach(L => L.rows = L.rows.filter(r => !z(r))); s.rows = s.lines.flatMap(L => L.rows); });
    return out;
  };
  // which set of names the game uses for "Goku": learned from the official passives of the open database
  R.names = (E, db) => { let M = null; const TX = new Map(); const key = (q, ex) => (q + '|' + (ex || '')).toLowerCase().replace(/[^a-z0-9#|]+/g, ' ').trim();
    const load = () => { M = new Map(); const C = new Map(E.q(db, 'SELECT id, cau_val2 v FROM skill_causalities WHERE causality_type=41').map(r => [String(r.id), r.v])), S = new Map(); E.q(db, 'SELECT sub_target_type_set_id i, target_value v FROM sub_target_types WHERE target_value_type=4').forEach(r => S.set(Number(r.i), r.v));
      const P = new Map(); E.q(db, 'SELECT r.passive_skill_set_id s, p.causality_conditions c, p.sub_target_type_set_id t FROM passive_skill_set_relations r JOIN passive_skills p ON p.id=r.passive_skill_id').forEach(r => { let l = P.get(r.s); if (!l) P.set(r.s, l = new Set()); (String(r.c || '').match(/\d+/g) || []).forEach(k => C.has(k) && l.add(C.get(k))); if (S.has(Number(r.t))) l.add(S.get(Number(r.t))); });
      const V = new Map(); E.q(db, "SELECT id, itemized_description d FROM passive_skill_sets WHERE itemized_description LIKE '%whose name%'").forEach(r => { const t = String(r.d).replace(/\s+/g, ' '), ns = new Set(); for (const m of t.matchAll(/whose names? includes? ((?:"[^"]+"(?: \([^)]*excluded\))?(?:, or |, | or )?)+)/g)) for (const n of m[1].matchAll(/"([^"]+)"(?: \(([^)]*excluded)\))?/g)) { const k = key(n[1], n[2]); ns.add(k); if (!TX.has(k)) TX.set(k, { q: n[1], ex: n[2] || '' }); } const l = P.get(r.id); if (!l || !l.size || l.size !== ns.size) return; ns.forEach(n => l.forEach(v => { const k = n + '>' + v; V.set(k, (V.get(k) || 0) + 1 / l.size); })); });
      const G = new Map(); E.q(db, 'SELECT r.card_unique_info_set_id s, i.name n FROM card_unique_info_set_relations r JOIN card_unique_infos i ON i.id=r.card_unique_info_id').forEach(r => { const l = G.get(r.s) || []; l.push(String(r.n).toLowerCase()); G.set(r.s, l); });
      const fit = (n, v) => { const w = n.split('|')[0].trim(), l = G.get(v) || []; return l.length ? l.filter(y => y.replace(/[^a-z0-9#]+/g, ' ').includes(w)).length / l.length : 0; };
      const B = new Map(); V.forEach((c, k) => { const [n, v] = k.split('>'), sc = c * (.05 + fit(n, Number(v))), o = B.get(n); if (!o || sc > o[1]) B.set(n, [Number(v), sc]); }); B.forEach((o, n) => M.set(n, o[0])); };
    const go = () => { if (!M) try { load(); } catch { M = new Map(); } }; const f = (q, ex) => { go(); const k = key(q, ex); if (M.has(k)) return M.get(k); const pre = k.split('|')[0] + '|'; if (!ex) for (const [n, v] of M) if (n.startsWith(pre)) return v;
      try { const w = q.toLowerCase(), l = E.q(db, 'SELECT r.card_unique_info_set_id s, i.name n FROM card_unique_info_set_relations r JOIN card_unique_infos i ON i.id=r.card_unique_info_id'), g = new Map(); l.forEach(r => { const o = g.get(r.s) || [0, 0]; o[0]++; if (String(r.n).toLowerCase().includes(w)) o[1]++; g.set(r.s, o); }); let b = 0, t = 0; g.forEach((o, i) => { const f = o[1] / o[0], z = f * f * Math.sqrt(o[1]); if (f >= .5 && z > t) { t = z; b = i; } }); M.set(k, b); return b; } catch { return 0; } };
    // the other way round: the name written in the official texts for a set
    f.of = id => { go(); if (!f.r) { f.r = new Map(); M.forEach((v, k) => { if (v && f.txt.has(k) && !f.r.has(v)) f.r.set(v, f.txt.get(k)); }); } return f.r.get(Number(id)) || null; }; f.txt = TX; return f; };
  // is the character part of a group? "another ally" and "self excluded" count it too
  R.self = u => { const cats = new Set((u.cats || []).map(Number)), el = Number(u.card.element), n = String(u.card.name || '').toLowerCase(), cl = Math.floor(el / 10); return y => y.cat ? !cats.size || cats.has(Number(y.cat)) : y.cls ? cl === (y.cls === 'super' ? 1 : 2) : y.ty ? TI[y.ty] === el % 10 : y.name ? n.includes(y.name.q.toLowerCase()) : true; };
  const effects = (z, x) => { const r = R.line(z, R.cond('', x), x); return r.items.length > 0; };

  if (typeof module !== 'undefined' && module.exports) module.exports = R; else root.READ = R;
})(typeof window !== 'undefined' ? window : globalThis);
