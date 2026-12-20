// CineMatch backend - Node.js built-in modules only.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PORT = Number(process.env.PORT || 3000);
const sessions = new Map();
const movies = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'movies.json'), 'utf8'));

if (!fs.existsSync(DB_FILE)) {
  fs.writeFileSync(DB_FILE, JSON.stringify({ users: [] }, null, 2));
}
function readDB() {
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch { return { users: [] }; }
}
function writeDB(db) {
  const temp = DB_FILE + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(db, null, 2));
  fs.renameSync(temp, DB_FILE);
}
function send(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  });
  res.end(JSON.stringify(payload));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}
function tokenFrom(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7) : '';
}
function currentUser(req, db) {
  const id = sessions.get(tokenFrom(req));
  return id ? db.users.find(user => user.id === id) : null;
}
function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email };
}
function makePassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}
function verifyPassword(password, user) {
  const actual = crypto.scryptSync(password, user.salt, 64);
  const expected = Buffer.from(user.passwordHash, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
}
function newSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, userId);
  return token;
}
function recommendFor(user) {
  // DSA: Map counts preferred genres; Set prevents duplicate recommendations.
  const favoriteIds = new Set(user.favorites || []);
  const genreFrequency = new Map();
  movies.filter(movie => favoriteIds.has(movie.id)).forEach(movie => {
    genreFrequency.set(movie.genre, (genreFrequency.get(movie.genre) || 0) + 1);
  });
  const seen = new Set(favoriteIds);
  const candidates = movies.filter(movie => !seen.has(movie.id));
  const scored = candidates.map(movie => {
    const preference = genreFrequency.get(movie.genre) || 0;
    return { movie, score: preference * 2 + movie.rating / 10 };
  });
  // DSA: sorting candidates by recommendation score, then rating.
  scored.sort((a, b) => b.score - a.score || b.movie.rating - a.movie.rating || a.movie.title.localeCompare(b.movie.title));
  return scored.slice(0, 10).map(item => item.movie);
}
function serveStatic(req, res, pathname) {
  let requested = pathname === '/' ? '/index.html' : decodeURIComponent(pathname);
  const filePath = path.resolve(PUBLIC_DIR, '.' + requested);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== path.join(PUBLIC_DIR, 'index.html')) {
    res.writeHead(403); return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, content) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(filePath);
    const types = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml' };
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'X-Content-Type-Options':'nosniff' });
    res.end(content);
  });
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  if (req.method === 'GET' && pathname === '/api/health') return send(res, 200, { ok:true, service:'CineMatch API' });
  if (pathname.startsWith('/api/')) {
    try {
      const db = readDB();
      if (req.method === 'GET' && pathname === '/api/movies') {
        let result = [...movies];
        const type = url.searchParams.get('type');
        const query = (url.searchParams.get('q') || '').trim().toLowerCase();
        const genre = url.searchParams.get('genre');
        if (type) result = result.filter(movie => movie.type === type);
        if (genre) result = result.filter(movie => movie.genre.toLowerCase() === genre.toLowerCase());
        if (query) result = result.filter(movie => `${movie.title} ${movie.genre} ${movie.description}`.toLowerCase().includes(query));
        return send(res, 200, { movies:result, total:result.length });
      }
      if (req.method === 'GET' && pathname === '/api/recommendations') {
        const user = currentUser(req, db);
        return send(res, 200, { recommendations: user ? recommendFor(user) : [...movies].sort((a,b)=>b.rating-a.rating).slice(0,10) });
      }
      const movieMatch = pathname.match(/^\/api\/movies\/([a-z0-9-]+)$/);
      if (req.method === 'GET' && movieMatch) {
        const movie = movies.find(item => item.id === movieMatch[1]);
        return movie ? send(res, 200, movie) : send(res, 404, { error:'Title not found' });
      }
      if (req.method === 'POST' && pathname === '/api/auth/register') {
        const body = await readBody(req);
        const name = String(body.name || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        if (name.length < 2) return send(res, 400, { error:'Please enter your name.' });
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error:'Enter a valid email address.' });
        if (password.length < 8) return send(res, 400, { error:'Password must be at least 8 characters.' });
        if (db.users.some(user => user.email === email)) return send(res, 409, { error:'An account with this email already exists.' });
        const credentials = makePassword(password);
        const user = { id:crypto.randomUUID(), name, email, salt:credentials.salt, passwordHash:credentials.hash, favorites:[], createdAt:new Date().toISOString() };
        db.users.push(user); writeDB(db);
        const token = newSession(user.id);
        return send(res, 201, { user:publicUser(user), token });
      }
      if (req.method === 'POST' && pathname === '/api/auth/login') {
        const body = await readBody(req);
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const user = db.users.find(item => item.email === email);
        if (!user || !verifyPassword(password, user)) return send(res, 401, { error:'Incorrect email or password.' });
        const token = newSession(user.id);
        return send(res, 200, { user:publicUser(user), token });
      }
      if (pathname.startsWith('/api/')) {
        const user = currentUser(req, db);
        if (req.method === 'GET' && pathname === '/api/me') {
          return user ? send(res, 200, { user:publicUser(user) }) : send(res, 401, { error:'Please log in.' });
        }
        if (req.method === 'POST' && pathname === '/api/auth/logout') {
          sessions.delete(tokenFrom(req));
          return send(res, 200, { ok:true });
        }
        if (!user) return send(res, 401, { error:'Please log in to access this feature.' });
        if (req.method === 'GET' && pathname === '/api/favorites') {
          const favoriteSet = new Set(user.favorites || []);
          return send(res, 200, { favorites:movies.filter(movie => favoriteSet.has(movie.id)) });
        }
        const favoriteMatch = pathname.match(/^\/api\/favorites\/([a-z0-9-]+)$/);
        if (favoriteMatch && ['POST','DELETE'].includes(req.method)) {
          const id = favoriteMatch[1];
          if (!movies.some(movie => movie.id === id)) return send(res, 404, { error:'Title not found.' });
          const favoriteSet = new Set(user.favorites || []);
          if (req.method === 'POST') favoriteSet.add(id); else favoriteSet.delete(id);
          user.favorites = [...favoriteSet];
          writeDB(db);
          return send(res, 200, { favorites:user.favorites });
        }
        return send(res, 404, { error:'API endpoint not found.' });
      }
    } catch (error) {
      console.error(error);
      return send(res, 400, { error:error.message || 'Request failed.' });
    }
  }
  return serveStatic(req, res, pathname);
});
server.listen(PORT, () => console.log(`CineMatch running at http://localhost:${PORT}`));
