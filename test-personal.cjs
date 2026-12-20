'use strict';
const assert=require('assert/strict'),fs=require('fs'),J=require('./personal-engine.js');
const {M,H}=J,t=Date.parse('2026-12-18T00:00Z');
const bar=(i,o=100,h=102,l=99,c=100)=>({ts:t+i*M,open:o,high:h,low:l,close:c,vol:10});
const s={time:t,i:0,dir:1,close:100,ema:100,nearAtr:1,plan:{trigger:100,e1:100,e2:99.85,e3:99.7,stop:99.5,risk:.5,atr:1}};
const enter=J.entry(s,bar(0),8);
assert.equal(enter.status,'OPEN');assert.equal(enter.target,101);
assert.equal(J.entry(s,bar(0,99.80,101,99,100),8).status,'SKIP COST');
assert.equal(J.entry(s,bar(0,103,104,102,103),6).status,'SKIP RISK / CHASE');
assert.equal(J.settle(enter,bar(0)).status,'STOP');
assert.equal(J.settle(enter,bar(0,98,99,97,98)).exit,98);
assert.equal(J.settle(enter,bar(23,100,100.1,99.9,100)).status,'TIMEOUT');
const state=J.create(t-M),sym=J.SYMBOLS[0],data=[bar(-1,100,100.4,99.8,100),bar(0,100,102,99.8,101)],r={frames:[{time:t}],candidates:[s]};
J.advanceCoin(state,sym,data,r);assert.equal(state.trades.length,2);assert.equal(state.trades[0].status,'TP');assert.equal(J.metrics(state,6).n,1);
const copy=JSON.stringify(state);J.advanceCoin(state,sym,data,r);assert.equal(JSON.stringify(state),copy);
const split=J.create(t-M);J.advanceCoin(split,sym,data.slice(0,1),r);J.advanceCoin(split,sym,data,r);assert.deepEqual(split,state);
const short={...s,dir:-1,plan:{...s.plan,stop:100.5,e2:100.15,e3:100.3}};
assert.equal(J.entry(short,bar(0),8).target,99);
console.log('PASS: entry, fee gate, chase, SL-first, gap, timeout, SHORT, deterministic catch-up and duplicate prevention');
if(process.argv[2]){
 const root=process.argv[2],archive=JSON.parse(fs.readFileSync(root+'/review/pullback_grid_trades.json','utf8'));
 const csv=p=>fs.readFileSync(p,'utf8').trim().split(/\r?\n/).slice(1).map(l=>{const [t,o,h,lo,c,v]=l.split(',');return {ts:Date.parse(t),open:+o,high:+h,low:+lo,close:+c,vol:+v}});
 const from=Date.parse('2026-10-18T04:00Z'),end=Date.parse('2026-12-18T14:00Z');
 for(const sym of J.SYMBOLS){
  const five=csv(root+'/mtf_backtest/data5/'+sym+'_5m.csv').filter(b=>b.ts+M<=end),one=csv(root+'/data/'+sym+'_1H.csv'),four=csv(root+'/data/'+sym+'_4H.csv'),a=J.scan(five,one,four);
  const cut=Math.floor(five.length/2),p=J.scan(five.slice(0,cut),one,four);
  assert.deepEqual(p.candidates,a.candidates.filter(s=>s.i<cut));
  for(const mult of J.CONFIGS){
   const key='cross|ema|2|'+mult,expected=archive[key].filter(t=>t.sym===sym);
   const fields=t=>[t.entryTime,t.exitTime,t.entry,t.stop,t.target,t.netR,t.netPct];
   assert.deepEqual(J.replay(five,a.candidates,mult,from).map(fields),expected.map(fields),sym+' '+mult);
  }console.log('Archive parity:',sym);
 }
}
