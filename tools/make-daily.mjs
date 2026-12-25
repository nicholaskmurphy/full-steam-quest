// Fills docs/daily/ with questions for the Today's five page, taken from the game's own question bank. Run it after adding or fixing questions: node tools/make-daily.mjs
// One small script file per grade. Each holds up to 120 questions in each of five subjects, already shuffled, and the page uses one per subject per day.
import {spawn} from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))), port=+(process.env.CDP_PORT||9461), out=path.join(root,'docs/daily');
const chrome=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--remote-debugging-port='+port,'--user-data-dir='+fs.mkdtempSync(path.join(os.tmpdir(),'fsq-daily-')),'--window-size=500,400','--use-angle=metal','--allow-file-access-from-files','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{
  let tabs; for(let i=0;i<60;i++){ await sleep(200); try{ tabs=await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if(tabs.length) break; }catch{} }
  const ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r); let id=0; const pend=new Map(); ws.onmessage=e=>{ const m=JSON.parse(e.data); if(pend.has(m.id)){ pend.get(m.id)(m.result||m.error); pend.delete(m.id); } };
  const send=(method,params={})=>new Promise(r=>{ pend.set(++id,r); ws.send(JSON.stringify({id,method,params})); });
  const ev=async x=>{ const r=await send('Runtime.evaluate',{expression:x,returnByValue:true}); if(r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };
  await send('Page.navigate',{url:'file://'+root+'/docs/play.html'}); for(let i=0;i<200;i++){ await sleep(150); try{ if(await ev("!!window.__game&&!document.getElementById('go').disabled")) break; }catch{} }
  fs.mkdirSync(out,{recursive:true});
  for(let gr=0;gr<9;gr++){
    // text questions only: anything that needs a drawing stays in the game. A reading passage comes along as text.
    const bank=await ev(`(()=>{ const g=__game, out={}, seen=new Set(), d=document.createElement('div'); g.P.grade=${gr}; g.H.focusGoal=true; g.P.srs=[]; for(let i=0;i<9000;i++){ const q=g.makeQ(); let pas=''; if(q.art){ d.innerHTML=q.art; const p=d.querySelector('.passage'); if(!p||d.querySelector('svg')) continue; pas=p.textContent.trim(); }
      const o=out[q.subject]||(out[q.subject]=[]), key=q.subject+q.q+pas; if(o.length>=120||seen.has(key)||q.choices.length!==4||new Set(q.choices.map(String)).size!==4||!q.why||q.q.length>240||pas.length>420||/picture|shown|tap |below|listen/i.test(q.q)) continue; seen.add(key);
      const r=[q.q,String(q.a),q.choices.filter(c=>c!==q.a).map(String),q.hint||'Read it once more and rule out the answers that cannot be right.',q.why]; if(r[2].length!==3) continue; if(pas) r.push(pas); o.push(r); } return out; })()`);
    const keys=['Math','Reading','Science','History & Geography','Reasoning'], pack=keys.map(k=>bank[k]||[]); if(pack.some(a=>a.length<20)) throw new Error('grade '+gr+' is short of questions: '+pack.map(a=>a.length));
    // neighbours in the list come out of the game at random already; keep word-for-word repeats of the same opening apart
    const file=path.join(out,'g'+gr+'.js'); fs.writeFileSync(file,'FSQ_BANK('+gr+','+JSON.stringify(pack)+');\n'); console.log('grade',gr,pack.map(a=>a.length).join(' '),(fs.statSync(file).size/1024|0)+' KB');
  }
} finally{ chrome.kill(); }
