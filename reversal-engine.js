/* Bitget 1H Reversal | read-only research/paper-trade engine. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.ReversalEngine=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const H=3600000, LOOKBACK=12, WARMUP=200, MAX_HOLD=24, ATR_MULT=1.5, TARGET_R=1.5, FEE=.0012;
  const dirText=d=>d===1?'LONG':d===-1?'SHORT':'NEUTRAL';
  function ema(values,p){
    const out=[values[0]],a=2/(p+1);
    for(let i=1;i<values.length;i++)out.push(a*values[i]+(1-a)*out[i-1]);
    return out;
  }
  function features(bars){
    if(!bars.length)return {e20:[],e50:[],hist:[],atr:[],vr:[]};
    const c=bars.map(b=>b.close),e20=ema(c,20),e50=ema(c,50),e12=ema(c,12),e26=ema(c,26);
    const mac=e12.map((v,i)=>v-e26[i]),signal=ema(mac,9),hist=mac.map((v,i)=>v-signal[i]);
    const atr=[],vr=[];
    for(let i=0;i<bars.length;i++){
      const b=bars[i],tr=i===0?b.high-b.low:Math.max(b.high-b.low,Math.abs(b.high-bars[i-1].close),Math.abs(b.low-bars[i-1].close));
      atr.push(i===0?tr:atr[i-1]*13/14+tr/14);
      const prev=bars.slice(Math.max(0,i-20),i);
      const vol=prev.length?prev.reduce((v,x)=>v+x.vol,0)/prev.length:0;
      vr.push(prev.length===20&&vol>0?b.vol/vol:null);
    }
    return {e20,e50,hist,atr,vr};
  }
  function validateBars(bars,step,min=1){
    if(!Array.isArray(bars)||bars.length<min)throw Error('캔들 데이터 부족');
    for(let i=0;i<bars.length;i++){
      const b=bars[i];
      if(![b.ts,b.open,b.high,b.low,b.close,b.vol].every(Number.isFinite)||b.ts%step!==0||b.open<=0||b.close<=0||b.low<=0||b.vol<0||b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close))throw Error('잘못된 캔들 데이터');
      if(i&&b.ts-bars[i-1].ts!==step)throw Error('캔들 누락/중복');
    }
    return bars;
  }
  function parseBars(data,step,min=1){
    return validateBars(data.map(x=>({ts:+x[0],open:+x[1],high:+x[2],low:+x[3],close:+x[4],vol:+x[5]})).sort((a,b)=>a.ts-b.ts),step,min);
  }
  function closedBars(bars,step,now){return bars.filter(b=>b.ts+step<=now);}
  function buildSignals(one,four){
    const f=features(one),g=features(four),bias=Array(one.length).fill(0),raw=Array(one.length).fill(null),confirmed=Array(one.length).fill(null);
    let k=-1;
    for(let i=0;i<one.length;i++){
      const time=one[i].ts+H;
      while(k+1<four.length&&four[k+1].ts+4*H<=time)k++;
      if(k>=0)bias[i]=Math.sign(g.e20[k]-g.e50[k]);
      if(i<LOOKBACK)continue;
      const b=one[i],p=one.slice(i-LOOKBACK,i),lo=Math.min(...p.map(x=>x.low)),hi=Math.max(...p.map(x=>x.high));
      let bear=0,bull=0;
      for(let j=i-LOOKBACK;j<i;j++){
        if(f.e20[j]<f.e50[j])bear++;
        if(f.e20[j]>f.e50[j])bull++;
      }
      if(!(b.high>b.low))continue;
      const pos=(b.close-b.low)/(b.high-b.low);
      const long=bear>=6&&b.low<lo&&b.close>lo&&pos>=.6;
      const short=bull>=6&&b.high>hi&&b.close<hi&&pos<=.4;
      if(long||short){
        const dir=long?1:-1;
        raw[i]={i,rawIndex:i,dir,time,kind:'early',level:long?lo:hi,extreme:long?b.low:b.high,trigger:long?b.high:b.low,priorOpposite:long?bear:bull,closePosition:pos,aligned:bias[i]===dir,bias:bias[i],atr:f.atr[i],close:b.close};
      }
    }
    // Exactly the backtested confirmation: within 3 completed 1H bars, no further sweep
    // beyond the original extreme, close past the far side, MACD histogram improving.
    for(let i=0;i<one.length;i++){
      const s=raw[i];if(!s)continue;
      for(let j=i+1;j<=i+3&&j<one.length;j++){
        const b=one[j],d=s.dir;
        if(d===1?b.low<s.extreme:b.high>s.extreme)break;
        if((d===1?b.close>s.trigger:b.close<s.trigger)&&d*(f.hist[j]-f.hist[j-1])>0){
          confirmed[j]={...s,i:j,time:b.ts+H,kind:'confirmed',aligned:bias[j]===d,bias:bias[j],atr:f.atr[j],close:b.close};
          break;
        }
      }
    }
    return {f,g,bias,raw,confirmed};
  }
  // Nearest already-confirmed 2-left/2-right swing level from the prior 48 hourly bars.
  // It is informational only; no future candle is used or a target manufactured.
  function structuralRoom(one,i,entry,dir,risk){
    const levels=[];
    for(let j=Math.max(2,i-48);j<=i-2;j++){
      const b=one[j],ne=[one[j-2],one[j-1],one[j+1],one[j+2]];
      if(dir===1&&b.high>entry&&ne.every(x=>b.high>=x.high))levels.push(b.high);
      if(dir===-1&&b.low<entry&&ne.every(x=>b.low<=x.low))levels.push(b.low);
    }
    if(!levels.length)return null;
    const level=dir===1?Math.min(...levels):Math.max(...levels);
    return {level,rr:Math.abs(level-entry)/risk};
  }
  function tradeFrom(s,bar,one){
    const entry=bar.open,risk=s.atr*ATR_MULT;
    if(!(entry>0&&risk>0))return null;
    const stop=entry-s.dir*risk,target=entry+s.dir*risk*TARGET_R;
    if(!(stop>0&&target>0))return null;
    return {...s,entryTime:bar.ts,entry,stop,target,risk,structure:structuralRoom(one,s.i,entry,s.dir,risk),status:'OPEN'};
  }
  function settle(t,b,result,exit){
    return {...t,status:result,exit,exitTime:b.ts+H,netR:(t.dir*(exit-t.entry)-FEE*t.entry)/t.risk};
  }
  function run(one,four,opts={}){
    const {mode='early',cooldown=0,startMs=one[Math.min(WARMUP,one.length-1)]?.ts+H,endMs=Infinity,completeWindow=false,liveBar=null}=opts;
    const sig=buildSignals(one,four),selected=mode==='confirmed'?sig.confirmed:sig.raw;
    let pending=null,active=null,last=null,cooldownUntil=0,blocked=null;
    const trades=[];
    for(let i=0;i<one.length;i++){
      const b=one[i],time=b.ts+H;
      if(pending&&b.ts===pending.time){
        active=tradeFrom(pending,b,one);pending=null;
      }
      if(active){
        const stop=active.dir===1?b.low<=active.stop:b.high>=active.stop;
        const target=active.dir===1?b.high>=active.target:b.low<=active.target;
        if(stop||target||time-active.entryTime>=MAX_HOLD*H){
          const result=stop?'STOP':target?'TARGET':'TIMEOUT';
          last=settle(active,b,result,stop?active.stop:target?active.target:b.close);
          if(stop)cooldownUntil=time+cooldown*H;
          trades.push(last);active=null;
        }
      }
      const s=selected[i];
      if(!s||!s.aligned||time<startMs||time>endMs||(completeWindow&&time+MAX_HOLD*H>endMs))continue;
      if(active||pending)continue;
      if(time<cooldownUntil){blocked=s;continue;}
      pending=s;
    }
    if(pending&&liveBar&&liveBar.ts===pending.time){
      active=tradeFrom(pending,liveBar,one);pending=null;
    }
    return {...sig,trades,active,pending,last,cooldownUntil,blocked};
  }
  function confirmationState(one,result,t){
    if(!t)return null;
    const original=result.raw[t.rawIndex];if(!original)return null;
    let confirmation=null,invalid=false,ret= false;
    for(let j=t.rawIndex+1;j<=t.rawIndex+3&&j<one.length;j++){
      const b=one[j];
      if(t.dir===1?b.low<original.extreme:b.high>original.extreme){invalid=true;break;}
      if((t.dir===1?b.close>original.trigger:b.close<original.trigger)&&t.dir*(result.f.hist[j]-result.f.hist[j-1])>0){confirmation=j;break;}
    }
    // Observational retest of the confirmed sweep boundary, not the tested BOS12 strategy.
    if(confirmation!==null){
      const level=original.trigger,tol=.3*result.f.atr[confirmation];
      for(let j=confirmation+1;j<=confirmation+6&&j<one.length;j++){
        const b=one[j];
        if(t.dir===1?b.close<level-tol:b.close>level+tol)break;
        if(t.dir===1?(b.low<=level+tol&&b.close>level&&b.close>b.open):(b.high>=level-tol&&b.close<level&&b.close<b.open)){ret=true;break;}
      }
    }
    return {confirmation,invalid,retest:ret,expired:confirmation===null&&one.length-1>=t.rawIndex+3};
  }
  return {H,LOOKBACK,WARMUP,MAX_HOLD,ATR_MULT,TARGET_R,FEE,dirText,ema,features,parseBars,validateBars,closedBars,buildSignals,structuralRoom,run,confirmationState};
});
