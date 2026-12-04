
'use strict';
(() => {
  const BASE="https://osr-ed-screenshots.tjin-d5a.workers.dev";
  const NAMES={"practice-quizzes":"Practice Quizzes","question-bank":"Question Bank","ai-assisted-mcq-generator":"AI-Assisted MCQ Generator","canvas-quiz-manager":"Canvas Quiz Manager","pre-built-modules":"Pre-Built Modules","skills-checkoff":"Skills Checkoff","live-classroom":"Live Classroom","rapid-review":"Rapid Review","syllabus-generator":"Syllabus Generator","ati-collaboration":"ATI Collaboration"};
  const $=id=>document.getElementById(id);
  const ui={login:$('login-panel'),workspace:$('workspace'),token:$('token'),app:$('app'),items:$('items'),status:$('status'),file:$('file')};
  let secret='',app='',etag='',items=[],busy=false,session=0,maxBytes=10*1024*1024,maxItems=50;
  const previews=new Map(),dirty=new Set(),drafts=new Map();
  const fields=['title','caption','alt'];
  const el=(tag,text,className)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;};
  const button=(text,action,cls)=>{const b=el('button',text,cls);b.type='button';b.addEventListener('click',action);return b;};
  function notice(text,error=false){ui.status.textContent=text;ui.status.classList.toggle('error',error);}
  function revokePreviews(){for(const u of previews.values())URL.revokeObjectURL(u);previews.clear();}
  function updateDirty(){ $('unsaved-count').textContent=dirty.size?dirty.size+' screenshot'+(dirty.size===1?'':'s')+' with unsaved changes':'All changes saved'; $('save-all').dataset.fixedDisabled=String(!items.some(x=>!x.published&&dirty.has(x.id))); $('save-all').disabled=busy||$('save-all').dataset.fixedDisabled==='true'; }
  function resetEdits(){dirty.clear();drafts.clear();$('recovery-text').value='';}
  function setBusy(value){busy=value;document.querySelectorAll('#workspace button,#workspace select,#workspace input,#workspace textarea,#login-form button,#login-form input').forEach(n=>{n.disabled=value||n.dataset.fixedDisabled==='true';});}
  function clearSession(){session++;secret='';etag='';items=[];resetEdits();revokePreviews();ui.items.replaceChildren();ui.workspace.hidden=true;ui.login.hidden=false;ui.token.value='';ui.file.value='';ui.app.replaceChildren();app='';setBusy(false);}
  function verifyPath(path){if(!path.startsWith('/api/admin/'))throw Error('Invalid request path.');return BASE+path;}
  async function request(path,{method='GET',body,type,write=false,blob=false}={}){
    const epoch=session;
    if(!secret)throw Error('Unlock the manager first.');
    const headers={Authorization:'Bearer '+secret};if(type)headers['Content-Type']=type;
    if(write){if(!etag)throw Error('Refresh the gallery first.');headers['If-Match']=etag;}
    const r=await fetch(verifyPath(path),{method,headers,body,cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
    if(epoch!==session)throw Error('Session ended.');
    if(r.status===401){if(dirty.size)throw Error('Administrator secret was rejected. Your edits are still here; export a text backup before locking and unlocking again.');clearSession();throw Error('Administrator secret was rejected. Unlock the manager again.');}
    if(!r.ok){let d;try{d=await r.json()}catch{}const e=Error(d?.error?.message||'Request failed ('+r.status+').');e.status=r.status;throw e;}
    if(blob)return r.blob();
    const data=await r.json();
    // The API's numeric version is authoritative. HTTP intermediaries may weaken or rewrite ETag headers.
    const version=Number.isSafeInteger(data.version)&&data.version>=0?'"'+data.version+'"':null;
    return {data,version};
  }
  const path=()=>'/api/admin/galleries/'+encodeURIComponent(app);
  function discardAllowed(){return dirty.size===0||window.confirm('Discard unsaved caption changes?');}
  function apply(result,{savedId=null,reset=false}={}){if(!result.version||!Array.isArray(result.data.items)||result.data.app!==app)throw Error('Unexpected gallery response.');etag=result.version;items=result.data.items;if(reset){resetEdits();revokePreviews();}if(savedId){dirty.delete(savedId);drafts.delete(savedId);}const ids=new Set(items.map(x=>x.id));for(const id of drafts.keys())if(!ids.has(id)){drafts.delete(id);dirty.delete(id);}for(const [id,u] of previews)if(!ids.has(id)){URL.revokeObjectURL(u);previews.delete(id);}render();}
  async function load(){apply(await request(path()),{reset:true});}
  function unchanged(a,b){return !!a&&!!b&&a.id===b.id&&a.updatedAt===b.updatedAt&&a.published===b.published&&fields.every(k=>a[k]===b[k]);}
  async function saveItem(id,data){
    const target=path()+'/'+encodeURIComponent(id),options={method:'PATCH',write:true,type:'application/json',body:JSON.stringify(data)};
    try{apply(await request(target,options),{savedId:id});}
    catch(e){
      if(e.status!==409)throw e;
      const latest=await request(path());
      if(!latest.version||latest.data.app!==app||!Array.isArray(latest.data.items))throw Error('Unexpected gallery response.');
      // Rebase only when all edited items and the target still match the saved copies.
      // Do not auto-retry against changed/deleted content or silently discard pending edits.
      const ids=new Set([...dirty,id]),remote=new Map(latest.data.items.map(x=>[x.id,x]));
      if([...ids].some(x=>!unchanged(items.find(y=>y.id===x),remote.get(x))))throw Object.assign(Error('A screenshot you are editing has changed on the server. Compare your backup with the saved gallery before retrying.'),{status:409});
      apply(latest);
      try{apply(await request(target,options),{savedId:id});}
      catch(retry){if(retry.status===409)retry.message='Save still conflicts after checking the latest gallery. Do not discard your backup.';throw retry;}
    }
  }
  async function task(fn){if(busy)return;setBusy(true);notice('');try{await fn()}catch(e){notice(e.message,true);if(e.status===409)notice(e.message+' Unsaved text is preserved. Export a backup before refreshing.',true);}finally{setBusy(false);}}
  function field(parent,label,key,value,max,multiline=false){const l=el('label',label),n=el(multiline?'textarea':'input');n.value=value||'';n.maxLength=max;n.dataset.field=key;l.append(n);parent.append(l);return n;}
  function render(){
    ui.items.replaceChildren();$('count').textContent=items.length+' screenshot'+(items.length===1?'':'s');$('empty').hidden=items.length!==0;
    $('public-page').href='/apps/'+app+'/';
    ui.app.value=app;
    for(const [i,item] of items.entries()){
      const article=el('article',undefined,'screenshot-editor');article.dataset.id=item.id;
      const preview=el('div',undefined,'preview'),placeholder=el('p','Preview not loaded.','note');preview.append(placeholder);
      function showPreview(u){const img=el('img');img.src=u;img.alt=item.alt||item.title||'Screenshot preview';img.addEventListener('error',()=>{img.remove();if(previews.get(item.id)===u){URL.revokeObjectURL(u);previews.delete(item.id);}placeholder.textContent='Preview could not be decoded.';placeholder.hidden=false;previewButton.hidden=false;},{once:true});placeholder.hidden=true;preview.prepend(img);previewButton.hidden=true;}
      const previewButton=button('Load preview',async()=>{if(previewButton.disabled)return;previewButton.disabled=true;const epoch=session;try{
        const blob=await request('/api/admin/images/'+encodeURIComponent(app)+'/'+encodeURIComponent(item.id),{blob:true});
        if(epoch!==session||!article.isConnected)return;
        if(!['image/png','image/jpeg','image/webp'].includes(blob.type))throw Error('Unexpected image format.');
        const u=URL.createObjectURL(blob);const old=previews.get(item.id);if(old)URL.revokeObjectURL(old);previews.set(item.id,u);showPreview(u);
      }catch(e){if(epoch===session)notice(e.message,true)}finally{previewButton.disabled=busy;}});preview.append(previewButton);if(previews.has(item.id))showPreview(previews.get(item.id));
      const info=el('div'),top=el('div',undefined,'editor-top');top.append(el('h3',item.title||'Untitled screenshot'),el('span',item.published?'Published':'Private draft','publication'+(item.published?' live':'')));const flag=el('span','Unsaved changes','unsaved-flag');flag.hidden=!dirty.has(item.id);top.append(flag);info.append(top);
      const edit=drafts.get(item.id)||item;
      const title=field(info,'Title','title',edit.title,120),caption=field(info,'Caption (shown below the image)','caption',edit.caption,1000,true),alt=field(info,'Accessible image description','alt',edit.alt,400,true);
      const review=el('label',undefined,'review'),check=el('input');check.type='checkbox';check.checked=edit.reviewed===true;review.append(check,document.createTextNode('I have checked this image and its text for sensitive information.'));info.append(review);
      const values=()=>({title:title.value.trim(),caption:caption.value.trim(),alt:alt.value.trim()});
      function track(){const v={title:title.value,caption:caption.value,alt:alt.value,reviewed:check.checked};drafts.set(item.id,v);if(fields.some(k=>v[k]!==item[k]))dirty.add(item.id);else dirty.delete(item.id);flag.hidden=!dirty.has(item.id);updateDirty();}
      for(const n of [title,caption,alt])n.addEventListener('input',()=>{check.checked=false;track();});check.addEventListener('change',track);
      const patch=async data=>{await saveItem(item.id,data);};
      const actions=el('div',undefined,'editor-actions');
      actions.append(button(item.published?'Save changes':'Save draft',()=>{const v=values();if(item.published&&(!v.title||!v.caption||!v.alt||!check.checked)){notice('Complete all fields and confirm your review before updating published text.',true);return;}task(async()=>{await patch({...v,reviewed:check.checked});notice(item.published?'Changes saved.':'Draft saved.');});},'launch'));
      actions.append(button(item.published?'Unpublish':'Publish',()=>{if(item.published){if(dirty.has(item.id)&&!window.confirm('Unpublish and discard unsaved text changes?'))return;task(async()=>{await patch({published:false});notice('Screenshot unpublished.');});return;}const v=values();if(!v.title||!v.caption||!v.alt||!check.checked){notice('Complete the title, caption and image description, then confirm your review.',true);return;}task(async()=>{await patch({...v,published:true,reviewed:true});notice('Screenshot published.');});}));
      const reorder=delta=>{const ids=items.map(x=>x.id);const j=i+delta;if(j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j],ids[i]];task(async()=>{apply(await request(path()+'/order',{method:'PUT',write:true,type:'application/json',body:JSON.stringify({ids})}));notice('Display order saved.');});};
      const up=button('Move up',()=>reorder(-1)),down=button('Move down',()=>reorder(1));if(i===0){up.disabled=true;up.dataset.fixedDisabled='true';}if(i===items.length-1){down.disabled=true;down.dataset.fixedDisabled='true';}
      actions.append(up,down,button('Delete',()=>{if(!window.confirm('Permanently delete this screenshot and any unsaved edits to it?'))return;task(async()=>{const result=await request(path()+'/'+encodeURIComponent(item.id),{method:'DELETE',write:true});apply(result);notice(result.data.cleanupPending?'Screenshot removed from gallery. Storage cleanup is still pending.':'Screenshot deleted.',!!result.data.cleanupPending);});},'danger'));
      info.append(actions);article.append(preview,info);ui.items.append(article);
    }
    updateDirty();setBusy(busy);
  }
  $('login-form').addEventListener('submit',e=>{e.preventDefault();if(busy)return;secret=ui.token.value.trim();ui.token.value='';task(async()=>{try{const {data}=await request('/api/admin/apps');const allowed=data.apps.filter(x=>Object.hasOwn(NAMES,x));if(!allowed.length)throw Error('No applications are available.');maxBytes=data.maxBytes;maxItems=data.maxItems;ui.app.replaceChildren(...allowed.map(x=>{const o=el('option',NAMES[x]);o.value=x;return o;}));app=allowed[0];await load();ui.login.hidden=true;ui.workspace.hidden=false;notice('Screenshot manager unlocked.');}catch(e){clearSession();throw e;}});});
  ui.app.addEventListener('change',()=>{const next=ui.app.value;if(!discardAllowed()){ui.app.value=app;return;}const previous=app;task(async()=>{app=next;try{await load();notice('Gallery loaded.');}catch(e){if(secret){app=previous;ui.app.value=previous;}throw e;}});});
  $('reload').addEventListener('click',()=>{if(discardAllowed())task(async()=>{await load();notice('Gallery refreshed.');});});
  $('logout').addEventListener('click',()=>{if(discardAllowed()){clearSession();notice('Screenshot manager locked.');}});
  $('upload-form').addEventListener('submit',e=>{e.preventDefault();const files=[...ui.file.files];if(!files.length)return;if(items.length+files.length>maxItems){notice('This gallery would exceed '+maxItems+' screenshots.',true);return;}if(files.some(f=>!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>maxBytes||!f.size)){notice('Choose nonempty PNG, JPEG or WebP files no larger than 10 MiB.',true);return;}task(async()=>{let done=0;try{for(const f of files){notice('Uploading '+(done+1)+' of '+files.length+' as private drafts…');const result=await request(path(),{method:'POST',write:true,body:f,type:f.type});apply(result);done++;}ui.file.value='';notice(done+' screenshot'+(done===1?'':'s')+' uploaded as private drafts. Add captions and publish when ready.');}catch(e){ui.file.value='';if(done)notice(done+' uploaded before the remaining upload failed.',true);e.message=(done?done+' uploaded. ':'')+e.message;throw e;}});});
  $('save-all').addEventListener('click',()=>task(async()=>{
    const ids=items.filter(x=>!x.published&&dirty.has(x.id)).map(x=>x.id);let done=0;
    try{for(const id of ids){const v=drafts.get(id);if(!v)continue;const data=Object.fromEntries(fields.map(k=>[k,v[k].trim()]));notice('Saving draft '+(done+1)+' of '+ids.length+'…');await saveItem(id,data);done++;}}
    catch(e){e.message=done+' draft(s) saved. Remaining unsaved edits are still here. '+e.message;throw e;}
    notice(done+' draft(s) saved. '+(dirty.size?'Published screenshots with unsaved edits must be reviewed and saved individually.':'All text changes saved. No screenshots were published.'));
  }));
  $('export-text').addEventListener('click',()=>{
    $('recovery-text').value=JSON.stringify({app,items:items.map(item=>{const v=drafts.get(item.id)||item;return {id:item.id,savedTitle:item.title||'Untitled screenshot',published:item.published,title:v.title,caption:v.caption,alt:v.alt};})});
    $('recovery-text').focus();$('recovery-text').select();notice('Backup selected. Copy it to a safe local text file. It contains no administrator secret.');
  });
  $('restore-text').addEventListener('click',()=>{
    try{
      const data=JSON.parse($('recovery-text').value);
      if(data.app!==app||!Array.isArray(data.items)||data.items.length!==items.length)throw Error('Backup application or screenshot count does not match this gallery.');
      const byId=new Map(items.map(x=>[x.id,x]));
      const hasIds=data.items.every(x=>typeof x.id==='string');
      if(hasIds&&new Set(data.items.map(x=>x.id)).size!==items.length)throw Error('Backup has duplicate IDs.');
      if(!hasIds&&data.items.some(x=>x.id!==undefined))throw Error('Backup has inconsistent IDs.');
      const pairs=data.items.map((v,i)=>{const item=hasIds?byId.get(v.id):items[i];if(!item||v.published!==item.published||(!(hasIds&&fields.every(k=>v[k].trim()===item[k]))&&v.savedTitle!==(item.title||'Untitled screenshot')))throw Error('Backup does not match the saved gallery. Do not restore after changing its order or contents.');for(const [k,max] of [['title',120],['caption',1000],['alt',400]])if(typeof v[k]!=='string'||v[k].length>max)throw Error('Backup has an invalid '+k+' field.');return [item,v];});
      if(!window.confirm(hasIds?'Restore this backup as unsaved text edits?':'This older backup matches by screenshot order, not by ID. Restore the text, then load each preview and verify the matching image before saving. Continue?'))return;
      for(const [item,v] of pairs){drafts.set(item.id,{title:v.title,caption:v.caption,alt:v.alt,reviewed:false});if(fields.some(k=>v[k]!==item[k]))dirty.add(item.id);else dirty.delete(item.id);}
      $('recovery-text').value='';render();notice('Backup restored as unsaved edits. Verify each screenshot preview, then click Save all drafts.');
    }catch(e){notice('Cannot restore backup: '+e.message,true);}
  });
  window.addEventListener('pagehide',()=>{secret='';revokePreviews();});
  window.addEventListener('beforeunload',e=>{if(dirty.size){e.preventDefault();e.returnValue='';}});
})();
