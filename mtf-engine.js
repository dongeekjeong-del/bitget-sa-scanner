/* MTF paper-only engine. 1H Early setup → 5M breakout or favorable pullback. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./reversal-engine.js'));
 else root.MtfEngine=factory(root.ReversalEngine);
})(typeof globalThis==='object'?globalThis:this,function(E){
 'use strict';
 const H=E.H,M=300000,START=1000,FEE=.0012,MAINT=.005,EPS=1e-10;
 const SYMBOLS=['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','PEPEUSDT','XLMUSDT'];
 const METHODS=['baseline','breakout','pullback'],MARGINS=[10,30],LEV=[10,20],R=[1.5,2.5,3.5],PART=[.4,.3,.3];
 const KEYS=MARGINS.flatMap(pct=>METHODS.flatMap(method=>LEV.map(lev=>method+'-'+pct+'-'+lev)));
 const round=x=>Math.round(x*1e8)/1e8;
 const account=(method,pct,lev)=>({method,pct,lev,balance:START,open:{},closed:0,wins:0,liqs:0,peak:START,dd:0,equity:START,eqPeak:START,eqDD:0,curve:[]});
 function create(now=Date.now()){
  return {schema:1,startedAt:now,cursor:Math.floor(now/M)*M,accounts:Object.fromEntries(KEYS.map(k=>{const [method,pct,lev]=k.split('-');return [k,account(method,+pct,+lev)];})),setups:{},latest:{},signals:{},trades:{},market:{},lastSync:null};
 }
 const reserve=(state,a)=>Object.values(a.open).reduce((n,id)=>{const t=state.trades[id];return n+t.margin*t.remaining;},0);
 function outcome(s,key,status,id=null){s.outcomes[key]={status,tradeId:id};}
 function openTrade(state,key,s,next){
  const a=state.accounts[key];
  if(a.open[s.sym]){outcome(s,key,'SKIP_OPEN');return;}
  const margin=round(a.balance*a.pct/100);
  if(margin<.01||margin>Math.max(0,a.balance-reserve(state,a))+1e-8){outcome(s,key,'SKIP_MARGIN');return;}
  const entry=next.open,risk=1.5*s.atrH,d=s.dir,stop=entry-d*risk,targets=R.map(r=>entry+d*risk*r);
  if(!(risk>0&&entry>0&&stop>0&&targets.every(x=>x>0))||(s.method!=='baseline'&&risk/entry<.0024)){outcome(s,key,'SKIP_RISK');return;}
  const proxy=entry*(1-d*(1/a.lev-MAINT-FEE)),id=key+'|'+s.id;
  const t={id,account:key,signalId:s.id,setupId:s.setupId,sym:s.sym,method:s.method,dir:d,signalTime:s.time,setupTime:s.setupTime,entryTime:next.ts,entry,anchor:s.anchor,stop,risk,targets,proxy,margin,notional:margin*a.lev,remaining:1,stage:0,net:0,fee:0,status:'OPEN',exits:[],balanceAtEntry:a.balance};
  state.trades[id]=t;a.open[s.sym]=id;outcome(s,key,'OPEN',id);
 }
 function emit(state,setup,method,time,next,level){
  if(state.signals[method+'|'+setup.sym+'|'+time])return 0;
  const s={id:method+'|'+setup.sym+'|'+time,setupId:setup.id,sym:setup.sym,method,dir:setup.dir,time,setupTime:setup.time,atrH:setup.atrH,anchor:setup.anchor,level,entry:next.open,outcomes:{}};
  state.signals[s.id]=s;
  for(const pct of MARGINS)for(const lev of LEV)openTrade(state,method+'-'+pct+'-'+lev,s,next);
  return 1;
 }
 function realize(state,a,t,price,f,kind,time){
  f=Math.min(f,t.remaining);
  if(!(f>0))throw Error('잘못된 청산 수량');
  const n=t.notional*f,m=t.margin*f,fee=n*FEE;
  const gross=n*t.dir*(price/t.entry-1),net=kind==='LIQ_MODEL'?-m:Math.max(-m,gross-fee);
  a.balance=round(Math.max(0,a.balance+net));a.peak=Math.max(a.peak,a.balance);a.dd=Math.max(a.dd,a.peak>0?(a.peak-a.balance)/a.peak*100:0);
  t.net=round(t.net+net);t.fee+=fee;t.remaining=Math.max(0,t.remaining-f);t.exits.push({time,kind,price,f,net,balanceAfter:a.balance});
  a.curve.push({time,balance:a.balance});
  if(t.remaining<EPS){
   t.remaining=0;t.status=kind;t.exitTime=time;t.balanceAfter=a.balance;a.closed++;
   if(t.net>0)a.wins++;if(kind==='LIQ_MODEL')a.liqs++;
   delete a.open[t.sym];outcome(state.signals[t.signalId],t.account,kind,t.id);
  }
 }
 function processBar(state,a,t,b){
  if(b.ts<t.entryTime)return;
  const d=t.dir,time=b.ts+M,nearStop=d*(t.stop-t.proxy)>=0,ad=nearStop?t.stop:t.proxy,kind=nearStop?'STOP':'LIQ_MODEL';
  if(d*(b.open-ad)<=0){const liq=d*(b.open-t.proxy)<=0;realize(state,a,t,liq?t.proxy:b.open,t.remaining,liq?'LIQ_MODEL':kind,time);return;}
  const bad=d===1?b.low:b.high,good=d===1?b.high:b.low;
  if(d*(bad-ad)<=0){realize(state,a,t,ad,t.remaining,kind,time);return;}
  while(t.remaining>EPS&&t.stage<R.length){
   const target=t.targets[t.stage];if(d*(good-target)<0)break;
   const i=t.stage++;realize(state,a,t,target,i===PART.length-1?t.remaining:PART[i],'TP'+(i+1),time);
  }
  if(t.remaining>EPS&&time-t.entryTime>=24*H)realize(state,a,t,b.close,t.remaining,'TIMEOUT',time);
 }
 function prepare(snapshots,symbols){
  const map=new Map();
  for(const sym of symbols){
   const d=snapshots.find(x=>x.sym===sym);if(!d||d.error)throw Error(sym+': 데이터 누락 · 기록 중단');
   E.validateBars(d.one,H,200);E.validateBars(d.four,4*H,200);E.validateBars(d.five,M,12);
   map.set(sym,{...d,hour:E.buildSignals(d.one,d.four),hi:new Map(d.one.map((b,i)=>[b.ts+H,i])),fi:new Map(d.five.map((b,i)=>[b.ts+M,i]))});
  }
  return map;
 }
 function watchEvent(state,setup,b,next,w,bias,time){
  let n=0;
  if(b.ts<setup.time)return n;
  const dir=setup.dir,invalid=bias!==dir||(dir===1?b.low<setup.extreme:b.high>setup.extreme),expired=time>setup.time+H;
  for(const name of ['breakout','pullback']){
   const watch=setup[name];if(watch.status!=='WAIT')continue;
   if(expired||invalid){watch.status=expired?'EXPIRED':'INVALID';watch.time=time;continue;}
   if(name==='breakout'){
    const level=dir===1?Math.max(...w.map(x=>x.high)):Math.min(...w.map(x=>x.low));watch.level=level;
    if(dir*(b.close-level)>0){
     watch.status='ENTRY';watch.time=time;watch.entry=next.open;n+=emit(state,setup,name,time,next,level);
    }
   }else{
    const level=watch.level,touch=dir===1?b.low<=level:b.high>=level;
    if(touch&&dir*(b.close-level)>0&&dir*(b.close-b.open)>0&&dir*(b.close-setup.anchor)<=0){
     watch.time=time;
     if(dir*(next.open-setup.anchor)>0){watch.status='SKIP_CHASE';continue;}
     watch.status='ENTRY';watch.entry=next.open;n+=emit(state,setup,name,time,next,level);
    }
   }
   if(watch.status==='WAIT'&&time===setup.time+H){watch.status='EXPIRED';watch.time=time;}
  }
  return n;
 }
 function advance(state,snapshots,now=Date.now(),symbols=SYMBOLS){
  if(state.schema!==1)throw Error('지원하지 않는 기록 버전');
  const map=prepare(snapshots,symbols),first=state.cursor+M,end=Math.min(...[...map.values()].map(d=>d.five.at(-1).ts+M));
  // Even before the first new close, show the latest completed public candles.
  for(const [sym,d] of map){
   const b=d.five.findLast(x=>x.ts+M<=Math.min(state.cursor,end));
   if(b){const ii=d.hi.get(Math.floor((b.ts+M)/H)*H);state.market[sym]={price:b.close,time:b.ts+M,bias:ii===undefined?0:d.hour.bias[ii]};}
  }
  if(end<first){state.lastSync=now;return {state,bars:0,newSignals:0,newSetups:0};}
  for(const [sym,d] of map){
   const i=d.fi.get(first),ii=d.hi.get(Math.floor((first-M)/H)*H);
   if(i===undefined||i<6||ii===undefined||ii<200||d.four.filter(b=>b.ts+4*H<=first-M).length<200)throw Error(sym+': 5M / 1H / 4H 과거 준비봉 부족');
  }
  let bars=0,newSignals=0,newSetups=0;
  for(let time=first;time<=end;time+=M){
   const batch=new Map();
   for(const [sym,d] of map){
    const i=d.fi.get(time);
    if(i===undefined)throw Error(sym+': 5분봉 누락');
    const b=d.five[i],next=d.five[i+1]||d.live;
    if(!next||next.ts!==time)break;
    const ii=d.hi.get(Math.floor(b.ts/H)*H),hourIdx=time%H===0?d.hi.get(time):null;
    if(ii===undefined||time%H===0&&hourIdx===undefined)break; // all six must share completed context
    batch.set(sym,{d,i,b,next,ii,hourIdx});
   }
   if(batch.size!==symbols.length)break;
   for(const key of KEYS){
    const a=state.accounts[key];
    for(const sym of symbols){const t=state.trades[a.open[sym]];if(t)processBar(state,a,t,batch.get(sym).b);}
    let eq=a.balance;
    for(const sym of symbols){const t=state.trades[a.open[sym]],b=batch.get(sym).b;if(t)eq+=Math.max(-t.margin*t.remaining,t.notional*t.remaining*(t.dir*(b.close/t.entry-1)-FEE));}
    a.equity=eq;a.eqPeak=Math.max(a.eqPeak,eq);a.eqDD=Math.max(a.eqDD,a.eqPeak>0?(a.eqPeak-eq)/a.eqPeak*100:0);
   }
   for(const sym of symbols){
    const {d,i,b,next,ii,hourIdx}=batch.get(sym),prior=state.setups[state.latest[sym]];
    if(prior?.aligned)newSignals+=watchEvent(state,prior,b,next,d.five.slice(i-6,i),d.hour.bias[ii],time);
    if(hourIdx!==null){
     const sg=d.hour.raw[hourIdx];
     if(sg){
      const id=sym+'|'+time,setup={id,sym,time,dir:sg.dir,aligned:sg.aligned,atrH:sg.atr,extreme:sg.extreme,anchor:next.open,
       breakout:{status:sg.aligned?'WAIT':'FILTERED_4H',level:sg.dir===1?Math.max(...d.five.slice(i-5,i+1).map(x=>x.high)):Math.min(...d.five.slice(i-5,i+1).map(x=>x.low))},pullback:{status:sg.aligned?'WAIT':'FILTERED_4H',level:next.open-sg.dir*.25*sg.atr}};
      state.setups[id]=setup;state.latest[sym]=id;newSetups++;
      if(sg.aligned)newSignals+=emit(state,setup,'baseline',time,next,null);
     }
    }
    state.market[sym]={price:b.close,time,bias:d.hour.bias[hourIdx??ii]};
   }
   state.cursor=time;bars++;
  }
  state.lastSync=now;
  return {state,bars,newSignals,newSetups};
 }
 function metrics(state,key){
  const a=state.accounts[key],reserved=reserve(state,a);
  return {balance:a.balance,returnPct:(a.balance/START-1)*100,equity:a.equity,eqReturn:(a.equity/START-1)*100,closed:a.closed,wins:a.wins,winRate:a.closed?a.wins/a.closed*100:null,
   open:Object.keys(a.open).length,reserved,available:Math.max(0,a.balance-reserved),dd:a.dd,eqDD:a.eqDD,liqs:a.liqs};
 }
 const curve=(state,key)=>[{time:state.startedAt,balance:START},...state.accounts[key].curve];
 return {H,M,START,FEE,MAINT,SYMBOLS,METHODS,MARGINS,LEV,KEYS,R,PART,create,advance,metrics,curve,watchEvent,openTrade,processBar};
});
