/* Public pages: menu, requests, pilot form and the sample run on the homepage. */
const DBON=API.on,LIVE=!!CONFIG.email,ACT={};
/* sample mode: park the request so the sample platform at /app/ picks it up */
const park=(col,doc)=>{try{const q=JSON.parse(localStorage.getItem('cm-inbox')||'[]');q.push([col,doc]);localStorage.setItem('cm-inbox',JSON.stringify(q));return true}catch(e){return false}};
/* live mode: open the visitor's email app with everything filled in */
function mail(subject,rows){const body=rows.filter(r=>r[1]).map(r=>r[0]+': '+r[1]).join('\n');
  location.href=`mailto:${CONFIG.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  sheet('One more tap',`<p class="lead">Your email app should be open with the details filled in. Press send and an owner will answer.</p><p style="margin-top:14px">Nothing opened? Email <b>${esc(CONFIG.email)}</b>${CONFIG.phone?` or call <b>${esc(CONFIG.phone)}</b>`:''}.</p><br><button class="cta wide" data-act="close">Done</button>`)}
const sampleDone=(what,tab)=>sheet('Sample sent',`<p class="lead">This site is a sample for now, so nobody at Cargo+Med got this. ${what}</p><br><a class="cta wide" href="/app/#${tab}">See it on the sample side</a>`);
const badTel=v=>v.replace(/\D/g,'').length<10;

if(LIVE)$$('[data-contact]').forEach(e=>e.innerHTML=`<p><a href="mailto:${esc(CONFIG.email)}">${esc(CONFIG.email)}</a></p>${CONFIG.phone?`<p><a href="tel:${esc(CONFIG.phone.replace(/\D/g,''))}">${esc(CONFIG.phone)}</a></p>`:''}`);
if(!LIVE&&!DBON)document.body.insertAdjacentHTML('afterbegin','<p class="sample">Sample site. Requests stay in your browser and nobody gets them yet.</p>');
/* labels like "In build-out" follow what the owner sets under Paper */
if(DBON)API.rpc('site_status').then(s=>{if(s.test)document.body.insertAdjacentHTML('afterbegin','<p class="sample">Test site. Use made-up names only. No real customers or patient information.</p>');const W={now:'Have now',building:'In build-out',roadmap:'On the roadmap'};$$('[data-paper]').forEach(e=>{const v=s.paper[e.dataset.paper];if(W[v]){e.className='st '+v;e.textContent=v==='now'&&e.dataset.file!=null?'On file':W[v]}})}).catch(()=>{});
const sent=t=>sheet('We got it',`<p class="lead">${t}</p><br><button class="cta wide" data-act="close">Done</button>`);

function request(lane){
  if(DBON||!LIVE)return location.href='/app/#new/'+(lane||'');
  sheet('Request a pickup',`<form data-form="request"><label for="r-lane">What are we moving?</label><select id="r-lane">${Object.entries(LANES).map(([k,l])=>`<option value="${k}"${k===lane?' selected':''}>${l.name}</option>`).join('')}</select><label for="r-from">Pick up from</label><input id="r-from" placeholder="Business, street, city" required><label for="r-to">Take it to</label><input id="r-to" placeholder="Business, street, city" required><label for="r-when">When, and by when?</label><input id="r-when" placeholder="Today at 2, there by 5" required><div class="pair"><div><label for="r-who">Your name</label><input id="r-who" autocomplete="name" required></div><div><label for="r-tel">Phone</label><input id="r-tel" type="tel" autocomplete="tel" required></div></div><p class="fine" style="margin-top:12px">Leave out patient names and health details. We confirm the price before a driver is sent.</p><p class="err" id="r-err" role="alert"></p><br><button class="cta wide">Write the email</button></form>`)}
Object.assign(ACT,{
 close:shut,request:d=>request(d.lane),
 menu(){sheet('Menu',`<div class="mlist">${$$('#nav .wide-only').map(a=>`<a href="${a.getAttribute('href')}">${a.textContent}</a>`).join('')}<a href="/app/#track">Track a delivery</a><a href="/app/#signin">Sign in</a></div><button class="cta wide" data-act="request">Request a pickup</button>`)},
 pilot(d){shut();if(!$('#pilot'))return location.href='/#pilot';if(d.t)$('#p-type').value=d.t;$('#pilot').scrollIntoView();$('#p-biz').focus({preventScroll:true})},
 paperwork(){$('#p-note').value='Please send your insurance and HIPAA paperwork.';ACT.pilot({})},
 resign:()=>pad()});
const FORMS={
 find(f){const c=f.querySelector('input').value.trim().toUpperCase();location.href='/app/#track'+(c?'/'+encodeURIComponent(c):'')},
 request(f,g){if(badTel(g('r-tel')))return $('#r-err').textContent='Add a 10-digit phone number.';mail('Pickup request',[['What',LANES[g('r-lane')].name],['Pick up from',g('r-from')],['Take it to',g('r-to')],['When',g('r-when')],['Name',g('r-who')],['Phone',g('r-tel')]])},
 async pilot(f,g){const at=new Date(g('p-at')).getTime(),e=$('#p-err');e.textContent=at<Date.now()?'Pick a time that\'s still ahead.':badTel(g('p-tel'))?'Add a 10-digit phone number.':'';if(e.textContent)return;
  if(DBON){const b=f.querySelector('.cta');b.disabled=true;try{await API.rpc('web_lead',{p:{name:g('p-biz'),type:g('p-type'),contact:g('p-who'),phone:g('p-tel'),city:g('p-city'),at,note:'Booked a pilot walkthrough on the website.'+(g('p-note')?' They said: '+g('p-note'):'')}});f.reset();sent(`${when(at)}. An owner will call to confirm.`)}catch(x){e.textContent=x.message}b.disabled=false;return}
  if(LIVE)return mail('14-day pilot: '+g('p-biz'),[['Business',g('p-biz')],['Type',g('p-type')],['Name',g('p-who')],['Phone',g('p-tel')],['City',g('p-city')],['Good time to meet',when(at)],['Notes',g('p-note')]]);
  const id=newId('l-'),note=g('p-note');park('leads',{id,name:g('p-biz'),type:g('p-type'),contact:g('p-who'),phone:g('p-tel'),city:g('p-city'),stage:'Lead',value:0,next:at,notes:[{t:Date.now(),x:'Booked a pilot walkthrough on the website.'+(note?' They said: '+note:'')}]});
  park('appts',{id:newId('a-'),who:g('p-biz'),leadId:id,kind:'Walkthrough',at,where:g('p-city'),note:note||'14-day pilot'});f.reset();sampleDone('It\'s waiting in the sample client list and schedule instead.','dispatch/clients')}};
document.addEventListener('click',e=>{const a=e.target.closest('dialog a');if(a)shut();const b=e.target.closest('[data-act]');if(b&&!b.disabled)ACT[b.dataset.act]?.(b.dataset)});
document.addEventListener('submit',e=>{const f=e.target,h=FORMS[f.dataset.form];if(!h)return;e.preventDefault();h(f,i=>$('#'+i).value.trim())});
dlg.addEventListener('click',e=>{if(e.target===dlg&&!P?.sig)shut()});
if($('#p-at')){const t=new Date(Date.now()+DAY);if(t.getDay()===6)t.setDate(t.getDate()+2);if(t.getDay()===0)t.setDate(t.getDate()+1);t.setHours(10,0,0,0);$('#p-at').setAttribute('value',localDT(t))}
