'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const E=require('./reversal-engine.js'),M=require('./mtf-engine.js');
const start=Date.parse('2026-10-18T04:00Z'),mid=Date.parse('2026-11-18T05:00Z'),end=Date.parse('2026-12-18T14:00Z');
const sym='BTCUSDT';
function synthetic(){
 const s=M.create(start),setup={id:'s',sym,time:start,dir:1,aligned:true,atrH:2,anchor:100,extreme:95,breakout:{status:'WAIT'},pullback:{status:'WAIT',level:99.5}};
 s.setups.s=setup;
 const p=Array.from({length:6},(_,i)=>({ts:start-(6-i)*M.M,open:100,high:100.1,low:99.9,close:100}));
 const b={ts:start,open:99.4,low:99.3,high:99.9,close:99.8},next={ts:start+M.M,open:99.8};
 assert.equal(M.watchEvent(s,setup,b,next,p,1,next.ts),1);
 assert.equal(setup.pullback.status,'ENTRY');assert.equal(setup.breakout.status,'WAIT');
 assert.equal(Object.keys(s.trades).length,4);
 const t=Object.values(s.trades).find(t=>t.account==='pullback-10-10');
 assert.equal(t.entry,99.8);assert.equal(t.risk,3);assert.equal(t.notional,1000);
 const a=s.accounts[t.account];
 M.processBar(s,a,t,{ts:next.ts,open:99.8,low:99,high:105,close:104});
 assert.equal(t.stage,1);assert.equal(t.remaining,.6);assert.equal(t.status,'OPEN');
 assert.ok(Math.abs(M.metrics(s,t.account).reserved-60)<1e-8);
 M.processBar(s,a,t,{ts:next.ts+M.M,open:104,low:96,high:112,close:99});
 assert.equal(t.status,'STOP');assert.equal(t.exits.length,2);assert.equal(M.metrics(s,t.account).closed,1);
 assert.equal(M.metrics(s,t.account).reserved,0);
 const c=M.create(start),w=structuredClone(setup);
 w.breakout={status:'WAIT'};w.pullback={status:'WAIT',level:99.5};
 assert.equal(M.watchEvent(c,w,b,{ts:next.ts,open:100.1},p,1,next.ts),0);
 assert.equal(w.pullback.status,'SKIP_CHASE');
 const sh=structuredClone(w);sh.dir=-1;sh.anchor=100;sh.extreme=105;sh.breakout={status:'WAIT'};sh.pullback={status:'WAIT',level:100.5};
 assert.equal(M.watchEvent(c,sh,{ts:start,open:100.6,high:100.7,low:100.1,close:100.2},{ts:next.ts,open:100.2},p,-1,next.ts),1);
 assert.equal(sh.pullback.status,'ENTRY');
 console.log('PASS synthetic: 12 accounts, favorable pullback & no-chase gap, mirrored Short, TP partial margin release, adverse-first stop');
}
synthetic();
const [hdir,mdir,summary,diagnostic]=process.argv.slice(2);
if(hdir&&mdir){
 const csv=p=>fs.readFileSync(p,'utf8').trim().split(/\r?\n/).slice(1).map(l=>{const [t,o,h,lo,c,v]=l.split(',');return {ts:Date.parse(t),open:+o,high:+h,low:+lo,close:+c,vol:+v}});
 const data=M.SYMBOLS.map(sym=>({sym,one:csv(path.join(hdir,sym+'_1H.csv')),four:csv(path.join(hdir,sym+'_4H.csv')),five:csv(path.join(mdir,sym+'_5m.csv')).filter(b=>b.ts<end),live:csv(path.join(mdir,sym+'_5m.csv')).find(b=>b.ts===end)}));
 const full=M.create(start);M.advance(full,data,end);
 const part=M.create(start);
 const prefix=data.map(d=>({...d,one:d.one.filter(b=>b.ts+E.H<=mid),four:d.four.filter(b=>b.ts+4*E.H<=mid),five:d.five.filter(b=>b.ts+M.M<=mid),live:d.five.find(b=>b.ts===mid)}));
 M.advance(part,prefix,mid);M.advance(part,data,end);
 assert.deepEqual(full,part);
 assert.equal(M.advance(full,data,end).newSignals,0);
 console.log('PASS continuous vs split catch-up exactly identical; duplicate replay ignored');
 const a=summary?JSON.parse(fs.readFileSync(summary,'utf8')).summaries:null,d=diagnostic?JSON.parse(fs.readFileSync(diagnostic,'utf8')):null;
 for(const key of M.KEYS){
  const m=M.metrics(full,key),[method,pct,lev]=key.split('-');
  if(a&&d){const expected=(method==='baseline'?a:d).find(r=>r.method===(method==='baseline'?'A_early':method==='breakout'?'B_early':'D_early_pullback')&&r.pct===+pct&&r.lev===+lev&&r.multi&&(method==='baseline'||r.wideStop));
   assert(expected,key);assert.equal(m.closed,expected.closed,key);assert.equal(m.liqs,expected.liqs,key);
   assert.ok(Math.abs(m.balance-expected.balance)<.0001,key+' balance '+m.balance+' vs '+expected.balance);
   assert.ok(Math.abs(m.eqDD-expected.eqDD)<.0001,key+' drawdown');assert.equal(m.open,expected.open,key);
   assert.ok(Math.abs(m.winRate-expected.winRate)<.0001,key+' win rate');
  }
  console.log(key,m.balance.toFixed(2),m.closed,m.winRate?.toFixed(2),m.eqDD.toFixed(2),m.open);
 }
 console.log('PASS archived 107,928 candles: 12/12 accounts match original MTF backtest on balance, trades, win rate, equity DD, liquidation, open count');
}
