(function(){
 const API='https://dark-mud-185b.dishupersonala.workers.dev';
 const TOKEN='disha_portfolio_admin_token';
 const links=[['Home','home.html'],['Portfolio','./'],['About','about.html'],['Writings','writings.html'],['The Feed','feed.html'],['Kind Words','kind-words.html'],['Journey','journey.html'],['Newsletter','newsletter.html'],['Download CV','docs/Disha-Somani-CV.pdf'],['Terms & policies','policies.html']];
 function init(){
  let nav=document.querySelector('nav.page-links')||document.querySelector('body>header nav')||document.querySelector('header nav');
  if(!nav)return;
  nav.classList.add('page-links');
  nav.querySelectorAll('a[href*="instagram.com"]').forEach(a=>a.remove());
  const header=nav.closest('header')||document.createElement('header');
  if(!nav.closest('header')){header.className='ds-site-header';nav.parentNode.insertBefore(header,nav);header.appendChild(nav);}
  header.classList.add('ds-site-header');
  links.forEach(([label,url])=>{if(![...nav.querySelectorAll('a')].some(a=>a.getAttribute('href')===url)){const a=document.createElement('a');a.href=url;a.textContent=label;if(url.endsWith('.pdf'))a.setAttribute('download','');if(url.startsWith('https://')){a.target='_blank';a.rel='noopener noreferrer';}if(label==='The Feed')a.classList.add('ds-feed-link');nav.append(a)}});
  links.forEach(([label,url])=>{const a=[...nav.querySelectorAll('a')].find(x=>x.getAttribute('href')===url);if(a){if(label==='The Feed')a.classList.add('ds-feed-link');nav.appendChild(a);}});
  const path=location.pathname.split('/').pop()||'index.html';
  nav.querySelectorAll('a').forEach(a=>{const href=a.getAttribute('href');if(href===path||(path==='index.html'&&href==='./'))a.setAttribute('aria-current','page')});
  let brand=header.querySelector('.ds-brand')||[...header.children].find(x=>x.tagName==='A'&&x!==nav);if(brand){brand.classList.add('ds-brand');}else{brand=document.createElement('a');brand.href='home.html';brand.className='ds-brand';brand.textContent='Disha Somani';header.insertBefore(brand,nav);}
  let account=nav.querySelector('.ds-account-block');
  if(!account){account=document.createElement('section');account.className='ds-account-block';account.innerHTML='<div class="ds-account-heading">ACCOUNT</div><a class="ds-account-action" href="account.html">Sign in</a>';nav.append(account);}
  const action=account.querySelector('.ds-account-action');
  const token=localStorage.getItem(TOKEN)||'';
  if(token){fetch(API+'/api/me',{headers:{Authorization:'Bearer '+token},credentials:'include',cache:'no-store'}).then(r=>r.json().then(d=>({ok:r.ok,data:d}))).then(x=>{if(!x.ok||!x.data.user){localStorage.removeItem(TOKEN);return;}action.href='admin/dashboard.html';action.textContent='Owner workspace';if(!account.querySelector('.ds-account-signout')){const out=document.createElement('button');out.type='button';out.className='ds-account-action ds-account-signout';out.textContent='Sign out';out.addEventListener('click',()=>{localStorage.removeItem(TOKEN);fetch(API+'/api/logout',{method:'POST',headers:{Authorization:'Bearer '+token},credentials:'include'}).finally(()=>location.reload());});account.append(out);}}).catch(()=>{});}
  let b=header.querySelector('.ds-menu-button');
  if(!b){b=document.createElement('button');b.className='ds-menu-button';b.type='button';b.setAttribute('aria-label','Open navigation');b.setAttribute('aria-expanded','false');b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';header.insertBefore(b,header.firstChild);}
  let overlay=document.querySelector('.ds-menu-overlay');if(!overlay){overlay=document.createElement('div');overlay.className='ds-menu-overlay';document.body.append(overlay);}
  function close(){nav.classList.remove('ds-open');overlay.classList.remove('ds-visible');b.setAttribute('aria-expanded','false');b.setAttribute('aria-label','Open navigation');document.body.style.overflow='';}
  b.addEventListener('click',()=>{const open=!nav.classList.contains('ds-open');if(open){nav.classList.add('ds-open');overlay.classList.add('ds-visible');b.setAttribute('aria-expanded','true');b.setAttribute('aria-label','Close navigation');document.body.style.overflow='hidden';}else close();});
  overlay.addEventListener('click',close);nav.addEventListener('click',e=>{if(e.target.closest('a'))close();});document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();