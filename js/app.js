(function(){
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const R='#d62828',B='#1d4ed8';
function txt(g,fs,col,y){return g?'<text x="50" y="'+(y||60)+'" text-anchor="middle" font-size="'+fs+'" font-weight="700" fill="'+(col||'#111')+'" font-family="system-ui,Arial">'+esc(g)+'</text>':''}
function fsOf(g){return /[^\u0000-\u2000]/.test(g)&&g.length<=3?(g.length>2?24:36):g.length<=1?42:g.length<=3?30:g.length<=5?20:15}
const signAssetBase=/\/(examens|cours)\//.test(location.pathname)?'../assets/panneaux/':'assets/panneaux/';
function imageTag(s){return '<img class="real-sign" src="'+signAssetBase+esc(s.img)+'" alt="'+esc(s.n||'Panneau routier')+'" loading="lazy">'}
function svg(s){if(s.img)return imageTag(s);if(s.svg)return s.svg;const g=s.g||'',f=fsOf(g);let b='';
 switch(s.k){
 case'tri':b='<polygon points="50,7 95,88 5,88" fill="#fff" stroke="'+R+'" stroke-width="9" stroke-linejoin="round"/>'+txt(g,Math.min(f,30),'#111',72);break;
 case'inv':b='<polygon points="5,12 95,12 50,92" fill="#fff" stroke="'+R+'" stroke-width="9" stroke-linejoin="round"/>';break;
 case'xtri':b='<polygon points="50,7 95,88 5,88" fill="#fff" stroke="'+R+'" stroke-width="9" stroke-linejoin="round"/><path d="M32 72 L68 38 M68 72 L32 38" stroke="#111" stroke-width="9"/>';break;
 case'oct':b='<polygon points="30,5 70,5 95,30 95,70 70,95 30,95 5,70 5,30" fill="'+R+'" stroke="#fff" stroke-width="4"/>'+txt(g,24,'#fff',58);break;
 case'diam':b='<polygon points="50,3 97,50 50,97 3,50" fill="#fff" stroke="#222" stroke-width="3"/><polygon points="50,14 86,50 50,86 14,50" fill="#f5c400" stroke="#222" stroke-width="2"/>';break;
 case'circ':b='<circle cx="50" cy="50" r="44" fill="#fff" stroke="'+R+'" stroke-width="9"/>'+txt(g,f,'#111',50+f*.35);break;
 case'noway':b='<circle cx="50" cy="50" r="46" fill="'+R+'"/><rect x="20" y="42" width="60" height="16" fill="#fff"/>';break;
 case'stat':b='<circle cx="50" cy="50" r="44" fill="'+B+'" stroke="'+R+'" stroke-width="8"/><path d="M20 80 L80 20" stroke="'+R+'" stroke-width="9"/>';break;
 case'arret':b='<circle cx="50" cy="50" r="44" fill="'+B+'" stroke="'+R+'" stroke-width="8"/><path d="M22 22 L78 78 M78 22 L22 78" stroke="'+R+'" stroke-width="9"/>';break;
 case'fin':b='<circle cx="50" cy="50" r="44" fill="#fff" stroke="#999" stroke-width="5"/>'+txt(g,f,'#888',50+f*.35)+'<path d="M24 78 L76 22" stroke="#222" stroke-width="7"/>';break;
 case'bleu':b='<circle cx="50" cy="50" r="46" fill="'+B+'"/>'+txt(g,f+4,'#fff',50+f*.4);break;
 case'sq':b='<rect x="5" y="5" width="90" height="90" rx="9" fill="'+B+'" stroke="#fff" stroke-width="3"/>'+txt(g,f+6,'#fff',50+f*.4);break;
 case'sqw':b='<rect x="6" y="6" width="88" height="88" rx="9" fill="#fff" stroke="'+B+'" stroke-width="6"/>'+txt(g,f+6,B,50+f*.4);break;
 case'rb':case'rg':case'rw':case'ry':case'rbrown':{const c={rb:B,rg:'#15803d',rw:'#fff',ry:'#f5c400',rbrown:'#7c4a1d'}[s.k],t=(s.k==='rw'||s.k==='ry')?'#111':'#fff';b='<rect x="4" y="24" width="92" height="52" rx="7" fill="'+c+'" stroke="#222" stroke-width="3"/>'+txt(g,g.length>6?15:20,t,56);break}
 case'agg':b='<rect x="4" y="24" width="92" height="52" rx="5" fill="#fff" stroke="'+R+'" stroke-width="7"/>'+txt(g,22,'#111',58);break;
 case'aggs':b='<rect x="4" y="24" width="92" height="52" rx="5" fill="#fff" stroke="'+R+'" stroke-width="7"/>'+txt(g,22,'#111',58)+'<path d="M10 70 L90 30" stroke="'+R+'" stroke-width="6"/>';break;
 case'pano':b='<rect x="8" y="30" width="84" height="40" rx="4" fill="#fff" stroke="#222" stroke-width="3"/>'+txt(g,g.length>6?16:22,'#111',57);break;
 default:b=txt(g,30)}
 return '<svg viewBox="0 0 100 100" role="img" aria-label="'+esc(s.n||'')+'">'+b+'</svg>'}
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
function best(id,v){try{const k='cp_best_'+id,o=+localStorage.getItem(k)||0;if(v!=null&&v>o){localStorage.setItem(k,v);return v}return o}catch(e){return 0}}
const LS=(k,v)=>{try{if(v===undefined)return JSON.parse(localStorage.getItem(k)||'null');localStorage.setItem(k,JSON.stringify(v))}catch(e){return null}};
const hid=q=>{let h=0;for(const c of q.q+(q.o||[]).join('|'))h=(h*31+c.charCodeAt(0))|0;return 'q'+(h>>>0).toString(36)};
function mark(q,good){const id=q.id||hid(q),e=LS('cp_errs')||[],i=e.indexOf(id);if(!good&&i<0)e.push(id);if(good&&i>=0)e.splice(i,1);LS('cp_errs',e)}
function hist(t,s,n){const h=LS('cp_hist')||[];h.unshift({t:t,s:s,n:n,d:new Date().toISOString().slice(0,10)});LS('cp_hist',h.slice(0,10))}
function speak(t){try{speechSynthesis.cancel();if(!t)return;const u=new SpeechSynthesisUtterance(t);u.lang='fr-FR';speechSynthesis.speak(u)}catch(e){}}
function quiz(el,qs,id,opt){opt=opt||{};let i=0,ans=[],mode='train',done=false;
 const start=()=>{el.innerHTML='<div class="card"><h2>'+esc(opt.titre||'Examen')+'</h2><p>'+qs.length+' questions. Seuil de réussite : '+Math.ceil(qs.length*(opt.seuil||0.875))+'/'+qs.length+'.'+(opt.note?' '+opt.note:'')+'</p><p><label><input type="radio" name="m" value="train" checked> Entraînement : correction après chaque question</label><br><label><input type="radio" name="m" value="exam"> Examen : correction à la fin</label></p><p class="muted">Meilleur score : '+best(id)+'/'+qs.length+'</p><button class="btn" id="go">Commencer</button></div>';
  el.querySelector('#go').onclick=()=>{mode=el.querySelector('input:checked').value;i=0;ans=[];render()}};
 function render(){if(i>=qs.length)return end();const q=qs[i];
  el.innerHTML='<div class="card"><div class="bar"><i style="width:'+(i/qs.length*100)+'%"></i></div><p class="muted">Question '+(i+1)+' / '+qs.length+'</p>'+(q.img?'<div class="big" style="text-align:center">'+imageTag({img:q.img,n:q.q})+'</div>':(q.svg?'<div class="big" style="text-align:center">'+q.svg+'</div>':''))+'<h2>'+esc(q.q)+'</h2><p><button class="btn alt" id="sp" type="button">🔊 Écouter</button></p><div id="o"></div><div class="fb" id="fb"></div><div id="ex"></div><p><button class="btn" id="nx" disabled>'+(i===qs.length-1?'Terminer':'Suivant')+'</button></p></div>';
  const o=el.querySelector('#o');done=false;el.querySelector('#sp').onclick=()=>speak(q.q+'. '+q.o.map((t,k)=>String.fromCharCode(65+k)+', '+t).join('. '));
  q.o.forEach((t,k)=>{const b=document.createElement('button');b.type='button';b.className='opt';b.textContent=String.fromCharCode(65+k)+'. '+t;b.onclick=()=>pick(k);o.append(b)});
  el.querySelector('#nx').onclick=()=>{i++;render();window.scrollTo(0,0)}}
 function pick(k){if(done&&mode==='train')return;const q=qs[i],bs=el.querySelectorAll('.opt');ans[i]=k;
  if(mode==='exam'){bs.forEach((b,j)=>b.classList.toggle('sel',j===k));el.querySelector('#nx').disabled=false;return}
  done=true;mark(q,k===q.a);bs.forEach((b,j)=>{b.disabled=true;if(j===q.a)b.classList.add('ok');else if(j===k)b.classList.add('ko')});
  el.querySelector('#fb').textContent=k===q.a?'✓ Bonne réponse':'✗ Mauvaise réponse';el.querySelector('#fb').style.color=k===q.a?'var(--ok)':'var(--ko)';
  if(q.e)el.querySelector('#ex').innerHTML='<div class="ex"><b>À retenir :</b> '+esc(q.e)+'</div>';el.querySelector('#nx').disabled=false}
 function end(){const sc=qs.filter((q,j)=>ans[j]===q.a).length,need=Math.ceil(qs.length*(opt.seuil||0.875)),ok=sc>=need;best(id,sc);hist(opt.titre||id,sc,qs.length);if(mode==='exam')qs.forEach((q,j)=>mark(q,ans[j]===q.a));
  el.innerHTML='<div class="card"><h2>'+(ok?'🎉 Réussi':'À retravailler')+'</h2><p style="font-size:1.4rem"><b>'+sc+' / '+qs.length+'</b> (seuil '+need+')</p><button class="btn" id="again">Recommencer</button></div>'+qs.map((q,j)=>ans[j]===q.a?'':'<div class="card"><p><b>'+esc(q.q)+'</b></p>'+(q.img?'<div class="big">'+imageTag({img:q.img,n:q.q})+'</div>':(q.svg?'<div class="big">'+q.svg+'</div>':''))+'<p>Votre réponse : '+(ans[j]==null?'aucune':esc(q.o[ans[j]]))+' ✗<br>Bonne réponse : <b>'+esc(q.o[q.a])+'</b></p>'+(q.e?'<div class="ex">'+esc(q.e)+'</div>':'')+'</div>').join('');
  el.querySelector('#again').onclick=start;window.scrollTo(0,0)}
 start()}
function signQuiz(n){const S=window.SIGNS;return shuffle(S).slice(0,n).map(s=>{const same=shuffle(S.filter(x=>x.f===s.f&&x.n!==s.n)),other=shuffle(S.filter(x=>x.f!==s.f)),w=same.concat(other).slice(0,3).map(x=>x.n),o=shuffle([s.n].concat(w));return{svg:svg(s),q:'Que signifie ce panneau ?',o:o,a:o.indexOf(s.n),e:s.e}})}
window.CP={LS:LS,hid:hid,speak:speak,mark:mark,svg:svg,quiz:quiz,signQuiz:signQuiz,shuffle:shuffle,esc:esc,best:best};
const th=LS('cp_theme');if(th)document.documentElement.dataset.theme=th;
document.addEventListener('DOMContentLoaded',()=>{const b=document.createElement('button');b.id='th';b.type='button';b.textContent='🌙';b.title='Mode nuit';b.onclick=()=>{const r=document.documentElement,d=r.dataset.theme==='dark'||(!r.dataset.theme&&matchMedia('(prefers-color-scheme: dark)').matches),n=d?'light':'dark';r.dataset.theme=n;LS('cp_theme',n)};const h=document.querySelector('header.top .wrap');if(h)h.append(b)});
})();
