"""Run the exact packaged frontend with isolated, synthetic local storage."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import json
import os

root = Path(__file__).resolve().parent
out = root / 'out'
if not os.getenv('PLAYWRIGHT_BROWSERS_PATH') and (Path.home()/'AppData/Local/ms-playwright').exists():
    os.environ['PLAYWRIGHT_BROWSERS_PATH'] = str(Path.home()/'AppData/Local/ms-playwright')

with sync_playwright() as engine:
    browser = engine.chromium.launch()
    page = browser.new_page(viewport={'width': 440, 'height': 620}, color_scheme='dark')
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def route(req):
        path = req.request.url.removeprefix('https://test.invalid/')
        if path == '' or path.startswith('assets/'):
            req.fulfill(path=out / (path or 'index.html'))
        else:
            req.abort()

    page.route('**/*', route)
    page.set_default_timeout(10000)
    def open_panel():
        page.goto('https://test.invalid/')
        page.locator('.cloud-slit-content').press('Enter')
        page.get_by_title('固定卡片').click()
        expect(page.get_by_label('添加待办', exact=True)).to_be_visible()

    def store():
        return json.loads(page.evaluate("localStorage.getItem('fluid_cloud_store_v1')"))

    def choose(name):
        button = page.locator('nav').get_by_role('button', name=name, exact=True)
        button.click()
        expect(button).to_have_attribute('aria-pressed', 'true')

    def add(title):
        entry = page.get_by_label('添加待办', exact=True)
        entry.fill(title)
        entry.press('Enter')
        expect(page.locator('.task-title', has_text=title)).to_be_visible()

    def screenshot(name):
        page.wait_for_timeout(420)
        page.locator('.cloud-panel').screenshot(path=out / name)

    open_panel()
    cats = [('核心', 'core', '写完项目提案'), ('紧急', 'urgent', '回复客户邮件'),
            ('日常', 'habit', '午后散步'), ('杂项', 'misc', '取快递')]
    expect(page.locator('nav button')).to_have_text(['全部'] + [c[0] for c in cats])
    dropdown = page.get_by_label('新增任务分类')
    expect(dropdown).to_have_value('core')
    for name, key, title in cats:
        choose(name)
        expect(dropdown).to_have_value(key)
        add(title)
        expect(page.locator('.task-category')).to_have_text([name])
        assert store()['todos'][0]['cat'] == key
    choose('全部')
    expect(page.locator('.task-title')).to_have_count(4)
    screenshot('preview.png')
    open_panel()
    expect(page.locator('.task-category')).to_have_text(['杂项','日常','紧急','核心'])
    choose('日常')
    dropdown.select_option('urgent')
    expect(page.locator('.task-title')).to_have_text(['回复客户邮件'])
    add('确认截止日期')
    page.get_by_title('确认截止日期', exact=True).dblclick()
    editor = page.get_by_label('任务分类', exact=True)
    editor.select_option('misc')
    page.get_by_role('button', name='取消', exact=True).click()
    expect(page.locator('.task-title')).to_have_count(2)
    page.get_by_title('确认截止日期', exact=True).click(button='right')
    editor.select_option('core')
    page.get_by_role('button', name='保存', exact=True).click()
    expect(page.locator('nav button[aria-pressed=true]')).to_have_text('核心')
    expect(page.locator('.task-title')).to_have_count(2)
    page.get_by_label('完成待办：确认截止日期', exact=True).click()
    expect(page.locator('.task-title')).to_have_count(1)
    page.get_by_text('查看已完成', exact=False).click()
    expect(page.locator('.finished')).to_have_text('确认截止日期')
    assert store()['history'][-1]['cat'] == 'core'
    choose('紧急')
    expect(page.locator('.finished')).to_have_count(0)
    choose('全部')
    page.get_by_label('撤销完成：确认截止日期', exact=True).click()
    expect(page.locator('.task-title')).to_have_count(5)
    open_panel()
    assert store()['todos'][0]['cat'] == 'core'
    assert not store()['todos'][0]['completed']
    page.evaluate("""() => {
      const key = 'fluid_cloud_store_v1', data = JSON.parse(localStorage.getItem(key))
      data.settings.categories[1].name = '每日习惯'
      data.settings.categories[1].color = '#008877'
      data.settings.compact = true
      data.skin = 'light-cloud'
      data.settings.followSystem = false
      localStorage.setItem(key, JSON.stringify(data))
    }""")
    open_panel()
    choose('每日习惯')
    expect(page.locator('.task-category')).to_have_text(['每日习惯'])
    expect(page.locator('.check span')).to_have_css('border-top-color', 'rgb(0, 136, 119)')
    choose('全部')
    assert page.locator('nav').evaluate('(el) => el.scrollWidth <= el.clientWidth')
    screenshot('light.png')
    assert not errors, errors
    print('Category UI, persistence and legacy settings passed.')
    browser.close()
