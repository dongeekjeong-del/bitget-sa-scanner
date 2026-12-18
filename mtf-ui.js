'use strict';
const J=MtfEngine,S=MtfStorage,$=id=>document.getElementById(id);
const NAME={baseline:'1H Early',breakout:'5M Breakout',pullback:'5M Pullback'},COLORS={baseline:'#70a7ff',breakout:'#b39aff',pullback:'#3ddc97'};
const STAT={WAIT:'WAIT',ENTRY:'ENTRY',INVALID:'INVALID',EXPIRED:'EXPIRED',SKIP_CHASE:'NO CHASE',FILTERED_4H:'4H FILTER',OPEN:'OPEN',TP1:'TP1',TP2:'TP2',TP3:'TP3',STOP:'SL',LIQ_MODEL:'LIQ MODEL',TIMEOUT:'TIMEOUT',SKIP_OPEN:'SKIP · OPEN',SKIP_MARGIN:'SKIP · MARGIN',SKIP_RISK:'SKIP · RISK'};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtTime=t=>Number.isFinite(t)?new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t)):'—';
const money=n=>Number.isFinite(n)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(n):'—';
const pct=n=>Number.isFinite(n)?(n>=0?'+':'')+n.toFixed(2)+'%':'—',tone=n=>n>0?'green':n<0?'red':'muted',dir=d=>d===1?'LONG':d===-1?'SHORT':'NEUTRAL',dirTone=d=>d===1?'green':d===-1?'red':'muted';
const price=n=>!Number.isFinite(n)?'—':n>=1000?n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}):n>=1?n.toFixed(4):n>=.01?n.toFixed(5):n.toFixed(10);
const stat=(k,v)=>'<div class="stat"><span>'+esc(k)+'</span><b>'+v+'</b></div>';
const label=k=>{const [m,p,l]=k.split('-');return NAME[m]+' · '+p+'% · '+l+'x';};
const statusTone=s=>['ENTRY','TP1','TP2','TP3','OPEN'].includes(s)?'green':['INVALID','STOP','LIQ_MODEL','SKIP_CHASE'].includes(s)?'red':['WAIT','FILTERED_4H'].includes(s)?'amber':'muted';
const chip=(s,text=STAT[s]||s)=>'<span class="chip '+statusTone(s)+'">'+esc(text)+'</span>';
let ledger=null,busy=false,auto=true;
function status(msg,error=false){$('status').textContent=msg;$('status').className=error?'error':'';}
function accountKeys(){const p=$('budget').value;return J.KEYS.filter(k=>p==='all'||k.split('-')[1]===p);}
function watchMarkup(w,name){
 const wait=name==='breakout'?'WAIT BREAKOUT':'WAIT PULLBACK';
 return '<div class="watch"><div class="row"><strong>'+NAME[name]+'</strong>'+chip(w.status,w.status==='WAIT'?wait:STAT[w.status])+'</div><p>'+(w.status==='ENTRY'?'진입가 '+price(w.entry)+' · '+fmtTime(w.time)+' ET':'감시 레벨 '+price(w.level)+(w.time?' · '+fmtTime(w.time)+' ET':''))+'</p></div>';
}
function renderCoins(){
 $('coins').innerHTML=J.SYMBOLS.map(sym=>{
  const m=ledger.market[sym],s=ledger.setups[ledger.latest[sym]],head='<div class="row"><span class="coinName">'+esc(sym.replace('USDT',''))+'<span class="muted"> / USDT</span></span><span class="chip '+dirTone(m?.bias)+'">4H '+dir(m?.bias)+'</span></div><div class="lastPrice">'+price(m?.price)+'</div><p class="muted">'+(m?fmtTime(m.time)+' ET · 완료된 5M':'Bitget 데이터 대기')+'</p>';
  const details=s?'<div class="stats">'+stat('1H Setup','<span class="'+dirTone(s.dir)+'" style="font-size:12px;color:var(--'+(s.dir===1?'green':'red')+')">'+dir(s.dir)+'</span>')+stat('발생',fmtTime(s.time)+' ET')+stat('기준 시가',price(s.anchor))+stat('1H ATR',price(s.atrH))+'</div>'+watchMarkup(s.breakout,'breakout')+watchMarkup(s.pullback,'pullback'):
   '<div class="watch"><span class="chip muted">WAIT 1H</span><p>새로운 1시간봉 Early 신호 대기</p></div>';
  return '<article class="coin">'+head+details+'</article>';
 }).join('');
}
function renderAccounts(){
 const keys=accountKeys();
 $('accounts').innerHTML=keys.map(k=>{
  const a=J.metrics(ledger,k),[method,budget,lev]=k.split('-');
  return '<article class="account" style="border-top:3px solid '+COLORS[method]+'"><div class="row"><h3>'+NAME[method]+'</h3><span class="chip">'+budget+'% · '+lev+'x</span></div><p class="sub">실현 잔고</p><div class="balance">'+money(a.balance)+'</div><div class="return '+tone(a.returnPct)+'">'+pct(a.returnPct)+'</div><div class="stats">'+stat('승률',a.winRate===null?'—':a.winRate.toFixed(1)+'%')+stat('승 / 종료',a.wins+' / '+a.closed)+stat('계좌 평가액',money(a.equity))+stat('평가액 최대 낙폭',a.eqDD.toFixed(2)+'%')+stat('OPEN / 사용증거금',a.open+' / '+money(a.reserved))+stat('모의 청산 수',a.liqs)+'</div></article>';
 }).join('');
 $('legend').innerHTML=keys.map(k=>'<span><i class="dot" style="background:'+COLORS[k.split('-')[0]]+'"></i>'+esc(label(k))+'</span>').join('');
 draw();
}
function table(){
 if(!ledger)return;
 const method=$('methodFilter').value,margin=$('marginFilter').value,lev=$('levFilter').value,coin=$('coinFilter').value,st=$('stateFilter').value;
 const rows=Object.values(ledger.trades).filter(t=>(method==='all'||method===t.method)&&(margin==='all'||margin===t.account.split('-')[1])&&(lev==='all'||lev===t.account.split('-')[2])&&(coin==='all'||coin===t.sym)&&(st==='all'||(st==='closed'?t.status!=='OPEN':t.status===st))).sort((a,b)=>b.signalTime-a.signalTime||a.account.localeCompare(b.account));
 $('tradeCount').textContent=rows.length+'건'+(rows.length>300?' · 최근 300건 표시':'');
 $('trades').innerHTML=rows.length?rows.slice(0,300).map(t=>'<tr><td>'+fmtTime(t.entryTime)+'</td><td>'+esc(label(t.account))+'</td><td>'+esc(t.sym)+'</td><td class="'+dirTone(t.dir)+'">'+dir(t.dir)+'</td><td>'+chip(t.status,t.status==='OPEN'&&t.stage?'OPEN · TP'+t.stage:STAT[t.status])+'</td><td>'+price(t.entry)+'</td><td>'+price(t.stop)+'</td><td>'+t.targets.map(price).join(' / ')+'</td><td>'+money(t.margin)+'</td><td>'+Math.round(t.remaining*100)+'%</td><td class="'+tone(t.net)+'">'+money(t.net)+'</td><td class="'+tone(t.net)+'">'+pct(t.net/t.margin*100)+'</td><td>'+money(t.balanceAfter)+'</td></tr>').join(''):'<tr><td colspan="13" class="empty">해당 가상 거래 기록이 없습니다. 신규 신호 추적 중.</td></tr>';
 const sets=Object.values(ledger.setups).sort((a,b)=>b.time-a.time);
 $('setupCount').textContent=sets.length+'건'+(sets.length>300?' · 최근 300건 표시':'');
 $('setups').innerHTML=sets.length?sets.slice(0,300).map(s=>'<tr><td>'+fmtTime(s.time)+'</td><td>'+esc(s.sym)+'</td><td class="'+dirTone(s.dir)+'">'+dir(s.dir)+'</td><td>'+chip(s.aligned?'ENTRY':'FILTERED_4H',s.aligned?'MATCH':'FILTER')+'</td><td>'+price(s.anchor)+'</td><td>'+chip(s.breakout.status)+' '+price(s.breakout.entry??s.breakout.level)+'</td><td>'+chip(s.pullback.status)+' '+price(s.pullback.entry??s.pullback.level)+'</td></tr>').join(''):'<tr><td colspan="7" class="empty">새로운 1H Setup 대기 중.</td></tr>';
 const sigs=Object.values(ledger.signals).sort((a,b)=>b.time-a.time);
 $('signalCount').textContent=sigs.length+'건'+(sigs.length>300?' · 최근 300건 표시':'');
 function cell(s,key){
  const o=s.outcomes[key],t=ledger.trades[o?.tradeId];
  return '<td>'+chip(o?.status||'—',t?.status==='OPEN'&&t.stage?'OPEN · TP'+t.stage:STAT[o?.status]||'—')+(t?' <b class="'+tone(t.net)+'">'+money(t.net)+'</b>':'')+'</td>';
 }
 $('signals').innerHTML=sigs.length?sigs.slice(0,300).map(s=>'<tr><td>'+fmtTime(s.time)+'</td><td>'+NAME[s.method]+'</td><td>'+esc(s.sym)+'</td><td class="'+dirTone(s.dir)+'">'+dir(s.dir)+'</td><td>'+price(s.entry)+'</td>'+J.MARGINS.flatMap(p=>J.LEV.map(l=>cell(s,s.method+'-'+p+'-'+l))).join('')+'</tr>').join(''):'<tr><td colspan="9" class="empty">새로운 진입 신호 대기 중.</td></tr>';
}
function draw(){
 if(!ledger)return;
 const c=$('chart'),w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;
 const dp=Math.min(devicePixelRatio||1,2);c.width=w*dp;c.height=h*dp;const ctx=c.getContext('2d');ctx.scale(dp,dp);
 const keys=accountKeys(),curves=Object.fromEntries(keys.map(k=>[k,J.curve(ledger,k)]));
 let min=0,max=0;for(const points of Object.values(curves))for(const p of points){const v=(p.balance/J.START-1)*100;min=Math.min(min,v);max=Math.max(max,v);}
 if(max-min<2){min=Math.min(min,-1);max=Math.max(max,1);}else{const pad=(max-min)*.08;min-=pad;max+=pad;}
 const start=ledger.startedAt,end=Math.max(ledger.cursor,start+J.M),left=48,right=w-10,top=12,bottom=h-25,xx=t=>left+(t-start)/(end-start)*(right-left),yy=v=>top+(max-v)/(max-min)*(bottom-top);
 ctx.font='10px sans-serif';ctx.textAlign='right';
 for(let i=0;i<=4;i++){const val=max-(max-min)*i/4,y=yy(val);ctx.strokeStyle='#2a3040';ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();ctx.fillStyle='#99a4b6';ctx.fillText(val.toFixed(1)+'%',left-5,y+3);}
 ctx.fillStyle='#99a4b6';ctx.textAlign='left';ctx.fillText(fmtTime(start),left,h-7);ctx.textAlign='right';ctx.fillText(fmtTime(end),right,h-7);
 for(const key of keys){
  const [method,margin,lev]=key.split('-');ctx.strokeStyle=COLORS[method];ctx.globalAlpha=margin==='30'&&$('budget').value==='all'?.55:1;ctx.lineWidth=1.8;ctx.setLineDash(lev==='20'?[5,3]:[]);ctx.beginPath();ctx.moveTo(left,yy(0));let v=0;
  for(const p of curves[key]){const x=xx(p.time);ctx.lineTo(x,yy(v));v=(p.balance/J.START-1)*100;ctx.lineTo(x,yy(v));}ctx.lineTo(right,yy(v));ctx.stroke();
 }
 ctx.globalAlpha=1;ctx.setLineDash([]);
}
function render(s){
 ledger=s;$('cursor').textContent='처리 마감 '+fmtTime(s.cursor)+' ET';$('startInfo').textContent='기록 시작 '+fmtTime(s.startedAt)+' ET · 신규 MTF 독립 기록 · 로컬 보관 · 14일 이내 연속 데이터 복구';
 renderCoins();renderAccounts();table();
}
async function sync(manual=false){
 if(busy)return;busy=true;$('scan').disabled=true;
 try{
  const initial=await S.state();render(initial);
  if(!manual&&initial.lastSync&&Date.now()<initial.cursor+J.M+3000){status('Bitget connected · 다음 5M 마감 대기');return;}
  const r=await S.sync(msg=>status(msg));render(r.state);status('Bitget connected · 6/6 · '+r.bars+'개 5M 보완 · Setup '+r.newSetups+'건 · 진입 신호 '+r.newSignals+'건');
 }catch(e){status('동기화 보류: '+e.message,true);}
 finally{busy=false;$('scan').disabled=false;}
}
function file(name,type,data){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const csv=(rows,keys)=>'\uFEFF'+[keys.join(','),...rows.map(r=>keys.map(k=>'"'+String(r[k]??'').replace(/"/g,'""')+'"').join(','))].join('\r\n');
const utc=t=>Number.isFinite(t)?new Date(t).toISOString():'';
$('tradeCsv').addEventListener('click',()=>{if(!ledger)return;const rows=Object.values(ledger.trades).map(t=>({...t,setupUTC:utc(t.setupTime),entryUTC:utc(t.entryTime),exitUTC:utc(t.exitTime),target1:t.targets[0],target2:t.targets[1],target3:t.targets[2],roi:t.net/t.margin*100,exits:JSON.stringify(t.exits)}));file('mtf-trades.csv','text/csv;charset=utf-8',csv(rows,['setupUTC','entryUTC','exitUTC','account','sym','dir','status','anchor','entry','stop','target1','target2','target3','margin','notional','remaining','net','fee','roi','balanceAtEntry','balanceAfter','exits']));});
$('signalCsv').addEventListener('click',()=>{if(!ledger)return;const rows=Object.values(ledger.signals).map(s=>({...s,timeUTC:utc(s.time),setupUTC:utc(s.setupTime),outcomes:JSON.stringify(s.outcomes)}));file('mtf-signals.csv','text/csv;charset=utf-8',csv(rows,['timeUTC','setupUTC','method','sym','dir','atrH','anchor','level','entry','outcomes']));});
$('setupCsv').addEventListener('click',()=>{if(!ledger)return;const rows=Object.values(ledger.setups).map(s=>({...s,timeUTC:utc(s.time),breakout:JSON.stringify(s.breakout),pullback:JSON.stringify(s.pullback)}));file('mtf-setups.csv','text/csv;charset=utf-8',csv(rows,['timeUTC','sym','dir','aligned','atrH','extreme','anchor','breakout','pullback']));});
$('backup').addEventListener('click',()=>{if(ledger)file('mtf-journal-backup.json','application/json',JSON.stringify(ledger,null,2));});
$('budget').addEventListener('change',()=>{if(ledger)renderAccounts();});
for(const id of ['methodFilter','marginFilter','levFilter','coinFilter','stateFilter'])$(id).addEventListener('change',table);
$('scan').addEventListener('click',()=>sync(true));$('auto').addEventListener('click',()=>{auto=!auto;$('auto').textContent='AUTO: '+(auto?'ON':'OFF');$('auto').setAttribute('aria-pressed',String(auto));});
window.addEventListener('resize',draw);
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
setInterval(()=>{if(auto)sync()},60000);sync(true);
