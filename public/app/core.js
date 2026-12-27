/* Cargo+Med core: custody rules and the sample data store. No screens in here. */
/* ---------- the run: ten stages, always in this order ---------- */
const live=r=>!['closed','cancelled','returned'].includes(r.status);LABEL.returned='Returned to sender';
const onRoad=r=>live(r)&&IX[r.status]>=2;
const FILE={license:'License copy',mvr:'Driving record',background:'Background check',drug:'Drug screen',hipaa:'HIPAA training',bbp:'Bloodborne-pathogens training',coi:'Insurance certificate (own vehicle)'};
/* what is missing or expired in a driver's file for this kind of work */
function fileGaps(d,service){
  return Object.keys(FILE).filter(k=>{
    if(k==='coi'&&!d.contractor)return false;
    if(k==='bbp'&&!(service&&LANES[service]?.bbp))return false;
    const v=d.file?.[k];return !v||new Date(v+'T23:59').getTime()<Date.now();
  });
}
const COLD=[36,46];
/* each stage names what must be true before it can be recorded */
const GATE={
  assigned:(r,d)=>{const g=d.driver?fileGaps(d.driver,r.service):['x'];return !d.driver?'Pick a driver.':g.length?`${d.driver.name} can't take this run. Missing or expired: ${g.map(k=>FILE[k]||k).join(', ')}.`:''},
  to_pickup:()=>'',at_pickup:()=>'',
  signed_out:(r,d)=>!d.name?'Type the name of the person handing it over.':!d.sig?'Get their signature.':!(d.count>0)?'Count the packages.':'',
  secured:(r,d)=>!d.seal?'Enter the seal number.':!d.locked?'Confirm it is locked in storage.':r.cold&&!(d.temp>=COLD[0]&&d.temp<=COLD[1])?`Cooler must read ${COLD[0]} to ${COLD[1]}°F before you leave. Fix it or report a problem.`:'',
  to_drop:r=>r.problem?'Dispatch has to clear the reported problem first.':'',
  at_drop:()=>'',
  signed_in:(r,d)=>String(d.seal||'').trim().toUpperCase()!==r.seal?`That doesn't match the seal recorded at pickup. Check the bag or report a problem.`:d.count!==r.count?`We picked up ${r.count}. Count again or report a problem.`:r.cold&&!(d.temp>=COLD[0]&&d.temp<=COLD[1])?`Cooler is outside ${COLD[0]} to ${COLD[1]}°F. Report a problem.`:!d.name?'Type the name of the person receiving it.':!d.sig?'Get their signature.':!d.photo?'Take the proof photo.':'',
  closed:r=>r.problem?'Dispatch has to clear the reported problem first.':''
};
async function sha(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,16)}
const evText=(e,p)=>JSON.stringify([p,e.s,e.t,e.by,e.note||'']);
async function addEvent(r,s,by,note,t=Date.now()){const log=[...(r.log||[])],p=log.at(-1)?.h||'start',e={s,t,by,note:note||''};e.h=await sha(evText(e,p));log.push(e);return log}
async function logIntact(r){let p='start';for(const e of r.log||[]){if(e.h!==await sha(evText(e,p)))return false;p=e.h}return true}
const at=(r,s)=>(r.log||[]).find(e=>e.s===s)?.t;
/* the only way a run moves forward. In the real database the server enforces all of this (advance_run); the rules here run the sample. */
async function advance(id,to,data={},by='Dispatch'){
  const r=DB.runs[id];if(!r)return'This run is no longer here.';
  if(!SAMPLE){const{driver,...d}=data;if(driver)d.driverId=driver.id;if(to==='to_pickup'||to==='to_drop')d.dur=route(to==='to_pickup'?BASE.ll:r.from.ll,to==='to_pickup'?r.from.ll:r.to.ll).sec;const e=await API.rpc('advance_run',{p_id:id,p_to:to,d});await pull();return e}
  if(to==='returned'){ /* nobody could sign, so it goes back sealed, the same day */
    if(r.status!=='at_drop')return'You can only return it from the drop-off.';
    if(String(data.seal||'').trim().toUpperCase()!==r.seal)return'That doesn\'t match the seal recorded at pickup. Check the bag and call dispatch.';
    if(data.count!==r.count)return`We picked up ${r.count}. Count again.`;
    if(r.cold&&!(data.temp>=COLD[0]&&data.temp<=COLD[1]))return`Cooler is outside ${COLD[0]} to ${COLD[1]}°F. Call dispatch before you hand it back.`;
    if(!data.name)return'Type the name of the person taking it back.';if(!data.sig)return'Get their signature.';
    await save('runs',id,{...r,status:'returned',leg:null,problem:'',returnedTo:data.name,returnSig:data.sig,...(r.cold?{temp2:data.temp}:{}),log:await addEvent(r,'returned',by,`${data.name}, seal matched${r.cold?`, cooler ${data.temp}°F`:''}`)});return''}
  if(IX[to]!==IX[r.status]+1)return`This run is at "${LABEL[r.status]}". Steps can't be skipped.`;
  const no=GATE[to](r,data);if(no)return no;
  const p={status:to};let note='';
  if(to==='assigned'){p.driverId=data.driver.id;p.driverName=data.driver.name;if(data.price!=null)p.price=data.price;note=data.driver.name}
  if(to==='signed_out'){p.sender=data.name;p.senderSig=data.sig;p.count=data.count;note=`${data.name}, ${data.count} package${data.count>1?'s':''}`}
  if(to==='secured'){p.seal=data.seal.trim().toUpperCase();if(r.cold)p.temp1=data.temp;note=`Seal ${p.seal}${r.cold?`, cooler ${data.temp}°F`:''}`}
  if(to==='signed_in'){p.receiver=data.name;p.receiverSig=data.sig;p.photo=data.photo;if(r.cold)p.temp2=data.temp;note=`${data.name}, seal matched${r.cold?`, cooler ${data.temp}°F`:''}`}
  if(to==='to_pickup'||to==='to_drop'){const rt=route(to==='to_pickup'?BASE.ll:r.from.ll,to==='to_pickup'?r.from.ll:r.to.ll);p.leg={t0:Date.now(),dur:rt.sec,k:12}}
  if(to==='at_pickup'||to==='at_drop')p.leg=null;
  if(to==='at_drop')note=Date.now()<=r.due?'On time':'Late';
  p.log=await addEvent(r,to,by,note);
  await save('runs',id,{...r,...p});return'';
}

/* ---------- store: shared database when signed in, this screen only when not ---------- */
const DB={runs:{},clients:{},drivers:{},leads:{},appts:{},paper:{},past:{},settings:{}};
let changed=()=>{};
const list=c=>Object.values(DB[c]);
/* Two stores behind one front. Signed in: the real database. "Try the sample": this browser only, starts over after 8 hours. */
let SAMPLE=!API.on;try{if(sessionStorage.getItem('cm-mode')==='sample')SAMPLE=true}catch(e){}
let ME=null,OPEN=null;const TR={},MEMBERS={};
const staff=()=>SAMPLE||['owner','dispatch'].includes(ME?.role),isOwner=()=>SAMPLE||ME?.role==='owner';
const KEEP='cm-sample',INBOX='cm-inbox';let born=0;
const keep=()=>{if(SAMPLE)try{localStorage.setItem(KEEP,JSON.stringify({t:born,db:DB}))}catch(e){}};
async function save(c,id,doc){const d=JSON.parse(JSON.stringify({...doc,id}));
  if(!SAMPLE){if(c==='runs')throw Error('Runs only change through the server.');
    const no=ME?.role==='customer'?(c==='clients'?await API.rpc('update_my_account',{p:d}):c==='appts'?await API.rpc('ask_for_owner',{p:d}):'Not allowed'):(await API.put(c,{id,doc:d}),'');if(no)throw Error(no)}
  DB[c][id]=d;keep();changed(c)}
async function drop(c,id){if(!SAMPLE)await API.del(c,id);delete DB[c][id];keep();changed(c)}
/* ---------- the real database: pull what changed, every few seconds ---------- */
const SEEN={},LAST={},REAL=['runs','clients','drivers','leads','appts','paper','past','settings'];let pulling=null;
const pull=()=>pulling||=(async()=>{try{
  if(!ME){OPEN=await API.rpc('site_status');setPublic()}
  else{let hit=0;await Promise.all(REAL.map(async t=>{for(;;){const R=await API.rows(t,LAST[t]);let n=0;for(const r of R)if(SEEN[t+r.id]!==r.updated_at){SEEN[t+r.id]=r.updated_at;DB[t][r.id]=r.doc;n++}hit+=n;if(R.length)LAST[t]=R.at(-1).updated_at;if(R.length<1000||!n)break}}));
    if(!staff()){OPEN=await API.rpc('site_status');setPublic()}if(hit)changed()}
  for(const k in TR){const r=await API.rpc('track_run',{p_code:k});if(r&&r.status+r.log.length!==TR[k].status+TR[k].log.length){TR[k]=place(r);changed()}}
}finally{pulling=null}})();
const setPublic=()=>{DB.settings.main={...DB.settings.main,open:OPEN.open,test:OPEN.test};for(const k in OPEN.paper)DB.paper[k]||={id:k,state:OPEN.paper[k]}};
/* a public tracking code only knows the cities */
const place=r=>{for(const k of['from','to'])r[k]={name:'',street:'',contact:'',...r[k],ll:CITIES[r[k].city]||BASE.ll};return r};
async function look(code){if(DB.runs[code]||SAMPLE)return;const r=await API.rpc('track_run',{p_code:code});if(r)TR[code]=place(r)}
async function login(){ME=null;for(const c in DB)DB[c]={};for(const k in SEEN)delete SEEN[k];for(const k in LAST)delete LAST[k];if(API.in()){try{ME=await API.rpc('whoami')}catch(e){if(e.status!==401)throw e;await API.signOut()}}await pull()}
async function createRun(o){if(SAMPLE){const id=newId('CM-');await save('runs',id,{...o,created:Date.now(),price:null,status:'requested',log:await addEvent({},'requested',o.from.name)});return id}const id=await API.rpc('create_run',{p:o});if(ME)await pull();return id}
async function runAct(id,act,text=''){
  if(!SAMPLE){const e=await API.rpc('run_action',{p_id:id,p_act:act,p_text:text});await pull();return e}
  const r=DB.runs[id];
  if(act==='problem')await save('runs',id,{...r,problem:text,log:await addEvent(r,'problem',r.driverName,text)});
  if(act==='clear')await save('runs',id,{...r,problem:'',log:await addEvent(r,'cleared','Dispatch','Problem cleared: '+r.problem)});
  if(act==='cancel'){if(IX[r.status]>=4)return'It\'s already been signed for, so it can\'t be cancelled.';await save('runs',id,{...r,status:'cancelled',leg:null,log:await addEvent(r,'cancelled','Dispatch')})}
  return''}
async function openStore(){
  if(!SAMPLE){await login();setInterval(()=>document.hidden||pull().catch(()=>{}),6000);return}
  let s=null;try{s=JSON.parse(localStorage.getItem(KEEP))}catch(e){}
  if(s&&Date.now()-s.t<8*36e5){born=s.t;Object.assign(DB,s.db)}else{born=Date.now();Object.assign(DB,await samples());keep()}
  /* requests made on the public pages wait here until the sample opens */
  let q=[];try{q=JSON.parse(localStorage.getItem(INBOX))||[];localStorage.removeItem(INBOX)}catch(e){}
  for(const[col,doc]of q)if(DB[col])await save(col,doc.id,doc);
  changed();
}
/* two tabs side by side stay in step: dispatch in one, the driver in the other */
addEventListener('storage',e=>{if(SAMPLE&&e.key===KEEP&&e.newValue)try{const s=JSON.parse(e.newValue);born=s.t;Object.assign(DB,s.db);changed()}catch(x){}});
/* samples.json keeps times as minutes from now, so they always look current */
async function samples(json){
  const s=json||await (await fetch('samples.json')).json(),now=Date.now(),out={};
  for(const c in s)out[c]=Object.fromEntries(s[c].map(d=>[d.id,d]));
  for(const d of Object.values(out.drivers))for(const k in d.file)if(typeof d.file[k]==='number')d.file[k]=dayKey(now+d.file[k]*DAY);
  for(const l of Object.values(out.leads)){l.next=now+l.next*MIN;l.notes=l.notes.map(n=>({t:now+n[0]*MIN,x:n[1]}))}
  const slot=(d,h)=>{const x=new Date(now+d*DAY);x.setHours(Math.floor(h),h%1*60,0,0);return x.getTime()};
  for(const a of Object.values(out.appts))a.at=slot(...a.at);
  const wk=t=>{const x=new Date(t),w=x.getDay();x.setDate(x.getDate()-(w===6?1:w===0?2:0));return x.getTime()};
  for(const p of Object.values(out.past||{}))p.rows=p.rows.map(({d,h,m,...x})=>({...x,t:m!=null?now+m*MIN:wk(slot(-d,h))}));
  for(const x of Object.values(out.settings||{}))for(const k in x.paid)x.paid[k]=now-x.paid[k]*DAY;
  for(const r of Object.values(out.runs)){
    r.ready=Array.isArray(r.ready)?slot(...r.ready):now+r.ready*MIN;r.due=Array.isArray(r.due)?slot(...r.due):now+r.due*MIN;r.created=now+r.created*MIN;
    const ev=r.log;r.log=[];for(const[s,m,by,note]of ev)r.log=await addEvent(r,s,by,note,now+m*MIN);
    if(r.leg)r.leg={t0:now+r.leg*MIN,dur:route(r.status==='to_pickup'?BASE.ll:r.from.ll,r.status==='to_pickup'?r.from.ll:r.to.ll).sec,k:1};
  }
  return out;
}

/* a simple "will it make it": time left on the road plus stops, against the promised time */
function etaOf(r){const i=IX[r.status];if(i>=7||!live(r))return at(r,'at_drop');const drive=route(r.from.ll,r.to.ll).sec*1000;
  if(r.status==='to_drop')return Date.now()+minsLeft(r)*MIN;
  if(r.status==='to_pickup')return Date.now()+minsLeft(r)*MIN+8*MIN+drive;
  return Math.max(Date.now(),i<3?r.ready:0)+8*MIN+drive}
const late=r=>live(r)&&IX[r.status]<7&&etaOf(r)>r.due;

