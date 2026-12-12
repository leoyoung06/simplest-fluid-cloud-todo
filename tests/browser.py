from playwright.sync_api import sync_playwright
from pathlib import Path
import json, os
def test_flow(pw,run):
 b=pw.chromium.launch(executable_path=os.getenv("CHROME_PATH",r"C:\Program Files\Google\Chrome\Application\chrome.exe"),args=['--disable-background-networking'])
 p=b.new_page(viewport={'width':440,'height':620})
 p.set_default_timeout(6000)
 errors=[]
 p.on("pageerror",lambda e: errors.append(str(e)))
 p.route('**/*', lambda r:r.fulfill(path=Path('dist')/(r.request.url.split('test.local/')[-1] or 'index.html')) if r.request.url.startswith('http://test.local/') else r.abort())
 p.add_init_script('''{const Native=Date;const origin=Native.now();const base=new Native(2026,11,12,12).getTime();window.Date=class extends Native{static now(){return base+Native.now()-origin} constructor(...args){super(...(args.length?args:[Date.now()]))}}}''')
 p.goto('http://test.local/')

 loc=p.locator
 def txt(v):return p.get_by_text(v,exact=True).first
 def btn(v):return p.get_by_title(v,exact=True).first
 def data():return json.loads(p.evaluate("localStorage.getItem('fluid_cloud_store_v1')"))
 def shot():
  p.wait_for_timeout(380)
  assert not errors,errors
  assert loc(".cloud-panel-content").evaluate("e=>e.scrollWidth<=e.clientWidth+1"),"Horizontal overflow"
 loc('.cloud-slit-content').click()
 p.wait_for_timeout(550)
 btn('固定卡片').click()

 if run==0:
  shot()
  txt("紧急").click()
  field=loc('.entry input')
  def add(s):
   field.fill(s)
   field.press("Enter")
   p.wait_for_timeout(180)
  add("提交年度方案")
  assert data()["todos"][0]["cat"]=="urgent"
  txt("提交年度方案").dblclick()
  shot()
  p.get_by_label("编辑任务").fill("提交方案")
  txt("置顶").click()
  txt("保存").click()
  assert data()["todos"][0]["pinned"]
  txt("提交方案").click(button="right")
  txt("删除任务").click()
  txt("撤销").click()
  assert data()["todos"][0]["title"]=="提交方案"
  loc(".row .check").first.click()
  add("明天下午三点开会")
  txt("日程").click()
  shot()
  btn("加到今日待办").click()
  assert btn("已加入").is_disabled()
  txt("周报").click()
  shot()
  txt("月").click()
  shot()
  btn("设置").click()
  shot()
  loc(".settings select").first.select_option("light-cloud")
  txt("待办").click()
  txt("全部").click()
  shot()
  print("MAIN FLOW OK")

 elif run==1:
  btn("设置").click()
  txt("50 / 10 分钟").click()
  p.get_by_label("休息结束自动开始专注").uncheck()
  p.get_by_label("锁屏或睡眠时暂停").uncheck()
  txt("待办").click()
  txt("开始").click()
  loc(".row .check").first.click()
  p.evaluate("() => {const now=Date.now; Date.now=()=>now()+3000100}")
  p.wait_for_timeout(900)
  shot()
  s=data()
  print(s["focusLogs"])
  assert s['focusLogs'][0]['byCategory']['core']==50
  assert s['history'][0]['title']=='完成今日核心任务'
  p.evaluate("() => {const now=Date.now; Date.now=()=>now()+600100}")
  p.wait_for_timeout(900)
  assert loc(".clock").inner_text()=="50:00"
  txt("周报").click()
  shot()
  txt("日程").click()
  txt("明天").click()
  loc(".schedule-title").fill("外出")
  btn("添加日程").click()
  loc(".schedule-event .task-title").first.click()
  loc(".schedule-title").fill("会议")
  btn("保存日程").click()
  assert data()['schedules'][0]['title']=="会议"
  txt("待办").click()
  loc(".row .task-title").first.click(button="right")
  txt("明天").click()
  txt("保存").click()
  assert data()['schedules'][-1]['auto']
  print('TIMER / SCHEDULE OK')

 elif run==2:
  rows=loc(".row")
  rows.nth(0).drag_to(rows.nth(2))
  print([r["id"] for r in data()['todos']])
  assert data()['todos'][2]["id"]==1
  btn("收集箱").click()
  field=loc(".entry input")
  field.fill("临时想法")
  field.press("Enter")
  assert data()["todos"][0]["inbox"]
  txt("全部").click()
  txt("日程").click()
  loc(".schedule-title").fill("提醒测试")
  date=p.evaluate("()=>{let d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}")
  loc("input[type=date]").fill(date)
  time=p.evaluate("()=>new Date().toTimeString().slice(0,5)")
  loc("input[type=time]").fill(time)
  btn("添加日程").click()
  loc(".banner").get_by_text("稍后 5 分").click()
  assert data()["schedules"][0]["snooze"]>0
  btn("设置").click()
  with p.expect_download() as di:txt("导出备份").click()
  storefile=di.value.path()
  assert json.loads(storefile.read_text())==data()
  loc("input[type=file]").set_input_files({"name":"invalid.json","mimeType":"application/json","buffer":b"{}"})
  assert "无效" in loc(".toast").inner_text()
  loc("input[type=file]").set_input_files({"name":"ok.json","mimeType":"application/json","buffer":storefile.read_bytes()})
  txt("备份并恢复").click()
  p.wait_for_timeout(500)
  assert data()['todos'][0]['title']=='临时想法'
  p.reload()
  p.wait_for_timeout(650)
  p.mouse.move(220,3)
  p.wait_for_timeout(800)
  print("preview",loc(".cloud-compact").bounding_box())
  assert loc(".cloud-compact").bounding_box()["height"]>40
  loc(".cloud-break-content").click()
  p.wait_for_timeout(450)
  shot()
  print("REMINDER / DRAG / INBOX / BACKUP / PREVIEW OK")
 assert not errors,errors
 b.close()

if __name__=="__main__":
 with sync_playwright() as pw:
  for run in range(3): test_flow(pw,run)
