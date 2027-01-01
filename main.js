const { app, BrowserWindow, protocol, net, session, shell } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

// Register a custom scheme so the app loads from a real origin.
// This must run before the app is ready.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'lyra',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

function createWindow() {
  const win = new BrowserWindow({
    width: 440,
    height: 900,
    minWidth: 360,
    minHeight: 600,
    title: 'Lyra',
    backgroundColor: '#0b1a2e',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
    },
  });

  win.loadURL('lyra://app/index.html');

  // Open external links (like the lyrics search) in the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  // Serve the app's own files for the lyra:// scheme.
  protocol.handle('lyra', (request) => {
    const url = new URL(request.url);
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/' || rel === '') rel = '/index.html';

    const filePath = path.join(__dirname, rel);
    if (!filePath.startsWith(__dirname)) {
      return new Response('Forbidden', { status: 403 });
    }
    return net.fetch(pathToFileURL(filePath).toString());
  });

  // YouTube embeds reject requests with no referrer (error 153).
  // Give them a referrer so the official player loads.
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['https://*.youtube.com/*', 'https://*.google.com/*'] },
    (details, callback) => {
      details.requestHeaders['Referer'] = 'https://lyra.app/';
      callback({ requestHeaders: details.requestHeaders });
    }
  );

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
