/* Independent IndexedDB ledger and 5M/1H/4H public Bitget catch-up. */
(function(root){
 'use strict';
 const E=root.ReversalEngine,J=root.MtfEngine,{M,H}=J;
 const DB='bitget-mtf-paper-journal-v1',STORE='ledger',ID='active',BASE='https://api.bitget.com/api/v2/mix/market/',MAX_AGE=14*24*H;
 const step={'5m':M,'1H':H,'4H':4*H};let dbPromise;
 function openDB(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
   try{
    const req=indexedDB.open(DB,1);
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE);};
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error('MTF 저장소 연결 실패'));
    req.onblocked=()=>reject(Error('다른 탭의 MTF 저장소 연결을 확인하세요.'));
   }catch(e){reject(e);}
  });
  return dbPromise;
 }
 async function transact(fn){
  const db=await openDB();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),req=store.get(ID);let result,err;
   req.onsuccess=()=>{try{const s=req.result||J.create();if(s.schema!==1)throw Error('지원하지 않는 MTF 기록 버전');result=fn(s);store.put(s,ID);}catch(e){err=e;tx.abort();}};
   tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(err||tx.error||Error('MTF 저장 실패'));tx.onerror=()=>{};
  });
 }
 const state=()=>transact(s=>s);
 async function request(sym,tf,end=null){
  const history=end!==null,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{
   const q={symbol:sym,productType:'USDT-FUTURES',granularity:tf,limit:history?'200':'500'};if(history)q.endTime=String(end);
   const response=await fetch(BASE+(history?'history-candles':'candles')+'?'+new URLSearchParams(q),{cache:'no-store',signal:controller.signal});
   const data=await response.json();
   if(!response.ok||data.code!=='00000')throw Error(sym+' '+tf+': '+(data.msg||response.status));
   if(!Array.isArray(data.data)||!data.data.length)throw Error(sym+' '+tf+' 캔들 없음');
   return {bars:E.parseBars(data.data,step[tf],history?1:350),server:+data.requestTime};
  }finally{clearTimeout(timer);}
 }
 async function fetchSymbol(sym){
  const [m,h,f]=await Promise.all([request(sym,'5m'),request(sym,'1H'),request(sym,'4H')]);
  if(![m.server,h.server,f.server].every(Number.isFinite))throw Error(sym+': 서버 시각 없음');
  const now=Math.min(m.server,h.server,f.server)-2000;
  if(Math.abs(Date.now()-now)>10*60*1000)throw Error(sym+': API 시각 지연');
  const five=E.closedBars(m.bars,M,now),one=E.closedBars(h.bars,H,now),four=E.closedBars(f.bars,4*H,now);
  for(const [tf,bars] of [['5m',five],['1H',one],['4H',four]]){
   if(bars.length<350||bars.at(-1).ts+step[tf]<Math.floor(now/step[tf])*step[tf])throw Error(sym+' '+tf+': 최신 마감봉 누락');
  }
  return {sym,five,one,four,live:m.bars.find(b=>b.ts===five.at(-1).ts+M&&b.ts<=now)||null,now};
 }
 async function extend(sym,tf,bars,want,progress){
  let out=bars;
  for(let page=0;out[0].ts>want&&page<24;page++){
   progress(sym+' '+tf+' 과거 기록 보완 중');
   const first=out[0].ts,old=(await request(sym,tf,first)).bars.filter(b=>b.ts<first);
   if(!old.length||old.at(-1).ts+step[tf]!==first)throw Error(sym+' '+tf+': 과거 캔들 연속성 불일치');
   out=[...old,...out];await new Promise(r=>setTimeout(r,110));
  }
  if(out[0].ts>want)throw Error(sym+' '+tf+': 자동 복구 데이터 부족');
  E.validateBars(out,step[tf],350);return out;
 }
 async function sync(progress=()=>{}){
  const initial=await state();
  if(Date.now()-initial.cursor>MAX_AGE)throw Error('마지막 처리 시점이 14일 이상 경과했습니다. 기록 누락 방지를 위해 자동 처리를 보류합니다. JSON 백업 가능.');
  const snapshots=[];
  for(let i=0;i<J.SYMBOLS.length;i+=2){
   const group=J.SYMBOLS.slice(i,i+2);progress('Bitget '+group.join(' · ')+' · 5M / 1H / 4H 조회 중');
   snapshots.push(...await Promise.all(group.map(sym=>fetchSymbol(sym))));
  }
  const want5=initial.cursor-12*M,want1=Math.floor(initial.cursor/H)*H-210*H,want4=Math.floor(initial.cursor/(4*H))*4*H-210*4*H;
  const all=[];
  for(let i=0;i<snapshots.length;i+=2){
   all.push(...await Promise.all(snapshots.slice(i,i+2).map(async d=>({...d,
    five:d.five[0].ts>want5?await extend(d.sym,'5m',d.five,want5,progress):d.five,
    one:d.one[0].ts>want1?await extend(d.sym,'1H',d.one,want1,progress):d.one,
    four:d.four[0].ts>want4?await extend(d.sym,'4H',d.four,want4,progress):d.four
   }))));
  }
  // Network fetch is outside the transaction; latest cursor is read inside it.
  // Multiple tabs serialize and cannot duplicate a signal or overwrite history.
  return transact(s=>J.advance(s,all,Math.min(...all.map(d=>d.now))));
 }
 root.MtfStorage={state,sync};
})(globalThis);
