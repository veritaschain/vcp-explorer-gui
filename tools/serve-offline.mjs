#!/usr/bin/env node
// Serve the prebuilt static GUI from loopback only, with no verification API
// or HTTP(S) connection permission. Object URLs remain local to the browser.
// Node standard library, no npm install.
import { createServer } from 'node:http';
import { stat, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const base = path.resolve(root);
const port = Number(process.argv[2] ?? '4173');
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Port must be 1024..65535');
await stat(path.join(base, 'index.html'));
const csp = "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src blob:; form-action 'none'";
const mime = {'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'};
const server = createServer(async (req,res) => {
  res.setHeader('Content-Security-Policy',csp);
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Cache-Control','no-store');
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    if (pathname.startsWith('/api/') || pathname === '/api') { res.writeHead(404); res.end(); return; }
    const resolved = path.resolve(base,'.'+pathname);
    if(resolved !== base && !resolved.startsWith(base+path.sep)){res.writeHead(403);res.end();return;}
    let file = resolved;
    if(!(await stat(file).catch(()=>null))?.isFile()){
      if(path.extname(pathname)){res.writeHead(404);res.end();return;}
      file = path.join(base,'index.html');
    }
    const bytes = await readFile(file);
    res.setHeader('Content-Type',mime[path.extname(file)] || 'application/octet-stream');
    res.writeHead(200);
    res.end(req.method==='HEAD'?undefined:bytes);
  } catch {res.writeHead(400);res.end();}
});
server.listen(port,'127.0.0.1',()=>console.log('VCP Explorer offline package: http://127.0.0.1:'+port+'/'));
