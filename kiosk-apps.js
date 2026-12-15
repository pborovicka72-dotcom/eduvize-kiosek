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
  const settingsPaths=Object.freeze({gallery:'/eduvize-styly/fotogalerie/config.html','school-calendar':'/eduvize-skolni-kalendar/config.html','day-progress':'/prubeh-dne/config.html',menu:'/jidelnicek/config.html','school-systems':'/skolni-systemy/config.html',weather:'/pocasi/config',holidays:'/eduvize-svatky/config.html',transport:'/eduvize-jizdni-rady/config.html',wisdom:'/eduvize-moudrost-dne/config.html',documents:'/eduvize-dokumenty/config.html',news:'/aktuality/config.html'});
  function draftPlaceholder(item){return ['app','document','image','url'].includes(item?.type)&&String(item.label||'').trim()==='Nové tlačítko'&&['','https://'].includes(String(item.target||'').trim());}
  function selectApp(item,app){if(!urls[app])return;item.type='app';item.target=app;item.label=names[app];delete item.appUrl;delete item.schoolView;delete item.gallerySourceType;}

  const schoolViews=Object.freeze({overview:'Školní přehled',teacher_overview:'Přehled učitelů',timetable:'Rozvrhy tříd · aktuální',permanent:'Rozvrhy tříd · stálé',teacher_timetable:'Rozvrhy učitelů · aktuální',teacher_permanent:'Rozvrhy učitelů · stálé',changes:'Suplování',staffchanges:'Náhrady učitelů',guards:'Změny dozorů',events:'Události',notices:'Oznámení',substitution_overview:'Přehled suplování'});
  const schoolProviders=Object.freeze({bakalari:'Bakaláři',edupage:'EduPage',edookit:'Edookit',skolaonline:'Škola OnLine'});
  const schoolCapabilities=new Set(['timetable','permanent','changes','staffchanges','guards','events','notices']);
  function availableSchoolViews(provider,capabilities){
    const supported=new Set(Array.isArray(capabilities)?capabilities.filter(value=>schoolCapabilities.has(value)):[]);
    return Object.keys(schoolViews).filter(view=>view!=='substitution_overview'&&!(provider==='skolaonline'&&view.startsWith('teacher_'))&&(['overview','teacher_overview'].includes(view)||supported.has(view.replace(/^teacher_/,''))));
  }
  async function currentSchoolCapabilities(){
    const auth=root.EduvizeAdminAuth;await auth?.ready;const profile=auth?.status()?.profileId;
    if(!auth?.getToken('configurations')||!/^[a-f0-9]{32}$/.test(profile||''))throw Error('Vyberte uložený školní profil.');
    const response=await auth.fetch('/skolni-systemy/api/admin/status',{cache:'no-store',signal:AbortSignal.timeout(15000)},'configurations');
    if(auth.status().profileId!==profile)throw Error('Profil se během načítání změnil.');
    const data=await response.json();
    if(!response.ok)throw Error(data.message||'Možnosti školního systému nejsou dostupné.');
    if(!data.connected)throw Error('Školní systém není připojený.');
    const provider=data.connectionMode==='interface'?'bakalari':data.connectionMode;
    if(!Object.hasOwn(schoolProviders,provider))throw Error('Připojený školní systém není rozpoznán.');
    return {provider,views:availableSchoolViews(provider,data.cachedCapabilities)};
  }
  function schoolSettings(item){
    let legacy='';
    try{if(identify(item.appUrl)==='school-systems')legacy=new URL(item.appUrl).searchParams.get('view')||'';}catch{}
    return {view:Object.hasOwn(schoolViews,item.schoolView)?item.schoolView:Object.hasOwn(schoolViews,legacy)?legacy:''};
  }
  function setSchoolSetting(item,key,value){
    if(item.type!=='app'||item.target!=='school-systems'||key!=='view'||!Object.hasOwn(schoolViews,value))return;
    item.schoolView=value;delete item.appUrl;
  }
  function schoolEditor(host,item,onChange){
    const settings=schoolSettings(item);
    const label=document.createElement('label');label.className='edu-admin__field';label.textContent='Typ přehledu';
    const select=document.createElement('select'),note=document.createElement('p');
    select.disabled=true;select.add(new Option('Načítám dostupné přehledy…',''));
    note.className='edu-admin__hint kiosk-app-source-note';note.setAttribute('role','status');
    select.onchange=()=>{if(select.value)setSchoolSetting(item,'view',select.value);else{delete item.schoolView;delete item.appUrl;}onChange();};
    label.append(select);host.append(label,note);
    void Promise.all([currentSchoolSystem(),currentSchoolCapabilities()]).then(([school,capabilities])=>{
      if(!label.isConnected||item.target!=='school-systems')return;
      if(school.provider!==capabilities.provider)throw Error('Uložený školní systém se liší od připojeného. Obnovte nastavení Školních systémů.');
      const defaultAvailable=capabilities.views.includes(school.view);
      select.replaceChildren(new Option(defaultAvailable?'Podle nastavení Školních systémů':'Vyberte dostupný přehled…',''));
      select.options[0].disabled=!defaultAvailable;
      for(const view of capabilities.views)select.add(new Option(schoolViews[view],view));
      select.disabled=false;
      if(settings.view&&!capabilities.views.includes(settings.view)){delete item.schoolView;delete item.appUrl;onChange();return;}
      select.value=settings.view||'';
      note.textContent=!defaultAvailable?'Uložený přehled už připojený systém neposkytuje. Vyberte jiný typ.':capabilities.views.length?'Nabídka odpovídá možnostem připojeného systému '+schoolProviders[school.provider]+'.':'Připojený systém zatím neposkytuje žádný dostupný přehled.';
    }).catch(error=>{if(note.isConnected)note.textContent='Přehledy se nepodařilo načíst: '+error.message;});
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
    if (!config.pages.some(page=>page.id==='school')) config.pages.push({id:'school',title:'O škole',buttons:[]});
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
    const published=item.type==='app'&&item.target==='documents'?null:canonicalOutput(item.type==='app'?item.appUrl:item.target);if(published)return published;
    if(item.type==='app'&&item.target!=='documents'&&new URLSearchParams(root.location.search).get('preview')==='1'&&!canonicalOutput(item.appUrl))return null;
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
      if (app === 'documents') {
        const profile=root.EduvizeAdminAuth?.status?.().profileId||new URLSearchParams(root.location.search).get('edu-profile');
        if(!/^[a-f0-9]{32}$/.test(profile||''))return null;
        url.searchParams.set('edu-profile',profile);
      }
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
  function isImageViewer(value){try{const u=new URL(value);return u.protocol==='https:'&&u.pathname==='/eduvize-styly/design-system/image-viewer.html'&&(u.origin===location.origin||u.hostname==='pborovicka72-dotcom.github.io');}catch{return false;}}
  function refreshUrl(value,base){
    const url=new URL(value,base);
    if(canonicalOutput(url.href)||url.searchParams.has('edu-output'))return url;
    if(identify(url.href))url.searchParams.set('eduvize_ui_version',version);
    if(isImageViewer(url.href)){url.protocol=location.protocol;url.host=location.host;url.searchParams.set('v',version);}
    return url;
  }
  function resolveForOutput(item,base){
    const url=resolve(item,base);
    if(url&&canonicalOutput(url.href))return url;
    return url&&root.EduvizeOutputModes&&(item.type==='document'||identify(url.href)||isImageViewer(url.href))?root.EduvizeOutputModes.url(url,root.EduvizeOutputModes.mode()==='web'?'web':'kiosk'):url;
  }
  async function resolvePreviewUrl(item,base){
    // The parent editor is authenticated and supplies the selected published
    // output. The preview iframe must consume it without administrator APIs.
    return resolveForOutput(item,base);
  }
  async function resolveForOpen(item,base){
    let url=new URLSearchParams(root.location.search).get('preview')==='1'?await resolvePreviewUrl(item,base):resolveForOutput(item,base);
    if(!url)return null;if(canonicalOutput(url.href))return await root.EduvizeKioskCanonicalRuntime?.preparePreview?.(url)||url;
    if(item.type!=='url'||identify(item.target)||isImageViewer(url.href))return url;
    const result=await probeImage(url.href)?imageViewer(url.href,base):url;return isImageViewer(result.href)&&root.EduvizeOutputModes?.mode()==='web'?root.EduvizeOutputModes.url(result,'web'):result;
  }
  let outputSDK;
  function canonicalOutput(value){try{const u=new URL(value,root.location.href);return u.origin===root.location.origin&&!u.username&&!u.password&&/^\/o\/[a-f0-9]{32}$/.test(u.pathname)&&!u.search&&!u.hash?u:null;}catch{return null;}}
  function outputSDKReady(){if(typeof root.EduvizeOutputClient?.create==='function')return Promise.resolve();if(!outputSDK)outputSDK=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/eduvize-styly/design-system/output-client.js?v=20261215-latest-kiosk-r1';script.onload=()=>typeof root.EduvizeOutputClient?.create==='function'?resolve():reject(Error('Knihovna výstupů není dostupná.'));script.onerror=()=>reject(Error('Knihovna výstupů není dostupná.'));document.head.append(script);}).catch(e=>{outputSDK=null;throw e;});return outputSDK;}
  function outputDescription(appId,payload){
   if(!payload||typeof payload!=='object')return '';
   if(appId==='menu')return String(payload.name||payload.canteen&&'Jídelna '+payload.canteen||'').slice(0,55);
   if(appId==='transport')return Array.isArray(payload.stops)?payload.stops.join(', ').slice(0,55):'';
   if(appId==='weather')return String(payload.place||'').slice(0,55);
   if(appId==='news')return String(payload.sourceName||payload.url||'').slice(0,55);
   if(appId==='gallery')return String(payload.settings?.displayName||payload.name||payload.albumName||payload.settings?.websiteUrl||'').slice(0,80);
   if(appId==='school-systems')return [schoolProviders[payload.provider]||payload.provider,schoolViews[payload.target==='teacher'?'teacher_'+payload.view:payload.view]||schoolViews[payload.view]||payload.view].filter(Boolean).join(' · ').slice(0,55);
   if(appId==='school-calendar')return String(payload.schoolName||'').slice(0,55);
   if(appId==='documents'&&Array.isArray(payload.items))return payload.items.length+' dokumentů';
   if(appId==='day-progress')return String(payload.title||'').slice(0,55);
   return '';
  }
  const outputModeNames={web:'Běžná stránka',kiosk:'Kiosek',nsp:'Newline Signage Pro'};
  function sourceKey(appId,payload){
   if(appId==='transport')return 'transport';
   if(appId==='wisdom')return 'wisdom';
   if(appId==='menu')return JSON.stringify([payload?.provider,payload?.canteen]);
   if(appId==='news')return JSON.stringify([payload?.url,payload?.mode,payload?.categories]);
   if(appId==='gallery')return payload?.settings?.websiteUrl?JSON.stringify(['website',payload.albumId,payload.settings.websiteUrl]):String(payload?.albumId||payload?.name||'');
   if(appId==='weather')return JSON.stringify([payload?.place,payload?.weatherStyle]);
   if(appId==='school-systems')return JSON.stringify([payload?.provider,payload?.target,payload?.view]);
   return JSON.stringify(payload);
  }
  function gallerySourceLabel(payload,title){
   const website=payload?.settings?.websiteUrl;
   if(!website)return String(payload?.settings?.displayName||payload?.name||title).trim().slice(0,80);
   try{
    const url=new URL(website),path=decodeURIComponent(url.pathname).replace(/\/$/,'');
    return ('Webová galerie · '+url.host+path).slice(0,100);
   }catch{return 'Webová galerie';}
  }
  function preferredOutput(a,b){
   const rank={kiosk:3,web:2,nsp:1};
   return a.publishedAt.localeCompare(b.publishedAt)||(rank[a.mode]||0)-(rank[b.mode]||0)||a.id.localeCompare(b.id);
  }
  async function outputChoicesUncached(appId){
   if(!Object.hasOwn(names,appId))throw Error('Neznámá aplikace.');
   const auth=root.EduvizeAdminAuth;await auth?.ready;const state=auth?.status();
   const token=auth?.getToken('configurations');
   if(!token||!state?.connected||!state.schoolId||!/^[a-f0-9]{32}$/.test(state.profileId||''))throw Error('Přihlaste se ke škole a vyberte uložený profil.');
   const valid=()=>{const now=auth.status();return root.EduvizeAdminAuth===auth&&!!auth.getToken('configurations')&&now.connected===true&&now.schoolId===state.schoolId&&now.profileId===state.profileId;};
   const check=()=>{if(!valid())throw Error('Přihlášení nebo profil se změnily. Načtěte výstupy znovu.');};
   await outputSDKReady();check();const client=root.EduvizeOutputClient.create({getAuthorization:async()=>{check();return 'Bearer '+auth.getToken('configurations');}}),items=new Map(),seen=new Set();let after=null;
   for(let page=0;;page++){
    if(page>=100)throw Error('Seznam výstupů je příliš dlouhý.');check();const data=await client.listOutputs({appId:appId==='documents'?'all':appId,profileId:state.profileId,after,limit:100});check();
    if(!data||!Array.isArray(data.items)||data.items.length>100||!(data.nextCursor===null||/^[a-f0-9]{32}$/.test(data.nextCursor||'')))throw Error('Neplatná stránka výstupů.');
    const snapshots=Array(data.items.length);
    for(let start=0;start<data.items.length;start+=8){
     await Promise.all(data.items.slice(start,start+8).map(async(row,index)=>{
      if(row?.schemaVersion===1&&row.profileId===state.profileId&&/^[a-f0-9]{32}$/.test(row.id||'')&&row.state==='published'&&row.archived!==true)snapshots[start+index]=await client.getPublicOutput(row.id);
     }));check();
    }
    for(const [index,row] of data.items.entries()){
     if(row?.schemaVersion!==1||row.profileId!==state.profileId||!/^[a-f0-9]{32}$/.test(row.id||''))throw Error('Výstup nepatří vybranému profilu.');
     if(row.appId!==appId){if(appId==='documents')continue;throw Error('Výstup nepatří vybrané aplikaci.');}
     if(row.state!=='published'||row.archived===true)continue;
     if(row.url!==root.location.origin+'/o/'+row.id||!canonicalOutput(row.url)||!Number.isSafeInteger(row.publishedRevision)||row.publishedRevision<0)throw Error('Neplatný publikovaný výstup.');
     const snapshot=snapshots[index];check();if(snapshot?.schemaVersion!==1||snapshot.id!==row.id||snapshot.appId!==appId||snapshot.publishedRevision!==row.publishedRevision)throw Error('Publikovaný výstup se během načítání změnil.');
     if(!['kiosk','web','nsp'].includes(snapshot.presentation?.mode))continue;
     const weatherVariant=appId==='weather'?snapshot.payload?.weatherStyle:'';
     if(appId==='weather'&&!['standard','station'].includes(weatherVariant))throw Error('Publikované počasí nemá platný typ zobrazení.');
     const variantLabel=weatherVariant==='station'?'Meteostanice':weatherVariant==='standard'?'Klasické počasí':'';
     const schoolVariant=appId==='school-systems'?[schoolProviders[snapshot.payload?.provider],schoolViews[snapshot.payload?.target==='teacher'?'teacher_'+snapshot.payload?.view:snapshot.payload?.view]||schoolViews[snapshot.payload?.view]].filter(Boolean).join(' · '):'';
     if(appId==='school-systems'&&!schoolVariant.includes(' · '))throw Error('Publikovaný školní přehled nemá platného poskytovatele nebo typ.');
     const title=String(row.label||variantLabel||schoolVariant||names[appId]).trim().slice(0,80);
     const description=outputDescription(appId,snapshot.payload);
     const mode=outputModeNames[snapshot.presentation?.mode]||snapshot.presentation?.mode||'';
     const label=[title,variantLabel&&variantLabel!==title?variantLabel:'',schoolVariant&&schoolVariant!==title&&schoolVariant!==description?schoolVariant:'',description&&description!==title?description:'',mode,'ID '+row.id.slice(0,8)].filter(Boolean).join(' · ');
     const value={id:row.id,appId,url:row.url,label,sourceLabel:appId==='gallery'?gallerySourceLabel(snapshot.payload,title):description||title,sourceId:row.sourceId||snapshot.payload?.albumId||'',galleryVariant:appId==='gallery'?(snapshot.payload?.settings?.websiteUrl?'website':'album'):null,newsSource:appId==='news'?{url:snapshot.payload?.url,mode:snapshot.payload?.mode,categories:snapshot.payload?.categories,sourceName:snapshot.payload?.sourceName}:null,weatherVariant,schoolVariant,schoolSettings:appId==='school-systems'?{provider:snapshot.payload?.provider,view:snapshot.payload?.target==='teacher'?'teacher_'+snapshot.payload?.view:snapshot.payload?.view}:null,publishedRevision:row.publishedRevision,publishedAt:row.publishedAt||'',mode:snapshot.presentation.mode,sourceKey:sourceKey(appId,snapshot.payload)};
     if(items.has(row.id)&&items.get(row.id).publishedRevision!==row.publishedRevision)throw Error('Revize výstupu se změnila.');items.set(row.id,value);
    }
    if(data.nextCursor===null)break;if(!data.items.length||seen.has(data.nextCursor)||after&&data.nextCursor<=after)throw Error('Neplatné stránkování výstupů.');seen.add(data.nextCursor);after=data.nextCursor;
   }
   check();const sources=new Map();
   for(const candidate of items.values()){
    if(candidate.mode!=='kiosk')continue;
    const previous=sources.get(candidate.sourceKey);
    if(!previous||preferredOutput(candidate,previous)>0)sources.set(candidate.sourceKey,candidate);
   }
   return {items:[...sources.values()].sort((a,b)=>preferredOutput(b,a)),allItems:[...items.values()],check};
  }
  const choiceFlights=new Map();
  function outputChoices(appId){
   const profileId=root.EduvizeAdminAuth?.status?.().profileId||'';
   const key=appId+':'+profileId,existing=choiceFlights.get(key);
   if(existing)return existing;
   const flight=outputChoicesUncached(appId);choiceFlights.set(key,flight);
   flight.finally(()=>{if(choiceFlights.get(key)===flight)choiceFlights.delete(key);}).catch(()=>{});
   return flight;
  }
  async function galleryOutputs(kind='album',prepare=false){
   let result=await outputChoices('gallery');result.check();
   if(prepare){
    let albums;
    try{albums=await root.EduvizeKioskAutoOutputs.galleryAlbums();}
    catch(error){if(!result.items.some(row=>row.galleryVariant===kind))throw error;albums=[];}
    result.check();
    for(const album of albums.filter(row=>(row.settings?.websiteUrl?'website':'album')===kind)){
     const existing=result.allItems.some(row=>row.mode==='kiosk'&&row.galleryVariant===kind&&(kind==='album'?row.sourceKey===album.id:row.sourceKey.includes(album.id)&&row.sourceKey.includes(album.settings.websiteUrl)));
     if(!existing)await root.EduvizeKioskAutoOutputs.ensure('gallery',null,album);
    }
    result=await outputChoices('gallery');result.check();
   }
   let items=result.items.filter(row=>row.galleryVariant===kind&&(kind!=='album'||/^[a-f0-9]{32}$/.test(row.sourceKey))).sort((a,b)=>a.sourceLabel.localeCompare(b.sourceLabel,'cs'));
   if(prepare){items=await Promise.all(items.map(async row=>row.mode==='kiosk'?row:{...row,...await root.EduvizeKioskAutoOutputs.ensure('gallery',row),mode:'kiosk'}));result.check();}
   return {items,allItems:result.allItems,check:result.check};
  }
  async function currentSchoolSystem(){
   const auth=root.EduvizeAdminAuth,state=auth?.status(),profileId=state?.profileId;
   if(!/^[a-f0-9]{32}$/.test(profileId||'')||!root.EduvizeProfiles)throw Error('Nastavení školního systému vybraného profilu není dostupné.');
   const profile=await root.EduvizeProfiles.request('/'+profileId,{fresh:true});
   if(auth.status().profileId!==profileId)throw Error('Profil se během načítání změnil.');
   const values=profile?.apps?.['school-systems']?.config?.values;
   if(!values||!Object.hasOwn(schoolProviders,values.provider)||!Object.hasOwn(schoolViews,values.view))throw Error('V aplikaci Školní informační systémy nejprve uložte výběr systému a obsahu.');
   return {provider:values.provider,view:values.view};
  }
  function pickOutput(item,rows,schoolSystem){
   // Prefer an existing Kiosk publication; a published Web or NSP source can
   // be materialized as a dedicated Kiosk output while saving the parent.
   if(item.target==='gallery'&&['album','website'].includes(item.gallerySourceType)){
    const choices=rows.filter(row=>row.galleryVariant===item.gallerySourceType);
    const current=canonicalOutput(item.appUrl);
    return choices.find(row=>row.url===current?.href)||(choices.length===1?choices[0]:null);
   }
   if(item.target==='transport')return rows[0]||null;
   if(item.target==='day-progress'||item.target==='school-calendar')return rows.sort(preferredOutput).at(-1)||null;
   if(item.target==='school-systems')return rows.filter(row=>row.schoolSettings?.provider===schoolSystem?.provider&&row.schoolSettings?.view===(schoolSettings(item).view||schoolSystem?.view)).sort(preferredOutput).at(-1)||null;
   const current=canonicalOutput(item.appUrl);
   if(current){const found=rows.find(row=>row.url===current.href);if(found)return found;}
   if(rows.length===1)return rows[0];
   if(item.target==='news'){
    let selected;try{selected=new URL(item.appUrl);}catch{}
    const sourceId=selected?.searchParams.get('newsSource')||'';
    if(sourceId||selected?.searchParams.get('url'))return rows.find(row=>row.sourceId===sourceId&&!!sourceId||row.newsSource?.url===selected.searchParams.get('url')&&row.newsSource?.mode===(selected.searchParams.get('mode')||'auto')&&row.newsSource?.categories===(selected.searchParams.get('categories')||'all'))||null;
    return rows.length===1&&!item.appUrl?rows[0]:null;
   }
   if(item.target==='weather')return rows.find(row=>row.weatherVariant===weatherStyle(item))||null;

   return rows.length===1?rows[0]:null;
  }
  function pickPublished(item,result,schoolSystem){
   // Documents have no source selector. Their published payload contains a
   // prepared media list, so its sourceKey differs from the saved draft and
   // cannot be used to match Web/NSP and Kiosk publications.
   if(item.target==='documents'){
    const kiosk=result.allItems.filter(row=>row.mode==='kiosk').sort(preferredOutput).at(-1);
    if(kiosk)return kiosk;
   }
   const current=canonicalOutput(item.appUrl);
   if(current){
    const source=result.allItems.find(row=>row.url===current.href);
    if(source)return result.items.find(row=>row.sourceKey===source.sourceKey)||null;
   }
   return pickOutput(item,result.items,schoolSystem);
  }
  async function resolveOutput(item,{prepare=true}={}){
   if(item.type!=='app'||!Object.hasOwn(names,item.target))throw Error('Vyberte aplikaci Eduvize.');
   const [initial,schoolSystem]=await Promise.all([outputChoices(item.target),item.target==='school-systems'?currentSchoolSystem():Promise.resolve(null)]);let result=initial;result.check();
   let selected=pickPublished(item,result,schoolSystem);
   if(!selected&&item.target==='gallery'){
    const galleries=await galleryOutputs(item.gallerySourceType==='website'?'website':'album',prepare);galleries.check();
    selected=pickPublished(item,galleries)||galleries.items[0]||null;
   }
   if(prepare&&!selected&&item.target!=='day-progress'){
    const sources=result.allItems.filter(row=>row.mode!=='kiosk');
    const current=canonicalOutput(item.appUrl);
    const source=current?sources.find(row=>row.url===current.href):sources.length===1?sources[0]:null;
    if(source)selected={...source,...await root.EduvizeKioskAutoOutputs.ensure(item.target,source),mode:'kiosk'};
   }
   if(prepare&&!selected&&!result.items.length&&item.target!=='day-progress'&&root.EduvizeKioskAutoOutputs.savedApps.includes(item.target)){
    const prepared=await root.EduvizeKioskAutoOutputs.ensure(item.target);
    result=await outputChoices(item.target);result.check();
    selected=result.allItems.find(row=>row.id===prepared.id)||null;
    if(!selected||selected.mode!=='kiosk')throw Error('Publikovaný výstup aplikace '+names[item.target]+' se nepodařilo ověřit.');
   }
   // The saved Day clock binds its publication to the saved presentation.
   // A second Kiosk publication cannot be derived from an NSP/Web setting;
   // the parent Kiosk runtime supports those published child modes directly.
   if(prepare&&selected&&selected.mode!=='kiosk')selected={...selected,...await root.EduvizeKioskAutoOutputs.ensure(item.target,selected)};
   if(!selected)throw Error(item.target==='day-progress'?'V aplikaci Průběh dne zveřejněte výstup typu Kiosek.':result.items.length?'Vyberte zdroj aplikace pro tlačítko '+(item.label||names[item.target])+'.':'Aplikace '+names[item.target]+' zatím nemá publikovaný výstup typu Kiosek. Zveřejněte ho v její administraci.');
   return selected;
  }
  function outputEditor(host,item,onChange){
   if(item.type!=='app'||!Object.hasOwn(names,item.target))return;
   const missing=document.createElement('p');missing.className='edu-admin__hint kiosk-app-source-note';missing.setAttribute('role','status');host.append(missing);
   const target=item.target;
   void outputChoices(target).then(async result=>{
    result.check();if(!missing.isConnected||item.target!==target)return;
    const school=target==='school-systems'?await currentSchoolSystem():null;
    if(target==='gallery'&&!item.gallerySourceType?result.items.length>0:!!pickPublished(item,result,school)){missing.remove();return;}
    const link=document.createElement('a');link.href=settingsPaths[target]+'?edu-profile='+encodeURIComponent(root.EduvizeAdminAuth.status().profileId);link.textContent='Otevřít nastavení '+names[target];
    missing.replaceChildren(document.createTextNode('Chybí publikovaný výstup typu Kiosek pro tento zdroj. '),link);
   }).catch(error=>{if(missing.isConnected)missing.textContent='Stav výstupu se nepodařilo ověřit: '+error.message;});
   if(['news','weather'].includes(item.target))return;
   if(item.target==='documents'){
    const note=document.createElement('p');note.className='edu-admin__hint kiosk-app-source-note';note.textContent='Kiosek zobrazí karty kategorií a dokumenty vybraného školního profilu.';host.append(note);return;
   }
   if(item.target==='gallery'){
    const typeLabel=document.createElement('label'),type=document.createElement('select'),sourceLabel=document.createElement('label'),source=document.createElement('select'),note=document.createElement('p');
    typeLabel.className=sourceLabel.className='edu-admin__field';typeLabel.textContent='Zdroj fotogalerie';sourceLabel.textContent='Album nebo webová galerie';
    type.add(new Option('Všechna zveřejněná alba','all'));
    type.add(new Option('Album uložené v Eduvizi','album'));type.add(new Option('Galerie na webu školy','website'));
    type.value=item.gallerySourceType||'all';typeLabel.append(type);sourceLabel.append(source);
    note.className='edu-admin__hint kiosk-app-source-note';note.setAttribute('role','status');host.append(typeLabel,sourceLabel,note);
    let request=0;
    const refresh=async()=>{
     const current=++request,kind=type.value;sourceLabel.hidden=kind==='all';
     if(kind==='all'){note.textContent='Tlačítko otevře výběr uložených alb.';return;}
     source.disabled=true;source.replaceChildren(new Option('Načítám zveřejněné galerie…',''));note.textContent='';
     try{
      const result=await galleryOutputs(kind,true);result.check();if(current!==request||!note.isConnected||item.target!=='gallery')return;
      source.replaceChildren(new Option('Vyberte '+(kind==='album'?'album':'webovou galerii')+'…',''));
      for(const row of result.items)source.add(new Option(row.sourceLabel,row.url));
      const selected=pickPublished(item,result);if(selected){source.value=selected.url;if(item.appUrl!==selected.url){item.appUrl=selected.url;onChange();}}
      source.disabled=!result.items.length;
      note.textContent=result.items.length?'':'V aplikaci Fotogalerie zatím není uložené album pro tento zdroj.';
     }catch(error){if(current===request&&note.isConnected)note.textContent='Zdroje se nepodařilo načíst: '+error.message;}
    };
    type.onchange=()=>{item.gallerySourceType=type.value==='all'?undefined:type.value;delete item.appUrl;onChange();if(type.value==='all')root.EduvizeKioskGalleryPreview?.refresh();void refresh();};
    source.onchange=()=>{item.appUrl=source.value;onChange();};
    void refresh();return;
   }
   if(item.target==='school-systems')schoolEditor(host,item,onChange);
   const appId=item.target,label=document.createElement('label'),select=document.createElement('select'),note=document.createElement('p');
   label.className='edu-admin__field';label.textContent='Zdroj';label.hidden=true;label.style.display='none';
   note.className='edu-admin__hint kiosk-app-source-note';note.setAttribute('role','status');note.textContent='Načítám zdroje…';
   select.disabled=true;label.append(select);host.append(note,label);
   void outputChoices(appId).then(async result=>{
    result.check();if(item.target!==appId||!note.isConnected)return;
    const availableRows=result.items;
    if(appId==='day-progress'||appId==='school-calendar'){
     const chosen=pickPublished(item,result);
     if(chosen&&item.appUrl!==chosen.url){item.appUrl=chosen.url;onChange();}
     note.textContent=chosen?'Kiosek použije poslední publikovaný výstup typu Kiosek.':'';
     return;
    }
    if(appId==='transport'){
     const chosen=pickPublished(item,result);
     if(chosen&&item.appUrl!==chosen.url){item.appUrl=chosen.url;onChange();}
     note.textContent=chosen?'Jízdní řády použijí aktuální výstup aplikace.':'V Jízdních řádech zatím není publikovaný výstup.';
     return;
    }
    select.replaceChildren(new Option('Vyberte zdroj…',''));
    for(const row of availableRows)select.add(new Option(row.sourceLabel,row.url));
    const chosen=pickPublished(item,result,appId==='school-systems'?await currentSchoolSystem():null);
    if(item.target!==appId||!note.isConnected)return;
    if(chosen){select.value=chosen.url;if(item.appUrl!==chosen.url){item.appUrl=chosen.url;onChange();}}
    else if(appId==='school-systems'&&item.appUrl){delete item.appUrl;onChange();}
    select.disabled=appId==='school-systems'||availableRows.length<2;
    label.hidden=appId==='school-systems'||availableRows.length<2;label.style.display=label.hidden?'none':'';
    if(appId==='school-systems')note.textContent=chosen?'Použije se výstup pro systém a obsah uložený v aplikaci Školní informační systémy.':'Pro aktuální nastavení školního systému chybí publikovaný výstup. Uložte odkaz v aplikaci Školní informační systémy.';
    else if(availableRows.length===1)note.textContent='Zdroj aplikace je přiřazen automaticky.';
    else if(availableRows.length)note.textContent='Vyberte zdroj, který se zobrazí v kiosku.';
    else note.textContent=root.EduvizeKioskAutoOutputs.savedApps.includes(appId)?'Kiosek připraví výstup z uloženého nastavení aplikace.':'V aplikaci zatím není publikovaný výstup. Otevřete její administraci a uložte odkaz.';
    select.onchange=()=>{const row=availableRows.find(entry=>entry.url===select.value);if(!row)return;item.appUrl=row.url;onChange();};
   }).catch(error=>{if(note.isConnected)note.textContent='Zdroje se nepodařilo načíst: '+error.message;});
  }
  root.EduvizeKioskApps = Object.freeze({urls, names, schoolViews, schoolProviders, schoolSettings, setSchoolSetting, schoolEditor, outputEditor, outputChoices, galleryOutputs, resolveOutput, resolvePreviewUrl, canonicalOutput, selectApp, buttonKey, draftPlaceholder, weatherText, setWeatherText, identify, normalize, weatherStyle, setWeatherStyle, resolve:resolveForOutput, resolveForOpen, isImageViewer, imageSource, refreshUrl, version});
})(window);


/* Materialize an app's saved configuration for Kiosk through the shared output registry. */
(function(root){'use strict';
 const ID=/^[a-f0-9]{32}$/;
 const savedApps=Object.freeze(['holidays','school-calendar','menu','transport','weather','wisdom','news','school-systems','documents','day-progress']);
 const kioskPresentation=()=>({mode:'kiosk',geometry:{registryId:'kiosk-viewport',registryVersion:1,orientation:'landscape',layoutId:null,segmentId:null,width:1920,height:1080},interaction:'interactive',kioskLayout:'menu'});
 const galleryFields=['websiteUrl','displayName','captionMode','captions','videoMaxSeconds','count','seconds','crop','volume','style','transition','smart','header','videos','videoSound','music','selection','whole','sort'];
 const canonical=value=>JSON.stringify(value,(_,part)=>part&&typeof part==='object'&&!Array.isArray(part)?Object.fromEntries(Object.keys(part).sort().map(key=>[key,part[key]])):part);
 async function key(parts){
  const bytes=new TextEncoder().encode(JSON.stringify(['eduvize-kiosk-managed-output-v1',root.location.origin,...parts]));
  const digest=await root.crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('').slice(0,32);
 }
 async function galleryAlbums(){
  const auth=root.EduvizeAdminAuth;await auth.ready;const before=auth.status();
  if(!before.connected||!ID.test(before.profileId||'')||!auth.getToken('documents'))throw Error('Pro Fotogalerii vyberte uložený školní profil.');
  if(!root.EduvizeGallery?.request)await import('/eduvize-styly/fotogalerie/gallery-common.js');
  const data=await root.EduvizeGallery.request('');
  if(auth.status().profileId!==before.profileId||!Array.isArray(data?.albums))throw Error('Seznam školních alb se během přípravy změnil.');
  return data.albums.filter(album=>ID.test(album?.id||'')&&Number.isSafeInteger(album.revision)&&album.revision>=0&&album.settings&&typeof album.settings==='object'&&(album.settings.websiteUrl||Array.isArray(album.items)&&album.items.some(item=>item?.mime?.startsWith('image/')||item?.mime?.startsWith('video/'))));
 }
 async function savedDraft(appId,profileId,nativeAlbum=null){
  if(appId==='gallery'){
   if(!nativeAlbum||!ID.test(nativeAlbum.id||'')||!Number.isSafeInteger(nativeAlbum.revision)||nativeAlbum.revision<0)throw Error('Uložené album Fotogalerie není platné.');
   const settings={...root.EduvizeGallery.defaults,...nativeAlbum.settings};
   const playback=Object.fromEntries(galleryFields.map(key=>[key,structuredClone(settings[key])]));
   return {schemaVersion:1,payloadVersion:1,payload:{albumId:nativeAlbum.id,albumRevision:nativeAlbum.revision,settings:playback,name:'',items:[],webToken:''},presentation:kioskPresentation()};
  }
  const profile=await root.EduvizeProfiles.request('/'+profileId,{fresh:true});
  if(profile?.id!==profileId)throw Error('Uložený školní profil se změnil.');
  const saved=profile.apps?.[appId]?.config;
  if(!saved||saved.empty===true)throw Error('V aplikaci '+appId+' nejprve uložte nastavení školy.');
  if(appId==='day-progress'){
   const slot=root.EduvizeOutputActions.canonicalSlot;
   let draft;
   if(saved.schemaVersion===2){
    const module=await import('/prubeh-dne/saved-clock-settings.js');
    draft=module.draftFromSavedClock(saved,slot);
   }else if(saved.schemaVersion===1){
    const module=await import('/prubeh-dne/saved-day-settings.js');
    draft=module.draftFromSaved(saved.data,slot);
   }else throw Error('Nastavení Průběhu dne má neznámou verzi.');
   return draft;
  }
  if(appId==='holidays'){
   if(saved.schemaVersion!==1||!saved.presentation)throw Error('Ve Svátcích a jmeninách nejprve uložte nastavení výstupu.');
   if(!root.EduvizeHolidaysOutputSettings?.payload)await import('/eduvize-svatky/output-settings.js');
   const payload=root.EduvizeHolidaysOutputSettings?.payload(saved);
   if(!payload)throw Error('Uložené nastavení Svátků není platné.');
   return {schemaVersion:1,payloadVersion:1,payload,presentation:kioskPresentation()};
  }
  if(saved.schemaVersion!==1||!saved.presentation)throw Error('V aplikaci '+appId+' nejprve uložte nastavení výstupu.');
  let draft;
  if(appId==='school-calendar'){
   if(!root.EduvizeCalendarSettings)await import('/eduvize-skolni-kalendar/settings.js');
   if(!root.EduvizeCalendarOutput?.draft)await import('/eduvize-skolni-kalendar/calendar-output.js');
   draft=root.EduvizeCalendarOutput.draft({...saved,values:{...saved.values,viewMode:'kiosk'}},kioskPresentation());
  }else if(appId==='menu'){
   if(!root.EduvizeMenuOutputSettings?.payload)await import('/jidelnicek/menu-output-settings.js');
   draft={schemaVersion:1,payloadVersion:1,payload:root.EduvizeMenuOutputSettings.payload(root.EduvizeMenuOutputSettings.native(saved))};
  }else if(appId==='weather'){
   if(!root.EduvizeWeatherOutputDraft?.build)await import('/pocasi/static/weather-output-draft.js');
   draft=root.EduvizeWeatherOutputDraft.build(saved);
  }else if(appId==='wisdom'){
   if(!root.EduvizeWisdomSettings?.validate)await import('/eduvize-moudrost-dne/assets/settings.js');
   if(!root.EduvizeWisdomOutputAdapter?.fromSaved)await import('/eduvize-moudrost-dne/assets/output-adapter.js');
   draft=await root.EduvizeWisdomOutputAdapter.fromSaved(saved,saved.presentation);
  }else if(appId==='news'){
   if(!root.EduvizeNewsOutputActions?.draftFromSaved)await import('/eduvize-aktuality/news-output-actions.js');
   draft=root.EduvizeNewsOutputActions.draftFromSaved(saved);
  }else if(appId==='school-systems'){
   const payload=root.EduvizeKioskSavedSIS?.payload||(await import('/skolni-systemy/sis-output-settings.js')).payload;
   draft={schemaVersion:1,payloadVersion:1,payload:payload(saved)};
  }else if(appId==='documents'){
   if(!root.EduvizeDocumentsOutputAdapter?.draft)await import('/eduvize-dokumenty/documents-output-adapter.js');
   draft=root.EduvizeDocumentsOutputAdapter.draft(saved,saved.presentation);
  }else if(appId==='transport'){
   const v=saved.values||{},stops=structuredClone(saved.stops||[]),types=structuredClone(saved.types||[]);
   const minutes=Number(v.minutes),pageSeconds=Number(v.pageSeconds),limit=v.limitMode==='auto'||v.limit==='auto'?0:Number(v.limit);
   if(!['pid','cz_gtfs'].includes(saved.source)||!Array.isArray(stops)||!stops.length||stops.length>20||new Set(stops).size!==stops.length||stops.some(s=>typeof s!=='string'||!s.trim()||s!==s.trim()||s.length>100||s.includes('|'))||!Array.isArray(types)||!types.length||new Set(types).size!==types.length||types.some(t=>!['bus','tram','metro','train','ferry','funicular'].includes(t))||!Number.isInteger(minutes)||minutes<1||minutes>720||!Number.isInteger(pageSeconds)||pageSeconds<3||pageSeconds>120||!Number.isInteger(limit)||limit<0||limit>200||limit===0&&v.limitMode!=='auto'&&v.limit!=='auto')throw Error('Uložené nastavení Jízdních řádů není platné.');
   draft={schemaVersion:1,payloadVersion:1,payload:{source:saved.source,stops,types,minutes,pageSeconds,limit}};
  }
  if(draft?.schemaVersion!==1||draft?.payloadVersion!==1||!draft.payload)throw Error('Uložené nastavení aplikace '+appId+' nelze použít.');
  return {...draft,presentation:kioskPresentation()};
 }
 async function ensure(appId,source=null,nativeAlbum=null){
  if(!savedApps.includes(appId)&&!source&&!(appId==='gallery'&&nativeAlbum))throw Error('Nejprve vyberte zveřejněný výstup aplikace.');
  const auth=root.EduvizeAdminAuth;await auth.ready;
  const initial=auth.status(),profileId=initial.profileId,schoolId=initial.schoolId;
  if(!initial.connected||!schoolId||!ID.test(profileId||'')||!auth.getToken('configurations'))throw Error('Nejprve vyberte uložený profil školy.');
  const valid=()=>{const state=auth.status();return state.connected&&state.schoolId===schoolId&&state.profileId===profileId&&!!auth.getToken('configurations');};
  const check=()=>{if(!valid())throw Error('Školní profil se během přípravy změnil.');};
  const nativeKey=source?.id||nativeAlbum?.id||'saved';
  const lock='eduvize-kiosk-managed:'+schoolId+':'+profileId+':'+appId+':'+nativeKey;
  if(!root.navigator?.locks)throw Error('Pro bezpečné vytvoření výstupu je potřeba aktuální prohlížeč.');
  return root.navigator.locks.request(lock,{mode:'exclusive'},async()=>{
   const client=root.EduvizeOutputClient.create({getAuthorization:async()=>{check();return 'Bearer '+auth.getToken('configurations');}});
   check();let draft;
   if(source){
    if(!ID.test(source.id||'')||source.appId!==appId||source.mode==='kiosk')throw Error('Neplatný zdroj aplikace.');
    const sourceRecord=await client.getOutput(source.id);check();
    const published=await client.getPublicOutput(source.id);check();
    if(sourceRecord.id!==source.id||sourceRecord.appId!==appId||sourceRecord.profileId!==profileId||sourceRecord.state!=='published'||sourceRecord.publishedRevision!==published.publishedRevision||published.presentation?.mode!==source.mode)throw Error('Zveřejněný zdroj aplikace se změnil.');
    if(sourceRecord.revision!==sourceRecord.publishedRevision)throw Error('Zdroj aplikace obsahuje nepublikované změny. Nejprve zveřejněte její aktuální výstup.');
    draft=structuredClone(sourceRecord.draft);
    if(draft?.schemaVersion!==1||draft?.payloadVersion!==1||!draft.payload||draft.presentation?.mode!==source.mode)throw Error('Zveřejněné nastavení aplikace nelze převést pro Kiosek.');
    draft.presentation={mode:'kiosk',geometry:{registryId:'kiosk-viewport',registryVersion:1,orientation:'landscape',layoutId:null,segmentId:null,width:1920,height:1080},interaction:'interactive',kioskLayout:'menu'};
   }else draft=await savedDraft(appId,profileId,nativeAlbum);
   check();
   const assemblyKey=await key([schoolId,profileId,appId,nativeKey,'assembly']);
   const outputKey=await key([schoolId,profileId,appId,nativeKey,'output']);
   let slot=await client.lookupOutputSlot({appId,profileId,assemblyKey});check();
   if(!slot?.assemblyId){
    await client.createAssembly({schemaVersion:1,appId,profileId},assemblyKey);check();
    slot=await client.lookupOutputSlot({appId,profileId,assemblyKey});check();
   }
   if(!ID.test(slot?.assemblyId||''))throw Error('Přiřazení výstupu není dostupné.');
   let record=slot.output;
   if(!record){
    try{record=await client.createOutput({schemaVersion:1,appId,profileId,assemblyId:slot.assemblyId,draft,...(slot.generation?{slotGeneration:slot.generation}:{})},outputKey);}
    catch(error){if(error.status!==409)throw error;slot=await client.lookupOutputSlot({appId,profileId,assemblyKey});record=slot.output;if(!record)throw error;}
    check();
   }
   if(!ID.test(record?.id||'')||record.profileId!==profileId||record.appId!==appId||record.assemblyId!==slot.assemblyId||record.state==='deleted'||record.state==='revoked')throw Error('Výstup nepatří vybrané škole.');
   const latest=await client.getOutput(record.id);check();
   if(latest.id!==record.id||latest.profileId!==profileId||latest.appId!==appId||latest.assemblyId!==slot.assemblyId)throw Error('Výstup se během přípravy změnil.');
   record=latest;
   if(canonical(record.draft)!==canonical(draft)){
    record=await client.saveDraft(record.id,{expectedRevision:record.revision,draft},client.newOperation());check();
   }
   if(record.state!=='published'||record.publishedRevision!==record.revision){
    record=await client.publishOutput(record.id,{expectedRevision:record.revision},client.newOperation());check();
   }
   if(record.state!=='published')throw Error('Publikaci aplikace pro Kiosek se nepodařilo potvrdit.');
   return {id:record.id,url:root.location.origin+'/o/'+record.id};
  });
 }
 root.EduvizeKioskAutoOutputs=Object.freeze({ensure,savedApps,galleryAlbums});
})(window);
