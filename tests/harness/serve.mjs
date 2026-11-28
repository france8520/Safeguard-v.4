// Dev-only static server for the test harness. No dependencies.
// Serves the repo root; extension HTML pages opened with ?harness get the
// chrome.* shim injected so the real popup/options code runs in a normal tab.
//   node tests/harness/serve.mjs   ->  http://localhost:8765/tests/harness/ui.html
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '../../..');
const PORT = Number(process.env.PORT) || 8765;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
};

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const path = normalize(join(ROOT, decodeURIComponent(url.pathname)));
  if (!path.startsWith(ROOT)) return res.writeHead(403).end();
  try {
    let body = await readFile(path);
    if (extname(path) === '.html' && url.searchParams.has('harness')) {
      body = body.toString('utf8').replace('<head>', '<head><script src="/tests/harness/chrome-shim.js"></script>');
    }
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(PORT, () => console.log(`Safeguard harness on http://localhost:${PORT}/tests/harness/ui.html`));
