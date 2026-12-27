/* Apparel: the pieces, the order bag, and sending an order. Add prices here when they're set. */
const TOPS=['S','M','L','XL','2XL','3XL'],GEAR={
 hoodie:['Big mark hoodie','Royal blue',TOPS,'coral','Heavy, roomy hoodie with the full mark across the chest.','Royal blue hoodie with a large white Cargo+Med mark'],
 cap:['Fitted cap','Royal blue',['7','7 1/8','7 1/4','7 3/8','7 1/2','7 5/8','7 3/4'],'gold','Raised embroidered mark, flat brim.','Royal blue fitted cap with a raised white embroidered mark'],
 'tee-white':['Big mark tee','White',TOPS,'blue','Full mark on the chest, blue tab on the sleeve.','White T-shirt with a large blue Cargo+Med mark'],
 'tee-black':['Full logo tee','Black',TOPS,'gold','Mark, name and tagline on the chest.','Black T-shirt with the full white and orange Cargo+Med logo'],
 'polo-white':['Polo','White',TOPS,'blue','Small chest logo, blue tab on the sleeve.','White polo with a small blue Cargo+Med chest logo'],
 'polo-black':['Polo','Black',TOPS,'coral','Small chest logo, orange trim inside the collar.','Black polo with a small white Cargo+Med chest logo'],
 vest:['Utility vest','Bone + blue',TOPS,'photo','Pockets for the phone, pen and seals.','Bone utility vest with a blue strap, worn by a Cargo+Med courier',1],
 pants:['Cargo pants','Royal blue',TOPS,'sky','Drawstring waist, buttoned leg pocket.','Royal blue cargo pants with a small mark on the leg pocket',1],
 lanyard:['Lanyard + ID','Yellow + blue',['One size'],'coral','Yellow lanyard with a blue ID card.','Yellow lanyard holding a blue Cargo+Med ID card',1]};
let BAG=[];try{BAG=(JSON.parse(localStorage.getItem('cm-bag'))||[]).filter(b=>GEAR[b.k]&&b.q>0)}catch(e){}
const bagN=()=>BAG.reduce((s,b)=>s+b.q,0),keepBag=()=>{try{localStorage.setItem('cm-bag',JSON.stringify(BAG))}catch(e){}wearBar()};
const gtile=k=>{const g=GEAR[k];return`<span class="gt ${g[3]} ${k.endsWith('white')?'bleed':''}"><img src="/img/w-${k}.webp" alt="${g[5]}" loading="lazy"></span>`};
const plural=(n,w)=>`${n} ${n===1?w:w+'s'}`;
function wearBar(){const n=bagN(),e=$('#bagbar');if(e){e.hidden=!n;e.innerHTML=`<div class="in"><b>${plural(n,'piece')} in your order</b><button class="cta" data-act="bag">Review order</button></div>`}}
let GP={};
function gear(k){const g=GEAR[k];GP={k,s:g[2].length>1?'':g[2][0],q:1};sheet(g[0],`<div class="gs">${gtile(k)}<div><p><b>${g[1]}</b></p><p>${g[4]}</p>${g[6]?'<p class="fine" style="margin-top:8px">Crew only. We check your name before it ships.</p>':''}</div></div>${g[2].length>1?`<h3 class="grp">Size</h3><div class="chips" id="g-sz">${g[2].map(s=>`<button data-act="gsize" data-k="${s}" aria-pressed="false">${s}</button>`).join('')}</div>`:''}<h3 class="grp">How many?</h3><div class="cnt"><button class="big" data-act="gqty" data-n="-1" aria-label="One less">−</button><b id="g-q" class="an" style="font-size:34px;text-align:center">1</b><button class="big" data-act="gqty" data-n="1" aria-label="One more">+</button></div><p class="err" id="g-err" role="alert"></p><br><button class="cta wide" data-act="gadd">Add to order</button>`)}
function bag(){if(!BAG.length)return shut();const crew=BAG.some(b=>GEAR[b.k][6]);sheet('Your order',`<ul class="bl">${BAG.map((b,i)=>`<li>${gtile(b.k)}<div><b>${GEAR[b.k][0]}</b><span>${GEAR[b.k][1]}, ${b.s}</span></div><span class="bq"><button data-act="bqty" data-i="${i}" data-n="-1" aria-label="One less ${GEAR[b.k][0]}">−</button><b>${b.q}</b><button data-act="bqty" data-i="${i}" data-n="1" aria-label="One more ${GEAR[b.k][0]}">+</button></span></li>`).join('')}</ul><p>No payment now. An owner calls with the price and timing first.</p>${crew?'<p class="fine" style="margin-top:8px">Your order has crew-only pieces. Those go to approved Cargo+Med drivers only.</p>':''}<form data-form="wear"><label for="w-who">Your name</label><input id="w-who" autocomplete="name" required><div class="pair"><div><label for="w-tel">Phone</label><input id="w-tel" type="tel" autocomplete="tel" required></div><div><label for="w-city">City</label><select id="w-city">${opts([...Object.keys(CITIES),'Somewhere else'])}</select></div></div><label for="w-note">Anything we should know?</label><input id="w-note" placeholder="Team order, date you need it"><p class="err" id="w-err" role="alert"></p><br><button class="cta wide">Send order</button></form>`)}
Object.assign(ACT,{
 gear:d=>gear(d.k),bag,
 gsize(d){GP.s=d.k;$('#g-err').textContent='';$$('#g-sz button').forEach(b=>{const o=b.dataset.k===d.k;b.className=o?'on':'';b.setAttribute('aria-pressed',o)})},
 gqty(d){GP.q=Math.min(99,Math.max(1,GP.q+ +d.n));$('#g-q').textContent=GP.q},
 gadd(){if(!GP.s)return $('#g-err').textContent='Pick a size first.';const o=BAG.find(b=>b.k===GP.k&&b.s===GP.s);if(o)o.q=Math.min(99,o.q+GP.q);else BAG.push({...GP});keepBag();shut();toast('Added to your order.')},
 bqty(d){const b=BAG[d.i],v=Object.fromEntries(['w-who','w-tel','w-city','w-note'].map(i=>[i,$('#'+i).value]));b.q=Math.min(99,b.q+ +d.n);if(b.q<1)BAG.splice(d.i,1);keepBag();bag();if(BAG.length)for(const i in v)$('#'+i).value=v[i]},
});
FORMS.wear=async(f,g)=>{if(badTel(g('w-tel')))return $('#w-err').textContent='Add a 10-digit phone number.';
  const x=BAG.map(b=>`${b.q} × ${GEAR[b.k][0]}, ${GEAR[b.k][1]}, ${b.s}${GEAR[b.k][6]?' (crew only)':''}`),n=g('w-note');
  if(DBON){try{await API.rpc('web_lead',{p:{name:g('w-who')+', apparel',type:'Apparel order',contact:g('w-who'),phone:g('w-tel'),city:g('w-city'),note:'Apparel order from the website: '+x.join('; ')+'.'+(n?' They said: '+n:'')}});BAG=[];keepBag();sent('An owner will call with the price and timing. You haven\'t been charged.')}catch(e){$('#w-err').textContent=e.message}return}
  if(LIVE)return mail('Apparel order from '+g('w-who'),[['Order','\n'+x.join('\n')],['Name',g('w-who')],['Phone',g('w-tel')],['City',g('w-city')],['Notes',n]]);
  park('leads',{id:newId('l-'),name:g('w-who')+', apparel',type:'Apparel order',contact:g('w-who'),phone:g('w-tel'),city:g('w-city'),stage:'Lead',value:0,next:Date.now(),notes:[{t:Date.now(),x:'Apparel order from the website: '+x.join('; ')+'.'+(n?' They said: '+n:'')}]});
  BAG=[];keepBag();sampleDone('Your order is waiting in the sample client list instead.','dispatch/clients')};
wearBar();
