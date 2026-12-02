// Waiter integration acceptance: real Auth, QR, Menu, Order and Waiter JVMs against a disposable PostgreSQL, with RSA
// keys generated for this run and self-signed HTTPS between the services. No .env file is read or written, and
// secrets, cookies and tokens are never printed. Results are written to logs/waiter-e2e-<run>/results.json.
//
// Scope of this first slice (docs/waiter/entegrasyon-rehberi.md section 9, "Misafir cagrisi" and the auth gate):
//   A*  staff authentication gate (401 / 403 / CSRF / Origin / query allowlist / logout revocation)
//   G*  guest call creation (QR guest cookie verified by QR, idempotency, de-duplication, CSRF)
//   S*  staff call lifecycle (list, claim, resolve, version and idempotency conflicts)
//   R*  guest call rate limit (ADR-WAITER-002) and the stored bucket keys
// Not covered yet: order serve, table close / cleaned, tenant isolation, dependency failures (they need an order in
// READY, which the real Kitchen-to-Order flow does not produce yet).
//
// Prerequisites: Docker with the cached postgres:17-alpine image, Java 25, Node 22+ and current packaged jars:
//   backend/mvnw ... -f backend/pom.xml -pl services/auth-service,services/qr-service,services/menu-service,services/order-service,services/waiter-service -DskipTests package
// Run from anywhere: node ops/tests/waiter-e2e.mjs
// The rate limits of Waiter are never loosened: every scenario stays inside the production budgets.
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
const runtime = resolve(root, `logs/waiter-e2e-${run}`);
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
const launch = (name, port, env, label = name) => {
  check(existsSync(jar(name)), `Package ${name} first (see the prerequisites at the top of this file)`);
  const log = createWriteStream(resolve(runtime, `${label}.log`), { flags: 'a' }); streams.push(log);
  const args = [`-Djavax.net.ssl.trustStore=${truststore}`, `-Djavax.net.ssl.trustStorePassword=${storePass}`,
    '-jar', jar(name), `--server.port=${port}`, '--server.ssl.enabled=true', `--server.ssl.key-store=${keystore}`,
    `--server.ssl.key-store-password=${storePass}`, '--server.ssl.key-store-type=PKCS12'];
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
  if (container) { try { docker(['rm', '-f', '-v', container]); } catch {} }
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
  const dbs = ['e2e_auth', 'e2e_qr', 'e2e_menu', 'e2e_order', 'e2e_waiter'];
  const pgPass = randomBytes(24).toString('base64url');
  const dbPort = String(await freePort());
  container = docker(['run', '--pull=never', '-d', '--label', `restofy.waiter-e2e=${run}`, '--env', 'POSTGRES_USER=e2e', '--env', 'POSTGRES_PASSWORD',
    '-p', `127.0.0.1:${dbPort}:5432`, 'postgres:17-alpine'], { env: { ...process.env, POSTGRES_PASSWORD: pgPass } });
  await waitFor('PostgreSQL', () => sql('postgres', "SELECT NOT pg_is_in_recovery()") === 't', 60000);
  for (const d of dbs) sql('postgres', `CREATE DATABASE ${d}`);
  await waitFor('databases', () => dbs.every(d => sql(d, 'SELECT 1') === '1'));

  // Keys: one pair per signing direction, plus Auth's own. Waiter's key IDs differ from Order's (QR checks this at startup).
  const staff = rsa(), command = rsa(), receipt = rsa();
  const orderToMenu = rsa(), orderToQr = rsa(), qrToOrder = rsa(), menuToQr = rsa(), waiterToQr = rsa(), waiterToOrder = rsa();
  const restaurant = randomUUID();
  const ports = { auth: await freePort(), qr: await freePort(), menu: await freePort(), order: await freePort(), waiter: await freePort() };
  const authUrl = `https://127.0.0.1:${ports.auth}`;
  const url = n => `https://127.0.0.1:${ports[n]}`;
  const kid = { orderMenu: 'order-menu-1', orderQr: 'order-qr-1', qrOrder: 'qr-order-1', menuQr: 'menu-qr-1', waiterQr: 'waiter-qr-1', waiterOrder: 'waiter-order-1' };

  const common = (db) => ({ ...osEnv, SERVER_ADDRESS: '127.0.0.1', LOG_LEVEL: 'WARN', SWAGGER_ENABLED: 'false', APP_ENV: 'dev',
    POSTGRES_HOST: '127.0.0.1', POSTGRES_PORT: dbPort, POSTGRES_USER: 'e2e', POSTGRES_PASSWORD: pgPass,
    DB_AUTH_NAME: 'e2e_auth', DB_QR_NAME: 'e2e_qr', DB_MENU_NAME: 'e2e_menu', DB_ORDER_NAME: 'e2e_order', DB_WAITER_NAME: 'e2e_waiter',
    SPRING_DATASOURCE_URL: `jdbc:postgresql://127.0.0.1:${dbPort}/${db}`, SPRING_DATASOURCE_USERNAME: 'e2e', SPRING_DATASOURCE_PASSWORD: pgPass,
    SPRING_DATASOURCE_DRIVER_CLASS_NAME: 'org.postgresql.Driver', SPRING_FLYWAY_URL: `jdbc:postgresql://127.0.0.1:${dbPort}/${db}`,
    SPRING_FLYWAY_USER: 'e2e', SPRING_FLYWAY_PASSWORD: pgPass, SPRING_FLYWAY_DRIVER_CLASS_NAME: 'org.postgresql.Driver',
    SPRING_DATASOURCE_HIKARI_CONNECTION_TIMEOUT: '3000', LOGGING_LEVEL_ORG_SPRINGFRAMEWORK: 'WARN', LOGGING_LEVEL_ORG_HIBERNATE: 'WARN',
    CORS_ALLOWED_ORIGINS: ORIGIN, JWT_ISSUER: 'restofy-auth', JWT_ACCESS_TTL_SECONDS: '300', JWT_REFRESH_TTL_SECONDS: '604800',
    AUTH_RESTAURANT_ID: restaurant,
    AUTH_SERVICE_URL: authUrl, QR_SERVICE_URL: url('qr'), MENU_SERVICE_URL: url('menu'), ORDER_SERVICE_URL: url('order'), WAITER_SERVICE_URL: url('waiter'),
    KITCHEN_SERVICE_URL: 'https://127.0.0.1:9', PAYMENT_SERVICE_URL: 'https://127.0.0.1:9',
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
    QR_MENU_CALLER_PUBLIC_KEYS: JSON.stringify({ [kid.menuQr]: menuToQr.public }),
    QR_WAITER_CALLER_PUBLIC_KEYS: JSON.stringify({ [kid.waiterQr]: waiterToQr.public }) };
  for (const k of ['AUTH_JWT_PRIVATE_KEY', 'AUTH_Q5_COMMAND_PRIVATE_KEY', 'AUTH_DEV_ADMIN_PASSWORD', 'AUTH_DEV_WAITER_PASSWORD',
    'AUTH_DEV_KITCHEN_PASSWORD', 'AUTH_CSRF_SECRET', 'AUTH_MFA_ENCRYPTION_KEY', 'AUTH_RESET_HMAC_KEY']) delete qrEnv[k];
  const menuEnv = { ...common('e2e_menu'), MENU_AUTH_STAFF_PUBLIC_KEY: staff.public,
    MENU_ORDER_CALLER_PUBLIC_KEYS: JSON.stringify({ [kid.orderMenu]: orderToMenu.public }),
    MENU_ORDER_CALLER_RESTAURANTS: JSON.stringify({ [kid.orderMenu]: [restaurant] }),
    MENU_QR_CALLER_KEY_ID: kid.menuQr, MENU_QR_CALLER_PRIVATE_KEY: menuToQr.private };
  const orderEnv = { ...common('e2e_order'), SPRING_PROFILES_ACTIVE: 'order-qr,order-menu,order-auth', ORDER_AUTH_STAFF_PUBLIC_KEY: staff.public,
    ORDER_QR_CALLER_KEY_ID: kid.orderQr, ORDER_QR_CALLER_PRIVATE_KEY: orderToQr.private, ORDER_QR_CALLER_RESTAURANT_ID: restaurant,
    ORDER_QR_SERVICE_PUBLIC_KEYS: JSON.stringify({ [kid.qrOrder]: qrToOrder.public }), ORDER_QR_SERVICE_RESTAURANTS: restaurant,
    ORDER_MENU_CALLER_KEY_ID: kid.orderMenu, ORDER_MENU_CALLER_PRIVATE_KEY: orderToMenu.private, ORDER_MENU_CALLER_RESTAURANT_ID: restaurant,
    ORDER_WAITER_SERVICE_PUBLIC_KEYS: JSON.stringify({ [kid.waiterOrder]: waiterToOrder.public }), ORDER_WAITER_SERVICE_RESTAURANTS: restaurant };
  const waiterEnv = { ...common('e2e_waiter'), WAITER_AUTH_STAFF_PUBLIC_KEY: staff.public,
    WAITER_QR_CALLER_KEY_ID: kid.waiterQr, WAITER_QR_CALLER_PRIVATE_KEY: waiterToQr.private, WAITER_QR_CALLER_RESTAURANT_ID: restaurant,
    WAITER_ORDER_CALLER_KEY_ID: kid.waiterOrder, WAITER_ORDER_CALLER_PRIVATE_KEY: waiterToOrder.private };

  launch('auth-service', ports.auth, authEnv);
  launch('qr-service', ports.qr, qrEnv);
  launch('menu-service', ports.menu, menuEnv);
  launch('order-service', ports.order, orderEnv);
  launch('waiter-service', ports.waiter, waiterEnv);
  const ready = (base) => async () => (await call(base, '/actuator/health/liveness')).status === 200;
  for (const [name, base] of [['Auth', authUrl], ['QR', url('qr')], ['Menu', url('menu')], ['Order', url('order')], ['Waiter', url('waiter')]]) await waitFor(name, ready(base));
  await waitFor('Auth↔QR yetki eşitlemesi (Q5)', () => sql('e2e_auth', 'SELECT phase FROM staff_revocation_source_state') === 'ACTIVE'
    && sql('e2e_qr', 'SELECT ready FROM staff_revocation_guard_state') === 't', 120000);
  record('S0', "Gerçek Auth, QR, Menu, Order ve Waiter JVM'leri HTTPS ile ayağa kalktı", 'PASS', 'Order profili: order-qr, order-menu, order-auth');

  // ---- Staff sessions (real Auth). Like a browser, only the access and CSRF cookies reach QR and Waiter.
  const loginActor = async (email) => {
    const login = new Map(), api = new Map();
    check((await call(authUrl, '/api/v1/auth/csrf', { jar: login, headers: { Origin: ORIGIN } })).status === 200, 'csrf');
    const r = await call(authUrl, '/api/v1/auth/login', { method: 'POST', jar: login,
      headers: { Origin: ORIGIN, 'X-CSRF-TOKEN': login.get('restofy_csrf') || '' }, body: { email, password, deviceLabel: 'waiter-e2e' } });
    check(r.status === 200, `login ${r.status}`); check(login.has('restofy_access'), 'access cookie');
    const sync = () => { api.clear(); for (const k of ['restofy_access', 'restofy_csrf']) if (login.has(k)) api.set(k, login.get(k)); };
    sync();
    return { login, api, headers: (extra = {}) => { sync(); return { Origin: ORIGIN, 'X-CSRF-TOKEN': login.get('restofy_csrf') || '', ...extra }; } };
  };
  let admin, waiter, kitchen;
  await step('A0', 'Auth: yönetici, garson ve mutfak girişi', async () => {
    admin = await loginActor('e2eadmin@example.com'); waiter = await loginActor('e2ewaiter@example.com'); kitchen = await loginActor('e2ekitchen@example.com'); });

  // ---- QR: table + QR code (admin)
  let table, qrCode;
  await step('Q1', 'QR: masa ve QR kodu oluştur', async () => {
    let r = await call(url('qr'), '/api/v1/qr/tables', { method: 'POST', jar: admin.api, headers: admin.headers(), body: { tableNumber: 'T-12', displayName: 'E2E', capacity: 4 } });
    check(r.status === 201 || r.status === 200, `table ${r.status} ${r.text.slice(0, 160)}`); table = r.json();
    r = await call(url('qr'), `/api/v1/qr/tables/${table.id}/qr-codes`, { method: 'POST', jar: admin.api, headers: admin.headers(), body: {} });
    check(r.status === 201 || r.status === 200, `qr ${r.status} ${r.text.slice(0, 160)}`); qrCode = r.json();
    check(typeof qrCode.qrToken === 'string' && qrCode.qrToken.length === 43, 'qr token');
  });

  // ---- Request helpers
  const W = '/api/v1/waiters';
  const staffGet = (actor, path) => call(url('waiter'), `${W}${path}`, { jar: actor.api, headers: { Origin: ORIGIN } });
  const staffPost = (actor, path, body, key = randomUUID(), extra = {}) =>
    call(url('waiter'), `${W}${path}`, { method: 'POST', jar: actor.api, headers: actor.headers({ 'Idempotency-Key': key, ...extra }), body });
  const openGuest = async () => {
    const g = new Map();
    const r = await call(url('qr'), '/api/v1/qr/table-sessions/open', { method: 'POST', jar: g, headers: { Origin: ORIGIN }, body: { qrToken: qrCode.qrToken } });
    check(r.status === 201 || r.status === 200, `open ${r.status} ${r.text.slice(0, 160)}`);
    check(g.has('restofy_guest'), 'guest cookie');
    const csrf = g.get('restofy_guest_csrf') || r.json()?.csrfToken; check(Boolean(csrf), 'guest csrf');
    return { jar: g, csrf };
  };
  const guestCall = (guest, type, { key = randomUUID(), headers, body } = {}) => call(url('waiter'), `${W}/calls`, { method: 'POST', jar: guest.jar,
    headers: { Origin: ORIGIN, 'X-Guest-CSRF': guest.csrf, 'Idempotency-Key': key, ...headers }, body: body ?? { type, message: 'e2e' } });
  const callOf = async (id) => (await staffGet(waiter, `/calls/${id}`)).json();
  const tableRow = async () => (await staffGet(waiter, '/tables?size=100')).json()?.items?.find(t => t.id === table.id);

  // ---- A: staff authentication gate
  await step('A1', 'Negatif: kimliksiz GET /tables 401', async () => {
    const r = await call(url('waiter'), `${W}/tables`, { headers: { Origin: ORIGIN } }); check(r.status === 401, `status ${r.status}`); return `status=${r.status}`; });
  await step('A2', 'Garson girişiyle GET /tables 200 ve QR masası görünür (Waiter→QR, Waiter→Order)', async () => {
    const r = await staffGet(waiter, '/tables'); check(r.status === 200, `status ${r.status} ${r.text.slice(0, 200)}`);
    const t = r.json()?.items?.find(x => x.id === table.id); check(Boolean(t), 'table missing');
    check(t.openCallCount === 0 && t.billRequested === false && t.activeOrderCount === 0, `indicators ${JSON.stringify(t)}`);
    return `status=${r.status} operationalStatus=${t.operationalStatus}`; });
  await step('A3', 'Negatif: ADMIN ve KITCHEN rolleri personel uçlarında 403', async () => {
    const a = await staffGet(admin, '/tables'), k = await staffGet(kitchen, '/tables');
    check(a.status === 403 && k.status === 403, `admin=${a.status} kitchen=${k.status}`); return `admin=${a.status} kitchen=${k.status}`; });
  await step('A4', 'Negatif: CSRF başlığı veya izinli Origin olmadan personel mutasyonu 403', async () => {
    const id = randomUUID(), body = { expectedVersion: 0 };
    const noCsrf = await call(url('waiter'), `${W}/calls/${id}/claim`, { method: 'POST', jar: waiter.api, headers: { Origin: ORIGIN, 'Idempotency-Key': randomUUID() }, body });
    const badOrigin = await call(url('waiter'), `${W}/calls/${id}/claim`, { method: 'POST', jar: waiter.api, headers: waiter.headers({ Origin: 'https://evil.example', 'Idempotency-Key': randomUUID() }), body });
    check(noCsrf.status === 403 && badOrigin.status === 403, `noCsrf=${noCsrf.status} badOrigin=${badOrigin.status}`); return `noCsrf=${noCsrf.status} badOrigin=${badOrigin.status}`; });
  await step('A5', 'Negatif: restaurantId sorgu parametresi 400, X-Restaurant-Id başlığı yok sayılır', async () => {
    const q = await staffGet(waiter, `/tables?restaurantId=${randomUUID()}`);
    const h = await call(url('waiter'), `${W}/tables`, { jar: waiter.api, headers: { Origin: ORIGIN, 'X-Restaurant-Id': randomUUID() } });
    check(q.status === 400, `param ${q.status}`); check(h.status === 200 && h.json()?.items?.some(t => t.id === table.id), `header ${h.status}`);
    return `param=${q.status} header=${h.status}`; });

  // ---- G: guest call creation
  let guestA, call1;
  await step('G1', 'QR: misafir A oturumu aç (HttpOnly çerez + CSRF)', async () => { guestA = await openGuest(); });
  await step('G2', 'Misafir: BILL çağrısı 201 (çerez Waiter tarafından QR\'a doğrulatılır)', async () => {
    const r = await guestCall(guestA, 'BILL', { key: 'guest-a-bill-1' }); check(r.status === 201, `status ${r.status} ${r.text.slice(0, 200)}`);
    call1 = r.json(); check(call1?.id && call1.type === 'BILL' && call1.status === 'OPEN', `body ${r.text.slice(0, 200)}`);
    check(!('version' in call1) && !('guestSessionId' in call1), 'guest response leaks staff fields'); return `status=${r.status}`; });
  await step('G3', 'Idempotency: aynı anahtar ve gövde aynı çağrıyı döner', async () => {
    const r = await guestCall(guestA, 'BILL', { key: 'guest-a-bill-1' }); check(r.status === 201, `status ${r.status}`);
    check(r.json()?.id === call1.id, 'different call'); check(sql('e2e_waiter', 'SELECT count(*) FROM service_requests') === '1', 'row count != 1'); return `status=${r.status}`; });
  await step('G4', 'Aynı misafir + aynı tür yeni anahtarla mevcut çağrıyı döner (200)', async () => {
    const r = await guestCall(guestA, 'BILL'); check(r.status === 200, `status ${r.status}`); check(r.json()?.id === call1.id, 'new call created'); return `status=${r.status}`; });
  await step('G5', 'Idempotency: aynı anahtar farklı gövde 409 IDEMPOTENCY_KEY_REUSED', async () => {
    const r = await guestCall(guestA, 'HELP', { key: 'guest-a-bill-1' }); check(r.status === 409 && r.json()?.code === 'IDEMPOTENCY_KEY_REUSED', `status ${r.status} ${r.text.slice(0, 160)}`); return `code=${r.json()?.code}`; });
  await step('G6', 'Negatif: personel kimliğiyle POST /calls 403', async () => {
    const r = await staffPost(waiter, '/calls', { type: 'WAITER' }); check(r.status === 403, `status ${r.status}`); return `status=${r.status}`; });
  await step('G7', 'Negatif: misafir CSRF başlığı yok, izinsiz Origin ve çerezsiz çağrı reddedilir', async () => {
    const noCsrf = await call(url('waiter'), `${W}/calls`, { method: 'POST', jar: guestA.jar, headers: { Origin: ORIGIN, 'Idempotency-Key': randomUUID() }, body: { type: 'HELP' } });
    const badOrigin = await guestCall(guestA, 'HELP', { headers: { Origin: 'https://evil.example' } });
    const noCookie = await call(url('waiter'), `${W}/calls`, { method: 'POST', headers: { Origin: ORIGIN, 'X-Guest-CSRF': guestA.csrf, 'Idempotency-Key': randomUUID() }, body: { type: 'HELP' } });
    check(noCsrf.status === 403 && badOrigin.status === 403, `noCsrf=${noCsrf.status} badOrigin=${badOrigin.status}`);
    check([401, 403].includes(noCookie.status), `noCookie=${noCookie.status}`);
    check(sql('e2e_waiter', 'SELECT count(*) FROM service_requests') === '1', 'a rejected call was stored'); return `noCsrf=${noCsrf.status} badOrigin=${badOrigin.status} noCookie=${noCookie.status}`; });
  await step('G8', 'Negatif: gövdede bilinmeyen alan (restaurantId) 400', async () => {
    const r = await guestCall(guestA, 'HELP', { body: { type: 'HELP', restaurantId: randomUUID() } }); check(r.status === 400, `status ${r.status}`); return `status=${r.status}`; });
  await step('G9', 'Negatif: misafir çerezi personel ucunda kimlik değildir (401)', async () => {
    const r = await call(url('waiter'), `${W}/tables`, { jar: guestA.jar, headers: { Origin: ORIGIN } }); check(r.status === 401, `status ${r.status}`); return `status=${r.status}`; });

  // ---- S: staff call lifecycle
  await step('S1', 'Personel: masa göstergesi billRequested ve masa detayında çağrı + version', async () => {
    const t = await tableRow(); check(t?.billRequested === true && t.openCallCount === 0, `row ${JSON.stringify(t)}`);
    const d = (await staffGet(waiter, `/tables/${table.id}`)).json(); const c = d?.openServiceRequests?.find(x => x.id === call1.id);
    check(c && c.status === 'OPEN' && c.version === 0, `detail ${JSON.stringify(d?.openServiceRequests)}`); });
  await step('S2', 'Personel: GET /calls?status=OPEN çağrıyı listeler, bilinmeyen filtre 400', async () => {
    const r = await staffGet(waiter, '/calls?status=OPEN&type=BILL'); check(r.status === 200 && r.json()?.items?.some(x => x.id === call1.id), `list ${r.status}`);
    const bad = await staffGet(waiter, '/calls?status=NOPE'); check(bad.status === 400, `bad filter ${bad.status}`); });
  const claimKey = randomUUID();
  await step('S3', 'claim: eski expectedVersion 409 VERSION_CONFLICT, sonra doğru version 200 CLAIMED', async () => {
    const stale = await staffPost(waiter, `/calls/${call1.id}/claim`, { expectedVersion: 5 }); check(stale.status === 409 && stale.json()?.code === 'VERSION_CONFLICT', `stale ${stale.status} ${stale.text.slice(0, 160)}`);
    const ok = await staffPost(waiter, `/calls/${call1.id}/claim`, { expectedVersion: 0 }, claimKey); check(ok.status === 200 && ok.json()?.status === 'CLAIMED', `claim ${ok.status} ${ok.text.slice(0, 200)}`); });
  await step('S4', 'claim: aynı anahtar aynı gövde 200 (tekrar), aynı anahtar farklı gövde 409, yeni anahtar CALL_ALREADY_CLAIMED', async () => {
    const replay = await staffPost(waiter, `/calls/${call1.id}/claim`, { expectedVersion: 0 }, claimKey); check(replay.status === 200, `replay ${replay.status}`);
    const reused = await staffPost(waiter, `/calls/${call1.id}/claim`, { expectedVersion: 9 }, claimKey); check(reused.status === 409 && reused.json()?.code === 'IDEMPOTENCY_KEY_REUSED', `reused ${reused.status} ${reused.json()?.code}`);
    const again = await staffPost(waiter, `/calls/${call1.id}/claim`, { expectedVersion: 1 }); check(again.status === 409 && again.json()?.code === 'CALL_ALREADY_CLAIMED', `again ${again.status} ${again.json()?.code}`); });
  await step('S5', 'Sahiplenilmiş çağrı çözülene kadar masa göstergesinde sayılır', async () => {
    const t = await tableRow(); check(t?.billRequested === true, `row ${JSON.stringify(t)}`); });
  await step('S6', 'resolve: 200 RESOLVED; yeni anahtarla tekrar ve claim CALL_ALREADY_RESOLVED', async () => {
    const v = (await callOf(call1.id)).version;
    const ok = await staffPost(waiter, `/calls/${call1.id}/resolve`, { expectedVersion: v }); check(ok.status === 200 && ok.json()?.status === 'RESOLVED', `resolve ${ok.status} ${ok.text.slice(0, 200)}`);
    const v2 = (await callOf(call1.id)).version;
    const again = await staffPost(waiter, `/calls/${call1.id}/resolve`, { expectedVersion: v2 }); check(again.status === 409 && again.json()?.code === 'CALL_ALREADY_RESOLVED', `again ${again.status} ${again.json()?.code}`);
    const claim = await staffPost(waiter, `/calls/${call1.id}/claim`, { expectedVersion: v2 }); check(claim.status === 409 && claim.json()?.code === 'CALL_ALREADY_RESOLVED', `claim ${claim.status} ${claim.json()?.code}`); });
  await step('S7', 'Çözülen çağrı masa göstergesinden düşer; misafir aynı türde yeniden çağırabilir (201)', async () => {
    const t = await tableRow(); check(t?.billRequested === false, `row ${JSON.stringify(t)}`);
    const r = await guestCall(guestA, 'BILL'); check(r.status === 201 && !!r.json()?.id && r.json().id !== call1.id, `status ${r.status} ${r.text.slice(0, 200)}`); return `status=${r.status}`; });
  await step('S8', 'Negatif: olmayan çağrı 404 CALL_NOT_FOUND, claim gövdesinde kimlik alanı 400', async () => {
    const nf = await staffPost(waiter, `/calls/${randomUUID()}/claim`, { expectedVersion: 0 }); check(nf.status === 404 && nf.json()?.code === 'CALL_NOT_FOUND', `nf ${nf.status} ${nf.json()?.code}`);
    const bad = await staffPost(waiter, `/calls/${call1.id}/resolve`, { expectedVersion: 0, resolvedByUserId: randomUUID() }); check(bad.status === 400, `bad ${bad.status}`); });

  // ---- R: guest call rate limit (6 new calls per 600 s per guest session), other guests unaffected
  await step('R1', 'Hız sınırı: 6 yeni çağrıdan sonra 7.si 429 CALL_RATE_LIMITED + Retry-After', async () => {
    const guestB = await openGuest();
    for (let i = 1; i <= 6; i++) {
      const c = await guestCall(guestB, 'WAITER'); check(c.status === 201, `call ${i}: ${c.status} ${c.text.slice(0, 160)}`);
      const v = (await callOf(c.json().id)).version;
      const s = await staffPost(waiter, `/calls/${c.json().id}/resolve`, { expectedVersion: v }); check(s.status === 200, `resolve ${i}: ${s.status}`);
    }
    const r = await guestCall(guestB, 'WAITER'); check(r.status === 429 && r.json()?.code === 'CALL_RATE_LIMITED', `7th ${r.status} ${r.text.slice(0, 160)}`);
    check(Number(r.headers['retry-after']) > 0, 'Retry-After missing'); return `status=${r.status} retryAfter=${r.headers['retry-after']}`; });
  await step('R2', 'Hız sınırı: başka misafir etkilenmez (201)', async () => {
    const guestC = await openGuest(); const r = await guestCall(guestC, 'HELP'); check(r.status === 201, `status ${r.status} ${r.text.slice(0, 160)}`); return `status=${r.status}`; });
  await step('R3', 'DB: waiter_rate_limits kovaları SHA-256 özetidir, ham kimlik yok', async () => {
    const total = Number(sql('e2e_waiter', 'SELECT count(*) FROM waiter_rate_limits'));
    const bad = Number(sql('e2e_waiter', "SELECT count(*) FROM waiter_rate_limits WHERE bucket_key !~ '^[0-9a-f]{64}$'"));
    check(total > 0, 'no rate limit rows'); check(bad === 0, `${bad} bucket keys are not 64 hex chars`); return `rows=${total}`; });

  // ---- A6 last: logout revokes the session at Waiter (Auth is asked on every request)
  await step('A6', 'Auth: çıkış sonrası aynı çerez Waiter tarafından 401 ile reddedilir', async () => {
    const second = await loginActor('e2ewaiter@example.com');
    check((await staffGet(second, '/tables')).status === 200, 'second session not accepted');
    const out = await call(authUrl, '/api/v1/auth/logout', { method: 'POST', jar: second.login, headers: { Origin: ORIGIN, 'X-CSRF-TOKEN': second.login.get('restofy_csrf') || '' }, body: {} });
    check([200, 204].includes(out.status), `logout ${out.status}`);
    const r = await staffGet(second, '/tables'); check(r.status === 401, `after logout ${r.status}`); return `logout=${out.status} tables=${r.status}`; });
} catch (e) {
  record('FATAL', 'Doğrulama düzeneği', 'FAIL', String(e.message).slice(0, 300));
} finally {
  writeFileSync(resolve(runtime, 'results.json'), JSON.stringify(results, null, 2));
  await cleanup();
  const failed = results.filter(r => r.status === 'FAIL').length;
  console.log(`\nSUMMARY pass=${results.filter(r => r.status === 'PASS').length} fail=${failed} runtime=${runtime}`);
  process.exit(failed ? 1 : 0);
}
