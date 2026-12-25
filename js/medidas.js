// Plantillas de las guías de tallas: medidas sugeridas, cómo se toman y su dibujo. Las usan el panel y la tienda.
(function () {
  const largo = 'Mide desde la parte más alta del hombro hasta el borde de abajo.';
  const hombro = 'Mide de costura a costura de los hombros.', pecho = 'Mide de axila a axila.';
  const cadera = 'Mide de lado a lado en la parte más ancha de la cadera.', cintura = 'Mide de lado a lado a la altura de la cintura.';
  const PRENDA = 'Extiende la prenda sobre una superficie plana y mide solo de lado a lado.';
  const CONTORNO = 'Para los contornos, rodea tu cuerpo con una cinta métrica, sin apretar. Las demás medidas se toman en línea recta.';
  // Medidas que también se pueden dar en contorno: c = su nombre, comoC = cómo se toma.
  const cPecho = { c: 'Contorno de pecho', comoC: 'Rodea la parte más ancha del pecho, por debajo de las axilas.' };
  const cCintura = { c: 'Contorno de cintura', comoC: 'Rodea la parte más angosta de la cintura.' };
  const cCadera = { c: 'Contorno de cadera', comoC: 'Rodea la parte más ancha de la cadera.' };
  const cHombro = { comoC: 'Mide de hombro a hombro, por la espalda.' };
  // d = línea de la medida; en = dónde va su número. Lienzo de 240 × 260.
  const TIPOS = {
    arriba: { nombre: 'Parte de arriba (playera, blusa, sudadera)', como: PRENDA,
      contorno: 'M85 30Q120 52 155 30L205 58L188 112L168 102V230H72V102L52 112L35 58Z',
      medidas: [{ n: 'Ancho de pecho', d: 'M72 118H168', en: [72, 118], como: pecho, ...cPecho }, { n: 'Largo', d: 'M222 30V230', en: [222, 130], como: largo },
        { n: 'Ancho de hombro', d: 'M68 40H172', en: [68, 40], como: hombro, ...cHombro }, { n: 'Largo de manga', d: 'M172 40L197 84', en: [197, 84], como: 'Mide desde la costura del hombro hasta el borde de la manga.' }] },
    vestido: { nombre: 'Vestido', como: PRENDA,
      contorno: 'M90 25Q120 50 150 25L165 35Q155 70 168 90L158 130L185 235H55L82 130L72 90Q85 70 75 35Z',
      medidas: [{ n: 'Ancho de pecho', d: 'M72 90H168', en: [72, 90], como: pecho, ...cPecho }, { n: 'Ancho de cintura', d: 'M82 130H158', en: [82, 130], como: cintura, ...cCintura },
        { n: 'Ancho de cadera', d: 'M72 170H168', en: [72, 170], como: cadera, ...cCadera }, { n: 'Largo', d: 'M218 25V235', en: [218, 130], como: largo },
        { n: 'Ancho de hombro', d: 'M75 36H165', en: [75, 36], como: hombro, ...cHombro }] },
    pantalon: { nombre: 'Pantalón, short o falda', como: PRENDA,
      contorno: 'M80 25H160L180 235H132L120 95L108 235H60Z',
      medidas: [{ n: 'Ancho de cintura', d: 'M80 27H160', en: [80, 27], como: 'Mide de lado a lado en la pretina.', ...cCintura, comoC: 'Rodea tu cintura a la altura donde te queda la pretina.' }, { n: 'Ancho de cadera', d: 'M76 66H164', en: [76, 66], como: cadera, ...cCadera },
        { n: 'Largo', d: 'M218 25V235', en: [218, 130], como: 'Mide desde la pretina hasta el borde de abajo.' },
        { n: 'Entrepierna', d: 'M120 95L132 235', en: [127, 170], como: 'Mide desde la unión de las piernas hasta el borde de abajo.' }, { n: 'Tiro', d: 'M120 25V95', en: [120, 46], como: 'Mide desde la pretina hasta la unión de las piernas.' }] },
    calzado: { nombre: 'Calzado', como: 'Pisa una hoja de papel, marca el talón y la punta del dedo más largo, y mide entre las dos marcas.',
      contorno: 'M95 40Q125 12 150 45Q172 90 157 140Q150 175 152 205Q148 238 122 238Q96 238 94 205Q96 170 84 130Q72 75 95 40Z',
      medidas: [{ n: 'Largo del pie', d: 'M205 27V238', en: [205, 130], como: 'Del talón a la punta del dedo más largo.' }, { n: 'Ancho del pie', d: 'M80 95H165', en: [80, 95], como: 'De lado a lado en la parte más ancha.' }] },
    otro: { nombre: 'Otro (sin dibujo)', como: '', contorno: '', medidas: [] }
  };
  const limpio = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

  const es = (nombre, col) => !!nombre && limpio(nombre) === limpio(col);
  const esContorno = g => g.columnas.some(col => TIPOS[g.tipo].medidas.some(m => es(m.c, col)));

  // Las medidas de la guía que tienen dibujo y explicación, en el orden de la tabla y con el nombre que lleva ahí.
  function conocidas(g) {
    const contorno = esContorno(g), usadas = new Set();
    return g.columnas.flatMap(col => {
      const m = TIPOS[g.tipo].medidas.find(x => !usadas.has(x) && (es(x.n, col) || es(x.c, col)));
      if (!m) return [];
      usadas.add(m);
      return [{ ...m, n: col, como: (m.c ? es(m.c, col) : contorno && m.comoC) ? m.comoC : m.como }];
    });
  }
  // Las que inventó la tienda.
  const propias = g => { const c = conocidas(g).map(m => m.n); return g.columnas.filter(col => !c.includes(col)); };
  const como = g => !conocidas(g).length ? '' : esContorno(g) ? CONTORNO : TIPOS[g.tipo].como;

  function dibujo(g) {
    const ms = conocidas(g);
    if (!ms.length) return null;
    const s = (tag, a, texto) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in a) n.setAttribute(k, a[k]); if (texto) n.textContent = texto; return n; };
    const svg = s('svg', { viewBox: '0 0 240 260', class: 'dibujo-guia', 'aria-hidden': 'true' });
    svg.append(s('path', { d: TIPOS[g.tipo].contorno, class: 'contorno' }));
    ms.forEach(m => svg.append(s('path', { d: m.d, class: 'medida' })));
    ms.forEach((m, i) => svg.append(s('circle', { cx: m.en[0], cy: m.en[1], r: 12 }), s('text', { x: m.en[0], y: m.en[1] + 4.5, 'text-anchor': 'middle' }, i + 1)));
    return svg;
  }
  window.TLA.medidas = { TIPOS, limpio, es, esContorno, conocidas, propias, como, dibujo };
})();
