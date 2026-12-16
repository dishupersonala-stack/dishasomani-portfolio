(function(){
 const API='https://dark-mud-185b.dishupersonala.workers.dev';
 const TOKEN='disha_portfolio_admin_token';
 const links=[['Home','home.html'],['Portfolio','./'],['Writings','writings.html'],['The Feed','feed.html'],['Kind Words','kind-words.html'],['Journey','journey.html'],['Newsletter','newsletter.html'],['Download CV','docs/Disha-Somani-CV.pdf'],['About','about.html'],['Contact','mailto:dishasomani25@gmail.com']];
 function init(){
  let h=document.querySelector('header'),nav=h&&h.querySelector('nav');
  if(!nav){nav=document.querySelector('nav.page-links');if(nav){h=document.createElement('header');h.className='ds-site-header ds-index-header';const brand=document.createElement('a');brand.href='home.html';brand.className='ds-brand';brand.textContent='Disha Somani';h.append(brand);nav.parentNode.insertBefore(h,nav);h.append(nav)}}
  if(!h)return;h.classList.add('ds-site-header');
  if(!nav){nav=document.createElement('nav');nav.setAttribute('aria-label','Main navigation');links.forEach(([label,url])=>{const a=document.createElement('a');a.href=url;a.textContent=label;if(url.endsWith('.pdf'))a.setAttribute('download','');nav.append(a)});h.append(nav)}
  const path=location.pathname.split('/').pop()||'index.html';
  nav.querySelectorAll('a').forEach(a=>{const href=a.getAttribute('href');if(href===path||(path==='index.html'&&href==='./'))a.setAttribute('aria-current','page')});
  if(!nav.querySelector('.ds-account-block')){
   const account=document.createElement('section');account.className='ds-account-block';account.setAttribute('aria-label','Account');
   const heading=document.createElement('div');heading.className='ds-account-heading';heading.textContent='ACCOUNT';account.append(heading);
   const action=document.createElement('a');action.className='ds-account-action';action.href='admin/login.html';action.textContent='Sign in';account.append(action);nav.append(account);
   const token=localStorage.getItem(TOKEN)||'';
   if(token){fetch(API+'/api/me',{headers:{Authorization:'Bearer '+token},credentials:'include',cache:'no-store'}).then(r=>r.json().then(d=>({ok:r.ok,data:d}))).then(result=>{
     if(!result.ok||!result.data.user){localStorage.removeItem(TOKEN);return}
     action.href='index.html?owner=1';action.textContent='Owner workspace';
     const signout=document.createElement('button');signout.type='button';signout.className='ds-account-action ds-account-signout';signout.textContent='Sign out';
     signout.addEventListener('click',()=>{const t=localStorage.getItem(TOKEN)||'';localStorage.removeItem(TOKEN);fetch(API+'/api/logout',{method:'POST',headers:t?{Authorization:'Bearer '+t}:{},credentials:'include'}).finally(()=>location.reload())});
     account.append(signout);
   }).catch(()=>{});}
  }
  if(h.querySelector('.ds-menu-button'))return;
  const b=document.createElement('button');b.className='ds-menu-button';b.type='button';b.setAttribute('aria-label','Open navigation');b.setAttribute('aria-expanded','false');b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
  const overlay=document.createElement('div');overlay.className='ds-menu-overlay';h.insertBefore(b,nav);document.body.append(overlay);
  function close(){nav.classList.remove('ds-open');overlay.classList.remove('ds-visible');b.setAttribute('aria-expanded','false');b.setAttribute('aria-label','Open navigation');document.body.style.overflow=''}
  b.addEventListener('click',()=>{const open=!nav.classList.contains('ds-open');if(open){nav.classList.add('ds-open');overlay.classList.add('ds-visible');b.setAttribute('aria-expanded','true');b.setAttribute('aria-label','Close navigation');document.body.style.overflow='hidden'}else close()});
  overlay.addEventListener('click',close);nav.addEventListener('click',e=>{if(e.target.closest('a'))close()});document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();