// Tickets de pedido: Bluetooth directo, app RawBT o la ventana de imprimir del navegador.
(function () {
  const { $, el, conBoton, ErrorApi } = window.TLA;
  const pesos = n => Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: Number(n) % 1 ? 2 : 0 });
  const INICIO = { papel: 80, letra: 'normal', avance: 3, encabezado: '', pie: '' };
  const esAndroid = /Android/i.test(navigator.userAgent), conBle = !!navigator.bluetooth;
  let sesion, tienda, alGuardar, sucio = false, listo = false;

  const conf = () => ({ ...INICIO, ...(tienda.ticket || {}) });
  const cuando = iso => new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tienda.zona || undefined });
  const renglones = t => String(t).split('\n').map(x => x.trim()).filter(Boolean);

  // ------------------------------------------------------------ qué dice el ticket
  // Una sola lista de renglones para las tres formas de imprimir. c: centrado, fila: texto y precio, raya: separador.
  function armar(p, c) {
    const r = [], raya = () => r.push({ raya: true });
    const enc = renglones(c.encabezado || tienda.nombre);
    enc.forEach((t, i) => r.push({ t, c: true, negrita: !i, alto: !i }));
    r.push({ t: 'Pedido #' + p.numero, c: true, negrita: true }, { t: 'Apartado: ' + cuando(p.creado), c: true });
    if (p.cerrado_en) r.push({ t: 'Cerrado: ' + cuando(p.cerrado_en), c: true });
    raya();
    if (p.cliente) r.push({ t: 'Cliente: ' + p.cliente });
    if (p.telefono) r.push({ t: 'WhatsApp: ' + p.telefono });
    if (p.cliente || p.telefono) raya();
    for (const i of [...p.pedido_items].sort((a, b) => a.id - b.id)) {
      r.push({ t: i.cantidad + ' x ' + i.nombre, der: pesos(i.precio * i.cantidad), negrita: c.letra === 'negrita', alto: c.letra === 'alta' });
      const d = [i.codigo && 'Código ' + i.codigo, i.color, i.talla].filter(Boolean).join(', ');
      if (d) r.push({ t: d, sangria: true });
      if (i.cantidad > 1) r.push({ t: pesos(i.precio) + ' cada uno', sangria: true });
      if (i.descuento) r.push({ t: i.descuento + '% OFF, antes ' + pesos(i.antes * i.cantidad), sangria: true });
    }
    raya();
    r.push({ t: 'TOTAL', der: pesos(p.total), negrita: true, alto: true }, { t: p.pagado ? 'PAGADO' : 'FALTA PAGO', negrita: true });
    if (p.domicilio) { raya(); r.push({ t: 'ENVÍO', negrita: true }, ...renglones(p.domicilio).map(t => ({ t }))); }
    if (p.nota) { raya(); r.push({ t: 'Nota: ' + renglones(p.nota).join(' ') }); }
    raya();
    renglones(c.pie || '¡Gracias por tu compra!').forEach(t => r.push({ t, c: true }));
    return r;
  }
  const PRUEBA = () => ({ numero: 123, creado: new Date().toISOString(), cliente: 'María Núñez', telefono: '5512345678', domicilio: 'Av. Juárez 10, Centro', nota: '¿Lo entregan el sábado?', total: 1330, pagado: false,
    pedido_items: [{ id: 1, cantidad: 1, nombre: 'Blusa de lino con botones', codigo: '101', color: 'Roja', talla: 'CH', precio: 350 },
      { id: 2, cantidad: 2, nombre: 'Vestido corto', codigo: '102', color: 'Negro', talla: 'G', precio: 490, antes: 700, descuento: 30 }] });

  // ------------------------------------------------------------ impresora térmica (ESC/POS)
  // Página 437: trae á é í ó ú ü ñ Ñ É ¿ ¡. A las demás letras se les quita el acento.
  const CP437 = { 'ü': 0x81, 'é': 0x82, 'á': 0xA0, 'í': 0xA1, 'ó': 0xA2, 'ú': 0xA3, 'ñ': 0xA4, 'Ñ': 0xA5, '¿': 0xA8, '¡': 0xAD, 'É': 0x90, 'Ü': 0x9A, '°': 0xF8 };
  const IGUAL = { '×': 'x', '·': '-', '–': '-', '—': '-', '‘': "'", '’': "'", '“': '"', '”': '"', '…': '...' };
  // Solo pasa lo que se puede imprimir: así un texto del cliente no le manda órdenes a la impresora.
  function limpio(s) {
    let r = '';
    for (const ch of String(s).normalize('NFC').replace(/\s/g, ' ')) {
      if (IGUAL[ch]) r += IGUAL[ch];
      else if (CP437[ch] || (ch >= ' ' && ch <= '~')) r += ch;
      else { const n = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); if (n.length === 1 && n >= ' ' && n <= '~') r += n; }
    }
    return r.replace(/ +/g, ' ').trim();
  }
  function partir(s, w) {
    const r = [];
    let l = '';
    for (let p of s.split(' ')) {
      while (p.length > w) { if (l) { r.push(l); l = ''; } r.push(p.slice(0, w)); p = p.slice(w); }
      if (l && l.length + 1 + p.length > w) { r.push(l); l = p; } else l = l ? l + ' ' + p : p;
    }
    if (l) r.push(l);
    return r;
  }
  function bytes(lineas, c) {
    const cols = c.papel >= 80 ? 48 : 32, b = [0x1b, 0x40, 0x1b, 0x74, 0x00];
    const ln = s => { for (const ch of s) b.push(CP437[ch] || ch.charCodeAt(0)); b.push(0x0a); };
    for (const x of lineas) {
      if (x.raya) { ln('-'.repeat(cols)); continue; }
      const t = limpio(x.t);
      if (!t) continue;
      b.push(0x1b, 0x61, x.c ? 1 : 0, 0x1b, 0x45, x.negrita ? 1 : 0, 0x1d, 0x21, x.alto ? 1 : 0);
      if (x.der) {
        const d = limpio(x.der), w = cols - d.length - 1, ls = partir(t, w);
        ls.forEach((l, i) => ln(i === ls.length - 1 ? l.padEnd(w) + ' ' + d : l));
      } else if (x.sangria) partir(t, cols - 2).forEach(l => ln('  ' + l));
      else partir(t, cols).forEach(ln);
      b.push(0x1b, 0x61, 0, 0x1b, 0x45, 0, 0x1d, 0x21, 0);
    }
    if (c.avance) b.push(0x1b, 0x64, c.avance);      // renglones en blanco para librar la cuchilla
    b.push(0x1d, 0x56, 0x42, 0x00);                  // corte
    return Uint8Array.from(b);
  }

  // Cómo se conecta ESTE equipo: ble, rawbt o ventana.
  function forma() {
    let f = '';
    try { f = localStorage.getItem('tla_imp'); } catch (e) { /* sin almacenamiento */ }
    return (f === 'ble' && conBle) || (f === 'rawbt' && esAndroid) ? f : 'ventana';
  }

  // ---- Bluetooth directo. Servicios que usan las térmicas más comunes.
  const SERVICIOS = ['18f0', 'ff00', 'fee7', 'ae30', 'ffe0', 'ff12'].map(x => '0000' + x + '-0000-1000-8000-00805f9b34fb').concat('e7810a71-73ae-499d-8c15-faa9aef0c3f2', '49535343-fe7d-4ae5-8fa9-9fafd205e455');
  let dev = null, canal = null, trozo = 180, cola = Promise.resolve();
  const espera = ms => new Promise(r => setTimeout(r, ms));
  const conectada = () => !!(canal && dev && dev.gatt.connected);
  const conTope = (tarea, ms, d) => new Promise((si, no) => {
    const t = setTimeout(() => { d.gatt.disconnect(); no(new Error('sin respuesta')); }, ms);
    tarea.then(si, no).finally(() => clearTimeout(t));
  });
  async function abrir(d) {
    let srv = null;
    for (let i = 0; i < 3 && !srv; i++) {
      if (i) await espera(1200);
      try { srv = await conTope(d.gatt.connect(), 8000, d); } catch (e) { /* tarda en soltar la conexión anterior: reintenta */ }
    }
    if (!srv) throw new ErrorApi('La impresora no respondió. Revisa que esté prendida, cerca y sin otro equipo conectado.');
    let c = null;
    for (const s of await srv.getPrimaryServices()) { c = c || (await s.getCharacteristics()).find(x => x.properties.writeWithoutResponse || x.properties.write); if (c) break; }
    if (!c) { d.gatt.disconnect(); throw new ErrorApi('Se conectó, pero esa impresora no acepta Bluetooth directo. Usa la app RawBT.'); }
    if (dev && dev !== d && dev.gatt.connected) dev.gatt.disconnect();
    dev = d; canal = c; trozo = 180;
    try { localStorage.setItem('tla_impBle', d.id); } catch (e) { /* no se recuerda */ }
    d.addEventListener('gattserverdisconnected', () => { if (dev === d) canal = null; verEstado(); }, { once: true });
    verEstado();
  }
  // Regresa false si la persona cerró la lista sin escoger impresora.
  async function conectar(otra) {
    if (!otra) {
      if (conectada()) return true;
      let d = dev;
      if (!d && navigator.bluetooth.getDevices) {
        try { const id = localStorage.getItem('tla_impBle'); d = (await navigator.bluetooth.getDevices()).find(x => x.id === id); } catch (e) { /* se escoge de la lista */ }
      }
      if (d) { await abrir(d); return true; }
    }
    let d;
    try { d = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICIOS }); }
    catch (e) {
      if (e.name === 'NotFoundError') return false;
      throw new ErrorApi('No se pudo abrir el Bluetooth. Revisa que esté prendido y que Chrome tenga permiso.');
    }
    await abrir(d);
    return true;
  }
  async function escribir(bs) {
    const directo = canal.properties.writeWithoutResponse;
    for (let i = 0; i < bs.length;) {
      const parte = bs.slice(i, i + trozo);
      try {
        if (directo) { await canal.writeValueWithoutResponse(parte); await espera(15); } else await canal.writeValue(parte);
        i += parte.length;
      } catch (e) {
        if (trozo > 20 && conectada()) { trozo = 20; continue; }      // pedazo muy grande para esta impresora
        throw new ErrorApi('Se cortó la conexión con la impresora. Revisa si el ticket salió completo antes de repetirlo.');
      }
    }
  }
  function porBle(bs) {
    const t = cola.then(async () => { if (await conectar()) await escribir(bs); });
    cola = t.catch(() => {});
    return t;
  }
  function porRawbt(bs) {
    location.href = 'intent:base64,' + btoa(String.fromCharCode(...bs)) + '#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;';
  }

  // ------------------------------------------------------------ ventana de imprimir y vista previa
  function hoja(lineas) {
    return lineas.map(x => x.raya ? el('hr', {}) : el('p', { clase: ['t-r', x.c && 't-centro', x.negrita && 't-negrita', x.alto && 't-alto', x.sangria && 't-sangria'].filter(Boolean).join(' ') },
      el('span', {}, x.t), x.der ? el('span', { clase: 't-der' }, x.der) : null));
  }
  // La medida de la hoja va por CSSOM: la política de seguridad de la página no deja poner estilos escritos.
  const estilos = () => [...document.styleSheets].find(s => (s.href || '').includes('css/panel.css'));
  function limpiar() {
    document.body.classList.remove('imp-ticket');
    const s = estilos();
    for (let i = s.cssRules.length - 1; i >= 0; i--) if (s.cssRules[i].cssText.startsWith('@page')) s.deleteRule(i);
  }
  function porVentana(lineas, c) {
    const t = $('ticket');
    limpiar();
    t.dataset.papel = c.papel;
    t.replaceChildren(...hoja(lineas));
    t.classList.add('midiendo');
    const alto = Math.ceil(t.offsetHeight * 25.4 / 96) + 4;      // papel continuo: la hoja mide lo que mide el ticket
    t.classList.remove('midiendo');
    const s = estilos();
    s.insertRule('@page { size: ' + c.papel + 'mm ' + Math.max(alto, c.papel + 1) + 'mm; margin: 0; }', s.cssRules.length);
    document.body.classList.add('imp-ticket');
    window.print();
    // En celular, print() regresa antes de cerrar la vista previa: se limpia hasta que vuelven a tocar la página.
    for (const e of ['pointerdown', 'keydown']) window.addEventListener(e, limpiar, { once: true, capture: true });
  }

  async function mandar(p, c) {
    const lineas = armar(p, c), f = forma();
    if (f === 'ble') await porBle(bytes(lineas, c));
    else if (f === 'rawbt') porRawbt(bytes(lineas, c));
    else porVentana(lineas, c);
  }

  // ------------------------------------------------------------ pantalla de Impresión
  const leer = () => ({ papel: Number($('i-papel').value), letra: $('i-letra').value, avance: Number($('i-avance').value), encabezado: $('i-enc').value.trim(), pie: $('i-pie').value.trim() });
  function vista() {
    const c = leer();
    $('muestraTicket').dataset.papel = c.papel;
    $('muestraTicket').replaceChildren(...hoja(armar(PRUEBA(), c)));
  }
  function verEstado() {
    const f = forma();
    $('i-conexion').value = f;
    $('i-conectar').hidden = f !== 'ble';
    $('i-conectar').textContent = conectada() ? 'Conectar otra impresora' : 'Conectar impresora';
    $('i-estado').textContent = f === 'ble' ? (conectada() ? 'Impresora conectada' + (dev.name ? ': ' + dev.name : '') + '.' : 'Impresora sin conectar.')
      : f === 'rawbt' ? 'Necesitas la app RawBT instalada y con tu impresora ya configurada.'
      : 'Se abre la ventana de imprimir y ahí escoges la impresora. El corte y el espacio dependen de su configuración.';
  }
  function ver() {
    const c = conf();
    $('i-papel').value = c.papel; $('i-letra').value = c.letra; $('i-avance').value = c.avance;
    $('i-enc').value = c.encabezado; $('i-pie').value = c.pie;
    $('i-enc').placeholder = tienda.nombre;
    $('errorImpresion').textContent = $('okImpresion').textContent = $('errorPrueba').textContent = '';
    sucio = false;
    verEstado(); vista();
  }
  function eventos() {
    for (const o of $('i-conexion').options) o.disabled = (o.value === 'ble' && !conBle) || (o.value === 'rawbt' && !esAndroid);
    $('i-nota').textContent = conBle || esAndroid ? '' : 'En este equipo solo se puede con la ventana de imprimir. Para mandar directo a la impresora térmica, usa Chrome en Android.';
    $('fImpresion').addEventListener('input', ev => {
      if (ev.target.id === 'i-conexion') return;
      sucio = true; $('errorImpresion').textContent = $('okImpresion').textContent = ''; vista();
    });
    $('i-conexion').addEventListener('change', () => {
      try { localStorage.setItem('tla_imp', $('i-conexion').value); } catch (e) { /* sin almacenamiento */ }
      $('errorPrueba').textContent = '';
      verEstado();
    });
    $('i-conectar').addEventListener('click', () => conBoton($('i-conectar'), $('errorPrueba'), () => conectar(conectada())));
    $('i-prueba').addEventListener('click', () => conBoton($('i-prueba'), $('errorPrueba'), () => mandar(PRUEBA(), leer())));
    $('fImpresion').addEventListener('submit', ev => {
      ev.preventDefault();
      conBoton($('guardarImpresion'), $('errorImpresion'), async () => {
        const t = await sesion.rpc('guardar_impresion', { p: leer() });
        sucio = false;
        alGuardar(t);
        $('okImpresion').textContent = 'Listo, se guardó.';
      });
    });
    window.addEventListener('beforeunload', ev => { if (sucio) ev.preventDefault(); });
  }

  window.TLA.impresion = {
    iniciar(s, t, f) { sesion = s; tienda = t; alGuardar = f; if (!listo) { eventos(); listo = true; } },
    ver,
    imprimir: p => mandar(p, conf()),
    puedeSalir() {
      if (sucio && !confirm('Tienes cambios sin guardar. ¿Salir sin guardar?')) return false;
      sucio = false;
      return true;
    }
  };
})();
