import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { placeOrder, RequestError } from './orders.js';

const preview = process.argv.includes('--preview');
const frontend = fileURLToPath(new URL('../frontend', import.meta.url));
const port = Number(process.env.PORT || (preview ? 8080 : 3000));
let pool;
if (!preview) {
  const { createPool } = await import('mysql2/promise');
  for (const name of ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD']) {
    if (!process.env[name]) throw new Error(`Set ${name} before starting the API.`);
  }
  pool = createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    charset: 'utf8mb4',
    connectionLimit: 10,
    queueLimit: 50,
    connectTimeout: 5000,
    supportBigNumbers: true,
    bigNumberStrings: true
  });
}

const mimeTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json'],
  ['.jpg', 'image/jpeg'],
  ['.svg', 'image/svg+xml'],
  ['.ttf', 'font/ttf']
]);

function json(response, status, body, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
  response.end(JSON.stringify(body));
}

function readJson(request) {
  if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, 'Send the order as application/json.');
  }
  return new Promise((resolveBody, rejectBody) => {
    const limit = 16384;
    let size = 0;
    const chunks = [];
    request.on('data', chunk => {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk);
      else rejectBody(new RequestError(413, 'The order request is too large.'));
    });
    request.once('error', rejectBody);
    request.once('end', () => {
      if (size > limit) return;
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        rejectBody(new RequestError(400, 'The order request contains invalid JSON.'));
      }
    });
  });
}

async function servePreview(request, response, pathname) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return json(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET, HEAD' });
  }
  const file = resolve(frontend, `.${pathname === '/' ? '/index.html' : pathname}`);
  const contentType = mimeTypes.get(extname(file));
  if (!file.startsWith(frontend + sep) || !contentType) return json(response, 404, { error: 'Page not found.' });
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return json(response, 404, { error: 'Page not found.' });
  response.writeHead(200, { 'Content-Type': contentType, 'Content-Length': info.size });
  if (request.method === 'HEAD') return response.end();
  const stream = createReadStream(file);
  stream.on('error', () => response.destroy());
  response.on('close', () => stream.destroy());
  stream.pipe(response);
}

const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname === '/api/health' && request.method === 'GET') {
      return json(response, 200, { status: 'ok' });
    }
    if (pathname === '/api/ready' && request.method === 'GET') {
      if (!pool) return json(response, 503, { status: 'preview' });
      await pool.query('SELECT 1 FROM products LIMIT 1');
      return json(response, 200, { status: 'ready' });
    }
    if (pathname === '/api/products' && request.method === 'GET') {
      if (!pool) return json(response, 503, { error: 'The catalog is in preview mode.' });
      const [products] = await pool.query(
        `SELECT id, name, category, price_cents AS priceCents, stock, image, alt, detail, badge, description
         FROM products WHERE active = TRUE ORDER BY id`
      );
      return json(response, 200, products);
    }
    if (pathname === '/api/orders' && request.method === 'POST') {
      if (!pool) return json(response, 503, { error: 'Checkout is unavailable in preview mode.' });
      const order = await placeOrder(pool, await readJson(request));
      return json(response, order.repeated ? 200 : 201, { orderId: order.orderId, totalCents: order.totalCents });
    }
    if (preview && !pathname.startsWith('/api/')) return await servePreview(request, response, pathname);
    json(response, 404, { error: 'Route not found.' });
  } catch (error) {
    if (error instanceof RequestError) return json(response, error.status, { error: error.message });
    console.error('API request failed:', error.code || error.name);
    json(response, 503, { error: 'The store service is temporarily unavailable. Please try again.' });
  }
});

server.requestTimeout = 20000;
server.listen(port, preview ? '127.0.0.1' : '0.0.0.0', () => {
  console.log(`Stillroom ${preview ? 'preview' : 'API'} listening on port ${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(async () => {
      await pool?.end();
      process.exit(0);
    });
  });
}
