// المحتوى والقواعد والتقدم (بدون رسم). مهمة جديدة = عنصر جديد في MISSIONS
export const DISTRICTS = {
  geo:{name:'حي الهندسة',color:0x37a6ff,pos:[0,-42]}, alg:{name:'حي الجبر',color:0x9b6bff,pos:[40,-13]},
  fun:{name:'حي الدوال',color:0x22e0d0,pos:[25,34]}, pro:{name:'حي الاحتمالات',color:0xff6bd6,pos:[-25,34]},
  log:{name:'القبو السري',color:0xffc857,pos:[-40,-13]}, hub:{name:'ساحة مدار',color:0x5d7bff,pos:[0,0]}
};
const sys=[['x','قيمة x',0,10,1,0],['y','قيمة y',0,10,1,0]];
const line=[['m','الميل m',-2,2,.5,0],['b','المقطع b',0,8,1,0]];
const orbs=[['blue','كرات زرقاء',0,16,1,0],['gold','كرات ذهبية',0,16,1,0]];
export const MISSIONS=[
 {id:'c1-bridge',d:'geo',type:'bridge',title:'جسر العبور',xp:100,level:'سهل',needs:[],p:{gap:24,max:96},
  story:'انقطع الجسر المؤدي إلى أبراج المعرفة.',goal:'غطِّ فجوة 24 م تمامًا، بعرض 3 م على الأقل، ومساحة لا تتجاوز 96 م².',
  end:'عاد الجسر، وأضاءت بوابة حي الجبر.',controls:[['L','طول اللوح (م)',2,6,1,2],['n','عدد الألواح',1,12,1,3],['w','العرض (م)',1,6,1,1]]},
 {id:'c1-core',d:'alg',type:'system',title:'قلب المولد',xp:140,level:'متوسط',needs:['c1-bridge'],p:{s:10,t:8},
  story:'ميزانا المولد مختلّان.',goal:'وازن الميزانين معًا: x + y = 10 و 2x − y = 8',end:'دار المولد، ووصلت الطاقة لحي الدوال.',controls:sys},
 {id:'c1-laser',d:'fun',type:'laser',title:'شعاع الطاقة',xp:160,level:'متوسط',needs:['c1-core'],p:{pts:[[-6,0],[0,3],[6,6]]},
  story:'ثلاث بلورات تنتظر شعاعًا واحدًا.',goal:'اضبط y = mx + b ليمر بـ (-6,0) و(0,3) و(6,6).',end:'اتصلت الشبكة بمركز البيانات.',controls:line},
 {id:'c1-drum',d:'pro',type:'drum',title:'غرفة العينات',xp:180,level:'متوسط',needs:['c1-laser'],p:{blue:6,gold:6},
  story:'جهاز الاختيار فقد معايرته. فيه 16 كرة.',goal:'اجعل P(أزرق)=3/8 و P(أزرق أو ذهبي)=3/4.',end:'تمت المعايرة. تظهر في السجلات إشارة من «المدار المفقود»…',controls:orbs},
 {id:'c1-vault',d:'log',type:'vault',title:'القبو الصامت',xp:250,level:'صعب',needs:['c1-bridge','c1-core'],hidden:true,p:{},
  story:'أربعة أعمدة وقفل ترتيب.',goal:'الأحمر قبل الأزرق وليس بجواره. الذهبي قبل البنفسجي مباشرة. البنفسجي ليس الأخير.',end:'انفتح القبو: خريطة قديمة للمدينة.',
  controls:[['r','ترتيب الأحمر',1,4,1,1],['g','ترتيب الذهبي',1,4,1,1],['p','ترتيب البنفسجي',1,4,1,1],['b','ترتيب الأزرق',1,4,1,1]]},
 {id:'c2-tank',ch:2,d:'geo',type:'tank',title:'خزان المدينة',xp:200,level:'متوسط',needs:['c1-drum'],p:{},story:'إشارة المدار المفقود عطّلت خزان المياه.',goal:'حجم 120 م³ بالضبط، وقاعدة لا تتجاوز 30 م²، وارتفاع لا يتجاوز 6 م.',end:'امتلأ الخزان، وعملت محطة الأرصاد.',controls:[['w','العرض',1,10,1,2],['d','العمق',1,10,1,2],['h','الارتفاع',1,8,1,2]]},
 {id:'c2-data',ch:2,d:'pro',type:'stats',title:'محطة الأرصاد',xp:220,level:'صعب',needs:['c2-tank'],p:{data:[12,15,11,18,14]},story:'ضاعت قراءتان من سبع: 12، 15، 11، 18، 14.',goal:'استعدهما: المتوسط 15، والوسيط 15، والمدى 9.',end:'كشفت البيانات مسار الإشارة.',controls:[['x','القراءة السادسة',0,30,1,10],['y','القراءة السابعة',0,30,1,10]]},
 {id:'c2-drone',ch:2,d:'fun',type:'para',title:'مسار المسبار',xp:260,level:'صعب',needs:['c2-data'],p:{},story:'أطلق مسبارًا يتتبع الإشارة.',goal:'المسار y = k − a·x² يجب أن يمر بالنقطتين (-2,8) و(4,5).',end:'وصل المسبار: المدار المفقود تحت ساحة المدينة…',controls:[['a','a',0,1,.25,0],['k','k',0,12,1,6]]}
];
export const WEEK_RULES=[['الأعداد الأولية',n=>[2,3,5,7,11,13].includes(n)],['مضاعفات 3',n=>n%3===0],['المربعات الكاملة',n=>Number.isInteger(Math.sqrt(n))],['قواسم 12',n=>12%n===0]];
export const SHOP={cyan:['رفيق سماوي',30,0x66f0ff],gold:['رفيق ذهبي',60,0xffc857],pink:['رفيق وردي',90,0xff6bd6]};
export const balance=s=>s.shards.length*10+Object.keys(s.done).length*20-s.owned.reduce((t,i)=>t+(SHOP[i]?.[1]??0),0);
// كل فحص يرجع '' عند النجاح
export const CHECKS={
 bridge:(v,p)=>v.n*v.L!==p.gap?`طول الجسر ${v.n*v.L} م من ${p.gap}`:v.w<3?'الجسر أضيق من 3 م':p.gap*v.w>p.max?`المساحة ${p.gap*v.w} م² أكبر من المسموح`:'',
 system:(v,p)=>v.x+v.y!==p.s?'الميزان الأول غير متزن':2*v.x-v.y!==p.t?'الميزان الثاني غير متزن':'',
 laser:(v,p)=>{const h=p.pts.filter(([x,y])=>v.m*x+v.b===y).length;return h===p.pts.length?'':`أصاب الشعاع ${h} من 3 بلورات`},
 drum:(v,p)=>v.blue+v.gold>16?'المجموع أكبر من 16':v.blue!==p.blue?'احتمال الأزرق غير مطابق':v.gold!==p.gold?'احتمال «أزرق أو ذهبي» غير مطابق':'',
 tank:v=>v.w*v.d*v.h!==120?`الحجم ${v.w*v.d*v.h} من 120`:v.h>6?'الخزان أعلى من 6 م':v.w*v.d>30?'القاعدة أكبر من 30 م²':'',
 stats:(v,p)=>{const a=[...p.data,v.x,v.y].sort((m,n)=>m-n),mean=a.reduce((t,n)=>t+n,0)/7;return mean!==15?`المتوسط ${mean.toFixed(1)}`:a[3]!==15?`الوسيط ${a[3]}`:a[6]-a[0]!==9?`المدى ${a[6]-a[0]}`:''},
 para:v=>v.k-4*v.a===8&&v.k-16*v.a===5?'':'المسار لا يمر بالنقطتين',
 vault:v=>v.r===1&&v.g===2&&v.p===3&&v.b===4?'':'القفل لم يستجب. راجع الأدلة'
};
export function dailyMission(date){
 const n=Math.floor(date.getTime()/864e5),key='d'+n,base={id:'daily-'+key,daily:key,d:'hub',title:'تحدي اليوم',xp:40,level:'يومي',needs:[],story:'يتغير كل يوم.',end:'أنجزت تحدي اليوم.'};
 const x=3+n%5,y=1+n%4,m=[-1,-.5,.5,1][n%4],b=4+n%3,blue=2+n%6,gold=2+n%5;
 return [{...base,type:'system',controls:sys,p:{s:x+y,t:2*x-y},goal:`x + y = ${x+y} و 2x − y = ${2*x-y}`},
  {...base,type:'laser',controls:line,p:{pts:[-4,0,4].map(a=>[a,m*a+b])},goal:'مرّر الشعاع عبر البلورات: '+[-4,0,4].map(a=>`(${a},${m*a+b})`).join(' ')},
  {...base,type:'drum',controls:orbs,p:{blue,gold},goal:`P(أزرق)=${blue}/16 و P(أزرق أو ذهبي)=${blue+gold}/16`}][n%3];
}
export const empty=()=>({done:{},shards:[],daily:[],owned:[]});
const union=(a=[],b=[])=>[...new Set([...a,...b])];
export const merge=(a=empty(),b=empty())=>({done:{...a.done,...b.done},shards:union(a.shards,b.shards),daily:union(a.daily,b.daily),owned:union(a.owned,b.owned)});
export const unlocked=(s,m)=>m.needs.every(id=>s.done[id]);
// الخبرة تُشتق من المنجز ولا تُخزن كرقم
export function stats(s){
 const done=MISSIONS.filter(m=>s.done[m.id]),xp=done.reduce((t,m)=>t+m.xp,0)+s.shards.length*10+s.daily.reduce((t,d)=>t+(d[0]==='w'?100:40),0)+(s.done['side-lights']?90:0);
 return {xp,level:1+Math.floor(Math.sqrt(xp/60)),done:done.length,badges:[done.length&&'البنّاء الأول',s.shards.length>=6&&'المستكشف',s.done['c1-vault']&&'كاشف الأسرار',done.length===MISSIONS.length&&'حارس المدينة'].filter(Boolean)};
}
export async function createSave(uid,cloud,store=globalThis.localStorage){
 const key='madar_mathverse:'+uid;let state=empty(),online=false;
 try{state=merge(state,JSON.parse(store.getItem(key))??undefined)}catch{}
 const local=()=>{try{store.setItem(key,JSON.stringify(state))}catch{}};
 async function sync(){local();try{state=merge(state,await cloud(state));online=true;local()}catch(e){online=false;console.warn('mathverse save',e)}}
 await sync();
 return {get state(){return state},get online(){return online},update(patch={}){state=merge(state,patch);return sync()}};
}
