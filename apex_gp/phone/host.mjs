// The game stays on loopback. Only the phone controls are served on the LAN.
import http from 'node:http';
import https from 'node:https';
import { randomBytes, randomInt, X509Certificate } from 'node:crypto';
import { networkInterfaces, tmpdir } from 'node:os';
import { mkdtempSync, readFileSync, existsSync, rmSync, createReadStream, statSync } from 'node:fs';
import { dirname, join, resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync, spawn } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const preview = process.argv.includes('--preview-web');
const root = resolve(here, preview ? '../../../release/web' : '../node_modules/.cache/phone-game');
if (!existsSync(join(root,'index.html'))) throw Error('Start the game using Play Apex GP with Phone.cmd');
function interfacePriority(name) {
  if (/wi[ -]?fi|wireless|wlan/i.test(name) && !/virtual/i.test(name)) return 0;
  if (/vethernet|virtual|wsl|docker|vpn|tunnel|vmware/i.test(name)) return 2;
  return 1;
}
const addresses = Object.entries(networkInterfaces())
  .sort(([left], [right]) => interfacePriority(left) - interfacePriority(right))
  .flatMap(([, entries]) => (entries ?? []).filter(a => a.family === 'IPv4' && !a.internal).map(a => a.address));
if (!addresses.length) throw Error('Connect this computer and your phone to the same Wi-Fi.');
const token = () => randomBytes(24).toString('hex');
const desktopKey = token(), pin = String(randomInt(100000,1000000));
const clients = new Set();
let session = '', last = 0, sequence = -1;
let lastTaps = {camera:0, pause:0};
const broadcast = obj => { for (const res of clients) res.write('data: '+JSON.stringify(obj)+'\n\n'); };
const temp = mkdtempSync(join(tmpdir(),'apex-controller-'));
process.on('exit', () => rmSync(temp,{recursive:true,force:true}));
let key, cert;
if (process.env.APEX_PHONE_CERT && process.env.APEX_PHONE_KEY) {
  cert = readFileSync(process.env.APEX_PHONE_CERT);
  key = readFileSync(process.env.APEX_PHONE_KEY);
} else {
  const gitSsl = join(process.env.ProgramFiles ?? '', 'Git','usr','bin','openssl.exe');
  const ssl = existsSync(gitSsl) ? gitSsl : 'openssl';
  const gen = spawnSync(ssl,['req','-x509','-newkey','rsa:2048','-nodes','-days','2','-subj','/CN=Apex GP Phone',
    '-addext','subjectAltName='+addresses.map(ip=>'IP:'+ip).join(','),
    '-keyout',join(temp,'key.pem'),'-out',join(temp,'cert.pem')],{encoding:'utf8'});
  if (gen.status === 0) {
    key = readFileSync(join(temp,'key.pem')); cert = readFileSync(join(temp,'cert.pem'));
  } else {
    const py = spawnSync('python',[join(here,'certificate.py'),...addresses],{encoding:'utf8'});
    if (py.status !== 0) throw Error('Local HTTPS needs OpenSSL, Python with cryptography, or APEX_PHONE_CERT and APEX_PHONE_KEY.');
    ({key,cert} = JSON.parse(py.stdout));
  }
}
function reply(res,status,body='') { res.writeHead(status,{'cache-control':'no-store'}); res.end(body); }
function serveFile(url,res) {
  const file = resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
  if (!file.startsWith(root+sep) || !existsSync(file) || !statSync(file).isFile()) return reply(res,404);
  res.writeHead(200,{'content-type':({'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.svg':'image/svg+xml'})[extname(file)] ?? 'application/octet-stream'});
  createReadStream(file).pipe(res);
}
const wrong = new Map();
const mobile = https.createServer({key,cert}, async (req,res) => {
  if (preview) {
    if (req.method !== 'GET') return reply(res,405);
    return serveFile(new URL(req.url,'https://localhost'),res);
  }
  if (req.method === 'GET' && ['/', '/pad.js','/pad.css','/rtc.js'].includes(req.url)) {
    const name = req.url === '/' ? 'pad.html' : req.url.slice(1);
    res.writeHead(200,{'content-type':{'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css'}[extname(name)],'cache-control':'no-store'});
    return res.end(readFileSync(join(here,name)));
  }
  if (req.method !== 'POST' || !['/pair','/input'].includes(req.url)) return reply(res,404);
  if (req.headers.origin !== 'https://'+req.headers.host || req.headers['content-type'] !== 'application/json') return reply(res,403);
  let body = '';
  try {
    for await (const chunk of req) { body += chunk; if (body.length > 512) return reply(res,413); }
    const data = JSON.parse(body);
    const now = Date.now();
    if (req.url === '/pair') {
      const ip = req.socket.remoteAddress;
      const attempts = (wrong.get(ip) ?? []).filter(t => now-t < 60000);
      if (attempts.length >= 8) return reply(res,429);
      if (data.pin !== pin) { wrong.set(ip,[...attempts,now]); return reply(res,403); }
      if (session && now-last < 4000) return reply(res,409);
      session = token(); last = now; sequence = -1;
      lastTaps = {camera:0, pause:0};
      return reply(res,200,session);
    }
    if (!session || req.headers.authorization !== 'Bearer '+session) return reply(res,403);
    if (!Number.isSafeInteger(data.seq) || data.seq <= sequence) return reply(res,409);
    const {steer, throttle, brake} = data;
    if (!Number.isFinite(steer) || Math.abs(steer)>1 || ![throttle,brake].every(v=>Number.isFinite(v) && v>=0 && v<=1)) return reply(res,400);
    const taps = data.taps ?? lastTaps;
    if (!['camera','pause'].every(k=>Number.isSafeInteger(taps[k]) && taps[k]>=lastTaps[k])) return reply(res,400);
    const actions = ['camera','pause'].filter(k=>taps[k]>lastTaps[k]);
    lastTaps = {camera:taps.camera,pause:taps.pause};
    sequence = data.seq; last = now;
    const assistedSteering = data.mode === 'tilt' || data.mode === 'xbox' || data.xbox === true;
    broadcast({steer,throttle,brake,assistedSteering,at:now,actions});
    return reply(res,204);
  } catch { return reply(res,400); }
});

await new Promise(resolve => mobile.listen(Number(process.env.APEX_PHONE_PORT ?? (preview ? 0 : 8443)),'0.0.0.0',resolve));
const links = addresses.map(ip=>'https://'+ip+':'+mobile.address().port);
const game = http.createServer((req,res) => {
  if (req.headers.host !== '127.0.0.1:'+game.address().port) return reply(res,403);
  const url = new URL(req.url,'http://localhost');
  if (url.pathname === '/phone-events') {
    if (url.searchParams.get('key') !== desktopKey) return reply(res,403);
    res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store'});
    res.write('data: '+JSON.stringify({links,pin})+'\n\n');
    clients.add(res); res.on('close',()=>clients.delete(res)); return;
  }
  serveFile(url,res);
});
if (!preview) await new Promise(resolve=>game.listen(0,'127.0.0.1',resolve));
const gameUrl = preview ? links[0] : 'http://127.0.0.1:'+game.address().port+'/#phone='+desktopKey;
if (preview) console.log('Web release preview: '+gameUrl);
else console.log('Phone: '+links.join(' or ')+'   Pairing code: '+pin+'\nGame: '+gameUrl+'\nKeep this window open while playing.');
console.log('Phone HTTPS certificate SHA-256: '+new X509Certificate(cert).fingerprint256);
if (!process.env.APEX_NO_OPEN && process.platform==='win32') spawn('rundll32.exe',['url.dll,FileProtocolHandler',gameUrl],{stdio:'ignore'}).unref();
process.on('SIGINT',()=>process.exit(0));
