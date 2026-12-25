let P={};try{P=JSON.parse(localStorage.madarHistory||'{}')}catch{}
const mark=id=>{if(P[id])return;P[id]=1;try{localStorage.madarHistory=JSON.stringify(P)}catch{}dispatchEvent(new Event('progress'))};
const cnt=p=>Object.keys(P).filter(k=>k.startsWith(p)).length;
const MIS=[['مستكشف الحضارات','زر مصر واليونان وروما','c:',3],['الرحّالة','افتح ٤ مواقع على الخريطة','m:',4],['عالم الآثار','افحص القطع الأربع','a:',4],['خبير القطع','أكمل تحدي التعرف','ident',1],['المؤرخ','رتّب الأحداث','order',1],['المحلل','أجب أسئلة الفهم','think',1]];
const badges=()=>MIS.filter(m=>cnt(m[2])>=m[3]).length;
const draw=()=>$('#mlist').innerHTML=`<progress max="6" value="${badges()}"></progress>`+MIS.map(m=>`<li><h2>${cnt(m[2])>=m[3]?'🏅 ':''}${m[0]}</h2>${m[1]} (${Math.min(cnt(m[2]),m[3])}/${m[3]})</li>`).join('');
addEventListener('progress',draw);draw();
const solved=new Set();
[['لماذا ساعد حجر رشيد على فهم الهيروغليفية؟','يقارن كتابة مجهولة بيونانية مفهومة','لأنه أقدم نص في العالم','لأن حجره نادر'],['على ماذا يدل بناء الهرم الأكبر؟','دولة مركزية تنظم العمال والموارد','غياب السلطة','الاعتماد على الأجانب'],['لماذا تحولت روما من جمهورية إلى إمبراطورية؟','الحروب الأهلية أضعفت الجمهورية','زلزال دمر المدينة','توقف التجارة']].forEach(([t,...o],i)=>{const d=document.createElement('div');d.innerHTML=`<p>${t}</p>`;[...o].sort(()=>Math.random()-.5).forEach(x=>{const b=document.createElement('button');b.textContent=x;b.onclick=()=>{if(x!==o[0])return b.disabled=true;b.className='on';if(solved.add(i).size===3)mark('think')};d.append(b)});$('#think').append(d)});
