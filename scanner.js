'use strict';
// Independent local OCR module; uses the existing app state and storage schema.
(() => {
const get=id=>document.getElementById(id), video=get('scanVideo'), canvas=get('scanCanvas'), text=get('scanText'), deck=get('scanDeck');
let stream=null, worker=null, libraryPromise=null, busy=false, queue=[], photoURL=null, cameraGeneration=0, active=false;
let counts={scanned:0,saved:0,skipped:0,duplicates:0},pending=false,duplicateCounted=false,discardAfterWork=false;
let backgroundReference=null;
let autoTimer=null,autoGate={last:null,stable:0,clear:0,blocked:false};
function renderCounts(){for(const [key,id] of Object.entries({scanned:'sessionScanned',saved:'sessionSaved',skipped:'sessionSkipped',duplicates:'sessionDuplicates'}))get(id).textContent=counts[key];get('resetScanSession').disabled=busy||pending;}
function endReview(outcome){if(pending){counts[outcome]++;pending=false;duplicateCounted=false;}renderCounts();}
function autoMessage(msg){if(get('autoStatus').textContent!==msg)get('autoStatus').textContent=msg;const btn=get('rearmScan');btn.hidden=!(get('scanAuto').checked&&stream&&active&&autoGate.blocked&&!busy&&!pending&&!queue.length&&!text.value.trim());}
function resetMotion(){autoGate.last=null;autoGate.stable=0;autoGate.clear=0;}
// A new card must follow a clear table. Never replace a pending review automatically.
function observeClear(g,present){if(!g.blocked)return;g.clear=present?0:g.clear+1;if(g.clear>=3){g.blocked=false;g.clear=0;g.last=null;g.stable=0;}}
function motionStep(g,frame,present){
 if(g.blocked){observeClear(g,present);return false;}
 if(!present){g.last=null;g.stable=0;return false;}
 let diff=Infinity;if(g.last&&g.last.length===frame.length){let sum=0;for(let i=0;i<frame.length;i++)sum+=Math.abs(frame[i]-g.last[i]);diff=sum/frame.length;}
 g.last=frame;g.stable=diff<=3?g.stable+1:0;
 if(g.stable>=3){g.blocked=true;g.last=null;g.stable=0;g.clear=0;return true;}return false;
}
// Hands-free presence is separate from OCR cropping: a bright region alone is not a card.
function sampleCamera(){const factor=Math.min(1,160/Math.max(video.videoWidth,video.videoHeight));const sample=makeCanvas(video.videoWidth*factor,video.videoHeight*factor),ctx=sample.getContext('2d',{willReadFrequently:true});ctx.drawImage(video,0,0,sample.width,sample.height);const rgba=ctx.getImageData(0,0,sample.width,sample.height).data,frame=new Uint8Array(rgba.length/4),W=sample.width,H=sample.height;for(let i=0;i<frame.length;i++)frame[i]=(rgba[4*i]*77+rgba[4*i+1]*150+rgba[4*i+2]*29)>>8;sample.width=0;sample.height=0;return {frame,W,H};}
function median(values){if(!values.length)return 0;const a=values.slice().sort((x,y)=>x-y);return a[a.length>>1];}
function borderLevel(f,W,H){const a=[];for(let y=0;y<H;y+=2)for(let x=0;x<W;x+=2)if(x<W*.12||x>=W*.88||y<H*.10||y>=H*.90)a.push(f[y*W+x]);return median(a);}
function detectPresence(frame,W,H,ref=null){
 const n=W*H,hist=new Uint32Array(256);let total=0;for(const v of frame){hist[v]++;total+=v;}
 if(total/n<15)return {present:null,reason:'Camera too dark or covered'};
 let weight=0,partial=0,best=-1,threshold=0;for(let i=0;i<255;i++){weight+=hist[i];partial+=i*hist[i];if(!weight||weight===n)continue;const d=partial/weight-(total-partial)/(n-weight),score=weight*(n-weight)*d*d;if(score>best){best=score;threshold=i;}}
 if(best<0)return {present:false};
 const seen=new Uint8Array(n),q=new Int32Array(n),edge=Math.max(2,Math.round(Math.min(W,H)*.035));
 const avg=(x0,y0,x1,y1)=>{let sum=0,count=0;for(let y=Math.max(0,y0);y<=Math.min(H-1,y1);y++)for(let x=Math.max(0,x0);x<=Math.min(W-1,x1);x++){sum+=frame[y*W+x];count++;}return count?sum/count:0;};
 const offset=ref&&ref.W===W&&ref.H===H?borderLevel(frame,W,H)-borderLevel(ref.frame,W,H):null;
 for(let i=0;i<n;i++){if(seen[i]||frame[i]<=threshold)continue;let head=0,tail=1,x0=W,x1=0,y0=H,y1=0;q[0]=i;seen[i]=1;
  while(head<tail){const j=q[head++],x=j%W,y=(j/W)|0;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);for(const k of [x?j-1:-1,x<W-1?j+1:-1,y?j-W:-1,y<H-1?j+W:-1])if(k>=0&&!seen[k]&&frame[k]>threshold){seen[k]=1;q[tail++]=k;}}
  const w=x1-x0+1,h=y1-y0+1,r=w/h;
  if(tail<n*.065||tail>n*.78||tail/(w*h)<.63||r<.44||r>2.3||w<W*.12||h<H*.16||x0<edge||y0<edge||x1>=W-edge||y1>=H-edge)continue;
  const xa=x0+Math.round(w*.20),xb=x1-Math.round(w*.20),ya=y0+Math.round(h*.20),yb=y1-Math.round(h*.20);
  const contrasts=[avg(x0+1,ya,x0+edge,yb)-avg(x0-edge,ya,x0-1,yb),avg(x1-edge,ya,x1-1,yb)-avg(x1+1,ya,x1+edge,yb),avg(xa,y0+1,xb,y0+edge)-avg(xa,y0-edge,xb,y0-1),avg(xa,y1-edge,xb,y1-1)-avg(xa,y1+1,xb,y1+edge)];
  if(contrasts.filter(d=>d>=18).length<3||contrasts.reduce((a,b)=>a+b,0)/4<24)continue;
  if(offset!==null){const delta=[];for(let y=ya;y<=yb;y+=2)for(let x=xa;x<=xb;x+=2){const j=y*W+x;delta.push(frame[j]-ref.frame[j]-offset);}if(median(delta)<22)continue;}
  return {present:true,box:[x0,y0,x1,y1]};
 }
 return {present:false};
}
function stopAuto(){if(autoTimer!==null){clearInterval(autoTimer);autoTimer=null;}resetMotion();autoMessage('');}
function syncAuto(){stopAuto();if(!get('scanAuto').checked||!stream||!active||document.hidden)return;autoMessage('Ready — place one card in view.');autoTimer=setInterval(autoTick,250);}
function autoTick(){if(!get('scanAuto').checked||!stream||!active||document.hidden||!video.videoWidth||video.readyState<2)return;
 const reviewing=busy||pending||queue.length||text.value.trim();
 if(reviewing&&!autoGate.blocked){autoGate.last=null;autoGate.stable=0;autoMessage('Paused — review, save or skip the current card.');return;}
 try{const {frame,W,H}=sampleCamera(),detected=detectPresence(frame,W,H,backgroundReference),present=detected.present;
 if(present===null){resetMotion();autoMessage('Camera too dark or covered — uncover it and wait.');return;}
 if(reviewing){observeClear(autoGate,present);autoGate.last=null;autoGate.stable=0;autoMessage(autoGate.blocked?'Paused — review this card. You can lift it away now.':'Next scan armed — review, save or skip this card.');return;}
 if(motionStep(autoGate,frame,present)){autoMessage('Card steady — capturing…');void runScan(()=>drawImage(video,video.videoWidth,video.videoHeight),true);}
 else autoMessage(autoGate.blocked?'Lift the previous card until ready, or tap Arm next scan if you already swapped cards.':present?'Card detected — hold still…':'Ready — place one card in view.');
 }catch(e){get('scanAuto').checked=false;stopAuto();autoMessage('Automatic capture unavailable. Use Capture & recognize.');}}
function clearOnDeparture(){stopCamera();queue=[];queueLabel();get('scanAuto').checked=false;if(busy)discardAfterWork=true;else releasePhoto();}
get('scanAuto').onchange=syncAuto;
get('calibrateScan').onclick=()=>{if(!stream||!active||busy||pending||queue.length||text.value.trim()||video.readyState<2){autoMessage('Finish the current review before calibrating.');return;}try{const sample=sampleCamera(),d=detectPresence(sample.frame,sample.W,sample.H);if(d.present!==false){autoMessage('Remove the card and uncover the camera before calibrating.');return;}backgroundReference=sample;autoGate.blocked=false;resetMotion();status('Empty background calibrated for this camera session.');autoMessage('Ready — place one card in view.');}catch(e){autoMessage('Calibration unavailable. Use manual capture.');}};
get('rearmScan').onclick=()=>{if(!get('scanAuto').checked||!stream||!active||busy||pending||queue.length||text.value.trim())return;autoGate.blocked=false;resetMotion();autoMessage('Ready — place one card in view, or hold the new card still.');};
get('resetScanSession').onclick=()=>{if(busy||pending)return;counts={scanned:0,saved:0,skipped:0,duplicates:0};renderCounts();};
const status=t=>get('scanStatus').textContent=t;
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
function duplicates(s){const key=normalize(s);return key?state.cards.filter(c=>normalize(c.text)===key):[];}
function checkDuplicate(){const list=duplicates(text.value);if(pending&&list.length&&!duplicateCounted){counts.duplicates++;duplicateCounted=true;renderCounts();}get('scanDuplicate').textContent=list.length?'Possible duplicate in '+list.map(c=>collectionLabel(c)+' / '+(deckOf(c.deck)?.name||'library')).join(', ')+'. Review before saving.':'';get('scanSave').disabled=busy||!text.value.trim()||(list.length>0&&!get('allowDuplicate').checked);}
function refreshDecks(){options('scanDeck',false);}
function queueLabel(){get('scanQueue').textContent=queue.length?`${queue.length} photo(s) waiting`:'';}
function setBusy(value){busy=value;for(const id of ['cameraStart','scanFiles','scanSkip','scanCamera','scanMode','scanRotateLeft','scanRotateRight','scanRetry'])get(id).disabled=value;get('captureCard').disabled=value||!stream;get('calibrateScan').disabled=value||!stream;get('scanProgress').hidden=!value;get('scanImageTools').hidden=!canvas.width;if(!value&&discardAfterWork){discardAfterWork=false;releasePhoto();}checkDuplicate();renderCounts();}
function releasePhoto(){if(photoURL){URL.revokeObjectURL(photoURL);photoURL=null;}get('scanPreview').removeAttribute('src');get('scanPreview').hidden=true;canvas.width=0;canvas.height=0;get('scanImageTools').hidden=true;}
function stopCamera(){stopAuto();backgroundReference=null;autoGate.blocked=false;get('calibrateScan').disabled=true;cameraGeneration++;if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;get('cameraFrame').hidden=true;get('cameraStop').disabled=true;get('captureCard').disabled=true;}
async function startCamera(){if(busy)return;stopCamera();if(!navigator.mediaDevices?.getUserMedia){status('Camera requires HTTPS or localhost. You can still upload a photo.');return;}const token=cameraGeneration;get('cameraStart').disabled=true;try{const chosen=get('scanCamera').value;const next=await navigator.mediaDevices.getUserMedia({audio:false,video:chosen?{deviceId:{exact:chosen},width:{ideal:1920},height:{ideal:1080}}:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});if(token!==cameraGeneration||!active){next.getTracks().forEach(t=>t.stop());return;}stream=next;video.srcObject=stream;get('cameraFrame').hidden=false;get('cameraStop').disabled=false;await video.play();if(token!==cameraGeneration||!stream)return;get('captureCard').disabled=false;get('calibrateScan').disabled=false;syncAuto();status('Hold one card in good light, fill the frame, then capture.');try{const devices=await navigator.mediaDevices.enumerateDevices();if(token!==cameraGeneration)return;const select=get('scanCamera');select.replaceChildren(new Option('Default / rear camera',''));devices.filter(d=>d.kind==='videoinput').forEach((d,i)=>select.add(new Option(d.label||`Camera ${i+1}`,d.deviceId)));const actual=stream?.getVideoTracks()[0]?.getSettings().deviceId;if(actual&&[...select.options].some(o=>o.value===actual))select.value=actual;}catch{}}catch(e){if(token===cameraGeneration){stopCamera();status('Camera unavailable: '+e.message+'. Try allowing camera permission or uploading a photo.');}}finally{get('cameraStart').disabled=busy;}}
function loadLibrary(){if(globalThis.Tesseract)return Promise.resolve(globalThis.Tesseract);if(!libraryPromise)libraryPromise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';script.async=true;const timer=setTimeout(()=>{script.remove();reject(Error('OCR engine download timed out. Check your connection.'));},30000);script.onload=()=>{clearTimeout(timer);globalThis.Tesseract?resolve(globalThis.Tesseract):reject(Error('OCR engine missing.'));};script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error('Could not download OCR engine. Check internet access.'));};document.head.append(script);}).catch(e=>{libraryPromise=null;throw e;});return libraryPromise;}
async function getWorker(){if(worker)return worker;const lib=await loadLibrary();worker=await lib.createWorker('eng',1,{logger:m=>{if(!busy)return;status(m.status==='recognizing text'?'Recognizing card text…':`OCR: ${m.status}…`);if(Number.isFinite(m.progress)){get('scanProgress').value=m.progress;}}});return worker;}
// Card layout recognition: detect light card on a darker background, then read header/body separately.
const labelMap={icebreaker:'ice',deep:'deep',deeper:'deeper',spicy:'spicy',wildcard:'wild'};
function findLabel(line){const key=line.toLowerCase().replace(/[^a-z]/g,'');return labelMap[key]||(/^(?:lee|lce|iee|ice|ce)breaker$/.test(key)?'ice':'');}
// Only strip known headings at the beginning of card-layout fallback text.
function stripCardHeading(raw){return raw.replace(/^\s*[-—–_|=]*\s*(?:(?:ice|lee|lce|iee|ce)\s*breaker|(?:deeper|deep|spicy|wild\s*card)(?=\s*[-—–_|=]|\s*\r?\n|$))(?=\s|[-—–_|=]|$)\s*[-—–_|=]*\s*/i,'');}
function cleanQuestion(raw){return raw.replace(/(?:#\s*)?lets\s*get\s*deep\b.*$/gim,'').split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!/^[-—_\s|]+$/.test(s)).join(' ').replace(/\s+([?!.])/g,'$1').replace(/\s+(?:[;:|]\s*)+\s+(?=[\p{L}\p{N}])/gu,' ').replace(/\s+/g,' ').trim();}
function parse(raw,cardMode=false){let found='';const rows=raw.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);const rest=rows.filter(line=>{const label=findLabel(line);if(label){found=label;return false;}if(line.toLowerCase().replace(/[^a-z]/g,'')==='beyondthesurface')return false;return true;});const joined=rest.join('\n');if(cardMode){const stripped=stripCardHeading(joined);if(stripped!==joined){const heading=joined.slice(0,joined.length-stripped.length);found=found||findLabel(heading);return {question:cleanQuestion(stripped),suggestion:found};}}return {question:cleanQuestion(joined),suggestion:found};}
function makeCanvas(w,h){const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c;}
function turn(src,angle){const c=makeCanvas(angle%180?src.height:src.width,angle%180?src.width:src.height),ctx=c.getContext('2d');ctx.translate(c.width/2,c.height/2);ctx.rotate(angle*Math.PI/180);ctx.drawImage(src,-src.width/2,-src.height/2);return c;}
function preview(src){get('scanPreview').src=src.toDataURL('image/jpeg',0.86);get('scanPreview').hidden=false;get('scanImageTools').hidden=false;}
function drawImage(img,w,h){if(!w||!h)throw Error('Image is not ready. Try again.');const scale=Math.min(1,2200/Math.max(w,h));canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);preview(canvas);}
function cropCard(src){const scale=Math.min(1,320/Math.max(src.width,src.height)),small=makeCanvas(src.width*scale,src.height*scale),ctx=small.getContext('2d',{willReadFrequently:true});ctx.drawImage(src,0,0,small.width,small.height);const W=small.width,H=small.height,p=ctx.getImageData(0,0,W,H).data,n=W*H,gray=new Uint8Array(n),hist=new Uint32Array(256);for(let i=0;i<n;i++){gray[i]=(p[4*i]*77+p[4*i+1]*150+p[4*i+2]*29)>>8;hist[gray[i]]++;}let sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];let weight=0,partial=0,best=-1,threshold=128;for(let i=0;i<255;i++){weight+=hist[i];partial+=i*hist[i];if(!weight||weight===n)continue;const delta=partial/weight-(sum-partial)/(n-weight),score=weight*(n-weight)*delta*delta;if(score>best){best=score;threshold=i;}}threshold=Math.max(105,threshold);const seen=new Uint8Array(n),q=new Int32Array(n);let biggest=null;for(let i=0;i<n;i++){if(seen[i]||gray[i]<=threshold)continue;let h=0,t=1;q[0]=i;seen[i]=1;let x0=W,x1=0,y0=H,y1=0;while(h<t){const j=q[h++],x=j%W,y=(j/W)|0;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);const next=[x>0?j-1:-1,x<W-1?j+1:-1,y>0?j-W:-1,y<H-1?j+W:-1];for(const k of next)if(k>=0&&!seen[k]&&gray[k]>threshold){seen[k]=1;q[t++]=k;}}if(!biggest||t>biggest.area)biggest={x0,x1,y0,y1,area:t};}if(!biggest)return null;const {x0,x1,y0,y1,area}=biggest,w=x1-x0+1,h=y1-y0+1,ratio=w/h;if(area<n*.09||area/(w*h)<.58||!((ratio>=.45&&ratio<=.98)||(ratio>=1.02&&ratio<=2.22))||w<W*.13||h<H*.13)return null;const x=Math.floor(x0*src.width/W),y=Math.floor(y0*src.height/H),right=Math.min(src.width,Math.ceil((x1+1)*src.width/W)),bottom=Math.min(src.height,Math.ceil((y1+1)*src.height/H));const c=makeCanvas(right-x,bottom-y);c.getContext('2d').drawImage(src,x,y,right-x,bottom-y,0,0,c.width,c.height);return c;}
// Contrast is computed from actual card pixels, not white OCR padding.
function zone(src,x,y,w,h,enhance=true){
 const sw=Math.round(src.width*w),sh=Math.round(src.height*h),scale=Math.min(3,Math.max(1,1000/sw)),pad=24,c=makeCanvas(sw*scale+pad*2,sh*scale+pad*2),ctx=c.getContext('2d',{willReadFrequently:true});
 const iw=c.width-pad*2,ih=c.height-pad*2;ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(src,src.width*x,src.height*y,sw,sh,pad,pad,iw,ih);
 if(enhance){const im=ctx.getImageData(pad,pad,iw,ih),a=im.data,hist=new Uint32Array(256);for(let i=0;i<a.length;i+=4){const v=(a[i]*77+a[i+1]*150+a[i+2]*29)>>8;hist[v]++;a[i]=a[i+1]=a[i+2]=v;}
 const total=a.length/4;let low=0,high=255,n=0;for(let i=0;i<256;i++){n+=hist[i];if(n>=total*.004){low=i;break;}}n=0;for(let i=255;i>=0;i--){n+=hist[i];if(n>=total*.35){high=i;break;}}
 const span=Math.max(35,high-low);for(let i=0;i<a.length;i+=4){const v=Math.max(0,Math.min(255,(a[i]-low)*255/span));a[i]=a[i+1]=a[i+2]=v;}ctx.putImageData(im,pad,pad);}
 return c;
}
async function read(w,img,psm){await w.setParameters({tessedit_pageseg_mode:String(psm)});const {data}=await w.recognize(img);return {text:data.text||'',confidence:Number(data.confidence)||0};}
// Try all four orientations on the source before falling back to full-image OCR.
function orientationCandidates(src,fixed=false){return fixed?[0]:[0,90,270,180];}
function portraitCard(src){const c=cropCard(src)||src,r=c.width/c.height;return r>.45&&r<.98?c:null;}
async function recognize(fixed=false){
 status('Preparing text recognition…');get('scanProgress').value=0;
 const w=await getWorker(),mode=get('scanMode').value;let result,parsed,detail='',winningAngle=0,winningImage=null;
 const angles=orientationCandidates(canvas,fixed),oriented=new Map([[0,canvas]]);
 const cropped=mode==='card'?cropCard(canvas):null;
 const sourceFor=angle=>{if(!oriented.has(angle))oriented.set(angle,turn(canvas,angle));return oriented.get(angle);};
 const cardFor=angle=>{if(!cropped)return portraitCard(sourceFor(angle));const c=angle?turn(cropped,angle):cropped;const ratio=c.width/c.height;return ratio>.45&&ratio<.98?c:null;};
 if(mode==='card'){
  for(const angle of angles){
   const card=cardFor(angle);if(!card)continue;
   const header=await read(w,zone(card,.22,.015,.56,.16),7);let suggestion=findLabel(header.text);if(!suggestion){const retry=await read(w,zone(card,.14,.01,.72,.17,false),11);suggestion=retry.text.split(/\r?\n/).map(findLabel).find(Boolean);}if(!suggestion){const retry=await read(w,zone(card,.08,.01,.84,.18),11);suggestion=retry.text.split(/\r?\n/).map(findLabel).find(Boolean);}if(!suggestion)continue;
   let body=await read(w,zone(card,.035,.16,.93,.71),6);
   if(body.confidence<82||!cleanQuestion(body.text)){const retry=await read(w,zone(card,.035,.16,.93,.71,false),11);if(cleanQuestion(retry.text)&&retry.confidence>body.confidence)body=retry;}
   const question=cleanQuestion(body.text);if(!question||!/[a-z]{2}/i.test(question))continue;
   if(!result||body.confidence>result.confidence){result=body;parsed={question,suggestion};winningAngle=angle;winningImage=card;detail=' · card zones';}
   if(body.confidence>=82)break;
  }
 }
 if(!parsed){
  for(const angle of angles){const candidate=cropped?(angle?turn(cropped,angle):cropped):sourceFor(angle),attempt=await read(w,candidate,11),p=parse(attempt.text,mode==='card');
   const score=attempt.confidence+(p.suggestion?15:0)+(/[a-z]{2}/i.test(p.question)?0:-35);
   const oldScore=result?result.confidence+(parsed.suggestion?15:0)+(/[a-z]{2}/i.test(parsed.question)?0:-35):-Infinity;
   if(!result||score>oldScore){result=attempt;parsed=p;winningAngle=angle;winningImage=candidate;}
   if(p.question&&/[a-z]{2}/i.test(p.question)&&attempt.confidence>=82&&(mode!=='card'||p.suggestion))break;
  }detail=' · full image';
  // When full OCR established an orientation but header OCR failed, still attempt
  // a body-only pass. Never invent a category; keep the user's selected deck.
  if(mode==='card'&&cropped&&parsed&&/[a-z]{2}/i.test(parsed.question)){
   const card=cardFor(winningAngle);if(card){const body=await read(w,zone(card,.035,.16,.93,.71),6),question=cleanQuestion(body.text);
    if(question&&/[a-z]{2}/i.test(question)&&body.confidence>=75&&body.confidence>=result.confidence&&question.length>=parsed.question.length*.85){result=body;parsed={question,suggestion:parsed.suggestion};winningImage=card;detail=' · question zone (fallback)';}
   }
  }
 }
 if(winningAngle){const c=sourceFor(winningAngle);canvas.width=c.width;canvas.height=c.height;canvas.getContext('2d').drawImage(c,0,0);detail+=' · auto-rotated '+(winningAngle===270?'−90':winningAngle)+'°';}
 if(winningImage)preview(winningImage);
 text.value=parsed.question.slice(0,2000);get('allowDuplicate').checked=false;if(parsed.suggestion&&state.decks.some(d=>d.id===parsed.suggestion)){deck.value=parsed.suggestion;get('scanSuggestion').textContent='Suggested deck: '+deckOf(parsed.suggestion).name+' (printed label). Confirm before saving.';}else get('scanSuggestion').textContent='No printed deck label detected. Choose the correct deck manually.';status(text.value?`Recognition complete (${Math.round(result.confidence)}% confidence${detail}). Check every word and punctuation.`:'No question recognized. Try better lighting or enter the text manually.');}
async function rerun(angle=0){if(busy||!canvas.width)return;if(text.value.trim()&&!confirm('Replace the current unsaved text with a new recognition pass?'))return;setBusy(true);try{if(angle){const c=turn(canvas,angle);canvas.width=c.width;canvas.height=c.height;canvas.getContext('2d').drawImage(c,0,0);}preview(canvas);await recognize(Boolean(angle));}catch(e){status('Scan failed: '+e.message+' You can still edit the question manually.');if(worker){try{await worker.terminate();}catch{}worker=null;}}finally{setBusy(false);}}
get('scanRotateLeft').onclick=()=>rerun(-90);get('scanRotateRight').onclick=()=>rerun(90);get('scanRetry').onclick=()=>rerun();
async function runScan(draw,automatic=false){if(busy)return;if(automatic&&(pending||text.value.trim()||queue.length))return;if((pending||text.value.trim())&&!confirm('Replace the current unsaved question with a new scan?'))return;endReview('skipped');text.value='';get('scanSuggestion').textContent='';get('allowDuplicate').checked=false;pending=true;duplicateCounted=false;counts.scanned++;if(stream){autoGate.blocked=true;resetMotion();}setBusy(true);releasePhoto();try{await draw();await recognize();}catch(e){status('Scan failed: '+e.message+' You can type the question manually.');if(worker){try{await worker.terminate();}catch{}worker=null;}}finally{setBusy(false);queueLabel();}}
async function nextPhoto(){if(!queue.length||busy)return;const file=queue[0];if(text.value.trim()&&!confirm('Discard the current unsaved question?'))return;text.value='';queue.shift();queueLabel();await runScan(async()=>{if(file.size>30*1024*1024)throw Error('Photo exceeds 30 MB.');const url=URL.createObjectURL(file);try{const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('Unsupported image. Try JPEG or PNG.'));image.src=url;});drawImage(image,image.naturalWidth,image.naturalHeight);}finally{URL.revokeObjectURL(url);}});}
function clearReview(){text.value='';get('scanSuggestion').textContent='';get('allowDuplicate').checked=false;releasePhoto();checkDuplicate();}
get('cameraFrame').classList.toggle('general-guide',get('scanMode').value==='general');get('scanGame').addEventListener('change',()=>{get('scanMode').value=get('scanGame').value==='lgd'?'card':'general';get('scanMode').dispatchEvent(new Event('change'));});get('scanMode').addEventListener('change',()=>{get('cameraFrame').classList.toggle('general-guide',get('scanMode').value==='general');});get('cameraStart').onclick=startCamera;get('cameraStop').onclick=stopCamera;get('scanCamera').onchange=()=>{if(stream)startCamera();};get('captureCard').onclick=()=>runScan(()=>drawImage(video,video.videoWidth,video.videoHeight));get('scanFiles').onchange=()=>{const files=[...get('scanFiles').files];get('scanFiles').value='';if(!files.length)return;if((pending||text.value.trim())&&!confirm('Discard unsaved question and start this photo batch?'))return;endReview('skipped');clearReview();queue=files;nextPhoto();};text.addEventListener('input',checkDuplicate);get('allowDuplicate').onchange=checkDuplicate;
get('scanSkip').onclick=()=>{if(text.value.trim()&&!confirm('Discard unsaved question?'))return;endReview('skipped');clearReview();if(queue.length)nextPhoto();else status('Ready for the next card.');};
get('scanForm').onsubmit=e=>{e.preventDefault();if(busy)return;const question=text.value.trim();if(!question||question.length>2000||!deckOf(deck.value))return;if(duplicates(question).length&&!get('allowDuplicate').checked){checkDuplicate();return;}const card={id:uid(),text:question,deck:deck.value,source:'physical',favorite:false,...collectionFields('scanGame','scanEdition')};state.cards.push(card);if(!save()){state.cards=state.cards.filter(c=>c.id!==card.id);status('Could not save. Your question is still in the editor.');return;}endReview('saved');clearReview();renderAll();refreshDecks();status('Card saved. Ready for the next card.');if(queue.length)nextPhoto();};
// Existing navigation calls show() first; this listener releases the camera on departure.
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{active=b.dataset.view==='scan';if(active){refreshDecks();checkDuplicate();}else clearOnDeparture();}));document.addEventListener('visibilitychange',()=>{if(document.hidden)clearOnDeparture();});window.addEventListener('pagehide',()=>{clearOnDeparture();if(worker){worker.terminate().catch(()=>{});worker=null;}});releasePhoto();refreshDecks();checkDuplicate();renderCounts();
})();
