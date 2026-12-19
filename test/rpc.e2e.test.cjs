const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const Database = require('better-sqlite3');
const { BotService } = require('../dist/whatsapp/bot.service');

const root = path.resolve(__dirname, '..');
let dataDir;
let server;
let firebaseServer;
let baseUrl;
let firebaseHost;
let startupOutput = '';
let switchedDir;
let deniedDir;
const verifyToken = 'test-verify-token';
const appSecret = 'test-whatsapp-app-secret';
const syncSecret = 'test-whatsapp-sync-secret-which-is-long-enough';
const phoneNumberId = '123456789';
const firebaseUsers = new Map();
const firebaseTokens = new Map();
const passwordResetRequests = [];

function addFirebaseUser(email, password, emailVerified = true) {
  const user = { localId: `firebase-${firebaseUsers.size + 1}`, email, password, emailVerified };
  firebaseUsers.set(email.toLowerCase(), user);
  return user;
}

function startFirebaseEmulator() {
  firebaseServer = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      const request = JSON.parse(body || '{}');
      const action = new URL(req.url, 'http://localhost').pathname.split('/').pop();
      const respond = (status, data) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(data));
      };
      const tokenFor = (user) => {
        const idToken = `test-token-${user.localId}`;
        firebaseTokens.set(idToken, user);
        return idToken;
      };
      if (action === 'accounts:signInWithPassword') {
        const user = firebaseUsers.get(String(request.email || '').toLowerCase());
        if (!user || user.password !== request.password) return respond(400, { error: { message: 'INVALID_LOGIN_CREDENTIALS' } });
        return respond(200, {
          localId: user.localId, email: user.email, emailVerified: user.emailVerified,
          idToken: tokenFor(user), refreshToken: 'test-refresh-token', expiresIn: '3600',
        });
      }
      if (action === 'accounts:signUp') {
        const email = String(request.email || '').toLowerCase();
        if (firebaseUsers.has(email)) return respond(400, { error: { message: 'EMAIL_EXISTS' } });
        const user = addFirebaseUser(email, request.password, false);
        user.displayName = request.displayName;
        return respond(200, {
          localId: user.localId, email: user.email, emailVerified: user.emailVerified,
          idToken: tokenFor(user), refreshToken: 'test-refresh-token', expiresIn: '3600',
        });
      }
      if (action === 'accounts:sendOobCode') {
        if (request.requestType === 'VERIFY_EMAIL') {
          const user = firebaseTokens.get(request.idToken);
          if (!user) return respond(400, { error: { message: 'INVALID_ID_TOKEN' } });
          user.emailVerified = true;
          return respond(200, { email: user.email });
        }
        if (request.requestType === 'PASSWORD_RESET') {
          const user = firebaseUsers.get(String(request.email || '').toLowerCase());
          if (!user) return respond(400, { error: { message: 'EMAIL_NOT_FOUND' } });
          passwordResetRequests.push(user.email);
          return respond(200, { email: user.email });
        }
      }
      if (action === 'accounts:update') {
        const user = firebaseTokens.get(request.idToken);
        if (!user) return respond(400, { error: { message: 'INVALID_ID_TOKEN' } });
        user.password = request.password;
        return respond(200, {
          localId: user.localId, email: user.email, emailVerified: user.emailVerified,
          idToken: tokenFor(user), refreshToken: 'test-refresh-token', expiresIn: '3600',
        });
      }
      if (action === 'accounts:delete') {
        const user = firebaseTokens.get(request.idToken);
        if (!user) return respond(400, { error: { message: 'INVALID_ID_TOKEN' } });
        firebaseUsers.delete(user.email.toLowerCase());
        return respond(200, { localId: user.localId });
      }
      return respond(404, { error: { message: 'NOT_FOUND' } });
    });
  });
  return new Promise((resolve) => {
    firebaseServer.listen(0, '127.0.0.1', () => {
      firebaseHost = `127.0.0.1:${firebaseServer.address().port}`;
      resolve();
    });
  });
}

async function rpc(channel, data = {}, cookie) {
  const response = await fetch(`${baseUrl}/api/rpc`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost:3000',
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify({ channel, data }),
  });
  const result = await response.json();
  return { result, cookie: response.headers.get('set-cookie')?.split(';')[0] || cookie };
}

before(async () => {
  addFirebaseUser('admin@imper.test', 'admin123');
  await startFirebaseEmulator();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'imper-back-test-'));
  const port = 31000 + Math.floor(Math.random() * 20000);
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['dist/main.js'], {
    cwd: root,
    env: {
      ...process.env,
      IMPER_DATA_DIR: dataDir,
      IMPER_FRONT_ORIGIN: 'http://localhost:3000',
      IMPER_SESSION_SECRET: 'integration-test-secret-longer-than-thirty-two-characters',
      PORT: String(port),
      IMPER_COOKIE_SECURE: 'false',
      WHATSAPP_VERIFY_TOKEN: verifyToken,
      WHATSAPP_APP_SECRET: appSecret,
      WHATSAPP_ACCESS_TOKEN: 'test-token-never-used',
      WHATSAPP_PHONE_NUMBER_ID: phoneNumberId,
      WHATSAPP_GRAPH_API_VERSION: 'v23.0',
      WHATSAPP_SYNC_SECRET: syncSecret,
      WHATSAPP_DB_PATH: path.join(dataDir, 'whatsapp.db'),
      FIREBASE_API_KEY: 'test-firebase-api-key',
      FIREBASE_AUTH_EMULATOR_HOST: firebaseHost,
      FIREBASE_BOOTSTRAP_ADMIN_EMAIL: 'admin@imper.test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (b) => { startupOutput += b.toString(); });
  server.stderr.on('data', (b) => { startupOutput += b.toString(); });
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Backend finalizó durante el arranque:\n${startupOutput}`);
    try {
      const { result } = await rpc('auth:me');
      if (result.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Tiempo de espera al arrancar backend:\n${startupOutput}`);
});

after(async () => {
  if (server && server.exitCode === null) {
    const exited = new Promise((resolve) => server.once('exit', resolve));
    server.kill();
    await exited;
  }
  if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
  if (switchedDir) fs.rmSync(switchedDir, { recursive: true, force: true });
  if (deniedDir) fs.rmSync(deniedDir, { recursive: true, force: true });
  if (firebaseServer) await new Promise((resolve) => firebaseServer.close(resolve));
});

test('provisiona usuarios Firebase nuevos sin columnas inexistentes en users', async () => {
  addFirebaseUser('nuevo@imper.test', 'clave123');
  const firstLogin = await rpc('auth:login', { email: 'nuevo@imper.test', password: 'clave123' });
  assert.equal(firstLogin.result.ok, true, firstLogin.result.error);
  assert.equal(firstLogin.result.data.role, 'cajero');

  const secondLogin = await rpc('auth:login', { email: 'nuevo@imper.test', password: 'clave123' });
  assert.equal(secondLogin.result.ok, true, secondLogin.result.error);
  assert.equal(secondLogin.result.data.id, firstLogin.result.data.id);
});

test('aísla clientes, regenera sesión al autenticar y limita el origen', async () => {
  const anonymous = await rpc('auth:me');
  assert.deepEqual(anonymous.result, { ok: true, data: null });
  const loggedIn = await rpc('auth:login', { email: 'admin@imper.test', password: 'admin123' });
  assert.equal(loggedIn.result.ok, true);
  assert.match(loggedIn.cookie, /imper\.sid=/);
  assert.equal(loggedIn.result.data.role, 'admin');
  assert.deepEqual((await rpc('auth:me')).result, { ok: true, data: null });
  assert.equal((await rpc('auth:me', {}, loggedIn.cookie)).result.data.username, 'admin');
  assert.deepEqual((await rpc('auth:forgotPassword', { email: 'admin@imper.test' })).result, {
    ok: true, data: { requested: true },
  });
  assert.ok(passwordResetRequests.includes('admin@imper.test'));
  assert.deepEqual((await rpc('auth:forgotPassword', { email: 'unknown@imper.test' })).result, {
    ok: true, data: { requested: true },
  });
  addFirebaseUser('unverified@imper.test', 'not-verified', false);
  const unverified = await rpc('auth:login', { email: 'unverified@imper.test', password: 'not-verified' });
  assert.equal(unverified.result.ok, false);
  assert.match(unverified.result.error, /Verifica tu correo/);
  assert.equal((await rpc('auth:changePassword', {
    oldPassword: 'admin123', newPassword: 'admin456',
  }, loggedIn.cookie)).result.data, true);
  const changedPasswordSession = await rpc('auth:login', { email: 'admin@imper.test', password: 'admin456' });
  assert.equal(changedPasswordSession.result.ok, true);
  assert.equal((await rpc('auth:changePassword', {
    oldPassword: 'admin456', newPassword: 'admin123',
  }, changedPasswordSession.cookie)).result.data, true);

  const badOrigin = await fetch(`${baseUrl}/api/rpc`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://attacker.invalid' },
    body: JSON.stringify({ channel: 'auth:me', data: {} }),
  });
  assert.equal((await badOrigin.json()).ok, false);
});

test('los pedidos no descuentan stock y las ventas rechazan insuficiencia sin cambios parciales', async () => {
  const admin = await rpc('auth:login', { email: 'admin@imper.test', password: 'admin123' });
  const cookie = admin.cookie;
  const product = await rpc('inventory:save', {
    name: 'Producto de prueba', sku: 'TEST-001', price: 2500, cost: 800, stock: 5,
    min_stock: 0, unit: 'und', track_stock: 1,
  }, cookie);
  assert.equal(product.result.ok, true);
  const id = product.result.data.id;

  const order = await rpc('orders:create', {
    orderType: 'recoger', customerName: 'Cliente de prueba', customerPhone: '3001234567',
    items: [{ productId: id, quantity: 2 }],
  }, cookie);
  assert.equal(order.result.ok, true);
  assert.equal((await rpc('inventory:get', { id }, cookie)).result.data.stock, 5);

  const sale = await rpc('sales:create', {
    paymentMethod: 'efectivo', cashReceived: 10000, items: [{ productId: id, quantity: 2 }],
  }, cookie);
  assert.equal(sale.result.ok, true);
  assert.equal((await rpc('inventory:get', { id }, cookie)).result.data.stock, 3);
  const insufficient = await rpc('sales:create', {
    paymentMethod: 'efectivo', cashReceived: 50000, items: [{ productId: id, quantity: 4 }],
  }, cookie);
  assert.equal(insufficient.result.ok, false);
  assert.match(insufficient.result.error, /Stock insuficiente/);
  assert.equal((await rpc('inventory:get', { id }, cookie)).result.data.stock, 3);
});

test('aplica permisos administrativos y reintegra ingredientes al anular una venta', async () => {
  const admin = await rpc('auth:login', { email: 'admin@imper.test', password: 'admin123' });
  const cashier = await rpc('users:create', {
    username: 'caja', full_name: 'Caja de prueba', email: 'caja@imper.test', password: 'clave123', role: 'cajero',
  }, admin.cookie);
  assert.equal(cashier.result.ok, true);
  const registeredUser = (await rpc('users:list', {}, admin.cookie)).result.data.find((user) => user.id === cashier.result.data.id);
  assert.equal(registeredUser.email, 'caja@imper.test');
  assert.equal(registeredUser.firebase_linked, 1);
  assert.equal((await rpc('users:resetPassword', { id: cashier.result.data.id }, admin.cookie)).result.ok, true);
  assert.ok(passwordResetRequests.includes('caja@imper.test'));
  const cashierSession = await rpc('auth:login', { email: 'caja@imper.test', password: 'clave123' });
  const forbidden = await rpc('users:list', {}, cashierSession.cookie);
  assert.equal(forbidden.result.ok, false);
  assert.match(forbidden.result.error, /administrador/);
  assert.equal((await rpc('users:update', {
    id: cashier.result.data.id, full_name: 'Caja desactivada', role: 'cajero', active: 0,
  }, admin.cookie)).result.ok, true);
  const revoked = await rpc('auth:me', {}, cashierSession.cookie);
  assert.equal(revoked.result.ok, false);
  assert.match(revoked.result.error, /inactiva/);

  const product = await rpc('inventory:save', {
    name: 'Plato receta', sku: 'RECIPE-001', price: 5000, cost: 1000, stock: 0,
    min_stock: 0, unit: 'und', track_stock: 0,
  }, admin.cookie);
  const ingredient = await rpc('ingredients:save', {
    name: 'Harina de prueba', sku: 'ING-001', stock: 10, min_stock: 0, unit: 'gr',
  }, admin.cookie);
  assert.equal((await rpc('recipes:save', {
    productId: product.result.data.id,
    items: [{ ingredientId: ingredient.result.data.id, quantity: 2 }],
  }, admin.cookie)).result.ok, true);
  const sale = await rpc('sales:create', {
    paymentMethod: 'efectivo', cashReceived: 20000,
    items: [{ productId: product.result.data.id, quantity: 2 }],
  }, admin.cookie);
  assert.equal(sale.result.ok, true);
  const used = await rpc('ingredients:list', {}, admin.cookie);
  assert.equal(used.result.data.find((item) => item.id === ingredient.result.data.id).stock, 6);
  assert.equal((await rpc('sales:void', { id: sale.result.data.saleId, reason: 'Prueba de anulación' }, admin.cookie)).result.ok, true);
  const restored = await rpc('ingredients:list', {}, admin.cookie);
  assert.equal(restored.result.data.find((item) => item.id === ingredient.result.data.id).stock, 10);
});

test('genera XLSX legible en memoria para el registro de inventario', async () => {
  const admin = await rpc('auth:login', { email: 'admin@imper.test', password: 'admin123' });
  const exported = await rpc('ingredients:exportExcel', {}, admin.cookie);
  assert.equal(exported.result.ok, true);
  assert.match(exported.result.data.mimeType, /spreadsheetml/);
  const zip = Buffer.from(exported.result.data.contentBase64, 'base64');
  assert.equal(zip.subarray(0, 4).toString('hex'), '504b0304');
  const files = {};
  for (let offset = 0; offset + 30 < zip.length && zip.readUInt32LE(offset) === 0x04034b50;) {
    const compressedSize = zip.readUInt32LE(offset + 18);
    const nameLength = zip.readUInt16LE(offset + 26);
    const extraLength = zip.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const name = zip.subarray(nameStart, nameStart + nameLength).toString('utf8');
    const dataStart = nameStart + nameLength + extraLength;
    files[name] = zlib.inflateRawSync(zip.subarray(dataStart, dataStart + compressedSize)).toString('utf8');
    offset = dataStart + compressedSize;
  }
  assert.match(files['xl/workbook.xml'], /Movimientos/);
  assert.match(files['xl/workbook.xml'], /Existencias/);
  assert.match(files['xl/worksheets/sheet1.xml'], /Producto/);
});

test('restaura sólo un respaldo permitido y finaliza la sesión usada para restaurar', async () => {
  const admin = await rpc('auth:login', { email: 'admin@imper.test', password: 'admin123' });
  const product = await rpc('inventory:save', {
    name: 'Producto de respaldo', sku: 'BACKUP-001', price: 1000, cost: 400, stock: 4,
    min_stock: 0, unit: 'und', track_stock: 1,
  }, admin.cookie);
  const backup = await rpc('backup:create', {}, admin.cookie);
  assert.equal(backup.result.ok, true);
  assert.match(backup.result.data.name, /^titos-manual-.*\.db$/);
  assert.equal((await rpc('inventory:adjust', {
    productId: product.result.data.id, type: 'ajuste', quantity: 11, note: 'Prueba antes de restaurar',
  }, admin.cookie)).result.ok, true);
  assert.equal((await rpc('inventory:get', { id: product.result.data.id }, admin.cookie)).result.data.stock, 11);

  const restored = await rpc('backup:restore', { backupId: backup.result.data.name }, admin.cookie);
  assert.equal(restored.result.ok, true);
  assert.deepEqual((await rpc('auth:me', {}, admin.cookie)).result, { ok: true, data: null });
  const newSession = await rpc('auth:login', { email: 'admin@imper.test', password: 'admin123' });
  assert.equal((await rpc('inventory:get', { id: product.result.data.id }, newSession.cookie)).result.data.stock, 4);
});

test('verifica la firma raw del webhook y protege las rutas de sincronización con secreto compartido', async () => {
  const query = new URLSearchParams({
    'hub.mode': 'subscribe',
    'hub.verify_token': verifyToken,
    'hub.challenge': 'challenge-123',
  });
  const verified = await fetch(`${baseUrl}/webhook?${query}`);
  assert.equal(verified.status, 200);
  assert.equal(await verified.text(), 'challenge-123');
  const rejected = await fetch(`${baseUrl}/webhook?${new URLSearchParams({
    'hub.mode': 'subscribe', 'hub.verify_token': 'incorrecto', 'hub.challenge': 'no',
  })}`);
  assert.equal(rejected.status, 403);

  const rawBody = Buffer.from(JSON.stringify({ object: 'whatsapp_business_account', entry: [] }));
  const signature = `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
  const signed = await fetch(`${baseUrl}/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': signature },
    body: rawBody,
  });
  assert.equal(signed.status, 200);
  assert.deepEqual(await signed.json(), { received: true });
  const badSignature = await fetch(`${baseUrl}/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=00' },
    body: rawBody,
  });
  assert.equal(badSignature.status, 401);

  const catalog = JSON.stringify({ items: [{ productId: 7, name: 'Arroz de prueba', price: 12000 }] });
  const unauthorized = await fetch(`${baseUrl}/api/sync/catalog`, {
    method: 'PUT', headers: { 'content-type': 'application/json', authorization: 'Bearer incorrecto' }, body: catalog,
  });
  assert.equal(unauthorized.status, 401);
  const authorized = await fetch(`${baseUrl}/api/sync/catalog`, {
    method: 'PUT', headers: { 'content-type': 'application/json', authorization: `Bearer ${syncSecret}` }, body: catalog,
  });
  assert.equal(authorized.status, 200);
  assert.deepEqual(await authorized.json(), { synced: 1 });
  const orders = await fetch(`${baseUrl}/api/sync/orders`, { headers: { authorization: `Bearer ${syncSecret}` } });
  assert.deepEqual(await orders.json(), { orders: [] });

  const whatsappDb = new Database(path.join(dataDir, 'whatsapp.db'));
  try {
    whatsappDb.prepare('INSERT INTO remote_orders(external_id,payload_json,created_at) VALUES(?,?,?)').run(
      'remote-test-1',
      JSON.stringify({
        externalId: 'remote-test-1', customerName: 'Cliente remoto', customerPhone: '3001234567',
        orderType: 'recoger', address: null, note: null, total: 12000,
        items: [{ productId: 7, name: 'Arroz de prueba', unitPrice: 12000, quantity: 1, lineTotal: 12000 }],
      }),
      new Date().toISOString(),
    );
  } finally { whatsappDb.close(); }
  const pending = await fetch(`${baseUrl}/api/sync/orders`, { headers: { authorization: `Bearer ${syncSecret}` } });
  const pendingResult = await pending.json();
  assert.equal(pendingResult.orders.length, 1);
  const ack = await fetch(`${baseUrl}/api/sync/orders/${pendingResult.orders[0].id}/ack`, {
    method: 'POST', headers: { authorization: `Bearer ${syncSecret}` },
  });
  assert.deepEqual(await ack.json(), { acknowledged: true });
  const afterAck = await fetch(`${baseUrl}/api/sync/orders`, { headers: { authorization: `Bearer ${syncSecret}` } });
  assert.deepEqual(await afterAck.json(), { orders: [] });
});

test('mantiene idempotencia conversacional y encola pedidos remotos hasta ACK', () => {
  const file = path.join(dataDir, 'bot-flow-test.db');
  const db = new Database(file);
  db.exec(`
    CREATE TABLE catalog(product_id INTEGER PRIMARY KEY,name TEXT NOT NULL,price INTEGER NOT NULL,active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE conversations(phone TEXT PRIMARY KEY,customer_name TEXT NOT NULL,stage TEXT NOT NULL,state_json TEXT NOT NULL,updated_at TEXT NOT NULL);
    CREATE TABLE inbound_messages(message_id TEXT PRIMARY KEY,phone TEXT NOT NULL,reply TEXT NOT NULL,sent_at TEXT,created_at TEXT NOT NULL);
    CREATE TABLE remote_orders(id INTEGER PRIMARY KEY AUTOINCREMENT,external_id TEXT NOT NULL UNIQUE,payload_json TEXT NOT NULL,imported_at TEXT,created_at TEXT NOT NULL);
    CREATE INDEX idx_remote_orders_pending ON remote_orders(imported_at,id);
  `);
  const bot = new BotService({ handle: db });
  try {
    bot.syncCatalog([{ productId: 12, name: 'Plato bot', price: 15000 }]);
    const send = (messageId, text) => bot.processIncoming({ messageId, phone: '3001234567', customerName: 'Cliente', text });
    const first = send('m1', 'hola');
    assert.match(first.reply, /Plato bot/);
    bot.markSent('m1');
    assert.deepEqual(send('m1', 'hola'), { reply: first.reply, sent: true });
    send('m2', '1');
    send('m3', '2');
    send('m4', '0');
    send('m5', '2');
    send('m6', 'ninguna');
    assert.match(send('m7', 'confirmar').reply, /Pedido recibido/);
    const pending = bot.pendingOrders();
    assert.equal(pending.length, 1);
    assert.equal(pending[0].items[0].quantity, 2);
    bot.acknowledgeOrder(pending[0].id);
    assert.equal(bot.pendingOrders().length, 0);
    assert.equal(db.prepare('SELECT COUNT(*) count FROM remote_orders').get().count, 1);
  } finally { db.close(); }
});

test('cambia la carpeta de datos como admin con copia íntegra, respaldo y cierre de sesión', async () => {
  const admin = await rpc('auth:login', { email: 'admin@imper.test', password: 'admin123' });
  const cashier = await rpc('users:create', {
    username: 'data-dir-cashier', full_name: 'Caja sin permiso', email: 'caja-ruta@imper.test', password: 'clave123', role: 'cajero',
  }, admin.cookie);
  assert.equal(cashier.result.ok, true);
  const cashierSession = await rpc('auth:login', { email: 'caja-ruta@imper.test', password: 'clave123' });
  deniedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'imper-back-denied-'));
  const denied = await rpc('settings:chooseDataDir', { path: deniedDir }, cashierSession.cookie);
  assert.equal(denied.result.ok, false);
  assert.match(denied.result.error, /administrador/);
  assert.equal(fs.existsSync(path.join(deniedDir, 'titos.db')), false);
  const invalidPath = await rpc('settings:chooseDataDir', { path: 'relative-path' }, admin.cookie);
  assert.equal(invalidPath.result.ok, false);
  assert.match(invalidPath.result.error, /absoluta/);

  switchedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'imper-back-moved-'));
  const changed = await rpc('settings:chooseDataDir', { path: switchedDir }, admin.cookie);
  assert.equal(changed.result.ok, true, changed.result.error);
  assert.equal(changed.result.data.path, fs.realpathSync(switchedDir));
  assert.deepEqual((await rpc('auth:me', {}, admin.cookie)).result, { ok: true, data: null });
  assert.equal(fs.existsSync(path.join(switchedDir, 'titos.db')), true);
  const orphanCopySidecars = fs.readdirSync(switchedDir)
    .filter((name) => /^titos\.db\.copy-[a-f0-9]+-(?:wal|shm|journal)$/i.test(name));
  assert.deepEqual(orphanCopySidecars, []);
  const sourceDb = new Database(path.join(dataDir, 'titos.db'), { readonly: true });
  const copiedDb = new Database(path.join(switchedDir, 'titos.db'), { readonly: true });
  try {
    assert.equal(sourceDb.pragma('quick_check', { simple: true }), 'ok');
    assert.equal(copiedDb.pragma('quick_check', { simple: true }), 'ok');
    assert.equal(
      copiedDb.prepare('SELECT COUNT(*) count FROM users').get().count,
      sourceDb.prepare('SELECT COUNT(*) count FROM users').get().count,
    );
    assert.equal(
      copiedDb.prepare('SELECT COUNT(*) count FROM products').get().count,
      sourceDb.prepare('SELECT COUNT(*) count FROM products').get().count,
    );
    assert.ok(fs.readdirSync(path.join(dataDir, 'respaldos')).some((name) => name.startsWith('titos-pre-move-')));
  } finally { sourceDb.close(); copiedDb.close(); }
  const newSession = await rpc('auth:login', { email: 'admin@imper.test', password: 'admin123' });
  assert.equal(newSession.result.ok, true);
  assert.equal((await rpc('settings:dataDir', {}, newSession.cookie)).result.data.path, fs.realpathSync(switchedDir));
});
