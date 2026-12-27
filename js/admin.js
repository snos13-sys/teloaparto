(function () {
  const { crearSesion, $, el, mostrar, conBoton, fecha, ligaWa, ErrorApi } = window.TLA;
  const sesion = crearSesion('tla_admin');
  const NOMBRES = { pendiente: 'Pendiente', prueba: 'En prueba', activa: 'Activa', suspendida: 'Suspendida', rechazada: 'Rechazada' };
  let factor = null, planes = [], datos = new Map();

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
      planes = await sesion.api('/rest/v1/planes?select=*&order=id');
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
    const [tiendas, nums] = await Promise.all([sesion.rpc('admin_tiendas'), sesion.rpc('admin_datos')
      .catch(e => { if (e.codigo === 'PGRST202') return []; throw e; })]);     // sin el SQL 07 todavía no hay datos
    datos = new Map(nums.map(d => [d.id, d]));
    const urge = t => (t.estado !== 'suspendida' && t.vence && faltan(t.vence) <= 5 ? 0 : 1);
    const pend = tiendas.filter(t => t.estado === 'pendiente');
    const resto = tiendas.filter(t => t.estado !== 'pendiente').sort((a, b) => urge(a) - urge(b));
    $('nPend').textContent = pend.length;
    $('nTiendas').textContent = resto.length;
    $('solicitudes').replaceChildren(...(pend.length ? pend.map(tarjeta) : [el('p', { clase: 'suave' }, 'No hay solicitudes pendientes.')]));
    $('tiendas').replaceChildren(...(resto.length ? resto.map(tarjeta) : [el('p', { clase: 'suave' }, 'Todavía no hay tiendas.')]));
    pintarBorradas();
    mostrar('portal');
  }

  // Solo si la base ya tiene el SQL 21. Si falla, el portal sigue igual.
  async function pintarBorradas() {
    if (![...datos.values()].some(d => 'cerrada_en' in d) && datos.size) return;
    try {
      const b = await sesion.rpc('admin_borradas');
      $('borradas').hidden = !b.length;
      $('nBorradas').textContent = b.length;
      $('listaBorradas').replaceChildren(...b.map(x => el('li', {}, x.nombre + ' (carpeta ' + x.tienda_id + '), ' + new Date(x.borrada_en).toLocaleDateString('es-MX', { dateStyle: 'medium' }) + '. ' + x.motivo)));
    } catch (e) { $('borradas').hidden = true; }
  }

  // Los datos de una tienda cerrada se conservan 90 días. Es solo un aviso: nada se borra solo.
  function desdeBorrar(d) {
    const f = new Date(d.cerrada_en);
    f.setDate(f.getDate() + 90);
    return f.toLocaleDateString('sv-SE');
  }

  // ------------------------------------------------------------ página propia de cada tienda (<dirección>/index.html)
  // La arma la función publicar-tienda de Supabase. avisos guarda cómo salió, para enseñarlo al volver a pintar.
  const avisos = new Map();
  const TARDA = 'Lista. Tarda unos minutos en verse.';
  async function pagina(datos) {
    try { return await sesion.api('/functions/v1/publicar-tienda', { metodo: 'POST', datos }); }
    catch (e) {
      if (e.estado === 404) throw new ErrorApi('Falta poner la función publicar-tienda en Supabase.', e.codigo, 404);
      throw e;
    }
  }
  const tienePagina = slug => fetch(slug + '/index.html', { method: 'HEAD', cache: 'no-store' }).then(r => r.ok, () => false);
  // Lo de la tienda ya quedó guardado: si la página falla, solo se avisa y se puede repetir.
  async function sinDetener(id, datos) {
    try { await pagina(datos); avisos.set(id, { texto: datos.accion === 'eliminar' ? 'Quitada. Tarda unos minutos.' : TARDA }); }
    catch (e) { avisos.set(id, { error: 'La tienda quedó guardada, pero su página no se actualizó. ' + (e instanceof ErrorApi ? e.message : 'Algo falló.') }); }
  }

  const faltan = f => Math.round((new Date(f + 'T00:00') - new Date(new Date().toDateString())) / 864e5);
  const plazo = f => { const n = faltan(f); return n < 0 ? 'Venció' : n === 0 ? 'Vence hoy' : n <= 5 ? 'Faltan ' + n + (n === 1 ? ' día' : ' días') : ''; };

  const dato = (nombre, valor) => el('div', { clase: 'dato' }, el('dt', {}, nombre), el('dd', {}, valor));

  function ligaTienda(slug) {
    const url = 'https://teloaparto.com.mx/' + slug;
    const copiar = el('button', { type: 'button', onclick: async () => {
      try { await navigator.clipboard.writeText(url); copiar.textContent = 'Copiada'; }
      catch (e) { copiar.textContent = 'No se pudo copiar'; }
      setTimeout(() => { copiar.textContent = 'Copiar liga'; }, 2000);
    } }, 'Copiar liga');
    return el('div', {}, el('a', { href: url, target: '_blank', rel: 'noopener' }, url.slice(8)), el('div', { clase: 'botones' }, copiar));
  }

  const miles = n => n.toLocaleString('es-MX');
  // Los precios y las fotos solo salen si la base ya tiene el SQL 18.
  const opcionPlan = p => el('option', { value: p.id }, p.nombre + (p.precio_mes ? ', $' + Number(p.precio_mes) : '') + ' (' + miles(p.max_productos) + ' productos' + (p.max_fotos_tienda ? ', ' + miles(p.max_fotos_tienda) + ' fotos' : '') + ')');

  function tarjeta(t) {
    const plan = planes.find(p => p.id === t.plan_id);
    const aprobada = !['pendiente', 'rechazada'].includes(t.estado);
    const d = datos.get(t.id), avisoPlazo = aprobada && t.vence && t.estado !== 'suspendida' ? plazo(t.vence) : '';
    const aviso = avisos.get(t.id) || {}, estadoPagina = el('span', {}, aviso.texto || '…');
    if (aprobada && !aviso.texto) tienePagina(t.slug).then(si => { estadoPagina.textContent = si ? 'Publicada' : t.estado === 'suspendida' ? 'Sin página, está suspendida' : 'Falta publicarla'; });
    const ficha = el('dl', {},
      dato('Giro', t.giro), dato('Contacto', t.contacto), dato('Correo', t.correo),
      dato('WhatsApp', el('a', { href: ligaWa(t.whatsapp, 'Hola ' + t.contacto + ', te escribo de teloaparto por tu tienda "' + t.nombre + '".'), target: '_blank', rel: 'noopener' }, t.whatsapp)),
      dato('Solicitud', new Date(t.creado).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })),
      dato('Dirección', aprobada ? ligaTienda(t.slug) : '/' + t.slug),
      dato('Carpeta de fotos', t.id),      // en Storage, bucket fotos
      aprobada && plan ? dato('Plan', plan.nombre) : null,
      aprobada && t.vence ? dato('Vence', el('span', {}, fecha(t.vence) + ' ', avisoPlazo ? el('span', { clase: 'etiqueta', 'data-estado': faltan(t.vence) < 0 ? 'suspendida' : 'pendiente' }, avisoPlazo) : null)) : null,
      aprobada && d ? dato('Productos', d.productos + (plan ? ' de ' + miles(plan.max_productos) : '')) : null,
      aprobada && d ? dato('Pedidos', d.pedidos_30 + ' en 30 días' + (d.ultimo_pedido ? '. Último: ' + new Date(d.ultimo_pedido).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : '')) : null,
      aprobada && d && 'reportes' in d ? dato('Reportes', d.reportes ? 'Activados' : 'Apagados') : null,
      aprobada && d && 'impresion' in d ? dato('Impresión', d.impresion ? 'Activada' : 'Apagada') : null,
      aprobada ? dato('Página', estadoPagina) : null,
      d && d.cerrada_en ? dato('Borrar', faltan(desdeBorrar(d)) > 0 ? 'Se puede borrar desde el ' + fecha(desdeBorrar(d)) : 'Ya pasaron los 90 días') : null,
      t.notas ? dato('Notas', t.notas) : null,
      t.motivo ? dato('Motivo', t.motivo) : null);
    const caja = el('article', { clase: 'tarjeta' },
      el('header', {}, el('h3', {}, t.nombre), el('span', { clase: 'etiqueta', 'data-estado': t.estado }, NOMBRES[t.estado])), ficha);
    caja.append(acciones(t, aprobada));
    return caja;
  }

  function acciones(t, aprobada) {
    const caja = el('div', {});
    const cerrar = () => caja.replaceChildren(botones, avisoRep);
    const pausa = t.estado === 'suspendida', fallo = (avisos.get(t.id) || {}).error;
    const pag = el('button', { type: 'button', onclick: () => conBoton(pag, avisoRep, async () => {
      await pagina(pausa ? { accion: 'eliminar', id: t.id } : { accion: 'publicar', ids: [t.id] });
      avisos.set(t.id, { texto: pausa ? 'Quitada. Tarda unos minutos.' : TARDA });
      await listar();
    }) }, pausa ? 'Quitar página' : fallo ? 'Reintentar página' : 'Actualizar página');
    // Suspendida no debe tener página: el botón solo sale si se quedó una.
    if (pausa && !fallo) { pag.hidden = true; if (!avisos.has(t.id)) tienePagina(t.slug).then(si => { pag.hidden = !si; }); }
    const d = datos.get(t.id), avisoRep = el('p', { clase: 'error-rep', role: 'alert' }, (avisos.get(t.id) || {}).error);
    // Adicionales por tienda: solo salen si la base ya los tiene.
    const adicional = (clave, texto) => {
      if (!(aprobada && d && clave in d)) return null;
      const b = el('button', { type: 'button', onclick: () => conBoton(b, avisoRep, async () => { await sesion.rpc('admin_' + clave, { p_id: t.id, p_activo: !d[clave] }); await listar(); }) }, (d[clave] ? 'Apagar ' : 'Activar ') + texto);
      return b;
    };
    const quitar = d && d.cerrada_en ? el('button', { type: 'button', clase: 'peligro', onclick: () => conBoton(quitar, avisoRep, borrar) }, 'Borrar tienda') : null;
    const botones = aprobada ? el('div', { clase: 'botones' },
      el('button', { type: 'button', onclick: editar }, 'Editar'), adicional('reportes', 'reportes'), adicional('impresion', 'impresión'), pag,
      el('button', { type: 'button', onclick: mandarCodigo }, 'Mandar código de contraseña'),
      t.estado === 'suspendida' ? el('button', { type: 'button', clase: 'principal', onclick: () => cambiar('activa') }, 'Reactivar')
        : el('button', { type: 'button', clase: 'peligro', onclick: () => cambiar('suspendida') }, 'Suspender'), quitar) : el('div', { clase: 'botones' },
      el('button', { type: 'button', clase: 'principal', onclick: aprobar }, 'Aprobar'),
      t.estado === 'pendiente' ? el('button', { type: 'button', clase: 'peligro', onclick: rechazar }, 'Rechazar') : null, quitar);

    // El admin nunca ve ni escoge la contraseña: el dueño recibe un código y pone la suya en el panel.
    function mandarCodigo() {
      const aviso = el('p', { clase: 'error', role: 'alert' });
      const ok = el('button', { type: 'button', clase: 'principal', onclick: () => conBoton(ok, aviso, async () => {
        await sesion.pedirCodigo(t.correo);
        caja.replaceChildren(
          el('p', { role: 'status' }, 'Código enviado a ' + t.correo + '. Avísale para que lo use pronto, porque vence.'),
          el('div', { clase: 'botones' },
            el('a', { clase: 'boton', target: '_blank', rel: 'noopener', href: ligaWa(t.whatsapp, 'Hola ' + t.contacto + ', te mandamos un código a ' + t.correo + ' para cambiar la contraseña de tu tienda. Entra a https://teloaparto.com.mx/panel, dale "Olvidé mi contraseña" y luego "Ya tengo un código". Revisa también en spam.') }, 'Avisarle por WhatsApp'),
            el('button', { type: 'button', onclick: cerrar }, 'Volver')));
      }) }, 'Mandar código');
      caja.replaceChildren(
        el('p', {}, 'Le llega un código a ' + t.correo + ' para que ponga una contraseña nueva. La actual sigue sirviendo hasta que la cambie.'),
        aviso, el('div', { clase: 'botones' }, ok, el('button', { type: 'button', onclick: cerrar }, 'Volver')));
    }

    function formulario(campos, texto, clase, enviar) {
      const aviso = el('p', { clase: 'error', role: 'alert' });
      const ok = el('button', { type: 'submit', clase }, texto);
      caja.replaceChildren(el('form', {
        onsubmit: ev => { ev.preventDefault(); conBoton(ok, aviso, async () => { await enviar(); await listar(); }); }
      }, ...campos, aviso, el('div', { clase: 'botones' }, ok, el('button', { type: 'button', onclick: cerrar }, 'Volver'))));
    }

    async function guardar(c) {
      await sesion.rpc('admin_guardar', { p_id: t.id, p_estado: t.estado, p_plan: t.plan_id, p_vence: t.vence, p_notas: t.notas || '', ...c });
      const ahora = (c.p_estado || t.estado) === 'suspendida';
      if (ahora !== (t.estado === 'suspendida')) await sinDetener(t.id, ahora ? { accion: 'eliminar', id: t.id } : { accion: 'publicar', ids: [t.id] });
    }

    function cambiar(estado) {
      const no = estado === 'suspendida';
      formulario([el('p', {}, no ? 'Deja de recibir pedidos nuevos. El dueño sigue entrando y puede terminar los que ya tiene.' : 'Vuelve a recibir pedidos y queda como activa.')],
        no ? 'Suspender tienda' : 'Reactivar tienda', no ? 'peligro' : 'principal', () => guardar({ p_estado: estado }));
    }

    function editar() {
      const estado = el('select', {}, ...['prueba', 'activa', 'suspendida'].map(x => el('option', { value: x }, NOMBRES[x])));
      const plan = el('select', {}, ...planes.map(opcionPlan));
      const vence = el('input', { type: 'date', value: t.vence || '' });
      const notas = el('textarea', { rows: 3, maxLength: 1000, value: t.notas || '' });
      estado.value = t.estado; plan.value = t.plan_id;
      const avisoPlan = el('p', { clase: 'suave', role: 'status' });
      plan.onchange = () => {
        const p = planes.find(x => x.id === Number(plan.value)), d = datos.get(t.id);
        if (!p || p.id === t.plan_id || !('reportes' in p)) return avisoPlan.replaceChildren();
        avisoPlan.textContent = (p.reportes ? 'Al guardar se activan Reportes e Impresión.' : 'Al guardar se apagan Reportes e Impresión. Si le vas a dejar alguno, actívalo después.')
          + (d && d.productos > p.max_productos ? ' Tiene ' + miles(d.productos) + ' productos: los conserva, pero no podrá agregar más.' : '');
      };
      const mes = el('button', { type: 'button', onclick: () => {
        const base = vence.value && faltan(vence.value) > 0 ? new Date(vence.value + 'T12:00') : new Date();
        const dia = base.getDate();
        base.setMonth(base.getMonth() + 1);
        if (base.getDate() !== dia) base.setDate(0);          // 31 de enero + 1 mes = fin de febrero
        vence.value = base.toLocaleDateString('sv-SE');
      } }, 'Sumar un mes');
      formulario([el('label', {}, 'Estado', estado), el('label', {}, 'Plan', plan), avisoPlan, el('label', {}, 'Vence', vence), el('div', { clase: 'botones' }, mes), el('label', {}, 'Notas (solo las ves tú)', notas)],
        'Guardar', 'principal', () => guardar({ p_estado: estado.value, p_plan: Number(plan.value), p_vence: vence.value || null, p_notas: notas.value }));
      estado.focus();
    }

    // Primero la página, luego las fotos y al final los datos: si algo falla a la mitad, la tienda sigue aquí para repetirlo.
    async function borrar() {
      const v = await sesion.rpc('admin_ver_borrado', { p_id: t.id });
      const cosas = (n, una, varias) => miles(n) + ' ' + (n === 1 ? una : varias);
      const antes = faltan(desdeBorrar(d)) > 0;
      const nombre = el('input', { required: true, autocomplete: 'off', autocapitalize: 'none', spellcheck: false });
      const motivo = el('input', { required: true, minLength: 3, maxLength: 300, autocomplete: 'off' });
      const va = el('p', { clase: 'suave', role: 'status' }), aviso = el('p', { clase: 'error', role: 'alert' });
      const ok = el('button', { type: 'submit', clase: 'peligro' }, 'Borrar para siempre');
      const volver = el('button', { type: 'button', onclick: cerrar }, 'Volver');
      caja.replaceChildren(el('form', { onsubmit: ev => {
        ev.preventDefault();
        conBoton(ok, aviso, async () => {
          if (nombre.value.trim().toLowerCase() !== t.nombre.trim().toLowerCase()) { nombre.focus(); throw new ErrorApi('El nombre no coincide. Escríbelo como sale arriba.'); }
          if (motivo.value.trim().length < 3) { motivo.focus(); throw new ErrorApi('Escribe el motivo.'); }
          volver.disabled = true;
          try {
            va.textContent = 'Borrando…';
            if (await tienePagina(t.slug)) await pagina({ accion: 'eliminar', id: t.id });
            const rutas = (await sesion.rpc('admin_ver_borrado', { p_id: t.id })).archivos;
            for (let i = 0; i < rutas.length; i += 200) {
              va.textContent = 'Borrando fotos: ' + miles(i) + ' de ' + miles(rutas.length) + ' archivos…';
              await sesion.api('/storage/v1/object/fotos', { metodo: 'DELETE', datos: { prefixes: rutas.slice(i, i + 200) } });
            }
            va.textContent = 'Borrando los datos…';
            await sesion.rpc('admin_borrar_tienda', { p_id: t.id, p_nombre: nombre.value, p_motivo: motivo.value });
          } catch (e) { va.textContent = 'No se terminó de borrar. Vuelve a intentarlo.'; throw e; }
          finally { volver.disabled = false; }
          avisos.delete(t.id);
          await listar();
          $('avisoBorrada').textContent = 'Se borró la tienda ' + t.nombre + '.';
          $('avisoBorrada').scrollIntoView({ block: 'center' });
        });
      } },
        el('p', {}, el('b', {}, 'Esto no se puede deshacer.'), ' Se borran para siempre:'),
        el('ul', {},
          el('li', {}, cosas(v.productos, 'producto', 'productos') + ' con sus existencias'),
          el('li', {}, cosas(v.pedidos, 'pedido', 'pedidos') + ' y los reportes de ventas'),
          el('li', {}, cosas(v.fotos, 'foto', 'fotos') + ' de productos, el logo y la portada (carpeta ' + t.id + ')'),
          el('li', {}, 'La cuenta con la que entra ' + t.correo)),
        v.abiertos ? el('p', { clase: 'error' }, 'Ojo: tiene ' + cosas(v.abiertos, 'pedido sin terminar', 'pedidos sin terminar') + '.') : null,
        antes ? el('p', { clase: 'error' }, 'Todavía no pasan los 90 días. Bórrala antes solo si el dueño lo pidió o si es una prueba.') : null,
        el('label', {}, 'Escribe el nombre de la tienda: ' + t.nombre, nombre),
        el('label', {}, 'Motivo ', el('small', {}, '(queda en el registro; sin datos personales)'), motivo),
        va, aviso, el('div', { clase: 'botones' }, ok, volver)));
      nombre.focus();
    }

    function aprobar() {
      const slug = el('input', { value: t.slug, required: true, minLength: 3, maxLength: 40, autocapitalize: 'none', spellcheck: false });
      const plan = el('select', {}, ...planes.map(opcionPlan));
      const dias = el('input', { type: 'number', value: 30, min: 1, max: 365, required: true, inputMode: 'numeric' });
      formulario([el('label', {}, 'Dirección: teloaparto.com.mx/', slug), el('label', {}, 'Plan', plan), el('label', {}, 'Días de prueba', dias)],
        'Aprobar tienda', 'principal',
        async () => {
          await sesion.rpc('admin_aprobar', { p_id: t.id, p_plan: Number(plan.value), p_dias: Number(dias.value), p_slug: slug.value });
          await sinDetener(t.id, { accion: 'publicar', ids: [t.id] });
        });
      slug.focus();
    }

    function rechazar() {
      const motivo = el('textarea', { required: true, minLength: 3, maxLength: 300, rows: 2 });
      formulario([el('label', {}, 'Motivo (lo ve el dueño)', motivo)], 'Rechazar solicitud', 'peligro',
        async () => {
          await sesion.rpc('admin_rechazar', { p_id: t.id, p_motivo: motivo.value });
          if (await tienePagina(t.slug)) await sinDetener(t.id, { accion: 'eliminar', id: t.id });
        });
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
  $('actualizar').addEventListener('click', () => { avisos.clear(); $('avisoTodas').textContent = ''; $('errorTodas').textContent = ''; abrir(); });
  $('todas').addEventListener('click', () => conBoton($('todas'), $('errorTodas'), async () => {
    $('avisoTodas').textContent = 'Actualizando…';
    try {
      const r = await pagina({ accion: 'publicar' });
      $('avisoTodas').textContent = r.cambios ? 'Listo. Los cambios tardan unos minutos en verse.' : 'Todas estaban al día.';
      $('errorTodas').textContent = r.problemas.join(' ');
    } catch (e) { $('avisoTodas').textContent = ''; throw e; }
  }));
  $('reintentar').addEventListener('click', abrir);

  abrir();
})();
