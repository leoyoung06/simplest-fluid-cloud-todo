// A single-sheet XLSX with inline strings. User text is never a formula.
function workbook(rows) {
  const ns='http://schemas.openxmlformats.org/'
  const rel=ns+'officeDocument/2006/relationships'
  const links=(type,target)=>'<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/'+type+'" Target="'+target+'"/></Relationships>'
  const main=ns+'spreadsheetml/2006/main'
  const type='application/vnd.openxmlformats-officedocument.spreadsheetml.'
  const escape=x=>String(x).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  const files={
    '[Content_Types].xml':'<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="'+type+'sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="'+type+'worksheet+xml"/></Types>',
    '_rels/.rels':links('officeDocument','xl/workbook.xml'),
    'xl/workbook.xml':'<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets><sheet name="流体云" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':links('worksheet','worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml':'<worksheet xmlns="'+main+'"><cols><col min="1" max="5" width="23" customWidth="1"/></cols><sheetData>'+
      rows.map(row=>'<row>'+row.map(x=>typeof x==='number'?'<c><v>'+x+'</v></c>':'<c t="inlineStr"><is><t xml:space="preserve">'+escape(x)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>'
  }
  // ZIP, stored (no compression). Little-endian 16/32-bit fields.
  const body=[],directory=[],encode=x=>new TextEncoder().encode(x)
  const u16=n=>[n&255,n>>>8&255],u32=n=>[...u16(n),...u16(n>>>16)]
  let offset=0
  for(const [path,xml] of Object.entries(files)) {
    const name=encode(path),data=encode(xml)
    let crc=-1
    for(const byte of data) {
      crc^=byte
      for(let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0)
    }
    const fields=[20,0,0,0,0,0,0,0,33,0,...u32(~crc),...u32(data.length),...u32(data.length),...u16(name.length),0,0]
    const header=new Uint8Array([80,75,3,4,...fields,...name])
    body.push(header,data)
    directory.push(80,75,1,2,20,0,...fields,...Array(10).fill(0),...u32(offset),...name)
    offset+=header.length+data.length
  }
  const count=Object.keys(files).length
  return new Blob([...body,new Uint8Array(directory),new Uint8Array([80,75,5,6,0,0,0,0,...u16(count),...u16(count),...u32(directory.length),...u32(offset),0,0])],
    {type:type+'sheet'})
}

function Downloads({name,rows}) {
  function send(excel) {
    const md=()=>rows.map(row=>'- '+row.map(x=>String(x).replace(/[\\\[\]*_<>#`]/g,'\\$&').replace(/\r?\n/g,' ')).join(' · ')).join('\n')
    const file=excel?workbook(rows):new Blob([md()],{type:'text/markdown;charset=utf-8'})
    const a=document.createElement('a')
    a.href=URL.createObjectURL(file)
    a.download='流体云-'+name+(excel?'.xlsx':'.md')
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  return <div className="row"><button onClick={()=>send(true)}>导出 Excel</button><button onClick={()=>send(false)}>导出 Markdown</button></div>
}

function Weekly({s}) {
  const day=s.lastLogicalDate
  const report=weekly(s,day), last=weekly(s,Ki(day,-7))
  const diff=report.total-last.total
  return <section className="stack">
    <div className="row"><strong className="big">{duration(report.total)}</strong>
      <small>{report.dates[0].slice(5)} 至 {report.dates[6].slice(5)}</small></div>
    <small>较上周全周{diff===0?'持平':(diff>0?'多 ':'少 ')+duration(Math.abs(diff))} · 完成 {report.done.length} 项</small>
    {report.groups.map(c=><div className="row metric" key={c.id}>
      <span>{c.name}</span><div className="grow rail"><div style={{width:share(c,report),background:c.color}}/></div>
      <time>{duration(c.seconds)}</time><small>{share(c,report)}</small></div>)}
    {[['已完成',report.done],['待处理',report.pending]].map(([title,items])=>
      <details key={title}><summary>{title} · {items.length}</summary>
        {items.map((x,i)=><p key={i}>{x.date?.slice(5)} {x.title}</p>)}</details>)}
    <Downloads name={'周报-'+report.dates[0]} rows={reportRows(report,last)}/>
  </section>
}

function More({s,input,change,notify,restore,M}) {
  const p=s.settings
  const [preview,setPreview]=w.useState(null)
  const [busy,setBusy]=w.useState(false)
  const [status,setStatus]=w.useState('')
  const [names,setNames]=w.useState(p.categories)
  const file=w.useRef()
  const update=patch=>change(x=>({...x,settings:{...x.settings,...patch}}))
  const category=x=>p.categories.find(c=>c.id===x.cat)?.name||''
  async function backup(replace) {
    setBusy(true)
    try {
      await ya(s)
      if(replace) {change(()=>preview);restore();notify('已恢复备份')}
      else notify('已请求导出，请检查下载目录')
    } catch {notify('备份失败，原数据未更改')}
    finally {setBusy(false)}
  }
  return <section className="stack" {...input.inputEvents}>
    <details open><summary>专注与休息</summary>
      {[[ '专注（分钟）','focus',1,180],['短休息','rest',1,60],['长休息','longRest',1,90],['每几轮长休息（0 关闭）','longEvery',0,12],
        ['每日结转时间（小时）','rollover',0,12]].map(([label,k,min,max])=>
        <label key={k}>{label}<input type="number" min={min} max={max} defaultValue={p[k]} onBlur={e=>{
          const n=e.target.valueAsNumber
          if(Number.isInteger(n)&&n>=min&&n<=max) update({[k]:n})
          else e.target.value=p[k]
        }} onKeyDown={e=>{if(e.key==='Enter')e.target.blur()}}/></label>)}
      {[[ '自动开始下一轮','autoCycle'],['提示音','soundEnabled']].map(([label,k])=>
        <label key={k}>{label}<input type="checkbox" checked={s[k]} onChange={()=>change(x=>({...x,[k]:!x[k]}))}/></label>)}
      <label>跟随系统明暗<input type="checkbox" checked={p.followSystem} onChange={()=>update({followSystem:!p.followSystem})}/></label>
    </details>
    <details><summary>任务分类</summary>
      {names.map((c,i)=><label key={c.id}>{p.categories[i].name}
        <input aria-label={c.name+'分类名称'} maxLength={4} value={c.name} onChange={e=>setNames(names.map(x=>x===c?{...c,name:e.target.value}:x))}/>
        <input aria-label={c.name+'颜色'} type="color" value={c.color} onChange={e=>setNames(names.map(x=>x===c?{...c,color:e.target.value}:x))}/></label>)}
      <button disabled={names.some(x=>!x.name.trim())||new Set(names.map(c=>c.name.trim())).size<4}
        onClick={()=>{update({categories:names.map(x=>({...x,name:x.name.trim()}))});notify('已保存分类')}}>保存分类</button>
    </details>
    <details><summary>导出与恢复</summary>
      <p>当前清单、未来日程、完成记录和随手记</p>
      <Downloads name={s.lastLogicalDate} rows={[[ '状态','标题','日期','时间','分类','备注'],
        ...[...s.todos.filter(x=>!x.completed),...scheduled(s)].map(t=>['待办',t.title,t.date||t.planDate||s.lastLogicalDate,t.time||'',category(t),t.note||'']),
        ...s.history.map(x=>['已完成',x.title,x.date,'',category(x)]),...s.notes.map(n=>['随手记',n.text])]}/>
      <p>完整备份含私人记录和文件路径，请妥善保管。</p>
      <div className="row"><button disabled={busy} onClick={()=>backup(false)}>导出完整备份</button>
        <button disabled={!!M.round||busy} onClick={()=>file.current.click()}>恢复备份</button></div>
      <input hidden type="file" accept=".json" ref={file} onChange={async e=>{
        const f=e.target.files[0]
        e.target.value=''
        if(!f)return
        setPreview(null)
        try {const data=Ir(await f.text());if(!data) throw Error();setPreview(data)}
        catch {notify('备份无效，原数据未更改')}
      }}/>
      {preview&&<div><p>替换全部存档？导入 {preview.todos.length} 条待办、{preview.notes.length} 条随手记。</p>
        <button onClick={()=>setPreview(null)}>取消</button>
        <button disabled={busy||!!M.round} onClick={()=>backup(true)}>备份并恢复</button></div>}
    </details>
    <details><summary>快捷键与更新 · v1.4.0</summary>
      <p>{p.openKey} 快速添加<br/>{p.pasteKey} 稍后处理<br/>Ctrl + N 新建随手记，Ctrl + Enter 计时<br/>Ctrl + 1 / 2 / 3 切页，Esc 收起</p>
      <button onClick={async()=>{setStatus('检查中…');try{const result=await ma(Jl);setStatus(result?'发现 '+result.tag+'，请从 GitHub 下载':'暂无更新')}catch{setStatus('暂时无法检查')}}}>检查更新</button> {status}
    </details>
  </section>
}

function TaskEditor({draft,s,change,exit,input}) {
  const [item,set]=w.useState(draft)
  function field(key) {return {value:item[key]||'',onChange:e=>set({...item,[key]:e.target.value})}}
  return <form className="stack editor" {...input.inputEvents} onSubmit={e=>{
    e.preventDefault()
    if(!item.title.trim()||!rt(item.date))return
    let date=item.date
    if(item.repeat==='工作日' && [0,6].includes(new Date(item.date+'T12:00').getDay())) {
      date=nextOccurrence({...item,weekdays:undefined},item.date)
    }
    const weekdays=draft.repeat===item.repeat&&draft.date===item.date&&draft.weekdays?.length?draft.weekdays:
      item.repeat==='每周'?[new Date(item.date+'T12:00').getDay()]:undefined
    change(state=>putTask(state,{...item,date,weekdays}),'已保存')
    exit(true)
  }}>
    <input autoFocus required aria-label="任务名称" placeholder="任务名称" {...field('title')}/>
    <div className="row">
      <select aria-label="任务分类" {...field('cat')}>{s.settings.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <select aria-label="重复" {...field('repeat')}>{Uh.map(r=><option key={r}>{r}</option>)}</select>
      <button type="button" onClick={()=>set({...item,pinned:!item.pinned})} aria-pressed={!!item.pinned}>置顶</button>
    </div>
    <div className="row"><input type="date" required min={draft.date<s.lastLogicalDate?draft.date:s.lastLogicalDate} max="9998-12-31" aria-label="日期" {...field('date')}/>
      <input type="time" aria-label="提醒时间" {...field('time')}/>
      <button type="button" onClick={()=>set({...item,time:''})}>清除</button></div>
    <small>填写时间后，流体云运行时会到点提醒。</small>
    <textarea rows={3} aria-label="备注" placeholder="备注（可选）" {...field('note')}/>
    <div className="row">
      {item.id&&<button type="button" className="danger" onClick={()=>{
        change(state=>withoutTask(state,item),'已删除任务');exit()
      }}>删除</button>}
      <button className="push" type="button" onClick={()=>exit(false)}>取消</button>
      <button className="primary" disabled={!item.title.trim()}>保存</button>
    </div>
  </form>
}

function FocusPanel(props) {
  const {s,input,change,notify,M,Co,page,nav,pin,setPin,close,field,selected,select,loaded,error,quick,setQuick,visible}=props
  const [filter,filterBy]=w.useState('')
  const [text,write]=w.useState('')
  const [capture,record]=w.useState('')
  const [edit,editing]=w.useState(null)
  const [peek,show]=w.useState(false)
  const [showDone,expand]=w.useState(false)
  const drag=w.useRef()
  const active=M.round&&!M.rest
  const today=s.lastLogicalDate
  const current=s.todos.find(x=>x.id===M.round?.task?.id)
  const complete=current?.completed
  const quiet=active&&!peek&&!props.adding&&page==='todo'&&!edit&&!quick
  const agenda=page==='agenda'
  const cats=['core','urgent','habit','misc'].map(id=>s.settings.categories.find(c=>c.id===id))
  const cat=x=>cats.find(c=>c.id===x.cat)
  const pending=s.todos.filter(t=>!t.completed).sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned))
  const shown=x=>!filter||filter===x.cat
  const done=s.todos.filter(x=>x.completed&&shown(x))
  const fresh={date:today,cat:filter||'misc',repeat:'单次',title:text}
  function go(id) {editing(null);setQuick(false);nav(id)}
  function startEdit(x) {
    editing({...x,date:x.date||x.planDate||today,repeat:x.repeat||'单次'})
    input.lockInput()
  }
  w.useEffect(()=>{if(!visible){show(false);setQuick(false)}},[visible])
  w.useEffect(()=>{if(M.running&&!M.rest){show(false);editing(null);nav(0)}},[M.running,M.rest])
  w.useEffect(()=>{
    if(props.adding) {editing(null);show(!quick);input.focusEditor(()=>field.current?.focus())}
  },[props.adding,quick])
  w.useEffect(()=>{editing(null)},[page])
  function row(t,timeline=false) {
    const future=!s.todos.includes(t)
    const canDrag=!timeline&&!t.completed
    const action=()=>startEdit(t)
    return <div className={'row task'+(t.completed?' done':'')} key={t.id}
      onContextMenu={e=>{e.preventDefault();if(!t.completed)action()}}
      draggable={canDrag} onDragStart={e=>{drag.current=t.id;e.dataTransfer.setData('text/plain',String(t.id))}}
      onDragEnd={()=>drag.current=null} onDragOver={e=>{if(canDrag)e.preventDefault()}} onDrop={e=>{
        e.preventDefault()
        const id=drag.current
        if(!canDrag||!id||id===t.id)return
        change(state=>{
          const todos=state.todos.slice(),from=todos.findIndex(x=>x.id===id),to=todos.findIndex(x=>x.id===t.id)
          if(from<0||to<0)return state
          const [moved]=todos.splice(from,1)
          todos.splice(to,0,{...moved,pinned:t.pinned})
          return {...state,todos}
        })
      }}>
      {timeline&&<time>{t.time||'全天'}</time>}
      <button className="check" style={{'--color':cat(t).color}} title={cat(t).name}
        aria-label={(future?'编辑':t.completed?'恢复':'完成')+t.title} onClick={future?action:()=>M.toggleTask(t)}>{t.completed?'✓':''}</button>
      <button className="grow title truncate" disabled={t.completed} title={t.title} onClick={action}>{t.pinned?'↑ ':''}{t.title}</button>
      {!timeline&&t.time&&<time>{t.time}</time>}
      {!future&&!t.completed&&<button className="target" title="设为专注任务" aria-label={'专注'+t.title}
        onClick={()=>{M.focus(t);go(0)}}>◎</button>}
    </div>
  }
  const items=[...pending,...scheduled(s)]
  const when=x=>x.date||x.planDate||today
  const days=[...new Set([today,...items.map(x=>when(x))])].sort()
  const clock=<section className={'timer '+(quiet?'solo':'row')}>
    <button className="digits" title="设置专注时长" onClick={()=>go(3)}>{Co}</button>
    <button className="grow truncate name" aria-label={M.task?'切换到自由专注':'跟随待办'} disabled={!!M.round} title={M.task?'切换到自由专注':'跟随待办'}
      onClick={()=>M.focus(M.free?pending[0]:undefined)}>{M.rest?'休息一下':M.title}</button>
    <div className="row controls">
      {!M.rest&&<button className="primary" onClick={()=>{show(false);M.toggle()}}>{M.running?'暂停':M.round?'继续':'开始'}</button>}
      {quiet&&current&&!complete&&<button onClick={()=>M.toggleTask(current)}>完成</button>}
      {M.round&&(!M.running||!quiet)&&<button onClick={M.reset}>{M.rest?'结束休息':'结束本轮'}</button>}
      {M.rest&&<button onClick={()=>M.skip(true)}>继续专注</button>}
    </div>
    {quiet&&complete&&<small>任务已完成，剩余时间可继续使用</small>}
  </section>
  const entry=<form className="row entry" {...input.inputEvents} onSubmit={e=>{
    e.preventDefault()
    const value=(quick?capture:text).trim()
    if(!value)return
    if(quick) {
      const note={id:$d(),text:value,inbox:true}
      change(state=>({...state,notes:[note,...state.notes]}))
      record('');select(note.id);close()
    } else {
      change(state=>putTask(state,{...fresh,title:value}),'已添加')
      write('');field.current?.focus()
    }
  }}>
    <span>＋</span><input className="grow" ref={field} value={quick?capture:text} onChange={e=>quick?record(e.target.value):write(e.target.value)}
      aria-label={quick?'稍后处理':'添加待办'} placeholder={quick?'按回车存入随手记…':'添加待办…'}/>
    {!quick&&<button type="button" title="安排日期和分类" onClick={()=>startEdit(fresh)}>安排</button>}
  </form>
  if(!loaded)return <p className="danger">{error||'正在读取本地待办…'}</p>
  const title=quick?'稍后处理':edit?'编辑任务':({todo:'今日待办',notes:'随手记',report:'本周回顾',agenda:'日程',settings:'更多'})[page]
  return <>
    {error&&<p className="danger">{error}</p>}
    <header className="row">
      {quiet?<button onClick={()=>show(true)}>查看清单</button>:<strong>{title}</strong>}
      <div className="grow"/>
      {!edit&&!quick&&<>
        <button title="随手记" onClick={()=>go(page==='notes'?0:1)}>{page==='notes'?'返回':'随手记'}</button>
        {!quiet&&<button aria-label="更多" onClick={()=>go(page==='settings'?0:3)}>•••</button>}
        <button title="固定面板" aria-pressed={pin} onClick={()=>setPin(!pin)}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M6 3h12l-2 3v5l4 5H4l4-5V6zM12 16v6"/></svg>
        </button>
      </>}
      <button title="收起" onClick={close}>⌃</button>
    </header>
    {quick?entry:edit&&!props.adding?<TaskEditor {...props} draft={edit} exit={saved=>{
      if(saved&&!edit.id&&edit.title===text)write('')
      editing(null);input.releaseInput()
    }}/>:<>
      {page==='todo'&&<>
        {clock}
        {!quiet&&<>
          <div className="row filters">{[{id:'',name:'全部'},...cats].map(c=><button key={c.id} aria-pressed={filter===c.id}
            onClick={()=>filterBy(c.id)}>{c.name}</button>)}</div>
          <section className="list">
            {pending.filter(shown).map(t=>row(t))}
            {!pending.some(shown)&&<p className="empty">{done.length?'已全部完成':'写下接下来要做的事'}</p>}
            {done.length>0&&<button className="muted" onClick={()=>expand(!showDone)}>{showDone?'收起':'已完成'} · {done.length}</button>}
            {showDone&&done.map(t=>row(t))}
          </section>
          {entry}
        </>}
      </>}
      {agenda&&<section className="agenda stack">
        <div className="row"><small>按时间排列</small><button className="push" onClick={()=>startEdit({...fresh,title:''})}>＋ 新建日程</button></div>
        <div className="list">{days.map(day=><section key={day}>
          <h4>{day===today?'今天 · ':day<today?'已顺延 · ':''}{day}</h4>
          {items.filter(x=>when(x)===day).sort((x,y)=>(x.time||'99').localeCompare(y.time||'99')).map(x=>row(x,true))}
          {day===today&&!items.some(x=>when(x)===day)&&<p className="empty">今天没有安排</p>}
        </section>)}</div>
      </section>}
      {page==='report'&&<Weekly s={s}/>}
      {page==='settings'&&<More {...props}/>}
      {page==='notes'&&w.createElement(tm,{s,change,input,notify,selected,select,create:()=>{
        select($d());input.focusEditor(()=>document.getElementById('note-body')?.focus())
      }})}
      {!quiet&&<nav className="row">{[['待办',0,'todo'],['日程',4,'agenda'],['周报',2,'report']].map(([name,id,key])=>
        <button key={id} aria-pressed={page===key} onClick={()=>go(id)}>{name}</button>)}</nav>}
    </>}
  </>
}
