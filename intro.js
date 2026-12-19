// Opening: the Four-Star Ball overflows with energy, Shenron comes out and flies past the camera.
// Only transform and opacity move, so it stays smooth while the database opens. The art comes from the user's game folder.
window.INTRO = (function () {
  const el = document.getElementById('in'); let done = false, skip = () => {}; if (!el) return { play: async () => {} };
  const end = () => { if (done) return; done = true; el.remove(); document.documentElement.classList.remove('opening'); };
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches; if (still) end();
  const img = (u, c, s = '') => { const i = new Image(); i.className = c; i.alt = ''; i.style.cssText = s; i.src = u; el.append(i); return i; };
  const box = (c, s = '') => { const d = document.createElement('div'); d.className = c; d.style.cssText = s; el.append(d); return d; };
  const mv = (n, k, duration, delay = 0, easing = 'linear', more = {}) => n.animate(k, { duration, delay, easing, fill: 'both', ...more });
  const C = 'translate(-50%,-50%) ', OUT = 'cubic-bezier(.16,.8,.3,1)', IN = 'cubic-bezier(.55,0,.85,.35)', BACK = 'cubic-bezier(.2,1.5,.4,1)';
  const play = async get => {
    if (done) return; let a = {}; try { a = await Promise.race([get, new Promise(ok => setTimeout(ok, 1100, {}))]) || {}; } catch { a = {}; }
    if (done) return; const full = a.dragon && a.roar, T = full ? 2850 : 2050, ball = a.ball || 'logo.png';
    const storm = box('st'), halo = box('ha0'), pil = a.beam && img(a.beam, 'pi'), rays = a.burst && img(a.burst, 'ra'), ring = box('ri');
    const b = img(ball, a.ball ? 'ba' : 'ba lg'), bolts = a.bolt ? [0, 1, 2, 3, 4, 5].map(i => img(a.bolt, 'bo', `--r:${i * 61 + 12}deg;--s:${i % 2 ? 1 : .74}`)) : [];
    const sparks = Array.from({ length: 30 }, (_, i) => box('sp', `--r:${i * 137.5 % 360}deg;height:${14 + i * 7 % 30}px`));
    const glow = full && img(a.glow, 'dr'), dr = full && img(a.dragon, 'dr'), ro = full && img(a.roar, 'ro'), fl = box('fl');
    await Promise.all([...el.querySelectorAll('img')].map(i => i.decode().catch(() => {}))); if (done) return;
    // 1. the ball
    mv(b, [{ transform: C + 'scale(.15) rotate(-70deg)', opacity: 0 }, { transform: C + 'scale(1) rotate(0deg)', opacity: 1 }], 460, 0, BACK);
    mv(halo, [{ transform: C + 'scale(.3)', opacity: 0 }, { transform: C + 'scale(.8)', opacity: .75, offset: .35 }, { transform: C + 'scale(1)', opacity: .85, offset: .55 }, { transform: C + 'scale(2.7)', opacity: 1 }], 1250, 80);
    // 2. the energy overflows
    mv(b, Array.from({ length: 13 }, (_, i) => ({ translate: i === 0 || i === 12 ? '0 0' : `${(i % 2 ? 1 : -1) * i * .55}px ${(i % 3 - 1) * i * .5}px`, scale: String(1 + i * .018) })), 640, 620);
    sparks.forEach((s, i) => mv(s, [{ transform: `rotate(var(--r)) translateY(-70px) scaleY(.2)`, opacity: 0 }, { opacity: 1, offset: .25 }, { transform: `rotate(var(--r)) translateY(${-(230 + i * 53 % 260)}px) scaleY(1.2)`, opacity: 0 }], 520 + i * 31 % 260, 520 + i * 47 % 560, OUT));
    bolts.forEach((x, i) => mv(x, [0, 1, .2, .9, 0, 0, 1, 0].map(o => ({ opacity: o })), 420, 600 + i * 95));
    if (rays) mv(rays, [{ transform: C + 'scale(.3) rotate(0deg)', opacity: 0 }, { transform: C + 'scale(1.3) rotate(24deg)', opacity: .85, offset: .6 }, { transform: C + 'scale(3.4) rotate(50deg)', opacity: 0 }], 980, 640, IN);
    if (pil) mv(pil, [{ transform: 'translate(-50%,0) scale(.2,0)', opacity: 0 }, { transform: 'translate(-50%,0) scale(.8,1)', opacity: 1, offset: .35 }, { transform: 'translate(-50%,0) scale(2.6,1)', opacity: 0 }], 820, 1060, OUT);
    mv(fl, [{ opacity: 0 }, { opacity: .95, offset: .3 }, { opacity: 0 }], 560, 1130); mv(ring, [{ transform: C + 'scale(.2)', opacity: 1 }, { transform: C + 'scale(5)', opacity: 0 }], 720, 1240, OUT);
    if (full) {
      mv(b, [{ opacity: 1 }, { opacity: 0 }], 90, 1290); mv(halo, [{ opacity: 1 }, { opacity: 0 }], 700, 1500, 'linear', { composite: 'replace' }); mv(storm, [{ opacity: 0 }, { opacity: 1, offset: .25 }, { opacity: 1 }], 1300, 1150);
      // 3. Shenron: light first, then himself, closer and closer, until he is past you
      const g = [{ transform: C + 'translateY(9vh) scale(.12) rotate(-9deg)' }, { transform: C + 'translateY(0) scale(.86) rotate(0deg)', offset: .62, easing: 'cubic-bezier(.5,0,.9,.5)' }, { transform: C + 'translateY(6vh) scale(2.5)' }];
      for (const x of [glow, dr]) mv(x, g, 1020, 1250, OUT); mv(glow, [{ opacity: 0 }, { opacity: 1, offset: .12 }, { opacity: 1, offset: .42 }, { opacity: 0, offset: .78 }, { opacity: 0 }], 1020, 1250); mv(dr, [{ opacity: 0 }, { opacity: 0, offset: .3 }, { opacity: 1, offset: .58 }, { opacity: 1, offset: .78 }, { opacity: 0 }], 1020, 1250);
      mv(ro, [{ transform: C + 'scale(.62)', opacity: 0 }, { transform: C + 'scale(.9)', opacity: 1, offset: .22 }, { transform: C + 'scale(1.35)', opacity: 1, offset: .55, easing: IN }, { transform: C + 'scale(6)', opacity: 0 }], 860, 1970);
    } else { mv(b, [{ transform: C + 'scale(1)', opacity: 1 }, { transform: C + 'scale(7)', opacity: 0 }], 700, 1280, IN); }
    mv(el, [{ opacity: 1 }, { opacity: 0 }], 380, T - 400, 'ease-in'); const w = document.querySelector('.wrap'); if (w) w.animate([{ transform: 'scale(1.07)' }, { transform: 'none' }], { duration: 620, delay: T - 430, easing: OUT, fill: 'backwards' });
    const id = setTimeout(end, T); skip = () => { clearTimeout(id); if (done) return; mv(el, [{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], 160); setTimeout(end, 160); };
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  };
  el.addEventListener('pointerdown', () => skip()); addEventListener('keydown', () => skip(), { once: true }); setTimeout(end, 7000);
  return { play };
})();
