// Prépare www/, le dossier embarqué dans l'APK : copie de l'appli web
// + le runtime Capacitor (accès au partage et aux fichiers d'Android).
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'www');
const files = ['index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icon.svg'];

rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const f of files) cpSync(join(root, f), join(out, f));
cpSync(join(root, 'node_modules/@capacitor/core/dist/capacitor.js'), join(out, 'capacitor.js'));

const indexPath = join(out, 'index.html');
const html = readFileSync(indexPath, 'utf8');
const tag = '<script src="app.js"></script>';
if (!html.includes(tag)) throw new Error('Balise app.js introuvable dans index.html');
writeFileSync(indexPath, html.replace(tag, `<script src="capacitor.js"></script>\n${tag}`));
console.log(`www/ prêt (${files.length + 1} fichiers)`);
