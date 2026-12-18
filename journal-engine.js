/* Forward-only paper journal. No exchange authentication or order execution. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./reversal-engine.js'));
  else root.JournalEngine=factory(root.ReversalEngine);
})(typeof globalThis==='object'?globalThis:this,function(E){
 'use strict';
 const H=E.H,START=1000,FEE=.0012,MAINT=.005,MODES=['early','confirmed'],LEV=[10,20];
 const SYMBOLS=['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','PEPEUSDT','XLMUSDT'];
 const KEYS=MODES.flatMap(mode=>LEV.map(lev=>mode+'-'+lev));
 const round=(v,n=10)=>Math.round(v*10**n)/10**n;
 const account=(mode,lev)=>({mode,lev,balance:START,open:{},cooldown:{},closed:0,wins:0,liqs:0,peak:START,maxDrawdown:0});
 function create(now=Date.now()){
   return {schema:1,startedAt:now,cursor:Math.floor(now/H)*H,config:{marginPct:10,cooldown:0},configHistory:[{time:now,marginPct:10,cooldown:0}],accounts:Object.fromEntries(MODES.flatMap(mode=>LEV.map(lev=>[mode+'-'+lev,account(mode,lev)]))),signals:{},trades:{},lastSync:null};
 }
 function config(state,params,now=Date.now()){
   const marginPct=+params.marginPct,cooldown=+params.cooldown;
   if(!Number.isFinite(marginPct)||marginPct<1||marginPct>100||!Number.isInteger(marginPct)||![0,6,12].includes(cooldown))throw Error('증거금 비율 1~100%, Cooldown 0/6/12시간');
   if(state.config.marginPct!==marginPct||state.config.cooldown!==cooldown){
     state.config={marginPct,cooldown};state.configHistory.push({time:now,marginPct,cooldown});
   }
   return state;
 }
 function atDecision(state,time){
   let c=state.configHistory[0];
   // Config changes apply prospectively. A catch-up after downtime must not alter prior settings.
   for(const x of state.configHistory)if(x.time<=time)c=x;else break;
   return c;
 }
 function reserved(state,a){return Object.values(a.open).reduce((s,id)=>s+(state.trades[id]?.margin||0),0);}
 function free(state,a){return Math.max(0,a.balance-reserved(state,a));}
 function outcome(signal,key,status,tradeId=null){signal.outcomes[key]={status,tradeId};}
 function openTrade(state,key,s,bar,cfg){
   const a=state.accounts[key];
   if(!s.aligned){outcome(s,key,'FILTERED_4H');return;}
   if(a.open[s.sym]){outcome(s,key,'SKIP_OPEN');return;}
   if((a.cooldown[s.sym]||0)>s.time){outcome(s,key,'SKIP_COOLDOWN');return;}
   const margin=round(a.balance*cfg.marginPct/100,8);
   if(margin<.01||margin>free(state,a)+1e-8){outcome(s,key,'SKIP_MARGIN');return;}
   const entry=bar.open,risk=E.ATR_MULT*s.atr,stop=entry-s.dir*risk,target=entry+s.dir*risk*E.TARGET_R;
   if(!(entry>0&&risk>0&&stop>0&&target>0)){outcome(s,key,'SKIP_INVALID');return;}
   // Conservative research proxy, not Bitget's actual liquidation price:
   // illustrative fixed maintenance 0.5%, round-trip fee 0.12%, full isolated margin loss.
   const proxy=entry*(1-s.dir*(1/a.lev-MAINT-FEE));
   const id=key+'|'+s.id,notional=margin*a.lev;
   const t={id,signalId:s.id,account:key,mode:a.mode,leverage:a.lev,sym:s.sym,dir:s.dir,signalTime:s.time,entryTime:bar.ts,entry,stop,target,proxy,margin,marginPct:cfg.marginPct,cooldown:cfg.cooldown,notional,balanceAtEntry:a.balance,status:'OPEN'};
   state.trades[id]=t;a.open[s.sym]=id;outcome(s,key,'OPEN',id);
 }
 function decideExit(t,b){
   const long=t.dir===1,nearStop=long?t.stop>=t.proxy:t.stop<=t.proxy;
   const adverse=nearStop?t.stop:t.proxy,kind=nearStop?'STOP':'LIQ_MODEL';
   const openCrossed=long?b.open<=adverse:b.open>=adverse;
   const hitAdverse=long?b.low<=adverse:b.high>=adverse;
   const hitTarget=long?b.high>=t.target:b.low<=t.target;
   if(openCrossed){
     // If an opening gap crosses the proxy, conservatively model the full margin loss.
     const gapLiq=long?b.open<=t.proxy:b.open>=t.proxy;
     return {status:gapLiq?'LIQ_MODEL':kind,price:gapLiq?t.proxy:b.open};
   }
   if(hitAdverse)return {status:kind,price:adverse}; // adverse first if both touched
   if(hitTarget)return {status:'TARGET',price:t.target};
   if(b.ts+H-t.entryTime>=E.MAX_HOLD*H)return {status:'TIMEOUT',price:b.close};
   return null;
 }
 function settle(state,a,t,b,exit){
   const gross=t.notional*t.dir*(exit.price/t.entry-1),fee=t.notional*FEE;
   const pnl=exit.status==='LIQ_MODEL'?-t.margin:Math.max(-t.margin,gross-fee);
   t.status=exit.status;t.exit=exit.price;t.exitTime=b.ts+H;t.fee=round(fee,8);t.net=round(pnl,8);t.roi=round(t.net/t.margin*100,8);
   a.balance=round(Math.max(0,a.balance+t.net),8);t.balanceAfter=a.balance;t.accountReturn=(a.balance/START-1)*100;
   a.closed++;t.settleSeq=a.closed;if(t.net>0)a.wins++;if(t.status==='LIQ_MODEL')a.liqs++;
   a.peak=Math.max(a.peak,a.balance);a.maxDrawdown=Math.max(a.maxDrawdown,a.peak>0?(a.peak-a.balance)/a.peak*100:0);
   delete a.open[t.sym];
   if(t.status==='STOP'||t.status==='LIQ_MODEL')a.cooldown[t.sym]=t.exitTime+t.cooldown*H;
   outcome(state.signals[t.signalId],t.account,t.status,t.id);
 }
 function prepare(snapshots,symbols=SYMBOLS){
   const m=new Map();
   for(const sym of symbols){
     const d=snapshots.find(x=>x.sym===sym);
     if(!d||d.error)throw Error(sym+': 데이터 누락 · 기록 중단');
     E.validateBars(d.one,H,200);E.validateBars(d.four,4*H,200);
     m.set(sym,{...d,signals:E.buildSignals(d.one,d.four),index:new Map(d.one.map((b,i)=>[b.ts+H,i]))});
   }
   return m;
 }
 function advance(state,snapshots,now=Date.now(),symbols=SYMBOLS){
   const m=prepare(snapshots,symbols),first=state.cursor+H,end=Math.min(...[...m.values()].map(d=>d.one.at(-1).ts+H));
   if(end<first){state.lastSync=now;return {state,hours:0,newSignals:0};}
   for(const [sym,d] of m){
     const i=d.index.get(first);
     if(i===undefined||i<200||d.four.filter(b=>b.ts+4*H<=first).length<200)throw Error(sym+': 기록 재개에 필요한 과거 마감봉 부족');
   }
   let hours=0,newSignals=0;
   for(let time=first;time<=end;time+=H){
     const batch=new Map();
     for(const [sym,d] of m){
       const i=d.index.get(time),next=d.one[i+1]||d.live;
       if(i===undefined)throw Error(sym+': 시간봉 누락');
       // Leave the hour unprocessed until every coin has the next open. No estimated fills.
       if(!next||next.ts!==time)break;
       batch.set(sym,{d,i,bar:d.one[i],next});
     }
     if(batch.size!==symbols.length)break;
     // Close existing positions first. All symbols settle at the same decision time
     // before new orders compete for available margin.
     for(const key of KEYS){
       const a=state.accounts[key];
       for(const sym of symbols){
         const id=a.open[sym];if(!id)continue;
         const t=state.trades[id],b=batch.get(sym).bar;
         if(b.ts<t.entryTime)continue;
         const ex=decideExit(t,b);if(ex)settle(state,a,t,b,ex);
       }
     }
     const cfg=atDecision(state,time);
     for(const sym of symbols){
       const {d,i,next}=batch.get(sym);
       for(const mode of MODES){
         const sg=(mode==='early'?d.signals.raw:d.signals.confirmed)[i];if(!sg)continue;
         const id=mode+'|'+sym+'|'+time;
         if(state.signals[id])continue; // idempotent replay
         const s={id,mode,sym,time,rawTime:d.one[sg.rawIndex].ts+H,dir:sg.dir,aligned:sg.aligned,bias:sg.bias,level:sg.level,extreme:sg.extreme,atr:sg.atr,close:sg.close,nextOpen:next.open,outcomes:{}};
         state.signals[id]=s;newSignals++;
         for(const lev of LEV)openTrade(state,mode+'-'+lev,s,next,cfg);
       }
     }
     state.cursor=time;hours++;
   }
   state.lastSync=now;
   return {state,hours,newSignals};
 }
 function metrics(state,key){
   const a=state.accounts[key],count=Object.keys(a.open).length;
   return {balance:a.balance,returnPct:(a.balance/START-1)*100,closed:a.closed,wins:a.wins,winRate:a.closed?a.wins/a.closed*100:null,open:count,reserved:reserved(state,a),available:free(state,a),liqs:a.liqs,maxDrawdown:a.maxDrawdown};
 }
 function curve(state,key){
   const trades=Object.values(state.trades).filter(t=>t.account===key&&t.exitTime).sort((a,b)=>a.settleSeq-b.settleSeq);
   return [{time:state.startedAt,balance:START},...trades.map(t=>({time:t.exitTime,balance:t.balanceAfter}))];
 }
 return {H,START,FEE,MAINT,KEYS,MODES,LEV,SYMBOLS,create,config,advance,metrics,curve,decideExit,reserved,free};
});
