// Conexión con Supabase y ayudas que comparten las páginas.
(function () {
  const { SUPABASE_URL: URL_SB, SUPABASE_KEY: KEY } = window.TLA;

  class ErrorApi extends Error {
    constructor(mensaje, codigo, estado) { super(mensaje); this.codigo = codigo; this.estado = estado; }
  }

  const TEXTOS = {
    invalid_credentials: 'El correo o la contraseña no son correctos.',
    user_already_exists: 'Ya hay una cuenta con ese correo.',
    email_exists: 'Ya hay una cuenta con ese correo.',
    email_not_confirmed: 'Falta confirmar tu correo con el código que te mandamos.',
    email_address_invalid: 'Ese correo no es válido.',
    weak_password: 'La contraseña debe tener mínimo 8 caracteres, con letras y números.',
    over_request_rate_limit: 'Demasiados intentos. Espera unos minutos.',
    over_email_send_rate_limit: 'Demasiados intentos. Espera unos minutos.',
    otp_expired: 'El código no es correcto o ya venció.',
    reauthentication_needed: 'Por seguridad, cierra sesión, vuelve a entrar e intenta otra vez.',
    same_password: 'Esa es la contraseña que ya tenías. Escribe otra.',
    insufficient_aal: 'La contraseña de esta cuenta no se puede cambiar desde aquí.',
    email_address_not_authorized: 'Por ahora no podemos mandar correos. Escríbenos por WhatsApp.',
    mfa_verification_failed: 'El código no es correcto o ya venció.',
    PGRST202: 'Esta parte todavía no está lista. Intenta más tarde.',
    signup_disabled: 'Por ahora no se están recibiendo registros.'
  };

  async function pedir(ruta, opciones, token) {
    let r;
    try {
      r = await fetch(URL_SB + ruta, {
        method: opciones.metodo || 'GET',
        headers: Object.assign({ apikey: KEY, 'Content-Type': opciones.archivo ? opciones.archivo.type : 'application/json' },
          opciones.archivo ? { 'Cache-Control': 'max-age=31536000' } : {},
          opciones.prefer ? { Prefer: opciones.prefer } : {},
          token ? { Authorization: 'Bearer ' + token } : {}),
        body: opciones.archivo || (opciones.datos === undefined ? undefined : JSON.stringify(opciones.datos))
      });
    } catch (e) {
      throw new ErrorApi('No hay conexión. Revisa tu internet y vuelve a intentar.', 'sin_red', 0);
    }
    const texto = await r.text();
    let j = null;
    try { j = texto ? JSON.parse(texto) : null; } catch (e) { /* respuesta que no es JSON */ }
    if (!r.ok) {
      const codigo = (j && (j.error_code || j.code)) || '';
      const propio = codigo === 'P0001' && j.message;   // mensaje escrito en nuestras funciones
      throw new ErrorApi(TEXTOS[codigo] || propio || 'Algo falló. Vuelve a intentar.', codigo, r.status);
    }
    return j;
  }

  function vencida(token) {
    try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000 < Date.now() + 5000; }
    catch (e) { return false; }
  }

  // Cada portal guarda su sesión aparte: la de admin no se mezcla con la de una tienda.
  function crearSesion(clave) {
    let renovando = null;
    const leer = () => { try { return JSON.parse(localStorage.getItem(clave)); } catch (e) { return null; } };
    const guardar = s => {
      if (s) localStorage.setItem(clave, JSON.stringify({ access_token: s.access_token, refresh_token: s.refresh_token }));
      else localStorage.removeItem(clave);
    };

    async function renovar(usado) {
      const s = leer();
      if (!s) throw new ErrorApi('Tu sesión terminó. Vuelve a entrar.', 'sin_sesion', 401);
      if (s.access_token !== usado) return;   // otra pestaña ya la renovó
      try {
        guardar(await pedir('/auth/v1/token?grant_type=refresh_token', { metodo: 'POST', datos: { refresh_token: s.refresh_token } }));
      } catch (e) {
        if (e.estado >= 400 && e.estado < 500 && e.estado !== 429) {
          guardar(null);
          throw new ErrorApi('Tu sesión terminó. Vuelve a entrar.', 'sin_sesion', 401);
        }
        throw e;
      }
    }

    async function api(ruta, opciones = {}) {
      const s = leer();
      if (!s) throw new ErrorApi('Tu sesión terminó. Vuelve a entrar.', 'sin_sesion', 401);
      try {
        return await pedir(ruta, opciones, s.access_token);
      } catch (e) {
        // El storage contesta 400 cuando la sesión caducó, no 401.
        const caduco = e.estado === 401 || (e.estado === 400 && ruta.startsWith('/storage/') && vencida(s.access_token));
        if (!caduco) throw e;
        renovando = renovando || renovar(s.access_token).finally(() => { renovando = null; });
        await renovando;
        return pedir(ruta, opciones, leer().access_token);
      }
    }

    return {
      api,
      hay: () => !!leer(),
      rpc: (nombre, datos = {}) => api('/rest/v1/rpc/' + nombre, { metodo: 'POST', datos }),
      poner: guardar,
      nivel() {
        try {
          const p = leer().access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
          return JSON.parse(atob(p)).aal;
        } catch (e) { return ''; }
      },
      async entrar(email, password) {
        guardar(await pedir('/auth/v1/token?grant_type=password', { metodo: 'POST', datos: { email, password } }));
      },
      // Regresa false si Supabase pide confirmar el correo antes de entrar.
      async registrar(email, password) {
        const r = await pedir('/auth/v1/signup', { metodo: 'POST', datos: { email, password } });
        // Con la confirmación prendida, un correo que ya tiene cuenta puede venir sin error y sin identidades.
        const u = r && (r.user || r);
        if (u && Array.isArray(u.identities) && !u.identities.length) throw new ErrorApi(TEXTOS.email_exists, 'email_exists', 422);
        if (!r || !r.access_token) return false;
        guardar(r);
        return true;
      },
      otroRegistro: email => pedir('/auth/v1/resend', { metodo: 'POST', datos: { type: 'signup', email } }),
      // Confirma una cuenta nueva y deja la contraseña que escribió quien tiene el correo, por si otro la había registrado antes.
      confirmarCorreo: (email, token) => pedir('/auth/v1/verify', { metodo: 'POST', datos: { type: 'email', email, token } }),
      async ponerContrasena(s, password) {
        try { await pedir('/auth/v1/user', { metodo: 'PUT', datos: { password } }, s.access_token); }
        catch (e) { if (e.codigo !== 'same_password') throw e; }
        guardar(s);
      },
      // Olvidó su contraseña: el código llega por correo. Supabase contesta igual si el correo no existe.
      pedirCodigo: email => pedir('/auth/v1/recover', { metodo: 'POST', datos: { email } }),
      // El código sirve una sola vez: regresa la sesión, que no se guarda hasta cambiar la contraseña.
      usarCodigo: (email, token) => pedir('/auth/v1/verify', { metodo: 'POST', datos: { type: 'recovery', email, token } }),
      async cambiarContrasena(s, password) {
        await pedir('/auth/v1/user', { metodo: 'PUT', datos: { password } }, s.access_token);
        // Cierra lo que haya quedado abierto en otros equipos con la contraseña anterior.
        try { await pedir('/auth/v1/logout?scope=others', { metodo: 'POST' }, s.access_token); } catch (e) { /* la contraseña ya cambió */ }
        guardar(s);
      },
      async cambiarPropia(actual, nueva) {
        if (!leer()) throw new ErrorApi('Tu sesión terminó. Vuelve a entrar.', 'sin_sesion', 401);
        const correo = JSON.parse(atob(leer().access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email;
        try { await pedir('/auth/v1/token?grant_type=password', { metodo: 'POST', datos: { email: correo, password: actual } }); }
        catch (e) { throw e.codigo === 'invalid_credentials' ? new ErrorApi('Tu contraseña actual no es correcta.', e.codigo, e.estado) : e; }
        await api('/auth/v1/user', { metodo: 'PUT', datos: { password: nueva } });
        try { await api('/auth/v1/logout?scope=others', { metodo: 'POST' }); } catch (e) { /* la contraseña ya cambió */ }
      },
      async salir() {
        try { await api('/auth/v1/logout?scope=local', { metodo: 'POST' }); } catch (e) { /* igual se borra aquí */ }
        guardar(null);
      }
    };
  }

  const $ = id => document.getElementById(id);

  // Arma elementos con textContent: lo que escriben las tiendas nunca se interpreta como HTML.
  function el(tag, props, ...hijos) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'clase') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k in n) n[k] = v;
      else n.setAttribute(k, v);
    }
    n.append(...hijos.filter(h => h !== null && h !== undefined && h !== ''));
    return n;
  }

  function mostrar(id) {
    document.querySelectorAll('[data-vista]').forEach(v => { v.hidden = v.id !== id; });
  }

  // Corre algo desde un botón o formulario: lo bloquea mientras tanto y enseña el error en su aviso.
  async function conBoton(boton, aviso, tarea) {
    if (boton.disabled) return;
    boton.disabled = true;
    aviso.textContent = '';
    try { await tarea(); }
    catch (e) {
      if (!(e instanceof ErrorApi)) console.error(e);
      aviso.textContent = e instanceof ErrorApi ? e.message : 'Algo falló. Vuelve a intentar.';
    } finally { boton.disabled = false; }
  }

  const fecha = f => {
    const [a, m, d] = f.split('-').map(Number);
    return new Date(a, m - 1, d).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
  };
  const ligaWa = (numero, texto) => 'https://wa.me/52' + numero + '?text=' + encodeURIComponent(texto);

  // Letra blanca u oscura según qué tan claro sea el color de la tienda.
  function tema(hex) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const luz = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const s = document.documentElement.style;
    s.setProperty('--marca', hex);
    s.setProperty('--sobre', luz > 0.3 ? '#1f1720' : '#fff');
    s.setProperty('--acento', luz > 0.18 ? 'var(--tinta)' : hex);     // color de letra sobre blanco
    // Tono de los botones secundarios: un color claro se oscurece; negro, gris o blanco usan el neutro de la página.
    const n = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const gris = Math.max(...n) - Math.min(...n) < 30;
    s.setProperty('--boton', gris ? 'var(--neutro, #2a1528)' : luz > 0.18 ? 'color-mix(in srgb, ' + hex + ' 45%, #1f1720)' : hex);
    if (!gris && luz > 0.18) s.setProperty('--boton-fondo', 'color-mix(in srgb, ' + hex + ' 45%, #fff)'); else s.removeProperty('--boton-fondo');
    document.querySelector('meta[name=theme-color]').content = hex;
  }

  // Junta los días seguidos con las mismas horas: [["Lunes a sábado", "10:00 a.m. a 7:00 p.m."], ["Domingo", "Cerrado"]].
  const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  const hora = h => { const n = Number(h.slice(0, 2)); return (n % 12 || 12) + h.slice(2, 5) + (n < 12 ? ' a.m.' : ' p.m.'); };
  function resumenHorario(h) {
    const grupos = [];
    DIAS.forEach((d, i) => {
      const v = h[i + 1], x = v ? hora(v[0]) + ' a ' + hora(v[1]) : 'Cerrado', u = grupos[grupos.length - 1];
      if (u && u.x === x) u.fin = i; else grupos.push({ x, ini: i, fin: i });
    });
    return grupos.map(g => [DIAS[g.ini][0].toUpperCase() + DIAS[g.ini].slice(1) + (g.fin === g.ini ? '' : (g.fin - g.ini === 1 ? ' y ' : ' a ') + DIAS[g.fin]), g.x]);
  }

  // Llamadas sin sesión, para la página pública de las tiendas.
  const publico = (nombre, datos) => pedir('/rest/v1/rpc/' + nombre, { metodo: 'POST', datos });

  // Formulario "Cambiar contraseña", en el panel. Pide la actual y conserva la sesión.
  function formaContrasena(sesion) {
    $('fPass').addEventListener('submit', ev => {
      ev.preventDefault();
      $('passListo').textContent = '';
      conBoton($('guardarPass'), $('errorPass'), async () => {
        if ($('passNueva').value !== $('passOtra').value) { $('errorPass').textContent = 'Las dos contraseñas nuevas no son iguales.'; $('passOtra').focus(); return; }
        await sesion.cambiarPropia($('passActual').value, $('passNueva').value);
        $('fPass').reset();
        $('passListo').textContent = 'Listo, tu contraseña cambió. Se cerró la sesión en tus otros equipos.';
      });
    });
  }

  Object.assign(window.TLA, { formaContrasena, crearSesion, publico, ErrorApi, $, el, mostrar, conBoton, fecha, ligaWa, tema, DIAS, hora, resumenHorario });
})();
