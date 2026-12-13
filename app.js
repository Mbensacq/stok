{
'use strict';

/* ---------- Outils ---------- */
const KEY = 'stand-caisse-stock';
const COLORS = ['#c8371e', '#2e6f8e', '#2b6a4a', '#a06a10', '#6b4c9a', '#b04a7a', '#4a4540', '#1f8a8a'];
const VIEWS = ['caisse', 'stock', 'catalogue', 'carte', 'bilan', 'reglages'];
const PAY = { cb: 'Carte', cash: 'Espèces', other: 'Autre' };
const NONE_COLOR = '#8a847c';

const $ = s => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const eur = c => (c / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const toInput = c => (c / 100).toFixed(2).replace('.', ',');
const int = (v, d = 0) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; };
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
function parseEur(v) {
  const s = String(v ?? '').trim().replace(/[\s €]/g, '').replace(',', '.');
  if (!/^-?(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return NaN;
  return Math.round(parseFloat(s) * 100);
}
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function fdate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}
const CAP = window.Capacitor;
const NATIVE = !!(CAP && typeof CAP.isNativePlatform === 'function' && CAP.isNativePlatform());
const plugin = n => CAP?.Plugins?.[n] || CAP?.registerPlugin?.(n);
if (NATIVE) document.documentElement.classList.add('native');
const fdt = t => new Date(t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

/* ---------- Données ---------- */
function blank() {
  return { v: 1, shop: 'Mon stand', sample: false, categories: [], products: [], lots: [], conventions: [], activeConv: null, sales: [], cart: [] };
}

function sample() {
  const cP = uid(), cS = uid(), cB = uid(), cM = uid();
  const p = (name, cat, price, stock, target) => ({ id: uid(), name, cat, price, stock, target, hidden: false });
  const products = [
    p('Print A4 « Forêt »', cP, 1000, 6, 10), p('Print A5 « Forêt »', cP, 600, 12, 15), p('Print A5 « Renard »', cP, 600, 4, 15),
    p('Sticker Renard', cS, 200, 25, 40), p('Sticker Chat', cS, 200, 8, 40), p('Sticker Lune', cS, 200, 0, 30),
    p('Badge Chat', cB, 250, 15, 20), p('Badge Lune', cB, 250, 11, 20), p('Marque-page Forêt', cM, 300, 20, 20),
  ];
  const conv = { id: uid(), name: "Convention d'exemple", date: today() };
  return {
    ...blank(), sample: true,
    categories: [
      { id: cP, name: 'Prints', color: COLORS[1] }, { id: cS, name: 'Stickers', color: COLORS[0] },
      { id: cB, name: 'Badges', color: COLORS[2] }, { id: cM, name: 'Marque-pages', color: COLORS[3] },
    ],
    products,
    lots: [
      { id: uid(), name: '3 stickers au choix', price: 500, items: [{ t: 'c', ref: cS, q: 3 }] },
      { id: uid(), name: 'Pack Forêt', price: 1400, items: [{ t: 'p', ref: products[0].id, q: 1 }, { t: 'p', ref: products[1].id, q: 1 }, { t: 'p', ref: products[8].id, q: 1 }] },
    ],
    conventions: [conv], activeConv: conv.id,
  };
}

function normalize(d) {
  const b = blank();
  if (!d || typeof d !== 'object') return b;
  const arr = (x, f) => Array.isArray(x) ? x.filter(o => o && typeof o === 'object' && typeof o.id === 'string').map(f) : [];
  b.shop = typeof d.shop === 'string' ? d.shop : b.shop;
  b.sample = !!d.sample;
  b.categories = arr(d.categories, c => ({ id: c.id, name: String(c.name ?? ''), color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : COLORS[0] }));
  b.products = arr(d.products, p => ({ id: p.id, name: String(p.name ?? ''), cat: typeof p.cat === 'string' ? p.cat : '', price: Math.max(0, int(p.price)), stock: int(p.stock), target: Math.max(0, int(p.target)), hidden: !!p.hidden }));
  b.lots = arr(d.lots, l => ({
    id: l.id, name: String(l.name ?? ''), price: Math.max(0, int(l.price)),
    items: Array.isArray(l.items) ? l.items.filter(i => i && (i.t === 'p' || i.t === 'c') && typeof i.ref === 'string').map(i => ({ t: i.t, ref: i.ref, q: Math.max(1, int(i.q, 1)) })) : [],
  }));
  b.conventions = arr(d.conventions, c => ({ id: c.id, name: String(c.name ?? ''), date: typeof c.date === 'string' ? c.date : '' }));
  b.activeConv = b.conventions.some(c => c.id === d.activeConv) ? d.activeConv : null;
  b.sales = arr(d.sales, s => ({
    id: s.id, conv: typeof s.conv === 'string' ? s.conv : null, at: Number(s.at) || 0, total: int(s.total),
    pay: PAY[s.pay] ? s.pay : 'cb', given: s.given == null ? null : int(s.given),
    lines: Array.isArray(s.lines) ? s.lines.filter(l => l && typeof l === 'object').map(l => ({
      kind: ['p', 'l', 'f'].includes(l.kind) ? l.kind : 'p', ref: typeof l.ref === 'string' ? l.ref : '',
      name: String(l.name ?? ''), detail: String(l.detail ?? ''), unit: int(l.unit), qty: int(l.qty, 1),
      use: Array.isArray(l.use) ? l.use.filter(u => Array.isArray(u) && typeof u[0] === 'string').map(u => [u[0], int(u[1])]) : [],
    })) : [],
  }));
  b.cart = Array.isArray(d.cart) ? d.cart.filter(l => l && typeof l.key === 'string' && ['p', 'l', 'f'].includes(l.k)).map(l => ({
    key: l.key, k: l.k, ref: typeof l.ref === 'string' ? l.ref : '', qty: Math.max(1, int(l.qty, 1)),
    picks: Array.isArray(l.picks) ? l.picks.filter(u => Array.isArray(u) && typeof u[0] === 'string').map(u => [u[0], Math.max(1, int(u[1], 1))]) : null,
    label: String(l.label ?? ''), amount: int(l.amount),
  })) : [];
  return b;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch { /* stockage indisponible ou données illisibles */ }
  return sample();
}

let S = load();
let saveWarned = false;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); saveWarned = false; }
  catch {
    if (!saveWarned) { saveWarned = true; toast('Sauvegarde impossible sur cet appareil : exporte tes données dans Réglages.'); }
  }
}

/* ---------- Accès ---------- */
const P = id => S.products.find(x => x.id === id);
const C = id => S.categories.find(x => x.id === id);
const L = id => S.lots.find(x => x.id === id);
const V = id => S.conventions.find(x => x.id === id);
const catColor = id => C(id)?.color || NONE_COLOR;
const prodsOf = cid => S.products.filter(p => p.cat === cid);
function groups(list = S.products) {
  const g = S.categories.map(c => ({ c, items: list.filter(p => p.cat === c.id) }));
  const u = list.filter(p => !C(p.cat));
  if (u.length) g.push({ c: { id: '', name: 'Sans catégorie', color: NONE_COLOR }, items: u });
  return g;
}
const convsSorted = () => [...S.conventions].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
const convLabel = c => c ? `${c.name}${c.date ? ` (${fdate(c.date)})` : ''}` : 'Sans convention';

function lotDesc(l) {
  return l.items.map(i => i.t === 'p'
    ? `${i.q > 1 ? i.q + ' × ' : ''}${P(i.ref)?.name ?? 'produit supprimé'}`
    : `${i.q} au choix parmi ${C(i.ref)?.name ?? 'catégorie supprimée'}`).join(' + ');
}
function lotRetail(l) {
  let lo = 0, hi = 0;
  for (const i of l.items) {
    if (i.t === 'p') { const p = P(i.ref); if (p) { lo += p.price * i.q; hi += p.price * i.q; } }
    else { const ps = prodsOf(i.ref).map(p => p.price); if (ps.length) { lo += Math.min(...ps) * i.q; hi += Math.max(...ps) * i.q; } }
  }
  return [lo, hi];
}
function retailText(l) {
  const [lo, hi] = lotRetail(l);
  if (!hi || hi <= l.price) return '';
  return lo === hi ? `au lieu de ${eur(lo)}` : `au lieu de ${eur(lo)} à ${eur(hi)}`;
}

/* ---------- Ticket ---------- */
let posFilter = 'all', posQuery = '', pay = 'cb', given = null;

function cleanCart() {
  S.cart = S.cart.filter(l => l.k === 'f' || (l.k === 'p' ? P(l.ref) : L(l.ref)));
}
function lineUse(l) {
  if (l.k === 'p') return [[l.ref, l.qty]];
  if (l.k !== 'l') return [];
  const lot = L(l.ref);
  if (!lot) return [];
  const m = new Map();
  for (const i of lot.items) if (i.t === 'p') m.set(i.ref, (m.get(i.ref) || 0) + i.q * l.qty);
  for (const [pid, q] of l.picks || []) m.set(pid, (m.get(pid) || 0) + q * l.qty);
  return [...m];
}
const unitPrice = l => l.k === 'p' ? (P(l.ref)?.price ?? 0) : l.k === 'l' ? (L(l.ref)?.price ?? 0) : l.amount;
const lineAmount = l => unitPrice(l) * l.qty;
const lineName = l => l.k === 'p' ? (P(l.ref)?.name ?? '?') : l.k === 'l' ? (L(l.ref)?.name ?? '?') : l.label;
function lineDetail(l) {
  if (l.k !== 'l') return '';
  const lot = L(l.ref);
  if (!lot) return '';
  if (!l.picks) return lotDesc(lot);
  const fixed = lot.items.filter(i => i.t === 'p').map(i => `${i.q > 1 ? i.q + ' × ' : ''}${P(i.ref)?.name ?? '?'}`);
  const picked = l.picks.map(([pid, q]) => `${q > 1 ? q + ' × ' : ''}${P(pid)?.name ?? '?'}`);
  return [...fixed, ...picked].join(', ');
}
const cartTotal = () => S.cart.reduce((a, l) => a + lineAmount(l), 0);
const cartCount = () => S.cart.reduce((a, l) => a + (l.k === 'f' ? 0 : l.qty), 0);
function cartNeeds() {
  const m = new Map();
  for (const l of S.cart) for (const [pid, q] of lineUse(l)) m.set(pid, (m.get(pid) || 0) + q);
  return m;
}

function addProduct(id) {
  const line = S.cart.find(l => l.k === 'p' && l.ref === id);
  if (line) line.qty++; else S.cart.push({ key: uid(), k: 'p', ref: id, qty: 1 });
  save(); refreshPos();
}
function addLot(id) {
  const lot = L(id);
  if (!lot) return;
  if (!lot.items.length) return toast('Ce lot est vide : complète-le dans Catalogue.');
  if (lot.items.some(i => i.t === 'c')) return pickLot(lot);
  const line = S.cart.find(l => l.k === 'l' && l.ref === id && !l.picks);
  if (line) line.qty++; else S.cart.push({ key: uid(), k: 'l', ref: id, qty: 1, picks: null });
  save(); refreshPos();
}

function pickLot(lot) {
  const need = cartNeeds();
  const fixed = lot.items.filter(i => i.t === 'p');
  const slots = lot.items.filter(i => i.t === 'c');
  const body = slots.map(s => {
    const ps = prodsOf(s.ref).filter(p => !p.hidden);
    return `<fieldset class="slot" data-need="${s.q}"><legend>${esc(C(s.ref)?.name || 'Catégorie supprimée')} : choisis ${s.q} <span class="slot-n">0/${s.q}</span></legend>
      ${ps.length ? ps.map(p => {
        const left = p.stock - (need.get(p.id) || 0);
        return `<div class="pk" data-pid="${esc(p.id)}"><span>${esc(p.name)} <small class="${left <= 0 ? 'out' : ''}">${left <= 0 ? 'épuisé' : 'stock ' + left}</small></span>
          <button type="button" class="ib" data-a="pk" data-id="-1" aria-label="Retirer un ${esc(p.name)}">−</button><output>0</output>
          <button type="button" class="ib" data-a="pk" data-id="1" aria-label="Ajouter un ${esc(p.name)}">+</button></div>`;
      }).join('') : '<p class="empty">Aucun produit dans cette catégorie.</p>'}</fieldset>`;
  }).join('');
  const inc = fixed.length ? `<p class="note">Inclus d'office : ${esc(fixed.map(i => `${i.q > 1 ? i.q + ' × ' : ''}${P(i.ref)?.name ?? '?'}`).join(', '))}</p>` : '';
  modal(`${lot.name} · ${eur(lot.price)}`, body + inc, { ok: 'Ajouter au ticket' }, () => {
    const picks = new Map();
    for (const fs of document.querySelectorAll('#dlg .slot')) {
      let n = 0;
      for (const row of fs.querySelectorAll('.pk')) {
        const q = int(row.querySelector('output').textContent);
        if (q > 0) { n += q; picks.set(row.dataset.pid, (picks.get(row.dataset.pid) || 0) + q); }
      }
      if (n !== int(fs.dataset.need)) return 'Complète chaque choix avant de valider.';
    }
    S.cart.push({ key: uid(), k: 'l', ref: lot.id, qty: 1, picks: [...picks] });
    save(); refreshPos();
  });
}
function pickStep(btn, delta) {
  const row = btn.closest('.pk'), fs = btn.closest('.slot');
  const out = row.querySelector('output');
  const needN = int(fs.dataset.need);
  const total = [...fs.querySelectorAll('output')].reduce((a, o) => a + int(o.textContent), 0);
  const cur = int(out.textContent);
  if (delta > 0 && total >= needN) return;
  if (delta < 0 && cur <= 0) return;
  out.textContent = cur + delta;
  const nt = total + delta;
  fs.querySelector('.slot-n').textContent = `${nt}/${needN}`;
  fs.classList.toggle('done', nt === needN);
}

function freeLine() {
  modal('Ligne libre', `
    <div class="row2">
      <label class="check"><input type="radio" name="type" value="minus" checked> Remise</label>
      <label class="check"><input type="radio" name="type" value="plus"> Article divers</label>
    </div>
    <label>Libellé<input name="label" maxlength="60" placeholder="Remise fidélité, commande perso…"></label>
    <label>Montant (€)<input name="amount" inputmode="decimal" autocomplete="off" required placeholder="2,00"></label>`,
  { ok: 'Ajouter' }, fd => {
    const a = parseEur(fd.get('amount'));
    if (!(a > 0)) return 'Montant invalide (ex. 2 ou 2,50).';
    const minus = fd.get('type') === 'minus';
    S.cart.push({ key: uid(), k: 'f', ref: '', qty: 1, picks: null, label: String(fd.get('label')).trim() || (minus ? 'Remise' : 'Divers'), amount: minus ? -a : a });
    save(); refreshPos();
  });
}

function checkout() {
  cleanCart();
  if (!S.cart.length) return toast('Le ticket est vide.');
  const total = cartTotal();
  if (total < 0) return toast('Le total ne peut pas être négatif.');
  if (pay === 'cash' && given != null && given < total) return toast('Le montant reçu est inférieur au total.');
  const lines = S.cart.map(l => ({ kind: l.k, ref: l.ref, name: lineName(l), detail: lineDetail(l), unit: unitPrice(l), qty: l.qty, use: lineUse(l) }));
  const sale = { id: uid(), conv: S.activeConv, at: Date.now(), lines, total, pay, given: pay === 'cash' ? given : null };
  const change = pay === 'cash' && given != null ? ` · rendre ${eur(given - total)}` : '';
  commit(`Vente de ${eur(total)} enregistrée${change}`, () => {
    S.sales.push(sale);
    for (const l of lines) for (const [pid, q] of l.use) { const p = P(pid); if (p) p.stock -= q; }
    S.cart = [];
  });
  given = null;
  if (route() === 'caisse') refreshPos();
}

/* ---------- Mise à jour et annulation ---------- */
let undoSnap = null, toastTimer;
function commit(msg, fn, undo = true) {
  const before = JSON.stringify(S);
  fn();
  save();
  render();
  if (msg) { undoSnap = undo ? before : null; toast(msg, undo); }
}
function toast(msg, withUndo = false) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${withUndo ? '<button type="button" data-a="undo">Annuler</button>' : ''}`;
  if (!withUndo) t.style.paddingRight = '16px'; else t.style.paddingRight = '';
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('show'); if (withUndo) undoSnap = null; }, withUndo ? 7000 : 3000);
}

/* ---------- Dialogues ---------- */
const dlg = $('#dlg'), dform = $('#dlgForm');
let onSubmit = null;
function modal(title, body, { ok = 'Enregistrer', cancel = 'Annuler', danger = false } = {}, submit = null) {
  if (dlg.open) dlg.close();
  dform.innerHTML = `<h2>${esc(title)}</h2><div>${body}</div><p class="d-err" id="dErr" role="alert"></p>
    <div class="d-act">${cancel ? `<button type="button" class="btn ghost" data-a="dclose">${esc(cancel)}</button>` : ''}${ok ? `<button type="submit" class="btn ${danger ? 'danger' : 'primary'}" value="ok">${esc(ok)}</button>` : ''}</div>`;
  onSubmit = submit;
  dlg.showModal();
  const first = dform.querySelector('input:not([type=radio]):not([type=checkbox]):not([readonly]),select,textarea');
  if (first && matchMedia('(pointer:fine)').matches) first.focus();
}
function closeModal() { if (dlg.open) dlg.close(); onSubmit = null; }
dform.addEventListener('submit', e => {
  e.preventDefault();
  const fn = onSubmit;
  const r = fn ? fn(new FormData(dform)) : undefined;
  if (typeof r === 'string') { $('#dErr').textContent = r; return; }
  if (r === false) return;
  if (onSubmit === fn) closeModal();
});
function ask(title, msg, ok = 'Confirmer', danger = true) {
  return new Promise(res => {
    let done = false;
    modal(title, `<p>${esc(msg)}</p>`, { ok, danger }, () => { done = true; res(true); });
    const onClose = () => {
      if (dlg.open) { dlg.addEventListener('close', onClose, { once: true }); return; }
      if (!done) res(false);
    };
    dlg.addEventListener('close', onClose, { once: true });
  });
}
function showText(title, text) {
  modal(title, `<p class="note">Sélectionne le texte puis copie-le.</p><textarea readonly>${esc(text)}</textarea>`, { ok: '', cancel: 'Fermer' });
  dform.querySelector('textarea').select();
}
function copyText(title, text) {
  if (!navigator.clipboard) return showText(title, text);
  navigator.clipboard.writeText(text).then(() => toast('Copié dans le presse-papiers.')).catch(() => showText(title, text));
}
async function shareFile(name, text) {
  const Fs = plugin('Filesystem'), Sh = plugin('Share');
  if (!Fs || !Sh) throw new Error('Partage indisponible');
  const r = await Fs.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
  await Sh.share({ title: name, files: [r.uri], dialogTitle: 'Enregistrer ou envoyer le fichier' });
}
function download(name, text, type) {
  if (NATIVE) {
    shareFile(name, text).catch(e => {
      if (/cancel/i.test(String(e?.message || e))) return;
      showText(name, text);
    });
    return;
  }
  try {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch { showText(name, text); }
}

/* ---------- Vue : Caisse ---------- */
function convOptions(sel) {
  return `<option value=""${!sel ? ' selected' : ''}>Sans convention</option>${convsSorted().map(c => `<option value="${esc(c.id)}"${c.id === sel ? ' selected' : ''}>${esc(convLabel(c))}</option>`).join('')}<option value="__new">+ Nouvelle convention…</option>`;
}
function vCaisse() {
  const chips = [['all', 'Tout'], ...(S.lots.length ? [['lots', 'Lots']] : []), ...groups().filter(g => g.items.some(p => !p.hidden)).map(g => [g.c.id || 'none', g.c.name])];
  if (!chips.some(c => c[0] === posFilter)) posFilter = 'all';
  return `<div class="pos">
    <section aria-label="Produits">
      <div class="bar"><div class="chips scroll">${chips.map(([id, n]) => `<button type="button" class="chip${posFilter === id ? ' on' : ''}" data-a="filter" data-id="${esc(id)}">${esc(n)}</button>`).join('')}</div>
      <input id="q" type="search" placeholder="Rechercher" value="${esc(posQuery)}" aria-label="Rechercher un produit" autocomplete="off"></div>
      <div class="tiles" id="tiles">${tilesHTML()}</div>
    </section>
    <aside class="ticket" id="ticket" aria-label="Ticket en cours">${ticketHTML()}</aside>
  </div>
  <div class="paybar" id="paybar">${paybarHTML()}</div>`;
}
function tilesHTML() {
  const q = posQuery.trim().toLowerCase();
  const match = n => !q || n.toLowerCase().includes(q);
  const need = cartNeeds();
  let out = '';
  if (posFilter === 'all' || posFilter === 'lots') {
    const ls = S.lots.filter(l => match(l.name));
    if (ls.length) out += `<h3 class="tile-h">Lots</h3>` + ls.map(l => {
      const n = S.cart.filter(x => x.k === 'l' && x.ref === l.id).reduce((a, x) => a + x.qty, 0);
      return `<button type="button" class="tile lot" data-a="addlot" data-id="${esc(l.id)}" style="--c:var(--ink)">
        <span class="t-name">${esc(l.name)}</span><span class="t-price">${eur(l.price)}</span>
        <span class="t-sub">${esc(lotDesc(l))}</span>${n ? `<span class="t-n">${n}</span>` : ''}</button>`;
    }).join('');
  }
  if (posFilter !== 'lots') {
    for (const g of groups()) {
      if (posFilter !== 'all' && posFilter !== (g.c.id || 'none')) continue;
      const items = g.items.filter(p => !p.hidden && match(p.name));
      if (!items.length) continue;
      out += `<h3 class="tile-h">${esc(g.c.name)}</h3>` + items.map(p => {
        const n = S.cart.filter(x => x.k === 'p' && x.ref === p.id).reduce((a, x) => a + x.qty, 0);
        const left = p.stock - (need.get(p.id) || 0);
        return `<button type="button" class="tile" data-a="add" data-id="${esc(p.id)}" style="--c:${catColor(p.cat)}">
          <span class="t-name">${esc(p.name)}</span><span class="t-price">${eur(p.price)}</span>
          <span class="t-stock ${left <= 0 ? 'out' : left <= 2 ? 'low' : ''}">${left <= 0 ? (left < 0 ? `Stock dépassé (${left})` : 'Épuisé') : `Reste ${left}`}</span>
          ${n ? `<span class="t-n">${n}</span>` : ''}</button>`;
      }).join('');
    }
  }
  if (out) return out;
  return `<p class="empty">${S.products.length || S.lots.length ? 'Aucun résultat.' : 'Aucun produit pour le moment. Ajoute-les dans <a href="#catalogue">Catalogue</a>.'}</p>`;
}
function changeHTML(total) {
  if (given == null) return '<p class="change" id="change"></p>';
  return given < total
    ? `<p class="change short" id="change">Il manque ${eur(total - given)}</p>`
    : `<p class="change" id="change">À rendre : ${eur(given - total)}</p>`;
}
function ticketHTML() {
  cleanCart();
  const need = cartNeeds();
  const total = cartTotal();
  const lines = S.cart.map(l => {
    const short = lineUse(l).some(([pid]) => { const p = P(pid); return p && p.stock < need.get(pid); });
    const det = lineDetail(l);
    return `<li class="line"><div class="l-main"><span class="l-name">${esc(lineName(l))}</span>${det ? `<span class="l-det">${esc(det)}</span>` : ''}${short ? '<span class="l-warn">Stock insuffisant</span>' : ''}</div>
      <div class="l-qty">${l.k === 'f' ? '' : `<button type="button" class="ib" data-a="dec" data-id="${esc(l.key)}" aria-label="Un de moins">−</button><span>${l.qty}</span><button type="button" class="ib" data-a="inc" data-id="${esc(l.key)}" aria-label="Un de plus">+</button>`}</div>
      <span class="l-amt">${eur(lineAmount(l))}</span>
      <button type="button" class="ib x" data-a="rm" data-id="${esc(l.key)}" aria-label="Supprimer la ligne">×</button></li>`;
  }).join('');
  const cash = pay === 'cash' ? `<div class="cash">
      <label>Reçu <input id="given" inputmode="decimal" autocomplete="off" value="${given != null ? toInput(given) : ''}" placeholder="0,00"></label>
      <div class="quick">${[500, 1000, 2000, 5000].map(v => `<button type="button" class="chip" data-a="given" data-id="${v}">${eur(v)}</button>`).join('')}<button type="button" class="chip" data-a="given" data-id="exact">Compte juste</button></div>
      ${changeHTML(total)}</div>` : '';
  return `<div class="t-head"><h2>Ticket</h2><label class="conv">Convention <select id="convSel">${convOptions(S.activeConv)}</select></label></div>
    ${S.cart.length ? `<ul class="lines">${lines}</ul>` : '<p class="empty">Touche un produit ou un lot pour l’ajouter.</p>'}
    <button type="button" class="link" data-a="free">+ Ligne libre (remise, divers)</button>
    <div class="total"><span>Total</span><strong>${eur(total)}</strong></div>
    <div class="seg" role="radiogroup" aria-label="Moyen de paiement">${Object.entries(PAY).map(([k, n]) => `<button type="button" role="radio" aria-checked="${pay === k}" class="${pay === k ? 'on' : ''}" data-a="pay" data-id="${k}">${n}</button>`).join('')}</div>
    ${cash}
    <div class="t-act"><button type="button" class="btn ghost" data-a="clearcart"${S.cart.length ? '' : ' disabled'}>Vider</button>
      <button type="button" class="btn go" data-a="checkout"${S.cart.length ? '' : ' disabled'}>Valider la vente</button></div>`;
}
function paybarHTML() {
  const n = cartCount();
  return `<span>${n ? plural(n, 'article', 'articles') : 'Ticket vide'}</span><strong>${eur(cartTotal())}</strong><button type="button" class="btn go" data-a="toticket">Encaisser</button>`;
}
function refreshPos() {
  if (route() !== 'caisse') return;
  $('#tiles').innerHTML = tilesHTML();
  $('#ticket').innerHTML = ticketHTML();
  $('#paybar').innerHTML = paybarHTML();
}

/* ---------- Vue : Stock ---------- */
let refConv = null;
function soldBy(conv) {
  const m = new Map();
  for (const s of S.sales) {
    if (conv !== '*' && s.conv !== (conv || null)) continue;
    for (const l of s.lines) for (const [pid, q] of l.use) m.set(pid, (m.get(pid) || 0) + q);
  }
  return m;
}
function stockSummary() {
  let toMake = 0, under = 0, value = 0, units = 0;
  for (const p of S.products) {
    const miss = Math.max(0, p.target - p.stock);
    toMake += miss; if (miss) under++;
    value += Math.max(0, p.stock) * p.price; units += Math.max(0, p.stock);
  }
  return `<div class="fig acc"><b>${toMake}</b><span>pièces à refaire</span></div>
    <div class="fig"><b>${under}</b><span>${under > 1 ? 'produits sous l’objectif' : 'produit sous l’objectif'}</span></div>
    <div class="fig"><b>${units}</b><span>pièces en stock, ${eur(value)} au prix de vente</span></div>`;
}
function vStock() {
  if (refConv !== '*' && refConv !== '' && !V(refConv)) refConv = S.activeConv || '*';
  if (refConv == null) refConv = S.activeConv || '*';
  const sold = soldBy(refConv);
  const tables = groups().filter(g => g.items.length).map(g => `
    <h3 style="margin:22px 0 8px;display:flex;gap:8px;align-items:center"><span class="dot" style="--c:${g.c.color}"></span>${esc(g.c.name)}</h3>
    <table class="tbl stack stk"><thead><tr><th>Produit</th><th class="n">En stock</th><th class="n">Objectif</th><th class="n">À refaire</th><th class="n">Vendus</th></tr></thead><tbody>
    ${g.items.map(p => {
      const miss = Math.max(0, p.target - p.stock);
      return `<tr class="${miss ? '' : 'ok'}" data-pid="${esc(p.id)}"><td>${esc(p.name)}${p.hidden ? ' <span class="pill">masqué</span>' : ''}</td>
        <td class="n"><input class="num" type="number" step="1" inputmode="numeric" data-f="stock" value="${p.stock}" aria-label="Stock de ${esc(p.name)}"></td>
        <td class="n"><input class="num" type="number" min="0" step="1" inputmode="numeric" data-f="target" value="${p.target}" aria-label="Objectif pour ${esc(p.name)}"></td>
        <td class="n mk ${miss ? 'miss' : ''}">${miss || '0'}</td><td class="n">${sold.get(p.id) || 0}</td></tr>`;
    }).join('')}</tbody></table>`).join('');
  const refOpts = `<option value="*"${refConv === '*' ? ' selected' : ''}>Toutes les ventes</option><option value=""${refConv === '' ? ' selected' : ''}>Sans convention</option>${convsSorted().map(c => `<option value="${esc(c.id)}"${c.id === refConv ? ' selected' : ''}>${esc(convLabel(c))}</option>`).join('')}`;
  return `<div class="head"><div><h1>Préparer le stock</h1><p class="note no-print">Saisis ce que tu as et ce que tu veux emporter : la colonne « À refaire » se calcule toute seule.</p></div></div>
    <p class="print-only"><strong>${esc(S.shop)}</strong> · liste à refaire du ${fdate(today())}</p>
    <div class="figs" id="stockSum">${stockSummary()}</div>
    <div class="bar no-print"><label class="conv">Ventes de référence <select id="refConv">${refOpts}</select></label><span class="grow"></span>
      <button type="button" class="btn" data-a="suggest">Proposer des objectifs</button>
      <button type="button" class="btn" data-a="restock">Tout est refait</button>
      <button type="button" class="btn web-only" data-a="print">Imprimer la liste</button></div>
    ${tables || '<p class="empty">Aucun produit. Commence par le <a href="#catalogue">catalogue</a>.</p>'}`;
}
function suggestTargets() {
  const opts = `<option value="*">Toutes les ventes</option>${convsSorted().map(c => `<option value="${esc(c.id)}"${c.id === refConv ? ' selected' : ''}>${esc(convLabel(c))}</option>`).join('')}`;
  modal('Proposer des objectifs', `
    <p class="note">Objectif = ventes de la convention choisie × marge, arrondi au-dessus. Un produit jamais vendu garde son objectif.</p>
    <label>D'après les ventes de<select name="conv">${opts}</select></label>
    <label>Marge de sécurité<select name="k"><option value="1">× 1 (exactement les ventes)</option><option value="1.25" selected>× 1,25</option><option value="1.5">× 1,5</option><option value="2">× 2</option></select></label>
    <label class="check"><input type="checkbox" name="keep" checked> Ne jamais baisser un objectif existant</label>`,
  { ok: 'Appliquer' }, fd => {
    const sold = soldBy(fd.get('conv'));
    const k = Number(fd.get('k')) || 1, keep = fd.has('keep');
    if (!sold.size) return 'Aucune vente pour cette sélection.';
    commit('Objectifs mis à jour', () => {
      for (const p of S.products) {
        const s = sold.get(p.id);
        if (!s) continue;
        const t = Math.ceil(s * k - 1e-9);
        p.target = keep ? Math.max(p.target, t) : t;
      }
    });
  });
}

/* ---------- Vue : Catalogue ---------- */
function vCatalogue() {
  const notice = S.sample ? `<div class="panel" style="margin-bottom:8px"><strong>Catalogue d'exemple.</strong> Modifie-le librement, ou repars de zéro : <button type="button" class="btn sm" data-a="clearsample">Vider l'exemple</button></div>` : '';
  const cats = S.categories.length ? `<table class="tbl stack"><thead><tr><th>Catégorie</th><th class="n">Produits</th><th></th></tr></thead><tbody>${S.categories.map(c => `
    <tr><td><span class="dot" style="--c:${c.color}"></span> ${esc(c.name)}</td><td class="n" data-l="Produits">${prodsOf(c.id).length}</td>
    <td class="acts"><button type="button" class="btn sm" data-a="catedit" data-id="${esc(c.id)}">Modifier</button> <button type="button" class="btn sm danger" data-a="catdel" data-id="${esc(c.id)}">Supprimer</button></td></tr>`).join('')}</tbody></table>`
    : '<p class="empty">Aucune catégorie.</p>';
  const prods = S.products.length ? `<table class="tbl stack"><thead><tr><th>Produit</th><th>Catégorie</th><th class="n">Prix</th><th class="n">Stock</th><th></th></tr></thead><tbody>${groups().flatMap(g => g.items).map(p => `
    <tr><td>${esc(p.name)}${p.hidden ? ' <span class="pill">masqué en caisse</span>' : ''}</td><td><span class="dot" style="--c:${catColor(p.cat)}"></span> ${esc(C(p.cat)?.name ?? 'Sans catégorie')}</td>
    <td class="n">${eur(p.price)}</td><td class="n"><span class="pill ${p.stock <= 0 ? 'out' : p.stock <= 2 ? 'warn' : ''}">${p.stock}</span></td>
    <td class="acts"><button type="button" class="btn sm" data-a="prodedit" data-id="${esc(p.id)}">Modifier</button> <button type="button" class="btn sm danger" data-a="proddel" data-id="${esc(p.id)}">Supprimer</button></td></tr>`).join('')}</tbody></table>`
    : '<p class="empty">Aucun produit.</p>';
  const lots = S.lots.length ? `<table class="tbl stack"><thead><tr><th>Lot</th><th>Contenu</th><th class="n">Prix</th><th class="n">Au détail</th><th></th></tr></thead><tbody>${S.lots.map(l => {
    const [lo, hi] = lotRetail(l);
    return `<tr><td>${esc(l.name)}</td><td>${esc(lotDesc(l)) || '<em>vide</em>'}</td><td class="n">${eur(l.price)}</td><td class="n">${hi ? (lo === hi ? eur(lo) : `${eur(lo)} à ${eur(hi)}`) : ''}</td>
    <td class="acts"><button type="button" class="btn sm" data-a="lotedit" data-id="${esc(l.id)}">Modifier</button> <button type="button" class="btn sm danger" data-a="lotdel" data-id="${esc(l.id)}">Supprimer</button></td></tr>`;
  }).join('')}</tbody></table>` : '<p class="empty">Aucun lot. Exemple : « 3 stickers au choix pour 5 € » ou un pack de produits précis.</p>';
  return `${notice}
    <div class="head"><h2>Produits</h2><button type="button" class="btn primary" data-a="prodedit">+ Produit</button></div>${prods}
    <div class="head"><h2>Lots et offres</h2><button type="button" class="btn primary" data-a="lotedit">+ Lot</button></div>${lots}
    <div class="head"><h2>Catégories</h2><button type="button" class="btn primary" data-a="catedit">+ Catégorie</button></div>${cats}`;
}

function editCategory(id) {
  const c = id ? C(id) : { name: '', color: COLORS[S.categories.length % COLORS.length] };
  if (!c) return;
  modal(id ? 'Modifier la catégorie' : 'Nouvelle catégorie', `
    <label>Nom<input name="name" required maxlength="40" value="${esc(c.name)}" placeholder="Stickers, Prints A5…"></label>
    <fieldset style="border:0;padding:0;margin:0 0 8px"><legend style="font-size:14px;font-weight:600;margin-bottom:6px">Couleur</legend>
    <div class="swatches">${COLORS.map((col, i) => `<label><input type="radio" name="color" value="${col}"${col === c.color ? ' checked' : ''} aria-label="Couleur ${i + 1}"><span style="--c:${col}"></span></label>`).join('')}</div></fieldset>`,
  {}, fd => {
    const name = String(fd.get('name')).trim();
    if (!name) return 'Le nom est obligatoire.';
    const color = COLORS.includes(fd.get('color')) ? fd.get('color') : COLORS[0];
    commit(id ? 'Catégorie modifiée' : 'Catégorie ajoutée', () => {
      if (id) Object.assign(C(id), { name, color }); else S.categories.push({ id: uid(), name, color });
    });
  });
}
async function deleteCategory(id) {
  const c = C(id);
  if (!c) return;
  const usedBy = S.lots.filter(l => l.items.some(i => i.t === 'c' && i.ref === id));
  if (usedBy.length) return modal('Suppression impossible', `<p>Cette catégorie sert de choix dans : ${esc(usedBy.map(l => l.name).join(', '))}. Modifie ces lots d'abord.</p>`, { ok: '', cancel: 'Fermer' });
  const n = prodsOf(id).length;
  if (!await ask('Supprimer la catégorie ?', `« ${c.name} » sera supprimée.${n ? ` Ses ${plural(n, 'produit', 'produits')} passeront en « Sans catégorie ».` : ''}`, 'Supprimer')) return;
  commit('Catégorie supprimée', () => {
    S.categories = S.categories.filter(x => x.id !== id);
    for (const p of S.products) if (p.cat === id) p.cat = '';
  });
}

function editProduct(id) {
  const p = id ? P(id) : { name: '', cat: S.categories[0]?.id || '', price: 0, stock: 0, target: 0, hidden: false };
  if (!p) return;
  modal(id ? 'Modifier le produit' : 'Nouveau produit', `
    <label>Nom<input name="name" required maxlength="80" value="${esc(p.name)}" placeholder="Print A5 « Renard »"></label>
    <label>Catégorie<select name="cat"><option value="">Sans catégorie</option>${S.categories.map(c => `<option value="${esc(c.id)}"${c.id === p.cat ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
    <div class="row3"><label>Prix (€)<input name="price" inputmode="decimal" autocomplete="off" required value="${id ? toInput(p.price) : ''}" placeholder="6,00"></label>
    <label>En stock<input name="stock" type="number" step="1" inputmode="numeric" value="${p.stock}"></label>
    <label>Objectif<input name="target" type="number" min="0" step="1" inputmode="numeric" value="${p.target}"></label></div>
    <p class="note">Objectif : la quantité que tu veux avoir pour la prochaine convention.</p>
    <label class="check"><input type="checkbox" name="hidden"${p.hidden ? ' checked' : ''}> Masquer en caisse et sur la carte</label>`,
  {}, fd => {
    const name = String(fd.get('name')).trim();
    if (!name) return 'Le nom est obligatoire.';
    const price = parseEur(fd.get('price'));
    if (!(price >= 0)) return 'Prix invalide (ex. 6 ou 6,50).';
    const cat = C(fd.get('cat')) ? fd.get('cat') : '';
    const v = { name, cat, price, stock: int(fd.get('stock')), target: Math.max(0, int(fd.get('target'))), hidden: fd.has('hidden') };
    commit(id ? 'Produit modifié' : 'Produit ajouté', () => {
      if (id) Object.assign(P(id), v); else S.products.push({ id: uid(), ...v });
    });
  });
}
async function deleteProduct(id) {
  const p = P(id);
  if (!p) return;
  const usedBy = S.lots.filter(l => l.items.some(i => i.t === 'p' && i.ref === id));
  if (usedBy.length) return modal('Suppression impossible', `<p>Ce produit fait partie de : ${esc(usedBy.map(l => l.name).join(', '))}. Retire-le de ces lots d'abord, ou coche « Masquer en caisse ».</p>`, { ok: '', cancel: 'Fermer' });
  if (!await ask('Supprimer le produit ?', `« ${p.name} » sera retiré du catalogue. Les ventes passées gardent son nom.`, 'Supprimer')) return;
  commit('Produit supprimé', () => {
    S.products = S.products.filter(x => x.id !== id);
    cleanCart();
  });
}

function itemRow(i = { t: 'p', ref: '', q: 1 }) {
  const copts = S.categories.map(c => `<option value="c:${esc(c.id)}"${i.t === 'c' && i.ref === c.id ? ' selected' : ''}>Au choix : ${esc(c.name)}</option>`).join('');
  const popts = groups().filter(g => g.items.length).map(g => `<optgroup label="${esc(g.c.name)}">${g.items.map(p => `<option value="p:${esc(p.id)}"${i.t === 'p' && i.ref === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>`).join('');
  return `<div class="irow"><input type="number" name="q" min="1" step="1" inputmode="numeric" value="${i.q}" aria-label="Quantité">
    <select name="ref" aria-label="Produit ou choix">${copts ? `<optgroup label="Au choix dans une catégorie">${copts}</optgroup>` : ''}${popts}</select>
    <button type="button" class="ib x" data-a="irm" aria-label="Retirer cet élément">×</button></div>`;
}
function editLot(id) {
  const l = id ? L(id) : { name: '', price: 0, items: [] };
  if (!l) return;
  if (!S.products.length) return toast("Ajoute d'abord des produits.");
  const rows = (l.items.length ? l.items : [{ t: S.categories.length ? 'c' : 'p', ref: '', q: 1 }]).map(itemRow).join('');
  modal(id ? 'Modifier le lot' : 'Nouveau lot', `
    <div class="row2"><label>Nom<input name="name" required maxlength="60" value="${esc(l.name)}" placeholder="3 stickers au choix"></label>
    <label>Prix du lot (€)<input name="price" inputmode="decimal" autocomplete="off" required value="${id ? toInput(l.price) : ''}" placeholder="5,00"></label></div>
    <p style="font-size:14px;font-weight:600;margin:4px 0 6px">Contenu</p>
    <p class="note" style="margin-top:0">Un produit précis, ou « Au choix » : le client choisit dans la catégorie au moment de la vente.</p>
    <div id="irows">${rows}</div>
    <button type="button" class="btn sm" data-a="iadd">+ Élément</button>`,
  {}, fd => {
    const name = String(fd.get('name')).trim();
    if (!name) return 'Le nom est obligatoire.';
    const price = parseEur(fd.get('price'));
    if (!(price >= 0)) return 'Prix invalide (ex. 5 ou 5,50).';
    const qs = fd.getAll('q'), refs = fd.getAll('ref');
    const items = [];
    for (let k = 0; k < refs.length; k++) {
      const [t, ref] = String(refs[k]).split(':');
      if (!(t === 'p' ? P(ref) : C(ref))) continue;
      const q = Math.max(1, int(qs[k], 1));
      const same = items.find(x => x.t === t && x.ref === ref);
      if (same) same.q += q; else items.push({ t, ref, q });
    }
    if (!items.length) return 'Ajoute au moins un élément.';
    commit(id ? 'Lot modifié' : 'Lot ajouté', () => {
      if (id) Object.assign(L(id), { name, price, items }); else S.lots.push({ id: uid(), name, price, items });
    });
  });
}
async function deleteLot(id) {
  const l = L(id);
  if (!l || !await ask('Supprimer le lot ?', `« ${l.name} » sera supprimé.`, 'Supprimer')) return;
  commit('Lot supprimé', () => { S.lots = S.lots.filter(x => x.id !== id); cleanCart(); });
}

/* ---------- Vue : Carte ---------- */
let hideOut = false;
function vCarte() {
  const secs = groups().map(g => {
    const items = g.items.filter(p => !p.hidden && !(hideOut && p.stock <= 0));
    if (!items.length) return '';
    return `<section class="m-sec"><h2><span class="dot" style="--c:${g.c.color}"></span>${esc(g.c.name)}</h2><ul>${items.map(p =>
      `<li class="${p.stock <= 0 ? 'out' : ''}"><span>${esc(p.name)}</span><i></i><b>${eur(p.price)}</b></li>`).join('')}</ul></section>`;
  }).join('');
  const lots = S.lots.length ? `<section class="m-sec"><h2>Lots et offres</h2>${S.lots.map(l => `<div class="m-lot"><div><span>${esc(l.name)}</span><b>${eur(l.price)}</b></div><p>${esc(lotDesc(l))}${retailText(l) ? ` · ${esc(retailText(l))}` : ''}</p></div>`).join('')}</section>` : '';
  return `<div class="bar no-print"><label class="check"><input type="checkbox" id="hideOut"${hideOut ? ' checked' : ''}> Masquer les produits épuisés</label><span class="grow"></span>
      <button type="button" class="btn web-only" data-a="full">Plein écran</button><button type="button" class="btn web-only" data-a="print">Imprimer</button></div>
    <article class="menu" id="menu"><h1>${esc(S.shop || 'Mon stand')}</h1><p class="sub">Tarifs</p>
      ${secs || lots ? `<div class="m-cols">${lots}${secs}</div>` : '<p class="empty">Le catalogue est vide.</p>'}</article>`;
}

/* ---------- Vue : Bilan ---------- */
let bilanConv = null;
function vBilan() {
  if (bilanConv == null || (bilanConv !== '*' && bilanConv !== '' && !V(bilanConv))) bilanConv = S.activeConv || '*';
  const sales = S.sales.filter(s => bilanConv === '*' || s.conv === (bilanConv || null)).sort((a, b) => b.at - a.at);
  const ca = sales.reduce((a, s) => a + s.total, 0);
  const sold = new Map(), lotsSold = new Map();
  let articles = 0;
  for (const s of sales) for (const l of s.lines) {
    for (const [pid, q] of l.use) { sold.set(pid, (sold.get(pid) || 0) + q); articles += q; }
    if (l.kind === 'l') { const k = l.ref || l.name; const o = lotsSold.get(k) || { name: l.name, q: 0, ca: 0 }; o.q += l.qty; o.ca += l.unit * l.qty; lotsSold.set(k, o); }
  }
  const byPay = Object.keys(PAY).map(k => [k, sales.filter(s => s.pay === k).reduce((a, s) => a + s.total, 0)]);
  const maxPay = Math.max(1, ...byPay.map(x => x[1]));
  const conv = V(bilanConv);
  const opts = `<option value="*"${bilanConv === '*' ? ' selected' : ''}>Toutes les ventes</option><option value=""${bilanConv === '' ? ' selected' : ''}>Sans convention</option>${convsSorted().map(c => `<option value="${esc(c.id)}"${c.id === bilanConv ? ' selected' : ''}>${esc(convLabel(c))}${c.id === S.activeConv ? ' · en cours' : ''}</option>`).join('')}`;
  const soldRows = [...sold].sort((a, b) => b[1] - a[1]).map(([pid, q]) => {
    const p = P(pid);
    return `<tr><td>${esc(p?.name ?? 'Produit supprimé')}</td><td class="n">${q}</td><td class="n">${p ? p.stock : ''}</td></tr>`;
  }).join('');
  return `<div class="bar"><select id="bilanConv" aria-label="Convention" style="max-width:340px">${opts}</select>
      <button type="button" class="btn" data-a="convedit">+ Convention</button>
      ${conv ? `<button type="button" class="btn" data-a="convedit" data-id="${esc(conv.id)}">Modifier</button>
      ${conv.id !== S.activeConv ? `<button type="button" class="btn" data-a="convactive" data-id="${esc(conv.id)}">En faire la convention en cours</button>` : ''}
      <button type="button" class="btn danger" data-a="convdel" data-id="${esc(conv.id)}">Supprimer</button>` : ''}</div>
    <h1 style="margin:10px 0 14px">${esc(bilanConv === '*' ? 'Toutes les ventes' : convLabel(conv))}</h1>
    <div class="figs"><div class="fig acc"><b>${eur(ca)}</b><span>chiffre d'affaires</span></div>
      <div class="fig"><b>${sales.length}</b><span>ventes</span></div>
      <div class="fig"><b>${sales.length ? eur(Math.round(ca / sales.length)) : eur(0)}</b><span>panier moyen</span></div>
      <div class="fig"><b>${articles}</b><span>pièces sorties du stock</span></div></div>
    ${sales.length ? `
    <div class="panel" style="margin-bottom:20px"><h3 style="margin-bottom:8px">Par moyen de paiement</h3>
      ${byPay.map(([k, v]) => `<div class="hbar"><span>${PAY[k]}</span><i style="width:${Math.round(v / maxPay * 100)}%"></i><em>${eur(v)}</em></div>`).join('')}</div>
    <div class="head"><h2>Produits vendus</h2></div>
    <table class="tbl stack"><thead><tr><th>Produit</th><th class="n">Quantité</th><th class="n">Stock actuel</th></tr></thead><tbody>${soldRows}</tbody></table>
    ${lotsSold.size ? `<div class="head"><h2>Lots vendus</h2></div><table class="tbl stack"><thead><tr><th>Lot</th><th class="n">Quantité</th><th class="n">Montant</th></tr></thead><tbody>${[...lotsSold.values()].sort((a, b) => b.q - a.q).map(o => `<tr><td>${esc(o.name)}</td><td class="n">${o.q}</td><td class="n">${eur(o.ca)}</td></tr>`).join('')}</tbody></table>` : ''}
    <div class="head"><h2>Ventes</h2><div class="bar" style="margin:0"><button type="button" class="btn" data-a="csv">${NATIVE ? 'Exporter en CSV' : 'Télécharger en CSV'}</button><button type="button" class="btn" data-a="csvcopy">Copier</button></div></div>
    <table class="tbl stack"><thead><tr><th>Date</th><th>Contenu</th><th>Paiement</th><th class="n">Total</th><th></th></tr></thead><tbody>
    ${sales.map(s => `<tr><td>${fdt(s.at)}</td><td>${esc(s.lines.map(l => `${l.qty > 1 ? l.qty + ' × ' : ''}${l.name}`).join(', '))}</td><td>${PAY[s.pay]}</td><td class="n">${eur(s.total)}</td>
      <td class="acts"><button type="button" class="btn sm danger" data-a="saledel" data-id="${esc(s.id)}">Supprimer</button></td></tr>`).join('')}</tbody></table>`
    : '<p class="empty">Aucune vente pour cette sélection.</p>'}`;
}
function salesCSV() {
  const cell = v => { let s = String(v); if (/^[=+\-@]/.test(s) && isNaN(Number(s.replace(',', '.')))) s = "'" + s; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = [['Date', 'Heure', 'Convention', 'Contenu', 'Paiement', 'Total']];
  for (const s of [...S.sales].filter(s => bilanConv === '*' || s.conv === (bilanConv || null)).sort((a, b) => a.at - b.at)) {
    const d = new Date(s.at);
    rows.push([d.toLocaleDateString('fr-FR'), d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), V(s.conv)?.name ?? '',
      s.lines.map(l => `${l.qty > 1 ? l.qty + ' x ' : ''}${l.name}`).join(', '), PAY[s.pay], (s.total / 100).toFixed(2).replace('.', ',')]);
  }
  return '﻿' + rows.map(r => r.map(cell).join(';')).join('\r\n');
}
function editConv(id, thenActivate = false) {
  const c = id ? V(id) : { name: '', date: today() };
  if (!c) return;
  modal(id ? 'Modifier la convention' : 'Nouvelle convention', `
    <label>Nom<input name="name" required maxlength="60" value="${esc(c.name)}" placeholder="Japan Expo Sud 2027"></label>
    <label>Date<input name="date" type="date" value="${esc(c.date)}"></label>
    ${id ? '' : `<label class="check"><input type="checkbox" name="active"${thenActivate || !S.activeConv ? ' checked' : ''}> En faire la convention en cours (les ventes y seront rattachées)</label>`}`,
  {}, fd => {
    const name = String(fd.get('name')).trim();
    if (!name) return 'Le nom est obligatoire.';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(fd.get('date')) ? fd.get('date') : '';
    commit(id ? 'Convention modifiée' : 'Convention créée', () => {
      if (id) Object.assign(V(id), { name, date });
      else {
        const nc = { id: uid(), name, date };
        S.conventions.push(nc);
        if (fd.has('active')) S.activeConv = nc.id;
        bilanConv = nc.id;
      }
    });
  });
  if (!id) dlg.addEventListener('close', () => { if (route() === 'caisse') refreshPos(); }, { once: true });
}

/* ---------- Vue : Réglages ---------- */
function vReglages() {
  const appPanel = NATIVE ? `<div class="panel" style="margin-bottom:16px"><h2 style="margin-bottom:6px">Application</h2>
      <p class="note">Version installée : ${appInfo ? esc(appInfo.versionName) : '…'}${update ? ` · version ${esc(update.name)} disponible` : ''}</p>
      <div class="bar" style="margin-top:12px">${update ? '<button type="button" class="btn go" data-a="update">Mettre à jour</button>' : ''}<button type="button" class="btn" data-a="checkupd">Rechercher une mise à jour</button></div></div>` : '';
  if (NATIVE && !appInfo) loadAppInfo().then(i => { if (i && route() === 'reglages') render(); });
  return `<h1 style="margin-bottom:18px">Réglages</h1>${appPanel}
    <div class="panel" style="margin-bottom:16px"><label style="display:grid;gap:6px;font-weight:600">Nom du stand<input id="shopInput" maxlength="60" value="${esc(S.shop)}"></label></div>
    <div class="panel" style="margin-bottom:16px"><h2 style="margin-bottom:6px">Sauvegarde et partage</h2>
      <p class="note">${NATIVE
        ? 'Les données restent sur ce téléphone et disparaissent si l’appli est désinstallée. « Exporter » ouvre le partage Android : enregistre le fichier dans Drive ou Fichiers, ou envoie-le, puis importe-le sur l’autre appareil (appli ou site).'
        : 'Les données restent dans ce navigateur, sur cet appareil. Exporte-les régulièrement, et pour passer sur un autre appareil ou partager ton catalogue, exporte puis importe le fichier (le même fichier marche dans l’appli Android).'}</p>
      <div class="bar" style="margin-top:12px"><button type="button" class="btn primary" data-a="export">Exporter (fichier)</button><button type="button" class="btn" data-a="exportcopy">Copier les données</button>
      <label class="btn" for="importFile">Importer un fichier</label><input type="file" id="importFile" accept=".json,application/json" hidden>
      <button type="button" class="btn" data-a="paste">Coller des données</button></div>
      <label class="check" style="margin-top:6px"><input type="checkbox" id="catOnly"> Exporter le catalogue seul (sans les ventes), pour le partager</label></div>
    <div class="panel"><h2 style="margin-bottom:6px">Remise à zéro</h2>
      <div class="bar" style="margin-top:12px"><button type="button" class="btn danger" data-a="wipesales">Effacer toutes les ventes</button>
      <button type="button" class="btn danger" data-a="wipeall">Tout effacer</button><button type="button" class="btn" data-a="loadsample">Charger l'exemple</button></div>
      <p class="note">Effacer les ventes ne remet pas le stock à son niveau d'avant : supprime plutôt une vente précise dans Bilan.</p></div>`;
}
function exportData() {
  const catOnly = $('#catOnly')?.checked;
  const data = catOnly ? { ...S, sales: [], cart: [], conventions: [], activeConv: null, sample: false } : { ...S, cart: [] };
  return JSON.stringify(data, null, 1);
}
function importText(text) {
  let d;
  try { d = JSON.parse(text); } catch { return toast("Ce n'est pas un fichier de données valide."); }
  if (!d || !Array.isArray(d.products)) return toast("Ce fichier ne contient pas de catalogue.");
  const n = normalize(d);
  ask('Remplacer les données ?', `Le fichier contient ${plural(n.products.length, 'produit', 'produits')}, ${plural(n.lots.length, 'lot', 'lots')} et ${plural(n.sales.length, 'vente', 'ventes')}. Tes données actuelles seront remplacées.`, 'Remplacer')
    .then(ok => { if (ok) commit('Données importées', () => { S = n; }); });
}

/* ---------- Mises à jour de l'APK ---------- */
const RELEASE_API = 'https://api.github.com/repos/Mbensacq/stok/releases/latest';
let appInfo = null, update = null, updating = false, lastCheck = 0;
async function loadAppInfo() {
  if (!NATIVE || appInfo) return appInfo;
  try { appInfo = await plugin('Updater').info(); } catch { appInfo = null; }
  return appInfo;
}
// Dernière release : d'abord en natif (sans API ni CORS), sinon par l'API GitHub.
async function latestRelease() {
  try {
    const r = await plugin('Updater').latest();
    if (r?.tag) return r;
  } catch { /* version de l'appli sans cette méthode, ou réseau */ }
  const r = await fetch(RELEASE_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const rel = await r.json();
  const asset = (rel.assets || []).find(x => x.name === 'stok.apk');
  return { tag: rel.tag_name, url: asset?.browser_download_url };
}
async function checkUpdate(manual = false) {
  if (!NATIVE) return;
  lastCheck = Date.now();
  try {
    const info = await loadAppInfo();
    if (!info) throw new Error('version inconnue');
    const rel = await latestRelease();
    const m = /^v\d+\.\d+\.(\d+)$/.exec(rel.tag || '');
    if (m && rel.url && int(m[1]) > Number(info.versionCode)) {
      update = { code: int(m[1]), name: rel.tag.slice(1), url: rel.url };
      showUpdateBar();
    } else {
      update = null;
      showUpdateBar();
      if (manual) toast('Stok est à jour.');
    }
  } catch (e) {
    if (manual) toast(`Vérification impossible (${String(e?.message || e).slice(0, 80)}).`);
  }
  if (route() === 'reglages') render();
}
function showUpdateBar(text) {
  const bar = $('#updbar');
  if (!update) { bar.hidden = true; return; }
  bar.hidden = false;
  bar.innerHTML = `<span>${esc(text || `Nouvelle version ${update.name} disponible`)}</span>${updating ? '' : '<button type="button" data-a="update">Mettre à jour</button>'}`;
}
async function doUpdate() {
  if (!update || updating) return;
  const U = plugin('Updater');
  updating = true;
  showUpdateBar('Téléchargement…');
  let sub = null;
  try { sub = await U.addListener('progress', p => showUpdateBar(`Téléchargement… ${p.percent} %`)); } catch { /* pas de progression */ }
  try {
    const r = await U.install({ url: update.url });
    if (r?.status === 'permission') {
      toast('Autorise « Installer des applis inconnues » pour Stok, reviens, puis touche à nouveau « Mettre à jour ».');
      updating = false;
      showUpdateBar();
    } else {
      showUpdateBar('Confirme l’installation dans la fenêtre d’Android.');
      setTimeout(() => { updating = false; showUpdateBar(); }, 15000);
    }
  } catch (e) {
    updating = false;
    showUpdateBar();
    toast(String(e?.message || 'Mise à jour impossible.'));
  } finally {
    try { await sub?.remove(); } catch { /* déjà retiré */ }
  }
}

/* ---------- Rendu et navigation ---------- */
function route() { const h = location.hash.slice(1); return VIEWS.includes(h) ? h : 'caisse'; }
const VIEW_FN = { caisse: vCaisse, stock: vStock, catalogue: vCatalogue, carte: vCarte, bilan: vBilan, reglages: vReglages };
function render() {
  const v = route();
  document.body.dataset.view = v;
  for (const a of document.querySelectorAll('#nav a')) {
    if (a.getAttribute('href') === '#' + v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  $('#shopName').textContent = S.shop || 'Mon stand';
  $('#convName').textContent = convLabel(V(S.activeConv));
  const focusId = document.activeElement?.id;
  $('#view').innerHTML = VIEW_FN[v]();
  if (focusId === 'q') { const q = $('#q'); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length); }
}
window.addEventListener('hashchange', () => { closeModal(); render(); scrollTo(0, 0); });
window.addEventListener('storage', e => { if (e.key === KEY) { S = load(); render(); } });

/* ---------- Actions ---------- */
const A = {
  filter: id => { posFilter = id; $('#view').innerHTML = vCaisse(); },
  add: id => addProduct(id),
  addlot: id => addLot(id),
  inc: key => { const l = S.cart.find(x => x.key === key); if (l) { l.qty++; save(); refreshPos(); } },
  dec: key => { const l = S.cart.find(x => x.key === key); if (!l) return; if (--l.qty <= 0) S.cart = S.cart.filter(x => x !== l); save(); refreshPos(); },
  rm: key => { S.cart = S.cart.filter(x => x.key !== key); save(); refreshPos(); },
  free: () => freeLine(),
  pay: k => { pay = k; if (k !== 'cash') given = null; refreshPos(); },
  given: v => { given = v === 'exact' ? cartTotal() : int(v); refreshPos(); },
  clearcart: () => commit('Ticket vidé', () => { S.cart = []; given = null; }),
  checkout: () => checkout(),
  toticket: () => $('#ticket')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
  pk: (d, b) => pickStep(b, int(d)),
  dclose: () => closeModal(),
  undo: () => {
    if (!undoSnap) return;
    S = normalize(JSON.parse(undoSnap)); undoSnap = null;
    save(); render(); toast('Action annulée.');
  },
  suggest: () => suggestTargets(),
  restock: async () => {
    const n = S.products.reduce((a, p) => a + Math.max(0, p.target - p.stock), 0);
    if (!n) return toast('Rien à refaire : tout est à l’objectif.');
    if (!await ask('Tout est refait ?', `Le stock de chaque produit passera à son objectif (${plural(n, 'pièce ajoutée', 'pièces ajoutées')}).`, 'Mettre à jour', false)) return;
    commit('Stock mis à l’objectif', () => { for (const p of S.products) p.stock = Math.max(p.stock, p.target); });
  },
  print: () => { try { window.print(); } catch { toast("L'impression n'est pas disponible ici."); } },
  full: () => {
    const m = $('#menu');
    if (!m?.requestFullscreen) return toast('Plein écran indisponible sur ce navigateur.');
    m.requestFullscreen().catch(() => toast('Plein écran refusé par le navigateur.'));
  },
  catedit: id => editCategory(id),
  catdel: id => deleteCategory(id),
  prodedit: id => editProduct(id),
  proddel: id => deleteProduct(id),
  lotedit: id => editLot(id),
  lotdel: id => deleteLot(id),
  iadd: () => $('#irows').insertAdjacentHTML('beforeend', itemRow({ t: 'p', ref: '', q: 1 })),
  irm: (d, b) => { const rows = document.querySelectorAll('#irows .irow'); if (rows.length > 1) b.closest('.irow').remove(); },
  clearsample: async () => {
    if (!await ask("Vider l'exemple ?", "Le catalogue, les lots, la convention et les ventes d'exemple seront supprimés.", 'Vider')) return;
    commit('Exemple vidé', () => { S = { ...blank(), shop: S.shop }; });
  },
  convedit: id => editConv(id),
  convactive: id => commit('Convention en cours changée', () => { S.activeConv = id; }),
  convdel: async id => {
    const c = V(id);
    if (!c) return;
    const n = S.sales.filter(s => s.conv === id).length;
    if (!await ask('Supprimer la convention ?', `« ${c.name} » sera supprimée${n ? ` avec ses ${plural(n, 'vente', 'ventes')} (le stock n'est pas modifié)` : ''}.`, 'Supprimer')) return;
    commit('Convention supprimée', () => {
      S.conventions = S.conventions.filter(x => x.id !== id);
      S.sales = S.sales.filter(s => s.conv !== id);
      if (S.activeConv === id) S.activeConv = null;
      bilanConv = '*';
    });
  },
  saledel: async id => {
    const s = S.sales.find(x => x.id === id);
    if (!s || !await ask('Supprimer cette vente ?', `Vente de ${eur(s.total)} du ${fdt(s.at)}. Les articles seront remis en stock.`, 'Supprimer')) return;
    commit('Vente supprimée, stock rétabli', () => {
      S.sales = S.sales.filter(x => x.id !== id);
      for (const l of s.lines) for (const [pid, q] of l.use) { const p = P(pid); if (p) p.stock += q; }
    });
  },
  csv: () => download(`ventes-${today()}.csv`, salesCSV(), 'text/csv;charset=utf-8'),
  csvcopy: () => copyText('Ventes (CSV)', salesCSV()),
  export: () => download(`stand-${today()}.json`, exportData(), 'application/json'),
  exportcopy: () => copyText('Données', exportData()),
  paste: () => {
    modal('Coller des données', '<textarea name="data" placeholder="Colle ici le contenu exporté"></textarea>', { ok: 'Importer' }, fd => {
      const t = String(fd.get('data')).trim();
      if (!t) return 'Rien à importer.';
      setTimeout(() => importText(t));
    });
  },
  update: () => doUpdate(),
  checkupd: () => checkUpdate(true),
  wipesales: async () => {
    if (!await ask('Effacer toutes les ventes ?', `${plural(S.sales.length, 'vente sera effacée', 'ventes seront effacées')}. Le stock reste tel quel.`, 'Effacer')) return;
    commit('Ventes effacées', () => { S.sales = []; });
  },
  wipeall: async () => {
    if (!await ask('Tout effacer ?', 'Catalogue, lots, conventions et ventes seront supprimés. Pense à exporter avant.', 'Tout effacer')) return;
    commit('Données effacées', () => { S = blank(); });
  },
  loadsample: async () => {
    if (!await ask("Charger l'exemple ?", "Tes données actuelles seront remplacées par le catalogue d'exemple.", 'Remplacer')) return;
    commit('Exemple chargé', () => { S = sample(); });
  },
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (!b || b.disabled) return;
  const f = A[b.dataset.a];
  if (!f) return;
  e.preventDefault();
  f(b.dataset.id, b);
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { posQuery = t.value; $('#tiles').innerHTML = tilesHTML(); }
  else if (t.id === 'given') {
    const v = parseEur(t.value);
    given = t.value.trim() && Number.isFinite(v) ? v : null;
    $('#change').outerHTML = changeHTML(cartTotal());
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'convSel') {
    if (t.value === '__new') { t.value = S.activeConv || ''; editConv(null, true); return; }
    commit('', () => { S.activeConv = V(t.value) ? t.value : null; });
  } else if (t.id === 'refConv') { refConv = t.value; render(); }
  else if (t.id === 'bilanConv') { bilanConv = t.value; render(); }
  else if (t.id === 'hideOut') { hideOut = t.checked; render(); }
  else if (t.id === 'shopInput') { S.shop = t.value.trim() || 'Mon stand'; save(); $('#shopName').textContent = S.shop; }
  else if (t.id === 'importFile') {
    const f = t.files?.[0];
    if (!f) return;
    f.text().then(importText).catch(() => toast('Lecture du fichier impossible.'));
    t.value = '';
  } else if (t.dataset.f && t.closest('tr[data-pid]')) {
    const tr = t.closest('tr[data-pid]'), p = P(tr.dataset.pid);
    if (!p) return;
    const n = int(t.value, NaN);
    if (!Number.isFinite(n)) { t.value = p[t.dataset.f]; return; }
    p[t.dataset.f] = t.dataset.f === 'target' ? Math.max(0, n) : n;
    t.value = p[t.dataset.f];
    save();
    const miss = Math.max(0, p.target - p.stock);
    const mk = tr.querySelector('.mk');
    mk.textContent = miss; mk.classList.toggle('miss', !!miss);
    tr.classList.toggle('ok', !miss);
    $('#stockSum').innerHTML = stockSummary();
  }
});

render();
save();
if (NATIVE) {
  setTimeout(() => checkUpdate(false), 1500);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !updating && Date.now() - lastCheck > 3600e3) checkUpdate(false);
  });
}

if (!NATIVE && 'serviceWorker' in navigator && location.protocol === 'https:') {
  try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch { /* non disponible dans ce cadre */ }
}
}
