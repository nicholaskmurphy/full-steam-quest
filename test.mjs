// Loads a page in headless Chrome over CDP, plays to the first quiz, reports JS errors, saves a screenshot.
import {spawn} from 'node:child_process'; import fs from 'node:fs';
const [url,shot,w='1200',h='630']=process.argv.slice(2);
const chrome=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--remote-debugging-port='+(process.env.CDP_PORT||9333),'--user-data-dir=/tmp/fsq-chrome-'+Date.now(),`--window-size=${w},${h}`,'--use-angle=metal','--enable-gpu','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{
  let tabs; for(let i=0;i<40;i++){ await sleep(250); try{ tabs=await (await fetch('http://127.0.0.1:'+(process.env.CDP_PORT||9333)+'/json')).json(); if(tabs.length) break; }catch{} }
  const ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
  let id=0; const pend=new Map(), errs=[];
  ws.onmessage=e=>{ const m=JSON.parse(e.data); if(m.id&&pend.has(m.id)){ pend.get(m.id)(m.result||m.error); pend.delete(m.id); }
    if(m.method==='Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
    if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error') errs.push('console: '+m.params.args.map(a=>a.value||a.description).join(' ')); };
  const send=(method,params={})=>new Promise(r=>{ pend.set(++id,r); ws.send(JSON.stringify({id,method,params})); });
  const ev=async x=>(await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true})).result?.value;
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:+w,height:+h,deviceScaleFactor:1,mobile:false});
  const t0=Date.now(); await send('Page.navigate',{url});
  let ready=false; for(let i=0;i<120&&!ready;i++){ await sleep(250); ready=await ev("!!document.getElementById('go')&&!document.getElementById('go').disabled&&!!window.__game"); }
  console.log('ready',ready,'in',Date.now()-t0,'ms');
  if(!ready) throw new Error('Game did not boot: '+errs.join(' '));
  const titleTime=await ev('window.__game.G.time');
  await sleep(350);
  if(await ev('window.__game.G.time')!==titleTime) throw new Error('Simulation running under title screen');
  console.log('start card:',await ev("document.querySelector('#start .label').textContent+' | '+document.getElementById('twoBtn').title+' | boot hidden='+document.getElementById('boot').hidden"));
  await ev("document.getElementById('go').click()"); await sleep(2500);
  console.log('loco:',await ev("(()=>{const g=window.__game,m=g.LOCO_META&&g.LOCO_META[g.P.sel.loco];return m?m[1]:String(g.P.sel.loco)})()"),'| started',await ev('window.__game.G.started'));
  const names=await ev("(()=>{const g=window.__game; const out=[]; for(let i=0;i<g.LOCOS.length;i++){ try{ g.ensureLoco(i); out.push(i);}catch(e){ out.push(i+':'+e.message);} } return out.join(',')})()");
  console.log('locos built:',names);
  const gordon=await ev(`(()=>{
    const g=window.__game, original=g.P.sel.loco, xp=g.P.xp;
    g.openTrainPick();
    const tile=document.getElementById('pick-loco-23');
    if(!tile||!tile.textContent.includes('Gordon')) return false;
    tile.click();
    const l=g.LOCOS[23];
    if(g.P.sel.loco!==23||g.P.xp!==xp||!l.grp.visible||!l.tender.grp.visible) return false;
    g.bpOpen();
    const spec=document.getElementById('bpSpecs').textContent;
    g.bpClose();
    g.openTrainPick();
    document.getElementById('pick-loco-'+original).click();
    return g.P.sel.loco===original&&!l.grp.visible&&!l.tender.grp.visible&&spec.includes('4-6-2')&&spec.includes('12 + 6 tender');
  })()`);
  if(!gordon) throw new Error('Gordon train picker, tender or blueprint failed');
  console.log('Gordon: free selection, blueprint and switching passed');
  const q=await ev("(()=>{const g=window.__game; let bad=0,txt=''; for(let i=0;i<1500;i++){ const q=g.makeQ(); const s=JSON.stringify(q); if(!q||!q.q) bad++; txt+=s; } return JSON.stringify({bad,oldBrand:/Big Boy(?! 4014)|Union Pacific|Shinkansen|N700|Cass|The General|Tom Thumb|The Rocket/.test(txt+JSON.stringify(g.LOCO_META||'')+document.body.textContent),milo:(txt.match(/Milo/g)||[]).length,titan:(txt.match(/Titan/g)||[]).length}) })()");
  console.log('questions:',q);
  const sample=await ev(`(()=>{
    const g=window.__game, initial=g.P.grade, result=[];
    for(let grade=0;grade<=8;grade++){
      g.setGrade(grade,false);
      let jobs=0;
      for(let i=0;i<300;i++){
        const q=g.makeQ(), choices=q.choices.map(x=>String(x).replace(/−/g,'-'));
        if(!q.q||!q.choices.includes(q.a)||choices.length!==new Set(choices).size||/NaN|undefined/.test(JSON.stringify(q))) return q;
        if(q.kind==='dispatch') jobs++;
      }
      result.push(jobs);
    }
    g.setGrade(initial,false); return result;
  })()`);
  console.log('Dispatch jobs in 300 questions per grade:',sample);
  if(!Array.isArray(sample)||sample.length!==9||sample.some(n=>n<1)||JSON.parse(q).bad||JSON.parse(q).oldBrand) throw new Error('Question validation failed');
  await ev("window.__game.openQuiz&&window.__game.openQuiz()"); await sleep(600);
  console.log('quiz open:',await ev("document.body.classList.contains('quizzing')+' | '+document.getElementById('qText').textContent.slice(0,80)"));
  // Station help: coasting slowly up to the platform with no button held stops the train and opens the dock question.
  await ev("localStorage.clear()"); await send('Page.navigate',{url}); await sleep(500);
  for(let i=0;i<120&&!(await ev("!!window.__game&&!document.getElementById('go').disabled"));i++) await sleep(250);
  await ev("document.getElementById('go').click()"); await sleep(300);
  await ev("(()=>{const g=window.__game,st=g.ST[g.G.target];g.G.s=((st.s-28)%g.L+g.L)%g.L;g.G.v=5})()"); await sleep(9000);
  const docked=await ev("document.body.classList.contains('quizzing')");
  console.log('coasting stop at the platform:',docked);
  if(!docked) throw new Error('Station help did not stop a coasting train');
  if(shot){ await ev("location.reload()"); await sleep(4000); await ev("document.getElementById('go').click()"); await sleep(3500);
    const r=await send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(shot,Buffer.from(r.data,'base64')); console.log('shot',shot); }
  console.log('errors:',errs.length,errs.slice(0,8));
  if(errs.length||names!==Array.from({length:24},(_,i)=>i).join(',')) process.exitCode=1;
} finally { chrome.kill(); }
