"""Local smoke test. Run from the repo root: python3 tests/check.py [screenshot-folder]"""
import subprocess,sys,time
from playwright.sync_api import sync_playwright
out=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen([sys.executable,'-m','http.server','8150','-d','public'],stdout=-3,stderr=-3);time.sleep(1);U='http://localhost:8150';er=[]
def ok(n,v):print('ok  ' if v else 'FAIL',n);er.extend([] if v else [n])
try:
 with sync_playwright() as p:
  b=p.chromium.launch()
  def ctx(w=1280,h=850,sample=False):
    c=b.new_context(viewport={'width':w,'height':h});c.route('**/*',lambda r:r.continue_() if 'localhost' in r.request.url or r.request.url.startswith('blob:') else r.abort())
    if sample:c.route('**/js/config.js',lambda r:r.fulfill(body="const CONFIG={email:'',phone:''};",content_type='text/javascript'))
    return c
  def page(c,u):
    q=c.new_page();q.on('pageerror',lambda e:er.append('js: '+str(e)));q.on('response',lambda r:er.append(f'{r.status} {r.url}') if r.status>=400 else 0);q.goto(U+u);q.wait_for_timeout(600);return q
  for w in(390,820,1280):
    c=ctx(w)
    for u in('/','/apparel.html','/privacy.html','/terms.html','/accessibility.html','/404.html','/app/','/app/#track/CM-7K4Q2M','/app/#owner','/app/#dispatch','/app/#account','/app/#driver'):
      q=page(c,u);q.evaluate("document.querySelectorAll('img').forEach(i=>i.loading='eager')");
      if u=='/':q.evaluate("document.querySelector('#how').scrollIntoView()")
      q.wait_for_timeout(500);W=q.evaluate('document.documentElement.scrollWidth');br=q.evaluate("[...document.images].filter(i=>i.offsetParent&&i.complete&&!i.naturalWidth).length")
      ok(f'{w} {u} fits, images load',W<=w and not br)
      if out:q.evaluate('scrollTo(0,0)');q.screenshot(path=f"{out}/{w}{u.replace('/','_').replace('#','')}.png",full_page=True)
      q.close()
    c.close()
  c=ctx(sample=True);q=page(c,'/')
  for h in q.evaluate("[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href'))"):
    if h.startswith('/#') or h.startswith('#'):ok('link '+h,q.evaluate(f"!!document.getElementById('{h.split('#')[1]}')")) if not q.evaluate(f"!!document.getElementById('{h.split('#')[1]}')") else 0
  # sample run on the homepage
  q.evaluate("document.querySelector('#how').scrollIntoView()");q.wait_for_selector('#phone .ph');q.click('[data-act=dnext]');ok('demo needs proof','photo and the signature' in q.inner_text('#phone .err'))
  q.set_input_files('#d-photo','public/img/cooler.webp');q.click('[data-act=dsign]');B=q.locator('#pad').bounding_box();q.mouse.move(B['x']+40,B['y']+60);q.mouse.down()
  for i in range(8):q.mouse.move(B['x']+50+i*20,B['y']+60+(i%2)*40)
  q.mouse.up();q.click('[data-act=dsigned]');q.click('[data-act=dnext]');ok('demo delivers','DELIVERED' in q.inner_text('.ph h3').upper())
  # pilot form lands in the sample CRM
  q.fill('#p-biz','Test Dental');q.fill('#p-who','Pat T');q.fill('#p-tel','586-555-0100');q.click('.pilot form .cta');ok('pilot says sample','nobody at Cargo+Med got this' in q.inner_text('#sheetin'))
  q.click('#sheetin a');q.wait_for_timeout(900);ok('pilot in CRM',q.locator('text=Test Dental').count()>0)
  # apparel order lands in the sample CRM
  q.goto(U+'/apparel.html');q.wait_for_timeout(400);q.click('.gear[data-k=hoodie]');q.click('[data-act=gadd]');ok('size required',q.inner_text('#g-err')=='Pick a size first.');q.click('#g-sz [data-k=L]');q.click('[data-act=gadd]');q.reload();q.wait_for_timeout(300);q.click('[data-act=bag]');q.fill('#w-who','Sam R');q.fill('#w-tel','5865550101');q.click('text=Send order');q.click('#sheetin a');q.wait_for_timeout(900);ok('apparel in CRM',q.locator('text=Sam R, apparel').count()>0)
  # whole delivery, customer to dispatch to driver, in separate tabs
  q.goto(U+'/');q.click('[data-act=request][data-lane=docs]');q.wait_for_url('**/app/**');q.wait_for_selector('#q-what')
  q.fill('#q-fromn','Test Dental');q.fill('#q-froms','1 Main St');q.fill('#q-ton','Test Lab');q.fill('#q-tos','2 Oak St');q.fill('#q-what','1 envelope');q.click('[data-act=qnext]');q.click('[data-act=qnext]');q.fill('#q-who','Pat');q.fill('#q-tel','5865550102');q.click('[data-act=qnext]');q.wait_for_timeout(300);code=q.inner_text('#sheetin .mono');ok('tracking code '+code,code.startswith('CM-'))
  d=page(c,'/app/#dispatch');d.click(f'[data-act=assign][data-id="{code}"]');d.fill('#a-price','30');d.click('[data-act=doassign]:not([disabled]) >> nth=0');d.wait_for_timeout(500)
  ok('dispatch and customer tabs in sync',q.evaluate(f"DB.runs['{code}'].status")=='assigned')
  name=d.evaluate(f"DB.runs['{code}'].driverId");r=page(c,'/app/#driver');r.select_option('[data-ch=me]',name);r.wait_for_timeout(200);r.click(f'[data-act=run][data-id="{code}"]')
  for i in range(12):
    st=r.evaluate(f"DB.runs['{code}'].status")
    if st=='closed':break
    r.click('[data-act=next]');r.wait_for_timeout(250)
    if r.evaluate("document.querySelector('#sheet').open"):
      for i_,v in(('#s-name','Kim L'),('#s-seal','9001')):
        if r.locator(i_).count():r.fill(i_,v)
      if r.locator('#s-lock').count():r.check('#s-lock')
      if r.locator('#pad').count():
        r.locator('#pad').scroll_into_view_if_needed();B=r.locator('#pad').bounding_box();r.mouse.move(B['x']+30,B['y']+50);r.mouse.down()
        for j in range(14):r.mouse.move(B['x']+40+j*15,B['y']+50+(j%2)*30)
        r.mouse.up()
      if r.locator('[data-act=samplephoto]').count():r.click('[data-act=samplephoto]')
      r.click('#sheetin [data-act=dostep]');r.wait_for_timeout(300)
      if r.evaluate("document.querySelector('#sheet').open") and r.locator('#s-err').count():print('   ',r.inner_text('#s-err'))
  ok('driver closes the run',r.evaluate(f"DB.runs['{code}'].status")=='closed');ok('log intact',r.evaluate(f"logIntact(DB.runs['{code}'])"))
  q.reload();q.wait_for_timeout(700);ok('survives reload',q.evaluate(f"DB.runs['{code}']?.status")=='closed')
  d.reload();d.wait_for_timeout(600);d.click('[data-act=assign][data-id="CM-4VET7K"]');d.fill('#a-price','20');d.click('[data-d=monica]');d.wait_for_timeout(400);r.reload();r.wait_for_timeout(600);r.select_option('[data-ch=me]','monica');r.wait_for_timeout(200);r.click('[data-act=run][data-id="CM-4VET7K"]')
  def pen():
    r.locator('#pad').scroll_into_view_if_needed();B=r.locator('#pad').bounding_box();r.mouse.move(B['x']+30,B['y']+50);r.mouse.down()
    for j in range(14):r.mouse.move(B['x']+40+j*15,B['y']+50+(j%2)*30)
    r.mouse.up()
  nx=lambda:(r.click('[data-act=next] >> nth=0'),r.wait_for_timeout(300));do=lambda:(r.click('#sheetin [data-act=dostep]'),r.wait_for_timeout(400))
  nx();nx();nx();r.fill('#s-name','Tasha');pen();do();nx();r.fill('#s-seal','P9');r.fill('#s-temp','38');r.check('#s-lock');do();nx();nx()
  if out:r.set_viewport_size({'width':390,'height':844});r.screenshot(path=f'{out}/return.png',full_page=True)
  r.click('[data-to=returned]');r.fill('#s-seal','P9');r.fill('#s-temp','39');r.fill('#s-name','Tasha');pen();do();ok('pet prescription returned to the clinic',r.evaluate("DB.runs['CM-4VET7K'].status")=='returned')
  d.reload();d.wait_for_timeout(600);ok('dispatch sees the return','RETURNED TO SENDER' in d.inner_text('#app').upper())
  q.goto(U+'/app/#owner/sales');q.wait_for_timeout(700)
  with q.expect_download() as dl:q.click('[data-act=csv]')
  ok('sales file downloads',dl.value.suggested_filename.endswith('.csv'))
  # live mode: real config: forms open an email
  c=ctx(390,844);q=page(c,'/');ok('live hides sample banner',not q.locator('.sample').count());ok('live shows contact','586-257-6518' in q.inner_text('#contact'))
  q.click('.hero [data-act=request]');[q.fill(i,v) for i,v in(('#r-from','A'),('#r-to','B'),('#r-when','now'),('#r-who','Pat'),('#r-tel','5865550100'))];q.click('#sheetin .cta');ok('live request opens email','ONE MORE TAP' in q.inner_text('#sheetin').upper())
  q=page(c,'/apparel.html');q.click('.gear[data-k=lanyard]');q.click('[data-act=gadd]');q.click('[data-act=bag]');q.fill('#w-who','Pat');q.fill('#w-tel','5865550100');q.click('text=Send order');ok('live apparel opens email','ONE MORE TAP' in q.inner_text('#sheetin').upper())
  q=page(c,'/');q.fill('#p-biz','T');q.fill('#p-who','P');q.fill('#p-tel','5865550100');q.click('.pilot form .cta');ok('live pilot opens email','talktoadventurefuel@gmail.com' in q.inner_text('#sheetin'))
  b.close()
finally:sv.kill()
print('\n'+('ALL GOOD' if not er else 'PROBLEMS:\n'+'\n'.join(er)));sys.exit(bool(er))
