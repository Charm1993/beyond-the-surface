// Trusted OCR transport. Never execute downloaded dependency code in the app origin.
'use strict';
window.BTSOCR=(()=>{
 const ASSETS=[
  {
    "key": "library",
    "file": "tesseract.min.js",
    "url": "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js",
    "max": 2000000
  },
  {
    "key": "worker",
    "file": "worker.min.js",
    "url": "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js",
    "max": 3000000
  },
  {
    "key": "core",
    "file": "tesseract-core-lstm.wasm.js",
    "url": "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/tesseract-core-lstm.wasm.js",
    "max": 8000000
  },
  {
    "key": "language",
    "file": "eng.traineddata.gz",
    "url": "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz",
    "max": 8000000
  }
];
 let publicAssets=null;
 const maxImage=25*1024*1024;
 async function fetchBytes(url,max,signal){
  const r=await fetch(url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'force-cache',signal});
  if(!r.ok)throw Error('OCR dependency unavailable');
  const declared=Number(r.headers.get('content-length'));if(declared>max)throw Error('OCR dependency too large');
  const a=await r.arrayBuffer();if(!a.byteLength||a.byteLength>max)throw Error('OCR dependency invalid');
  return a;
 }
 async function localAssets(signal){
  const response=await fetch('./ocr-assets/manifest.json',{credentials:'omit',redirect:'error',cache:'no-cache',signal});
  if(!response.ok)return null;
  const manifest=await response.json();if(manifest.release!=='bts-ocr-038')throw Error('Local OCR assets version mismatch');
  const pairs=await Promise.all(ASSETS.map(async a=>{
   const bytes=await fetchBytes('./ocr-assets/'+a.file,a.max,signal);
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
   if(digest!==manifest.sha256?.[a.file])throw Error('Local OCR asset checksum mismatch');
   return [a.key,bytes];
  }));return Object.fromEntries(pairs);
 }
 async function downloadAssets(signal){
  // Only these constant dependency URLs are requested. No image, account, token or journal data in requests.
  try{const local=await localAssets(signal);if(local)return local;}catch(e){if(signal.aborted)throw e; /* Fall back to exact version URLs. */}
  return Object.fromEntries(await Promise.all(ASSETS.map(async a=>[a.key,await fetchBytes(a.url,a.max,signal)])));
 }
 async function create(logger=()=>{}){
  if(!window.isSecureContext)throw Error('Isolated scanner requires HTTPS or localhost.');
  const frame=document.createElement('iframe');frame.hidden=true;
  frame.title='Isolated card text recognition';frame.setAttribute('sandbox','allow-scripts');
  frame.setAttribute('allow',"camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'");
  frame.referrerPolicy='no-referrer';frame.src='./ocr-frame.html?v=039';
  const channel=new MessageChannel(),port=channel.port1,controller=new AbortController();
  let disposed=false,connected=false,pending=null,serial=0,readyReject=null,readyResolve=null,timer=null,psm=6;
  const ready=new Promise((res,rej)=>{readyResolve=res;readyReject=rej;});
  // Prevent a late rejection before Promise.all attaches, e.g. navigation failure.
  ready.catch(()=>{});
  function dispose(reason='OCR stopped'){
   if(disposed)return;disposed=true;controller.abort();clearTimeout(timer);readyReject?.(Error(reason));
   if(pending){clearTimeout(pending.timer);pending.reject(Error(reason));pending=null;}
   port.close();try{channel.port2.close();}catch{}frame.remove();
  }
  port.onmessage=e=>{
   if(disposed)return;const m=e.data;if(!m||typeof m!=='object')return;
   if(m.type==='ready'&&connected){clearTimeout(timer);readyResolve();return;}
   if(m.type==='progress'&&pending&&typeof m.status==='string'&&Number.isFinite(m.progress)){logger({status:m.status.slice(0,80),progress:Math.max(0,Math.min(1,m.progress))});return;}
   if(m.type==='engine-error'){dispose('OCR engine failed. Try again.');return;}
   if(!pending||m.id!==pending.id)return;
   const p=pending;pending=null;clearTimeout(p.timer);
   if(m.type==='error'){p.reject(Error('Isolated OCR failed. Try another photo or retry.'));return;}
   if(m.type!=='result'){p.reject(Error('Invalid OCR response'));return;}
   if(p.type==='read'){
    if(typeof m.text!=='string'||m.text.length>16000||!Number.isFinite(m.confidence)){p.reject(Error('Invalid OCR result'));return;}
    p.resolve({data:{text:m.text,confidence:Math.max(0,Math.min(100,m.confidence))}});
   }else p.resolve();
  };
  port.onmessageerror=()=>dispose('OCR message failed');port.start();
  frame.addEventListener('load',()=>{if(disposed)return;if(connected){dispose('OCR frame navigated unexpectedly');return;}connected=true;try{frame.contentWindow.postMessage({type:'bts-ocr-connect'},'*',[channel.port2]);}catch{dispose('Could not connect isolated OCR');}});
  timer=setTimeout(()=>dispose('Isolated OCR startup timed out'),20000);document.body.append(frame);
  function request(type,data={},transfer=[],timeout=90000){
   if(disposed||pending)return Promise.reject(Error('OCR unavailable or already busy'));
   const id=++serial;return new Promise((resolve,reject)=>{
    pending={id,type,resolve,reject,timer:setTimeout(()=>dispose('OCR timed out. Try again.'),timeout)};
    try{port.postMessage({type,id,...data},transfer);}catch{dispose('Could not send OCR request');}
   });
  }
  try{
   logger({status:'Preparing isolated OCR engine',progress:0});
   const downloadTimer=setTimeout(()=>controller.abort(),90000);
   let bytes;try{[bytes]=await Promise.all([publicAssets?Promise.resolve(publicAssets):downloadAssets(controller.signal),ready]);}finally{clearTimeout(downloadTimer);}
   publicAssets=bytes;
   const copies=Object.fromEntries(Object.entries(bytes).map(([k,b])=>[k,b.slice(0)]));
   await request('init',{assets:copies},Object.values(copies),120000);
   return Object.freeze({
    async setParameters(p){const v=Number(p.tessedit_pageseg_mode);if(![3,6,7,11,13].includes(v))throw Error('Unsupported OCR mode');psm=v;},
    async recognize(canvas){if(disposed)throw Error('OCR stopped');const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Could not prepare photo')),'image/png'));if(blob.size>maxImage)throw Error('Prepared image is too large');const image=await blob.arrayBuffer();return request('read',{image,psm},[image]);},
    async terminate(){dispose();}
   });
  }catch(e){dispose();throw Error(e?.name==='AbortError'?'OCR download timed out. Check your connection.':(e?.message||'Isolated OCR unavailable'));}
 }
 return Object.freeze({create});
})();