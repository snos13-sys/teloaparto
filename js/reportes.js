// Reportes de ventas: cortes diarios ya guardados más lo de hoy en vivo.
(function () {
  const { $, el, ErrorApi } = window.TLA;
  const pesos = n => Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: Math.round(n * 100) % 100 ? 2 : 0, maximumFractionDigits: 2 });
  const corto = n => { const a = Math.abs(n), s = n < 0 ? '-$' : '$'; return a >= 1e6 ? s + +(a / 1e6).toFixed(1) + ' M' : a >= 1e4 ? s + +(a / 1e3).toFixed(1) + ' mil' : s + a.toLocaleString('es-MX'); };
  const cuantos = (n, uno, varios) => n.toLocaleString('es-MX') + ' ' + (n === 1 ? uno : varios);
  const redondo = n => Math.round(n * 100) / 100;
  const JUNTAR = { producto: 'Producto', talla: 'Talla', color: 'Color' };
  let sesion, tienda, datos = null, periodo = null, por = 'producto', todos = false, turno = 0, listo = false;

  // ------------------------------------------------------------ fechas ("2026-12-25"), en la zona de la tienda
  const aDia = ms => new Date(ms).toISOString().slice(0, 10), ms = d => Date.parse(d + 'T00:00:00Z');
  const mover = (d, n) => aDia(ms(d) + n * 864e5);
  const hoyEs = () => new Intl.DateTimeFormat('en-CA', { timeZone: tienda.zona || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const texto = (d, o) => new Date(ms(d)).toLocaleDateString('es-MX', { timeZone: 'UTC', ...(o || { weekday: 'short', day: 'numeric', month: 'short' }) });
  const chico = d => texto(d, { day: 'numeric', month: 'short' });
  const tramo = (a, b) => a === b ? 'el ' + chico(a) : 'del ' + chico(a) + ' al ' + chico(b);

  // El mes en curso se compara con los mismos días del mes pasado; lo demás, con el mismo número de días antes.
  function escoger() {
    const hoy = hoyEs(), mes = hoy.slice(0, 8) + '01', finPasado = mover(mes, -1), pasado = finPasado.slice(0, 8) + '01', v = $('rPeriodo').value;
    const antes = (de, a) => { const n = (ms(a) - ms(de)) / 864e5 + 1; return { de, a, ade: mover(de, -n), aa: mover(de, -1) }; };
    if (v === 'hoy') return antes(hoy, hoy);
    if (v === '7') return antes(mover(hoy, -6), hoy);
    if (v === 'mes') { const igual = mover(pasado, Number(hoy.slice(8)) - 1); return { de: mes, a: hoy, ade: pasado, aa: igual < finPasado ? igual : finPasado }; }
    if (v === 'pasado') { const fin = mover(pasado, -1); return { de: pasado, a: finPasado, ade: fin.slice(0, 8) + '01', aa: fin }; }
    const de = $('rDesde').value, a = $('rHasta').value;
    if (!de || !a) return null;
    if (a < de) throw new ErrorApi('La fecha "Hasta" debe ser igual o después de "Desde".');
    if ((ms(a) - ms(de)) / 864e5 > 366) throw new ErrorApi('Escoge un periodo de hasta un año.');
    return antes(de, a);
  }

  async function cargar() {
    const mio = ++turno, x = escoger();
    if (!x) return false;
    const r = await sesion.rpc('reporte', { p_desde: x.de, p_hasta: x.a, p_ant_desde: x.ade, p_ant_hasta: x.aa });
    if (mio !== turno) return false;
    datos = r; periodo = x; todos = false;
    return true;
  }
  async function actualizar() {
    $('errorReporte').textContent = '';
    $('reporte').setAttribute('aria-busy', 'true');
    const mio = turno + 1;
    try { if (await cargar()) pintar(); }
    catch (e) { if (mio === turno) $('errorReporte').textContent = e instanceof ErrorApi ? e.message : 'Algo falló. Vuelve a intentar.'; }
    finally { $('reporte').removeAttribute('aria-busy'); }
  }

  // ------------------------------------------------------------ pantalla
  const suma = (l, k) => redondo(l.reduce((s, x) => s + Number(x[k]), 0));
  function dias() {
    const m = new Map(datos.dias.map(d => [d.dia, d])), l = [];
    const fin = periodo.a < datos.hoy ? periodo.a : datos.hoy;
    for (let d = periodo.de; d <= fin; d = mover(d, 1)) l.push(m.get(d) || { dia: d, ventas: 0, pedidos: 0, piezas: 0, devoluciones: 0, pedidos_dev: 0, piezas_dev: 0 });
    return l;
  }

  function pintar() {
    const l = dias(), ventas = suma(l, 'ventas'), dev = suma(l, 'devoluciones'), neto = redondo(ventas - dev), pedidos = suma(l, 'pedidos'), nd = suma(l, 'pedidos_dev');
    const hay = pedidos > 0 || nd > 0;
    $('rTotal').textContent = pesos(neto);
    $('rTramo').textContent = 'Vendido ' + tramo(periodo.de, periodo.a);
    const ant = redondo(datos.anterior.ventas - datos.anterior.devoluciones), completo = datos.primer_dia && datos.primer_dia <= periodo.ade;
    const cambio = ant > 0 ? Math.round((neto - ant) / ant * 100) : 0;
    $('rCompara').textContent = !completo || ant <= 0 ? 'Todavía no hay ventas anteriores para comparar.'
      : (cambio === 0 ? 'Casi igual que ' : Math.abs(cambio) + '% ' + (cambio > 0 ? 'más' : 'menos') + ' que ') + tramo(periodo.ade, periodo.aa) + ' (' + pesos(ant) + ').';
    const ficha = (n, v, nota) => el('div', {}, el('dt', {}, n), el('dd', {}, v, nota ? el('small', {}, nota) : null));
    $('rFichas').replaceChildren(
      ficha('Pedidos pagados', pedidos.toLocaleString('es-MX')), ficha('Piezas', suma(l, 'piezas').toLocaleString('es-MX')),
      ficha('Venta promedio', pedidos ? pesos(redondo(ventas / pedidos)) : '—', pedidos ? 'por pedido' : ''),
      ficha('Devoluciones', dev ? '-' + pesos(dev) : '$0', nd ? cuantos(nd, 'pedido', 'pedidos') : ''));
    $('rVacio').hidden = hay;
    $('rConDatos').hidden = !hay;
    $('rPorDia').hidden = l.length < 2;      // un solo día no tiene con qué compararse
    if (hay) { if (l.length > 1) grafica(l); vendidos(); }
    $('rCorte').textContent = (datos.ultimo_corte ? 'Último corte: ' + texto(datos.ultimo_corte, { weekday: 'long', day: 'numeric', month: 'long' }) + '. ' : '') + 'Lo de hoy va en vivo.';
  }

  // Con más de 62 días, una barra por mes.
  function grafica(l) {
    const porMes = l.length > 62, grupos = [];
    for (const d of l) {
      const id = porMes ? d.dia.slice(0, 7) : d.dia, u = grupos[grupos.length - 1];
      const g = u && u.id === id ? u : (grupos.push({ id, dia: d.dia, ventas: 0, devoluciones: 0, pedidos: 0 }), grupos[grupos.length - 1]);
      for (const k of ['ventas', 'devoluciones', 'pedidos']) g[k] = redondo(g[k] + Number(d[k]));
    }
    for (const g of grupos) {
      g.neto = redondo(g.ventas - g.devoluciones);
      g.nombre = porMes ? texto(g.dia, { month: 'long', year: 'numeric' }) : texto(g.dia, { weekday: 'long', day: 'numeric', month: 'long' });
      g.eje = porMes ? texto(g.dia, { month: 'short' }) : chico(g.dia);
      g.texto = pesos(g.neto) + ' · ' + cuantos(g.pedidos, 'pedido', 'pedidos') + (g.devoluciones ? ' · ' + pesos(g.devoluciones) + ' en devoluciones' : '');
    }
    $('rTituloGrafica').textContent = porMes ? 'Ventas por mes' : 'Ventas por día';

    // Escala con números redondos; baja de cero si un día se devolvió más de lo que se vendió.
    const max = Math.max(0, ...grupos.map(g => g.neto)), min = Math.min(0, ...grupos.map(g => g.neto));
    const bruto = (max - min || 1) / 3, pot = 10 ** Math.floor(Math.log10(bruto)), paso = [1, 2, 2.5, 5, 10].map(x => x * pot).find(x => x >= bruto);
    const alto = Math.ceil(max / paso) * paso, bajo = Math.floor(min / paso) * paso, y = v => (alto - v) / (alto - bajo) * 100;
    const lineas = [];
    for (let v = bajo; v <= alto + paso / 2; v += paso) lineas.push(el('div', { clase: 'r-linea' + (Math.abs(v) < paso / 2 ? ' cero' : ''), style: 'top:' + y(v) + '%' }, el('span', {}, corto(redondo(v)))));

    const mejor = grupos.reduce((a, b) => (b.neto > a.neto ? b : a));
    let sel = -1;
    const barras = grupos.map(g => el('div', { clase: 'r-dia' }, g.neto ? el('i', { clase: g.neto < 0 ? 'menos' : '', style: 'top:' + y(Math.max(g.neto, 0)) + '%;height:' + Math.abs(y(0) - y(g.neto)) + '%' }) : null));
    const marcar = i => {
      sel = i;
      barras.forEach((b, k) => b.classList.toggle('sel', k === i));
      const g = i < 0 ? mejor : grupos[i];
      $('rDetalle').replaceChildren(el('b', {}, (i < 0 ? (porMes ? 'Mejor mes: ' : 'Mejor día: ') : '') + g.nombre), el('span', {}, g.texto));
    };
    const caja = el('div', { clase: 'r-barras', style: '--sep:' + (grupos.length > 31 ? 1 : 2) + 'px', tabIndex: 0, role: 'group', 'aria-label': 'Gráfica de ventas. Usa las flechas para ver cada ' + (porMes ? 'mes' : 'día') + '; abajo está la tabla.' }, ...barras);
    const cual = ev => { const r = caja.getBoundingClientRect(); return Math.min(grupos.length - 1, Math.max(0, Math.floor((ev.clientX - r.left) / r.width * grupos.length))); };
    caja.addEventListener('pointermove', ev => marcar(cual(ev)));
    caja.addEventListener('pointerdown', ev => marcar(cual(ev)));
    caja.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') marcar(-1); });
    caja.addEventListener('keydown', ev => {
      const n = { ArrowRight: 1, ArrowLeft: -1 }[ev.key];
      if (n) { ev.preventDefault(); marcar(Math.min(grupos.length - 1, Math.max(0, sel < 0 ? (n > 0 ? 0 : grupos.length - 1) : sel + n))); }
      if (ev.key === 'Escape') marcar(-1);
    });
    const cada = Math.ceil(grupos.length / 6), eje = grupos.map((g, i) => el('span', {}, i % cada === 0 ? g.eje : ''));
    $('rGrafica').replaceChildren(el('div', { clase: 'r-marco' }, ...lineas, caja), el('div', { clase: 'r-eje', 'aria-hidden': 'true' }, ...eje));
    marcar(-1);

    const con = grupos.filter(g => g.ventas || g.devoluciones).reverse();
    $('rTabla').replaceChildren(el('thead', {}, el('tr', {}, ...[porMes ? 'Mes' : 'Día', 'Pedidos', 'Devuelto', 'Total'].map(x => el('th', { scope: 'col' }, x)))),
      el('tbody', {}, ...con.map(g => el('tr', {}, el('th', { scope: 'row' }, porMes ? g.nombre : texto(g.dia)), el('td', {}, String(g.pedidos)), el('td', {}, g.devoluciones ? '-' + pesos(g.devoluciones) : ''), el('td', {}, pesos(g.neto))))));
  }

  function agrupar() {
    const m = new Map();
    for (const i of datos.items) {
      const v = por === 'producto' ? i.nombre : i[por].trim();
      if (!v) continue;
      const id = por === 'producto' ? (i.producto_id || i.nombre) : v.toLowerCase(), g = m.get(id) || { nombre: v, codigo: por === 'producto' ? i.codigo : '', piezas: 0, importe: 0 };
      g.piezas += Number(i.piezas); g.importe = redondo(g.importe + Number(i.importe));
      m.set(id, g);
    }
    return [...m.values()].filter(g => g.piezas > 0).sort((a, b) => b.piezas - a.piezas || b.importe - a.importe);
  }
  function vendidos() {
    $('rPor').replaceChildren(...Object.entries(JUNTAR).map(([id, n]) => el('button', { type: 'button', clase: 'tab', 'aria-pressed': String(id === por), onclick: () => { por = id; todos = false; vendidos(); $('rPor').querySelector('[aria-pressed=true]').focus(); } }, n)));
    const g = agrupar(), max = g.length ? g[0].piezas : 1;
    $('rLista').replaceChildren(...(todos ? g : g.slice(0, 10)).map(x => el('li', {},
      el('div', {}, el('span', {}, x.nombre, x.codigo ? el('small', {}, 'Código ' + x.codigo) : null), el('span', {}, el('b', {}, cuantos(x.piezas, 'pieza', 'piezas')), el('small', {}, pesos(x.importe)))),
      el('i', { style: 'width:' + x.piezas / max * 100 + '%', 'aria-hidden': 'true' }))));
    $('rSinLista').hidden = g.length > 0;
    $('rSinLista').textContent = por === 'producto' ? 'No quedaron ventas en este periodo.' : 'Lo que vendiste en este periodo no tiene ' + por + '.';
    $('rTodos').hidden = todos || g.length <= 10;
    $('rTodos').textContent = 'Ver los ' + g.length;
  }

  // ------------------------------------------------------------ archivos para Excel
  // Un texto que empieza con =, +, - o @ Excel lo tomaría como fórmula: lleva un apóstrofo.
  const celda = v => { const s = typeof v === 'number' ? String(v) : String(v ?? '').replace(/^(?=[=+\-@\t\r])/, "'"); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  async function descargar(que) {
    const filas = que === 'dias'
      ? [['Fecha', 'Pedidos pagados', 'Piezas', 'Ventas', 'Pedidos devueltos', 'Piezas devueltas', 'Devoluciones', 'Total'], ...dias().map(d => [d.dia, d.pedidos, d.piezas, Number(d.ventas), d.pedidos_dev, d.piezas_dev, Number(d.devoluciones), redondo(d.ventas - d.devoluciones)])]
      : [['Código', 'Producto', 'Talla', 'Color', 'Piezas', 'Total'], ...datos.items.map(i => [i.codigo || '', i.nombre, i.talla, i.color, Number(i.piezas), Number(i.importe)])];
    const nombre = tienda.slug + '-ventas-por-' + (que === 'dias' ? 'dia' : 'producto') + '-' + periodo.de + '-a-' + periodo.a + '.csv';
    const archivo = new File(['\ufeff' + filas.map(f => f.map(celda).join(',')).join('\r\n')], nombre, { type: 'text/csv' });
    // En el celular, el menú de compartir: de ahí se guarda en Archivos o se manda.
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [archivo] })) {
      try { await navigator.share({ files: [archivo] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(archivo), a = el('a', { href: url, download: nombre });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  window.TLA.reportes = {
    iniciar(s, t) {
      sesion = s; tienda = t;
      if (listo) return;
      listo = true;
      $('rPeriodo').addEventListener('change', () => { $('rFechas').hidden = $('rPeriodo').value !== 'otras'; actualizar(); });
      for (const id of ['rDesde', 'rHasta']) $(id).addEventListener('change', actualizar);
      $('actualizarReporte').addEventListener('click', actualizar);
      $('rTodos').addEventListener('click', () => { todos = true; vendidos(); });
      $('rBajarDias').addEventListener('click', () => descargar('dias'));
      $('rBajarItems').addEventListener('click', () => descargar('items'));
    },
    async ver() { $('errorReporte').textContent = ''; if (await cargar()) pintar(); }
  };
})();
