(function () {
  const { crearSesion, formaContrasena, $, mostrar, conBoton, fecha, tema, el, ErrorApi, resumenHorario, ligaWa, WHATSAPP, productos, pedidos, ajustes, guias, reportes, impresion } = window.TLA;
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
    $('nombre').textContent = $('dato-nombre').textContent = t.nombre;
    $('cambiarNombre').hidden = t.estado === 'rechazada';
    $('estado').textContent = titulo;
    $('estado').dataset.estado = t.estado;
    $('texto').textContent = t.estado === 'rechazada' && t.motivo ? texto + ' Motivo: ' + t.motivo : texto;
    $('reactivar').hidden = !(t.estado === 'suspendida' && WHATSAPP);
    $('reactivar').href = ligaWa(WHATSAPP, 'Hola, mi tienda "' + t.nombre + '" (teloaparto.com.mx/' + t.slug + ') está suspendida y quiero reactivarla.');
    $('direccion').textContent = 'teloaparto.com.mx/' + t.slug;
    $('direccion').href = new URL(t.slug, location.href);
    $('dato-giro').textContent = t.giro;
    $('dato-wa').textContent = t.whatsapp;
    const aprobada = !['pendiente', 'rechazada'].includes(t.estado);
    // Mientras la base no tenga el SQL 10, no se puede cambiar la dirección ni usar los plazos nuevos.
    const con10 = 'direccion_desde' in t;
    $('cambiarDir').hidden = !(con10 && aprobada && !t.direccion_desde);
    $('direccionDesde').textContent = t.direccion_desde ? 'La puedes cambiar otra vez el ' + fecha(t.direccion_desde) + '.' : '';
    verDir(false);
    for (const o of $('a-dias').options) o.hidden = o.disabled = !con10 && Number(o.value) > 2;
    $('filaHorario').hidden = $('filaPlazo').hidden = t.estado === 'rechazada' || !t.dias;
    $('dato-horario').replaceChildren(...(Object.keys(t.horario || {}).length ? resumenHorario(t.horario).map(([d, h]) => el('span', {}, d + ': ' + h)) : ['Sin poner']));
    $('dato-plazo').textContent = t.dias + (t.dias === 1 ? ' día para confirmar' : ' días para confirmar');
    $('filaPlan').hidden = !aprobada;
    $('dato-plan').textContent = t.plan + ', hasta ' + t.max_productos.toLocaleString('es-MX') + ' productos' + (t.fotos_tope ? ' y ' + t.fotos_tope.toLocaleString('es-MX') + ' fotos' : '');
    $('filaVence').hidden = !(aprobada && t.vence);
    if (t.vence) $('dato-vence').textContent = fecha(t.vence);
    tema(t.color);
    $('irAjustes').hidden = $('copiarLiga').hidden = t.estado === 'rechazada';
    $('menu').hidden = t.estado === 'rechazada';
    // Mientras la base no tenga el SQL 08, lo nuevo no se enseña.
    $('ligaGuias').hidden = $('filaGuia').hidden = $('filaPortada').hidden = !('portada' in t);
    $('irReportes').hidden = !t.reportes;      // adicional: lo prende el admin
    $('irImpresion').hidden = !t.impresion;    // adicional: lo prende el admin
    productos.iniciar(sesion, t);
    guias.iniciar(sesion);
    pedidos.iniciar(sesion, t);
    reportes.iniciar(sesion, t);
    impresion.iniciar(sesion, t, nueva => { tienda = nueva; pintar(nueva); });
    ajustes.iniciar(sesion, t, nueva => { tienda = nueva; pintar(nueva); });
  }

  // ------------------------------------------------------------ dirección de la tienda
  // Igual que slug_de() en la base: "Moda Ñandú" -> "moda-nandu".
  const aSlug = x => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 40).replace(/-+$/, '');
  function verDir(abre) {
    $('fDir').hidden = !abre;
    $('cambiarDir').setAttribute('aria-expanded', abre);
    $('errorDir').textContent = '';
    if (abre) { $('d-slug').value = aSlug(tienda.nombre); vistaDir(); $('d-slug').focus(); $('d-slug').select(); }
  }
  function vistaDir() { $('d-vista').textContent = 'teloaparto.com.mx/' + aSlug($('d-slug').value); }
  async function guardarDir() {
    const s = aSlug($('d-slug').value);
    if (s.length < 3) throw new ErrorApi('Escribe al menos 3 letras o números.');
    tienda = await sesion.rpc('cambiar_direccion', { p_slug: s });
    pintar(tienda);
  }

  // ------------------------------------------------------------ menú del engrane
  function verOpciones(abre) {
    $('menuOpciones').hidden = !abre;
    $('engrane').setAttribute('aria-expanded', abre);
  }

  // Cada pantalla tiene su dirección (#productos, #producto/12...), para que el botón de atrás del celular funcione.
  let tienda = null, actual = '', turno = 0;
  async function ruta() {
    if (!tienda) return;
    const pedida = location.hash || (tienda.estado === 'pendiente' ? '#productos' : '#pedidos');
    if (pedida === actual) return;
    if ((actual.startsWith('#producto/') && !productos.puedeSalir()) || (actual.startsWith('#guia/') && !guias.puedeSalir()) || (actual.startsWith('#ajustes') && !ajustes.puedeSalir()) || (actual === '#impresion' && !impresion.puedeSalir())) { history.replaceState(null, '', actual); return; }
    actual = pedida;
    const mio = ++turno;
    const [, que, id, parte] = pedida.match(/^#(\w+)(?:\/(?:(\d+|nuevo)|(horario|plazo|nombre|codigo)))?$/) || [];
    const vista = tienda.estado === 'rechazada' || que === 'tienda' ? 'dentro' : que === 'pedidos' ? 'pedidos' : que === 'ajustes' ? 'ajustes' : que === 'contrasena' ? 'contrasena' : que === 'reportes' && tienda.reportes ? 'reportes' : que === 'impresion' && tienda.impresion ? 'impresion' : que === 'categorias' ? 'categorias' : que === 'producto' && id ? 'editor' : que === 'guias' && 'portada' in tienda ? 'guias' : que === 'guia' && id && 'portada' in tienda ? 'guia' : 'productos';
    document.querySelectorAll('#menu a').forEach(a => { a.toggleAttribute('aria-current', a.hash === (['dentro', 'ajustes', 'contrasena'].includes(vista) ? '#tienda' : vista === 'pedidos' ? '#pedidos' : ['reportes', 'impresion'].includes(vista) ? '#' + vista : '#productos')); });
    if (vista !== 'dentro') mostrar('cargando');
    try {
      if (vista === 'pedidos') await pedidos.verLista(); else pedidos.revisar();
      if (vista === 'ajustes') ajustes.ver();
      if (vista === 'contrasena') { $('fPass').reset(); $('errorPass').textContent = $('passListo').textContent = ''; }
      if (vista === 'reportes') await reportes.ver();
      if (vista === 'impresion') impresion.ver();
      if (vista === 'productos') await productos.verLista();
      if (vista === 'categorias') await productos.verCategorias();
      if (vista === 'guias') await guias.verLista();
      if (vista === 'guia' && !(await guias.verEditor(id === 'nuevo' ? null : Number(id)))) return;
      if (vista === 'editor' && !(await productos.verEditor(id === 'nuevo' ? null : Number(id)))) return;
      if (mio === turno) { mostrar(vista); window.scrollTo(0, 0); if (vista === 'ajustes' && parte) $('ir-' + parte).scrollIntoView(); }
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
      $('sinConfirmar').hidden = true;
      try { await sesion.entrar($('email').value.trim(), $('pass').value); }
      catch (e) { $('sinConfirmar').hidden = e.codigo !== 'email_not_confirmed'; throw e; }
      $('pass').value = '';
      await abrir();
    });
  });
  formaContrasena(sesion);

  // Olvidó su contraseña: correo, código y contraseña nueva.
  let recCorreo = '', recSesion = null;      // recSesion: el código ya se usó y solo falta la contraseña
  function verRecuperar(conCodigo) {
    $('fCorreo').hidden = conCodigo; $('fCodigo').hidden = !conCodigo;
    $('errorCorreo').textContent = $('errorCodigo').textContent = '';
    $('recCampo').hidden = $('otroCodigo').hidden = !!recSesion;
    $('rec-codigo').required = !recSesion;
    mostrar('recuperar');
    $(conCodigo ? 'rec-codigo' : 'rec-email').focus();
  }
  async function mandarCodigo(correo) {
    await sesion.pedirCodigo(correo);
    recCorreo = correo; recSesion = null;
    $('rec-codigo').value = '';
    $('recAviso').textContent = 'Si ' + correo + ' tiene una cuenta, en unos minutos le llega un código. Revisa también en spam.';
    verRecuperar(true);
  }
  $('olvide').addEventListener('click', () => { recSesion = null; $('rec-email').value = $('email').value.trim(); verRecuperar(false); });
  $('volverEntrar').addEventListener('click', () => { recSesion = null; $('rec-pass').value = $('rec-codigo').value = ''; mostrar('entrar'); });
  $('fCorreo').addEventListener('submit', ev => {
    ev.preventDefault();
    conBoton($('mandarCodigo'), $('errorCorreo'), () => mandarCodigo($('rec-email').value.trim()));
  });
  $('yaTengo').addEventListener('click', () => {
    if (!$('rec-email').reportValidity()) return;
    recCorreo = $('rec-email').value.trim(); recSesion = null;
    $('recAviso').textContent = 'Escribe el código que le llegó a ' + recCorreo + '.';
    verRecuperar(true);
  });
  $('otroCodigo').addEventListener('click', () => conBoton($('otroCodigo'), $('errorCodigo'), () => mandarCodigo(recCorreo)));
  $('fCodigo').addEventListener('submit', ev => {
    ev.preventDefault();
    conBoton($('cambiarPass'), $('errorCodigo'), async () => {
      if (!recSesion) {
        const codigo = $('rec-codigo').value.replace(/\D/g, '');
        if (codigo.length < 6) { $('errorCodigo').textContent = 'Escribe el código completo, como viene en el correo.'; $('rec-codigo').focus(); return; }
        recSesion = await sesion.usarCodigo(recCorreo, codigo);
        $('recCampo').hidden = $('otroCodigo').hidden = true;
        $('rec-codigo').required = false;
        $('recAviso').textContent = 'Código correcto. Falta guardar tu contraseña nueva.';
      }
      await sesion.cambiarContrasena(recSesion, $('rec-pass').value);
      recSesion = null;
      $('rec-pass').value = $('rec-codigo').value = '';
      await abrir();
    });
  });
  $('engrane').addEventListener('click', () => verOpciones($('menuOpciones').hidden));
  for (const id of ['irAjustes', 'irContrasena', 'irReportes', 'irImpresion']) $(id).addEventListener('click', () => verOpciones(false));
  document.addEventListener('click', ev => { if (!$('opciones').contains(ev.target)) verOpciones(false); });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !$('menuOpciones').hidden) { verOpciones(false); $('engrane').focus(); } });
  $('opciones').addEventListener('focusout', ev => { if (ev.relatedTarget && !$('opciones').contains(ev.relatedTarget)) verOpciones(false); });
  $('cambiarDir').addEventListener('click', () => verDir($('fDir').hidden));
  $('cancelarDir').addEventListener('click', () => { verDir(false); $('cambiarDir').focus(); });
  $('d-slug').addEventListener('input', () => { $('errorDir').textContent = ''; vistaDir(); });
  $('fDir').addEventListener('submit', ev => { ev.preventDefault(); conBoton($('guardarDir'), $('errorDir'), guardarDir); });
  $('salir').addEventListener('click', async () => {
    verOpciones(false);
    if (!productos.puedeSalir() || !guias.puedeSalir() || !ajustes.puedeSalir() || !impresion.puedeSalir() || !confirm('¿Cerrar sesión?')) return;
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
