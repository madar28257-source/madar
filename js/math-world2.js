import {DISTRICTS,MISSIONS,WEEK_RULES,SHOP,stats,unlocked,balance} from './math-core.js';
export function world2({THREE,scene,camera,mesh,pos,save,hud,toast,spots,solids,decos,renderer,prefs,prove,face,$}){
 const dlg=$('journal'),keep=()=>{try{localStorage.setItem('mathverse_prefs',JSON.stringify(prefs))}catch{}};
 // مبنى الأرشيف (مدخله جهة الساحة)
 const cx=16,cz=14;
 for(const [x,z,w,d] of [[5,0,.5,10],[0,-5,10,.5],[0,5,10,.5],[-5,-3.4,.5,3.2],[-5,3.4,.5,3.2]]){
  mesh(scene,'box',0x26307a,cx+x,2.5,cz+z,w,5,d,.2);const n=Math.max(w,d);
  for(let i=0;i<=n;i+=n/Math.ceil(n))solids.push({x:cx+x+(w>d?i-n/2:0),z:cz+z+(d>w?i-n/2:0),r:.5})}
 mesh(scene,'box',0x9b6bff,cx,5.1,cz,10.4,.2,10.4,.3);mesh(scene,'alg',0x66f0ff,cx+3,.6,cz,1,1.2,1,.5);
 spots.push({x:cx+3,z:cz,r:2.8,name:'متجر الأرشيف',run:()=>menu('shop')});
 const trophies=[0,1,2,3].map(i=>mesh(scene,'gem',0xffc857,cx-2.4+i*1.6,1.6,cz-4,.8,1.2,.8,.7));
 for(const y of[.2,4.2])for(const [x,z,w,d] of[[4.7,0,.06,9.4],[0,-4.7,9.4,.06],[0,4.7,9.4,.06]])mesh(scene,'box',0x66f0ff,cx+x,y,cz+z,w,.1,d,1);
 for(const z of[-1.8,1.8])mesh(scene,'box',0x66f0ff,cx-5.35,2.5,cz+z,.15,5,.15,1);
 [0,1,2,3].forEach(i=>mesh(scene,'alg',0x3a46a0,cx-2.4+i*1.6,.45,cz-4,.7,.9,.7,.3));
 // رفيق ضوئي (تخصيص المظهر)
 const orb=mesh(camera,'ball',0x66f0ff,.55,-.35,-1.3,.16,.16,.16,1);scene.add(camera);
 // مهمة جانبية: أرضية الأنوار
 let bits=511,last=-1;const presses=[],picked=[];
 const flip=i=>{const r=i/3|0,c=i%3;for(const [a,b] of [[r,c],[r-1,c],[r+1,c],[r,c-1],[r,c+1]])if(a>=0&&a<3&&b>=0&&b<3)bits^=1<<(a*3+b)};
 [0,4,8].forEach(flip);
 const on=new THREE.MeshBasicMaterial({color:0xffc857}),off=new THREE.MeshBasicMaterial({color:0x223070});
 const tiles=Array.from({length:9},(_,i)=>mesh(scene,'box',0x223070,-18+(i%3)*2.4,.05,8+(i/3|0)*2.4,2.2,.1,2.2));
 // التحدي الأسبوعي
 const week=Math.floor((Date.now()/864e5+3)/7),[rule,test]=WEEK_RULES[week%4],nums=[];let left=0;
 function label(n){const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');g.fillStyle='#5b4bd6';g.arc(32,32,30,0,7);g.fill();g.fillStyle='#fff';g.font='bold 34px Tahoma';g.textAlign='center';g.textBaseline='middle';g.fillText(n,32,34);
  const s=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c)}));s.scale.set(2.2,2.2,1);return s}
 const drop=o=>{scene.remove(o.s);o.s.material.map.dispose();o.s.material.dispose();nums.splice(nums.indexOf(o),1)};
 function stop(){[...nums].forEach(drop);left=0;hud()}
 function start(){stop();left=150;picked.length=0;for(let n=1;n<=14;n++){const a=n/14*Math.PI*2,s=label(n);s.position.set(Math.cos(a)*30,1.6,Math.sin(a)*30);scene.add(s);nums.push({n,s})}}
 function refresh(){
  const s=save.state;tiles.forEach((t,i)=>t.material=s.done['side-lights']||bits>>i&1?on:off);
  trophies.forEach((t,i)=>t.visible=i<stats(s).badges.length);
  orb.visible=s.owned.includes(prefs.orb);if(orb.visible)orb.material=new THREE.MeshBasicMaterial({color:SHOP[prefs.orb][2]});
 }
 const btn=(a,t,off)=>`<button data-a="${a}" ${off?'disabled':''}>${t}</button> `;
 function menu(page='main'){
  const s=save.state,st=stats(s);
  const html={
   main:()=>`<h3>MADAR MATHVERSE</h3><p>المستوى ${st.level}</p>${btn('play','ادخل المدينة')}${btn('quests','المهمات')}${btn('map','الخريطة')}${btn('week','تحدي الأسبوع')}${btn('settings','الإعدادات')}`,
   quests:()=>'<h3>سجل المهمات</h3><ul>'+MISSIONS.filter(m=>!m.hidden||unlocked(s,m)).map(m=>`<li>الفصل ${m.ch||1}، <b>${m.title}</b> (${DISTRICTS[m.d].name}): ${s.done[m.id]?'مكتملة':unlocked(s,m)?'متاحة':'مقفلة'}</li>`).join('')+
     `<li><b>أرضية الأنوار</b> (جانبية، غرب الساحة): ${s.done['side-lights']?'مكتملة':'امشِ على البلاطات حتى تضيء كلها'}</li><li><b>تحدي الأسبوع</b>: اجمع ${rule}، ${s.daily.includes('w'+week)?'مكتمل':'متاح'}</li></ul><p>الأوسمة: ${st.badges.join('، ')||'لا يوجد بعد'}. بلورات البيانات: ${s.shards.length}/6</p>`,
   map:()=>'<h3>خريطة مدار</h3><canvas id="big" width="260" height="260"></canvas><p>'+Object.entries(DISTRICTS).filter(([k])=>{const m=MISSIONS.find(m=>m.d===k);return !m||unlocked(s,m)}).map(([k,d])=>btn('go:'+k,d.name)).join('')+'</p>',
   settings:()=>`<h3>الإعدادات</h3><label>حساسية النظر <input type="range" dir="ltr" min=".4" max="2" step=".1" value="${prefs.sens}"></label><p>${btn('quality',prefs.high?'الجودة: عالية':'الجودة: موفّرة')}</p><p><a href="dashboard.html">الخروج إلى المنصة</a></p>`,
   shop:()=>`<h3>متجر المظهر</h3><p>رصيدك: ${balance(s)} بلورة</p>`+Object.entries(SHOP).map(([id,[name,cost]])=>`<p>${btn('buy:'+id,s.owned.includes(id)?`ارتدِ ${name}`:`${name} (${cost})`,!s.owned.includes(id)&&balance(s)<cost)}</p>`).join('')
  }[page]();
  document.exitPointerLock?.();$('body').innerHTML=html+(page==='main'?'':btn('main','رجوع'));if(!dlg.open)dlg.showModal();
  const g=$('big')?.getContext('2d');if(g){const dot=(x,z,c,r)=>{g.fillStyle=c;g.beginPath();g.arc(130+x*2.5,130+z*2.5,r,0,7);g.fill()};
   const name=(t,x,z)=>{g.fillStyle='#eef2ff';g.font='12px Tahoma';g.textAlign='center';g.fillText(t,130+x*2.5,116+z*2.5)};for(const d of Object.values(DISTRICTS)){dot(d.pos[0],d.pos[1],'#'+d.color.toString(16).padStart(6,'0'),9);name(d.name,d.pos[0],d.pos[1])}dot(cx,cz,'#9b6bff',5);name('الأرشيف',cx,cz);dot(-15.6,10.4,'#ffc857',5);name('الأنوار',-15.6,10.4);dot(pos.x,pos.z,'#fff',5)}
 }
 $('body').oninput=e=>{prefs.sens=+e.target.value;keep()};
 $('body').onclick=async e=>{
  const [a,v]=(e.target.dataset.a||'').split(':');if(!a)return;
  if(a==='play')dlg.close();
  else if(a==='week'){dlg.close();start()}
  else if(a==='go'){const [x,z]=DISTRICTS[v].pos,l=Math.hypot(x,z),f=l?(l-7)/l:0;pos.x=x*f;pos.z=l?z*f:5;face(l?Math.atan2(-x,-z):0);dlg.close()}
  else if(a==='quality'){prefs.high=!prefs.high;renderer.setPixelRatio(prefs.high?Math.min(devicePixelRatio,1.5):1);dispatchEvent(new Event('resize'));keep();menu('settings')}
  else if(a==='buy'){if(!save.state.owned.includes(v))await save.update({owned:[v]});prefs.orb=v;keep();hud();menu('shop')}
  else menu(a);
 };
 function update(dt){
  for(const d of decos)d.g.visible=prefs.high&&Math.hypot(pos.x-d.x,pos.z-d.z)<60;
  const i=tiles.findIndex(t=>Math.abs(pos.x-t.position.x)<1.1&&Math.abs(pos.z-t.position.z)<1.1);
  if(i!==last){last=i;if(i>=0&&!save.state.done['side-lights']){flip(i);presses.push(i);refresh();if(bits===511){prove('side-lights',{odd:[0,1,2,3,4,5,6,7,8].filter(k=>presses.filter(p=>p===k).length%2)});toast('أضاءت الأرضية كلها: +90 خبرة');save.update({done:{'side-lights':Date.now()}}).then(hud)}}}
  if(!left)return;
  left-=dt;$('goal').textContent=`اجمع ${rule}: ${Math.ceil(left)} ث`;
  for(const o of [...nums])if(Math.hypot(pos.x-o.s.position.x,pos.z-o.s.position.z)<1.8){if(!test(o.n)){left-=10;toast(`${o.n} لا ينطبق: −10 ث`)}else picked.push(o.n);drop(o)}
  if(!nums.some(o=>test(o.n))){toast('أنجزت تحدي الأسبوع: +100 خبرة');prove('w'+week,{picked:[...picked]});save.update({daily:['w'+week]}).then(hud);stop()}
  else if(left<=0){toast('انتهى الوقت. أعد المحاولة من القائمة');stop()}
 }
 return {menu,refresh,update};
}
