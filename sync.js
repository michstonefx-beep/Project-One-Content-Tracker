// Email sign-in, offline-first sync and daily backups (Firebase REST APIs).
// The config only identifies the project; Firestore security rules protect the data.
const FB={apiKey:'AIzaSyASZLd4Pbickrq9Lawomn3POx-LpHBSlm8',projectId:'content-tracker-6434e'};
const DOCS='https://firestore.googleapis.com/v1/projects/'+FB.projectId+'/databases/(default)/documents/';
let auth=load('content-auth-v1'),meta=load('content-meta-v1')||{times:{},planTime:0,owner:null,last:0};
let syncState='',dirty=false,running=null,timer=0,pendingRender=false;
const saveMeta=()=>store('content-meta-v1',meta);

function touch(i,k){(meta.times[i]??={})[k]=Date.now();saveMeta();queueSync()}
function planChanged(){meta.planTime=Date.now();saveMeta();queueSync()}
function queueSync(){dirty=true;clearTimeout(timer);timer=setTimeout(sync,3000)}
// Make a backup the newest version of everything, so it wins on every device.
function applyBackup(entries,newPlan){
 const days=new Set([...Object.keys(data),...Object.keys(entries)]);
 for(const i of days){const keys=new Set([...Object.keys(data[i]||{}),...Object.keys(entries[i]||{})]);
  for(const k of keys){(data[i]??={})[k]=entries[i]?.[k]??'';(meta.times[i]??={})[k]=Date.now()}}
 store(KEY,data);if(newPlan&&newPlan.length){plan=newPlan;store(PLAN,plan);meta.planTime=Date.now()}saveMeta();queueSync()}

async function post(url,body,form){
 const r=await fetch(url+'?key='+FB.apiKey,{method:'POST',headers:{'Content-Type':form?'application/x-www-form-urlencoded':'application/json'},body:form?new URLSearchParams(body):JSON.stringify(body)});
 const j=await r.json();if(!r.ok)throw Object.assign(new Error(j.error?.message||'Request failed'),{status:r.status});return j}
const MESSAGES={EMAIL_EXISTS:'That email already has an account. Tap Sign in.',INVALID_LOGIN_CREDENTIALS:'Wrong email or password.',INVALID_EMAIL:'Enter a valid email address.',MISSING_PASSWORD:'Enter your password.',WEAK_PASSWORD:'Use a password of at least 6 characters.',TOO_MANY_ATTEMPTS_TRY_LATER:'Too many attempts. Try again later.',OPERATION_NOT_ALLOWED:'Email/Password sign-in is not enabled in Firebase.',ADMIN_ONLY_OPERATION:'New accounts are turned off in Firebase.'};
const explain=e=>MESSAGES[String(e.message).split(' ')[0]]||(e instanceof TypeError?'No connection. Try again when online.':e.message);

async function signIn(email,password,create){
 say('Signing in…');
 try{const j=await post('https://identitytoolkit.googleapis.com/v1/accounts:'+(create?'signUp':'signInWithPassword'),{email,password,returnSecureToken:true});
  if(meta.owner&&meta.owner!==j.localId){
   if(!confirm('This device holds another account\'s data. Remove it from this device and continue?'))return say('');
   data={};plan=[];meta={times:{},planTime:0,last:0};store(KEY,data);store(PLAN,plan)}
  meta.owner=j.localId;saveMeta();
  auth={uid:j.localId,email:j.email,token:j.idToken,refresh:j.refreshToken,expires:Date.now()+(j.expiresIn-60)*1000};
  store('content-auth-v1',auth);say('Signed in.');render();sync()}catch(e){say(explain(e))}}
async function resetPassword(email){
 try{await post('https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode',{requestType:'PASSWORD_RESET',email});say('If that account exists, a reset email has been sent.')}catch(e){say(explain(e))}}
// An expired session only ends the sign-in: unsynced work must stay on the device.
function endSession(){auth=null;localStorage.removeItem('content-auth-v1');syncState='';render()}
// Signing out uploads pending changes, then removes the plan and entries from this device.
let leaving=false;
async function signOut(){
 if(leaving)return;leaving=true;
 try{say('Syncing before sign out…');if(running)await running;
  const started=Date.now();await sync();if(!auth)return;
  const safe=meta.last>=started&&!dirty;
  if(!confirm(safe?'Sign out? Your plan and entries will be removed from this device. Sign in again to get them back.'
    :'Could NOT sync. Signing out now will permanently delete changes that exist only on this device. Sign out anyway?'))return say('');
  clearTimeout(timer);if(running)await running;clearTimeout(timer);
  data={};plan=[];meta={times:{},planTime:0,owner:null,last:0};dirty=false;pendingRender=false;
  for(const k of [KEY,PLAN,'content-meta-v1'])localStorage.removeItem(k);
  open=0;q='';type='';month=1;tab='account';endSession();say('Signed out. Data removed from this device.')
 }finally{leaving=false}}

async function token(){
 if(Date.now()<auth.expires)return auth.token;
 const a=auth,j=await post('https://securetoken.googleapis.com/v1/token',{grant_type:'refresh_token',refresh_token:a.refresh},true);
 if(auth!==a)throw new Error('Signed out');
 Object.assign(auth,{token:j.id_token,refresh:j.refresh_token,expires:Date.now()+(j.expires_in-60)*1000});store('content-auth-v1',auth);return auth.token}
async function api(path,method='GET',body){
 const r=await fetch(DOCS+'users/'+auth.uid+'/'+path,{method,headers:{Authorization:'Bearer '+await token(),'Content-Type':'application/json'},body:body&&JSON.stringify(body)});
 if(r.status===404&&method==='GET')return null;
 const j=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(j.error?.message||'Sync failed'),{status:r.status,code:j.error?.status});return j}
const wrap=o=>({fields:{json:{stringValue:JSON.stringify(o)}}});
const unwrap=d=>d?JSON.parse(d.fields.json.stringValue):null;
// Refuses to overwrite a version this device has not seen.
const put=(path,o,old)=>api(path+'?'+(old?'currentDocument.updateTime='+encodeURIComponent(old.updateTime):'currentDocument.exists=false'),'PATCH',wrap(o));
const conflict=e=>['FAILED_PRECONDITION','ALREADY_EXISTS','ABORTED'].includes(e.code);

// Per field, the most recent change wins.
function merge(remote){let changed=false;
 for(const [i,fields] of Object.entries(remote.entries||{}))for(const [k,v] of Object.entries(fields)){
  const theirs=remote.times?.[i]?.[k]||0,mine=meta.times[i]?.[k]||0;
  if(data[i]?.[k]===undefined||theirs>mine){if(data[i]?.[k]!==v)changed=true;(data[i]??={})[k]=v;(meta.times[i]??={})[k]=theirs}}
 store(KEY,data);saveMeta();return changed}

const stable=o=>JSON.stringify(o,(k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort()):v);
async function syncOnce(){
 const doc=await api('app/state'),remote=unwrap(doc)||{};
 let changed=merge(remote);
 const planDoc=(remote.planTime||0)!==meta.planTime||!plan.length?await api('app/plan'):null,cloud=unwrap(planDoc);
 if(cloud&&(cloud.time>meta.planTime||!plan.length)){plan=cloud.plan;meta.planTime=cloud.time;store(PLAN,plan);saveMeta();changed=true}
 else if(plan.length&&(remote.planTime||0)!==meta.planTime&&(!cloud||meta.planTime>cloud.time))await put('app/plan',{plan,time:meta.planTime},planDoc);
 const next={entries:data,times:meta.times,planTime:Math.max(meta.planTime,remote.planTime||0)};
 if(stable(next)!==stable({entries:remote.entries,times:remote.times,planTime:remote.planTime}))await put('app/state',next,doc);
 return changed}

const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const snapshot=()=>({entries:data,plan});
async function listBackups(){const j=await api('backups?pageSize=30&mask.fieldPaths=made');return(j?.documents||[]).map(d=>d.name.split('/').pop()).sort().reverse()}
async function dailyBackup(){
 const id=today();if(meta.backup===auth.uid+id||(!plan.length&&!Object.keys(data).length))return;
 try{await put('backups/'+id,snapshot(),null)}catch(e){if(!conflict(e))throw e}
 const old=(await listBackups()).filter(n=>/^\d{4}-\d\d-\d\d$/.test(n)).slice(7);
 for(const n of old)await api('backups/'+n,'DELETE');
 meta.backup=auth.uid+id;saveMeta()}
async function restore(id){
 if(!confirm('Restore the backup "'+id+'"? Your current entries will be replaced on all devices.'))return;
 try{say('Restoring…');const b=unwrap(await api('backups/'+id));if(!b)throw new Error('Backup not found.');
  await api('backups/before-restore','PATCH',wrap(snapshot()));applyBackup(b.entries,b.plan);say('Backup restored.');render()}catch(e){say(explain(e))}}

function status(t){syncState=t;const n=$('sync');if(n)n.textContent=t}
function refresh(){const a=document.activeElement;if(a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)&&a.type!=='checkbox'){pendingRender=true}else{pendingRender=false;render()}}
document.addEventListener('focusout',()=>setTimeout(()=>{if(pendingRender)refresh()}));
function sync(){
 if(!auth)return Promise.resolve();
 if(running)return running;
 running=(async()=>{const user=auth;
  try{status('Syncing…');
   let changed=false;
   for(let tries=0;;tries++){dirty=false;try{changed=await syncOnce()||changed;break}catch(e){if(!conflict(e)||tries>3)throw e}}
   await dailyBackup();meta.last=Date.now();saveMeta();status('Synced '+new Date(meta.last).toLocaleTimeString());if(changed)refresh()}
  catch(e){if(auth!==user)return;
   if(/TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_DISABLED|USER_NOT_FOUND/.test(e.message)){endSession();say('Please sign in again.')}
   else status(e instanceof TypeError?'Offline. Changes are saved here and will sync later.':e.status===403?'Sync blocked. Check the Firestore security rules.':'Sync failed: '+e.message)}
 })().finally(()=>{running=null;if(dirty){clearTimeout(timer);timer=setTimeout(sync,3000)}});
 return running}
addEventListener('online',sync);
document.addEventListener('visibilitychange',sync);
setInterval(()=>{if(!document.hidden)sync()},60000);

function accountView(){
 if(!auth){const email=el('input',{type:'email',className:'wide',placeholder:'Email',autocomplete:'email',ariaLabel:'Email'}),pass=el('input',{type:'password',className:'wide',placeholder:'Password (6 or more characters)',ariaLabel:'Password'});
  const go=create=>signIn(email.value.trim(),pass.value,create);
  return[el('h2',{textContent:'Sync across devices'}),el('p',{textContent:'Sign in to back up automatically. Use the same account on every device.'}),email,pass,
   el('button',{className:'wide primary',textContent:'Sign in',onclick:()=>go(false)}),el('button',{className:'wide',textContent:'Create account',onclick:()=>go(true)}),
   el('button',{className:'wide',textContent:'Forgot password',onclick:()=>resetPassword(email.value.trim())})]}
 const list=el('div',{},el('p',{textContent:'Loading backups…'}));
 listBackups().then(ids=>list.replaceChildren(...(ids.length?ids.map(id=>el('button',{className:'wide',textContent:'Restore '+id,onclick:()=>restore(id)})):[el('p',{textContent:'No backups yet.'})])))
  .catch(()=>list.replaceChildren(el('p',{textContent:'Connect to the internet to see backups.'})));
 return[el('div',{className:'card'},el('p',{textContent:auth.email}),el('h3',{id:'sync',textContent:syncState})),
  el('button',{className:'wide primary',textContent:'Sync now',onclick:()=>sync().then(()=>{if(tab==='account')render()})}),
  el('h2',{textContent:'Daily backups'}),list,el('button',{className:'wide',textContent:'Sign out',onclick:signOut})]}
