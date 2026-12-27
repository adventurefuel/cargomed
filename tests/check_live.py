"""Tests the real database rules and the real screens together. Needs the local Postgres (see README)."""
import subprocess,sys,time,json,os,urllib.request,urllib.error
from playwright.sync_api import sync_playwright
here=os.path.dirname(os.path.abspath(__file__));P=['psql',*os.environ.get('TEST_PG','-h /tmp/pg -p 5499 -U postgres').split(),'-v','ON_ERROR_STOP=1','-q']
subprocess.run([*P,'-c','drop database if exists cm with (force)','-c','create database cm','-c','drop role if exists anon','-c','drop role if exists authenticated'],check=True,stderr=-3)
for f in('tests/supabase_stub.sql','database/001_schema.sql','database/900_test_only.sql'):subprocess.run([*P,'-d','cm','-f',f],check=True)
sv=subprocess.Popen([sys.executable,here+'/fake_supabase.py'],stdout=-3,stderr=-3);time.sleep(2);U='http://127.0.0.1:8160';er=[]
def ok(n,v,x=''):print('ok  ' if v else 'FAIL',n,'' if v else x);er.extend([] if v else [n])
def call(p,b=None,who=None,m=None):
    r=urllib.request.Request(U+p,data=json.dumps(b).encode() if b is not None else None,method=m or('POST' if b is not None else 'GET'),headers={'Content-Type':'application/json','apikey':'k',**({'Authorization':'Bearer '+who+':a'} if who else {})})
    try:
        t=urllib.request.urlopen(r).read();return json.loads(t) if t else None
    except urllib.error.HTTPError as e:return 'ERR '+json.loads(e.read() or b'{}').get('message','')
rpc=lambda f,b={},who=None:call('/rest/v1/rpc/'+f,b,who);bad=lambda r:isinstance(r,str) and r.startswith('ERR')
def user(e):return call('/auth/v1/signup',{'email':e,'password':'made-up-pass-1'})['access_token'].split(':')[0]
now=lambda:int(time.time()*1000)
RUN=lambda **k:{'service':'docs','what':'1 envelope','from':{'name':'A Dental','street':'1 Main','city':'Warren','contact':'','ll':[42.5145,-83.0147]},'to':{'name':'B Lab','street':'2 Oak','city':'Utica','contact':'','ll':[42.6261,-83.0335]},'ready':now()+3600000,'due':now()+14400000,'caller':'Pat','tel':'5865550100','speed':'Same day',**k}
def shot(q,n):
    if len(sys.argv)>1:q.screenshot(path=f'{sys.argv[1]}/{n}.png',full_page=True)
try:
 own=user('talktoadventurefuel@gmail.com');stranger=user('stranger@example.com')
 with sync_playwright() as p:
  b=p.chromium.launch()
  def page(u,w=1280,h=900):
    c=b.new_context(viewport={'width':w,'height':h},timezone_id='America/Detroit');c.route('**/*',lambda r:r.continue_() if r.request.url.startswith((U,'blob:')) else r.abort());q=c.new_page();q.on('pageerror',lambda e:er.append('js: '+str(e)));q.goto(U+u);q.wait_for_timeout(900);return q
  def signin(q,e,pw='made-up-pass-1'):q.fill('#au-email',e);q.fill('#au-pw',pw);q.click('[data-form=auth] .cta');q.wait_for_timeout(1500)
  o=page('/app/');ok('sign-in page shows','SIGN IN' in o.inner_text('h1').upper());shot(o,'signin');signin(o,'talktoadventurefuel@gmail.com','wrong-password');ok('wrong password refused',"don't match" in o.inner_text('.note'))
  signin(o,'talktoadventurefuel@gmail.com');ok('owner lands on owner page','#owner' in o.url and 'NOTHING HERE' not in o.inner_text('h1').upper(),o.url)
  o.click('a[href="#signin"]');o.click('a[href="#dispatch"]');o.click('[data-act=reset]');o.click('[data-act=doreset]');o.wait_for_timeout(2500);ok('samples load',o.locator('.item').count()>3);shot(o,'dispatch')
  # add logins through the screen
  o.evaluate("location.hash='owner'");o.wait_for_timeout(300);o.click('#tabs [data-k=access]');o.wait_for_timeout(700)
  for n,e,r,x in(('Dre W.','dre@example.com','driver','dre'),('Renee','renee@example.com','customer','heron'),('Dee','dee@example.com','dispatch','')):
    o.fill('#m-name',n);o.fill('#m-email',e);o.select_option('#m-role',r)
    if x:o.select_option('#m-driver' if r=='driver' else '#m-client',x)
    o.click('[data-form=member] .cta');o.wait_for_timeout(500)
  ok('logins added',o.locator('[data-act=delmember]').count()==3);shot(o,'logins')
  dre,ren,dee=user('dre@example.com'),user('renee@example.com'),user('dee@example.com')
  # ---------- break-in attempts, straight at the database
  T=['members','clients','drivers','leads','appts','paper','past','settings','runs','run_events']
  ok('visitor reads nothing',all(bad(call('/rest/v1/'+t+('?order=n' if t=='run_events' else '?order=created_at' if t=='members' else ''))) for t in T))
  ok('login with no role reads nothing',all(call('/rest/v1/'+t+('?order=n' if t=='run_events' else '?order=created_at' if t=='members' else ''),who=stranger)==[] for t in T))
  ok('login with no role has no role',rpc('whoami',{},stranger) is None)
  ok('visitor can\'t load samples or see who',bad(rpc('load_samples',{'p':{}})) and bad(rpc('whoami')))
  R=call('/rest/v1/runs',who=dre);ok('driver sees own runs only',R and all(r['driver_id']=='dre' for r in R));ok('driver sees no leads, money or logins',all(call('/rest/v1/'+t+('?order=created_at' if t=='members' else ''),who=dre)==[] for t in('leads','past','settings','members','appts')))
  ok('driver sees only their own file',[d['id'] for d in call('/rest/v1/drivers',who=dre)]==['dre'])
  R=call('/rest/v1/runs',who=ren);ok('customer sees own runs only',R and all(r['client_id']=='heron' for r in R));ok('customer sees only their account',[c['id'] for c in call('/rest/v1/clients',who=ren)]==['heron']);ok('customer sees no drivers or leads',call('/rest/v1/drivers',who=ren)==[] and call('/rest/v1/leads',who=ren)==[])
  ok('nobody can write runs directly',all(bad(call('/rest/v1/runs?on_conflict=id',{'id':'CM-HACK01','doc':{'status':'closed'}},w)) for w in(dre,ren,dee,own)) and all(bad(call('/rest/v1/runs',{'doc':{'status':'closed'}},w,'PATCH')) for w in(dre,own)) and bad(call('/rest/v1/runs?id=eq.CM-7K4Q2M',None,own,'DELETE')))
  ok('customer can\'t add logins or accounts',bad(call('/rest/v1/members?on_conflict=email',{'email':'x@x.co','role':'owner'},ren)) and bad(call('/rest/v1/clients?on_conflict=id',{'id':'heron','doc':{'terms':'free'}},ren)))
  ok('dispatch can\'t add logins or touch money',bad(call('/rest/v1/members?on_conflict=email',{'email':'x@x.co','role':'owner'},dee)) and bad(call('/rest/v1/settings?on_conflict=id',{'id':'main','doc':{}},dee)))
  ok('customer can\'t change their terms',rpc('update_my_account',{'p':{'contact':'R','terms':'Net 999','ll':[1,1]}},ren)=='' and call('/rest/v1/clients',who=ren)[0]['doc']['terms']=='Net 15')
  adv=lambda i,t,d={},w=dre:rpc('advance_run',{'p_id':i,'p_to':t,'d':d},w);S='M10 60L30 10L50 60L70 20'
  ok('visitor can\'t move a run',bad(adv('CM-3PX8RD','to_pickup',{},None)));ok('customer can\'t move a run','Sign in' in adv('CM-3PX8RD','to_pickup',{},ren));ok('driver can\'t skip steps',"can't be skipped" in adv('CM-3PX8RD','closed'))
  mon=user('monica@example.com');call('/rest/v1/members?on_conflict=email',{'email':'monica@example.com','role':'driver','name':'Monica','driver_id':'monica'},own);ok('driver can\'t move another driver\'s run',"isn't yours" in adv('CM-3PX8RD','to_pickup',{},mon));ok('driver can\'t assign','Only dispatch' in adv('CM-9TB5HN','assigned',{'driverId':'monica','price':0},own) or 'Only dispatch' in str(rpc('run_action',{'p_id':'CM-3PX8RD','p_act':'cancel'},dre)))
  c=rpc('create_run',{'p':RUN(service='lab',clientId='heron')});ok('visitor can request a pickup',c.startswith('CM-'),c);d=[x for x in call('/rest/v1/runs',who=dee) if x['id']==c][0]['doc'];ok('visitor can\'t attach to an account',d['clientId']=='' and d['web']);ok('customer request lands on their account',(lambda n:[x['client_id'] for x in call('/rest/v1/runs',who=ren) if x['id']==n]==['heron'])(rpc('create_run',{'p':RUN(clientId='molar')},ren)))
  ok('vet clinics can book from the website',rpc('create_run',{'p':RUN(service='vet')}).startswith('CM-'));ok('bad requests refused',all(bad(rpc('create_run',{'p':x})) for x in(RUN(tel='1'),RUN(service='x'),RUN(due=now()),RUN(what=''),{})))
  ok('price needed',"price" in adv(c,'assigned',{'driverId':'dre'},dee));ok('blocked driver refused','Missing or expired' in adv(c,'assigned',{'driverId':'monica','price':50},dee));ok('assign works',adv(c,'assigned',{'driverId':'dre','price':50},dee)=='')
  t=rpc('track_run',{'p_code':c.lower()});ok('tracking hides names, streets, price',not any(x in json.dumps(t) for x in('A Dental','1 Main','Pat','5865550100','T. Boyd')) and 'price' not in t,json.dumps(t));ok('no such code',rpc('track_run',{'p_code':"x' or 1=1"}) is None)
  ok('driver starts and arrives',adv(c,'to_pickup',{'dur':900})=='' and adv(c,'at_pickup')=='');ok('signature needed','signature' in adv(c,'signed_out',{'name':'T','count':2}));ok('script in a signature refused','signature' in adv(c,'signed_out',{'name':'T','count':2,'sig':'M1 1"><script>alert(1)</script>'}));ok('signed out',adv(c,'signed_out',{'name':'T. Boyd','count':2,'sig':S})=='')
  ok('warm cooler refused','36 to 46' in adv(c,'secured',{'seal':'a1','locked':True,'temp':60}));ok('sealed',adv(c,'secured',{'seal':'a1','locked':True,'temp':39})=='');ok('can\'t cancel once signed',"can't be cancelled" in rpc('run_action',{'p_id':c,'p_act':'cancel'},dee))
  ok('problem holds the run',rpc('run_action',{'p_id':c,'p_act':'problem','p_text':'Flat tire'},dre)=='' and 'clear' in adv(c,'to_drop'));ok('driver can\'t clear it','Only dispatch' in rpc('run_action',{'p_id':c,'p_act':'clear'},dre));ok('dispatch clears it',rpc('run_action',{'p_id':c,'p_act':'clear'},dee)=='' and adv(c,'to_drop',{'dur':900})=='' and adv(c,'at_drop')=='')
  g={'seal':'A1','count':2,'temp':40,'name':'J. Ortiz','sig':S,'photo':'/img/cooler.webp'};ok('wrong seal refused',"doesn't match" in adv(c,'signed_in',{**g,'seal':'B2'}));ok('wrong count refused','We picked up 2' in adv(c,'signed_in',{**g,'count':1}));ok('photo from another run refused','photo' in adv(c,'signed_in',{**g,'photo':'CM-3PX8RD/x.jpg'}));ok('delivered and closed',adv(c,'signed_in',g)=='' and adv(c,'closed')=='')
  for s in('update run_events set note=\'x\'','delete from run_events','truncate run_events'):ok('log locked: '+s.split()[0],subprocess.run([*P,'-d','cm','-c',s],stderr=-3).returncode!=0)
  v2=rpc('create_run',{'p':RUN(service='vet',cold=True,clientId='shoreline')},dee);go=lambda t,d={}:adv(v2,t,d)
  ok('pet run reaches the door',adv(v2,'assigned',{'driverId':'monica','price':20},dee)=='' and all(adv(v2,t,d,mon)=='' for t,d in(('to_pickup',{}),('at_pickup',{}),('signed_out',{'name':'Tasha','count':1,'sig':S}),('secured',{'seal':'p9','locked':True,'temp':38}))) and "only return it" in adv(v2,'returned',{},mon) and adv(v2,'to_drop',{},mon)=='' and adv(v2,'at_drop',{},mon)=='')
  b_={'seal':'P9','count':1,'temp':39,'name':'Tasha','sig':S};ok('return needs the right seal, signature and cold',"doesn't match" in adv(v2,'returned',{**b_,'seal':'x'},mon) and 'signature' in adv(v2,'returned',{**b_,'sig':''},mon) and 'outside' in adv(v2,'returned',{**b_,'temp':70},mon));ok('returned to the clinic, and finished',adv(v2,'returned',b_,mon)=='' and 'finished' in adv(v2,'signed_in',{},mon))
  ok('last owner can\'t be removed',bad(call('/rest/v1/members?email=eq.talktoadventurefuel@gmail.com',None,own,'DELETE')))
  # ---------- the screens
  o.evaluate("location.hash='dispatch'");o.click('#tabs [data-k=board]');o.wait_for_timeout(7000);o.click(f'[data-act=open][data-id="{c}"]');o.wait_for_timeout(500);ok('log fingerprints match in the browser','Log checks out' in o.inner_text('#sheetin'));o.click('.x')
  v=page('/',390,844);ok('public site shows test bar',v.locator('.sample').count()==1);v.click('[data-act=request][data-lane=docs]');v.wait_for_timeout(1500)
  v.fill('#q-fromn','Web Dental');v.fill('#q-froms','1 Main');v.fill('#q-ton','Web Lab');v.fill('#q-tos','2 Oak');v.fill('#q-what','1 envelope');v.click('[data-act=qnext]');v.click('[data-act=qnext]');v.fill('#q-who','Pat');v.fill('#q-tel','5865550102');v.click('[data-act=qnext]');v.wait_for_timeout(900);w=v.inner_text('#sheetin .mono');ok('website visitor books a pickup',w.startswith('CM-'));v.click('#sheetin [data-act=track]');v.wait_for_timeout(900);ok('and can track it','WARREN' in v.inner_text('#app').upper() or 'CLINTON' in v.inner_text('#app').upper(),v.inner_text('#app')[:200]);shot(v,'track')
  o.wait_for_timeout(6500);ok('it shows up on dispatch by itself',o.locator(f'[data-act=assign][data-id="{w}"]').count()==1);o.click(f'[data-act=assign][data-id="{w}"]');o.fill('#a-price','35');o.click('[data-d=dre]');o.wait_for_timeout(1200)
  r=page('/app/',390,844);signin(r,'dre@example.com');ok('driver lands on runs','#driver' in r.url);ok('driver has no view switcher',not r.locator('select[data-ch=me]').is_visible());r.evaluate("location.hash='owner'");r.wait_for_timeout(400);ok('driver can\'t open owner page',r.locator('#tabs').is_hidden() and 'SALES' not in r.inner_text('#app').upper());r.evaluate("location.hash='driver'");r.wait_for_timeout(300)
  r.click(f'[data-act=run][data-id="{w}"]');shot(r,'driver')
  def sig():
    r.locator('#pad').scroll_into_view_if_needed();B=r.locator('#pad').bounding_box();r.mouse.move(B['x']+30,B['y']+50);r.mouse.down()
    for j in range(14):r.mouse.move(B['x']+40+j*15,B['y']+50+(j%2)*30)
    r.mouse.up()
  nx=lambda:(r.click('[data-act=next]'),r.wait_for_timeout(900));do=lambda:(r.click('#sheetin [data-act=dostep]'),r.wait_for_timeout(1000))
  nx();nx();nx();r.fill('#s-name','Pat');sig();do();nx();r.fill('#s-seal','77');r.check('#s-lock');do();nx();nx();nx();r.fill('#s-seal','77');r.fill('#s-name','Lee');sig();r.set_input_files('#s-photo','public/img/share.jpg');r.wait_for_timeout(1200);ok('photo uploads','Photo added' in r.inner_text('#s-ph'),r.inner_text('#s-ph'));do();nx()
  o.wait_for_timeout(6500);ok('driver finishes the run on the phone',o.locator(f'[data-act=open][data-id="{w}"]').count()==1);o.click(f'[data-act=open][data-id="{w}"]');o.wait_for_timeout(1500);ok('proof photo shows to dispatch',o.evaluate("[...document.querySelectorAll('#sheetin img')].some(i=>i.src.includes('/sign/proof/')&&i.naturalWidth>100)"));shot(o,'proof');o.click('.x')
  ph=call('/rest/v1/runs',who=dee);ph=[x for x in ph if x['id']==w][0]['doc']['photo'];ok('photo is private',all(bad(call('/storage/v1/object/sign/proof/'+ph,{'expiresIn':60},x)) for x in(ren,mon,stranger)))
  cu=page('/app/',390,844);signin(cu,'renee@example.com');ok('customer lands on account','BLUE HERON' in cu.inner_text('h1').upper());ok('customer sees no picker',not cu.locator('select[data-ch=acct]').is_visible());shot(cu,'customer');cu.click('[data-act=editclient]');cu.fill('#c-rules','Ring the bell');cu.click('[data-form=client] .cta');cu.wait_for_timeout(700);ok('customer updates own details','Ring the bell' in cu.inner_text('#app'))
  v=page('/apparel.html');v.click('.gear[data-k=lanyard]');v.click('[data-act=gadd]');v.click('[data-act=bag]');v.fill('#w-who','Sam');v.fill('#w-tel','5865550101');v.click('text=Send order');v.wait_for_timeout(900);ok('apparel order received','WE GOT IT' in v.inner_text('#sheetin').upper())
  v=page('/');v.fill('#p-biz','Web Biz');v.fill('#p-who','P');v.fill('#p-tel','5865550103');v.click('.pilot form .cta');v.wait_for_timeout(900);ok('pilot booking received','WE GOT IT' in v.inner_text('#sheetin').upper());L=json.dumps(call('/rest/v1/leads',who=dee));ok('both are in the CRM','Web Biz' in L and 'Sam, apparel' in L)
  o.click('#tabs [data-k=paper]');o.click('[data-act=paper][data-k=hipaa][data-s=now]');o.wait_for_timeout(600);v=page('/');ok('Paper updates the public site',v.inner_text('[data-paper=hipaa]')=='On file')
  o.evaluate("location.hash='owner'");o.click('#tabs [data-k=today]');o.click('[data-act=openclose]');o.wait_for_timeout(600);ok('closed means closed',"aren't taking" in rpc('create_run',{'p':RUN()}));o.click('[data-act=openclose]')
  sm=page('/app/');sm.click('[data-act=trysample]');sm.wait_for_timeout(1200);sm.click('a[href="#dispatch"]');sm.wait_for_timeout(400);ok('sample still works on its own',sm.locator('.item').count()>3 and 'made up' in sm.inner_text('.sample'))
  st=page('/app/');signin(st,'stranger@example.com');ok('unlisted login gets nowhere','ALMOST THERE' in st.inner_text('h1').upper());b.close()
finally:sv.kill()
print('\n'+('ALL GOOD' if not er else 'PROBLEMS:\n'+'\n'.join(er)));sys.exit(bool(er))
