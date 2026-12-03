#!/usr/bin/env node
/* Omni-Réveil — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* Petit serveur HTTP local sans dépendance pour tester Omni-Réveil.
   Usage : node tools/serveur-local.js */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const RACINE = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT) || 5185;
const HOTE = '127.0.0.1';

const TYPES_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

const serveur = http.createServer((req, res) => {
  const brut = (req.url || '/').split('?')[0];
  let rel = decodeURIComponent(brut);
  if (rel === '/') rel = '/index.html';

  const cible = path.resolve(RACINE, '.' + rel);
  if (!cible.startsWith(RACINE + path.sep) && cible !== RACINE) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Accès refusé');
    return;
  }

  fs.readFile(cible, (err, contenu) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Introuvable');
      return;
    }
    const ext = path.extname(cible).toLowerCase();
    res.writeHead(200, {
      'Content-Type': TYPES_MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(contenu);
  });
});

serveur.listen(PORT, HOTE, () => {
  console.log('Omni-Réveil disponible sur http://' + HOTE + ':' + PORT + '/');
});
