// Only active inside the desktop app: opens and saves real files, and remembers the database and the assets folder.
(function () {
  const d = window.dojo; if (!d) return; document.documentElement.classList.add(...(d.platform === 'ios' ? [] : ['desk']), 'os-' + d.platform);
  const rel = (p, size) => ({ size, slice: (a, b) => ({ arrayBuffer: async () => { const u = await d.read(p, a, Math.min(b, size)); return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength); } }) });
  window.DESK = {
    d, dl: { save: async ({ filename, data }) => { const u = data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data); return d.save(filename, u); } },
    src: { file: async p => { const n = await d.size(p); return n === null ? null : rel(p, n); }, dir: p => d.isDir(p) },
    path: f => d.pathOf(f)
  };
})();
