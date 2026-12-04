
/* Public galleries: the Worker is the sole source of published screenshots. */
(async function(){
  const section=document.querySelector('.screenshots[data-app]');
  if(!section)return;
  const base="https://osr-ed-screenshots.tjin-d5a.workers.dev",app=section.dataset.app;
  if(!/^[a-z0-9-]+$/.test(app))return;
  try{
    const response=await fetch(base+'/api/galleries/'+encodeURIComponent(app),{cache:'no-store',redirect:'error'});
    if(!response.ok)return;
    const data=await response.json();
    if(data.app!==app||!Array.isArray(data.items))return;
    const grid=section.querySelector('[data-screenshot-grid]');
    for(const entry of data.items){
      if(!entry||typeof entry.image!=='string'||typeof entry.title!=='string'||typeof entry.caption!=='string'||typeof entry.alt!=='string')continue;
      if(typeof entry.id!=='string'||!/^[a-f0-9-]{36}$/.test(entry.id)||entry.image!==base+'/api/images/'+app+'/'+entry.id)continue;
      const figure=document.createElement('figure'),link=document.createElement('a'),img=document.createElement('img'),cap=document.createElement('figcaption'),title=document.createElement('strong');
      link.href=entry.image;link.target='_blank';link.rel='noopener noreferrer';link.setAttribute('aria-label','View full-size screenshot: '+entry.title);
      img.src=entry.image;img.alt=entry.alt;img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';
      img.addEventListener('error',()=>{figure.remove();if(!grid.children.length)section.hidden=true;},{once:true});
      link.append(img);figure.append(link);title.textContent=entry.title;cap.append(title,document.createTextNode(entry.caption));figure.append(cap);grid.append(figure);
    }
    section.hidden=!grid.children.length;
  }catch{/* A temporarily unavailable gallery does not affect the application page. */}
})();
