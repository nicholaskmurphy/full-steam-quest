/* Today's five: one question from each of five subjects, new every day, the same five for everyone in that grade.
   The questions are sampled from the game's own bank by tools/make-daily.mjs and served from this site. Nothing you answer leaves this page. */
(function(){
'use strict';
var root=document.querySelector('[data-five]'); if(!root) return;
var GN=['K','1st','2nd','3rd','4th','5th','6th','7th','8th'], LONG=['Kindergarten','1st grade','2nd grade','3rd grade','4th grade','5th grade','6th grade','7th grade','8th grade'],
    SUB=['Math','Reading','Science','History and geography','Logic'], KEY='fsq-five', CAR=['#c8553d','#e0a92e','#3f8f6b','#3a76b0','#8a5aa8'];
var now=new Date(), day=Math.floor((Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())-Date.UTC(2026,0,1))/864e5), dayName=now.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'});
var bank={}, waiting={}, S=null, reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
window.FSQ_BANK=function(g,p){ bank[g]=p; (waiting[g]||[]).forEach(function(f){ f(); }); waiting[g]=[]; };
function el(tag,cls,text){ var e=document.createElement(tag); if(cls) e.className=cls; if(text!==undefined) e.textContent=text; return e; }
function load(g,done){ if(bank[g]) return done(); (waiting[g]=waiting[g]||[]).push(done); if(waiting[g].length>1) return; var s=document.createElement('script'); s.src='daily/g'+g+'.js'; s.onerror=function(){ waiting[g]=[]; s.remove(); card.textContent=''; card.append(el('p','five-q','The questions did not load. Check the connection and pick a grade again.')); }; document.head.appendChild(s); }
/* a small seeded shuffle, so everyone sees the answers in the same order too */
function mix(a,seed){ a=a.slice(); var x=(seed*2654435761)>>>0||1; for(var i=a.length-1;i>0;i--){ x^=x<<13; x>>>=0; x^=x>>>17; x^=x<<5; x>>>=0; var j=x%(i+1), t=a[i]; a[i]=a[j]; a[j]=t; } return a; }
function five(g){ return bank[g].map(function(list,i){ var n=list.length, r=list[((day+i*7)%n+n)%n]; return {sub:SUB[i],q:r[0],a:r[1],c:mix([r[1]].concat(r[2]),day*10+i+g*131),hint:r[3],why:r[4],pas:r[5]||''}; }); }
function save(){ try{ localStorage.setItem(KEY,JSON.stringify({g:S.g,day:day,res:S.res})); }catch(_){} }
function saved(){ try{ return JSON.parse(localStorage.getItem(KEY))||null; }catch(_){ return null; } }

root.textContent='';
var head=el('div','five-head'), ttl=el('div'), h=el(root.dataset.five==='page'?'h1':'h2','',"Today's five"), chips=el('div','five-grades'), train=el('div','five-train'), card=el('div','five-card'); ttl.append(h,el('p','five-date',dayName+'. Five subjects, one question each.')); chips.setAttribute('role','group'); chips.setAttribute('aria-label','Grade'); card.setAttribute('aria-live','polite');
GN.forEach(function(n,g){ var b=el('button','',n); b.type='button'; b.setAttribute('aria-label',LONG[g]); b.addEventListener('click',function(){ start(g); }); chips.append(b); });
head.append(ttl,chips); root.append(head,train,card);

function drawTrain(){ var s='<svg viewBox="0 0 720 96" role="img" aria-label="'+S.res.length+' of 5 cars loaded"><path d="M0 88H720" stroke="#6b7f88" stroke-width="3"/><path d="M0 93H720" stroke="#3a4b54" stroke-width="5" stroke-dasharray="9 9"/><g class="five-move">';
  s+='<g><path d="M22 74h110V44h-12V24h-6V18H84v6h-6v20H60V28h4v-6H44v6h4v16H30q-10 2-10 16z" fill="#b5432e"/><path d="M84 30h30v12H84z" fill="#ffd98a"/><path d="M22 58h100" stroke="#f0b03c" stroke-width="3"/><path d="M8 80l16-14v14z" fill="#f0b03c"/><circle cx="24" cy="52" r="5" fill="#fff3cf"/>'; [40,66,92].forEach(function(x){ s+='<circle cx="'+x+'" cy="76" r="11" fill="#39464d" stroke="#aebfc6" stroke-width="3"/>'; }); s+='<circle cx="118" cy="80" r="7" fill="#39464d" stroke="#aebfc6" stroke-width="2.500"/></g>';
  for(var i=0;i<5;i++){ var x=144+i*114, r=S.res[i]; s+='<g><path d="M'+(x-12)+' 72h12" stroke="#6b7f88" stroke-width="3"/><path d="M'+x+' 66h102v8H'+x+'z" fill="#2b373d"/>'; if(r!==undefined) s+='<g class="'+(i===S.res.length-1?'five-drop':'')+'"><rect x="'+(x+5)+'" y="30" width="92" height="36" rx="2" fill="'+CAR[i]+'"/>'+[20,35,50,65,80].map(function(k){ return '<path d="M'+(x+3+k)+' 33v30" stroke="#0003" stroke-width="3"/>'; }).join('')+(r?'<path d="M'+(x+51)+' 36l3.700 7.500 8.300 1.200-6 5.800 1.400 8.200-7.400-3.900-7.400 3.900 1.400-8.200-6-5.800 8.300-1.200z" fill="#fff3cf"/>':'')+'</g>'; else s+='<rect x="'+(x+6)+'" y="31" width="90" height="34" rx="2" fill="none" stroke="#6b7f88" stroke-dasharray="5 5" stroke-width="2"/>'; [18,34,70,86].forEach(function(k){ s+='<circle cx="'+(x+k)+'" cy="80" r="6.500" fill="#39464d" stroke="#aebfc6" stroke-width="2.500"/>'; }); s+='</g>'; }
  train.innerHTML=s+'</g></svg>'; }

function start(g,res){ S={g:g,res:res||[],qs:null}; [].forEach.call(chips.children,function(b,i){ b.setAttribute('aria-pressed',String(i===g)); }); drawTrain(); card.textContent=''; card.append(el('p','five-q','Loading the questions.')); load(g,function(){ if(S.g!==g) return; S.qs=five(g); if(!res) save(); printSheet(); show(); }); }
function show(){ card.classList.remove('done'); var i=S.res.length; card.textContent=''; if(i>=5) return finish(); var q=S.qs[i], missed=false;
  card.append(el('p','five-sub',(i+1)+' of 5. '+q.sub)); if(q.pas) card.append(el('p','five-pas',q.pas)); card.append(el('p','five-q',q.q)); var box=el('div','five-choices'), note=el('p','five-note'); note.setAttribute('role','status');
  q.c.forEach(function(c){ var b=el('button','',c); b.type='button'; b.addEventListener('click',function(){
    if(c!==q.a){ missed=true; b.disabled=true; b.classList.add('no'); note.textContent='Not that one. Hint: '+q.hint; return; }
    [].forEach.call(box.children,function(x){ x.disabled=true; }); b.classList.add('yes'); S.res.push(missed?0:1); save(); drawTrain(); note.textContent=''; note.append(el('b','',missed?'Got it. ':'Right. '),document.createTextNode(q.why));
    var n=el('button','btn',S.res.length<5?'Next question':'See how you did'); n.type='button'; n.addEventListener('click',function(){ show(); card.scrollIntoView({block:'nearest'}); var f=card.querySelector('.five-choices button,.btn'); if(f) f.focus({preventScroll:true}); }); card.append(n); n.focus({preventScroll:true}); }); box.append(b); });
  card.append(box,note); }
function score(){ return S.res.reduce(function(a,b){ return a+b; },0); }
function finish(){ card.classList.add('done'); var n=score(); if(!reduce) train.classList.add('go'); setTimeout(function(){ train.classList.remove('go'); },2600);
  card.append(el('p','five-sub','All five cars loaded'),el('p','five-q',n===5?'Five for five on the first try.':n===0?'You worked out all five.':n+' of 5 on the first try, and you worked out the rest.'),el('p','five-note','Come back tomorrow for five new ones, or try another grade.'));
  var row=el('div','five-row'), play=el('a','btn','Play at this grade'), sh=el('button','btn ghost','Share'), pr=el('button','btn ghost','Print these five'); play.href='play.html?grade='+S.g; sh.type=pr.type='button';
  sh.addEventListener('click',function(){ var t='Full Steam Quest: today’s five, '+LONG[S.g]+'\n🚂'+S.res.map(function(r){ return r?'🟩':'🟨'; }).join(''), u='https://fullsteamquest.com/today', ok=function(){ sh.textContent='Copied'; setTimeout(function(){ sh.textContent='Share'; },2500); }, by=function(){ sh.textContent='Copy did not work here'; };
    if(navigator.share&&matchMedia('(pointer:coarse)').matches) navigator.share({text:t,url:u}).catch(function(){}); else if(navigator.clipboard) navigator.clipboard.writeText(t+'\n'+u).then(ok,by); else by(); });
  pr.addEventListener('click',function(){ window.print(); }); row.append(play,sh,pr); card.append(row); }

/* the sheet that prints: five questions with room to write, and the answers at the bottom */
var sheet=el('div','five-print'); document.body.append(sheet);
function printSheet(){ sheet.textContent=''; sheet.append(el('h1','',"Today's five: "+LONG[S.g]),el('p','',dayName+'.  Name: ______________________________')); var ol=el('ol'); S.qs.forEach(function(q){ var li=el('li'); li.append(el('b','',q.sub)); if(q.pas) li.append(el('p','',q.pas)); li.append(el('p','',q.q)); li.append(el('p','opts',q.c.map(function(c,i){ return 'ABCD'[i]+'.  '+c; }).join('      '))); ol.append(li); }); sheet.append(ol,el('p','key','Answers: '+S.qs.map(function(q,i){ return (i+1)+' '+'ABCD'[q.c.indexOf(q.a)]; }).join(',  ')+'.   Free at fullsteamquest.com')); }

var s=saved(), want=/[?&]grade=([0-8k])\b/i.exec(location.search), g=want?(/k/i.test(want[1])?0:+want[1]):s&&s.g>=0&&s.g<9?s.g:2;
start(g,s&&s.day===day&&s.g===g&&Array.isArray(s.res)?s.res.slice(0,5):null);
if(root.dataset.five==='page'){ var p=document.getElementById('fivePrint'); if(p) p.addEventListener('click',function(){ window.print(); }); }
})();
