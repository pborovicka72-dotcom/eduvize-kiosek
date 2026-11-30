/* Shared application routing for the kiosk and its configuration previews. */
(function (root) {
  'use strict';
  const version = '20261106-school-calendar-1';
  const urls = Object.freeze({
    gallery:(location.origin+"/eduvize-styly/fotogalerie/index.html"),
    'school-calendar':new URL('/eduvize-skolni-kalendar/',root.location?.origin||(location.origin+"")).href,
    'day-progress':(location.origin+"/prubeh-dne/index.html"),
    menu: (location.origin+"/jidelnicek/index.html"),
    'school-systems': (location.origin+"/skolni-systemy/index.html"),
    weather: (location.origin+"/pocasi/display"),
    holidays: (location.origin+"/eduvize-svatky/"),
    transport: (location.origin+"/eduvize-jizdni-rady/index.html"),
    wisdom: (location.origin+"/eduvize-moudrost-dne/index.html"),
    documents: (location.origin+"/display"),
    news: (location.origin+"/aktuality/?display=1&v=20261101-all-align-9")
  });
  const names=Object.freeze({gallery:'Fotogalerie','school-calendar':'Školní kalendář','day-progress':'Průběh dne',menu:'Jídelníček','school-systems':'Školní informační systémy',weather:'Počasí',holidays:'Svátky a jmeniny',transport:'Jízdní řády',wisdom:'Moudrost dne',documents:'Dokumenty školy',news:'Aktuality školy'});
  function selectApp(item,app){if(!urls[app])return;item.type='app';item.target=app;item.label=names[app];delete item.appUrl;if(app==='school-systems')item.appUrl=urls[app]+'?view=timetable';}

  const schoolViews=Object.freeze({overview:'Školní přehled',timetable:'Rozvrhy tříd · aktuální',permanent:'Rozvrhy tříd · stálé',teacher_timetable:'Rozvrhy učitelů · aktuální',teacher_permanent:'Rozvrhy učitelů · stálé',changes:'Suplování',staffchanges:'Náhrady učitelů',guards:'Změny dozorů',events:'Události',notices:'Oznámení',substitution_overview:'Přehled suplování'});
  const schoolProviders=Object.freeze({bakalari:'Bakaláři',edupage:'EduPage',edookit:'Edookit',skolaonline:'Škola OnLine'});
  function schoolSettings(item){
    const u=new URL(identify(item.appUrl)==='school-systems'?item.appUrl:urls['school-systems']);
    return {provider:Object.hasOwn(schoolProviders,u.searchParams.get('provider'))?u.searchParams.get('provider'):'bakalari',view:Object.hasOwn(schoolViews,u.searchParams.get('view'))?u.searchParams.get('view'):'permanent'};
  }
  function setSchoolSetting(item,key,value){
    if(item.type!=='app'||item.target!=='school-systems'||!Object.hasOwn(key==='provider'?schoolProviders:key==='view'?schoolViews:{},value))return;
    const u=new URL(identify(item.appUrl)==='school-systems'?item.appUrl:urls['school-systems']);
    u.searchParams.set(key,value);item.appUrl=u.href;
  }
  function schoolEditor(host,item,onChange){
    const settings=schoolSettings(item);
    for(const [key,title,options] of [['provider','Školní systém',schoolProviders],['view','Typ obsahu',schoolViews]]){
      const label=document.createElement('label');label.className='edu-admin__field';label.textContent=title;
      const select=document.createElement('select');
      for(const [value,name] of Object.entries(options)){const option=document.createElement('option');option.value=value;option.textContent=name;select.append(option);}
      select.value=settings[key];select.onchange=()=>{setSchoolSetting(item,key,select.value);onChange();};label.append(select);host.append(label);
    }
    const hint=document.createElement('p');hint.className='edu-admin__hint';hint.textContent='Dostupnost obsahu závisí na připojeném systému a oprávněních školy. Další nastavení lze převzít vložením odkazu z administrace Školních systémů.';host.append(hint);
    const label=document.createElement('label');label.className='edu-admin__field';label.textContent='Nastavený odkaz ze Školních systémů (volitelné)';
    const input=document.createElement('input');input.type='url';input.value=item.appUrl||'';input.placeholder=urls['school-systems'];
    input.onchange=()=>{const value=input.value.trim();if(value&&identify(value)!=='school-systems'){input.setCustomValidity('Vložte odkaz na aplikaci Školní informační systémy.');input.reportValidity();return;}input.setCustomValidity('');if(value)item.appUrl=value;else delete item.appUrl;onChange();};label.append(input);host.append(label);
  }

  function buttonKey(item){return JSON.stringify([item?.type,item?.target,item?.appUrl||'',item?.label||'']);}
  function weatherText(item){try{return new URL(item.appUrl||item.target).searchParams.get(weatherStyle(item)==='station'?'station_text':'text')!=='off';}catch{return true;}}
  function setWeatherText(item,enabled){
    if(item.type!=='app'||item.target!=='weather')return;
    const url=identify(item.appUrl)==='weather'?new URL(item.appUrl):new URL(urls.weather);
    url.searchParams.set(weatherStyle(item)==='station'?'station_text':'text',enabled?'on':'off');item.appUrl=url.href;
  }
  const paths = {gallery:'eduvize-styly/fotogalerie','school-calendar':'eduvize-skolni-kalendar',holidays: 'eduvize-svatky', transport: 'eduvize-jizdni-rady',
    wisdom: 'eduvize-moudrost-dne', documents: 'eduvize-dokumenty', news: 'eduvize-aktuality'};
  const hosts = {'day-progress':'eduvize-prubeh-dne.onrender.com',menu:'eduvize-jidelnicek.onrender.com','school-systems': 'eduvize-skolni-systemy.onrender.com', weather: 'eduvize-weather.onrender.com', documents: 'eduvize-dokumenty-api.onrender.com',
    news: 'eduvize-aktuality.onrender.com'};
  function identify(value) {
    let url;
    try { url = new URL(value); } catch { return null; }
    if (!['https:', 'http:'].includes(url.protocol)||url.username||url.password) return null;
    if (['127.0.0.1','localhost'].includes(url.hostname) && url.port === '8790') return 'menu';
    const hosted=root.EduvizeLinkContract?.identify(url);if(hosted&&Object.hasOwn(urls,hosted))return hosted;
    if(['skola.eduvize.cz','test.skola.eduvize.cz'].includes(url.hostname)&&url.protocol==='https:'&&!url.port){
      const migrated={'/pocasi':'weather','/aktuality':'news','/jidelnicek':'menu','/skolni-systemy':'school-systems','/prubeh-dne':'day-progress','/display':'documents','/eduvize-dokumenty':'documents','/eduvize-jizdni-rady':'transport','/eduvize-moudrost-dne':'wisdom','/eduvize-svatky':'holidays','/eduvize-styly/fotogalerie':'gallery','/eduvize-skolni-kalendar':'school-calendar'};
      for(const [path,app] of Object.entries(migrated))if(url.pathname===path||url.pathname.startsWith(path+'/'))return app;
    }
    for (const [app, path] of Object.entries(paths)) {
      if (url.hostname === 'pborovicka72-dotcom.github.io' &&
          (url.pathname === '/' + path || url.pathname.startsWith('/' + path + '/'))) return app;
    }
    for (const [app, host] of Object.entries(hosts)) if (url.hostname === host) return app;
    return null;
  }
  function documentFile(value){try{const u=new URL(value);if(u.username||u.password)return null;if((u.hostname==='eduvize-dokumenty-api.onrender.com'||['skola.eduvize.cz','test.skola.eduvize.cz'].includes(u.hostname)&&u.protocol==='https:'&&!u.port)&&u.pathname==='/display'&&u.searchParams.has('document')){u.searchParams.set('viewMode','kiosk');u.searchParams.set('interaction','interactive');u.searchParams.set('output','kiosk');u.searchParams.set('eduvize_ui_version',version);return u;}const match=(u.hostname==='eduvize-dokumenty-api.onrender.com'||['skola.eduvize.cz','test.skola.eduvize.cz'].includes(u.hostname)&&u.protocol==='https:'&&!u.port)&&u.pathname.match(/^\/api\/documents\/([^/]+)\/file$/);if(!match)return null;const view=new URL((location.origin+"/display"));for(const [key,value] of u.searchParams)view.searchParams.append(key,value);view.hash=u.hash;view.searchParams.set('document',decodeURIComponent(match[1]));view.searchParams.set('viewMode','kiosk');view.searchParams.set('interaction','interactive');view.searchParams.set('output','kiosk');view.searchParams.set('eduvize_ui_version',version);return view;}catch{return null;}}
  function imageSource(value){try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&(/\.(?:png|jpe?g|gif|webp|avif|svg|bmp)(?:$)/i.test(u.pathname)||/^encrypted-tbn\d*\.gstatic\.com$/i.test(u.hostname)||u.hostname==='images.unsplash.com');}catch{return false;}}
  function imageViewer(value,base){const source=new URL(value,base);if(!['http:','https:'].includes(source.protocol))return null;const viewer=new URL((location.origin+"/eduvize-styly/design-system/image-viewer.html"));viewer.searchParams.set('src',source.href);viewer.searchParams.set('v',version);return viewer;}
  function normalize(config) {
    if (!config || !Array.isArray(config.pages)) return config;
    for(const page of config.pages) if(page.id==='school') page.buttons=(page.buttons||[]).filter(item=>!(item.type==='page'&&item.target==='home'&&/^zpět$/i.test((item.label||'').trim())));
    for (const page of config.pages) for (const item of page.buttons || []) {
      if(item.type==='app'&&item.appUrl){const previous=documentFile(item.appUrl);if(previous){item.type='document';item.target=previous.href;delete item.appUrl;delete item.zoom;continue;}if(imageSource(item.appUrl)){item.type='image';item.target=item.appUrl;delete item.appUrl;delete item.zoom;continue;}}
      if (item.type !== 'url') continue;const file=documentFile(item.target);if(file){item.type='document';item.target=file.href;delete item.zoom;continue;}if(imageSource(item.target)){item.type='image';delete item.zoom;continue;}
      const app = identify(item.target);
      if (!app) continue;
      item.appUrl = item.target;
      item.type = 'app';
      item.target = app;
      delete item.zoom;
    }
    return config;
  }
  function weatherStyle(item) {
    try { return new URL(item.appUrl || item.target).searchParams.get('weather_style') === 'station' ? 'station' : 'standard'; }
    catch { return 'standard'; }
  }
  function setWeatherStyle(item, style) {
    if (item.type !== 'app' || item.target !== 'weather') return;
    const url = identify(item.appUrl) === 'weather' ? new URL(item.appUrl) : new URL(urls.weather);
    url.searchParams.set('weather_style', style === 'station' ? 'station' : 'standard');
    item.appUrl = url.href;
    item.label = style === 'station' ? 'Meteostanice' : 'Počasí';
  }
  function resolve(item, base) {
    const published=canonicalOutput(item.type==='app'?item.appUrl:item.target);if(published)return published;
    if(item.type==='app'&&new URLSearchParams(root.location.search).get('preview')==='1'&&!canonicalOutput(item.appUrl))return null;
    if(item.type!=='image'){const file=documentFile(item.type==='app'?item.appUrl:item.target);if(file)return file;}
    if(item.type==='image'||(['url','document'].includes(item.type)&&imageSource(item.target)))return imageViewer(item.target,base);
    if(item.type==='document'){const url=new URL(item.target,base);if(url.hostname==='eduvize-dokumenty-api.onrender.com'&&url.searchParams.has('document'))url.searchParams.set('eduvize_ui_version',version);if(!['https:','http:'].includes(url.protocol))return null;return url;}
    const app = item.type === 'app' ? item.target : identify(item.target);
    if (item.type === 'app' && !urls[app]) return null;
    const supplied = item.type === 'app' ? item.appUrl : item.target;
    const canonical = app && new URL(urls[app]);
    const url = new URL(app ? urls[app] : item.target, base);
    // Keep application settings while always selecting its display entry point.
    if (app && identify(supplied) === app) {
      for (const [key, value] of new URL(supplied).searchParams) url.searchParams.set(key, value);
    }
    if (!['https:', 'http:'].includes(url.protocol)||url.username||url.password) return null;
    if (app) {
      url.pathname = canonical.pathname;
      url.searchParams.set('viewMode', 'kiosk');url.searchParams.set('interaction','interactive');
      url.searchParams.set('output', 'kiosk');
      url.searchParams.set('eduvize_ui_version', version);
      if(app==='weather'&&!['misto','place','lat','lon','station'].some(key=>url.searchParams.has(key)))url.searchParams.set('weather_settings','browser');
      if(app==='transport'&&!url.searchParams.has('stops')&&!url.searchParams.has('name'))url.searchParams.set('transport_settings','browser');
      if (app === 'news') url.searchParams.set('display', '1');
    }
    return url;
  }
  const imageChecks=new Map();
  function probeImage(url){
    if(!root.Image)return Promise.resolve(false);
    if(imageChecks.has(url))return imageChecks.get(url);
    const result=new Promise(resolve=>{
      const image=new root.Image();let finished=false,timer,check;
      function finish(value){if(finished)return;finished=true;clearTimeout(timer);clearInterval(check);image.onload=null;image.onerror=null;resolve(value);}
      image.onload=()=>finish(image.naturalWidth>0&&image.naturalHeight>0);image.onerror=()=>finish(false);
      timer=setTimeout(()=>finish(false),4000);check=setInterval(()=>{if(image.naturalWidth>0&&image.naturalHeight>0)finish(true);},40);image.src=url;
    });
    imageChecks.set(url,result);result.then(found=>{if(!found)imageChecks.delete(url);});return result;
  }
  function isImageViewer(value){try{const u=new URL(value);return u.origin===(location.origin+"")&&u.pathname==='/eduvize-styly/design-system/image-viewer.html';}catch{return false;}}
  function refreshUrl(value,base){
    const url=new URL(value,base);
    if(canonicalOutput(url.href)||url.searchParams.has('edu-output'))return url;
    if(identify(url.href))url.searchParams.set('eduvize_ui_version',version);
    if(isImageViewer(url.href))url.searchParams.set('v',version);
    return url;
  }
  function resolveForOutput(item,base){
    const url=resolve(item,base);
    if(url&&canonicalOutput(url.href))return url;
    return url&&root.EduvizeOutputModes&&(item.type==='document'||identify(url.href)||isImageViewer(url.href))?root.EduvizeOutputModes.url(url,root.EduvizeOutputModes.mode()==='web'?'web':'kiosk'):url;
  }
  async function resolveForOpen(item,base){
    const url=resolveForOutput(item,base);if(!url)return null;if(canonicalOutput(url.href))return await root.EduvizeKioskCanonicalRuntime?.preparePreview?.(url)||url;
    if(item.type!=='url'||identify(item.target)||isImageViewer(url.href))return url;
    const result=await probeImage(url.href)?imageViewer(url.href,base):url;return isImageViewer(result.href)&&root.EduvizeOutputModes?.mode()==='web'?root.EduvizeOutputModes.url(result,'web'):result;
  }
  let outputReadEpoch=0,outputSDK;
  root.addEventListener('eduvize-admin-auth-change',()=>{outputReadEpoch++;});
  function canonicalOutput(value){try{const u=new URL(value,root.location.href);return u.origin===root.location.origin&&!u.username&&!u.password&&/^\/o\/[a-f0-9]{32}$/.test(u.pathname)&&!u.search&&!u.hash?u:null;}catch{return null;}}
  function outputSDKReady(){if(typeof root.EduvizeOutputClient?.create==='function')return Promise.resolve();if(!outputSDK)outputSDK=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/eduvize-styly/design-system/output-client.js?v=20261116-link-management-r1';script.onload=()=>typeof root.EduvizeOutputClient?.create==='function'?resolve():reject(Error('Knihovna výstupů není dostupná.'));script.onerror=()=>reject(Error('Knihovna výstupů není dostupná.'));document.head.append(script);}).catch(e=>{outputSDK=null;throw e;});return outputSDK;}
  function outputDescription(appId,payload){
   if(!payload||typeof payload!=='object')return '';
   if(appId==='menu')return String(payload.name||payload.canteen&&'Jídelna '+payload.canteen||'').slice(0,55);
   if(appId==='transport')return Array.isArray(payload.stops)?payload.stops.join(', ').slice(0,55):'';
   if(appId==='weather')return String(payload.place||'').slice(0,55);
   if(appId==='news')return String(payload.sourceName||payload.url||'').slice(0,55);
   if(appId==='gallery')return String(payload.name||payload.albumName||'').slice(0,55);
   if(appId==='school-systems')return [schoolProviders[payload.provider]||payload.provider,schoolViews[payload.target==='teacher'?'teacher_'+payload.view:payload.view]||schoolViews[payload.view]||payload.view].filter(Boolean).join(' · ').slice(0,55);
   if(appId==='school-calendar')return String(payload.schoolName||'').slice(0,55);
   if(appId==='documents'&&Array.isArray(payload.items))return payload.items.length+' dokumentů';
   if(appId==='day-progress')return String(payload.title||'').slice(0,55);
   return '';
  }
  const outputModeNames={web:'Běžná stránka',kiosk:'Kiosek',nsp:'Newline Signage Pro'};
  async function outputChoices(appId){
   if(!Object.hasOwn(names,appId))throw Error('Neznámá aplikace.');
   const auth=root.EduvizeAdminAuth;await auth?.ready;const token=auth?.getToken('configurations'),state=auth?.status(),epoch=outputReadEpoch;
   if(!token||!state?.connected||!state.schoolId||!/^[a-f0-9]{32}$/.test(state.profileId||''))throw Error('Přihlaste se ke škole a vyberte uložený profil.');
   const valid=()=>{const now=auth.status();return root.EduvizeAdminAuth===auth&&epoch===outputReadEpoch&&auth.getToken('configurations')===token&&now.connected===true&&now.schoolId===state.schoolId&&now.profileId===state.profileId;};
   const check=()=>{if(!valid())throw Error('Přihlášení nebo profil se změnily. Načtěte výstupy znovu.');};
   await outputSDKReady();check();const client=root.EduvizeOutputClient.create({getAuthorization:async()=>{check();return 'Bearer '+token;}}),items=new Map(),seen=new Set();let after=null;
   for(let page=0;;page++){
    if(page>=100)throw Error('Seznam výstupů je příliš dlouhý.');check();const data=await client.listOutputs({appId,profileId:state.profileId,after,limit:100});check();
    if(!data||!Array.isArray(data.items)||data.items.length>100||!(data.nextCursor===null||/^[a-f0-9]{32}$/.test(data.nextCursor||'')))throw Error('Neplatná stránka výstupů.');
    for(const row of data.items){
     if(row?.schemaVersion!==1||row.appId!==appId||row.profileId!==state.profileId||!/^[a-f0-9]{32}$/.test(row.id||''))throw Error('Výstup nepatří vybrané aplikaci nebo profilu.');
     if(row.state!=='published'||row.archived===true)continue;
     if(row.url!==root.location.origin+'/o/'+row.id||!canonicalOutput(row.url)||!Number.isSafeInteger(row.publishedRevision)||row.publishedRevision<0)throw Error('Neplatný publikovaný výstup.');
     const snapshot=await client.getPublicOutput(row.id);check();if(snapshot?.schemaVersion!==1||snapshot.id!==row.id||snapshot.appId!==appId||snapshot.publishedRevision!==row.publishedRevision)throw Error('Publikovaný výstup se během načítání změnil.');
     if(snapshot.presentation?.mode!=='kiosk')continue;
     const weatherVariant=appId==='weather'?snapshot.payload?.weatherStyle:'';
     if(appId==='weather'&&!['standard','station'].includes(weatherVariant))throw Error('Publikované počasí nemá platný typ zobrazení.');
     const variantLabel=weatherVariant==='station'?'Meteostanice':weatherVariant==='standard'?'Klasické počasí':'';
     const schoolVariant=appId==='school-systems'?[schoolProviders[snapshot.payload?.provider],schoolViews[snapshot.payload?.target==='teacher'?'teacher_'+snapshot.payload?.view:snapshot.payload?.view]||schoolViews[snapshot.payload?.view]].filter(Boolean).join(' · '):'';
     if(appId==='school-systems'&&!schoolVariant.includes(' · '))throw Error('Publikovaný školní přehled nemá platného poskytovatele nebo typ.');
     const title=String(row.label||variantLabel||schoolVariant||names[appId]).trim().slice(0,80);
     const description=outputDescription(appId,snapshot.payload);
     const mode=outputModeNames[snapshot.presentation?.mode]||snapshot.presentation?.mode||'';
     const label=[title,variantLabel&&variantLabel!==title?variantLabel:'',schoolVariant&&schoolVariant!==title&&schoolVariant!==description?schoolVariant:'',description&&description!==title?description:'',mode,'ID '+row.id.slice(0,8)].filter(Boolean).join(' · ');
     const value={id:row.id,appId,url:row.url,label,weatherVariant,schoolVariant,publishedRevision:row.publishedRevision};
     if(items.has(row.id)&&items.get(row.id).publishedRevision!==row.publishedRevision)throw Error('Revize výstupu se změnila.');items.set(row.id,value);
    }
    if(data.nextCursor===null)break;if(!data.items.length||seen.has(data.nextCursor)||after&&data.nextCursor<=after)throw Error('Neplatné stránkování výstupů.');seen.add(data.nextCursor);after=data.nextCursor;
   }
   check();return {items:[...items.values()],check};
  }
  function outputEditor(host,item,onChange){
   if(item.type!=='app'||!Object.hasOwn(names,item.target))return;
   const appId=item.target,label=document.createElement('label'),select=document.createElement('select'),load=document.createElement('button'),note=document.createElement('p');label.className='edu-admin__field';label.textContent=appId==='gallery'?'Publikovaná fotogalerie / album':'Publikovaný výstup aplikace';load.type='button';load.className='edu-admin__button edu-admin__button--secondary';load.textContent='Načíst výstupy';note.className='edu-admin__hint';note.setAttribute('role','status');let loaded=null;
   const option=document.createElement('option');option.value=item.appUrl||'';option.textContent=canonicalOutput(item.appUrl)?'Vybraný publikovaný výstup':item.appUrl?'Starý odkaz – vyberte publikovaný výstup':'Vyberte uložený publikovaný výstup';select.append(option);if(item.appUrl&&!canonicalOutput(item.appUrl))note.textContent='Tento starý odkaz funguje jen v náhledu. Pro publikování kiosku vyberte výstup níže.';label.append(select,load,note);host.append(label);
   if(appId==='weather'){const hint=document.createElement('p');hint.className='edu-admin__hint';hint.textContent='Chcete-li v kiosku počasí i meteostanici, přidejte dvě tlačítka a každému vyberte jeho publikovaný výstup.';host.append(hint);}
   load.onclick=async()=>{load.disabled=true;note.textContent='Načítám publikované výstupy…';try{const result=await outputChoices(appId);result.check();if(item.target!==appId||!label.isConnected)return;loaded=result;select.replaceChildren();const empty=document.createElement('option');empty.value='';empty.textContent='Vyberte výstup';select.append(empty);for(const row of result.items){const o=document.createElement('option');o.value=row.url;o.textContent=row.label;select.append(o);}select.value=item.appUrl||'';note.textContent=result.items.length?'Vyberte formát Kiosek připravený přímo v aplikaci.':'V této aplikaci zatím není publikovaný výstup Kiosek. Nejprve jej vytvořte v její administraci.';}catch(e){loaded=null;note.textContent=e.message;}finally{load.disabled=false;}};
   select.onchange=()=>{try{loaded?.check();if(!loaded||item.target!==appId)throw Error('Načtěte výstupy znovu.');const selected=loaded.items.find(x=>x.url===select.value);if(!selected)throw Error('Vyberte publikovaný výstup.');item.appUrl=selected.url;if(appId==='weather'&&['Počasí','Meteostanice'].includes(item.label)||appId==='school-systems'&&item.label===names[appId]){item.label=appId==='weather'?(selected.weatherVariant==='station'?'Meteostanice':'Počasí'):selected.schoolVariant;const card=host.closest('details');const title=card?.querySelector('summary strong'),input=card?.querySelector('.edu-item-editor__fields > label input');if(title)title.textContent=item.label;if(input)input.value=item.label;}onChange();note.textContent='Výstup přiřazen. Uložte konfiguraci kiosku.';}catch(e){note.textContent=e.message;}};
  }
  root.EduvizeKioskApps = Object.freeze({urls, names, schoolViews, schoolProviders, schoolSettings, setSchoolSetting, schoolEditor, outputEditor, outputChoices, canonicalOutput, selectApp, buttonKey, weatherText, setWeatherText, identify, normalize, weatherStyle, setWeatherStyle, resolve:resolveForOutput, resolveForOpen, isImageViewer, imageSource, refreshUrl, version});
})(window);


