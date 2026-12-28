/* Application autonome : données dans l'appareil, aucune donnée envoyée. Les demandes à Claude passent par le menu de partage. */
(()=>{const C='mtl-donnees',$=s=>document.querySelector(s);
const tout=()=>{try{return JSON.parse(localStorage.getItem(C))||{}}catch{return{}}};
const garde=o=>{localStorage.setItem(C,JSON.stringify(o))};
let cb;const snap=()=>{const o=tout();cb?.({docs:Object.keys(o).map(id=>({id,data:()=>o[id]})),metadata:{fromCache:false}})};
const change=(id,v)=>{const o=tout();if(v===null)delete o[id];else o[id]=v;try{garde(o)}catch{throw{code:'quota_exceeded'}}setTimeout(snap,0)};
const col={doc:id=>({set:async v=>change(id,v),delete:async()=>change(id,null)}),limit:()=>({onSnapshot:f=>{cb=f;pret.then(snap)}})};
addEventListener('storage',e=>{if(e.key===C)snap()});

/* données venues d'un lien ou d'un fichier : uniquement du texte et des nombres, jamais de balises */
const net=(v,p=0)=>{if(p>9)throw 0;if(typeof v==='string')return v.replace(/[<>"`]/g,'').slice(0,20000);if(v===null||typeof v==='number'||typeof v==='boolean')return v;if(Array.isArray(v))return v.map(x=>net(x,p+1));const o={};for(const k in v)if(!/^(__proto__|constructor|prototype)$/.test(k))o[net(k)]=net(v[k],p+1);return o};
const bon=o=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length>0&&Object.keys(o).every(k=>/^(day|plan|rec|shop|prep|w|bp|mes)-[\w-]+$|^(prefs|prix|fav|profil)$/.test(k)&&o[k]&&typeof o[k]==='object');
/* lien personnel : plusieurs morceaux indépendants, chacun avec son contrôle ; n'écrase jamais ce qui est déjà noté */
async function lien(){const m=/^#moi=([\w.-]+)$/.exec(location.hash);if(!m)return;history.replaceState(null,'',location.pathname+'#aujourdhui');let rate=0;
 for(const x of m[1].split('.'))try{const b=Uint8Array.from(atob(x.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)),t=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).text(),n=net(JSON.parse(t));if(!bon(n))throw 0;garde({...n,...tout()})}catch{rate++}
 if(rate)setTimeout(()=>MTL.toast('Une partie de vos réglages n’est pas arrivée. Dites-le à Claude, il refera le lien.'),1500)}
const pret=lien();
addEventListener('hashchange',e=>{if(/^#moi=/.test(location.hash)){e.stopImmediatePropagation();location.reload()}},true);

/* photos ajoutées : dans l'appareil, relues par sw.js */
const base=()=>new Promise((r,j)=>{const q=indexedDB.open('mtl-photos',1);q.onupgradeneeded=()=>q.result.createObjectStore('p');q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
async function photo(b){const id=crypto.randomUUID()+'.jpg',d=await base();await new Promise((r,j)=>{const t=d.transaction('p','readwrite');t.objectStore('p').put(b,id);t.oncomplete=r;t.onerror=()=>j(t.error)});d.close();return id}

async function copier(t){try{await navigator.clipboard.writeText(t);return true}catch{return false}}
function ask(p,o={}){const im=(o.images||[]).map((b,i)=>new File([b],`photo-${i+1}.jpg`,{type:b.type||'image/jpeg'})),n=im.length,t=p+(o.json?'\n\nMets ta réponse JSON dans un seul bloc de code, sans autre texte.':'');
 return new Promise((res,rej)=>{const d=document.createElement('dialog');d.className='ask';d.innerHTML=`<div class="db"><h2>Demander à Claude</h2><ol><li>Touchez <b>Envoyer à Claude</b>, choisissez Claude, puis envoyez le message${n?' avec '+(n>1?'les images':'l’image'):''}.</li><li>Quand Claude a répondu, touchez <b>Copier</b> sous sa réponse.</li><li>Revenez ici et touchez <b>Coller la réponse</b>.</li></ol><div class="row"><button class="b" id="k1">Envoyer à Claude</button><button class="b alt" id="k2">Coller la réponse</button><button class="lnk" id="k3">Annuler</button></div><label id="k5" hidden>Réponse de Claude<textarea id="k6" placeholder="Appuyez longuement ici, puis touchez Coller"></textarea></label><p id="k4" role="status" class="small">Si le message arrive vide dans Claude, collez-le : il est déjà copié.</p></div>`;
  document.body.append(d);d.showModal();const q=x=>d.querySelector(x),fin=(f,v)=>{d.close();d.remove();f(v)},non=()=>fin(rej,{user:'Demande annulée.'}),dis=x=>q('#k4').textContent=x;
  q('#k1').onclick=async()=>{const c=await copier(t),s={text:t};if(n)s.files=im;if(!navigator.share||n&&!navigator.canShare?.(s))return dis(c?'Message copié. Ouvrez Claude et collez-le'+(n?', puis ajoutez votre photo.':'.'):'Le partage n’est pas disponible dans ce navigateur.');try{await navigator.share(s)}catch(e){if(e?.name!=='AbortError')dis(c?'Message copié. Ouvrez Claude et collez-le'+(n?', puis ajoutez votre photo.':'.'):'Le partage a été refusé.')}};
  q('#k3').onclick=non;d.oncancel=e=>{e.preventDefault();non()};
  q('#k2').onclick=async()=>{let r=q('#k6').value.trim();if(!r)try{r=(await navigator.clipboard.readText()).trim()}catch{}
   if(!r||r===t.trim()){q('#k5').hidden=false;return dis('Je ne trouve pas encore la réponse. Dans Claude, touchez Copier sous sa réponse, puis collez-la dans la case.')}
   if(!o.json)return fin(res,{text:r});let j;try{j=JSON.parse(r.slice(r.indexOf('{'),r.lastIndexOf('}')+1))}catch{q('#k5').hidden=false;q('#k6').value='';return dis('Ce texte n’est pas la réponse attendue. Copiez toute la réponse de Claude, puis réessayez.')}fin(res,j)}})}
const sample=(p,o)=>ask(p,o);sample.json=(p,o)=>ask(p,{...o,json:1});sample.limits=async()=>({images:true,webSearch:true});
const M={db:{collection:()=>col},user:{id:async()=>'moi'},sample,assets:{upload:async b=>({id:await photo(b)})}};
window.claude={use:async n=>M[n]};

/* « votre proche » devient par exemple « votre mari » avec le profil gardé dans l'appareil */
window.perso=h=>{const p=tout().profil?.proche;return p?h.replace(/\b(votre|mon|Mon) proche\b/g,(_,a)=>a+' '+p).replace(/\bProche :/g,p[0].toUpperCase()+p.slice(1)+' :'):h};

/* sauvegarde et passage d'un appareil à l'autre */
async function sauver(){const nom='ma-table-legere-'+new Date().toLocaleDateString('sv')+'.json',f=new File([JSON.stringify(tout())],nom,{type:'application/json'}),x=new File([f],nom.replace('.json','.txt'),{type:'text/plain'});
 for(const y of[f,x])if(navigator.canShare?.({files:[y]}))try{await navigator.share({files:[y]});return}catch(e){if(e?.name==='AbortError')return}
 const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=nom;a.click()}
async function restaurer(i){const m=x=>MTL.toast(x);try{const o=net(JSON.parse(await i.files[0].text()));if(!bon(o))throw 0;garde({...tout(),...o});snap();m('Vos données sont arrivées.')}catch{m('Ce fichier n’est pas une sauvegarde de Ma table légère.')}i.value=''}

/* installation */
let inst=null;const app=matchMedia('(display-mode: standalone)').matches;
function bandeau(){const e=$('#inst');if(!e)return;e.hidden=app||sessionStorage.mtlplus==='1'}
addEventListener('beforeinstallprompt',e=>{e.preventDefault();inst=e});addEventListener('appinstalled',()=>{$('#inst').hidden=true});
document.addEventListener('click',async e=>{const b=e.target.closest('[data-w]');if(!b)return;const w=b.dataset.w;
 if(w==='sauver')sauver();if(w==='plus'){try{sessionStorage.mtlplus='1'}catch{}$('#inst').hidden=true}
 if(w==='inst'){if(inst){inst.prompt();inst=null}else $('#insta').hidden=false}});
document.addEventListener('change',e=>{if(e.target.id==='rest'&&e.target.files[0])restaurer(e.target)});
addEventListener('DOMContentLoaded',()=>{bandeau();const h=$('header'),c=()=>{$('meta[name=theme-color]').content=getComputedStyle(h).backgroundColor};new MutationObserver(()=>{c();setTimeout(c,500)}).observe(document.body,{attributes:true,attributeFilter:['data-tab']});setTimeout(c,300)});
addEventListener('load',()=>{navigator.storage?.persist?.().catch(()=>{});navigator.serviceWorker?.register('sw.js').then(()=>navigator.serviceWorker.ready).then(r=>r.active.postMessage('garnir')).catch(()=>{})});
})();
