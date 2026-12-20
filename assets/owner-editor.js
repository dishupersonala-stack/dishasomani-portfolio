(function(){
'use strict';
const API='https://dark-mud-185b.dishupersonala.workers.dev',KEY='disha_portfolio_admin_token';
function launch(){
 const token=localStorage.getItem(KEY)||'';
 fetch(API+'/api/me',{credentials:'include',headers:token?{Authorization:'Bearer '+token}:{},cache:'no-store'})
 .then(r=>r.ok?r.json():null).then(d=>{
  if(!d||!d.user)return;
  const a=document.createElement('a');a.className='owner-launch';a.href='/admin/dashboard.html';a.textContent='Open workspace';a.setAttribute('aria-label','Open private portfolio workspace');document.body.append(a);
 }).catch(()=>{});
}
const style=document.createElement('style');style.textContent='.owner-launch{position:fixed;right:max(14px,env(safe-area-inset-right));bottom:calc(18px + env(safe-area-inset-bottom));z-index:9998;display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 17px;border-radius:999px;background:#24594f;color:#fff;border:1px solid #a8d8cc;box-shadow:0 5px 20px #0003;font:700 14px system-ui;text-decoration:none}.owner-launch:focus-visible{outline:3px solid #f4c96b;outline-offset:3px}@media(max-width:600px){.owner-launch{right:12px;bottom:calc(12px + env(safe-area-inset-bottom));min-height:44px}}';document.head.append(style);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',launch);else launch();
})();