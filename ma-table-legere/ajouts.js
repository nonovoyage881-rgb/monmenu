/* Nouvelles recettes : lues sur une adresse publique, puis gardées dans l'appareil. Rien n'est envoyé. */
const AJOUTS=(()=>{const U='',P={lireAjouts:()=>localStorage.getItem('mtl-ajouts'),garderAjouts:t=>{try{localStorage.setItem('mtl-ajouts',t)}catch{}},aPhoto:()=>true},T=(s,n)=>String(s??'').slice(0,n),N=(v,a,b)=>Math.min(b,Math.max(a,+v||0));
const neufs=new Set;let vu=0,der=0,phs=[];
const web=u=>/^https:\/\//.test(u||'')?T(u,500):'';
function net(o){if(!o||!Number.isInteger(o.version)||!Array.isArray(o.recettes))throw 0;
 const al={},px={};for(const[k,v]of Object.entries(o.aliments||{}))if(Array.isArray(v)&&v.length>=7&&v.slice(0,5).every(Number.isFinite))al[T(k,70)]=v.slice(0,10);
 for(const[k,v]of Object.entries(o.prix||{}))if(Array.isArray(v)&&v[0]>0&&v[1]>0)px[T(k,70)]=[+v[0],+v[1]];
 const r=o.recettes.filter(r=>r&&/^n-[a-z0-9-]{2,60}$/.test(r.id)&&Array.isArray(r.i)&&r.i.length&&Array.isArray(r.st)&&Array.isArray(r.r)&&r.r.some(x=>['pdj','dej','din','de'].includes(x))).slice(0,1000).map(r=>({id:r.id,n:T(r.n,120),r:r.r.includes('de')?['de']:r.r.filter(x=>['pdj','dej','din'].includes(x)),a:T(r.a,30),t:Math.round(N(r.t,1,900)),tup:r.tup?1:0,g:T(r.g,30),i:r.i.filter(x=>Array.isArray(x)&&(FOODS[x[0]]||al[x[0]])&&+x[1]>0).map(x=>[x[0],N(x[1],0,3000)]),st:r.st.map(s=>T(s,900)),tip:T(r.tip,600),lui:T(r.lui,600),src:web(r.src),ph:/^r-[a-z0-9-]{2,60}$/.test(r.ph)?r.ph:'',c:r.c&&web(r.c.u)?{a:T(r.c.a,120),l:T(r.c.l,60),u:web(r.c.u)}:null}));
 return{version:o.version,al,px,r}}
function pose(o){let n=0;Object.assign(FOODS,Object.fromEntries(Object.entries(o.al).filter(([k])=>!FOODS[k])));for(const k in o.px)PRIX0[k]??=o.px[k];phs=[];
 for(const r of o.r){let x=RECIPES.find(y=>y.id===r.id);if(!x){x={};RECIPES.push(x);n++}Object.assign(x,r);neufs.add(r.id);if(r.c)CREDITS[r.id]=r.c;if(r.ph){if(P.aPhoto(r.ph))x.photo=r.ph+'.jpg';else phs.push(x)}}/* même ordre sur tous les appareils */
 const pos=new Map(o.r.map((r,i)=>[r.id,i]));RECIPES.sort((a,b)=>(pos.has(b.id)?1:0)-(pos.has(a.id)?1:0)||(pos.has(a.id)&&pos.has(b.id)?pos.get(b.id)-pos.get(a.id):0));vu=o.version;return n}
try{pose(net(JSON.parse(P.lireAjouts())))}catch{}
const redraw=()=>{const a=document.activeElement;if(!document.querySelector('dialog[open]')&&!/INPUT|TEXTAREA|SELECT/.test(a?.tagName))MTL.render()};
async function photos(){let k=0;for(const x of[...phs])try{const f=await fetch(U+'photos/'+x.ph+'.jpg');if(!f.ok)continue;const b=await f.blob();if(b.type!=='image/jpeg'||b.size>3e6)continue;const s=await new Promise((r,j)=>{const q=new FileReader();q.onload=()=>r(q.result.split(',')[1]);q.onerror=j;q.readAsDataURL(b)});if(P.garderPhoto(x.ph,s)){x.photo=x.ph+'.jpg';phs.splice(phs.indexOf(x),1);k++}}catch{}if(k)redraw()}
async function cherche(){if(Date.now()-der<3e5)return;der=Date.now();
 try{const f=await fetch(U+'ajouts.json',{cache:'no-cache'});if(!f.ok)throw 0;const t=await f.text(),o=net(JSON.parse(t));if(o.version>vu){P.garderAjouts(t);const n=pose(o);if(n){redraw();MTL.toast(n>1?n+' nouvelles recettes sont arrivées.':'Une nouvelle recette est arrivée.')}}}catch{der=0}
 photos()}
addEventListener('load',()=>setTimeout(cherche,1200));document.addEventListener('visibilitychange',()=>{if(!document.hidden)cherche()});addEventListener('online',cherche);
return{neufs,cherche}})();
