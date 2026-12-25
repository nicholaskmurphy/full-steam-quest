// Device smoke test: serves docs/ on a local port and checks the built site in headless Chrome at
// Chromebook, iPad (landscape and portrait) and four phone sizes in both directions. Usage: node test-devices.mjs [screenshot-dir]
// Checks per device: 0 JS errors, no requests leaving the site, start / driving / quiz layouts stay on screen with
// no overlapping HUD parts, touch targets are at least 44px, all 24 engines build, and the anonymous event hooks fire
// (in 'debug' mode, which sends nothing).
// On touch devices it plays the way a kid would, with real touch events only (CDP Input.dispatchTouchEvent): tap Start,
// hold Go, release to coast, tap or swipe to change cameras, use the horn with Go, reverse,
// open the Shop, and hold Brake until the dock question opens.
// To run devices side by side, give each run some of them and its own port: DEVICE='iPad landscape,iPad portrait' CDP_PORT=9341 node test-devices.mjs
// It also measures how much of the driving picture is covered by painted controls and holds it to a budget:
// under 20% on a phone held upright, under 15% on a phone held sideways (measured the same way, the old button pad and panels covered 40% to 68% on these phones).
import {spawn} from 'node:child_process'; import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import os from 'node:os';
const ROOT=path.join(path.dirname(new URL(import.meta.url).pathname),'docs'), shotDir=process.argv[2];
const DEVICES=[
  {name:'Chromebook',w:1366,h:768,dpr:1,touch:false},
  {name:'iPad landscape',w:1024,h:768,dpr:2,touch:true},
  {name:'iPad portrait',w:768,h:1024,dpr:2,touch:true},
  {name:'iPhone portrait',w:390,h:844,dpr:3,touch:true},
  {name:'iPhone landscape',w:844,h:390,dpr:3,touch:true},
  {name:'Small phone portrait',w:360,h:640,dpr:3,touch:true},
  {name:'Small phone landscape',w:667,h:375,dpr:2,touch:true},
  {name:'Tiny phone portrait',w:320,h:568,dpr:2,touch:true},
];
const PICK=(process.env.DEVICE||'').split(',').map(s=>s.trim()).filter(Boolean), RUN=PICK.length?DEVICES.filter(d=>PICK.includes(d.name)):DEVICES;
if(PICK.length&&RUN.length!==PICK.length){ console.error('unknown device in DEVICE: '+PICK.join(', ')); process.exit(2); }
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.woff2':'font/woff2'};
const server=http.createServer((q,r)=>{ let p=decodeURIComponent(q.url.split('?')[0]); if(p.endsWith('/')) p+='index.html';
  const f=path.join(ROOT,p); if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){ r.writeHead(404); r.end('not found'); return; }
  r.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'}); fs.createReadStream(f).pipe(r); });
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const BASE=`http://127.0.0.1:${server.address().port}/`, CDP=+(process.env.CDP_PORT||9334);
const chrome=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${CDP}`,'--user-data-dir='+fs.mkdtempSync(path.join(os.tmpdir(),'fsq-dev-')),'--window-size=1400,900','--use-angle=metal','--enable-gpu','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let failed=0; const check=(ok,msg)=>{ if(!ok) failed++; console.log((ok?'  ok   ':'  FAIL ')+msg); };

// Runs in the page. Returns layout problems for the given element ids / selectors.
const LAYOUT=`(ids,opts)=>{ opts=opts||{}; const vw=innerWidth,vh=innerHeight,out=[],boxes=[];
  const vis=el=>{ if(!el) return null; const cs=getComputedStyle(el); if(el.hidden||cs.display==='none'||cs.visibility==='hidden'||+cs.opacity===0) return null; const r=el.getBoundingClientRect(); return r.width>1&&r.height>1?r:null; };
  for(const id of ids){ const el=document.querySelector(id), r=vis(el); if(!r){ if((opts.need||[]).includes(id)) out.push(id+' is not visible'); continue; }
    if(r.left<-1||r.top<-1||r.right>vw+1||r.bottom>vh+1) out.push(id+' is clipped: '+[r.left,r.top,r.right,r.bottom].map(Math.round).join(',')+' in '+vw+'x'+vh);
    boxes.push([id,r]); }
  if(!opts.noOverlap) for(let i=0;i<boxes.length;i++) for(let j=i+1;j<boxes.length;j++){ const a=boxes[i][1],b=boxes[j][1], ox=Math.min(a.right,b.right)-Math.max(a.left,b.left), oy=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
    if(ox>2&&oy>2) out.push(boxes[i][0]+' overlaps '+boxes[j][0]+' by '+Math.round(ox)+'x'+Math.round(oy)); }
  for(const sel of opts.targets||[]) for(const el of document.querySelectorAll(sel)){ const r=vis(el); if(!r) continue; const nm=sel+'['+(el.id||el.textContent.trim().slice(0,14))+']';
    if(r.width<44||r.height<44) out.push(nm+' touch target is '+Math.round(r.width)+'x'+Math.round(r.height));
    if(!opts.scrolls&&(r.left<-1||r.top<-1||r.right>vw+1||r.bottom>vh+1)) out.push(nm+' is off screen'); }
  if(document.documentElement.scrollWidth>vw+1) out.push('page scrolls sideways: '+document.documentElement.scrollWidth+' > '+vw);
  return out; }`;

// Runs in the page. The share of the screen (0 to 1) covered by painted, visible page parts: anything with a background colour or picture.
// See-through touch areas and bare text do not count. The 3D canvas and full-screen effect layers are left out.
const COVER=`()=>{ const vw=innerWidth,vh=innerHeight,g=2,W=Math.ceil(vw/g),Hh=Math.ceil(vh/g),grid=new Uint8Array(W*Hh);
  for(const el of document.body.querySelectorAll('*')){ if(el.tagName==='CANVAS'||el.tagName==='SCRIPT'||el.tagName==='STYLE'||el.closest('svg,#cabWipers,#flash,.veil')) continue;
    if(!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})) continue; const cs=getComputedStyle(el), m=cs.backgroundColor.match(/[\\d.]+/g)||[], a=m.length>3?+m[3]:m.length===3?1:0;
    if(a<.15&&cs.backgroundImage==='none') continue; const r=el.getBoundingClientRect(); if(r.width<2||r.height<2) continue;
    const x0=Math.max(0,Math.floor(r.left/g)),x1=Math.min(W,Math.ceil(r.right/g)),y0=Math.max(0,Math.floor(r.top/g)),y1=Math.min(Hh,Math.ceil(r.bottom/g));
    for(let y=y0;y<y1;y++) grid.fill(1,y*W+x0,y*W+x1); }
  let n=0; for(let i=0;i<grid.length;i++) n+=grid[i]; return n/grid.length; }`;

try{
  let tabs; for(let i=0;i<40;i++){ await sleep(250); try{ tabs=await (await fetch(`http://127.0.0.1:${CDP}/json`)).json(); if(tabs.length) break; }catch{} }
  let ws;
  let id=0; const pend=new Map(); let errs=[], offsite=[];
  const onMessage=e=>{ const m=JSON.parse(e.data); if(m.id&&pend.has(m.id)){ pend.get(m.id)(m.result||m.error); pend.delete(m.id); }
    if(m.method==='Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
    if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error') errs.push('console: '+m.params.args.map(a=>a.value||a.description).join(' '));
    if(m.method==='Network.requestWillBeSent'){ const u=m.params.request.url; if(!u.startsWith(BASE)&&!/^(data|blob|about):/.test(u)) offsite.push(u); } };
  // Each device gets its own tab: touch input left over from the device before could swallow the next one's touches.
  const openTab=async target=>{ const old=ws; ws=new WebSocket(target.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r); ws.onmessage=onMessage; old?.close(); };
  await openTab(tabs.find(t=>t.type==='page')); let tabId=tabs.find(t=>t.type==='page').id;
  const send=(method,params={})=>new Promise(r=>{ pend.set(++id,r); ws.send(JSON.stringify({id,method,params})); });
  const ev=async x=>{ const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text); return r.result?.value; };
  const layout=(ids,opts)=>ev(`(${LAYOUT})(${JSON.stringify(ids)},${JSON.stringify(opts||{})})`);
  const center=async sel=>ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  const press=async(sel,holdMs,touch)=>{ const p=await center(sel);
    if(touch){ await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]}); await sleep(holdMs); await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); }
    else { await send('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1}); await sleep(holdMs); await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1}); } };
  const tp=(p,id=0)=>({x:Math.round(p.x),y:Math.round(p.y),id});
  const tap=async sel=>press(sel,70,true);
  // one finger: down at a, slide to b, and (unless keep) lift. Returns nothing; a kept finger is lifted with touchUp().
  const slide=async(a,b,keep,others=[])=>{ await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[...others,tp(a,9)]}); await sleep(40);
    for(let i=1;i<=8;i++){ await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[...others,tp({x:a.x+(b.x-a.x)*i/8,y:a.y+(b.y-a.y)*i/8},9)]}); await sleep(16); }
    if(!keep){ await sleep(40); await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:others}); } };
  const down=async sel=>{await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[tp(await center(sel))]});await sleep(100);};
  const up=async()=>{await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await sleep(100);};
  const until=async(expr,ms=6000)=>{ for(let t=0;t<ms;t+=100){ if(await ev(expr)) return true; await sleep(100); } return false; };
  const shot=async name=>{ if(!shotDir) return; fs.mkdirSync(shotDir,{recursive:true}); const r=await send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(path.join(shotDir,name+'.png'),Buffer.from(r.data,'base64')); };
  const freshTab=async()=>{ const t=await (await fetch(`http://127.0.0.1:${CDP}/json/new?about:blank`,{method:'PUT'})).json(); await openTab(t); await fetch(`http://127.0.0.1:${CDP}/json/close/${tabId}`); tabId=t.id;
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Page.addScriptToEvaluateOnNewDocument',{source:"window.FSQ_ANALYTICS={provider:'debug'};"}); };

  for(const d of RUN){ const tag=d.name.toLowerCase().replace(/\W+/g,'-'); errs=[]; offsite=[];
    await freshTab();
    console.log(`\n${d.name} (${d.w}x${d.h}${d.touch?', touch':''})`);
    const reduced=d.name==='Small phone landscape';
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:reduced?'reduce':'no-preference'}]});
    await send('Emulation.setDeviceMetricsOverride',{width:d.w,height:d.h,deviceScaleFactor:d.dpr,mobile:d.touch});
    await send('Emulation.setTouchEmulationEnabled',{enabled:d.touch,maxTouchPoints:d.touch?5:0});
    await send('Page.navigate',{url:BASE+'parents.html'}); await sleep(400); await ev('localStorage.clear()'); await send('Page.navigate',{url:BASE+'play.html?'+tag});
    let ready=false; for(let i=0;i<120&&!ready;i++){ await sleep(250); try{ ready=await ev("!!document.getElementById('go')&&!document.getElementById('go').disabled&&!!window.__game"); }catch{} }
    check(ready,'game loads and the start button is ready'); if(!ready) continue;
    if(d.touch) check(await ev("matchMedia('(pointer:coarse)').matches"),'page sees a touch screen');

    // start view
    let p=await layout(['#start .card'],{need:['#start .card'],targets:d.touch?['#go','#start button','#start a']:['#go']});
    check(!p.length,'start view fits'+(p.length?': '+p.join('; '):'')); await shot(tag+'-1-start');

    check(await ev("getComputedStyle(document.getElementById('start')).backgroundImage.includes('summit.jpg')&&performance.getEntriesByType('resource').some(r=>r.name.endsWith('/img/summit.jpg')&&r.decodedBodySize>0)"),'title art loaded');
    // driving view, started with a real tap
    await press('#go',60,d.touch); await sleep(1200);
    check(await ev('window.__game.G.started'),(d.touch?'tap':'click')+' on Start begins the game');
    check(await ev("window.__gameMusic.level===0 && !window.__gameMusic.state().on && document.getElementById('musicBtn').textContent==='Lo-fi: off'"),'lo-fi music starts off for a new player');
    check(await ev(reduced?'__game.cam.departure===1&&__game.cam.yaw<1':'__game.cam.departure===0&&__game.cam.yaw>2'),reduced?'reduced motion starts behind the engine':'opening view faces the engine');
    const HUD=['#dial','#strip','#bPower','#bBrake','#bHorn','#minimap','#switch','#toast','#cRev','#bCoal','#bTurbo','#wUnit'], phone=d.touch&&(d.w<700||d.h<520);
    p=await layout(HUD,{need:['#strip','#bPower','#bBrake','#bHorn'],targets:['#moreBtn','#bHorn','#bPower','#bBrake','.cbtn']});
    check(!p.length,'driving view fits, nothing clipped or overlapping'+(p.length?': '+p.join('; '):''));
    const cover=await ev(`(${COVER})()`), budget=!phone?.2:d.h>d.w?.2:.15;
    check(cover<budget,`controls cover ${(cover*100).toFixed(1)}% of the driving picture (budget ${budget*100}%)`);
    check(await ev("(()=>{const x=innerWidth*.5,y=innerHeight*.5,el=document.elementFromPoint(x,y);return el&&el.id==='c'})()"),'the middle of the screen is clear');
    check(await until("document.getElementById('bPower').classList.contains('cue')",3000),'Go is highlighted at rest'); await shot(tag+'-2-driving');
    const G='window.__game.G', IN='window.__game.input';
    if(!d.touch){
      // Keyboard and mouse holds both release to coast.
      await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowUp',code:'ArrowUp',windowsVirtualKeyCode:38}); await sleep(1500);
      check(await ev(G+".v>0.05&&document.getElementById('bPower').classList.contains('down')"),'holding the up arrow moves the train and Go lights up');
      await send('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowUp',code:'ArrowUp',windowsVirtualKeyCode:38}); await sleep(200);
      check(await ev("!"+IN+".power&&!document.getElementById('bPower').classList.contains('down')"),'letting go of the key coasts');
      await send('Input.dispatchKeyEvent',{type:'keyDown',key:'v',code:'KeyV',windowsVirtualKeyCode:86}); await send('Input.dispatchKeyEvent',{type:'keyUp',key:'v',code:'KeyV',windowsVirtualKeyCode:86}); await sleep(150);
      check(await ev("document.getElementById('viewLbl').textContent==='Side view'"),'V changes the view');
      await send('Input.dispatchKeyEvent',{type:'keyDown',key:'h',code:'KeyH',windowsVirtualKeyCode:72}); await sleep(150); const hk=await ev(IN+'.horn'); await send('Input.dispatchKeyEvent',{type:'keyUp',key:'h',code:'KeyH',windowsVirtualKeyCode:72});
      check(hk&&!(await ev(IN+'.horn')),'H sounds the horn');
      const brake=await center('#bBrake');
      const mouse=async type=>{await send('Input.dispatchMouseEvent',{type,...brake,button:'left',clickCount:1});await sleep(120);};
      await mouse('mousePressed');
      check(await ev(IN+'.brake&&!'+IN+'.power'),'mouse holds Brake');
      await mouse('mouseReleased');
      check(await ev('!'+IN+'.brake'),'mouse release clears Brake');
      await ev(`(()=>{const g=window.__game,st=g.ST[g.G.target];g.G.s=((st.s-30)%g.L+g.L)%g.L;g.G.v=6})()`);
      await mouse('mousePressed');
    } else {
      await down('#bPower'); await sleep(1400);
      check(await ev(G+'.v>0.05&&'+IN+'.power&&!'+IN+'.brake'),'Go drives while held');
      await up();
      check(await ev(G+'.v>0&&!'+IN+'.power&&!'+IN+'.brake'),'lifting the finger coasts');
      if(!reduced) check(await ev('__game.cam.departure>0'),'pulling away starts the chase camera move');
      const gas=await center('#bPower'), brake=await center('#bBrake');
      await slide(gas,{x:gas.x-80,y:gas.y},true);
      check(await ev('!'+IN+'.power'),'sliding off Go releases power before lifting'); await up();
      await down('#bPower');
      await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[tp(gas),tp(brake,1)]});await sleep(180);
      check(await ev(IN+".brake&&document.getElementById('bBrake').classList.contains('down')&&!document.getElementById('bPower').classList.contains('down')"),'Brake takes priority over Go');
      await send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});await sleep(150);
      check(await ev('!'+IN+'.power&&!'+IN+'.brake'),'cancelled fingers release both buttons');
      // Releasing a captured pointer must not tap the menu that replaced the controls.
      await down('#bPower');
      await ev("document.getElementById('moreBtn').click()");
      await up();
      check(await ev("!window.__game.input.power&&!document.getElementById('moreMenu').hidden&&!window.__game.G.menu"),'lifting Go leaves the menu open without choosing an item');
      await tap('#moreBtn'); await sleep(160);
      // 2. camera: tap or swipe the picture to switch views
      const v0=await ev("document.getElementById('viewLbl').textContent"), cx=d.w*.5, cy=d.h*.45;
      await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[tp({x:cx,y:cy})]}); await sleep(60); await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await sleep(150);
      const v1=await ev("document.getElementById('viewLbl').textContent");
      await slide({x:cx-60,y:cy},{x:cx+60,y:cy}); await sleep(150); const v2=await ev("document.getElementById('viewLbl').textContent");
      check(v1!==v0&&v2===v0,`tapping the picture steps to the next view and swiping steps back (${v0} > ${v1} > ${v2})`);
      check(await ev('__game.cam.departure===1'),'manual view choice ends the opening move');
      p=await layout([...HUD,'#viewTag']);
      check(!p.length,'camera label clears driving controls '+p.join(', '));
      // Crossing whistle while coasting.
      await ev(`(()=>{const g=window.__game,cr=g.CROSSINGS.find(c=>!g.SIGNALS.some(S=>{const k=((S.trig-(c.s+c.w0))%g.L+g.L)%g.L;return k<140}))||g.CROSSINGS[0];g.G.s=((cr.s+cr.w0+4)%g.L+g.L)%g.L;g.G.v=3;})()`); await sleep(400);
      check(await until("!document.getElementById('wUnit').hidden&&document.getElementById('wUnit').checkVisibility()",2000),'the whistle code shows up by the horn at a crossing');
      p=await layout(HUD,{targets:['#bHorn']}); check(!p.length,'the whistle code fits'+(p.length?': '+p.join('; '):''));
      const xp0=await ev('window.__game.P.xp'), hp=await center('#bHorn');
      // each blast is held until the game itself has counted it long enough (a slow test machine runs the game clock slow), like a kid watching the code light up
      for(const need of [.62,.62,.12,.62]){ await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[tp(hp,3)]}); await until('window.__game.WHIS.hold>='+need,4000); await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await until('window.__game.WHIS.hold===0',2000); await sleep(120); }
      check(await ev('window.__game.WHIS.done&&window.__game.P.xp>='+(xp0+10)),'long, long, short, long on the horn earns the crossing whistle'); await shot(tag+'-2b-whistle');
      // Sound the horn while driving with the other thumb.
      await down('#bPower');
      await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[tp(gas),tp(hp,3)]}); await sleep(150);
      const both=await ev(IN+'.horn&&'+IN+'.power'); await up();
      check(both&&await ev('!'+IN+'.horn&&!'+IN+'.power'),'two thumbs can drive and sound the horn together');
      // 4. too far: stopped past the platform, the Reverse button appears. Back up, stop, and go forward again.
      await ev(`(()=>{const g=window.__game,st=g.ST[g.G.target];g.G.s=(st.s+75)%g.L;g.G.v=0})()`);
      check(await until("!document.getElementById('cRev').hidden&&document.getElementById('cRev').checkVisibility()",2500),'Reverse shows up when the train has stopped past the platform');
      p=await layout(HUD,{targets:['.cbtn']}); check(!p.length,'Reverse fits'+(p.length?': '+p.join('; '):'')); await shot(tag+'-2c-reverse');
      await tap('#cRev'); await sleep(150); const dirB=await ev(G+'.dir'); await down('#bPower'); await sleep(1400); const vB=await ev(G+'.v'); await up();
      await down('#bBrake'); const stopped=await until('Math.abs('+G+'.v)<.01',6000); await up(); await tap('#cRev'); await sleep(150);
      check(dirB===-1&&vB<-.05&&stopped&&await ev(G+'.dir===1'),'Reverse backs the train up, and Forward sets it right again');
      // the fireman's job: Stoke fire is not on screen until the steam has dropped, then it is a hold button by the horn
      { const hid0=await ev("document.getElementById('bCoal').hidden"); await ev(G+'.psi=.3'); const shown=await until("!document.getElementById('bCoal').hidden&&document.getElementById('bCoal').checkVisibility()",2000);
        p=await layout(HUD,{targets:['.cbtn']}); const f0=await ev(G+'.fire'), cp=await center('#bCoal'); await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[tp(cp,4)]}); await sleep(500); const held=await ev(IN+'.coal');
        await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await sleep(100); const f1=await ev(G+'.fire'); await ev(G+'.psi=.8'); const gone=await until("document.getElementById('bCoal').hidden",2000);
        check(hid0&&shown&&!p.length&&held&&f1>f0&&gone&&!(await ev(IN+'.coal')),'Stoke fire appears only when the steam is low, and holding it feeds the fire'+(p.length?': '+p.join('; '):'')); }
      // 5. the menu, the helpers and the shop
      await tap('#moreBtn'); await sleep(200); await tap('#helpBtn'); const helpOn=await until("!document.getElementById('helpers').hidden",2000);
      check(await ev("document.getElementById('helpScroll').scrollTop===0&&document.getElementById('helpScroll').getBoundingClientRect().bottom<=document.getElementById('helpClose').getBoundingClientRect().top"),'Helpers opens at the top with Done outside the scrolling area');
      await ev("[...document.querySelectorAll('#helpList .tog')].find(b=>/Arcade/.test(b.textContent)).click()"); await tap('#helpClose'); await sleep(300);
      p=await layout(HUD,{need:['#bTurbo'],targets:['.cbtn']}); check(helpOn&&!p.length&&await ev("document.getElementById('helpers').hidden&&window.__game.H.arcade"),'Helpers open from the menu, and the arcade Turbo button fits by the horn'+(p.length?': '+p.join('; '):'')); await shot(tag+'-2g-arcade');
      await ev("window.__game.H.arcade=false;window.__game.syncPad()");
      await ev(`(()=>{const g=window.__game,st=g.ST[g.G.target];g.G.s=((st.s-150)%g.L+g.L)%g.L;g.G.v=0})()`); await sleep(200);
      await tap('#moreBtn'); await sleep(250);
      p=await layout(['#moreMenu'],{need:['#moreMenu'],targets:['#moreMenu button']}); check(!p.length,'the menu opens and fits'+(p.length?': '+p.join('; '):'')); await shot(tag+'-2d-menu');
      await tap('#shopBtn'); const shopOn=await until("document.body.classList.contains('shopping')&&!document.getElementById('shop').hidden",2500); await sleep(300);
      p=await layout(['#shop'],{need:['#shop'],targets:['#shopClose']}); await shot(tag+'-2e-shop'); await tap('#shopClose'); await sleep(400);
      check(shopOn&&!p.length&&await ev("!document.body.classList.contains('shopping')&&document.getElementById('moreMenu').hidden"),'the Shop opens from the menu and closes again'+(p.length?': '+p.join('; '):''));
      // Follow nested menus by touch. Bounding boxes alone miss controls covered by another panel.
      const panel=async(id,buttons)=>{
        await sleep(220);
        const result=await ev(`(()=>{
          const panels=[...document.querySelectorAll('.veil,#shop,#moreMenu')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible').map(e=>e.id);
          const bad=${JSON.stringify(buttons)}.filter(key=>{
            const el=document.getElementById(key); if(!el)return true;
            const r=el.getBoundingClientRect();
            return r.width<44||r.height<44||r.top<0||r.bottom>innerHeight||r.left<0||r.right>innerWidth||!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          });
          const root=document.getElementById('${id}');
          return {panels,bad,overflow:root.scrollWidth>root.clientWidth+1};
        })()`);
        check(result.panels.join()===id&&!result.bad.length&&!result.overflow,id+' alone with reachable controls '+JSON.stringify(result));
      };
      await tap('#moreBtn'); await panel('moreMenu',['shopBtn','locoNow','helpBtn','bpBtn','lgBtn','tellBtn','photoBtn','litBtn']);
      await tap('#locoNow'); await panel('trainPick',['tpClose','tpToShop','tpBlue']);
      await tap('#tpBlue'); await panel('bpVeil',['bpClose','bpNext','bpPrev']);
      await tap('#bpClose'); await tap('#moreBtn'); await sleep(180); await tap('#lgBtn');
      await panel('lgVeil',['lgClose']); await tap('#lgClose');
      await tap('#moreBtn'); await sleep(180); await tap('#locoNow'); await sleep(200); await tap('#tpToShop');
      await panel('shop',['shopClose','grp-body','grp-loco']);
      await tap('#grp-body'); await sleep(180);
      const box=await ev("(()=>{const r=document.querySelector('#shopList').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height-15,h:r.height}})()");
      await slide(box,{x:box.x,y:box.y-box.h*.68}); await sleep(300);
      check(box.h>=120&&await ev("document.getElementById('shopList').scrollTop>0"),'Paint items scroll by touch in a usable list');
      await panel('shop',['shopClose','grp-loco']); await tap('#grp-loco'); await sleep(180); await tap('#shopClose'); await sleep(200);
      // 6. roll up to the platform and hold Brake to stop there
      await ev(`(()=>{const g=window.__game,st=g.ST[g.G.target];g.G.s=((st.s-40)%g.L+g.L)%g.L;g.G.v=6})()`); await sleep(200); await shot(tag+'-2f-approach');
      await down('#bBrake');
    }
    // stopping at the platform opens the dock question by itself
    check(await until("document.body.classList.contains('quizzing')&&!document.getElementById('quiz').hidden",9000),(d.touch?'holding Brake stops the train at the platform':'braking at the platform')+' and the dock question opens'); await sleep(700);
    if(d.touch){
      await up();
      check(await ev("!window.__game.input.brake&&!(window.__fsqEvents||[]).some(e=>e[0]==='question_answered')"),'lifting Brake leaves the question unanswered');
    }
    else await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:10,y:10,button:'left',clickCount:1});
    check(await ev("document.body.classList.contains('quizzing')&&document.getElementById('qText').textContent.length>3"),'quiz opens with a question');
    p=await layout(['#quiz .card'],{need:['#quiz .card'],targets:['#quiz .choice','#qHintBtn'],scrolls:true});
    const fits=await ev("(()=>{const c=document.querySelector('#quiz .card');return c.scrollHeight<=c.clientHeight+2||getComputedStyle(c).overflowY!=='visible'})()");
    check(!p.length&&fits,'quiz view fits, answers are big enough to tap'+(p.length?': '+p.join('; '):'')); await shot(tag+'-3-quiz');
    // answer it (wait out the read-first pause), so question_answered is counted
    let answered=false; for(let i=0;i<40&&!answered;i++){ await sleep(300); answered=await ev("(()=>{const b=[...document.querySelectorAll('#qChoices .choice')].find(b=>!b.disabled&&b.offsetParent);if(!b)return false;const n=(window.__fsqEvents||[]).length;b.click();return (window.__fsqEvents||[]).length>n})()"); }
    check(answered,'an answer can be picked');

    // engines
    const built=await ev("(()=>{const g=window.__game,bad=[];for(let i=0;i<g.LOCOS.length;i++){try{g.ensureLoco(i);if(!g.LOCOS[i].grp)bad.push(i+': no model')}catch(e){bad.push(i+': '+e.message)}}return {n:g.LOCOS.length,bad}})()");
    check(built.n===24&&!built.bad.length,`all ${built.n} engines build`+(built.bad.length?': '+built.bad.join('; '):''));

    // event hooks
    const names=await ev("(window.__fsqEvents||[]).map(e=>e[0])"), evs=await ev("JSON.stringify(window.__fsqEvents||[])");
    check(names.includes('game_start')&&names.includes('question_answered'),'event hooks fire: '+evs.slice(0,260));
    check(await ev("document.cookie===''"),'no cookies set');
    check(!offsite.length,'no requests leave the site'+(offsite.length?': '+offsite.slice(0,3).join(', '):''));

    // holiday lights and photo mode
    const lit=await ev("(()=>{const g=window.__game,b=document.getElementById('litBtn');if(b.getAttribute('aria-pressed')==='true')b.click();const off=b.getAttribute('aria-pressed');b.click();const on=b.getAttribute('aria-pressed');return {off,on,saved:g.H.lights}})()");
    check(lit.off==='false'&&lit.on==='true'&&lit.saved,'the menu switches the holiday lights off and on '+JSON.stringify(lit));
    await send('Page.navigate',{url:BASE+'parents.html'}); await sleep(400); await ev('localStorage.clear()'); await send('Page.navigate',{url:BASE+'play.html?photo'}); ready=false; for(let i=0;i<120&&!ready;i++){ await sleep(250); try{ ready=await ev("!!document.getElementById('go')&&!document.getElementById('go').disabled&&!!window.__game"); }catch{} }
    await press('#go',60,d.touch); await sleep(1000); await ev("window.__game.photoOpen()"); await sleep(700); const s0=await ev('window.__game.G.s');
    p=await layout(['#photoBar'],{need:['#photoBar'],targets:['#photoBar button']}); check(!p.length,'photo mode controls fit'+(p.length?': '+p.join('; '):''));
    await press('#phShoot',70,d.touch); const took=await until("!document.getElementById('photoOut').hidden&&document.getElementById('photoImg').naturalWidth>300",5000);
    p=await layout(['#photoImg'],{need:['#photoImg'],targets:['#photoOut button']}); check(took&&!p.length,'a picture is taken and its buttons are reachable'+(p.length?': '+p.join('; '):'')); await shot(tag+'-3b-photo');
    check(await ev('window.__game.G.s')===s0,'the train holds still in photo mode');
    await press('#phAgain',70,d.touch); await sleep(200); await press('#phX',70,d.touch); await sleep(300);
    check(await ev("!window.__game.photoOn&&document.getElementById('photoBar').hidden&&document.getElementById('photoOut').hidden"),'Drive leaves photo mode');

    // the play-time lock still lets go of the controls and covers the screen
    await ev("window.__game.input.power=true;window.__game.LIM.used=window.__game.LIMIT_S-.05"); const lockOn=await until("!document.getElementById('lock').hidden",3000);
    check(lockOn&&await ev("window.__game.LIM.locked&&!window.__game.input.power&&document.getElementById('lockPad').children.length===12"),'when play time runs out the lock covers the game and the controls let go');
    // home page
    await send('Page.navigate',{url:BASE}); await sleep(900);
    p=await layout(d.h<600&&d.w<400?['.mark','h1']:['.mark','h1','.hero .btn'],{need:['.mark','h1','.hero .btn'],targets:['.btn','header a','footer a','.more'],scrolls:true});
    check(!p.length,'home page fits'+(p.length?': '+p.join('; '):''));
    check(await ev("[...document.images].every(i=>i.complete&&i.naturalWidth>0)||new Promise(r=>setTimeout(()=>r([...document.images].filter(i=>i.loading!=='lazy').every(i=>i.naturalWidth>0)),1500))"),'home page images load'); await shot(tag+'-0-home');
    // today's five, played through: a miss first, then the right answers
    await send('Page.navigate',{url:BASE+'today.html'}); await sleep(900);
    check(await until("document.querySelectorAll('.five-choices button').length>1",5000),"today's five shows a question");
    p=await layout(['.mark'],{need:['.mark'],targets:['.five button','.btn','header a','footer a'],scrolls:true}); check(!p.length,"today's five fits"+(p.length?': '+p.join('; '):'')); await shot(tag+'-5-today');
    const five=await ev(`(async()=>{ const nap=ms=>new Promise(r=>setTimeout(r,ms)), seen=new Set(); let clicks=0;
      while(clicks<40){ const q=document.querySelector('.five-q'); if(!q||document.querySelector('.five-card.done')) break; seen.add(q.textContent); const b=[...document.querySelectorAll('.five-choices button:not(:disabled)')][0];
        if(b){ b.click(); clicks++; } else { const n=document.querySelector('.five-card>.btn'); if(!n) break; n.click(); } await nap(60); }
      return {seen:seen.size,clicks,text:document.querySelector('.five-card').textContent.slice(0,90)}; })()`);
    check(five.seen===5&&/first try|all five/.test(five.text),'five questions play through to the result '+JSON.stringify(five));
    await send('Page.reload'); await sleep(900); check(await until("/first try|all five/.test(document.querySelector('.five-card')?.textContent||'')",4000),'a finished set stays finished after a reload');
    // grown-ups page
    await send('Page.navigate',{url:BASE+'parents.html'}); await sleep(900);
    p=await layout([],{targets:['.btn','main a'],scrolls:true});
    check(!p.length,'grown-ups page fits'+(p.length?': '+p.join('; '):'')); await shot(tag+'-4-parents');
    check(!errs.length,'0 JS errors'+(errs.length?': '+errs.slice(0,5).join(' | '):''));
  }
  console.log(failed?`\n${failed} check(s) FAILED`:`\nAll device checks passed (${RUN.length} of ${DEVICES.length} devices)`);
} finally { chrome.kill(); server.close(); }
process.exit(failed?1:0);
