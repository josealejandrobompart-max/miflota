/* MiFlota · lectura gratis y sin internet: reconoce el texto de la foto en el mismo equipo
   y saca los datos con reglas para comprobantes de bancos de Ecuador, matrículas, licencias y cédulas. */
(function () {
  const base = new URL('lib/ocr/', location.href).href;
  let worker = null;
  async function motor() {
    if (worker) return worker;
    if (!window.Tesseract) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = base + 'tesseract.min.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
    worker = await Tesseract.createWorker('spa', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base + 'lang', gzip: true, workerBlobURL: false });
    return worker;
  }
  async function preparar(f) {
    // escala de grises, más contraste y tamaño útil: mejora mucho las fotos de celular
    try {
      const bm = await createImageBitmap(f), k = Math.min(2, 2200 / Math.max(bm.width, bm.height)), c = document.createElement('canvas');
      c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
      const g = c.getContext('2d'); g.filter = 'grayscale(1) contrast(1.35)'; g.drawImage(bm, 0, 0, c.width, c.height);
      return await new Promise(r => c.toBlob(b => r(b || f), 'image/png'));
    } catch (e) { return f; }
  }
  async function texto(f) { const w = await motor(); const { data } = await w.recognize(await preparar(f)); return data.text || ''; }

  /* ---------- ayudas ---------- */
  const MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };
  const p2 = n => String(n).padStart(2, '0');
  const sinTilde = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  function fechas(t) {
    const out = [], T = sinTilde(t).toLowerCase();
    let m; const re1 = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/g;
    while ((m = re1.exec(T))) { let [, d, mo, y] = m; y = +y < 100 ? 2000 + +y : +y; if (+mo > 12 && +d <= 12) [d, mo] = [mo, d]; if (+mo <= 12 && +d <= 31 && y > 1990 && y < 2100) out.push({ i: m.index, v: `${y}-${p2(mo)}-${p2(d)}` }); }
    const re2 = /\b(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/g;
    while ((m = re2.exec(T))) if (+m[2] <= 12 && +m[3] <= 31) out.push({ i: m.index, v: `${m[1]}-${p2(m[2])}-${p2(m[3])}` });
    const re3 = /\b(\d{1,2})\s*(?:de\s+)?(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*\.?\s*(?:de(?:l)?\s+)?(\d{4})\b/g;
    while ((m = re3.exec(T))) out.push({ i: m.index, v: `${m[3]}-${p2(MESES[m[2]])}-${p2(m[1])}` });
    return out.sort((a, b) => a.i - b.i);
  }
  const lineas = t => t.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  // valor que sigue a una etiqueta (misma línea o la siguiente)
  function tras(t, re) {
    const L = lineas(t);
    for (let i = 0; i < L.length; i++) {
      const m = re.exec(sinTilde(L[i]));
      if (m) { const resto = L[i].slice(m.index + m[0].length).replace(/^[\s:.\-#]+/, '').trim(); if (resto.length > 1) return resto; if (L[i + 1]) return L[i + 1]; }
    }
    return null;
  }
  const num = s => { if (s == null) return null; s = String(s).replace(/[^\d.,]/g, ''); if (!s) return null;
    if (/,\d{2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, ''); const n = parseFloat(s); return isFinite(n) ? n : null; };

  /* ---------- comprobante de pago ---------- */
  const BANCOS = [['pichincha', 'Banco Pichincha'], ['guayaquil', 'Banco Guayaquil'], ['pacifico', 'Banco del Pacífico'], ['produbanco', 'Produbanco'], ['bolivariano', 'Banco Bolivariano'],
    ['internacional', 'Banco Internacional'], ['austro', 'Banco del Austro'], ['banecuador', 'BanEcuador'], ['machala', 'Banco de Machala'], ['loja', 'Banco de Loja'], ['diners', 'Diners Club'],
    ['jep', 'Cooperativa JEP'], ['jardin azuayo', 'Cooperativa Jardín Azuayo'], ['deuna', 'Deuna (Pichincha)'], ['solidario', 'Banco Solidario'], ['procredit', 'Banco ProCredit'], ['amazonas', 'Banco Amazonas'], ['citibank', 'Citibank'], ['coopmego', 'Cooperativa Mego'], ['29 de octubre', 'Cooperativa 29 de Octubre']];
  function comprobante(t, prompt) {
    const T = sinTilde(t).toLowerCase(), r = { monto: null, fecha: null, metodo: 'Transferencia', banco: null, ref: null, ordenante: null, concepto: null, disco: null };
    // monto: junto a "monto/valor/total/importe", si no el primer $
    const mm = /(monto|valor|total|importe|cantidad)[^\d$\n]{0,25}\$?\s*([\d.,]+\d)/i.exec(T) || /\$\s*([\d.,]+\d)/.exec(T) || /(usd)\s*([\d.,]+\d)/i.exec(T);
    if (mm) r.monto = num(mm[mm.length - 1]);
    const f = fechas(t); if (f.length) r.fecha = f[0].v;
    const b = BANCOS.find(([k]) => T.includes(k)); if (b) r.banco = b[1];
    if (/deposit/.test(T)) r.metodo = 'Depósito'; else if (/efectivo|recibo de caja/.test(T)) r.metodo = 'Efectivo';
    const rf = /(comprobante|referencia|documento|transacci[o0]n|secuencial|n[uo°º]\.?\s*de\s*(?:operaci[o0]n|transacci[o0]n)|n[uú]mero)[^\d\n]{0,20}(\d{5,})/i.exec(T) || /\b(\d{8,})\b/.exec(T);
    if (rf) r.ref = rf[rf.length - 1];
    r.ordenante = limpiarNombre(tras(t, /(ordenante|cuenta origen|nombre del ordenante|enviado por|de parte de|remitente|depositante|titular origen|desde)\b/i));
    r.concepto = tras(t, /(concepto|descripcion|motivo|detalle|referencia del pago)\b/i);
    // disco: en el concepto, o por el nombre de quien paga
    const dc = /(disco|unidad|bus|carro)\s*(?:n[°º.o]*\s*)?(\d{1,3})/i.exec(sinTilde(r.concepto || '') + ' ' + T);
    if (dc) r.disco = String(+dc[2]).padStart(2, '0');
    else if (r.ordenante && prompt) {
      const lista = [...prompt.matchAll(/^(\d{1,3}):\s*(.+)$/gm)].map(x => ({ d: x[1], n: sinTilde(x[2]).toUpperCase() })).filter(x => !/SIN NOMBRE/.test(x.n));
      const pal = sinTilde(r.ordenante).toUpperCase().split(/\s+/).filter(w => w.length > 2);
      let best = null, bs = 0; for (const x of lista) { const s = pal.filter(w => x.n.includes(w)).length; if (s > bs) { bs = s; best = x; } }
      if (best && bs >= 2) r.disco = best.d;
    }
    return r;
  }
  function limpiarNombre(s) { if (!s) return null; s = s.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ\s.]/g, ' ').replace(/\s+/g, ' ').trim(); return s.length > 3 ? s.toUpperCase() : null; }

  /* ---------- matrícula, licencia, cédula ---------- */
  function documento(t, prompt) {
    const T = sinTilde(t).toUpperCase(), tipoU = (/es: "([^"]+)"/.exec(prompt) || [])[1] || '';
    const tipo = /MATRICULA/.test(T) || /Matr/.test(tipoU) ? 'matricula' : /LICENCIA/.test(T) || /Licencia/.test(tipoU) ? 'licencia' : /CEDULA|IDENTIDAD|IDENTIFICACION/.test(T) || /Cédula/.test(tipoU) ? 'cedula' : /REVISION/.test(T) ? 'revision' : /SOAT|SPPAT/.test(T) ? 'soat' : 'otro';
    const v = s => (s || '').replace(/^[\s:]+/, '').trim() || null, una = s => s ? s.split(/\s{2,}/)[0].trim() : null;
    const placa = (/\b([A-Z]{3})\s?-?\s?(\d{3,4})\b/.exec(T) || []).slice(1).join('') || null;
    const ced = (/\b(\d{10}(?:\d{3})?)\b/.exec(T) || [])[1] || null;
    const fs = fechas(t), etiqueta = /(CADUC|VENC|VALID|EXPIRA|HASTA)/;
    let vence = null; const L = lineas(sinTilde(t).toUpperCase());
    for (let i = 0; i < L.length && !vence; i++) if (etiqueta.test(L[i])) { const f = fechas(L[i] + ' ' + (L[i + 1] || '')); if (f.length) vence = f[f.length - 1].v; }
    if (!vence && fs.length) vence = fs.map(x => x.v).sort().pop();
    const anio = (/\b(?:ANO|AÑO|MODELO)\b[^\d]{0,12}((?:19|20)\d{2})/.exec(T) || /\b((?:19|20)\d{2})\b/.exec(T) || [])[1] || null;
    const r = { tipo, vehiculo: {}, propietario: {}, persona: {}, licencia: {}, vence };
    if (tipo === 'matricula' || tipo === 'revision' || tipo === 'soat') {
      r.vehiculo = { placa, marca: una(v(tras(t, /\bMARCA\b/i))), modelo: una(v(tras(t, /\bMODELO\b/i))), anio, color: una(v(tras(t, /\bCOLOR\b/i))), clase: una(v(tras(t, /\bCLASE\b/i))),
        servicio: una(v(tras(t, /\bSERVICIO\b/i))), capacidad: (/(PASAJEROS|CAPACIDAD|OCUPANTES)[^\d]{0,15}(\d{1,3})/.exec(T) || [])[2] || null,
        chasis: (/(CHASIS|VIN)[^A-Z0-9]{0,6}([A-Z0-9]{11,17})/.exec(T) || [])[2] || null, motor: (/MOTOR[^A-Z0-9]{0,6}([A-Z0-9]{6,20})/.exec(T) || [])[1] || null };
      r.propietario = { nombre: limpiarNombre(tras(t, /\b(PROPIETARIO|NOMBRES?|RAZON SOCIAL)\b/i)), cedula: ced };
    }
    if (tipo === 'licencia' || tipo === 'cedula') {
      const nom = limpiarNombre(tras(t, /\b(APELLIDOS Y NOMBRES|NOMBRES?|APELLIDOS)\b/i));
      r.persona = { nombre: nom, cedula: ced };
      if (tipo === 'licencia') r.licencia = { tipo: (/\b(?:TIPO|CATEGORIA)\b[^A-Z]{0,6}([A-G]\d?)\b/.exec(T) || /\bTIPO\s+([A-G])\b/.exec(T) || [])[1] || null, vence };
    }
    return r;
  }

  window.mfOCR = {
    async json(prompt, imgs) {
      if (!imgs || !imgs.length) throw Object.assign(new Error('La lectura gratis solo funciona con fotos.'), { code: 'ocr' });
      const t = await texto(imgs[0]);
      if (/comprobante de pago/i.test(prompt)) return comprobante(t, prompt);
      if (/documento de una unidad/i.test(prompt)) return documento(t, prompt);
      return { fecha: null, vueltas: [] }; // fotos de SICOF: usar el Excel o la lectura con Claude
    },
    _comprobante: comprobante, _documento: documento, _texto: texto
  };
})();
