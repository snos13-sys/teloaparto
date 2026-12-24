(function () {
  const { crearSesion, $, mostrar, conBoton, ligaWa, WHATSAPP } = window.TLA;
  const sesion = crearSesion('tla_panel');

  // Con sesión pero sin tienda (se cortó a la mitad del alta): solo pide los datos de la tienda.
  function verFormulario() {
    const conCuenta = sesion.hay();
    $('datosCuenta').hidden = conCuenta;
    $('email').required = $('pass').required = !conCuenta;
    $('completar').hidden = !conCuenta;
    mostrar('formulario');
  }

  function listo(nombre) {
    if (WHATSAPP) {
      $('avisar').href = ligaWa(WHATSAPP, 'Hola, acabo de registrar mi tienda "' + nombre + '" en teloaparto.');
      $('avisar').hidden = false;
    }
    mostrar('recibida');
  }

  $('f').addEventListener('submit', ev => {
    ev.preventDefault();
    conBoton($('enviar'), $('error'), async () => {
      const wa = $('whatsapp').value.replace(/\D/g, '').replace(/^52(?=\d{10}$)/, '');
      if (wa.length !== 10) { $('error').textContent = 'El WhatsApp debe tener 10 dígitos.'; $('whatsapp').focus(); return; }
      if (!sesion.hay()) {
        const dentro = await sesion.registrar($('email').value.trim(), $('pass').value);
        if (!dentro) { mostrar('confirmar'); return; }
        verFormulario();   // la cuenta ya existe: si falla lo que sigue, no la vuelve a pedir
      }
      await sesion.rpc('registrar_tienda', {
        p_nombre: $('nombre').value, p_giro: $('giro').value, p_contacto: $('contacto').value, p_whatsapp: wa
      });
      listo($('nombre').value.trim());
    });
  });

  $('otraCuenta').addEventListener('click', async () => { await sesion.salir(); verFormulario(); });

  (async () => {
    if (sesion.hay()) {
      try { if (await sesion.rpc('mi_tienda')) { location.replace('panel.html'); return; } }
      catch (e) { /* si la sesión ya no sirve, se muestra el alta normal */ }
    }
    verFormulario();
  })();
})();
