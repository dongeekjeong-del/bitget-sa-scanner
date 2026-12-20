'use strict';
(function(){
 const J=PersonalEngine,Store=PersonalStorage,$=id=>document.getElementById(id);
 const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const dir=d=>d>0?'LONG':d<0?'SHORT':'—',dc=d=>d>0?'L':d<0?'S':'pass',num=(n,p=2)=>Number.isFinite(n)?n.toFixed(p):'—',signed=(n,p=2)=>Number.isFinite(n)?(n>0?'+':'')+n.toFixed(p):'—',tone=n=>n>0?'pos':n<0?'neg':'muted';
 const fmt=n=>!Number.isFinite(n)?'—':n>=1000?n.toLocaleString('en-US',{maximumFractionDigits:2,minimumFractionDigits:2}):n>=1?n.toFixed(4):n>=.01?n.toFixed(5):n.toFixed(10);
 const time=t=>Number.isFinite(t)?new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t)):'—';
 const colors={'TRIGGERED':'triggered','ENTRY WATCH':'watch','WAIT PULLBACK':'wait','DEEP / WEAK':'weak','PASS':'pass','PAPER OPEN':'triggered','FILTERED':'pass','SKIP':'weak','DATA ERROR':'invalid'};
 const priority={'TRIGGERED':0,'PAPER OPEN':1,'ENTRY WATCH':2,'WAIT PULLBACK':3,'DEEP / WEAK':4,'SKIP':5,'FILTERED':6,'PASS':7,'DATA ERROR':8};
 let saved=null,snapshots=[],auto=true,busy=false;
 function levels(t,kind){return '<div class="levels"><div class="box"><span>'+kind+'</span><b>'+fmt(t.entry)+'</b></div><div class="box"><span>STOP</span><b class="neg">'+fmt(t.stop)+'</b></div><div class="box"><span>TP · 2R</span><b class="pos">'+fmt(t.target)+'</b></div></div>';}
 function cohort(s,m){
  const x=s.latest,c=saved.coins[s.sym].cohorts[m],fresh=Date.now()-s.now<=90000&&Date.now()-x.time<=J.M+90000;
  if(!fresh)return {status:'DATA ERROR',reason:'조회 지연 · 신규 신호 보류'};
  if(c.open)return {status:'PAPER OPEN',reason:'기록된 가상 포지션 · 다음 완료 봉에서 평가',trade:c.open};
  if(c.pending&&c.pending.time===x.time){
   const p=c.pending;
   if(!s.live)return {status:'ENTRY WATCH',reason:'마감 크로스 확인 · 다음 시가 조회 대기'};
   const t=J.entry(p,s.live,m);
   if(t.status!=='OPEN')return {status:'SKIP',reason:'다음 시가 조건 미충족 · '+t.status};
   // No intrabar exit prediction: show next-open model, not a fresh market-entry call.
   return {status:'TRIGGERED',reason:'마감 크로스 확인 · 다음 시가 모델 충족 (기록은 봉 완료 후)',trade:t};
  }
  if(x.candidate){
   if(!J.costOK(x.candidate.plan,x.dir,x.price,m))return {status:'FILTERED',reason:'최소 목표 변동폭 '+num(100*m*J.FEE)+'% 미충족'};
   if(c.last!==null&&x.time-c.last<J.COOLDOWN*J.M)return {status:'WAIT PULLBACK',reason:'30분 신호 쿨다운'};
   return {status:'PASS',reason:'기록 시작 이전 또는 이미 처리된 신호'};
  }
  return {status:x.status,reason:x.reason};
 }
 function card(s,methods){
  const x=s.latest,rows=methods.map(m=>({m,...cohort(s,m)})),status=rows.reduce((a,b)=>priority[a.status]<=priority[b.status]?a:b).status,c=x.checks;
  const checks=[['4H 추세',c.trend&&c.macd4],['1H / 15M',c.macd1&&c.rsi&&c.volume],['5M 눌림',c.near&&c.setup],['MACD 크로스',c.cross]];
  const steps=checks.map(([k,ok])=>'<div class="step '+(ok?'ok':'')+'"><b>'+(ok?'✓':'—')+'</b>'+k+'</div>').join('');
  const co=rows.map(r=>'<div class="cohort"><b>'+r.m+'× <span class="'+colors[r.status]+'">'+r.status+'</span></b><span class="mini">'+escape(r.reason)+'</span>'+(r.trade?levels(r.trade,r.status==='TRIGGERED'?'가상 다음 시가':'가상 진입'):'')+'</div>').join('');
  return {status,html:'<article class="card"><div class="top"><span class="sym">'+escape(s.sym.replace('USDT',''))+' <span class="sub">/ USDT</span></span><span class="badge '+dc(x.dir)+'">'+dir(x.dir)+'</span></div><div class="state '+colors[status]+'">'+status+'</div><div class="pr"><div><div class="price">'+fmt(s.live?.close??x.price)+'</div><div class="hint">조회 가격 · '+time(s.now)+' ET</div></div><div class="score">15M RSI '+num(x.rsi,1)+'<br>1H Vol '+num(x.volume,2)+'×<br>5M EMA 거리 '+num(x.dist,2)+' ATR</div></div>'+steps+co+'<details class="more"><summary>지표 상세</summary><p>5M 마감 '+time(x.time)+' ET · EMA20 '+fmt(x.ema)+' · ATR '+fmt(x.atr)+'</p><p>각 조건은 완료봉 기준. 표시된 가상 시가는 현재 주문 가능한 가격을 뜻하지 않습니다.</p></details></article>'};
 }
 function render(){
  if(saved){
   const cursor=Math.min(...J.SYMBOLS.map(s=>saved.coins[s].cursor));
   $('started').textContent='첫 접속 '+time(saved.created)+' ET · 처리 완료 '+time(cursor)+' ET';
   $('metrics').innerHTML=J.CONFIGS.map(m=>{const a=J.metrics(saved,m);return '<div class="stat"><h3>'+m+'× 필터 · '+num(m*J.FEE*100)+'%</h3><b class="big '+tone(a.returnPct)+'">'+(a.n?signed(a.returnPct)+'%':'—')+'</b><span class="sub">'+num(a.equity)+' USDT · 실현</span><dl><dt>종료 / 수익</dt><dd>'+a.n+' / '+a.w+'</dd><dt>승률</dt><dd>'+num(a.winRate)+'%</dd><dt>손익비</dt><dd>'+num(a.rr)+'</dd><dt>PF / 순 R</dt><dd>'+num(a.pf)+' / '+signed(a.netR)+'</dd><dt>MDD</dt><dd>'+num(a.dd)+'%</dd><dt>보유 / 제외</dt><dd>'+a.open+' / '+a.skips+'</dd></dl></div>';}).join('');
   const rows=[...saved.trades].sort((a,b)=>b.exitTime-a.exitTime),view=$('mode').value==='all'?rows:rows.filter(t=>t.mult===+$('mode').value);
   $('count').textContent=view.length+'건 (최근 최대 200건 표시)';
   $('rows').innerHTML=view.length?view.slice(0,200).map(t=>'<tr><td>'+time(t.exitTime)+'</td><td>'+escape(t.sym)+'</td><td>'+t.mult+'×</td><td class="'+dc(t.dir)+'">'+dir(t.dir)+'</td><td>'+fmt(t.entry)+'</td><td>'+fmt(t.exit)+'</td><td>'+escape(t.status)+'</td><td class="'+tone(t.netR)+'">'+signed(t.netR)+'</td><td class="'+tone(t.netPct)+'">'+signed(t.netPct)+'%</td></tr>').join(''):'<tr><td colspan="9" class="empty">신규 완료 거래 없음</td></tr>';
   $('csv').disabled=false;$('json').disabled=false;
  }
  const methods=$('mode').value==='all'?J.CONFIGS:[+$('mode').value];
  $('list').innerHTML=saved&&snapshots.length?snapshots.map(s=>card(s,methods)).sort((a,b)=>priority[a.status]-priority[b.status]).map(x=>x.html).join(''):'<div class="empty">최신 신호 확인 대기 · 이전 신호 표시 안 함</div>';
 }
 async function scan(){
  if(busy)return;busy=true;$('scan').disabled=true;snapshots=[];render();
  try{
   saved=await Store.state();render();
   const x=await Store.sync(v=>$('status').textContent=v);
   saved=x.saved;snapshots=x.snapshots;$('status').textContent='완료 · 6종목';$('updated').textContent=time(Date.now())+' ET';
  }catch(e){snapshots=[];$('status').textContent='기록 보류 · '+(e.message||'조회 실패');}
  finally{busy=false;$('scan').disabled=false;render();}
 }
 function save(content,name,type){const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 $('scan').onclick=scan;$('auto').onclick=()=>{auto=!auto;$('auto').textContent='AUTO: '+(auto?'ON':'OFF');$('auto').setAttribute('aria-pressed',String(auto));if(auto)scan();};
 $('mode').onchange=render;$('json').onclick=()=>{if(saved)save(JSON.stringify(saved,null,2),'personal-paper.json','application/json');};
 $('csv').onclick=()=>{if(!saved)return;const cols=['sym','mult','dir','signalTime','entryTime','exitTime','entry','stop','target','exit','status','netR','netPct'];save([cols.join(','),...saved.trades.map(t=>cols.map(k=>k.endsWith('Time')?new Date(t[k]).toISOString():t[k]).join(','))].join('\n'),'personal-paper.csv','text/csv');};
 setInterval(()=>{if(auto)scan();},60000);setInterval(()=>{if(!busy&&snapshots.length)render();},15000);
 if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
 scan();
})();
