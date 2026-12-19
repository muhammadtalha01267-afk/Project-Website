const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ADMIN_IPS = ['192.168.1.107']; // only these IP addresses get admin access

// On Railway, set DATA_DIR to your volume mount path (e.g. /data) so files survive restarts
const DATA = process.env.DATA_DIR || __dirname;
const DIR = path.join(DATA, 'uploads');
const DB = path.join(DATA, 'files.json');
fs.mkdirSync(DIR, { recursive: true });

const load = () => { try { return JSON.parse(fs.readFileSync(DB, 'utf8')); } catch { return []; } };
const save = (list) => fs.writeFileSync(DB, JSON.stringify(list, null, 2));
const PASSWORD = process.env.ADMIN_PASSWORD || '';
const sha = (x) => crypto.createHash('sha256').update(String(x)).digest();
const passOk = (req) => PASSWORD && crypto.timingSafeEqual(sha(req.get('x-admin-password') || ''), sha(PASSWORD));
// Admin = password (for hosted site) OR your local IP (when running on your own network)
const isAdmin = (req) => passOk(req) || ADMIN_IPS.includes((req.ip || '').replace(/^::ffff:/, ''));
const auth = (req, res, next) =>
  isAdmin(req) ? next() : res.status(403).json({ error: 'Admin access is not allowed from this device' });

const upload = multer({
  storage: multer.diskStorage({ destination: DIR, filename: (req, file, cb) => cb(null, crypto.randomUUID()) }),
  limits: { fileSize: 100 * 1024 * 1024 } // 100 MB per file
});

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/files', (req, res) => {
  res.json(load().map(({ id, name, size, added }) => ({ id, name, size, added })));
});

app.get('/api/me', (req, res) => res.json({ admin: isAdmin(req) }));

app.post('/api/files', auth, upload.array('files', 20), (req, res) => {
  const list = load();
  for (const f of req.files) {
    list.unshift({
      id: f.filename,
      name: Buffer.from(f.originalname, 'latin1').toString('utf8'),
      size: f.size,
      added: new Date().toISOString()
    });
  }
  save(list);
  res.json({ ok: true });
});

app.delete('/api/files/:id', auth, (req, res) => {
  const list = load();
  const item = list.find((f) => f.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Not found' });
  fs.rmSync(path.join(DIR, item.id), { force: true });
  save(list.filter((f) => f.id !== item.id));
  res.json({ ok: true });
});

app.get('/download/:id', (req, res) => {
  const item = load().find((f) => f.id === req.params.id);
  if (!item) return res.status(404).send('File not found');
  res.download(path.join(DIR, item.id), item.name);
});

app.listen(PORT, () => console.log('My Project - Talha running on http://localhost:' + PORT));
