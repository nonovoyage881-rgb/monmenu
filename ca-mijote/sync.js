/* Ça mijote — synchronisation entre appareils (tablette ⇄ téléphone)
   Stockage en ligne : Google Firebase Firestore (offre gratuite), via son API REST.
   Chaque « espace » est identifié par un code secret de 30 caractères, partagé entre vos appareils.
   Documents : r_<id> (recette), ph_<id> (liste des photos d'une recette), img_<hash> (une photo),
   favs, notes. En cas de conflit, la modification la plus récente gagne. */
"use strict";
window.Sync = (() => {
  const CFG = window.SYNC_CFG || {};
  const ready = () => !!(CFG.apiKey && CFG.projectId);
  const PAGE = 15;
  let st = {code: null, cursor: null, dirty: {}, majs: {}, lastOk: 0};
  let busy = false, again = false, timer = null, lastErr = null;

  /* ---- outils ---- */
  const base = () => `${CFG.endpoint || "https://firestore.googleapis.com/v1"}/projects/${CFG.projectId}/databases/(default)/documents`;
  const docName = id => `projects/${CFG.projectId}/databases/(default)/documents/espaces/${st.code}/items/${encodeURIComponent(id)}`;
  const save = () => DB.put("kv", st, "sync");
  function hash(s){ let a = 0x811c9dc5, b = 7; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619) >>> 0; b = (Math.imul(b, 31) + c) >>> 0; } return a.toString(36) + b.toString(36) + s.length.toString(36); }
  function newCode(){ const A = "abcdefghjkmnpqrstuvwxyz23456789", r = crypto.getRandomValues(new Uint8Array(30)); let s = ""; for (let i = 0; i < 30; i++) { s += A[r[i] % A.length]; if (i % 5 === 4 && i < 29) s += "-"; } return s; }
  const cleanCode = c => String(c || "").toLowerCase().replace(/[^a-z0-9-]/g, "").replace(/^-+|-+$/g, "");
  async function api(url, body){
    const res = await fetch(url + (url.includes("?") ? "&" : "?") + "key=" + encodeURIComponent(CFG.apiKey), body ? {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)} : {});
    if (res.status === 404 && !body) return null;
    if (!res.ok) throw new Error("Firestore " + res.status + " " + (await res.text()).slice(0, 200));
    return res.json();
  }
  const enc = o => { const f = {}; for (const [k, v] of Object.entries(o)) f[k] = typeof v === "boolean" ? {booleanValue: v} : typeof v === "number" ? {integerValue: String(Math.round(v))} : {stringValue: String(v)}; return f; };
  const dec = f => { const o = {}; for (const [k, v] of Object.entries(f || {})) o[k] = "stringValue" in v ? v.stringValue : "integerValue" in v ? +v.integerValue : "booleanValue" in v ? v.booleanValue : "timestampValue" in v ? v.timestampValue : null; return o; };
  function shrink(dataUrl, max, q){
    return new Promise(res => { const img = new Image(); img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)); const cv = document.createElement("canvas"); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); res(cv.toDataURL("image/jpeg", q)); }; img.onerror = () => res(dataUrl); img.src = dataUrl; });
  }

  /* ---- suivi des modifications locales ---- */
  function mark(id, quiet){
    if (!st.code) return;
    const t = Date.now(); st.dirty[id] = t; st.majs[id] = t;
    if (!quiet) { save(); clearTimeout(timer); timer = setTimeout(run, 2500); }
  }
  async function markAll(){
    if (!st.code) return;
    for (const r of await DB.all("recipes")) mark("r_" + r.id, true);
    for (const [id] of await DB.entries("photos")) mark("ph_" + id, true);
    mark("favs", true); mark("notes", true);
    await save(); clearTimeout(timer); timer = setTimeout(run, 500);
  }

  /* ---- envoi ---- */
  async function push(){
    const ids = Object.keys(st.dirty); if (!ids.length) return;
    const writes = [];   // [{w, id, at, size}]
    const add = (id, fields, at) => writes.push({id, at, size: JSON.stringify(fields).length, w: {update: {name: docName(id), fields: enc(fields)}, updateTransforms: [{fieldPath: "srv", setToServerValue: "REQUEST_TIME"}]}});
    for (const id of ids) {
      const at = st.dirty[id], maj = st.majs[id] || at;
      if (id.startsWith("r_")) {
        const r = await DB.get("recipes", id.slice(2));
        add(id, r ? {k: "r", maj, data: JSON.stringify(r)} : {k: "r", maj, deleted: true}, at);
      } else if (id.startsWith("ph_")) {
        const list = (await DB.get("photos", id.slice(3))) || [], hs = [];
        for (const p of list) {
          const h = hash(p); hs.push(h);
          if (await DB.get("pimg", h)) continue;            // déjà envoyée
          const img = p.length > 900000 ? await shrink(p, 1100, .72) : p;
          add("img_" + h, {k: "img", maj, img}, null);
          await DB.put("pimg", img, h);
        }
        add(id, {k: "ph", maj, ids: JSON.stringify(hs)}, at);
      } else if (id === "favs") add(id, {k: "favs", maj, data: JSON.stringify([...S.favs])}, at);
      else if (id === "notes") add(id, {k: "notes", maj, data: JSON.stringify(S.notes)}, at);
      else delete st.dirty[id];
    }
    // Envoi par paquets (< 8 Mo et < 100 écritures) ; les photos partent avant les listes qui les citent
    let batch = [], size = 0;
    const flush = async () => {
      if (!batch.length) return;
      await api(`${base()}:commit`, {writes: batch.map(x => x.w)});
      for (const x of batch) if (x.at && st.dirty[x.id] === x.at) delete st.dirty[x.id];
      await save(); batch = []; size = 0;
    };
    for (const x of writes) { if (batch.length && (size + x.size > 8e6 || batch.length >= 100)) await flush(); batch.push(x); size += x.size; }
    await flush();
  }

  /* ---- réception ---- */
  async function getImg(h){
    let img = await DB.get("pimg", h); if (img) return img;
    const d = await api(`${base()}/espaces/${st.code}/items/img_${encodeURIComponent(h)}`);
    img = d && dec(d.fields).img; if (img) await DB.put("pimg", img, h);
    return img || null;
  }
  async function pull(joining){
    let changed = new Set(), more = true;
    while (more) {
      const q = {from: [{collectionId: "items"}], orderBy: [{field: {fieldPath: "srv"}, direction: "ASCENDING"}, {field: {fieldPath: "__name__"}, direction: "ASCENDING"}], limit: PAGE};
      if (st.cursor) q.startAt = {values: [{timestampValue: st.cursor.srv}, {referenceValue: st.cursor.name}], before: false};
      const res = await api(`${base()}/espaces/${st.code}:runQuery`, {structuredQuery: q});
      const docs = (res || []).filter(x => x.document).map(x => x.document);
      docs.sort((a, b) => (dec(a.fields).k === "img" ? 0 : 1) - (dec(b.fields).k === "img" ? 0 : 1));
      for (const d of docs) {
        const id = decodeURIComponent(d.name.split("/").pop()), f = dec(d.fields);
        if (f.k === "img") { if (f.img && !(await DB.get("pimg", id.slice(4)))) await DB.put("pimg", f.img, id.slice(4)); continue; }
        if (!joining && (st.majs[id] || 0) >= f.maj) continue;  // déjà à jour (ou modifié ici plus récemment)
        if (f.k === "r") {
          const rid = id.slice(2);
          if (f.deleted) await DB.del("recipes", rid); else await DB.put("recipes", JSON.parse(f.data));
          changed.add(rid);
        } else if (f.k === "ph") {
          const rid = id.slice(3), list = [];
          for (const h of JSON.parse(f.ids || "[]")) { const img = await getImg(h); if (img) list.push(img); }
          if (joining) { const mine = (await DB.get("photos", rid)) || [], seen = new Set(list.map(hash)); for (const p of mine) if (!seen.has(hash(p))) list.push(p); }
          await savePhotos(rid, list, true); changed.add(rid);
        } else if (f.k === "favs") {
          const remote = JSON.parse(f.data || "[]");
          S.favs = joining ? new Set([...S.favs, ...remote]) : new Set(remote);
          await DB.put("kv", [...S.favs], "favs"); changed.add("*");
        } else if (f.k === "notes") {
          const remote = JSON.parse(f.data || "{}");
          S.notes = joining ? {...remote, ...S.notes} : remote;
          await DB.put("kv", S.notes, "notes"); changed.add("*");
        }
        if ((st.majs[id] || 0) < f.maj) { st.majs[id] = f.maj; if (st.dirty[id] && st.dirty[id] < f.maj) delete st.dirty[id]; }
      }
      if (docs.length) { const last = docs.reduce((a, b) => (a.fields.srv.timestampValue + a.name) > (b.fields.srv.timestampValue + b.name) ? a : b); st.cursor = {srv: last.fields.srv.timestampValue, name: last.name}; }
      await save();
      more = docs.length === PAGE;
    }
    if (changed.size) await refresh(changed);
    return changed.size;
  }
  async function refresh(changed){
    await loadMine(); render();
    const D = document.getElementById("detail"), E = document.getElementById("editor");
    if (!D.hidden && E.hidden && typeof cur !== "undefined" && cur && (changed.has(cur.id) || changed.has("*"))) {
      if (ALL.some(r => r.id === cur.id)) openRecipe(cur.id, true);
    }
  }

  /* ---- cycle de synchronisation ---- */
  async function run(){
    if (!ready() || !st.code) return;
    if (busy) { again = true; return; }
    if (!navigator.onLine) return;
    busy = true; setSpin(true);
    try {
      await push();
      const n = await pull(false);
      st.lastOk = Date.now(); lastErr = null; await save();
      if (n) toast("Synchronisé avec vos autres appareils ✔");
    } catch (e) { lastErr = e; console.warn("Synchronisation :", e); }
    busy = false; setSpin(false); updateCard();
    if (again) { again = false; setTimeout(run, 300); }
  }
  function setSpin(on){ const b = document.getElementById("btn-sync"); if (b) b.classList.toggle("spin", on); }

  async function create(){
    st = {code: newCode(), cursor: null, dirty: {}, majs: {}, lastOk: 0};
    await save(); await markAll(); updateCard(true);
    await run();
    toast(lastErr ? "Espace créé, l'envoi reprendra dès que possible" : "Espace créé ✔ Reliez maintenant votre autre appareil");
    updateCard(true);
  }
  async function join(code){
    code = cleanCode(code);
    if (code.replace(/-/g, "").length < 24) { toast("Ce code n'est pas complet"); return false; }
    st = {code, cursor: null, dirty: {}, majs: {}, lastOk: 0};
    busy = true; setSpin(true); toast("Récupération de vos recettes et photos…");
    try {
      const res = await api(`${base()}/espaces/${code}:runQuery`, {structuredQuery: {from: [{collectionId: "items"}], limit: 1}});
      if (!(res || []).some(x => x.document)) throw new Error("vide");
      await pull(true);
    } catch (e) {
      busy = false; setSpin(false); st = {code: null, cursor: null, dirty: {}, majs: {}, lastOk: 0}; await save();
      toast(e.message === "vide" ? "Aucun espace ne correspond à ce code" : "Connexion impossible, réessayez");
      updateCard(true); return false;
    }
    busy = false; setSpin(false);
    await save(); await markAll(); await run();
    toast("Appareil relié ✔ Vos photos sont synchronisées"); updateCard(true);
    return true;
  }
  async function leave(){
    if (!confirm("Arrêter la synchronisation sur cet appareil ? Vos recettes et photos restent sur l'appareil.")) return;
    st = {code: null, cursor: null, dirty: {}, majs: {}, lastOk: 0}; await save(); updateCard(true); toast("Synchronisation arrêtée sur cet appareil");
  }
  const link = () => location.origin + location.pathname + "#sync=" + st.code;
  async function share(){
    const text = "Relier Ça mijote : ouvrez ce lien sur l'autre appareil (ou, sur iPhone/iPad, collez ce code dans l'appli, menu Plus) : " + st.code + "\n" + link();
    try { if (navigator.share) { await navigator.share({title: "Relier Ça mijote", text, url: link()}); return; } } catch (e) { if (e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(link()); toast("Lien copié : envoyez-le à votre autre appareil"); } catch (e) { toast("Recopiez le code affiché sur l'autre appareil"); }
  }

  /* ---- carte dans « Plus » ---- */
  function ago(t){ if (!t) return "jamais"; const s = Math.round((Date.now() - t) / 1000); if (s < 60) return "à l'instant"; if (s < 3600) return "il y a " + Math.round(s / 60) + " min"; if (s < 86400) return "il y a " + Math.round(s / 3600) + " h"; return "le " + new Date(t).toLocaleDateString("fr-FR"); }
  function card(){
    if (!ready()) return `<div class="card-box" id="sync-card"><h3>🔄 Synchroniser mes appareils</h3><p>La synchronisation n'est pas encore configurée sur cette appli.</p></div>`;
    if (!st.code) return `<div class="card-box" id="sync-card"><h3>🔄 Synchroniser tablette et téléphone</h3>
      <p>Vos photos, vos recettes, vos favoris et vos notes apparaissent automatiquement sur tous vos appareils.</p>
      <ol class="steps-n"><li>Sur le <b>premier appareil</b> (celui qui a vos photos), touchez « Activer ».</li><li>Touchez ensuite « Relier un autre appareil » et envoyez-vous le lien.</li><li>Ouvrez ce lien sur l'autre appareil, puis ouvrez l'appli installée : c'est fait.</li></ol>
      <button class="btn primary" data-sync="create">🔄 Activer sur cet appareil</button>
      <label class="field"><span>Vous avez déjà un code ?</span><input id="sync-code" placeholder="xxxxx-xxxxx-xxxxx-xxxxx-xxxxx-xxxxx" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <button class="btn" data-sync="join">🔗 Relier cet appareil</button></div>`;
    const n = Object.keys(st.dirty).length;
    return `<div class="card-box" id="sync-card"><h3>🔄 Synchronisation activée ✔</h3>
      <p>${busy ? "Synchronisation en cours…" : lastErr ? "Pas de connexion pour le moment : les changements partiront tout seuls plus tard." : n ? n + " changement(s) en attente d'envoi." : "Tout est à jour."} Dernière synchronisation : ${ago(st.lastOk)}.</p>
      <div class="actions"><button class="btn primary" data-sync="share">📲 Relier un autre appareil</button><button class="btn" data-sync="now">⟳ Synchroniser maintenant</button></div>
      <p>Code de votre espace (à garder pour vous) :<br><span class="mono" style="user-select:all">${st.code}</span></p>
      <p style="font-size:13px">Sur iPhone ou iPad, l'appli de l'écran d'accueil ne voit pas ce qui est ouvert dans Safari : ouvrez plutôt l'appli, allez dans ⚙ Plus et collez ce code dans « Vous avez déjà un code ? ».</p>
      <button class="btn danger" data-sync="leave">Arrêter sur cet appareil</button></div>`;
  }
  function updateCard(){ const c = document.getElementById("sync-card"); if (c) c.outerHTML = card(); }

  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-sync]"); if (!b) return;
    const a = b.dataset.sync;
    if (a === "create") create();
    else if (a === "join") join(document.getElementById("sync-code").value);
    else if (a === "share") share();
    else if (a === "now") { await run(); toast(lastErr ? "Pas de connexion, réessayez plus tard" : "Tout est synchronisé ✔"); }
    else if (a === "leave") leave();
  });

  async function init(){
    try { const v = await DB.get("kv", "sync"); if (v) st = {...st, ...v}; } catch (e) {}
    const m = location.hash.match(/sync=([a-z0-9-]+)/i);
    if (m && ready()) {
      history.replaceState(null, "", location.pathname + location.search);
      if (cleanCode(m[1]) !== st.code && confirm("Relier cet appareil à votre espace Ça mijote ? Vos photos et recettes seront partagées entre vos appareils.")) await join(m[1]);
    }
    run();
    setInterval(() => { if (document.visibilityState === "visible") run(); }, 60000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") run(); });
    window.addEventListener("online", run);
    const b = document.getElementById("btn-sync"); if (b) b.addEventListener("click", run);
  }
  (window.appReady || Promise.resolve()).then(init);

  return {mark, markAll, run, card};
})();
