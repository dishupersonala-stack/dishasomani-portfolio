(function(){
 const links=[['Home','home.html'],['Portfolio','./'],['Writings','writings.html'],['The Feed','feed.html'],['Kind Words','kind-words.html'],['Journey','journey.html'],['Newsletter','newsletter.html'],['Download CV','docs/Disha-Somani-CV.pdf'],['About','about.html'],['Contact','mailto:dishasomani25@gmail.com']];
 function init(){
  let h=document.querySelector('header');
  let nav=h&&h.querySelector('nav');
  if(!nav){
   nav=document.querySelector('nav.page-links');
   if(nav){
    h=document.createElement('header');h.className='ds-site-header ds-index-header';
    const brand=document.createElement('a');brand.href='home.html';brand.className='ds-brand';brand.textContent='Disha Somani';h.append(brand);
    nav.parentNode.insertBefore(h,nav);h.append(nav);
   }
  }
  if(!h)return;
  h.classList.add('ds-site-header');
  if(!nav){nav=document.createElement('nav');nav.setAttribute('aria-label','Main navigation');links.forEach(([label,url])=>{const a=document.createElement('a');a.href=url;a.textContent=label;if(url.endsWith('.pdf'))a.setAttribute('download','');nav.append(a)});h.append(nav)}
  const path=location.pathname.split('/').pop()||'index.html';
  nav.querySelectorAll('a').forEach(a=>{const href=a.getAttribute('href');if(href===path||(path==='index.html'&&href==='./'))a.setAttribute('aria-current','page')});
  if(h.querySelector('.ds-menu-button'))return;
  const b=document.createElement('button');b.className='ds-menu-button';b.type='button';b.setAttribute('aria-label','Open navigation');b.setAttribute('aria-expanded','false');b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
  const overlay=document.createElement('div');overlay.className='ds-menu-overlay';h.insertBefore(b,nav);document.body.append(overlay);
  function close(){nav.classList.remove('ds-open');overlay.classList.remove('ds-visible');b.setAttribute('aria-expanded','false');b.setAttribute('aria-label','Open navigation');document.body.style.overflow=''}
  b.addEventListener('click',()=>{const open=!nav.classList.contains('ds-open');if(open){nav.classList.add('ds-open');overlay.classList.add('ds-visible');b.setAttribute('aria-expanded','true');b.setAttribute('aria-label','Close navigation');document.body.style.overflow='hidden'}else close()});
  overlay.addEventListener('click',close);nav.addEventListener('click',e=>{if(e.target.closest('a'))close()});document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();