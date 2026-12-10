// MiFlota para computadora: abre la app guardada dentro del instalador (funciona sin internet).
const { app, BrowserWindow, shell, protocol, net } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
function crear() {
  const w = new BrowserWindow({
    width: 1280, height: 860, show: false, backgroundColor: '#0b1220', minWidth: 380, title: 'MiFlota', icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true, webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.js') }
  });
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  w.once('ready-to-show', () => { w.maximize(); w.show(); });
  w.loadURL('app://miflota/index.html');
}
if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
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
