// Guías de tallas del panel: se hacen una vez y se usan en varios productos.
(function () {
  const { $, el, conBoton, ErrorApi, medidas } = window.TLA;
  const { TIPOS, limpio } = medidas;
  let sesion, lista = [], prods = [], ed = null, sucio = false, conNotas = true;

  async function cargar() {
    const leer = mas => sesion.api('/rest/v1/guias?select=id,nombre,tipo,columnas,filas' + mas + '&order=nombre');
    [lista, prods] = await Promise.all([
      // Mientras la base no tenga el SQL 11, no hay notas.
      leer(',notas').then(r => { conNotas = true; return r; }, e => { if (e.codigo !== '42703') throw e; conNotas = false; return leer(''); }),
      sesion.api('/rest/v1/productos?select=id,nombre,guia_id&order=nombre')
    ]);
  }
  const cambio = () => { sucio = true; $('errorGuia').textContent = ''; };
  const plantilla = (tipo, contorno) => TIPOS[tipo].medidas.map(m => contorno && m.c || m.n);
  const conModo = tipo => TIPOS[tipo].medidas.some(m => m.c);

  function pintarLista() {
    $('listaGuias').replaceChildren(...lista.map(g => {
      const n = prods.filter(p => p.guia_id === g.id).length;
      return el('li', {}, el('a', { href: '#guia/' + g.id }, el('b', {}, g.nombre),
        el('span', { clase: 'suave' }, g.filas.map(f => f.talla).join(', ')),
        el('span', { clase: 'suave' }, n ? 'La usa' + (n === 1 ? ' 1 producto' : 'n ' + n + ' productos') : 'Ningún producto la usa todavía')));
    }));
    $('sinGuias').hidden = lista.length > 0;
  }

  function abrirEditor(id) {
    const g = id ? lista.find(x => x.id === id) : null;
    if (id && !g) { location.replace('#guias'); return false; }
    ed = g ? { id: g.id, tipo: g.tipo, contorno: medidas.esContorno(g), notas: { ...g.notas }, columnas: [...g.columnas], filas: g.filas.map(f => ({ talla: f.talla, v: Object.fromEntries(g.columnas.map((c, i) => [c, f.valores[i]])) })) }
      : { id: null, tipo: 'arriba', contorno: true, notas: {}, columnas: plantilla('arriba', true), filas: [] };
    $('tituloGuia').textContent = g ? 'Editar guía' : 'Nueva guía';
    $('g-nombre').value = g ? g.nombre : '';
    $('g-tipo').replaceChildren(...Object.entries(TIPOS).map(([k, t]) => el('option', { value: k }, t.nombre)));
    $('g-tipo').value = ed.tipo;
    $('g-talla').value = $('g-col').value = $('errorGuia').textContent = '';
    $('g-borrar').hidden = !g;
    $('g-prods').replaceChildren(...prods.map(p => {
      const otra = p.guia_id && p.guia_id !== ed.id && lista.find(x => x.id === p.guia_id);
      return el('li', {}, el('label', { clase: 'casilla' }, el('input', { type: 'checkbox', value: p.id, checked: !!ed.id && p.guia_id === ed.id, onchange: cambio }),
        el('span', {}, p.nombre, otra ? el('small', {}, ' (ahora usa ' + otra.nombre + ')') : null)));
    }));
    $('g-conProds').hidden = !prods.length;
    pintar();
    sucio = false;
    return true;
  }

  // Cambia "Ancho de pecho" por "Contorno de pecho", o al revés, sin perder lo escrito.
  function cambiarModo(contorno) {
    ed.contorno = contorno;
    for (const m of TIPOS[ed.tipo].medidas.filter(x => x.c)) {
      const [de, a] = contorno ? [m.n, m.c] : [m.c, m.n], i = ed.columnas.findIndex(c => medidas.es(de, c));
      if (i < 0 || ed.columnas.some(c => medidas.es(a, c))) continue;
      const vieja = ed.columnas[i];
      ed.columnas[i] = a;
      for (const f of ed.filas) { f.v[a] = f.v[vieja]; delete f.v[vieja]; }
    }
    cambio(); pintar();
  }

  function pintar() {
    $('g-filaModo').hidden = !conModo(ed.tipo);
    $('g-modo').value = ed.contorno ? 'contorno' : 'plana';
    $('g-ayuda').textContent = 'En centímetros.' + (!conModo(ed.tipo) ? '' : ed.contorno ? ' El contorno es la medida completa alrededor, por ejemplo 90 o 90-94 de pecho.' : ' Mide la prenda extendida, de lado a lado, por ejemplo 45 de pecho.');
    const mias = conNotas ? medidas.propias(ed) : [];
    $('g-notas').replaceChildren(...mias.map(c => el('label', {}, '¿Cómo se mide "' + c + '"? (opcional)',
      el('input', { value: ed.notas[c] || '', maxLength: 160, autocomplete: 'off', placeholder: 'Mide el borde de abajo, de lado a lado', oninput: ev => { ed.notas[c] = ev.target.value; cambio(); } }))));
    const quitar = (texto, f) => el('button', { type: 'button', clase: 'quitar', 'aria-label': 'Quitar ' + texto, onclick: f }, '×');
    $('g-cols').replaceChildren(...ed.columnas.map(c => el('li', { clase: 'ficha' }, c, quitar(c, () => {
      if (ed.filas.some(f => f.v[c]) && !confirm('¿Quitar "' + c + '" y lo que escribiste ahí?')) return;
      ed.columnas = ed.columnas.filter(x => x !== c);
      for (const f of ed.filas) delete f.v[c];
      delete ed.notas[c];
      cambio(); pintar();
    }))));
    $('g-filas').replaceChildren(...ed.filas.map(f => el('li', {},
      el('p', { clase: 'barra' }, el('b', {}, 'Talla ' + f.talla), quitar('la talla ' + f.talla, () => {
        if (Object.values(f.v).some(Boolean) && !confirm('¿Quitar la talla "' + f.talla + '" y sus medidas?')) return;
        ed.filas = ed.filas.filter(x => x !== f); cambio(); pintar();
      })),
      el('div', { clase: 'g-valores' }, ...ed.columnas.map(c => el('label', {}, c,
        el('input', { value: f.v[c] || '', maxLength: 12, autocomplete: 'off', inputMode: 'decimal', 'aria-label': c + ', talla ' + f.talla, oninput: ev => { f.v[c] = ev.target.value; cambio(); } })))))));
  }

  // Acepta varios con comas. Regresa true si agregó algo.
  function agregar(id, max, tiene, poner) {
    let hubo = false;
    for (const x of $(id).value.split(',').map(y => y.trim().replace(/\s+/g, ' ').slice(0, max)).filter(Boolean)) if (!tiene(x)) { poner(x); hubo = true; }
    $(id).value = '';
    if (hubo) { cambio(); pintar(); }
    return hubo;
  }
  const masTalla = () => agregar('g-talla', 20, x => ed.filas.some(f => limpio(f.talla) === limpio(x)), x => ed.filas.push({ talla: x, v: {} }));
  const masCol = () => agregar('g-col', 30, x => ed.columnas.some(c => limpio(c) === limpio(x)), x => ed.columnas.push(x));

  async function guardar() {
    const fallo = (m, id) => { $(id).focus(); throw new ErrorApi(m); };
    const nombre = $('g-nombre').value.trim();
    if (!nombre) fallo('Escribe el nombre de la guía.', 'g-nombre');
    const a = masTalla(), b = masCol();
    if (!ed.filas.length) fallo('Agrega por lo menos una talla.', 'g-talla');
    if (!ed.columnas.length) fallo('Agrega por lo menos una medida.', 'g-col');
    if (a || b) throw new ErrorApi('Agregamos lo que dejaste escrito. Pon sus medidas y vuelve a guardar.');
    if (!ed.filas.some(f => Object.values(f.v).some(v => v.trim()))) throw new ErrorApi('Escribe las medidas de las tallas.');
    ed.id = await sesion.rpc('guardar_guia', { p: { id: ed.id, nombre, tipo: ed.tipo, columnas: ed.columnas, filas: ed.filas.map(f => ({ talla: f.talla, valores: ed.columnas.map(c => (f.v[c] || '').trim()) })),
      ...(conNotas ? { notas: Object.fromEntries(medidas.propias(ed).map(c => [c, (ed.notas[c] || '').trim()]).filter(x => x[1])) } : {}) } });
    $('g-borrar').hidden = false;
    const si = new Set([...$('g-prods').querySelectorAll('input:checked')].map(x => Number(x.value)));
    const poner = async (ps, guia) => {
      if (!ps.length) return;
      await sesion.api('/rest/v1/productos?id=in.(' + ps.map(p => p.id).join() + ')', { metodo: 'PATCH', datos: { guia_id: guia } });
      for (const p of ps) p.guia_id = guia;
    };
    try {
      await poner(prods.filter(p => si.has(p.id) && p.guia_id !== ed.id), ed.id);
      await poner(prods.filter(p => !si.has(p.id) && p.guia_id === ed.id), null);
    } catch (e) { throw new ErrorApi('La guía se guardó, pero faltó ponerla en los productos: ' + e.message + ' Dale Guardar otra vez.'); }
    sucio = false;
    location.hash = '#guias';
  }

  function eventos() {
    $('fGuia').addEventListener('submit', ev => { ev.preventDefault(); conBoton($('guardarGuia'), $('errorGuia'), guardar); });
    $('g-nombre').addEventListener('input', cambio);
    $('g-tipo').addEventListener('change', () => {
      // Cambia a las medidas sugeridas, salvo que ya haya escrito algo.
      const igual = ed.columnas.join() === plantilla(ed.tipo, ed.contorno).join() && !ed.filas.some(f => Object.values(f.v).some(Boolean));
      ed.tipo = $('g-tipo').value;
      if (igual) ed.columnas = plantilla(ed.tipo, ed.contorno);
      cambio(); pintar();
    });
    $('g-modo').addEventListener('change', () => cambiarModo($('g-modo').value === 'contorno'));
    for (const [boton, campo, f] of [['g-masTalla', 'g-talla', masTalla], ['g-masCol', 'g-col', masCol]]) {
      $(boton).addEventListener('click', f);
      $(campo).addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); f(); } });
    }
    $('g-borrar').addEventListener('click', () => {
      const n = prods.filter(p => p.guia_id === ed.id).length;
      if (!confirm('¿Borrar esta guía?' + (n ? (n === 1 ? ' Su producto queda' : ' Sus ' + n + ' productos quedan') + ' sin guía de tallas.' : ''))) return;
      conBoton($('g-borrar'), $('errorGuia'), async () => {
        await sesion.api('/rest/v1/guias?id=eq.' + ed.id, { metodo: 'DELETE' });
        sucio = false;
        location.hash = '#guias';
      });
    });
    window.addEventListener('beforeunload', ev => { if (sucio) ev.preventDefault(); });
  }

  let listo = false;
  window.TLA.guias = {
    iniciar(s) { sesion = s; if (!listo) { eventos(); listo = true; } },
    puedeSalir() { if (sucio && !confirm('Tienes cambios sin guardar. ¿Salir sin guardar?')) return false; sucio = false; return true; },
    async verLista() { await cargar(); pintarLista(); },
    async verEditor(id) { await cargar(); return abrirEditor(id); }
  };
})();
