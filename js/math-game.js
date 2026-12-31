import * as THREE from 'three';
import {auth,db} from '../firebase.js';
import {doc,collection,getDocs,setDoc,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js';
import {DISTRICTS,MISSIONS,CHECKS,dailyMission,merge,unlocked,stats,createSave} from './math-core.js';
import {world2} from './math-world2.js';
const $=id=>document.getElementById(id);
await auth.authStateReady();
const user=auth.currentUser;
if(!user){location.href='index.html';throw new Error('signed out')}
const ref=doc(db,'mathverseSaves',user.uid),pkey='madar_mathverse_proofs:'+user.uid;
let proofs={},pending=false;try{proofs=JSON.parse(localStorage.getItem(pkey))??{}}catch{}
const keep=()=>{try{localStorage.setItem(pkey,JSON.stringify(proofs))}catch{}};
const prove=(id,proof)=>{proofs[id]=structuredClone(proof);keep()};
// كل إنجاز مستند مستقل، وقواعد Firestore لا تقبله إلا إذا كانت الإجابة صحيحة
async function cloud(s){
 const have=new Set((await getDocs(collection(db,'mathverseSaves',user.uid,'done'))).docs.map(d=>d.id));let failed=false;
 for(const [id,proof] of Object.entries(proofs)){
  if(have.has(id))continue;
  try{await setDoc(doc(db,'mathverseSaves',user.uid,'done',id),{...proof,at:serverTimestamp()});have.add(id)}catch(e){
   const day=Math.floor(Date.now()/864e5),old=/^d\d+$/.test(id)?+id.slice(1)<day-1:/^w\d+$/.test(id)&&+id.slice(1)<Math.floor((day+3)/7)-1;
   if(old&&e.code==='permission-denied'){delete proofs[id];keep();continue}
   failed=true;console.warn('proof',id,e.message)}
 }
 const extra=await runTransaction(db,async t=>{const m=merge((await t.get(ref)).data(),s),x={shards:m.shards,owned:m.owned};t.set(ref,x);return x});
 const done={},daily=[];for(const id of have)if(/^[dw]\d+$/.test(id))daily.push(id);else done[id]=s.done[id]??1;
 pending=failed;return {...extra,done,daily};
}
const late=()=>new Promise((_,no)=>setTimeout(no,20000,new Error('timeout')));
let queue=Promise.resolve();
const save=await createSave(user.uid,s=>queue=queue.catch(()=>{}).then(()=>Promise.race([cloud(s),late()])));
auth.onAuthStateChanged(u=>{if(u?.uid!==user.uid)location.reload()});

const renderer=new THREE.WebGLRenderer({canvas:$('c'),antialias:innerWidth>800});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
const scene=new THREE.Scene();scene.background=new THREE.Color(0x070a24);scene.fog=new THREE.Fog(0x070a24,35,130);
const camera=new THREE.PerspectiveCamera(70,1,.1,250);camera.rotation.order='YXZ';
const sun=new THREE.DirectionalLight(0xc9b6ff,1.6);sun.position.set(20,40,10);
scene.add(new THREE.HemisphereLight(0x9db8ff,0x1b1040,1.8),sun,new THREE.GridHelper(150,50,0x3355ff,0x1c2566));
const G={box:new THREE.BoxGeometry(1,1,1),ball:new THREE.SphereGeometry(.5,16,12),gem:new THREE.OctahedronGeometry(.5),ring:new THREE.TorusGeometry(1.6,.07,8,40),
 geo:new THREE.ConeGeometry(.7,1,4),alg:new THREE.CylinderGeometry(.6,.6,1,6),fun:new THREE.TorusGeometry(.5,.12,8,24),pro:new THREE.SphereGeometry(.6,16,8,0,7,0,1.6),log:new THREE.ConeGeometry(.5,1.6,3)};
const mats={};
const mat=(c,g=0)=>mats[c+'_'+g]??=new THREE.MeshStandardMaterial({color:c,emissive:c,emissiveIntensity:g,metalness:.35,roughness:.45});
function mesh(parent,geo,c,x,y,z,w=1,h=w,d=w,g=0){const m=new THREE.Mesh(G[geo],mat(c,g));m.position.set(x,y,z);m.scale.set(w,h,d);parent.add(m);return m}
mesh(scene,'box',0x0b1138,0,-.55,0,150,1,150);
const stars=new THREE.BufferGeometry().setFromPoints(Array.from({length:500},()=>new THREE.Vector3().setFromSphericalCoords(110,Math.random()*1.4,Math.random()*7)));
scene.add(new THREE.Points(stars,new THREE.PointsMaterial({color:0xaec2ff,size:.5,fog:false})));

const solids=[],spots=[],gates=[],rings=[],decos=[];
let prefs={sens:1,high:true};try{prefs={...prefs,...JSON.parse(localStorage.getItem('mathverse_prefs'))}}catch{}
for(const [key,d] of Object.entries(DISTRICTS)){
 const [x,z]=d.pos,mission=MISSIONS.find(m=>m.d===key);
 mesh(scene,'alg',0x1a2260,x,.5,z,1.6,1,1.6);solids.push({x,z,r:1.2});
 const ring=mesh(scene,'ring',d.color,x,2.6,z,1,1,1,1);rings.push(ring);
 spots.push({x,z,name:d.name,get:()=>{const all=MISSIONS.filter(m=>m.d===key);return all.find(m=>!save.state.done[m.id])??all.at(-1)??dailyMission(new Date())}});
 if(!mission)continue;
 const a=Math.atan2(z,x);
 const deco=new THREE.Group();scene.add(deco);decos.push({g:deco,x,z});
 for(let i=0;i<9;i++){
  const t=a+(i-4)*.17,r=Math.hypot(x,z)+14+(i%2)*4,bx=Math.cos(t)*r,bz=Math.sin(t)*r,h=key==='fun'?11+6*Math.sin(i):7+(i*7%5)*2;
  mesh(scene,'box',0x182056,bx,h/2,bz,3.4,h,3.4).rotation.y=-t;
  for(let y=2;y<h;y+=2.4)mesh(deco,'box',d.color,bx,y,bz,3.5,.12,3.5,.9).rotation.y=-t;
  mesh(scene,key,d.color,bx,h+1.2,bz,2.6,2.6,2.6,.45);
  solids.push({x:bx,z:bz,r:2.4});
 }
 const gate=new THREE.Mesh(new THREE.CylinderGeometry(6,6,4,32,1,true),new THREE.MeshBasicMaterial({color:d.color,transparent:true,opacity:.16,side:THREE.DoubleSide,depthWrite:false}));
 gate.position.set(x,2,z);scene.add(gate);gates.push({gate,mission,x,z});
}
const shards=[[8,-16],[-12,-24],[24,8],[-30,8],[0,30],[52,14]].map(([x,z],i)=>({id:'s'+i,m:mesh(scene,'gem',0x66f0ff,x,1.2,z,1,1.5,1,1)}));

const pos={x:3,z:14},keys={},joy={x:0,y:0};let yaw=0,pitch=0,active=null,near=null,run=false;
function hud(){
 const s=stats(save.state),next=MISSIONS.find(m=>!m.hidden&&!save.state.done[m.id]);
 $('stats').textContent=`المستوى ${s.level}، خبرة ${s.xp}، مهمات ${s.done}/${MISSIONS.length}`;
 $('sync').textContent=save.online&&!pending?'محفوظ في حسابك':'محفوظ على هذا الجهاز فقط';
 $('goal').textContent=next?`الفصل ${next.ch||1}: ${next.title} في ${DISTRICTS[next.d].name}`:'اكتمل الفصلان الأول والثاني';
 x2.refresh();
 for(const g of gates)g.gate.visible=!unlocked(save.state,g.mission);
 for(const k of shards)k.m.visible=!save.state.shards.includes(k.id);
}
const stage=new THREE.Group();scene.add(stage);
const col={blue:0x37a6ff,purple:0x9b6bff,gold:0xffc857,red:0xff4d7a,grey:0x44507a};
const VIEWS={
 bridge(v,p,ok){for(const s of[-8.2,8.2])mesh(stage,'box',col.grey,s,1,0,2,2,5);
  for(let i=0;i<v.n;i++){const l=v.L*.6;mesh(stage,'box',(i+1)*v.L>p.gap?col.red:ok?col.gold:col.blue,-7.2+l*(i+.5),2.1,0,l-.1,.25,v.w*.8,.35)}},
 system(v,p){[[v.x+v.y,p.s],[2*v.x-v.y,p.t]].forEach(([a,b],i)=>{const cx=i?4.5:-4.5;mesh(stage,'alg',col.grey,cx,1.5,0,.8,3,.8);
  const beam=new THREE.Group();beam.position.set(cx,3.2,0);beam.rotation.z=THREE.MathUtils.clamp((a-b)*.05,-.4,.4);stage.add(beam);
  mesh(beam,'box',a===b?col.gold:col.purple,0,0,0,6,.2,.6,.4);
  [[a,-2.4,col.blue],[b,2.4,col.grey]].forEach(([n,x,c])=>{for(let k=0;k<Math.max(0,n);k++)mesh(beam,'box',c,x+(k%3-1)*.45,.35+Math.floor(k/3)*.45,0,.4,.4,.4,.25)})})},
 laser(v,p){mesh(stage,'box',col.grey,0,.5,0,13,.08,.08);mesh(stage,'box',col.grey,0,4.2,0,.08,9,.08);
  mesh(stage,'box',col.purple,0,v.b*.8+.5,0,14*.8*Math.hypot(1,v.m),.14,.14,1).rotation.z=Math.atan(v.m);
  for(const [x,y] of p.pts)mesh(stage,'gem',v.m*x+v.b===y?col.gold:col.grey,x*.8,y*.8+.5,0,.9,.9,.9,.6)},
 drum(v,p,ok){const n={b:0,g:0,o:0};
  for(let i=0;i<16;i++)mesh(stage,'ball',i<v.blue?col.blue:i<v.blue+v.gold?col.gold:col.grey,-6+(i%4),1+Math.floor(i/4),0,.85,.85,.85,.4);
  if(!ok)return;for(let i=0;i<160;i++){const r=Math.random()*16;n[r<v.blue?'b':r<v.blue+v.gold?'g':'o']++}
  [n.b,n.g,n.o].forEach((c,i)=>mesh(stage,'box',[col.blue,col.gold,col.grey][i],2+i*1.8,c/30+.05,0,1.2,c/15+.1,1.2,.4))},
 vault(v,p,ok){[['r',col.red],['g',col.gold],['p',col.purple],['b',col.blue]].forEach(([k,c],i)=>mesh(stage,'alg',c,-4.5+i*3,v[k]*.6,0,1.1,v[k]*1.2,1.1,.35));
  for(const s of[-1,1])mesh(stage,'box',col.gold,s*(ok?5.5:1.6),3,-3,3,6,.4,.15)},
 tank(v,p,ok){mesh(stage,'box',ok?col.gold:col.blue,0,v.h*.4,0,v.w*.8,v.h*.8,v.d*.5,.3);mesh(stage,'box',col.red,0,4.85,0,9,.08,.08,1)},
 stats(v,p){[...p.data,v.x,v.y].forEach((n,i)=>mesh(stage,'box',i<5?col.blue:col.gold,-6+i*2,n*.11+.05,0,1.2,n*.22+.1,1,.3))},
 para(v){for(let x=-6;x<=6;x+=.5)mesh(stage,'ball',col.purple,x*.9,Math.max(0,v.k-v.a*x*x)*.55,0,.35,.35,.35,1);
  for(const [x,y] of[[-2,8],[4,5]])mesh(stage,'ring',v.k-v.a*x*x===y?col.gold:col.grey,x*.9,y*.55,0,.45,.45,.45,.8)}
};
const values=()=>Object.fromEntries(active.controls.map(([k])=>[k,+$('in_'+k).value]));
function draw(ok){stage.clear();VIEWS[active.type](values(),active.p,ok)}
function open(m,spot){
 if(!unlocked(save.state,m))return toast('مقفلة. أكمل: '+MISSIONS.filter(x=>m.needs.includes(x.id)&&!save.state.done[x.id]).map(x=>x.title).join('، '));
 active=m;document.exitPointerLock?.();Object.keys(keys).forEach(k=>keys[k]=false);
 $('title').textContent=m.title;$('story').textContent=m.story;$('task').textContent=m.goal.replace(/\([-\d.]+,[-\d.]+\)/g,'\u2066$&\u2069');$('msg').textContent='';
 $('controls').innerHTML=m.controls.map(([k,label,min,max,step,v])=>`<label>${label}: <output id="o_${k}">${v}</output><input id="in_${k}" type="range" dir="ltr" min="${min}" max="${max}" step="${step}" value="${v}"></label>`).join('');
 for(const [k] of m.controls)$('in_'+k).oninput=e=>{$('o_'+k).textContent=e.target.value;$('msg').textContent='';draw(false)};
 const len=Math.hypot(spot.x,spot.z),fx=len?spot.x/len:0,fz=len?spot.z/len:-1,d=innerWidth<innerHeight?24:12;
 stage.position.set(spot.x+fx*4,0,spot.z+fz*4);stage.rotation.y=Math.atan2(-fx,-fz);
 camera.position.set(stage.position.x-fx*d,8,stage.position.z-fz*d);camera.lookAt(stage.position.x,0,stage.position.z);
 $('panel').hidden=false;rings.forEach(r=>r.visible=false);$('joy').hidden=$('run').hidden=true;draw(false);
}
function close(){active=null;$('panel').hidden=true;stage.clear();rings.forEach(r=>r.visible=true);$('joy').hidden=$('run').hidden=false}
let timer;function toast(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,3500)}
$('check').onclick=async()=>{
 const m=active,error=CHECKS[m.type](values(),m.p);
 $('msg').textContent=error||m.end;draw(!error);
 if(error)return;
 prove(m.daily||m.id,values());
 await save.update(m.daily?{daily:[m.daily]}:{done:{[m.id]:Date.now()}});hud();
};
$('close').onclick=close;
const use=()=>{if(!active&&near)near.run?near.run():open(near.get(),near)};
$('use').onclick=use;
$('book').onclick=()=>x2.menu();
$('run').onclick=()=>{run=!run;$('run').setAttribute('aria-pressed',run)};
addEventListener('keydown',e=>{if(e.code==='Escape'){if(!active&&!$('journal').open){e.preventDefault();x2.menu()}return close()}if(active||$('journal').open)return;keys[e.code]=true;if(e.code==='KeyE')use();if(e.code==='KeyJ')$('book').click()});
addEventListener('keyup',e=>keys[e.code]=false);addEventListener('blur',()=>Object.keys(keys).forEach(k=>keys[k]=false));
addEventListener('online',async()=>{await save.update();hud()});
const look=(dx,dy,k)=>{k*=prefs.sens;yaw-=dx*k;pitch=THREE.MathUtils.clamp(pitch-dy*k,-1.2,1.2)};
addEventListener('mousemove',e=>{if(document.pointerLockElement)look(e.movementX,e.movementY,.0025)});
let touch=null;const c=$('c');
c.onpointerdown=e=>{if(e.pointerType==='mouse'){if(!active)c.requestPointerLock?.()}else touch??={id:e.pointerId,x:e.clientX,y:e.clientY}};
addEventListener('pointermove',e=>{if(e.pointerId!==touch?.id)return;if(!active)look(e.clientX-touch.x,e.clientY-touch.y,.006);touch.x=e.clientX;touch.y=e.clientY});
for(const n of['pointerup','pointercancel'])addEventListener(n,e=>{if(e.pointerId===touch?.id)touch=null});
const pad=$('joy');let finger=null;
const stick=e=>{const r=pad.getBoundingClientRect();let x=(e.clientX-r.x)/r.width*2-1,y=(e.clientY-r.y)/r.height*2-1;const l=Math.max(1,Math.hypot(x,y));joy.x=x/l;joy.y=y/l;pad.firstElementChild.style.transform=`translate(${joy.x*34}px,${joy.y*34}px)`};
pad.onpointerdown=e=>{finger=e.pointerId;pad.setPointerCapture(finger);stick(e)};
pad.onpointermove=e=>{if(e.pointerId===finger)stick(e)};
pad.onpointerup=pad.onpointercancel=()=>{finger=null;joy.x=joy.y=0;pad.firstElementChild.style.transform=''};

const map=$('map').getContext('2d');
function minimap(){
 map.clearRect(0,0,110,110);
 const dot=(x,z,c,r)=>{map.fillStyle=c;map.beginPath();map.arc(55+x,55+z,r,0,7);map.fill()};
 for(const d of Object.values(DISTRICTS))dot(d.pos[0],d.pos[1],'#'+d.color.toString(16).padStart(6,'0'),5);
 dot(pos.x*1,pos.z*1,'#fff',3);dot(pos.x-Math.sin(yaw)*6,pos.z-Math.cos(yaw)*6,'#fff',1.5);
}
function resize(){renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()}
const x2=world2({THREE,scene,camera,mesh,pos,save,hud,toast,spots,solids,decos,renderer,prefs,prove,$,face:a=>{yaw=a;pitch=0}});
if(!prefs.high)renderer.setPixelRatio(1);
addEventListener('resize',resize);resize();hud();$('loading').hidden=true;x2.menu();
const clock=new THREE.Clock();
renderer.setAnimationLoop(()=>{
 const dt=Math.min(clock.getDelta(),.05);
 for(const r of rings)r.rotation.y+=dt;for(const s of shards)s.m.rotation.y+=dt*2;
 if(!active&&!$('journal').open){
  let f=!!keys.KeyW-!!keys.KeyS-joy.y,s=!!keys.KeyD-!!keys.KeyA+joy.x;const l=Math.max(1,Math.hypot(f,s)),v=(keys.ShiftLeft||run?14:8)*dt/l;
  pos.x+=(-Math.sin(yaw)*f+Math.cos(yaw)*s)*v;pos.z+=(-Math.cos(yaw)*f-Math.sin(yaw)*s)*v;
  for(const o of solids){const dx=pos.x-o.x,dz=pos.z-o.z,q=Math.hypot(dx,dz)||1;if(q<o.r+.5){pos.x=o.x+dx/q*(o.r+.5);pos.z=o.z+dz/q*(o.r+.5)}}
  for(const g of gates){const dx=pos.x-g.x,dz=pos.z-g.z,q=Math.hypot(dx,dz)||1;if(g.gate.visible&&q<6.4){pos.x=g.x+dx/q*6.4;pos.z=g.z+dz/q*6.4}}
  pos.x=THREE.MathUtils.clamp(pos.x,-70,70);pos.z=THREE.MathUtils.clamp(pos.z,-70,70);
  camera.position.set(pos.x,1.8,pos.z);camera.rotation.set(pitch,yaw,0);
  for(const k of shards)if(k.m.visible&&Math.hypot(pos.x-k.m.position.x,pos.z-k.m.position.z)<1.6){k.m.visible=false;toast('جمعت بلورة بيانات: +10 خبرة');save.update({shards:[k.id]}).then(hud)}
  x2.update(dt);
  near=spots.find(p=>Math.hypot(pos.x-p.x,pos.z-p.z)<(p.r??7.5))??null;
 }
 $('use').hidden=!near||!!active;if(near)$('use').textContent=`تفاعل (E): ${near.name}`;
 minimap();renderer.render(scene,camera);
});
