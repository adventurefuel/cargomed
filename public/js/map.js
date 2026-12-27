/* Road map and routing. Real roads for Macomb County and nearby, from OpenStreetMap (roads.json). */
const FLOW=[['requested','Pickup requested'],['assigned','Driver assigned'],['to_pickup','Driver heading to pickup'],['at_pickup','Arrived at pickup'],['signed_out','Sender signed'],['secured','Sealed and locked in the van'],['to_drop','On the way'],['at_drop','Arrived at drop-off'],['signed_in','Receiver signed'],['closed','Delivery closed']];
const IX=Object.fromEntries(FLOW.map((f,i)=>[f[0],i])),LABEL={...Object.fromEntries(FLOW),cancelled:'Cancelled'};
/* ---------- roads ---------- */
const KX=.7365;let RD=null;
const XY=ll=>[(ll[1]+84)*1e5*KX,-(ll[0]-42)*1e5];
async function loadRoads(json){
  const j=json||await (await fetch('/js/roads.json')).json(),n=[],adj=[];
  for(let i=0;i<j.n.length;i+=2){n.push([j.n[i+1]*KX,-j.n[i]]);adj.push([])}
  const names=j.names.map(s=>s.replace(/^(North|South|East|West)bound /,'').replace(/\b(I|M|US) (\d)/g,'$1-$2').replace('I- 94','I-94'));
  const E=j.e.map(e=>{const p=[n[e[0]]];for(let i=0;i<e[7].length;i+=2)p.push([e[7][i+1]*KX,-e[7][i]]);p.push(n[e[1]]);return{a:e[0],b:e[1],cls:e[3],name:names[e[4]],len:e[5],sec:e[5]/(e[6]*.447)*1.15+4,p}});
  j.e.forEach((e,i)=>{adj[e[0]].push([i,e[1],0]);if(!e[2])adj[e[1]].push([i,e[0],1])});
  RD={n,adj,E,d:[0,1,2,3].map(c=>E.filter(e=>e.cls===c).map(e=>'M'+e.p.map(p=>p[0].toFixed(0)+' '+p[1].toFixed(0)).join('L')).join(''))};
}
const near=ll=>{const[x,y]=XY(ll);let b=0,m=1e18;RD.n.forEach((p,i)=>{const d=(p[0]-x)**2+(p[1]-y)**2;if(d<m){m=d;b=i}});return b};
const RC={};
function route(A,B){
  const key=A+'|'+B;if(RC[key])return RC[key];
  const s=near(A),t=near(B),D=new Float64Array(RD.n.length).fill(1e12),P=[],done=new Uint8Array(RD.n.length),q=[[0,s]];D[s]=0;
  while(q.length){let k=0;for(let i=1;i<q.length;i++)if(q[i][0]<q[k][0])k=i;const[d,u]=q.splice(k,1)[0];if(done[u])continue;done[u]=1;if(u===t)break;
    for(const[e,v,rev]of RD.adj[u]){const w=d+RD.E[e].sec;if(w<D[v]){D[v]=w;P[v]=[u,e,rev];q.push([w,v])}}}
  const seg=[];for(let v=t;v!==s&&P[v];v=P[v][0])seg.unshift(P[v]);
  const pts=[XY(A)],steps=[];let len=0,sec=0,last=null;
  for(const[,e,rev]of seg){const E=RD.E[e],p=rev?[...E.p].reverse():E.p,nm=E.name||last?.name||'the connector';
    const brg=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0]);
    if(!last||last.name!==nm){
      if(last&&last.len<45){steps.pop()}
      const inn=pts.length>2?brg(pts.at(-2),pts.at(-1)):null;let turn='';
      if(inn!=null){let a=(brg(p[0],p[1])-inn)*180/Math.PI;a=((a+540)%360)-180;turn=a>150||a<-150?'uturn':a>35?'right':a<-35?'left':'straight'}
      const ramp=E.cls===3;
      last={name:nm,turn:turn||'start',text:!steps.length?`Start on ${nm}`:ramp?`Take the ${nm.replace(/^Ramp/,'ramp')}`:turn==='uturn'?`Make a U-turn onto ${nm}`:turn==='straight'?`Continue on ${nm}`:`Turn ${turn} onto ${nm}`,len:0,at:len};steps.push(last)}
    last.len+=E.len;len+=E.len;sec+=E.sec;pts.push(...p)}
  pts.push(XY(B));
  const out=[];for(const s of steps){const p=out.at(-1);if(p&&p.name===s.name)p.len+=s.len;else out.push(s)}
  const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));
  return RC[key]={pts,cum,steps:out,len,sec:Math.max(120,Math.round(sec))};
}
function along(rt,f){const T=rt.cum.at(-1)*Math.min(1,Math.max(0,f));let i=1;while(i<rt.cum.length-1&&rt.cum[i]<T)i++;const a=rt.pts[i-1],b=rt.pts[i],k=(T-rt.cum[i-1])/((rt.cum[i]-rt.cum[i-1])||1);return[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k]}
const legOf=r=>['to_pickup','assigned','requested','at_pickup'].includes(r.status)&&r.status!=='at_pickup'?route(BASE.ll,r.from.ll):route(r.from.ll,r.to.ll);
const prog=r=>r.leg?Math.min(1,(Date.now()-r.leg.t0)*r.leg.k/1000/r.leg.dur):0;
const minsLeft=r=>r.leg?Math.max(1,Math.ceil(r.leg.dur*(1-prog(r))/60)):0;
function vanAt(r){const i=IX[r.status];return r.leg?along(legOf(r),prog(r)):i<2?null:i<6?XY(r.from.ll):XY(r.to.ll)}
/* ---------- map ---------- */
class RoadMap{
  constructor(el,o={}){this.el=el;this.o=o;el.classList.add('map');
    el.innerHTML=`<svg role="img" aria-label="${esc(o.label||'Map of Macomb County roads')}"><g fill="none" stroke-linejoin="round" stroke-linecap="round"><path class="r2" d="${RD.d[2]}"/><path class="r1" d="${RD.d[1]}"/><path class="r0" d="${RD.d[3]+RD.d[0]}"/></g><g class="rt" fill="none"></g><g class="lb"></g><g class="pins"></g><g class="vans"></g></svg><div class="mz"><button type="button" aria-label="Zoom in">+</button><button type="button" aria-label="Zoom out">−</button></div><small>Roads © OpenStreetMap contributors</small>`;
    this.s=$('svg',el);const[a,b]=$$('.mz button',el);a.onclick=()=>this.zoom(.65);b.onclick=()=>this.zoom(1.5);
    let d=null;this.s.onpointerdown=e=>{if(e.pointerType==='touch'&&!o.pan)return;d=[e.clientX,e.clientY];this.s.setPointerCapture(e.pointerId)};this.s.onpointermove=e=>{if(!d)return;const k=this.v[2]/this.s.clientWidth;this.held=1;this.set([this.v[0]-(e.clientX-d[0])*k,this.v[1]-(e.clientY-d[1])*k,this.v[2],this.v[3]]);d=[e.clientX,e.clientY]};this.s.onpointerup=()=>d=null;
    this.pins=[];this.runs=[];this.ro=new ResizeObserver(()=>{if(this.s.clientWidth&&this.box&&!this.held){this.fit(this.box);this.tick()}});this.ro.observe(el)}
  show(runs,{pins=[],wide}={}){this.runs=runs;this.pins=pins;const P=[];let g='';
    for(const r of runs){const rt=route(r.from.ll,r.to.ll);const pre=IX[r.status]<3?route(BASE.ll,r.from.ll):null;
      const d=x=>'M'+x.pts.map(p=>p[0].toFixed(0)+' '+p[1].toFixed(0)).join('L');
      if(pre&&runs.length===1){g+=`<path class="pre" d="${d(pre)}"/>`;P.push(...pre.pts)}
      g+=`<path class="go b" d="${d(rt)}"/><path class="go" d="${d(rt)}"/>`;P.push(...rt.pts);
      this.pins.push({ll:r.from.ll,t:runs.length>1?'':'Pickup',k:'a'},{ll:r.to.ll,t:runs.length>1?'':'Drop-off',k:'b'})}
    $('.rt',this.el).innerHTML=g;for(const p of this.pins)P.push(XY(p.ll));if(wide||!P.length)for(const c of Object.values(CITIES))P.push(XY(c));
    const xs=P.map(p=>p[0]),ys=P.map(p=>p[1]);this.fit([Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]);this.tick()}
  fit(b){this.box=b;const W=this.s.clientWidth||360,H=this.s.clientHeight||300;let w=Math.max(b[2]-b[0],2500)*1.28,h=Math.max(b[3]-b[1],2500)*1.34;if(w/h>W/H)h=w*H/W;else w=h*W/H;this.set([(b[0]+b[2]-w)/2,(b[1]+b[3]-h)/2,w,h])}
  zoom(k){const v=this.v;this.held=1;this.set([v[0]+v[2]*(1-k)/2,v[1]+v[3]*(1-k)/2,v[2]*k,v[3]*k])}
  set(v){this.v=v;this.s.setAttribute('viewBox',v.map(n=>n.toFixed(0)).join(' '));const u=v[2]/(this.s.clientWidth||360);this.u=u;
    const inn=([x,y])=>x>v[0]&&x<v[0]+v[2]&&y>v[1]&&y<v[1]+v[3];
    $('.lb',this.el).innerHTML=this.names(inn).map(([n,x,y])=>{return`<text x="${x}" y="${y}" font-size="${13*u}" stroke-width="${4*u}">${n}</text>`}).join('');
    $('.pins',this.el).innerHTML=this.pins.map(p=>{const[x,y]=XY(p.ll);return`<g transform="translate(${x} ${y}) scale(${u})" class="pin ${p.k||''}"><circle r="9"/>${p.t?`<text x="14" y="5" font-size="14" stroke-width="5">${esc(p.t)}</text>`:''}</g>`}).join('');this.vans()}
  /* town names that don't sit on a pin, an edge, the buttons or each other */
  names(inn){const u=this.u,v=this.v,B=this.pins.map(p=>{const[x,y]=XY(p.ll);return[x-14*u,y-14*u,x+(p.t?82:14)*u,y+14*u]});B.push([v[0]+v[2]-64*u,v[1],v[0]+v[2],v[1]+112*u]);
    return Object.entries(CITIES).flatMap(([n,c])=>{const[x,y]=XY(c),w=n.length*3.9*u,b=[x-w,y-12*u,x+w,y+5*u];if(!inn([b[0],b[1]])||!inn([b[2],b[3]])||B.some(k=>b[0]<k[2]&&b[2]>k[0]&&b[1]<k[3]&&b[3]>k[1]))return[];B.push(b);return[[n,x,y]]})}
  vans(){$('.vans',this.el).innerHTML=this.runs.map(r=>{const p=vanAt(r);return p?`<g transform="translate(${p[0].toFixed(0)} ${p[1].toFixed(0)}) scale(${this.u})" class="van"><circle r="21"/><path d="M-12-7h14v14h-14zM3-3h5l4 5v5h-9z"/><circle class="w" cx="-7" cy="8" r="3"/><circle class="w" cx="7" cy="8" r="3"/></g>`:''}).join('')}
  tick(){if(this.o.follow&&!this.held&&this.runs[0]?.leg){const p=vanAt(this.runs[0]),W=this.s.clientWidth||360,H=this.s.clientHeight||300,w=W*7;this.set([p[0]-w/2,p[1]-w*H/W/2,w,w*H/W])}else this.vans()}
}
