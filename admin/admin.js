
'use strict';
(() => {
  const BASE="https://osr-ed-screenshots.tjin-d5a.workers.dev";
  const NAMES={"practice-quizzes":"Practice Quizzes","question-bank":"Question Bank","ai-assisted-mcq-generator":"AI-Assisted MCQ Generator","canvas-quiz-manager":"Canvas Quiz Manager","pre-built-modules":"Pre-Built Modules","skills-checkoff":"Skills Checkoff","live-classroom":"Live Classroom","rapid-review":"Rapid Review","syllabus-generator":"Syllabus Generator","ati-collaboration":"ATI Collaboration"};
  const $=id=>document.getElementById(id);
  const ui={login:$('login-panel'),workspace:$('workspace'),token:$('token'),app:$('app'),items:$('items'),status:$('status'),file:$('file')};
  let secret='',app='',etag='',items=[],busy=false,session=0,maxBytes=10*1024*1024,maxItems=50;
  const previews=new Set(),dirty=new Set();
  const el=(tag,text,className)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;};
  const button=(text,action,cls)=>{const b=el('button',text,cls);b.type='button';b.addEventListener('click',action);return b;};
  function notice(text,error=false){ui.status.textContent=text;ui.status.classList.toggle('error',error);}
  function revokePreviews(){for(const u of previews)URL.revokeObjectURL(u);previews.clear();}
  function setBusy(value){busy=value;document.querySelectorAll('#workspace button,#workspace select,#workspace input,#workspace textarea,#login-form button,#login-form input').forEach(n=>{n.disabled=value||n.dataset.fixedDisabled==='true';});}
  function clearSession(){session++;secret='';etag='';items=[];dirty.clear();revokePreviews();ui.items.replaceChildren();ui.workspace.hidden=true;ui.login.hidden=false;ui.token.value='';ui.file.value='';ui.app.replaceChildren();app='';setBusy(false);}
  function verifyPath(path){if(!path.startsWith('/api/admin/'))throw Error('Invalid request path.');return BASE+path;}
  async function request(path,{method='GET',body,type,write=false,blob=false}={}){
    const epoch=session;
    if(!secret)throw Error('Unlock the manager first.');
    const headers={Authorization:'Bearer '+secret};if(type)headers['Content-Type']=type;
    if(write){if(!etag)throw Error('Refresh the gallery first.');headers['If-Match']=etag;}
    const r=await fetch(verifyPath(path),{method,headers,body,cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
    if(epoch!==session)throw Error('Session ended.');
    if(r.status===401){clearSession();throw Error('Administrator secret was rejected. Unlock the manager again.');}
    if(!r.ok){let d;try{d=await r.json()}catch{}const e=Error(d?.error?.message||'Request failed ('+r.status+').');e.status=r.status;throw e;}
    if(blob)return r.blob();
    const data=await r.json();const version=r.headers.get('ETag');return {data,version};
  }
  const path=()=>'/api/admin/galleries/'+encodeURIComponent(app);
  function discardAllowed(){return dirty.size===0||window.confirm('Discard unsaved caption changes?');}
  function apply(result){if(!result.version||!Array.isArray(result.data.items)||result.data.app!==app)throw Error('Unexpected gallery response.');etag=result.version;items=result.data.items;dirty.clear();render();}
  async function load(){apply(await request(path()));}
  async function task(fn){if(busy)return;setBusy(true);notice('');try{await fn()}catch(e){notice(e.message,true);if(e.status===409)notice('Another edit changed this gallery. Your unsaved text is still here. Copy it if needed, then refresh before trying again.',true);}finally{setBusy(false);}}
  function field(parent,label,key,value,max,multiline=false){const l=el('label',label),n=el(multiline?'textarea':'input');n.value=value||'';n.maxLength=max;n.dataset.field=key;l.append(n);parent.append(l);return n;}
  function render(){
    revokePreviews();ui.items.replaceChildren();$('count').textContent=items.length+' screenshot'+(items.length===1?'':'s');$('empty').hidden=items.length!==0;
    $('public-page').href='/apps/'+app+'/';
    ui.app.value=app;
    for(const [i,item] of items.entries()){
      const article=el('article',undefined,'screenshot-editor');
      const preview=el('div',undefined,'preview'),placeholder=el('p','Preview not loaded.','note');preview.append(placeholder);
      const previewButton=button('Load preview',async()=>{if(previewButton.disabled)return;previewButton.disabled=true;const epoch=session;try{
        const blob=await request('/api/admin/images/'+encodeURIComponent(app)+'/'+encodeURIComponent(item.id),{blob:true});
        if(epoch!==session||!article.isConnected)return;
        if(!['image/png','image/jpeg','image/webp'].includes(blob.type))throw Error('Unexpected image format.');
        const u=URL.createObjectURL(blob);previews.add(u);const img=el('img');img.src=u;img.alt=item.alt||item.title||'Screenshot preview';img.addEventListener('error',()=>{img.remove();URL.revokeObjectURL(u);previews.delete(u);placeholder.textContent='Preview could not be decoded.';placeholder.hidden=false;previewButton.hidden=false;},{once:true});placeholder.hidden=true;preview.prepend(img);previewButton.hidden=true;
      }catch(e){if(epoch===session)notice(e.message,true)}finally{previewButton.disabled=busy;}});preview.append(previewButton);
      const info=el('div'),top=el('div',undefined,'editor-top');top.append(el('h3',item.title||'Untitled screenshot'),el('span',item.published?'Published':'Private draft','publication'+(item.published?' live':'')));info.append(top);
      const title=field(info,'Title','title',item.title,120),caption=field(info,'Caption (shown below the image)','caption',item.caption,1000,true),alt=field(info,'Accessible image description','alt',item.alt,400,true);
      const review=el('label',undefined,'review'),check=el('input');check.type='checkbox';review.append(check,document.createTextNode('I have checked this image and its text for sensitive information.'));info.append(review);
      const values=()=>({title:title.value.trim(),caption:caption.value.trim(),alt:alt.value.trim()});
      for(const n of [title,caption,alt])n.addEventListener('input',()=>{dirty.add(item.id);check.checked=false;});
      const canChange=()=>{if([...dirty].some(x=>x!==item.id)){notice('Save or refresh the other edited screenshot before continuing.',true);return false;}return true;};
      const patch=async data=>{apply(await request(path()+'/'+encodeURIComponent(item.id),{method:'PATCH',write:true,type:'application/json',body:JSON.stringify(data)}));};
      const actions=el('div',undefined,'editor-actions');
      actions.append(button(item.published?'Save changes':'Save draft',()=>{if(!canChange())return;const v=values();if(item.published&&(!v.title||!v.caption||!v.alt||!check.checked)){notice('Complete all fields and confirm your review before updating published text.',true);return;}task(async()=>{await patch({...v,reviewed:check.checked});notice(item.published?'Changes saved.':'Draft saved.');});},'launch'));
      actions.append(button(item.published?'Unpublish':'Publish',()=>{if(!canChange())return;if(item.published){if(dirty.has(item.id)&&!window.confirm('Unpublish and discard unsaved text changes?'))return;task(async()=>{await patch({published:false});notice('Screenshot unpublished.');});return;}const v=values();if(!v.title||!v.caption||!v.alt||!check.checked){notice('Complete the title, caption and image description, then confirm your review.',true);return;}task(async()=>{await patch({...v,published:true,reviewed:true});notice('Screenshot published.');});}));
      const reorder=delta=>{if(!discardAllowed())return;const ids=items.map(x=>x.id);const j=i+delta;if(j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j],ids[i]];task(async()=>{apply(await request(path()+'/order',{method:'PUT',write:true,type:'application/json',body:JSON.stringify({ids})}));notice('Display order saved.');});};
      const up=button('Move up',()=>reorder(-1)),down=button('Move down',()=>reorder(1));if(i===0){up.disabled=true;up.dataset.fixedDisabled='true';}if(i===items.length-1){down.disabled=true;down.dataset.fixedDisabled='true';}
      actions.append(up,down,button('Delete',()=>{if(!discardAllowed()||!window.confirm('Permanently delete this screenshot?'))return;task(async()=>{const result=await request(path()+'/'+encodeURIComponent(item.id),{method:'DELETE',write:true});apply(result);notice(result.data.cleanupPending?'Screenshot removed from gallery. Storage cleanup is still pending.':'Screenshot deleted.',!!result.data.cleanupPending);});},'danger'));
      info.append(actions);article.append(preview,info);ui.items.append(article);
    }
    setBusy(busy);
  }
  $('login-form').addEventListener('submit',e=>{e.preventDefault();if(busy)return;secret=ui.token.value.trim();ui.token.value='';task(async()=>{try{const {data}=await request('/api/admin/apps');const allowed=data.apps.filter(x=>Object.hasOwn(NAMES,x));if(!allowed.length)throw Error('No applications are available.');maxBytes=data.maxBytes;maxItems=data.maxItems;ui.app.replaceChildren(...allowed.map(x=>{const o=el('option',NAMES[x]);o.value=x;return o;}));app=allowed[0];await load();ui.login.hidden=true;ui.workspace.hidden=false;notice('Screenshot manager unlocked.');}catch(e){clearSession();throw e;}});});
  ui.app.addEventListener('change',()=>{const next=ui.app.value;if(!discardAllowed()){ui.app.value=app;return;}const previous=app;task(async()=>{app=next;try{await load();notice('Gallery loaded.');}catch(e){if(secret){app=previous;ui.app.value=previous;}throw e;}});});
  $('reload').addEventListener('click',()=>{if(discardAllowed())task(async()=>{await load();notice('Gallery refreshed.');});});
  $('logout').addEventListener('click',()=>{if(discardAllowed()){clearSession();notice('Screenshot manager locked.');}});
  $('upload-form').addEventListener('submit',e=>{e.preventDefault();if(!discardAllowed())return;const files=[...ui.file.files];if(!files.length)return;if(items.length+files.length>maxItems){notice('This gallery would exceed '+maxItems+' screenshots.',true);return;}if(files.some(f=>!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>maxBytes||!f.size)){notice('Choose nonempty PNG, JPEG or WebP files no larger than 10 MiB.',true);return;}task(async()=>{let done=0;try{for(const f of files){notice('Uploading '+(done+1)+' of '+files.length+' as private drafts…');const result=await request(path(),{method:'POST',write:true,body:f,type:f.type});apply(result);done++;}ui.file.value='';notice(done+' screenshot'+(done===1?'':'s')+' uploaded as private drafts. Add captions and publish when ready.');}catch(e){ui.file.value='';if(done)notice(done+' uploaded before the remaining upload failed.',true);throw Error((done?done+' uploaded. ':'')+e.message);}});});
  window.addEventListener('pagehide',()=>{secret='';revokePreviews();});
  window.addEventListener('beforeunload',e=>{if(dirty.size){e.preventDefault();e.returnValue='';}});
})();
