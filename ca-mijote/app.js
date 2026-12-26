/* Ça mijote au robot — application de recettes Monsieur Cuisine
   Tout est stocké sur l'appareil (IndexedDB). Aucune inscription, aucun serveur payant. */
"use strict";

/* ---------- Données de base ---------- */
const E = window.EBOOK || {cats:{}, recipes:[], tools:{}, kit:{}};
const CATS = E.cats;
const TOOLS = E.tools;
const KIT = E.kit;
const ORDER = Object.keys(CATS);
const SPEC = {fav:"♥ Favoris", mine:"Mes recettes", claude:"Ajoutées par Claude"};

/* ---------- Petite base IndexedDB ---------- */
const DB = (() => {
  let dbp;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const rq = indexedDB.open("ca-mijote", 2);
      rq.onupgradeneeded = () => {
        const d = rq.result, have = n => d.objectStoreNames.contains(n);
        if (!have("recipes")) d.createObjectStore("recipes", {keyPath: "id"});
        for (const n of ["photos", "thumbs", "kv", "pimg"]) if (!have(n)) d.createObjectStore(n);
      };
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });
    return dbp;
  }
  async function tx(store, mode, fn) {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode), s = t.objectStore(store);
      const out = fn(s);
      t.oncomplete = () => res(out && "result" in out ? out.result : out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }
  return {
    get: (st, k) => tx(st, "readonly", s => s.get(k)),
    put: (st, v, k) => tx(st, "readwrite", s => k === undefined ? s.put(v) : s.put(v, k)),
    del: (st, k) => tx(st, "readwrite", s => s.delete(k)),
    all: (st) => tx(st, "readonly", s => s.getAll()),
    entries: async (st) => {
      const d = await open();
      return new Promise((res, rej) => {
        const out = [], t = d.transaction(st, "readonly"), rq = t.objectStore(st).openCursor();
        rq.onsuccess = () => { const c = rq.result; if (c) { out.push([c.key, c.value]); c.continue(); } else res(out); };
        rq.onerror = () => rej(rq.error);
      });
    }
  };
})();

/* ---------- État ---------- */
const S = {
  ebook: [],       // recettes de l'ebook (normalisées au démarrage)
  claude: [],      // recettes ajoutées par Claude (ajouts.json)
  mine: [],        // recettes créées ou modifiées sur l'appareil
  thumbs: {},      // id -> miniature
  favs: new Set(),
  notes: {},
  seen: new Set(), // ids Claude déjà vus (pour le badge « Nouveau »)
  filter: "tout",
  q: "",
};
let ALL = [];

/* ---------- Synchronisation entre appareils (voir sync.js) ---------- */
const markDirty = id => { if (window.Sync) window.Sync.mark(id); };

/* ---------- Outils ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
function dur(m){ m = +m || 0; if (!m) return "—"; if (m < 60) return m + " min"; const h = Math.floor(m/60), r = m % 60; return h + " h" + (r ? " " + String(r).padStart(2,"0") : ""); }
function fmtS(s){ return `${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}`; }
function slug(s){ return norm(s).replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,40) || "recette"; }
function toast(msg){ const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2600); }
function chipsTxt(t){ return esc(t).replace(/\{([^}]+)\}/g, (m, x) => `<span class="mc">${x.split("|").join(" · ")}</span>`); }
function stepSecs(t){
  const m = t.match(/\{(\d+)\s*min(?:\s*(\d+))?/); if (m) return +m[1]*60 + (+m[2]||0);
  const h = t.match(/\{(\d+)\s*h(?:\s*(\d+))?/); if (h) return +h[1]*3600 + (+h[2]||0)*60;
  const s = t.match(/\{(\d+)\s*s\b/); return s && +s[1] >= 30 ? +s[1] : 0;
}
function parseMin(v){
  if (v == null) return 0; if (typeof v === "number") return v;
  const s = norm(v); let t = 0;
  const h = s.match(/(\d+)\s*h(?:eures?)?\s*(\d+)?/); if (h) { t += +h[1]*60 + (+h[2]||0); return t; }
  const m = s.match(/(\d+)/); return m ? +m[1] : 0;
}

/* ---------- Dessins (repris de l'ebook) ---------- */
function rng(s){ let h=0; for (const c of s) h=(h*31+c.charCodeAt(0))>>>0; return () => ((h=(h*1664525+1013904223)>>>0)/4294967296); }
const PAL = ["#f08a24","#d9442b","#5e9e3a","#e8a33d","#f2d27a","#b89a7a","#c98f45","#8a5a2b","#e9b75a","#a8c66c"];
function defaultArt(r){
  const rand = rng(r.id || r.t || "x"), pick = () => PAL[Math.floor(rand()*PAL.length)];
  const k = {entree:"bowl", plat:"plate", porc:"plate", sauce:"jar", dessert:"cake", boulange:"buns", noel:"cake", apero:"plate", express:"bowl", leger:"bowl", soupe:"bowl"}[r.c] || "plate";
  return {k, base: pick(), swirl: "#fff4e0", g: [pick(), "#2e7d32", "#f5f5dc"], dots: true};
}
function art(r){
  const a = r.art || defaultArt(r), rand = rng(r.id || "x");
  let s = `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">`;
  const g = a.g || ["#2e7d32"];
  const garn = (cx,cy,rad,n) => { let o=""; for (let i=0;i<n;i++){ const ang=rand()*6.283,d=Math.sqrt(rand())*rad,x=cx+Math.cos(ang)*d,y=cy+Math.sin(ang)*d,c=g[i%g.length];
    o += a.dots ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(2+rand()*3).toFixed(1)}" fill="${c}"/>`
      : `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(3+rand()*4).toFixed(1)}" ry="${(1.6+rand()*2).toFixed(1)}" transform="rotate(${(rand()*180)|0} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${c}"/>`; } return o; };
  if (a.k === "bowl") {
    s += `<circle cx="100" cy="104" r="86" fill="#000" opacity=".08"/><circle cx="100" cy="100" r="86" fill="#fdfdfb"/><circle cx="100" cy="100" r="86" fill="none" stroke="#e4e4dc" stroke-width="3"/><circle cx="100" cy="100" r="66" fill="${a.base}"/>`;
    if (a.swirl) s += `<path d="M100 74 a26 26 0 1 1 -24 36 a16 16 0 1 1 22 -16 a6 6 0 1 1 -6 6" fill="none" stroke="${a.swirl}" stroke-width="5" stroke-linecap="round" opacity=".9"/>`;
    if (a.butter) s += `<rect x="88" y="86" width="24" height="20" rx="4" fill="#ffe27a" transform="rotate(12 100 96)"/>`;
    s += garn(100,100,52,a.dots?22:9);
  } else if (a.k === "plate") {
    s += `<circle cx="100" cy="104" r="90" fill="#000" opacity=".08"/><circle cx="100" cy="100" r="90" fill="#fdfdfb"/><circle cx="100" cy="100" r="70" fill="none" stroke="#ecece4" stroke-width="2"/>`;
    if (a.crepe) { s += `<path d="M40 130 L160 70 L150 150 Z" fill="${a.base}" stroke="${a.swirl}" stroke-width="3"/><path d="M60 128 L150 84" stroke="${a.swirl}" stroke-width="2" opacity=".6"/><circle cx="120" cy="120" r="8" fill="#5a3218"/><circle cx="104" cy="128" r="5" fill="#5a3218"/>`; }
    else if (a.cookie) { for (const [cx,cy,r0] of [[78,82,34],[124,118,36]]) { s += `<circle cx="${cx}" cy="${cy}" r="${r0}" fill="${a.base}" stroke="#b9773a" stroke-width="3"/>`; for (let i=0;i<7;i++){ const ang=rand()*6.283,d=rand()*(r0-8); s += `<rect x="${(cx+Math.cos(ang)*d-3).toFixed(1)}" y="${(cy+Math.sin(ang)*d-3).toFixed(1)}" width="7" height="6" rx="2" fill="#3e2410"/>`; } } }
    else if (a.waffle) { s += `<rect x="52" y="52" width="96" height="96" rx="10" fill="${a.base}" transform="rotate(-8 100 100)"/>`; for (let i=0;i<4;i++) for (let j=0;j<4;j++) s += `<rect x="${58+i*23}" y="${58+j*23}" width="17" height="17" rx="3" fill="${g[0]}" opacity=".55" transform="rotate(-8 100 100)"/>`; s += `<circle cx="100" cy="100" r="14" fill="#fffaf0"/>`; }
    else if (a.naan) { s += `<ellipse cx="100" cy="100" rx="66" ry="44" fill="${a.base}" transform="rotate(-15 100 100)"/>`; for (let i=0;i<14;i++) s += `<circle cx="${(50+rand()*100).toFixed(1)}" cy="${(70+rand()*60).toFixed(1)}" r="${(3+rand()*5).toFixed(1)}" fill="${g[0]}" opacity=".7"/>`; s += garn(100,100,40,6); }
    else if (a.pasta) { for (let i=0;i<46;i++){ const ang=rand()*6.283,d=rand()*42,x=100+Math.cos(ang)*d,y=100+Math.sin(ang)*d; s += `<path d="M${(x-9).toFixed(1)} ${y.toFixed(1)} q9 ${(-8+rand()*16).toFixed(1)} 18 0" stroke="${a.base}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`; }
      s += `<path d="M78 92 q10 -22 32 -12 q22 6 14 28 q-8 20 -30 14 q-24 -6 -16 -30z" fill="${a.swirl}" opacity=".92"/><path d="M112 84 q8 -6 14 0 q-6 8 -14 0z" fill="#2e7d32"/><path d="M104 88 q2 -10 10 -10 q-1 9 -10 10z" fill="#43a047"/>`; }
    else { s += `<path d="M58 100 q4 -42 44 -44 q44 2 42 44 q-2 42 -44 42 q-44 -2 -42 -42z" fill="${a.base}"/>`; if (a.swirl) s += `<circle cx="100" cy="100" r="16" fill="${a.swirl}" opacity=".7"/>`; s += garn(100,100,36,a.dots?26:8); }
  } else if (a.k === "dish") {
    s += `<rect x="20" y="34" width="160" height="136" rx="30" fill="#000" opacity=".08"/><rect x="18" y="28" width="164" height="136" rx="30" fill="#d9e3ea"/><rect x="32" y="42" width="136" height="108" rx="20" fill="${a.base}"/>`;
    if (a.cherries) { for (let i=0;i<18;i++) s += `<circle cx="${(48+rand()*104).toFixed(1)}" cy="${(56+rand()*80).toFixed(1)}" r="8" fill="${g[0]}"/>`; }
    else for (let i=0;i<(a.crumb?70:26);i++){ const x=40+rand()*120,y=50+rand()*92; s += a.crumb ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(2+rand()*4).toFixed(1)}" fill="${g[i%2]||g[0]}"/>` : `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(5+rand()*8).toFixed(1)}" ry="${(3+rand()*4).toFixed(1)}" fill="${a.swirl}" opacity=".75"/>`; }
  } else if (a.k === "cake") {
    s += `<circle cx="100" cy="104" r="88" fill="#000" opacity=".08"/><circle cx="100" cy="100" r="88" fill="#fdfdfb"/><circle cx="100" cy="100" r="70" fill="${a.base}"/><circle cx="100" cy="100" r="70" fill="none" stroke="${a.swirl}" stroke-width="5"/>`;
    if (a.pizza) { for (let i=0;i<9;i++){ const ang=rand()*6.283,d=rand()*48; s += `<ellipse cx="${(100+Math.cos(ang)*d).toFixed(1)}" cy="${(100+Math.sin(ang)*d).toFixed(1)}" rx="11" ry="9" fill="#f6efdc"/>`; } for (let i=0;i<6;i++){ const ang=rand()*6.283,d=rand()*50; s += `<ellipse cx="${(100+Math.cos(ang)*d).toFixed(1)}" cy="${(100+Math.sin(ang)*d).toFixed(1)}" rx="6" ry="3" fill="#2e7d32"/>`; } }
    else if (a.quiche) { for (let i=0;i<22;i++){ const ang=rand()*6.283,d=Math.sqrt(rand())*58; s += `<rect x="${(100+Math.cos(ang)*d).toFixed(1)}" y="${(100+Math.sin(ang)*d).toFixed(1)}" width="7" height="5" rx="2" fill="${g[0]}"/>`; } }
    else if (a.sugar) { for (let i=0;i<120;i++){ const ang=rand()*6.283,d=Math.sqrt(rand())*62; s += `<circle cx="${(100+Math.cos(ang)*d).toFixed(1)}" cy="${(100+Math.sin(ang)*d).toFixed(1)}" r="1.2" fill="#f5f0e6" opacity=".85"/>`; } s += `<path d="M100 100 L170 100 A70 70 0 0 1 149 150 Z" fill="#2b1608"/><path d="M100 100 L170 100" stroke="#fdfdfb" stroke-width="2"/>`; }
    else { for (let ring=0;ring<2;ring++){ const rr=ring?24:50,n=ring?7:14; for (let i=0;i<n;i++){ const ang=i/n*6.283,x=100+Math.cos(ang)*rr,y=100+Math.sin(ang)*rr; s += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${ring?9:13}" ry="5" transform="rotate(${(ang*57.3+90).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${g[0]}" stroke="#c98a2e" stroke-width="1.5"/>`; } } }
  } else if (a.k === "jar") {
    s += `<ellipse cx="100" cy="182" rx="56" ry="8" fill="#000" opacity=".1"/><path d="M52 60 h96 v100 q0 20 -20 20 h-56 q-20 0 -20 -20z" fill="#eef4f7" stroke="#cfdbe2" stroke-width="3"/><path d="M58 84 h84 v74 q0 16 -16 16 h-52 q-16 0 -16 -16z" fill="${a.base}"/><path d="M58 84 q21 10 42 0 q21 -10 42 0" fill="none" stroke="${a.swirl}" stroke-width="5"/><rect x="46" y="44" width="108" height="20" rx="6" fill="#e5533d"/><path d="M46 52 h108" stroke="#fff" stroke-width="2" stroke-dasharray="6 6" opacity=".8"/>`;
  } else if (a.k === "buns") {
    s += `<rect x="14" y="30" width="172" height="146" rx="18" fill="#000" opacity=".08"/><rect x="12" y="24" width="176" height="146" rx="18" fill="#3a4a52"/>`;
    if (a.loaf) { s += `<rect x="34" y="62" width="132" height="76" rx="${a.crust?38:16}" fill="${a.base}"/>`; for (let i=0;i<4;i++) s += `<path d="M${62+i*26} 76 l14 44" stroke="${a.crust?g[0]:a.swirl}" stroke-width="5" stroke-linecap="round"/>`; }
    else if (a.braid) { for (let i=0;i<5;i++){ const x=40+i*28; s += `<ellipse cx="${x}" cy="${i%2?88:110}" rx="24" ry="22" fill="${a.base}"/><ellipse cx="${x-4}" cy="${(i%2?88:110)-6}" rx="13" ry="8" fill="${a.swirl}"/>`; } }
    else for (let r2=0;r2<3;r2++) for (let c2=0;c2<4;c2++){ const x=42+c2*39,y=56+r2*42; s += `<ellipse cx="${x}" cy="${y}" rx="22" ry="20" fill="${a.base}"/><ellipse cx="${x-4}" cy="${y-5}" rx="13" ry="9" fill="${a.swirl}" opacity=".85"/><circle cx="${x+6}" cy="${y+6}" r="1.6" fill="${g[0]}"/>`; }
  } else if (a.k === "glass") {
    s += `<ellipse cx="100" cy="184" rx="50" ry="7" fill="#000" opacity=".1"/>`; const L = a.layers || ["#fbfaf5"]; const h = 110/L.length;
    L.forEach((c,i) => { s += `<rect x="58" y="${(66+i*h).toFixed(1)}" width="84" height="${(h+1).toFixed(1)}" fill="${c}"/>`; });
    s += `<rect x="58" y="56" width="84" height="12" fill="${a.top||"#8b5a2b"}"/>`; for (let i=0;i<10;i++) s += `<circle cx="${(62+rand()*76).toFixed(1)}" cy="${(54+rand()*6).toFixed(1)}" r="${(2+rand()*3).toFixed(1)}" fill="#a8743c"/>`;
    s += `<path d="M54 40 v134 q0 8 8 8 h76 q8 0 8 -8 v-134" fill="none" stroke="#cfdbe2" stroke-width="4"/><path d="M66 50 v116" stroke="#fff" stroke-width="4" opacity=".5" stroke-linecap="round"/>`;
  }
  return s + `</svg>`;
}

/* ---------- Normalisation d'une recette ---------- */
function normalize(r, src){
  const o = {...r};
  o.src = o.src || src;
  o.t = String(o.t || o.titre || "Recette sans nom").trim();
  o.id = String(o.id || (src === "claude" ? "c-" : "u-") + slug(o.t));
  o.c = CATS[o.c] ? o.c : guessCat(o.c || o.categorie) || "plat";
  o.ing = Array.isArray(o.ing) ? o.ing.map(String).filter(Boolean) : [];
  o.st = Array.isArray(o.st) ? o.st.map(String).filter(Boolean) : [];
  o.prep = parseMin(o.prep); o.cook = parseMin(o.cook); o.rest = parseMin(o.rest);
  o.time = (o.prep + o.cook + o.rest) ? dur(o.prep + o.cook + o.rest) : (o.time || "");
  o.lvl = o.lvl || "Facile";
  o.pour = o.pour || "4 personnes";
  return o;
}
function guessCat(v){
  if (!v) return null; const n = norm(v);
  for (const [k, c] of Object.entries(CATS)) if (n === k || n.includes(norm(c.name)) || norm(c.name).includes(n)) return k;
  if (/porc/.test(n)) return "porc"; if (/sauce/.test(n)) return "sauce"; if (/dessert|gateau|sucre/.test(n)) return "dessert";
  if (/entree|soupe|veloute/.test(n)) return "entree"; if (/pain|boulang|brioche/.test(n)) return "boulange";
  if (/soupe|veloute|potage|bouillon/.test(n)) return "soupe"; if (/leger|light|minceur/.test(n)) return "leger"; if (/apero/.test(n)) return "apero"; if (/noel/.test(n)) return "noel"; if (/express|rapide/.test(n)) return "express";
  if (/plat/.test(n)) return "plat"; return null;
}
function rebuild(){
  const map = new Map();
  for (const r of S.ebook) map.set(r.id, r);
  for (const r of S.claude) map.set(r.id, r);
  for (const r of S.mine) map.set(r.id, {...(map.get(r.id) || {}), ...r});
  ALL = [...map.values()].filter(r => !r.hidden).sort((a,b) => ORDER.indexOf(a.c) - ORDER.indexOf(b.c));
  $("#count").textContent = ALL.length + " recettes au robot";
}

S.ebook = E.recipes.map(r => normalize({...r, src: "ebook"}, "ebook"));

/* ---------- Liste ---------- */
function renderChips(){
  const items = [["tout","Tout"],["fav",SPEC.fav],["mine",SPEC.mine],["claude",SPEC.claude], ...ORDER.map(k => [k, CATS[k].name]), ["pommes","Spécial pommes"],["nutella","Spécial Nutella"]];
  $("#chips").innerHTML = items.map(([k,l]) => `<button class="chip k-${k}" data-f="${k}" aria-pressed="${S.filter===k}">${esc(l)}</button>`).join("");
}
const isSoup = r => r.c === "soupe" || (/^(soupe|velouté|bouillon|potage|gaspacho|crème de légumes)/i.test(r.t));
function matches(r){
  const f = S.filter;
  if (f === "soupe" && !isSoup(r)) return false;
  if (f === "fav" && !S.favs.has(r.id)) return false;
  if (f === "mine" && !(r.src === "mine" || r.edited)) return false;
  if (f === "claude" && r.src !== "claude") return false;
  if (CATS[f] && f !== "soupe" && r.c !== f) return false;
  if (f === "pommes" && !(r.c === "dessert" && /pomme/i.test(r.t + r.ing.join(" ")))) return false;
  if (f === "nutella" && !/nutella/i.test(r.t)) return false;
  if (S.q) { const hay = norm(r.t + " " + r.ing.join(" ") + " " + (r.intro||"")); if (!norm(S.q).split(/\s+/).every(w => hay.includes(w))) return false; }
  return true;
}
function cardHTML(r){
  const th = S.thumbs[r.id] || r.img;
  const tag = r.src === "claude" ? `<span class="tag claude">${S.seen.has(r.id) ? "Claude" : "Nouveau ✨"}</span>` : r.src === "mine" ? `<span class="tag mine">Ma recette</span>` : "";
  return `<button class="card k-${r.c}" data-id="${esc(r.id)}"><div class="art">${tag}<span class="badge">${esc(r.time||"")}</span>${art(r)}${th ? `<img src="${th}" alt="" loading="lazy" onerror="this.remove()">` : ""}${S.favs.has(r.id) ? `<span class="heart">♥</span>` : ""}</div><div class="txt"><h3>${esc(r.t)}</h3><span class="meta">${esc(r.acc ? "Avec " + r.acc : [r.lvl, r.kcal].filter(Boolean).join(" · "))}</span></div></button>`;
}
function renderMain(){
  const list = ALL.filter(matches);
  if (!list.length) {
    const msg = S.filter === "fav" ? "Touchez ♡ sur une recette pour la retrouver ici." : S.filter === "mine" ? "Touchez ＋ Ajouter pour créer votre première recette." : S.filter === "claude" ? "Demandez une recette à Claude : elle apparaîtra ici automatiquement." : "Aucune recette ne correspond.";
    $("#main").innerHTML = `<div class="empty wrap"><b>🥄</b>${msg}</div>`; return;
  }
  const groups = S.filter === "soupe" ? [["soupe", list]] : ORDER.map(k => [k, list.filter(r => r.c === k)]).filter(([,l]) => l.length);
  $("#main").innerHTML = groups.map(([k, l]) => `<section class="cat wrap k-${k}"><div class="cat-head"><h2>${esc(CATS[k].name)}</h2><span>${l.length}</span></div><div class="grid">${l.map(cardHTML).join("")}</div></section>`).join("");
}
const render = () => { renderChips(); renderMain(); };

/* ---------- Pile de fenêtres (le bouton retour Android les ferme) ---------- */
const stack = [];
function openSheet(el){ el.style.zIndex = 30 + stack.length; el.hidden = false; el.scrollTop = 0; document.body.style.overflow = "hidden"; stack.push(el); history.pushState({sheet: stack.length}, ""); }
function hideTop(){ const el = stack.pop(); if (!el) return; el.hidden = true; if (el.id === "detail") { clearTimers(); releaseWake(); } if (!stack.length) document.body.style.overflow = ""; }
let waiters = [];
function goBack(n){
  if (!n) return Promise.resolve();
  return new Promise(res => {
    const want = stack.length - n;
    const done = () => { while (stack.length > want) hideTop(); res(); };
    waiters.push(done); history.go(-n);
    setTimeout(() => { if (waiters.includes(done)) { waiters = waiters.filter(w => w !== done); done(); } }, 400);
  });
}
const closeSheet = () => goBack(stack.length ? 1 : 0);
const closeAll = () => goBack(stack.length);
window.addEventListener("popstate", e => {
  const target = (e.state && e.state.sheet) || 0;
  while (stack.length > target) hideTop();
  const w = waiters; waiters = []; w.forEach(f => f());
});

/* ---------- Fiche recette ---------- */
let cur = null, curPhotos = [], curIdx = 0, factor = 1;
/* État de la fiche ouverte, gardé quand la fiche se redessine (portions, favori, photo…) */
let TS = {}, tick = null, chk = new Set(), doneSt = new Set();
function baseServings(r){ const m = String(r.pour || "").match(/(\d+)/); return m ? +m[1] : 0; }
function fracFmt(x){
  if (x >= 20) return String(Math.round(x));
  if (x >= 10) return String(Math.round(x * 2) / 2).replace(".", ",");
  const w = Math.floor(x), f = x - w, F = [[0,""],[.25,"¼"],[1/3,"⅓"],[.5,"½"],[2/3,"⅔"],[.75,"¾"],[1,""]];
  let best = F[0]; for (const p of F) if (Math.abs(f - p[0]) < Math.abs(f - best[0])) best = p;
  const W = best[0] === 1 ? w + 1 : w;
  return (W ? String(W) : "") + (best[1] ? (W ? " " : "") + best[1] : "") || "0";
}
function scaleTxt(s, k){
  if (k === 1) return s;
  return s.replace(/(^|[\s(+])(\d+(?:[.,]\d+)?(?:\/\d+)?)(?=[\s)]|$|[a-zA-Zàé])/g, (m, pre, num) => {
    let v = num.includes("/") ? (+num.split("/")[0] / +num.split("/")[1]) : +num.replace(",", ".");
    if (!isFinite(v)) return m; return pre + fracFmt(v * k);
  });
}
async function openRecipe(id, keepFactor){
  const r = ALL.find(x => x.id === id); if (!r) return;
  if (!cur || cur.id !== r.id) { clearTimers(); chk = new Set(); doneSt = new Set(); }
  cur = r; if (!keepFactor) factor = 1;
  curPhotos = (await DB.get("photos", r.id)) || []; curIdx = 0;
  if (r.src === "claude" && !S.seen.has(r.id)) { S.seen.add(r.id); DB.put("kv", [...S.seen], "seen"); }
  drawRecipe();
  if ($("#detail").hidden) openSheet($("#detail"));
}
function drawRecipe(){
  const r = cur, c = CATS[r.c], fav = S.favs.has(r.id), n = baseServings(r), k = factor;
  const photo = curPhotos[curIdx] || r.img, ownPhoto = !!curPhotos[curIdx];
  const kitCodes = [...new Set((r.ac || "").replace(/P/g, "LB").split(""))].filter(x => x && x !== "H" && KIT[x]);
  const D = $("#detail");
  D.className = "sheet k-" + r.c;
  D.innerHTML = `<div class="wrap">
  <div class="sheet-bar"><button class="round" data-act="close" aria-label="Fermer">✕</button><h2></h2>
    <button class="round light ${fav ? "fav-on" : ""}" data-act="fav" aria-label="${fav ? "Retirer des favoris" : "Ajouter aux favoris"}">${fav ? "♥" : "♡"}</button>
    <button class="round light" data-act="edit" aria-label="Modifier">✎</button></div>
  <div class="d-top">
    <div><div class="d-art">${art(r)}${photo ? `<img src="${photo}" alt="Photo : ${esc(r.t)}" onerror="this.remove()">` : ""}</div>
      ${!ownPhoto && photo && (window.CREDITS||{})[r.id] ? `<p class="credit">Photo : ${esc(CREDITS[r.id].a)} · <a href="${esc(CREDITS[r.id].u)}" target="_blank" rel="noopener">${esc(CREDITS[r.id].l)}</a></p>` : ""}
      ${curPhotos.length > 1 ? `<div class="gal">${curPhotos.map((p,i) => `<button data-act="ph" data-i="${i}" class="${i===curIdx?"on":""}" aria-label="Photo ${i+1}"><img src="${p}" alt=""></button>`).join("")}</div>` : ""}
    </div>
    <div class="d-head">
      <div class="eyebrow">${esc(c.name)}${r.src === "claude" ? " · ajoutée par Claude" : r.src === "mine" ? " · ma recette" : r.edited ? " · modifiée" : ""}</div>
      <h1 id="d-title">${esc(r.t)}</h1>
      ${r.intro ? `<p class="intro">${esc(r.intro)}</p>` : ""}
      ${r.acc ? `<p class="accord"><strong>Se marie avec :</strong> ${esc(r.acc)}</p>` : ""}
      <div class="facts">
        <div class="fact"><span>Préparation</span><b>${dur(r.prep)}</b></div>
        <div class="fact"><span>Cuisson</span><b>${r.cook ? dur(r.cook) : "Aucune"}</b></div>
        <div class="fact"><span>Repos</span><b>${r.rest ? dur(r.rest) : "Aucun"}</b></div>
        <div class="fact"><span>Total</span><b>${esc(r.time || "—")}</b></div>
        ${r.temp ? `<div class="fact wide"><span>Température</span><b>${esc(r.temp)}</b></div>` : ""}
        ${r.kcal ? `<div class="fact wide"><span>Calories (estimation)</span><b>${esc(r.kcal)}</b></div>` : ""}
        <div class="fact"><span>Niveau</span><b>${esc(r.lvl)}</b></div>
        <div class="fact"><span>Quantité</span><b>${esc(r.pour)}</b></div>
      </div>
      <div class="actions">
        <label class="btn ghost">📷 ${curPhotos.length ? "Ajouter une photo" : "Ajouter ma photo"}<input type="file" accept="image/*" data-act="addphoto" multiple></label>
        ${ownPhoto ? `<button class="btn ghost" data-act="rmphoto">Retirer cette photo</button>` : ""}
        <button class="btn ${wake ? "wake-on" : ""}" data-act="wake">💡 Écran allumé</button>
        <button class="btn" data-act="share">↗ Partager</button>
      </div>
    </div>
  </div>
  <div class="d-body">
    <div>
      ${kitCodes.length ? `<div class="kit"><h3>Accessoires</h3>${kitCodes.map(x => `<span class="tool t-${x}">${esc(KIT[x])}</span>`).join("")}<span class="tool t-S">${esc(KIT.S || "🥄 Spatule")}</span></div>` : ""}
      <h3>Ingrédients</h3>
      ${n ? `<div class="portions" style="margin-bottom:10px"><button data-act="less" aria-label="Moins">−</button><b>${Math.round(n*k*10)/10} ${esc(String(r.pour).replace(/^[^\d]*\d+\s*/, "") || "pers.")}</b><button data-act="more" aria-label="Plus">+</button></div>` : ""}
      <ul class="ing">${r.ing.map((x,i) => `<li><label><input type="checkbox" data-ing="${i}" ${chk.has(i) ? "checked" : ""}><span>${esc(scaleTxt(x, k))}</span></label></li>`).join("")}</ul>
    </div>
    <div>
      <h3>Préparation</h3>
      ${k !== 1 ? `<p class="help" style="margin:0 0 12px">Quantités recalculées : les temps du robot restent indicatifs, surveillez la cuisson.</p>` : ""}
      <ol class="steps">${r.st.map((x,i) => { const s = stepSecs(x), a = (r.ac || "")[i]; return `<li data-st="${i}" class="${doneSt.has(i) ? "done" : ""}">${a && TOOLS[a] ? `<span class="tool t-${a}">${esc(TOOLS[a])}</span>` : ""}${chipsTxt(x)}${s ? `<br>${timerBtn(i, s)}` : ""}</li>`; }).join("")}</ol>
      ${r.tip ? `<p class="astuce"><strong>L'astuce :</strong> ${esc(r.tip)}</p>` : ""}
      <div class="note-box"><strong>📝 Mes notes</strong><textarea data-act="note" placeholder="Ex. : un peu moins de sel la prochaine fois…">${esc(S.notes[r.id] || "")}</textarea></div>
    </div>
  </div></div>`;
}
$("#detail").addEventListener("click", async e => {
  const b = e.target.closest("[data-act]");
  const tm = e.target.closest(".timer");
  if (tm) return startTimer(+tm.dataset.i, +tm.dataset.s);
  const li = e.target.closest(".steps li"); if (li && !b) { const i = +li.dataset.st; doneSt.has(i) ? doneSt.delete(i) : doneSt.add(i); li.classList.toggle("done", doneSt.has(i)); return; }
  if (!b) return;
  const act = b.dataset.act;
  if (act === "close") { if (Object.values(TS).some(t => t.end) && !confirm("Un minuteur est en cours. Fermer la recette quand même ?")) return; closeSheet(); }
  else if (act === "fav") { S.favs.has(cur.id) ? S.favs.delete(cur.id) : S.favs.add(cur.id); await DB.put("kv", [...S.favs], "favs"); markDirty("favs"); drawRecipe(); renderMain(); toast(S.favs.has(cur.id) ? "Ajoutée aux favoris ♥" : "Retirée des favoris"); }
  else if (act === "edit") openEditor(cur);
  else if (act === "ph") { curIdx = +b.dataset.i; drawRecipe(); }
  else if (act === "rmphoto") { if (!confirm("Retirer cette photo ?")) return; curPhotos.splice(curIdx, 1); curIdx = 0; await savePhotos(cur.id, curPhotos); drawRecipe(); renderMain(); }
  else if (act === "less" || act === "more") { const n = baseServings(cur); const now = Math.round(n * factor); const nx = Math.max(1, now + (act === "more" ? 1 : -1)); factor = nx / n; drawRecipe(); }
  else if (act === "wake") toggleWake(b);
  else if (act === "share") shareRecipe(cur);
});
$("#detail").addEventListener("change", async e => {
  if (e.target.dataset.ing !== undefined) { const i = +e.target.dataset.ing; e.target.checked ? chk.add(i) : chk.delete(i); return; }
  if (e.target.dataset.act === "addphoto" && e.target.files.length) {
    toast("Ajout de la photo…");
    for (const f of e.target.files) curPhotos.push(await resizeImg(f, 1400, .82));
    curIdx = curPhotos.length - 1; await savePhotos(cur.id, curPhotos); drawRecipe(); renderMain(); toast("Photo enregistrée 📷");
  }
});
$("#detail").addEventListener("input", e => {
  if (e.target.dataset.act === "note") { S.notes[cur.id] = e.target.value; clearTimeout(drawRecipe.nt); drawRecipe.nt = setTimeout(() => { DB.put("kv", S.notes, "notes"); markDirty("notes"); }, 400); }
});

/* Photos */
function resizeImg(file, max, q){
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)); const cv = document.createElement("canvas"); cv.width = Math.round(img.width*k); cv.height = Math.round(img.height*k); cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); res(cv.toDataURL("image/jpeg", q)); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("Image illisible")); };
    img.src = url;
  });
}
function thumbOf(dataUrl){
  return new Promise(res => { const img = new Image(); img.onload = () => { const k = Math.min(1, 480 / Math.max(img.width, img.height)); const cv = document.createElement("canvas"); cv.width = Math.round(img.width*k); cv.height = Math.round(img.height*k); cv.getContext("2d").drawImage(img,0,0,cv.width,cv.height); res(cv.toDataURL("image/jpeg", .72)); }; img.onerror = () => res(null); img.src = dataUrl; });
}
async function savePhotos(id, list, silent){
  if (!silent) markDirty("ph_" + id);
  if (list.length) { await DB.put("photos", list, id); const t = await thumbOf(list[0]); S.thumbs[id] = t; await DB.put("thumbs", t, id); }
  else { await DB.del("photos", id); await DB.del("thumbs", id); delete S.thumbs[id]; }
}

/* Minuteurs */
let actx;
function beep(){
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); [0, .35, .7].forEach(t => { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 880; o.connect(g); g.connect(actx.destination); g.gain.setValueAtTime(.25, actx.currentTime + t); g.gain.exponentialRampToValueAtTime(.001, actx.currentTime + t + .3); o.start(actx.currentTime + t); o.stop(actx.currentTime + t + .3); }); } catch (e) {}
  try { navigator.vibrate && navigator.vibrate([300, 150, 300, 150, 300]); } catch (e) {}
}
function timerBtn(i, s){
  const t = TS[i];
  if (!t) return `<button class="timer" data-i="${i}" data-s="${s}">▶ Minuteur ${fmtS(s)}</button>`;
  if (t.ok) return `<button class="timer ok" data-i="${i}" data-s="${s}">✓ C'est prêt ! (relancer)</button>`;
  if (t.end) return `<button class="timer run" data-i="${i}" data-s="${s}">⏸ ${fmtS(Math.max(0, Math.round((t.end - Date.now()) / 1000)))}</button>`;
  return `<button class="timer" data-i="${i}" data-s="${s}">▶ Reprendre ${fmtS(t.left)}</button>`;
}
function startTimer(i, s){
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) {}
  const t = TS[i];
  if (t && t.end) TS[i] = {left: Math.max(1, Math.round((t.end - Date.now()) / 1000))};      // pause
  else TS[i] = {end: Date.now() + ((t && !t.ok && t.left) || s) * 1000};                      // départ / reprise / relance
  paintTimers();
  if (!tick) tick = setInterval(paintTimers, 500);
}
function paintTimers(){
  let running = false;
  for (const [i, t] of Object.entries(TS)) {
    if (t.end && t.end <= Date.now()) { TS[i] = {ok: true}; beep(); toast("⏰ Minuteur terminé : " + (cur ? cur.t : "")); }
    if (TS[i].end) running = true;
    const btn = document.querySelector(`#detail .timer[data-i="${i}"]`);
    if (btn) btn.outerHTML = timerBtn(i, +btn.dataset.s);
  }
  if (!running && tick) { clearInterval(tick); tick = null; }
}
function clearTimers(){ TS = {}; if (tick) { clearInterval(tick); tick = null; } }

/* Écran toujours allumé */
let wake = null;
async function toggleWake(b){
  if (wantWake) { releaseWake(); b.classList.remove("wake-on"); toast("L'écran peut de nouveau se mettre en veille"); return; }
  try { await acquireWake(); b.classList.add("wake-on"); toast("L'écran reste allumé pendant la recette 💡"); }
  catch (e) { toast("Votre appareil ne permet pas de garder l'écran allumé"); }
}
let wantWake = false;
async function acquireWake(){ wantWake = true; const w = await navigator.wakeLock.request("screen"); wake = w; w.addEventListener("release", () => { if (wake === w) wake = null; }); }
function releaseWake(){ wantWake = false; if (wake) { const w = wake; wake = null; w.release().catch(() => {}); } }

function recipeText(r){
  return `${r.t}\n${r.intro ? r.intro + "\n" : ""}\nPour : ${r.pour} · ${r.time || ""} · ${r.lvl}\n\nIngrédients :\n${r.ing.map(x => "- " + x).join("\n")}\n\nÉtapes :\n${r.st.map((x,i) => `${i+1}. ${x.replace(/\{([^}]+)\}/g, (m, y) => "[" + y.split("|").join(" · ") + "]")}`).join("\n")}${r.tip ? "\n\nAstuce : " + r.tip : ""}\n\n— Ça mijote au robot`;
}
async function shareRecipe(r){
  const text = recipeText(r);
  try { if (navigator.share) { await navigator.share({title: r.t, text}); return; } } catch (e) { if (e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); toast("Recette copiée, collez-la où vous voulez"); } catch (e) { toast("Partage impossible sur cet appareil"); }
}

/* ---------- Éditeur ---------- */
let edPhotos = [], edRecipe = null;
async function openEditor(r){
  edRecipe = r || null;
  edPhotos = r ? ((await DB.get("photos", r.id)) || []).slice() : [];
  const v = r || {c: S.filter && CATS[S.filter] ? S.filter : "plat", pour: "4 personnes", lvl: "Facile", ing: [], st: []};
  const X = $("#editor");
  X.innerHTML = `<div class="wrap">
  <div class="sheet-bar"><button class="round" data-act="close" aria-label="Annuler">✕</button><h2>${r ? "Modifier la recette" : "Nouvelle recette"}</h2><button class="btn primary" data-act="save">Enregistrer</button></div>
  <form class="form" id="ed-form" onsubmit="return false">
    <div class="field"><span>Photos</span><div class="ph-list" id="ed-ph"></div></div>
    <label class="field"><span>Nom de la recette *</span><input name="t" required value="${esc(v.t || "")}" placeholder="Ex. : Velouté de butternut"></label>
    <div class="row">
      <label class="field"><span>Catégorie</span><select name="c">${ORDER.map(k => `<option value="${k}" ${v.c===k?"selected":""}>${esc(CATS[k].name)}</option>`).join("")}</select></label>
      <label class="field"><span>Niveau</span><select name="lvl">${["Très facile","Facile","Moyen","Difficile"].map(x => `<option ${v.lvl===x?"selected":""}>${x}</option>`).join("")}</select></label>
    </div>
    <div class="row r3">
      <label class="field"><span>Préparation (min)</span><input name="prep" type="number" inputmode="numeric" min="0" value="${v.prep || ""}"></label>
      <label class="field"><span>Cuisson (min)</span><input name="cook" type="number" inputmode="numeric" min="0" value="${v.cook || ""}"></label>
      <label class="field"><span>Repos (min)</span><input name="rest" type="number" inputmode="numeric" min="0" value="${v.rest || ""}"></label>
    </div>
    <div class="row r3">
      <label class="field"><span>Pour</span><input name="pour" value="${esc(v.pour || "")}" placeholder="4 personnes"></label>
      <label class="field"><span>Température</span><input name="temp" value="${esc(v.temp || "")}" placeholder="Robot 100 °C"></label>
      <label class="field"><span>Calories</span><input name="kcal" value="${esc(v.kcal || "")}" placeholder="350 kcal / part"></label>
    </div>
    <label class="field"><span>Présentation</span><input name="intro" value="${esc(v.intro || "")}" placeholder="Une phrase pour donner envie"></label>
    <label class="field"><span>Ingrédients</span><small>Un ingrédient par ligne.</small><textarea name="ing" rows="7" placeholder="800 g de potiron&#10;1 oignon&#10;600 ml d'eau">${esc(v.ing.join("\n"))}</textarea></label>
    <label class="field"><span>Étapes</span><small>Une étape par ligne. Réglages du robot entre accolades : <span class="mono">{5 s|vit. 5}</span> ou <span class="mono">{20 min|100 °C|vit. 1|↺}</span>. Un minuteur apparaît automatiquement.</small><textarea name="st" rows="8" placeholder="Hachez l'oignon {5 s|vit. 5}.&#10;Ajoutez le reste et cuisez {25 min|100 °C|vit. 1}.">${esc(v.st.join("\n"))}</textarea></label>
    <label class="field"><span>Se marie avec</span><input name="acc" value="${esc(v.acc || "")}" placeholder="Facultatif"></label>
    <label class="field"><span>Astuce</span><textarea name="tip" rows="2" style="min-height:60px">${esc(v.tip || "")}</textarea></label>
    ${r ? (r.src === "mine" ? `<button class="btn danger" data-act="delete">🗑 Supprimer cette recette</button>` : r.edited ? `<button class="btn danger" data-act="restore">↺ Revenir à la recette d'origine</button>` : `<p class="help">Vos modifications sont gardées sur cet appareil ; vous pourrez toujours revenir à la recette d'origine.</p>`) : ""}
    <button class="btn primary" data-act="save">Enregistrer la recette</button>
  </form></div>`;
  drawEdPhotos();
  openSheet(X);
}
function drawEdPhotos(){
  $("#ed-ph").innerHTML = edPhotos.map((p,i) => `<div class="ph"><img src="${p}" alt=""><button data-act="rmp" data-i="${i}" aria-label="Retirer">✕</button></div>`).join("") + `<label class="ph addph">📷<br>Ajouter<input type="file" accept="image/*" multiple data-act="addp"></label>`;
}
$("#editor").addEventListener("change", async e => {
  if (e.target.dataset.act !== "addp") return;
  for (const f of e.target.files) edPhotos.push(await resizeImg(f, 1400, .82));
  drawEdPhotos();
});
$("#editor").addEventListener("click", async e => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const act = b.dataset.act;
  if (act === "close") closeSheet();
  else if (act === "rmp") { edPhotos.splice(+b.dataset.i, 1); drawEdPhotos(); }
  else if (act === "delete") { if (!confirm("Supprimer définitivement cette recette et ses photos ?")) return; await DB.del("recipes", edRecipe.id); markDirty("r_" + edRecipe.id); await savePhotos(edRecipe.id, []); await loadMine(); afterEditClose(null); toast("Recette supprimée"); }
  else if (act === "restore") { if (!confirm("Effacer vos modifications et revenir à la recette d'origine ?")) return; await DB.del("recipes", edRecipe.id); markDirty("r_" + edRecipe.id); await loadMine(); afterEditClose(edRecipe.id); toast("Recette d'origine restaurée"); }
  else if (act === "save") {
    const f = new FormData($("#ed-form")); const g = k => String(f.get(k) || "").trim();
    if (!g("t")) { toast("Donnez un nom à la recette"); $("#ed-form [name=t]").focus(); return; }
    const lines = k => g(k).split(/\n+/).map(x => x.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim()).filter(Boolean);
    const data = {t: g("t"), c: g("c"), lvl: g("lvl"), prep: +g("prep") || 0, cook: +g("cook") || 0, rest: +g("rest") || 0, pour: g("pour") || "4 personnes", temp: g("temp"), kcal: g("kcal"), intro: g("intro"), ing: lines("ing"), st: lines("st"), acc: g("acc"), tip: g("tip")};
    let rec;
    if (edRecipe && edRecipe.src !== "mine") rec = normalize({...edRecipe, ...data, edited: true, src: edRecipe.src}, edRecipe.src);
    else rec = normalize({...(edRecipe || {}), ...data, id: edRecipe ? edRecipe.id : "u-" + Date.now().toString(36), src: "mine", created: edRecipe?.created || Date.now()}, "mine");
    await DB.put("recipes", rec); markDirty("r_" + rec.id);
    await savePhotos(rec.id, edPhotos);
    await loadMine();
    afterEditClose(rec.id);
    toast("Recette enregistrée ✔");
  }
});
async function afterEditClose(id){
  const fromDetail = stack.length > 1 && stack[stack.length - 2].id === "detail";
  await closeSheet();
  render();
  if (fromDetail) { if (id && ALL.some(r => r.id === id)) openRecipe(id, true); else await closeSheet(); }
  else if (id) openRecipe(id);
}

/* ---------- Import d'une recette (texte de Claude ou JSON) ---------- */
const PROMPT = `Donne-moi la recette de « [NOM DU PLAT] » pour le robot Monsieur Cuisine, pour 4 personnes, en français. Réponds uniquement avec la recette, exactement dans ce format :

Titre : …
Catégorie : (une parmi ${ORDER.map(k => CATS[k].name).join(", ")})
Pour : 4 personnes
Niveau : Très facile, Facile ou Moyen
Temps de préparation : … min
Temps de cuisson : … min
Temps de repos : … min
Température : (ex. Robot 100 °C)
Calories : (ex. 350 kcal / part)
Intro : (une phrase qui donne envie)
Ingrédients :
- …
Étapes :
1. … avec les réglages du robot entre accolades, par exemple {5 s|vit. 5} ou {20 min|100 °C|vit. 1|↺}
Astuce : …`;

function parseRecipeText(txt){
  txt = String(txt || "").trim();
  if (!txt) return [];
  // JSON (une recette, une liste, ou un fichier ajouts.json)
  if (/^[\[{]/.test(txt)) {
    try { const j = JSON.parse(txt); const arr = Array.isArray(j) ? j : j.recettes || j.recipes || [j]; return arr.map(x => normalize(x, "mine")); } catch (e) {}
  }
  const blocks = txt.split(/\n\s*(?:-{3,}|={3,}|\*{3,})\s*\n/).filter(b => b.trim());
  return blocks.map(parseOne).filter(r => r && (r.ing.length || r.st.length));
}
function parseOne(txt){
  const KEYS = [
    [/^(titre|nom|recette)$/, "t"], [/^categorie$/, "c"], [/^(pour|portions?|quantite|nombre de personnes)$/, "pour"],
    [/^(niveau|difficulte)$/, "lvl"], [/^(temps de preparation|preparation \(min\)|temps prep)$/, "prep"],
    [/^(temps de cuisson|cuisson)$/, "cook"], [/^(temps de repos|repos|pousse)$/, "rest"], [/^(temperature|mode de cuisson)$/, "temp"],
    [/^(calories|kcal)$/, "kcal"], [/^(intro|description|presentation)$/, "intro"], [/^(se marie avec|accompagnement|accords?)$/, "acc"],
    [/^ingredients?$/, "ing"], [/^(etapes|instructions|preparation|deroulement)$/, "st"], [/^(astuce|conseil|astuces)$/, "tip"],
  ];
  const r = {ing: [], st: []}; let list = null, firstLine = null;
  for (let raw of txt.split(/\n/)) {
    let line = raw.replace(/\*\*|__/g, "").replace(/^#+\s*/, "").trim();
    if (!line) continue;
    const m = line.match(/^([^:：]{2,40})\s*[:：]\s*(.*)$/);
    if (m) {
      const key = norm(m[1]).replace(/\s+/g, " ").trim();
      const hit = KEYS.find(([re]) => re.test(key));
      if (hit) {
        const f = hit[1], val = m[2].trim();
        if (f === "prep" && !val) { list = "st"; continue; }     // « Préparation : » suivi d'une liste = étapes
        if (f === "ing" || f === "st") { list = f; if (val) r[f].push(val); continue; }
        list = null;
        if (f === "prep" || f === "cook" || f === "rest") r[f] = parseMin(val); else r[f] = val;
        continue;
      }
    }
    if (list) { const item = line.replace(/^\s*(?:[-•*–]|\d+\s*[.)-])\s*/, "").trim(); if (item) r[list].push(item); continue; }
    if (!r.t && !firstLine) { firstLine = line; continue; }
    if (r.tip !== undefined && !list) r.tip += " " + line; else if (!r.intro) r.intro = line;
  }
  if (!r.t) r.t = firstLine || "Recette importée";
  if (r.lvl) r.lvl = r.lvl.replace(/\.$/, "");
  return normalize({...r, id: "u-" + Date.now().toString(36) + Math.random().toString(36).slice(2,5), created: Date.now()}, "mine");
}
function openImport(){
  const P = $("#panel");
  P.innerHTML = `<div class="wrap">
  <div class="sheet-bar"><button class="round" data-act="close" aria-label="Fermer">✕</button><h2>Importer</h2></div>
  <div class="form">
    <div class="card-box"><h3>📷 Ajouter des photos en lot</h3>
      <p>Choisissez plusieurs photos d'un coup dans votre galerie, puis indiquez pour chacune la recette qui va avec.</p>
      <label class="btn primary">📷 Choisir mes photos<input type="file" accept="image/*" multiple data-act="bulk"></label>
    </div>
    <div class="card-box"><h3>✨ Automatique</h3>
      <p>Demandez à Claude, dans Claude Code : <em>« Ajoute la recette de la tartiflette à mon appli Ça mijote »</em>. Claude l'ajoute au fichier de l'appli en ligne : elle apparaît ici toute seule au prochain lancement (ou en touchant ⟳ en haut).</p>
      <button class="btn dark" data-act="sync">⟳ Chercher les nouvelles recettes maintenant</button>
    </div>
    <div class="card-box"><h3>📋 Copier-coller depuis n'importe quel chat</h3>
      <ol class="steps-n"><li>Copiez la demande ci-dessous et collez-la dans Claude (application gratuite), en remplaçant [NOM DU PLAT].</li><li>Copiez la réponse de Claude.</li><li>Collez-la dans la case plus bas, puis touchez « Importer ».</li></ol>
      <div class="prompt">${esc(PROMPT)}</div>
      <button class="btn" data-act="copyprompt">📄 Copier la demande</button>
    </div>
    <label class="field"><span>Collez la recette ici</span><textarea id="imp-txt" rows="10" placeholder="Titre : …&#10;Ingrédients :&#10;- …&#10;Étapes :&#10;1. …"></textarea></label>
    <div class="actions"><button class="btn" data-act="paste">📥 Coller</button><button class="btn primary" data-act="import">Importer la recette</button></div>
    <p class="help">Plusieurs recettes d'un coup ? Séparez-les par une ligne <span class="mono">---</span>. Une recette importée devient « Ma recette » : vous pouvez ensuite la modifier et lui ajouter des photos.</p>
  </div></div>`;
  openSheet(P);
}
async function doImport(){
  const list = parseRecipeText($("#imp-txt").value);
  if (!list.length) { toast("Je n'ai pas reconnu de recette dans ce texte"); return; }
  for (const r of list) { r.src = "mine"; await DB.put("recipes", r); markDirty("r_" + r.id); }
  await loadMine(); await closeSheet();
  S.filter = "mine"; setNav("tout"); render(); if (list.length === 1) openRecipe(list[0].id); toast(list.length > 1 ? list.length + " recettes importées ✔" : "Recette importée ✔ Ajoutez-lui une photo !");
}

/* ---------- Plus : sauvegarde, installation ---------- */
function openPlus(){
  const P = $("#panel"), ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const mineN = S.mine.filter(r => r.src === "mine").length;
  P.innerHTML = `<div class="wrap">
  <div class="sheet-bar"><button class="round" data-act="close" aria-label="Fermer">✕</button><h2>Plus</h2></div>
  <div class="form">
    <div class="card-box"><h3>📲 Installer l'appli</h3>
      ${installEvt ? `<p>Ajoutez « Ça mijote » à votre écran d'accueil : elle s'ouvrira comme une vraie application, même sans internet.</p><button class="btn primary" data-act="install">Installer maintenant</button>` :
      ios ? `<p>Sur iPhone / iPad : ouvrez cette page dans <b>Safari</b>, touchez le bouton <b>Partager</b> (carré avec une flèche), puis <b>« Sur l'écran d'accueil »</b>.</p>` :
      `<p>Sur Android : dans Chrome, touchez le menu <b>⋮</b> puis <b>« Installer l'application »</b> ou <b>« Ajouter à l'écran d'accueil »</b>. Si l'appli est déjà installée, tout est bon.</p>`}
    </div>
    ${window.Sync ? window.Sync.card() : ""}
    <div class="card-box"><h3>📷 Ajouter des photos en lot</h3>
      <p>Choisissez plusieurs photos d'un coup dans votre galerie, puis indiquez pour chacune la recette qui va avec.</p>
      <label class="btn primary">📷 Choisir mes photos<input type="file" accept="image/*" multiple data-act="bulk"></label>
    </div>

    <div class="card-box"><h3>💾 Sauvegarder mes recettes et photos</h3>
      <p>Vos ${mineN} recette(s), photos, favoris et notes sont enregistrés sur cet appareil uniquement. Faites une sauvegarde de temps en temps, ou pour les transférer sur une tablette.</p>
      <div class="actions"><button class="btn dark" data-act="export">⬇ Exporter une sauvegarde</button><label class="btn">⬆ Restaurer une sauvegarde<input type="file" accept=".json,application/json" data-act="restore"></label></div>
    </div>
    <div class="card-box"><h3>ℹ️ À propos</h3>
      <p>${S.ebook.length} recettes de l'ebook, ${S.claude.length} ajoutée(s) par Claude, ${mineN} à vous. Application gratuite, sans compte ni publicité. Photos des recettes : Unsplash (licence Unsplash) et Wikimedia Commons (licences libres, photos recadrées). Elle fonctionne hors connexion une fois ouverte.</p>
      <details class="credits"><summary>Crédits des photos</summary><ul>${Object.entries(window.CREDITS||{}).map(([id,c]) => { const r = ALL.find(x => x.id === id); return r ? `<li>${esc(r.t)} : ${esc(c.a)}, <a href="${esc(c.u)}" target="_blank" rel="noopener">${esc(c.l)}</a></li>` : ""; }).join("")}</ul></details>
    </div>
  </div></div>`;
  openSheet(P);
}
async function exportBackup(){
  toast("Préparation de la sauvegarde…");
  const data = {app: "ca-mijote", v: 1, date: new Date().toISOString(), recipes: await DB.all("recipes"), photos: Object.fromEntries(await DB.entries("photos")), favs: [...S.favs], notes: S.notes};
  const blob = new Blob([JSON.stringify(data)], {type: "application/json"});
  const name = `ca-mijote-sauvegarde-${new Date().toISOString().slice(0,10)}.json`;
  try { const file = new File([blob], name, {type: "application/json"}); if (navigator.canShare && navigator.canShare({files: [file]})) { await navigator.share({files: [file], title: "Sauvegarde Ça mijote"}); return; } } catch (e) { if (e.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
async function restoreBackup(file){
  try {
    const d = JSON.parse(await file.text());
    if (d.app !== "ca-mijote") throw new Error("format");
    for (const r of d.recipes || []) await DB.put("recipes", r);
    for (const [id, list] of Object.entries(d.photos || {})) await savePhotos(id, list);
    (d.favs || []).forEach(x => S.favs.add(x)); await DB.put("kv", [...S.favs], "favs");
    Object.assign(S.notes, d.notes || {}); await DB.put("kv", S.notes, "notes");
    if (window.Sync) await window.Sync.markAll();
    await loadMine(); await closeSheet(); render(); toast("Sauvegarde restaurée ✔");
  } catch (e) { toast("Ce fichier n'est pas une sauvegarde Ça mijote"); }
}
$("#panel").addEventListener("click", async e => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const a = b.dataset.act;
  if (a === "close") closeSheet();
  else if (a === "sync") { await syncClaude(true); }
  else if (a === "copyprompt") { try { await navigator.clipboard.writeText(PROMPT); toast("Demande copiée ✔"); } catch (er) { toast("Sélectionnez le texte et copiez-le à la main"); } }
  else if (a === "paste") { try { $("#imp-txt").value = await navigator.clipboard.readText(); } catch (er) { toast("Appuyez longuement dans la case puis « Coller »"); } }
  else if (a === "import") doImport();
  else if (a === "export") exportBackup();
  else if (a === "install" && installEvt) { installEvt.prompt(); installEvt = null; }
});
$("#panel").addEventListener("change", e => {
  if (e.target.dataset.act === "restore" && e.target.files[0]) restoreBackup(e.target.files[0]);
  if (e.target.dataset.act === "bulk" && e.target.files.length) { openBulk([...e.target.files]); e.target.value = ""; }
});

/* ---------- Photos en lot ---------- */
let bulk = [];
function guessRecipe(name){
  const w = norm(name.replace(/\.[a-z0-9]+$/i, "")).split(/[^a-z0-9]+/).filter(x => x.length > 3 && !/^(img|dsc|photo|image|pxl|\d+)$/.test(x));
  if (!w.length) return "";
  let best = "", score = 0;
  for (const r of ALL) { const t = norm(r.t); const n = w.filter(x => t.includes(x)).length; if (n > score) { score = n; best = r.id; } }
  return best;
}
function recipeOptions(sel){
  return `<option value="">— Choisir la recette —</option>` + ORDER.map(k => {
    const l = ALL.filter(r => r.c === k).sort((a, b) => a.t.localeCompare(b.t, "fr"));
    return l.length ? `<optgroup label="${esc(CATS[k].name)}">${l.map(r => `<option value="${esc(r.id)}" ${r.id === sel ? "selected" : ""}>${esc(r.t)}</option>`).join("")}</optgroup>` : "";
  }).join("");
}
function openBulk(files){
  bulk.forEach(b => URL.revokeObjectURL(b.url));
  bulk = files.map(f => ({file: f, url: URL.createObjectURL(f), rid: guessRecipe(f.name)}));
  const X = $("#editor");
  X.className = "sheet";
  X.innerHTML = `<div class="wrap">
  <div class="sheet-bar"><button class="round" data-act="close" aria-label="Annuler">✕</button><h2>${bulk.length} photo${bulk.length > 1 ? "s" : ""}</h2><button class="btn primary" data-bulk="save">Enregistrer</button></div>
  <p class="help" style="margin:0 0 14px">Choisissez la recette de chaque photo. Les photos sans recette sont ignorées. Astuce : si plusieurs photos se suivent pour le même plat, utilisez « Même recette que la précédente ».</p>
  <div class="grid" id="bulk-grid">${bulk.map((b, i) => `<div class="card-box" style="padding:10px;gap:8px">
    <div style="aspect-ratio:4/3;border-radius:14px;overflow:hidden;background:var(--soft)"><img src="${b.url}" alt="" style="width:100%;height:100%;object-fit:cover" loading="lazy"></div>
    <select data-bulk-i="${i}" style="width:100%;border:2px solid var(--line);border-radius:12px;padding:8px;font-size:15px;background:#fff">${recipeOptions(b.rid)}</select>
    ${i ? `<button class="btn" data-bulk="same" data-i="${i}" style="font-size:13px;padding:6px 10px">↑ Même recette que la précédente</button>` : ""}
  </div>`).join("")}</div>
  <div style="padding:20px 0"><button class="btn primary" data-bulk="save" style="width:100%">Enregistrer les photos</button></div></div>`;
  openSheet(X);
}
$("#editor").addEventListener("change", e => { const i = e.target.dataset.bulkI; if (i !== undefined) bulk[+i].rid = e.target.value; });
$("#editor").addEventListener("click", async e => {
  const b = e.target.closest("[data-bulk]"); if (!b) return;
  if (b.dataset.bulk === "same") { const i = +b.dataset.i; bulk[i].rid = bulk[i - 1].rid; const sel = document.querySelector(`[data-bulk-i="${i}"]`); if (sel) sel.value = bulk[i].rid; return; }
  if (b.dataset.bulk !== "save" || b.disabled) return;
  const todo = bulk.filter(x => x.rid);
  if (!todo.length) { toast("Choisissez au moins une recette"); return; }
  document.querySelectorAll('[data-bulk="save"]').forEach(x => { x.disabled = true; });
  const by = {};
  let n = 0;
  for (const x of todo) {
    toast(`Enregistrement… ${++n}/${todo.length}`);
    try { (by[x.rid] = by[x.rid] || []).push(await resizeImg(x.file, 1400, .82)); } catch (er) {}
  }
  for (const [rid, imgs] of Object.entries(by)) { const list = (await DB.get("photos", rid)) || []; await savePhotos(rid, list.concat(imgs)); }
  bulk.forEach(x => URL.revokeObjectURL(x.url)); bulk = [];
  await closeAll(); render();
  const k = Object.keys(by).length;
  toast(`${n} photo${n > 1 ? "s" : ""} ajoutée${n > 1 ? "s" : ""} à ${k} recette${k > 1 ? "s" : ""} ✔`);
});

/* ---------- Recettes ajoutées par Claude (fichier ajouts.json en ligne) ---------- */
async function syncClaude(manual){
  const btn = $("#btn-sync"); btn.classList.add("spin");
  try {
    const res = await fetch("ajouts.json?t=" + Date.now(), {cache: "no-store"});
    if (!res.ok) throw new Error(res.status);
    const j = await res.json();
    const list = (j.recettes || j.recipes || []).map(x => normalize(x, "claude")).map(r => ({...r, src: "claude"}));
    const before = new Set(S.claude.map(r => r.id));
    const fresh = list.filter(r => !before.has(r.id));
    S.claude = list; await DB.put("kv", list, "claude");
    rebuild(); render();
    if (fresh.length && (manual || before.size || S.seen.size)) toast(fresh.length === 1 ? `Nouvelle recette de Claude : ${fresh[0].t} ✨` : `${fresh.length} nouvelles recettes de Claude ✨`);
    else if (manual) toast(list.length ? "Vous avez déjà toutes les recettes de Claude" : "Pas encore de recette ajoutée par Claude");
  } catch (e) { if (manual) toast("Pas de connexion : réessayez plus tard"); }
  btn.classList.remove("spin");
}

/* ---------- Navigation ---------- */
function setNav(v){ document.querySelectorAll(".bottom button").forEach(b => b.classList.toggle("on", b.dataset.view === v)); }
document.querySelector(".bottom").addEventListener("click", async e => {
  const b = e.target.closest("button"); if (!b) return;
  await closeAll();
  const v = b.dataset.view;
  if (v === "tout") { S.filter = "tout"; setNav("tout"); render(); window.scrollTo(0, 0); }
  else if (v === "fav") { S.filter = "fav"; setNav("fav"); render(); window.scrollTo(0, 0); }
  else if (v === "add") openEditor(null);
  else if (v === "import") openImport();
  else if (v === "plus") openPlus();
});
$("#chips").addEventListener("click", e => { const b = e.target.closest(".chip"); if (!b) return; S.filter = b.dataset.f; setNav(S.filter === "fav" ? "fav" : "tout"); render(); window.scrollTo(0, 0); });
$("#main").addEventListener("click", e => { const c = e.target.closest(".card"); if (c) openRecipe(c.dataset.id); });
$("#q").addEventListener("input", e => { S.q = e.target.value.trim(); renderMain(); });
$("#btn-sync").addEventListener("click", () => syncClaude(true));
document.addEventListener("keydown", e => { if (e.key === "Escape" && stack.length) closeSheet(); });
document.addEventListener("visibilitychange", async () => { if (document.visibilityState === "visible" && wantWake && !wake) { try { await acquireWake(); } catch (e) {} } });

let installEvt = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; });

/* ---------- Démarrage ---------- */
async function loadMine(){ S.mine = await DB.all("recipes"); rebuild(); }
window.appReady = (async function init(){
  rebuild(); render();
  try {
    const [favs, notes, seen, claude, th] = await Promise.all([DB.get("kv","favs"), DB.get("kv","notes"), DB.get("kv","seen"), DB.get("kv","claude"), DB.entries("thumbs")]);
    S.favs = new Set(favs || []); S.notes = notes || {}; S.seen = new Set(seen || []); S.claude = (claude || []).map(r => ({...r, src: "claude"}));
    for (const [k, v] of th) S.thumbs[k] = v;
    await loadMine(); render();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch (e) { console.warn(e); toast("Stockage indisponible : vos ajouts ne seront pas gardés"); }
  syncClaude(false);
  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
