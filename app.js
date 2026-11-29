const KEY='content-tracker-v1',PLAN='content-plan-v1',FLAGS=[['filmed','Filmed'],['edited','Edited'],['yt','YouTube'],['tt','TikTok']];
const $=id=>document.getElementById(id),pad=(n,l=3)=>String(n).padStart(l,'0');
function load(k){try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}}
let data=load(KEY)||{},plan=load(PLAN)||[],tab='today',month=1,open=0,back='today',q='',type='';
function store(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){say('Could not save. Export a backup.');return false}}
const say=t=>$('msg').textContent=t;
function el(tag,props,...kids){const n=Object.assign(document.createElement(tag),props);n.append(...kids.filter(Boolean));return n}
const day=i=>plan[i-1]||{},get=i=>data[i]||{},isDone=i=>get(i).status==='Done';
const num=(v)=>+String(v||'').replace(/\D/g,'');
const titleOf=i=>get(i).title||[day(i)['Suggested Title'],day(i)['Additional Title']].filter(Boolean).join(' + ')||day(i)['Content Format']||'Day '+pad(i);
const nextDay=()=>{for(let i=1;i<=365;i++)if(!isDone(i))return i;return 365};
function set(i,k,v){(data[i]??={})[k]=v;store(KEY,data);touch(i,k)}
function parseCSV(s){const rows=[];let row=[],f='',inq=false;s=s.replace(/^﻿/,'');
 for(let i=0;i<s.length;i++){const c=s[i];
  if(inq){if(c!=='"')f+=c;else if(s[i+1]==='"'){f+='"';i++}else inq=false}
  else if(c==='"')inq=true;else if(c===','){row.push(f);f=''}
  else if(c==='\n'){row.push(f);rows.push(row);row=[];f=''}else if(c!=='\r')f+=c}
 if(f||row.length){row.push(f);rows.push(row)}
 const head=rows.shift()||[];return rows.filter(r=>r.some(Boolean)).map(r=>Object.fromEntries(head.map((h,i)=>[h.trim(),r[i]||''])))}
function toPlan(rows){const p=[];for(const r of rows){const n=num(r.Day);if(n<1||n>365||!r.Month)throw 0;p[n-1]=r}
 if(p.filter(Boolean).length!==365)throw 0;return p}
function receive(text){try{
 if(text.trim().startsWith('{')){const j=JSON.parse(text),e=j.entries||j;
  if(!Object.entries(e).every(([k,v])=>+k>=1&&+k<=365&&v&&typeof v==='object'))throw 0;
  const p=j.plan&&j.plan.length?toPlan(j.plan):null;
  if(!confirm('Replace your entries with this backup?'))return;
  applyBackup(e,p);say('Backup restored.')}
 else{const p=toPlan(parseCSV(text));plan=p;
  p.forEach((r,i)=>{const s=r['Completion Status'];if(s&&s!=='Not Started'&&!get(i+1).status){(data[i+1]??={}).status=s;store(KEY,data)}});planChanged();
  if(store(PLAN,plan))say('Content plan imported: 365 days.')}
 render()}catch(e){say('That file is not a valid 365-day plan or backup.')}}
function pick(){$('file').value='';$('file').click()}
$('file').onchange=async e=>{const f=e.target.files[0];if(f)receive(await f.text())};
function backup(){const text=JSON.stringify({entries:data,plan});
 if(window.Android)return Android.saveBackup(text);
 const a=el('a',{href:URL.createObjectURL(new Blob([text],{type:'application/json'})),download:'content-tracker-backup.json'});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
function go(t){tab=t;open=0;say('');render();scrollTo(0,0)}
function show(i){back=tab;open=i;say('');render();scrollTo(0,0)}
window.appBack=()=>{if(open){go(back);return true}if(tab!=='today'){go('today');return true}return false};
const tag=(t,c)=>t&&t!=='—'?el('span',{className:'tag',textContent:t,style:c?'background:var(--'+c+')':''}):null;
function card(i){const d=day(i),a=d['Activity Type'];return el('button',{className:'card',onclick:()=>show(i)},
 el('h3',{textContent:'Day '+pad(i)+(isDone(i)?' ✓ Done':'')}),el('p',{textContent:titleOf(i)}),tag(a,a),tag(d['Content Pillar']))}
function detail(i){const d=day(i),e=get(i),out=[];
 out.push(el('div',{className:'bar'},el('button',{className:'small',textContent:'‹',ariaLabel:'Previous day',disabled:i===1,onclick:()=>{open=i-1;render()}}),
  el('button',{textContent:'Back',onclick:()=>go(back)}),el('button',{className:'small',textContent:'›',ariaLabel:'Next day',disabled:i===365,onclick:()=>{open=i+1;render()}})));
 out.push(el('h3',{textContent:['Day '+pad(i),d.Week,d.Month,d['Content ID']].filter(Boolean).join(' · ')}),el('h2',{textContent:titleOf(i)}),tag(d['Activity Type'],d['Activity Type']),tag(d['Content Pillar']));
 const status=el('select',{className:'wide',ariaLabel:'Status',onchange:ev=>{set(i,'status',ev.target.value);render()}},...['Not Started','In Progress','Done'].map(s=>el('option',{textContent:s})));
 status.value=e.status||'Not Started';out.push(status);
 out.push(el('div',{className:'card checks'},...FLAGS.map(([k,n])=>el('label',{},el('input',{type:'checkbox',checked:!!e[k],onchange:ev=>set(i,k,ev.target.checked)}),' '+n))));
 for(const k of ['Suggested Title','Additional Title','Opening Hook','Additional Opening Hook','Video Idea or Task','What to Record','Content Format','Additional Content Pillar','Platform','Suggested Duration','Video Purpose','Comparison Reference','Notes'])
  if(d[k])out.push(el('div',{className:'card'},el('h3',{textContent:k}),el('p',{textContent:d[k]})));
 const input=(k,p,t='number')=>el(t==='area'?'textarea':'input',{value:e[k]||'',placeholder:p,ariaLabel:p,...(t==='area'?{}:{type:t}),oninput:ev=>set(i,k,ev.target.value)});
 const t=input('title','Final title (optional)','text');t.className='wide';
 out.push(el('h2',{textContent:'My results'}),t,el('div',{className:'fields'},input('ytViews','YouTube views'),input('ttViews','TikTok views'),input('swiped','Swiped away %'),input('retention','Retention %'),input('notes','Keep / Change / Stop','area')));
 const first=out.findIndex(n=>n&&n.className==='card'),mine=out.findIndex(n=>n&&n.tagName==='H2'&&n.textContent==='My results'),box=(c,list)=>el('div',{className:c},...list.filter(Boolean));
 return[box('head',out.slice(0,first)),box('plan',[box('columns',out.slice(first,mine))]),box('results',out.slice(mine))]}
const views={
 today(){const n=nextDay(),count=Object.keys(data).filter(isDone).length;return[el('h3',{textContent:count+' of 365 days done'}),el('progress',{max:365,value:count}),el('h2',{textContent:'Up next'}),card(n),el('h2',{textContent:'Coming up'}),...[1,2,3,4,5,6].map(k=>n+k<=365&&card(n+k))]},
 calendar(){const days=[...Array(365).keys()].map(i=>i+1).filter(i=>num(day(i).Month)===month),n=nextDay();
  const sel=el('select',{ariaLabel:'Month',onchange:e=>{month=+e.target.value;render()}},...Array.from({length:12},(_,i)=>el('option',{value:i+1,textContent:'Month '+pad(i+1,2)})));sel.value=month;
  const move=(t,s)=>el('button',{className:'small',textContent:t,ariaLabel:s<0?'Previous month':'Next month',disabled:month+s<1||month+s>12,onclick:()=>{month+=s;render()}});
  return[el('div',{className:'bar'},move('‹',-1),sel,move('›',1)),el('div',{className:'grid'},...days.map(i=>{const a=day(i)['Activity Type'];
   return el('button',{className:'card cell'+(isDone(i)?' done':'')+(i===n?' next':''),style:'border-top-color:var(--'+a+');margin:0',title:titleOf(i),onclick:()=>show(i)},el('b',{textContent:i}),el('span',{textContent:a}))}))]},
 videos(){const list=el('div');
  const fill=()=>{const out=[];for(let i=1;i<=365;i++){const d=day(i);if(type?d['Activity Type']!==type:false)continue;
    if(q&&!(pad(i)+' '+titleOf(i)+' '+Object.values(d).join(' ')+' '+(get(i).notes||'')).toLowerCase().includes(q.toLowerCase()))continue;out.push(card(i))}
   list.replaceChildren(...(out.length?out:[el('p',{textContent:'No days match.'})]))};
  const s=el('select',{ariaLabel:'Activity type',onchange:e=>{type=e.target.value;fill()}},...['','Publish','Record','Edit','Review','Rest'].map(v=>el('option',{value:v,textContent:v||'All types'})));s.value=type;fill();
  return[el('div',{className:'bar'},el('input',{type:'search',value:q,placeholder:'Search titles and plan',oninput:e=>{q=e.target.value;fill()}}),s),list]},
 account:()=>accountView(),
 progress(){const all=Object.values(data),row=(n,c,max)=>el('div',{className:'card'},el('p',{textContent:n+': '+c+' / '+max}),el('progress',{max,value:c}));
  return[row('Days done',all.filter(d=>d.status==='Done').length,365),...FLAGS.map(([k,n])=>row(n,all.filter(d=>d[k]).length,365)),
   ...Array.from({length:12},(_,m)=>{const ids=plan.map((d,i)=>num(d.Month)===m+1?i+1:0).filter(Boolean);return row('Month '+pad(m+1,2),ids.filter(isDone).length,ids.length)}),
   el('button',{className:'wide primary',textContent:'Export backup',onclick:backup}),el('button',{className:'wide',textContent:'Import plan or backup',onclick:pick})]}};
function render(){
 $('view').dataset.view='';
 $('nav').replaceChildren(...[['today','Today'],['calendar','Calendar'],['videos','Videos'],['progress','Progress'],['account','Account']].map(([k,n])=>el('button',{textContent:n,ariaCurrent:String(tab===k),onclick:()=>go(k)})));
 if(!plan.length&&tab!=='account'&&auth){$('view').replaceChildren(el('p',{textContent:syncState||'Loading your data…'}),el('button',{className:'wide primary',textContent:'Try again',onclick:()=>sync().then(render)}),el('button',{className:'wide',textContent:'Import content plan',onclick:pick}));return}
 if(!plan.length&&tab!=='account'){$('view').replaceChildren(el('div',{className:'card'},el('p',{textContent:'Sign in to load your content plan and progress. First time? Import your content plan CSV; once synced, it loads on every device you sign in to.'})),el('button',{className:'wide primary',textContent:'Sign in',onclick:()=>go('account')}),el('button',{className:'wide',textContent:'Import content plan',onclick:pick}));return}
 $('view').dataset.view=open?'day':tab;
 $('view').replaceChildren(...(open?detail(open):views[tab]()).filter(Boolean))}
month=num(day(nextDay()).Month)||1;
if('serviceWorker' in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('sw.js');
