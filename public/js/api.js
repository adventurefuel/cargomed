/* Talks to the database. The only file that knows it's Supabase: to move to Google Cloud, rewrite this one. */
const API=(()=>{
  const C=CONFIG.db||{},url=C.url||'',KEY='cm-login';let ses=null;
  try{ses=JSON.parse(localStorage.getItem(KEY))}catch(e){}
  const keepSes=s=>{ses=s?{at:s.access_token,rt:s.refresh_token,exp:Date.now()+(s.expires_in||3600)*1000}:null;try{ses?localStorage.setItem(KEY,JSON.stringify(ses)):localStorage.removeItem(KEY)}catch(e){}return ses};
  async function hit(path,o={},auth=true){
    if(auth&&ses&&ses.exp-Date.now()<6e4)await fresh();
    const r=await fetch(url+path,{...o,headers:{apikey:C.key,...(auth&&ses?{Authorization:'Bearer '+ses.at}:{}),...(o.body&&!(o.body instanceof Blob)?{'Content-Type':'application/json'}:{}),...o.headers}});
    const t=await r.text();let j=null;try{j=t?JSON.parse(t):null}catch(e){}
    if(!r.ok){const e=Error(j?.message||j?.msg||j?.error_description||'Something went wrong. Try again.');e.status=r.status;throw e}
    return j}
  /* two tabs must not spend the same refresh token, so re-read it first */
  let busy=null;const fresh=()=>busy||=(async()=>{try{const s=JSON.parse(localStorage.getItem(KEY)||'null');if(s&&s.exp-Date.now()>6e4){ses=s;return}
    const r=await fetch(url+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:C.key,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:ses.rt})});if(r.ok)keepSes(await r.json());else if(r.status<500)keepSes(null)}finally{busy=null}})();
  const post=(p,b,h,a)=>hit(p,{method:'POST',body:JSON.stringify(b),headers:h},a);
  return{
    on:!!url,in:()=>!!ses,
    signIn:async(email,password)=>keepSes(await post('/auth/v1/token?grant_type=password',{email,password},{},false)),
    signUp:async(email,password)=>{const r=await post('/auth/v1/signup?redirect_to='+encodeURIComponent(location.origin+'/app/'),{email,password},{},false);if(r?.access_token)keepSes(r);return!!r?.access_token},
    forgot:email=>post('/auth/v1/recover?redirect_to='+encodeURIComponent(location.origin+'/app/'),{email},{},false),
    newPassword:password=>hit('/auth/v1/user',{method:'PUT',body:JSON.stringify({password})}),
    signOut:async()=>{try{await post('/auth/v1/logout?scope=local',{})}catch(e){}keepSes(null)},
    /* confirmation and reset links come back with the login in the address */
    fromLink(){const q=new URLSearchParams(location.hash.slice(1));if(!q.get('access_token')&&!q.get('error_description'))return'';history.replaceState(null,'',location.pathname);if(q.get('error_description'))return'error:'+q.get('error_description');keepSes({access_token:q.get('access_token'),refresh_token:q.get('refresh_token'),expires_in:+q.get('expires_in')});return q.get('type')||'signup'},
    rpc:(f,a={})=>post('/rest/v1/rpc/'+f,a),
    rows:(t,since,col='updated_at')=>hit(`/rest/v1/${t}?select=*&order=${col}&limit=1000${since?`&${col}=gte.${encodeURIComponent(since)}`:''}`),
    put:(t,row,key='id')=>post(`/rest/v1/${t}?on_conflict=${key}`,row,{Prefer:'resolution=merge-duplicates,return=minimal'}),
    del:(t,id,key='id')=>hit(`/rest/v1/${t}?${key}=eq.${encodeURIComponent(id)}`,{method:'DELETE'}),
    addPhoto:async(path,blob)=>{await hit('/storage/v1/object/proof/'+path,{method:'POST',body:blob,headers:{'Content-Type':'image/jpeg'}});return path},
    photoUrl:async path=>url+'/storage/v1'+(await post('/storage/v1/object/sign/proof/'+path,{expiresIn:600})).signedURL
  }})();
