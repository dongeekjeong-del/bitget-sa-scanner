/* STYLE scanner: causal closed-bar signals and hypothetical unleveraged R replay. */
(function(root,factory){
 const api=factory(typeof module==='object'&&module.exports?require('./reversal-engine.js'):root.ReversalEngine);
 if(typeof module==='object'&&module.exports)module.exports=api;else root.StyleEngine=api;
})(globalThis,function(E){
 'use strict';
 const M=300000,H=3600000,MIN=200,FEE=.0012,HOLD=24,COOLDOWN=6,SYMBOLS=['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','PEPEUSDT','XLMUSDT'];
 const METHODS=['trend','reversal'];
 const extreme=(a,d)=>d===1?Math.min(...a.map(b=>b.low)):Math.max(...a.map(b=>b.high));
 const breakout=(a,d)=>d===1?Math.max(...a.map(b=>b.high)):Math.min(...a.map(b=>b.low));
 const direction=(f,i)=>i>=MIN-1?Math.sign(f.e20[i]-f.e50[i]):0;
 const state=(status,dir,reason,plan=null)=>({status,dir,reason,plan});
 function levels(d,trigger,stop,atr){
  const risk=d*(trigger-stop);
  if(!(risk>0)||trigger<=0||stop<=0)return null;
  return {trigger,e1:trigger,e2:trigger-d*.15*atr,e3:trigger-d*.3*atr,stop,targets:[1.5,2.5,3.5].map(r=>trigger+d*r*risk),risk,atr};
 }
 function riskOK(p,d,entry){
  if(!p||entry<=0)return false;
  const r=d*(entry-p.stop);
  return r/entry>=.0024&&r/entry<=.02&&r<=3*p.atr&&entry+d*3.5*r>0;
 }
 function zoneOK(p,d,entry){return !!p&&d*(entry-p.trigger)<=.5*p.atr&&d*(entry-p.e3)>=0&&riskOK(p,d,entry);}
 function run(five,one,four){
  E.validateBars(five,M,MIN);E.validateBars(one,H,MIN);E.validateBars(four,4*H,MIN);
  const f=E.features(five),h=E.features(one),g=E.features(four),frames=[],signals=[];
  let j=-1,k=-1,setup=null,last={trend:-Infinity,reversal:-Infinity};
  for(let i=0;i<five.length;i++){
   const b=five[i],time=b.ts+M;
   while(j+1<one.length&&one[j+1].ts+H<=time)j++;
   while(k+1<four.length&&four[k+1].ts+4*H<=time)k++;
   const d1=direction(h,j),d4=direction(g,k);
   let trend=state('PASS',0,'1H / 4H 방향 불일치'),rev=state('PASS',0,'12시간 극단가 Sweep 대기');
   const frame={time,price:b.close,d1,d4,trend,reversal:rev};
   frames.push(frame);
   if(i<MIN-1||!d1||!d4||j<MIN-1||k<MIN-1||!(f.atr[i-1]>0))continue;
   const a=f.atr[i-1],prev=five.slice(i-6,i),recent=five.slice(i-3,i),momentum=d=>d*(b.close-b.open)>0&&d*(f.hist[i]-f.hist[i-1])>0;
   const noisy=(b.high-b.low)>3*a;
   const emit=(method,d,p,reason)=>{
    last[method]=i;
    signals.push({method,dir:d,time,i,plan:p,close:b.close,d1,d4});
    return state('TRIGGERED',d,reason,p);
   };
   if(d1===d4){
    const d=d4,trigger=breakout(recent,d),stop=extreme(prev,d)-d*.1*a,p=levels(d,trigger,stop,a);
    const touched=prev.some((x,z)=>d===1?x.low<=f.e20[i-6+z]+.25*a:x.high>=f.e20[i-6+z]-.25*a);
    const retreat=prev.some((x,z)=>z>0&&d*(x.close-prev[z-1].close)<0);
    const deep=d*(b.close-f.e50[i])<-.5*a;
    const sideEMA=d*(f.e20[i]-f.e50[i])>0;
    const broke=d*(b.close-trigger)>0;
    if(deep||!sideEMA)trend=state('DEEP / WEAK',d,'5M EMA 구조 약화',p);
    else if(noisy)trend=state('DEEP / WEAK',d,'급변동 봉 · 확인 대기',p);
    else if(!touched||!retreat||d*(b.close-f.e20[i])>1.5*a)trend=state('WAIT PULLBACK',d,'5M EMA20 부근 눌림목 대기',p);
    else if(!riskOK(p,d,trigger))trend=state('DEEP / WEAK',d,'손절폭 조건 불충족',p);
    else if(i-last.trend<COOLDOWN)trend=state('WAIT PULLBACK',d,'최근 신호 후 30분 대기',p);
    else if(broke&&momentum(d)&&zoneOK(p,d,b.close))trend=emit('trend',d,p,'4H·1H 일치 / 5M 눌림 후 구조 돌파');
    else if(broke&&!zoneOK(p,d,b.close))trend=state('WAIT PULLBACK',d,'돌파 후 추격 제한',p);
    else trend=state('ENTRY WATCH',d,'3개 이전 5M 봉 구조 돌파 종가 대기',p);
   }
   // Reversal is independent of continuation: opposite to the completed 4H bias.
   const d=-d4,history=one.slice(j-11,j+1),edge=extreme(history,d);
   // Reference must exclude any 1H candle containing this 5M bar (including coincident close).
   const priorH=one.slice(j-(one[j].ts+H===time?12:11),j+(one[j].ts+H===time?0:1));
   const ref=priorH.length===12?extreme(priorH,d):edge;
   if(setup&&(i-setup.start>12||setup.dir!==d))setup=null;
   if(!setup&&d*(extreme([b],d)-ref)<0&&(b.high-b.low)>=1.25*a&&i-last.reversal>=COOLDOWN){
    setup={dir:d,start:i,level:ref,extreme:extreme([b],d),reclaimed:-1};
   }
   if(setup){
    const x=extreme([b],d);
    if(d*(x-setup.extreme)<0){setup.extreme=x;setup.reclaimed=-1;}
    if(d*(b.close-setup.level)>0&&setup.reclaimed<0)setup.reclaimed=i;
    if(setup.reclaimed>=0&&d*(b.close-setup.level)<=0)setup.reclaimed=-1;
    const p=setup.reclaimed>=0?levels(d,breakout(recent,d),extreme(five.slice(Math.max(setup.reclaimed,i-4),i+1),d)-d*.1*a,a):null;
    if(setup.reclaimed<0)rev=state('WAIT PULLBACK',d,'Sweep 발생 · 12H 레벨 복귀 대기');
    else if(d*(b.close-setup.level)>0&&i>setup.reclaimed&&!noisy&&d*(b.close-p.trigger)>0&&momentum(d)&&zoneOK(p,d,b.close)){
     rev=emit('reversal',d,p,'12H Sweep / 레벨 회복 후 5M 구조 돌파');setup=null;
    }else if(noisy||!riskOK(p,d,p?.trigger))rev=state('DEEP / WEAK',d,'역추세 · 변동성 또는 손절폭 조건 불충족',p);
    else if(d*(b.close-p.trigger)>.5*a)rev=state('WAIT PULLBACK',d,'역추세 · 추격 제한',p);
    else rev=state('ENTRY WATCH',d,'역추세 · 레벨 회복 후 5M 돌파 대기',p);
   }
   frame.trend=trend;frame.reversal=rev;
  }
  return {frames,signals};
 }
 // One open position per method/symbol. Next open only; conservative intrabar SL-first.
 function replay(five,signals,from=-Infinity){
  const rows=[],pending=new Map(),open={};
  for(const s of signals)if(s.time>=from){if(!pending.has(s.i+1))pending.set(s.i+1,[]);pending.get(s.i+1).push(s);}
  for(let i=0;i<five.length;i++){
   const b=five[i];
   for(const s of pending.get(i)||[]){
    if(open[s.method]){rows.push({...s,status:'SKIP OPEN'});continue;}
    if(!zoneOK(s.plan,s.dir,b.open)){rows.push({...s,status:'SKIP CHASE/RISK'});continue;}
    const risk=s.dir*(b.open-s.plan.stop),t={...s,entry:b.open,entryTime:b.ts,stop:s.plan.stop,target:b.open+s.dir*1.5*risk,risk,status:'OPEN'};
    open[s.method]=t;rows.push(t);
   }
   for(const m of METHODS){
    const t=open[m];if(!t)continue;
    const d=t.dir,hitStop=d===1?b.low<=t.stop:b.high>=t.stop,hitTarget=d===1?b.high>=t.target:b.low<=t.target;
    if(hitStop||hitTarget||b.ts+M-t.entryTime>=HOLD*M){
     t.status=hitStop?'STOP':hitTarget?'TP1':'TIMEOUT';
     t.exit=hitStop?(d===1?Math.min(b.open,t.stop):Math.max(b.open,t.stop)):hitTarget?t.target:b.close;
     t.exitTime=b.ts+M;t.netR=(d*(t.exit-t.entry)-FEE*t.entry)/t.risk;
     delete open[m];
    }
   }
  }
  for(const s of signals)if(s.time>=from&&s.i===five.length-1)rows.push({...s,status:'PENDING'});
  return rows;
 }
 function metrics(rows){
  const done=rows.filter(r=>Number.isFinite(r.netR));const wins=done.filter(r=>r.netR>0),losses=done.filter(r=>r.netR<0);
  return {signals:rows.length,closed:done.length,wins:wins.length,losses:losses.length,netR:done.reduce((a,r)=>a+r.netR,0),winRate:done.length?wins.length/done.length:null,profitFactor:losses.length?wins.reduce((a,r)=>a+r.netR,0)/-losses.reduce((a,r)=>a+r.netR,0):null};
 }
 return {M,H,MIN,FEE,HOLD,COOLDOWN,SYMBOLS,METHODS,run,replay,metrics,zoneOK,riskOK};
});
