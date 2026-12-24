/* Uses the existing Documents service. Never stores credentials in config. */
(function(root){
  const base=root.EduvizeKioskEnvironment.origin;
  const token=()=>root.EduvizeAdminAuth.getToken('documents');let documents=[];const views=new Set();let pending,loadedProfile='';
  async function refresh(includeCloud=true){
    if(!pending)pending=(async()=>{
      await root.EduvizeAdminAuth.ready;const pid=root.EduvizeAdminAuth.status().profileId;if(!pid)throw Error('Nejprve se přihlaste k účtu školy.');
      if(loadedProfile!==pid){documents=[];loadedProfile='';}
      const response=await root.EduvizeAdminAuth.fetch(base+'/api/admin/documents?scope=documents',{cache:'no-store'},'documents');const data=await response.json();if(!response.ok)throw Error(data.detail||'Chyba serveru '+response.status);
      if(root.EduvizeAdminAuth.status().profileId!==pid)throw Error('Profil se během načítání změnil.');
      documents=Array.isArray(data.items)?data.items:[];loadedProfile=pid;
      for(const view of views){if(!view.panel.isConnected){views.delete(view);continue;}view.fill();}
      return documents;
    })().finally(()=>{pending=null;});
    const results=await Promise.allSettled([pending,...(includeCloud&&root.EduvizeKioskCloud?.refreshList?[root.EduvizeKioskCloud.refreshList()]:[])]);
    const failed=results.filter(r=>r.status==='rejected');if(failed.length)throw Error(failed.map(r=>r.reason.message).join(' '));return documents;
  }
  function remember(doc){if(!doc?.id)return;const index=documents.findIndex(x=>String(x.id)===String(doc.id));if(index<0)documents.push(doc);else documents[index]=doc;}
  function assignedId(item){try{return new URL(item.target,base).searchParams.get('document')||''}catch{return ''}}

  function viewer(id){const url=new URL('/display',base);url.searchParams.set('document',id);const pid=root.EduvizeAdminAuth.status().profileId;if(pid)url.searchParams.set('edu-profile',pid);url.searchParams.set('viewMode','kiosk');url.searchParams.set('output','kiosk');return url.href;}
  function node(tag,className,text){const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;}
  function editor(host,item,onChange){
    const panel=node('div','document-button-editor');
    const loadStatus=node('p','edu-upload-status');loadStatus.setAttribute('role','status');loadStatus.setAttribute('aria-live','polite');
    const label=node('label','edu-admin__field','Dokument z aplikace Dokumenty');const select=node('select');function fillDocuments(){const id=assignedId(item);select.replaceChildren(new Option('Vyberte dokument…',''));for(const doc of documents)select.append(new Option(doc.name,String(doc.id)));select.value=documents.some(doc=>String(doc.id)===id)?id:'';if(id&&!select.value)loadStatus.textContent='Přiřazený soubor není v aplikaci Dokumenty. Vyberte dokument z jejího seznamu.';}fillDocuments();label.append(select);panel.append(label);
    const titleLabel=node('label','edu-admin__field','Titulek tlačítka');const titleInput=node('input');titleInput.type='text';titleInput.maxLength=120;titleInput.value=item.label||'';titleInput.placeholder='Například Školní řád';
    titleInput.onchange=()=>{item.label=titleInput.value.trim();onChange();};titleLabel.append(titleInput);panel.append(titleLabel);
    select.onchange=()=>{if(!select.value)return;const previous=documents.find(doc=>String(doc.id)===assignedId(item))?.name;item.target=viewer(select.value);if(!item.label||item.label==='Nové tlačítko'||item.label===previous)item.label=select.selectedOptions[0].textContent;titleInput.value=item.label;onChange();};
    panel.append(loadStatus);
    const form=node('form','edu-document-upload');
    const fields=node('div','edu-admin__field-grid');
    const fileLabel=node('label','edu-admin__field','Nahrát nový dokument (nejvýše 100 MB)');const file=node('input');file.type='file';file.required=true;fileLabel.append(file);
    const category=node('input');category.type='hidden';category.value='Ostatní';fields.append(fileLabel,category);
    const button=node('button','edu-admin__button','Nahrát dokument');button.type='submit';
    const progress=node('div');progress.hidden=true;progress.setAttribute('aria-live','polite');const bar=node('progress');bar.max=100;bar.value=0;const message=node('div');progress.append(bar,message);form.append(fields,button,progress);panel.append(form);host.append(panel);
    views.add({panel,fill:fillDocuments});
    const assign=result=>{const previous=documents.find(doc=>String(doc.id)===assignedId(item))?.name;remember(result);item.target=viewer(result.id);if(!item.label||item.label==='Nové tlačítko'||item.label===previous)item.label=result.name;titleInput.value=item.label;onChange();};
    root.EduvizeDocumentUpload.bind({form,file,category,button,progress,bar,message,getToken:token,endpoint:base+'/api/admin/documents',scope:'documents',onSuccess:assign});
    void (async()=>{
      await root.EduvizeAdminAuth.ready;
      if(loadedProfile===root.EduvizeAdminAuth.status().profileId){fillDocuments();return;}
      select.disabled=true;panel.setAttribute('aria-busy','true');loadStatus.textContent='Načítám uložené dokumenty…';
      try{await refresh(false);if(panel.isConnected&&!loadStatus.textContent.startsWith('Přiřazený soubor'))loadStatus.textContent=documents.length?'':'Zatím nejsou uložené žádné dokumenty.';}
      catch(error){if(panel.isConnected)loadStatus.textContent='Dokumenty se nepodařilo načíst: '+error.message;}
      finally{if(panel.isConnected){select.disabled=false;panel.setAttribute('aria-busy','false');}}
    })();
  }
  root.EduvizeKioskDocuments=Object.freeze({editor,viewer,refresh,getToken:token});
})(window);
