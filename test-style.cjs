'use strict';
const assert=require('assert/strict'),E=require('./style-engine.js');
const t=Date.parse('2026-01-01T00:00:00Z'),p={trigger:100,e1:100,e2:99.7,e3:99.4,stop:99,atr:2,risk:1,targets:[101.5,102.5,103.5]},s={method:'trend',dir:1,time:t+E.M,i:0,plan:p,close:100,d1:1,d4:1};
function b(i,o,h,l,c){return {ts:t+i*E.M,open:o,high:h,low:l,close:c,vol:100};}
const x=E.replay([b(0,99.5,100,99,100),b(1,100,102,98,101)], [s])[0];assert.equal(x.status,'STOP');assert(Math.abs(x.netR+1.12)<1e-8);
assert.equal(E.replay([b(0,99.5,100,99,100),b(1,102,103,101,102)], [s])[0].status,'SKIP CHASE/RISK');
assert.equal(E.replay([b(0,99.5,100,99,100)], [s])[0].status,'PENDING');
console.log('STYLE causal and paper model checks OK');
