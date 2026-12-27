// Página pública de una tienda: catálogo, producto, carrito y apartado. No pide cuenta.
(function () {
  const { $, el, conBoton, ErrorApi, publico, ligaWa, tema, medidas, zoom, DIAS, hora, resumenHorario, SUPABASE_URL } = window.TLA;
  // Sirve igual en /tienda (404.html) y en /tienda/ (su página propia).
  const camino = location.pathname.replace(/\/(index\.html)?$/, ''), raiz = camino.slice(0, camino.lastIndexOf('/') + 1);
  let slug = decodeURIComponent(camino.slice(raiz.length)).toLowerCase();
  const urlFoto = r => SUPABASE_URL + '/storage/v1/object/public/fotos/' + r;
  const pesos = n => Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: Number(n) % 1 ? 2 : 0 });
  const piezas = n => n + (n === 1 ? ' pieza' : ' piezas');
  const limpio = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const MAX = 20;
  const mostrar = id => { window.TLA.mostrar(id); document.body.dataset.pantalla = id; };

  // Si el navegador no deja guardar (modo privado), la página sigue funcionando sin recordar.
  const leer = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin espacio o bloqueado */ } };
  const llaves = s => ({ carrito: 'tla_carrito_' + s, pedidos: 'tla_pedidos_' + s, yo: 'tla_cliente' });
  let K = llaves(slug);

  // La tienda puede cambiar de dirección: se pone la actual y se pasa lo que el cliente guardó con las anteriores.
  function mudar() {
    if (t.slug && t.slug !== slug) {
      slug = t.slug; K = llaves(slug);
      history.replaceState(history.state, '', raiz + slug + location.search + location.hash);
    }
    for (const s of t.anteriores || []) {
      const v = llaves(s), suyos = leer(v.pedidos, []);
      if (!leer(K.carrito, []).length && leer(v.carrito, []).length) guardar(K.carrito, leer(v.carrito, []));
      if (suyos.length) { const ya = leer(K.pedidos, []); guardar(K.pedidos, [...ya, ...suyos.filter(x => !ya.some(y => y.token === x.token))].slice(0, 10)); }
      try { localStorage.removeItem(v.carrito); localStorage.removeItem(v.pedidos); } catch (e) { /* bloqueado */ }
    }
  }

  let t = null, carrito = [], prod = null, sel = {}, cat = '', intento = null, desplazado = 0, avisos = [], foto = 0, destino = null;

  // ------------------------------------------------------------ para quién es
  // Va en la liga (#mujer), para que la tienda pueda compartir esa sección.
  const GENEROS = { mujer: 'Mujer', hombre: 'Hombre', unisex: 'Unisex', nina: 'Niña', nino: 'Niño', ofertas: 'Ofertas' };
  const PALABRAS = { mujer: 'mujer', mujeres: 'mujer', dama: 'mujer', damas: 'mujer', hombre: 'hombre', hombres: 'hombre', caballero: 'hombre', caballeros: 'hombre', unisex: 'unisex', nina: 'nina', ninas: 'nina', nino: 'nino', ninos: 'nino' };
  let para = '', enCat = false;
  const casa = () => '#' + para;
  // Unisex sale también en Mujer y en Hombre. Lo que no está marcado solo sale en Todo.
  // Ofertas usa la misma fila de botones y su propia liga (#ofertas).
  const rebaja = v => v.antes > v.precio, enOferta = p => p.variantes.some(v => rebaja(v) && v.hay > 0);
  const cumple = (p, g) => g === 'ofertas' ? enOferta(p) : !g || p.genero === g || (p.genero === 'unisex' && (g === 'mujer' || g === 'hombre'));
  const generosHay = () => { const r = Object.keys(GENEROS).filter(g => g !== 'ofertas' && t.productos.some(p => cumple(p, g))); return [...(t.productos.some(enOferta) ? ['ofertas'] : []), ...(r.length > 1 ? r : [])]; };
  // "playera de hombre" = playera + Hombre. Solo si la búsqueda trae una de esas palabras.
  function leerBusqueda(q) {
    const ps = q.split(/\s+/).filter(Boolean), gs = [...new Set(ps.map(x => PALABRAS[x]).filter(Boolean))];
    if (gs.length !== 1 || !t.productos.some(p => p.genero)) return { g: '', resto: q };
    const resto = ps.filter((x, i) => !PALABRAS[x] && !(['de', 'para'].includes(x) && PALABRAS[ps[i + 1]])).join(' ');
    return { g: gs[0], resto };
  }

  // ------------------------------------------------------------ carga
  async function cargar() {
    t = await publico('tienda_publica', { p_slug: slug });
    if (!t) { mostrar('noexiste'); return false; }
    mudar();
    document.title = t.nombre;
    $('marca').textContent = t.nombre;
    tema(t.color);
    $('barraTienda').hidden = false;
    if (t.logo) { $('logo').src = urlFoto(t.logo); $('logo').hidden = false; }
    const abierta = t.estado === 'abierta', dias = t.dias === 1 ? '1 día' : t.dias + ' días';
    for (const id of ['irCarrito', 'lupa', 'menu', 'anuncio', 'waTienda']) $(id).hidden = !abierta;
    $('pieNombre').textContent = t.nombre;
    $('pieTexto').textContent = abierta ? 'Pedidos y dudas por WhatsApp' + (t.domicilio ? ' · ' + t.domicilio : '') : '';
    if (abierta) {
      $('anuncioTexto').textContent = 'Aparta en línea y paga por WhatsApp. Tienes ' + dias + ' para confirmar.';
      $('pPlazo').textContent = 'Te lo guardamos ' + dias + '.';
      $('waTienda').href = ligaWa(t.whatsapp, 'Hola, vi tu tienda en línea y tengo una duda.');
      $('vende').hidden = !t.domicilio;
      $('vende').textContent = t.domicilio ? 'Vende ' + t.nombre + '. Domicilio: ' + t.domicilio + '. WhatsApp: ' + t.whatsapp + '.' : '';
      $('avisoPriv').hidden = !window.TLA.TERMINOS;
      pintarHorario();
    }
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

  // ------------------------------------------------------------ horario
  const enMin = h => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  const alas = h => (Number(h.slice(0, 2)) % 12 === 1 ? 'a la ' : 'a las ') + hora(h);

  // Se calcula con la hora de la tienda, no con la del celular del cliente. dia: 0 = lunes.
  function estadoHorario(h, zona, momento) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zona, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(momento).map(x => [x.type, x.value]));
    const dia = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday), min = Number(p.hour) * 60 + Number(p.minute);
    const de = d => h[(d + 7) % 7 + 1], ayer = de(dia - 1), hoy = de(dia), noche = v => enMin(v[1]) <= enMin(v[0]);   // cierra pasada la medianoche
    if (ayer && noche(ayer) && min < enMin(ayer[1])) return { abierto: true, texto: 'Abierto ahora, cierra ' + alas(ayer[1]) };
    if (hoy && min >= enMin(hoy[0]) && (noche(hoy) || min < enMin(hoy[1]))) return { abierto: true, texto: 'Abierto ahora, cierra ' + alas(hoy[1]) };
    if (hoy && min < enMin(hoy[0])) return { abierto: false, texto: 'Cerrado ahora, abre hoy ' + alas(hoy[0]) };
    for (let i = 1; i <= 7; i++) if (de(dia + i)) return { abierto: false, texto: 'Cerrado ahora, abre ' + (i === 1 ? 'mañana' : 'el ' + DIAS[(dia + i) % 7]) + ' ' + alas(de(dia + i)[0]) };
    return null;
  }
  function pintarHorario() {
    const h = t.horario || {};
    $('horario').hidden = !Object.keys(h).length;
    $('horas').replaceChildren(...resumenHorario(h).map(([dias, horas]) => el('li', {}, el('span', {}, dias), ' ', el('span', {}, horas))));
    pintarEstado();
  }
  function pintarEstado() {
    const e = t && t.horario ? estadoHorario(t.horario, t.zona, new Date()) : null;
    $('abiertoAhora').hidden = !(e && e.abierto);
    $('estadoHoras').textContent = e ? e.texto : '';
  }

  const buscarVar = id => { for (const p of t.productos) for (const v of p.variantes) if (v.id === id) return { p, v }; return null; };
  const nombreVar = v => [v.color, v.talla].filter(Boolean).join(', ');
  // Las del color escogido y luego las generales. Si no hay ni unas ni otras, todas.
  const fotosDe = (p, c) => { const fs = c ? [...p.fotos.filter(f => f.color === c), ...p.fotos.filter(f => !f.color)] : p.fotos; return fs.length ? fs : p.fotos; };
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
    $('barraCarrito').hidden = !n;      // solo se ve en el catálogo (css)
    $('bcTexto').textContent = n ? piezas(n) + ' · ' + pesos(total()) : '';
  }

  // ------------------------------------------------------------ catálogo
  function pintarFiltros() {
    const boton = (id, nombre, clase) => el('button', { type: 'button', clase, 'aria-pressed': String(cat === id), onclick: () => elegirCat(id) }, nombre);
    const suyos = t.productos.filter(p => cumple(p, para)), conAlgo = t.categorias.filter(c => suyos.some(p => p.categoria_id === c.id));
    const todas = clase => (conAlgo.length ? [boton('', 'Todo', clase), ...conAlgo.map(c => boton(c.id, c.nombre, clase))] : []);
    $('cats').replaceChildren(...todas('chip'));
    $('menu').replaceChildren(...todas('liga'));
    $('circulos').replaceChildren(...t.categorias.map(c => {
      const p = t.productos.find(x => x.categoria_id === c.id && x.fotos.length);
      return el('button', { type: 'button', onclick: () => elegirCat(c.id) },
        p ? el('img', { src: urlFoto(p.fotos[0].mini), alt: '', loading: 'lazy' }) : el('span', { clase: 'inicial', 'aria-hidden': 'true' }, c.nombre[0]), el('span', {}, c.nombre));
    }));
    const opciones = campo => [...new Set(suyos.flatMap(p => p.variantes.filter(v => v.hay > 0).map(v => v[campo])).filter(Boolean))];
    const llenar = (id, titulo, valores) => {
      const antes = $(id).value;
      $(id).replaceChildren(el('option', { value: '' }, titulo), ...valores.map(v => el('option', { value: v }, v)));
      $(id).value = valores.includes(antes) ? antes : '';
      $(id).hidden = valores.length < 2;
    };
    llenar('fTalla', 'Todas las tallas', opciones('talla').sort((a, b) => ordenTalla(a) - ordenTalla(b) || a.localeCompare(b, 'es', { numeric: true })));
    llenar('fColor', 'Todos los colores', opciones('color').sort((a, b) => a.localeCompare(b, 'es')));
  }
  function pintarGeneros() {
    const hay = generosHay();
    $('generos').replaceChildren(...(hay.length ? ['', ...hay] : []).map(g => el('button', { type: 'button', clase: 'chip' + (g === 'ofertas' ? ' ofertas' : ''), value: g, onclick: () => elegirPara(g) }, GENEROS[g] || 'Todo')));
  }
  function elegirPara(g) {
    // Si lo escribió en el buscador, manda el botón que acaba de tocar.
    const q = $('q').value, b = leerBusqueda(limpio(q.trim()));
    if (b.g) $('q').value = b.resto;
    cambiarPara(g);
    irCatalogo();
  }
  function cambiarPara(g) {
    para = g;
    if (cat && !t.productos.some(p => p.categoria_id === cat && cumple(p, para))) cat = '';
    pintarFiltros();
    for (const a of volver) a.href = casa();
  }
  const volver = [...document.querySelectorAll('a[href="#"]:not(#inicio)')];

  const TALLAS = ['xxch', 'xch', 'xs', 'ch', 's', 'm', 'g', 'l', 'xg', 'xl', 'xxg', 'xxl', '2xl', '3xl'];
  const ordenTalla = x => { const i = TALLAS.indexOf(x.toLowerCase()); return i < 0 ? 99 : i; };

  const off = p => el('span', { clase: 'off' }, p.descuento + '% OFF');
  const tachado = n => el('s', {}, el('span', { clase: 'oculto-visual' }, 'Antes '), pesos(n));

  function tarjeta(p, color) {
    const libres = p.variantes.reduce((s, v) => s + Math.max(0, v.hay), 0), fs = fotosDe(p, color);
    const precios = p.variantes.map(v => v.precio), min = Math.min(...precios);
    const nuevos = Math.min(4, Math.ceil(t.productos.length / 4));      // vienen del más nuevo al más viejo
    const sello = !libres ? 'Agotado' : libres <= 3 ? 'Últimas piezas' : t.productos.indexOf(p) < nuevos ? 'Nuevo' : '';
    const tonos = [...new Map(p.variantes.filter(v => v.color).map(v => [v.color, v.hex || '#bdbdbd'])).values()].slice(0, 6);
    return el('li', {}, el('a', { href: '#p/' + p.id, clase: libres ? '' : 'sin' },
      el('span', { clase: 'marco' },
        fs[0] ? el('img', { src: urlFoto(fs[0].mini), alt: '', loading: 'lazy' }) : el('span', { clase: 'inicial', 'aria-hidden': 'true' }, p.nombre[0]),
        fs[1] && conMouse ? el('img', { src: urlFoto(fs[1].mini), alt: '', loading: 'lazy', clase: 'segunda' }) : null,
        sello ? el('span', { clase: 'sello' + (!libres ? ' no' : libres <= 3 ? ' pocas' : '') }, sello) : null),
      el('span', { clase: 'nom' }, p.nombre),
      libres && enOferta(p) ? el('span', { clase: 'oferta' }, off(p), tachado(p.variantes.find(v => v.precio === min).antes)) : null,
      el('b', { clase: libres && enOferta(p) ? 'rebajado' : '' }, (Math.max(...precios) > min ? 'Desde ' : '') + pesos(min)),
      tonos.length ? el('span', { clase: 'tonos', 'aria-hidden': 'true' }, ...tonos.map(h => { const i = el('i'); i.style.background = h; return i; })) : null));
  }
  const conMouse = matchMedia('(hover: hover)').matches;

  // Portada: la foto de la tienda si subió una; si no, el producto más nuevo con foto y existencia.
  function pintarPortada(ver) {
    const propia = t.portada, p = ver && t.productos.find(x => (propia || x.fotos.length) && x.variantes.some(v => v.hay > 0));
    $('portada').hidden = !(p || (ver && propia));
    if (propia && $('poFoto').src !== urlFoto(propia)) $('poFoto').src = urlFoto(propia);
    $('poVer').hidden = !p;
    if (!p) { $('poTitulo').textContent = t.nombre; $('poTexto').textContent = ''; return; }
    const tallas = [...new Set(p.variantes.filter(v => v.hay > 0).map(v => v.talla).filter(Boolean))];
    const lista = tallas.length > 1 ? tallas.slice(0, -1).join(', ') + ' y ' + tallas[tallas.length - 1] : tallas[0];
    const min = Math.min(...p.variantes.map(v => v.precio));
    $('poTitulo').textContent = propia ? t.nombre : 'Recién llegó: ' + p.nombre;
    $('poTexto').textContent = (propia ? 'Recién llegó: ' + p.nombre + '. ' : '') + (p.variantes.some(v => v.precio > min) ? 'Desde ' : '') + pesos(min) + (lista ? (tallas.length > 1 ? '. Tallas ' : '. Talla ') + lista : '') + '.';
    $('poVer').href = '#p/' + p.id;
    if (propia) return;
    const src = urlFoto(p.fotos[p.fotos.length - 1].ruta);
    if ($('poFoto').src !== src) $('poFoto').src = src;
  }

  function abrirBuscador(abre) {
    $('buscador').hidden = !abre;
    $('lupa').setAttribute('aria-expanded', String(abre));
    if (!abre) $('q').value = '';
  }
  function irCatalogo() {
    desplazado = 0;
    if (enCat && (location.hash || '#') === casa()) { pintarCatalogo(); window.scrollTo(0, 0); } else location.hash = casa();
  }
  function verTodo() { para = ''; elegirCat(''); for (const a of volver) a.href = casa(); }
  function elegirCat(id) { cat = id; abrirBuscador(false); pintarFiltros(); irCatalogo(); }

  function pintarCatalogo() {
    const q = limpio($('q').value.trim()), ta = $('fTalla').value, co = $('fColor').value;
    const b = leerBusqueda(q), activo = b.g || para;
    const texto = p => limpio((p.codigo || '') + ' ' + p.nombre + ' ' + p.descripcion);
    const ver = t.productos.filter(p => (!cat || p.categoria_id === cat)
      && (b.g ? texto(p).includes(q) || (cumple(p, b.g) && texto(p).includes(b.resto)) : cumple(p, para) && texto(p).includes(q))
      && ((!ta && !co) || p.variantes.some(v => v.hay > 0 && (!ta || v.talla === ta) && (!co || v.color === co))));
    $('rejilla').replaceChildren(...ver.map(p => tarjeta(p, co)));
    const inicio = !cat && !q && !para;
    for (const x of $('generos').children) x.setAttribute('aria-pressed', String(x.value === activo));
    $('filaGeneros').hidden = !$('generos').children.length;
    pintarPortada(inicio);
    $('porCategoria').hidden = !inicio || t.categorias.length < 2;
    $('cats').hidden = inicio;
    $('verTodo').hidden = inicio;
    $('tituloLista').textContent = q ? 'Resultados' : [cat && t.categorias.find(c => c.id === cat).nombre, GENEROS[para]].filter(Boolean).join(' · ') || 'Lo nuevo';
    $('nada').hidden = ver.length > 0;
    $('nada').textContent = t.productos.length ? 'No encontramos nada con esos filtros.' : 'Todavía no hay productos en esta tienda.';
    $('filtrosTienda').hidden = !t.productos.length;
  }

  // ------------------------------------------------------------ aviso del apartado
  // Junto a cada pedido se recuerda cómo iba, para enseñar el aviso sin esperar a la base.
  const recordar = (token, r) => guardar(K.pedidos, leer(K.pedidos, []).map(x => x.token === token ? { ...x, estado: r ? r.estado : 'cancelado', vence: r && r.vence, pagado: r && r.pagado } : x));
  function pintarAviso() {
    const x = leer(K.pedidos, []).find(p => p.estado === 'confirmado' || (p.estado === 'por_confirmar' && new Date(p.vence) > new Date()));
    $('ultimo').hidden = !x;
    if (!x) return;
    $('ultimo').href = '#pedido/' + x.token;
    $('ultimo').textContent = 'Apartado #' + x.numero + ': ' + (x.estado === 'por_confirmar' ? 'tienes hasta el ' + cuando(x.vence, t.zona) : x.pagado ? 'confirmado y pagado' : 'confirmado, pagas al recibirlo');
  }
  // Uno vencido se vuelve a revisar, porque la tienda todavía lo puede confirmar.
  async function revisarAviso() {
    pintarAviso();
    const k = K.pedidos, faltan = leer(k, []).filter(x => !['cancelado', 'entregado'].includes(x.estado)).slice(0, 3);
    if (!faltan.length) return;
    const rs = await Promise.all(faltan.map(x => publico('ver_pedido', { p_token: x.token }).catch(() => undefined)));
    if (k !== K.pedidos) return;
    rs.forEach((r, i) => { if (r !== undefined) recordar(faltan[i].token, r); });      // sin red se queda lo último que se supo
    pintarAviso();
  }

  // ------------------------------------------------------------ producto
  function abrirProducto(id) {
    prod = t.productos.find(p => p.id === id);
    if (!prod) return false;
    const colores = [...new Set(prod.variantes.map(v => v.color))], tallas = [...new Set(prod.variantes.map(v => v.talla))];
    const conHay = prod.variantes.filter(v => v.hay > 0);
    // Color escogido de entrada; la talla la elige el cliente, salvo que solo haya una.
    const con = c => c && conHay.some(v => v.color === c), co = $('fColor').value, principal = prod.fotos[0] && prod.fotos[0].color;
    sel = {
      color: con(co) ? co : con(principal) ? principal : (conHay[0] || prod.variantes[0]).color,
      talla: tallas.length === 1 ? tallas[0] : null
    };
    $('pNombre').textContent = prod.nombre;
    $('pCodigo').hidden = !prod.codigo;
    $('pCodigo').textContent = 'Código ' + prod.codigo;
    $('pDesc').textContent = prod.descripcion;
    $('pAviso').textContent = '';
    $('verGuia').hidden = !guiaDe(prod);
    pintarOpciones(colores, tallas);
    pintarGaleria();
    pintarOtros();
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
    // Si hay fotos por color, cada opción es la miniatura de la prenda.
    const conFoto = colores.some(c => c && prod.fotos.some(f => f.color === c));
    $('oColores').classList.toggle('con-foto', conFoto);
    $('oColores').replaceChildren(...colores.filter(Boolean).map(c => {
      const v = prod.variantes.find(x => x.color === c), f = prod.fotos.find(x => x.color === c);
      const punto = conFoto && f ? el('img', { src: urlFoto(f.mini), alt: '' }) : el('span', { clase: 'punto' });
      if (!(conFoto && f)) punto.style.background = v.hex || '#bdbdbd';
      return boton('color', c, c === sel.color, !prod.variantes.some(x => x.color === c && x.hay > 0), [punto, conFoto ? el('span', { clase: 'oculto-visual' }, c) : c]);
    }));
    $('gTallas').hidden = !tallas.some(Boolean);
    $('oTallas').replaceChildren(...tallas.filter(Boolean).map(x => {
      const v = prod.variantes.find(y => y.color === sel.color && y.talla === x);
      return boton('talla', x, x === sel.talla, !v || v.hay <= 0, [x]);
    }));

    const v = elegida(), hay = prod.variantes.some(x => x.hay > 0);
    const precios = prod.variantes.map(x => x.precio), min = Math.min(...precios);
    $('pPrecio').textContent = v ? pesos(v.precio) : (Math.max(...precios) > min ? 'Desde ' : '') + pesos(min);
    const barata = v || prod.variantes.find(x => x.precio === min), of = hay && rebaja(barata);
    $('pOferta').hidden = !of;
    $('pOferta').replaceChildren(...(of ? [off(prod), tachado(barata.antes)] : []));
    $('pHasta').hidden = !of || !prod.descuento_fin;
    $('pHasta').textContent = of && prod.descuento_fin ? 'Oferta hasta el ' + new Date(prod.descuento_fin + 'T12:00:00').toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '') + '.' : '';
    $('pQuedan').textContent = v && v.hay > 0 && v.hay <= 3 ? (v.hay === 1 ? 'Queda 1' : 'Quedan ' + v.hay) : '';
    $('agregar').disabled = !hay;
    $('agregar').textContent = hay ? 'Agregar al carrito' : 'Agotado';
  }
  const elegida = () => prod.variantes.find(v => v.color === sel.color && v.talla === sel.talla);

  function pintarGaleria() {
    const fs = fotosDe(prod, sel.color), varias = fs.length > 1;
    $('galeria').replaceChildren(...(fs.length ? fs.map((f, i) => el('img', { src: urlFoto(f.ruta), alt: prod.nombre + (sel.color ? ', ' + sel.color : '') + ', foto ' + (i + 1), loading: i ? 'lazy' : 'eager' }))
      : [el('span', { clase: 'inicial', 'aria-hidden': 'true' }, prod.nombre[0])]));
    $('minis').replaceChildren(...(varias ? fs.map((f, i) => el('button', { type: 'button', 'aria-label': 'Ver foto ' + (i + 1), onclick: () => irFoto(i) }, el('img', { src: urlFoto(f.mini), alt: '' }))) : []));
    $('ampliar').hidden = !fs.length;
    zoom.esconder();
    $('minis').hidden = $('fAnt').hidden = $('fSig').hidden = !varias;
    $('galeria').scrollLeft = 0;
    $('galeria').tabIndex = varias ? 0 : -1;
    foto = 0; destino = null;
    marcarFoto();
  }
  function marcarFoto() { [...$('minis').children].forEach((b, i) => b.setAttribute('aria-current', String(i === foto))); }
  function irFoto(i) {
    const g = $('galeria'), n = g.children.length;
    foto = (i + n) % n;
    destino = Math.round(g.scrollLeft / g.clientWidth) === foto ? null : foto;
    g.scrollTo({ left: foto * g.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    marcarFoto();
  }

  function ampliar() {
    const fs = fotosDe(prod, sel.color);
    if (fs.length) zoom.abrir(fs.map(f => urlFoto(f.ruta)), foto, i => { if (i !== foto && $('galeria').children[i]) irFoto(i); });
  }

  // Primero los de su misma categoría; nunca lo agotado.
  function pintarOtros() {
    const hay = t.productos.filter(p => p !== prod && p.variantes.some(v => v.hay > 0)), igual = p => p.categoria_id === prod.categoria_id;
    // Los de otro género van al final: a quien ve algo de mujer no le sale primero algo de hombre.
    const va = p => !prod.genero || !p.genero || cumple(p, prod.genero) || cumple(prod, p.genero);
    const puntos = p => (va(p) ? 2 : 0) + (igual(p) ? 1 : 0);
    const otros = hay.sort((a, b) => puntos(b) - puntos(a)).slice(0, 4);
    $('otros').hidden = !otros.length;
    $('rejillaOtros').replaceChildren(...otros.map(p => tarjeta(p, '')));
  }

  // ------------------------------------------------------------ guía de tallas
  const guiaDe = p => (t.guias || []).find(g => g.id === p.guia);
  function abrirGuia() {
    const g = guiaDe(prod), notas = g.notas || {}, ms = [...medidas.conocidas(g), ...medidas.propias(g).filter(c => notas[c]).map(c => ({ n: c, como: notas[c] }))], dibujo = medidas.dibujo(g);
    $('gTitulo').textContent = 'Guía de tallas: ' + g.nombre;
    $('gCab').replaceChildren(el('tr', {}, el('th', { scope: 'col' }, 'Talla'), ...g.columnas.map(c => el('th', { scope: 'col' }, c))));
    $('gFilas').replaceChildren(...g.filas.map(f => el('tr', { clase: sel.talla && medidas.limpio(f.talla) === medidas.limpio(sel.talla) ? 'mia' : '' },
      el('th', { scope: 'row' }, f.talla), ...f.valores.map(v => el('td', {}, v || '–')))));
    $('gMedir').hidden = !ms.length;
    $('gComo').textContent = medidas.como(g);
    $('gComo').hidden = !medidas.como(g);
    $('gPasos').replaceChildren(...ms.map(m => el('li', {}, el('b', {}, m.n), el('span', {}, m.como))));
    $('gDibujo').replaceChildren(...(dibujo ? [dibujo] : []));
    $('guia').showModal();
    $('guia').scrollTop = 0;
  }

  // Aviso de "Agregado": no saca al cliente del producto y se quita solo.
  let reloj = null, ultimoToque = 0;
  function quitarAgregado() { clearTimeout(reloj); $('agregado').hidden = true; }
  function esperarAgregado() { clearTimeout(reloj); reloj = setTimeout(quitarAgregado, 7000); }
  function avisarAgregado(v, n) {
    const f = fotosDe(prod, v.color)[0];
    $('agFoto').hidden = !f;
    if (f) $('agFoto').src = urlFoto(f.mini);
    $('agregado').hidden = false;
    $('agTexto').textContent = [prod.nombre, nombreVar(v)].filter(Boolean).join(', ') + (n > 1 ? '. Llevas ' + n + '.' : '');
    esperarAgregado();
  }

  function agregar() {
    if (Date.now() - ultimoToque < 600) return;      // doble toque sin querer
    quitarAgregado();
    const v = elegida();
    if (!v) { $('pAviso').textContent = 'Escoge una talla.'; $('gTallas').scrollIntoView({ block: 'center' }); return; }
    const x = carrito.find(c => c.id === v.id), ya = x ? x.n : 0;
    if (ya >= v.hay) { $('pAviso').textContent = 'Ya tienes en el carrito todo lo que hay disponible.'; return; }
    if (cuantas() >= MAX) { $('pAviso').textContent = 'Puedes apartar hasta ' + MAX + ' piezas por pedido.'; return; }
    if (x) x.n++; else carrito.push({ id: v.id, n: 1 });
    ultimoToque = Date.now();
    $('pAviso').textContent = '';
    guardarCarrito();
    avisarAgregado(v, ya + 1);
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
        el('div', { clase: 'linea-datos' }, el('b', {}, p.nombre), el('span', { clase: 'suave' }, nombreVar(v)), el('span', {}, pesos(v.precio * x.n), rebaja(v) ? ' ' : null, rebaja(v) ? tachado(v.antes * x.n) : null)),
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
    guardar(K.pedidos, [{ token: r.token, numero: r.numero, domicilio: datos.domicilio, nota: datos.nota, estado: r.estado, vence: r.vence, pagado: r.pagado }, ...leer(K.pedidos, [])].slice(0, 10));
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
    $('eItems').replaceChildren(...r.items.map(i => el('li', {}, el('span', {}, i.cantidad + ' × ' + i.nombre, el('small', {}, [i.codigo && 'Código ' + i.codigo, nombreVar(i)].filter(Boolean).join(' · ')), i.descuento ? off(i) : null),
      el('span', { clase: 'importe' }, i.descuento ? tachado(i.antes * i.cantidad) : null, el('b', {}, pesos(i.precio * i.cantidad))))));
    $('eTotal').textContent = pesos(r.total);
    $('ePlazo').hidden = r.estado !== 'por_confirmar';
    $('filaCopiar').hidden = ['cancelado', 'vencido', 'entregado'].includes(r.estado);
    $('eLimite').textContent = limite;
    const renglones = ['Hola' + (yo.nombre ? ', soy ' + yo.nombre : '') + '. ' + (r.estado === 'por_confirmar' ? 'Aparté' : 'Te escribo por') + ' el pedido #' + r.numero + ' en ' + r.tienda + ':',
      ...r.items.map(i => '• ' + i.cantidad + ' × ' + i.nombre + (nombreVar(i) ? ' (' + nombreVar(i) + ')' : '') + (i.codigo ? ', código ' + i.codigo : '') + ': ' + pesos(i.precio * i.cantidad) + (i.descuento ? ' (' + i.descuento + '% OFF, antes ' + pesos(i.antes * i.cantidad) + ')' : '')),
      'Total: ' + pesos(r.total)];
    if (mio.domicilio) renglones.push('Envío por acordar a: ' + mio.domicilio);
    if (mio.nota) renglones.push('Nota: ' + mio.nota);
    if (yo.tel) renglones.push('Mi WhatsApp: ' + yo.tel);
    if (r.estado === 'por_confirmar') renglones.push('Tengo hasta el ' + limite + ' para confirmarlo.');
    const mensaje = renglones.join('\n');
    $('enviarWa').href = ligaWa(r.whatsapp, mensaje);
    $('enviarTexto').textContent = r.estado === 'por_confirmar' ? 'Enviar pedido por WhatsApp' : 'Escribir a la tienda';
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
    quitarAgregado();
    if ($('guia').open) $('guia').close();
    if ($('visorFoto').open) $('visorFoto').close();
    if (enCat) desplazado = window.scrollY;
    const veniaDeCat = enCat;
    actual = h; enCat = false;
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
        if (r && r.slug === slug) { recordar(id, r); pintarPedido(r); vista = 'pedido'; }
      } catch (e) { if (mio === turno) falla(e); return; }
    }
    if (vista === 'catalogo') {
      const g = GENEROS[h.slice(1)] ? h.slice(1) : '';
      if (g !== para) cambiarPara(g);
      if (veniaDeCat) desplazado = 0;
      enCat = true;
      pintarCatalogo(); revisarAviso();
    }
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
    try { if (await cargar()) { pintarGeneros(); pintarFiltros(); await ruta(); } } catch (e) { falla(e); }
  }

  for (const id of ['fTalla', 'fColor']) $(id).addEventListener('input', pintarCatalogo);
  $('q').addEventListener('input', () => { if (cat) { cat = ''; pintarFiltros(); } irCatalogo(); });
  $('lupa').addEventListener('click', () => {
    const abre = $('buscador').hidden;
    abrirBuscador(abre);
    if (abre) $('q').focus(); else if (enCat) pintarCatalogo();
  });
  $('inicio').addEventListener('click', ev => { ev.preventDefault(); verTodo(); });
  $('verTodo').addEventListener('click', verTodo);
  $('fAnt').addEventListener('click', () => irFoto(foto - 1));
  $('fSig').addEventListener('click', () => irFoto(foto + 1));
  $('ampliar').addEventListener('click', ampliar);
  $('galeria').addEventListener('click', ampliar);
  $('galeria').addEventListener('pointermove', ev => zoom.mover(ev, ev.target.tagName === 'IMG' ? ev.target : null));
  $('galeria').addEventListener('keydown', ev => {
    if (ev.key === 'Enter') { ev.preventDefault(); ampliar(); return; }
    if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
    ev.preventDefault(); irFoto(foto + (ev.key === 'ArrowRight' ? 1 : -1));
  });
  for (const e of ['pointerdown', 'touchstart', 'wheel']) $('galeria').addEventListener(e, () => { destino = null; }, { passive: true });
  $('galeria').addEventListener('scroll', () => {
    const n = Math.round($('galeria').scrollLeft / $('galeria').clientWidth);
    if (destino !== null) { if (n === destino) destino = null; return; }   // va en camino por una flecha o miniatura
    if (n !== foto) { foto = n; marcarFoto(); }
  });
  $('agregar').addEventListener('click', agregar);
  $('agSeguir').addEventListener('click', () => { location.hash = casa(); });
  for (const e of ['pointerenter', 'focusin']) $('agregado').addEventListener(e, () => clearTimeout(reloj));
  for (const e of ['pointerleave', 'focusout']) $('agregado').addEventListener(e, () => { if (!$('agregado').hidden) esperarAgregado(); });
  $('verGuia').addEventListener('click', abrirGuia);
  $('cerrarGuia').addEventListener('click', () => $('guia').close());
  $('guia').addEventListener('click', ev => { if (ev.target === $('guia')) $('guia').close(); });      // tocar afuera
  setInterval(pintarEstado, 60000);
  $('cEnvio').addEventListener('change', () => { $('filaDom').hidden = !$('cEnvio').checked; if ($('cEnvio').checked) $('cDom').focus(); });
  $('fPedido').addEventListener('submit', ev => { ev.preventDefault(); conBoton($('apartar'), $('errorPedido'), apartar); });
  $('reintentar').addEventListener('click', abrir);
  window.addEventListener('hashchange', () => { if (t && t.estado === 'abierta') ruta(); });
  abrir();
})();
