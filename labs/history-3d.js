import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
const q=s=>document.querySelector(s),V=Math.PI;
const btn=(at,text,fn)=>{const b=document.createElement('button');b.textContent=text;b.onclick=fn;at.append(b)};
const mat=(color,o={})=>new T.MeshStandardMaterial({color,roughness:.7,...o});
const tex=draw=>{const c=document.createElement('canvas');c.width=c.height=256;draw(c.getContext('2d'));const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t};
function stage(el,pos){const S=new T.Scene(),C=new T.PerspectiveCamera(45,1,.1,100);S.background=new T.Color('#0d1d40');C.position.set(...pos);C.lookAt(0,0,0);
const sun=new T.DirectionalLight('#ffe0a8',2);sun.position.set(4,8,6);S.add(sun,new T.HemisphereLight('#bcd0ff','#4a3418',1.6));
try{const R=new T.WebGLRenderer({antialias:true});R.setPixelRatio(Math.min(devicePixelRatio,2));el.append(R.domElement);new OrbitControls(C,R.domElement);
new ResizeObserver(()=>{const w=el.clientWidth,h=el.clientHeight;if(!w)return;R.setSize(w,h);C.aspect=w/h;C.updateProjectionMatrix()}).observe(el);
R.setAnimationLoop(()=>{if(el.clientWidth)R.render(S,C)});return{S,C,dom:R.domElement}}catch{el.textContent='تعذر تشغيل العرض ثلاثي الأبعاد';return{S,C}}}

// الخريطة
const m=stage(q('#mview'),[0,17,13]),land=new T.TextureLoader().load('labs/map.png'),side=mat('#3a2f18');land.colorSpace=T.SRGBColorSpace;
m.S.add(new T.Mesh(new T.BoxGeometry(20.8,.4,10.4),[side,side,mat('#ffffff',{map:land}),side,side,side]));
const PL=[['الجيزة',31.13,29.98,0,'أهرامات خوفو وخفرع ومنكاورع وأبو الهول.'],['طيبة (الأقصر)',32.64,25.7,0,'عاصمة الدولة الحديثة، وفيها معبد الكرنك.'],['رشيد',30.42,31.4,0,'عُثر فيها على حجر رشيد سنة 1799.'],['الإسكندرية',29.9,31.2,0,'أسسها الإسكندر الأكبر وصارت عاصمة البطالمة.'],['أثينا',23.73,37.97,1,'اشتهرت بالديمقراطية، وفيها الأكروبوليس.'],['أوليمبيا',21.63,37.64,1,'مقر الألعاب الأولمبية القديمة.'],['إسبرطة',22.43,37.07,1,'اشتهرت بنظامها العسكري.'],['روما',12.5,41.9,2,'عاصمة الجمهورية ثم الإمبراطورية.'],['قرطاج',10.32,36.85,2,'منافسة روما، ودمرتها روما سنة 146 ق.م.']];
let tag;
const pins=PL.map(([,lon,lat,civ],i)=>{const p=new T.Mesh(new T.ConeGeometry(.2,.7,12),mat(['#ffcc33','#7fd6ff','#ff5a4a'][civ]));p.rotation.x=V;p.position.set((lon-16)*.4,.55,(34-lat)*.4);p.userData.i=i;m.S.add(p);return p});
const pick=i=>{const n=PL[i][0];q('#pinfo').textContent=n+': '+PL[i][4];mark('m:'+i);m.S.remove(tag);tag=new T.Sprite(new T.SpriteMaterial({depthTest:false,map:tex(x=>{x.fillStyle='#081229';x.fillRect(0,96,256,64);x.fillStyle='#ffe6a0';x.font='bold 30px sans-serif';x.textAlign='center';x.fillText(n,128,138)})}));tag.scale.set(3,3,1);tag.position.copy(pins[i].position).y=1.4;m.S.add(tag)};
['مصر (نحو 3100–30 ق.م)','اليونان (نحو 800–146 ق.م)','روما (753 ق.م – 476 م)'].forEach((t,k)=>btn(q('#periods'),t,()=>period(k)));
function period(k){m.S.remove(tag);q('#places').innerHTML='';q('#pinfo').textContent='';pins.forEach((p,i)=>{p.visible=PL[i][3]===k;if(p.visible)btn(q('#places'),PL[i][0],()=>pick(i))})}
period(0);
m.dom?.addEventListener('click',e=>{const r=m.dom.getBoundingClientRect(),ray=new T.Raycaster();ray.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),m.C);const h=ray.intersectObjects(pins.filter(p=>p.visible))[0];if(h)pick(h.object.userData.i)});

// معمل الآثار
const a=stage(q('#aview'),[0,.5,7]);
let g,detail;
const add=(geo,c,x=0,y=0,z=0,o)=>{const e=new T.Mesh(geo,mat(c,o));e.position.set(x,y,z);g.add(e);return e};
const lathe=(pts,c)=>add(new T.LatheGeometry(pts.map(p=>new T.Vector2(...p)),48),c,0,0,0,{side:T.DoubleSide});
const ball=r=>new T.SphereGeometry(r,24,16);
const ARTS=[
['حجر رشيد','المصرية، العصر البطلمي','196 ق.م','تسجيل مرسوم كهنوتي لتكريم بطلميوس الخامس','حجر الجرانوديوريت','نص المرسوم بالهيروغليفية والديموطيقية واليونانية، ومنه فك شامبليون الهيروغليفية سنة 1822.',()=>{const s=new T.Shape([[-1.2,-1.6],[1.2,-1.6],[1.2,1.1],[.6,1.7],[-.2,1.4],[-1.2,.7]].map(p=>new T.Vector2(...p)));add(new T.ExtrudeGeometry(s,{depth:.4,bevelSize:.05,bevelThickness:.05}),'#4a4e57',0,0,-.2);
detail=[.3,-.45,-1.2].map((y,k)=>add(new T.PlaneGeometry(2.2,.65),'#ffffff',0,y,.27,{map:tex(x=>{x.fillStyle='#565b66';x.fillRect(0,0,256,256);x.strokeStyle='#d8dbe2';x.lineWidth=3;for(let i=10;i<250;i+=16)for(let j=30;j<250;j+=48){x.beginPath();if(k===0)x.arc(i,j,6,0,1+Math.random()*5);else if(k===1){x.moveTo(i-6,j);x.quadraticCurveTo(i,j-20+Math.random()*30,i+7,j+6)}else{x.moveTo(i,j-10);x.lineTo(i+Math.random()*6-3,j+10)}x.stroke()}})}))}],
['إناء كانوبي','المصرية القديمة','من الدولة القديمة حتى العصر البطلمي','حفظ أحشاء المتوفى عند التحنيط','حجر جيري أو ألباستر أو فخار','الغطاء ذو الرأس الآدمي يمثل «إمستي» حارس الكبد.',()=>{lathe([[0,-1.6],[.6,-1.6],[.95,-.4],[.9,.4],[.55,.75],[.65,.85],[0,.85]],'#e3d3ae');detail=[add(ball(.42),'#c99a5b',0,1.25)];add(new T.SphereGeometry(.47,24,12,0,7,0,1.2),'#2d4f8f',0,1.3);for(const x of[-1,1]){add(ball(.05),'#111111',x*.15,1.25,.4);add(new T.BoxGeometry(.18,.7,.3),'#2d4f8f',x*.42,1)}}],
['أمفورا باناثينية','اليونانية القديمة','منذ القرن السادس ق.م','جائزة مملوءة بزيت الزيتون للفائزين بألعاب أثينا','فخار','على أحد وجهيها صورة أثينا، وعلى الآخر الرياضة التي فاز بها صاحبها.',()=>{lathe([[0,-1.7],[.45,-1.7],[.35,-1.5],[1,-.3],[1.05,.35],[.8,.8],[.32,1.05],[.32,1.5],[.5,1.65]],'#c4673a');for(const s of[-1,1])add(new T.TorusGeometry(.38,.08,8,24,V),'#1b1410',s*.45,1.15).rotation.z=-s*V/2;detail=[lathe([[1.02,-.3],[1.08,.35],[.97,.6]],'#1b1410')]}],
['دينار أغسطس','الرومانية','27 ق.م – 14 م','عملة ووسيلة لنشر صورة الحاكم','فضة','الصورة والألقاب على العملة رسالة سياسية تصل لكل من يتداولها.',()=>{const f=mat('#ffffff',{map:tex(x=>{x.fillStyle='#b9bec6';x.fillRect(0,0,256,256);x.strokeStyle=x.fillStyle='#6d737d';x.lineWidth=6;x.beginPath();x.arc(128,128,112,0,7);x.stroke();x.beginPath();x.moveTo(95,205);x.lineTo(105,160);x.bezierCurveTo(60,110,90,55,140,55);x.bezierCurveTo(180,60,185,100,175,115);x.lineTo(192,138);x.lineTo(176,145);x.lineTo(172,175);x.lineTo(148,172);x.lineTo(155,205);x.fill()})});const c=new T.Mesh(new T.CylinderGeometry(1.4,1.4,.18,48),[mat('#aeb4bd'),f,f]);c.rotation.set(V/2,V/2,0);g.add(c);detail=[c]}]];
const build=i=>{a.S.remove(g);g=new T.Group();a.S.add(g);ARTS[i][6]()};
const info=i=>{const [n,civ,per,use,mt,d]=ARTS[i],at=q('#ainfo');build(i);mark('a:'+i);at.innerHTML=`<h2>${n}</h2>الحضارة: ${civ}<br>الفترة: ${per}<br>الاستخدام: ${use}<br>الخامة: ${mt}<br>`;btn(at,'أبرز التفصيلة',()=>{detail.forEach(e=>[e.material].flat().forEach(x=>x.emissive.set('#4a3800')));at.append(Object.assign(document.createElement('p'),{textContent:d}))})};
let left=[];
function ident(){const at=q('#ainfo');if(!left.length){mark('ident');at.textContent='أحسنت، تعرّفت على كل القطع.';return}const i=left[0];build(i);at.innerHTML='<p>ما هذه القطعة؟</p>';ARTS.forEach((x,j)=>btn(at,x[0],()=>{if(j!==i)return at.firstChild.textContent='حاول مرة أخرى ودقق في الشكل.';left.shift();ident()}))}
ARTS.forEach((x,i)=>btn(q('#arts'),x[0],()=>info(i)));
btn(q('#arts'),'تحدي التعرف',()=>{left=[0,1,2,3].sort(()=>Math.random()-.5);ident()});
build(0);
