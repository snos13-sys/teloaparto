(function () {
  const { crearSesion, $, mostrar, conBoton, fecha } = window.TLA;
  const sesion = crearSesion('tla_panel');

  const ESTADOS = {
    pendiente: ['Pendiente de aprobación', 'Recibimos tu solicitud. Te avisamos por WhatsApp cuando esté aprobada.'],
    prueba: ['En prueba', 'Tu tienda está aprobada. Muy pronto vas a poder subir tus productos aquí.'],
    activa: ['Activa', 'Tu tienda está activa. Muy pronto vas a poder subir tus productos aquí.'],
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
    mostrar('dentro');
  }

  async function abrir() {
    if (!sesion.hay()) { mostrar('entrar'); return; }
    mostrar('cargando');
    try {
      const t = await sesion.rpc('mi_tienda');
      if (t) pintar(t); else location.replace('crear.html');
    } catch (e) {
      if (e.codigo === 'sin_sesion') { $('error').textContent = e.message; mostrar('entrar'); return; }
      $('errorCarga').textContent = e.message;
      mostrar('fallo');
    }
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
    if (!confirm('¿Cerrar sesión?')) return;
    await sesion.salir();
    location.reload();
  });
  $('actualizar').addEventListener('click', abrir);
  $('reintentar').addEventListener('click', abrir);

  abrir();
})();
