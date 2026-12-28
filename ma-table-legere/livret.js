/* Livret PDF de la semaine : reçoit des données simples, rend un Blob. Tout est dessiné ici, sans service extérieur. */
{
const W=148,H=210,M=12,INK='#1d1a2f',SOF='#625f75',LIN='#e6dccf';
const C=['#ff5c8a','#ff8f3f','#ffc928','#22b8a0','#8b6cf5'],B=['#ffe4ec','#ffead9','#fff4c9','#daf5ef','#ece6ff'];
const okc=c=>LIVRET_CAR.some(([a,b])=>c>=a&&c<=b);
const net=s=>[...String(s??'').replace(/[\u202f\u2009]/g,'\u00a0').replace(/⅓/g,'1/3').replace(/⅔/g,'2/3').replace(/−/g,'-')].filter(c=>okc(c.codePointAt(0))).join('').replace(/ {2,}/g,' ').trim();
const image=src=>new Promise(ok=>{if(!src)return ok(null);const i=new Image(),t=setTimeout(()=>ok(null),9000);i.onerror=()=>{clearTimeout(t);ok(null)};i.onload=()=>{clearTimeout(t);try{const w=900,h=Math.round(w*52/148),c=document.createElement('canvas'),k=Math.max(w/i.naturalWidth,h/i.naturalHeight);c.width=w;c.height=h;c.getContext('2d').drawImage(i,(w-i.naturalWidth*k)/2,(h-i.naturalHeight*k)/2,i.naturalWidth*k,i.naturalHeight*k);ok(c.toDataURL('image/jpeg',.82))}catch{ok(null)}};i.src=src});
window.faireLivret=async(D,genre,dis)=>{
 const pli=genre==='pli',doc=new jspdf.jsPDF({unit:'mm',format:pli?'a4':'a5',orientation:pli?'l':'p',compress:true});
 LIVRET_POLICE.forEach((b,i)=>{const n='g'+i+'.ttf';doc.addFileToVFS(n,b);doc.addFont(n,'G',i?'bold':'normal')});
 let ox=0,sec=false;
 const f=(z,g)=>{doc.setFont('G',g?'bold':'normal');doc.setFontSize(z)},lh=z=>z*.3528*1.36;
 /* écrit un paragraphe, y = haut du texte ; rend le bas */
 const t=(s,x,y,w,z,o={})=>{f(z,o.g);const l=doc.splitTextToSize(net(s),w),h=lh(z);if(!sec){doc.setTextColor(o.c||INK);l.forEach((r,i)=>doc.text(r,ox+x+(o.al==='right'?w:o.al==='center'?w/2:0),y+h*i+h*.76,{align:o.al||'left'}))}return y+h*l.length};
 const box=(x,y,w,h,c,r=3)=>{if(!sec){doc.setFillColor(c);doc.roundedRect(ox+x,y,w,h,r,r,'F')}};
 const rond=(x,y,r,c)=>{if(!sec){doc.setFillColor(c);doc.circle(ox+x,y,r,'F')}};
 const coche=(x,y,z=3.2)=>{if(!sec){doc.setDrawColor(INK);doc.setLineWidth(.3);doc.roundedRect(ox+x,y,z,z,.6,.6,'S')}};
 const trait=(x,y,w)=>{if(!sec){doc.setDrawColor(LIN);doc.setLineWidth(.2);doc.line(ox+x,y,ox+x+w,y)}};
 const pastilles=(l,x,y,w)=>{let X=x,Y=y;for(const[s,c,k]of l){f(9,1);const q=net(s),n=doc.getTextWidth(q)+7;if(X+n>x+w&&X>x){X=x;Y+=8}box(X,Y,n,6.4,c,3.2);t(q,X+3.5,Y+.95,n,9,{g:1,c:k||INK});X+=n+2.5}return Y+6.4};
 const fond=c=>{if(!sec){doc.setFillColor(c);doc.rect(ox,0,W,H,'F')}};
 const tete=(k,h)=>{fond('#fffaf4');t(k,M,12,W-2*M,9.5,{g:1,c:'#d63365'});return t(h,M,17,W-2*M,21,{g:1})+4};
 const pages=[],num={};
 /* --- couverture --- */
 if(genre!=='courses')pages.push(()=>{fond('#fff3e4');if(!sec){doc.saveGraphicsState();doc.rect(ox,0,W,H,null);doc.clip();doc.discardPath()}
  rond(118,34,56,C[2]);rond(118,34,49,'#fff6d6');rond(118,34,44,C[1]);for(let i=0;i<9;i++){const a=i*40*Math.PI/180;if(!sec){doc.setFillColor('#ffb27a');doc.triangle(ox+118+6*Math.cos(a),34+6*Math.sin(a),ox+118+40*Math.cos(a-.25),34+40*Math.sin(a-.25),ox+118+40*Math.cos(a+.25),34+40*Math.sin(a+.25),'F')}}
  rond(6,198,40,C[4]);rond(134,176,11,C[3]);rond(20,34,8,C[0]);if(!sec)doc.restoreGraphicsState();
  let y=t('Mon livret de la semaine',M,100,W-2*M,12,{g:1,c:'#d63365'});y=t('Ma table légère',M,y+1,W-2*M,36,{g:1});y=t(D.titre,M,y+3,W-2*M,16,{c:'#5a3fd0',g:1});
  if(D.notes.length)y=t(D.notes.join(' · '),M,y+2,W-2*M,12);pastilles([[D.recettes.length+' recettes',C[2]],[D.ppl+' personnes',C[3]],['Courses : '+D.courses.total,C[1]]],M,y+7,W-2*M)});
 /* --- menus --- */
 const jour=(j,i,y)=>{const y0=y,go=()=>{let Y=y0+2.2;t(j.nom,M+6,Y,70,12.5,{g:1});Y=t(j.k,M+6,Y+.6,W-2*M-11,9,{al:'right',c:SOF});Y=Math.max(Y,y0+2.2+lh(12.5));if(j.note)Y=t(j.note,M+6,Y+.5,W-2*M-12,10,{g:1,c:'#b3264f'});if(j.travail)Y=t('Travail : boîte à midi',M+6,Y+.3,W-2*M-12,9,{c:SOF});
   for(const r of j.repas){t(r.l,M+6,Y+.9,27,8.5,{c:SOF});let a=Y+.6;for(const x of r.x){const p=num[x.id];if(p)t('p. '+p,W-M-19,a,14,9,{al:'right',c:'#5a3fd0',g:1});a=t(x.n,M+31,a,W-2*M-(p?49:36),9.8)}Y=Math.max(a,Y+.9+lh(8.5))}if(j.lui)Y=t(perso('Pour votre proche, en plus : ')+j.lui,M+6,Y+.8,W-2*M-12,8.5,{c:SOF});return Y+2.4};
  const s=sec;sec=true;const h=go()-y0;sec=s;box(M,y0,W-2*M,h,B[i%5],4);box(M,y0,2.4,h,C[i%5],1.2);go();return y0+h+2.6};
 const couper=(l,haut,dessine)=>{const s=sec;sec=true;const r=[[]];let y=haut;l.forEach((x,i)=>{const n=dessine(x,i,y);if(n>H-14&&r.at(-1).length){r.push([]);y=dessine(x,i,haut)}else y=n;r.at(-1).push([x,i])});sec=s;return r};
 const flux=(k,h,l,dessine)=>couper(l,32,dessine).forEach((p,n)=>pages.push(()=>{let y=tete(k,h+(n?' (suite)':''));y=Math.max(y,32);p.forEach(([x,i])=>y=dessine(x,i,y))}));
 if(genre!=='courses')flux(D.titre,'Au menu',D.jours,jour);
 /* --- à l'avance --- */
 if(genre!=='courses'&&D.prep.length)flux('Pour gagner du temps','À préparer à l’avance',D.prep.flatMap((g,i)=>g.l.map((x,n)=>({...x,h:n?'':g.d,c:i}))),(x,i,y)=>{if(x.h)y=t(x.h,M,y+3,W-2*M,12.5,{g:1,c:'#d63365'})+1;coche(M+1,y+1.4);let Y=t(x.t,M+8,y+.6,W-2*M-10,10.5);Y=t(x.p,M+8,Y,W-2*M-10,9,{c:SOF})+1.4;trait(M,Y,W-2*M);return Y+.6});
 /* --- courses, sur deux colonnes --- */
 {const G=6,L=(W-2*M-G)/2,P=[[]];let col=0,y=0;const s=sec,haut=44,bas=H-14;sec=true;
  const un=(x,X,Y)=>{if(x.h){box(X,Y+2,L,7,C[x.c%5],3.5);t(x.h,X+3,Y+3.1,L-19,9,{g:1});t(x.t,X+L-23,Y+3,20,9,{al:'right'});return Y+10.5}coche(X+.5,Y+1.3,3);t(x.p||'',X+L-15,Y+.9,15,9,{al:'right',c:SOF});let a=t(x.n,X+5.5,Y+.6,L-21,10);if(x.q)a=t(x.q,X+5.5,a-.3,L-21,8.5,{c:SOF});trait(X,a+.7,L);return a+.9};
  y=haut;const li=D.courses.rayons.flatMap((r,c)=>[{h:r.n,t:r.t,c},...r.l]);
  li.forEach((x,i)=>{let n=un(x,0,y);const seul=x.h&&li[i+1]&&un(li[i+1],0,n)>bas;if(n>bas||seul){if(col){P.push([]);col=0}else col=1;y=haut;n=un(x,0,y)}P.at(-1).push([x,col,y]);y=n});sec=s;
  P.forEach((p,n)=>pages.push(()=>{tete(D.titre,'Mes courses'+(n?' (suite)':''));pastilles([['Total estimé : '+D.courses.total,C[2]],['Budget : '+D.courses.budget,C[3]]],M,31,W-2*M);p.forEach(([x,c,Y])=>un(x,M+c*(L+G),Y))}));
  const fin=[['À vérifier dans le placard',D.courses.placard],['Déjà chez vous, non compté',D.courses.chez]].filter(x=>x[1].length);
  if(fin.length)pages.push(()=>{let Y=tete('Avant de partir','Déjà chez vous ?');for(const[h,l]of fin){Y=t(h,M,Y+2,W-2*M,12.5,{g:1,c:'#d63365'})+1;const z=l.length>44?9:10,w=(W-2*M)/2;let a=Y;for(let i=0;i<l.length;i+=2){let b=a;[l[i],l[i+1]].forEach((q,k)=>{if(!q)return;coche(M+k*w+.5,a+1.1,2.8);b=Math.max(b,t(q,M+k*w+5.5,a+.4,w-8,z))});a=b+.8}Y=a+2}})}
 /* --- recettes : la taille du texte s'adapte, sinon une seconde page --- */
 if(genre!=='courses'){let k=0;for(const r of D.recettes){dis(`Recette ${++k} sur ${D.recettes.length}…`);const im=await image(r.img),c=r.j%5;let ih=52;
  const bas=H-13,haut=()=>{fond('#ffffff');let y=0;if(im){if(!sec){doc.saveGraphicsState();doc.rect(ox,0,W,ih,null);doc.clip();doc.discardPath();doc.addImage(im,'JPEG',ox,(ih-52)/2,W,52);doc.restoreGraphicsState()}}else{if(!sec){doc.setFillColor(B[c]);doc.rect(ox,0,W,30,'F')}rond(126,12,12,C[c])}if(!sec){doc.setFillColor(C[c]);doc.rect(ox,im?ih:30,W,1.6,'F')}
    y=im?ih+4:33;y=t(r.quand,M,y,W-2*M,9.5,{g:1,c:'#b3264f'});y=t(r.n,M,y+.4,W-2*M,18,{g:1});return pastilles(r.info.map((x,i)=>[x,i?B[c]:C[c]]),M,y+2,W-2*M)+4};
  const etapes=(z,de,y,x,w)=>{for(let i=de;i<r.st.length;i++){const n=y;sec=sec;const s0=sec;sec=true;const b=t(r.st[i],x+7,n,w-7,z);sec=s0;if(b>bas)return[i,y];rond(x+2.4,n+lh(z)*.52,2.4,C[(c+i)%5]);t(String(i+1),x,n+(lh(z)-lh(8))/2,4.8,8,{g:1,al:'center'});y=t(r.st[i],x+7,n,w-7,z)+1.6}return[r.st.length,y]};
  const pied=(z,y)=>{y+=1;for(const[h,s,q]of r.notes){const s0=sec;sec=true;const b=t(s,M+4,y+2+lh(z),W-2*M-8,z)+2;sec=s0;box(M,y,W-2*M,b-y,q?INK:B[c],3);t(h,M+4,y+1.8,W-2*M-8,z-.5,{g:1,c:q?'#ffd23f':INK});t(s,M+4,y+1.8+lh(z-.5),W-2*M-8,z,{c:q?'#ffffff':INK});y=b+2}return y};
  const corps=(z)=>{let y=haut();const a=48;let g=t('Ingrédients',M,y,a,z+2.5,{g:1})+1;for(const x of r.ing){rond(M+1,g+lh(z)*.52,.7,C[c]);g=t(x,M+4,g,a-4,z)+.5}const x=M+a+6,w=W-M-x;const e=t('Préparation',x,y,w,z+2.5,{g:1})+1;const[n,p]=etapes(z,0,e,x,w);return[n,Math.max(g,p),g]};
  sec=true;let z=11.5,ok=0;for(const[a,b]of[[52,10],[38,9.5],[26,9]]){ih=a;for(z=11.5;z>=b;z-=.25){const[n,y]=corps(z);if(n===r.st.length&&pied(z,y)<=bas){ok=1;break}}if(ok||!im)break}if(!ok){z=10;ih=38}const ph=ih;const n1=corps(z)[0],gy=corps(z)[2];sec=false;
  num[r.id]=pages.length+1;
  if(ok)pages.push(()=>{ih=ph;const[,y]=corps(z);pied(z,y)});
  else{if(gy>bas)z=9;pages.push(()=>{ih=ph;corps(z);t('Suite page suivante',M,H-13,W-2*M,9,{al:'right',c:SOF})});pages.push(()=>{fond('#ffffff');let y=t(r.n+' (suite)',M,14,W-2*M,14,{g:1})+4;const[,q]=etapes(z,n1,y,M,W-2*M);pied(z,q)})}}
  if(D.credits.length)flux('Merci aux photographes','Crédits des photos',D.credits,(x,i,y)=>t(x,M,y,W-2*M,8.5)+1);
  if(pli)while(pages.length%4)pages.push(()=>{let y=tete('À vous d’écrire','Mes notes');for(y+=8;y<H-18;y+=10)trait(M,y,W-2*M)})}
 /* --- assemblage --- */
 dis('Assemblage du livret…');await new Promise(r=>setTimeout(r));
 const met=(i,x)=>{ox=x;pages[i]();if(i||genre==='courses')t(String(i+1),0,H-9,W,9,{al:'center',c:SOF})};
 if(!pli)pages.forEach((_,i)=>{if(i)doc.addPage('a5','p');met(i,0)});
 else{const N=pages.length;let un=1;for(let s=0;s<N/4;s++)for(const[g,d]of[[N-2*s,2*s+1],[2*s+2,N-2*s-1]]){if(!un)doc.addPage('a4','l');un=0;met(g-1,0);met(d-1,148.5);doc.setDrawColor('#bbbbbb');doc.setLineWidth(.2);doc.line(148.5,0,148.5,4);doc.line(148.5,206,148.5,210)}}
 doc.setProperties({title:'Ma table légère, '+net(D.titre)});return{blob:doc.output('blob'),pages:pages.length}};
}
