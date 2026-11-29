const THREAD_KEY = 'cloudops_sentinel_thread_id';
function newThreadId(){
  if(typeof crypto.randomUUID==='function') return 'incident-' + crypto.randomUUID();
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&0x0f)|0x40;
  bytes[8]=(bytes[8]&0x3f)|0x80;
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  return 'incident-' + `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
let threadId = localStorage.getItem(THREAD_KEY) || newThreadId();
localStorage.setItem(THREAD_KEY, threadId);

const nav = document.querySelector('.nav');
const tabs = [...nav.querySelectorAll('[role="tab"]')];
const auditStatus = document.getElementById('auditStatus');
const auditResults = document.getElementById('auditResults');
const q = document.getElementById('question');
const send = document.getElementById('sendBtn');
const messages = document.getElementById('messages');
const upload = document.getElementById('uploadBtn');
const fileInput = document.getElementById('fileInput');
const uploadStatus = document.getElementById('uploadStatus');
const fileLabel = document.getElementById('fileLabel');
const starters = document.getElementById('starterPrompts');
const sessionId = document.getElementById('sessionId');
const newSessionBtn = document.getElementById('newSessionBtn');
function renderSession(){ if(sessionId) sessionId.textContent='MEMORY / '+threadId.slice(-8).toUpperCase(); }
renderSession();

async function loadAudits(){
  auditStatus.textContent='Loading recent incidents…';
  auditResults.innerHTML='';
  try{
    const r=await fetch('/api/audits?limit=100');
    const audits=await r.json();
    if(!r.ok) throw new Error(audits.detail||'Request failed');
    if(!Array.isArray(audits)) throw new Error('Unexpected audit response');
    if(!audits.length){
      auditStatus.textContent='No incidents have been recorded yet.';
      return;
    }
    auditStatus.textContent=`Showing ${audits.length} most recent incident${audits.length===1?'':'s'}.`;
    auditResults.innerHTML=`<div class="audit-table-wrap"><table class="audit-table"><thead><tr><th>Time</th><th>Question and response</th><th>Route</th><th>Web search</th></tr></thead><tbody>${audits.map(audit=>{
      const timestamp=Date.parse(audit.created_at);
      const time=Number.isNaN(timestamp)?audit.created_at:new Date(timestamp).toLocaleString();
      return `<tr><td>${esc(time)}</td><td><strong>${esc(audit.question)}</strong><details><summary>View response</summary><p>${esc(audit.answer)}</p></details></td><td>${esc(audit.route||'—')}</td><td>${audit.used_web?'Yes':'No'}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  }catch(e){
    auditStatus.textContent='Unable to load audit trail: '+e.message;
  }
}

function activateTab(tab, focus=false){
  tabs.forEach(item=>{
    const selected=item===tab;
    item.classList.toggle('active',selected);
    item.setAttribute('aria-selected',String(selected));
    item.tabIndex=selected?0:-1;
    document.getElementById(item.getAttribute('aria-controls')).hidden=!selected;
  });
  if(focus) tab.focus();
  if(tab.dataset.view==='audits') loadAudits();
}

nav.addEventListener('click',e=>{
  const tab=e.target.closest('[role="tab"]');
  if(tab&&nav.contains(tab)) activateTab(tab);
});
nav.addEventListener('keydown',e=>{
  const current=tabs.indexOf(document.activeElement);
  if(current<0||!['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return;
  e.preventDefault();
  const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(current+(e.key==='ArrowDown'?1:-1)+tabs.length)%tabs.length;
  activateTab(tabs[next],true);
});

function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));}
function addMessage(role, html, meta=''){
  const el=document.createElement('div'); el.className=`message ${role}`;
  const avatar=role==='assistant'?'<div class="avatar">S</div>':'';
  const label=role==='assistant'?'CLOUDOPS SENTINEL':'ON-CALL ENGINEER';
  el.innerHTML=`${avatar}<div class="message-body"><div class="message-label">${label}</div><div class="bubble">${html}</div>${meta}</div>`;
  messages.appendChild(el); messages.scrollTop=messages.scrollHeight; return el;
}
function loadingMarkup(){return '<span class="thinking">Running Self-RAG <i></i><i></i><i></i></span>';}
function pretty(v=''){return String(v).replaceAll('_',' ').replace(/\b\w/g,m=>m.toUpperCase());}

async function ask(){
  const question=q.value.trim(); if(!question) return;
  starters.style.display='none';
  addMessage('user',esc(question)); q.value=''; send.disabled=true;
  const loading=addMessage('assistant',loadingMarkup());
  try{
    const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question, thread_id: threadId})});
    const data=await r.json(); if(!r.ok) throw new Error(data.detail||'Request failed');
    loading.remove();
    let meta=`<div class="meta-card"><div class="verification"><span class="tag">ROUTE · ${esc(data.route)}</span>`;
    if(data.support_status) meta+=`<span class="tag ok">IsSUP · ${esc(pretty(data.support_status))}</span>`;
    if(data.usefulness) meta+=`<span class="tag ok">IsUSE · ${esc(pretty(data.usefulness))}</span>`;
    if(data.used_web_search) meta+=`<span class="tag web">INTERNET SEARCH USED</span>`;
    meta+=`<span class="tag memory">SQLITE MEMORY · ${data.memory_turns||0} TURN${(data.memory_turns||0)===1?'':'S'}</span>`;
    meta+='</div>';
    if(data.sources?.length){
      meta+='<div class="sources">'+data.sources.map(s=>`<div class="source"><span class="source-icon">${s.type==='web'?'⌁':'▱'}</span><span>${esc(s.title||s.source||'Evidence')}${s.page?' · p.'+s.page:''}${s.url?` · <a target="_blank" rel="noopener" href="${esc(s.url)}">open source ↗</a>`:''}</span></div>`).join('')+'</div>';
    }
    if(data.trace?.length) meta+=`<div class="trace"><details><summary>Inspect Self-RAG workflow trace</summary><ol>${data.trace.map(t=>`<li>${esc(t)}</li>`).join('')}</ol></details></div>`;
    meta+='</div>';
    addMessage('assistant',esc(data.answer),meta);
  }catch(e){loading.remove();addMessage('assistant','Request failed: '+esc(e.message));}
  finally{send.disabled=false;q.focus();}
}

send.addEventListener('click',ask);
q.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();ask();}});
starters.addEventListener('click',e=>{const b=e.target.closest('button[data-q]');if(!b)return;q.value=b.dataset.q;ask();});
fileInput.addEventListener('change',()=>{fileLabel.textContent=fileInput.files[0]?.name||'Choose runbook';uploadStatus.textContent='';});

upload.addEventListener('click',async()=>{
  const file=fileInput.files[0]; if(!file){uploadStatus.textContent='Choose a runbook first.';return;}
  upload.disabled=true; uploadStatus.textContent='Indexing private operational knowledge…';
  try{
    const fd=new FormData();fd.append('file',file);
    const r=await fetch('/api/upload',{method:'POST',body:fd});const d=await r.json();
    if(!r.ok)throw new Error(d.detail||'Upload failed');
    uploadStatus.textContent=`✓ ${d.chunks_indexed} chunks indexed in ${d.namespace}`;
  }catch(e){uploadStatus.textContent='Error: '+e.message;}
  finally{upload.disabled=false;}
});


newSessionBtn?.addEventListener('click',()=>{
  threadId = newThreadId();
  localStorage.setItem(THREAD_KEY, threadId);
  renderSession();
  messages.innerHTML = `<div class="message assistant"><div class="avatar">S</div><div class="message-body"><div class="message-label">CLOUDOPS SENTINEL</div><div class="bubble intro">New incident memory session started. Describe the production issue and I’ll build context across your follow-up questions.</div></div></div>`;
  starters.style.display='flex';
  q.value=''; q.focus();
});
