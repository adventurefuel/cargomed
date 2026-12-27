/* Shared helpers for every page: formatting, pop-up sheets, toasts, signature pad. */
const $=(q,r=document)=>r.querySelector(q),$$=(q,r=document)=>[...r.querySelectorAll(q)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const MIN=6e4,DAY=864e5;
const tm=t=>new Date(t).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
const dayKey=t=>{const d=new Date(t);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const dayName=t=>dayKey(t)===dayKey(Date.now())?'today':dayKey(t)===dayKey(Date.now()+DAY)?'tomorrow':new Date(t).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
const when=t=>{const d=dayName(t);return tm(t)+(/^to/.test(d)?' ':', ')+d};
const localDT=t=>dayKey(t)+'T'+new Date(t).toTimeString().slice(0,5);
const money=n=>'$'+Number(n||0).toFixed(2);

/* ---------- what we carry ---------- */
const LANES={
  dental:{name:'Dental + optical',say:'Crowns, bridges, implants and impressions, office to lab, same day.',how:'Case box stays closed and flat, handed to a named person. Frames and lenses ride the same way.'},
  rx:{name:'Prescriptions',say:'Pharmacy to patient, clinic or facility.',how:'Tamper-evident bag, locked storage, signature at the door.'},
  lab:{name:'Lab specimens',say:'Clinic to lab, on a clock.',how:'Cooler with a temperature reading at pickup and drop-off. Bloodborne-pathogens training required to carry.',cold:true,bbp:true},
  vet:{name:'Pet prescriptions',say:'Vet clinic to the pet owner\'s door, same day.',how:'The clinic seals it. We never open, repack or relabel. No one home means it goes back to the clinic the same day.'},
  supply:{name:'Medical supplies',say:'Equipment and stock to offices and facilities.',how:'Counted at pickup, counted again at the door.'},
  docs:{name:'Records + documents',say:'Charts, films and signed paperwork.',how:'Sealed envelope, locked storage, never left at a desk.'}
};
const CITIES={'Clinton Township':[42.5869,-82.9199],'Sterling Heights':[42.5803,-83.0302],'Warren':[42.5145,-83.0147],'Mount Clemens':[42.5973,-82.878],'Utica':[42.6261,-83.0335],'Shelby Township':[42.6709,-83.033],'Macomb Township':[42.6646,-82.9225],'Fraser':[42.5392,-82.9494],'Roseville':[42.4973,-82.9371],'St. Clair Shores':[42.497,-82.8964],'Eastpointe':[42.4684,-82.9555],'Center Line':[42.485,-83.0277],'Madison Heights':[42.4859,-83.1052],'Royal Oak':[42.4895,-83.1446],'Hazel Park':[42.4625,-83.1041],'Troy':[42.6064,-83.1498],'Detroit (east side)':[42.438,-82.99]};
const BASE={name:'Cargo+Med',city:'Clinton Township',ll:[42.5695,-82.9202]};

const toast=m=>{const t=$('#toast');(dlg.open?dlg:document.body).append(t);t.textContent=m;clearTimeout(toast.t);toast.t=setTimeout(()=>t.textContent='',4200)};
const opts=(a,v)=>a.map(x=>`<option${x===v?' selected':''}>${esc(x)}</option>`).join('');
const sigSvg=d=>`<svg viewBox="0 0 210 100" aria-label="Signature"><path d="${/^[ML\dC S.\-]+$/.test(d||'')?d:''}"/></svg>`;
const dlg=$('#sheet');
function sheet(title,html){$('#sheetin').innerHTML=`<div class="sh"><h2>${title}</h2><button class="x" data-act="close" aria-label="Close">×</button></div>${html}`;if(!dlg.open)dlg.showModal();dlg.scrollTop=0}
const shut=()=>dlg.open&&dlg.close();
/* signature pad: the drawing lands in P.sig. P is the step in progress, shared by every page */
let P=null;
function pad(){const c=$('#pad');if(!c)return;const x=c.getContext('2d');c.width=c.clientWidth*2;c.height=c.clientHeight*2;x.scale(2,2);x.lineWidth=3;x.lineCap=x.lineJoin='round';x.strokeStyle='#081230';let on=0;P.sig='';P.len=0;const pt=e=>{const b=c.getBoundingClientRect();return[e.clientX-b.left,e.clientY-b.top]},sc=([a,b])=>`${(a/c.clientWidth*210).toFixed(0)} ${(b/c.clientHeight*100).toFixed(0)}`;
  c.onpointerdown=e=>{on=1;c.setPointerCapture(e.pointerId);const p=pt(e);x.beginPath();x.moveTo(...p);P.sig+='M'+sc(p)};c.onpointermove=e=>{if(!on)return;const p=pt(e);x.lineTo(...p);x.stroke();if(P.sig.length<5000)P.sig+='L'+sc(p);P.len++};c.onpointerup=()=>on=0}
const sigBox=`<label>Signature</label><canvas id="pad" class="sig" aria-label="Sign here with a finger"></canvas><button class="txt" data-act="resign">Clear signature</button>`;
const newId=p=>{const a='23456789ABCDEFGHJKMNPQRSTVWXYZ';return p+[...crypto.getRandomValues(new Uint8Array(6))].map(n=>a[n%a.length]).join('')};
