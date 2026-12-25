// Zoom de las fotos: con mouse, la zona ampliada al lado; al tocar, la foto a pantalla completa.
(function () {
  const { $ } = window.TLA;
  const limitar = (n, a, b) => Math.min(b, Math.max(a, n));

  // ------------------------------------------------------------ con mouse
  function esconder() { $('lente').hidden = $('ampliada').hidden = true; }

  // La foto se ve completa dentro de su cuadro (object-fit: contain); aquí se calcula dónde quedó.
  function dentro(img) {
    const c = img.getBoundingClientRect(), e = Math.min(c.width / img.naturalWidth, c.height / img.naturalHeight);
    const w = img.naturalWidth * e, h = img.naturalHeight * e;
    return { x: c.left + (c.width - w) / 2, y: c.top + (c.height - h) / 2, w, h };
  }
  function mover(ev, img) {
    if (ev.pointerType !== 'mouse' || innerWidth < 800 || !img || !img.naturalWidth) { esconder(); return; }
    const r = dentro(img), px = ev.clientX - r.x, py = ev.clientY - r.y;
    if (px < 0 || py < 0 || px > r.w || py > r.h) { esconder(); return; }
    const v = $('galeria').getBoundingClientRect(), f = $('ficha').getBoundingClientRect(), z = limitar(img.naturalWidth / r.w, 1.6, 2.5);
    const lw = Math.min(r.w, f.width / z), lh = Math.min(r.h, v.height / z);
    const x = limitar(px - lw / 2, 0, r.w - lw), y = limitar(py - lh / 2, 0, r.h - lh), p = $('producto').getBoundingClientRect();
    Object.assign($('lente').style, { left: r.x - v.left + x + 'px', top: r.y - v.top + y + 'px', width: lw + 'px', height: lh + 'px' });
    Object.assign($('ampliada').style, { left: f.left - p.left + 'px', top: v.top - p.top + 'px', width: lw * z + 'px', height: lh * z + 'px',
      backgroundImage: 'url("' + img.src + '")', backgroundSize: r.w * z + 'px ' + r.h * z + 'px', backgroundPosition: -x * z + 'px ' + -y * z + 'px' });
    $('lente').hidden = $('ampliada').hidden = false;
  }

  // ------------------------------------------------------------ pantalla completa
  let fotos = [], n = 0, alCerrar = null, s = 1, x = 0, y = 0;
  const MAX = 3, dedos = new Map();
  let inicio = null, toque = 0, seMovio = false;

  function pintar() {
    // Ampliada no se puede sacar de la pantalla; sin ampliar solo se mueve de lado, para cambiar de foto.
    const m = $('vFoto'), c = $('vMarco');
    if (s > 1) {
      const mx = Math.max(0, (m.offsetWidth * s - c.clientWidth) / 2), my = Math.max(0, (m.offsetHeight * s - c.clientHeight) / 2);
      x = limitar(x, -mx, mx); y = limitar(y, -my, my);
    } else y = 0;
    m.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')';
    c.classList.toggle('cerca', s > 1);
  }
  function normal() { s = 1; x = y = 0; pintar(); }
  function ir(i) {
    n = (i + fotos.length) % fotos.length;
    $('vFoto').src = fotos[n];
    $('vCuenta').textContent = fotos.length > 1 ? n + 1 + ' de ' + fotos.length : '';
    $('vFoto').alt = 'Foto ' + (n + 1);
    if (fotos.length > 1) new Image().src = fotos[(n + 1) % fotos.length];
    normal();
  }
  // Acerca dejando quieto el punto que se tocó.
  function acercar(nueva, cx, cy) {
    const c = $('vMarco').getBoundingClientRect(), dx = cx - c.left - c.width / 2, dy = cy - c.top - c.height / 2;
    nueva = limitar(nueva, 1, MAX);
    x = dx - (dx - x) * nueva / s; y = dy - (dy - y) * nueva / s;
    s = nueva;
    if (s === 1) x = y = 0;
    pintar();
  }
  const medir = () => {
    const [a, b] = [...dedos.values()];
    return b ? { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : { d: 0, x: a.x, y: a.y };
  };

  function abrir(lista, i, cerrar) {
    esconder();
    fotos = lista; alCerrar = cerrar;
    $('vAnt').hidden = $('vSig').hidden = fotos.length < 2;
    dedos.clear();
    $('visorFoto').showModal();
    ir(i);
    history.pushState({ zoom: true }, '');      // así el botón de atrás del celular solo cierra la foto
  }

  function eventos() {
    const c = $('vMarco'), v = $('visorFoto');
    c.addEventListener('pointerdown', ev => {
      if (ev.pointerType === 'mouse' && ev.button) return;
      c.setPointerCapture(ev.pointerId);
      if (!dedos.size) seMovio = false;
      dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (dedos.size > 1) seMovio = true;
      inicio = { ...medir(), s, x0: x, y0: y };
    });
    c.addEventListener('pointermove', ev => {
      if (!dedos.has(ev.pointerId) || dedos.size > 2) return;
      dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const m = medir();
      if (dedos.size === 2) {
        acercar(s * m.d / (inicio.d || m.d), m.x, m.y);
        if (s > 1) { x += m.x - inicio.x; y += m.y - inicio.y; pintar(); }
        inicio = { ...m, s, x0: x, y0: y };
        return;
      }
      const dx = m.x - inicio.x, dy = m.y - inicio.y;
      if (Math.hypot(dx, dy) > 8) seMovio = true;
      if (!seMovio) return;
      x = inicio.x0 + dx; y = inicio.y0 + dy;
      pintar();
    });
    const soltar = ev => {
      if (!dedos.delete(ev.pointerId)) return;
      if (dedos.size) { inicio = { ...medir(), s, x0: x, y0: y }; return; }
      if (ev.type === 'pointercancel') { if (s === 1) normal(); return; }
      if (seMovio) {
        if (s > 1) return;
        const dx = x;
        if (Math.abs(dx) > 60 && fotos.length > 1) ir(n + (dx < 0 ? 1 : -1)); else normal();
        return;
      }
      // Mouse: un clic acerca o aleja. Dedo: doble toque.
      const ahora = Date.now();
      if (ev.pointerType === 'mouse' || ahora - toque < 320) { acercar(s > 1 ? 1 : 2.2, ev.clientX, ev.clientY); toque = 0; } else toque = ahora;
    };
    c.addEventListener('pointerup', soltar);
    c.addEventListener('pointercancel', soltar);
    c.addEventListener('wheel', ev => { ev.preventDefault(); acercar(s * (ev.deltaY < 0 ? 1.15 : 1 / 1.15), ev.clientX, ev.clientY); }, { passive: false });
    $('vAnt').addEventListener('click', () => ir(n - 1));
    $('vSig').addEventListener('click', () => ir(n + 1));
    $('vCerrar').addEventListener('click', () => v.close());
    v.addEventListener('keydown', ev => {
      if (fotos.length > 1 && (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft')) { ev.preventDefault(); ir(n + (ev.key === 'ArrowRight' ? 1 : -1)); }
    });
    v.addEventListener('close', () => {
      if (history.state && history.state.zoom) history.back();
      if (alCerrar) alCerrar(n);
      alCerrar = null;
    });
    window.addEventListener('popstate', () => { if (v.open) v.close(); });
    window.addEventListener('resize', () => { esconder(); if (v.open) normal(); });
    $('galeria').addEventListener('pointerleave', esconder);
    $('galeria').addEventListener('scroll', esconder);
  }
  eventos();
  window.TLA.zoom = { mover, abrir, esconder };
})();
