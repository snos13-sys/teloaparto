// Productos del panel: lista, categorías y editor con tallas, colores, existencias y fotos.
(function () {
  const { $, el, conBoton, comprimir, ErrorApi, SUPABASE_URL } = window.TLA;
  const urlFoto = ruta => SUPABASE_URL + '/storage/v1/object/public/fotos/' + ruta;
  const pesos = n => Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: Number(n) % 1 ? 2 : 0 });
  const llave = (talla, color) => JSON.stringify([talla, color]);
  const igual = (a, b) => a.toLocaleLowerCase('es') === b.toLocaleLowerCase('es');
  const HEX = { negro: '#1c1c1c', negra: '#1c1c1c', blanco: '#ffffff', blanca: '#ffffff', rojo: '#c62828', roja: '#c62828', azul: '#1e5bb8',
    verde: '#2e7d32', amarillo: '#f4c430', amarilla: '#f4c430', rosa: '#f48fb1', gris: '#9e9e9e', beige: '#e3d3b8', morado: '#7b3fa0',
    morada: '#7b3fa0', naranja: '#ef7d1a', vino: '#6d1b2f', marino: '#1b2a4e', dorado: '#c9a227', plateado: '#c0c4c8' };
  const hexDe = n => { for (const p of n.toLowerCase().split(/\s+/).reverse()) if (p === 'café') return '#6f4e37'; else if (HEX[p]) return HEX[p]; return '#bdbdbd'; };

  const GENEROS = [['mujer', 'Mujer'], ['hombre', 'Hombre'], ['unisex', 'Unisex'], ['nina', 'Niña'], ['nino', 'Niño']];
  const nomGenero = g => (GENEROS.find(x => x[0] === g) || [])[1] || '';

  let conGenero = true;                        // false si la base todavía no tiene el SQL 12
  let conDesc = true;                          // false si la base todavía no tiene el SQL 15
  let marcando = false, marcados = new Set(), vistos = [];  // para marcar varios productos a la vez
  let sesion, tienda, lista = [], cats = [], guias = [], ed = null, sucio = false, buscando = '';

  const conCodigo = () => 'prefijo' in tienda; // la base ya tiene el SQL 13
  // El código que le toca al siguiente producto, brincando los ocupados.
  function codigoNuevo() {
    let n = tienda.siguiente;
    while (lista.some(p => igual(p.codigo, tienda.prefijo + n))) n++;
    return tienda.prefijo + n;
  }

  // ------------------------------------------------------------ descuento
  // Mismo redondeo que precio_final() en la base, que es la que cobra. Vale hasta el último día, con la fecha de la tienda.
  const hoyTienda = () => new Date().toLocaleDateString('en-CA', { timeZone: tienda.zona });
  const vigente = (d, fin) => !!d && (!fin || fin >= hoyTienda());
  const rebajado = (precio, d) => Math.min(precio, Math.max(1, Math.round(Math.round(precio * 100) * (100 - d) / 10000)));
  const fechaLarga = f => new Date(f + 'T12:00:00').toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  const leerDesc = () => { const x = $('p-descuento').value.replace(/[%\s]/g, ''); return !x ? null : /^\d{1,2}$/.test(x) && Number(x) >= 1 && Number(x) <= 90 ? Number(x) : NaN; };
  const enOferta = (precio, d) => [el('span', { clase: 'off' }, d + '% OFF'), ' ', el('s', {}, pesos(precio)), ' ', el('b', {}, pesos(rebajado(precio, d)))];

  // Enseña cómo lo va a ver el cliente mientras escribe.
  function pintarDesc() {
    const d = leerDesc(), precio = numero($('p-precio').value), fin = $('p-descFin').value;
    $('filaDescFin').hidden = d === null;
    const v = $('verDesc');
    if (d === null) v.replaceChildren('Vacío, se vende al precio normal.');
    else if (Number.isNaN(d)) v.replaceChildren('Escribe un número del 1 al 90, sin decimales.');
    else if (!vigente(d, fin)) v.replaceChildren('Este descuento terminó el ' + fechaLarga(fin) + '. Cambia la fecha para usarlo otra vez.');
    else if (!(precio > 0)) v.replaceChildren('Escribe el precio normal para ver cómo queda.');
    else v.replaceChildren('Tu cliente verá: ', ...enOferta(precio, d), $('p-otroPrecio').checked ? '. También baja el precio de las tallas o colores que cuestan distinto.' : '');
  }

  // ------------------------------------------------------------ lista
  async function cargar() {
    const conGuias = 'portada' in tienda;      // la base ya tiene el SQL 08
    const pedir = () => sesion.api('/rest/v1/productos?select=id,nombre,descripcion,precio,visible,categoria_id,actualizado,' + (conGuias ? 'guia_id,' : '') + (conGenero ? 'genero,' : '') + (conCodigo() ? 'codigo,' : '') + (conDesc ? 'descuento,descuento_fin,' : '') +
        'variantes(id,talla,color,color_hex,precio,existencia,apartado,orden),fotos(id,color,ruta,ruta_mini,orden)&order=creado.desc');
    [cats, lista, guias] = await Promise.all([
      sesion.api('/rest/v1/categorias?select=id,nombre,orden&order=orden,nombre'),
      pedir().catch(e => { if (e.codigo !== '42703') throw e; conDesc = false; return pedir(); })
        .catch(e => { if (!conGenero || e.codigo !== '42703') throw e; conGenero = false; return pedir(); }),
      conGuias ? sesion.api('/rest/v1/guias?select=id,nombre&order=nombre') : []
    ]);
    for (const p of lista) { p.variantes.sort((a, b) => a.orden - b.orden); p.fotos.sort((a, b) => a.orden - b.orden || a.id - b.id); }
  }

  function pintarLista() {
    $('cuenta').textContent = lista.length + ' de ' + tienda.max_productos + ' productos';
    $('filtros').hidden = !lista.length;
    const cat = $('filtroCat').value;
    $('filtroCat').replaceChildren(el('option', { value: '' }, 'Todas las categorías'), ...cats.map(c => el('option', { value: c.id }, c.nombre)));
    $('filtroCat').value = cats.some(c => String(c.id) === cat) ? cat : '';
    const gen = $('filtroGenero').value;
    $('filtroGenero').hidden = !conGenero;
    $('filtroGenero').replaceChildren(el('option', { value: '' }, 'Para quién: todos'), ...GENEROS.filter(([g]) => g === gen || lista.some(p => p.genero === g)).map(([g, n]) => el('option', { value: g }, n)), el('option', { value: 'sin' }, 'Sin marcar'));
    $('filtroGenero').value = gen;
    const limpio = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const ver = lista.filter(p => (!$('filtroCat').value || String(p.categoria_id) === $('filtroCat').value) && (!gen || !conGenero || (p.genero || 'sin') === gen) && limpio((p.codigo || '') + ' ' + p.nombre).includes(limpio(buscando.trim())));
    // Al filtrar, solo quedan escogidos los que se ven.
    marcados = new Set(ver.filter(p => marcados.has(p.id)).map(p => p.id));
    $('lista').replaceChildren(...ver.map(marcando ? filaMarcar : fila));
    vistos = ver;
    pintarMarcar(ver);
    $('vacio').hidden = ver.length > 0;
    $('vacio').textContent = lista.length ? 'Ningún producto coincide con la búsqueda.' : 'Todavía no tienes productos. Agrega el primero con su precio, tallas y fotos.';
  }

  // Los avisos de "sin marcar" solo salen si la tienda ya usa este dato.
  function pintarMarcar(ver) {
    const sin = conGenero ? lista.filter(p => !p.genero).length : 0, usa = sin < lista.length;
    $('productos').classList.toggle('marcando', marcando);
    $('barraMarcar').hidden = !marcando;
    $('verMarcar').hidden = !conGenero || !lista.length || marcando;
    $('sinMarcar').hidden = !conGenero || !sin || !usa || marcando;
    $('sinMarcarTexto').textContent = sin + (sin === 1 ? ' producto sin marcar. Tu cliente no lo ve' : ' productos sin marcar. Tu cliente no los ve') + ' al filtrar por Mujer, Hombre y demás.';
    if (!marcando) return;
    const n = marcados.size;
    $('cuantosMarcar').textContent = n ? n + (n === 1 ? ' escogido. ¿Para quién es?' : ' escogidos. ¿Para quién son?') : 'Escoge los productos.';
    $('todosMarcar').textContent = n && n === ver.length ? 'Ninguno' : 'Escoger todos';
    $('todosMarcar').disabled = !ver.length;
    $('todosMarcar').onclick = () => { marcados = new Set(n === ver.length ? [] : ver.map(p => p.id)); pintarLista(); };
    $('opcionesMarcar').querySelectorAll('button').forEach(b => { b.disabled = !n; });
  }
  function filaMarcar(p) {
    return el('li', { clase: 'producto' }, el('label', { clase: 'escoger' },
      el('input', { type: 'checkbox', checked: marcados.has(p.id), onchange: ev => { if (ev.target.checked) marcados.add(p.id); else marcados.delete(p.id); pintarMarcar(vistos); } }),
      p.fotos[0] ? el('img', { src: urlFoto(p.fotos[0].ruta_mini), alt: '', loading: 'lazy' }) : el('span', { clase: 'sinfoto' }, 'Sin foto'),
      el('span', { clase: 'producto-datos' }, el('b', {}, p.nombre), el('span', { clase: 'suave' }, nomGenero(p.genero) || 'Sin marcar'))));
  }
  function marcar(si, filtro) {
    marcando = si; marcados = new Set();
    $('errorMarcar').textContent = $('okMarcar').textContent = '';
    if (filtro !== undefined) $('filtroGenero').value = filtro;
    pintarLista();
  }
  async function aplicarGenero(genero) {
    const ps = lista.filter(p => marcados.has(p.id));
    $('okMarcar').textContent = '';
    await sesion.api('/rest/v1/productos?id=in.(' + ps.map(p => p.id).join() + ')', { metodo: 'PATCH', datos: { genero } });
    for (const p of ps) p.genero = genero;
    marcados = new Set();
    $('errorMarcar').textContent = '';
    $('okMarcar').textContent = ps.length + (ps.length === 1 ? ' producto: ' : ' productos: ') + (nomGenero(genero) || 'sin marcar') + '.';
  }

  function fila(p) {
    const cat = cats.find(c => c.id === p.categoria_id);
    const libres = p.variantes.reduce((s, v) => s + v.existencia - v.apartado, 0);
    const apart = p.variantes.reduce((s, v) => s + v.apartado, 0);
    const aviso = el('span', { clase: 'error-chico', role: 'alert' });
    const ojo = el('button', { type: 'button', clase: 'chico', onclick: () => conBoton(ojo, aviso, async () => {
      await sesion.api('/rest/v1/productos?id=eq.' + p.id, { metodo: 'PATCH', datos: { visible: !p.visible } });
      p.visible = !p.visible;
      pintarLista();
    }) }, p.visible ? 'Ocultar' : 'Mostrar');
    return el('li', { clase: 'producto' + (p.visible ? '' : ' oculto') },
      el('a', { href: '#producto/' + p.id },
        p.fotos[0] ? el('img', { src: urlFoto(p.fotos[0].ruta_mini), alt: '', loading: 'lazy' }) : el('span', { clase: 'sinfoto' }, 'Sin foto'),
        el('span', { clase: 'producto-datos' },
          el('b', {}, p.nombre),
          p.codigo ? el('span', { clase: 'suave' }, 'Código ' + p.codigo) : null,
          el('span', {}, ...(vigente(p.descuento, p.descuento_fin) ? enOferta(p.precio, p.descuento) : [pesos(p.precio)]), (cat ? ' · ' + cat.nombre : '') + (p.genero ? ' · ' + nomGenero(p.genero) : '')),
          el('span', { clase: libres ? 'suave' : 'agotado' }, (libres ? libres + (libres === 1 ? ' disponible' : ' disponibles') : 'Agotado') + (apart ? ' · ' + apart + ' en apartado' : '')),
          p.visible ? null : el('span', { clase: 'etiqueta' }, 'Oculto'))),
      el('span', { clase: 'producto-accion' }, ojo, aviso));
  }

  // ------------------------------------------------------------ categorías
  function pintarCats() {
    $('listaCats').replaceChildren(...cats.map(c => {
      const campo = el('input', { value: c.nombre, maxLength: 40, required: true, 'aria-label': 'Nombre de la categoría' });
      const aviso = el('p', { clase: 'error-chico', role: 'alert' });
      const guardar = el('button', { clase: 'chico' }, 'Guardar');
      const quitar = el('button', { type: 'button', clase: 'chico peligro', onclick: () => {
        const n = lista.filter(p => p.categoria_id === c.id).length;
        if (!confirm('¿Borrar "' + c.nombre + '"?' + (n ? (n === 1 ? ' Su producto queda' : ' Sus ' + n + ' productos quedan') + ' sin categoría.' : ''))) return;
        conBoton(quitar, aviso, async () => { await sesion.api('/rest/v1/categorias?id=eq.' + c.id, { metodo: 'DELETE' }); await cargar(); pintarCats(); });
      } }, 'Borrar');
      return el('li', {}, el('form', { clase: 'renglon', onsubmit: ev => {
        ev.preventDefault();
        conBoton(guardar, aviso, async () => {
          await guardarCat(campo.value, c.id);
          aviso.textContent = '';
          guardar.textContent = 'Guardada';
          setTimeout(() => { guardar.textContent = 'Guardar'; }, 1500);
        });
      } }, campo, guardar, quitar), aviso);
    }));
    $('sinCats').hidden = cats.length > 0;
  }

  async function guardarCat(nombre, id) {
    nombre = nombre.trim();
    if (!nombre) throw new ErrorApi('Escribe el nombre de la categoría.');
    if (cats.some(c => c.id !== id && igual(c.nombre, nombre))) throw new ErrorApi('Ya tienes una categoría con ese nombre.');
    if (id) {
      await sesion.api('/rest/v1/categorias?id=eq.' + id, { metodo: 'PATCH', datos: { nombre } });
      cats.find(c => c.id === id).nombre = nombre;
      return id;
    }
    const orden = Math.max(0, ...cats.map(c => c.orden)) + 1;
    const [c] = await sesion.api('/rest/v1/categorias?select=id,nombre,orden', { metodo: 'POST', prefer: 'return=representation', datos: { tienda_id: tienda.id, nombre, orden } });
    cats.push(c);
    return c.id;
  }

  // ------------------------------------------------------------ editor
  function abrirEditor(id) {
    const p = id ? lista.find(x => x.id === id) : null;
    if (id && !p) { location.replace('#productos'); return false; }
    soltarFotos();
    const vs = p ? p.variantes : [];
    const colores = [];
    for (const v of vs) if (v.color && !colores.some(c => c.nombre === v.color)) colores.push({ nombre: v.color, hex: v.color_hex || hexDe(v.color) });
    ed = {
      id: p ? p.id : null, actualizado: p ? p.actualizado : null, guiaIni: (p && p.guia_id) || null, genero: (p && p.genero) || '', generoIni: (p && p.genero) || '',
      tallas: [...new Set(vs.map(v => v.talla).filter(Boolean))], colores,
      celdas: new Map(vs.map(v => [llave(v.talla, v.color), { existencia: String(v.existencia), antes: v.existencia, apartado: v.apartado, precio: v.precio === null ? '' : String(v.precio) }])),
      fotos: p ? p.fotos.map(f => ({ ...f, color: colores.some(c => c.nombre === f.color) ? f.color : '', colorIni: f.color, ordenIni: f.orden })) : [], borradas: []
    };
    $('tituloEditor').textContent = p ? 'Editar producto' : 'Nuevo producto';
    $('p-nombre').value = p ? p.nombre : '';
    $('p-desc').value = p ? p.descripcion : '';
    $('filaCodigo').hidden = !conCodigo();
    ed.codigoIni = p ? p.codigo : conCodigo() ? codigoNuevo() : '';
    $('p-codigo').value = ed.codigoIni || '';
    $('p-precio').value = p ? p.precio : '';
    $('filaDesc').hidden = !conDesc;
    $('p-descuento').value = (p && p.descuento) || '';
    $('p-descFin').value = ed.finIni = (p && p.descuento_fin) || '';
    $('p-visible').checked = p ? p.visible : true;
    $('p-otroPrecio').checked = vs.some(v => v.precio !== null);
    $('p-borrar').hidden = !p;
    $('nuevaCat').hidden = $('verApartados').hidden = true;
    $('p-talla').value = $('p-color').value = '';
    $('errorEditor').textContent = $('errorFotos').textContent = '';
    pintarSelectCat(p ? p.categoria_id : null);
    $('p-guia').replaceChildren(el('option', { value: '' }, guias.length ? 'Sin guía' : 'Todavía no tienes guías'), ...guias.map(g => el('option', { value: g.id }, g.nombre)));
    $('p-guia').value = ed.guiaIni || '';
    $('filaGenero').hidden = !conGenero;
    pintarGenero();
    pintarVariantes();
    pintarFotos();
    contarDesc();
    pintarDesc();
    sucio = false;
    return true;
  }

  // Se escoge uno; tocarlo otra vez lo quita.
  function pintarGenero() {
    $('p-genero').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.value === ed.genero)));
  }

  function contarDesc() {
    const n = $('p-desc').value.trim().length, t = topeDesc();
    $('cuentaDesc').textContent = n.toLocaleString('es-MX') + ' de ' + t.toLocaleString('es-MX') + ' letras';
    $('cuentaDesc').classList.toggle('pasado', n > t);
  }

  function pintarSelectCat(valor) {
    $('p-cat').replaceChildren(el('option', { value: '' }, 'Sin categoría'), ...cats.map(c => el('option', { value: c.id }, c.nombre)));
    $('p-cat').value = valor || '';
  }

  const celda = (t, c) => {
    const k = llave(t, c);
    if (!ed.celdas.has(k)) ed.celdas.set(k, { existencia: '', antes: null, apartado: 0, precio: '' });
    return ed.celdas.get(k);
  };
  const combinaciones = () => {
    const r = [];
    for (const c of ed.colores.length ? ed.colores : [{ nombre: '', hex: null }])
      for (const t of ed.tallas.length ? ed.tallas : ['']) r.push({ talla: t, color: c.nombre, hex: c.hex });
    return r;
  };

  // No deja quitar una talla o color con piezas apartadas (la base también lo impide).
  function puedeQuitar(filtro, nombre) {
    const suyas = [...ed.celdas].filter(([k]) => filtro(JSON.parse(k))).map(([, v]) => v);
    if (suyas.some(v => v.apartado > 0)) { alert('"' + nombre + '" tiene piezas apartadas. Espera a que se cierren esos pedidos.'); return false; }
    const piezas = suyas.reduce((s, v) => s + (Number(v.existencia) || 0), 0);
    return !piezas || confirm('¿Quitar "' + nombre + '"? Tiene ' + piezas + (piezas === 1 ? ' pieza.' : ' piezas.'));
  }
  const olvidar = filtro => { for (const k of [...ed.celdas.keys()]) if (filtro(JSON.parse(k))) ed.celdas.delete(k); };

  function pintarVariantes() {
    const quitar = (texto, f) => el('button', { type: 'button', clase: 'quitar', 'aria-label': 'Quitar ' + texto, onclick: f }, '×');
    $('tallas').replaceChildren(...ed.tallas.map(t => el('li', { clase: 'ficha' }, t, quitar(t, () => {
      const f = ([a]) => a === t;
      if (!puedeQuitar(f, t)) return;
      olvidar(f); ed.tallas = ed.tallas.filter(x => x !== t); cambio(); pintarVariantes();
    }))));
    $('colores').replaceChildren(...ed.colores.map(c => el('li', { clase: 'ficha' },
      el('input', { type: 'color', value: c.hex, 'aria-label': 'Tono de ' + c.nombre, oninput: ev => { c.hex = ev.target.value; cambio(); } }),
      c.nombre, quitar(c.nombre, () => {
        const f = ([, b]) => b === c.nombre;
        if (!puedeQuitar(f, c.nombre)) return;
        olvidar(f); ed.colores = ed.colores.filter(x => x !== c);
        for (const x of ed.fotos) if (x.color === c.nombre) x.color = '';
        cambio(); pintarVariantes(); pintarFotos();
      }))));

    const conPrecio = $('p-otroPrecio').checked;
    $('existencias').replaceChildren(...combinaciones().map(v => {
      const d = celda(v.talla, v.color);
      const nombre = [v.color, v.talla].filter(Boolean).join(' · ') || 'Piezas';
      return el('li', {},
        el('span', {}, nombre, d.apartado ? el('small', {}, d.apartado + ' en apartado') : null),
        conPrecio ? el('input', { clase: 'num', inputMode: 'decimal', value: d.precio, placeholder: 'Precio', 'aria-label': 'Precio de ' + nombre, oninput: ev => { d.precio = ev.target.value; cambio(); } }) : null,
        el('input', { clase: 'num', inputMode: 'numeric', value: d.existencia, placeholder: '0', 'aria-label': 'Existencia de ' + nombre, onfocus: ev => ev.target.select(), oninput: ev => { d.existencia = ev.target.value; cambio(); } }));
    }));
    $('filaOtroPrecio').hidden = !ed.tallas.length && !ed.colores.length;
  }

  // Acepta varios de un jalón: "CH, M, G".
  function agregar(campo, lista, max, crear) {
    const nuevos = campo.value.split(',').map(x => x.trim().replace(/\s+/g, ' ').slice(0, max)).filter(Boolean);
    const antes = lista.length;
    for (const n of nuevos) if (!lista.some(x => igual(x.nombre || x, n))) lista.push(crear(n));
    campo.value = '';
    if (combinaciones().length > 200) { lista.length = antes; $('errorEditor').textContent = 'Un producto puede tener hasta 200 combinaciones de talla y color.'; return; }
    if (lista.length === antes) return;
    // Al poner la primera talla o color, lo que era "sin talla ni color" deja de existir.
    if (antes === 0) reacomodar();
    cambio(); pintarVariantes(); pintarFotos();
  }
  function reacomodar() {
    const vale = new Set(combinaciones().map(v => llave(v.talla, v.color)));
    for (const k of [...ed.celdas.keys()]) {
      if (vale.has(k)) continue;
      const v = ed.celdas.get(k);
      if (v.apartado > 0) continue;       // la base avisa si no se puede
      ed.celdas.delete(k);
    }
  }

  // ------------------------------------------------------------ fotos
  const srcFoto = f => f.url || urlFoto(f.ruta_mini);
  function soltarFotos() { if (ed) for (const f of ed.fotos) if (f.url) URL.revokeObjectURL(f.url); }

  // Un grupo por color y al final las generales. Sin colores, un solo grupo.
  // Mientras la base no tenga el SQL 09, el límite sigue siendo por producto.
  const porColor = () => 'fotos_tope' in tienda;
  const topeDesc = () => (porColor() ? 2000 : 1000);
  const nombreGrupo = c => c || (ed.colores.length ? 'Generales' : '');
  const delGrupo = c => ed.fotos.filter(f => f.color === c);
  // Cuántas caben todavía en un color, contando el tope de la tienda.
  function caben(color) {
    if (!porColor()) return tienda.max_fotos - ed.fotos.length;
    return Math.min(tienda.max_fotos - delGrupo(color).length, tienda.fotos_tope - enTienda());
  }
  const enTienda = () => lista.reduce((s, p) => s + (p.id === ed.id ? 0 : p.fotos.length), 0) + ed.fotos.length;

  function pintarFotos() {
    const grupos = [...ed.colores.map(c => c.nombre), ''];
    $('fotos').replaceChildren(...grupos.map(c => {
      const fs = delGrupo(c), libres = caben(c), nombre = nombreGrupo(c);
      const archivo = el('input', { type: 'file', accept: 'image/*', multiple: true, disabled: ed.preparando, 'aria-label': 'Agregar fotos' + (nombre ? ', ' + nombre : ''),
        onchange: ev => { const a = [...ev.target.files]; ev.target.value = ''; if (a.length) elegirFotos(a, c); } });
      return el('div', { clase: 'grupo-fotos' },
        nombre ? el('h3', {}, nombre, porColor() ? el('small', {}, ' ' + fs.length + ' de ' + tienda.max_fotos) : null) : null,
        fs.length ? el('ul', { clase: 'fotos' }, ...fs.map((f, i) => tarjetaFoto(f, i, fs[0]))) : null,
        libres > 0 ? el('label', { clase: 'boton subir' }, el('span', {}, ed.preparando ? 'Preparando…' : 'Agregar fotos'), archivo) : null);
    }));
    $('cuentaFotos').textContent = !porColor() ? ed.fotos.length + ' de ' + tienda.max_fotos : ed.colores.length ? '' : ed.fotos.length + ' de ' + tienda.max_fotos;
    $('ayudaFotos').textContent = (ed.colores.length ? 'Al escoger un color, tu cliente ve las fotos de ese color y luego las generales.' : 'Si tu producto viene en varios colores, agrégalos arriba para subir fotos de cada uno.')
      + (porColor() ? ' Tu tienda lleva ' + enTienda() + ' de ' + tienda.fotos_tope + ' fotos.' : '');
  }

  function tarjetaFoto(f, i, primera) {
    const antesDe = x => { ed.fotos.splice(ed.fotos.indexOf(f), 1); ed.fotos.splice(x ? ed.fotos.indexOf(x) : 0, 0, f); cambio(); pintarFotos(); };
    const principal = f === ed.fotos[0];
    return el('li', {},
      el('img', { src: srcFoto(f), alt: 'Foto ' + (i + 1) + (f.color ? ', ' + f.color : '') }),
      principal ? el('span', { clase: 'portada-foto' }, 'Principal') : null,
      ed.colores.length ? el('select', { 'aria-label': 'Color de la foto', onchange: ev => {
        const a = ev.target.value;
        $('errorFotos').textContent = '';
        if (porColor() && delGrupo(a).length >= tienda.max_fotos) { ev.target.value = f.color; $('errorFotos').textContent = nombreGrupo(a) + ' ya tiene ' + tienda.max_fotos + ' fotos.'; return; }
        f.color = a; cambio(); pintarFotos();
      } }, ...ed.colores.map(c => el('option', { value: c.nombre, selected: c.nombre === f.color }, c.nombre)), el('option', { value: '', selected: !f.color }, 'General')) : null,
      el('span', { clase: 'foto-botones' },
        i ? el('button', { type: 'button', clase: 'chico', onclick: () => antesDe(primera) }, 'Poner primero')
          : principal ? null : el('button', { type: 'button', clase: 'chico', onclick: () => antesDe(null) }, 'Hacer principal'),
        el('button', { type: 'button', clase: 'chico peligro', onclick: () => {
          ed.fotos.splice(ed.fotos.indexOf(f), 1);
          if (f.id) ed.borradas.push(f); else URL.revokeObjectURL(f.url);
          cambio(); pintarFotos();
        } }, 'Quitar')));
  }

  async function elegirFotos(archivos, color) {
    const mio = ed, aviso = $('errorFotos'), n = Math.max(0, caben(color)), problemas = [];
    aviso.textContent = '';
    if (archivos.length > n) problemas.push(n === 1 ? 'Solo cabe 1 foto más.' : 'Solo caben ' + n + ' fotos más.');
    ed.preparando = true;
    pintarFotos();
    for (const a of archivos.slice(0, n)) {
      try {
        const r = await comprimir(a);
        if (ed !== mio) return;           // se fue a otro producto mientras tanto
        // Si mientras quitó ese color, la foto queda en las generales.
        const c = ed.colores.some(x => x.nombre === color) ? color : '';
        ed.fotos.push({ color: c, grande: r.grande, mini: r.mini, url: URL.createObjectURL(r.mini) });
        cambio(); pintarFotos();
      } catch (e) { problemas.push(e.message); }
    }
    if (ed !== mio) return;
    ed.preparando = false;
    pintarFotos();
    aviso.textContent = problemas.join(' ');
  }

  async function guardarFotos() {
    if (ed.borradas.length) {
      const rutas = ed.borradas.flatMap(f => [f.ruta, f.ruta_mini]);
      await sesion.api('/rest/v1/fotos?id=in.(' + ed.borradas.map(f => f.id).join() + ')', { metodo: 'DELETE' });
      ed.borradas = [];
      await borrarArchivos(rutas);
    }
    // Primero se acomodan las que ya estaban y luego suben las nuevas, para que quepan en su color.
    for (const [i, f] of ed.fotos.entries()) {
      if (!f.id || (f.color === f.colorIni && i === f.ordenIni)) continue;
      await sesion.api('/rest/v1/fotos?id=eq.' + f.id, { metodo: 'PATCH', datos: { color: f.color, orden: i } });
      f.colorIni = f.color; f.ordenIni = i;
    }
    const nuevas = ed.fotos.filter(f => !f.id).length;
    let van = 0;
    for (const [i, f] of ed.fotos.entries()) {
      if (f.id) continue;
      $('guardar').textContent = 'Subiendo foto ' + ++van + ' de ' + nuevas + '…';
      const nom = tienda.id + '/' + ed.id + '/' + crypto.randomUUID();
      const ext = b => (b.type === 'image/webp' ? '.webp' : '.jpg');
      const ruta = nom + ext(f.grande), mini = nom + '-mini' + ext(f.mini);
      const subidas = [];
      try {
        for (const [r, b] of [[ruta, f.grande], [mini, f.mini]]) {
          await sesion.api('/storage/v1/object/fotos/' + r, { metodo: 'POST', archivo: b });
          subidas.push(r);
        }
        const [n] = await sesion.api('/rest/v1/fotos?select=id', { metodo: 'POST', prefer: 'return=representation',
          datos: { tienda_id: tienda.id, producto_id: ed.id, color: f.color, ruta, ruta_mini: mini, orden: i } });
        Object.assign(f, { id: n.id, ruta, ruta_mini: mini, colorIni: f.color, ordenIni: i });
      } catch (e) { await borrarArchivos(subidas); throw e; }
    }
  }
  // Si falla, solo queda un archivo suelto; no vale la pena detener al dueño por eso.
  async function borrarArchivos(rutas) {
    if (!rutas.length) return;
    try { await sesion.api('/storage/v1/object/fotos', { metodo: 'DELETE', datos: { prefixes: rutas } }); } catch (e) { console.warn('Fotos sin borrar', e.message); }
  }

  // ------------------------------------------------------------ guardar
  const numero = t => { t = String(t).replace(/[$,\s]/g, ''); return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : NaN; };

  async function guardar() {
    const fallo = (m, id) => { if (id) $(id).focus(); throw new ErrorApi(m); };
    const nombre = $('p-nombre').value.trim(), precio = numero($('p-precio').value);
    if (!nombre) fallo('Escribe el nombre del producto.', 'p-nombre');
    if (!(precio > 0)) fallo('Escribe un precio mayor a cero.', 'p-precio');
    const descuento = leerDesc(), fin = descuento ? $('p-descFin').value : '';
    if (conDesc && Number.isNaN(descuento)) fallo('El descuento va de 1 a 90 por ciento, sin decimales.', 'p-descuento');
    if (conDesc && fin && fin !== ed.finIni && fin < hoyTienda()) fallo('La fecha en que termina el descuento ya pasó.', 'p-descFin');
    if (!$('nuevaCat').hidden && $('p-catNueva').value.trim()) await crearCat();
    // Tallas o colores escritos sin darle Agregar: se agregan y se pide revisar las existencias.
    const antes = JSON.stringify(combinaciones());
    masTalla(); masColor();
    if ($('errorEditor').textContent) throw new ErrorApi($('errorEditor').textContent);
    if (JSON.stringify(combinaciones()) !== antes) {
      const campos = [...$('existencias').querySelectorAll('input[inputmode=numeric]')];
      (campos.find(c => !c.value) || campos[0]).focus();
      throw new ErrorApi('Agregamos las tallas o colores que dejaste escritos. Revisa cuántas piezas hay de cada uno y vuelve a guardar.');
    }
    const desc = $('p-desc').value.trim();
    if (desc.length > topeDesc()) fallo('La descripción lleva ' + desc.length.toLocaleString('es-MX') + ' letras y el máximo es ' + topeDesc().toLocaleString('es-MX') + '.', 'p-desc');
    if (ed.preparando) fallo('Espera a que terminen de prepararse las fotos.');
    if (porColor()) for (const c of ['', ...ed.colores.map(x => x.nombre)]) {
      const n = delGrupo(c).length;
      if (n > tienda.max_fotos) fallo((nombreGrupo(c) || 'Este producto') + ' tiene ' + n + ' fotos y el máximo es ' + tienda.max_fotos + '. Quita algunas' + (ed.colores.length ? ' o cámbialas de color.' : '.'));
    }
    const conPrecio = $('p-otroPrecio').checked && !$('filaOtroPrecio').hidden;
    const variantes = combinaciones().map(v => {
      const d = celda(v.talla, v.color), n = [v.color, v.talla].filter(Boolean).join(' · ') || nombre;
      const ex = String(d.existencia).trim() || '0';
      if (!/^\d{1,5}$/.test(ex)) fallo('Revisa la existencia de "' + n + '".');
      const pr = conPrecio && String(d.precio).trim() ? numero(d.precio) : null;
      if (pr !== null && !(pr > 0)) fallo('Revisa el precio de "' + n + '".');
      return { talla: v.talla, color: v.color, color_hex: v.hex, precio: pr, existencia: Number(ex), antes: d.antes };
    });
    // Sin tocar: al editar no se manda y en uno nuevo va vacío, para que la base ponga el que sigue.
    const cod = $('p-codigo').value.trim();
    const codigo = !conCodigo() ? undefined : cod !== ed.codigoIni ? cod : ed.id ? undefined : '';
    const r = await guardarEnBase({
      id: ed.id, actualizado: ed.actualizado, nombre, codigo, descripcion: desc, precio,
      ...(conDesc ? { descuento, descuento_fin: fin || null } : {}),
      categoria_id: Number($('p-cat').value) || null, visible: $('p-visible').checked, variantes });
    // Ya quedó guardado: si falla una foto, al reintentar solo sigue con lo que falta.
    ed.id = r.id; ed.actualizado = r.actualizado;
    if (r.codigo) { $('p-codigo').value = ed.codigoIni = r.codigo; tienda.siguiente = r.siguiente; }
    for (const v of variantes) Object.assign(celda(v.talla, v.color), { existencia: String(v.existencia), antes: v.existencia });
    const guia = Number($('p-guia').value) || null;
    if (guia !== ed.guiaIni) {
      try { await sesion.api('/rest/v1/productos?id=eq.' + ed.id, { metodo: 'PATCH', datos: { guia_id: guia } }); ed.guiaIni = guia; }
      catch (e) { throw new ErrorApi('El producto se guardó, pero faltó la guía de tallas: ' + e.message + ' Dale Guardar otra vez.'); }
    }
    if (conGenero && ed.genero !== ed.generoIni) {
      try { await sesion.api('/rest/v1/productos?id=eq.' + ed.id, { metodo: 'PATCH', datos: { genero: ed.genero } }); ed.generoIni = ed.genero; }
      catch (e) { throw new ErrorApi('El producto se guardó, pero faltó para quién es: ' + e.message + ' Dale Guardar otra vez.'); }
    }
    try { await guardarFotos(); }
    catch (e) { throw new ErrorApi('El producto se guardó, pero faltan fotos: ' + e.message + ' Dale Guardar otra vez.'); }
    sucio = false;
    location.hash = '#productos';
  }

  // La base no deja quitar algo con piezas apartadas: aquí se explica qué hacer.
  async function guardarEnBase(p) {
    try { return await sesion.rpc('guardar_producto', { p }); }
    catch (e) {
      const m = e instanceof ErrorApi && e.message.match(/^No puedes quitar "(.*)": tiene (\d+) apartadas/);
      if (!m) throw e;
      const n = Number(m[2]), suelta = m[1] === p.nombre;
      $('verApartados').hidden = false;
      throw new ErrorApi('Hay ' + n + (n === 1 ? ' pieza apartada ' : ' piezas apartadas ') + (suelta ? 'sin talla ni color' : 'de "' + m[1] + '"') +
        '. Confirma o cancela ' + (n === 1 ? 'ese pedido' : 'esos pedidos') + ' y vuelve a guardar.');
    }
  }
  const masTalla = () => agregar($('p-talla'), ed.tallas, 20, n => n);
  const masColor = () => agregar($('p-color'), ed.colores, 30, n => ({ nombre: n, hex: hexDe(n) }));

  async function crearCat() {
    const id = await guardarCat($('p-catNueva').value);
    $('p-catNueva').value = '';
    $('nuevaCat').hidden = true;
    pintarSelectCat(id);
    cambio();
  }

  const cambio = () => { sucio = true; $('verApartados').hidden = true; $('errorEditor').textContent = ''; };

  // ------------------------------------------------------------ eventos
  function eventos() {
    $('buscar').addEventListener('input', ev => { buscando = ev.target.value; pintarLista(); });
    $('filtroCat').addEventListener('change', pintarLista);
    $('filtroGenero').addEventListener('change', pintarLista);
    $('verMarcar').addEventListener('click', () => marcar(true));
    $('irSinMarcar').addEventListener('click', () => marcar(true, 'sin'));
    $('listoMarcar').addEventListener('click', () => marcar(false, ''));
    $('opcionesMarcar').replaceChildren(...[...GENEROS, ['', 'Quitar marca']].map(([g, n]) => {
      const b = el('button', { type: 'button', clase: 'chico', onclick: () => conBoton(b, $('errorMarcar'), () => aplicarGenero(g)).finally(() => { if (!$('errorMarcar').textContent) pintarLista(); }) }, n);
      return b;
    }));
    $('p-genero').replaceChildren(...GENEROS.map(([g, n]) => el('button', { type: 'button', clase: 'tab', value: g, onclick: () => { ed.genero = ed.genero === g ? '' : g; cambio(); pintarGenero(); } }, n)));
    $('fCat').addEventListener('submit', ev => { ev.preventDefault(); conBoton($('btnCat'), $('errorCat'), async () => { await guardarCat($('c-nombre').value); $('c-nombre').value = ''; pintarCats(); }); });

    $('fProducto').addEventListener('submit', ev => { ev.preventDefault(); conBoton($('guardar'), $('errorEditor'), async () => {
      $('guardar').textContent = 'Guardando…';
      $('verApartados').hidden = true;
      try { await guardar(); } finally { $('guardar').textContent = 'Guardar producto'; }
    }); });
    for (const id of ['p-nombre', 'p-codigo', 'p-desc', 'p-precio', 'p-descuento', 'p-descFin', 'p-cat', 'p-guia', 'p-visible']) $(id).addEventListener('input', cambio);
    $('p-desc').addEventListener('input', contarDesc);
    for (const id of ['p-precio', 'p-descuento', 'p-descFin']) $(id).addEventListener('input', pintarDesc);
    $('p-otroPrecio').addEventListener('change', () => { cambio(); pintarVariantes(); pintarDesc(); });
    const conEnter = (id, f) => $(id).addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); f(); } });
    $('masTalla').addEventListener('click', masTalla); conEnter('p-talla', masTalla);
    $('masColor').addEventListener('click', masColor); conEnter('p-color', masColor);
    $('verNuevaCat').addEventListener('click', () => { $('nuevaCat').hidden = false; $('p-catNueva').focus(); });
    const cat = () => conBoton($('masCat'), $('errorEditor'), crearCat);
    $('masCat').addEventListener('click', cat); conEnter('p-catNueva', cat);
    $('p-borrar').addEventListener('click', () => {
      if (!confirm('¿Borrar este producto y sus fotos? No se puede deshacer.')) return;
      conBoton($('p-borrar'), $('errorEditor'), async () => {
        await borrarArchivos(await sesion.rpc('borrar_producto', { p_id: ed.id }));
        sucio = false;
        location.hash = '#productos';
      });
    });
    window.addEventListener('beforeunload', ev => { if (sucio) ev.preventDefault(); });
  }

  let listo = false;
  window.TLA.productos = {
    iniciar(s, t) { sesion = s; tienda = t; if (!listo) { eventos(); listo = true; } },
    // Antes de salir del editor con cambios sin guardar.
    puedeSalir() { if (sucio && !confirm('Tienes cambios sin guardar. ¿Salir sin guardar?')) return false; sucio = false; return true; },
    async verLista() { marcando = false; await cargar(); pintarLista(); },
    async verCategorias() { await cargar(); pintarCats(); },
    async verEditor(id) { await cargar(); return abrirEditor(id); }
  };
})();
