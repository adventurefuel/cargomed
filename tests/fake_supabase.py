"""Local stand-in for Supabase's web API, on top of a real Postgres with the real schema. Tests only."""
import json,os,subprocess,sys,uuid,re
from flask import Flask,request,Response,send_from_directory
DB=os.environ.get('TEST_DB','-h /tmp/pg -p 5499 -U postgres -d cm').split();ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'../public'))
app=Flask(__name__,static_folder=None);import logging;logging.getLogger('werkzeug').disabled=True
q=lambda s:'null' if s is None else '$q9z$'+str(s)+'$q9z$'
def sql(body,uid=None,su=False):
    pre='' if su else f"set local role {'authenticated' if uid else 'anon'}; select set_config('request.uid',{q(uid or '')},true) \\g /dev/null\n"
    p=subprocess.run(['psql',*DB,'-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-qAt'],input='begin;'+pre+body+';\ncommit;',capture_output=True,text=True)
    if p.returncode:
        m=re.search(r'ERROR:\s+(\w+): (.*)',p.stderr);raise ValueError(m.group(2) if m else p.stderr)
    return p.stdout.strip()
def out(o,s=200):return Response(json.dumps(o) if o is not None else '',s,mimetype='application/json')
@app.errorhandler(ValueError)
def bad(e):return out({'message':str(e)},400)
def uid():
    a=request.headers.get('Authorization','');return a[7:].split(':')[0] if a.startswith('Bearer ') else None
def ses(u):return {'access_token':u+':a','refresh_token':u+':r','expires_in':3600}
@app.post('/auth/v1/signup')
def su():
    j=request.json;u=sql(f"insert into auth.users(email,pw,email_confirmed_at) values({q(j['email'])},{q(j['password'])},now()) returning id",su=True);return out(ses(u))
@app.post('/auth/v1/token')
def tok():
    j=request.json
    if 'refresh_token' in j:return out(ses(j['refresh_token'].split(':')[0]))
    u=sql(f"select id from auth.users where email={q(j['email'])} and pw={q(j['password'])}",su=True);return out(ses(u)) if u else out({'msg':'Invalid login credentials'},400)
@app.post('/auth/v1/logout')
def lo():return out(None,204)
@app.post('/rest/v1/rpc/<f>')
def rpc(f):
    a=','.join(f'{k} => {q(json.dumps(v) if isinstance(v,(dict,list)) else v)}'+('::jsonb' if isinstance(v,(dict,list)) else '') for k,v in (request.json or {}).items())
    r=sql(f"select to_json(public.{f}({a}))",uid());return out(json.loads(r) if r else None)
@app.get('/rest/v1/<t>')
def rows(t):
    w=''
    for c in('updated_at','created_at'):
        if c in request.args:w=f"where {c}>={q(request.args[c][4:])}"
    r=sql(f"select coalesce(json_agg(x),'[]') from (select * from public.{t} {w} order by {request.args.get('order','updated_at')} limit 1000) x",uid());return out(json.loads(r))
@app.post('/rest/v1/<t>')
def put(t):
    j=request.json;ks=list(j);k=request.args['on_conflict'];v=','.join(q(json.dumps(j[x]) if isinstance(j[x],dict) else j[x]) for x in ks)
    sql(f"insert into public.{t} ({','.join(ks)}) values ({v}) on conflict ({k}) do update set {','.join(f'{x}=excluded.{x}' for x in ks)}",uid());return out(None,201)
@app.patch('/rest/v1/<t>')
def patch(t):
    j=request.json;sql(f"update public.{t} set {','.join(f'{k}={q(json.dumps(v) if isinstance(v,dict) else v)}' for k,v in j.items())}",uid());return out(None,204)
@app.delete('/rest/v1/<t>')
def dele(t):
    k,v=next(iter(request.args.items()));sql(f"delete from public.{t} where {k}={q(v[3:])}",uid());return out(None,204)
@app.post('/storage/v1/object/proof/<path:p>')
def up(p):
    sql(f"insert into storage.objects(bucket_id,name,data) values('proof',{q(p)},decode({q(request.data.hex())},'hex'))",uid());return out({})
@app.post('/storage/v1/object/sign/proof/<path:p>')
def sign(p):
    r=sql(f"select id from storage.objects where bucket_id='proof' and name={q(p)}",uid());return out({'signedURL':'/object/sign/proof/'+p+'?token='+r}) if r else out({'message':'Object not found'},400)
@app.get('/storage/v1/object/sign/proof/<path:p>')
def get(p):
    r=sql(f"select encode(data,'hex') from storage.objects where name={q(p)} and id::text={q(request.args.get('token',''))}",su=True);return Response(bytes.fromhex(r),mimetype='image/jpeg')
@app.get('/js/config.js')
def cfg():return Response("const CONFIG={email:'talktoadventurefuel@gmail.com',phone:'586-257-6518',db:{url:location.origin,key:'k'}};",mimetype='text/javascript')
@app.get('/',defaults={'p':'index.html'})
@app.get('/<path:p>')
def st(p):return send_from_directory(ROOT,p+'index.html' if p.endswith('/') else p)
if __name__=='__main__':app.run(port=8160,threaded=True)
