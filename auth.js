// auth.js — token server hardened
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = process.env.PORT || 8081;
const TOKEN_FILE = path.join(__dirname, 'tokens.json');
const TTL_MS = 10 * 60 * 1000;
const MAX_TOKENS = 500;
const RL_WIN = 60 * 1000;
const RL_MAX = 30;

const A = { r:'\x1b[0m', g:'\x1b[92m', c:'\x1b[96m', y:'\x1b[93m', red:'\x1b[91m', dim:'\x1b[2m' };
const c = (k, t) => `${A[k]}${t}${A.r}`;

let tokens = {};
try { tokens = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8')); } catch {}

const rateMap = new Map();
function rateCheck(ip) {
  const now = Date.now();
  const r = rateMap.get(ip) || { n: 0, res: now + RL_WIN };
  if (now > r.res) { r.n = 0; r.res = now + RL_WIN; }
  r.n++;
  rateMap.set(ip, r);
  return r.n <= RL_MAX;
}

function save() {
  try {
    const keys = Object.keys(tokens);
    if (keys.length > MAX_TOKENS) {
      const sorted = keys.sort((a,b) => tokens[a].expires - tokens[b].expires);
      for (let i = 0; i < keys.length - MAX_TOKENS; i++) delete tokens[sorted[i]];
    }
    fs.writeFileSync(TOKEN_FILE, JSON.stringify(tokens, null, 2));
  } catch {}
}
function purge() {
  const now = Date.now();
  let n = 0;
  for (const t of Object.keys(tokens)) if (tokens[t].expires < now) { delete tokens[t]; n++; }
  if (n) save();
}
setInterval(purge, 60000);

function localIPs() {
  const out = [];
  for (const name of Object.keys(os.networkInterfaces()))
    for (const n of os.networkInterfaces()[name])
      if (n.family === 'IPv4' && !n.internal) out.push(n.address);
  return out.length ? out : ['127.0.0.1'];
}

function genToken() {
  let s = '';
  for (let i = 0; i < 16; i++) s += crypto.randomInt(0, 10);
  return s;
}

const HTML_HOME = (ips) => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>AUTH</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  *{box-sizing:border-box}
  body{background:#050505;color:#00ff88;font-family:'Courier New',monospace;
       display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px}
  .box{border:1px solid #00ff88;padding:32px 24px;border-radius:4px;background:#0a0a0a;
       max-width:520px;width:100%;box-shadow:0 0 40px rgba(0,255,136,.25)}
  h1{color:#00ccff;font-size:1.4em;letter-spacing:3px;text-align:center;margin:0 0 6px;text-shadow:0 0 12px rgba(0,204,255,.6)}
  .sub{text-align:center;color:#555;font-size:.8em;margin-bottom:22px}
  .ip-btn{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;margin:8px 0;
          background:#0a1a12;color:#00ff88;border:1px solid #00ff88;border-radius:3px;
          text-decoration:none;font-weight:bold;font-size:.95em;transition:.2s;font-family:inherit}
  .ip-btn:hover{background:#00ff88;color:#050505;box-shadow:0 0 20px rgba(0,255,136,.6)}
  .ip-btn::after{content:'→';font-size:1.2em}
  .hint{color:#444;font-size:.75em;text-align:center;margin-top:20px}
</style></head><body><div class="box">
  <h1>⚡ BAN TOOLS AUTH ⚡</h1>
  <p class="sub">select termux ip to generate token</p>
  ${ips.map(ip => `<a class="ip-btn" href="/gen?ip=${encodeURIComponent(ip)}"><span>${ip}</span></a>`).join('')}
  <p class="hint">16-digit token • valid 10 min</p>
</div></body></html>`;

const HTML_TOKEN = (token, ip) => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>TOKEN</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{background:#050505;color:#00ff88;font-family:'Courier New',monospace;
       display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px}
  .box{border:1px solid #00ff88;padding:32px 24px;border-radius:4px;background:#0a0a0a;
       max-width:520px;width:100%;text-align:center;box-shadow:0 0 40px rgba(0,255,136,.25)}
  h1{color:#00ccff;font-size:1.3em;letter-spacing:3px;margin:0 0 18px}
  .ip{color:#555;font-size:.8em;margin-bottom:10px}
  .tok{color:#ffcc00;font-size:1.5em;letter-spacing:6px;padding:20px;border:1px dashed #ffcc00;
       border-radius:3px;margin:14px 0;font-weight:bold;text-shadow:0 0 12px rgba(255,204,0,.5)}
  .exp{color:#ff6666;font-size:.85em}
  .copy{background:transparent;color:#00ff88;border:1px solid #00ff88;padding:10px 24px;
        border-radius:3px;cursor:pointer;font-family:inherit;font-size:.9em;margin-top:14px}
  .copy:hover{background:#00ff88;color:#050505}
</style></head><body><div class="box">
  <h1>✔ TOKEN AKTIF</h1>
  <div class="ip">for: ${ip}</div>
  <div class="tok" id="tk">${token}</div>
  <div class="exp">expires: ${new Date(tokens[token].expires).toLocaleTimeString()}</div>
  <button class="copy" onclick="navigator.clipboard.writeText('${token}');this.textContent='✔ copied';setTimeout(()=>this.textContent='📋 copy',1500)">📋 copy</button>
</div></body></html>`;

const server = http.createServer((req, res) => {
  const ip = req.socket.remoteAddress || 'unknown';
  const ts = new Date().toISOString().substring(11, 19);
  if (!rateCheck(ip)) { res.writeHead(429); return res.end('too many requests'); }

  const u = new URL(req.url, `http://localhost:${PORT}`);
  console.log(c('dim', `[${ts}] `) + c('c', `${req.method} ${u.pathname}`));

  if (u.pathname === '/' || u.pathname === '') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end(HTML_HOME(localIPs()));
  }
  if (u.pathname === '/gen') {
    const targetIp = u.searchParams.get('ip') || ip;
    const token = genToken();
    tokens[token] = { expires: Date.now() + TTL_MS, ip: targetIp };
    save();
    console.log(c('g', `  → token: ${token}`));
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end(HTML_TOKEN(token, targetIp));
  }
  if (u.pathname === '/verify') {
    const token = u.searchParams.get('token') || '';
    const rec = tokens[token];
    const ok = rec && rec.expires > Date.now();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ valid: !!ok }));
  }
  if (u.pathname === '/stats') {
    const live = Object.keys(tokens).filter(t => tokens[t].expires > Date.now()).length;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ active: live, total: Object.keys(tokens).length, uptime: process.uptime() }));
  }
  res.writeHead(404); res.end('not found');
});

server.on('error', e => {
  console.error(c('red', `[server] ${e.message}`));
  if (e.code === 'EADDRINUSE') process.exit(1);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(c('g', '╔════════════════════════════════════════╗'));
  console.log(c('g', '║') + c('c', '   AUTH SERVER RUNNING                  ') + c('g', '║'));
  console.log(c('g', '╚════════════════════════════════════════╝'));
  console.log(c('c', `  local:   http://localhost:${PORT}`));
  for (const ip of localIPs()) console.log(c('c', `  network: http://${ip}:${PORT}`));
  console.log(c('y', '  buka di browser → klik IP → copy token'));
});

process.on('SIGINT', () => { save(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000); });
process.on('SIGTERM', () => { save(); process.exit(0); });
