'use strict';
(function(){
 const E=ReversalEngine,J=StyleEngine,$=id=>document.getElementById(id),BASE='https://api.bitget.com/api/v2/mix/market/candles';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const name=m=>m==='trend'?'TREND':'REVERSAL',dir=d=>d===1?'LONG':d===-1?'SHORT':'—',dc=d=>d===1?'L':d===-1?'S':'pass';
 const fmt=n=>!Number.isFinite(n)?'—':n>=1000?n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}):n>=1?n.toFixed(4):n>=.01?n.toFixed(5):n.toFixed(10);
 const time=t=>Number.isFinite(t)?new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t)):'—';
 const color=s=>({'TRIGGERED':'triggered','ENTRY WATCH':'watch','WAIT PULLBACK':'wait','DEEP / WEAK':'weak','INVALID':'invalid','PASS':'pass'})[s]||'pass';
 const priority={'TRIGGERED':0,'ENTRY WATCH':1,'WAIT PULLBACK':2,'DEEP / WEAK':3,'INVALID':4,'PASS':5};
 const rr=n=>Number.isFinite(n)?(n>=0?'+':'')+n.toFixed(2)+' R':'—',tone=n=>n>0?'pos':n<0?'neg':'muted';
 let auto=true,busy=false,snapshots=[],lastUpdate=null;
 async function request(sym,tf,step){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{
   const q=new URLSearchParams({symbol:sym,productType:'USDT-FUTURES',granularity:tf,limit:'500'});
   const r=await fetch(BASE+'?'+q,{cache:'no-store',signal:controller.signal}),j=await r.json();
   if(!r.ok||j.code!=='00000')throw Error(j.msg||'API '+r.status);
   return {bars:E.parseBars(j.data,step,350),server:+j.requestTime};
  }finally{clearTimeout(timer);}
 }
 async function fetchSymbol(sym){
  const [m,h,f]=await Promise.all([request(sym,'5m',J.M),request(sym,'1H',J.H),request(sym,'4H',4*J.H)]);
  if(![m.server,h.server,f.server].every(Number.isFinite))throw Error('서버 시각 없음');
  const now=Math.min(m.server,h.server,f.server)-2000;
  if(Math.abs(Date.now()-now)>60000)throw Error('API 시각 지연');
  const five=E.closedBars(m.bars,J.M,now),one=E.closedBars(h.bars,J.H,now),four=E.closedBars(f.bars,4*J.H,now);
  for(const [bars,step] of [[five,J.M],[one,J.H],[four,4*J.H]]){
   if(bars.length<350||bars.at(-1).ts+step!==Math.floor(now/step)*step)throw Error('최신 완료 봉 누락');
  }
  const run=J.run(five,one,four),latest=run.frames.at(-1);
  const live=m.bars.find(b=>b.ts===five.at(-1).ts+J.M&&b.ts<=now);
  const from=Math.max(latest.time-24*J.H,five[J.MIN-1].ts+J.M);
  return {sym,latest,live:live?.close??null,from,now,rows:J.replay(five,run.signals,from)};
 }
 function box(k,v,c=''){return '<div class="box"><span>'+k+'</span><b class="'+c+'">'+fmt(v)+'</b></div>';}
 function display(s,method){
  const base=s.latest[method],x={...base};
  if(Date.now()-s.now>90000||Date.now()-s.latest.time>J.M+90000)return {...x,status:'PASS',dir:0,plan:null,reason:'데이터 지연 · 새로고침 필요'};
  if(x.status==='TRIGGERED'){
   const p=x.plan,d=x.dir;
   if(s.live===null){x.status='ENTRY WATCH';x.reason='마감봉 돌파 확인 · 현재가 확인 대기';}
   else if(d*(s.live-p.stop)<=0){x.status='INVALID';x.reason='마감 후 관찰 손절가 이탈';}
   else if(d*(s.live-p.e3)<0){x.status='DEEP / WEAK';x.reason='마감 후 진입 관찰 구간 이탈';}
   else if(!J.zoneOK(p,d,s.live)){x.status='WAIT PULLBACK';x.reason='마감봉 돌파 확인 · 현재 추격/손절폭 제한';}
  }else if(x.plan&&s.live!==null&&dStop(x,s.live)&&x.status!=='PASS'){x.status='INVALID';x.reason='현재가 관찰 손절 레벨 이탈';}
  return x;
 }
 function dStop(x,p){return x.dir*(p-x.plan.stop)<=0;}
 function card(s,m,x){
  const p=x.plan,d=x.dir,grade=!['TRIGGERED','ENTRY WATCH'].includes(x.status)||!d?'—':m==='trend'?'A':'B',shown=s.live??s.latest.price;
  return '<article class="card"><div class="top"><span class="sym">'+esc(s.sym.replace('USDT',''))+' <span class="sub">/ USDT</span></span><span class="badge '+(m==='trend'?'gA':'gB')+'">'+name(m)+'</span><span class="badge '+(grade==='A'?'gA':grade==='B'?'gB':'pass')+'">'+grade+'</span><span class="badge '+dc(d)+'">'+dir(d)+'</span></div><div class="state '+color(x.status)+'">'+x.status+'</div><p class="reason">'+esc(x.reason)+'</p><div class="pr"><div><div class="price">'+fmt(shown)+'</div><div class="hint">'+(s.live!==null?'조회 현재가':'최근 마감가')+' · '+time(s.now)+' ET</div></div><div class="score">4H <b class="'+dc(s.latest.d4)+'">'+dir(s.latest.d4)+'</b><br>1H <b class="'+dc(s.latest.d1)+'">'+dir(s.latest.d1)+'</b><br>5M 마감 '+time(s.latest.time)+' ET</div></div>'+
  (p?'<div class="levels">'+box('ENTRY 1 · 돌파',p.e1)+box('ENTRY 2',p.e2)+box('ENTRY 3',p.e3)+box('STOP',p.stop,'neg')+box('TP1 · 1.5R',p.targets[0],'pos')+box('TP2 · 2.5R',p.targets[1],'pos')+'</div><details class="more"><summary>상세 레벨</summary><p>TP3 · 3.5R: <b>'+fmt(p.targets[2])+'</b> · 5M ATR '+fmt(p.atr)+'</p><p>기준 손절폭 '+(100*p.risk/p.trigger).toFixed(2)+'% · 관찰 구간으로, 실제 주문이 아닙니다. TP1만 모의 재현에 사용.</p></details>':'')+'</article>';
 }
 function render(){
  const mode=$('mode').value,methods=mode==='all'?J.METHODS:[mode],good=snapshots.filter(s=>!s.error),cards=[];
  for(const s of good)for(const m of methods){const x=display(s,m);cards.push({s,m,x});}
  cards.sort((a,b)=>priority[a.x.status]-priority[b.x.status]||J.SYMBOLS.indexOf(a.s.sym)-J.SYMBOLS.indexOf(b.s.sym));
  $('list').innerHTML=cards.map(z=>card(z.s,z.m,z.x)).join('')+snapshots.filter(s=>s.error).map(s=>'<article class="card"><div class="top"><span class="sym">'+esc(s.sym)+'</span><span class="badge invalid">DATA ERROR</span></div><p class="reason">'+esc(s.error)+' · 신호 표시 보류</p></article>').join('')||'<div class="empty">데이터 대기 중</div>';
  const rows=good.flatMap(s=>s.rows.map(r=>({...r,sym:s.sym}))).filter(r=>methods.includes(r.method)).sort((a,b)=>b.time-a.time);
  $('metrics').innerHTML=methods.map(m=>{const a=J.metrics(rows.filter(r=>r.method===m));return '<div><span class="sub">'+name(m)+' · 종료 '+a.closed+'건</span><b class="'+tone(a.netR)+'">'+(a.closed?rr(a.netR):'—')+'</b><span class="sub">승률 '+(a.winRate===null?'—':(a.winRate*100).toFixed(1)+'%')+' · 신호 '+a.signals+'건</span></div>';}).join('');
  $('rows').innerHTML=rows.length?rows.slice(0,200).map(r=>'<tr><td>'+time(r.time)+'</td><td>'+esc(r.sym.replace('USDT',''))+' / '+name(r.method)+'</td><td class="'+dc(r.dir)+'">'+dir(r.dir)+'</td><td>'+esc(r.status)+'</td><td>'+fmt(r.entry)+'</td><td class="'+tone(r.netR)+'">'+rr(r.netR)+'</td></tr>').join(''):'<tr><td colspan="6" class="empty">해당 구간 신호 없음</td></tr>';
 }
 async function scan(){
  if(busy)return;busy=true;$('scan').disabled=true;$('status').textContent='Bitget · 마감봉 확인 중';
  // Invalidate old actionable cards immediately; never carry them across failed refresh.
  snapshots=[];render();
  try{
   for(let i=0;i<J.SYMBOLS.length;i+=2){
    const syms=J.SYMBOLS.slice(i,i+2);$('status').textContent=syms.join(' · ')+' 조회 중';
    snapshots.push(...await Promise.all(syms.map(async sym=>{try{return await fetchSymbol(sym);}catch(e){return {sym,error:e.message||'조회 실패'};}})));
   }
   const n=snapshots.filter(s=>!s.error).length;
   lastUpdate=Date.now();$('status').textContent=n===J.SYMBOLS.length?'완료 · '+n+'종목':'부분 실패 · '+n+'/'+J.SYMBOLS.length+'종목';$('updated').textContent=time(lastUpdate)+' ET';render();
  }finally{busy=false;$('scan').disabled=false;}
 }
 $('scan').onclick=scan;$('mode').onchange=render;$('auto').onclick=()=>{auto=!auto;$('auto').textContent='AUTO: '+(auto?'ON':'OFF');$('auto').setAttribute('aria-pressed',String(auto));if(auto)scan();};
 setInterval(()=>{if(auto)scan();else if(snapshots.length)render();},60000);
 setInterval(()=>{if(!busy&&snapshots.some(s=>!s.error&&Date.now()-s.now>90000))render();},15000);
 if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
 scan();
})();
