// public/js/house.js
// صحنه‌ی خانه در بالای صفحه اصلی: نور و دوربین روی تصویرهای images/night.webp و day.webp (با WebGL)
// و نمایش محصولات هر دسته. محصولات و سبد خرید از site.js می‌آیند.
(function(){
const $=s=>document.querySelector(s);
const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
const IW=1536,IH=1024;
/* all coordinates are pixels of the house picture */
const rooms=[
{k:'game',cats:['gaming'],t:'گیمینگ',d:'فریم بالا و خنک‌کاری قوی برای بازی‌های سنگین',c:'#d58cff',
 poly:[[365.5,160.0],[769.2,179.7],[777.8,475.1],[365.5,465.2]],tag:[146,247,326,310],
 items:[['ASUS ROG Strix G16',['Core i9','RTX 4070','رم ۱۶'],92500000,'game'],['HP Victus 15',['Ryzen 7','RTX 4050','رم ۱۶'],48500000,'hero']]},
{k:'study',cats:['student'],t:'دانشجویی',d:'سبک، خوش‌باتری و به‌صرفه برای درس و پروژه',c:'#6ff0cf',
 poly:[[827.1,199.4],[1287.4,248.6],[1287.4,502.2],[910.8,492.3],[827.1,488.6]],tag:[1307,314,1476,372],
 items:[['Acer Swift Go 14',['Core i5','رم ۱۶','نمایشگر 2.5K'],29800000,'study'],['Dell Inspiron 3530',['Core i5','رم ۱۶','۵۱۲ گیگ'],31500000,'studio']]},
{k:'office',cats:['work','ultrabook'],t:'اداری',d:'آرام، محکم و مطمئن برای کار هر روز',c:'#7fb4ff',
 poly:[[283.1,516.9],[745.8,532.9],[745.8,807.4],[283.1,777.8]],tag:[117,577,284,642],
 items:[['Lenovo ThinkPad X1 Carbon',['Core Ultra 7','رم ۱۶','۱٫۱ کیلو'],68900000,'office'],['MacBook Air M3',['رم ۱۶','بی‌صدا','سبک'],57900000,'gear']]},
{k:'eng',cats:['engineering'],t:'مهندسی',d:'پردازنده و گرافیک پرتوان برای طراحی و مدل‌سازی',c:'#63d8ff',
 poly:[[925.5,568.6],[1302.2,539.1],[1307.1,871.4],[925.5,841.8]],tag:[1313,560,1467,625],
 items:[['MacBook Pro M3 Pro',['رم ۱۸','۵۱۲ گیگ','۱۴ اینچ'],84900000,'gear'],['MSI Creator Z16',['RTX 4060','رم ۳۲','لمسی'],78400000,'hero']]}];
/* screens: top-left, top-right, bottom-right, bottom-left; "panel" picks what is shown on it, "room" whose it is */
const screens=[
 {panel:null,room:0,q:[[493.5,297.4],[581.5,299.8],[581.4,343.4],[493.5,344.4]]},
 {panel:0,room:0,q:[[585.6,300.3],[655.0,299.6],[655.5,344.6],[585.6,343.9]]},
 {panel:1,room:1,q:[[935.4,353.0],[980.3,352.4],[987.3,386.5],[943.4,387.7]]},
 {panel:2,room:2,q:[[472.1,554.0],[584.1,552.2],[583.4,618.0],[471.4,622.6]]},
 {panel:null,room:3,q:[[1060.9,640.0],[1177.8,644.7],[1177.6,710.2],[1061.5,707.7]]}];
const WATER=[[46.9,733.2],[121.2,740.1],[113.2,782.7],[108.7,836.8],[105.8,870.1],[41.2,870.1],[41.8,782.7]];
const CASES=[[[629.3,383.0],[669.9,383.0],[669.6,436.2],[631.0,435.6]],[[673.3,387.6],[693.3,387.2],[693.9,420.6],[688.1,425.8],[681.3,435.0],[674.4,437.3]],[[1202.5,770.0],[1235.6,772.9],[1235.6,840.2],[1202.5,836.2]]];
const CHAIRS=[[[486.2,290.5],[494.8,297.8],[499.7,308.9],[510.8,316.3],[513.2,326.2],[510.2,336.0],[513.2,342.2],[519.4,353.2],[486.2,353.2]],[[1004.1,692.3],[1010.5,687.8],[1051.1,688.6],[1061.5,695.4],[1065.8,717.5],[1072.0,744.6],[1074.5,754.5],[1005.5,754.5]]];
const HOUSE=[[0.0,0.0],[153.8,0.0],[211.7,61.5],[172.3,150.2],[130.5,174.8],[369.2,112.0],[769.2,60.3],[817.2,46.8],[1059.7,155.1],[1059.7,51.7],[1156.9,51.7],[1164.3,155.1],[1203.7,157.5],[1442.5,253.5],[1447.4,1024.0],[0.0,1024.0]];
/* what the screens show: three 384x240 pictures side by side, redrawn every frame */
const SW=384,SH=240,atlas=document.createElement('canvas');atlas.width=SW*3;atlas.height=SH;
const smooth=x=>x<0?0:x>1?1:x*x*(3-2*x);
const paintScreens=(()=>{
const g=atlas.getContext('2d');
const F=(n,w=700)=>`${w} ${n}px Vazirmatn,Tahoma,sans-serif`;
const box=(x,y,w,h,r,c)=>{g.fillStyle=c;g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.fill()};
const text=(s,x,y,n,c,a='center',w)=>{g.font=F(n,w);g.fillStyle=c;g.textAlign=a;g.textBaseline='middle';g.direction='rtl';g.fillText(s,x,y)};
const fill=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)};
const fade=(a,b,y0,y1)=>{const l=g.createLinearGradient(0,y0,0,y1);l.addColorStop(0,a);l.addColorStop(1,b);return l};

/* gaming: a calm night drive */
function drive(t){
  fill(0,0,SW,130,fade('#0b0a2e','#7a2a86',0,130));
  for(let i=0;i<34;i++){const x=(i*97+t*(2+i%3))%SW,y=(i*53)%86;g.globalAlpha=.45+.35*Math.sin(t*.9+i);fill(x,y,2,2,'#fff')}g.globalAlpha=1;
  const sun=g.createLinearGradient(0,50,0,130);sun.addColorStop(0,'#ffd36b');sun.addColorStop(1,'#ff4f9a');g.fillStyle=sun;g.beginPath();g.arc(192,128,52,Math.PI,0);g.fill();
  for(let i=0;i<4;i++)fill(136,96+i*9,112,1.5+i*.7,'#6c2580');
  g.fillStyle='#1a0f45';g.beginPath();g.moveTo(0,130);[[46,92],[96,130],[292,130],[338,86],[384,130]].forEach(p=>g.lineTo(...p));g.fill();
  fill(0,130,SW,110,fade('#22104c','#07041a',130,240));
  const bend=Math.sin(t*.28)*70,half=y=>8+(y-130)*1.55,mid=y=>192+bend*Math.pow(1-(y-130)/110,2);
  const side=(k,a)=>{g.beginPath();for(let y=130;y<=240;y+=10){const x=mid(y)+half(y)*k;y>130?g.lineTo(x,y):g.moveTo(x,y)}if(a!==undefined){for(let y=240;y>=130;y-=10)g.lineTo(mid(y)+half(y)*a,y)}};
  g.fillStyle='#14142a';side(1,-1);g.fill();
  g.strokeStyle='#35e6ff';g.lineWidth=3;side(1);g.stroke();side(-1);g.stroke();
  /* road marks come toward the driver, faster as they get nearer */
  for(let i=0;i<7;i++){const d=(i/7+t*.32)%1,a=130+110*d*d,b=130+110*Math.min(1,(d+.06)*(d+.06));g.strokeStyle=`rgba(255,255,255,${Math.min(1,d*2)})`;g.lineWidth=1+d*5;g.beginPath();g.moveTo(mid(a),a);g.lineTo(mid(b),b);g.stroke()}
  const cx=192+Math.sin(t*.55)*46+bend*.08,cy=205+Math.sin(t*3)*.6,tilt=Math.cos(t*.55)*.05;
  g.save();g.translate(cx,cy);g.rotate(tilt);
  g.shadowColor='#ff9a2b';g.shadowBlur=18;box(-36,-9,72,26,9,'#ffc42e');g.shadowBlur=0;box(-23,-23,46,19,8,'#e79a10');box(-17,-19,34,11,4,'#14204a');
  box(-33,3,16,7,3,'#ff3b4f');box(17,3,16,7,3,'#ff3b4f');fill(-31,16,13,6,'#05030f');fill(18,16,13,6,'#05030f');g.restore();
  box(12,12,96,22,11,'#00000070');text(String(Math.round(214+Math.sin(t*.4)*18)),74,24,15,'#fff');text('km/h',38,24,11,'#8fe9ff');
  box(272,14,100,8,4,'#00000070');box(272,14,100*(.62+.25*Math.sin(t*.23)),8,4,'#3dffa8');
}

/* student: slides that change on their own */
const slides=[
 p=>{fill(0,0,SW,SH,fade('#1d3b8b','#4f2a9a',0,SH));
   g.save();g.translate(192,72+Math.sin(p*3)*3);g.fillStyle='#ffd36b';g.beginPath();g.moveTo(0,-30);g.lineTo(56,-8);g.lineTo(0,14);g.lineTo(-56,-8);g.fill();box(-28,4,56,22,6,'#ffd36b');g.strokeStyle='#ffd36b';g.lineWidth=3;g.beginPath();g.moveTo(44,-9);g.lineTo(44,26);g.stroke();g.restore();
   text('پروژه‌ی پایان‌ترم',192,140,34,'#fff','center',900);text('ارائه‌ی دانشجویی',192,178,18,'#c9d6ff');box(192-60*smooth(p/1.4),200,120*smooth(p/1.4),5,2,'#ffd36b')},
 p=>{fill(0,0,SW,SH,'#f4f6fc');fill(0,0,SW,48,'#2b57b8');text('نتایج آزمایش',366,25,22,'#fff','right',900);
   [62,95,78,130,152].forEach((h,i)=>{const v=h*smooth((p-.2-i*.14)/.9);box(46+i*64,212-v,38,v+1,5,i%2?'#2b57b8':'#f0a020')});fill(30,213,324,3,'#96a0b8')},
 p=>{fill(0,0,SW,SH,'#fff7ec');text('فصل سوم: شبکه‌ها',366,30,22,'#7a3b12','right',900);
   const n=[[70,95],[70,185],[190,70],[190,140],[190,210],[314,108],[314,176]],e=[[0,2],[0,3],[1,3],[1,4],[2,5],[3,5],[3,6],[4,6]];
   e.forEach(([a,b],i)=>{const k=smooth((p-i*.12)/.6),A=n[a],B=n[b];g.strokeStyle='#c99a6a';g.lineWidth=3;g.beginPath();g.moveTo(...A);g.lineTo(A[0]+(B[0]-A[0])*k,A[1]+(B[1]-A[1])*k);g.stroke();
     const d=(p*.55+i*.13)%1;if(p>1.4){g.fillStyle='#e0651a';g.beginPath();g.arc(A[0]+(B[0]-A[0])*d,A[1]+(B[1]-A[1])*d,4,0,7);g.fill()}});
   n.forEach(([x,y],i)=>{g.fillStyle=i>4?'#0f8a7a':'#2b57b8';g.beginPath();g.arc(x,y,15*smooth((p-i*.08)/.4),0,7);g.fill()})}];
function deck(t){
  const D=4.2,n=Math.floor(t/D),p=t%D,i=n%3;
  slides[i](p);
  /* the next slide glides over the current one */
  const k=smooth((p-(D-.8))/.8);
  if(k>0){g.save();g.translate(-SW*(1-k),0);g.beginPath();g.rect(0,0,SW,SH);g.clip();slides[(i+1)%3](0);g.restore()}
  for(let d=0;d<3;d++)box(172+d*16,228,d===i?12:6,6,3,d===i?'#ffc565':'#9aa3b8');
}

/* office: a dashboard whose figures and charts keep easing to new values */
function dashboard(t){
  fill(0,0,SW,SH,'#eef2f8');fill(336,0,48,SH,'#17264d');
  for(let i=0;i<5;i++)box(349,18+i*38,22,22,6,i===Math.floor(t/3)%5?'#35b6ff':'#3a4a78');
  text('داشبورد اداری',326,17,15,'#17264d','right',900);g.fillStyle='#22c55e';g.globalAlpha=.55+.45*Math.sin(t*2.2);g.beginPath();g.arc(16,16,5,0,7);g.fill();g.globalAlpha=1;
  [['فروش',128,'#2563eb',1],['سفارش',46,'#0d9488',2],['وظایف',87,'#d97706',3]].forEach(([n,v,c,s],i)=>{const x=10+i*108;box(x,32,100,54,8,'#fff');fill(x+92,40,3,38,c);
    text(n,x+84,47,11,'#66738f','right');text(Math.round(v*(1+.07*Math.sin(t*.5+s*2))).toLocaleString('fa-IR'),x+84,69,21,'#17264d','right',900)});
  box(10,94,206,136,8,'#fff');
  const pts=[];for(let i=0;i<=9;i++)pts.push([22+i*20.4,196-i*5-22*Math.sin(t*.55+i*.7)-10*Math.sin(t*.31+i*1.9)]);
  const curve=()=>{g.moveTo(...pts[0]);for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],m=(a[0]+b[0])/2;g.bezierCurveTo(m,a[1],m,b[1],b[0],b[1])}};
  g.beginPath();curve();g.lineTo(pts[9][0],220);g.lineTo(pts[0][0],220);g.fillStyle=fade('#2563eb55','#2563eb05',100,220);g.fill();
  g.beginPath();curve();g.strokeStyle='#2563eb';g.lineWidth=3;g.stroke();
  const d=pts[Math.floor(t*.6)%10];g.fillStyle='#fff';g.beginPath();g.arc(d[0],d[1],5,0,7);g.fill();g.stroke();
  box(224,94,104,136,8,'#fff');
  let a=-Math.PI/2+t*.12;[[.46,'#2563eb'],[.31,'#0d9488'],[.23,'#f59e0b']].forEach(([v,c])=>{g.strokeStyle=c;g.lineWidth=13;g.beginPath();g.arc(276,140,29,a,a+v*6.283-.07);g.stroke();a+=v*6.283});
  text(Math.round(72+6*Math.sin(t*.4)).toLocaleString('fa-IR')+'٪',276,141,15,'#17264d','center',900);
  for(let i=0;i<3;i++){box(236,186+i*13,80,6,3,'#e3e8f2');box(236,186+i*13,80*(.5+.35*Math.sin(t*.45+i*2.1)),6,3,['#2563eb','#0d9488','#f59e0b'][i])}
}
return t=>{[drive,deck,dashboard].forEach((draw,i)=>{g.save();g.translate(i*SW,0);g.beginPath();g.rect(0,0,SW,SH);g.clip();g.shadowBlur=0;draw(t);g.restore()})};
})();

const stage=$('#houseStage'),cv=$('#houseView'),tip=$('#houseTip'),panel=$('#housePanel'),back=null;
let sel=null,hov=null;
const roomIcons={game:'gamepad',study:'cap',office:'briefcase',eng:'compass'};
const ic=(name,cls='ui-ic ui-ic-sm')=>`<svg class="${cls}" aria-hidden="true"><use href="#ic-${name}"/></svg>`;
window.houseRooms=rooms.map(r=>({k:r.k,t:r.t,cats:r.cats.slice(),icon:roomIcons[r.k]||'laptop'}));
window.syncCategoryFilters?.();
$('#houseNav').innerHTML=rooms.map((r,i)=>`<button type="button" data-i="${i}" aria-pressed="false">${ic(roomIcons[r.k]||'laptop')}<span>${r.t}</span></button>`).join('')+`<button type="button" data-quiz aria-pressed="false">${ic('help')}<span>نمی‌دانم کدام</span></button>`;

const KEYS=['gaming','student','office','engineering'];
const shop=$('#shop'),veil=$('#houseVeil');
let covered=false,timers=[],pushed=false,shown=null;
const later=(f,ms)=>timers.push(setTimeout(f,calm?0:ms));

/* the room's own corner of the house picture, used as the banner of its page; its screens keep moving */
const art=new Image(),artDay=new Image();art.src='images/night.webp';artDay.src='images/day.webp';
const isDay=()=>{const t=document.documentElement.dataset.theme;return t?t==='light':matchMedia('(prefers-color-scheme: light)').matches};
let bannerRaf=0;
function banner(r){
  cancelAnimationFrame(bannerRaf);
  const c=shop.querySelector('canvas');if(!c)return;
  const xs=r.poly.map(a=>a[0]),ys=r.poly.map(a=>a[1]),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  c.width=w*3;c.height=h*3;
  const g=c.getContext('2d'),mine=screens.filter(s=>s.panel!==null&&rooms[s.room]===r);
  function draw(now){
    if(!c.isConnected||!shop.classList.contains('open'))return;
    const pic=isDay()?artDay:art;
    if(pic.complete&&pic.naturalWidth){
      const u=pic.naturalWidth/1344,f=1248/1536,[ax,bx,ay,by]=pic===artDay?[1.0769,-.102,1.0722,-13.626]:[1.0768,-.06,1.0692,.09];
      const sx=(x*f*ax+bx)*u,sy=(y*f*ay+by)*u,sw=w*f*ax*u,sh=h*f*ay*u;
      g.setTransform(1,0,0,1,0,0);g.drawImage(pic,sx,sy,sw,sh,0,0,w*3,h*3);
      paintScreens(calm?2:now/1000);
            for(const s of mine){
        const [p0,p1,,p3]=s.q;
        g.save();g.beginPath();s.q.forEach(([a,b],i)=>i?g.lineTo((a-x)*3,(b-y)*3):g.moveTo((a-x)*3,(b-y)*3));g.clip();
        g.setTransform((p1[0]-p0[0])*3/SW,(p1[1]-p0[1])*3/SW,(p3[0]-p0[0])*3/SH,(p3[1]-p0[1])*3/SH,(p0[0]-x)*3,(p0[1]-y)*3);
        g.drawImage(atlas,s.panel*SW,0,SW,SH,-2,-2,SW+4,SH+4);g.restore();
      }
      if(r.k==='eng'){g.save();g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='color';g.fillStyle='#0a5cff';g.beginPath();CASES[2].forEach(([a,b],i)=>i?g.lineTo((a-x)*3,(b-y)*3):g.moveTo((a-x)*3,(b-y)*3));g.fill();g.restore()}
      for(const c of CHAIRS){g.save();g.setTransform(1,0,0,1,0,0);g.beginPath();c.forEach(([a,b],i)=>i?g.lineTo((a-x)*3,(b-y)*3):g.moveTo((a-x)*3,(b-y)*3));g.clip();g.drawImage(pic,sx,sy,sw,sh,0,0,w*3,h*3);g.restore()}
      if(calm)return;
    }
    bannerRaf=requestAnimationFrame(draw);
  }
  bannerRaf=requestAnimationFrame(draw);
}
function fill(i){
  const bar=`<div class="shop-bar"><button type="button" class="shop-back" data-back>${ic('arrow-right')}<span>برگشت به خانه</span></button><nav>${rooms.map((r,n)=>`<button type="button" data-i="${n}" aria-pressed="${n===i}">${ic(roomIcons[r.k]||'laptop')}<span>${r.t}</span></button>`).join('')}</nav><button type="button" class="shop-cart" data-cart>${cartLabel()}</button></div>`;
  if(i==='quiz'){
    shop.style.setProperty('--c','#f5b951');
    const opts=[['gamepad','بازی می‌کنم'],['cap','درس می‌خوانم'],['briefcase','کار اداری'],['compass','طراحی و مهندسی']];
    shop.innerHTML=bar+`<div class="shop-body"><div class="shop-head"><div><h2 tabindex="-1">کدام اتاق؟</h2><p>بیشتر وقتت با لپ‌تاپ چه می‌کنی؟</p></div></div><div class="quiz">${opts.map(([icon,t],n)=>`<button type="button" data-i="${n}">${ic(icon,'ui-ic')}<span>${t}</span></button>`).join('')}</div></div>`;
    return;
  }
  const r=rooms[i];shop.style.setProperty('--c',r.c);
  shop.innerHTML=bar+`<div class="shop-body"><div class="shop-head"><div><h2 tabindex="-1">لپ‌تاپ‌های ${r.t}</h2><p>${r.d}</p></div><canvas aria-hidden="true"></canvas></div>${cards(r)}</div>`;
  banner(r);
}
function mark(i){document.querySelectorAll('#houseNav button').forEach(b=>b.setAttribute('aria-pressed',i!==null&&(b.dataset.i===String(i)||(i==='quiz'&&'quiz'in b.dataset))))}
function reveal(i){
  fill(i);shop.scrollTop=0;shop.inert=false;shop.classList.add('open');document.documentElement.style.overflow='hidden';
  later(()=>{covered=true;shop.querySelector('h2').focus({preventScroll:true})},650);
}
/* camera first, then the picture fades, then the page rises */
function show(i){
  if(i===shown)return;
  timers.forEach(clearTimeout);timers=[];
  const fromPage=shop.classList.contains('open');shown=i;mark(i);hov=null;
  if(i===null){
    covered=false;shop.classList.remove('open');shop.inert=true;document.documentElement.style.overflow='';
    sel=null;veil.classList.remove('on');wake();return;
  }
  sel=i;  if(fromPage||i==='quiz'){veil.classList.toggle('on',i!=='quiz');reveal(i);wake();return}
  $('#house').scrollIntoView({behavior:calm?'auto':'smooth',block:'start'});
  wake();
  later(()=>veil.classList.add('on'),1150);
  later(()=>reveal(i),1650);
}
/* every category has its own address, so the browser's back button returns to the house */
const fromHash=()=>{const h=location.hash.slice(1),n=KEYS.indexOf(h);return n>=0?n:null};
function open(i){
  if(i==='quiz'){
    window.location.href='/advice';
    return;
  }
  if(i===null){
    if(pushed){pushed=false;history.back();return}
    try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}
    return show(null);
  }
  const h='#'+KEYS[i];
  try{if(shown===null){history.pushState(null,'',h);pushed=true}else history.replaceState(null,'',h)}catch(e){}
  show(i);
}
addEventListener('popstate',()=>{if(location.hash.startsWith('#product-'))return;if(location.hash==='#advice'){window.location.href='/advice';return}const i=fromHash();if(i===null)pushed=false;show(i)});
function onClick(e){
  const b=e.target.closest('[data-i]');if(b)return open(+b.dataset.i);
  if(e.target.closest('[data-quiz]'))return open('quiz');
  if(e.target.closest('[data-back]'))return open(null);
  extra(e);
}
const cartLabel=()=>`${ic('bag')}<span>سبد خرید: ${fa(Object.values(cart).reduce((a,b)=>a+b,0))}</span>`;
function cards(r){
  const list=products.filter(p=>r.cats.includes(p.category));
  return list.length?`<div class="grid">${list.map(productCard).join('')}</div>`:'<p class="none">فعلاً محصولی در این دسته ثبت نشده. برای مشاوره تماس بگیرید.</p>';
}
function extra(e){
  if(e.target.closest('[data-cart]'))toggleCart(true);
}
window.houseRefresh=()=>{if(shop.classList.contains('open'))fill(shown)};
$('#house').addEventListener('click',onClick);
shop.addEventListener('click',onClick);
addEventListener('keydown',e=>{
  if(e.key==='Escape'&&shown!==null&&!$('#productPage').classList.contains('open')&&!$('#modal').classList.contains('open')&&!$('#cartDrawer').classList.contains('open'))open(null);
});
/* the cart drawer can change quantities while a category page is open */
new MutationObserver(()=>{const c=shop.querySelector('[data-cart]');if(c)c.textContent=cartLabel()}).observe($('#cartCount'),{childList:true,characterData:true,subtree:true});

let wake=()=>{};
(function(){
const gl2=cv.getContext('webgl2',{antialias:false}),gl=gl2||cv.getContext('webgl',{antialias:false});
const still=()=>{cv.remove();const m=new Image();m.src=isDay()?'images/day.webp':'images/night.webp';m.alt='خانه‌ی لپ‌تاپ‌ها';stage.prepend(m)};
if(!gl)return still();

/* square-to-quad homography, inverted, so the shader can map a pixel into a screen */
function inverseQuad([p0,p1,p2,p3]){
  const dx1=p1[0]-p2[0],dx2=p3[0]-p2[0],sx=p0[0]-p1[0]+p2[0]-p3[0],dy1=p1[1]-p2[1],dy2=p3[1]-p2[1],sy=p0[1]-p1[1]+p2[1]-p3[1];
  const den=dx1*dy2-dx2*dy1,g=(sx*dy2-dx2*sy)/den,h=(dx1*sy-sx*dy1)/den;
  const a=p1[0]-p0[0]+g*p1[0],b=p3[0]-p0[0]+h*p3[0],c=p0[0],d=p1[1]-p0[1]+g*p1[1],e=p3[1]-p0[1]+h*p3[1],f=p0[1];
  return new Float32Array([e-f*h,f*g-d,d*h-e*g, c*h-b,a-c*g,b*g-a*h, b*f-c*e,c*d-a*f,a*e-b*d]);
}
/* masks: ma holds three rooms, mb the fourth room and the depth, mc the chairs (red) and everything that hides the sky (green) */
function paint(draw){const c=document.createElement('canvas');c.width=768;c.height=512;const x=c.getContext('2d');x.fillStyle='#000';x.fillRect(0,0,768,512);x.scale(.5,.5);x.globalCompositeOperation='lighter';draw(x);return c}
const path=(x,p,col,blur)=>{x.save();x.fillStyle=col;x.shadowColor=col;x.shadowBlur=blur;x.beginPath();p.forEach(([a,b],i)=>i?x.lineTo(a,b):x.moveTo(a,b));x.fill();x.restore()};
const m1=paint(x=>['#f00','#0f0','#00f'].forEach((c,i)=>path(x,rooms[i].poly,c,10)));
const m2=paint(x=>{path(x,rooms[3].poly,'#f00',10);path(x,HOUSE,'#003800',60);path(x,WATER,'#00f',3);path(x,[[0,885],[1536,885],[1536,1024],[0,1024]],'#002800',60)});
const m3=paint(x=>{CHAIRS.forEach(c=>path(x,c,'#f00',0));path(x,HOUSE,'#0f0',2);CASES.forEach(c=>path(x,c,'#00f',2))});

const vs='attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const fs=`precision highp float;
uniform sampler2D img,imgD,ma,mb,mc,sc,sg,mn;uniform vec2 res,cen,par,sun,moon;uniform float scl,time,intro,dpr,day,power,buzz;
uniform vec4 L,T0,T1,T2,T3;uniform mat3 H0,H1,H2,H3,H4;
const vec2 SIZE=vec2(1536.,1024.);
float rnd(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec2 atN(vec2 p){return (p*(1248./1536.)*vec2(1.0768,1.0692)+vec2(-.06,.09))/vec2(1344.,756.);}
vec2 atD(vec2 p){return (p*(1248./1536.)*vec2(1.0769,1.0722)+vec2(-.102,-13.626))/vec2(1344.,756.);}
vec3 photo(vec2 p){return mix(texture2D(img,atN(p)).rgb,texture2D(imgD,atD(p)).rgb,day);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(rnd(i),rnd(i+vec2(1.,0.)),f.x),mix(rnd(i+vec2(0.,1.)),rnd(i+vec2(1.,1.)),f.x),f.y);}
bool inq(mat3 H,vec2 px,out vec2 u){vec3 q=H*vec3(px,1.);u=q.xy/q.z;return u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.;}
float box(vec2 p,vec4 r){vec2 c=(r.xy+r.zw)*.5,h=(r.zw-r.xy)*.5-18.;return 1.-smoothstep(14.,22.,length(max(abs(p-c)-h,0.)));}
vec3 hue(float h){return clamp(abs(fract(h+vec3(0.,.67,.33))*6.-3.)-1.,0.,1.);}
/* the facade sign: its own letters are recoloured and given a moving glow */
vec3 neon(vec3 c,vec3 base,vec2 px,float t){
  vec4 r=vec4(604.,20.,304.,164.)*(1536./1248.);
  vec2 q=(px-r.xy)/r.zw;
  if(q.x<0.||q.x>1.||q.y<0.||q.y>1.)return c;
  vec3 s=texture2D(sg,q).rgb;
  vec3 warm=mix(vec3(1.,.66,.22),vec3(1.,.42,.6),.5+.5*sin(t*.55));
  vec3 rim=mix(vec3(.12,.85,1.),vec3(.85,.3,1.),.5+.5*sin(q.x*5.-t*1.4));
  float emblem=1.-smoothstep(.33,.345,q.x);
  vec3 col=mix(warm,rim,emblem);
  float sweep=pow(max(0.,1.-abs(fract((q.x+q.y*.35)*.55+t*.2)-.5)*9.),2.);
  float run=pow(fract(atan((q.y-.5)*1.3,q.x-.17)/6.2832-t*.3),5.);
  float on=power*(1.-buzz*.75),night=1.-day;
  vec3 tube=mix(col,vec3(1.),.3+sweep*.6+run*emblem*.5);
  c=mix(c,mix(vec3(.2,.2,.25),tube,on),s.r*night*.96);
  c+=col*(s.g*.55+s.b*.4)*on*night*(1.-s.r)*(.92+.14*sin(t*2.3));
  c+=(vec3(.55)*sweep+col*.12)*s.r*day+col*s.g*.1*day*(1.-s.r);
  return c;
}
void main(){
  vec2 f=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y)/dpr;
  vec2 px=cen+(f-res*.5/dpr)/scl;
  float dep=texture2D(mb,px/SIZE).g;
  px+=par*(dep-.2)*22.;
  vec2 uv=px/SIZE;
  vec3 base=photo(px);
  vec3 col=base;
  vec4 m=vec4(texture2D(ma,uv).rgb,texture2D(mb,uv).r);
  vec3 solid=texture2D(mc,uv).rgb;
  /* waterfall: the water in the photograph slides down in two overlapping turns, with glints falling through it */
  float wet=texture2D(mb,uv).b;
  if(wet>0.){
    float a1=fract(time*1.15),a2=fract(time*1.15+.5),w=abs(a1*2.-1.),top=733.2;
    vec2 sway=vec2(sin(px.y*.11-time*9.)*.7,0.);
    vec3 c1=photo(vec2(px.x,max(top,px.y-a1*30.))+sway),c2=photo(vec2(px.x,max(top,px.y-a2*30.))+sway);
    vec3 flow=mix(c1,c2,w);
    float streak=smoothstep(.62,.95,noise(vec2(px.x*.55,px.y*.055-time*7.)));
    float drop=smoothstep(.8,.97,noise(vec2(px.x*.8,px.y*.2-time*19.)));
    flow+=mix(vec3(.55,.68,.9),vec3(1.),day)*(streak*.3+drop*.35)*(.35+flow.b);
    col=mix(col,flow,wet);
  }
  vec2 u;
  if(solid.r<.5){
    if(inq(H0,px,u)){float s=fract(time*.11);col*=1.+.55*(1.-smoothstep(0.,.22,abs(u.x+u.y*.3-s*1.6+.15)));col+=vec3(.25,.12,.4)*(1.-u.y)*(.5+.5*sin(time*.8+u.x*4.))*.25;}
    if(inq(H1,px,u))col=texture2D(sc,vec2(u.x/3.,u.y)).rgb;
    if(inq(H2,px,u))col=texture2D(sc,vec2((u.x+1.)/3.,u.y)).rgb;
    if(inq(H3,px,u))col=texture2D(sc,vec2((u.x+2.)/3.,u.y)).rgb;
    if(inq(H4,px,u)){float s=fract(time*.16);col+=vec3(.15,.55,.9)*(1.-smoothstep(0.,.09,abs(u.y-s)))*.4;}
  }
  if(solid.b>0.){
    float peak=max(col.r,max(col.g,col.b));
    vec3 rgb=hue(fract(time*.14+px.y*.011+px.x*.006));
    bool engCase=px.x>1000.&&px.y>600.;
    if(engCase)rgb=mix(vec3(0.,.16,1.),vec3(.05,.5,1.),.5+.5*sin(time*1.6+px.y*.05));
    vec3 lamp=mix(rgb,vec3(1.),smoothstep(.75,1.,min(col.r,col.g))*.55)*peak*1.12;
    col=mix(col,lamp,solid.b*smoothstep(.16,.55,peak));
  }
  for(int i=0;i<6;i++){
    vec3 fn=i==0?vec3(637.3,397.8,7.1):i==1?vec3(651.6,401.2,3.8):i==2?vec3(683.1,399.7,6.7):i==3?vec3(683.1,425.2,6.2):i==4?vec3(1221.7,788.8,9.0):vec3(1221.7,817.0,9.0);
    vec2 d=(px-fn.xy)*vec2(1.12,1.);float r=length(d);
    float an=atan(d.y,d.x)/6.2832;
    vec3 tint=hue(fract(an+time*.45+float(i)*.17));
    if(i>3)tint=mix(vec3(0.,.16,1.),vec3(.1,.55,1.),.5+.5*sin(an*6.283+time*3.));
    float ring=1.-smoothstep(.8,2.8,abs(r-fn.z));
    float blade=(1.-smoothstep(fn.z*.55,fn.z*.85,r))*smoothstep(1.,3.,r)*step(.55,fract(an*5.-time*2.2));
    col+=tint*(ring*(.3+.55*step(.5,fract(an*2.-time*1.4)))+blade*.3);
  }
  /* the light the cases spill around them */
  col+=hue(fract(time*.14+.1))*exp(-length((px-vec2(663.0,443.1))*vec2(.6,1.6))/22.)*.16*(1.-day*.6);
  col+=vec3(0.,.3,1.)*exp(-length((px-vec2(1219.6,841.4))*vec2(.8,1.6))/18.)*.24*(1.-day*.6);
  float any_=clamp(m.r+m.g+m.b+m.a,0.,1.);
  float lv=any_>0.?mix(1.,dot(m,L)/max(dot(m,vec4(1.)),.001),any_):1.;
  float lum=dot(col,vec3(.3,.6,.1));
  vec3 off=mix(vec3(lum)*vec3(.11,.15,.28)+col*.05,col*vec3(.44,.48,.58),day);
  vec3 lit=mix(off,col,clamp(lv,0.,1.));
  float up=max(lv-1.,0.);
  lit=lit*(1.+up*mix(.55,.22,day))+col*col*up*mix(.7,.12,day);
  vec4 g=vec4(box(px,T0),box(px,T1),box(px,T2),box(px,T3));
  float tg=max(max(g.x,g.y),max(g.z,g.w));
  if(tg>0.){float l=clamp(dot(g,L)/max(dot(g,vec4(1.)),.001),0.,1.5);lit=mix(lit,base*max(.25+.75*min(l,1.),.85*step(.999,intro))*(1.+max(l-1.,0.)*mix(.8,.3,day)),tg);}
  lit=neon(lit,base,px,time);
  /* the edges of the picture melt into the blurred backdrop behind the canvas */
  vec2 fr=(px-vec2(0.,18.))/vec2(1536.,850.);
  vec2 e=smoothstep(vec2(0.),vec2(.022,.03),fr)*smoothstep(vec2(0.),vec2(.022,.03),1.-fr);
  float frameA=e.x*e.y;
  /* warm light while the sky changes hands */
  lit+=vec3(.22,.09,.01)*sin(day*3.14159)*(1.-smoothstep(0.,520.,px.y));
  float h=(1000.-px.y)/980.+(rnd(floor(px/7.))-.5)*.05;
  float edge=intro*1.2-.08;
  float shown=1.-smoothstep(edge-.02,edge+.02,h);
  float wire=(1.-smoothstep(0.,.05,abs(h-edge)))*step(intro,.999);
  float grid=step(.93,fract((px.x+px.y*1.8)/44.))+step(.93,fract((px.x-px.y*1.8)/44.));
  vec3 o=lit+vec3(.25,.7,1.)*wire*(.25+lum*2.+grid*.8);
  float a=frameA*clamp(shown+wire,0.,1.);
  vec3 pm=o*a;
  /* sun and moon: drawn in the sky, hidden where the house and trees stand */
  float sky=1.-solid.g*step(0.,px.x)*step(px.x,1536.)*step(0.,px.y)*step(px.y,1024.);
  float ds=length(px-sun);
  float sa_=day>.001?smoothstep(0.,.12,day):0.;
  float core=1.-smoothstep(24.,38.,ds);
  float rays=pow(.5+.5*sin(atan(px.y-sun.y,px.x-sun.x)*12.+time*.25),3.);
  float halo=exp(-ds/55.)*.75+exp(-ds/150.)*.22*(.65+.35*rays);
  float sunA=clamp(core+halo,0.,1.)*sa_*sky*shown;
  pm=mix(pm,mix(vec3(1.,.82,.42),vec3(1.,.98,.9),core),sunA);a=max(a,sunA*a+sunA*(1.-a));
  float dm=length(px-moon);
  float mo=smoothstep(0.,.12,1.-day)*sky*shown;
  vec2 mq=(px-moon)/(72.*1536./1248.)+.5;
  float disc=(1.-smoothstep(40.,43.,dm))*mo;
  float mh=(exp(-max(dm-40.,0.)/38.)*.34)*mo*(1.-disc);
  pm=mix(pm,vec3(.72,.8,1.),mh);a=a+mh*(1.-a);
  if(disc>0.){pm=mix(pm,texture2D(mn,mq).rgb,disc);a=a+disc*(1.-a);}
  /* drifting lights, only at night */
  for(int i=0;i<3;i++){float fi=float(i);vec2 q=f/(38.+fi*23.)+vec2(sin(time*.11+fi)*.8,time*(.12+fi*.05));vec2 id=floor(q),s=fract(q)-.5;
    float n=rnd(id+fi*7.);if(n>.93){vec2 j=vec2(rnd(id+3.1),rnd(id+8.7))-.5;float k=(1.-smoothstep(0.,.07,length(s-j*.6)))*.3*(.5+.5*sin(time*2.+n*40.))*(1.-day);pm+=vec3(1.,.8,.5)*k;a=a+k*(1.-a);}}
  gl_FragColor=vec4(min(pm,vec3(a)),a);
}`;
const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw gl.getShaderInfoLog(o);return o};
let P;
try{P=gl.createProgram();gl.attachShader(P,sh(gl.VERTEX_SHADER,vs));gl.attachShader(P,sh(gl.FRAGMENT_SHADER,fs));gl.linkProgram(P);if(!gl.getProgramParameter(P,gl.LINK_STATUS))throw gl.getProgramInfoLog(P)}catch(e){console.error(e);return still()}
gl.useProgram(P);
gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
const ap=gl.getAttribLocation(P,'p');gl.enableVertexAttribArray(ap);gl.vertexAttribPointer(ap,2,gl.FLOAT,false,0,0);
const U=n=>gl.getUniformLocation(P,n),u={};['res','cen','par','scl','time','intro','dpr','L','power','buzz','day','sun','moon'].forEach(n=>u[n]=U(n));
function tex(unit,name,src){gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  [[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR]].forEach(([k,v])=>gl.texParameteri(gl.TEXTURE_2D,k,v));
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,src);gl.uniform1i(U(name),unit)}
screens.forEach((s,i)=>gl.uniformMatrix3fv(U('H'+i),false,inverseQuad(s.q)));
/* a sharper source picture: smaller sizes are prepared for when it is shown reduced */
function mipmap(unit){if(!gl2)return;gl.activeTexture(gl.TEXTURE0+unit);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)}
rooms.forEach((r,i)=>gl.uniform4fv(U('T'+i),r.tag));

let nextBuzz=8;
/* 0 = night, 1 = day; follows the theme and carries the sun and moon across */
let dayK=isDay()?1:0;
let W=0,Hh=0,dpr=1,t0=null,last=0,visible=true,raf=0;
const cam={x:768,y:444,s:0},par=[0,0],mouse=[0,0],L=[0,0,0,0],sw=rooms.map(()=>({off:0,since:0}));
let nextOff=9;
function size(){W=stage.clientWidth;Hh=stage.clientHeight;dpr=Math.min(devicePixelRatio||1,1.75);cv.width=W*dpr;cv.height=Hh*dpr;gl.viewport(0,0,cv.width,cv.height);wake()}
/* a lamp catching: a few stutters, then steady */
const flick=d=>d<0?0:d<.07?.8:d<.15?.1:d<.22?.95:d<.34?.25:Math.min(1,.6+(d-.34)*1.6);
const ease=x=>x<0?0:x>1?1:x*x*(3-2*x);
const fit=()=>Math.min(W/1420,Hh/880);
function target(t,it){
  const b=fit();
  if(sel!==null&&sel!=='quiz'){
    const q=rooms[sel].tag,p=[...rooms[sel].poly,[q[0],q[1]],[q[2],q[3]]],xs=p.map(a=>a[0]),ys=p.map(a=>a[1]),free=W;
    const s=Math.min(free/(Math.max(...xs)-Math.min(...xs)+50),Hh/(Math.max(...ys)-Math.min(...ys)+50),b*3);
    const drift=calm?0:1;
    return {x:(Math.max(...xs)+Math.min(...xs))/2+Math.sin(t*.23)*7*drift,y:(Math.max(...ys)+Math.min(...ys))/2+Math.cos(t*.19)*5*drift,s:s*(1+.025*Math.sin(t*.17)*drift)};
  }
  if(calm)return {x:768,y:444,s:b};
  const k=ease(it/6);
  return {x:768+Math.sin(t*.11)*18*k,y:444+(1-k)*-40+Math.sin(t*.083)*9*k,s:b*(.68+.32*k)*(1+.028*(1-Math.cos(t*.14))*k)};
}
function frame(now){
  raf=0;
  const t=now/1000;if(t0===null)t0=calm?t-99:t;
  const it=t-t0,dt=Math.min(.05,last?t-last:.016);last=t;
  const tg=target(t,it),k=calm?1:1-Math.exp(-dt*(it<6&&sel===null?9:2.6));
  if(!cam.s)Object.assign(cam,tg);else for(const n of ['x','y','s'])cam[n]+=(tg[n]-cam[n])*k;
  if(!calm&&sel===null&&hov===null&&it>nextOff){const i=Math.floor(Math.random()*4);sw[i]={off:t,since:t+2.2};nextOff=it+6+Math.random()*5}
  rooms.forEach((r,i)=>{
    let v=flick(it-(2.3+i*.55));
    const s=sw[i];if(s.off&&t<s.since)v=t-s.off<.08?.5:0;else if(s.off&&t-s.since<1)v=flick(t-s.since);
    if(!calm)v*=1+.025*Math.sin(t*1.7+i*2)+.012*Math.sin(t*7.3+i);
    if(sel===i)v=1.22;else if(typeof sel==='number')v=.22;else if(hov===i)v=1.55;else if(hov!==null)v*=.6;
    if(calm)L[i]=v;else L[i]+=(v-L[i])*(1-Math.exp(-dt*(it<6?30:9)));
  });
  par[0]+=((calm?0:mouse[0]+Math.sin(t*.21)*.12)-par[0])*.04;par[1]+=((calm?0:mouse[1])-par[1])*.04;
  const goal=isDay()?1:0;
  if(calm)dayK=goal;else if(dayK!==goal)dayK=goal>dayK?Math.min(1,dayK+dt/2.8):Math.max(0,dayK-dt/2.8);
  /* the moon sets to the right while the sun rises in from the left, and the other way round */
  const d=ease(dayK),half=W/2/cam.s+190;
  /* while the sky changes, the camera steps back and looks up so the whole crossing is in view */
  const sky=sel===null?Math.sin(Math.PI*d):0;
  gl.uniform1f(u.day,d);
  gl.uniform2f(u.sun,(cam.x-half)*(1-d)+1398*d,92-86*Math.sin(Math.PI*d)+90*(1-d)*(1-d)*(1-d));
  gl.uniform2f(u.moon,1399+(cam.x+half-1399)*d,96+80*d*d-40*Math.sin(Math.PI*d));
  gl.uniform2f(u.res,cv.width,cv.height);gl.uniform2f(u.cen,cam.x,cam.y-85*sky);gl.uniform2f(u.par,par[0],par[1]);
  gl.uniform1f(u.scl,cam.s*(1-.09*sky));gl.uniform1f(u.time,calm?0:t);gl.uniform1f(u.intro,calm?1:ease(it/2.4));gl.uniform1f(u.dpr,dpr);gl.uniform4fv(u.L,L);
  /* the sign catches after the rooms, then stutters now and then like real neon */
  if(!calm&&it>nextBuzz+.45)nextBuzz=it+5+Math.random()*6;
  const b=it-nextBuzz;
  gl.uniform1f(u.power,calm?1:flick(it-4.3)*(typeof sel==='number'?.6:1));
  gl.uniform1f(u.buzz,!calm&&b>0&&b<.45&&(b<.07||(b>.16&&b<.2)||(b>.3&&b<.36))?1:0);
  if(!calm){paintScreens(t);gl.activeTexture(gl.TEXTURE5);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,atlas)}
  gl.drawArrays(gl.TRIANGLES,0,3);
  const h=hov!==null&&sel===null?hov:null;
  tip.classList.toggle('show',h!==null);
  if(h!==null){
    const r=rooms[h],x=((r.tag[0]+r.tag[2])/2-cam.x)*cam.s+W/2,below=(r.tag[3]+8-cam.y)*cam.s+Hh/2,w=tip.offsetWidth,th=tip.offsetHeight;
    const y=below+th>Hh-8?(r.tag[1]-8-cam.y)*cam.s+Hh/2-th:below;
    tip.style.transform=`translate(${Math.max(8,Math.min(W-w-8,x-w/2))}px,${y}px)`;
  }
  if(!calm&&visible&&!covered)raf=requestAnimationFrame(frame);
}
wake=()=>{if(!raf&&ready)raf=requestAnimationFrame(frame)};
const inside=(x,y,p)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])c=!c}return c};
function at(e){const r=cv.getBoundingClientRect(),x=cam.x+(e.clientX-r.left-W/2)/cam.s,y=cam.y+(e.clientY-r.top-Hh/2)/cam.s;
  const i=rooms.findIndex(q=>(x>=q.tag[0]&&x<=q.tag[2]&&y>=q.tag[1]&&y<=q.tag[3])||inside(x,y,q.poly));return i<0?null:i}
function point(i){hov=i;cv.style.cursor=i!==null&&i!==sel?'pointer':'default';if(i!==null){const r=rooms[i];tip.style.setProperty('--c',r.c);tip.innerHTML=`<b>${r.t}</b><span>${r.d}</span>`}wake()}
cv.addEventListener('pointermove',e=>{if(e.pointerType!=='mouse')return;const r=cv.getBoundingClientRect();mouse[0]=(e.clientX-r.left)/W-.5;mouse[1]=(e.clientY-r.top)/Hh-.5;const i=sel===null?at(e):null;if(i!==hov)point(i)});
cv.addEventListener('pointerleave',()=>{mouse[0]=mouse[1]=0;point(null)});
cv.addEventListener('click',e=>{const i=at(e);if(i!==null){open(i)}});
document.querySelectorAll('#houseNav [data-i]').forEach(b=>{b.addEventListener('focus',()=>{if(sel===null&&b.matches(':focus-visible'))point(+b.dataset.i)});b.addEventListener('blur',()=>point(null))});
let ready=false;
const files=['night','day','sign','moon'],pics=files.map(()=>new Image());
let loaded=0;
function start(){
  try{const [n,dy,sg,mn]=pics;tex(0,'img',n);tex(1,'imgD',dy);tex(2,'ma',m1);tex(3,'mb',m2);tex(4,'mc',m3);tex(6,'sg',sg);tex(7,'mn',mn);mipmap(0);mipmap(1);paintScreens(2);tex(5,'sc',atlas)}catch(e){console.error(e);return still()}
  ready=true;new ResizeObserver(size).observe(stage);size();
  new IntersectionObserver(([en])=>{visible=en.isIntersecting;last=0;if(visible)wake()}).observe(stage)};
pics.forEach((p,i)=>{p.onload=()=>{if(++loaded===pics.length)start()};p.onerror=still;p.src='images/'+files[i]+'.webp'});
new MutationObserver(()=>{wake()}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
window.scene={hover:point};
})();
if(fromHash()!==null)show(fromHash());
})();
