const frame=document.getElementById('frame'),clip=document.getElementById('clip'),slider=document.getElementById('slider')
function set(v){clip.style.width=v+'%';clip.querySelector('img').style.width=(frame.clientWidth)+'px'}
slider.addEventListener('input',e=>set(e.target.value));addEventListener('resize',()=>set(slider.value));set(50)
const esc=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))
const sw=s=>esc(s).replace(/#[0-9a-fA-F]{6}/g,m=>'<span class="sw" style="background:'+m+'"></span>'+m)
const list=document.getElementById('calls')
for(const step of window.SESSION||[]){
  const li=document.createElement('li')
  const args=Object.keys(step.args||{}).length?' '+JSON.stringify(step.args).replace(/"garment":"([0-9a-f]{8})[^"]*"/,'"garment":"$1…"'):''
  li.innerHTML='<span class="t">'+esc(step.tool)+'</span>'+sw(args)+' <span class="'+(step.isError?'err':'ok')+'">'+(step.isError?'refused':'ok')+'</span><span class="r">'+sw(step.result)+'</span>'
  list.appendChild(li)
}
