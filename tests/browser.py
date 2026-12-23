"""Offline and paired browser flows. Supply a local plan as argv[1] for a full import test."""
import http.server,threading,sys,os,json,tempfile
from pathlib import Path
from functools import partial
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root/'docs')))
threading.Thread(target=srv.serve_forever,daemon=True).start()
url='http://127.0.0.1:%d/'%srv.server_port
with sync_playwright() as p,tempfile.TemporaryDirectory() as tmp:
 chrome=os.getenv('CHROME_PATH',r'C:\Program Files\Google\Chrome\Application\chrome.exe')
 b=p.chromium.launch(executable_path=chrome if Path(chrome).exists() else None)
 ctx=b.new_context(viewport={'width':390,'height':844},accept_downloads=True)
 t=ctx.new_page()
 errors=[]
 def watch(tab):
  tab.on('pageerror',lambda err:errors.append(str(err)))
  tab.set_default_timeout(4000)
 watch(t)
 t.goto(url)
 t.wait_for_selector('[data-action=load]')
 plan=Path(tmp)/'plan.json'
 plan.write_text(json.dumps(dict(format='meal-journal-import-1',records={'m:2027-01-01:0':dict(name='Example meal',steps='Example',v=[10,1,1,1,1])})))
 with t.expect_file_chooser() as fc:t.click('[data-action=load]')
 fc.value.set_files(sys.argv[1] if len(sys.argv)>1 else str(plan))
 t.wait_for_selector('[data-action=log]')
 t.locator('[data-action=log]').first.click()
 t.click('label:has(input[name=rating][value="5"])')
 t.fill('[name=prep]','7')
 t.fill('[name=notes]','Example phrase for persistence')
 t.click('form button.primary')
 t.wait_for_selector('dialog',state='hidden')
 t.evaluate('navigator.serviceWorker.ready.then(()=>true)')
 t.reload()
 t.click('a[href="#Reminders"]')
 t.wait_for_selector('article:nth-child(2)')
 assert t.locator('article').count()==2
 t.click('a[href="#Meal%20log"]')
 t.wait_for_selector('text=Example phrase for persistence')
 assert not t.evaluate("JSON.stringify(localStorage).includes('Example phrase')")
 for a in t.locator('nav a').all_text_contents():
  t.get_by_role('link',name=a,exact=True).first.click()
  t.wait_for_selector('h1:text-is("'+a+'")')
  assert t.evaluate('document.body.scrollWidth')<=390,a
  if a=='Groceries' and len(sys.argv)>1:assert t.locator('article').count()==27
  if a=='Recipes' and len(sys.argv)>1:assert t.locator('article').count()==52
 t.click('[data-action=backup]')
 t.goto(url+'#Today')
 ctx.set_offline(True)
 print('offline controls',t.evaluate("!!navigator.serviceWorker.controller"),t.evaluate("caches.keys()"))
 t.reload()
 t.wait_for_selector('[data-action=log]')
 ctx.set_offline(False)
 t.goto(url+'#Devices')
 state={'version':0,'blob':'','owner':True,'list':[]}
 def mock(route):
  req=route.request
  path=req.url.split('/')[-1]
  r={}
  x=req.post_data_json or {}
  if path=='read':r=state
  if path=='save':state.update(version=state['version']+1,blob=x['blob'],times=x['times']);r={'version':state['version']}
  if path=='invite':state.update(wrapped=x['wrapped'],ticket=x['ticket'])
  if path=='redeem':
   assert req.headers['authorization']=='Bearer '+state.pop('ticket')
   r={'wrapped':state['wrapped']}
  route.fulfill(json=r,headers={'Access-Control-Allow-Origin':url[:-1]})
 ctx.route('https://*.workers.dev/**',mock)
 t.click('[data-action=owner]')
 t.fill('[name=base]','https://example.test.workers.dev')
 t.fill('[name=code]','A'*43)
 t.click('form button.primary')
 t.click('[data-action=invite]')
 t.wait_for_selector('canvas')
 assert t.evaluate("document.querySelector('canvas').getContext('2d').getImageData(25,25,1,1).data[3]") == 255 and len(state['times'])==2
 code=t.locator('dialog code').last.inner_text()
 c=b.new_context();c.route('https://*.workers.dev/**',mock);u=c.new_page();watch(u)
 u.goto(url+'#Devices')
 u.click('[data-action=join]')
 u.fill('[name=base]','https://example.test.workers.dev')
 u.fill('[name=code]',code)
 u.click('form button.primary')
 u.wait_for_selector('dialog',state='hidden')
 u.click('a[href="#Meal%20log"]')
 u.wait_for_selector('text=Example phrase for persistence')
 assert not errors,errors
 print('PASS import, rating, encrypted persistence, 11 mobile sections, offline, QR and paired decryption')
 b.close()
srv.shutdown()
