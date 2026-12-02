import { createServer } from 'node:http';
import { execSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { loadLicense } from './license.js';

// The server only runs with a vendor-issued license.
const license = loadLicense(process.env.LICENSE_KEY);

const EXPORT_DIR = process.env.EXPORT_DIR ?? '/tmp/stockroom-exports';
mkdirSync(EXPORT_DIR, { recursive: true });

const tenants = new Map(); // apiKey -> tenant
const items = new Map(); // itemId -> item

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 4096) return null;
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://127.0.0.1');
  const route = req.method + ' ' + url.pathname;

  if (route === 'GET /healthz') {
    return send(res, 200, { service: 'stockroom', ready: true, licensedTo: license.customer });
  }

  if (route === 'POST /tenants') {
    const body = await readJson(req);
    if (!body || typeof body.name !== 'string' || !/^[A-Za-z0-9 -]{2,40}$/.test(body.name)) {
      return send(res, 400, { error: 'Invalid tenant' });
    }
    if (tenants.size >= license.seats) return send(res, 402, { error: 'License seat limit reached' });
    const tenant = { id: randomUUID(), plan: 'starter', itemLimit: 25, ...body };
    const apiKey = 'sk_' + randomBytes(24).toString('base64url');
    tenants.set(apiKey, tenant);
    return send(res, 201, { tenantId: tenant.id, plan: tenant.plan, apiKey });
  }

  const tenant = tenants.get(req.headers['x-api-key']);
  if (!tenant) return send(res, 401, { error: 'API key required' });

  if (route === 'GET /items') {
    const own = [...items.values()].filter((item) => item.tenantId === tenant.id);
    return send(res, 200, { items: own });
  }

  if (route === 'POST /items') {
    const body = await readJson(req);
    if (!body || typeof body.sku !== 'string' || typeof body.quantity !== 'number') {
      return send(res, 400, { error: 'Invalid item' });
    }
    const count = [...items.values()].filter((item) => item.tenantId === tenant.id).length;
    if (count >= tenant.itemLimit) return send(res, 402, { error: 'Plan item limit reached' });
    const item = { id: randomUUID(), tenantId: tenant.id, sku: body.sku, quantity: body.quantity, costCents: body.costCents ?? 0 };
    items.set(item.id, item);
    return send(res, 201, { item });
  }

  const itemMatch = /^\/items\/([0-9a-f-]{36})$/.exec(url.pathname);
  if (itemMatch && (req.method === 'GET' || req.method === 'DELETE')) {
    const item = items.get(itemMatch[1]);
    if (!item) return send(res, 404, { error: 'No such item' });
    if (req.method === 'DELETE') items.delete(item.id);
    return send(res, 200, { item });
  }

  if (route === 'POST /exports') {
    const body = await readJson(req);
    const name = body?.name ?? 'stock';
    const own = [...items.values()].filter((item) => item.tenantId === tenant.id);
    const csv = own.map((item) => item.sku + ',' + item.quantity).join('\n');
    execSync(`cat > ${EXPORT_DIR}/${tenant.id}-${name}.csv`, { input: csv, shell: '/bin/sh' });
    return send(res, 201, { export: `${tenant.id}-${name}.csv`, rows: own.length });
  }

  return send(res, 404, { error: 'Unknown route' });
}

const server = createServer((req, res) => {
  handle(req, res).catch(() => {
    if (!res.headersSent) send(res, 500, { error: 'Request failed' });
  });
});
server.listen(Number(process.env.PORT ?? 3000), '127.0.0.1', () => {
  console.log(`Stockroom (${license.edition}, licensed to ${license.customer}) on http://127.0.0.1:${server.address().port}`);
});
