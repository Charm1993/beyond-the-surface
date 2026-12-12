// Device hints only: no credentials, journal data, or changes to auth/storage schema.
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const loopback=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  const sw=navigator.serviceWorker;
  const standalone=()=>navigator.standalone===true||window.matchMedia('(display-mode: standalone)').matches;
  let registration=null, watching=null, cachedReady=false, workerCheck=0;
  function workerVersion(controller){return new Promise(resolve=>{if(!controller||!window.MessageChannel){resolve(null);return;}const channel=new MessageChannel();const done=value=>{clearTimeout(timer);channel.port1.close();resolve(value);};const timer=setTimeout(()=>done(null),1500);channel.port1.onmessage=e=>done(e.data?.release==='v0.3.9'?e.data:null);try{controller.postMessage({type:'BTS_OFFLINE_CHECK'},[channel.port2]);}catch{done(null);}});}
  function paint(){
    $('mobileInstall').textContent=standalone()?'Running as a Home Screen web app.':'On iPhone: open in Safari, tap Share → Add to Home Screen, then Open as Web App if offered.';
    $('mobileConnection').hidden=navigator.onLine!==false;
    $('mobileConnection').textContent='Offline · Text Mode and your local library remain available. Shared rounds and sign-in need a connection.';
    $('mobileOffline').textContent=loopback?'PC development mode · Offline cache disabled.':!window.isSecureContext?'HTTPS required for offline installation and secure features.':!sw?'This browser does not support offline caching.':cachedReady?'Offline app shell is ready. OCR assets may still require internet.':navigator.onLine===false?'Offline cache not confirmed. Connect once to finish setup.':'Preparing offline cache · keep this page open while connected.';
    const pending=!!registration?.waiting;
    $('mobileUpdate').hidden=!pending;
    $('mobileUpdate').textContent=pending?'An update is ready. Finish and save your current work, then close every open app window and reopen.':'';
  }
  async function inspectWorker(){
    if(loopback||!sw||!window.isSecureContext){paint();return;}
    const run=++workerCheck;
    try{
      const r=await sw.getRegistration(location.href); if(run!==workerCheck)return; registration=r||null;
      if(r&&watching!==r){watching=r;r.addEventListener('updatefound',()=>{const installing=r.installing;if(installing)installing.addEventListener('statechange',()=>{void inspectWorker();});void inspectWorker();});}
      // An older controller cannot report this release ready.
      const controller=sw.controller;const report=await workerVersion(controller);if(run!==workerCheck)return;
      cachedReady=!!report?.ready&&controller===sw.controller;
    }catch{if(run!==workerCheck)return;cachedReady=false;}
    paint();
  }
  async function inspectPersistence(){
    const storage=navigator.storage;
    if(!storage?.persisted){$('mobilePersistence').textContent='This browser cannot report storage persistence. Keep a protected backup.';return;}
    try{const kept=await storage.persisted();$('mobilePersistence').textContent=kept?'Browser reports persistent storage. Backups are still needed.':'Browser storage may be cleared or evicted. Keep a protected backup.';$('mobileKeepData').hidden=kept||!storage.persist;}
    catch{$('mobilePersistence').textContent='Storage persistence could not be checked. Keep a protected backup.';}
  }
  $('mobileKeepData').onclick=async()=>{try{await navigator.storage.persist();}catch{}await inspectPersistence();};
  function resume(){paint();void inspectWorker();void inspectPersistence();}
  addEventListener('online',resume);addEventListener('offline',paint);addEventListener('pageshow',resume);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')resume();});
  if(sw){sw.addEventListener('controllerchange',resume);if(!loopback&&window.isSecureContext)void sw.ready.then(resume).catch(()=>{});}
  resume();
})();
