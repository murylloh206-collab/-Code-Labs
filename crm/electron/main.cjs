// Processo principal do CodeLabs CRM (Electron).
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const DEV = !!process.env.CRM_DEV;
const dataFile = () => path.join(app.getPath('userData'), 'codelabs-crm.json');
let win;

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1080, minHeight: 680,
    backgroundColor: '#0a0f0c', title: 'CodeLabs CRM', show: false,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => { win.show(); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:|^mailto:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (/^https?:/.test(url) && !url.startsWith('http://localhost:5199')) { e.preventDefault(); shell.openExternal(url); } });
  if (DEV) win.loadURL('http://localhost:5199'); else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

app.whenReady().then(() => {
  app.setAppUserModelId('br.com.codelabs.crm');
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

/* ---- dados: um arquivo JSON na pasta do usuário, com cópia de segurança ---- */
ipcMain.handle('db:load', () => {
  try { return fs.readFileSync(dataFile(), 'utf8'); } catch { return null; }
});
ipcMain.handle('db:save', (_e, json) => {
  try {
    const f = dataFile();
    if (fs.existsSync(f)) { try { fs.copyFileSync(f, f + '.bak'); } catch {} }
    const tmp = f + '.tmp';
    fs.writeFileSync(tmp, json, 'utf8');
    fs.renameSync(tmp, f);
    return true;
  } catch (err) { return false; }
});
ipcMain.handle('db:path', () => dataFile());
ipcMain.handle('db:reveal', () => { shell.showItemInFolder(dataFile()); });

/* ---- PDF: renderiza o HTML do documento e salva como A4 ---- */
ipcMain.handle('pdf:save', async (_e, { html, filename }) => {
  const pdfWin = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  const tmp = path.join(os.tmpdir(), 'codelabs-crm-' + Date.now() + '.html');
  try {
    // arquivo temporário (um data: URL estoura o limite de 2 MB quando o PDF tem várias telas)
    fs.writeFileSync(tmp, html, 'utf8');
    await pdfWin.loadFile(tmp);
    await pdfWin.webContents.executeJavaScript('document.fonts.ready.then(()=>Promise.all(Array.from(document.images).map((i)=>i.decode?i.decode().catch(()=>0):0))).then(()=>true)');
    await new Promise((r) => setTimeout(r, 250));
    const buf = await pdfWin.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true, margins: { marginType: 'none' } });
    let target = process.env.CRM_TEST_SAVE;
    if (!target) {
      const res = await dialog.showSaveDialog(win, {
        title: 'Salvar PDF', defaultPath: path.join(app.getPath('documents'), filename || 'documento-codelabs.pdf'),
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });
      if (res.canceled || !res.filePath) return { ok: false, canceled: true };
      target = res.filePath;
    }
    fs.writeFileSync(target, buf);
    if (!process.env.CRM_TEST_SAVE) shell.showItemInFolder(target);
    return { ok: true, path: target };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  } finally { pdfWin.destroy(); try { fs.unlinkSync(tmp); } catch {} }
});

ipcMain.handle('backup:export', async (_e, { json, filename }) => {
  const res = await dialog.showSaveDialog(win, { title: 'Salvar cópia de segurança', defaultPath: path.join(app.getPath('documents'), filename), filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (res.canceled || !res.filePath) return { ok: false };
  fs.writeFileSync(res.filePath, json, 'utf8');
  return { ok: true, path: res.filePath };
});
ipcMain.handle('backup:import', async () => {
  const res = await dialog.showOpenDialog(win, { title: 'Abrir cópia de segurança', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (res.canceled || !res.filePaths[0]) return null;
  return fs.readFileSync(res.filePaths[0], 'utf8');
});

ipcMain.handle('notify', (_e, { title, body }) => {
  if (Notification.isSupported()) { const n = new Notification({ title, body, icon: path.join(__dirname, '..', 'build', 'icon.png') }); n.on('click', () => { if (win) { win.show(); win.focus(); } }); n.show(); return true; }
  return false;
});
ipcMain.handle('open:external', (_e, url) => { if (/^https?:|^mailto:/.test(url)) shell.openExternal(url); });

/* ---- atualização (electron-updater, provider "generic" no bucket "releases" do Supabase) ----
   Cada versão fica em releases/windows/<versão>/ (latest.yml + .exe + .blockmap).
   O CRM descobre a versão nova pela tabela app_releases e pede aqui para baixar e instalar. */
const { autoUpdater } = require('electron-updater');
const pkgInfo = (() => { try { return require('../package.json'); } catch { return {}; } })();
const UPDATE_BASE = String(pkgInfo.updateBase || '').replace(/\/+$/, '');
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.logger = null;

const sendUpdate = (status) => { if (win && !win.isDestroyed()) win.webContents.send('update:status', status); };
autoUpdater.on('checking-for-update', () => sendUpdate({ state: 'checking' }));
autoUpdater.on('update-available', (info) => sendUpdate({ state: 'available', version: info.version }));
autoUpdater.on('update-not-available', (info) => sendUpdate({ state: 'none', version: info.version }));
autoUpdater.on('download-progress', (p) => sendUpdate({ state: 'downloading', percent: p.percent, transferred: p.transferred, total: p.total }));
autoUpdater.on('update-downloaded', (info) => sendUpdate({ state: 'downloaded', version: info.version }));
autoUpdater.on('error', (err) => sendUpdate({ state: 'error', message: String((err && err.message) || err) }));

ipcMain.handle('update:check', async (_e, version) => {
  if (!app.isPackaged) return { ok: false, error: 'Atualização automática só funciona no app instalado (não no modo de desenvolvimento).' };
  if (!UPDATE_BASE) return { ok: false, error: 'Este instalador foi gerado sem o endereço de atualizações.' };
  if (!/^\d+\.\d+\.\d+$/.test(String(version || ''))) return { ok: false, error: 'Versão inválida.' };
  try {
    autoUpdater.setFeedURL({ provider: 'generic', url: `${UPDATE_BASE}/${version}` });
    const r = await autoUpdater.checkForUpdates();
    const found = r && r.updateInfo ? r.updateInfo.version : null;
    return { ok: true, version: found, available: !!found && found !== app.getVersion() };
  } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
});
ipcMain.handle('update:download', async () => {
  try { await autoUpdater.downloadUpdate(); return { ok: true }; } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
});
// silencioso (true): o instalador é "assistido" (oneClick: false) e, sem isso, mostraria o assistente inteiro de novo
ipcMain.handle('update:install', () => { setImmediate(() => autoUpdater.quitAndInstall(true, true)); return true; });
ipcMain.handle('app:version', () => app.getVersion());
