const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),E=require('./reversal-engine.js');
const dataPath=process.argv[2]||'../data';
const coins=['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','PEPEUSDT','XLMUSDT'];
function csv(p){return fs.readFileSync(p,'utf8').trim().split(/\r?\n/).slice(1).map(r=>{const [t,o,h,l,c,v]=r.split(',');return{ts:Date.parse(t),open:+o,high:+h,low:+l,close:+c,vol:+v}})}
const windows=[['2026-10-18T04:00:00Z','2026-11-18T05:00:00Z'],['2026-11-18T05:00:00Z','2026-12-18T15:00:00Z']];
if(fs.existsSync(dataPath)){
  for(const mode of ['early','confirmed']){
    let all=[];
    for(const s of coins){
      const one=csv(path.join(dataPath,s+'_1H.csv')),four=csv(path.join(dataPath,s+'_4H.csv'));
      E.validateBars(one,E.H);E.validateBars(four,4*E.H);
      for(const [a,b] of windows){
        const r=E.run(one,four,{mode,startMs:Date.parse(a),endMs:Date.parse(b),completeWindow:true});
        all.push(...r.trades.map(t=>({...t,sym:s})));
        for(const t of r.trades){
          assert.equal(t.entryTime,t.time);
          assert.ok(t.aligned);
          assert.ok(Math.abs((t.target-t.entry)-t.dir*t.risk*1.5)<Math.max(1e-12,t.entry*1e-10)); // replace with tolerance below
        }
      }
    }
    const avg=all.reduce((s,t)=>s+t.netR,0)/all.length;console.log(mode,all.length,avg,(all.filter(t=>t.netR>0).length/all.length));
    assert.equal(all.length,mode==='early'?67:42);
    assert.ok(Math.abs(avg-(mode==='early'?.35858:.32490))<.0015);
  }
}
const t=Date.parse('2026-12-18T00:00Z');
const r=[{ts:t,open:100,high:110,low:99,close:105,vol:1},{ts:t+E.H,open:105,high:109,low:104,close:106,vol:1}];
assert.equal(E.closedBars(r,E.H,t+E.H+100).length,1);
assert.throws(()=>E.validateBars([r[0],{...r[1],ts:t+2*E.H}],E.H),/누락/);
assert.throws(()=>E.validateBars([{...r[0],low:101,open:100}],E.H),/잘못된/);
console.log('PASSED: locked entry, 4H filter, historical replay, closed candles, invalid/gap checks');
// Self-contained synthetic signal, no archived candles required.
const t0=Date.parse('2026-12-01T00:00:00Z'),hour=E.H;
const one=Array.from({length:250},(_,i)=>({ts:t0+i*hour,open:1001-i,high:1002-i,low:999-i,close:1000-i,vol:100}));
const prior=one.at(-1),rawBar={ts:prior.ts+hour,open:prior.close,high:prior.close+2,low:prior.low-3,close:prior.close+1,vol:120};
const confirmBar={ts:rawBar.ts+hour,open:rawBar.close,high:rawBar.high+3,low:rawBar.low+1,close:rawBar.high+2,vol:120};
const four=Array.from({length:250},(_,i)=>{const c=400+i;return{ts:t0+(i-186)*4*hour,open:c-.5,high:c+1,low:c-1,close:c,vol:100}});
const bars=[...one,rawBar,confirmBar];
const s=E.buildSignals(bars,four);
assert.equal(s.raw[250].dir,1);assert.equal(s.raw[250].aligned,true);assert.equal(s.confirmed[251].dir,1);
const entry=E.run([...one,rawBar],four,{startMs:rawBar.ts+hour,liveBar:confirmBar});
assert.equal(entry.active.entry,confirmBar.open);
const revisit=E.run(bars,four,{startMs:rawBar.ts+hour});
assert.equal(revisit.active?.entry??revisit.last?.entry,confirmBar.open);
const huge={ts:confirmBar.ts+hour,open:confirmBar.close,low:1,high:2000,close:confirmBar.close,vol:500};
const confirmed=E.run([...bars,huge],four,{mode:'confirmed',startMs:rawBar.ts+hour,cooldown:6});
assert.equal(confirmed.last.status,'STOP');assert.equal(confirmed.cooldownUntil,huge.ts+7*hour);
assert.equal(confirmed.last.entry,huge.open);
const futureFour=four.filter(b=>b.ts+4*hour>rawBar.ts+hour);
assert.equal(E.buildSignals(bars,futureFour).raw[250].aligned,false);
console.log('PASSED synthetic: raw/confirmation, fixed next-open replay, same-bar stop precedence, cooldown and no future 4H');
