// Menu integration acceptance (MENU-INT-06): real Auth, QR, Menu, Order and Kitchen JVMs against a disposable PostgreSQL,
// with RSA keys generated for this run and self-signed HTTPS between the services. No .env file is read or written, and
// secrets, cookies and tokens are never printed. Results are written to logs/menu-e2e-<run>/results.json.
// Built on ops/tests/order-e2e.mjs (same harness), with Menu's own scenarios.
//
// Prerequisites: Docker with a cached PostgreSQL 17 image (E2E_POSTGRES_IMAGE, default postgres:17-alpine), Java 25, Node 22+
// and current packaged jars:
//   mvn -f backend/pom.xml -pl services/auth-service,services/qr-service,services/menu-service,services/order-service -am -DskipTests package
// Point MENU_E2E_KITCHEN_JAR at the Kitchen jar under test to run Kitchen steps;
// without it they are reported as SKIP (blocked), never as PASS.
// Run from anywhere: node ops/tests/menu-e2e.mjs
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
const runtime = resolve(root, `logs/menu-e2e-${run}`);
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

const kitchenJar = process.env.MENU_E2E_KITCHEN_JAR ? resolve(process.env.MENU_E2E_KITCHEN_JAR) : null;
const jar = name => name === 'kitchen-service' && kitchenJar ? kitchenJar : resolve(root, `backend/services/${name}/target/${name}-0.0.1-SNAPSHOT.jar`);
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
const skip = (id, title, why) => record(id, title, 'SKIP', why);
try {
  mkdirSync(runtime, { recursive: true });
  kt(['-genkeypair', '-alias', 'e2e', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '1', '-dname', 'CN=127.0.0.1',
    '-ext', 'san=ip:127.0.0.1,dns:localhost', '-storetype', 'PKCS12', '-keystore', keystore, '-storepass', storePass, '-keypass', storePass]);
  kt(['-exportcert', '-rfc', '-alias', 'e2e', '-keystore', keystore, '-storepass', storePass, '-file', certFile]);
  kt(['-importcert', '-noprompt', '-alias', 'e2e', '-file', certFile, '-storetype', 'PKCS12', '-keystore', truststore, '-storepass', storePass]);
  ca = readFileSync(certFile);

  const pgPass = randomBytes(24).toString('base64url');
  const dbPort = String(await freePort());
  const image = process.env.E2E_POSTGRES_IMAGE || 'postgres:17-alpine';
  container = docker(['run', '--pull=never', '-d', '--label', `restofy.menu-e2e=${run}`, '--env', 'POSTGRES_USER=e2e', '--env', 'POSTGRES_PASSWORD',
    '-p', `127.0.0.1:${dbPort}:5432`, image], { env: { ...process.env, POSTGRES_PASSWORD: pgPass } });
  await waitFor('PostgreSQL', () => sql('postgres', "SELECT NOT pg_is_in_recovery()") === 't', 60000);
  const dbs = ['e2e_auth', 'e2e_qr', 'e2e_menu', 'e2e_order', 'e2e_kitchen'];
  for (const d of dbs) sql('postgres', `CREATE DATABASE ${d}`);
  await waitFor('databases', () => dbs.every(d => sql(d, 'SELECT 1') === '1'));

  const staff = rsa(), command = rsa(), receipt = rsa();
  const orderToMenu = rsa(), orderToQr = rsa(), qrToOrder = rsa(), menuToQr = rsa(), kitchenToMenu = rsa();
  const orderToKitchen = rsa(), kitchenToOrder = rsa();
  const restaurant = randomUUID();
  const ports = { auth: await freePort(), qr: await freePort(), menu: await freePort(), order: await freePort(), kitchen: await freePort() };
  const url = n => `https://127.0.0.1:${ports[n]}`;
  const authUrl = url('auth');
  const kid = { orderMenu: 'order-menu-1', orderQr: 'order-qr-1', qrOrder: 'qr-order-1', menuQr: 'menu-qr-1',
    kitchenMenu: 'kitchen-menu-1', orderKitchen: 'order-kitchen-1', kitchenOrder: 'kitchen-order-1' };
  const withKitchen = Boolean(kitchenJar && existsSync(kitchenJar));

  const common = (db) => ({ ...osEnv, SERVER_ADDRESS: '127.0.0.1', LOG_LEVEL: 'WARN', SWAGGER_ENABLED: 'false', APP_ENV: 'dev',
    POSTGRES_HOST: '127.0.0.1', POSTGRES_PORT: dbPort, POSTGRES_USER: 'e2e', POSTGRES_PASSWORD: pgPass,
    DB_AUTH_NAME: 'e2e_auth', DB_QR_NAME: 'e2e_qr', DB_MENU_NAME: 'e2e_menu', DB_ORDER_NAME: 'e2e_order', DB_KITCHEN_NAME: 'e2e_kitchen',
    SPRING_DATASOURCE_URL: `jdbc:postgresql://127.0.0.1:${dbPort}/${db}`, SPRING_DATASOURCE_USERNAME: 'e2e', SPRING_DATASOURCE_PASSWORD: pgPass,
    SPRING_DATASOURCE_DRIVER_CLASS_NAME: 'org.postgresql.Driver', SPRING_FLYWAY_URL: `jdbc:postgresql://127.0.0.1:${dbPort}/${db}`,
    SPRING_FLYWAY_USER: 'e2e', SPRING_FLYWAY_PASSWORD: pgPass, SPRING_FLYWAY_DRIVER_CLASS_NAME: 'org.postgresql.Driver',
    SPRING_DATASOURCE_HIKARI_CONNECTION_TIMEOUT: '3000', LOGGING_LEVEL_ORG_SPRINGFRAMEWORK: 'WARN', LOGGING_LEVEL_ORG_HIBERNATE: 'WARN',
    CORS_ALLOWED_ORIGINS: ORIGIN, JWT_ISSUER: 'restofy-auth', JWT_ACCESS_TTL_SECONDS: '300', JWT_REFRESH_TTL_SECONDS: '604800',
    AUTH_RESTAURANT_ID: restaurant,
    AUTH_SERVICE_URL: authUrl, QR_SERVICE_URL: url('qr'), MENU_SERVICE_URL: url('menu'), ORDER_SERVICE_URL: url('order'),
    KITCHEN_SERVICE_URL: url('kitchen'), WAITER_SERVICE_URL: 'https://127.0.0.1:9', PAYMENT_SERVICE_URL: 'https://127.0.0.1:9',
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
  // Menu: every integration on, with small restaurant write budget so the role rule of the rate limits is observable.
  const menuEnv = { ...common('e2e_menu'), MENU_AUTH_STAFF_PUBLIC_KEY: staff.public,
    MENU_ORDER_CALLER_PUBLIC_KEYS: JSON.stringify({ [kid.orderMenu]: orderToMenu.public }),
    MENU_ORDER_CALLER_RESTAURANTS: JSON.stringify({ [kid.orderMenu]: [restaurant] }),
    MENU_QR_CALLER_KEY_ID: kid.menuQr, MENU_QR_CALLER_PRIVATE_KEY: menuToQr.private,
    MENU_KITCHEN_CALLER_PUBLIC_KEYS: JSON.stringify({ [kid.kitchenMenu]: kitchenToMenu.public }),
    MENU_KITCHEN_CALLER_RESTAURANTS: JSON.stringify({ [kid.kitchenMenu]: [restaurant] }),
    RESTOFY_MENU_RATELIMIT_ADMINRESTAURANTWRITE_MAXREQUESTS: '8' };
  const orderEnv = { ...common('e2e_order'), SPRING_PROFILES_ACTIVE: withKitchen ? 'order-qr,order-menu,order-kitchen' : 'order-qr,order-menu',
    ORDER_QR_CALLER_KEY_ID: kid.orderQr, ORDER_QR_CALLER_PRIVATE_KEY: orderToQr.private, ORDER_QR_CALLER_RESTAURANT_ID: restaurant,
    ORDER_QR_SERVICE_PUBLIC_KEYS: JSON.stringify({ [kid.qrOrder]: qrToOrder.public }), ORDER_QR_SERVICE_RESTAURANTS: restaurant,
    ORDER_MENU_CALLER_KEY_ID: kid.orderMenu, ORDER_MENU_CALLER_PRIVATE_KEY: orderToMenu.private, ORDER_MENU_CALLER_RESTAURANT_ID: restaurant,
    ORDER_KITCHEN_CALLER_KEY_ID: kid.orderKitchen, ORDER_KITCHEN_CALLER_PRIVATE_KEY: orderToKitchen.private,
    ORDER_KITCHEN_SERVICE_PUBLIC_KEYS: JSON.stringify({ [kid.kitchenOrder]: kitchenToOrder.public }),
    ORDER_KITCHEN_SERVICE_RESTAURANTS: restaurant };
  const kitchenEnv = { ...common('e2e_kitchen'), SPRING_PROFILES_ACTIVE: 'kitchen-order',
    KITCHEN_AUTH_STAFF_PUBLIC_KEY: staff.public,
    KITCHEN_MENU_CALLER_KEY_ID: kid.kitchenMenu, KITCHEN_MENU_CALLER_PRIVATE_KEY: kitchenToMenu.private,
    KITCHEN_ORDER_CALLER_PUBLIC_KEYS: JSON.stringify({ [kid.orderKitchen]: orderToKitchen.public }),
    ORDER_KITCHEN_SERVICE_RESTAURANTS: restaurant,
    KITCHEN_ORDER_SIGNING_KEY_ID: kid.kitchenOrder, KITCHEN_ORDER_SIGNING_PRIVATE_KEY: kitchenToOrder.private };

  launch('auth-service', ports.auth, authEnv, { tls: true });
  launch('qr-service', ports.qr, qrEnv, { tls: true });
  launch('menu-service', ports.menu, menuEnv, { tls: true });
  launch('order-service', ports.order, orderEnv, { tls: true });
  if (withKitchen) launch('kitchen-service', ports.kitchen, kitchenEnv, { tls: true });
  const ready = (base) => async () => (await call(base, '/actuator/health/liveness')).status === 200;
  await waitFor('Auth', ready(authUrl)); await waitFor('QR', ready(url('qr'))); await waitFor('Menu', ready(url('menu')));
  await waitFor('Order', ready(url('order')));
  if (withKitchen) await waitFor('Kitchen', ready(url('kitchen')));
  await waitFor('Auth↔QR yetki eşitlemesi (Q5)', () => sql('e2e_auth', 'SELECT phase FROM staff_revocation_source_state') === 'ACTIVE'
    && sql('e2e_qr', 'SELECT ready FROM staff_revocation_guard_state') === 't', 120000);
  record('S0', 'Gerçek Auth, QR, Menu, Order' + (withKitchen ? ' ve Kitchen (#85)' : '') + ' JVM\'leri HTTPS ile ayağa kalktı', 'PASS',
    withKitchen ? 'Kitchen jar: MENU_E2E_KITCHEN_JAR' : 'Kitchen jar verilmedi');

  // ---- Real staff sessions (Auth dev users). Like a browser, only restofy_access and restofy_csrf reach Menu/QR/Kitchen.
  const login = async (email) => {
    const jarAll = new Map();
    check((await call(authUrl, '/api/v1/auth/csrf', { jar: jarAll, headers: { Origin: ORIGIN } })).status === 200, 'csrf');
    const r = await call(authUrl, '/api/v1/auth/login', { method: 'POST', jar: jarAll,
      headers: { Origin: ORIGIN, 'X-CSRF-TOKEN': jarAll.get('restofy_csrf') || '' }, body: { email, password, deviceLabel: 'menu-e2e' } });
    check(r.status === 200, `login ${r.status}`); check(jarAll.has('restofy_access'), 'access cookie');
    const api = new Map([['restofy_access', jarAll.get('restofy_access')], ['restofy_csrf', jarAll.get('restofy_csrf')]]);
    return { api, headers: () => ({ Origin: ORIGIN, 'X-CSRF-TOKEN': api.get('restofy_csrf') || '' }) };
  };
  let admin, waiter, cook;
  await step('A1', 'Auth: ADMIN, WAITER ve KITCHEN personel girişi (gerçek Auth çerezi)', async () => {
    admin = await login('e2eadmin@example.com'); waiter = await login('e2ewaiter@example.com'); cook = await login('e2ekitchen@example.com');
  });

  // ---- Menu management with the real Auth cookie
  let category, product, product2;
  await step('M1', 'Menu: ADMIN kategori ve iki KDV dahil TRY ürün oluşturur, yayınlar (gerçek Auth çerezi + CSRF)', async () => {
    let r = await call(url('menu'), '/api/v1/menu/categories', { method: 'POST', jar: admin.api, headers: admin.headers(), body: { name: 'E2E Ana Yemek', sortOrder: 0 } });
    check(r.status === 201, `category ${r.status} ${r.text.slice(0, 160)}`); category = r.json();
    const make = async (name) => {
      let p = await call(url('menu'), '/api/v1/menu/products', { method: 'POST', jar: admin.api, headers: admin.headers(),
        body: { categoryId: category.id, name, description: 'test', basePrice: 13.00, currency: 'TRY', vatRate: 10, priceIncludesVat: true } });
      check(p.status === 201, `product ${p.status} ${p.text.slice(0, 200)}`); const created = p.json();
      p = await call(url('menu'), `/api/v1/menu/products/${created.id}/publication`, { method: 'PATCH', jar: admin.api, headers: admin.headers(), body: { isPublished: true, version: created.version } });
      check(p.status === 200, `publish ${p.status} ${p.text.slice(0, 200)}`); return p.json();
    };
    product = await make('E2E Burger'); product2 = await make('E2E Pide');
  });
  await step('M2', 'Menu: çerezsiz yönetim isteği 401, CSRF kanıtsız yazma 403', async () => {
    const a = await call(url('menu'), '/api/v1/menu/categories', { headers: { Origin: ORIGIN } });
    const b = await call(url('menu'), '/api/v1/menu/categories', { method: 'POST', jar: admin.api, headers: { Origin: ORIGIN }, body: { name: 'x' } });
    check(a.status === 401, `no cookie ${a.status}`); check(b.status === 403, `no csrf ${b.status}`); return `401 / 403`;
  });
  await step('M3', 'Menu: WAITER ve KITCHEN yönetim yazması 403; restoranın ADMIN yazma bütçesini tüketmez (#56)', async () => {
    const before = Number(sql('e2e_menu', "SELECT coalesce(sum(request_count),0) FROM api_rate_limit_windows WHERE scope='ADMIN_RESTAURANT_WRITE'"));
    for (let i = 0; i < 10; i++) {
      const who = i % 2 ? waiter : cook;
      const r = await call(url('menu'), '/api/v1/menu/categories', { method: 'POST', jar: who.api, headers: who.headers(), body: { name: `Yetkisiz ${i}` } });
      check(r.status === 403 || r.status === 429, `non-admin write ${r.status}`);
    }
    const after = Number(sql('e2e_menu', "SELECT coalesce(sum(request_count),0) FROM api_rate_limit_windows WHERE scope='ADMIN_RESTAURANT_WRITE'"));
    check(after === before, `restaurant budget changed ${before} -> ${after}`);
    const r = await call(url('menu'), '/api/v1/menu/categories', { method: 'POST', jar: admin.api, headers: admin.headers(), body: { name: 'E2E İçecek' } });
    check(r.status === 201, `admin write after 10 refused non-admin writes: ${r.status}`);
    return `restoran bütçesi ${before}→${after}, ADMIN yazması 201 (bütçe 8)`;
  });
  await step('M4', 'Menu: sahte X-Restaurant-Id / X-Role başlıkları yetki vermez', async () => {
    const r = await call(url('menu'), '/api/v1/menu/categories', { headers: { Origin: ORIGIN, 'X-Restaurant-Id': randomUUID(), 'X-Role': 'ADMIN' } });
    check(r.status === 401, `forged headers ${r.status}`);
  });

  // ---- QR: table, QR code and a real guest session
  let qrCode;
  await step('Q1', 'QR: masa ve QR kodu (gerçek Auth ADMIN)', async () => {
    let r = await call(url('qr'), '/api/v1/qr/tables', { method: 'POST', jar: admin.api, headers: admin.headers(), body: { tableNumber: 'T-7', displayName: 'E2E', capacity: 4 } });
    check(r.status === 201 || r.status === 200, `table ${r.status} ${r.text.slice(0, 160)}`); const table = r.json();
    r = await call(url('qr'), `/api/v1/qr/tables/${table.id}/qr-codes`, { method: 'POST', jar: admin.api, headers: admin.headers(), body: {} });
    check(r.status === 201 || r.status === 200, `qr ${r.status}`); qrCode = r.json();
    check(typeof qrCode.qrToken === 'string' && qrCode.qrToken.length === 43, 'qr token');
  });
  const openGuest = async () => {
    const g = new Map();
    const r = await call(url('qr'), '/api/v1/qr/table-sessions/open', { method: 'POST', jar: g, headers: { Origin: ORIGIN }, body: { qrToken: qrCode.qrToken } });
    check([200, 201].includes(r.status), `open ${r.status} ${r.text.slice(0, 160)}`); check(g.has('restofy_guest'), 'guest cookie');
    return { jar: g, csrf: g.get('restofy_guest_csrf') || r.json()?.csrfToken };
  };
  let guest;
  await step('G1', 'QR: gerçek guest oturumu (HttpOnly restofy_guest)', async () => { guest = await openGuest(); });

  // ---- Menu → QR: customer menu
  const publicProducts = (jarG, ref = restaurant) => call(url('menu'), `/api/v1/menu/public/restaurants/${ref}/products`, { jar: jarG, headers: { Origin: ORIGIN } });
  await step('P1', 'Menu → QR: guest çereziyle müşteri menüsü 200 ve yayınlı ürünler', async () => {
    const r = await publicProducts(guest.jar); check(r.status === 200, `public ${r.status} ${r.text.slice(0, 160)}`);
    check(r.text.includes(product.id) && r.text.includes(product2.id), 'products not listed');
  });
  await step('P2', 'Menu → QR: çerezsiz, başka restoran adlı URL veya sahte çerez 404 (fail-closed)', async () => {
    const a = await publicProducts(undefined);
    const b = await publicProducts(guest.jar, randomUUID());
    const fake = new Map([['restofy_guest', 'A'.repeat(43)]]);
    const c = await publicProducts(fake);
    check(a.status === 404 && b.status === 404 && c.status === 404, `statuses ${a.status}/${b.status}/${c.status}`);
    check(![a, b, c].some(x => x.text.includes(product.id)), 'menu leaked'); return `${a.status}/${b.status}/${c.status}`;
  });
  await step('P3', 'Menu: QR guest bütçesi sayacı guest kimliğinin özetiyle tutulur, kimlik saklanmaz (#56)', async () => {
    const subjects = sql('e2e_menu', "SELECT string_agg(subject, ',') FROM api_rate_limit_windows WHERE scope='PUBLIC_GUEST'");
    check(/^guest:[0-9a-f]{64}/.test(subjects), `subjects ${subjects.slice(0, 80)}`);
    check(!subjects.includes(guest.jar.get('restofy_guest')), 'raw guest credential stored');
  });

  // ---- Order → Menu: catalog through a real cart
  await step('O1', 'Order → Menu: sepete ekleme Menu kataloğundan fiyat alır (2 x 1300 = 2600)', async () => {
    const h = { Origin: ORIGIN, 'X-Guest-CSRF': guest.csrf };
    const r = await call(url('order'), '/api/v1/carts/current/items', { method: 'POST', jar: guest.jar, headers: h, body: { productId: product.id, quantity: 2 } });
    check([200, 201].includes(r.status), `add ${r.status} ${r.text.slice(0, 200)}`);
    const cart = (await call(url('order'), '/api/v1/carts/current', { jar: guest.jar, headers: { Origin: ORIGIN } })).json();
    check(cart?.totals?.grossMinor === 2600, `gross ${cart?.totals?.grossMinor}`); return `gross=${cart.totals.grossMinor}`;
  });
  await step('O2', 'Menu: katalog ucu Order imzası olmadan 401, Kitchen ucu Kitchen imzası olmadan 401', async () => {
    const a = await call(url('menu'), '/api/v1/internal/menu/catalog/products:lookup', { method: 'POST', body: { restaurantId: restaurant, productIds: [product.id] } });
    const b = await call(url('menu'), '/api/v1/internal/menu/kitchen/availability-commands', { method: 'POST',
      body: { commandId: randomUUID(), productId: product.id, targetStatus: 'OUT_OF_STOCK', reasonCode: 'SOLD_OUT' } });
    check(a.status === 401 && b.status === 401, `${a.status}/${b.status}`); return `${a.status}/${b.status}`;
  });

  // ---- Kitchen (#85) → Menu
  const kitchenSteps = [
    ['K1', 'Kitchen → Menu: KITCHEN personeli ürünü kapatır, Menu makbuzu APPLIED'],
    ['K2', 'Kitchen → Menu: aynı Idempotency-Key ve gövde aynı makbuzu döndürür (Menu replay), ikinci kayıt yok'],
    ['K3', 'Menu: kapatma müşteri menüsüne ve Order kataloğuna yansır'],
    ['K4', 'Kitchen → Menu: kapalı ürün listesi Menu\'den okunur'],
    ['K5', 'Kitchen → Menu: ürün yeniden açılır, müşteri menüsü ve Order yeniden satılabilir görür'],
    ['K6', 'Menu: her Kitchen komutu ayrı ve tek kullanımlık imzalı kimlikle geldi (jti kaydı, PR #50)'],
    ['K7', 'Kitchen: ADMIN yalnız okur, yazamaz; WAITER erişemez'],
    ['K8', 'Kitchen → Menu: ürün kataloğu açık ürünü arama ve durum filtresiyle listeler']];
  if (!withKitchen) {
    for (const [id, title] of kitchenSteps) skip(id, title, 'BLOKE: MENU_E2E_KITCHEN_JAR verilmedi');
  } else {
    const change = (who, productId, key, body) => call(url('kitchen'), `/api/v1/kitchen/products/${productId}/availability`,
      { method: 'PATCH', jar: who.api, headers: { ...who.headers(), 'Idempotency-Key': key }, body });
    const closeKey = randomUUID();
    const closeBody = { status: 'OUT_OF_STOCK', reasonCode: 'SOLD_OUT', reasonText: 'E2E', expectedVersion: 0 };
    let firstReceipt;
    await step('K1', kitchenSteps[0][1], async () => {
      const r = await change(cook, product2.id, closeKey, closeBody);
      check(r.status === 200, `kitchen close ${r.status} ${r.text.slice(0, 200)}`); firstReceipt = r.json();
      const row = sql('e2e_menu', `SELECT status||'/'||version FROM product_availability WHERE product_id='${product2.id}'`);
      check(row === 'OUT_OF_STOCK/1', `menu state ${row}`); return `${JSON.stringify(firstReceipt).slice(0, 140)} menu=${row}`;
    });
    await step('K2', kitchenSteps[1][1], async () => {
      const r = await change(cook, product2.id, closeKey, closeBody);
      check(r.status === 200, `repeat ${r.status} ${r.text.slice(0, 160)}`);
      check(sql('e2e_menu', `SELECT count(*) FROM product_availability_commands WHERE product_id='${product2.id}'`) === '1', 'second command row');
      check(sql('e2e_menu', `SELECT count(*) FROM product_availability_history WHERE product_id='${product2.id}' AND to_status='OUT_OF_STOCK'`) === '1', 'second history row');
      return JSON.stringify(r.json()).slice(0, 140);
    });
    await step('K3', kitchenSteps[2][1], async () => {
      const p = await publicProducts(guest.jar); check(p.status === 200, `public ${p.status}`);
      const item = (p.json()?.items || []).find(x => x.id === product2.id || x.productId === product2.id);
      check(!item || item.canOrder === false, `still orderable on menu: canOrder=${item?.canOrder}`);
      const g2 = await openGuest();
      const r = await call(url('order'), '/api/v1/carts/current/items', { method: 'POST', jar: g2.jar, headers: { Origin: ORIGIN, 'X-Guest-CSRF': g2.csrf }, body: { productId: product2.id, quantity: 1 } });
      check(r.status >= 400 && r.status < 500, `order accepted a closed product: ${r.status}`);
      return `menu=${item ? 'canOrder=' + item.canOrder : 'listelenmedi'} order=${r.status}`;
    });
    await step('K4', kitchenSteps[3][1], async () => {
      const r = await call(url('kitchen'), '/api/v1/kitchen/products/closed', { jar: cook.api, headers: { Origin: ORIGIN } });
      check(r.status === 200, `closed list ${r.status} ${r.text.slice(0, 160)}`); check(r.text.includes(product2.id), 'closed product missing');
      check(!r.text.includes(product.id), 'open product listed as closed');
    });
    await step('K5', kitchenSteps[4][1], async () => {
      const r = await change(cook, product2.id, randomUUID(), { status: 'AVAILABLE', expectedVersion: 1 });
      check(r.status === 200, `reopen ${r.status} ${r.text.slice(0, 160)}`);
      const row = sql('e2e_menu', `SELECT status||'/'||version FROM product_availability WHERE product_id='${product2.id}'`);
      check(row === 'AVAILABLE/2', `menu state ${row}`);
      const g3 = await openGuest();
      const o = await call(url('order'), '/api/v1/carts/current/items', { method: 'POST', jar: g3.jar, headers: { Origin: ORIGIN, 'X-Guest-CSRF': g3.csrf }, body: { productId: product2.id, quantity: 1 } });
      check([200, 201].includes(o.status), `order after reopen ${o.status}`);
      const p = await publicProducts(g3.jar);
      const item = (p.json()?.items || []).find(x => x.id === product2.id);
      check(item?.canOrder === true, `menu after reopen canOrder=${item?.canOrder}`);
      return `menu=${row} canOrder=${item.canOrder} order=${o.status}`;
    });
    await step('K6', kitchenSteps[5][1], async () => {
      const used = Number(sql('e2e_menu', 'SELECT count(*) FROM kitchen_used_credentials'));
      check(used >= 3, `used credentials ${used}`);
      check(sql('e2e_menu', 'SELECT count(DISTINCT jti) FROM kitchen_used_credentials') === String(used), 'jti reused');
      return `kayıtlı tek kullanımlık kimlik: ${used}`;
    });
    await step('K7', kitchenSteps[6][1], async () => {
      const a = await change(admin, product2.id, randomUUID(), closeBody);
      const w = await change(waiter, product2.id, randomUUID(), closeBody);
      check(a.status === 403, `admin write ${a.status}`); check(w.status === 403 || w.status === 401, `waiter write ${w.status}`);
      check(sql('e2e_menu', `SELECT status FROM product_availability WHERE product_id='${product2.id}'`) === 'AVAILABLE', 'state changed');
      return `admin=${a.status} waiter=${w.status}`;
    });
    await step('K8', kitchenSteps[7][1], async () => {
      const r = await call(url('kitchen'), '/api/v1/kitchen/products?page=0&size=20&status=AVAILABLE&name=Pide',
        { jar: cook.api, headers: { Origin: ORIGIN } });
      check(r.status === 200, `catalog ${r.status} ${r.text.slice(0, 160)}`);
      const items = r.json()?.content;
      check(Array.isArray(items) && items.length === 1 && items[0].productId === product2.id,
        'catalogue search/tenant result differs from Menu');
      check(items[0].status === 'AVAILABLE' && items[0].version === 2, 'catalogue availability version differs from Menu');
      return `product=${items[0].productId} status=${items[0].status} version=${items[0].version}`;
    });

    const checkout = async (session) => {
      const cartResponse = await call(url('order'), '/api/v1/carts/current',
        { jar: session.jar, headers: { Origin: ORIGIN } });
      check(cartResponse.status === 200, `cart ${cartResponse.status}`);
      const cart = cartResponse.json();
      const placed = await call(url('order'), '/api/v1/orders', { method: 'POST', jar: session.jar,
        headers: { Origin: ORIGIN, 'X-Guest-CSRF': session.csrf, 'Idempotency-Key': randomUUID() },
        body: { expectedCartVersion: cart.version, expectedTotalMinor: cart.totals.grossMinor } });
      check(placed.status === 201, `checkout ${placed.status} ${placed.text.slice(0, 160)}`);
      const orderId = placed.json()?.orderId;
      check(/^[0-9a-f-]{36}$/.test(orderId), 'checkout orderId');
      await waitFor('Order → Kitchen accepted', () =>
        sql('e2e_kitchen', `SELECT status FROM kitchen_orders WHERE order_id='${orderId}'`) === 'WAITING', 60000);
      return orderId;
    };
    const prepare = async (orderId) => {
      const r = await call(url('kitchen'), `/api/v1/kitchen/orders/${orderId}/start-preparation`,
        { method: 'PATCH', jar: cook.api, headers: { ...cook.headers(), 'Idempotency-Key': randomUUID() } });
      check(r.status === 200, `start preparation ${r.status} ${r.text.slice(0, 160)}`);
      await waitFor('Kitchen → Order preparing', () =>
        sql('e2e_order', `SELECT fulfillment_status FROM orders WHERE id='${orderId}'`) === 'PREPARING', 60000);
    };
    await step('K9', 'Gerçek Order siparişi Kitchen kuyruğuna düşer; hazırlık ve READY Order’a sırayla ulaşır', async () => {
      const orderId = await checkout(guest);
      await prepare(orderId);
      const ready = await call(url('kitchen'), `/api/v1/kitchen/orders/${orderId}/mark-ready`,
        { method: 'PATCH', jar: cook.api, headers: { ...cook.headers(), 'Idempotency-Key': randomUUID() } });
      check(ready.status === 200, `mark ready ${ready.status} ${ready.text.slice(0, 160)}`);
      await waitFor('Kitchen → Order ready', () =>
        sql('e2e_order', `SELECT fulfillment_status FROM orders WHERE id='${orderId}'`) === 'READY', 60000);
      return `order=${orderId} Kitchen=READY Order=READY`;
    });
    await step('K10', 'Gerçek Order iptal talebi Kitchen bekleyen listesine gelir; cevap sonrası kesin karar işlenir', async () => {
      const secondGuest = await openGuest();
      const added = await call(url('order'), '/api/v1/carts/current/items', { method: 'POST', jar: secondGuest.jar,
        headers: { Origin: ORIGIN, 'X-Guest-CSRF': secondGuest.csrf }, body: { productId: product.id, quantity: 1 } });
      check([200, 201].includes(added.status), `second cart ${added.status}`);
      const orderId = await checkout(secondGuest);
      await prepare(orderId);
      const cancelled = await call(url('order'), `/api/v1/orders/${orderId}/cancellations`,
        { method: 'POST', jar: secondGuest.jar, headers: { Origin: ORIGIN, 'X-Guest-CSRF': secondGuest.csrf,
          'Idempotency-Key': randomUUID() }, body: { cancelAll: true, reasonText: 'E2E guest request' } });
      check(cancelled.status === 201, `cancel request ${cancelled.status} ${cancelled.text.slice(0, 160)}`);
      const cancellationId = cancelled.json()?.cancellationId;
      check(/^[0-9a-f-]{36}$/.test(cancellationId), 'cancellationId');
      await waitFor('Order → Kitchen cancellation', async () => {
        const r = await call(url('kitchen'), '/api/v1/kitchen/order-cancellations/pending',
          { jar: cook.api, headers: { Origin: ORIGIN } });
        return r.status === 200 && r.json()?.content?.some(x => x.cancellationId === cancellationId && x.orderId === orderId);
      }, 60000);
      const answered = await call(url('kitchen'), `/api/v1/kitchen/orders/${orderId}/order-cancellations/${cancellationId}/answer`,
        { method: 'POST', jar: cook.api, headers: { ...cook.headers(), 'Idempotency-Key': randomUUID() },
          body: { decision: 'APPROVED' } });
      check(answered.status === 202, `answer ${answered.status} ${answered.text.slice(0, 160)}`);
      await waitFor('Kitchen → Order decision → Kitchen final cancellation', () =>
        sql('e2e_order', `SELECT fulfillment_status FROM orders WHERE id='${orderId}'`) === 'CANCELLED'
        && sql('e2e_kitchen', `SELECT status FROM kitchen_orders WHERE order_id='${orderId}'`) === 'CANCELLED', 60000);
      const pending = await call(url('kitchen'), '/api/v1/kitchen/order-cancellations/pending',
        { jar: cook.api, headers: { Origin: ORIGIN } });
      check(pending.status === 200 && !pending.json()?.content?.some(x => x.cancellationId === cancellationId),
        'answered request stayed pending');
      return `order=${orderId} cancellation=${cancellationId} both=CANCELLED`;
    });
  }

  // ---- No secrets in logs
  await step('L1', 'Loglar: JWT, özel anahtar, guest kimliği veya parola içermez', async () => {
    const all = ['auth-service', 'qr-service', 'menu-service', 'order-service', 'kitchen-service']
      .map(n => resolve(runtime, `${n}.log`)).filter(f => existsSync(f)).map(f => readFileSync(f, 'utf8')).join('\n');
    const secrets = [staff.private, menuToQr.private, orderToMenu.private, kitchenToMenu.private, password, guest?.jar.get('restofy_guest'),
      admin?.api.get('restofy_access'), cook?.api.get('restofy_access')].filter(Boolean);
    check(!secrets.some(s => all.includes(s)), 'a secret reached a log');
    check(!/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}/.test(all), 'a JWT reached a log');
  });
} catch (e) {
  record('FATAL', 'Doğrulama düzeneği', 'FAIL', String(e.message).slice(0, 300));
} finally {
  writeFileSync(resolve(runtime, 'results.json'), JSON.stringify(results, null, 2));
  await cleanup();
  const failed = results.filter(r => r.status === 'FAIL').length;
  console.log(`\nSUMMARY pass=${results.filter(r => r.status === 'PASS').length} fail=${failed} skip=${results.filter(r => r.status === 'SKIP').length} runtime=${runtime}`);
  process.exit(failed ? 1 : 0);
}
