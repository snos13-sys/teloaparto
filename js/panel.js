(function () {
  const { crearSesion, $, mostrar, conBoton, fecha, tema, productos, pedidos, ajustes, guias } = window.TLA;
  const sesion = crearSesion('tla_panel');

  const ESTADOS = {
    pendiente: ['Pendiente de aprobación', 'Recibimos tu solicitud. Te avisamos por WhatsApp cuando esté aprobada. Mientras, puedes ir cargando tus productos.'],
    prueba: ['En prueba', 'Tu tienda está aprobada y ya recibe pedidos. Comparte tu liga con tus clientes.'],
    activa: ['Activa', 'Tu tienda está activa y recibe pedidos.'],
    suspendida: ['Suspendida', 'Tu tienda no recibe pedidos nuevos por ahora. Los que ya tienes los puedes terminar. Escríbenos para reactivarla.'],
    rechazada: ['No aprobada', 'Tu solicitud no se aprobó.']
  };

  function pintar(t) {
    const [titulo, texto] = ESTADOS[t.estado];
    $('nombre').textContent = t.nombre;
    $('estado').textContent = titulo;
    $('estado').dataset.estado = t.estado;
    $('texto').textContent = t.estado === 'rechazada' && t.motivo ? texto + ' Motivo: ' + t.motivo : texto;
    $('direccion').textContent = 'teloaparto.com.mx/' + t.slug;
    $('direccion').href = new URL(t.slug, location.href);
    $('dato-giro').textContent = t.giro;
    $('dato-wa').textContent = t.whatsapp;
    const aprobada = !['pendiente', 'rechazada'].includes(t.estado);
    $('filaPlan').hidden = !aprobada;
    $('dato-plan').textContent = t.plan + ', hasta ' + t.max_productos + ' productos';
    $('filaVence').hidden = !(aprobada && t.vence);
    if (t.vence) $('dato-vence').textContent = fecha(t.vence);
    tema(t.color);
    $('irAjustes').hidden = $('copiarLiga').hidden = t.estado === 'rechazada';
    $('menu').hidden = t.estado === 'rechazada';
    // Mientras la base no tenga el SQL 08, lo nuevo no se enseña.
    $('ligaGuias').hidden = $('filaGuia').hidden = $('filaPortada').hidden = !('portada' in t);
    productos.iniciar(sesion, t);
    guias.iniciar(sesion);
    pedidos.iniciar(sesion, t);
    ajustes.iniciar(sesion, t, nueva => { tienda = nueva; pintar(nueva); });
  }

  // Cada pantalla tiene su dirección (#productos, #producto/12...), para que el botón de atrás del celular funcione.
  let tienda = null, actual = '', turno = 0;
  async function ruta() {
    if (!tienda) return;
    const pedida = location.hash || (tienda.estado === 'pendiente' ? '#productos' : '#pedidos');
    if (pedida === actual) return;
    if ((actual.startsWith('#producto/') && !productos.puedeSalir()) || (actual.startsWith('#guia/') && !guias.puedeSalir()) || (actual === '#ajustes' && !ajustes.puedeSalir())) { history.replaceState(null, '', actual); return; }
    actual = pedida;
    const mio = ++turno;
    const [, que, id] = pedida.match(/^#(\w+)(?:\/(\d+|nuevo))?$/) || [];
    const vista = tienda.estado === 'rechazada' || que === 'tienda' ? 'dentro' : que === 'pedidos' ? 'pedidos' : que === 'ajustes' ? 'ajustes' : que === 'categorias' ? 'categorias' : que === 'producto' && id ? 'editor' : que === 'guias' && 'portada' in tienda ? 'guias' : que === 'guia' && id && 'portada' in tienda ? 'guia' : 'productos';
    document.querySelectorAll('#menu a').forEach(a => { a.toggleAttribute('aria-current', a.hash === (['dentro', 'ajustes'].includes(vista) ? '#tienda' : vista === 'pedidos' ? '#pedidos' : '#productos')); });
    if (vista !== 'dentro') mostrar('cargando');
    try {
      if (vista === 'pedidos') await pedidos.verLista(); else pedidos.revisar();
      if (vista === 'ajustes') ajustes.ver();
      if (vista === 'productos') await productos.verLista();
      if (vista === 'categorias') await productos.verCategorias();
      if (vista === 'guias') await guias.verLista();
      if (vista === 'guia' && !(await guias.verEditor(id === 'nuevo' ? null : Number(id)))) return;
      if (vista === 'editor' && !(await productos.verEditor(id === 'nuevo' ? null : Number(id)))) return;
      if (mio === turno) { mostrar(vista); window.scrollTo(0, 0); }
    } catch (e) { if (mio === turno) falla(e); }
  }

  function falla(e) {
    actual = '';
    if (e.codigo === 'sin_sesion') { tienda = null; $('cabeza').hidden = true; $('error').textContent = e.message; mostrar('entrar'); return; }
    $('errorCarga').textContent = e.message;
    mostrar('fallo');
  }

  async function abrir() {
    if (!sesion.hay()) { mostrar('entrar'); return; }
    mostrar('cargando');
    try {
      const t = await sesion.rpc('mi_tienda');
      if (!t) { location.replace('crear.html'); return; }
      tienda = t;
      pintar(t);
      $('cabeza').hidden = false;
      actual = '';
      await ruta();
    } catch (e) { falla(e); }
  }

  $('f').addEventListener('submit', ev => {
    ev.preventDefault();
    conBoton($('btnEntrar'), $('error'), async () => {
      await sesion.entrar($('email').value.trim(), $('pass').value);
      $('pass').value = '';
      await abrir();
    });
  });
  $('salir').addEventListener('click', async () => {
    if (!productos.puedeSalir() || !guias.puedeSalir() || !ajustes.puedeSalir() || !confirm('¿Cerrar sesión?')) return;
    await sesion.salir();
    location.replace('panel.html');
  });
  $('actualizar').addEventListener('click', abrir);
  $('copiarLiga').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('direccion').href); $('copiarLiga').textContent = 'Copiada'; }
    catch (e) { $('copiarLiga').textContent = 'No se pudo copiar'; }
    setTimeout(() => { $('copiarLiga').textContent = 'Copiar liga'; }, 1500);
  });
  $('reintentar').addEventListener('click', abrir);

  window.addEventListener('hashchange', ruta);
  abrir();
})();
