// Private R2-backed screenshot service. No database or public bucket required.
function createBackend(){
 const apps=["practice-quizzes","question-bank","ai-assisted-mcq-generator","canvas-quiz-manager","pre-built-modules","skills-checkoff","live-classroom","rapid-review","syllabus-generator","ati-collaboration"];
 const MAX_BYTES=10*1024*1024,MAX_ITEMS=50,MAX_JSON=16*1024;
 const TYPES=new Set(["image/png","image/jpeg","image/webp"]);
 const isId=s=>typeof s==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
 class HttpError extends Error{constructor(status,code,message){super(message);this.status=status;this.code=code;}}
 const fail=(status,code,message)=>{throw new HttpError(status,code,message);};
 const manifestKey=app=>`manifests/${app}.json`;
 const imageKey=(app,id)=>`images/${app}/${id}`;
 const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8",...headers}});
 const revision=m=>`"${m.version}"`;
 async function load(bucket,app){
   const object=await bucket.get(manifestKey(app));
   if(!object)return {version:0,items:[],etag:null};
   const parsed=JSON.parse(await object.text());
   if(!Number.isSafeInteger(parsed.version)||parsed.version<1||!Array.isArray(parsed.items)||parsed.items.length>MAX_ITEMS)throw new Error("Invalid manifest");
   return {...parsed,etag:object.etag};
 }
 async function save(bucket,app,previous,items){
   const next={version:previous.version+1,items};
   const result=await bucket.put(manifestKey(app),JSON.stringify(next),{onlyIf:previous.etag?{etagMatches:previous.etag}:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"application/json"}});
   if(!result)fail(409,"version_conflict","The gallery changed. Reload it and try again.");
   return next;
 }
 function requireRevision(req,m){
   const match=req.headers.get("If-Match");
   if(!match)fail(428,"revision_required","Supply the gallery ETag in If-Match.");
   if(match!==revision(m))fail(409,"version_conflict","The gallery changed. Reload it and try again.");
 }
 function clean(value,key,max,required=false){
   if(typeof value!=="string")fail(400,"invalid_metadata",`${key} must be text.`);
   const v=value.trim();
   if(v.length>max||(required&&!v)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v))fail(400,"invalid_metadata",`${key} must contain ${required?"1":"0"}–${max} characters of plain text.`);
   return v;
 }
 function patchItem(item,data,now){
   if(!data||typeof data!=="object"||Array.isArray(data))fail(400,"invalid_json","Expected an object.");
   for(const k of Object.keys(data))if(!["title","caption","alt","published","reviewed"].includes(k))fail(400,"unknown_field",`Unknown field: ${k}`);
   const next={...item,updatedAt:now};
   for(const [k,max] of [["title",120],["caption",1000],["alt",400]])if(Object.hasOwn(data,k))next[k]=clean(data[k],k,max);
   if(Object.hasOwn(data,"published")){
     if(typeof data.published!=="boolean")fail(400,"invalid_metadata","published must be boolean.");
     next.published=data.published;
   }
   if(Object.hasOwn(data,"reviewed")&&typeof data.reviewed!=="boolean")fail(400,"invalid_metadata","reviewed must be boolean.");
   // Text is optional. Publication is an explicit authenticated owner action.
   return next;
 }
 function orderItems(items,ids){
   if(!Array.isArray(ids)||ids.length!==items.length||new Set(ids).size!==ids.length||ids.some(id=>!isId(id)))fail(400,"invalid_order","Provide every screenshot ID exactly once.");
   const byId=new Map(items.map(i=>[i.id,i]));
   if(ids.some(id=>!byId.has(id)))fail(400,"invalid_order","Provide every screenshot ID exactly once.");
   return ids.map(id=>byId.get(id));
 }
 function manageItems(items,data,now){
   if(!data||!Array.isArray(data.items)||!Array.isArray(data.deleteIds))fail(400,"invalid_layout","Provide items and deleteIds arrays.");
   const byId=new Map(items.map(x=>[x.id,x]));
   const ids=[...data.items.map(x=>x?.id),...data.deleteIds];
   if(ids.length!==items.length||new Set(ids).size!==ids.length||ids.some(id=>!isId(id)||!byId.has(id)))fail(400,"invalid_layout","Every current screenshot must be included exactly once or explicitly deleted.");
   const next=data.items.map(({id,...values})=>{
     const previous=byId.get(id),updated=patchItem(previous,values,now);
     return ["title","caption","alt","published"].every(k=>previous[k]===updated[k])?previous:updated;
   });
   return {items:next,deleteIds:data.deleteIds};
 }
 function sniff(bytes){
   const b=bytes,match=(start,arr)=>arr.every((v,i)=>b[start+i]===v);
   if(b.length>=45&&match(0,[137,80,78,71,13,10,26,10])&&match(12,[73,72,68,82])&&match(b.length-8,[73,69,78,68]))return "image/png";
   if(b.length>=20&&match(0,[255,216,255])&&match(b.length-2,[255,217]))return "image/jpeg";
   if(b.length>=20&&match(0,[82,73,70,70])&&match(8,[87,69,66,80])&&((b[4]+b[5]*256+b[6]*65536+b[7]*16777216)+8===b.length)&&match(12,[86,80,56])&&[32,76,88].includes(b[15]))return "image/webp";
   return null;
 }
 async function readBytes(req,limit){
   const length=req.headers.get("Content-Length");
   if(length!==null&&(!/^\d+$/.test(length)||Number(length)>limit))fail(413,"too_large","The request exceeds the size limit.");
   if(!req.body)fail(400,"empty_body","A request body is required.");
   const reader=req.body.getReader(),chunks=[];let total=0;
   try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel();fail(413,"too_large","The request exceeds the size limit.");}chunks.push(value);}}finally{reader.releaseLock();}
   if(!total)fail(400,"empty_body","A request body is required.");
   const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return bytes;
 }
 async function readJson(req,limit=MAX_JSON){
   if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get("Content-Type")||""))fail(415,"unsupported_type","Use application/json.");
   const bytes=await readBytes(req,limit);
   try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{fail(400,"invalid_json","Invalid JSON.");}
 }
 function publicItem(item,origin,app){return {id:item.id,title:item.title,caption:item.caption,alt:item.alt,image:`${origin}/api/images/${app}/${item.id}`,width:null,height:null};}
 function adminItem(item,origin,app){return {...item,image:item.published?`${origin}/api/images/${app}/${item.id}`:null,preview:`${origin}/api/admin/images/${app}/${item.id}`};}
 async function authorized(req,env){
   if(typeof env.ADMIN_TOKEN!=="string"||env.ADMIN_TOKEN.length<32)fail(503,"admin_unconfigured","Administrator access is not configured.");
   const header=req.headers.get("Authorization")||"";
   if(!header.startsWith("Bearer ")||header.length>512)fail(401,"unauthorized","Administrator authentication required.");
   const enc=new TextEncoder();
   const [x,y]=await Promise.all([crypto.subtle.digest("SHA-256",enc.encode(header.slice(7))),crypto.subtle.digest("SHA-256",enc.encode(env.ADMIN_TOKEN))]);
   const aa=new Uint8Array(x),bb=new Uint8Array(y);let diff=0;for(let i=0;i<aa.length;i++)diff|=aa[i]^bb[i];
   if(diff!==0)fail(401,"unauthorized","Administrator authentication required.");
 }
 function adminOrigins(env){return (env.ADMIN_ORIGINS||"").split(",").map(x=>x.trim()).filter(Boolean);}
 function decorate(response,req,env,isAdmin){
   const headers=new Headers(response.headers);
   headers.set("Cache-Control","no-store");
   headers.set("X-Content-Type-Options","nosniff");
   headers.set("Referrer-Policy","no-referrer");
   headers.set("Content-Security-Policy","default-src 'none'; sandbox");
   const origin=req.headers.get("Origin");
   if(isAdmin){headers.set("Vary","Origin");if(origin&&adminOrigins(env).includes(origin))headers.set("Access-Control-Allow-Origin",origin);}
   else headers.set("Access-Control-Allow-Origin","*");
   headers.set("Access-Control-Expose-Headers","ETag");
   return new Response(response.body,{status:response.status,headers});
 }
 async function route(req,env,origin,parts,admin){
   const method=req.method,kind=parts[admin?2:1],app=parts[admin?3:2],id=parts[admin?4:3],extra=parts.length>(admin?5:4);
   if(!extra&&!admin&&parts.length===2&&kind==="health"&&method==="GET")return json({ok:true,service:"osr-ed-screenshots",apiVersion:2});
   if(admin&&parts.length===3&&kind==="apps"&&method==="GET")return json({apps,maxBytes:MAX_BYTES,maxItems:MAX_ITEMS,apiVersion:2});
   if(!apps.includes(app)||extra)fail(404,"not_found","Not found.");
   if(!env.SCREENSHOTS)fail(503,"storage_unconfigured","Screenshot storage is not configured.");
   const bucket=env.SCREENSHOTS;
   if(kind==="images"){
     if(!isId(id)||!["GET","HEAD"].includes(method))fail(404,"not_found","Not found.");
     const m=await load(bucket,app),item=m.items.find(x=>x.id===id);
     if(!item||(!admin&&!item.published))fail(404,"not_found","Not found.");
     const object=method==="HEAD"?await bucket.head(imageKey(app,id)):await bucket.get(imageKey(app,id));
     if(!object)fail(404,"not_found","Not found.");
     return new Response(method==="HEAD"?null:object.body,{headers:{"Content-Type":item.mime,"Content-Length":String(object.size),"Content-Disposition":"inline"}});
   }
   if(kind!=="galleries")fail(404,"not_found","Not found.");
   const m=await load(bucket,app);
   const show=state=>json({app,version:state.version,items:state.items.map(item=>adminItem(item,origin,app))},200,{"ETag":revision(state)});
   if(!admin){
     if(method!=="GET"||id)fail(404,"not_found","Not found.");
     return json({app,items:m.items.filter(item=>item.published).map(item=>publicItem(item,origin,app))});
   }
   if(method==="GET"&&!id)return show(m);
   requireRevision(req,m);
   if(method==="POST"&&!id){
     if(m.items.length>=MAX_ITEMS)fail(409,"gallery_full",`A gallery may contain at most ${MAX_ITEMS} screenshots.`);
     const mime=(req.headers.get("Content-Type")||"").split(";")[0].trim().toLowerCase();
     if(!TYPES.has(mime))fail(415,"unsupported_type","Upload PNG, JPEG or WebP.");
     const bytes=await readBytes(req,MAX_BYTES);
     if(sniff(bytes)!==mime)fail(415,"invalid_image","The file signature does not match its image type.");
     const newId=crypto.randomUUID(),now=new Date().toISOString();
     const item={id:newId,mime,size:bytes.byteLength,title:"",caption:"",alt:"",published:false,createdAt:now,updatedAt:now};
     await bucket.put(imageKey(app,newId),bytes,{httpMetadata:{contentType:mime}});
     let next;try{next=await save(bucket,app,m,[...m.items,item]);}catch(error){
       // Delete only on a known CAS rejection; an ambiguous transport failure may have committed.
       if(error instanceof HttpError&&error.code==="version_conflict")try{await bucket.delete(imageKey(app,newId));}catch{}
       throw error;
     }
     return json({app,version:next.version,item:adminItem(item,origin,app),items:next.items.map(x=>adminItem(x,origin,app))},201,{"ETag":revision(next)});
   }
   if(method==="PUT"&&id==="manage"){
     // One conditional manifest write for order, optional text, publication and explicit deletions.
     const data=await readJson(req,512*1024);
     const next=manageItems(m.items,data,new Date().toISOString());
     const saved=await save(bucket,app,m,next.items);
     let cleanupPending=false;
     for(const id of next.deleteIds){try{await bucket.delete(imageKey(app,id));}catch{cleanupPending=true;}}
     return json({app,version:saved.version,items:saved.items.map(x=>adminItem(x,origin,app)),cleanupPending},200,{"ETag":revision(saved)});
   }
   if(method==="PUT"&&id==="order"){
     const data=await readJson(req);
     const next=await save(bucket,app,m,orderItems(m.items,data?.ids));
     return show(next);
   }
   if(!isId(id))fail(404,"not_found","Not found.");
   const item=m.items.find(x=>x.id===id);
   if(!item)fail(404,"not_found","Not found.");
   if(method==="PATCH"){
     const data=await readJson(req),nextItem=patchItem(item,data,new Date().toISOString());
     const next=await save(bucket,app,m,m.items.map(x=>x.id===id?nextItem:x));
     return show(next);
   }
   if(method==="DELETE"){
     const next=await save(bucket,app,m,m.items.filter(x=>x.id!==id));
     // Remove the manifest entry first so even a failed physical deletion cannot expose it.
     let cleanupPending=false;try{await bucket.delete(imageKey(app,id));}catch{cleanupPending=true;}
     return json({app,version:next.version,items:next.items.map(x=>adminItem(x,origin,app)),cleanupPending},200,{"ETag":revision(next)});
   }
   fail(405,"method_not_allowed","Method not allowed.");
 }
 async function handle(req,env){
   const url=new URL(req.url),parts=url.pathname.split("/").filter(Boolean);
   const admin=parts[0]==="api"&&parts[1]==="admin";
   try{
     if(parts[0]!=="api")fail(404,"not_found","Not found.");
     const origin=req.headers.get("Origin");
     if(admin&&origin&&!adminOrigins(env).includes(origin))fail(403,"origin_denied","This origin is not allowed.");
     if(req.method==="OPTIONS"){
       const response=new Response(null,{status:204,headers:{"Access-Control-Allow-Methods":admin?"GET, POST, PATCH, PUT, DELETE, HEAD, OPTIONS":"GET, HEAD, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type, If-Match","Access-Control-Max-Age":"600"}});
       return decorate(response,req,env,admin);
     }
     if(admin)await authorized(req,env);
     const response=await route(req,env,url.origin,parts,admin);
     return decorate(response,req,env,admin);
   }catch(error){
     const e=error instanceof HttpError?error:new HttpError(500,"internal_error","The request could not be completed.");
     // Never log authorization headers, request data or image contents.
     if(!(error instanceof HttpError))console.error("Screenshot service internal error");
     return decorate(json({error:{code:e.code,message:e.message}},e.status),req,env,admin);
   }
 }
 return {handle,load,save,patchItem,orderItems,manageItems,sniff,apps};
}
const backend=createBackend();
export const testing=backend;
export default {fetch:backend.handle};
