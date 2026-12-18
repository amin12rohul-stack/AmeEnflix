// AmeEnFlix server — Node.js, no dependencies, JSON file database.
// Only the owner's own or permitted videos should be published here.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'data.json');
const OWNER_EMAIL = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || '';
const TOKEN_SECRET = process.env.TOKEN_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.TOKEN_SECRET) console.warn('WARNING: TOKEN_SECRET not set — logins reset on restart. Set it in hosting env vars.');
if (!OWNER_EMAIL || !OWNER_PASSWORD) console.warn('WARNING: OWNER_EMAIL / OWNER_PASSWORD not set — owner login disabled until set.');

let db = { items: [], admins: [], users: [], views: {}, viewedBy: {}, comments: {}, premium: { methods: [], price: 10, note: '' } };
try { if (fs.existsSync(DB_FILE)) db = Object.assign(db, JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))); } catch (e) { console.error('DB load failed', e); }
if (!Array.isArray(db.users)) db.users = [];
if (!Array.isArray(db.admins)) db.admins = [];
if (!Array.isArray(db.items)) db.items = [];
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(db)); fs.renameSync(DB_FILE + '.tmp', DB_FILE); }
    catch (e) { console.error('DB save failed', e); }
  }, 100);
}

function hashPass(pass, salt) { return crypto.scryptSync(pass, salt, 64).toString('hex'); }
function makeHash(pass) { const salt = crypto.randomBytes(16).toString('hex'); return { salt, hash: hashPass(pass, salt) }; }
function checkPass(pass, salt, hash) {
  try { return crypto.timingSafeEqual(Buffer.from(hashPass(pass, salt), 'hex'), Buffer.from(hash, 'hex')); }
  catch (e) { return false; }
}
function sign(payload) {
  const body = Buffer.from(JSON.stringify(Object.assign({}, payload, { exp: Date.now() + 30 * 24 * 3600 * 1000 }))).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  return body + '.' + sig;
}
function verify(token) {
  if (!token || token.indexOf('.') < 0) return null;
  const [body, sig] = token.split('.');
  const expect = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  if (sig.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.exp > Date.now() ? p : null; }
  catch (e) { return null; }
}
function auth(req) {
  const h = req.headers.authorization || '';
  return verify(h.startsWith('Bearer ') ? h.slice(7) : '');
}

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization'
  });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 5 * 1024 * 1024) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}
function publicItem(it) {
  const copy = Object.assign({}, it);
  copy.views = db.views[it.id] || 0;
  copy.commentCount = (db.comments[it.id] || []).length;
  return copy;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname.replace(/\/+$/, '') || '/';
  if (req.method === 'OPTIONS') return send(res, 200, { ok: true });
  const me = auth(req);
  const isOwner = me && me.role === 'owner';
  const canWrite = me && (me.role === 'owner' || me.role === 'admin');

  try {
    // App update notice (v7.4): owner sets these env vars on the host
    // (Render > Environment) when a new APK is ready. Defaults match v7.4,
    // so no notice shows until APP_LATEST_CODE is raised above 56.
    if (p === '/api/appversion' && req.method === 'GET')
      return send(res, 200, { ok: true,
        latestVersion: process.env.APP_LATEST_VERSION || '7.4',
        latestCode: Number(process.env.APP_LATEST_CODE) || 56,
        apkUrl: process.env.APP_APK_URL || '',
        note: process.env.APP_UPDATE_NOTE || '' });

    if (p === '/' || p === '/health') return send(res, 200, { ok: true, app: 'AmeEnFlix server', items: db.items.length });


    // Viewer accounts (email signup/login + numeric ID). Viewer role has NO owner/admin rights.
    function publicUser(u) { return { id: u.id, name: u.name, email: u.email }; }
    function newUserId() {
      for (let i = 0; i < 100; i++) {
        const id = 10000000 + crypto.randomInt(90000000);
        if (!db.users.some((u) => u.id === id)) return id;
      }
      return Date.now() % 90000000 + 10000000;
    }
    if (p === '/api/auth/signup' && req.method === 'POST') {
      const b = await readBody(req);
      const name = String(b.name || '').trim().slice(0, 60);
      const email = String(b.email || '').trim().toLowerCase();
      const pass = String(b.password || '');
      if (!name) return send(res, 400, { ok: false, error: 'Name required' });
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(res, 400, { ok: false, error: 'Correct email required' });
      if (pass.length < 6) return send(res, 400, { ok: false, error: 'Password must be at least 6 characters' });
      if (email === OWNER_EMAIL || db.admins.some((a) => a.email === email) || db.users.some((u) => u.email === email))
        return send(res, 409, { ok: false, error: 'This email is already registered. Please log in.' });
      const h = makeHash(pass);
      const u = { id: newUserId(), name, email, salt: h.salt, passHash: h.hash, createdAt: Date.now() };
      db.users.push(u); save();
      return send(res, 200, { ok: true, token: sign({ role: 'viewer', email, name, uid: u.id }), role: 'viewer', user: publicUser(u) });
    }
    if (p === '/api/auth/me' && req.method === 'GET') {
      if (!me) return send(res, 401, { ok: false, error: 'Login required' });
      if (me.role === 'viewer') {
        const u = db.users.find((x) => x.email === me.email);
        if (!u) return send(res, 401, { ok: false, error: 'Account not found' });
        return send(res, 200, { ok: true, role: 'viewer', user: publicUser(u) });
      }
      return send(res, 200, { ok: true, role: me.role, user: { name: me.name || '', email: me.email || '' } });
    }

    if (p === '/api/auth/login' && req.method === 'POST') {
      const b = await readBody(req);
      const email = String(b.email || '').trim().toLowerCase();
      const pass = String(b.password || '');
      if (OWNER_EMAIL && email === OWNER_EMAIL && OWNER_PASSWORD && pass === OWNER_PASSWORD)
        return send(res, 200, { ok: true, token: sign({ role: 'owner', email, name: 'Owner' }), role: 'owner', name: 'Owner', email });
      const adm = db.admins.find((a) => a.email === email && a.enabled !== false);
      if (adm && checkPass(pass, adm.salt, adm.hash))
        return send(res, 200, { ok: true, token: sign({ role: 'admin', email, name: adm.name }), role: 'admin', name: adm.name, email });
      const usr = db.users.find((u) => u.email === email);
      if (usr && checkPass(pass, usr.salt, usr.passHash))
        return send(res, 200, { ok: true, token: sign({ role: 'viewer', email, name: usr.name, uid: usr.id }), role: 'viewer', user: { id: usr.id, name: usr.name, email: usr.email } });
      return send(res, 401, { ok: false, error: 'Wrong email or password' });
    }

    if (p === '/api/catalog' && req.method === 'GET')
      return send(res, 200, { ok: true, items: db.items.map(publicItem), premium: db.premium });
    if (p === '/api/live' && req.method === 'GET')
      return send(res, 200, { ok: true, items: db.items.filter((i) => i.cat === 'Live').map(publicItem) });
    if (p === '/api/premium' && req.method === 'GET') return send(res, 200, { ok: true, premium: db.premium });
    if (p === '/api/premium' && req.method === 'PUT') {
      if (!isOwner) return send(res, 403, { ok: false, error: 'Owner only' });
      const b = await readBody(req);
      db.premium = { methods: Array.isArray(b.methods) ? b.methods : [], price: Number(b.price) || 10, note: String(b.note || '') };
      save(); return send(res, 200, { ok: true, premium: db.premium });
    }

    // Catalog CRUD (item = whole video/series/live event incl. episodes)
    if (p === '/api/items' && req.method === 'POST') {
      if (!canWrite) return send(res, 403, { ok: false, error: 'Login required' });
      const b = await readBody(req);
      if (!b.id || !b.title) return send(res, 400, { ok: false, error: 'id and title required' });
      const idx = db.items.findIndex((i) => i.id === b.id);
      b.updatedAt = Date.now(); b.updatedBy = me.email;
      if (idx >= 0) db.items[idx] = b; else db.items.unshift(b);
      save(); return send(res, 200, { ok: true, item: publicItem(b) });
    }
    const itemMatch = p.match(/^\/api\/items\/([^/]+)$/);
    if (itemMatch && req.method === 'PUT') {
      if (!canWrite) return send(res, 403, { ok: false, error: 'Login required' });
      const b = await readBody(req); b.id = decodeURIComponent(itemMatch[1]);
      if (!b.title) return send(res, 400, { ok: false, error: 'title required' });
      const idx = db.items.findIndex((i) => i.id === b.id);
      b.updatedAt = Date.now(); b.updatedBy = me.email;
      if (idx >= 0) db.items[idx] = b; else db.items.unshift(b);
      save(); return send(res, 200, { ok: true, item: publicItem(b) });
    }
    if (itemMatch && req.method === 'DELETE') {
      if (!canWrite) return send(res, 403, { ok: false, error: 'Login required' });
      const id = decodeURIComponent(itemMatch[1]);
      db.items = db.items.filter((i) => i.id !== id);
      save(); return send(res, 200, { ok: true });
    }
    const viewMatch = p.match(/^\/api\/items\/([^/]+)\/view$/);
    if (viewMatch && req.method === 'POST') {
      const id = decodeURIComponent(viewMatch[1]);
      const b = await readBody(req);
      const device = String(b.deviceId || '').slice(0, 80);
      if (!device) return send(res, 400, { ok: false, error: 'deviceId required' });
      db.viewedBy[id] = db.viewedBy[id] || [];
      if (!db.viewedBy[id].includes(device)) { db.viewedBy[id].push(device); db.views[id] = (db.views[id] || 0) + 1; save(); }
      return send(res, 200, { ok: true, views: db.views[id] || 0 });
    }
    const comMatch = p.match(/^\/api\/items\/([^/]+)\/comments$/);
    if (comMatch && req.method === 'GET') {
      const id = decodeURIComponent(comMatch[1]);
      return send(res, 200, { ok: true, comments: db.comments[id] || [] });
    }
    if (comMatch && req.method === 'POST') {
      const id = decodeURIComponent(comMatch[1]);
      const b = await readBody(req);
      const text = String(b.text || '').trim().slice(0, 1000);
      if (!text) return send(res, 400, { ok: false, error: 'text required' });
      const c = { id: crypto.randomBytes(8).toString('hex'), name: String(b.name || 'Guest').slice(0, 60),
        text, time: Date.now(), likes: 0, replies: [] };
      db.comments[id] = db.comments[id] || []; db.comments[id].push(c); save();
      return send(res, 200, { ok: true, comment: c, comments: db.comments[id] });
    }
    if (comMatch && req.method === 'PUT') {
      const id = decodeURIComponent(comMatch[1]);
      const b = await readBody(req);
      if (!Array.isArray(b.comments)) return send(res, 400, { ok: false, error: 'comments array required' });
      db.comments[id] = b.comments.slice(0, 2000); save();
      return send(res, 200, { ok: true, comments: db.comments[id] });
    }
    const comDel = p.match(/^\/api\/items\/([^/]+)\/comments\/([^/]+)$/);
    if (comDel && req.method === 'DELETE') {
      if (!canWrite) return send(res, 403, { ok: false, error: 'Login required' });
      const id = decodeURIComponent(comDel[1]), cid = decodeURIComponent(comDel[2]);
      db.comments[id] = (db.comments[id] || []).filter((c) => c.id !== cid); save();
      return send(res, 200, { ok: true, comments: db.comments[id] });
    }

    // Admin accounts (owner manages)
    if (p === '/api/admins' && req.method === 'GET') {
      if (!isOwner) return send(res, 403, { ok: false, error: 'Owner only' });
      return send(res, 200, { ok: true, admins: db.admins.map((a) => ({ name: a.name, email: a.email, enabled: a.enabled !== false })) });
    }
    if (p === '/api/admins' && req.method === 'POST') {
      if (!isOwner) return send(res, 403, { ok: false, error: 'Owner only' });
      const b = await readBody(req);
      const email = String(b.email || '').trim().toLowerCase();
      if (!email.includes('@') || String(b.password || '').length < 6)
        return send(res, 400, { ok: false, error: 'Correct email and password (6+) required' });
      if (email === OWNER_EMAIL) return send(res, 400, { ok: false, error: 'Owner email cannot be admin' });
      const h = makeHash(String(b.password));
      const rec = { name: String(b.name || 'Admin').slice(0, 60), email, salt: h.salt, hash: h.hash, enabled: b.enabled !== false };
      const idx = db.admins.findIndex((a) => a.email === email);
      if (idx >= 0) db.admins[idx] = rec; else db.admins.push(rec);
      save(); return send(res, 200, { ok: true });
    }
    const admMatch = p.match(/^\/api\/admins\/(.+)$/);
    if (admMatch && req.method === 'PATCH') {
      if (!isOwner) return send(res, 403, { ok: false, error: 'Owner only' });
      const email = decodeURIComponent(admMatch[1]).toLowerCase();
      const b = await readBody(req);
      const adm = db.admins.find((a) => a.email === email);
      if (!adm) return send(res, 404, { ok: false, error: 'Admin not found' });
      if (typeof b.enabled === 'boolean') adm.enabled = b.enabled;
      if (b.password && String(b.password).length >= 6) { const h = makeHash(String(b.password)); adm.salt = h.salt; adm.hash = h.hash; }
      save(); return send(res, 200, { ok: true });
    }
    if (admMatch && req.method === 'DELETE') {
      if (!isOwner) return send(res, 403, { ok: false, error: 'Owner only' });
      const email = decodeURIComponent(admMatch[1]).toLowerCase();
      db.admins = db.admins.filter((a) => a.email !== email); save();
      return send(res, 200, { ok: true });
    }

    return send(res, 404, { ok: false, error: 'Not found' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { ok: false, error: 'Server error' });
  }
});
server.listen(PORT, () => console.log('AmeEnFlix server listening on port ' + PORT));
