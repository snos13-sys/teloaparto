// Ajustes de la tienda: datos, logo, color, horario y plazo de apartado.
(function () {
  const { $, el, conBoton, comprimir, tema, ErrorApi, SUPABASE_URL } = window.TLA;
  const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  let sesion, tienda, alGuardar, sucio = false, filas = [];
  // Logo y portada funcionan igual: ruta = la guardada; nuevo = la que se acaba de escoger.
  const IMGS = {
    logo: { ruta: null, nuevo: null, img: 'a-logo', texto: 'a-logoTexto', quitar: 'a-quitarLogo', archivo: 'a-archivo', error: 'errorLogo', tam: 'mini' },
    portada: { ruta: null, nuevo: null, img: 'a-portada', texto: 'a-portadaTexto', quitar: 'a-quitarPortada', archivo: 'a-archivoPortada', error: 'errorPortada', tam: 'grande' }
  };

  const urlLogo = r => SUPABASE_URL + '/storage/v1/object/public/fotos/' + r;
  const cambio = () => { sucio = true; $('errorAjustes').textContent = $('okAjustes').textContent = ''; };

  function pintarImg(k) {
    const x = IMGS[k], src = x.nuevo ? x.nuevo.url : x.ruta ? urlLogo(x.ruta) : '';
    $(x.img).hidden = $(x.quitar).hidden = !src;
    if (src) $(x.img).src = src;
    $(x.texto).textContent = (src ? 'Cambiar ' : 'Subir ') + k;
  }
  function soltar(k) { const x = IMGS[k]; if (x.nuevo) URL.revokeObjectURL(x.nuevo.url); x.nuevo = null; }

  function pintarHorario(h) {
    filas = DIAS.map((dia, i) => {
      const v = h[i + 1];
      const abre = el('input', { type: 'time', value: v ? v[0] : '10:00', 'aria-label': dia + ', abre', oninput: cambio });
      const cierra = el('input', { type: 'time', value: v ? v[1] : '19:00', 'aria-label': dia + ', cierra', oninput: cambio });
      const horas = el('span', { clase: 'horas' }, abre, 'a', cierra);
      const cerrado = el('span', { clase: 'suave' }, 'Cerrado');
      const abierto = el('input', { type: 'checkbox', checked: !!v, onchange: () => { ver(); cambio(); } });
      const ver = () => { horas.hidden = !abierto.checked; cerrado.hidden = abierto.checked; };
      ver();
      return { dia, abre, cierra, abierto, ver, li: el('li', {}, el('label', { clase: 'casilla' }, abierto, dia), horas, cerrado) };
    });
    $('a-horario').replaceChildren(...filas.map(f => f.li));
  }

  const verPrefijo = () => { $('ejemploCodigo').textContent = $('a-prefijo').value.trim() + (tienda.siguiente || 101); };

  function abrir() {
    for (const k in IMGS) { soltar(k); IMGS[k].ruta = tienda[k] || null; $(IMGS[k].error).textContent = ''; pintarImg(k); }
    $('a-nombre').value = tienda.nombre;
    $('a-giro').value = tienda.giro;
    $('a-wa').value = tienda.whatsapp;
    $('filaDomicilio').hidden = !('domicilio' in tienda);
    $('a-domicilio').value = tienda.domicilio || '';
    $('a-color').value = tienda.color;
    $('a-dias').value = tienda.dias || 2;
    $('a-zona').value = tienda.zona || 'America/Mexico_City';
    $('filaPrefijo').hidden = !('prefijo' in tienda);
    $('a-prefijo').value = tienda.prefijo || '';
    verPrefijo();
    pintarHorario(tienda.horario || {});
    $('errorAjustes').textContent = $('okAjustes').textContent = '';
    sucio = false;
  }

  async function guardar() {
    const fallo = (m, n) => { n.focus(); throw new ErrorApi(m); };
    const tel = $('a-wa').value.replace(/\D/g, '').replace(/^52(?=\d{10}$)/, '');
    if ($('a-nombre').value.trim().length < 2) fallo('Escribe el nombre de la tienda.', $('a-nombre'));
    if (tel.length !== 10) fallo('El WhatsApp debe tener 10 dígitos.', $('a-wa'));
    const horario = {};
    filas.forEach((f, i) => {
      if (!f.abierto.checked) return;
      if (!f.abre.value || !f.cierra.value || f.abre.value === f.cierra.value) fallo('Revisa las horas del ' + f.dia.toLowerCase() + '.', f.abre);
      horario[i + 1] = [f.abre.value, f.cierra.value];
    });
    const antes = tienda, rutas = {}, subidas = [];
    try {
      for (const k in IMGS) {
        const x = IMGS[k];
        rutas[k] = x.ruta;
        if (!x.nuevo) continue;
        rutas[k] = tienda.id + '/' + k + '/' + crypto.randomUUID() + (x.nuevo.blob.type === 'image/webp' ? '.webp' : '.jpg');
        await sesion.api('/storage/v1/object/fotos/' + rutas[k], { metodo: 'POST', archivo: x.nuevo.blob });
        subidas.push(rutas[k]);
      }
      tienda = await sesion.rpc('guardar_tienda', { p: { nombre: $('a-nombre').value, giro: $('a-giro').value, whatsapp: tel, color: $('a-color').value,
        ...('prefijo' in tienda ? { prefijo: $('a-prefijo').value } : {}), ...('domicilio' in tienda ? { domicilio: $('a-domicilio').value } : {}), ...rutas, dias: Number($('a-dias').value), zona: $('a-zona').value, horario } });
    } catch (e) { for (const r of subidas) await borrar(r); throw e; }
    for (const k in IMGS) if (antes[k] && antes[k] !== rutas[k]) await borrar(antes[k]);
    alGuardar(tienda);
    abrir();
    $('okAjustes').textContent = 'Cambios guardados.';
  }
  // Si falla, solo queda un archivo suelto.
  async function borrar(ruta) { try { await sesion.api('/storage/v1/object/fotos', { metodo: 'DELETE', datos: { prefixes: [ruta] } }); } catch (e) { console.warn('Imagen sin borrar', e.message); } }

  function eventos() {
    $('fAjustes').addEventListener('submit', ev => { ev.preventDefault(); conBoton($('guardarAjustes'), $('errorAjustes'), guardar); });
    for (const id of ['a-nombre', 'a-giro', 'a-wa', 'a-domicilio', 'a-dias', 'a-zona', 'a-prefijo']) $(id).addEventListener('input', cambio);
    $('a-prefijo').addEventListener('input', verPrefijo);
    $('a-color').addEventListener('input', () => { tema($('a-color').value); cambio(); });
    for (const k in IMGS) {
      const x = IMGS[k];
      $(x.quitar).addEventListener('click', () => { soltar(k); x.ruta = null; cambio(); pintarImg(k); });
      $(x.archivo).addEventListener('change', ev => {
        const a = ev.target.files[0];
        if (!a) return;
        conBoton($(x.archivo), $(x.error), async () => {
          const blob = (await comprimir(a))[x.tam];
          soltar(k);
          x.nuevo = { blob, url: URL.createObjectURL(blob) };
          cambio(); pintarImg(k);
        }).finally(() => { ev.target.value = ''; });
      });
    }
    $('a-copiar').addEventListener('click', () => {
      const m = filas.find(f => f.abierto.checked) || filas[0];
      for (const f of filas) if (f.abierto.checked) { f.abre.value = m.abre.value; f.cierra.value = m.cierra.value; }
      cambio();
    });
    window.addEventListener('beforeunload', ev => { if (sucio) ev.preventDefault(); });
  }

  let listo = false;
  window.TLA.ajustes = {
    iniciar(s, t, f) { sesion = s; tienda = t; alGuardar = f; if (!listo) { eventos(); listo = true; } },
    ver: abrir,
    puedeSalir() {
      if (sucio && !confirm('Tienes cambios sin guardar. ¿Salir sin guardar?')) return false;
      if (sucio) tema(tienda.color);      // quita el color que estaba probando
      sucio = false;
      return true;
    }
  };
})();
