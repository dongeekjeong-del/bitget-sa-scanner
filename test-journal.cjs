const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const E=require('./reversal-engine.js'),J=require('./journal-engine.js'),H=J.H;
const t0=Date.parse('2026-12-01T00:00:00Z');
const prior=Array.from({length:250},(_,i)=>({ts:t0+i*H,open:1001-i,high:1002-i,low:999-i,close:1000-i,vol:100}));
const p=prior.at(-1),raw={ts:p.ts+H,open:p.close,high:p.close+2,low:p.low-3,close:p.close+1,vol:120};
const confirm={ts:raw.ts+H,open:raw.close,high:raw.high+3,low:raw.low+1,close:raw.high+2,vol:120};
const next={ts:confirm.ts+H,open:confirm.close,high:confirm.close+30,low:confirm.close-1,close:confirm.close+20,vol:100};
const live={ts:next.ts+H,open:next.close,high:next.close+1,low:next.close-1,close:next.close,vol:100};
const four=Array.from({length:250},(_,i)=>{const c=400+i;return{ts:t0+(i-186)*4*H,open:c-.5,high:c+1,low:c-1,close:c,vol:100}});
const sym='BTCUSDT',s0=()=>J.create(raw.ts+H-1),snap=(one,live,sym2=sym)=>({sym:sym2,one,four,live});
const a=s0();
let r=J.advance(a,[snap([...prior,raw],confirm)],raw.ts+H,[sym]);
assert.equal(r.newSignals,1);assert.equal(Object.keys(a.trades).length,2);assert.equal(J.metrics(a,'early-10').reserved,100);assert.equal(J.metrics(a,'early-20').reserved,100);
const early10=Object.values(a.trades).find(t=>t.account==='early-10'),early20=Object.values(a.trades).find(t=>t.account==='early-20');
assert.equal(early10.notional,1000);assert.equal(early20.notional,2000);assert.equal(early10.entry,confirm.open);
r=J.advance(a,[snap([...prior,raw,confirm,next],live)],next.ts+H,[sym]);
assert.equal(r.newSignals,1);assert.equal(Object.keys(a.trades).length,4);
for(const key of J.KEYS){const m=J.metrics(a,key);assert.equal(m.closed,1);assert.equal(m.wins,1);assert.equal(m.open,0);assert.ok(m.balance>1000);assert.equal(J.curve(a,key).at(-1).balance,m.balance);}
for(const mode of J.MODES){const x=J.metrics(a,mode+'-10'),y=J.metrics(a,mode+'-20');assert.ok(Math.abs(y.returnPct-x.returnPct*2)<1e-7);}
assert.equal(J.advance(a,[snap([...prior,raw,confirm,next],live)],next.ts+H,[sym]).newSignals,0);
const b=s0();J.advance(b,[snap([...prior,raw,confirm,next],live)],next.ts+H,[sym]);
assert.deepEqual(a.trades,b.trades);assert.deepEqual(a.accounts,b.accounts);
const both={...next,high:2000,low:1,open:early10.entry};assert.equal(J.decideExit(early10,both).status,'STOP');
const wide={...early20,stop:early20.entry*.8};assert.equal(J.decideExit(wide,both).status,'LIQ_MODEL');
const noNext=s0();assert.equal(J.advance(noNext,[snap([...prior,raw],null)],raw.ts+H,[sym]).hours,0);assert.equal(Object.keys(noNext.signals).length,0);
const highMargin=s0();J.config(highMargin,{marginPct:100,cooldown:0},highMargin.startedAt);
J.advance(highMargin,[snap([...prior,raw],confirm),snap([...prior,raw],confirm,'ETHUSDT')],raw.ts+H,[sym,'ETHUSDT']);
assert.equal(Object.keys(highMargin.trades).length,2);
assert.equal(highMargin.signals['early|ETHUSDT|'+(raw.ts+H)].outcomes['early-10'].status,'SKIP_MARGIN');
const configChange=s0();J.config(configChange,{marginPct:20,cooldown:6},confirm.ts+H-1);
J.advance(configChange,[snap([...prior,raw,confirm],next)],confirm.ts+H,[sym]);
assert.equal(Object.values(configChange.trades).find(t=>t.account==='early-10').margin,100);
assert.ok(Object.values(configChange.trades).find(t=>t.account==='confirmed-10').margin>=200);
assert.throws(()=>J.advance(s0(),[],raw.ts+H,[sym]),/데이터 누락/);
console.log('PASS synthetic: four independent accounts, fixed margin/notional, 10x/20x proportional first PnL, next open, chronological catch-up, duplicate prevention, no-next-open gate, adverse first, liquidation proxy, insufficient margin, prospective settings, missing data');
const folder=process.argv[2];
if(folder&&fs.existsSync(folder)){
 function csv(p){return fs.readFileSync(p,'utf8').trim().split(/\r?\n/).slice(1).map(r=>{const [t,o,h,l,c,v]=r.split(',');return{ts:Date.parse(t),open:+o,high:+h,low:+l,close:+c,vol:+v}});}
 const data=J.SYMBOLS.map(sym=>({sym,one:csv(path.join(folder,sym+'_1H.csv')),four:csv(path.join(folder,sym+'_4H.csv')),live:null}));
 const start=Date.parse('2026-10-18T04:00Z'),mid=Date.parse('2026-11-18T05:00Z');
 const all=J.create(start);J.advance(all,data,Date.now());
 const chunks=J.create(start);
 const cut=data.map(d=>({...d,one:d.one.filter(b=>b.ts+H<=mid),four:d.four.filter(b=>b.ts+4*H<=mid),live:d.one.find(b=>b.ts===mid)}));
 J.advance(chunks,cut,mid);J.advance(chunks,data,Date.now());
 assert.deepEqual(all.accounts,chunks.accounts);assert.deepEqual(all.trades,chunks.trades);assert.deepEqual(all.signals,chunks.signals);
 for(const key of J.KEYS){const m=J.metrics(all,key);assert.ok(m.balance>=0&&m.available>=0);assert.equal(J.curve(all,key).at(-1).balance,m.balance);console.log(key,{...m,balance:+m.balance.toFixed(2),returnPct:+m.returnPct.toFixed(2)});}
 console.log('PASS archived six-coin chronological one-pass equals split catch-up; signals',Object.keys(all.signals).length,'paper trades',Object.keys(all.trades).length);
}
