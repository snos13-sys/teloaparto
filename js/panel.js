(function () {
  const { crearSesion, $, mostrar, conBoton, fecha, productos } = window.TLA;
  const sesion = crearSesion('tla_panel');

  const ESTADOS = {
    pendiente: ['Pendiente de aprobación', 'Recibimos tu solicitud. Te avisamos por WhatsApp cuando esté aprobada. Mientras, puedes ir cargando tus productos.'],
    prueba: ['En prueba', 'Tu tienda está aprobada. Ve cargando tus productos.'],
    activa: ['Activa', 'Tu tienda está activa.'],
    suspendida: ['Suspendida', 'Tu tienda no está recibiendo pedidos por ahora. Escríbenos para reactivarla.'],
    rechazada: ['No aprobada', 'Tu solicitud no se aprobó.']
  };

  function pintar(t) {
    const [titulo, texto] = ESTADOS[t.estado];
    $('nombre').textContent = t.nombre;
    $('estado').textContent = titulo;
    $('estado').dataset.estado = t.estado;
    $('texto').textContent = t.estado === 'rechazada' && t.motivo ? texto + ' Motivo: ' + t.motivo : texto;
    $('direccion').textContent = 'teloaparto.com.mx/' + t.slug;
    $('dato-giro').textContent = t.giro;
    $('dato-wa').textContent = t.whatsapp;
    const aprobada = !['pendiente', 'rechazada'].includes(t.estado);
    $('filaPlan').hidden = !aprobada;
    $('dato-plan').textContent = t.plan + ', hasta ' + t.max_productos + ' productos';
    $('filaVence').hidden = !(aprobada && t.vence);
    if (t.vence) $('dato-vence').textContent = fecha(t.vence);
    document.querySelector('meta[name=theme-color]').content = t.color;
    document.documentElement.style.setProperty('--marca', t.color);
    $('menu').hidden = t.estado === 'rechazada';
    productos.iniciar(sesion, t);
  }

  // Cada pantalla tiene su dirección (#productos, #producto/12...), para que el botón de atrás del celular funcione.
  let tienda = null, actual = '', turno = 0;
  async function ruta() {
    if (!tienda) return;
    const pedida = location.hash || '#productos';
    if (pedida === actual) return;
    if (actual.startsWith('#producto/') && !productos.puedeSalir()) { history.replaceState(null, '', actual); return; }
    actual = pedida;
    const mio = ++turno;
    const [, que, id] = pedida.match(/^#(\w+)(?:\/(\d+|nuevo))?$/) || [];
    const vista = tienda.estado === 'rechazada' || que === 'tienda' ? 'dentro' : que === 'categorias' ? 'categorias' : que === 'producto' && id ? 'editor' : 'productos';
    document.querySelectorAll('#menu a').forEach(a => { a.toggleAttribute('aria-current', a.hash === (vista === 'dentro' ? '#tienda' : '#productos')); });
    if (vista !== 'dentro') mostrar('cargando');
    try {
      if (vista === 'productos') await productos.verLista();
      if (vista === 'categorias') await productos.verCategorias();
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
    if (!productos.puedeSalir() || !confirm('¿Cerrar sesión?')) return;
    await sesion.salir();
    location.replace('panel.html');
  });
  $('actualizar').addEventListener('click', abrir);
  $('reintentar').addEventListener('click', abrir);

  window.addEventListener('hashchange', ruta);
  abrir();
})();
