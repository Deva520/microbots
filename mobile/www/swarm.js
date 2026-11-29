import {HandLandmarker,FilesetResolver} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
const WASM="https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm",MODEL="https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
export function createSwarm(cv,o={}){
  const ctx=cv.getContext('2d'),vid=document.createElement('video'),say=o.say||(()=>{}),MAX=10000,K=24,cs=36;
  vid.playsInline=true;vid.muted=true;
  const X=new Float32Array(MAX),Y=new Float32Array(MAX),VX=new Float32Array(MAX),VY=new Float32Array(MAX),next=new Int32Array(MAX);
  let W=0,H=0,dpr=1,N=0,cols=1,rows=1,head=new Int32Array(1),lm=null,camOn=false,lastT=-1,speed=0,sheet=null,F=0,bucket=-1;
  let hist=[],waveUntil=0,bothSince=0,bothLast=0,bothFired=false,game=null,gameN=0,prog=0;
  const hand={on:false,x:0,y:0,g:'none',pend:'none',cnt:0,since:0,fired:false},ptr={x:0,y:0,on:false};
  /* ---- bot sprite: two tapered cones joined by a ball, black ---- */
  function drawBot(g){
    g.lineJoin='round';g.lineWidth=.8;g.strokeStyle='#6d7886';
    for(const s of[-1,1]){g.save();g.scale(s,1);
      const gr=g.createLinearGradient(0,-5.5,0,5.5);gr.addColorStop(0,'#4a525d');gr.addColorStop(.5,'#1c2026');gr.addColorStop(1,'#050607');
      g.fillStyle=gr;g.beginPath();g.moveTo(2.5,-5.5);g.lineTo(19,-2.4);g.lineTo(20.5,-1.5);g.lineTo(20.5,1.5);g.lineTo(19,2.4);g.lineTo(2.5,5.5);g.closePath();g.fill();g.stroke();
      g.strokeStyle='rgba(255,255,255,.35)';g.beginPath();g.moveTo(4.5,-3.6);g.lineTo(18,-1.5);g.stroke();g.strokeStyle='#6d7886';g.restore()}
    const r=g.createRadialGradient(-1,-1.5,.5,0,0,4.2);r.addColorStop(0,'#7b8591');r.addColorStop(1,'#0a0b0d');
    g.fillStyle=r;g.beginPath();g.arc(0,0,4,0,7);g.fill();g.stroke();
    g.beginPath();g.moveTo(-3.6,-1.4);g.quadraticCurveTo(0,-2.4,3.6,-1.4);g.moveTo(-3.6,1.4);g.quadraticCurveTo(0,2.4,3.6,1.4);g.stroke()}
  function build(){
    const L=(bucket===0?11:bucket===1?14:18)*dpr;F=Math.ceil(L*1.15);
    sheet=document.createElement('canvas');sheet.width=F*K;sheet.height=F;const g=sheet.getContext('2d');
    for(let k=0;k<K;k++){g.save();g.translate(k*F+F/2,F/2);g.rotate(k*Math.PI/K);g.scale(L/42,L/42);drawBot(g);g.restore()}}
  function resize(){
    dpr=Math.min(devicePixelRatio||1,o.maxDpr||1.5);W=cv.clientWidth;H=cv.clientHeight;cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);
    cols=Math.ceil(W/cs)+1;rows=Math.ceil(H/cs)+1;head=new Int32Array(cols*rows);bucket=-1}
  function setN(n){n=Math.max(200,Math.min(MAX,Math.round(n/100)*100));
    for(let i=N;i<n;i++){X[i]=Math.random()*W;Y[i]=Math.random()*H;VX[i]=Math.random()-.5;VY[i]=Math.random()-.5}N=n}
  /* ---- gestures ---- */
  function gest(p){const d=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),w=p[0],
    e=[[8,6],[12,10],[16,14],[20,18]].map(([t,k])=>d(p[t],w)>d(p[k],w)*1.15),n=e.filter(Boolean).length,th=d(p[4],p[5])>d(p[0],p[9])*.6;
    if(!n)return'fist';
    if(n===4)return th?'palm':'four';
    if(e[0]&&!e[1]&&!e[2]&&!e[3])return'point';
    if(!e[0]&&e[1]&&!e[2]&&!e[3])return'middle';
    if(e[0]&&e[1]&&e[2]&&!e[3])return'three';
    if(e[0]&&!e[1]&&!e[2]&&e[3])return'rock';
    return'none'}
  const HOLD={three:['youtube','Opening YouTube'],four:['gmail','Opening Gmail'],middle:['instagram','Opening Instagram'],fist:['click','Opening what is under your hand']};
  function toggleGame(){
    if(game){game=null;return say('Game ended.')}
    game={type:(gameN++%2)?'dodge':'orbs',t0:performance.now(),score:0,lives:3,items:[],last:0,over:0};
    say(game.type==='orbs'?'Orbs: sweep the swarm over the green orbs with your finger.':'Dodge: keep your finger away from the red blocks.')}
  function detect(){
    if(!lm||!camOn||vid.readyState<2||vid.currentTime===lastT)return;lastT=vid.currentTime;
    const now=performance.now(),L=lm.detectForVideo(vid,now).landmarks||[];prog=0;
    if(L.length){const p=L[0],g=gest(p),pt=g==='point'?p[8]:p[9],x=(1-pt.x)*W,y=pt.y*H;
      if(hand.on){hand.x+=(x-hand.x)*.75;hand.y+=(y-hand.y)*.75}else{hand.x=x;hand.y=y}hand.on=true;
      if(g===hand.pend)hand.cnt++;else{hand.pend=g;hand.cnt=1}
      if(hand.cnt>=3&&g!==hand.g){hand.g=g;hand.since=now;hand.fired=false;say('Gesture: '+g)}
      hist.push({t:now,x:hand.x});while(hist.length&&hist[0].t<now-900)hist.shift();
      if(hist.length>3&&(g==='palm'||g==='four')){let rev=0,dir=0,ex=hist[0].x;
        for(const s of hist){const dx=s.x-ex;if(Math.abs(dx)>40){const d=dx>0?1:-1;if(dir&&d!==dir)rev++;dir=d;ex=s.x}}
        if(rev>=2){waveUntil=now+1200;hand.since=now}}
      const h=!game&&HOLD[hand.g];
      if(h&&!(h[0]==='click'&&!o.click)&&!hand.fired&&now>waveUntil){const t=now-hand.since;
        if(t>=3000){hand.fired=true;say(h[1]+'…');o.onAction&&o.onAction(h[0],{x:hand.x,y:hand.y})}else if(t>300)prog=t/3000}
      if(L.length>1&&g==='point'&&gest(L[1])==='point'){if(!bothSince)bothSince=now;bothLast=now;
        if(now-bothSince>=4000&&!bothFired){bothFired=true;toggleGame()}else if(!bothFired)prog=Math.max(prog,(now-bothSince)/4000)}
      else if(now-bothLast>400){bothSince=0;bothFired=false}
    }else{if(hand.on)say('No hand in view.');hand.on=false;hand.g='none';bothSince=0;bothFired=false}}
  /* ---- mini games ---- */
  function gameStep(now){
    if(!game)return;const g=game,el=(now-g.t0)/1000,rnd=(a,b)=>a+Math.random()*(b-a);
    if(g.over){if(now>g.over)game=null;return}
    if(el>=30||g.lives<=0){g.over=now+3000;return}
    if(g.type==='orbs'){while(g.items.length<3)g.items.push({x:rnd(60,W-60),y:rnd(60,H-60)});
      for(const it of g.items)if(hand.on&&Math.hypot(it.x-hand.x,it.y-hand.y)<55){g.score++;it.x=rnd(60,W-60);it.y=rnd(60,H-60)}}
    else{if(now-g.last>700){g.last=now;const e=Math.random()*4|0,sp=3+el/8;
        g.items.push({x:e<2?(e?W:0):rnd(0,W),y:e<2?rnd(0,H):(e===2?0:H),vx:e<2?(e?-sp:sp):rnd(-1,1),vy:e<2?rnd(-1,1):(e===2?sp:-sp)})}
      g.items=g.items.filter(it=>{it.x+=it.vx;it.y+=it.vy;
        if(hand.on&&Math.hypot(it.x-hand.x,it.y-hand.y)<45){g.lives--;return false}
        return it.x>-60&&it.x<W+60&&it.y>-60&&it.y<H+60});g.score=Math.floor(el)}}
  /* ---- swarm physics ---- */
  const cl=(v,m)=>v<0?0:v>m?m:v;
  function step(){
    const now=performance.now(),wv=now<waveUntil;let m=null;
    if(game)m=hand.on?'gather':null;
    else if(hand.on){const g=hand.g;m=wv?'repel':g==='palm'?'freeze':(g==='point'||g==='fist')?'gather':g==='rock'?'corners':null}
    else if(ptr.on)m='gather';
    if(m==='freeze'){for(let i=0;i<N;i++){VX[i]=0;VY[i]=0}speed=0;return}
    const tx=hand.on?hand.x:ptr.x,ty=hand.on?hand.y:ptr.y,c2=cs*cs,mg=Math.min(W,H)*.14,R=mg*.7;let sp=0;
    head.fill(-1);
    for(let i=0;i<N;i++){const c=cl(X[i]/cs|0,cols-1)+cl(Y[i]/cs|0,rows-1)*cols;next[i]=head[c];head[c]=i}
    for(let i=0;i<N;i++){
      const px=X[i],py=Y[i];let ax=0,ay=0,sx=0,sy=0,cx=0,cy=0,qx=0,qy=0,c=0;
      const gx=cl(px/cs|0,cols-1),gy=cl(py/cs|0,rows-1);
      for(let a=Math.max(0,gx-1);a<=Math.min(cols-1,gx+1);a++)for(let e=Math.max(0,gy-1);e<=Math.min(rows-1,gy+1);e++){
        for(let j=head[a+e*cols],k=0;j>=0&&k<5;j=next[j],k++){if(j===i)continue;
          const dx=X[j]-px,dy=Y[j]-py,d2=dx*dx+dy*dy;if(d2>c2)continue;c++;cx+=X[j];cy+=Y[j];qx+=VX[j];qy+=VY[j];if(d2<c2*.12){sx-=dx;sy-=dy}}}
      let vx=VX[i],vy=VY[i],mv=2.8;
      if(c){ax+=(cx/c-px)*.004+(qx/c-vx)*.05+sx*.01;ay+=(cy/c-py)*.004+(qy/c-vy)*.05+sy*.01}
      const b=60;if(px<b)ax+=.1;else if(px>W-b)ax-=.1;if(py<b)ay+=.1;else if(py>H-b)ay-=.1;
      ax+=(Math.random()-.5)*.08;ay+=(Math.random()-.5)*.08;
      if(m==='gather'||m==='repel'){const dx=tx-px,dy=ty-py,d=Math.hypot(dx,dy)||1;
        if(m==='gather'){ax=ax*.1+dx/d*1.3;ay=ay*.1+dy/d*1.3;if(d<60){vx*=.8;vy*=.8}mv=15}
        else if(d<450){const f=(1-d/450)*5;ax-=dx/d*f;ay-=dy/d*f;mv=15}}
      else if(m==='corners'){const kx=(i&1)?W-mg:mg,ky=(i&2)?H-mg:mg,dx=kx-px,dy=ky-py,d=Math.hypot(dx,dy)||1,er=d-R;
        ax+=dx/d*er*.012-dy/d*.55;ay+=dy/d*er*.012+dx/d*.55;mv=9}
      vx+=ax;vy+=ay;const v=Math.hypot(vx,vy);if(v>mv){vx*=mv/v;vy*=mv/v}
      VX[i]=vx;VY[i]=vy;X[i]=px+vx;Y[i]=py+vy;sp+=v}
    speed=N?sp/N:0}
  function draw(){
    const b=N>6000?0:N>2500?1:2;if(b!==bucket){bucket=b;build()}
    if(o.transparent)ctx.clearRect(0,0,cv.width,cv.height);
    else{ctx.fillStyle='#e9edf1';ctx.fillRect(0,0,cv.width,cv.height);
      if(camOn&&vid.readyState>=2){ctx.save();ctx.globalAlpha=.4;ctx.translate(cv.width,0);ctx.scale(-1,1);ctx.drawImage(vid,0,0,cv.width,cv.height);ctx.restore()}}
    const h=F/2,P=Math.PI;
    for(let i=0;i<N;i++){const k=(((Math.atan2(VY[i],VX[i])%P)+P)%P/P*K)|0;
      ctx.drawImage(sheet,(k%K)*F,0,F,F,(X[i]*dpr-h)|0,(Y[i]*dpr-h)|0,F,F)}
    ctx.setTransform(dpr,0,0,dpr,0,0);
    if(hand.on){ctx.strokeStyle='#d8402f';ctx.lineWidth=2;ctx.beginPath();ctx.arc(hand.x,hand.y,10,0,7);ctx.stroke();
      if(prog>0){ctx.lineWidth=4;ctx.beginPath();ctx.arc(hand.x,hand.y,22,-Math.PI/2,-Math.PI/2+prog*6.283);ctx.stroke()}}
    if(game){const g=game,el=(performance.now()-g.t0)/1000;
      for(const it of g.items){ctx.fillStyle=g.type==='orbs'?'#1f9d63':'#d8402f';ctx.strokeStyle='#000';ctx.lineWidth=2;ctx.beginPath();ctx.arc(it.x,it.y,g.type==='orbs'?16:18,0,7);ctx.fill();ctx.stroke()}
      const t=g.over?'Game over. Score '+g.score:g.type==='orbs'?'Orbs '+g.score+'   '+Math.max(0,30-el|0)+'s':'Dodge  lives '+g.lives+'   '+Math.max(0,30-el|0)+'s';
      ctx.font='600 22px system-ui,sans-serif';ctx.textAlign='center';ctx.lineWidth=5;ctx.strokeStyle='#fff';ctx.strokeText(t,W/2,40);ctx.fillStyle='#000';ctx.fillText(t,W/2,40)}
    ctx.setTransform(1,0,0,1,0,0)}
  /* ---- swarm buzz ---- */
  let ac,gn,dst,vox=[],sndOn=false;
  function sound(on){
    if(on&&!ac){ac=new(window.AudioContext||window.webkitAudioContext)();gn=ac.createGain();gn.gain.value=0;dst=ac.createMediaStreamDestination();
      const mix=ac.createGain(),lp=ac.createBiquadFilter();lp.type='lowpass';lp.frequency.value=3000;mix.connect(lp);lp.connect(gn);gn.connect(ac.destination);gn.connect(dst);
      for(let i=0;i<12;i++){const os=ac.createOscillator();os.type='sawtooth';const f=130+Math.random()*190;os.frequency.value=f;
        const am=ac.createGain();am.gain.value=.5;const l=ac.createOscillator();l.frequency.value=20+Math.random()*55;const lg=ac.createGain();lg.gain.value=.45;
        l.connect(lg);lg.connect(am.gain);l.start();os.connect(am);am.connect(mix);os.start();vox.push([os,f])}
      const buf=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate),d=buf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
      const ns=ac.createBufferSource();ns.buffer=buf;ns.loop=true;const bp=ac.createBiquadFilter();bp.type='bandpass';bp.frequency.value=2400;bp.Q.value=1.1;
      const ng=ac.createGain();ng.gain.value=1.2;ns.connect(bp);bp.connect(ng);ng.connect(mix);ns.start()}
    sndOn=on;if(ac&&ac.state==='suspended')ac.resume()}
  function updSound(){if(!ac)return;const t=ac.currentTime,lvl=sndOn?Math.min(1,speed/4)*Math.min(1,.15+N/4500)*.05:0;
    gn.gain.setTargetAtTime(lvl,t,.12);for(const[os,f]of vox)os.frequency.setTargetAtTime(f*(1+speed/10),t,.15)}
  /* ---- camera ---- */
  async function startCam(){
    vid.srcObject=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:320},height:{ideal:240}},audio:false});await vid.play();camOn=true;
    if(!lm){say('Loading hand model (needs internet)…');const fs=await FilesetResolver.forVisionTasks(WASM),mk=d=>HandLandmarker.createFromOptions(fs,{baseOptions:{modelAssetPath:MODEL,delegate:d},runningMode:'VIDEO',numHands:2});
      try{lm=await mk('GPU')}catch(e){lm=await mk('CPU')}}
    say('Show your hand to the camera.')}
  function stopCam(){if(vid.srcObject)vid.srcObject.getTracks().forEach(t=>t.stop());camOn=false;hand.on=false}
  if(!o.noPointer){const pp=e=>{const r=cv.getBoundingClientRect();ptr.x=e.clientX-r.left;ptr.y=e.clientY-r.top};
    cv.addEventListener('pointerdown',e=>{pp(e);ptr.on=true});cv.addEventListener('pointermove',e=>{if(ptr.on)pp(e)});
    addEventListener('pointerup',()=>ptr.on=false);addEventListener('pointercancel',()=>ptr.on=false)}
  resize();addEventListener('resize',resize);setN(o.n||2000);
  (function loop(){detect();gameStep(performance.now());step();updSound();draw();requestAnimationFrame(loop)})();
  return{setN,sound,startCam,stopCam,canvas:cv,get n(){return N},get cam(){return camOn},get audioStream(){return dst&&dst.stream}}}
