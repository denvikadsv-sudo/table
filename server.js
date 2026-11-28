'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 8081;
const PASSWORD = process.env.CRM_PASSWORD || require('./password.json').password;
const DATA_FILE = path.join(__dirname, 'data.json');

function readData() {
  try { return fs.readFileSync(DATA_FILE, 'utf8'); }
  catch { return null; }
}

function writeData(content) {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, DATA_FILE);
}

const VERSION_FILE = path.join(__dirname, 'data.version');

function readVersion() {
  try { return parseInt(fs.readFileSync(VERSION_FILE, 'utf8'), 10) || 0; }
  catch { return 0; }
}

function writeVersion(v) {
  const tmp = VERSION_FILE + '.tmp';
  fs.writeFileSync(tmp, String(v));
  fs.renameSync(tmp, VERSION_FILE);
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Password');

  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  if (req.url !== '/api/data') { res.writeHead(404); res.end('Not found'); return; }

  const pass = req.headers['x-password'];
  if (pass !== PASSWORD) { res.writeHead(401, {'Content-Type':'application/json'}); res.end(JSON.stringify({error:'Неверный пароль'})); return; }

  if (req.method === 'GET') {
    const data = readData();
    if (data === null) { res.writeHead(404, {'Content-Type':'application/json'}); res.end(JSON.stringify({error:'Нет данных'})); return; }
    res.writeHead(200, {'Content-Type':'application/json', 'X-Data-Version': String(readVersion())});
    res.end(data);
    return;
  }

  if (req.method === 'POST') {
    let chunks = [];
    let size = 0;
    req.on('data', chunk => { chunks.push(chunk); size += chunk.length; if (size > 10 * 1024 * 1024) req.destroy(); });
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      try {
        JSON.parse(body);
      } catch {
        res.writeHead(400, {'Content-Type':'application/json'});
        res.end(JSON.stringify({error:'Некорректный JSON'}));
        return;
      }
      const clientVersion = parseInt(req.headers['x-data-version'], 10) || 0;
      const currentVersion = readVersion();
      if (clientVersion !== currentVersion) {
        res.writeHead(409, {'Content-Type':'application/json', 'X-Data-Version': String(currentVersion)});
        res.end(JSON.stringify({error:'conflict', currentVersion}));
        return;
      }
      const newVersion = currentVersion + 1;
      writeData(body);
      writeVersion(newVersion);
      res.writeHead(200, {'Content-Type':'application/json'});
      res.end(JSON.stringify({ok:true, version:newVersion}));
    });
    return;
  }

  res.writeHead(405); res.end('Method not allowed');
});

server.listen(PORT, () => console.log('CRM data API listening on :' + PORT));
