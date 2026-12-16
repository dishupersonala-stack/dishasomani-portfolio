(function(){
 const root=document.documentElement,KEY='disha_theme_preference';
 const saved=localStorage.getItem(KEY);
 if(saved==='light'||saved==='dark')root.dataset.dsTheme=saved;else root.removeAttribute('data-ds-theme');
 const section=(location.pathname.split('/').pop()||'index.html').replace('.html','');
 document.body.dataset.dsSection=section==='index'?'portfolio':section;
 function current(){return root.dataset.dsTheme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}
 function paint(btn){const dark=current()==='dark';btn.innerHTML=(dark?'☀':'☾')+' <span>'+(dark?'Dark':'Light')+'</span>';btn.setAttribute('aria-label','Switch to '+(dark?'light':'dark')+' mode');btn.title='Change colour theme';}
 function mount(){const nav=document.querySelector('header nav');if(!nav||document.querySelector('.ds-theme-toggle'))return;const b=document.createElement('button');b.type='button';b.className='ds-theme-toggle';b.addEventListener('click',()=>{const next=current()==='dark'?'light':'dark';root.dataset.dsTheme=next;localStorage.setItem(KEY,next);paint(b)});nav.append(b);paint(b)}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
 matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',()=>{if(!localStorage.getItem(KEY)){const b=document.querySelector('.ds-theme-toggle');if(b)paint(b)}});
})();