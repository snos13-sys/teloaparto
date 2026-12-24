// Comprime las fotos en el navegador antes de subirlas: una grande (hasta 1200 px, unos 200 KB) y una miniatura.
(function () {
  const { ErrorApi } = window.TLA;

  async function abrir(archivo) {
    const url = URL.createObjectURL(archivo);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } catch (e) {
      throw new ErrorApi('No se pudo abrir "' + archivo.name + '". Usa una foto JPG, PNG o WebP.', 'foto');
    } finally { URL.revokeObjectURL(url); }
  }

  const aBlob = (c, tipo, q) => new Promise(r => c.toBlob(r, tipo, q));

  async function reducir(img, lado, tope) {
    let escala = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * escala));
      c.height = Math.max(1, Math.round(img.naturalHeight * escala));
      const x = c.getContext('2d');
      x.fillStyle = '#fff';           // un PNG transparente no debe quedar con fondo negro
      x.fillRect(0, 0, c.width, c.height);
      x.imageSmoothingQuality = 'high';
      x.drawImage(img, 0, 0, c.width, c.height);
      for (const q of [0.82, 0.7, 0.58, 0.46]) {
        let b = await aBlob(c, 'image/webp', q);
        if (!b || b.type !== 'image/webp') b = await aBlob(c, 'image/jpeg', q);   // Safari no genera WebP
        if (b && b.size <= tope) return b;
      }
      escala *= 0.75;
    }
    throw new ErrorApi('No se pudo comprimir la foto. Prueba con otra.', 'foto');
  }

  window.TLA.comprimir = async archivo => {
    const img = await abrir(archivo);
    return { grande: await reducir(img, 1200, 200 * 1024), mini: await reducir(img, 400, 30 * 1024) };
  };
})();
