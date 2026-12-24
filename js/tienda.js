// Página pública de una tienda: catálogo, producto, carrito y apartado. No pide cuenta.
(function () {
  const { $, el, mostrar, conBoton, ErrorApi, publico, ligaWa, SUPABASE_URL } = window.TLA;
  const slug = decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '').toLowerCase();
  const urlFoto = r => SUPABASE_URL + '/storage/v1/object/public/fotos/' + r;
  const pesos = n => Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: Number(n) % 1 ? 2 : 0 });
  const piezas = n => n + (n === 1 ? ' pieza' : ' piezas');
  const limpio = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const MAX = 20;

  // Si el navegador no deja guardar (modo privado), la página sigue funcionando sin recordar.
  const leer = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin espacio o bloqueado */ } };
  const K = { carrito: 'tla_carrito_' + slug, pedidos: 'tla_pedidos_' + slug, yo: 'tla_cliente' };

  let t = null, carrito = [], prod = null, sel = {}, cat = '', intento = null, desplazado = 0, avisos = [];

  // ------------------------------------------------------------ carga
  async function cargar() {
    t = await publico('tienda_publica', { p_slug: slug });
    if (!t) { mostrar('noexiste'); return false; }
    document.title = t.nombre;
    $('marca').textContent = t.nombre;
    color(t.color);
    $('barraTienda').hidden = false;
    if (t.logo) { $('logo').src = urlFoto(t.logo); $('logo').hidden = false; }
    $('irCarrito').hidden = t.estado !== 'abierta';
    if (t.estado !== 'abierta') {
      $('avisoTitulo').textContent = t.estado === 'suspendida' ? 'Por ahora no recibimos pedidos' : 'Próximamente';
      $('avisoTexto').textContent = t.estado === 'suspendida' ? 'Esta tienda está en pausa. Vuelve a visitarla más adelante.' : 'Esta tienda abre pronto.';
      mostrar('aviso');
      return false;
    }
    carrito = leer(K.carrito, []).filter(x => x && Number.isInteger(x.id) && x.n > 0);
    avisos = ajustar();
    return true;
  }

  // Letra blanca u oscura según qué tan claro sea el color de la tienda.
  function color(hex) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const luz = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const s = document.documentElement.style;
    s.setProperty('--marca', hex);
    s.setProperty('--sobre', luz > 0.3 ? '#1f1720' : '#fff');
    s.setProperty('--acento', luz > 0.18 ? 'var(--tinta)' : hex);     // color de letra sobre blanco
    document.querySelector('meta[name=theme-color]').content = hex;
  }

  const buscarVar = id => { for (const p of t.productos) for (const v of p.variantes) if (v.id === id) return { p, v }; return null; };
  const nombreVar = v => [v.color, v.talla].filter(Boolean).join(', ');
  const fotosDe = (p, c) => (c && p.fotos.some(f => f.color === c) ? [...p.fotos.filter(f => f.color === c), ...p.fotos.filter(f => !f.color)] : p.fotos);
  const total = () => carrito.reduce((s, x) => s + Math.round(buscarVar(x.id).v.precio * 100) * x.n, 0) / 100;
  const cuantas = () => carrito.reduce((s, x) => s + x.n, 0);

  // Quita del carrito lo que ya no hay. Regresa los avisos para el cliente.
  function ajustar() {
    const quitados = [];
    carrito = carrito.filter(x => {
      const r = buscarVar(x.id);
      if (!r) { quitados.push('Un producto de tu carrito ya no está disponible y lo quitamos.'); return false; }
      const nombre = [r.p.nombre, nombreVar(r.v)].filter(Boolean).join(', ');
      if (r.v.hay <= 0) { quitados.push('Se agotó: ' + nombre + '.'); return false; }
      if (x.n > r.v.hay) { x.n = r.v.hay; quitados.push('Solo quedan ' + r.v.hay + ' de: ' + nombre + '.'); }
      return true;
    });
    guardarCarrito();
    return quitados;
  }
  function guardarCarrito() {
    guardar(K.carrito, carrito);
    const n = cuantas();
    $('nCarrito').textContent = n;
    $('nCarrito').hidden = !n;
    $('irCarrito').setAttribute('aria-label', 'Carrito, ' + piezas(n));
  }

  // ------------------------------------------------------------ catálogo
  function pintarFiltros() {
    const boton = (id, nombre) => el('button', { type: 'button', clase: 'chip', 'aria-pressed': String(cat === id), onclick: () => { cat = id; pintarFiltros(); pintarCatalogo(); } }, nombre);
    $('cats').replaceChildren(...(t.categorias.length ? [boton('', 'Todo'), ...t.categorias.map(c => boton(c.id, c.nombre))] : []));
    const opciones = campo => [...new Set(t.productos.flatMap(p => p.variantes.filter(v => v.hay > 0).map(v => v[campo])).filter(Boolean))];
    const llenar = (id, titulo, valores) => {
      const antes = $(id).value;
      $(id).replaceChildren(el('option', { value: '' }, titulo), ...valores.map(v => el('option', { value: v }, v)));
      $(id).value = valores.includes(antes) ? antes : '';
      $(id).hidden = valores.length < 2;
    };
    llenar('fTalla', 'Todas las tallas', opciones('talla').sort((a, b) => ordenTalla(a) - ordenTalla(b) || a.localeCompare(b, 'es', { numeric: true })));
    llenar('fColor', 'Todos los colores', opciones('color').sort((a, b) => a.localeCompare(b, 'es')));
  }
  const TALLAS = ['xxch', 'xch', 'xs', 'ch', 's', 'm', 'g', 'l', 'xg', 'xl', 'xxg', 'xxl', '2xl', '3xl'];
  const ordenTalla = x => { const i = TALLAS.indexOf(x.toLowerCase()); return i < 0 ? 99 : i; };

  function pintarCatalogo() {
    const q = limpio($('q').value.trim()), ta = $('fTalla').value, co = $('fColor').value;
    const ver = t.productos.filter(p => (!cat || p.categoria_id === cat)
      && (!q || limpio(p.nombre + ' ' + p.descripcion).includes(q))
      && ((!ta && !co) || p.variantes.some(v => v.hay > 0 && (!ta || v.talla === ta) && (!co || v.color === co))));
    $('rejilla').replaceChildren(...ver.map(p => {
      const hay = p.variantes.some(v => v.hay > 0);
      const f = fotosDe(p, co)[0];
      const precios = p.variantes.map(v => v.precio), min = Math.min(...precios);
      return el('li', {}, el('a', { href: '#p/' + p.id, clase: hay ? '' : 'sin' },
        el('span', { clase: 'marco' }, f ? el('img', { src: urlFoto(f.mini), alt: '', loading: 'lazy' }) : el('span', { clase: 'inicial', 'aria-hidden': 'true' }, p.nombre[0]),
          hay ? null : el('span', { clase: 'sello' }, 'Agotado')),
        el('span', { clase: 'nom' }, p.nombre),
        el('b', {}, (Math.max(...precios) > min ? 'Desde ' : '') + pesos(min))));
    }));
    $('nada').hidden = ver.length > 0;
    $('nada').textContent = t.productos.length ? 'No encontramos nada con esos filtros.' : 'Todavía no hay productos en esta tienda.';
    $('filtrosTienda').hidden = !t.productos.length;
    const ult = leer(K.pedidos, [])[0];
    $('ultimo').hidden = !ult;
    if (ult) { $('ultimo').href = '#pedido/' + ult.token; $('ultimo').textContent = 'Ver mi apartado #' + ult.numero; }
  }

  // ------------------------------------------------------------ producto
  function abrirProducto(id) {
    prod = t.productos.find(p => p.id === id);
    if (!prod) return false;
    const colores = [...new Set(prod.variantes.map(v => v.color))], tallas = [...new Set(prod.variantes.map(v => v.talla))];
    const conHay = prod.variantes.filter(v => v.hay > 0);
    // Color escogido de entrada; la talla la elige el cliente, salvo que solo haya una.
    const co = $('fColor').value;
    sel = {
      color: conHay.some(v => v.color === co) ? co : (conHay[0] || prod.variantes[0]).color,
      talla: tallas.length === 1 ? tallas[0] : null
    };
    $('pNombre').textContent = prod.nombre;
    $('pDesc').textContent = prod.descripcion;
    $('pAviso').textContent = '';
    pintarOpciones(colores, tallas);
    pintarGaleria();
    return true;
  }

  function pintarOpciones(colores, tallas) {
    const boton = (campo, valor, activo, agotado, dentro) => el('button', {
      type: 'button', clase: 'opcion' + (agotado ? ' agotada' : ''), 'aria-pressed': String(activo), disabled: agotado,
      onclick: () => {
        sel[campo] = valor;
        if (campo === 'color') {
          if (sel.talla !== null && !prod.variantes.some(v => v.color === valor && v.talla === sel.talla && v.hay > 0)) sel.talla = tallas.length === 1 ? tallas[0] : null;
          pintarGaleria();
        }
        $('pAviso').textContent = '';
        pintarOpciones(colores, tallas);
        $(campo === 'color' ? 'oColores' : 'oTallas').querySelector('[aria-pressed=true]').focus();
      }
    }, ...dentro, agotado ? el('span', { clase: 'oculto-visual' }, ' (agotado)') : null);

    $('gColores').hidden = !colores.some(Boolean);
    $('elColor').textContent = sel.color;
    $('oColores').replaceChildren(...colores.filter(Boolean).map(c => {
      const v = prod.variantes.find(x => x.color === c), punto = el('span', { clase: 'punto' });
      punto.style.background = v.hex || '#bdbdbd';
      return boton('color', c, c === sel.color, !prod.variantes.some(x => x.color === c && x.hay > 0), [punto, c]);
    }));
    $('gTallas').hidden = !tallas.some(Boolean);
    $('oTallas').replaceChildren(...tallas.filter(Boolean).map(x => {
      const v = prod.variantes.find(y => y.color === sel.color && y.talla === x);
      return boton('talla', x, x === sel.talla, !v || v.hay <= 0, [x]);
    }));

    const v = elegida(), hay = prod.variantes.some(x => x.hay > 0);
    const precios = prod.variantes.map(x => x.precio), min = Math.min(...precios);
    $('pPrecio').textContent = v ? pesos(v.precio) : (Math.max(...precios) > min ? 'Desde ' : '') + pesos(min);
    $('pQuedan').textContent = v && v.hay > 0 && v.hay <= 3 ? (v.hay === 1 ? 'Queda 1' : 'Quedan ' + v.hay) : '';
    $('agregar').disabled = !hay;
    $('agregar').textContent = hay ? 'Agregar al carrito' : 'Agotado';
  }
  const elegida = () => prod.variantes.find(v => v.color === sel.color && v.talla === sel.talla);

  function pintarGaleria() {
    const fs = fotosDe(prod, sel.color);
    $('galeria').replaceChildren(...(fs.length ? fs.map((f, i) => el('img', { src: urlFoto(f.ruta), alt: prod.nombre + (sel.color ? ', ' + sel.color : '') + ', foto ' + (i + 1), loading: i ? 'lazy' : 'eager' }))
      : [el('span', { clase: 'inicial', 'aria-hidden': 'true' }, prod.nombre[0])]));
    $('galeria').scrollLeft = 0;
    $('galeria').tabIndex = fs.length > 1 ? 0 : -1;
    $('masFotos').hidden = fs.length < 2;
    $('masFotos').textContent = fs.length + ' fotos, desliza para verlas';
  }

  function agregar() {
    const v = elegida();
    if (!v) { $('pAviso').textContent = 'Escoge una talla.'; $('gTallas').scrollIntoView({ block: 'center' }); return; }
    const x = carrito.find(c => c.id === v.id), ya = x ? x.n : 0;
    if (ya >= v.hay) { $('pAviso').textContent = 'Ya tienes en el carrito todo lo que hay disponible.'; return; }
    if (cuantas() >= MAX) { $('pAviso').textContent = 'Puedes apartar hasta ' + MAX + ' piezas por pedido.'; return; }
    if (x) x.n++; else carrito.push({ id: v.id, n: 1 });
    guardarCarrito();
    location.hash = '#carrito';
  }

  // ------------------------------------------------------------ carrito
  function pintarCarrito() {
    $('avisosCarrito').textContent = avisos.join(' ');
    $('conCarrito').hidden = !carrito.length;
    $('sinCarrito').hidden = carrito.length > 0;
    $('lineas').replaceChildren(...carrito.map(x => {
      const { p, v } = buscarVar(x.id), f = fotosDe(p, v.color)[0], nombre = [p.nombre, nombreVar(v)].filter(Boolean).join(', ');
      const mover = d => { avisos = []; x.n += d; if (x.n <= 0) carrito = carrito.filter(y => y !== x); guardarCarrito(); pintarCarrito(); };
      return el('li', {},
        f ? el('img', { src: urlFoto(f.mini), alt: '' }) : el('span', { clase: 'inicial', 'aria-hidden': 'true' }, p.nombre[0]),
        el('div', { clase: 'linea-datos' }, el('b', {}, p.nombre), el('span', { clase: 'suave' }, nombreVar(v)), el('span', {}, pesos(v.precio * x.n))),
        el('div', { clase: 'cantidad' },
          el('button', { type: 'button', 'aria-label': (x.n === 1 ? 'Quitar ' : 'Una menos de ') + nombre, onclick: () => mover(-1) }, '−'),
          el('span', { 'aria-label': piezas(x.n) }, x.n),
          el('button', { type: 'button', 'aria-label': 'Una más de ' + nombre, disabled: x.n >= v.hay || cuantas() >= MAX, onclick: () => mover(1) }, '+')));
    }));
    $('cTotal').textContent = pesos(total());
    $('apartar').textContent = 'Apartar ' + piezas(cuantas());
    $('plazo').textContent = 'Al apartar te decimos hasta qué día y hora tienes para confirmar y pagar por WhatsApp.';
  }

  async function apartar() {
    const tel = $('cTel').value.replace(/\D/g, '').replace(/^52(?=\d{10}$)/, ''), nombre = $('cNombre').value.trim();
    const fallo = (m, id) => { $(id).focus(); throw new ErrorApi(m); };
    if (nombre.length < 2) fallo('Escribe tu nombre.', 'cNombre');
    if (tel.length !== 10) fallo('El WhatsApp debe tener 10 dígitos.', 'cTel');
    if ($('cEnvio').checked && !$('cDom').value.trim()) fallo('Escribe el domicilio para el envío.', 'cDom');
    const datos = {
      slug, cliente: nombre, telefono: tel, domicilio: $('cEnvio').checked ? $('cDom').value.trim() : '', nota: $('cNota').value.trim(),
      total: total(), items: carrito.map(x => ({ id: x.id, cantidad: x.n }))
    };
    // Si se corta la red y vuelve a tocar el botón, va el mismo intento y la base no lo duplica.
    const firma = JSON.stringify(datos);
    if (!intento || intento.firma !== firma) intento = { firma, id: crypto.randomUUID() };
    let r;
    try { r = await publico('crear_pedido', { p: { ...datos, intento: intento.id } }); }
    catch (e) {
      // Algo cambió en la tienda: se actualiza el carrito para que vea lo que sí hay.
      if (e.codigo === 'P0001') { try { if (await cargar()) pintarCarrito(); } catch (e2) { /* se queda el aviso original */ } }
      throw e;
    }
    guardar(K.yo, { nombre, tel });
    guardar(K.pedidos, [{ token: r.token, numero: r.numero, domicilio: datos.domicilio, nota: datos.nota }, ...leer(K.pedidos, [])].slice(0, 10));
    carrito = []; intento = null; avisos = [];
    guardarCarrito();
    history.replaceState(null, '', '#pedido/' + r.token);
    actual = location.hash;
    pintarPedido(r);
    mostrar('pedido');
    window.scrollTo(0, 0);
    cargar().catch(() => {});      // refresca existencias para cuando regrese al catálogo
  }

  // ------------------------------------------------------------ pedido
  function cuando(iso, zona) {
    const f = new Date(iso);
    const dia = f.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: zona }).replace(',', '');
    return dia + ' a las ' + f.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: zona });
  }

  function pintarPedido(r) {
    const mio = leer(K.pedidos, []).find(x => x.token === r.token) || {}, yo = leer(K.yo, {});
    const limite = cuando(r.vence, r.zona);
    const TX = {
      por_confirmar: ['Quedó apartado', 'Tienes hasta el ' + limite + ' para confirmar y pagar por WhatsApp. Si no, se cancela y la mercancía se libera.'],
      confirmado: ['Tu apartado está confirmado', r.pagado ? 'La tienda ya registró tu pago.' : 'La tienda ya lo confirmó. Pagas al recibirlo.'],
      entregado: ['Pedido entregado', 'Gracias por tu compra.'],
      cancelado: ['Este apartado se canceló', 'Si tienes dudas, escríbele a la tienda.'],
      vencido: ['Este apartado venció', 'Se terminó el plazo y la mercancía se liberó. Escríbele a la tienda o vuelve a apartar.']
    }[r.estado];
    $('eTitulo').textContent = TX[0];
    $('eTexto').textContent = TX[1];
    $('eNumero').textContent = '#' + r.numero;
    $('eItems').replaceChildren(...r.items.map(i => el('li', {}, el('span', {}, i.cantidad + ' × ' + i.nombre, el('small', {}, nombreVar(i))), el('b', {}, pesos(i.precio * i.cantidad)))));
    $('eTotal').textContent = pesos(r.total);
    $('ePlazo').hidden = r.estado !== 'por_confirmar';
    $('eLimite').textContent = limite;
    const renglones = ['Hola' + (yo.nombre ? ', soy ' + yo.nombre : '') + '. ' + (r.estado === 'por_confirmar' ? 'Aparté' : 'Te escribo por') + ' el pedido #' + r.numero + ' en ' + r.tienda + ':',
      ...r.items.map(i => '• ' + i.cantidad + ' × ' + i.nombre + (nombreVar(i) ? ' (' + nombreVar(i) + ')' : '') + ': ' + pesos(i.precio * i.cantidad)),
      'Total: ' + pesos(r.total)];
    if (mio.domicilio) renglones.push('Envío por acordar a: ' + mio.domicilio);
    if (mio.nota) renglones.push('Nota: ' + mio.nota);
    if (yo.tel) renglones.push('Mi WhatsApp: ' + yo.tel);
    if (r.estado === 'por_confirmar') renglones.push('Tengo hasta el ' + limite + ' para confirmarlo.');
    const mensaje = renglones.join('\n');
    $('enviarWa').href = ligaWa(r.whatsapp, mensaje);
    $('enviarWa').textContent = r.estado === 'por_confirmar' ? 'Enviar pedido por WhatsApp' : 'Escribir a la tienda';
    $('copiar').onclick = async () => {
      try { await navigator.clipboard.writeText(mensaje); $('copiado').textContent = 'Mensaje copiado. Pégalo en el chat con el ' + r.whatsapp + '.'; }
      catch (e) { $('copiado').textContent = 'No se pudo copiar. Escríbele a la tienda al ' + r.whatsapp + '.'; }
    };
    $('copiado').textContent = '';
  }

  // ------------------------------------------------------------ rutas
  let actual = null, turno = 0;
  async function ruta() {
    const h = location.hash || '#';
    if (h === actual) return;
    if (actual === '#') desplazado = window.scrollY;
    actual = h;
    const mio = ++turno;
    const [, que, id] = h.match(/^#(p|carrito|pedido)?(?:\/([\w-]+))?$/) || [];
    let vista = 'catalogo';
    if (que === 'p' && abrirProducto(Number(id))) vista = 'producto';
    if (que === 'carrito') {
      vista = 'carrito'; pintarCarrito();
      const yo = leer(K.yo, {});
      if (!$('cNombre').value) $('cNombre').value = yo.nombre || '';
      if (!$('cTel').value) $('cTel').value = yo.tel || '';
      $('errorPedido').textContent = '';
    }
    if (que === 'pedido' && id) {
      mostrar('cargando');
      try {
        const r = await publico('ver_pedido', { p_token: id });
        if (mio !== turno) return;
        if (r && r.slug === slug) { pintarPedido(r); vista = 'pedido'; }
      } catch (e) { if (mio === turno) falla(e); return; }
    }
    if (vista === 'catalogo') pintarCatalogo();
    mostrar(vista);
    window.scrollTo(0, vista === 'catalogo' ? desplazado : 0);
  }

  function falla(e) {
    actual = null;
    $('errorCarga').textContent = e instanceof ErrorApi ? e.message : 'Algo falló. Vuelve a intentar.';
    if (!(e instanceof ErrorApi)) console.error(e);
    mostrar('fallo');
  }
  async function abrir() {
    mostrar('cargando');
    try { if (await cargar()) { pintarFiltros(); await ruta(); } } catch (e) { falla(e); }
  }

  for (const id of ['q', 'fTalla', 'fColor']) $(id).addEventListener('input', pintarCatalogo);
  $('agregar').addEventListener('click', agregar);
  $('cEnvio').addEventListener('change', () => { $('filaDom').hidden = !$('cEnvio').checked; if ($('cEnvio').checked) $('cDom').focus(); });
  $('fPedido').addEventListener('submit', ev => { ev.preventDefault(); conBoton($('apartar'), $('errorPedido'), apartar); });
  $('reintentar').addEventListener('click', abrir);
  window.addEventListener('hashchange', () => { if (t && t.estado === 'abierta') ruta(); });
  abrir();
})();
