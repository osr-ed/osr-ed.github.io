/* A single cover image opens an accessible, in-page screenshot viewer. */
(async function(){
  const section=document.querySelector('.screenshots[data-app]');
  if(!section)return;
  const base="https://osr-ed-screenshots.tjin-d5a.workers.dev",app=section.dataset.app;
  if(!/^[a-z0-9-]+$/.test(app))return;
  const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const button=(text,cls,label)=>{const n=make('button',cls,text);n.type='button';if(label)n.setAttribute('aria-label',label);return n;};
  const iconButton=(cls,label,shape)=>{const b=button('',cls,label),ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');path.setAttribute('d',shape);svg.append(path);b.append(svg);return b;};
  const setImage=(img,entry)=>{img.alt=entry.alt||entry.title||'Application screenshot';img.referrerPolicy='no-referrer';img.decoding='async';img.src=entry.image;};
  try{
    const response=await fetch(base+'/api/galleries/'+encodeURIComponent(app),{cache:'no-store',redirect:'error'});
    if(!response.ok)return;
    const data=await response.json();
    if(data.app!==app||!Array.isArray(data.items))return;
    const entries=data.items.filter(entry=>entry&&typeof entry.id==='string'&&/^[a-f0-9-]{36}$/.test(entry.id)&&entry.image===base+'/api/images/'+app+'/'+entry.id&&typeof entry.title==='string'&&typeof entry.caption==='string'&&typeof entry.alt==='string');
    const grid=section.querySelector('[data-screenshot-grid]');
    if(!grid||!entries.length)return;
    let index=0,activeImage=null,start=null;
    const cover=button('','screenshot-cover','Open screenshot gallery, '+entries.length+' image'+(entries.length===1?'':'s'));
    cover.setAttribute('aria-haspopup','dialog');
    const coverFrame=make('span','screenshot-cover-frame'),coverImg=make('img');
    coverImg.loading='lazy';
    coverImg.addEventListener('error',()=>{coverImg.hidden=true;coverFrame.append(make('span','screenshot-unavailable','Preview unavailable'));},{once:true});
    setImage(coverImg,entries[0]);coverFrame.append(coverImg);
    const overlay=make('span','screenshot-cover-count',entries.length+' screenshot'+(entries.length===1?'':'s'));coverFrame.append(overlay);
    const coverText=make('span','screenshot-cover-label','View screenshots');cover.append(coverFrame,coverText);
    const dialog=make('dialog','screenshot-viewer');dialog.setAttribute('aria-labelledby','screenshot-viewer-heading');
    const panel=make('div','screenshot-viewer-panel'),header=make('div','screenshot-viewer-header'),heading=make('h2',null,'Screenshots');heading.id='screenshot-viewer-heading';
    const counter=make('span','screenshot-viewer-counter');counter.setAttribute('aria-live','polite');counter.setAttribute('aria-atomic','true');
    const close=iconButton('screenshot-viewer-close','Close screenshot viewer','M6 6l12 12M18 6L6 18');header.append(heading,counter,close);
    const content=make('div','screenshot-viewer-content'),stage=make('div','screenshot-viewer-stage'),frame=make('div','screenshot-viewer-frame');
    frame.setAttribute('aria-busy','false');
    const prev=iconButton('screenshot-viewer-arrow','Previous screenshot','M15 5l-7 7 7 7'),next=iconButton('screenshot-viewer-arrow','Next screenshot','M9 5l7 7-7 7');
    stage.append(prev,frame,next);
    const caption=make('div','screenshot-viewer-caption'),title=make('h3'),description=make('p');
    caption.setAttribute('aria-live','polite');caption.setAttribute('aria-atomic','true');caption.append(title,description);
    const footer=make('div','screenshot-viewer-footer'),dots=make('div','screenshot-viewer-dots'),full=make('a','screenshot-full-link','Open full-size image ↗');full.target='_blank';full.rel='noopener noreferrer';
    const dotButtons=entries.map((entry,i)=>{const dot=button(String(i+1),'screenshot-viewer-dot','View screenshot '+(i+1)+(entry.title?': '+entry.title:''));dot.addEventListener('click',()=>show(i));dots.append(dot);return dot;});
    if(entries.length===1){prev.hidden=true;next.hidden=true;dots.hidden=true;stage.classList.add('single-image');}
    footer.append(dots,full);content.append(stage,caption,footer);panel.append(header,content);dialog.append(panel);
    function show(i){
      index=(i+entries.length)%entries.length;
      const entry=entries[index];
      counter.textContent=(index+1)+' / '+entries.length;title.textContent=entry.title;description.textContent=entry.caption;title.hidden=!entry.title.trim();description.hidden=!entry.caption.trim();caption.hidden=title.hidden&&description.hidden;full.href=entry.image;
      dotButtons.forEach((dot,j)=>{if(j===index)dot.setAttribute('aria-current','true');else dot.removeAttribute('aria-current');});
      frame.replaceChildren();frame.setAttribute('aria-busy','true');
      const img=make('img'),message=make('span','screenshot-unavailable','Loading screenshot…');activeImage=img;frame.append(message,img);
      img.hidden=true;
      img.addEventListener('load',()=>{if(activeImage!==img)return;message.remove();img.hidden=false;frame.setAttribute('aria-busy','false');},{once:true});
      img.addEventListener('error',()=>{if(activeImage!==img)return;message.textContent='This screenshot is unavailable.';frame.setAttribute('aria-busy','false');},{once:true});
      setImage(img,entry);
      content.scrollTop=0;
    }
    function step(delta){if(entries.length>1)show(index+delta);}
    cover.addEventListener('click',()=>{show(0);dialog.showModal();document.body.classList.add('screenshot-viewer-open');close.focus();});
    close.addEventListener('click',()=>dialog.close());
    prev.addEventListener('click',()=>step(-1));next.addEventListener('click',()=>step(1));
    dialog.addEventListener('close',()=>{document.body.classList.remove('screenshot-viewer-open');activeImage=null;frame.replaceChildren();start=null;cover.focus();});
    dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
    dialog.addEventListener('keydown',e=>{if(e.altKey||e.ctrlKey||e.metaKey)return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowLeft'?-1:1);}});
    frame.addEventListener('touchstart',e=>{start=e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null;},{passive:true});
    frame.addEventListener('touchcancel',()=>{start=null;},{passive:true});
    frame.addEventListener('touchend',e=>{if(!start||!e.changedTouches.length)return;const dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y;start=null;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.5)step(dx<0?1:-1);},{passive:true});
    grid.replaceChildren(cover);section.append(dialog);section.hidden=false;
  }catch{/* A temporarily unavailable gallery does not affect the application page. */}
})();
