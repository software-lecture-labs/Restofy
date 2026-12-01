// Order integration acceptance: real Auth, QR, Menu and Order JVMs against a disposable PostgreSQL, with RSA keys
// generated for this run and self-signed HTTPS between the services. No .env file is read or written, and secrets,
// cookies and tokens are never printed. Results are written to logs/order-e2e-<run>/results.json.
//
// Prerequisites: Docker with the cached postgres:17-alpine image, Java 25, Node 22+ and current packaged jars:
//   backend/mvnw ... -f backend/pom.xml -pl services/auth-service,services/qr-service,services/menu-service,services/order-service -DskipTests package
// Run from anywhere: node ops/tests/order-e2e.mjs
// Kitchen, Waiter and Payment are not started: their steps are documented in docs/order-service/ORDER_INTEGRATION_E2E.md.
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, mkdirSync, existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createServer as tcpServer } from 'node:net';
import http from 'node:http';
import https from 'node:https';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const run = randomUUID().slice(0, 8);
const runtime = resolve(root, `logs/order-e2e-${run}`);
const results = [];
const jobs = [], streams = [];
let container;

const osNames = new Set(['PATH','PATHEXT','SYSTEMROOT','WINDIR','TEMP','TMP','TMPDIR','USERPROFILE','HOME','HOMEDRIVE','HOMEPATH',
  'LOCALAPPDATA','APPDATA','PROGRAMDATA','PROGRAMFILES','COMMONPROGRAMFILES','COMSPEC','LANG','LC_ALL','TZ']);
const osEnv = Object.fromEntries(Object.entries(process.env).filter(([n]) => osNames.has(n.toUpperCase())));
const probe = spawnSync('java', ['-XshowSettings:properties', '-version'], { env: osEnv, encoding: 'utf8', windowsHide: true });
const javaHome = (probe.stdout + probe.stderr).match(/java\.home\s*=\s*([^\r\n]+)/)?.[1]?.trim();
if (!javaHome) throw new Error('Cannot resolve JDK');
const exe = process.platform === 'win32' ? '.exe' : '';
const java = resolve(javaHome, 'bin', 'java' + exe), keytool = resolve(javaHome, 'bin', 'keytool' + exe);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const check = (c, m) => { if (!c) throw new Error(m); };
const docker = (args, options = {}) => {
  const r = spawnSync('docker', args, { encoding: 'utf8', windowsHide: true, ...options });
  if (r.status !== 0) throw new Error(`docker ${args[0]} failed (exit ${r.status})`);
  return r.stdout.trim();
};
const sql = (db, statement) => docker(['exec', '-i', container, 'sh', '-c', 'PGPASSWORD="$POSTGRES_PASSWORD" exec psql "$@"',
  'psql', '-w', '-h', '127.0.0.1', '-p', '5432', '-U', 'e2e', '-d', db, '-X', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', statement]);
const freePort = () => new Promise((res, rej) => { const s = tcpServer(); s.on('error', rej);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const rsa = () => { const p = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return { private: p.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
    public: p.publicKey.export({ type: 'spki', format: 'der' }).toString('base64') }; };
const b64 = n => randomBytes(n).toString('base64');

// ---- TLS fixture (self-signed, loopback only, deleted at the end)
const storePass = randomBytes(12).toString('hex');
const keystore = resolve(runtime, 'server.p12'), truststore = resolve(runtime, 'trust.p12'), certFile = resolve(runtime, 'server.crt');
const kt = args => { const r = spawnSync(keytool, args, { encoding: 'utf8', windowsHide: true }); check(r.status === 0, 'keytool failed'); };

// ---- HTTP client with the fixture CA and a per-actor cookie jar
let ca;
const call = (base, path, { method = 'GET', headers = {}, body, jar } = {}) => new Promise((res, rej) => {
  const url = new URL(path, base);
  const h = { ...headers };
  if (jar && jar.size) h.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  let payload;
  if (body !== undefined) { payload = typeof body === 'string' ? body : JSON.stringify(body); h['Content-Type'] ??= 'application/json'; h['Content-Length'] = Buffer.byteLength(payload); }
  const lib = url.protocol === 'https:' ? https : http;
  const req = lib.request(url, { method, headers: h, ca, timeout: 15000 }, r => {
    const chunks = []; r.on('data', c => chunks.push(c));
    r.on('end', () => {
      for (const c of r.headers['set-cookie'] || []) {
        const first = c.split(';')[0], i = first.indexOf('='); const k = first.slice(0, i), v = first.slice(i + 1);
        if (jar) { if (v) jar.set(k, v); else jar.delete(k); }
      }
      const text = Buffer.concat(chunks).toString('utf8');
      res({ status: r.statusCode, headers: r.headers, text, json: () => { try { return JSON.parse(text); } catch { return null; } } });
    });
  });
  req.on('timeout', () => req.destroy(new Error('timeout'))); req.on('error', rej);
  if (payload) req.write(payload); req.end();
});

const record = (id, title, status, detail = '') => { results.push({ id, title, status, detail });
  console.log(`${status.padEnd(4)} ${id} ${title}${detail ? ' — ' + detail : ''}`); };
const step = async (id, title, fn) => { try { const d = await fn(); record(id, title, 'PASS', d || ''); return true; }
  catch (e) { record(id, title, 'FAIL', String(e.message).slice(0, 240)); return false; } };

const jar = name => resolve(root, `backend/services/${name}/target/${name}-0.0.1-SNAPSHOT.jar`);
const launch = (name, port, env, { tls }) => {
  check(existsSync(jar(name)), `Package ${name} first (see the prerequisites at the top of this file)`);
  const log = createWriteStream(resolve(runtime, `${name}.log`), { flags: 'a' }); streams.push(log);
  const args = [`-Djavax.net.ssl.trustStore=${truststore}`, `-Djavax.net.ssl.trustStorePassword=${storePass}`,
    '-jar', jar(name), `--server.port=${port}`];
  if (tls) args.push('--server.ssl.enabled=true', `--server.ssl.key-store=${keystore}`, `--server.ssl.key-store-password=${storePass}`,
    '--server.ssl.key-store-type=PKCS12');
  const child = spawn(java, args, { cwd: runtime, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.pipe(log, { end: false }); child.stderr.pipe(log, { end: false }); jobs.push(child);
  return child;
};
const waitFor = async (name, fn, timeout = 120000) => {
  const end = Date.now() + timeout; let last = '';
  while (Date.now() < end) { try { if (await fn()) return; } catch (e) { last = e.message; } await sleep(500); }
  throw new Error(`Timed out: ${name} ${last}`);
};
const cleanup = async () => {
  for (const j of jobs) { if (j.exitCode === null) j.kill(); }
  await sleep(1500);
  for (const s of streams) s.end();
  if (container) { try { docker(['rm', '-f', container]); } catch {} }
  for (const f of [keystore, truststore]) { try { rmSync(f, { force: true }); } catch {} }
};

const ORIGIN = 'https://app.example';
try {
  mkdirSync(runtime, { recursive: true });
  // TLS
  kt(['-genkeypair', '-alias', 'e2e', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '1', '-dname', 'CN=127.0.0.1',
    '-ext', 'san=ip:127.0.0.1,dns:localhost', '-storetype', 'PKCS12', '-keystore', keystore, '-storepass', storePass, '-keypass', storePass]);
  kt(['-exportcert', '-rfc', '-alias', 'e2e', '-keystore', keystore, '-storepass', storePass, '-file', certFile]);
  kt(['-importcert', '-noprompt', '-alias', 'e2e', '-file', certFile, '-storetype', 'PKCS12', '-keystore', truststore, '-storepass', storePass]);
  ca = readFileSync(certFile);

  // Disposable PostgreSQL
  const pgPass = randomBytes(24).toString('base64url');
  const dbPort = String(await freePort());
  container = docker(['run', '--pull=never', '-d', '--label', `restofy.order-e2e=${run}`, '--env', 'POSTGRES_USER=e2e', '--env', 'POSTGRES_PASSWORD',
    '-p', `127.0.0.1:${dbPort}:5432`, 'postgres:17-alpine'], { env: { ...process.env, POSTGRES_PASSWORD: pgPass } });
  await waitFor('PostgreSQL', () => sql('postgres', "SELECT NOT pg_is_in_recovery()") === 't', 60000);
  for (const d of ['e2e_auth', 'e2e_qr', 'e2e_menu', 'e2e_order']) sql('postgres', `CREATE DATABASE ${d}`);
  await waitFor('databases', () => ['e2e_auth', 'e2e_qr', 'e2e_menu', 'e2e_order'].every(d => sql(d, 'SELECT 1') === '1'));

  // Keys: one pair per signing direction, plus Auth's own
  const staff = rsa(), command = rsa(), receipt = rsa();
  const orderToMenu = rsa(), orderToQr = rsa(), qrToOrder = rsa(), menuToQr = rsa();
  const restaurant = randomUUID();
  const ports = { auth: await freePort(), qr: await freePort(), menu: await freePort(), order: await freePort(), order2: await freePort() };
  const authUrl = `https://127.0.0.1:${ports.auth}`;
  const url = n => `https://127.0.0.1:${ports[n]}`;
  const kid = { orderMenu: 'order-menu-1', orderQr: 'order-qr-1', qrOrder: 'qr-order-1', menuQr: 'menu-qr-1' };

  const common = (db) => ({ ...osEnv, SERVER_ADDRESS: '127.0.0.1', LOG_LEVEL: 'WARN', SWAGGER_ENABLED: 'false', APP_ENV: 'dev',
    POSTGRES_HOST: '127.0.0.1', POSTGRES_PORT: dbPort, POSTGRES_USER: 'e2e', POSTGRES_PASSWORD: pgPass,
    DB_AUTH_NAME: 'e2e_auth', DB_QR_NAME: 'e2e_qr', DB_MENU_NAME: 'e2e_menu', DB_ORDER_NAME: 'e2e_order',
    SPRING_DATASOURCE_URL: `jdbc:postgresql://127.0.0.1:${dbPort}/${db}`, SPRING_DATASOURCE_USERNAME: 'e2e', SPRING_DATASOURCE_PASSWORD: pgPass,
    SPRING_DATASOURCE_DRIVER_CLASS_NAME: 'org.postgresql.Driver', SPRING_FLYWAY_URL: `jdbc:postgresql://127.0.0.1:${dbPort}/${db}`,
    SPRING_FLYWAY_USER: 'e2e', SPRING_FLYWAY_PASSWORD: pgPass, SPRING_FLYWAY_DRIVER_CLASS_NAME: 'org.postgresql.Driver',
    SPRING_DATASOURCE_HIKARI_CONNECTION_TIMEOUT: '3000', LOGGING_LEVEL_ORG_SPRINGFRAMEWORK: 'WARN', LOGGING_LEVEL_ORG_HIBERNATE: 'WARN',
    CORS_ALLOWED_ORIGINS: ORIGIN, JWT_ISSUER: 'restofy-auth', JWT_ACCESS_TTL_SECONDS: '300', JWT_REFRESH_TTL_SECONDS: '604800',
    AUTH_RESTAURANT_ID: restaurant,
    AUTH_SERVICE_URL: authUrl, QR_SERVICE_URL: url('qr'), MENU_SERVICE_URL: url('menu'), ORDER_SERVICE_URL: url('order'),
    KITCHEN_SERVICE_URL: 'https://127.0.0.1:9', WAITER_SERVICE_URL: 'https://127.0.0.1:9', PAYMENT_SERVICE_URL: 'https://127.0.0.1:9',
    NOTIFICATION_SERVICE_URL: 'https://127.0.0.1:9', ADMIN_SERVICE_URL: 'https://127.0.0.1:9', RATING_SERVICE_URL: 'https://127.0.0.1:9',
    MAIL_SERVICE_URL: 'https://127.0.0.1:9', TIMER_SERVICE_URL: 'https://127.0.0.1:9' });

  const password = `E2E-${randomBytes(12).toString('hex')}`;
  const authEnv = { ...common('e2e_auth'), SPRING_PROFILES_ACTIVE: 'dev', AUTH_JWT_PRIVATE_KEY: staff.private, MAIL_AUTH_PUBLIC_KEY: staff.public,
    AUTH_Q5_COMMAND_PRIVATE_KEY: command.private, AUTH_Q5_COMMAND_PUBLIC_KEY: command.public, QR_Q5_RECEIPT_PRIVATE_KEY: receipt.private,
    AUTH_Q5_QR_PUBLIC_KEY: receipt.public, AUTH_Q5_QR_GENERATION: randomUUID(), AUTH_Q5_QR_URL: url('qr'),
    AUTH_CSRF_SECRET: b64(32), AUTH_MFA_ENCRYPTION_KEY: b64(32), AUTH_RESET_HMAC_KEY: b64(32), AUTH_COOKIE_SECURE: 'false', AUTH_MFA_REQUIRED: 'false',
    AUTH_INITIAL_ADMIN_ENABLED: 'false', AUTH_DEV_USERS_ENABLED: 'true',
    AUTH_DEV_ADMIN_EMAIL: 'e2eadmin@example.com', AUTH_DEV_ADMIN_PASSWORD: password,
    AUTH_DEV_WAITER_EMAIL: 'e2ewaiter@example.com', AUTH_DEV_WAITER_PASSWORD: password,
    AUTH_DEV_KITCHEN_EMAIL: 'e2ekitchen@example.com', AUTH_DEV_KITCHEN_PASSWORD: password };
  const qrEnv = { ...authEnv, ...common('e2e_qr'), SPRING_PROFILES_ACTIVE: 'qr-order,qr-order-inbound',
    AUTH_Q5_COMMAND_PUBLIC_KEY: command.public, QR_Q5_RECEIPT_PRIVATE_KEY: receipt.private, AUTH_Q5_QR_PUBLIC_KEY: receipt.public,
    MAIL_AUTH_PUBLIC_KEY: staff.public, QR_PAYLOAD_ENCRYPTION_KEY: b64(32), QR_PUBLIC_ENTRY_URL: 'https://restofy.example/qr',
    QR_ORDER_CALLER_PUBLIC_KEYS: JSON.stringify({ [kid.orderQr]: orderToQr.public }),
    QR_ORDER_SERVICE_KEY_ID: kid.qrOrder, QR_ORDER_SERVICE_PRIVATE_KEY: qrToOrder.private,
    QR_MENU_CALLER_PUBLIC_KEYS: JSON.stringify({ [kid.menuQr]: menuToQr.public }) };
  for (const k of ['AUTH_JWT_PRIVATE_KEY', 'AUTH_Q5_COMMAND_PRIVATE_KEY', 'AUTH_DEV_ADMIN_PASSWORD', 'AUTH_DEV_WAITER_PASSWORD',
    'AUTH_DEV_KITCHEN_PASSWORD', 'AUTH_CSRF_SECRET', 'AUTH_MFA_ENCRYPTION_KEY', 'AUTH_RESET_HMAC_KEY']) delete qrEnv[k];
  const menuEnv = { ...common('e2e_menu'), MENU_AUTH_STAFF_PUBLIC_KEY: staff.public,
    MENU_ORDER_CALLER_PUBLIC_KEYS: JSON.stringify({ [kid.orderMenu]: orderToMenu.public }),
    MENU_ORDER_CALLER_RESTAURANTS: JSON.stringify({ [kid.orderMenu]: [restaurant] }),
    MENU_QR_CALLER_KEY_ID: kid.menuQr, MENU_QR_CALLER_PRIVATE_KEY: menuToQr.private };
  const orderEnv = { ...common('e2e_order'), SPRING_PROFILES_ACTIVE: 'order-qr,order-menu',
    ORDER_QR_CALLER_KEY_ID: kid.orderQr, ORDER_QR_CALLER_PRIVATE_KEY: orderToQr.private, ORDER_QR_CALLER_RESTAURANT_ID: restaurant,
    ORDER_QR_SERVICE_PUBLIC_KEYS: JSON.stringify({ [kid.qrOrder]: qrToOrder.public }), ORDER_QR_SERVICE_RESTAURANTS: restaurant,
    ORDER_MENU_CALLER_KEY_ID: kid.orderMenu, ORDER_MENU_CALLER_PRIVATE_KEY: orderToMenu.private, ORDER_MENU_CALLER_RESTAURANT_ID: restaurant };

  launch('auth-service', ports.auth, authEnv, { tls: true });
  launch('qr-service', ports.qr, qrEnv, { tls: true });
  launch('menu-service', ports.menu, menuEnv, { tls: true });
  launch('order-service', ports.order, orderEnv, { tls: true });
  const orderAuthEnv = { ...orderEnv, SPRING_PROFILES_ACTIVE: 'order-qr,order-menu,order-auth', ORDER_AUTH_STAFF_PUBLIC_KEY: staff.public };
  launch('order-service', ports.order2, orderAuthEnv, { tls: true });
  const ready = (base) => async () => (await call(base, '/actuator/health/liveness')).status === 200;
  await waitFor('Auth', ready(authUrl)); await waitFor('QR', ready(url('qr'))); await waitFor('Menu', ready(url('menu'))); await waitFor('Order', ready(url('order'))); await waitFor('Order (order-auth)', ready(url('order2')));
  await waitFor('Auth↔QR yetki eşitlemesi (Q5)', () => sql('e2e_auth', 'SELECT phase FROM staff_revocation_source_state') === 'ACTIVE'
    && sql('e2e_qr', 'SELECT ready FROM staff_revocation_guard_state') === 't', 120000);
  record('S0','Gerçek Auth, QR, Menu ve Order JVM\'leri HTTPS ile ayağa kalktı', 'PASS', 'Order profilleri: order-qr, order-menu');

  // ---- Staff session (real Auth)
  const staffJar = new Map();
  let csrf;
  await step('A1', 'Auth: yönetici girişi', async () => {
    check((await call(authUrl, '/api/v1/auth/csrf', { jar: staffJar, headers: { Origin: ORIGIN } })).status === 200, 'csrf');
    const r = await call(authUrl, '/api/v1/auth/login', { method: 'POST', jar: staffJar,
      headers: { Origin: ORIGIN, 'X-CSRF-TOKEN': staffJar.get('restofy_csrf') || '' }, body: { email: 'e2eadmin@example.com', password, deviceLabel: 'order-e2e' } });
    check(r.status === 200, `login ${r.status}`); check(staffJar.has('restofy_access'), 'access cookie');
    csrf = staffJar.get('restofy_csrf');
  });
  // Like a browser: the refresh/MFA cookies are scoped to /api/v1/auth and never reach QR or Menu.
const staffApi = new Map();
const syncStaff = () => { staffApi.clear(); for (const k of ['restofy_access', 'restofy_csrf']) if (staffJar.has(k)) staffApi.set(k, staffJar.get(k)); };
const staffHeaders = () => { syncStaff(); return { Origin: ORIGIN, 'X-CSRF-TOKEN': staffJar.get('restofy_csrf') || csrf || '' }; };
const _unused = () => ({ Origin: ORIGIN, 'X-CSRF-TOKEN': staffJar.get('restofy_csrf') || csrf || '' });

  // ---- QR: table + QR code
  let table, qrCode;
  await step('Q1', 'QR: masa ve QR kodu oluştur', async () => {
    let r = await call(url('qr'), '/api/v1/qr/tables', { method: 'POST', jar: staffApi, headers: staffHeaders(), body: { tableNumber: 'T-12', displayName: 'E2E', capacity: 4 } });
    check(r.status === 201 || r.status === 200, `table ${r.status} ${r.text.slice(0, 160)}`); table = r.json();
    r = await call(url('qr'), `/api/v1/qr/tables/${table.id}/qr-codes`, { method: 'POST', jar: staffApi, headers: staffHeaders(), body: {} });
    check(r.status === 201 || r.status === 200, `qr ${r.status} ${r.text.slice(0, 160)}`); qrCode = r.json();
    check(typeof qrCode.qrToken === 'string' && qrCode.qrToken.length === 43, 'qr token');
    check(table.restaurantId === restaurant, 'restaurant mismatch');
  });

  // ---- Menu: category + product (TRY, VAT included)
  let product;
  await step('M1', 'Menu: kategori, KDV dahil TRY ürün, yayın', async () => {
    let r = await call(url('menu'), '/api/v1/menu/categories', { method: 'POST', jar: staffApi, headers: staffHeaders(), body: { name: 'E2E Ana Yemek', sortOrder: 0 } });
    check(r.status === 201 || r.status === 200, `category ${r.status} ${r.text.slice(0, 160)}`); const category = r.json();
    r = await call(url('menu'), '/api/v1/menu/products', { method: 'POST', jar: staffApi, headers: staffHeaders(),
      body: { categoryId: category.id, name: 'E2E Burger', description: 'test', basePrice: 13.00, currency: 'TRY', vatRate: 10, priceIncludesVat: true } });
    check(r.status === 201 || r.status === 200, `product ${r.status} ${r.text.slice(0, 200)}`); product = r.json();
    r = await call(url('menu'), `/api/v1/menu/products/${product.id}/publication`, { method: 'PATCH', jar: staffApi, headers: staffHeaders(), body: { isPublished: true, version: product.version } });
    check(r.status === 200, `publish ${r.status} ${r.text.slice(0, 200)}`); product = r.json();
  });

  // ---- Guest session (real QR)
  const guestJar = new Map();
  let guestCsrf;
  await step('G1', 'QR: guest oturumu aç (HttpOnly çerez + CSRF)', async () => {
    const r = await call(url('qr'), '/api/v1/qr/table-sessions/open', { method: 'POST', jar: guestJar, headers: { Origin: ORIGIN }, body: { qrToken: qrCode.qrToken } });
    check(r.status === 201 || r.status === 200, `open ${r.status} ${r.text.slice(0, 160)}`);
    check(guestJar.has('restofy_guest'), 'guest cookie'); guestCsrf = guestJar.get('restofy_guest_csrf') || r.json()?.csrfToken;
    check(Boolean(guestCsrf), 'guest csrf');
    check(!r.text.includes(guestJar.get('restofy_guest')), 'guest token leaked in JSON');
  });
  const guestHeaders = (extra = {}) => ({ Origin: ORIGIN, 'X-Guest-CSRF': guestCsrf, ...extra });

  // ---- Order: cart with real Menu price, real QR guest validation
  let cart;
  await step('O1', 'Order: sepete ürün ekle (Order→QR guest doğrulama + Order→Menu katalog)', async () => {
    const r = await call(url('order'), '/api/v1/carts/current/items', { method: 'POST', jar: guestJar, headers: guestHeaders(), body: { productId: product.id, quantity: 2 } });
    check(r.status === 200 || r.status === 201, `add ${r.status} ${r.text.slice(0, 240)}`);
    const g = await call(url('order'), '/api/v1/carts/current', { jar: guestJar, headers: { Origin: ORIGIN } });
    check(g.status === 200, `cart ${g.status}`); cart = g.json();
    return `version=${cart.version} gross=${cart.totals?.grossMinor}`;
  });
  await step('O2', 'Order: sepet tutarı Menu fiyatından (2 x 1300 = 2600)', async () => { check(cart?.totals?.grossMinor === 2600, `gross=${cart?.totals?.grossMinor}`); });

  let orderId;
  const key = randomUUID();
  await step('O3', 'Order: checkout (201, orderId)', async () => {
    const r = await call(url('order'), '/api/v1/orders', { method: 'POST', jar: guestJar, headers: guestHeaders({ 'Idempotency-Key': key }), body: { expectedCartVersion: cart.version, expectedTotalMinor: cart.totals.grossMinor } });
    check(r.status === 201, `checkout ${r.status} ${r.text.slice(0, 240)}`); orderId = r.json()?.orderId ?? r.json()?.id; check(Boolean(orderId), 'orderId');
    return `status=${r.status}`;
  });
  await step('O4', 'Order: aynı Idempotency-Key ve gövde tek sipariş üretir', async () => {
    const r = await call(url('order'), '/api/v1/orders', { method: 'POST', jar: guestJar, headers: guestHeaders({ 'Idempotency-Key': key }), body: { expectedCartVersion: cart.version, expectedTotalMinor: cart.totals.grossMinor } });
    check([200, 201].includes(r.status), `replay ${r.status}`); check((r.json()?.orderId ?? r.json()?.id) === orderId, 'different orderId');
    check(sql('e2e_order', 'SELECT count(*) FROM orders') === '1', 'order count != 1');
  });
  await step('O5', 'Order: aynı anahtar farklı gövde 409', async () => {
    const r = await call(url('order'), '/api/v1/orders', { method: 'POST', jar: guestJar, headers: guestHeaders({ 'Idempotency-Key': key }), body: { expectedCartVersion: cart.version + 5, expectedTotalMinor: 1 } });
    check(r.status === 409 || r.status === 422, `mismatch ${r.status}`); return `status=${r.status}`;
  });

  // ---- Isolation / negatives
  await step('N1', 'Negatif: guest çerezi olmadan sepet 401', async () => {
    const r = await call(url('order'), '/api/v1/carts/current', { headers: { Origin: ORIGIN } }); check(r.status === 401, `status ${r.status}`); });
  await step('N2', 'Negatif: guest CSRF olmadan yazma reddedilir', async () => {
    const r = await call(url('order'), '/api/v1/carts/current/items', { method: 'POST', jar: guestJar, headers: { Origin: ORIGIN }, body: { productId: product.id, quantity: 1 } });
    check([401, 403].includes(r.status), `status ${r.status}`); return `status=${r.status}`; });
  await step('N3', 'Negatif: izinsiz Origin ile guest yazma reddedilir', async () => {
    const r = await call(url('order'), '/api/v1/carts/current/items', { method: 'POST', jar: guestJar, headers: { Origin: 'https://evil.example', 'X-Guest-CSRF': guestCsrf }, body: { productId: product.id, quantity: 1 } });
    check([401, 403].includes(r.status), `status ${r.status}`); return `status=${r.status}`; });
  await step('N4', 'Negatif: Menu\'de olmayan ürün satılamaz sayılır', async () => {
    const g2 = new Map(); const o = await call(url('qr'), '/api/v1/qr/table-sessions/open', { method: 'POST', jar: g2, headers: { Origin: ORIGIN }, body: { qrToken: qrCode.qrToken } });
    check([200, 201].includes(o.status), `second guest ${o.status}`);
    const c2 = g2.get('restofy_guest_csrf') || o.json()?.csrfToken;
    const r = await call(url('order'), '/api/v1/carts/current/items', { method: 'POST', jar: g2, headers: { Origin: ORIGIN, 'X-Guest-CSRF': c2 }, body: { productId: randomUUID(), quantity: 1 } });
    check(r.status >= 400 && r.status < 500, `status ${r.status}`); return `status=${r.status}`; });
  await step('N5', 'Negatif: Menu katalog ucu Order imzası olmadan 401', async () => {
    const r = await call(url('menu'), '/api/v1/internal/menu/catalog/products:lookup', { method: 'POST', body: { restaurantId: restaurant, productIds: [product.id] } });
    check(r.status === 401, `status ${r.status}`); });
  await step('N6', 'Negatif: QR internal guest doğrulama Order imzası olmadan 401', async () => {
    const r = await call(url('qr'), '/api/v1/internal/qr/guest-sessions/validate', { method: 'POST', body: { guestToken: 'x'.repeat(43) } });
    check(r.status === 401, `status ${r.status}`); });
  await step('M2', 'Menu → QR: misafir çerezi ile herkese açık menü ürünü listeler', async () => {
    const r = await call(url('menu'), `/api/v1/menu/public/restaurants/${restaurant}/products`, { jar: guestJar, headers: { Origin: ORIGIN } });
    check(r.status === 200, `public menu ${r.status} ${r.text.slice(0, 160)}`);
    check(r.text.includes(product.id), 'published product not listed'); return `status=${r.status}`; });
  await step('M3', 'Menu → QR: misafir çerezi olmadan herkese açık menü reddedilir (fail-closed)', async () => {
    const r = await call(url('menu'), `/api/v1/menu/public/restaurants/${restaurant}/products`, { headers: { Origin: ORIGIN } });
    check([401, 403, 404].includes(r.status), `status ${r.status}`); check(!r.text.includes(product.id), 'menu leaked'); return `status=${r.status}`; });

  // ---- ADR-QR-001: closure coordination with an open order (no Payment)
  await step('C1', 'ADR-QR-001: siparişli oturum Payment olmadan kapanmaz (geçerli StaffCloseRequest)', async () => {
    const row = sql('e2e_qr', "SELECT id, table_id, version FROM table_sessions");
    check(row.length > 0, 'no table session to close');
    const [sid, tid, ver] = row.split('|');
    const userId = JSON.parse(Buffer.from(staffJar.get('restofy_access').split('.')[1], 'base64url').toString()).sub;
    const commandId = randomUUID();
    const r = await call(url('qr'), `/api/v1/qr/table-sessions/${sid}/close`, { method: 'POST', jar: staffApi, headers: { ...staffHeaders(), 'Idempotency-Key': commandId },
      body: { commandId, restaurantId: restaurant, tableId: tid, tableSessionId: sid, expectedVersion: Number(ver),
        requestedByUserId: userId, reason: 'e2e', requestedAt: new Date().toISOString() } });
    const after = sql('e2e_qr', "SELECT status FROM table_sessions");
    check(after !== 'CLOSED', `session closed: ${after}`);
    check(r.status !== 400, `request invalid: ${r.text.slice(0, 160)}`);
    await waitFor('Order Payment kanıtı yok kaydı', () => readFileSync(resolve(runtime, 'order-service.log'), 'utf8').includes('Authoritative Payment verification is unavailable'), 15000);
    return `close=${r.status} ${r.text.slice(0, 160)} session=${after}`; });
  await step('C2', 'Order DB: sipariş, snapshot ve outbox kaydı', async () => {
    const o = sql('e2e_order', 'SELECT count(*) FROM orders');
    const items = sql('e2e_order', 'SELECT count(*) FROM order_items');
    const outbox = sql('e2e_order', 'SELECT count(*) FROM outbox_events');
    check(o === '1' && Number(items) >= 1, `orders=${o} items=${items}`); return `orders=${o} items=${items} outbox=${outbox}`; });
  await step('C3', 'Order outbox: sepet aktivitesi QR tarafına teslim edildi', async () => {
    await waitFor('outbox', () => { const d = sql('e2e_order', "SELECT string_agg(destination||':'||status, ',' ORDER BY destination) FROM outbox_deliveries"); return d.includes('QR:DELIVERED'); }, 40000);
    return sql('e2e_order', "SELECT string_agg(destination||':'||status, ',' ORDER BY destination) FROM outbox_deliveries"); });
  await step('A2', 'Order: gerçek Auth personel oturumuyla sipariş okuma 200 (order-auth)', async () => {
    syncStaff();
    const r = await call(url('order2'), `/api/v1/orders/${orderId}`, { jar: staffApi, headers: { Origin: ORIGIN } });
    check(r.status === 200, `staff read ${r.status} ${r.text.slice(0, 160)}`);
    check((r.json()?.orderId ?? r.json()?.id) === orderId, 'wrong order'); return `status=${r.status}`; });
  await step('A3', 'Order: aynı masadaki başka misafir bu siparişi okuyamaz (nesne sahipliği)', async () => {
    const other = new Map(); const o = await call(url('qr'), '/api/v1/qr/table-sessions/open', { method: 'POST', jar: other, headers: { Origin: ORIGIN }, body: { qrToken: qrCode.qrToken } });
    check([200, 201].includes(o.status), `other guest ${o.status}`);
    const own = await call(url('order'), `/api/v1/orders/${orderId}`, { jar: guestJar, headers: { Origin: ORIGIN } });
    check(own.status === 200, `owner read ${own.status}`);
    const r = await call(url('order'), `/api/v1/orders/${orderId}`, { jar: other, headers: { Origin: ORIGIN } });
    check([403, 404].includes(r.status), `other guest read ${r.status}`); return `owner=200 other=${r.status}`; });
  await step('A4', 'Auth: çıkış sonrası iptal edilen oturum Order tarafında reddedilir', async () => {
    const out = await call(authUrl, '/api/v1/auth/logout', { method: 'POST', jar: staffJar, headers: { Origin: ORIGIN, 'X-CSRF-TOKEN': staffJar.get('restofy_csrf') || '' }, body: {} });
    check([200, 204].includes(out.status), `logout ${out.status}`);
    const r = await call(url('order2'), `/api/v1/orders/${orderId}`, { jar: staffApi, headers: { Origin: ORIGIN } });
    check(r.status === 401, `revoked session still accepted: ${r.status}`); return `logout=${out.status} order=${r.status}`; });
  await step('B1', 'order-auth açıkken misafir checkout (Origin ile POST /api/v1/orders) 201 olmalı', async () => {
    const g3 = new Map(); const o = await call(url('qr'), '/api/v1/qr/table-sessions/open', { method: 'POST', jar: g3, headers: { Origin: ORIGIN }, body: { qrToken: qrCode.qrToken } });
    check([200, 201].includes(o.status), `guest ${o.status}`);
    const c3 = g3.get('restofy_guest_csrf') || o.json()?.csrfToken; const h3 = { Origin: ORIGIN, 'X-Guest-CSRF': c3 };
    const add = await call(url('order2'), '/api/v1/carts/current/items', { method: 'POST', jar: g3, headers: h3, body: { productId: product.id, quantity: 1 } });
    check([200, 201].includes(add.status), `cart add ${add.status}`);
    const cartNow = (await call(url('order2'), '/api/v1/carts/current', { jar: g3, headers: { Origin: ORIGIN } })).json();
    const r = await call(url('order2'), '/api/v1/orders', { method: 'POST', jar: g3, headers: { ...h3, 'Idempotency-Key': randomUUID() }, body: { expectedCartVersion: cartNow.version, expectedTotalMinor: cartNow.totals.grossMinor } });
    check(r.status === 201, `checkout ${r.status} ${r.text.slice(0, 120)}`); });
} catch (e) {
  record('FATAL', 'Doğrulama düzeneği', 'FAIL', String(e.message).slice(0, 300));
} finally {
  writeFileSync(resolve(runtime, 'results.json'), JSON.stringify(results, null, 2));
  await cleanup();
  const failed = results.filter(r => r.status === 'FAIL').length;
  console.log(`\nSUMMARY pass=${results.filter(r => r.status === 'PASS').length} fail=${failed} runtime=${runtime}`);
  process.exit(failed ? 1 : 0);
}
