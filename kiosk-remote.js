(function(){
 let started=false;
 function start(){
 const adapter=window.EduvizeKioskRemoteAdapter,R=window.EduvizeRemote;
 if(started||!adapter||!R)return;
 started=true;
 const preview=adapter.preview?.()===true;
 if(!preview&&!adapter.enabled())return;
 const host=document.createElement('div');host.className='kiosk-remote-pair';host.setAttribute('aria-label','Ovládání telefonem');
 const qrButton=document.createElement('button');qrButton.type='button';qrButton.className='kiosk-remote-qr';qrButton.setAttribute('aria-label','Zvětšit QR kód pro ovládání kiosku');qrButton.hidden=true;
 const image=document.createElement('img');image.alt='QR kód pro ovládání této obrazovky telefonem';qrButton.append(image);
 const pairCode=document.createElement('b');pairCode.className='kiosk-remote-code';pairCode.hidden=true;
 const details=document.createElement('div'),title=document.createElement('strong'),status=document.createElement('span'),disconnect=document.createElement('button');title.textContent='Ovládat telefonem';status.setAttribute('role','status');disconnect.className='edu-admin__button edu-admin__button--secondary';disconnect.textContent='Odpojit telefon';disconnect.hidden=true;details.append(title,pairCode,status,disconnect);host.append(qrButton,details);
 const statusPanel=document.getElementById('statusPanel'),pageHeader=document.querySelector('.wrap>header');
 const placeInHeader=()=>{const target=statusPanel&&!statusPanel.hidden?statusPanel:pageHeader;if(!target)return;if(host.parentElement!==target)target.append(host);document.body.classList.toggle('kiosk-remote-in-status',target===statusPanel&&!host.hidden);};
 if(statusPanel)new MutationObserver(placeInHeader).observe(statusPanel,{attributes:true,attributeFilter:['hidden']});
 placeInHeader();
 if(preview){
 host.classList.add('kiosk-remote-pair--preview');
 title.textContent='Ovládání telefonem · náhled';
 status.textContent='Připravuji QR…';
 }
 const dialog=document.createElement('dialog');dialog.className='kiosk-remote-dialog';dialog.setAttribute('aria-label','QR kód pro ovládání kiosku');
 const dialogTitle=document.createElement('h2');dialogTitle.textContent='Ovládat telefonem';
 const dialogImage=document.createElement('img');dialogImage.alt='QR kód pro připojení telefonu ke kiosku';
 const dialogCode=document.createElement('p');dialogCode.className='kiosk-remote-dialog__code';
 const dialogHint=document.createElement('p');dialogHint.textContent='Načtěte QR telefonem nebo zadejte kód v ovladači.';
 const closeQR=document.createElement('button');closeQR.type='button';closeQR.className='edu-admin__button edu-admin__button--secondary';closeQR.textContent='Zavřít';closeQR.onclick=()=>dialog.close();
 dialog.append(dialogTitle,dialogImage,dialogCode,dialogHint,closeQR);document.body.append(dialog);
 qrButton.onclick=()=>{if(!blobUrl||dialog.open)return;dialogImage.src=blobUrl;dialogCode.textContent=pairCode.textContent;dialog.showModal();};
 let session=null,ack=0,pair='',blobUrl='',stopped=false,failures=0,timer=null,generation=0,connected=false,result=null;
 let lastSnapshot=null,lastSentSnapshot='',lastSnapshotAt=0;
 if(preview){
  const syncPreview=()=>{const disabled=adapter.previewEnabled?.()===false;host.hidden=disabled;if(disabled){qrButton.hidden=true;pairCode.hidden=true;disconnect.hidden=true;if(dialog.open)dialog.close();}else if(blobUrl&&!connected){qrButton.hidden=false;pairCode.hidden=false;}placeInHeader();};
  window.addEventListener('eduvize-kiosk-remote-update',syncPreview);
  syncPreview();
 }
 const identity=adapter.publication?.();
 const valid=()=>{const current=adapter.publication?.();return !stopped&&(preview||adapter.enabled())&&(!identity||current?.outputId===identity.outputId&&current?.publishedRevision===identity.publishedRevision);};
 function stop(){stopped=true;generation++;clearTimeout(timer);if(dialog.open)dialog.close();qrButton.hidden=true;pairCode.hidden=true;disconnect.hidden=true;if(blobUrl){URL.revokeObjectURL(blobUrl);blobUrl='';}session=null;host.hidden=true;document.body.classList.remove('kiosk-remote-in-status');window.dispatchEvent(new Event('eduvize-kiosk-remote-disconnected'));}
 window.addEventListener('eduvize-kiosk-remote-stop',stop);window.addEventListener('pagehide',stop,{once:true});
 const snapshot=()=>{const value=adapter.snapshot();return {...value,revision:R.revision(identity?[...value.items,{id:'publication:'+identity.outputId,label:value.activeRefId||''}]:value.items)};};
 async function refreshQR(value){const ticket=generation;const blob=await R.request('/sessions/'+session.id+'/qr',session.owner);if(ticket!==generation||!valid()||preview&&adapter.previewEnabled?.()===false)return;if(blobUrl)URL.revokeObjectURL(blobUrl);blobUrl=URL.createObjectURL(blob);image.src=blobUrl;dialogImage.src=blobUrl;qrButton.hidden=false;pair=value;}
 disconnect.onclick=async()=>{disconnect.disabled=true;try{await R.request('/sessions/'+session.id+'/disconnect',session.owner,{});pair='';status.textContent='Telefon odpojen.';}catch(e){status.textContent=e.message;}finally{disconnect.disabled=false;}};
 async function tick(){if(!valid()){stop();return;}if(preview&&adapter.previewEnabled?.()===false){timer=setTimeout(tick,1500);return;}const ticket=generation;let changed=false;try{
  if(!session){
   let created;
   lastSnapshot=snapshot();lastSnapshotAt=performance.now();
   if(preview){const adminToken=await window.EduvizeKioskOutputLink.previewToken();if(!adminToken)throw Error('Náhled vyžaduje přihlášení školy.');created=await R.request('/preview/sessions',adminToken,lastSnapshot);}
   else created=await R.request('/sessions',null,{...lastSnapshot,...(identity||{})});
   if(ticket!==generation||!valid())return;session=created;ack=0;pair='';result=null;lastSentSnapshot=JSON.stringify(lastSnapshot);
  }
  if(!lastSnapshot||performance.now()-lastSnapshotAt>=300){lastSnapshot=snapshot();lastSnapshotAt=performance.now();}
  const serialized=JSON.stringify(lastSnapshot),reported=result;
  const body={ack,result:reported};if(serialized!==lastSentSnapshot)body.snapshot=lastSnapshot;
  const state=await R.request('/sessions/'+session.id+'/heartbeat',session.owner,body);
  if(ticket!==generation||!valid()||preview&&adapter.previewEnabled?.()===false)return;if(body.snapshot)lastSentSnapshot=serialized;if(result===reported)result=null;failures=0;const wasConnected=connected;connected=!!state.connected;pairCode.hidden=connected||!state.pairCode;const code=state.pairCode?'Kód: '+state.pairCode.slice(0,4)+' '+state.pairCode.slice(4):'';if(pairCode.textContent!==code)pairCode.textContent=code;if(dialogCode.textContent!==code)dialogCode.textContent=code;disconnect.hidden=!connected;host.classList.toggle('kiosk-remote-pair--connected',connected);
  if(wasConnected!==connected)window.dispatchEvent(new Event(connected?'eduvize-kiosk-remote-connected':'eduvize-kiosk-remote-disconnected'));
  if(state.connected){if(dialog.open)dialog.close();qrButton.hidden=true;if(status.textContent!=='Telefon je připojený')status.textContent='Telefon je připojený';}
  else{if(pair!==state.pairToken)await refreshQR(state.pairToken);if(status.textContent!=='Načtěte QR nebo zadejte kód')status.textContent='Načtěte QR nebo zadejte kód';}
  if(ticket!==generation||!valid())return;for(const command of state.commands){if(command.sequence<=ack)continue;ack=command.sequence;const current=snapshot(),allowed=command.revision===current.revision||command.id==='home'||command.id==='back'||!command.id.startsWith('control:')&&current.items.some(item=>item.id===command.id);if(allowed)adapter.activate(command.id);changed=true;lastSnapshotAt=0;result=command.requestId?{sequence:command.sequence,requestId:command.requestId,applied:allowed}:null;}
 }catch(e){if(ticket!==generation||!valid())return;failures++;connected=false;window.dispatchEvent(new Event('eduvize-kiosk-remote-disconnected'));if(dialog.open)dialog.close();qrButton.hidden=true;pairCode.hidden=true;status.textContent=preview?(e.message||'Mobilní ovládání není dostupné'):'Mobilní ovládání není dostupné';if([401,410].includes(e.status)){session=null;pair='';lastSnapshot=null;lastSentSnapshot='';}}
 finally{if(valid())timer=setTimeout(tick,changed?0:Math.min(30000,failures?2000*2**Math.min(failures,4):connected?150:500));}}
 // Start pairing after the first screen has painted. Session creation and QR
 // generation need the same public API and must not delay the kiosk menu.
 timer=setTimeout(tick,300);
 }
 window.addEventListener('eduvize-kiosk-ready',start);
 start();
})();

