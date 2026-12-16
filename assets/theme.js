(function(){
 const root=document.documentElement,KEY='disha_theme_preference',media=matchMedia('(prefers-color-scheme: dark)');
 function apply(){
  const saved=localStorage.getItem(KEY);
  const mode=(saved==='light'||saved==='dark')?saved:(media.matches?'dark':'light');
  root.dataset.dsTheme=mode;
  const b=document.querySelector('.ds-theme-toggle');if(b)paint(b);
 }
 function current(){return root.dataset.dsTheme|| (media.matches?'dark':'light')}
 function paint(btn){const dark=current()==='dark';btn.innerHTML=(dark?'☀':'☾')+' <span>'+(dark?'Dark':'Light')+'</span>';btn.setAttribute('aria-label','Switch to '+(dark?'light':'dark')+' mode');btn.title='Change colour theme';}
 function mount(){
  const nav=document.querySelector('header nav');if(!nav||document.querySelector('.ds-theme-toggle'))return;
  const b=document.createElement('button');b.type='button';b.className='ds-theme-toggle';
  b.addEventListener('click',()=>{const next=current()==='dark'?'light':'dark';localStorage.setItem(KEY,next);root.dataset.dsTheme=next;paint(b)});
  nav.append(b);paint(b);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{apply();mount()});else{apply();mount()}
 media.addEventListener?.('change',()=>{if(!['light','dark'].includes(localStorage.getItem(KEY)))apply()});
})();