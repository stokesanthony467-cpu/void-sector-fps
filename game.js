const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const mini = document.getElementById('minimap');
const mctx = mini.getContext('2d');

const map = [
  "1111111111111111",
  "1000000000000001",
  "1022000033000001",
  "1002000003000001",
  "1000011111111001",
  "1000010000011001",
  "1000010000010001",
  "1111110001111001",
  "1000000000000001",
  "1000444004400001",
  "1000000004400001",
  "1000111114400001",
  "1000000000000001",
  "1005500055000001",
  "1000000000000001",
  "1111111111111111"
];

const player = { x:1.8,y:1.8,a:0.1,health:100,armor:50,ammo:30,reserve:120,reloading:false,shootFlash:0,credits:350,gems:0,gold:0,damage:34,upgraded:false};
const keys = {};
let enemies = [
  {x:10.5,y:2.2,hp:80,maxHp:80,a:0,dead:false,type:'rifle',strafe:1,hitFlash:0,shootTimer:0,step:0},
  {x:13.8,y:5.8,hp:80,maxHp:80,a:0,dead:false,type:'rifle',strafe:-1,hitFlash:0,shootTimer:.5,step:1},
  {x:3.2,y:9.2,hp:60,maxHp:60,a:0,dead:false,type:'scout',strafe:1,hitFlash:0,shootTimer:1,step:2},
  {x:12.8,y:12.8,hp:100,maxHp:100,a:0,dead:false,type:'heavy',strafe:-1,hitFlash:0,shootTimer:.7,step:3},
  {x:6.8,y:13.5,hp:80,maxHp:80,a:0,dead:false,type:'rifle',strafe:-1,hitFlash:0,shootTimer:1.4,step:4},
  {x:8.8,y:7.8,hp:60,maxHp:60,a:0,dead:false,type:'scout',strafe:1,hitFlash:0,shootTimer:1.8,step:5}
];
let pickups = [
  {x:7.5,y:2.5,type:'ammo'},
  {x:2.5,y:12.5,type:'health'},
  {x:13.2,y:9.5,type:'armor'},
  {x:8.5,y:13.5,type:'ammo'}
];
let particles = [], started=false, gameOver=false, won=false, last=performance.now(), elapsed=0, bob=0, recoil=0, mouseMove=0;
let screenShake=0, audioCtx=null, lastFootstep=0;
let firing=false, lastShot=0;
let shopOpen=false;
let lastMouseX=null;
let renderScale = 1;
let qualityFrames=0, qualityTime=0, smoothedFPS=60;

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 1.5) * renderScale;
  canvas.width = Math.round(innerWidth*dpr);
  canvas.height = Math.round(innerHeight*dpr);
  canvas.style.width=innerWidth+'px'; canvas.style.height=innerHeight+'px';
  ctx.setTransform(dpr,0,0,dpr,0,0);
}
addEventListener('resize',resize); resize();

function isWall(x,y) {
  const mx=Math.floor(x),my=Math.floor(y);
  return my<0||mx<0||my>=map.length||mx>=map[0].length||map[my][mx]!=='0';
}

function hasLineOfSight(a,b) {
  const dx=b.x-a.x, dy=b.y-a.y;
  const steps=Math.ceil(Math.hypot(dx,dy)*12);
  for(let i=1;i<steps;i++) {
    const t=i/steps;
    if(isWall(a.x+dx*t,a.y+dy*t)) return false;
  }
  return true;
}

function playShot() {
  try {
    audioCtx ||= new (window.AudioContext||window.webkitAudioContext)();
    const now=audioCtx.currentTime;
    const osc=audioCtx.createOscillator(), gain=audioCtx.createGain();
    osc.type='sawtooth';osc.frequency.setValueAtTime(90,now);osc.frequency.exponentialRampToValueAtTime(35,now+.08);
    gain.gain.setValueAtTime(.12,now);gain.gain.exponentialRampToValueAtTime(.001,now+.09);
    osc.connect(gain);gain.connect(audioCtx.destination);osc.start(now);osc.stop(now+.1);
  } catch (_) {}
}

function playHit() {
  try {
    audioCtx ||= new (window.AudioContext||window.webkitAudioContext)();
    const now=audioCtx.currentTime;
    const osc=audioCtx.createOscillator(), gain=audioCtx.createGain();
    osc.type='square';osc.frequency.setValueAtTime(180,now);osc.frequency.exponentialRampToValueAtTime(90,now+.05);
    gain.gain.setValueAtTime(.04,now);gain.gain.exponentialRampToValueAtTime(.001,now+.06);
    osc.connect(gain);gain.connect(audioCtx.destination);osc.start(now);osc.stop(now+.07);
  } catch (_) {}
}

function castRay(angle) {
  let dist=0, side=0, hit=0, rayTexture=0;
  const dx=Math.cos(angle),dy=Math.sin(angle);
  let px=player.x,py=player.y;
  for(let i=0;i<700;i++) {
    dist+=.012; px=player.x+dx*dist; py=player.y+dy*dist;
    if(isWall(px,py)) {
      const mx=Math.floor(px),my=Math.floor(py);
      hit=Number(map[my][mx]);
      side=(Math.abs(px-Math.floor(px)-.5)>Math.abs(py-Math.floor(py)-.5))?1:0;
      rayTexture=(side?py-Math.floor(py):px-Math.floor(px));
      break;
    }
  }
  return {dist,side,hit,rayTexture};
}

function line(x1,y1,x2,y2,color,w=1) { ctx.strokeStyle=color;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke(); }

function renderWorld() {
  const w=innerWidth,h=innerHeight;
  const horizon=h*.5+bob*2;
  ctx.save();
  ctx.translate((Math.random()-.5)*screenShake,(Math.random()-.5)*screenShake);
  const sky=ctx.createLinearGradient(0,0,0,horizon);
  sky.addColorStop(0,'#071015'); sky.addColorStop(.55,'#142326'); sky.addColorStop(1,'#1d3437');
  ctx.fillStyle=sky; ctx.fillRect(0,0,w,horizon);
  const floor=ctx.createLinearGradient(0,horizon,0,h);
  floor.addColorStop(0,'#1a2424');floor.addColorStop(.45,'#101718');floor.addColorStop(1,'#050808');
  ctx.fillStyle=floor;ctx.fillRect(0,horizon,w,h-horizon);

  // Perspective floor grating
  ctx.strokeStyle='rgba(130,190,190,.055)';
  ctx.lineWidth=1;
  for(let y=horizon+1;y<h;y+=10+(y-horizon)*.055) line(0,y,w,y,'rgba(130,190,190,.055)');
  for(let i=-12;i<=12;i++) line(w*.5+i*h*.018,horizon,w*.5+i*w*.08,h,'rgba(130,190,190,.035)');

  const fov=Math.PI/3, columns=Math.max(240,Math.ceil(w/2.8));
  const zBuffer=[];
  for(let i=0;i<columns;i++) {
    const angle=player.a-fov/2+(i/columns)*fov;
    const ray=castRay(angle);
    const corrected=ray.dist*Math.cos(angle-player.a);
    zBuffer[i]=corrected;
    const wallH=Math.min(h*2,h/(corrected*.72));
    const top=horizon-wallH/2;
    const shade=Math.max(18,75-(corrected*7)-(ray.side*12));
    const type=ray.hit;
    const warm=type===3, warning=type===4, metal=type===5;
    const band=(ray.rayTexture*8)%1;
    let base;
    if(warm) base=`hsl(8 28% ${shade*.95}%)`;
    else if(warning) base=`hsl(38 18% ${shade*.72}%)`;
    else if(metal) base=`hsl(178 9% ${shade*.68}%)`;
    else base=`hsl(188 13% ${shade}%)`;
    ctx.fillStyle=base;
    ctx.fillRect(i*(w/columns),top,(w/columns)+1,wallH);
    // Industrial wall texture: seams, grime, and panel noise
    const xNorm=Math.abs(ray.rayTexture-.5)*2;
    if(band<.035) ctx.fillStyle=`rgba(2,8,9,${ray.side?.22:.32})`,ctx.fillRect(i*(w/columns),top,(w/columns)+1,wallH);
    if(Math.abs(xNorm-.78)<.025) ctx.fillStyle='rgba(180,220,218,.08)',ctx.fillRect(i*(w/columns),top,(w/columns)+1,wallH);
    if((i*7+Math.floor(ray.dist*19))%29===0) ctx.fillStyle='rgba(0,0,0,.12)',ctx.fillRect(i*(w/columns),top,(w/columns)+1,wallH);
    if(ray.side===0) ctx.fillStyle=`rgba(0,0,0,${Math.min(.35,corrected*.025)})`,ctx.fillRect(i*(w/columns),top,(w/columns)+1,wallH);

    // panel seams
    if(corrected<8 && i%20===0) ctx.fillStyle='rgba(190,235,235,.05)',ctx.fillRect(i*(w/columns),top,1,wallH);
  }

  const sprites=[];
  for(const e of enemies) if(!e.dead) sprites.push({type:'enemy',obj:e,dist:distance(player,e)});
  for(const p of pickups) if(!p.got) sprites.push({type:'pickup',obj:p,dist:distance(player,p)});
  sprites.sort((a,b)=>b.dist-a.dist);

  for(const sp of sprites) renderSprite(sp,zBuffer);
  renderWeapon();
  renderParticles();
  ctx.restore();
}

function distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y)}

function renderSprite(sp,zBuffer) {
  const o=sp.obj, dx=o.x-player.x,dy=o.y-player.y;
  let rel=Math.atan2(dy,dx)-player.a;
  while(rel<-Math.PI) rel+=Math.PI*2;
  while(rel>Math.PI) rel-=Math.PI*2;
  if(Math.abs(rel)>Math.PI/3) return;
  const w=innerWidth,h=innerHeight,size=(h/sp.dist)*.68;
  const x=(.5+rel/(Math.PI/3)*.5)*w;
  const column=Math.max(0,Math.min(zBuffer.length-1,Math.floor((x/w)*zBuffer.length)));
  if(zBuffer[column] && zBuffer[column] < sp.dist*.88) return;
  if(sp.type==='enemy') drawEnemy(o,x,h*.5+bob*2,size);
  else drawPickup(o,x,h*.5+bob*2,size*.45);
}

function drawEnemy(e,x,y,size) {
  if(size<2||size>innerHeight*2) return;
  ctx.save();
  ctx.translate(x,y);
  const walking=Math.sin(performance.now()/210+e.step);
  e.hitFlash=Math.max(0,(e.hitFlash||0)-.12);
  const pulse=0.8+Math.sin(performance.now()/180)*.08;
  ctx.globalAlpha=1;
  ctx.fillStyle='rgba(0,0,0,.45)';
  ctx.beginPath();ctx.ellipse(0,size*.34,size*.32,size*.08,0,0,Math.PI*2);ctx.fill();

  const armor=e.type==='heavy'?'#596666':e.type==='scout'?'#263e40':'#35484a';
  ctx.fillStyle=e.hitFlash?'#fff4dc':armor;
  ctx.beginPath();
  ctx.moveTo(-size*.24,size*.29);
  ctx.lineTo(-size*.19,-size*.08);
  ctx.lineTo(-size*.11,-size*.25);
  ctx.lineTo(size*.11,-size*.25);
  ctx.lineTo(size*.19,-size*.08);
  ctx.lineTo(size*.24,size*.29);
  ctx.closePath();ctx.fill();

  ctx.fillStyle=e.type==='heavy'?'#171f20':'#1a2526';
  ctx.beginPath();ctx.moveTo(-size*.16,-size*.12);ctx.lineTo(-size*.09,size*.18);ctx.lineTo(-size*.03,size*.18);ctx.lineTo(-size*.02,-size*.10);ctx.closePath();ctx.fill();
  ctx.beginPath();ctx.moveTo(size*.16,-size*.12);ctx.lineTo(size*.09,size*.18);ctx.lineTo(size*.03,size*.18);ctx.lineTo(size*.02,-size*.10);ctx.closePath();ctx.fill();

  ctx.fillStyle=e.hitFlash?'#fff4dc':'#6f7e7d';
  ctx.beginPath();ctx.moveTo(-size*.12,-size*.39);ctx.quadraticCurveTo(0,-size*.48,size*.12,-size*.39);ctx.lineTo(size*.14,-size*.25);ctx.lineTo(-size*.14,-size*.25);ctx.closePath();ctx.fill();
  ctx.fillStyle='#111718';
  ctx.fillRect(-size*.115,-size*.32,size*.23,size*.055);
  ctx.fillStyle='#ff4b2d';
  ctx.shadowColor='#ff4b2d';ctx.shadowBlur=size*.08*pulse;
  ctx.fillRect(-size*.075,-size*.305,size*.15,size*.018);
  ctx.shadowBlur=0;

  ctx.fillStyle='#151d1e';
  ctx.fillRect(-size*.05,-size*.08,size*.1,size*.38);
  ctx.fillStyle='#596766';
  ctx.save();ctx.translate(-size*.18,-size*.02);ctx.rotate(walking*.12);ctx.fillRect(-size*.045,0,size*.09,size*.24);ctx.restore();
  ctx.save();ctx.translate(size*.18,-size*.02);ctx.rotate(-walking*.12);ctx.fillRect(-size*.045,0,size*.09,size*.24);ctx.restore();

  ctx.fillStyle='#111719';
  ctx.fillRect(size*.08,-size*.02,size*.16,size*.055);
  ctx.fillStyle='#718181';
  ctx.fillRect(size*.21,-size*.015,size*.13,size*.025);

  if(size>70) {
    ctx.fillStyle='rgba(0,0,0,.65)';
    ctx.fillRect(-size*.18,-size*.52,size*.36,size*.025);
    ctx.fillStyle='#ff6238';
    ctx.fillRect(-size*.18,-size*.52,size*.36*Math.max(0,e.hp/e.maxHp),size*.025);
  }
  ctx.restore();
}

function drawPickup(p,x,y,size) {
  const glow=performance.now()/500;
  ctx.save();ctx.translate(x,y+Math.sin(glow+p.x)*size*.15);
  ctx.shadowBlur=size*.25;
  ctx.shadowColor=p.type==='health'?'#70dbea':p.type==='armor'?'#dce9e9':'#ffb15c';
  ctx.fillStyle=p.type==='health'?'#70dbea':p.type==='armor'?'#dce9e9':'#ff9d3d';
  ctx.fillRect(-size*.45,-size*.45,size*.9,size*.9);
  ctx.fillStyle='#071012';ctx.font=`${size*.7}px monospace`;ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText(p.type==='health'?'+':p.type==='armor'?'/':'=',0,0);
  ctx.restore();
}

function renderWeapon() {
  const w=innerWidth,h=innerHeight;
  const flash=player.shootFlash>0;
  ctx.save();
  const sway=Math.sin(bob)*6 + mouseMove*.08;
  const reloadDrop=player.reloading?42*Math.sin(performance.now()/900*Math.PI):0;
  ctx.translate(w*.5+sway,h*.98-recoil*18+reloadDrop);
  ctx.rotate(-sway*.0015-recoil*.018);

  // Arms and gloves
  ctx.fillStyle='#202728';
  ctx.beginPath();ctx.moveTo(-110,-22);ctx.lineTo(-78,-80);ctx.lineTo(-44,-46);ctx.lineTo(-58,18);ctx.closePath();ctx.fill();
  ctx.beginPath();ctx.moveTo(112,-18);ctx.lineTo(82,-82);ctx.lineTo(48,-48);ctx.lineTo(58,18);ctx.closePath();ctx.fill();
  ctx.fillStyle='#111718';
  ctx.beginPath();ctx.ellipse(-47,-39,28,18,-.25,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.ellipse(48,-39,28,18,.25,0,Math.PI*2);ctx.fill();

  // Main rifle receiver
  const gunGradient=ctx.createLinearGradient(-68,-170,74,0);
  gunGradient.addColorStop(0,'#8b9999');
  gunGradient.addColorStop(.12,'#435052');
  gunGradient.addColorStop(.5,'#1a2324');
  gunGradient.addColorStop(.82,'#0d1314');
  gunGradient.addColorStop(1,'#293436');
  ctx.fillStyle=gunGradient;
  ctx.beginPath();
  ctx.moveTo(-82,-72);ctx.lineTo(-75,-128);ctx.lineTo(-48,-158);
  ctx.lineTo(58,-158);ctx.lineTo(76,-132);ctx.lineTo(68,-62);
  ctx.lineTo(38,-38);ctx.lineTo(-48,-42);ctx.closePath();ctx.fill();

  // Receiver edge highlights
  ctx.strokeStyle='rgba(179,210,210,.28)';
  ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(-70,-130);ctx.lineTo(-44,-151);ctx.lineTo(52,-151);ctx.stroke();
  ctx.strokeStyle='rgba(0,0,0,.8)';
  ctx.beginPath();ctx.moveTo(-64,-68);ctx.lineTo(60,-68);ctx.stroke();

  // Side panels and bolt
  ctx.fillStyle='#101617';
  ctx.fillRect(-58,-139,100,48);
  ctx.fillStyle='#334043';
  ctx.fillRect(-48,-132,70,8);
  ctx.fillStyle='#111718';
  ctx.fillRect(-36,-126,38,6);
  ctx.fillStyle='#718081';
  ctx.fillRect(-19,-124,31,3);
  ctx.fillStyle='#ff6238';
  ctx.fillRect(-50,-88,12,3);
  ctx.fillStyle='#b9c6c5';
  ctx.beginPath();ctx.arc(22,-112,5,0,Math.PI*2);ctx.fill();

  // Cooling shroud and barrel
  ctx.fillStyle='#263234';
  ctx.fillRect(-30,-205,58,50);
  ctx.fillStyle='#111718';
  ctx.fillRect(-21,-226,42,25);
  ctx.fillStyle='#697879';
  ctx.fillRect(-14,-232,28,12);
  ctx.fillStyle='#080b0c';
  ctx.fillRect(-9,-236,18,9);
  ctx.strokeStyle='#526164';
  ctx.lineWidth=3;
  for(let i=-18;i<=18;i+=9){ctx.beginPath();ctx.moveTo(i,-198);ctx.lineTo(i,-160);ctx.stroke()}

  // Front sight
  ctx.fillStyle='#0d1213';
  ctx.beginPath();ctx.moveTo(-13,-158);ctx.lineTo(-13,-184);ctx.lineTo(-7,-184);ctx.lineTo(-5,-158);ctx.closePath();ctx.fill();
  ctx.beginPath();ctx.moveTo(13,-158);ctx.lineTo(13,-184);ctx.lineTo(7,-184);ctx.lineTo(5,-158);ctx.closePath();ctx.fill();
  ctx.fillStyle='#70dbea';
  ctx.shadowColor='#70dbea';ctx.shadowBlur=8;
  ctx.fillRect(-2,-181,4,3);
  ctx.shadowBlur=0;

  // Optic rail and holographic sight
  ctx.fillStyle='#0a0e0f';
  ctx.fillRect(-49,-166,98,9);
  ctx.fillStyle='#657477';
  ctx.fillRect(-34,-203,68,39);
  ctx.fillStyle='#111718';
  ctx.fillRect(-27,-194,54,25);
  ctx.fillStyle='#70dbea';
  ctx.globalAlpha=.7;
  ctx.beginPath();ctx.arc(0,-181,7,0,Math.PI*2);ctx.stroke();
  ctx.globalAlpha=1;

  // Magazine
  ctx.fillStyle='#151c1d';
  ctx.beginPath();ctx.moveTo(-37,-52);ctx.lineTo(-30,20);ctx.lineTo(28,20);ctx.lineTo(34,-52);ctx.closePath();ctx.fill();
  ctx.fillStyle='#354143';
  ctx.fillRect(-24,-42,48,7);
  ctx.fillStyle='#111718';
  ctx.fillRect(-14,-46,28,3);

  // Trigger guard
  ctx.strokeStyle='#111718';
  ctx.lineWidth=8;
  ctx.beginPath();ctx.moveTo(31,-46);ctx.quadraticCurveTo(68,-18,42,22);ctx.stroke();
  ctx.strokeStyle='#5d6c6d';
  ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(31,-46);ctx.quadraticCurveTo(68,-18,42,22);ctx.stroke();

  // Muzzle flash
  if(flash){
    ctx.fillStyle='#fff6b8';
    ctx.shadowBlur=45;
    ctx.shadowColor='#ff9b22';
    ctx.beginPath();
    ctx.moveTo(-8,-236);ctx.lineTo(-25,-286);ctx.lineTo(-4,-267);
    ctx.lineTo(2,-310);ctx.lineTo(10,-267);ctx.lineTo(28,-292);
    ctx.lineTo(17,-248);ctx.lineTo(8,-236);ctx.closePath();ctx.fill();
  }
  ctx.restore();
}

function renderParticles() {
  for(const p of particles) {
    ctx.fillStyle=p.color;ctx.globalAlpha=p.life;
    ctx.fillRect(p.x,p.y,2,2);
  }
  ctx.globalAlpha=1;
}

function update(dt) {
  if(!started||gameOver||won||shopOpen) return;
  elapsed+=dt;
  recoil=Math.max(0,recoil-dt*8);
  screenShake=Math.max(0,screenShake-dt*18);
  player.shootFlash=Math.max(0,player.shootFlash-dt*30);
  const move=dt*2.55;
  let dx=0,dy=0;
  if(keys.KeyW){dx+=Math.cos(player.a)*move;dy+=Math.sin(player.a)*move}
  if(keys.KeyS){dx-=Math.cos(player.a)*move*.75;dy-=Math.sin(player.a)*move*.75}
  if(keys.KeyA){dx+=Math.cos(player.a-Math.PI/2)*move*.75;dy+=Math.sin(player.a-Math.PI/2)*move*.75}
  if(keys.KeyD){dx+=Math.cos(player.a+Math.PI/2)*move*.75;dy+=Math.sin(player.a+Math.PI/2)*move*.75}
  if(!isWall(player.x+dx*.7,player.y)) player.x+=dx;
  if(!isWall(player.x,player.y+dy*.7)) player.y+=dy;
  if(Math.abs(dx)+Math.abs(dy)>0) bob+=dt*10;
  if(Math.abs(dx)+Math.abs(dy)>0 && elapsed-lastFootstep>.48) {
    lastFootstep=elapsed;
  }

  for(const e of enemies) {
    if(e.dead) continue;
    e.hitFlash=Math.max(0,(e.hitFlash||0)-dt*4);
    e.shootTimer=(e.shootTimer||0)-dt;
    e.step=(e.step||0)+dt;
    const d=distance(player,e);
    if(d<7) {
      const ang=Math.atan2(player.y-e.y,player.x-e.x);
      e.a=ang;
      const speed=e.type==='scout'?.55:e.type==='heavy'?.28:.38;
      const desired=Math.max(.95,e.type==='heavy'?2.1:1.35);
      if(d>desired && !isWall(e.x+Math.cos(ang)*dt*speed,e.y)) e.x+=Math.cos(ang)*dt*speed;
      if(d>desired && !isWall(e.x,e.y+Math.sin(ang)*dt*speed)) e.y+=Math.sin(ang)*dt*speed;
      if(d<5.5 && d>.65) {
        const sideAng=ang+(Math.PI/2)*e.strafe;
        const sx=Math.cos(sideAng)*dt*.18, sy=Math.sin(sideAng)*dt*.18;
        if(!isWall(e.x+sx,e.y+sy)) {e.x+=sx;e.y+=sy}
      }
      if(d<6.5 && e.shootTimer<=0 && hasLineOfSight(e,player)) {
        const accuracy=e.type==='scout'? .34 : e.type==='heavy'? .22 : .28;
        if(Math.random()>accuracy) damage(e.type==='heavy'?8+Math.random()*4:4+Math.random()*4);
        e.shootTimer=e.type==='scout'?1.05:e.type==='heavy'?1.45:.9+Math.random()*.45;
      }
    }
  }
  for(const p of pickups) {
    if(!p.got&&distance(player,p)<.55) {
      p.got=true;
      if(p.type==='health') player.health=Math.min(100,player.health+35);
      if(p.type==='armor') player.armor=Math.min(100,player.armor+40);
      if(p.type==='ammo') player.reserve=Math.min(180,player.reserve+45);
      showMessage(p.type==='health'?'MEDKIT ACQUIRED':p.type==='armor'?'ARMOR ACQUIRED':'AMMO ACQUIRED');
      updateHUD();
    }
  }
  for(let i=particles.length-1;i>=0;i--) {particles[i].life-=dt*2; if(particles[i].life<=0) particles.splice(i,1)}
  updateHUD();
  if(enemies.every(e=>e.dead)) endGame(true);
}

function damage(amount) {
  let absorbed=0;
  if(player.armor>0){absorbed=Math.min(player.armor,amount*.65);player.armor-=absorbed}
  player.health-=amount-absorbed;
  const damageEl=document.getElementById('damage');damageEl.style.opacity='.75';setTimeout(()=>damageEl.style.opacity='0',90);
  screenShake=5;
  if(player.health<=0){player.health=0;endGame(false)}
}

function shoot() {
  if(!started||gameOver||won||shopOpen||player.reloading) return;
  if(player.ammo<=0){reload();return}
  player.ammo--; player.shootFlash=1; recoil=1;
  screenShake=2.2;
  playShot();
  let closest=null,closestDist=20;
  for(const e of enemies) {
    if(e.dead) continue;
    let ang=Math.atan2(e.y-player.y,e.x-player.x)-player.a;
    while(ang<-Math.PI)ang+=Math.PI*2;while(ang>Math.PI)ang-=Math.PI*2;
    const d=distance(player,e);
    if(Math.abs(ang)<.055+d*.018 && d<closestDist && hasLineOfSight(player,e)){closest=e;closestDist=d}
  }
  if(closest) {
    playHit();
    closest.hitFlash=1;
    const marker=document.getElementById('hitmarker');
    marker.classList.add('active');clearTimeout(marker.hideTimer);marker.hideTimer=setTimeout(()=>marker.classList.remove('active'),90);
    closest.hp-=player.damage;
    const sx=innerWidth/2+(Math.random()-.5)*20,sy=innerHeight/2+(Math.random()-.5)*20;
    for(let i=0;i<8;i++) particles.push({x:sx+(Math.random()-.5)*30,y:sy+(Math.random()-.5)*30,life:1,color:i%2?'#ff6238':'#f7dfbd'});
    if(closest.hp<=0){
      closest.dead=true;
      player.credits+=150;
      player.gold+=5000;
      showMessage('HOSTILE ELIMINATED  +150 CREDITS / +5,000 GOLD');
    }
  }
  updateHUD();
}

function reload() {
  if(player.reloading||player.ammo===30||player.reserve<=0) return;
  player.reloading=true;showMessage('RELOADING');
  setTimeout(()=>{
    const need=30-player.ammo,load=Math.min(need,player.reserve);
    player.ammo+=load;player.reserve-=load;player.reloading=false;updateHUD();
  },900);
}

function updateHUD() {
  document.getElementById('health').textContent=Math.ceil(player.health);
  document.getElementById('armor').textContent=Math.ceil(player.armor);
  document.getElementById('health-bar').style.width=player.health+'%';
  document.getElementById('armor-bar').style.width=player.armor+'%';
  document.getElementById('ammo').textContent=String(player.ammo).padStart(2,'0');
  document.getElementById('reserve').textContent=player.reserve;
  document.getElementById('credits').textContent=`$${player.credits}`;
  document.getElementById('shop-credits').textContent=`$${player.credits}`;
  document.getElementById('shop-gems').textContent=player.gems.toLocaleString();
  document.getElementById('shop-gold').textContent=player.gold.toLocaleString();
  document.querySelectorAll('.buy-button').forEach(button=>{
    const item=button.dataset.item;
    if(item==='gems'||item==='gold') {
      button.disabled=false;
      button.innerHTML='DEMO <b>$1</b>';
      button.setAttribute('aria-label',`Demo purchase: ${item==='gems'?'100 gems':'100,000 gold'}; no payment processed`);
      return;
    }
    const price={medkit:200,armor:150,ammo:100,upgrade:350}[item];
    const capped=item==='medkit'?player.health>=100:item==='armor'?player.armor>=100:item==='ammo'?player.reserve>=240:item==='upgrade'?player.upgraded:false;
    button.disabled=player.credits<price||capped;
    button.setAttribute('aria-label',`${item} ${capped?'unavailable':`costs ${price} credits`}`);
    if(capped) button.innerHTML=item==='upgrade'?'OWNED':item==='medkit'?'FULL HEALTH':item==='armor'?'FULL ARMOR':'FULL AMMO';
    else button.innerHTML=`BUY <b>$${price}</b>`;
  });
  const rounds=document.getElementById('rounds');rounds.innerHTML='';
  for(let i=0;i<12;i++){const r=document.createElement('i');if(i>=Math.ceil(player.ammo/30*12))r.className='empty';rounds.appendChild(r)}
  const min=Math.floor(elapsed/60),sec=Math.floor(elapsed%60);
  document.getElementById('timer').textContent=`${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
  const left=enemies.filter(e=>!e.dead).length;
  document.getElementById('objective').textContent=left?'ELIMINATE ALL HOSTILES':'SECTOR SECURED';
}

function openShop() {
  if(!started||gameOver||won||shopOpen) return;
  shopOpen=true;
  firing=false;
  keys.KeyW=keys.KeyA=keys.KeyS=keys.KeyD=false;
  document.getElementById('shop').classList.remove('hidden');
  document.getElementById('shop').setAttribute('aria-hidden','false');
  document.exitPointerLock?.();
  updateHUD();
}

function closeShop() {
  if(!shopOpen) return;
  shopOpen=false;
  document.getElementById('shop').classList.add('hidden');
  document.getElementById('shop').setAttribute('aria-hidden','true');
  last=performance.now();
}

function purchase(item) {
  if(shopOpen&&item==='gems') {
    player.gems+=100;
    updateHUD();
    showMessage('DEMO PURCHASE  +100 GEMS');
    return;
  }
  if(shopOpen&&item==='gold') {
    player.gold+=100000;
    updateHUD();
    showMessage('DEMO PURCHASE  +100,000 GOLD');
    return;
  }
  const inventory={
    medkit:{price:200,available:()=>player.health<100,apply:()=>{player.health=Math.min(100,player.health+40)}},
    armor:{price:150,available:()=>player.armor<100,apply:()=>{player.armor=Math.min(100,player.armor+50)}},
    ammo:{price:100,available:()=>player.reserve<240,apply:()=>{player.reserve=Math.min(240,player.reserve+60)}},
    upgrade:{price:350,available:()=>!player.upgraded,apply:()=>{player.damage=50;player.upgraded=true}}
  };
  const offer=inventory[item];
  if(!shopOpen||!offer||player.credits<offer.price||!offer.available()) return;
  player.credits-=offer.price;
  offer.apply();
  updateHUD();
  const names={medkit:'FIELD MEDKIT',armor:'ARMOR PLATE',ammo:'AMMO CRATE',upgrade:'VX-9 TUNING'};
  showMessage(`${names[item]} PURCHASED`);
}

function showMessage(text) {
  const el=document.getElementById('message');el.textContent=text;el.classList.add('show');
  clearTimeout(showMessage.t);showMessage.t=setTimeout(()=>el.classList.remove('show'),1400);
}

function drawMinimap() {
  mctx.clearRect(0,0,180,180);
  const scale=10,ox=90-player.x*scale,oy=90-player.y*scale;
  mctx.fillStyle='rgba(4,12,13,.9)';mctx.fillRect(0,0,180,180);
  mctx.save();mctx.translate(ox,oy);
  for(let y=0;y<map.length;y++)for(let x=0;x<map[y].length;x++)if(map[y][x]!=='0') {mctx.fillStyle='rgba(112,219,234,.14)';mctx.fillRect(x*scale,y*scale,scale,scale)}
  for(const e of enemies) if(!e.dead){mctx.fillStyle='#ff6238';mctx.beginPath();mctx.arc(e.x*scale,e.y*scale,2.5,0,Math.PI*2);mctx.fill()}
  mctx.restore();
  mctx.save();mctx.translate(90,90);mctx.rotate(player.a);mctx.fillStyle='#b9f4f7';mctx.beginPath();mctx.moveTo(7,0);mctx.lineTo(-4,-4);mctx.lineTo(-4,4);mctx.closePath();mctx.fill();mctx.restore();
  mctx.strokeStyle='rgba(112,219,234,.15)';mctx.beginPath();mctx.arc(90,90,69,0,Math.PI*2);mctx.stroke();
  mctx.beginPath();mctx.moveTo(90,21);mctx.lineTo(90,159);mctx.moveTo(21,90);mctx.lineTo(159,90);mctx.stroke();
}

function endGame(success) {
  if(won||gameOver) return;
  won=success;gameOver=!success;
  const overlay=document.getElementById('overlay'),title=document.getElementById('title'),subtitle=document.getElementById('subtitle'),button=document.getElementById('start');
  title.innerHTML=success?'SECTOR<br><em>SECURED</em>':'MISSION<br><em>FAILED</em>';
  subtitle.textContent=success?'All hostiles eliminated. Extraction authorized.':'Vital systems offline.';
  button.querySelector('span').textContent='REDEPLOY';
  overlay.classList.remove('hidden');
  document.exitPointerLock?.();
}

function loop(now) {
  const dt=Math.min(.04,(now-last)/1000);last=now;
  if(dt>0) {
    smoothedFPS=smoothedFPS*.92+(1/dt)*.08;
    qualityFrames++;
    if(qualityFrames>=180) {
      let changed=false;
      if(smoothedFPS<50 && renderScale>.72) {renderScale=Math.max(.72,renderScale-.06);changed=true}
      else if(smoothedFPS>57 && renderScale<1) {renderScale=Math.min(1,renderScale+.03);changed=true}
      if(changed) resize();
      qualityFrames=0;
      smoothedFPS=60;
    }
  }
  if(firing && now-lastShot>110) {lastShot=now;shoot()}
  update(dt);renderWorld();drawMinimap();
  requestAnimationFrame(loop);
}

addEventListener('keydown',e=>{
  if(e.code==='KeyB') {
    if(shopOpen) closeShop();
    else openShop();
    e.preventDefault();
    return;
  }
  if(e.code==='Escape') {
    if(shopOpen) closeShop();
    else document.exitPointerLock?.();
    return;
  }
  if(shopOpen) return;
  keys[e.code]=true;
  if(e.code==='KeyR')reload();
});
addEventListener('keyup',e=>keys[e.code]=false);
addEventListener('blur',()=>{
  firing=false;
  for(const key of Object.keys(keys)) keys[key]=false;
});
let mouseFallback=true;
document.addEventListener('pointerlockchange',()=>{
  mouseFallback=document.pointerLockElement!==canvas;
  lastMouseX=null;
});
addEventListener('mousemove',e=>{
  if(!started||gameOver||won||shopOpen) return;
  if(document.pointerLockElement===canvas) {
    player.a+=e.movementX*.0022;
    mouseMove=e.movementX;
  } else if(mouseFallback) {
    const delta=lastMouseX===null?0:e.clientX-lastMouseX;
    if(lastMouseX!==null && Number.isFinite(delta) && Math.abs(delta)>0) {
      player.a+=delta*.0022;
      mouseMove=delta;
    }
    lastMouseX=e.clientX;
  }
});
canvas.addEventListener('mousedown',e=>{if(e.button===0){firing=true;shoot()}});
addEventListener('mouseup',e=>{if(e.button===0)firing=false});
document.getElementById('shop-open').addEventListener('click',openShop);
document.getElementById('shop-close').addEventListener('click',closeShop);
document.getElementById('shop').addEventListener('click',e=>{if(e.target.id==='shop')closeShop()});
document.querySelectorAll('.buy-button').forEach(button=>button.addEventListener('click',()=>purchase(button.dataset.item)));

document.getElementById('start').addEventListener('click',()=>{
  if(gameOver||won) location.reload();
  started=true;document.getElementById('overlay').classList.add('hidden');
  lastMouseX=null;
  try {
    const request=canvas.requestPointerLock?.();
    if(request?.catch) request.catch(()=>{});
  } catch (_) {}
});
updateHUD();
requestAnimationFrame(loop);
