/* The parent kiosk owns the header skin of every same-origin child output. */
(function(root){
 'use strict';
 const styleId='eduvize-parent-kiosk-header';
 const selector='.edu-output-header,.calendar-header';
 function visit(frame,skin){
  let doc;
  try{doc=frame.contentDocument;}catch{return;}
  if(!doc||doc.URL==='about:blank'||!doc.documentElement)return;
  const light=skin==='light';
  const css=`${selector}{background:${light?'var(--ev-bg,#fff)':'var(--ev-primary,#633)'}!important;color:${light?'var(--ev-text,#322)':'var(--ev-primary-text,#fff)'}!important;border:0!important;border-bottom:${light?'3px solid var(--ev-secondary,#dca)':'0'}!important;border-radius:${light?'0':'var(--ev-card-radius,12px)'}!important;box-shadow:none!important}
${selector} :is(.edu-header-title,.edu-header-meta,.edu-navigation-heading,.hero-details,.condition-label,h1,p,.header-clock){color:inherit!important}
${light?'html[data-kiosk-header="light"][data-kiosk-app] :is(.edu-output-header,.calendar-header) :is(.edu-app-icon,[data-edu-app-icon]){display:none!important}':''}`;
  let style=doc.getElementById(styleId);
  if(!style){style=doc.createElement('style');style.id=styleId;(doc.head||doc.documentElement).append(style);}
  if(style.textContent!==css)style.textContent=css;
  doc.documentElement.dataset.kioskHeader=skin;
  doc.documentElement.classList.toggle('edu-menu-app-header',light);
  for(const header of doc.querySelectorAll(selector)){
   header.style.setProperty('background',light?'var(--ev-bg,#fff)':'var(--ev-primary,#633)','important');
   header.style.setProperty('color',light?'var(--ev-text,#322)':'var(--ev-primary-text,#fff)','important');
   header.style.setProperty('border-bottom',light?'3px solid var(--ev-secondary,#dca)':'0','important');
  }
  for(const child of doc.querySelectorAll('iframe'))visit(child,skin);
 }
 root.EduvizeKioskEmbeddedHeader=Object.freeze({apply(frame,skin){if(frame&&['light','dark'].includes(skin))visit(frame,skin);}});
})(window);
