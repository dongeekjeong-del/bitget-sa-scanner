/* Personal Pullback — frozen cross/EMA/2R model, read-only research. */
(function(root,factory){
 const api=factory(typeof module==='object'&&module.exports?require('./reversal-engine.js'):root.ReversalEngine,typeof module==='object'&&module.exports?require('./style-engine.js'):root.StyleEngine);
 if(typeof module==='object'&&module.exports)module.exports=api;else root.PersonalEngine=api;
})(globalThis,function(E,S){
 'use strict';
 const {M,H,MIN,FEE,HOLD,COOLDOWN,SYMBOLS}=S,CONFIGS=[6,8],TP=2,WARM5=645;
 function aggregate15(five){
  const bars=[];
  for(let i=0;i+2<five.length;){
   if(five[i].ts%(3*M)){i++;continue;}
   const a=five.slice(i,i+3);
   bars.push({ts:a[0].ts,open:a[0].open,close:a[2].close,high:Math.max(...a.map(x=>x.high)),low:Math.min(...a.map(x=>x.low)),vol:a.reduce((v,x)=>v+x.vol,0)});i+=3;
  }
  return E.validateBars(bars,3*M,MIN);
 }
 function rsi(bars){
  const out=Array(bars.length).fill(null);let g=0,l=0;
  for(let i=1;i<bars.length;i++){
   const x=bars[i].close-bars[i-1].close;
   if(i<=14){g+=Math.max(x,0)/14;l+=Math.max(-x,0)/14;}
   else{g=(g*13+Math.max(x,0))/14;l=(l*13+Math.max(-x,0))/14;}
   if(i>=14)out[i]=l===0?100:100-100/(1+g/l);
  }return out;
 }
 const costOK=(p,dir,entry,mult)=>entry>0&&TP*dir*(entry-p.stop)/entry+1e-12>=mult*FEE;
 function scan(five,one,four){
  E.validateBars(five,M,600);E.validateBars(one,H,MIN);E.validateBars(four,4*H,MIN);
  const q=aggregate15(five),R=rsi(q),f=E.features(five),h=E.features(one),g=E.features(four);
  const candidates=[],frames=[];let j=-1,k=-1,z=-1,oldD=0,lastNear=-Infinity;
  for(let i=0;i<five.length;i++){
   const b=five[i],time=b.ts+M;
   while(j+1<one.length&&one[j+1].ts+H<=time)j++;
   while(k+1<four.length&&four[k+1].ts+4*H<=time)k++;
   while(z+1<q.length&&q[z+1].ts+3*M<=time)z++;
   if(Math.min(i,j,k,z)<MIN-1)continue;
   const d=Math.sign(g.e20[k]-g.e50[k]),a=f.atr[i-1],nearAtr=f.atr[i],dist=Math.abs(b.close-f.e20[i])/nearAtr;
   if(d!==oldD){lastNear=-Infinity;oldD=d;}
   const trend=!!d&&d*(four[k].close-g.e20[k])>0;
   const frame={time,price:b.close,dir:d,ema:f.e20[i],atr:nearAtr,dist,rsi:R[z],volume:h.vr[j],trend,checks:{},status:'PASS',reason:'4H EMA 방향/가격 불일치',candidate:null};
   frames.push(frame);
   if(!trend){lastNear=-Infinity;continue;}
   const opposite=d*f.hist[i]<0,cross=d*f.hist[i]>0&&d*f.hist[i-1]<=0,priorNear=i-lastNear<=6;
   if(opposite&&dist<=1)lastNear=i;
   frame.checks={trend,macd4:d*(g.hist[k]-g.hist[k-1])>0,macd1:d*h.hist[j]>0,rsi:d===1?R[z]>=52&&R[z]<=68:R[z]>=32&&R[z]<=48,volume:h.vr[j]!=null&&h.vr[j]<1.15,near:dist<=1,setup:priorNear||opposite&&dist<=1,cross};
   const rd=d===1?R[z]:100-R[z];
   if(!(a>0)||(b.high-b.low)>3*a){frame.status='DEEP / WEAK';frame.reason='5M 변동폭 제한';continue;}
   if(!(frame.checks.macd4&&frame.checks.macd1&&rd>=52&&rd<=68&&frame.checks.volume)){frame.reason='4H·1H MACD / 15M RSI / 거래량 조건 미충족';continue;}
   if(!priorNear){frame.status='WAIT PULLBACK';frame.reason=opposite&&dist<=1?'EMA20 눌림 확인 · 다음 마감봉 대기':'최근 30분 EMA20 눌림 대기';continue;}
   if(!(dist<=1)){frame.status='WAIT PULLBACK';frame.reason='EMA20 1 ATR 이내 복귀 대기';continue;}
   const prev=five.slice(i-6,i),stop=(d===1?Math.min(...prev.map(x=>x.low)):Math.max(...prev.map(x=>x.high)))-d*.1*a;
   const trigger=b.close,risk=d*(trigger-stop);
   const plan={trigger,e1:trigger,e2:trigger-d*.15*a,e3:trigger-d*.3*a,stop,risk,atr:a,targets:[1.5,2,2.5].map(v=>trigger+d*v*risk)};
   if(!cross){frame.status='ENTRY WATCH';frame.reason='5M MACD 크로스 종가 확인 대기';continue;}
   if(!S.riskOK(plan,d,trigger)||!S.zoneOK(plan,d,b.close)){frame.status='DEEP / WEAK';frame.reason='손절폭 / 가격 제한 불충족';continue;}
   const candidate={dir:d,time,i,plan,ema:f.e20[i],nearAtr,close:b.close};
   candidates.push(candidate);frame.candidate=candidate;frame.status='TRIGGERED';frame.reason='5M 크로스 마감 확인 · 다음 시가 검증';
  }
  if(!frames.length)throw Error('공통 완료 봉 준비 부족');
  return {frames,candidates};
 }
 function select(candidates,mult){
  const out=[];let last=-Infinity;
  for(const s of candidates){if(s.i-last<COOLDOWN||!costOK(s.plan,s.dir,s.close,mult))continue;last=s.i;out.push(s);}return out;
 }
 function entry(s,b,mult){
  const p=s.plan,d=s.dir;
  if(b.ts!==s.time)return {status:'SKIP TIME'};
  if(!S.zoneOK(p,d,b.open))return {status:'SKIP RISK / CHASE'};
  if(Math.abs(b.open-s.ema)>s.nearAtr)return {status:'SKIP EMA'};
  if(!costOK(p,d,b.open,mult))return {status:'SKIP COST'};
  const risk=d*(b.open-p.stop);
  return {status:'OPEN',dir:d,signalTime:s.time,entryTime:b.ts,entry:b.open,stop:p.stop,target:b.open+d*TP*risk,risk};
 }
 function settle(t,b){
  const d=t.dir,hitStop=d===1?b.low<=t.stop:b.high>=t.stop,hitTarget=d===1?b.high>=t.target:b.low<=t.target;
  if(!hitStop&&!hitTarget&&b.ts+M-t.entryTime<HOLD*M)return null;
  const status=hitStop?'STOP':hitTarget?'TP':'TIMEOUT',exit=hitStop?(d===1?Math.min(b.open,t.stop):Math.max(b.open,t.stop)):hitTarget?t.target:b.close;
  return {...t,status,exit,exitTime:b.ts+M,netR:(d*(exit-t.entry)-FEE*t.entry)/t.risk,netPct:100*(d*(exit-t.entry)/t.entry-FEE)};
 }
 // Archive parity: select before date cutoff as in the previous backtest.
 function replay(five,candidates,mult,from){
  const signals=select(candidates,mult).filter(s=>s.time>=from),rows=[];let j=0,active=null;
  for(const b of five){
   if(j<signals.length&&signals[j].time===b.ts){const s=signals[j++];if(!active){const t=entry(s,b,mult);if(t.status==='OPEN')active=t;}}
   if(active){const closed=settle(active,b);if(closed){rows.push(closed);active=null;}}
  }return rows;
 }
 function create(now=Date.now()){
  const start=Math.floor(now/M)*M;
  return {schema:1,created:now,start,coins:Object.fromEntries(SYMBOLS.map(sym=>[sym,{cursor:start,cohorts:Object.fromEntries(CONFIGS.map(m=>[m,{pending:null,open:null,last:null,skips:0}]))}])),trades:[]};
 }
 function advanceCoin(state,sym,five,result){
  if(state.schema!==1)throw Error('지원하지 않는 PERSONAL 기록 버전');
  const coin=state.coins[sym],map=new Map(result.candidates.map(s=>[s.time,s]));
  const next=five.filter(b=>b.ts>=coin.cursor);
  if(next.length&&next[0].ts!==coin.cursor)throw Error(sym+' 기록 누락 · 저장 보류');
  if(next.length&&result.frames[0].time>next[0].ts+M)throw Error(sym+' 지표 준비 구간 부족');
  for(const b of next){
   const time=b.ts+M,s=map.get(time);
   for(const mult of CONFIGS){
    const c=coin.cohorts[mult];
    if(c.pending){
     const t=c.open?{status:'SKIP OPEN'}:entry(c.pending,b,mult);
     if(t.status==='OPEN')c.open=t;else c.skips++;
     c.pending=null;
    }
    if(c.open){const t=settle(c.open,b);if(t){state.trades.push({...t,sym,mult});c.open=null;}}
    if(s&&(c.last===null||time-c.last>=COOLDOWN*M)&&costOK(s.plan,s.dir,s.close,mult)){c.last=time;c.pending=s;}
   }
   coin.cursor=time;
  }
  return state;
 }
 function metrics(state,mult){
  const rows=state.trades.filter(t=>t.mult===mult).sort((a,b)=>a.exitTime-b.exitTime||a.sym.localeCompare(b.sym));
  const w=rows.filter(t=>t.netR>0),l=rows.filter(t=>t.netR<0),wr=w.reduce((s,t)=>s+t.netR,0),lr=-l.reduce((s,t)=>s+t.netR,0);
  const funds=Object.fromEntries(SYMBOLS.map(s=>[s,1000]));let eq=6000,peak=eq,dd=0;
  for(let i=0;i<rows.length;){const time=rows[i].exitTime;while(i<rows.length&&rows[i].exitTime===time){const t=rows[i++];funds[t.sym]*=1+t.netPct/100;}eq=Object.values(funds).reduce((s,x)=>s+x,0);peak=Math.max(peak,eq);dd=Math.max(dd,1-eq/peak);}
  return {n:rows.length,w:w.length,l:l.length,winRate:rows.length?100*w.length/rows.length:null,rr:w.length&&l.length?(wr/w.length)/(lr/l.length):null,pf:lr?wr/lr:null,netR:wr-lr,equity:eq,returnPct:100*(eq/6000-1),dd:100*dd,open:SYMBOLS.filter(s=>state.coins[s].cohorts[mult].open).length,skips:SYMBOLS.reduce((v,s)=>v+state.coins[s].cohorts[mult].skips,0)};
 }
 return {M,H,MIN,FEE,HOLD,COOLDOWN,SYMBOLS,CONFIGS,TP,WARM5,scan,select,entry,settle,replay,create,advanceCoin,metrics,costOK};
});
