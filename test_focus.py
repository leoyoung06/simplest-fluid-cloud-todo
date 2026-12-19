"""End-to-end tests with a disposable browser profile and synthetic local data."""
import datetime
import json
from pathlib import Path
from zipfile import ZipFile

from openpyxl import load_workbook
from playwright.sync_api import sync_playwright

OUT = Path('out')
KEY = 'fluid_cloud_store_v1'
errors = []

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={'width': 392, 'height': 560}, timezone_id='Asia/Shanghai')
    page.set_default_timeout(3500)
    page.on('pageerror', lambda e: (print(e.stack), errors.append(e.stack)))
    page.on('console', lambda m: print(m.text[:250]) if m.type == 'error' else None)
    page.route('http://localhost/**', lambda route: route.fulfill(
        path=OUT / (route.request.url[17:] or 'index.html')))
    page.clock.install(time=datetime.datetime.fromisoformat('2026-12-19T12:00:00+08:00'))
    page.goto('http://localhost/')
    panel = page.locator('.cloud-panel-content')

    def btn(name):
        return panel.get_by_role('button', name=name, exact=True)

    def click(name):
        btn(name).click()

    def field(name):
        return panel.get_by_label(name, exact=True)

    def state():
        return json.loads(page.evaluate('localStorage.getItem("'+KEY+'")'))

    def snap(name):
        page.wait_for_timeout(320)
        assert not errors, errors
        assert panel.evaluate('p=>p.scrollWidth<=p.clientWidth && p.scrollHeight<=p.clientHeight+1'), name
        page.screenshot(path=OUT/(name+'.png'), omit_background=True)

    def open_panel():
        page.mouse.move(196, 3)
        page.wait_for_timeout(500)
        page.mouse.click(196, 15)
        page.wait_for_timeout(480)
        assert not errors, errors
        panel.get_by_title('固定面板').click()

    def add(title):
        field('添加待办').fill(title)
        field('添加待办').press('Enter')
        page.wait_for_timeout(100)

    def download(ext):
        with page.expect_download() as dl:
            click('导出 '+('Excel' if ext == 'xlsx' else 'Markdown'))
        path = OUT/('test.'+ext)
        dl.value.save_as(path)
        return path

    open_panel()
    for cat, title in [('杂项','取快递'),('日常','晚饭后散步'),('紧急','确认小组汇报时间'),('核心','读完论文第三节')]:
        click(cat)
        add(title)
    click('全部')
    page.wait_for_timeout(160)
    panel.get_by_title('读完论文第三节',exact=True).click()
    field('重复').select_option('每天')
    click('保存')
    assert state()['todos'][0]['repeat']=='每天'
    click('安排')
    field('任务名称').fill('明天的讨论会')
    field('日期').fill('2026-12-20')
    field('提醒时间').fill('09:00')
    click('保存')
    assert len(state()['todos']) == 4
    click('日程')
    snap('agenda')
    click('明天的讨论会')
    field('日期').fill('2026-12-19')
    field('提醒时间').fill('12:04')
    field('任务名称').fill('讨论会')
    click('保存')
    click('待办')
    assert len(state()['todos'])==5 and not state()['schedules']
    click('专注读完论文第三节')
    page.mouse.move(15,20)
    snap('todo')
    click('开始')
    page.clock.fast_forward(19000)
    snap('focus')
    assert not btn('日程').is_visible()
    click('暂停')
    first = state()['focusLogs'][0]['tails']['core']
    assert 19 <= first <= 23, first
    page.clock.fast_forward(12000)
    click('继续')
    page.clock.fast_forward(10000)
    click('完成')
    total = state()['focusLogs'][0]['tails']['core']
    assert 9 <= total-first <= 12, (first,total)
    assert len(state()['schedules']) == 1
    click('结束本轮')
    click('周报')
    snap('weekly')
    path = download('xlsx')
    assert ZipFile(path).testzip() is None
    rows = list(load_workbook(path).active.values)
    assert ('核心',total,'100%',None) in rows, rows
    assert '读完论文第三节' in download('md').read_text('utf8')
    click('日程')
    assert panel.get_by_text('2026-12-20',exact=True).is_visible()
    click('待办')
    click('已完成 · 1')
    click('恢复读完论文第三节')
    assert not state()['schedules']
    click('随手记')
    field('随手记正文').fill('整理笔记\n第二段')
    click('移至待办')
    assert state()['todos'][0]['note']=='整理笔记\n第二段'
    click('待办')
    panel.get_by_title('整理笔记',exact=True).click()
    click('删除')
    click('撤销')
    assert state()['todos'][0]['title']=='整理笔记'
    click('更多')
    panel.get_by_text('任务分类',exact=True).click()
    field('核心分类名称').fill('科研')
    click('保存分类')
    panel.get_by_text('导出与恢复',exact=True).click()
    with page.expect_download() as dl:
        click('导出完整备份')
    dl.value.save_as(OUT/'backup.json')
    original = json.loads((OUT/'backup.json').read_text('utf8'))
    assert original['settings']['categories'][0]['name']=='科研'
    click('待办')
    add('临时测试')
    click('更多')
    panel.get_by_text('导出与恢复',exact=True).click()
    panel.locator('[type=file]').set_input_files(OUT/'backup.json')
    click('备份并恢复')
    page.wait_for_timeout(250)
    assert state()['todos']==original['todos']
    page.reload()
    open_panel()
    assert btn('科研').is_visible()
    page.clock.fast_forward(241000)
    page.wait_for_timeout(250)
    assert next(t for t in state()['todos'] if t['title']=='讨论会')['reminded']
    click('完成读完论文第三节')
    page.clock.fast_forward(86400000)
    page.wait_for_timeout(300)
    stored = state()
    assert stored['lastLogicalDate']=='2026-12-20'
    assert len([t for t in stored['todos'] if t['title']=='读完论文第三节' and not t['completed']])==1
    assert any(t['carriedOver'] for t in stored['todos'])
    assert not errors,errors
    # Simulate the Tauri event bridge without connecting to a native store.
    page.add_init_script("""(()=>{
      let id=0
      const calls={},listeners={}
      window.__TAURI_EVENT_PLUGIN_INTERNALS__={unregisterListener(){}}
      window.__TAURI_INTERNALS__={
        transformCallback(cb){calls[++id]=cb;return id},
        async invoke(cmd,args){
          if(cmd==='plugin:event|listen')listeners[args.event]=calls[args.handler]
          if(cmd==='take_open_request'){const k=window.openMode;window.openMode=0;return k}
          if(cmd==='load_store')return null
          if(cmd==='is_fullscreen_hidden')return false
        }
      }
      window.trigger=mode=>{window.openMode=mode;listeners['open-cloud']({payload:null})}
    })()""")
    page.reload()
    page.wait_for_timeout(550)
    page.evaluate('window.trigger(2)')
    field('稍后处理').fill('先记下这条想法')
    field('稍后处理').press('Enter')
    page.wait_for_timeout(480)
    assert state()['notes'][0]['text']=='先记下这条想法'
    assert not page.locator('.state-expanded').count()
    page.evaluate('window.trigger(1)')
    add('快捷添加')
    assert state()['todos'][0]['title']=='快捷添加'
    panel.get_by_title('固定面板').click()
    click('开始')
    page.clock.fast_forward(6000)
    page.evaluate('window.trigger(2)')
    field('稍后处理').fill('计时不打断')
    field('稍后处理').press('Enter')
    page.wait_for_timeout(550)
    assert state()['notes'][0]['text']=='计时不打断'
    assert '快捷添加' in page.locator('.cloud-break-content').inner_text()
    page.mouse.move(196,16)
    page.wait_for_timeout(410)
    page.mouse.click(196,16)
    page.wait_for_timeout(410)
    click('暂停')
    click('结束本轮')
    assert not errors,errors
    # A full minute must be counted once even at the natural rest transition.
    page.evaluate("""()=>{
      const key='fluid_cloud_store_v1', data=JSON.parse(localStorage.getItem(key))
      data.settings.focus=1
      data.settings.rest=1
      data.autoCycle=false
      data.focusLogs=[]
      data.sessions=[]
      localStorage.setItem(key,JSON.stringify(data))
    }""")
    page.reload()
    open_panel()
    panel.get_by_title('切换到自由专注').click()
    click('开始')
    for _ in range(4):
        page.clock.fast_forward(15000)
        page.wait_for_timeout(120)
    snap('rest')
    log=state()['focusLogs'][0]
    assert log['minutes']==log['free']==log['sessions']==1,log
    assert len(state()['sessions'])==1
    for _ in range(4):
        page.clock.fast_forward(15000)
        page.wait_for_timeout(120)
    assert btn('开始').is_visible()
    assert state()['focusLogs'][0]==log
    assert not errors,errors
    browser.close()
    print('PASS · full cycle, rest, quick capture, tasks, agenda, partial focus, weekly exports, notes, restore, reminders, recurrence')
