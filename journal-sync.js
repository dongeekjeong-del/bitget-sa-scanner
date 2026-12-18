/* IndexedDB storage + public Bitget candle catch-up shared by Reversal and Journal. */
(function(root){
 'use strict';
 const E=root.ReversalEngine,J=root.JournalEngine,H=E.H;
 const DB='bitget-reversal-journal-v1',STORE='ledger',ID='active',BASE='https://api.bitget.com/api/v2/mix/market/';
 let dbPromise;
 function openDB(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
   try{
    const req=indexedDB.open(DB,1);
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE);};
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error('IndexedDB 연결 실패'));req.onblocked=()=>reject(Error('Journal 저장소가 다른 탭에서 열려 있습니다.'));
   }catch(e){reject(e);}
  });
  return dbPromise;
 }
 async function transact(mutator){
  const db=await openDB();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),req=store.get(ID);let result,err;
   req.onsuccess=()=>{try{const s=req.result||J.create();if(s.schema!==1)throw Error('지원하지 않는 기록 버전');result=mutator(s);store.put(s,ID);}catch(e){err=e;tx.abort();}};
   tx.oncomplete=()=>resolve(result);
   tx.onabort=()=>reject(err||tx.error||Error('Journal 저장 실패'));
   tx.onerror=()=>{};
  });
 }
 const state=()=>transact(s=>s);
 const settings=p=>transact(s=>J.config(s,p));
 async function request(sym,tf,historyEnd=null){
  const history=historyEnd!==null,step=tf==='1H'?H:4*H,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18000);
  try{
   const params={symbol:sym,productType:'USDT-FUTURES',granularity:tf,limit:history?'200':'500'};
   if(history)params.endTime=String(historyEnd);
   const res=await fetch(BASE+(history?'history-candles':'candles')+'?'+new URLSearchParams(params),{cache:'no-store',signal:controller.signal});
   const j=await res.json();if(!res.ok||j.code!=='00000')throw Error(sym+' '+tf+': '+(j.msg||res.status));
   if(!Array.isArray(j.data)||!j.data.length)throw Error(sym+' '+tf+': 과거 데이터 없음');
   const bars=E.parseBars(j.data,step,history?1:350);
   return {bars,server:+j.requestTime};
  }finally{clearTimeout(timer);}
 }
 async function fetchSymbol(sym){
  const [a,b]=await Promise.all([request(sym,'1H'),request(sym,'4H')]);
  if(!Number.isFinite(a.server)||!Number.isFinite(b.server))throw Error('API 서버 시각 누락');
  const now=Math.min(a.server,b.server)-2000;
  if(Math.abs(Date.now()-now)>10*60*1000)throw Error('API 시각 지연');
  const one=E.closedBars(a.bars,H,now),four=E.closedBars(b.bars,4*H,now);
  if(one.length<350||four.length<350||one.at(-1).ts+H<Math.floor(now/H)*H||four.at(-1).ts+4*H<Math.floor(now/(4*H))*4*H)throw Error(sym+': 최신 마감봉 누락');
  return {sym,one,four,now,live:a.bars.find(b=>b.ts===one.at(-1).ts+H&&b.ts<=now)||null};
 }
 async function fetchSnapshots(progress=()=>{}){
  const all=[];
  for(let i=0;i<J.SYMBOLS.length;i+=2){
   const group=J.SYMBOLS.slice(i,i+2);progress('Bitget '+group.join(' · ')+' 조회 중');
   all.push(...await Promise.all(group.map(sym=>fetchSymbol(sym).catch(e=>({sym,error:e.message})))));
  }
  return all;
 }
 async function extend(sym,tf,bars,want,progress){
   const step=tf==='1H'?H:4*H;let out=bars;
   for(let page=0;out[0].ts>want&&page<20;page++){
    progress(sym+' '+tf+' 과거 기록 보완 중');
    const first=out[0].ts,old=(await request(sym,tf,first)).bars.filter(b=>b.ts<first);
    if(!old.length||old.at(-1).ts+step!==first)throw Error(sym+' '+tf+': 과거 캔들 연결 불가');
    out=[...old,...out];
    await new Promise(r=>setTimeout(r,100));
   }
   if(out[0].ts>want)throw Error(sym+' '+tf+': 복구 가능 기간 초과');
   E.validateBars(out,step,350);return out;
 }
 async function sync(snapshots,progress=()=>{}){
  const initial=await state();
  const error=snapshots.find(x=>x.error);if(error)throw Error(error.sym+' API 오류: '+error.error+' · 전체 계좌 시간순 처리 일시 중단');
  if(Date.now()-initial.cursor>90*24*H)throw Error('마지막 기록이 90일 이상 경과했습니다. 연속성을 위해 자동 기록을 중단합니다.');
  const need1=initial.cursor-210*H,need4=initial.cursor-210*4*H;
  const all=[];
  for(let i=0;i<snapshots.length;i+=2){
    all.push(...await Promise.all(snapshots.slice(i,i+2).map(async d=>({...d,one:d.one[0].ts>need1?await extend(d.sym,'1H',d.one,need1,progress):d.one,four:d.four[0].ts>need4?await extend(d.sym,'4H',d.four,need4,progress):d.four}))));
  }
  // Read and update the current ledger inside a single read-write transaction;
  // concurrent tabs cannot book the same decision twice.
  return transact(s=>J.advance(s,all));
 }
 root.JournalStorage={state,settings,fetchSnapshots,sync};
})(globalThis);
