(function(){
 'use strict';
 const root=document.documentElement,KEY='disha_theme_preference',media=matchMedia('(prefers-color-scheme: dark)');
 const order=['system','light','dark'];
 function preference(){const v=localStorage.getItem(KEY);return order.includes(v)?v:'system'}
 function effective(){const p=preference();return p==='system'?(media.matches?'dark':'light'):p}
 function paint(btn){const p=preference(),dark=effective()==='dark';const icon=p==='system'?'◐':p==='dark'?'☾':'☀';const label=p==='system'?'System':p==='dark'?'Dark':'Light';btn.innerHTML='<span aria-hidden="true">'+icon+'</span><span>'+label+'</span>';btn.setAttribute('aria-label','Colour theme: '+label+'. Tap to change.');btn.title='Theme: '+label+' · Tap to cycle';}
 function apply(){const p=preference();root.dataset.dsTheme=effective();root.dataset.dsThemePreference=p;document.querySelectorAll('.ds-theme-toggle').forEach(paint);}
 function mount(){const nav=document.querySelector('.ds-site-header nav,header nav,nav.page-links');if(!nav||document.querySelector('.ds-theme-toggle'))return;const header=nav.closest('header')||document.querySelector('header');if(!header)return;const b=document.createElement('button');b.type='button';b.className='ds-theme-toggle';b.addEventListener('click',()=>{const next=order[(order.indexOf(preference())+1)%order.length];localStorage.setItem(KEY,next);apply();});header.append(b);paint(b);}
 function init(){apply();mount();}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
 media.addEventListener?.('change',()=>{if(preference()==='system')apply();});
})();
