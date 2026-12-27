(function () {
  const { crearSesion, $, mostrar, conBoton, ligaWa, WHATSAPP, TERMINOS } = window.TLA;
  const sesion = crearSesion('tla_panel');

  // Con sesión pero sin tienda (se cortó a la mitad del alta): solo pide los datos de la tienda.
  function verFormulario() {
    $('filaTerminos').hidden = !TERMINOS;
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

  async function solicitar(datos) {
    await sesion.rpc('registrar_tienda', datos);
    guardarPendiente(null);
    listo(datos.p_nombre.trim());
  }

  // Mientras busca el código en su correo, el celular puede recargar la página: se guarda lo que escribió, menos la contraseña.
  const PENDIENTE = 'tla_alta';
  function pendiente() { try { return JSON.parse(sessionStorage.getItem(PENDIENTE)); } catch (e) { return null; } }
  function guardarPendiente(p) {
    try { if (p) sessionStorage.setItem(PENDIENTE, JSON.stringify(p)); else sessionStorage.removeItem(PENDIENTE); } catch (e) { /* sin almacenamiento */ }
  }

  let clave = '', confirmada = null;      // confirmada: el código ya se usó y falta guardar la contraseña
  function verConfirmar(correo, pass) {
    clave = pass; confirmada = null;
    $('conf-email').value = correo;
    $('conf-codigo').value = $('conf-pass').value = '';
    $('confCorreo').hidden = !!correo; $('conf-email').required = !correo;
    $('confPass').hidden = !!pass; $('conf-pass').required = !pass;
    $('confCodigo').hidden = false; $('conf-codigo').required = true; $('otroCodigo').hidden = false;
    $('errorConfirmar').textContent = '';
    $('confAviso').textContent = correo ? 'Te mandamos un código a ' + correo + '. Escríbelo aquí para enviar tu solicitud. Revisa también en spam.'
      : 'Escribe tu correo y el código que te mandamos. Si ya no lo tienes, pide otro.';
    mostrar('confirmar');
  }

  $('fConfirmar').addEventListener('submit', ev => {
    ev.preventDefault();
    conBoton($('btnConfirmar'), $('errorConfirmar'), async () => {
      if (!sesion.hay()) {
        if (!confirmada) {
          const codigo = $('conf-codigo').value.replace(/\D/g, '');
          if (codigo.length < 6) { $('errorConfirmar').textContent = 'Escribe el código completo, como viene en el correo.'; $('conf-codigo').focus(); return; }
          confirmada = await sesion.confirmarCorreo($('conf-email').value.trim(), codigo);
          $('confCodigo').hidden = $('otroCodigo').hidden = true; $('conf-codigo').required = false;
          $('confAviso').textContent = 'Tu correo quedó confirmado.';
        }
        try { await sesion.ponerContrasena(confirmada, clave || $('conf-pass').value); }
        catch (e) {      // por ejemplo, muy débil: que escriba otra
          clave = ''; $('confPass').hidden = false; $('conf-pass').required = true;
          throw e;
        }
      }
      const p = pendiente();
      verFormulario();      // si falla la solicitud, solo faltan los datos de la tienda
      if (!p) return;
      llenar(p.datos);
      try { await solicitar(p.datos); } catch (e) { $('error').textContent = e.message; }
    });
  });
  $('otroCodigo').addEventListener('click', () => {
    if (!$('conf-email').reportValidity()) return;
    conBoton($('otroCodigo'), $('errorConfirmar'), async () => {
      await sesion.otroRegistro($('conf-email').value.trim());
      $('confAviso').textContent = 'Te mandamos otro código a ' + $('conf-email').value.trim() + '. Usa el más nuevo.';
    });
  });
  $('volverAlta').addEventListener('click', () => {
    const p = pendiente();
    guardarPendiente(null);
    verFormulario();
    if (p) { llenar(p.datos); if (!sesion.hay()) $('email').value = p.correo; }
  });

  function llenar(d) { $('nombre').value = d.p_nombre; $('giro').value = d.p_giro; $('contacto').value = d.p_contacto; $('whatsapp').value = d.p_whatsapp; $('acepto').checked = !!TERMINOS && d.p_terminos === TERMINOS; }

  $('f').addEventListener('submit', ev => {
    ev.preventDefault();
    conBoton($('enviar'), $('error'), async () => {
      const wa = $('whatsapp').value.replace(/\D/g, '').replace(/^52(?=\d{10}$)/, '');
      if (wa.length !== 10) { $('error').textContent = 'El WhatsApp debe tener 10 dígitos.'; $('whatsapp').focus(); return; }
      if (TERMINOS && !$('acepto').checked) { $('error').textContent = 'Para crear tu tienda, acepta los términos del servicio.'; $('acepto').focus(); return; }
      const datos = { p_nombre: $('nombre').value, p_giro: $('giro').value, p_contacto: $('contacto').value, p_whatsapp: wa, ...(TERMINOS ? { p_terminos: TERMINOS } : {}) };
      if (!sesion.hay()) {
        const correo = $('email').value.trim();
        const dentro = await sesion.registrar(correo, $('pass').value);
        if (!dentro) { guardarPendiente({ correo, datos }); verConfirmar(correo, $('pass').value); return; }
        verFormulario();   // la cuenta ya existe: si falla lo que sigue, no la vuelve a pedir
      }
      await solicitar(datos);
    });
  });

  $('otraCuenta').addEventListener('click', async () => { guardarPendiente(null); await sesion.salir(); verFormulario(); });

  (async () => {
    if (sesion.hay()) {
      try { if (await sesion.rpc('mi_tienda')) { location.replace('panel.html'); return; } }
      catch (e) { /* si la sesión ya no sirve, se muestra el alta normal */ }
    }
    const p = !sesion.hay() && pendiente();
    if (p) verConfirmar(p.correo, '');
    else if (!sesion.hay() && location.hash === '#confirmar') verConfirmar('', '');
    else verFormulario();
  })();
})();
