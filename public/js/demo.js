/* Homepage sample run: the phone, its map, and the service area map. Runs at 20x speed on made-up data. */
let demo=null,D=null;
const DN=['','Request received','Picked up, sealed','Out for delivery','Delivered, proven'];
function demoReset(n=3){const t=Date.now();D={n,at:[0,t-31*MIN,t-9*MIN,n>2?t-4*MIN:0,0],photo:'',sig:'',msg:'',touched:n!==3};demoLeg()}
function demoLeg(){if(!demo)return;const dur=route(demo.from.ll,demo.to.ll).sec;demo.status=D.n<3?'secured':D.n<4?'to_drop':'closed';demo.leg=D.n===3?{t0:Date.now()-dur*1000*.22/20,dur,k:20}:null;siteMaps.a?.vans()}
const demoEta=()=>D.n===4?'Arrived':(D.n===3?prog(demo)>=1?'Here':minsLeft(demo)+' min':Math.ceil(route(demo.from.ll,demo.to.ll).sec/60)+(D.n===1?9:2)+' min');
function siteMaps(){
  demo={id:'demo',from:{ll:[42.5869,-82.9199]},to:{ll:[42.6709,-83.033]},status:'to_drop',due:Date.now()+36e5,log:[]};demoReset();
  siteMaps.a=new RoadMap($('#demo-map'),{label:'Sample delivery from Clinton Township to Shelby Township'});siteMaps.a.show([demo]);
  siteMaps.b=new RoadMap($('#area-map'),{label:'Service area map'});siteMaps.b.show([],{wide:true});phone()}
function siteTick(){if(!demo)return;if(D.n===3&&prog(demo)>=1&&!D.touched)demoLeg();siteMaps.a.tick();const e=$('#d-eta');if(e)e.textContent=demoEta()}
const eta3=(eta,temp,seal,id)=>`<div class="eta3"><p>${eta==='Arrived'?'Status':'ETA'}<b${id?` id="${id}"`:''}>${eta}</b></p><p>Cooler<b>${temp}</b></p><p>Seal<b>${seal}</b></p></div>`;
const tileP='<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 10h6l2-4h8l2 4h6v16H4z"/><circle cx="16" cy="17" r="5"/></svg>',tileS='<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 24c5-14 8-16 9-12s-4 12-1 12 5-9 8-9 0 7 3 7 4-3 5-3M4 29h24"/></svg>';
function phone(){const x=[['','Route assigned to Dre W.'],['','Seal 8841 matched, cooler 39°F'],['','Live location shared'],['','Photo, signature and time']],n=D.n;
  $('#phone').innerHTML=`<div class="ph"><div class="ph-h"><div><img src="/img/mark.png" alt="" width="40" height="40"><b>CARGO+MED</b><span>Sample run</span></div><p>Run CM-1042, lab specimen</p><h3>${DN[n]}</h3></div><div class="ph-b"><div class="ph-c"><div class="rt2"><b>Clinic, Clinton Twp</b><i></i><b>Lab, Shelby Twp</b></div>${eta3(demoEta(),n>1?'39°F':'–',n>1?'#8841':'–','d-eta')}</div>
  <ol>${[1,2,3,4].map(i=>`<li class="${i<n||n===4?'ok':i===n?'now':''}"><span>${i<n||n===4?'✓':i}</span><div><b>${DN[i]}</b>${x[i-1][1]}</div><time>${D.at[i]?tm(D.at[i]):'–'}</time></li>`).join('')}</ol>
  <div class="tiles"><label class="${D.photo?'has':''}">${D.photo?`<img src="${D.photo}" alt="Your proof photo">`:tileP}<span>${D.photo?'Change photo':'Add photo'}</span><input type="file" accept="image/*" id="d-photo"></label><button data-act="dsign" class="${D.sig?'has':''}">${D.sig?sigSvg(D.sig):tileS}<span>${D.sig?'Sign again':'Signature'}</span></button></div>
  <p class="err" role="alert">${D.msg}</p><div class="ph-f"><button class="big line" data-act="dreset">Start over</button><button class="big" data-act="dnext"${n===4?' disabled':''}>${['','Pick it up','Send it out','Deliver it','Finished'][n]}</button></div></div></div>`;D.msg=''}

Object.assign(ACT,{
 dreset(){demoReset(1);phone()},
 dnext(){D.touched=true;if(D.n===3&&!(D.photo&&D.sig)){D.msg=!D.photo&&!D.sig?'Add the photo and the signature first.':!D.photo?'Add the photo first.':'Get the signature first.';return phone()}D.n++;D.at[D.n]=Date.now();demoLeg();phone()},
 dsign(){D.touched=true;P={sig:'',len:0};sheet('Sign here',`${sigBox}<p class="fine">This is a sample. Your signature stays on this screen.</p><br><button class="cta wide" data-act="dsigned">Done</button>`);pad()},
 dsigned(){if(P.len<4)return toast('Sign in the box first.');D.sig=P.sig;P=null;shut();phone()},
});
document.addEventListener('change',e=>{const f=e.target.files?.[0];if(e.target.id!=='d-photo'||!f)return;D.touched=true;if(D.photo)URL.revokeObjectURL(D.photo);D.photo=URL.createObjectURL(f);phone()});
/* the road file only loads when somebody scrolls near it */
{const io=new IntersectionObserver(async es=>{if(!es.some(e=>e.isIntersecting))return;io.disconnect();try{await loadRoads();siteMaps();setInterval(()=>document.hidden||siteTick(),700)}catch(e){console.error(e);$('#phone').innerHTML='<p class="note">The sample run didn\'t load. Refresh to try again.</p>'}},{rootMargin:'900px'});io.observe($('#how'));io.observe($('#area'))}
