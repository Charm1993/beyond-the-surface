(() => {
  'use strict';
  const config=window.BTS_COUPLES_CONFIG||{}, base=String(config.url||'').replace(/\/$/,''), key=String(config.publishableKey||'');
  const configured=/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base)&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
  let session=null, snapshot=null, busy=false, stale=false, timer=null, epoch=0, hashes=new Map(), byId=new Map(), paintVersion=0, sharedPoll=null, sharedRevision=0;
  const SESSION_KEY="bts-trusted-session-v1:"+base;let trusted=false,expiresAt=0,authRefresh=null,authTimer=null;
  const $c=id=>document.getElementById(id), status=t=>{$c('coupleStatus').textContent=t;$c('settingsCoupleStatus').textContent=t;}, hide=(id,b)=>{$c(id).hidden=b;};
  const paired=()=>!!session&&Date.now()<expiresAt&&!!snapshot?.room?.paired;
  function accountScope(){return session?.user?.id&&Date.now()<expiresAt?JSON.stringify([base,session.user.id]):null;}
  window.btsAuthenticatedAccount=accountScope;
  const enhanced=(account=accountScope())=>!!window.btsEnhancedPrivacy?.(account);
  function readTrusted(){try{const x=JSON.parse(localStorage.getItem(SESSION_KEY)||'null');return x&&typeof x.token==='string'&&x.token.length>0&&x.token.length<8192&&typeof x.user==='string'?x:null;}catch{return null;}}
  function forgetTrusted(){try{localStorage.removeItem(SESSION_KEY);}catch{status('Could not remove remembered session. Clear the session entry on this device before sharing it.');}}
  function persistTrusted(){if(!trusted||enhanced()){forgetTrusted();return;}try{localStorage.setItem(SESSION_KEY,JSON.stringify({token:session.refresh_token,user:session.user.id}));}catch{trusted=false;status('Browser could not remember this sign-in.');}}
  function acceptSession(result,expected){const life=Number(result?.expires_in),id=result?.user?.id;if(!id||typeof id!=='string'||(expected&&id!==expected)||typeof result.access_token!=='string'||typeof result.refresh_token!=='string'||!Number.isFinite(life)||life<=0){const error=Error('Invalid or mismatched sign-in session.');error.code=401;throw error;}session=result;expiresAt=Number.isFinite(Number(result.expires_at))&&Number(result.expires_at)>0?Math.min(Date.now()+life*1000,Number(result.expires_at)*1000):Date.now()+life*1000;if(expiresAt<=Date.now()){session=null;const error=Error('Session expired.');error.code=401;throw error;}}
  async function refreshSession(restore=false){if(authRefresh||!configured||!navigator.onLine||enhanced()&&restore)return false;const saved=restore?readTrusted():null;if(restore&&saved&&enhanced(JSON.stringify([base,saved.user]))){forgetTrusted();return false;}const token=restore?saved?.token:session?.refresh_token,expected=restore?saved?.user:session?.user?.id;if(!token)return false;const run=epoch,job={};authRefresh=job;if(restore)busy=true;try{const result=await http('/auth/v1/token?grant_type=refresh_token',{refresh_token:token});if(run!==epoch||authRefresh!==job)return false;acceptSession(result,expected);if(restore)trusted=true;persistTrusted();if(restore){busy=false;await window.btsJournalSignIn?.(accountScope());if(run!==epoch)return false;await perform('status');if(run===epoch&&session)startStatusTimer();}else if(accountScope())void window.btsJournalSignIn?.(accountScope());return true;}catch(e){if(run===epoch&&authRefresh===job){if(e.code===400||e.code===401||!restore&&Date.now()>=expiresAt){clearSession();status('Session expired. Sign in again.');}else if(restore)status('Could not restore sign-in. Local play is available.');}return false;}finally{if(run===epoch&&authRefresh===job){authRefresh=null;if(restore){busy=false;void paint().catch(()=>{});}}}}
  function startStatusTimer(){clearInterval(timer);timer=setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine)void perform('status',{},true);},15000);}
  function checkAuth(){if(!session)return;if(Date.now()>=expiresAt){const resume=trusted&&!enhanced()&&!!readTrusted()&&!authRefresh;clearSession(!resume);status(resume?'Session locked. Reconnecting when online…':'Session expired. Sign in again.');if(resume&&navigator.onLine)void refreshSession(true);}else if(expiresAt-Date.now()<90000&&navigator.onLine)void refreshSession();}
  authTimer=setInterval(checkAuth,5000);
  window.btsPrivacyChanged=async mode=>{if(mode==='enhanced'){trusted=false;forgetTrusted();const scope=vaultScope;vaultVersion++;vaultAttempted=true;remembered=false;$c('roundRemember').checked=false;if(scope)try{await BTSKeyVault.forget(scope);}catch{keyNote('Could not remove remembered shared key. Retry Lock & forget key.');}}else{$c('roundRemember').checked=true;}paintSettings();void paintRound();};

  const note=(text)=>{status(text);say(text);};
  async function http(path,body,token){
    const headers={apikey:key,'Content-Type':'application/json'};if(token)headers.Authorization='Bearer '+token;
    const response=await fetch(base+path,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});
    if(!response.ok){const err=new Error(response.status===401?'Session expired or sign-in failed.':response.status===429?'Too many requests. Try again later.':'Request failed. Check your connection, account, or invitation.');err.code=response.status;throw err;}
    return response.status===204?null:response.json();
  }
  async function rpc(action,args={}){if(!session)throw Error('Sign in first.');return http('/rest/v1/rpc/bts_couples',{p_action:action,...args},session.access_token);}
  async function cardKey(c){const input=JSON.stringify([c.id,c.text.normalize('NFKC').trim()]);if(!hashes.has(input))hashes.set(input,Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input))),x=>x.toString(16).padStart(2,'0')).join(''));return hashes.get(input);}
  function completion(k){const a=(snapshot?.progress||[]).filter(p=>p.key===k);return {mine:a.some(p=>p.mine===true),partner:a.some(p=>p.mine===false)};}
  function refreshCard(){const c=currentCard(), k=c&&byId.get(c.id);hide('coupleCard',!paired()||!c);if(!paired()||!c)return;const p=completion(k);$c('coupleCardStatus').textContent=(stale?'Last known: ':'')+(p.mine&&p.partner?'Both answered':p.mine?'You answered · waiting for partner':p.partner?'Partner answered · your turn':'Neither marked answered');$c('coupleAnswer').textContent=p.mine?'Undo my shared completion':'Mark my answer complete';$c('coupleAnswer').disabled=busy||stale||!k||!navigator.onLine;}
  window.btsSharedCompleted=c=>{const k=byId.get(c.id);if(!paired()||!$c('coupleAvoid').checked||!k)return false;const p=completion(k);return p.mine&&p.partner;};
  window.btsRenderCoupleCard=refreshCard;
  async function paint(){const rev=++paintVersion;hide('coupleUnavailable',configured);hide('coupleLogin',!configured||!!session);hide('coupleAccount',!session);hide('coupleNoRoom',!!snapshot?.room);hide('coupleRoom',!snapshot?.room);hide('couplePending',!!snapshot?.room?.paired);hide('couplePaired',!paired());hide('coupleInvitePanel',!snapshot?.room?.invite);$c('coupleInviteCode').value=snapshot?.room?.invite||'';paintSettings();$c('coupleRoomStatus').textContent=stale?'Connection unavailable — last known progress only.':snapshot?.room?.paired?'Paired with your partner':snapshot?.room?'Waiting for your partner':'Not paired';
    const cards=session?await Promise.all(state.cards.map(async c=>[c,await cardKey(c)])):[];if(rev!==paintVersion)return;byId=new Map(cards.map(([c,k])=>[c.id,k]));const root=$c('coupleProgress');root.replaceChildren();let mine=0,partner=0,both=0,unknown=0;const keys=new Set((snapshot?.progress||[]).map(p=>p.key)), known=new Map(cards.map(([c,k])=>[k,c]));for(const k of keys){const p=completion(k);if(p.mine&&p.partner)both++;else if(p.mine)mine++;else partner++;const c=known.get(k);if(!c){unknown++;continue;}const entry=el('article',undefined,'entry');entry.append(el('p',c.text),el('div',p.mine&&p.partner?'Both answered':p.mine?'Only me':'Only partner','meta'));root.append(entry);}$c('coupleMine').textContent=mine;$c('couplePartner').textContent=partner;$c('coupleBoth').textContent=both;$c('coupleUnknown').textContent=unknown?`${unknown} shared card(s) not matched to this library. Import the same card library.`:'';renderDecks();refreshCard();void paintRound();
  }
  function clearSession(remove=true){window.btsLockJournal?.();if(remove)forgetTrusted();trusted=false;expiresAt=0;authRefresh=null;sharedRevision++;sharedPoll=null;profileBusy=false;profile=null;vaultScope=null;vaultAttempted=false;vaultVersion++;remembered=false;roundReset();epoch++;session=null;snapshot=null;busy=false;stale=false;clearInterval(timer);timer=null;$c('couplePassword').value='';void paint().catch(()=>{});}
  // Read-only synchronization must not disable controls or re-render unchanged views.
  async function perform(action,args={},silent=false){
    if(!session||busy)return false;
    const reading=action==='status';
    if(reading&&sharedPoll)return false;
    if(!reading){sharedRevision++;sharedPoll=null;busy=true;refreshCard();}
    const run=epoch, revision=sharedRevision, ticket={};
    if(reading)sharedPoll=ticket;
    const valid=()=>run===epoch&&revision===sharedRevision&&!!session&&(!reading||sharedPoll===ticket);
    const before=JSON.stringify([snapshot,profile,stale,roundSecret?.check,remembered,vaultScope]);
    try{
      const next=await rpc(action,args);if(!valid())return false;
      snapshot=next;stale=false;await syncProfile(run,undefined,valid);if(!valid())return false;
      if(!silent)status('Shared progress updated.');
      return true;
    }catch(e){if(!valid())return false;if(e.code===401){clearSession();status(e.message);return false;}stale=true;status(e.message);if(!silent)say(e.message);return false;}
    finally{if(valid()){
      if(reading)sharedPoll=null;else busy=false;
      const after=JSON.stringify([snapshot,profile,stale,roundSecret?.check,remembered,vaultScope]);
      if(!reading||before!==after){await paint().catch(()=>status('Could not update local display.'));}
      if(run===epoch&&revision===sharedRevision)roundAfterPair();
    }}
  }
  $c('coupleLogin').onsubmit=async e=>{e.preventDefault();if(busy||!configured)return;busy=true;const run=++epoch;try{const email=$c('coupleEmail').value.trim(),password=$c('couplePassword').value;const result=await http('/auth/v1/token?grant_type=password',{email,password});if(run!==epoch)return;$c('couplePassword').value='';acceptSession(result);trusted=$c('staySignedIn').checked&&!enhanced();snapshot=null;persistTrusted();busy=false;await window.btsJournalSignIn?.(accountScope());if(run!==epoch)return;await perform('status');if(session&&run===epoch)startStatusTimer();}catch(e){if(run===epoch)status(e.message);}finally{$c('couplePassword').value='';if(run===epoch){busy=false;await paint().catch(()=>{});}}};
  $c('coupleLogout').onclick=async()=>{const token=session?.access_token,scope=vaultScope,forgetRound=enhanced()||!trusted;clearSession();status('Signed out.');if(forgetRound&&scope)try{await BTSKeyVault.forget(scope);}catch{status('Signed out, but could not remove the remembered shared key.');}if(token)void http('/auth/v1/logout?scope=local',{},token).catch(()=>{});};
  $c('rememberSignInSetting').onchange=()=>{if(!session||enhanced())return;trusted=$c('rememberSignInSetting').checked;persistTrusted();if(trusted)$c('roundRemember').checked=true;status(trusted?'This device will stay signed in.':'Sign-in will not be remembered after reopening.');};
  $c('coupleCreate').onclick=()=>perform('create');$c('coupleJoin').onsubmit=e=>{e.preventDefault();const value=$c('coupleInviteInput').value.trim();if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)){status('Paste a valid invitation code.');return;}void perform('join',{p_invite:value});$c('coupleInviteInput').value='';};
  $c('coupleInvite').onclick=()=>perform('invite');$c('coupleCancelInvite').onclick=()=>perform('revoke');$c('coupleCopyInvite').onclick=async()=>{try{await navigator.clipboard.writeText($c('coupleInviteCode').value);status('Invitation copied. Share privately.');}catch{status('Select and copy the invitation manually.');}};$c('coupleLeave').onclick=()=>{if(confirm('End pairing for both people and delete all shared progress? Local cards and responses are kept.'))void perform('leave');};$c('coupleRefresh').onclick=()=>perform('status');$c('coupleAvoid').onchange=()=>renderDecks();
  $c('coupleAnswer').onclick=async()=>{const c=currentCard();if(!c||!paired()||busy||stale)return;const run=epoch,k=await cardKey(c);if(run!==epoch)return;const p=completion(k);await perform('answer',{p_card:k,p_done:!p.mine});if(!stale&&run===epoch)note('Shared completion updated. Your written responses remain local.');};
  // Recalculate matching card fingerprints after edits/imports, without sending them.
  window.btsRefreshLocalMatches=()=>{if(session){byId.clear();refreshCard();void paint().catch(()=>{});}};
  addEventListener('online',()=>{checkAuth();if(session)void perform('status',{},true);else if(!busy)void refreshSession(true);});addEventListener('offline',()=>{sharedPoll=null;stale=true;void paint().catch(()=>{});});function resumeConnection(){if(document.visibilityState!=='visible'||!navigator.onLine)return;checkAuth();if(session)void perform('status',{},true);else if(!busy&&!authRefresh)void refreshSession(true);}
  document.addEventListener('visibilitychange',resumeConnection);addEventListener('pageshow',e=>{if(e.persisted)resumeConnection();});
  // v0.3.1: a single server-authoritative round, separate from the legacy completion marks.
  let round=null, roundSecret=null, roundBusy=false, roundStale=false, roundTimer=null, roundPaintVersion=0, roundGeneration=0, roundPlain=null, revealShown=null, roundPoll=null, roundKnown=false;
  const roundNote=t=>{$c('roundStatus').textContent=t;};
  const keyNote=t=>{$c('keyVaultStatus').textContent=t;roundNote(t);};
  let profile=null, vaultScope=null, vaultAttempted=false, vaultVersion=0, remembered=false, profileBusy=false;
  const myName=()=>profile?.username||'You', partnerName=()=>profile?.partner||'Your partner';
  function paintSettings(){
    $c('staySignedIn').disabled=enhanced();if(enhanced())$c('staySignedIn').checked=false;hide('trustedSettings',enhanced());$c('rememberSignInSetting').checked=trusted&&!enhanced();
    hide('settingsAccount',!session);hide('settingsSignedOut',!!session);hide('settingsSignIn',!!session);hide('settingsPaired',!paired());hide('settingsRoom',!session||!snapshot?.room);
    $c('settingsEmail').textContent=session?.user?.email||'';$c('coupleIdentity').textContent=profile?.username||'Signed in';
    hide('couplePairNames',!paired());$c('couplePairNames').textContent=paired()?myName()+'  ♥  '+partnerName():'';
    $c('roundMyLabel').textContent=profile?.username?profile.username+' (my answer)':'My answer';$c('roundPartnerLabel').textContent=profile?.partner?profile.partner+' — answer':"Partner’s answer";
    const field=$c('usernameInput'),value=profile?.username||'';if(field.dataset.loaded!==value){field.value=value;field.dataset.loaded=value;}
    if(!session){field.value='';field.dataset.loaded='';$c('profileStatus').textContent='';}
    $c('usernameSave').disabled=!session||profileBusy;
  }
  async function syncProfile(run=epoch, username, valid=()=>run===epoch){
    if(!session)return false;
    try{const data=await http('/rest/v1/rpc/bts_profile',username===undefined?{}:{p_username:username},session.access_token);if(!valid())return false;
      profile=data;const id=session.user?.id,room=paired()?data.room:null;const scope=id&&room?JSON.stringify([base,id,room]):null;
      if(scope!==vaultScope){const prior=vaultScope;vaultVersion++;vaultScope=scope;vaultAttempted=false;remembered=false;if(prior){roundReset();void BTSKeyVault.forget(prior).catch(()=>{keyNote('Could not remove the previous room key from browser storage.');});}}
      if(scope&&!vaultAttempted){vaultAttempted=true;$c('roundRemember').checked=trusted&&!enhanced();const version=vaultVersion;try{const saved=enhanced()?null:await BTSKeyVault.load(scope);if(valid()&&version===vaultVersion&&scope===vaultScope&&paired()&&saved&&!roundSecret){roundSecret=saved;remembered=true;$c('roundRemember').checked=true;keyNote('Privacy key restored on this trusted device.');}}catch{if(valid()&&version===vaultVersion)keyNote('Remembered key unavailable. Unlock manually.');}}
      if(!valid())return false;if(username!==undefined)$c('profileStatus').textContent='Username saved.';else if($c('profileStatus').textContent.startsWith('Profile unavailable.'))$c('profileStatus').textContent='';return true;
    }catch(e){if(valid()){if(e.code===401){clearSession();status('Session expired. Sign in again to continue.');}else $c('profileStatus').textContent='Profile unavailable. Run couples-profiles.sql if not installed, then refresh shared progress.';}return false;}
  }
  $c('usernameForm').onsubmit=async e=>{e.preventDefault();if(!session||busy||profileBusy)return;const run=epoch,username=$c('usernameInput').value.trim();if(username.length>32||/[\x00-\x1f\x7f]/.test(username))return;sharedRevision++;sharedPoll=null;profileBusy=true;busy=true;try{await syncProfile(run,username);}finally{if(run===epoch){busy=false;profileBusy=false;paintSettings();void paintRound();}}};
  $c('goKeySettings').addEventListener('click',()=>{$c('roundKeyPanel').open=true;});
  $c('roundForget').onclick=async()=>{const run=epoch,scope=vaultScope;vaultVersion++;vaultAttempted=true;roundSecret=null;remembered=false;$c('roundRemember').checked=false;$c('roundKeyInput').value='';clearReveal();void paintRound();try{if(scope)await BTSKeyVault.forget(scope);if(run===epoch)keyNote('Privacy key locked and forgotten on this browser.');}catch{if(run===epoch)keyNote('Key locked, but removing the stored key failed. Try again.');}};

  function roundReset(){hide('roundReveal',true);$c('roundReveal').classList.remove('round-enter');heartState('idle');revealShown=null;roundGeneration++;roundPoll=null;roundKnown=false;clearInterval(roundTimer);roundTimer=null;round=null;roundSecret=null;roundPlain=null;remembered=false;$c('roundRemember').checked=false;roundBusy=false;roundStale=false;roundPaintVersion++;for(const id of ['roundKeyInput','roundAnswer'])$c(id).value='';for(const id of ['roundMyText','roundPartnerText'])$c(id).textContent='';$c('roundKeyPanel').open=false;hide('roundArea',true);roundNote('');$c('keyVaultStatus').textContent='';}
  function roundOptions(id,choices){const select=$c(id),signature=JSON.stringify(choices);if(select.dataset.signature!==signature){fillSelect(id,choices,'all');select.dataset.signature=signature;}}
  function roundEditions(){const game=$c('roundGame').value,editions=game==='all'?[...new Set(state.games.flatMap(g=>g.editions))]:gameOf(game)?.editions||[];roundOptions('roundEdition',[['all','All editions'],...editions.map(e=>[e,e])]);}
  function roundFilters(){roundOptions('roundGame',[['all','All games'],...state.games.map(g=>[g.id,g.name])]);roundEditions();roundOptions('roundDeck',[['all','Surprise me'],...state.decks.map(d=>[d.id,d.emoji+' '+d.name])]);renderRoundDecks();}
  function roundChoices(){const game=$c('roundGame').value,edition=$c('roundEdition').value,deck=$c('roundDeck').value;return state.cards.filter(c=>(game==='all'||c.game===game)&&(edition==='all'||c.edition===edition)&&(deck==='all'||c.deck===deck)&&(()=>{const p=completion(byId.get(c.id));return !(p.mine&&p.partner);})());}
  function renderRoundDecks(){const root=$c('roundDecks'),decks=[...state.decks,{id:'all',name:'Surprise me',emoji:'🎲'}],sig=JSON.stringify(decks);if(root.dataset.signature!==sig){root.dataset.signature=sig;root.replaceChildren();for(const d of decks){const b=btn('',()=>{$c('roundDeck').value=d.id;renderRoundDecks();},'deck');b.dataset.deck=d.id;b.append(el('span',d.emoji),el('div',d.name));root.append(b);}}for(const b of root.children){const selected=b.dataset.deck===$c('roundDeck').value;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));b.disabled=roundBusy;}const g=$c('roundGame'),e=$c('roundEdition');$c('roundCollectionLabel').textContent=g.selectedOptions[0]?.textContent+(e.value==='all'?'':' · '+e.value);$c('roundCount').textContent=roundChoices().length+' available';}
  function heartState(mode){const card=$c('roundCard');if(card.dataset.heart!==mode)card.dataset.heart=mode;}
  function clearReveal(){hide('roundReveal',true);roundPlain=null;$c('roundMyText').textContent='';$c('roundPartnerText').textContent='';}

  function roundCard(r=round){return r&&state.cards.find(c=>byId.get(c.id)===r.card);}
  function roundReady(){return paired()&&roundKnown&&!stale&&!roundStale&&!roundBusy&&navigator.onLine;}
  function roundKeyMatches(){return !!roundSecret&&(!round||roundSecret.check===round.keyCheck);}
  function setRound(next){if(round?.id!==next?.id){$c('roundReveal').classList.remove('round-enter');revealShown=null;heartState('idle');hide('roundReveal',true);$c('roundAnswer').value='';roundPlain=null;$c('roundMyText').textContent='';$c('roundPartnerText').textContent='';}round=next||null;}
  async function paintRound(){const v=++roundPaintVersion;hide('roundArea',!paired());if(!paired())return;roundFilters();const r=round, ready=roundReady(), keyOK=roundKeyMatches(), c=roundCard(r);
    $c('roundKeyState').textContent=roundSecret?(keyOK?(remembered?'· Unlocked · Remembered':'· Unlocked'):'· Key does not match round'):'· Locked';hide('roundKeyNotice',keyOK);$c('roundKeyNotice').querySelector('span').textContent=roundSecret&&!keyOK?'Your key does not match this round. Check Settings.':'Unlock your shared privacy key to play.';$c('roundRemember').disabled=!vaultScope||roundBusy||enhanced();$c('roundForget').disabled=roundBusy||(!roundSecret&&!vaultScope);
    hide('roundStartPanel',!!r);hide('roundActive',!r);hide('roundDrawControls',!!r);hide('roundDrawHint',!!r);hide('roundCardStatus',!r);$c('roundStart').disabled=!ready||!keyOK;
    $c('roundRefresh').disabled=roundBusy||!navigator.onLine;$c('roundGenerate').disabled=!roundKnown||roundBusy||stale||roundStale||!navigator.onLine;
    $c('roundGenerate').textContent=r?'Cancel round & generate key':'Generate key';
    $c('roundGenerateHint').textContent=!roundKnown?'Checking for an active round…':r?'An active round uses the original key. Enter it to recover your answers, or cancel that round for both players to create a new key. Unsaved cloud answers will be lost.':'Generate a replacement only if needed. Both partners must unlock with the same new key before answering.';$c('roundUnlock').disabled=roundBusy;$c('roundCopyKey').disabled=roundBusy;
    if(!r){heartState('idle');clearReveal();$c('roundMeta').textContent='THE NEXT CONVERSATION';$c('roundQuestion').textContent='Pick a deck to draw your next shared card.';return;}
    const d=c&&deckOf(c.deck);$c('roundMeta').textContent=c?`${d?.emoji||''} ${(d?.name||'Question').toUpperCase()} · ${collectionLabel(c)}`:'Card missing from your library';
    $c('roundQuestion').textContent=c?.text||'Import the same question library (without answers) to play this round.';
    $c('roundMineState').textContent=r.mineDone?'✓ '+myName()+' submitted':'You haven’t submitted';$c('roundPartnerState').textContent=r.partnerDone?'✓ '+partnerName()+' submitted':'Waiting for '+partnerName();$c('roundMineState').classList.toggle('done',r.mineDone);$c('roundPartnerState').classList.toggle('done',r.partnerDone);
    hide('roundForm',r.mineDone||!c||!keyOK);$c('roundSubmit').disabled=!ready||!keyOK||!c;
    if(!r.revealed||!keyOK||roundPlain?.id!==r.id)$c('roundWait').textContent=!keyOK?'Unlock with the same privacy key to participate.':r.revealed?'Both have submitted. Unlocking answers…':r.mineDone?'Your response is locked. Waiting for your partner.':r.partnerDone?'Your partner’s answer is locked until you submit.':'Your answers will stay hidden until both submit.';
    hide('roundSkip',r.revealed);$c('roundSkip').textContent=r.mineSkip?'Undo my skip request':r.partnerSkip?'Agree to skip':'Request skip';$c('roundSkip').disabled=!ready;$c('roundCancel').disabled=!ready;
    if(!r.revealed||!keyOK){clearReveal();heartState(keyOK&&(r.mineDone||r.partnerDone)&&!r.revealed?'waiting':'idle');return;}
    try{const secret=roundSecret;const signature=JSON.stringify([r.id,r.mine,r.partner,r.keyCheck,r.owner]);if(roundPlain?.signature!==signature){clearReveal();heartState('waiting');const [mine,partner]=await Promise.all([BTSRoundCrypto.decrypt(secret.key,r,r.owner,r.mine),BTSRoundCrypto.decrypt(secret.key,r,!r.owner,r.partner)]);if(v!==roundPaintVersion||round?.id!==r.id||roundSecret!==secret)return;roundPlain={id:r.id,mine,partner,signature};}
      const first=revealShown!==r.id;$c('roundMyText').textContent=roundPlain.mine;$c('roundPartnerText').textContent=roundPlain.partner;hide('roundReveal',false);if(first){revealShown=r.id;heartState('ready');$c('roundReveal').classList.add('round-enter');}else if($c('roundCard').dataset.heart!=='ready'){heartState('settled');} $c('roundWait').textContent=roundStale?'Last known round — reconnect before finishing.':'Both responses are unlocked.';$c('roundAckStatus').textContent=r.mineAck?'You finished. Waiting for your partner to finish.':r.partnerAck?'Your partner finished. Save or continue to clear the cloud round.':'Both must finish before a new question can be drawn.';
      $c('roundSave').disabled=!ready||!c||r.mineAck;$c('roundDiscard').disabled=!ready||r.mineAck;
    }catch(e){if(v===roundPaintVersion){clearReveal();heartState('idle');$c('roundWait').textContent='Cannot decrypt these answers. Verify your privacy key; either partner may cancel.';}}
  }
  async function roundRequest(action,args={},silent=false){
    if(!paired()||roundBusy||!navigator.onLine)return false;
    const reading=action==='status';if(reading&&roundPoll)return false;
    const run=epoch,generation=roundGeneration,ticket={};
    if(reading)roundPoll=ticket;else{roundPoll=null;roundBusy=true;void paintRound();}
    const valid=()=>run===epoch&&generation===roundGeneration&&paired()&&(!reading||roundPoll===ticket);
    let changed=!roundKnown;
    try{
      const result=await http('/rest/v1/rpc/bts_round',{p_action:action,...args},session.access_token);
      if(!valid())return false;
      changed=changed||roundStale||JSON.stringify(round)!==JSON.stringify(result.round||null);
      if(changed||!reading)setRound(result.round);
      roundKnown=true;roundStale=false;
      if(!silent||changed)roundNote(action==='status'?'Round up to date.':action==='start'?'Shared question drawn.':action==='submit'?'Answer locked in.':action==='ack'?'Finished.':action==='skip'?'Skip status updated.':'Round deleted.');
      if(action==='submit')$c('roundAnswer').value='';return true;
    }catch(e){if(valid()){if(e.code===401){clearSession();status('Session expired. Sign in again to continue.');return false;}changed=changed||!roundStale;roundStale=true;roundNote('Round request failed. Refresh and check connection. If this is the first setup, run couples-rounds.sql.');}return false;}
    finally{if(valid()){
      if(reading)roundPoll=null;else roundBusy=false;
      if(changed||!reading)await paintRound();
      if(!reading)void perform('status',{},true);
    }}
  }
  function roundAfterPair(){if(!paired()){if(vaultScope){void BTSKeyVault.forget(vaultScope).catch(()=>{});vaultScope=null;vaultVersion++;vaultAttempted=false;}roundReset();return;}if(!roundTimer){roundTimer=setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine&&(!$c('couples').hidden||!$c('settings').hidden))void roundRequest('status',{},true);},5000);void roundRequest('status',{},true);}}
  $c('roundGame').onchange=()=>{roundEditions();renderRoundDecks();};$c('roundEdition').onchange=renderRoundDecks;
  $c('roundRefresh').onclick=()=>roundRequest('status');
  $c('roundGenerate').onclick=async()=>{
    if(!roundReady())return;const run=epoch,generation=roundGeneration;
    if(round){const id=round.id;if(!confirm('Cancel the active round for both partners and generate a new privacy key? Unsaved cloud answers will be lost. Saved journals, pairing and completion history will remain. Both partners must use the new key.'))return;
      const ok=await roundRequest('cancel',{p_round:id});if(!ok||run!==epoch||generation!==roundGeneration||round)return;}
    if(run!==epoch||generation!==roundGeneration||!paired()||round)return;
    $c('roundKeyInput').value=BTSRoundCrypto.generate();keyNote('New key generated, not yet active. Copy it privately to your partner, keep a safe copy, then unlock on both devices.');
  };
  $c('roundCopyKey').onclick=async()=>{const code=$c('roundKeyInput').value.trim();if(!/^[0-9a-f]{64}$/i.test(code)){keyNote('Enter or generate a key first.');return;}try{await navigator.clipboard.writeText(code);keyNote('Key copied. Share privately, not in public posts.');}catch{keyNote('Clipboard unavailable. Select the key field and copy manually.');}};
  $c('roundUnlock').onclick=async()=>{const run=epoch,version=++vaultVersion,scope=vaultScope,want=$c('roundRemember').checked&&!enhanced();vaultAttempted=true;try{const next=await BTSRoundCrypto.unlock($c('roundKeyInput').value);if(run!==epoch||version!==vaultVersion||!paired())return;if(round&&next.check!==round.keyCheck)throw Error('That key does not match this round.');roundSecret=next;remembered=false;$c('roundKeyInput').value='';let msg='Privacy key unlocked for this session.';if(scope&&scope===vaultScope){try{if(want){await BTSKeyVault.save(scope,next);if(run===epoch&&version===vaultVersion){remembered=true;msg='Privacy key unlocked and remembered on this browser.';}}else await BTSKeyVault.forget(scope);}catch{msg='Key unlocked, but browser key storage could not be updated.';}}if(run!==epoch||version!==vaultVersion)return;keyNote(msg);await paintRound();}catch(e){if(run===epoch&&version===vaultVersion)keyNote(e.message);}};
  $c('roundStart').onclick=async()=>{if(!roundReady()||round||!roundSecret)return;const run=epoch;const choices=roundChoices();if(!choices.length){roundNote('No unanswered matching cards. Choose another collection or depth.');return;}const c=choices[crypto.getRandomValues(new Uint32Array(1))[0]%choices.length],k=await cardKey(c);if(run===epoch&&roundReady()&&!round&&roundSecret)void roundRequest('start',{p_card:k,p_key_check:roundSecret.check});};
  $c('roundForm').onsubmit=async e=>{e.preventDefault();if(!roundReady()||!roundKeyMatches()||!round||round.mineDone||!roundCard())return;const r=round,secret=roundSecret,run=epoch,text=$c('roundAnswer').value.trim();if(!text||text.length>12000)return;try{const payload=await BTSRoundCrypto.encrypt(secret.key,r,r.owner,text);if(run===epoch&&round?.id===r.id&&roundSecret===secret&&roundReady())void roundRequest('submit',{p_round:r.id,p_key_check:secret.check,p_payload:payload});}catch{roundNote('Could not encrypt answer. Nothing was sent.');}};
  $c('roundSkip').onclick=()=>{if(round&&!round.revealed&&roundReady())void roundRequest('skip',{p_round:round.id});};
  $c('roundCancel').onclick=()=>{if(round&&roundReady()&&confirm('Cancel this round for both partners and delete its live cloud answers? Unsaved responses will be lost. Already recorded completion marks remain.'))void roundRequest('cancel',{p_round:round.id});};
  $c('roundSave').onclick=async()=>{const r=round,c=roundCard(),p=roundPlain,run=epoch;if(!r||!c||!p||p.id!==r.id||!roundReady()||r.mineAck)return;if(!journalCanWrite()){roundNote('Unlock the personal journal in Settings before saving. The shared round is retained.');return;}const old=responseOf(c.id);if(old&&(old.mine.text&&old.mine.text!==p.mine||old.partner.text&&old.partner.text!==p.partner)&&!confirm('Replace the previous locally saved response(s) for this card?'))return;const at=new Date().toISOString(),history=state.history.some(h=>h.id===c.id)?state.history:[...state.history,{id:c.id,at}];try{await journalCommit(state,{...state,responses:[...state.responses.filter(x=>x.id!==c.id),{id:c.id,mine:{text:p.mine,at},partner:{text:p.partner,at}}],history});renderAll();if(run!==epoch||round?.id!==r.id)return;roundNote('Both answers saved on this device.');void roundRequest('ack',{p_round:r.id});}catch(e){if(run===epoch)roundNote('Local save failed. Answers remain in the round; do not finish yet. '+e.message);}};
  $c('roundDiscard').onclick=()=>{if(round?.revealed&&roundPlain?.id===round.id&&roundReady()&&!round.mineAck&&confirm('Finish without saving these answers on this device? Cloud copies disappear when both finish.'))void roundRequest('ack',{p_round:round.id});};
  addEventListener('offline',()=>{roundPoll=null;roundStale=true;void paintRound();});
  addEventListener('online',()=>{if(paired())void roundRequest('status',{},true);});
  document.addEventListener('visibilitychange',()=>{if(paired()&&document.visibilityState==='visible'&&navigator.onLine)void roundRequest('status',{},true);});

  document.querySelectorAll('[data-view="settings"]').forEach(b=>b.addEventListener('click',()=>{paintSettings();if(paired()&&!roundKeyMatches())$c('roundKeyPanel').open=true;void paintRound();}));
  addEventListener('storage',event=>{if(event.key===SESSION_KEY||event.key===null){if(session||authRefresh){clearSession(false);status('Sign-in changed in another tab. Sign in again if needed.');}}});
  if(enhanced())forgetTrusted();
  void paint().catch(()=>{});if(configured&&!enhanced()&&navigator.onLine)void refreshSession(true);
})();
