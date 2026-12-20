/* Local isolated forward-paper ledger. No account or order endpoints. */
(function(root){
 'use strict';
 const E=root.ReversalEngine,J=root.PersonalEngine,{M,H}=J;
 const DB='bitget-personal-pullback-v1',BASE='https://api.bitget.com/api/v2/mix/market/',steps={'5m':M,'1H':H,'4H':4*H};let dbPromise;
 function openDB(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
   const req=indexedDB.open(DB,1);
   req.onupgradeneeded=()=>req.result.createObjectStore('ledger');
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error('저장소 연결 실패'));
   req.onblocked=()=>reject(Error('다른 탭의 저장소 연결 확인'));
  });return dbPromise;
 }
 async function txn(fn){
  const db=await openDB();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('ledger','readwrite'),store=tx.objectStore('ledger'),req=store.get('active');let result,err;
   req.onsuccess=()=>{try{const s=req.result||J.create();if(s.schema!==1)throw Error('지원하지 않는 저장 버전');result=fn(s);store.put(s,'active');}catch(e){err=e;tx.abort();}};
   tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(err||tx.error||Error('기록 저장 실패'));tx.onerror=()=>{};
  });
 }
 const state=()=>txn(s=>s);
 async function request(sym,tf,end=null){
  const history=end!==null,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{
   const q={symbol:sym,productType:'USDT-FUTURES',granularity:tf,limit:history?'200':'500'};
   if(history)q.endTime=String(end);
   const response=await fetch(BASE+(history?'history-candles':'candles')+'?'+new URLSearchParams(q),{cache:'no-store',signal:controller.signal}),data=await response.json();
   if(!response.ok||data.code!=='00000')throw Error(sym+' '+tf+': '+(data.msg||response.status));
   if(!Array.isArray(data.data)||!data.data.length)throw Error(sym+' '+tf+' 캔들 없음');
   return {bars:E.parseBars(data.data,steps[tf],history?1:350),server:+data.requestTime};
  }finally{clearTimeout(timer);}
 }
 async function extend(sym,tf,bars,want,progress){
  let out=bars;
  for(let i=0;out[0].ts>want&&i<26;i++){
   progress(sym+' '+tf+' 이전 완료 봉 보완 중');
   const first=out[0].ts,old=(await request(sym,tf,first)).bars.filter(b=>b.ts<first);
   if(!old.length||old.at(-1).ts+steps[tf]!==first)throw Error(sym+' '+tf+' 과거 봉 불연속');
   out=[...old,...out];await new Promise(r=>setTimeout(r,110));
  }
  if(out[0].ts>want)throw Error(sym+' '+tf+' 지표 준비 / 복구 데이터 부족');
  return E.validateBars(out,steps[tf],350);
 }
 async function fetchCoin(sym,cursor,progress){
  const [m,h,f]=await Promise.all([request(sym,'5m'),request(sym,'1H'),request(sym,'4H')]);
  if(![m.server,h.server,f.server].every(Number.isFinite))throw Error(sym+' 서버 시각 없음');
  const now=Math.min(m.server,h.server,f.server)-2000;
  if(Math.abs(Date.now()-now)>60000)throw Error(sym+' API 시각 지연');
  let five=E.closedBars(m.bars,M,now),one=E.closedBars(h.bars,H,now),four=E.closedBars(f.bars,4*H,now);
  for(const [tf,bars] of [['5m',five],['1H',one],['4H',four]])if(bars.length<350||bars.at(-1).ts+steps[tf]!==Math.floor(now/steps[tf])*steps[tf])throw Error(sym+' '+tf+' 최신 완료 봉 누락');
  const pivot=Math.min(cursor,five.at(-1).ts+M),want5=pivot-J.WARM5*M,want1=Math.floor(pivot/H)*H-210*H,want4=Math.floor(pivot/(4*H))*4*H-210*4*H;
  if(five[0].ts>want5)five=await extend(sym,'5m',five,want5,progress);
  if(one[0].ts>want1)one=await extend(sym,'1H',one,want1,progress);
  if(four[0].ts>want4)four=await extend(sym,'4H',four,want4,progress);
  const result=J.scan(five,one,four);
  return {sym,five,result,latest:result.frames.at(-1),live:m.bars.find(b=>b.ts===five.at(-1).ts+M&&b.ts<=now)||null,now};
 }
 async function sync(progress=()=>{}){
  const initial=await state(),snapshots=[];
  if(J.SYMBOLS.some(sym=>Date.now()-initial.coins[sym].cursor>14*24*H))throw Error('14일 이상 미조회 · 누락 방지를 위해 자동 기록 보류. 기존 CSV/JSON 보관 가능.');
  for(let i=0;i<J.SYMBOLS.length;i+=2){
   const group=J.SYMBOLS.slice(i,i+2);progress(group.join(' · ')+' 완료 봉 조회 중');
   snapshots.push(...await Promise.all(group.map(sym=>fetchCoin(sym,initial.coins[sym].cursor,progress))));
  }
  const saved=await txn(s=>{for(const x of snapshots)J.advanceCoin(s,x.sym,x.five,x.result);return s;});
  return {saved,snapshots};
 }
 root.PersonalStorage={state,sync};
})(globalThis);
