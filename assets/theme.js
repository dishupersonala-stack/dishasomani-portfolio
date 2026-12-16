(function(){
 const root=document.documentElement,KEY='disha_theme_preference';
 const saved=localStorage.getItem(KEY);
 if(saved==='light'||saved==='dark')root.dataset.dsTheme=saved;else root.removeAttribute('data-ds-theme');
 const file=(location.pathname.split('/').pop()||'index.html').replace('.html','');
 document.body.dataset.dsSection=file==='index'?'portfolio':file;
 function current(){return root.dataset.dsTheme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}
 function mount(){
  if(document.querySelector('.ds-theme-toggle'))return;
  const nav=document.querySelector('header nav');
  const b=document.createElement('button');b.type='button';b.className='ds-theme-toggle';
  b.addEventListener('click',()=>{const next=current()==='dark'?'light':'dark';root.dataset.dsTheme=next;localStorage.setItem(KEY,next);paint(b)});
  if(nav)nav.append(b);else{b.style.position='fixed';b.style.right='18px';b.style.bottom='18px';b.style.zIndex='1000';b.style.boxShadow='0 4px 18px #0002';document.body.append(b)}
  paint(b);
 }
 function paint(btn){const dark=current()==='dark';btn.innerHTML=(dark?'☀':'☾')+' <span>'+(dark?'Dark':'Light')+'</span>';btn.setAttribute('aria-label','Switch to '+(dark?'light':'dark')+' mode');btn.title='Change colour theme';}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
 matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',()=>{if(!localStorage.getItem(KEY)){const b=document.querySelector('.ds-theme-toggle');if(b)paint(b)}});
})();