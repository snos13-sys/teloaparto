// Ajustes de la tienda: datos, logo, color, horario y plazo de apartado.
(function () {
  const { $, el, conBoton, comprimir, tema, ErrorApi, SUPABASE_URL } = window.TLA;
  const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  let sesion, tienda, alGuardar, sucio = false, logo = null, nuevo = null, filas = [];

  const urlLogo = r => SUPABASE_URL + '/storage/v1/object/public/fotos/' + r;
  const cambio = () => { sucio = true; $('errorAjustes').textContent = $('okAjustes').textContent = ''; };

  function pintarLogo() {
    const src = nuevo ? nuevo.url : logo ? urlLogo(logo) : '';
    $('a-logo').hidden = $('a-quitarLogo').hidden = !src;
    if (src) $('a-logo').src = src;
    $('a-logoTexto').textContent = src ? 'Cambiar logo' : 'Subir logo';
  }
  function soltar() { if (nuevo) URL.revokeObjectURL(nuevo.url); nuevo = null; }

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

  function abrir() {
    soltar();
    logo = tienda.logo;
    $('a-nombre').value = tienda.nombre;
    $('a-giro').value = tienda.giro;
    $('a-wa').value = tienda.whatsapp;
    $('a-color').value = tienda.color;
    $('a-dias').value = tienda.dias || 2;
    $('a-zona').value = tienda.zona || 'America/Mexico_City';
    pintarHorario(tienda.horario || {});
    pintarLogo();
    $('errorAjustes').textContent = $('okAjustes').textContent = $('errorLogo').textContent = '';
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
    const anterior = tienda.logo;
    let ruta = logo;
    if (nuevo) {
      ruta = tienda.id + '/logo/' + crypto.randomUUID() + (nuevo.blob.type === 'image/webp' ? '.webp' : '.jpg');
      await sesion.api('/storage/v1/object/fotos/' + ruta, { metodo: 'POST', archivo: nuevo.blob });
    }
    try {
      tienda = await sesion.rpc('guardar_tienda', { p: { nombre: $('a-nombre').value, giro: $('a-giro').value, whatsapp: tel, color: $('a-color').value,
        logo: ruta, dias: Number($('a-dias').value), zona: $('a-zona').value, horario } });
    } catch (e) { if (nuevo) await borrar(ruta); throw e; }
    if (anterior && anterior !== ruta) await borrar(anterior);
    alGuardar(tienda);
    abrir();
    $('okAjustes').textContent = 'Cambios guardados.';
  }
  // Si falla, solo queda un archivo suelto.
  async function borrar(ruta) { try { await sesion.api('/storage/v1/object/fotos', { metodo: 'DELETE', datos: { prefixes: [ruta] } }); } catch (e) { console.warn('Logo sin borrar', e.message); } }

  function eventos() {
    $('fAjustes').addEventListener('submit', ev => { ev.preventDefault(); conBoton($('guardarAjustes'), $('errorAjustes'), guardar); });
    for (const id of ['a-nombre', 'a-giro', 'a-wa', 'a-dias', 'a-zona']) $(id).addEventListener('input', cambio);
    $('a-color').addEventListener('input', () => { tema($('a-color').value); cambio(); });
    $('a-quitarLogo').addEventListener('click', () => { soltar(); logo = null; cambio(); pintarLogo(); });
    $('a-archivo').addEventListener('change', ev => {
      const a = ev.target.files[0];
      if (!a) return;
      conBoton($('a-archivo'), $('errorLogo'), async () => {
        const blob = (await comprimir(a)).mini;
        soltar();
        nuevo = { blob, url: URL.createObjectURL(blob) };
        cambio(); pintarLogo();
      }).finally(() => { ev.target.value = ''; });
    });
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
