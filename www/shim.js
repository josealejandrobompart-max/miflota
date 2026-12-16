/* MiFlota · capa de la app independiente (teléfono y computadora).
   Reemplaza el entorno de Claude: datos en Supabase con usuario, copia local sin internet,
   descargas, fotos y aviso de versión nueva. La app (index.html) no sabe la diferencia. */
(function () {
  const CFG = window.MF_CONFIG || {};
  const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const PL = (window.Capacitor && window.Capacitor.Plugins) || {};
  /* la sesión se guarda en el almacenamiento permanente del equipo (teléfono: Preferences; computadora: archivo en la carpeta de la app),
     no solo en el navegador interno, que Android o Windows pueden limpiar */
  const LSb = { getItem: k => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v), removeItem: k => localStorage.removeItem(k) };
  const PERM = NATIVE && PL.Preferences ? {
    getItem: async k => { const v = (await PL.Preferences.get({ key: k })).value; return v != null ? v : LSb.getItem(k); },
    setItem: async (k, v) => { LSb.setItem(k, v); await PL.Preferences.set({ key: k, value: v }); },
    removeItem: async k => { LSb.removeItem(k); await PL.Preferences.remove({ key: k }); }
  } : window.mfDesktop && window.mfDesktop.store ? {
    getItem: async k => { const v = await window.mfDesktop.store.get(k); return v != null ? v : LSb.getItem(k); },
    setItem: async (k, v) => { LSb.setItem(k, v); await window.mfDesktop.store.set(k, v); },
    removeItem: async k => { LSb.removeItem(k); await window.mfDesktop.store.remove(k); }
  } : LSb;
  const sb = window.supabase.createClient(CFG.url, CFG.anon, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'mf-auth', storage: PERM },
    realtime: { params: { eventsPerSecond: 5 } }
  });
  window.MF = { sb, rol: null, email: null };
  if (NATIVE && PL.StatusBar) { try { PL.StatusBar.setOverlaysWebView({ overlay: false }); PL.StatusBar.setBackgroundColor({ color: '#0f357a' }); PL.StatusBar.setStyle({ style: 'DARK' }); } catch (e) { } }
  if (NATIVE) { const st = document.createElement('style'); st.textContent = '.top{padding-top:env(safe-area-inset-top)}#mf-login{padding-top:calc(20px + env(safe-area-inset-top))}main{padding-bottom:calc(48px + env(safe-area-inset-bottom))}'; document.head.appendChild(st); }

  /* ---------- estilos de las pantallas propias ---------- */
  const css = document.createElement('style');
  css.textContent = `
  #mf-login{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:light-dark(#f4f7fc,#0b1220);color:light-dark(#0f1a2e,#e8eef8);font-family:Inter,system-ui,sans-serif;padding:20px}
  #mf-login .bx{width:100%;max-width:360px;background:light-dark(#fff,#131c2e);border:1px solid light-dark(#dbe3f0,#22304a);border-radius:16px;padding:26px;box-shadow:0 8px 30px rgba(15,53,122,.08)}
  #mf-login h1{margin:0 0 2px;font:700 26px 'Inter Tight',Inter,sans-serif;color:inherit}
  #mf-login p{margin:0 0 16px;color:light-dark(#5a6780,#93a3bd);font-size:14px}
  #mf-login label{display:block;font-size:13px;color:#5a6780;margin:10px 0 4px}
  #mf-login input{width:100%;box-sizing:border-box;min-height:44px;border:1px solid light-dark(#c8d3e6,#2c3c5a);border-radius:10px;padding:0 12px;font-size:16px;background:light-dark(#fff,#0b1220);color:inherit}
  #mf-login button{width:100%;min-height:46px;margin-top:16px;border:0;border-radius:10px;background:#164aa6;color:#fff;font-size:16px;font-weight:600}
  #mf-login .lnk{background:none;color:light-dark(#164aa6,#8fb4ff);min-height:0;margin-top:12px;font-weight:500;font-size:14px}
  #mf-login .err{color:#c0392b;font-size:14px;min-height:20px;margin-top:10px}
  #mf-bar{position:fixed;left:0;right:0;bottom:0;z-index:9000;background:#164aa6;color:#fff;font:500 14px Inter,sans-serif;padding:10px 14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
  #mf-bar a,#mf-bar button{background:#fff;color:#164aa6;border:0;border-radius:8px;padding:6px 12px;font-weight:600;text-decoration:none;font-size:14px}
  #mf-user{border:1px solid #dbe3f0;background:#fff;color:#164aa6;margin-left:8px;border-radius:999px;padding:4px 10px;font:600 12px Inter,sans-serif;cursor:pointer;white-space:nowrap}
  #mf-panel table{width:100%;border-collapse:collapse;font-size:14px}#mf-panel td,#mf-panel th{padding:6px;border-bottom:1px solid #e5eaf3;text-align:left}
  #mf-panel select,#mf-panel input{min-height:36px}`;
  document.head.appendChild(css);

  /* ---------- inicio de sesión ---------- */
  let listo, falla;
  const sesionLista = new Promise((a, b) => { listo = a; falla = b; });

  function pantallaLogin(msg, modo) {
    let el = document.getElementById('mf-login');
    if (!el) { el = document.createElement('div'); el.id = 'mf-login'; document.body.appendChild(el); }
    const reg = modo === 'registro';
    el.innerHTML = `<form class=bx><h1>MiFlota</h1><p>${reg ? 'Crea tu cuenta. El administrador debe aprobarla.' : 'Ingresa con tu usuario.'}</p>
      ${reg ? '<label>Nombre<input name=n autocomplete=name required></label>' : ''}
      <label>Correo<input name=e type=email autocomplete=username required value="${(localStorage.getItem('mf-email') || '').replace(/"/g, '')}"></label>
      <label>Contraseña<input name=p type=password autocomplete=${reg ? 'new-password' : 'current-password'} minlength=6 required></label>
      <div class=err>${msg || ''}</div>
      <button type=submit>${reg ? 'Crear cuenta' : 'Entrar'}</button>
      <button type=button class=lnk data-x=sw>${reg ? 'Ya tengo cuenta' : 'Crear una cuenta nueva'}</button>
      ${reg ? '' : '<button type=button class=lnk data-x=otp>Entrar con un código enviado a mi correo</button><button type=button class=lnk data-x=rec>Olvidé mi contraseña</button>'}
      <button type=button class=lnk data-x=loc style="color:#5a6780">Seguir sin internet con lo guardado en este equipo</button></form>`;
    const f = el.querySelector('form'), er = el.querySelector('.err');
    f.onsubmit = async ev => {
      ev.preventDefault(); er.textContent = 'Un momento…';
      const e = f.e.value.trim(), p = f.p.value;
      try {
        if (reg) {
          const { error } = await sb.auth.signUp({ email: e, password: p, options: { data: { nombre: f.n.value.trim() } } });
          if (error) throw error;
          const s = (await sb.auth.getSession()).data.session;
          if (!s) { pantallaLogin('Cuenta creada. Revisa tu correo para confirmarla y luego entra.'); return; }
        } else {
          const { error } = await sb.auth.signInWithPassword({ email: e, password: p });
          if (error) throw error;
        }
        localStorage.setItem('mf-email', e);
        await tras();
      } catch (x) { er.textContent = traducir(x); }
    };
    el.querySelector('[data-x=sw]').onclick = () => pantallaLogin('', reg ? '' : 'registro');
    const rc = el.querySelector('[data-x=rec]');
    if (rc) rc.onclick = async () => { const e = f.e.value.trim(); if (!e) { er.textContent = 'Escribe tu correo primero.'; return; }
      const { error } = await sb.auth.resetPasswordForEmail(e); er.textContent = error ? traducir(error) : 'Te enviamos un correo para cambiar la contraseña.'; };
    const ot = el.querySelector('[data-x=otp]');
    if (ot) ot.onclick = async () => {
      const e = f.e.value.trim(); if (!e) { er.textContent = 'Escribe tu correo primero.'; return; }
      er.textContent = 'Enviando código…';
      const { error } = await sb.auth.signInWithOtp({ email: e, options: { shouldCreateUser: false } });
      if (error) { er.textContent = traducir(error); return; }
      el.innerHTML = `<form class=bx><h1>MiFlota</h1><p>Te enviamos un código a <b>${e}</b>. Escríbelo aquí.</p><label>Código<input name=c inputmode=numeric autocomplete=one-time-code maxlength=8 required></label><div class=err></div><button type=submit>Entrar</button><button type=button class=lnk>Volver</button></form>`;
      const g = el.querySelector('form'), er2 = el.querySelector('.err');
      g.querySelector('.lnk').onclick = () => pantallaLogin();
      g.onsubmit = async ev => { ev.preventDefault(); er2.textContent = 'Un momento…';
        const { error } = await sb.auth.verifyOtp({ email: e, token: g.c.value.trim(), type: 'email' });
        if (error) { er2.textContent = /expired|invalid/i.test(error.message) ? 'Código incorrecto o vencido.' : traducir(error); return; }
        await tras(); };
    };
    el.querySelector('[data-x=loc]').onclick = () => { el.remove(); falla(new Error('local')); };
  }
  function traducir(x) {
    const m = String((x && x.message) || x);
    if (/Invalid login/i.test(m)) return 'Correo o contraseña incorrectos.';
    if (/Email not confirmed/i.test(m)) return 'Confirma tu correo antes de entrar (revisa tu bandeja).';
    if (/already registered/i.test(m)) return 'Ese correo ya tiene cuenta. Entra con él.';
    if (/fetch|network/i.test(m)) return 'Sin conexión a internet.';
    return m;
  }
  async function tras() {
    const s = (await sb.auth.getSession()).data.session;
    if (!s) { pantallaLogin(); return; }
    MF.email = s.user.email;
    let rol = localStorage.getItem('mf-rol:' + s.user.id);
    try {
      const { data, error } = await sb.from('miembros').select('rol').eq('user_id', s.user.id).maybeSingle();
      if (error) throw error;
      rol = data ? data.rol : '';
      localStorage.setItem('mf-rol:' + s.user.id, rol);
    } catch (e) { /* sin internet: se usa el último rol conocido */ }
    if (!rol) {
      pantallaLogin('Tu cuenta (' + s.user.email + ') está creada pero el administrador todavía no te dio acceso.');
      const el = document.getElementById('mf-login');
      const b = document.createElement('button'); b.className = 'lnk'; b.textContent = 'Salir'; b.type = 'button';
      b.onclick = async () => { await sb.auth.signOut(); pantallaLogin(); };
      el.querySelector('form').appendChild(b); return;
    }
    MF.rol = rol;
    const el = document.getElementById('mf-login'); if (el) el.remove();
    botonUsuario();
    listo();
  }

  /* ---------- base de datos con la forma que usa la app ---------- */
  const snap = (path, row) => ({ id: path.split('/').slice(1).join('/'), exists: !!row, data: () => (row ? JSON.parse(JSON.stringify(row.data)) : undefined), metadata: { fromCache: false, hasPendingWrites: false } });
  const subsDoc = new Map(), subsCol = new Map();
  let canal = null;
  function realtime() {
    if (canal) return;
    canal = sb.channel('docs').on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, p => {
      const row = p.new && p.new.path ? p.new : null, path = (row || p.old || {}).path; if (!path) return;
      (subsDoc.get(path) || []).forEach(cb => cb(snap(path, row)));
      const col = path.split('/')[0];
      if (row && subsCol.has(col)) subsCol.get(col).forEach(cb => cb({ docs: [snap(path, row)] }));
    }).subscribe();
  }
  const db = {
    doc(path) {
      return {
        async get() { const { data, error } = await sb.from('docs').select('path,data').eq('path', path).maybeSingle(); if (error) throw error; return snap(path, data); },
        async set(obj) {
          if (MF.rol === 'lector') { aviso('Tu usuario es de solo lectura: los cambios no se guardan.'); return; }
          const { data: u } = await sb.auth.getUser();
          const { error } = await sb.from('docs').upsert({ path, data: obj, updated_at: new Date().toISOString(), updated_by: u && u.user ? u.user.id : null });
          if (error) throw error;
        },
        onSnapshot(cb, err) {
          realtime(); if (!subsDoc.has(path)) subsDoc.set(path, []); subsDoc.get(path).push(cb);
          this.get().then(cb, e => err && err(e));
          return () => { const a = subsDoc.get(path) || []; a.splice(a.indexOf(cb), 1); };
        }
      };
    },
    collection(col) {
      return {
        onSnapshot(cb, err) {
          realtime(); if (!subsCol.has(col)) subsCol.set(col, []); subsCol.get(col).push(cb);
          sb.from('docs').select('path,data').like('path', col + '/%').then(({ data, error }) => { if (error) { err && err(error); return; } cb({ docs: (data || []).map(r => snap(r.path, r)) }); });
          return () => {};
        }
      };
    }
  };

  /* ---------- descargas ---------- */
  const downloads = {
    async save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([data], { type: 'text/plain;charset=utf-8' });
      if (NATIVE && PL.Filesystem && PL.Share) {
        const b64 = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
        const w = await PL.Filesystem.writeFile({ path: filename, data: b64, directory: 'CACHE' });
        await PL.Share.share({ title: filename, url: w.uri, dialogTitle: 'Guardar o enviar ' + filename });
        return;
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    }
  };

  /* ---------- fotos (comprobantes, matrículas) ---------- */
  const assets = {
    async upload(blob, opt) {
      const id = Date.now().toString(36) + '-' + crypto.getRandomValues(new Uint32Array(3)).join('').slice(0, 18) + '.jpg';
      const { error } = await sb.storage.from('fotos').upload(id, blob, { contentType: (opt && opt.type) || 'image/jpeg' });
      if (error) throw Object.assign(new Error(error.message), { code: 'upload' });
      return { id };
    }
  };
  /* ---------- lectura con Claude (comprobantes, matrículas, SICOF): necesita internet ---------- */
  async function b64(f) {
    let blob = f;
    if (/^image\//.test(f.type)) {
      try { const bm = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(bm.width, bm.height)), c = document.createElement('canvas');
        c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k); c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
        blob = await new Promise(r => c.toBlob(x => r(x || f), 'image/jpeg', .85)); } catch (e) { }
    }
    const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
    return { type: blob.type || 'image/jpeg', data };
  }
  let ocrListo = null;
  const gratis = (prompt, imgs) => (ocrListo || (ocrListo = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'ocr.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); })))
    .then(() => window.mfOCR.json(prompt, imgs));
  const sample = {
    async json(prompt, opt) {
      const imgs = (opt && opt.images) || [];
      if (localStorage.getItem('mf-ia') !== 'claude' || !navigator.onLine) return gratis(prompt, imgs);
      const images = await Promise.all(imgs.map(b64));
      const { data, error } = await sb.functions.invoke('leer', { body: { prompt, images } });
      if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch (e) { } throw Object.assign(new Error(m), { code: 'leer' }); }
      return data.json;
    }
  };
  window.mfBlob = id => /^https?:/.test(id) ? id : sb.storage.from('fotos').getPublicUrl(id).data.publicUrl;

  /* ---------- enlaces externos (WhatsApp) ---------- */
  const abrir = window.open.bind(window);
  window.open = (url, t, f) => {
    if (NATIVE && /^https?:/.test(url) && PL.AppLauncher) { PL.AppLauncher.openUrl({ url }); return null; }
    return abrir(url, t, f);
  };

  /* ---------- lo que la app pide a "Claude" ---------- */
  window.claude = {
    async use(name) {
      if (name === 'db') {
        try { await sesionLista; } catch (e) { return null; }
        return db;
      }
      if (name === 'downloads') return downloads;
      if (name === 'sample') { try { await sesionLista; } catch (e) { return null; } return MF.rol === 'lector' ? null : sample; }
      if (name === 'assets') { try { await sesionLista; } catch (e) { return null; } return MF.rol === 'lector' ? null : assets; }
      return null; /* sample (lectura con IA) y desktop no existen fuera de Claude */
    }
  };

  /* ---------- barra de usuario y administración ---------- */
  function aviso(t) { const st = document.getElementById('st'); if (st) st.textContent = t; }
  function botonUsuario() {
    if (document.getElementById('mf-user')) return;
    const b = document.createElement('button'); b.id = 'mf-user'; b.textContent = (MF.email || '').split('@')[0] + ' ▾';
    const ref = document.getElementById('inst') || document.querySelector('header .bar, header');
    if (ref && ref.parentNode) ref.parentNode.insertBefore(b, ref); else document.body.appendChild(b);
    b.onclick = panel;
  }
  async function panel() {
    const m = document.getElementById('modal'); if (!m) return;
    document.getElementById('mt').textContent = 'Mi usuario';
    const mb = document.getElementById('mb'), mf = document.getElementById('mf');
    mb.innerHTML = `<div id=mf-panel><p style="margin:0 0 6px"><b>${MF.email}</b> · ${({ admin: 'Administrador', editor: 'Editor', lector: 'Solo lectura' })[MF.rol] || MF.rol}</p>
      ${MF.rol !== 'lector' ? `<label style="display:block;margin:0 0 10px;font-size:14px">Leer comprobantes y documentos con<select id=mf-ia style="display:block;margin-top:4px;width:100%"><option value=gratis>La app, gratis y sin internet</option><option value=claude ${localStorage.getItem('mf-ia') === 'claude' ? 'selected' : ''}>Claude, más preciso (necesita internet y la clave en Supabase)</option></select></label>` : ''}
      <p style="margin:0 0 14px;font-size:13px;color:#5a6780">Versión ${CFG.version}${NATIVE ? ' · teléfono' : window.mfDesktop ? ' · computadora' : ' · navegador'}</p><div id=mf-us></div></div>`;
    mf.innerHTML = `<button class=btn data-mf=out>Cerrar sesión</button><button class=btn data-m=close>Cerrar</button>`;
    m.style.display = 'grid';
    const ia = document.getElementById('mf-ia'); if (ia) ia.onchange = () => localStorage.setItem('mf-ia', ia.value);
    mf.querySelector('[data-mf=out]').onclick = async () => { await sb.auth.signOut(); localStorage.removeItem('tj25-despacho'); location.reload(); };
    if (MF.rol !== 'admin') return;
    const box = document.getElementById('mf-us');
    const pintar = async () => {
      const { data, error } = await sb.from('miembros').select('user_id,email,nombre,rol').order('email');
      if (error) { box.innerHTML = '<p>Sin conexión.</p>'; return; }
      const op = r => ['admin', 'editor', 'lector'].map(x => `<option ${x === r ? 'selected' : ''} value=${x}>${({ admin: 'Administrador', editor: 'Editor', lector: 'Solo lectura' })[x]}</option>`).join('');
      box.innerHTML = `<h3 style="margin:6px 0 8px">Usuarios con acceso</h3><table><tbody>${data.map(u => `<tr><td>${u.nombre ? u.nombre + '<br>' : ''}<small>${u.email}</small></td><td><select data-ur="${u.user_id}">${op(u.rol)}</select></td><td>${u.email === MF.email ? '' : `<button class="btn sm dan" data-uq="${u.user_id}">Quitar</button>`}</td></tr>`).join('')}</tbody></table>
        <h3 style="margin:16px 0 6px">Dar acceso</h3><p style="margin:0 0 8px;font-size:13px;color:#5a6780">La persona crea su cuenta en la app ("Crear una cuenta nueva") y aquí le das acceso con su correo.</p>
        <div style="display:flex;gap:6px;flex-wrap:wrap"><input id=mf-ne type=email placeholder="correo@ejemplo.com" style="flex:1;min-width:180px"><select id=mf-nr>${op('editor')}</select><button class="btn pri" id=mf-na>Dar acceso</button></div><p id=mf-msg style="font-size:13px;color:#c0392b"></p>`;
      box.querySelectorAll('[data-ur]').forEach(s => s.onchange = async () => { await sb.rpc('cambiar_rol', { p_user: s.dataset.ur, p_rol: s.value }); pintar(); });
      box.querySelectorAll('[data-uq]').forEach(s => s.onclick = async () => { if (s.textContent !== '¿Seguro?') { s.textContent = '¿Seguro?'; return; } await sb.rpc('quitar_miembro', { p_user: s.dataset.uq }); pintar(); });
      box.querySelector('#mf-na').onclick = async () => {
        const { error } = await sb.rpc('agregar_miembro', { p_email: box.querySelector('#mf-ne').value.trim(), p_rol: box.querySelector('#mf-nr').value });
        if (error) box.querySelector('#mf-msg').textContent = /no existe/i.test(error.message) ? 'Ese correo todavía no creó su cuenta en MiFlota.' : error.message; else pintar();
      };
    };
    pintar();
  }

  /* ---------- versión nueva ---------- */
  async function revisarVersion() {
    if (!CFG.repo || !navigator.onLine) return;
    try {
      const r = await fetch(`https://api.github.com/repos/${CFG.repo}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) return; const j = await r.json(), v = String(j.tag_name || '').replace(/^v/, '');
      const n = s => s.split('.').map(x => +x || 0), a = n(v), b = n(CFG.version);
      const nueva = a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] > b[2])));
      if (!nueva) return;
      const as = j.assets || [], apk = as.find(x => /\.apk$/i.test(x.name)), exe = as.find(x => /\.exe$/i.test(x.name)), dmg = as.find(x => /\.dmg$/i.test(x.name));
      const url = NATIVE ? apk && apk.browser_download_url : window.mfDesktop ? ((/Mac/i.test(navigator.platform) ? dmg : exe) || {}).browser_download_url : null;
      if (!NATIVE && !window.mfDesktop) return; /* en navegador se actualiza solo al recargar */
      const bar = document.createElement('div'); bar.id = 'mf-bar';
      bar.innerHTML = `<span style="flex:1">Hay una versión nueva de MiFlota (${v}).</span>${url ? `<a href="${url}" target=_blank rel=noopener>Descargar</a>` : ''}<button type=button>Luego</button>`;
      bar.querySelector('button').onclick = () => bar.remove();
      if (url) bar.querySelector('a').onclick = e => { e.preventDefault(); window.open(url, '_blank'); };
      document.body.appendChild(bar);
    } catch (e) { }
  }

  /* ---------- arranque ---------- */
  document.addEventListener('DOMContentLoaded', async () => {
    const s = (await sb.auth.getSession()).data.session;
    /* si hay sesión guardada pero no se pudo renovar (sin internet o señal débil), se entra con lo guardado en vez de pedir la clave otra vez */
    const guardada = await PERM.getItem('mf-auth');
    if (s) tras(); else if (guardada && localStorage.getItem('tj25-despacho')) falla(new Error('local')); else if (!navigator.onLine && localStorage.getItem('tj25-despacho')) falla(new Error('local')); else pantallaLogin();
    setTimeout(revisarVersion, 4000);
  });
  window.addEventListener('online', () => { const st = document.getElementById('st'); if (st && /local|conexión/i.test(st.textContent)) location.reload(); });
})();
