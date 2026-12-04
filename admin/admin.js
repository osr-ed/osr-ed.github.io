'use strict';
(() => {
  const BASE="https://osr-ed-screenshots.tjin-d5a.workers.dev";
  const NAMES={"practice-quizzes":"Practice Quizzes","question-bank":"Question Bank","ai-assisted-mcq-generator":"AI-Assisted MCQ Generator","canvas-quiz-manager":"Canvas Quiz Manager","pre-built-modules":"Pre-Built Modules","skills-checkoff":"Skills Checkoff","live-classroom":"Live Classroom","rapid-review":"Rapid Review","syllabus-generator":"Syllabus Generator","ati-collaboration":"ATI Collaboration"};
  const $=id=>document.getElementById(id),fields=['title','caption','alt','published'];
  let secret='',app='',revision=null,saved=[],items=[],removed=[],busy=false,session=0,maxBytes=10*1024*1024,maxItems=50,ready=false,dragId=null;
  const previews=new Map(),loading=new Map(),opened=new Set();
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  const btn=(text,fn,cls,label)=>{const b=el('button',text,cls);b.type='button';b.addEventListener('click',fn);if(label)b.setAttribute('aria-label',label);return b;};
  function notice(t,error=false){$('status').textContent=t;$('status').classList.toggle('error',error);}
  function same(a,b){return a.length===b.length&&a.every((x,i)=>x.id===b[i].id&&fields.every(k=>x[k]===b[i][k]));}
  const dirty=()=>!same(items,saved)||removed.length>0;
  const path=()=>'/api/admin/galleries/'+encodeURIComponent(app);
  const jsonBody=data=>({type:'application/json',body:JSON.stringify(data)});
  function update(){
    $('count').textContent=items.length+' screenshots · '+items.filter(x=>x.published).length+' marked public';
    $('empty').hidden=!!items.length;
    $('removed').hidden=!removed.length;$('removed').textContent=removed.length+' image(s) marked for deletion.';
    $('unsaved-count').textContent=dirty()?'Unsaved changes':'All changes saved';
    $('save').dataset.fixedDisabled=String(!ready||!dirty());
    $('publish').dataset.fixedDisabled=String(!ready||(!dirty()&&!items.some(x=>!x.published))||!items.length);
    $('undo-removal').hidden=!removed.length;
    document.querySelectorAll('#workspace button,#workspace input,#workspace textarea,#workspace select,#login-form button,#login-form input').forEach(n=>{n.disabled=busy||n.dataset.fixedDisabled==='true';});
    document.querySelectorAll('.drag-handle').forEach(n=>n.draggable=!busy);
  }
  function revoke(){for(const u of previews.values())URL.revokeObjectURL(u);previews.clear();loading.clear();opened.clear();}
  function clear(){session++;secret='';app='';revision=null;saved=[];items=[];removed=[];ready=false;revoke();$('workspace').hidden=true;$('login-panel').hidden=false;$('items').replaceChildren();$('token').value='';$('file').value='';$('recovery-text').value='';update();}
  async function request(route,{method='GET',type,body,write=false,blob=false}={}){
    const epoch=session;if(!secret||!route.startsWith('/api/admin/'))throw Error('Unlock the manager first.');
    const headers={Authorization:'Bearer '+secret};if(type)headers['Content-Type']=type;if(write){if(revision===null)throw Error('Refresh the gallery first.');headers['If-Match']='"'+revision+'"';}
    const r=await fetch(BASE+route,{method,headers,body,cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
    if(epoch!==session)throw Error('Session ended.');
    if(!r.ok){let d;try{d=await r.json()}catch{}const e=Error(d?.error?.message||'Request failed ('+r.status+').');e.status=r.status;throw e;}
    return blob?r.blob():r.json();
  }
  async function task(fn){if(busy)return;busy=true;update();notice('');try{await fn()}catch(e){notice(e.status===409?'The saved gallery changed or the revision was rejected. Your local changes are still here. Export a backup before refreshing. '+e.message:e.message,true);}finally{busy=false;update();}}
  function validate(data){if(data.app!==app||!Number.isSafeInteger(data.version)||!Array.isArray(data.items))throw Error('Unexpected gallery response.');}
  function apply(data){validate(data);revision=data.version;saved=data.items.map(x=>({...x}));items=data.items.map(x=>({...x}));removed=[];const keep=new Set(items.map(x=>x.id));for(const [id,u] of previews)if(!keep.has(id)){URL.revokeObjectURL(u);previews.delete(id);opened.delete(id);}render();}
  async function load(){const d=await request(path());validate(d);revoke();apply(d);}
  function discard(){return !dirty()||window.confirm('Discard unsaved gallery changes?');}
  async function preview(item,node){
    if(previews.has(item.id)){node.src=previews.get(item.id);return;}
    const epoch=session,which=app;
    let p=loading.get(item.id);
    if(!p){p=request('/api/admin/images/'+encodeURIComponent(which)+'/'+encodeURIComponent(item.id),{blob:true}).then(blob=>{
      if(epoch!==session||which!==app||!items.some(x=>x.id===item.id))return null;
      if(!['image/png','image/jpeg','image/webp'].includes(blob.type))throw Error('Invalid preview format.');
      const u=URL.createObjectURL(blob);previews.set(item.id,u);return u;
    }).finally(()=>{if(loading.get(item.id)===p)loading.delete(item.id);});loading.set(item.id,p);}
    try{const u=await p;if(u&&node.isConnected)node.src=u;}catch{if(node.isConnected){node.alt='Preview unavailable — refresh to retry';}}
  }
  function move(id,to){if(busy)return;const from=items.findIndex(x=>x.id===id);if(from<0||to<0||to>=items.length||to===from)return;const [item]=items.splice(from,1);items.splice(to,0,item);render();}
  function field(parent,label,key,item,max,multi=false){const l=el('label',label),n=el(multi?'textarea':'input');n.value=item[key]||'';n.maxLength=max;n.dataset.field=key;n.addEventListener('input',()=>{item[key]=n.value;update();});l.append(n);parent.append(l);}
  function render(){
    $('items').replaceChildren();$('public-page').href='/apps/'+app+'/';$('app').value=app;
    const firstPublic=items.find(x=>x.published)?.id;
    items.forEach((item,i)=>{
      const card=el('article',undefined,'image-card');card.dataset.id=item.id;
      const top=el('div',undefined,'image-top'),handle=el('span','⋮⋮','drag-handle');handle.draggable=!busy;handle.title='Drag to reorder';handle.setAttribute('aria-hidden','true');
      handle.addEventListener('dragstart',e=>{if(busy){e.preventDefault();return;}dragId=item.id;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',item.id);card.classList.add('dragging');});
      handle.addEventListener('dragend',()=>{dragId=null;document.querySelectorAll('.image-card').forEach(n=>n.classList.remove('dragging','drop-target'));});
      card.addEventListener('dragover',e=>{if(!dragId||busy)return;e.preventDefault();e.dataTransfer.dropEffect='move';card.classList.add('drop-target');});
      card.addEventListener('dragleave',()=>card.classList.remove('drop-target'));
      card.addEventListener('drop',e=>{if(!dragId||busy)return;e.preventDefault();const id=dragId;dragId=null;move(id,i);});
      top.append(handle,el('strong','Image '+(i+1)),el('span',item.published?'Public':'Private',item.published?'state public':'state'));
      if(item.id===firstPublic)top.append(el('span','Cover','state'));
      const img=el('img');img.alt=item.alt||item.title||'Screenshot '+(i+1);img.draggable=false;const image=el('div',undefined,'thumbnail');image.append(img);
      const controls=el('div',undefined,'image-controls');
      const up=btn('↑',()=>move(item.id,i-1),'move','Move image '+(i+1)+' earlier'),down=btn('↓',()=>move(item.id,i+1),'move','Move image '+(i+1)+' later');
      up.dataset.fixedDisabled=String(i===0);down.dataset.fixedDisabled=String(i===items.length-1);
      const hide=btn(item.published?'Make private':'Make public',()=>{item.published=!item.published;render();});
      const del=btn('Delete',()=>{removed.push({item,index:i});items.splice(i,1);render();notice('Image marked for deletion. Save changes or Publish all to apply.');},'danger');
      controls.append(up,down,hide,del);
      const details=el('details',undefined,'optional-text'),summary=el('summary',item.title?'Edit title and caption: '+item.title:'Add optional text');details.append(summary);details.open=opened.has(item.id);details.addEventListener('toggle',()=>{if(details.open)opened.add(item.id);else opened.delete(item.id);});
      field(details,'Title (optional)','title',item,120);field(details,'Caption (optional)','caption',item,1000,true);field(details,'Image description (optional)','alt',item,400,true);
      card.append(top,image,controls,details);$('items').append(card);preview(item,img);
    });
    update();
  }
  async function persist(publishAll=false){
    const intended=items.map(x=>({...x,published:publishAll||x.published}));
    const payload={items:intended.map(x=>({id:x.id,title:x.title.trim(),caption:x.caption.trim(),alt:x.alt.trim(),published:x.published})),deleteIds:removed.map(x=>x.item.id)};
    const d=await request(path()+'/manage',{method:'PUT',write:true,...jsonBody(payload)});apply(d);
    notice((publishAll?'Gallery published.':'Changes saved.')+(d.cleanupPending?' Removed images are hidden; storage cleanup is pending.':''),!!d.cleanupPending);
  }
  async function upload(files){
    if(!files.length||busy)return;
    if(saved.length+files.length>maxItems){notice('Maximum '+maxItems+' images per application. Save pending deletions first.',true);return;}
    if(files.some(f=>!['image/png','image/jpeg','image/webp'].includes(f.type)||!f.size||f.size>maxBytes)){notice('Select PNG, JPEG or WebP images no larger than 10 MiB.',true);return;}
    await task(async()=>{let done=0;try{for(const file of files){notice('Uploading '+(done+1)+' of '+files.length+'…');const d=await request(path(),{method:'POST',write:true,type:file.type,body:file});validate(d);revision=d.version;saved=d.items.map(x=>({...x}));items.push({...d.item});done++;render();}notice(done+' image(s) uploaded privately. Rearrange them, then publish all.');}catch(e){e.message=done+' image(s) uploaded. '+e.message;throw e;}finally{$('file').value='';}});
  }
  $('login-form').addEventListener('submit',e=>{e.preventDefault();if(busy)return;secret=$('token').value.trim();$('token').value='';task(async()=>{try{const d=await request('/api/admin/apps');if(d.apiVersion!==2)throw Error('The new screenshot backend is not deployed yet. Deploy it from Codespaces, then unlock again.');maxBytes=d.maxBytes;maxItems=d.maxItems;const allowed=d.apps.filter(x=>Object.hasOwn(NAMES,x));if(!allowed.length)throw Error('No applications available.');$('app').replaceChildren(...allowed.map(x=>{const o=el('option',NAMES[x]);o.value=x;return o;}));app=allowed[0];ready=true;await load();$('login-panel').hidden=true;$('workspace').hidden=false;notice('Screenshot manager unlocked.');}catch(e){clear();throw e;}});});
  $('app').addEventListener('change',()=>{const next=$('app').value,previous=app;if(!discard()){$('app').value=app;return;}task(async()=>{app=next;try{await load();notice('Gallery loaded.');}catch(e){app=previous;$('app').value=app;throw e;}});});
  $('reload').addEventListener('click',()=>{if(discard())task(async()=>{await load();notice('Gallery refreshed.');});});
  $('logout').addEventListener('click',()=>{if(discard()){clear();notice('Screenshot manager locked.');}});
  $('upload-form').addEventListener('submit',e=>{e.preventDefault();upload([...$('file').files]);});
  const zone=$('drop-zone');zone.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();if(!busy)zone.classList.add('drop-target');}});zone.addEventListener('dragleave',()=>zone.classList.remove('drop-target'));zone.addEventListener('drop',e=>{e.preventDefault();zone.classList.remove('drop-target');if(e.dataTransfer.files.length)upload([...e.dataTransfer.files]);});
  $('undo-removal').addEventListener('click',()=>{const last=removed.pop();if(last){items.splice(Math.min(last.index,items.length),0,last.item);render();}});
  $('save').addEventListener('click',()=>task(()=>persist(false)));
  $('publish').addEventListener('click',()=>task(()=>persist(true)));
  $('export-text').addEventListener('click',()=>{$('recovery-text').value=JSON.stringify({app,items:items.map(x=>({id:x.id,savedTitle:saved.find(y=>y.id===x.id)?.title||'Untitled screenshot',published:x.published,title:x.title,caption:x.caption,alt:x.alt}))});$('recovery-text').focus();$('recovery-text').select();notice('Backup selected. Copy it to a local text file.');});
  $('restore-text').addEventListener('click',()=>{try{const d=JSON.parse($('recovery-text').value);if(d.app!==app||!Array.isArray(d.items))throw Error('Backup application does not match.');const hasIds=d.items.every(x=>typeof x.id==='string');if(!hasIds&&(d.items.length!==items.length||d.items.some(x=>x.id!==undefined)))throw Error('Older backup must match the screenshot count and original order.');const seen=new Set();const pairs=d.items.map((x,i)=>{const item=hasIds?items.find(y=>y.id===x.id):items[i];if(!item||seen.has(item.id))throw Error('Backup contains missing or duplicate images.');seen.add(item.id);for(const [k,max] of [['title',120],['caption',1000],['alt',400]])if(typeof x[k]!=='string'||x[k].length>max)throw Error('Invalid backup text.');return [item,x];});if(!hasIds&&!window.confirm('Restore text by screenshot order? Verify each image before saving.'))return;for(const [item,x] of pairs)for(const k of ['title','caption','alt'])item[k]=x[k];render();notice('Text restored locally. Save changes when ready.');}catch(e){notice(e.message,true);}});
  window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue='';}});
  window.addEventListener('pagehide',()=>{secret='';session++;revoke();});
})();
