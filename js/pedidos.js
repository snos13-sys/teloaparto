// Pedidos del panel: confirmar, cobrar, entregar y cancelar.
(function () {
  const { $, el, conBoton, ligaWa } = window.TLA;
  const pesos = n => Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: Number(n) % 1 ? 2 : 0 });
  const CAMPOS = () => 'id,numero,estado,pagado,cliente,telefono,domicilio,nota,total,vence,creado,cerrado_en,pedido_items(*)';
  const TABS = {
    nuevos: ['Por confirmar', 'estado=eq.por_confirmar&order=vence', 'No tienes apartados por confirmar.'],
    curso: ['En curso', 'estado=in.(confirmado,entregado)&cerrado_en=is.null&order=creado', 'No tienes pedidos por entregar ni por cobrar.'],
    cerrados: ['Cerrados', 'cerrado_en=not.is.null&order=cerrado_en.desc', 'Todavía no hay pedidos cerrados.']
  };
  const POR_PAGINA = 30;
  let sesion, tienda, tab = 'nuevos', lista = [], hayMas = false, cuentas = { nuevos: 0, curso: 0 }, turno = 0;

  const cuando = iso => new Date(iso).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tienda.zona || undefined });

  // ------------------------------------------------------------ filtros de Cerrados
  const zona = () => tienda.zona || undefined;
  // Hora en que empieza un día ("2026-12-25") en la zona de la tienda, no en la del equipo.
  function empieza(dia) {
    const base = Date.parse(dia + 'T00:00:00Z');
    const reloj = x => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zona(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(x).map(y => [y.type, y.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second); };
    let r = base - (reloj(base) - base);
    r = base - (reloj(r) - r);
    return new Date(r).toISOString();
  }
  const mover = (dia, n) => new Date(Date.parse(dia + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  function rango() {
    const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: zona(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()), mes = hoy.slice(0, 8) + '01';
    const v = $('fFecha').value;
    if (v === 'hoy') return [hoy, hoy];
    if (v === '7') return [mover(hoy, -6), hoy];
    if (v === 'mes') return [mes, hoy];
    if (v === 'pasado') return [mover(mes, -1).slice(0, 8) + '01', mover(mes, -1)];
    if (v === 'otras') return [$('fDesde').value, $('fHasta').value];
    return ['', ''];
  }
  // Solo números: pedido o teléfono. Lo demás: nombre, sin importar acentos.
  function busqueda() {
    const q = $('buscarPedido').value.trim();
    if (!q) return '';
    const n = q.replace(/\D/g, '');
    if (n && /^#?[\d\s()+-]+$/.test(q)) {
      const tel = n.length === 12 && n.startsWith('52') ? n.slice(2) : n, o = [];
      if (n.length < 10) o.push('numero.eq.' + Number(n));
      if (n.length > 3 && q[0] !== '#') o.push('telefono.like.*' + tel + '*');
      return o.length ? '&or=(' + o.join() + ')' : '&numero=eq.0';
    }
    const V = { a: 'aáàäâ', e: 'eéèëê', i: 'iíìïî', o: 'oóòöô', u: 'uúùüû', n: 'nñ' };
    const patron = q.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().replace(/\s+/g, ' ').replace(/[aeioun]/g, c => '[' + V[c] + ']');
    return patron ? '&cliente=imatch.' + encodeURIComponent(patron) : '&numero=eq.0';
  }
  function filtros() {
    if (tab !== 'cerrados') return '';
    const [de, a] = rango();
    return busqueda() + ($('fEstado').value ? '&estado=eq.' + $('fEstado').value : '')
      + (de ? '&cerrado_en=gte.' + empieza(de) : '') + (a ? '&cerrado_en=lt.' + empieza(mover(a, 1)) : '');
  }
  // Cuántos son y cuánto suman los cobrados. Va aparte para no detener la lista.
  async function sumar() {
    const mio = turno, f = filtros(), LOTE = 500;
    if (!f) { $('corte').hidden = true; return; }
    let n = 0, cobrados = 0, centavos = 0, r;
    do {
      r = await sesion.api('/rest/v1/pedidos?select=total,estado&' + TABS.cerrados[1] + ',id' + f + '&limit=' + LOTE + '&offset=' + n);
      if (mio !== turno) return;
      for (const p of r) if (p.estado === 'entregado') { cobrados++; centavos += Math.round(p.total * 100); }
      n += r.length;
    } while (r.length === LOTE);
    $('corte').hidden = !n;
    $('corteN').textContent = n + (n === 1 ? ' pedido' : ' pedidos');
    $('corteTotal').textContent = cobrados ? pesos(centavos / 100) : '';
    $('corteTexto').textContent = cobrados ? cobrados + (cobrados === 1 ? ' entregado y pagado' : ' entregados y pagados') : '';
  }
  async function filtrar() {
    $('avisoPedido').textContent = $('errorPedidos').textContent = '';
    try { if (await cargar()) pintar(); } catch (e) { $('errorPedidos').textContent = e.message; }
  }

  async function cargar(mas) {
    const mio = ++turno, desde = mas ? lista.length : 0;
    const [pagina, abiertos] = await Promise.all([
      sesion.api('/rest/v1/pedidos?select=' + CAMPOS() + '&' + TABS[tab][1] + ',id' + filtros() + '&limit=' + (POR_PAGINA + 1) + '&offset=' + desde),
      sinCerrar()
    ]);
    if (mio !== turno) return false;      // cambió de pestaña mientras cargaba
    hayMas = pagina.length > POR_PAGINA;
    lista = (mas ? lista : []).concat(pagina.slice(0, POR_PAGINA));
    contar(abiertos);
    return true;
  }
  // Los números de las pestañas. El globo de Pedidos solo cuenta los por confirmar, que son los que vencen.
  async function sinCerrar() {
    const r = await sesion.api('/rest/v1/pedidos?select=estado&cerrado_en=is.null');
    const n = (...es) => r.filter(p => es.includes(p.estado)).length;
    return { nuevos: n('por_confirmar'), curso: n('confirmado', 'entregado') };
  }
  function contar(c) {
    cuentas = c;
    $('nPedidos').textContent = c.nuevos;
    $('nPedidos').hidden = !c.nuevos;
  }

  function pintar() {
    $('tabsPedidos').replaceChildren(...Object.entries(TABS).map(([id, [nombre]]) => el('button', { type: 'button', clase: 'tab', 'aria-pressed': String(id === tab),
      onclick: async () => { tab = id; lista = []; $('avisoPedido').textContent = ''; await refrescar(); } }, nombre + (cuentas[id] ? ' (' + cuentas[id] + ')' : ''))));
    $('listaPedidos').replaceChildren(...lista.map(tarjeta));
    $('sinPedidos').hidden = lista.length > 0;
    $('sinPedidos').textContent = filtros() ? 'Ningún pedido cerrado coincide.' : TABS[tab][2];
    $('filtrosPedidos').hidden = tab !== 'cerrados';
    $('quitarFiltros').hidden = !$('buscarPedido').value && !$('fEstado').value && !$('fFecha').value;
    if (tab === 'cerrados') sumar().catch(() => { $('corte').hidden = true; }); else $('corte').hidden = true;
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

    const historial = el('div', { clase: 'recuadro historial', id: 'historial-' + p.id, hidden: true });
    const verHist = el('button', { type: 'button', clase: 'chico ver-historial', 'aria-expanded': 'false', 'aria-controls': historial.id, onclick: async () => {
      const abre = historial.hidden;
      historial.hidden = !abre;
      verHist.setAttribute('aria-expanded', String(abre));
      verHist.textContent = abre ? 'Ocultar' : 'Ver historial';
      if (!abre || historial.childElementCount) return;
      historial.textContent = 'Cargando…';
      try {
        const cs = await sesion.api('/rest/v1/pedido_cambios?select=accion,motivo,hora&pedido_id=eq.' + p.id + '&order=id');
        historial.replaceChildren(el('b', {}, 'Historial'), el('p', {}, cuando(p.creado) + ' · Apartado'), ...cs.map(c => el('p', {}, cuando(c.hora) + ' · ' + ACCION[c.accion] + (c.motivo ? '. ' + c.motivo : ''))),
          estado === 'vencido' ? el('p', {}, cuando(p.vence) + ' · Venció') : '');
      } catch (e) { historial.textContent = e.message; }
    } }, 'Ver historial');

    // Adicional que prende el admin. Solo en curso y entregados: un ticket de algo cancelado parecería una venta.
    const errorTicket = el('p', { clase: 'error-chico', role: 'alert' });
    const ticket = tienda.impresion && ['confirmado', 'entregado'].includes(estado) ? el('button', { type: 'button', clase: 'chico ticket',
      onclick: () => conBoton(ticket, errorTicket, () => window.TLA.impresion.imprimir(p)) }, 'Imprimir ticket') : null;

    principal();
    return el('li', { clase: 'tarjeta pedido' },
      el('header', {}, el('h2', {}, '#' + p.numero + ' ' + (p.cliente || 'Datos borrados')), el('span', { clase: 'etiqueta', 'data-estado': estado }, NOMBRE[estado])),
      el('p', { clase: 'linea suave' }, estado === 'por_confirmar' ? 'Vence ' + cuando(p.vence) : 'Apartado ' + cuando(p.creado)),
      p.cerrado_en ? el('p', { clase: 'linea suave' }, 'Cerrado ' + cuando(p.cerrado_en)) : null,
      el('ul', { clase: 'piezas' }, ...p.pedido_items.sort((a, b) => a.id - b.id).map(i => el('li', {},
        el('span', {}, i.cantidad + ' × ' + i.nombre, el('small', {}, [i.codigo && 'Código ' + i.codigo, [i.color, i.talla].filter(Boolean).join(', ')].filter(Boolean).join(' · ')), i.descuento ? el('span', { clase: 'off' }, i.descuento + '% OFF') : null),
        el('span', { clase: 'importe' }, i.descuento ? el('s', {}, pesos(i.antes * i.cantidad)) : null, el('span', {}, pesos(i.precio * i.cantidad)))))),
      el('p', { clase: 'total' }, el('span', {}, 'Total', ['confirmado', 'entregado', 'cancelado'].includes(estado) && (p.pagado || estado !== 'cancelado')
        ? el('span', { clase: 'etiqueta', 'data-estado': p.pagado ? 'activa' : 'pendiente' }, p.pagado ? 'Pagado' : 'Falta pago') : null), el('b', {}, pesos(p.total))),
      p.domicilio ? el('p', { clase: 'linea' }, el('b', {}, 'Envío: '), p.domicilio) : null,
      p.nota ? el('p', { clase: 'linea' }, el('b', {}, 'Nota: '), p.nota) : null,
      caja,
      el('div', { clase: 'pie-pedido' }, p.telefono ? el('a', { clase: 'boton chico wa', href: ligaWa(p.telefono, texto), target: '_blank', rel: 'noopener', 'aria-label': 'Escribir por WhatsApp al ' + p.telefono }, $('reactivar').querySelector('svg').cloneNode(true), p.telefono) : null, verHist, ticket),
      ticket ? errorTicket : null,
      historial);
  }

  // Avisa de apartados nuevos sin recargar. No repinta si está a media acción.
  async function revisar() {
    if (document.hidden || !sesion || !sesion.hay() || ['pendiente', 'rechazada'].includes(tienda.estado)) return;
    try {
      const c = await sinCerrar();
      const libre = !$('pedidos').hidden && !$('listaPedidos').querySelector('textarea, .pregunta, .historial:not([hidden])');
      if ((c.nuevos !== cuentas.nuevos || c.curso !== cuentas.curso) && libre) { if (await cargar()) pintar(); } else contar(c);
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
      let espera = null;
      $('buscarPedido').addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(filtrar, 350); });
      $('fFecha').addEventListener('change', () => { $('rangoFechas').hidden = $('fFecha').value !== 'otras'; });
      for (const id of ['fEstado', 'fFecha', 'fDesde', 'fHasta']) $(id).addEventListener('change', filtrar);
      $('quitarFiltros').addEventListener('click', () => {
        for (const id of ['buscarPedido', 'fEstado', 'fFecha', 'fDesde', 'fHasta']) $(id).value = '';
        $('rangoFechas').hidden = true;
        filtrar();
      });
      setInterval(revisar, 60000);
      document.addEventListener('visibilitychange', revisar);
    },
    revisar,
    async verLista() { $('avisoPedido').textContent = $('errorPedidos').textContent = ''; await cargar(); pintar(); }
  };
})();
