'use strict';
// Local journal vault, independent from shared-round keys. Format is versioned.
const BTSJournalCrypto=(()=>{
  const iterations=600000, encoder=new TextEncoder(), decoder=new TextDecoder('utf-8',{fatal:true});
  const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const unhex=s=>Uint8Array.from(s.match(/../g)||[],b=>parseInt(b,16));
  const random=n=>crypto.getRandomValues(new Uint8Array(n));
  const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
  const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const valid=e=>!!e&&((e.version===1&&e.kdf==='PBKDF2-SHA256'&&e.iterations===iterations)||(e.version===2&&e.kdf==='DEVICE-AES-GCM'&&typeof e.owner==='string'&&e.owner.length>0&&e.owner.length<=256))&&typeof e.salt==='string'&&/^[a-f0-9]{32}$/.test(e.salt)&&typeof e.iv==='string'&&/^[a-f0-9]{24}$/.test(e.iv)&&typeof e.ciphertext==='string'&&e.ciphertext.length>=24&&e.ciphertext.length<=16*1024*1024&&/^[A-Za-z0-9+/]+={0,2}$/.test(e.ciphertext)&&e.ciphertext.length%4===0;
  const aad=(salt,owner)=>encoder.encode(owner?'BTS/local-journal/v2/device/'+JSON.stringify([owner,salt]):'BTS/local-journal/v1/PBKDF2-SHA256/600000/'+salt);
  async function derive(pass,salt){if(typeof pass!=='string'||!pass.length||pass.length>1024||!/^[a-f0-9]{32}$/.test(salt))throw Error('Invalid passphrase or vault.');const material=await crypto.subtle.importKey('raw',encoder.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:unhex(salt),iterations,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
  async function seal(rows,key,salt,owner=null){const iv=random(12),ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(salt,owner),tagLength:128},key,encoder.encode(JSON.stringify(rows)));const e={...(owner?{version:2,kdf:'DEVICE-AES-GCM',owner}:{version:1,kdf:'PBKDF2-SHA256',iterations}),salt,iv:hex(iv),ciphertext:b64(new Uint8Array(ciphertext))};if(!valid(e))throw Error('Journal exceeds vault size limit.');return e;}
  async function open(e,key){if(!valid(e))throw Error('Invalid journal vault.');try{const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:unhex(e.iv),additionalData:aad(e.salt,e.version===2?e.owner:null),tagLength:128},key,unb64(e.ciphertext));const rows=JSON.parse(decoder.decode(raw));if(!Array.isArray(rows))throw Error();return rows;}catch{throw Error('Incorrect passphrase or damaged journal.');}}
  async function create(pass,rows){if(typeof pass!=='string'||pass.length<14)throw Error('Use a passphrase of at least 14 characters.');const salt=hex(random(16)),key=await derive(pass,salt);return {key,envelope:await seal(rows,key,salt)};}
  async function unlock(pass,envelope){if(!valid(envelope)||envelope.version!==1)throw Error('This backup requires a portable passphrase vault.');const key=await derive(pass,envelope.salt);return {key,rows:await open(envelope,key)};}
  async function createDevice(owner,rows){const salt=hex(random(16)),key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);return {key,envelope:await seal(rows,key,salt,owner)};}
  return {valid,create,createDevice,unlock,seal,open};
})();
