/* Omni-Réveil — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* ============================================================
   Contrôles statiques d'Omni-Réveil (zéro dépendance externe).
   Lancer : node tools/verifier-statique.mjs
   ============================================================ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.resolve(__dirname, '..');

function lire(rel) {
  return fs.readFileSync(path.join(RACINE, rel), 'utf8');
}

function sansCommentairesHtml(html) {
  return html.replace(/<!--[\s\S]*?-->/g, '');
}

function sansCommentairesJs(js) {
  return js.replace(
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    (m, chaine) => chaine || ''
  );
}

function listerFichiers(dossierRel, extensions) {
  const dir = path.join(RACINE, dossierRel);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => extensions.some((ext) => f.endsWith(ext)))
    .map((f) => (dossierRel ? dossierRel + '/' + f : f));
}

function normaliserCheminSw(ref) {
  const propre = ref.split('#')[0].split('?')[0].trim();
  if (!propre || propre === './' || propre === '.') return 'index.html';
  return propre.replace(/^\.\//, '');
}

test('1. Hygiène dépôt et fichiers obligatoires', () => {
  const requis = [
    '.nojekyll',
    '.gitignore',
    'LICENSE',
    'POLICES-OFL.txt',
    'README.md',
    'index.html',
    'manifest.json',
    'sw.js',
    'css/styles.css',
    '.github/workflows/ci.yml'
  ];
  for (const rel of requis) {
    assert.ok(fs.existsSync(path.join(RACINE, rel)), `Fichier requis manquant : ${rel}`);
  }
});

test('2. CSP stricte et zéro script/style en ligne ni innerHTML', () => {
  const html = sansCommentairesHtml(lire('index.html'));
  const cspMatch = html.match(/<meta\s+http-equiv=["']Content-Security-Policy["'][^>]*\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  assert.ok(cspMatch, 'Balise meta Content-Security-Policy manquante dans index.html');

  const csp = cspMatch[1] ?? cspMatch[2] ?? '';
  const directives = new Map();
  for (const morceau of csp.split(';')) {
    const propre = morceau.trim();
    if (!propre) continue;
    const jetons = propre.split(/\s+/);
    const nom = jetons[0].toLowerCase();
    const valeur = jetons.slice(1).join(' ');
    assert.ok(!directives.has(nom), `Directive CSP dupliquée : ${nom}`);
    directives.set(nom, valeur);
  }

  const attendues = [
    ['default-src', "'self'"],
    ['script-src', "'self'"],
    ['style-src', "'self'"],
    ['img-src', "'self'"],
    ['font-src', "'self'"],
    ['connect-src', "'self'"],
    ['manifest-src', "'self'"],
    ['worker-src', "'self'"],
    ['object-src', "'none'"],
    ['base-uri', "'none'"],
    ['form-action', "'none'"],
    ['frame-src', "'none'"]
  ];
  for (const [nom, valeur] of attendues) {
    assert.equal(directives.get(nom), valeur, `Directive CSP attendue : ${nom} ${valeur}`);
  }

  assert.ok(!/<style[\s>]/i.test(html), 'Balise <style> en ligne interdite');
  assert.ok(!/\sstyle\s*=/i.test(html), 'Attribut style= interdit');
  assert.ok(!/\son[a-z]+\s*=/i.test(html), 'Attribut on*= interdit');

  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    assert.ok(/\bsrc\s*=/i.test(m[1]), '<script> sans src= interdit');
    assert.equal(m[2].trim(), '', 'Contenu inline interdit dans <script src=...>');
  }

  const fichiersJs = [...listerFichiers('js', ['.js']), 'sw.js'];
  for (const rel of fichiersJs) {
    const js = sansCommentairesJs(lire(rel));
    assert.ok(!/\.innerHTML\s*=/.test(js), `${rel} utilise .innerHTML =`);
    assert.ok(!/\.outerHTML\s*=/.test(js), `${rel} utilise .outerHTML =`);
    assert.ok(!/\.insertAdjacentHTML\s*\(/.test(js), `${rel} utilise .insertAdjacentHTML(`);
  }
});

test('3. Zéro ressource externe chargée (HTML, CSS, JS)', () => {
  const html = sansCommentairesHtml(lire('index.html'));
  const balisesRessources = /<(?:link|script|img|iframe|source|video|audio|object|embed)\b[^>]*>/gi;
  for (const m of html.matchAll(balisesRessources)) {
    assert.ok(
      !/\b(?:src|href)\s*=\s*["']?\s*(?:https?:)?\/\//i.test(m[0]),
      `Ressource externe détectée dans index.html : ${m[0]}`
    );
  }

  const css = lire('css/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/url\(\s*([^)]+)\s*\)/gi)) {
    const cible = m[1].replace(/^['"]|['"]$/g, '').trim();
    assert.ok(!/^(?:https?:)?\/\//i.test(cible), `URL externe dans styles.css : ${cible}`);
  }
});

test('4. Syntaxe JavaScript valide (node --check) sur 100 % des scripts', () => {
  const tous = [
    ...listerFichiers('js', ['.js']),
    ...listerFichiers('tools', ['.js', '.mjs']),
    'sw.js'
  ];
  for (const rel of tous) {
    execFileSync(process.execPath, ['--check', path.join(RACINE, rel)], { stdio: 'pipe' });
  }
});

test('5. Service Worker : isolation, mise à jour différée et pré-cache réciproque 100 %', () => {
  const sw = lire('sw.js');
  assert.match(sw, /const\s+PREFIXE\s*=\s*['"]omni-reveil-['"]/, 'PREFIXE doit être omni-reveil-');
  assert.match(sw, /self\.addEventListener\(\s*['"]message['"]/, 'Handler message manquant dans sw.js');
  assert.match(sw, /['"]activer['"]/, "Action 'activer' manquante dans sw.js");
  assert.match(sw, /self\.addEventListener\(\s*['"]notificationclick['"]/, 'Handler notificationclick manquant dans sw.js');

  const installMatch = sw.match(/self\.addEventListener\(\s*['"]install['"][\s\S]*?\n\}\);/);
  assert.ok(installMatch, 'Listener install introuvable');
  assert.ok(!/skipWaiting\s*\(/.test(installMatch[0]), 'skipWaiting() interdit dans install (mise à jour sur action utilisateur)');

  const listeMatch = sw.match(/const\s+FICHIERS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(listeMatch, 'Tableau FICHIERS introuvable dans sw.js');

  const entreesSw = new Set();
  for (const m of listeMatch[1].matchAll(/['"]([^'"]+)['"]/g)) {
    const norm = normaliserCheminSw(m[1]);
    assert.ok(fs.existsSync(path.join(RACINE, norm)), `Fichier pré-caché absent du disque : ${norm}`);
    entreesSw.add(norm);
  }

  // Vérification réciproque : tous les actifs runtime doivent être dans FICHIERS
  const actifsRuntime = [
    'index.html',
    'manifest.json',
    'css/styles.css',
    ...listerFichiers('fonts', ['.woff2']),
    ...listerFichiers('icons', ['.svg', '.png', '.ico']),
    ...listerFichiers('js', ['.js'])
  ];
  for (const actif of actifsRuntime) {
    assert.ok(entreesSw.has(actif), `Actif runtime manquant dans FICHIERS de sw.js : ${actif}`);
  }
});

test('6. Manifeste PWA valide et icônes présentes sur disque', () => {
  const manifest = JSON.parse(lire('manifest.json'));
  assert.equal(manifest.id, '/omni-reveil/');
  assert.equal(manifest.start_url, './index.html');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.background_color, '#14111d');
  assert.equal(manifest.theme_color, '#14111d');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);
  for (const icone of manifest.icons) {
    const rel = normaliserCheminSw(icone.src);
    assert.ok(fs.existsSync(path.join(RACINE, rel)), `Icône du manifeste manquante : ${rel}`);
  }
});

test('7. Conformité charte Omni-Système, mentions légales, licence et contact', () => {
  const html = lire('index.html');
  const readme = lire('README.md');
  const licence = lire('LICENSE');

  for (const doc of [html, readme]) {
    assert.ok(doc.includes('Ferrus Dantioch'), 'Attribution Ferrus Dantioch manquante');
    assert.ok(doc.includes('BY-NC-ND 4.0'), 'Mention licence CC BY-NC-ND 4.0 manquante');
    assert.ok(doc.includes('omni-systeme.choking513@passmail.net'), 'Adresse de contact officielle manquante');
    assert.ok(doc.includes('https://ferrusdantioch.github.io/omni-systeme/'), 'Lien portfolio Omni-système manquant');
  }
  assert.ok(licence.includes('Attribution-NonCommercial-NoDerivatives 4.0 International'));
  assert.ok(licence.includes('Utilisation non commerciale - Pas d’Œuvre dérivée'));
});
