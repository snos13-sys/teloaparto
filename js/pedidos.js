// Pedidos del panel: confirmar, cobrar, entregar y cancelar.
(function () {
  const { $, el, conBoton, ligaWa } = window.TLA;
  const pesos = n => Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: Number(n) % 1 ? 2 : 0 });
  const CAMPOS = 'id,numero,estado,pagado,cliente,telefono,domicilio,nota,total,vence,creado,cerrado_en,pedido_items(id,nombre,talla,color,precio,cantidad)';
  const TABS = {
    nuevos: ['Por confirmar', 'estado=eq.por_confirmar&order=vence', 'No tienes apartados por confirmar.'],
    curso: ['En curso', 'estado=in.(confirmado,entregado)&cerrado_en=is.null&order=creado', 'No tienes pedidos por entregar ni por cobrar.'],
    cerrados: ['Cerrados', 'cerrado_en=not.is.null&order=cerrado_en.desc', 'Todavía no hay pedidos cerrados.']
  };
  const POR_PAGINA = 30;
  let sesion, tienda, tab = 'nuevos', lista = [], hayMas = false, nuevos = 0, turno = 0;

  const cuando = iso => new Date(iso).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tienda.zona || undefined });

  async function cargar(mas) {
    const mio = ++turno, desde = mas ? lista.length : 0;
    const [pagina, pend] = await Promise.all([
      sesion.api('/rest/v1/pedidos?select=' + CAMPOS + '&' + TABS[tab][1] + '&limit=' + (POR_PAGINA + 1) + '&offset=' + desde),
      sesion.api('/rest/v1/pedidos?select=id&estado=eq.por_confirmar')
    ]);
    if (mio !== turno) return false;      // cambió de pestaña mientras cargaba
    hayMas = pagina.length > POR_PAGINA;
    lista = (mas ? lista : []).concat(pagina.slice(0, POR_PAGINA));
    contar(pend.length);
    return true;
  }
  function contar(n) {
    nuevos = n;
    $('nPedidos').textContent = n;
    $('nPedidos').hidden = !n;
  }

  function pintar() {
    $('tabsPedidos').replaceChildren(...Object.entries(TABS).map(([id, [nombre]]) => el('button', { type: 'button', clase: 'tab', 'aria-pressed': String(id === tab),
      onclick: async () => { tab = id; lista = []; $('avisoPedido').textContent = ''; await refrescar(); } }, nombre + (id === 'nuevos' && nuevos ? ' (' + nuevos + ')' : ''))));
    $('listaPedidos').replaceChildren(...lista.map(tarjeta));
    $('sinPedidos').hidden = lista.length > 0;
    $('sinPedidos').textContent = TABS[tab][2];
    $('masPedidos').hidden = !hayMas;
  }
  async function refrescar(mas) {
    await conBoton($('actualizarPedidos'), $('errorPedidos'), async () => { if (await cargar(mas)) pintar(); });
  }

  const ACCION = { confirmar: 'Confirmado', pagar: 'Pago registrado', entregar: 'Entregado', cancelar: 'Cancelado', quitar_pago: 'Pago quitado' };

  function tarjeta(p) {
    const vencido = p.estado === 'vencido' || (p.estado === 'por_confirmar' && new Date(p.vence) <= new Date());
    const estado = vencido ? 'vencido' : p.estado;
    const NOMBRE = { por_confirmar: 'Por confirmar', confirmado: 'Confirmado', entregado: 'Entregado', cancelado: 'Cancelado', vencido: 'Vencido' };
    const caja = el('div', {});
    const aviso = el('p', { clase: 'error-chico', role: 'alert' });

    async function hacer(accion, pagado, motivo) {
      await sesion.rpc('cambiar_pedido', { p_id: p.id, p_accion: accion, p_pagado: !!pagado, p_motivo: motivo || '' });
      if (await cargar()) pintar();
      $('avisoPedido').textContent = 'Pedido #' + p.numero + ': ' + ACCION[accion].toLowerCase() + '.';
    }
    const boton = (texto, clase, f) => { const b = el('button', { type: 'button', clase, onclick: () => f(b) }, texto); return b; };
    const directo = (texto, clase, ...x) => boton(texto, clase, b => conBoton(b, aviso, () => hacer(...x)));
    const volver = () => boton('Volver', '', principal);
    const poner = (...h) => { aviso.textContent = ''; caja.replaceChildren(...h.filter(Boolean)); const f = caja.querySelector('textarea, button'); if (f) f.focus(); };

    // Pregunta con dos respuestas (ya pagó / todavía no), con motivo si el pedido ya estaba cerrado.
    function preguntar(pregunta, accion, si, no, motivoInicial) {
      const motivo = motivoInicial === undefined ? null : el('textarea', { rows: 2, maxLength: 300, value: motivoInicial });
      const r = (texto, clase, pagado) => boton(texto, clase, b => conBoton(b, aviso, () => hacer(accion, pagado, motivo && motivo.value)));
      poner(el('p', { clase: 'pregunta' }, pregunta), motivo && el('label', {}, 'Motivo', motivo), aviso,
        el('div', { clase: 'botones' }, r(si, 'principal', true), r(no, '', false), volver()));
    }
    function conMotivo(texto, etiqueta, accion, detalle) {
      const motivo = el('textarea', { rows: 2, maxLength: 300, required: true, minLength: 3 });
      const ok = el('button', { clase: 'peligro' }, texto);
      poner(el('form', { onsubmit: ev => { ev.preventDefault(); conBoton(ok, aviso, () => hacer(accion, false, motivo.value)); } },
        detalle ? el('p', { clase: 'pregunta' }, detalle) : null, el('label', {}, etiqueta, motivo), aviso, el('div', { clase: 'botones' }, ok, volver())));
    }
    const regresan = 'Las piezas regresan a tu existencia.' + (p.pagado ? ' Este pedido está pagado: acuerda la devolución del dinero con tu cliente.' : '');

    function principal(b) {
      const bs = [];
      if (estado === 'por_confirmar') {
        bs.push(boton('Confirmar', 'principal', () => preguntar('¿Ya te pagó?', 'confirmar', 'Ya pagó', 'Paga al entregar')));
        bs.push(boton('Cancelar', 'peligro', () => poner(el('p', { clase: 'pregunta' }, '¿Cancelar el apartado? Las piezas quedan disponibles.'), aviso,
          el('div', { clase: 'botones' }, directo('Sí, cancelar', 'peligro', 'cancelar'), volver()))));
      }
      if (estado === 'vencido') bs.push(boton('Confirmar de todos modos', '', () => preguntar('Solo se puede si todavía hay piezas. ¿Ya te pagó?', 'confirmar', 'Ya pagó', 'Paga al entregar', 'Confirmó después del plazo')));
      if (estado === 'confirmado') {
        bs.push(p.pagado ? directo('Marcar entregado', 'principal', 'entregar') : boton('Entregar', 'principal', () => preguntar('¿Te pagó al entregar?', 'entregar', 'Sí, pagado', 'No, queda a deber')));
        if (!p.pagado) bs.push(directo('Ya pagó', '', 'pagar'));
        bs.push(boton('Cancelar', 'peligro', () => conMotivo('Cancelar pedido', 'Motivo', 'cancelar', regresan)));
      }
      if (estado === 'entregado') {
        if (!p.pagado) bs.push(directo('Ya pagó', 'principal', 'pagar'));
        bs.push(boton('Devolución', '', () => conMotivo('Registrar devolución', 'Motivo', 'cancelar', regresan)));
      }
      if (p.pagado && ['entregado', 'cancelado'].includes(estado)) bs.push(boton(estado === 'cancelado' ? 'Ya devolví el dinero' : 'Quitar pago', '', () => conMotivo('Quitar pago', 'Motivo', 'quitar_pago')));
      aviso.textContent = '';
      caja.replaceChildren(el('div', { clase: 'botones' }, ...bs), aviso);
      if (b && caja.querySelector('button')) caja.querySelector('button').focus();
    }

    const texto = 'Hola ' + p.cliente + ', te escribo de ' + tienda.nombre + ' por tu pedido #' + p.numero + ' de ' + pesos(p.total) + '. ' + ({
      por_confirmar: 'Lo tienes apartado hasta el ' + cuando(p.vence) + '. ¿Lo confirmamos?',
      confirmado: p.pagado ? 'Ya quedó confirmado y pagado.' : 'Ya quedó confirmado. Lo pagas al recibirlo.',
      entregado: p.pagado ? 'Gracias por tu compra.' : 'Quedó pendiente el pago.',
      cancelado: 'Se canceló.', vencido: 'Se terminó el plazo del apartado.' })[estado];

    const historial = el('div', { clase: 'suave' });
    const detalles = el('details', { ontoggle: async () => {
      if (!detalles.open || historial.childElementCount) return;
      historial.textContent = 'Cargando…';
      try {
        const cs = await sesion.api('/rest/v1/pedido_cambios?select=accion,motivo,hora&pedido_id=eq.' + p.id + '&order=id');
        historial.replaceChildren(el('p', {}, cuando(p.creado) + ' · Apartado'), ...cs.map(c => el('p', {}, cuando(c.hora) + ' · ' + ACCION[c.accion] + (c.motivo ? '. ' + c.motivo : ''))),
          estado === 'vencido' ? el('p', {}, cuando(p.vence) + ' · Venció') : '');
      } catch (e) { historial.textContent = e.message; }
    } }, el('summary', {}, 'Historial'), historial);

    principal();
    return el('li', { clase: 'tarjeta pedido' },
      el('header', {}, el('h2', {}, '#' + p.numero + ' ' + (p.cliente || 'Datos borrados')), el('span', { clase: 'etiqueta', 'data-estado': estado }, NOMBRE[estado])),
      el('p', { clase: 'linea suave' }, estado === 'por_confirmar' ? 'Vence ' + cuando(p.vence) : 'Apartado ' + cuando(p.creado)),
      el('ul', { clase: 'piezas' }, ...p.pedido_items.sort((a, b) => a.id - b.id).map(i => el('li', {},
        el('span', {}, i.cantidad + ' × ' + i.nombre, el('small', {}, [i.color, i.talla].filter(Boolean).join(', '))), el('span', {}, pesos(i.precio * i.cantidad))))),
      el('p', { clase: 'total' }, el('span', {}, 'Total', ['confirmado', 'entregado', 'cancelado'].includes(estado) && (p.pagado || estado !== 'cancelado')
        ? el('span', { clase: 'etiqueta', 'data-estado': p.pagado ? 'activa' : 'pendiente' }, p.pagado ? 'Pagado' : 'Falta pago') : null), el('b', {}, pesos(p.total))),
      p.domicilio ? el('p', { clase: 'linea' }, el('b', {}, 'Envío: '), p.domicilio) : null,
      p.nota ? el('p', { clase: 'linea' }, el('b', {}, 'Nota: '), p.nota) : null,
      caja,
      el('div', { clase: 'pie-pedido' }, p.telefono ? el('a', { href: ligaWa(p.telefono, texto), target: '_blank', rel: 'noopener' }, 'WhatsApp ' + p.telefono) : null, detalles));
  }

  // Avisa de apartados nuevos sin recargar. No repinta si está a media acción.
  async function revisar() {
    if (document.hidden || !sesion || !sesion.hay() || ['pendiente', 'rechazada'].includes(tienda.estado)) return;
    try {
      const n = (await sesion.api('/rest/v1/pedidos?select=id&estado=eq.por_confirmar')).length;
      const libre = !$('pedidos').hidden && !$('listaPedidos').querySelector('textarea, .pregunta, details[open]');
      if (n !== nuevos && libre) { if (await cargar()) pintar(); } else contar(n);
    } catch (e) { /* se intenta en la siguiente vuelta */ }
  }

  let listo = false;
  window.TLA.pedidos = {
    iniciar(s, t) {
      sesion = s; tienda = t;
      if (listo) return;
      listo = true;
      $('actualizarPedidos').addEventListener('click', () => refrescar());
      $('masPedidos').addEventListener('click', () => refrescar(true));
      setInterval(revisar, 60000);
      document.addEventListener('visibilitychange', revisar);
    },
    revisar,
    async verLista() { $('avisoPedido').textContent = $('errorPedidos').textContent = ''; await cargar(); pintar(); }
  };
})();
