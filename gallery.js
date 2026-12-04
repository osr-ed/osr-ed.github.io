/* Render only approved screenshots listed in gallery.json. No credentials or backend needed. */
(async function () {
  const section=document.querySelector('.screenshots[data-app]');
  if (!section) return;
  try {
    const response=await fetch('/gallery.json');
    if (!response.ok) return;
    const data=await response.json();
    const entries=data[section.dataset.app];
    if (!Array.isArray(entries)) return;
    const grid=section.querySelector('[data-screenshot-grid]');
    for (const entry of entries) {
      if (!entry || typeof entry.image !== 'string' || !/^\/images\/screenshots\/[a-zA-Z0-9/_-]+\.(png|jpe?g|webp)$/i.test(entry.image) || typeof entry.title !== 'string' || typeof entry.caption !== 'string') continue;
      const figure=document.createElement('figure');
      const link=document.createElement('a'); link.href=entry.image; link.target='_blank'; link.rel='noopener noreferrer'; link.setAttribute('aria-label','View full-size screenshot: '+entry.title);
      const img=document.createElement('img'); img.src=entry.image; img.alt=typeof entry.alt==='string' && entry.alt ? entry.alt : entry.title; img.loading='lazy'; img.decoding='async';
      img.addEventListener('error',()=>{figure.remove();if(!grid.children.length)section.hidden=true;},{once:true});
      link.append(img); figure.append(link);
      const cap=document.createElement('figcaption'); const title=document.createElement('strong'); title.textContent=entry.title; cap.append(title,document.createTextNode(entry.caption));
      figure.append(cap); grid.append(figure);
    }
    section.hidden=!grid.children.length;
  } catch (error) { /* A missing gallery must not prevent the app page from loading. */ }
})();
