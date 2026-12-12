'use strict';
// A non-extractable CryptoKey can be structured-cloned to IndexedDB. This is not
// a hardware keystore: same-origin scripts and a compromised browser can use it.
const BTSKeyVault=(()=>{
  let tail=Promise.resolve();
  function access(mode,operation){
    const task=()=>new Promise((resolve,reject)=>{
      const open=indexedDB.open('bts-device-key-v1',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('keys');
      open.onerror=()=>reject(open.error);open.onblocked=()=>reject(Error('Key storage is blocked.'));
      open.onsuccess=()=>{const db=open.result;let tx,req;try{tx=db.transaction('keys',mode);req=operation(tx.objectStore('keys'));}catch(e){db.close();reject(e);return;}tx.oncomplete=()=>{db.close();resolve(req.result);};tx.onabort=tx.onerror=()=>{db.close();reject(tx.error||Error('Key storage failed.'));};};
    });
    const result=tail.then(task,task);tail=result.catch(()=>{});return result;
  }
  const valid=x=>x&&x.key instanceof CryptoKey&&x.key.type==='secret'&&!x.key.extractable&&x.key.algorithm.name==='AES-GCM'&&x.key.algorithm.length===256&&x.key.usages.includes('encrypt')&&x.key.usages.includes('decrypt')&&/^[a-f0-9]{64}$/.test(x.check);
  return {load:async scope=>{const x=await access('readonly',s=>s.get(scope));return valid(x)?x:null;},save:(scope,x)=>{if(!valid(x))return Promise.reject(Error('Invalid device key.'));return access('readwrite',s=>s.put({key:x.key,check:x.check},scope));},forget:scope=>access('readwrite',s=>s.delete(scope))};
})();
