// Motion soak test: drives the built game in headless Chrome on a virtual clock and fails on any jerk, jump or train-on-train contact.
// Usage: CHROME=/path/to/chrome CDP_PORT=9335 node test-run.mjs [path/to/play.html] [--quick | --full] [--only=text] [--part=1/4] [--json=out.json]
// --part=2/4 runs every fourth scenario starting at the second, so four runs with their own CDP_PORT cover everything side by side.
// The drawn-for-real scenario measures frame cost, so it stays out of the parts: run it by itself with --only=drawn.
//
// The page's requestAnimationFrame, performance.now and timers are replaced before the game loads, so the game's own loop() runs
// frame by frame under the test's control (16.7 ms frames, the 30 FPS mode, 120 Hz, jittery frames and 100-250 ms hitches) and far
// faster than real time. Drawing is stubbed except in the last scenario, which draws for real and reports the frame cost.
//
// After every simulated frame it records, for every vehicle of the player's train and of the passing freight: position, heading,
// pitch and roll; plus speed, the camera, and the crossing gates. It fails when:
//   - a vehicle moves further in one frame than speed x frame time allows, or its heading, pitch or roll jumps
//   - a vehicle is off the rails (centre away from the track centreline, or pointing across it)
//   - the distance between two coupled vehicles changes abruptly, or wanders (stretching, bunching, cutting a corner at a switch)
//   - speed snaps (the signal-check pause must resume at exactly the speed it froze at)
//   - the camera position or look direction jumps
//   - the footprint of any player vehicle comes within 0.25 m of any vehicle of the freight
//   - the freight brakes or speeds up harder than a train can, stays stopped with nothing in its way, or holds crossing gates down while stopped
//   - the game logs a JS error
import {spawn} from 'node:child_process'; import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import os from 'node:os';
const args=process.argv.slice(2), flag=n=>args.find(a=>a.startsWith('--'+n)), QUICK=!!flag('quick'), FULL=!!flag('full'), ONLY=(flag('only=')||'').slice(7), JSON_OUT=(flag('json=')||'').slice(7), PART=(flag('part=')||'').slice(7).split('/').map(Number);
if(flag('part')&&!(PART.length===2&&PART[0]>=1&&PART[0]<=PART[1])){ console.error('--part wants i/n, like --part=2/4'); process.exit(2); }
const FILE=path.resolve(args.find(a=>!a.startsWith('--'))||path.join(path.dirname(new URL(import.meta.url).pathname),'docs','play.html')), ROOT=path.dirname(FILE);
if(!fs.existsSync(FILE)){ console.error('not found: '+FILE+' (run python3 build.py first)'); process.exit(2); }
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.woff2':'font/woff2'};
const server=http.createServer((q,r)=>{ let p=decodeURIComponent(q.url.split('?')[0]); if(p.endsWith('/')) p+='index.html';
  const f=path.join(ROOT,p); if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){ r.writeHead(404); r.end('not found'); return; }
  r.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'}); fs.createReadStream(f).pipe(r); });
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const URL0=`http://127.0.0.1:${server.address().port}/${path.basename(FILE)}`, CDP=+(process.env.CDP_PORT||9335);
const chrome=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${CDP}`,'--user-data-dir='+fs.mkdtempSync(path.join(os.tmpdir(),'fsq-run-')),'--window-size=1280,720','--use-angle=metal','--enable-gpu','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

/* ---- runs in the page before the game: a clock the test owns ---- */
function CLOCK(){ let now=1000, rid=0, tid=0; const raf=[], timers=new Map(), realNow=performance.now.bind(performance);
  performance.now=()=>now;
  window.requestAnimationFrame=cb=>{ raf.push([++rid,cb]); return rid; };
  window.cancelAnimationFrame=id=>{ const i=raf.findIndex(r=>r[0]===id); if(i>=0) raf.splice(i,1); };
  window.setTimeout=(fn,ms,...a)=>{ timers.set(++tid,{t:now+(+ms||0),fn,a}); return tid; };
  window.setInterval=(fn,ms,...a)=>{ timers.set(++tid,{t:now+(+ms||0),fn,a,every:Math.max(1,+ms||0)}); return tid; };
  window.clearTimeout=window.clearInterval=id=>{ timers.delete(id); };
  window.__vc={ realNow, errs:[], get now(){ return now; },
    frame(gap){ now+=gap;
      for(let guard=0;guard<50;guard++){ let due=null, did=0; for(const [id,t] of timers) if(t.t<=now&&(!due||t.t<due.t)){ due=t; did=id; } if(!due) break;
        if(due.every) due.t+=due.every; else timers.delete(did); try{ typeof due.fn==='function'?due.fn(...due.a):0; }catch(e){ this.errs.push('timer: '+(e&&e.stack||e)); } }
      const q=raf.splice(0); for(const r of q){ try{ r[1](now); }catch(e){ this.errs.push('frame: '+(e&&e.stack||e)); } } } }; }

/* ---- runs in the page after the game has started: the recorder and the scenario runner ---- */
function PAGE(){
  const g=window.__game, T=window.THREE, G=g.G, P=g.P, AI=g.AI_TRAIN, L=g.L, BR=g.BR, MT=g.MT, input=g.input, PERF=g.PERF, vc=window.__vc, $=id=>document.getElementById(id), PASS=8.8;
  const wrap=d=>{ d=((d%L)+L)%L; return d>L/2?d-L:d; }, ang=d=>Math.atan2(Math.sin(d),Math.cos(d));
  /* drawing is stubbed (the camera is still captured); realDraw turns it back on */
  let camera=null, realDraw=false, drawMs=0; const rr=g.renderer.render.bind(g.renderer);
  g.renderer.render=function(sc,cam){ if(cam&&cam.isPerspectiveCamera){ camera=cam; if(sc.isScene&&!sc.__t){ sc.__t=1; const um=sc.updateMatrixWorld; sc.updateMatrixWorld=function(f){ if(realDraw) um.call(this,f); }; } } if(realDraw) return rr(sc,cam); };
  /* the rails, rebuilt from the same recipe as the game so the check does not lean on the code it is checking */
  const Rt=th=>420+60*Math.sin(2*th+.6)+30*Math.cos(3*th), cp=[]; for(let i=0;i<120;i++){ const th=i/120*Math.PI*2; cp.push(new T.Vector3(Rt(th)*Math.cos(th),0,Rt(th)*Math.sin(th))); }
  const curve=new T.CatmullRomCurve3(cp,true,'centripetal'); curve.arcLengthDivisions=3600; const Lr=curve.getLength();
  if(Math.abs(Lr-L)>1e-6) throw new Error('main line in the game ('+L+') no longer matches the test recipe ('+Lr+'): update Rt in test-run.mjs');
  const NM=Math.ceil(L/.5), mainP=[], passP=[]; for(let i=0;i<=NM;i++){ const u=(i%NM)/NM, p=curve.getPointAt(u), t=curve.getTangentAt(u); t.y=0; t.normalize(); mainP.push([p.x,p.z]); passP.push([p.x-t.z*PASS,p.z+t.x*PASS]); }
  const poly=(br)=>{ const o=[]; for(let i=0;i<=br.N;i++) o.push([br.P[i*2],br.P[i*2+1]]); return o; }, brP=poly(BR), mtP=poly(MT);
  function grid(lines){ const C=12, m=new Map(), segs=[]; for(const ln of lines) for(let i=0;i<ln.length-1;i++){ const a=ln[i], b=ln[i+1], k=segs.length; segs.push([a[0],a[1],b[0],b[1]]);
        const x0=Math.floor(Math.min(a[0],b[0])/C), x1=Math.floor(Math.max(a[0],b[0])/C), z0=Math.floor(Math.min(a[1],b[1])/C), z1=Math.floor(Math.max(a[1],b[1])/C);
        for(let x=x0;x<=x1;x++) for(let z=z0;z<=z1;z++){ const key=x*100003+z; let c=m.get(key); if(!c){ c=[]; m.set(key,c); } c.push(k); } }
    return (x,z)=>{ const cx=Math.floor(x/C), cz=Math.floor(z/C); let best=1e9, tx=1, tz=0; for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++){ const c=m.get((cx+i)*100003+cz+j); if(!c) continue;
          for(const k of c){ const s=segs[k], dx=s[2]-s[0], dz=s[3]-s[1], l2=dx*dx+dz*dz||1, u=Math.max(0,Math.min(1,((x-s[0])*dx+(z-s[1])*dz)/l2)), d=Math.hypot(x-s[0]-dx*u,z-s[1]-dz*u); if(d<best){ best=d; const l=Math.sqrt(l2); tx=dx/l; tz=dz/l; } } }
      return {d:best,tx,tz}; }; }
  const nearPlayer=grid([mainP,brP,mtP]), nearPass=grid([passP]);
  /* where each branch crosses the passing track (the diamonds), and the stretch of each track that is within 4.5 m of the other */
  function diamonds(){ const out=[]; for(const [br,pts] of [[BR,brP],[MT,mtP]]){ const len=br.b-br.a; let run=null;
      for(let i=0;i<pts.length;i++){ const d=nearPass(pts[i][0],pts[i][1]).d, s=br.a+len*i/br.N; if(d<4.5){ if(!run){ run={br:br.name||(br===BR?'Lake bridge':'Mountain pass'),lo:s,hi:s,min:d,at:s}; out.push(run); } run.hi=s; if(d<run.min){ run.min=d; run.at=s; } } else run=null; } }
    return out.map(r=>({br:r.br,cross:+r.at.toFixed(1),foulLo:+r.lo.toFixed(1),foulHi:+r.hi.toFixed(1)})); }
  /* footprints: a box around everything solid in a vehicle, in the vehicle's own frame */
  const boxes=new Map(), M=new T.Matrix4(), inv=new T.Matrix4(), b2=new T.Box3(), vis=o=>{ for(let p=o;p;p=p.parent){ if(!p.visible) return false; } return true; };
  function box(o){ let b=boxes.get(o.uuid); if(b) return b; b=new T.Box3(); const keep=o.visible; o.visible=true; o.updateMatrixWorld(true); inv.copy(o.matrixWorld).invert();
    o.traverse(c=>{ if(!c.isMesh||!c.geometry||!c.castShadow||c.geometry.type==='PlaneGeometry'||!vis(c)) return; if(!c.geometry.boundingBox) c.geometry.computeBoundingBox();
      M.multiplyMatrices(inv,c.matrixWorld); if(c.isInstancedMesh){ const im=new T.Matrix4(); for(let i=0;i<c.count;i++){ c.getMatrixAt(i,im); b.union(b2.copy(c.geometry.boundingBox).applyMatrix4(im).applyMatrix4(M)); } } else b.union(b2.copy(c.geometry.boundingBox).applyMatrix4(M)); });
    o.visible=keep; if(b.isEmpty()) b.set(new T.Vector3(-1,0,-1),new T.Vector3(1,3,1)); boxes.set(o.uuid,b); return b; }
  function rect(o){ const b=box(o), ry=o.rotation.y, c=Math.cos(ry), s=Math.sin(ry), cx=(b.min.x+b.max.x)/2, cz=(b.min.z+b.max.z)/2;
    return {x:o.position.x+cx*c+cz*s,z:o.position.z-cx*s+cz*c,ax:c,az:-s,hx:(b.max.x-b.min.x)/2,hz:(b.max.z-b.min.z)/2,y0:o.position.y+b.min.y,y1:o.position.y+b.max.y}; }
  const corners=r=>{ const o=[]; for(const [i,j] of [[1,1],[1,-1],[-1,-1],[-1,1]]) o.push([r.x+r.ax*r.hx*i-r.az*r.hz*j,r.z+r.az*r.hx*i+r.ax*r.hz*j]); return o; };
  /* gap between two footprints on the ground: negative when they overlap (by how much), Infinity when one is well above the other */
  function gap(a,b){ if(a.y1<b.y0-.3||b.y1<a.y0-.3) return Infinity; const A=corners(a), B=corners(b); let sep=-1e9;
    for(const [nx,nz] of [[a.ax,a.az],[-a.az,a.ax],[b.ax,b.az],[-b.az,b.ax]]){ let a0=1e9,a1=-1e9,b0=1e9,b1=-1e9; for(const p of A){ const d=p[0]*nx+p[1]*nz; a0=Math.min(a0,d); a1=Math.max(a1,d); } for(const p of B){ const d=p[0]*nx+p[1]*nz; b0=Math.min(b0,d); b1=Math.max(b1,d); } sep=Math.max(sep,a0-b1,b0-a1); }
    if(sep<=0) return sep; let m=1e9; const ps=(p,q,r)=>{ const dx=r[0]-q[0], dz=r[1]-q[1], u=Math.max(0,Math.min(1,((p[0]-q[0])*dx+(p[1]-q[1])*dz)/(dx*dx+dz*dz||1))); return Math.hypot(p[0]-q[0]-dx*u,p[1]-q[1]-dz*u); };
    for(let i=0;i<4;i++) for(let j=0;j<4;j++){ m=Math.min(m,ps(A[i],B[j],B[(j+1)%4]),ps(B[i],A[j],A[(j+1)%4])); } return m; }
  const LCur=()=>g.LOCOS[P.sel.loco]||g.LOCOS[1];
  function consist(){ const LC=LCur(), out=[LC.grp]; if(P.sel.loco===1) out.push(g.steam.tender); else if(LC.tender&&LC.tender.grp) out.push(LC.tender.grp);
    for(const e of LC.extra||[]){ if(e.g.visible){ out.push(e.g); if(e.t) out.push(e.t); } } for(const c of g.cars) if(c.visible) out.push(c); if(g.caboose.visible) out.push(g.caboose); return out; }
  const aiList=()=>[AI.loco,...AI.cars,AI.cab], fwd=new T.Vector3();
  const pose=o=>({x:o.position.x,y:o.position.y,z:o.position.z,yaw:o.rotation.y,pitch:o.rotation.z,roll:o.rotation.x});
  function sample(){ const pl=consist(), al=aiList(), o={t:G.time,s:G.s,v:G.v,veff:G.busy&&G.holdV?G.holdV:G.v,key:pl.map(x=>x.id).join(','),P:pl.map(pose),A:al.map(pose),PR:pl.map(rect),AR:al.map(rect),aiS:AI.s,aiV:AI.v,on:(BR.on?1:0)+(MT.on?2:0),mode:!$('shop').hidden?'shop':G.fp?'cab'+P.sel.loco:'outside'};
    if(camera){ camera.getWorldDirection(fwd); o.cam={x:camera.position.x,y:camera.position.y,z:camera.position.z,fx:fwd.x,fy:fwd.y,fz:fwd.z}; } return o; }
  /* answer whatever the game puts on screen, the way a player would, so the run carries on */
  function ui(){ if(!$('quiz').hidden){ const wn=$('winNext'), qn=$('qNext'); if(!$('qWin').hidden&&!wn.hidden){ wn.click(); return; } if(!qn.hidden){ qn.click(); return; } const c=[...document.querySelectorAll('#qChoices .choice')].find(b=>!b.disabled); if(c) c.click(); return; }
    if(!$('fix').hidden){ const nx=$('fixNext'); if(!nx.hidden){ nx.click(); return; } const parts=[...document.querySelectorAll('#fixTray .fpart')].sort((a,b)=>+a.id.slice(7)-+b.id.slice(7)); if(parts[0]) parts[0].click(); return; }
    const bk=$('brk'); if(bk&&!bk.hidden){ const b=bk.querySelector('button'); if(b) b.click(); } }
  const GAPS={ '60':()=>1000/60, '30':()=>1000/60, '120':()=>1000/120, jitter:i=>[14.2,19.1,16.7,13.1,20.2,16.7][i%6], hitch:i=>i%97===96?[100,250,130,180][(i/97|0)%4]:1000/60, slow:i=>[33.4,50,41.7,66.7][i%4] };
  const LIM={jump:.05,jumpRate:3.2,yaw:.004,yawPerM:.03,pitch:.004,pitchPerM:.004,roll:.006,rail:.55,railAng:.14,coupStep:.03,coupRate:1.2,coupPerM:.004,coupSpan:.9,dv:12,camSpike:18,lookSpike:1,clear:.25,aiAcc:1.6,aiJump:.03,aiIdle:15,gateIdle:12};
  function run(sp){ boxes.clear(); const viol={}, list=[], st={name:sp.name,steps:0,frames:0,dist:0,maxJump:0,maxYaw:0,maxPitch:0,maxRoll:0,maxRail:0,maxCoupStep:0,coupSpan:0,maxDv:0,maxCam:0,maxLook:0,minClear:1e9,clearAt:null,maxDt:0,lost:0,aiMaxAcc:0,aiStops:0,aiWait:0,vmax:0,work:0,camSpike:0,lookSpike:0,redFwd:0,redBack:0,works:[]};
    const bad=(kind,detail)=>{ viol[kind]=(viol[kind]||0)+1; if(viol[kind]<=3) list.push(kind+': '+detail); };
    const fn=src=>new Function('g','G','P','AI','BR','MT','input','$','st','return ('+src+')'), call=f=>f(g,G,P,AI,BR,MT,input,$,st), evs=(sp.events||[]).map(e=>({when:fn(e.when),run:fn('(()=>{'+e.do+'})()'),cam:!!e.cam,cut:!!e.cut,done:false,every:!!e.every})), until=sp.until?fn(sp.until):null;
    /* reset */
    for(let i=0;i<900&&(G.busy||document.body.classList.contains('quizzing')||G.menu);i++){ if(G.menu&&g.closeTrainPick) g.closeTrainPick(); if(G.menu&&$('brk')&&$('brk').hidden&&$('trainPick').hidden) G.menu=false; vc.frame(1000/60); ui(); if(i===899){ G.busy=false; } }
    const H=g.H; H.breaks=false; H.repairs=!!sp.repairs; H.arcade=!!sp.turbo; H.nudge=false; g.LIM.used=0; PERF.auto=false; PERF.hz=sp.gaps==='30'?30:60;
    if(sp.loco!==undefined){ if(!P.own.loco.includes(sp.loco)) P.own.loco.push(sp.loco); P.sel.loco=sp.loco; } Object.assign(P.sel,sp.sel||{});
    Object.assign(G,{s:((sp.s%L)+L)%L,v:sp.v||0,dir:sp.dir||1,power:sp.v?1:0,brake:0,acc:0,holdV:0,loaded:!!sp.loaded,phase:sp.loaded?'deliver':'pickup',anim:null,target:sp.target===undefined?4:sp.target,turbo:0,turboCharge:1,wear:0,busy:false,idle:0});
    for(const br of [BR,MT]){ br.on=!!(sp.on&&sp.on===br.name); br.want=false; br.zone=false; } $('switch').hidden=true; g.applyLook(); g.setView(true); g.setView(sp.view==='cab');   /* through the cab and back: the outside view always starts at Chase */
    if(sp.ai!==undefined){ AI.s=((sp.ai%L)+L)%L; AI.v=AI.baseV; } if(g.IXL&&g.IXL.reset) g.IXL.reset(); G.estop=0;
    g.cam.init=false; for(const k in input) input[k]=false; boxes.clear();
    const gapOf=GAPS[sp.gaps||'60']; const cr=[]; let prev=null, cut=0, camT=-1e9, aiIdle=0, gateIdle=0, coup=null, f=0, aiWasStopped=false; const warm=sp.warm===undefined?40:sp.warm, hold=sp.speed;
    realDraw=!!sp.draw;
    for(;f<sp.frames+warm;f++){
      if(!G.busy&&!st.ph){ const sp2=Math.abs(G.v); if(hold==='top'){ input.power=true; input.brake=false; input.turbo=!!sp.turbo; } else if(typeof hold==='number'){ input.power=sp2<hold; input.brake=sp2>hold+1.5; } }
      for(const br of [BR,MT]) if(sp.branch&&sp.branch.includes(br===BR?'BR':'MT')&&br.zone&&!br.want) $('swBridge').click();
      const t0=G.time, g0=gapOf(f), w0=vc.realNow(); vc.frame(g0); const w=vc.realNow()-w0; ui(); st.frames++; if(G.time===t0) continue;
      const cur=sample(), dt=cur.t-t0; if(f<warm){ prev=cur; continue; } st.steps++; st.maxDt=Math.max(st.maxDt,dt); st.lost+=Math.max(0,g0/1000-dt-.0001); if(sp.draw){ st.work=Math.max(st.work,w); st.works.push(w); } st.vmax=Math.max(st.vmax,Math.abs(cur.v));
      const where='s='+cur.s.toFixed(1)+' v='+cur.v.toFixed(2)+' dt='+(dt*1000).toFixed(1)+'ms t='+cur.t.toFixed(2);
      if(prev){ const ds=wrap(cur.s-prev.s), ad=Math.abs(ds); st.dist+=ad;
        const dv=Math.abs(cur.veff-prev.veff); st.maxDv=Math.max(st.maxDv,dv/dt); if(dv>LIM.dv*dt+.02) bad('speed snap',prev.veff.toFixed(2)+' to '+cur.veff.toFixed(2)+' m/s in one frame, '+where);
        if(cur.key===prev.key){ if(!coup||coup.key!==cur.key) coup={key:cur.key,lo:cur.P.map(()=>1e9),hi:cur.P.map(()=>-1e9)};
          for(let i=0;i<cur.P.length;i++){ const a=prev.P[i], b=cur.P[i], dp=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z), res=dp-ad; st.maxJump=Math.max(st.maxJump,res);
            if(res>LIM.jump+LIM.jumpRate*dt) bad('position jump','vehicle '+i+' moved '+dp.toFixed(2)+' m, speed allows '+ad.toFixed(2)+', '+where);
            const dy=Math.abs(ang(b.yaw-a.yaw)), dpi=Math.abs(b.pitch-a.pitch), dr=Math.abs(b.roll-a.roll); st.maxYaw=Math.max(st.maxYaw,dy-LIM.yawPerM*ad); st.maxPitch=Math.max(st.maxPitch,dpi-LIM.pitchPerM*ad); st.maxRoll=Math.max(st.maxRoll,dr);
            if(dy>LIM.yaw+LIM.yawPerM*ad) bad('heading jump','vehicle '+i+' turned '+dy.toFixed(4)+' rad over '+ad.toFixed(2)+' m, '+where);
            if(dpi>LIM.pitch+LIM.pitchPerM*ad) bad('pitch jump','vehicle '+i+' pitched '+dpi.toFixed(4)+' rad over '+ad.toFixed(2)+' m, '+where);
            if(dr>LIM.roll) bad('roll jump','vehicle '+i+' rolled '+dr.toFixed(4)+' rad, '+where);
            const n=nearPlayer(b.x,b.z), off=Math.abs(Math.cos(b.yaw)*-n.tz-(-Math.sin(b.yaw))*-n.tx); st.maxRail=Math.max(st.maxRail,n.d);
            if(n.d>LIM.rail) bad('off the rails','vehicle '+i+' centre is '+n.d.toFixed(2)+' m from any track, '+where); else if(Math.abs(Math.cos(b.yaw)*n.tz+Math.sin(b.yaw)*n.tx)>LIM.railAng&&off) bad('off the rails','vehicle '+i+' points '+Math.asin(Math.min(1,Math.abs(Math.cos(b.yaw)*n.tz+Math.sin(b.yaw)*n.tx))).toFixed(3)+' rad across the track, '+where);
            if(i){ const q=cur.P[i-1], q0=prev.P[i-1], d1=Math.hypot(b.x-q.x,b.y-q.y,b.z-q.z), d0=Math.hypot(a.x-q0.x,a.y-q0.y,a.z-q0.z), dd=Math.abs(d1-d0); coup.lo[i]=Math.min(coup.lo[i],d1); coup.hi[i]=Math.max(coup.hi[i],d1); st.maxCoupStep=Math.max(st.maxCoupStep,dd); st.coupSpan=Math.max(st.coupSpan,coup.hi[i]-coup.lo[i]);
              if(dd>LIM.coupStep+LIM.coupRate*dt+LIM.coupPerM*ad) bad('coupling jerk','gap between vehicles '+(i-1)+' and '+i+' changed '+dd.toFixed(3)+' m in one frame, '+where);
              if(coup.hi[i]-coup.lo[i]>LIM.coupSpan&&!coup.said){ coup.said=true; bad('coupling stretch','vehicles '+(i-1)+' and '+i+' ranged from '+coup.lo[i].toFixed(2)+' to '+coup.hi[i].toFixed(2)+' m apart, '+where); } } } }
        /* camera: its motion beyond the train's own, as a rate. A jump shows as one frame far above both its neighbours; an eased move (view change, tunnel, engine switch) does not. */
        if(cur.mode!==prev.mode){ cut=2; cr.length=0; }   /* entering, leaving or replacing the cab, or the shop's showroom view: a cut by design */
        if(cut>0) cut--; else if(cur.cam&&prev.cam){ const dc=Math.hypot(cur.cam.x-prev.cam.x,cur.cam.y-prev.cam.y,cur.cam.z-prev.cam.z), dl=Math.acos(Math.max(-1,Math.min(1,cur.cam.fx*prev.cam.fx+cur.cam.fy*prev.cam.fy+cur.cam.fz*prev.cam.fz)));
          cr.push({r:Math.max(0,dc-ad)/dt,l:dl/dt,dc,dl,ad,where}); if(cr.length>3) cr.shift(); st.maxCam=Math.max(st.maxCam,cr[cr.length-1].r); st.maxLook=Math.max(st.maxLook,cr[cr.length-1].l);
          if(cr.length===3){ const [p0,p1,p2]=cr, sr=p1.r-1.6*Math.max(p0.r,p2.r), sl=p1.l-1.6*Math.max(p0.l,p2.l); st.camSpike=Math.max(st.camSpike,sr); st.lookSpike=Math.max(st.lookSpike,sl);
            if(sr>LIM.camSpike) bad('camera jump','camera moved '+p1.dc.toFixed(2)+' m in one frame while the train moved '+p1.ad.toFixed(2)+' ('+p0.r.toFixed(0)+', '+p1.r.toFixed(0)+', '+p2.r.toFixed(0)+' m/s over three frames), '+p1.where);
            if(sl>LIM.lookSpike) bad('camera look jump','view turned '+p1.dl.toFixed(3)+' rad in one frame ('+p0.l.toFixed(2)+', '+p1.l.toFixed(2)+', '+p2.l.toFixed(2)+' rad/s over three frames), '+p1.where); } }
        for(let i=0;i<cur.A.length;i++){ const a=prev.A[i], b=cur.A[i], dp=Math.hypot(b.x-a.x,b.z-a.z), ok=Math.abs(wrap(cur.aiS-prev.aiS)); if(dp>ok+LIM.aiJump) bad('freight jump','freight vehicle '+i+' moved '+dp.toFixed(2)+' m, speed allows '+ok.toFixed(2)+', '+where);
          const n=nearPass(b.x,b.z); if(n.d>LIM.rail) bad('freight off the rails','freight vehicle '+i+' is '+n.d.toFixed(2)+' m from its track, '+where); }
        const aa=Math.abs(cur.aiV-prev.aiV)/dt; st.aiMaxAcc=Math.max(st.aiMaxAcc,aa); if(aa>LIM.aiAcc+.01/dt) bad('freight brakes or starts too hard','freight speed '+prev.aiV.toFixed(2)+' to '+cur.aiV.toFixed(2)+' m/s in one frame ('+aa.toFixed(1)+' m/s2), '+where);
        const stopped=Math.abs(cur.aiV)<.05; if(stopped&&!aiWasStopped) st.aiStops++; aiWasStopped=stopped; if(stopped) st.aiWait+=dt;
        aiIdle=stopped&&!cur.on&&!BR.want&&!MT.want?aiIdle+dt:0; if(aiIdle>LIM.aiIdle){ aiIdle=-1e9; bad('freight stuck','freight has stood still for '+LIM.aiIdle+' s with the player on the main line, freight s='+cur.aiS.toFixed(1)+', '+where); }
        let gd=false; if(stopped) for(const cr of g.CROSSINGS){ if(cr.gate>.9&&Math.abs(wrap(cur.s-cr.s))>200) gd=true; } gateIdle=gd?gateIdle+dt:0; if(gateIdle>LIM.gateIdle){ gateIdle=-1e9; bad('gates held down','a crossing has had its gates down for '+LIM.gateIdle+' s for a freight that is standing still, freight s='+cur.aiS.toFixed(1)+', '+where); } }
      for(let i=0;i<cur.PR.length;i++) for(let j=0;j<cur.AR.length;j++){ const a=cur.PR[i], b=cur.AR[j]; if(Math.hypot(a.x-b.x,a.z-b.z)>a.hx+b.hx+12) continue; const d=gap(a,b); if(d<st.minClear){ st.minClear=d; st.clearAt='player vehicle '+i+' and freight vehicle '+j+', player s='+cur.s.toFixed(1)+', freight s='+cur.aiS.toFixed(1); }
        if(d<LIM.clear) bad(d<=0?'COLLISION':'near miss','player vehicle '+i+' and freight vehicle '+j+(d<=0?' overlap by '+(-d).toFixed(2):' are '+d.toFixed(2))+' m, freight s='+cur.aiS.toFixed(1)+', '+where); }
      if(g.IXL){ const I=g.IXL; if(G.v>.01&&I.vHi<1e8&&G.v>=I.vHi-1e-9) st.redFwd+=dt; if(I.vLo>-1e8&&G.v<=I.vLo+1e-9&&(G.v<-.01||(G.dir<0&&input.power))) st.redBack+=dt; }
      prev=cur;
      for(const e of evs) if((!e.done||e.every)&&call(e.when)){ e.done=true; call(e.run); if(e.cam) boxes.clear(); if(e.cut){ cut=2; cr.length=0; } }
      if(until&&call(until)) break; }
    realDraw=false; for(const k in input) input[k]=false;
    if(st.redFwd>0&&!sp.redOk) bad('held at a red signal while running forward','the interlocking slowed the player for '+st.redFwd.toFixed(1)+' s on the way to a diamond; the switch should have been locked instead');
    if(sp.expect){ for(const e of sp.expect) if(!call(fn(e[0]))) bad('scenario did not do what it set out to',e[1]+' ('+e[0]+')'); }
    for(const k of ['dist','maxJump','maxYaw','maxPitch','maxRoll','maxRail','maxCoupStep','coupSpan','maxDv','maxCam','maxLook','camSpike','lookSpike','minClear','maxDt','lost','aiMaxAcc','aiWait','vmax','work']) st[k]=+(+st[k]).toFixed(4);
    if(st.works.length){ const a=st.works.sort((x,y)=>x-y); st.workMed=+a[a.length>>1].toFixed(2); st.workP99=+a[Math.floor(a.length*.99)].toFixed(2); } delete st.works; st.lock=st.lock&&!st.saw?1:0; st.viol=viol; st.list=list; st.errs=vc.errs.splice(0); return st; }
  /* widths and lengths of every engine and of the freight, for the clearance table */
  function sizes(){ const out=[]; for(let i=0;i<g.LOCOS.length;i++){ g.ensureLoco(i); const o=g.LOCOS[i].grp; boxes.delete(o.uuid); const b=box(o); out.push({i,half:g.LOCOS[i].half,x0:+b.min.x.toFixed(2),x1:+b.max.x.toFixed(2),w:+Math.max(-b.min.z,b.max.z).toFixed(2)}); } boxes.clear();
    const ai=aiList().map(o=>{ const b=box(o); return {x0:+b.min.x.toFixed(2),x1:+b.max.x.toFixed(2),w:+Math.max(-b.min.z,b.max.z).toFixed(2)}; }); const cb=box(g.cars[0]); return {locos:out,ai,carW:+Math.max(-cb.min.z,cb.max.z).toFixed(2)}; }
  window.__T={run,diamonds,sizes,ui,LIM,info:()=>({L,BR:{a:BR.a,b:BR.b},MT:{a:MT.a,b:MT.b},ST:g.ST.map(s=>s.s),CROSS:g.CROSSINGS.map(c=>c.s),nLoco:g.LOCOS.length,ixl:!!g.IXL})}; return true; }

let failed=0, out={file:FILE,scenarios:[]};
try{
  let tabs; for(let i=0;i<40;i++){ await sleep(250); try{ tabs=await (await fetch(`http://127.0.0.1:${CDP}/json`)).json(); if(tabs.length) break; }catch{} }
  const ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
  let id=0; const pend=new Map(), errs=[];
  ws.onmessage=e=>{ const m=JSON.parse(e.data); if(m.id&&pend.has(m.id)){ pend.get(m.id)(m.result||m.error); pend.delete(m.id); }
    if(m.method==='Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
    if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error') errs.push('console: '+m.params.args.map(a=>a.value||a.description).join(' ')); };
  const send=(method,params={})=>new Promise(r=>{ pend.set(++id,r); ws.send(JSON.stringify({id,method,params})); });
  const ev=async x=>{ const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text); return r.result?.value; };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  const load=async(save)=>{ await send('Page.navigate',{url:'about:blank'}); const sid=(await send('Page.addScriptToEvaluateOnNewDocument',{source:`(${CLOCK})();`+(save?`try{localStorage.setItem('dfr-save-v2',${JSON.stringify(JSON.stringify(save))})}catch(_){}`:`try{localStorage.clear()}catch(_){}`)})).identifier;
    await send('Page.navigate',{url:URL0}); let ready=false; for(let i=0;i<240&&!ready;i++){ await sleep(250); try{ ready=await ev("!!window.__vc&&(__vc.frame(16.7),!!document.getElementById('go')&&!document.getElementById('go').disabled&&!!window.__game)"); }catch{} }
    await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:sid}); if(!ready) throw new Error('game did not load');
    await ev("document.getElementById('go').click(); for(let i=0;i<120;i++) __vc.frame(1000/60); true"); await ev(`(${PAGE})()`); if(!(await ev('__game.G.started'))) throw new Error('game did not start'); };
  const t00=Date.now(); await load(null);
  const sz=await ev('__T.sizes()'); await load(null);   // measuring every engine builds all 24; the runs then start from a fresh page with only the engines they use
  const info=await ev('__T.info()'), dia=await ev('__T.diamonds()'), L=info.L, BRa=info.BR.a, BRb=info.BR.b, MTa=info.MT.a, MTb=info.MT.b;
  const widest=sz.locos.reduce((a,b)=>b.w>a.w?b:a), longest=sz.locos.reduce((a,b)=>b.x1-b.x0>a.x1-a.x0?b:a), aiW=Math.max(...sz.ai.map(a=>a.w));
  console.log(`track: main loop ${L.toFixed(1)} m, lake branch s=${BRa.toFixed(0)}-${BRb.toFixed(0)}, mountain branch s=${MTa.toFixed(0)}-${MTb.toFixed(0)}, passing track 8.8 m inside the main`);
  console.log('diamonds (branch crosses the passing track): '+dia.map(d=>`${d.br} s=${d.cross} (within 4.5 m from ${d.foulLo} to ${d.foulHi})`).join('; '));
  console.log(`widest engine: #${widest.i} half-width ${widest.w} m; freight half-width ${aiW} m; side clearance on parallel track ${(8.8-widest.w-aiW).toFixed(2)} m; longest engine: #${longest.i} ${(longest.x1-longest.x0).toFixed(1)} m`);
  out.info=info; out.diamonds=dia; out.sizes=sz;
  if(8.8-widest.w-aiW<.5){ failed++; console.log('  FAIL engine #'+widest.i+' is too wide for the track spacing'); }

  /* ---- scenarios ---- */
  const S=[], MAXSEL={eng:4,cars:1,units:2}, LONG=1, FAST=17, WIDE=widest.i, add=o=>S.push(o), m=x=>((x%L)+L)%L;
  const lap=Math.ceil(L/30*60*1.25), both=[{when:'BR.on',do:'st.sawBR=1'},{when:'MT.on',do:'st.sawMT=1'}], tookBoth=['st.sawBR&&st.sawMT','take both branches'];
  const X=[[dia[0].cross,dia[1].cross],[dia[2].cross,dia[3].cross]];   // [first, second] diamond of the lake branch and of the mountain branch
  // 1. every metre, forward, top speed with turbo, three engines
  for(const [loco,nm] of [[LONG,'longest steam, 3 engines'],[0,'diesel'],[WIDE,'widest engine #'+WIDE]]){
    add({name:`main loop forward, top speed, ${nm}`,loco,sel:MAXSEL,s:20,ai:700,frames:lap*1.3,speed:'top',turbo:true,until:'st.dist>'+(L+150),expect:[['st.dist>'+L,'cover the whole main loop']]});
    add({name:`both branches forward, top speed, ${nm}`,loco,sel:MAXSEL,s:m(BRa-320),ai:BRb+500,frames:lap*1.3,speed:'top',turbo:true,branch:'BR,MT',until:'st.dist>'+(MTb-BRa+700),expect:[tookBoth],events:both}); }
  // 2. the same ground with other frame pacing: the 30 FPS mode, a 120 Hz screen, jittery frames, 100-250 ms hitches, a slow device
  for(const gaps of ['30','120','jitter','hitch','slow']) add({name:`main loop and both branches, frames: ${gaps}`,loco:LONG,sel:MAXSEL,s:m(BRa-320),ai:BRb+300,frames:lap*(gaps==='120'?3.2:1.6),gaps,speed:'top',turbo:true,branch:'BR,MT',until:'st.dist>'+(L+100),expect:[['st.dist>'+L,'cover the whole loop'],tookBoth],events:both});
  // 3. low speed, loaded
  add({name:'main loop forward, 6 m/s, loaded, 30 FPS mode',loco:LONG,sel:MAXSEL,s:20,ai:1500,loaded:true,gaps:'30',frames:L/6*60*1.2,speed:6,until:'st.dist>'+(L+40),expect:[['st.dist>'+L,'cover the whole main loop']]});
  add({name:'both branches forward, 6 m/s, loaded',loco:3,sel:MAXSEL,s:BRa-120,ai:900,loaded:true,frames:(MTb-BRa+500)/6*60*1.2,speed:6,branch:'BR,MT',until:'st.sawMT&&!MT.on',expect:[tookBoth],events:both});
  // 4. reverse: the whole main loop, and backing out of each branch over both of its diamonds
  add({name:'main loop in reverse, 30 FPS mode',loco:0,sel:MAXSEL,s:L-30,dir:-1,ai:400,gaps:'30',frames:L/6.5*60*1.25,speed:'top',until:'st.dist>'+(L+40),expect:[['st.dist>'+L,'cover the whole main loop backwards']]});
  for(const [nm,a,b,k] of [['lake',BRa,BRb,'BR'],['mountain',MTa,MTb,'MT']])
    add({name:`${nm} branch: run through, stop past the far end, back all the way out`,loco:LONG,sel:MAXSEL,s:a-200,ai:b+260,frames:60*420,branch:k,
      events:[{when:`!st.ph&&G.s>${b+120}`,do:'st.ph=1'},{when:'st.ph===1',do:'input.power=false;input.brake=true;if(Math.abs(G.v)<.001){G.dir=-1;st.ph=2}',every:true},{when:'st.ph!==1&&!G.busy',do:'input.power=true;input.brake=false',every:true}],
      until:`st.ph===2&&G.s<${a-40}`,expect:[['st.ph===2&&G.s<'+(a-30),'back out through the whole branch']]});
  // 5. the interlocking: the freight is started at every spacing along each branch, so the two trains come to each diamond at every phase
  const sweep=(bi,loco,speed,stepM,gaps)=>{ const [a,b,k,nm]=bi?[MTa,MTb,'MT','mountain']:[BRa,BRb,'BR','lake'], top=speed==='top', grp=`${nm} diamonds, ${top?'top speed':speed+' m/s'}, engine #${loco}`;
    for(let off=-130,i=0;off<(top?1500:L-130);off+=stepM,i++) add({name:`${grp}, freight starts ${off} m past the first diamond`,group:grp,loco,sel:MAXSEL,s:a-250,v:top?30:speed,ai:X[bi][0]+off+(i%3)*5,gaps,frames:60*(top?80:200),speed,turbo:top,branch:k,
      until:`(st.saw&&!${k}.on)||(!st.saw&&G.s>${a+60})`,expect:[['st.saw||st.lock','take the branch, or find the switch locked']],events:[{when:k+'.on',do:'st.saw=1'},{when:k+'.lk',do:'st.lock=1'}]}); };
  const stepM=QUICK?170:FULL?16:48;
  sweep(0,LONG,'top',stepM); sweep(1,LONG,'top',stepM); if(!QUICK){ sweep(0,FAST,'top',stepM*4); sweep(1,WIDE,'top',stepM*4); sweep(0,0,12,FULL?170:680,'30'); sweep(1,LONG,12,FULL?170:680,'30'); }
  // 6. the player stops across each diamond for a while, then moves off: the freight must wait, with the gates up, and then get going again
  for(const [bi,nm,a,b,k] of [[0,'lake',BRa,BRb,'BR'],[1,'mountain',MTa,MTb,'MT']]) for(const end of [0,1])
    add({name:`parked across the ${end?'second':'first'} ${nm} diamond for 40 s`,group:'parked across a diamond',loco:LONG,sel:MAXSEL,s:a-200,v:20,ai:X[bi][end]+(end?520:330),frames:60*300,branch:k,
      events:[{when:`!st.ph&&G.s>${X[bi][end]-12}`,do:'st.ph=1'},{when:'st.ph===1',do:'input.power=false;input.brake=true;if(Math.abs(G.v)<.001){st.ph=2;st.t0=G.time}',every:true},{when:'st.ph===2&&G.time-st.t0>40',do:'st.ph=3'},{when:'(!st.ph||st.ph===3)&&!G.busy',do:'input.brake=false;input.power=true',every:true},{when:`st.ph===3&&!${k}.on`,do:'st.ph=4;st.t1=G.time'}],
      until:'st.ph===4&&G.time-st.t1>35',expect:[['st.ph===4','stop on the diamond and drive off again'],['Math.abs(AI.v)>10','have the freight running again 35 s after the player has cleared']]});
  // 7. backing over a diamond the freight wants: clear the first diamond, stop, then reverse over it with the freight at several distances
  for(const [bi,nm,a,b,k] of [[0,'lake',BRa,BRb,'BR'],[1,'mountain',MTa,MTb,'MT']]) for(const off of QUICK?[420]:[330,420,510])
    add({name:`${nm} branch: clear the first diamond, stop, then back over it, freight ${off} m off`,group:'backing over a diamond',loco:LONG,sel:MAXSEL,s:a-200,v:20,ai:X[bi][0]+off+250,frames:60*300,branch:k,
      events:[{when:`!st.ph&&G.s>${a+330}`,do:'st.ph=1'},{when:'st.ph===1',do:'input.power=false;input.brake=true;if(Math.abs(G.v)<.001){st.ph=2;G.dir=-1}',every:true},{when:'(!st.ph||st.ph===2)&&!G.busy',do:'input.brake=false;input.power=true',every:true}],until:`st.ph===2&&G.s<${a-40}`,expect:[['st.ph===2&&G.s<'+(a-30),'back out over the first diamond']]});
  // 7b. the freight already has the diamond: the player, stopped just clear of it, tries to back into it and must be held at the red; and a short train that swaps to the longest one beside the diamond
  for(const [bi,nm,a,b,k] of [[0,'lake',BRa,BRb,'BR'],[1,'mountain',MTa,MTb,'MT']]){ const x=X[bi][0], near=`((AI.s-${x})%${L}+${L})%${L}`;
    add({name:`${nm} branch: back into the first diamond just as the freight reaches it`,group:'backing into a diamond the freight has',loco:0,sel:{eng:4,cars:0,units:0},s:a-200,v:8,speed:8,ai:x+380,frames:60*300,branch:k,
      events:[{when:`!st.ph&&G.s>${x+262}`,do:'st.ph=1'},{when:'st.ph===1',do:'input.power=false;input.brake=true;if(Math.abs(G.v)<.001){st.ph=2;st.t0=G.time}',every:true},{when:`st.ph===2&&(${near}<70||G.time-st.t0>60)`,do:'st.ph=3;G.dir=-1'},{when:'st.ph===3&&!G.busy',do:'input.brake=false;input.power=true',every:true}],until:`st.ph===3&&G.s<${a-40}`,
      expect:[['st.ph===3&&G.s<'+(a-30),'back out over the first diamond in the end'],['!g.IXL||st.redBack>1','be held at the red while the freight crosses']]});
    add({name:`${nm} branch: pump car clears the second diamond, then swaps to the longest train as the freight crosses behind`,group:'engine swap beside a diamond',loco:2,sel:MAXSEL,s:a-200,v:8,ai:X[bi][1]+900,frames:60*400,branch:k,
      events:[{when:`!st.ph&&G.s>${X[bi][1]+48}`,do:'st.ph=1'},{when:'st.ph===1',do:'input.power=false;input.brake=true;if(Math.abs(G.v)<.001){st.ph=2;st.t0=G.time}',every:true},{when:`st.ph===2&&((((${X[bi][1]}-AI.s)%${L}+${L})%${L}>25&&((${X[bi][1]}-AI.s)%${L}+${L})%${L}<70)||G.time-st.t0>150)`,do:'st.ph=3;st.t1=G.time;P.own.loco.includes(1)||P.own.loco.push(1);P.sel.loco=1;g.applyLook()',cam:true},{when:'(!st.ph||st.ph===3)&&!G.busy',do:'input.brake=false;input.power=true',every:true}],until:'st.ph===3&&G.time-st.t1>25',expect:[['st.ph===3','swap engines beside the diamond']]}); }
  // 8. things that happen while moving: view changes, engine switches beside the freight, cab view, signal checks, a breakdown, the shop
  add({name:'view changes and engine switches at speed, freight alongside',loco:0,sel:MAXSEL,s:1700,v:25,ai:1900,frames:60*70,speed:'top',
    events:[{when:'G.time-(st.t||(st.t=G.time))>4',do:"st.t=G.time; st.n=(st.n||0)+1; if(st.n%2) $('bView').click(); else { const o=[1,0,17,3,"+WIDE+",5][(st.n/2|0)%6]; if(!P.own.loco.includes(o)) P.own.loco.push(o); P.sel.loco=o; g.applyLook(); }",cam:true,every:true}],expect:[['st.n>=12','change view and engine many times']]});
  /* the same, but every 1.3 s and all the way round, so a change lands at every part of the tunnel and of both branches, in every outside view (in the cab an engine change is a cut to the new cab, so there the view is changed instead) */
  for(const [nm,br] of [['main loop',''],['both branches','BR,MT']])
    add({name:`engine or view change every 1.3 s, ${nm}`,group:'engine and view changes all round the lap',loco:0,sel:MAXSEL,s:560,v:25,ai:1900,frames:60*(br?170:120),speed:'top',branch:br,
      events:[{when:'G.time-(st.t||(st.t=G.time))>1.3',do:"st.t=G.time; st.n=(st.n||0)+1; if(st.n%3||G.fp) $('bView').click(); else { const o=[1,0,17,3,"+WIDE+",5,14][(st.n/3|0)%7]; if(!P.own.loco.includes(o)) P.own.loco.push(o); P.sel.loco=o; g.applyLook(); }",cam:true,every:true}],until:'st.dist>'+(L+100),expect:[['st.dist>'+L,'cover the whole loop']]});
  for(const [loco,nm] of [[LONG,'longest steam'],[0,'diesel']]) for(const [n,vw] of [[0,'chase'],[1,'side'],[2,'front'],[3,'high'],[4,'wheels'],[5,'train']])
    add({name:`through the tunnel, ${vw} view, ${nm}`,group:'camera through the tunnel',loco,sel:MAXSEL,s:560,v:25,ai:1900,frames:60*30,speed:'top',events:[{when:'!st.v',do:`st.v=1; for(let i=0;i<${n};i++) $('bView').click()`,cam:true}],until:'G.s>1000',expect:[['G.s>1000','run through the tunnel']]});
  add({name:'cab view round the loop and both branches',loco:LONG,sel:MAXSEL,view:'cab',s:m(BRa-320),ai:BRb+300,frames:lap*1.6,speed:'top',branch:'BR,MT',until:'st.dist>'+(L+100),expect:[['st.dist>'+L,'cover the whole loop']]});
  add({name:'signal checks answered while moving (pause and resume)',loco:0,sel:MAXSEL,s:20,ai:1500,frames:60*200,speed:'top',until:'st.dist>'+(L+100),events:[{when:"!$('quiz').hidden",do:'st.q=(st.q||0)+1',every:true}],expect:[['st.q>0','meet at least one signal check']]});
  add({name:'breakdown at speed (repairs helper on)',loco:LONG,sel:MAXSEL,s:400,v:30,ai:1500,repairs:true,frames:60*120,speed:'top',events:[{when:'G.time-(st.t||(st.t=G.time))>6&&!st.b',do:'st.b=1; G.deliveries=Math.max(1,G.deliveries); G.nextBreak=1; G.wear=10; G.target=4'},{when:"!$('fix').hidden",do:'st.fx=1'},{when:"st.fx&&$('fix').hidden&&!G.busy",do:'st.done=(st.done||G.time)'}],until:'st.done&&G.time-st.done>8',expect:[['st.fx','break down'],['st.done','finish the repair']]});
  add({name:'train picker to shop while rolling',loco:0,sel:MAXSEL,s:1700,v:20,ai:400,frames:60*40,events:[{when:'G.time-(st.t||(st.t=G.time))>3&&!st.a',do:"st.a=1; g.openTrainPick(); $('tpToShop').click()"},{when:"st.a&&!$('shop').hidden&&!st.o",do:'st.o=G.time',cut:true},{when:"st.o&&!st.c&&G.time-st.o>6",do:"st.c=1; $('shopClose').click()",cut:true}],expect:[['st.c','open and close the shop']]});
  // 9. real drawing, to time the frames
  add({name:'drawn for real: top speed past the freight (frame cost)',loco:LONG,sel:MAXSEL,s:BRa-250,v:25,ai:BRa+700,frames:60*25,speed:'top',turbo:true,draw:true,branch:'BR'});

  const groups=new Map(); let worstJump=0, minClear=1e9, clearAt='', worstFrame=0, totalSteps=0, kinds={};
  const turn=S.filter(s=>!s.draw);
  for(const sp of S){ if(ONLY&&!sp.name.includes(ONLY)) continue; if(PART.length===2&&(sp.draw||turn.indexOf(sp)%PART[1]!==PART[0]-1)) continue; sp.frames=Math.ceil(sp.frames);
    const r=await ev(`__T.run(${JSON.stringify(sp)})`); r.errs.push(...errs.splice(0)); if(r.errs.length){ r.viol['JS error']=r.errs.length; r.list.push(...r.errs.slice(0,2).map(e=>'JS error: '+String(e).slice(0,300))); }
    out.scenarios.push(r); totalSteps+=r.steps; worstJump=Math.max(worstJump,r.maxJump); if(r.minClear<minClear){ minClear=r.minClear; clearAt=r.clearAt+' ['+sp.name+']'; } worstFrame=Math.max(worstFrame,r.work);
    const nv=Object.values(r.viol).reduce((a,b)=>a+b,0); for(const k in r.viol) kinds[k]=(kinds[k]||0)+r.viol[k]; if(nv) failed++;
    const line=`${(r.dist/1000).toFixed(2)} km, ${r.steps} steps, vmax ${r.vmax.toFixed(1)} m/s, max jump ${(r.maxJump*100).toFixed(1)} cm, coupling span ${(r.coupSpan*100).toFixed(0)} cm, clearance ${r.minClear>1e8?'n/a':r.minClear.toFixed(2)+' m'}, freight stops ${r.aiStops} (${r.aiWait.toFixed(0)} s), freight max accel ${r.aiMaxAcc.toFixed(2)} m/s2`+(sp.draw?`, frame cost median ${r.workMed} ms, 99th percentile ${r.workP99} ms, worst ${r.work.toFixed(1)} ms`:'')+`, camera: fastest ${r.maxCam.toFixed(0)} m/s, worst one-frame spike ${r.camSpike.toFixed(1)} m/s and ${r.lookSpike.toFixed(2)} rad/s`;
    if(sp.group){ let G0=groups.get(sp.group); if(!G0){ G0={n:0,bad:0,dist:0,steps:0,minClear:1e9,stops:0,wait:0,acc:0,jump:0}; groups.set(sp.group,G0); } G0.n++; G0.bad+=nv?1:0; G0.dist+=r.dist; G0.steps+=r.steps; G0.minClear=Math.min(G0.minClear,r.minClear); G0.stops+=r.aiStops; G0.wait+=r.aiWait; G0.acc=Math.max(G0.acc,r.aiMaxAcc); G0.jump=Math.max(G0.jump,r.maxJump); G0.red=(G0.red||0)+r.redBack; G0.lock=(G0.lock||0)+(r.lock?1:0);
      if(nv){ console.log('  FAIL '+sp.name+': '+line); for(const l of r.list.slice(0,4)) console.log('         '+l); const more=Object.entries(r.viol).map(([k,n])=>k+' x'+n).join(', '); console.log('         counts: '+more); } }
    else { console.log((nv?'  FAIL ':'  ok   ')+sp.name+': '+line); if(nv){ for(const l of r.list.slice(0,8)) console.log('         '+l); console.log('         counts: '+Object.entries(r.viol).map(([k,n])=>k+' x'+n).join(', ')); } } }
  for(const [nm,G0] of groups) console.log((G0.bad?'  FAIL ':'  ok   ')+`${nm}: ${G0.n} runs, ${G0.bad} failed, ${(G0.dist/1000).toFixed(1)} km, ${G0.steps} steps, max jump ${(G0.jump*100).toFixed(1)} cm, min clearance ${G0.minClear>1e8?'n/a':G0.minClear.toFixed(2)+' m'}, freight stops ${G0.stops} (${G0.wait.toFixed(0)} s waiting), freight max accel ${G0.acc.toFixed(2)} m/s2`+(G0.lock?`, switch found locked in ${G0.lock} runs`:'')+(G0.red?`, player held at a red for ${G0.red.toFixed(0)} s while backing`:''));

  // 9. a saved game that reopens partway along a branch, beside where the freight starts
  if(!ONLY&&!(PART.length===2&&PART[0]!==1)){ await load({v:2,P:{},d:1,s:690,loaded:false,phase:'pickup',target:4,dir:1}); const r=await ev(`__T.run(${JSON.stringify({name:'saved game reopened at s=690 beside the freight',s:690,ai:690+40,frames:60*30,speed:'top'})})`); r.errs.push(...errs.splice(0)); const nv=Object.values(r.viol).reduce((a,b)=>a+b,0)+r.errs.length; if(nv) failed++; out.scenarios.push(r); minClear=Math.min(minClear,r.minClear);
    console.log((nv?'  FAIL ':'  ok   ')+`${r.name}: clearance ${r.minClear.toFixed(2)} m, max jump ${(r.maxJump*100).toFixed(1)} cm`); for(const l of r.list.slice(0,4)) console.log('         '+l); }

  const dist=out.scenarios.reduce((a,r)=>a+r.dist,0);
  console.log(`\nsummary: ${out.scenarios.length} runs, ${(dist/1000).toFixed(1)} km driven in ${totalSteps} steps (${((Date.now()-t00)/1000).toFixed(0)} s), worst per-step jump beyond speed x time ${(worstJump*100).toFixed(1)} cm, min clearance between trains ${minClear.toFixed(2)} m (${clearAt}), worst drawn frame ${worstFrame.toFixed(1)} ms`);
  if(Object.keys(kinds).length) console.log('failures by kind: '+Object.entries(kinds).map(([k,n])=>k+' x'+n).join(', '));
  console.log(failed?`\n${failed} run(s) FAILED`:'\nAll motion checks passed');
  if(JSON_OUT) fs.writeFileSync(JSON_OUT,JSON.stringify(out,null,1));
} catch(e){ console.error('test-run error:',e&&e.stack||e); failed++; } finally { chrome.kill(); server.close(); }
process.exit(failed?1:0);
