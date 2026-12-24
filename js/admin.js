(function () {
  const { crearSesion, $, el, mostrar, conBoton, fecha, ligaWa } = window.TLA;
  const sesion = crearSesion('tla_admin');
  const NOMBRES = { pendiente: 'Pendiente', prueba: 'En prueba', activa: 'Activa', suspendida: 'Suspendida', rechazada: 'Rechazada' };
  let factor = null, planes = [];

  async function abrir() {
    if (!sesion.hay()) { mostrar('entrar'); return; }
    mostrar('cargando');
    try {
      if (!(await sesion.rpc('soy_admin'))) {
        await sesion.salir();
        $('error').textContent = 'Esta cuenta no es de administrador.';
        mostrar('entrar');
        return;
      }
      if (sesion.nivel() !== 'aal2') { await pedirCodigo(); return; }
      planes = await sesion.api('/rest/v1/planes?select=id,nombre,max_productos&order=id');
      await listar();
    } catch (e) {
      if (e.codigo === 'sin_sesion') { $('error').textContent = e.message; mostrar('entrar'); return; }
      $('errorCarga').textContent = e.message || 'Algo falló.';
      mostrar('fallo');
    }
  }

  // Si ya hay app de códigos registrada pide el código; si no, enseña el QR para registrarla.
  async function pedirCodigo() {
    const u = await sesion.api('/auth/v1/user');
    const totp = (u.factors || []).filter(f => f.factor_type === 'totp');
    const listo = totp.find(f => f.status === 'verified');
    $('alta2fa').hidden = !!listo;
    if (listo) factor = listo.id;
    else {
      for (const f of totp) await sesion.api('/auth/v1/factors/' + f.id, { metodo: 'DELETE' });
      const n = await sesion.api('/auth/v1/factors', { metodo: 'POST', datos: { factor_type: 'totp', friendly_name: 'teloaparto admin' } });
      factor = n.id;
      const qr = n.totp.qr_code;
      $('qr').src = qr.startsWith('data:') ? qr : 'data:image/svg+xml;utf8,' + encodeURIComponent(qr);
      $('secreto').textContent = n.totp.secret;
    }
    $('codigo').value = '';
    mostrar('dosPasos');
    $('codigo').focus();
  }

  async function listar() {
    const tiendas = await sesion.rpc('admin_tiendas');
    const pend = tiendas.filter(t => t.estado === 'pendiente');
    const resto = tiendas.filter(t => t.estado !== 'pendiente');
    $('nPend').textContent = pend.length;
    $('nTiendas').textContent = resto.length;
    $('solicitudes').replaceChildren(...(pend.length ? pend.map(tarjeta) : [el('p', { clase: 'suave' }, 'No hay solicitudes pendientes.')]));
    $('tiendas').replaceChildren(...(resto.length ? resto.map(tarjeta) : [el('p', { clase: 'suave' }, 'Todavía no hay tiendas.')]));
    mostrar('portal');
  }

  const dato = (nombre, valor) => el('div', { clase: 'dato' }, el('dt', {}, nombre), el('dd', {}, valor));

  function tarjeta(t) {
    const plan = planes.find(p => p.id === t.plan_id);
    const aprobada = !['pendiente', 'rechazada'].includes(t.estado);
    const datos = el('dl', {},
      dato('Giro', t.giro), dato('Contacto', t.contacto), dato('Correo', t.correo),
      dato('WhatsApp', el('a', { href: ligaWa(t.whatsapp, 'Hola ' + t.contacto + ', te escribo de teloaparto por tu tienda "' + t.nombre + '".'), target: '_blank', rel: 'noopener' }, t.whatsapp)),
      dato('Solicitud', new Date(t.creado).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })),
      dato('Dirección', '/' + t.slug),
      aprobada && plan ? dato('Plan', plan.nombre) : null,
      aprobada && t.vence ? dato('Vence', fecha(t.vence)) : null,
      t.motivo ? dato('Motivo', t.motivo) : null);
    const caja = el('article', { clase: 'tarjeta' },
      el('header', {}, el('h3', {}, t.nombre), el('span', { clase: 'etiqueta', 'data-estado': t.estado }, NOMBRES[t.estado])), datos);
    if (!aprobada) caja.append(acciones(t));
    return caja;
  }

  function acciones(t) {
    const caja = el('div', {});
    const cerrar = () => caja.replaceChildren(botones);
    const botones = el('div', { clase: 'botones' },
      el('button', { type: 'button', clase: 'principal', onclick: aprobar }, 'Aprobar'),
      t.estado === 'pendiente' ? el('button', { type: 'button', clase: 'peligro', onclick: rechazar }, 'Rechazar') : null);

    function formulario(campos, texto, clase, enviar) {
      const aviso = el('p', { clase: 'error', role: 'alert' });
      const ok = el('button', { type: 'submit', clase }, texto);
      caja.replaceChildren(el('form', {
        onsubmit: ev => { ev.preventDefault(); conBoton(ok, aviso, async () => { await enviar(); await listar(); }); }
      }, ...campos, aviso, el('div', { clase: 'botones' }, ok, el('button', { type: 'button', onclick: cerrar }, 'Volver'))));
    }

    function aprobar() {
      const slug = el('input', { value: t.slug, required: true, minLength: 3, maxLength: 40, autocapitalize: 'none', spellcheck: false });
      const plan = el('select', {}, ...planes.map(p => el('option', { value: p.id }, p.nombre + ' (hasta ' + p.max_productos + ' productos)')));
      const dias = el('input', { type: 'number', value: 30, min: 1, max: 365, required: true, inputMode: 'numeric' });
      formulario([el('label', {}, 'Dirección: teloaparto.com.mx/', slug), el('label', {}, 'Plan', plan), el('label', {}, 'Días de prueba', dias)],
        'Aprobar tienda', 'principal',
        () => sesion.rpc('admin_aprobar', { p_id: t.id, p_plan: Number(plan.value), p_dias: Number(dias.value), p_slug: slug.value }));
      slug.focus();
    }

    function rechazar() {
      const motivo = el('textarea', { required: true, minLength: 3, maxLength: 300, rows: 2 });
      formulario([el('label', {}, 'Motivo (lo ve el dueño)', motivo)], 'Rechazar solicitud', 'peligro',
        () => sesion.rpc('admin_rechazar', { p_id: t.id, p_motivo: motivo.value }));
      motivo.focus();
    }

    cerrar();
    return caja;
  }

  $('f').addEventListener('submit', ev => {
    ev.preventDefault();
    conBoton($('btnEntrar'), $('error'), async () => {
      await sesion.entrar($('email').value.trim(), $('pass').value);
      $('pass').value = '';
      await abrir();
    });
  });
  $('fCodigo').addEventListener('submit', ev => {
    ev.preventDefault();
    conBoton($('btnCodigo'), $('errorCodigo'), async () => {
      const code = $('codigo').value.replace(/\D/g, '');
      const c = await sesion.api('/auth/v1/factors/' + factor + '/challenge', { metodo: 'POST', datos: {} });
      sesion.poner(await sesion.api('/auth/v1/factors/' + factor + '/verify', { metodo: 'POST', datos: { challenge_id: c.id, code } }));
      await abrir();
    });
  });
  document.querySelectorAll('[data-salir]').forEach(b => b.addEventListener('click', async () => { await sesion.salir(); location.reload(); }));
  $('actualizar').addEventListener('click', abrir);
  $('reintentar').addEventListener('click', abrir);

  abrir();
})();
