// auth.js — token server (production-ready)
// node auth.js
// jalan di http://127.0.0.1:3000

'use strict';

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');

// ── config
const PORT = parseInt(process.env.PORT || '8081', 10);
const TOKEN_FILE = path.join(__dirname, 'tokens.json');
const TTL_MS = 10 * 60 * 1000;       // 10 menit
const MAX_TOKENS = 500;              // hard cap
const RL_WIN = 60 * 1000;            // rate window 1 menit
const RL_MAX = 30;                   // max 30 req/menit per IP
const CLEANUP_MS = 60 * 1000;        // purge tiap 1 menit

// ── ansi
const A = {
  r:'\x1b[0m', g:'\x1b[92m', c:'\x1b[96m', y:'\x1b[93m',
  red:'\x1b[91m', dim:'\x1b[2m', m:'\x1b[95m',
};
const c = (k, t) => `${A[k] || ''}${t}${A.r}`;

// ── token store
let tokens = {};
try {
  const raw = fs.readFileSync(TOKEN_FILE, 'utf8');
  const parsed = JSON.parse(raw);
  if (parsed && typeof parsed === 'object') tokens = parsed;
} catch {}

function saveTokens() {
  try {
    const keys = Object.keys(tokens);
    if (keys.length > MAX_TOKENS) {
      const sorted = keys.sort((a, b) => (tokens[a].expires || 0) - (tokens[b].expires || 0));
      const excess = keys.length - MAX_TOKENS;
      for (let i = 0; i < excess; i++) delete tokens[sorted[i]];
    }
    fs.writeFileSync(TOKEN_FILE, JSON.stringify(tokens, null, 2));
  } catch (e) {
    console.error(c('red', `[save] ${e.message}`));
  }
}

function purgeExpired() {
  const now = Date.now();
  let n = 0;
  for (const t of Object.keys(tokens)) {
    if (!tokens[t] || !tokens[t].expires || tokens[t].expires < now) {
      delete tokens[t];
      n++;
    }
  }
  if (n > 0) {
    saveTokens();
    console.log(c('dim', `[purge] ${n} token expired dihapus`));
  }
  return n;
}

// ── rate limiter
const rateMap = new Map();
function rateAllow(ip) {
  const now = Date.now();
  let r = rateMap.get(ip);
  if (!r || now > r.reset) {
    r = { count: 0, reset: now + RL_WIN };
    rateMap.set(ip, r);
  }
  r.count++;
  return r.count <= RL_MAX;
}
// bersihkan rateMap tiap 5 menit
setInterval(() => {
  const now = Date.now();
  for (const [ip, r] of rateMap) if (now > r.reset + 60_000) rateMap.delete(ip);
}, 5 * 60 * 1000);

// ── util
function localIPs() {
  const out = [];
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) {
    for (const n of ifs[name] || []) {
      if (n.family === 'IPv4' && !n.internal) out.push(n.address);
    }
  }
  return out.length ? out : ['127.0.0.1'];
}

function genToken() {
  // 16 digit angka, crypto-secure
  let s = '';
  for (let i = 0; i < 16; i++) s += crypto.randomInt(0, 10);
  return s;
}

function clientIP(req) {
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function nowTime() {
  return new Date().toISOString().substring(11, 19);
}

// ── html
function HTML_HOME(ips) {
  const list = ips.map(ip =>
    `<a class="ip-btn" href="/gen?ip=${encodeURIComponent(ip)}"><span>${ip}</span><i>→</i></a>`
  ).join('');
  return `<!DOCTYPE html>
<html lang="id"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>BAN TOOLS AUTH</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{height:100%}
  body{background:#050505;color:#00ff88;font-family:'Courier New',monospace;
       display:flex;align-items:center;justify-content:center;padding:20px;
       background-image:radial-gradient(circle at 50% 50%,rgba(0,255,136,.06),transparent 70%)}
  .box{border:1px solid #00ff88;padding:32px 24px;border-radius:4px;background:rgba(10,10,10,.96);
       max-width:520px;width:100%;box-shadow:0 0 40px rgba(0,255,136,.25)}
  h1{color:#00ccff;font-size:1.4em;letter-spacing:3px;text-align:center;margin-bottom:6px;
     text-shadow:0 0 12px rgba(0,204,255,.7)}
  .sub{text-align:center;color:#666;font-size:.78em;margin-bottom:22px;letter-spacing:1px}
  .ip-btn{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;margin:8px 0;
          background:#0a1a12;color:#00ff88;border:1px solid #00ff88;border-radius:3px;
          text-decoration:none;font-weight:bold;font-size:.95em;transition:.2s;font-family:inherit}
  .ip-btn:hover{background:#00ff88;color:#050505;box-shadow:0 0 20px rgba(0,255,136,.6)}
  .ip-btn i{font-style:normal;font-size:1.2em}
  .hint{color:#444;font-size:.72em;text-align:center;margin-top:20px;line-height:1.8;letter-spacing:.5px}
  .dot{display:inline-block;width:6px;height:6px;background:#00ff88;border-radius:50%;
       margin-right:6px;animation:p 1.4s infinite}
  @keyframes p{0%,100%{opacity:1}50%{opacity:.2}}
</style></head><body><div class="box">
  <h1>⚡ BAN TOOLS AUTH ⚡</h1>
  <p class="sub">select termux ip to generate token</p>
  ${list}
  <p class="hint"><span class="dot"></span>16-digit token · valid 10 menit · sekali per IP</p>
</div></body></html>`;
}

function HTML_TOKEN(token, ip) {
  const rec = tokens[token] || {};
  const exp = rec.expires ? new Date(rec.expires).toLocaleTimeString('id-ID') : '-';
  return `<!DOCTYPE html>
<html lang="id"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>TOKEN · BAN TOOLS</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{height:100%}
  body{background:#050505;color:#00ff88;font-family:'Courier New',monospace;
       display:flex;align-items:center;justify-content:center;padding:20px}
  .box{border:1px solid #00ff88;padding:32px 24px;border-radius:4px;background:rgba(10,10,10,.96);
       max-width:520px;width:100%;text-align:center;box-shadow:0 0 40px rgba(0,255,136,.25)}
  h1{color:#00ccff;font-size:1.3em;letter-spacing:3px;margin-bottom:18px;
     text-shadow:0 0 12px rgba(0,204,255,.7)}
  .ip{color:#666;font-size:.78em;margin-bottom:10px;letter-spacing:1px}
  .tok{color:#ffcc00;font-size:1.6em;letter-spacing:8px;padding:22px;border:1px dashed #ffcc00;
       border-radius:3px;margin:14px 0;font-weight:bold;word-break:break-all;
       text-shadow:0 0 14px rgba(255,204,0,.6);user-select:all}
  .exp{color:#ff6666;font-size:.82em;margin-top:4px}
  .copy{background:transparent;color:#00ff88;border:1px solid #00ff88;padding:10px 24px;
        border-radius:3px;cursor:pointer;font-family:inherit;font-size:.9em;margin-top:14px;
        transition:.2s;letter-spacing:1px}
  .copy:hover{background:#00ff88;color:#050505;box-shadow:0 0 20px rgba(0,255,136,.6)}
  .foot{color:#444;font-size:.72em;margin-top:18px;letter-spacing:.5px}
</style></head><body><div class="box">
  <h1>✔ TOKEN AKTIF</h1>
  <div class="ip">untuk: ${ip}</div>
  <div class="tok" id="tk">${token}</div>
  <div class="exp">expires: ${exp}</div>
  <button class="copy" onclick="copyToken()">📋 copy</button>
  <p class="foot">jangan tutup tab ini sebelum token dipakai</p>
</div>
<script>
function copyToken(){
  const t = document.getElementById('tk').textContent.trim();
  const btn = document.querySelector('.copy');
  const done = () => { btn.textContent = '✔ copied'; setTimeout(()=>btn.textContent='📋 copy', 1500); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(t).then(done).catch(fallback);
  } else fallback();
  function fallback(){
    const ta = document.createElement('textarea');
    ta.value = t; ta.style.position='fixed'; ta.style.opacity='0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch {}
    document.body.removeChild(ta);
  }
}
</script>
</body></html>`;
}

function jsonBody(obj) {
  return JSON.stringify(obj);
}

// ── server
const server = http.createServer((req, res) => {
  const ip = clientIP(req);
  const ts = nowTime();
  const u = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  // rate limit
  if (!rateAllow(ip)) {
    console.log(c('dim', `[${ts}] `) + c('red', `429 ${ip} ${u.pathname}`));
    res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '60' });
    return res.end(jsonBody({ error: 'rate limit', retry: 60 }));
  }

  console.log(c('dim', `[${ts}] `) + c('c', `${req.method} ${u.pathname}`) + c('dim', ` ${ip}`));

  // health
  if (u.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(jsonBody({ ok: true, uptime: process.uptime(), tokens: Object.keys(tokens).length }));
  }

  // home
  if (u.pathname === '/' || u.pathname === '') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(HTML_HOME(localIPs()));
  }

  // generate
  if (u.pathname === '/gen') {
    const targetIp = u.searchParams.get('ip') || ip;
    let token;
    // hindari duplikat
    let tries = 0;
    do { token = genToken(); tries++; } while (tokens[token] && tries < 10);

    tokens[token] = {
      expires: Date.now() + TTL_MS,
      ip: targetIp,
      created: Date.now(),
      used: false,
    };
    saveTokens();
    console.log(c('g', `  → token ${token} untuk ${targetIp}`));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(HTML_TOKEN(token, targetIp));
  }

  // verify
  if (u.pathname === '/verify') {
    const token = u.searchParams.get('token') || '';
    const rec = tokens[token];
    const ok = !!rec && rec.expires > Date.now();
    if (ok && !rec.used) {
      rec.used = true;
      rec.usedAt = Date.now();
      saveTokens();
    }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(jsonBody({
      valid: ok,
      expires: ok ? rec.expires : null,
      remaining: ok ? Math.floor((rec.expires - Date.now()) / 1000) : 0,
    }));
  }

  // stats
  if (u.pathname === '/stats') {
    const now = Date.now();
    const all = Object.keys(tokens);
    const active = all.filter(t => tokens[t].expires > now);
    const used = all.filter(t => tokens[t].used);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(jsonBody({
      total: all.length,
      active: active.length,
      used: used.length,
      uptime: Math.floor(process.uptime()),
      now,
    }));
  }

  // 404
  res.writeHead(404, { 'Content-Type': 'application/json' });
  return res.end(jsonBody({ error: 'not found', path: u.pathname }));
});

server.on('clientError', (err, socket) => {
  if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
});

server.on('error', (e) => {
  console.error(c('red', `[server] ${e.message}`));
  if (e.code === 'EADDRINUSE') {
    console.error(c('red', `port ${PORT} sudah dipakai. kill dulu: fuser -k ${PORT}/tcp`));
    process.exit(1);
  }
});

// ── start
server.listen(PORT, '127.0.0.1', () => {
  console.log('');
  console.log(c('g', '╔══════════════════════════════════════════════╗'));
  console.log(c('g', '║') + c('c', '     BAN TOOLS AUTH SERVER — RUNNING          ') + c('g', '║'));
  console.log(c('g', '╚══════════════════════════════════════════════╝'));
  console.log('');
  console.log(c('c', `  local     : http://127.0.0.1:${PORT}`));
  for (const ip of localIPs()) console.log(c('c', `  network   : http://${ip}:${PORT}`));
  console.log(c('dim', `  token file: ${TOKEN_FILE}`));
  console.log(c('dim', `  ttl       : ${TTL_MS / 60000} menit · max ${MAX_TOKENS} token`));
  console.log('');
  console.log(c('y', '  buka browser → klik IP → copy token 16 digit'));
  console.log(c('y', '  lalu jalankan: node ddos.js'));
  console.log('');
  purgeExpired();
});

// ── cleanup + graceful shutdown
setInterval(purgeExpired, CLEANUP_MS);

let shuttingDown = false;
function shutdown(sig) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(c('dim', `\n[${sig}] shutdown — saving...`));
  saveTokens();
  server.close(() => {
    console.log(c('dim', 'bye'));
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('uncaughtException', (e) => console.error(c('red', `[uncaught] ${e.message}`)));
process.on('unhandledRejection', (e) => console.error(c('red', `[rejection] ${e && e.message ? e.message : e}`)));
