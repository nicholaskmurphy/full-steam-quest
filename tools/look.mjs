// Quick look at the built game from chosen spots, skies and views. Usage: node tools/look.mjs <out-dir> [WxH] '<json list of shots>'
//   a shot: {"name":"a","s":300,"sky":0,"cam":{"yaw":2.5,"pitch":0.1,"dist":28},"loco":1,"v":12,"js":"any page code","wait":600}
import {spawn} from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import {fileURLToPath} from 'node:url';
const [out,size,json]=process.argv.slice(2); const [W,H]=size.split('x').map(Number), shots=JSON.parse(json.startsWith('[')?json:fs.readFileSync(json,'utf8'));
fs.mkdirSync(out,{recursive:true});
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))), port=+(process.env.CDP_PORT||9441);
const chrome=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--remote-debugging-port='+port,'--user-data-dir='+fs.mkdtempSync(path.join(os.tmpdir(),'fsq-look-')),`--window-size=${W},${H}`,'--use-angle=metal','--enable-gpu','--hide-scrollbars','--allow-file-access-from-files','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{
  let tabs; for(let i=0;i<60;i++){ await sleep(200); try{ tabs=await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if(tabs.length) break; }catch{} }
  const ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
  let id=0; const pend=new Map(), errs=[]; ws.onmessage=e=>{ const m=JSON.parse(e.data); if(pend.has(m.id)){ pend.get(m.id)(m.result||m.error); pend.delete(m.id); } if(m.method==='Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description); };
  const send=(method,params={})=>new Promise(r=>{ pend.set(++id,r); ws.send(JSON.stringify({id,method,params})); });
  const ev=async x=>{ const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:+(process.env.DPR||1),mobile:false});
  await send('Page.navigate',{url:process.env.URL_||('file://'+root+'/docs/play.html')});
  for(let i=0;i<200;i++){ await sleep(150); try{ if(await ev("!!window.__game&&!document.getElementById('go').disabled")) break; }catch{} }
  await ev("document.getElementById('go').click(); 1"); await sleep(400);
  for(const q of shots){
    const r=await ev(`(()=>{ const g=__game; ${q.loco!==undefined?`g.P.own.loco=g.LOCOS.map((_,i)=>i); g.P.sel.loco=${q.loco}; g.ensureLoco(${q.loco}); g.applyLook();`:''} ${q.sky!==undefined?`g.setSky(${q.sky},true);`:''} ${q.s!==undefined?`g.G.s=${q.s};`:''} g.G.v=${q.v||0}; g.G.power=${q.v?.7:0}; ${q.cam?`Object.assign(g.cam,{free:true,init:false},${JSON.stringify(q.cam)});`:'g.cam.free=false;'} ${q.js||''}; return 1; })()`);
    if(q.hud===false) await ev("document.body.classList.add('noHud');1").catch(()=>{});
    await sleep(q.wait||900);
    const p=await send('Page.captureScreenshot',{format:'jpeg',quality:90}); fs.writeFileSync(path.join(out,q.name+'.jpg'),Buffer.from(p.data,'base64'));
    if(q.eval) console.log(q.name,JSON.stringify(await ev(q.eval)));
  }
  console.log(errs.length?'ERRORS\n'+errs.join('\n'):'no page errors');
} finally{ chrome.kill(); }
