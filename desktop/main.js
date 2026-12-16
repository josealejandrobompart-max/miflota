// MiFlota para computadora: abre la app guardada dentro del instalador (funciona sin internet)
// y sincroniza con SICOF usando una ventana propia donde el usuario inicia sesión una sola vez.
const { app, BrowserWindow, shell, protocol, net, ipcMain, session } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

let principal = null;
function crear() {
  principal = new BrowserWindow({
    width: 1280, height: 860, show: false, backgroundColor: '#0b1220', minWidth: 380, title: 'MiFlota', icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true, webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.js') }
  });
  principal.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  principal.once('ready-to-show', () => { principal.maximize(); principal.show(); });
  principal.on('closed', () => { app.isQuitting = true; app.quit(); });
  principal.loadURL('app://miflota/index.html');
}

/* ---------- SICOF ---------- */
const SICOF = 'https://web.sicof.com.ec';
const REPORTE = SICOF + '/Reportes/MarcacionesporDespacho';
let ventanaSicof = null;
function sesionSicof() { return session.fromPartition('persist:sicof'); }
async function abrirSicof() {
  if (ventanaSicof && !ventanaSicof.isDestroyed()) return ventanaSicof;
  ventanaSicof = new BrowserWindow({
    width: 1100, height: 760, show: false, title: 'SICOF · MiFlota', parent: principal || undefined, autoHideMenuBar: true,
    webPreferences: { session: sesionSicof(), contextIsolation: true, sandbox: true }
  });
  ventanaSicof.on('close', e => { if (!app.isQuitting) { e.preventDefault(); ventanaSicof.hide(); } });
  return ventanaSicof;
}
const enReporte = w => w.webContents.getURL().startsWith(REPORTE);
function esperarCarga(w) { return new Promise(r => { if (!w.webContents.isLoading()) return r(); w.webContents.once('did-stop-loading', r); }); }
async function asegurarSesion(w) {
  await w.loadURL(REPORTE).catch(() => {});
  await esperarCarga(w);
  if (enReporte(w) && await w.webContents.executeJavaScript("!!document.querySelector('input[id^=veh_]')")) return true;
  // pide iniciar sesión: se muestra la ventana de SICOF y se espera hasta 5 minutos
  w.show(); w.focus();
  const fin = Date.now() + 5 * 60 * 1000;
  while (Date.now() < fin) {
    await new Promise(r => setTimeout(r, 2000));
    if (w.isDestroyed()) return false;
    const url = w.webContents.getURL();
    if (!/\/Auth|login/i.test(url) && !url.startsWith(REPORTE)) { await w.loadURL(REPORTE).catch(() => {}); await esperarCarga(w); }
    if (enReporte(w) && await w.webContents.executeJavaScript("!!document.querySelector('input[id^=veh_]')").catch(() => false)) { w.hide(); return true; }
  }
  return false;
}
const LECTOR = (desde, hasta) => `(async () => {
  const ids = [...document.querySelectorAll('input[id^=veh_]')].map(i => i.value).filter(Boolean).join(',');
  const dias = []; for (let d = new Date('${desde}T12:00:00'); d <= new Date('${hasta}T12:00:00'); d.setDate(d.getDate() + 1)) dias.push(d.toISOString().slice(0, 10));
  const rows = [], kms = [], errores = [];
  for (const f of dias) {
    try { const r = await $.ajax({ url: '/Reportes/GetReportData', type: 'POST', timeout: 90000, data: { VehicleId: ids, FechaInicial: f, FechaFinal: f } }); (r.rows || []).forEach(x => rows.push(x)); }
    catch (e) { errores.push(f + ' marcaciones'); }
  }
  try {
    const h = await fetch('/Recorrido/Recorridokms', { credentials: 'include' }).then(r => r.text());
    const tok = (h.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/) || [])[1] || '';
    const cia = (h.match(/id="CompanyId"[\\s\\S]*?<option[^>]*value="([0-9a-f]{24})"/) || [])[1] || '';
    for (const f of dias) {
      const body = new URLSearchParams({ __RequestVerificationToken: tok, CompanyId: cia, VehicleId: '', Ruta: '', FechaInicial: f, FechaFinal: f });
      const r = await fetch('/RecorridoKms/GetData', { method: 'POST', credentials: 'include', body }).then(r => r.json()).catch(() => null);
      if (r && r.success) (r.rows || []).forEach(x => kms.push({ Unidad: x.Unidad, Fecha: x.Fecha, KmTotales: x.KmTotales })); else errores.push(f + ' km');
    }
  } catch (e) { errores.push('km'); }
  return { ok: true, rows, kms, errores };
})()`;
/* almacén permanente de la sesión de MiFlota (archivo en la carpeta de datos de la app) */
const fs = require('fs');
const archivoStore = () => path.join(app.getPath('userData'), 'miflota-sesion.json');
function leerStore() { try { return JSON.parse(fs.readFileSync(archivoStore(), 'utf8')); } catch (e) { return {}; } }
function escribirStore(o) { try { fs.writeFileSync(archivoStore(), JSON.stringify(o)); } catch (e) { } }
ipcMain.handle('store:get', (_e, k) => { const v = leerStore()[k]; return v == null ? null : v; });
ipcMain.handle('store:set', (_e, k, v) => { const o = leerStore(); o[k] = v; escribirStore(o); return true; });
ipcMain.handle('store:del', (_e, k) => { const o = leerStore(); delete o[k]; escribirStore(o); return true; });
ipcMain.handle('sicof:sync', async (_e, desde, hasta) => {
  if (!/^\d{4}-\d\d-\d\d$/.test(desde) || !/^\d{4}-\d\d-\d\d$/.test(hasta)) return { ok: false, error: 'Fechas no válidas' };
  try {
    const w = await abrirSicof();
    if (!(await asegurarSesion(w))) return { ok: false, error: 'No se inició sesión en SICOF' };
    return await w.webContents.executeJavaScript(LECTOR(desde, hasta));
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
});

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on('second-instance', () => { const w = principal; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
app.on('before-quit', () => { app.isQuitting = true; });
app.whenReady().then(() => {
  const raiz = path.join(__dirname, 'www');
  protocol.handle('app', req => {
    const p = path.normalize(decodeURIComponent(new URL(req.url).pathname)).replace(/^([/\\])+/, '');
    const f = path.join(raiz, p || 'index.html');
    if (!f.startsWith(raiz)) return new Response('no', { status: 403 });
    return net.fetch(pathToFileURL(f).toString());
  });
  crear();
});
app.on('window-all-closed', () => app.quit());
