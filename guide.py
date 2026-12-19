"""Generate a portable local guide using the synthetic Chromium test screenshots."""
from pathlib import Path
from base64 import b64encode
from html import escape

out = Path("out")
html = """<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>流体云 1.4.0 · 使用图解</title>
<style>
*{box-sizing:border-box}body{margin:40px auto;padding:0 20px;max-width:920px;font:16px/1.8 "Microsoft YaHei",sans-serif;background:#f3f6fb;color:#17243b}
h1,h2{line-height:1.3}h1{font-size:30px}h2{font-size:20px;margin:30px 0 8px}p{margin:8px 0 16px}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:16px}
section{padding:14px;border-radius:16px;background:white;break-inside:avoid}
section h2{margin:4px 0 12px}img{width:100%;object-fit:cover;object-position:top;display:block}
@media print{body{margin:0;font-size:10pt}main{grid-template-columns:1fr 1fr}main+article{break-before:page}}
</style><h1>流体云 1.4.0 · 专注版</h1>
<p>先在旧版导出备份并从托盘退出。两版共用存档。以下截图使用示例任务。</p><main>"""
for key, title, height in [
    ("todo","01　选一件事开始",460),("focus","02　专注时收起清单",275),
    ("agenda","03　安排时间与重复",395),("weekly","04　回顾一周并导出",400)
]:
    data=b64encode((out/(key+".png")).read_bytes()).decode()
    html+=f'<section><h2>{title}</h2><img alt="{title}" style="aspect-ratio:392/{height}" src="data:image/png;base64,{data}"></section>'
html+='</main><article>'
for line in Path('使用说明.md').read_text('utf8').splitlines()[1:]:
    if not line: continue
    tag='h2' if line.startswith('### ') else 'p'
    html+=f'<{tag}>{escape(line.removeprefix("### "))}</{tag}>'
(out/'使用图解.html').write_text(html+'</article></html>',encoding='utf8')
