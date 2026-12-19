// Preserve v12 records. New future tasks live in schedules until they become due.
// A linked legacy schedule and its generated todo represent just one item.
function scheduled(s) {
  const linked = new Set(s.todos.map(t => t.scheduleId))
  return s.schedules.filter(p => !p.done && !linked.has(p.id))
}

function withoutTask(s, item) {
  return {...s, todos:s.todos.filter(t => t.id !== item.id),
    schedules:s.schedules.filter(p => p.id !== item.id && p.id !== item.scheduleId)}
}

function putTask(s, draft, now = Date.now()) {
  const id = draft.id || s.nextId
  const index = s.todos.findIndex(t => t.id === id)
  const base = withoutTask(s, draft)
  const {scheduleId, date, done, auto, ...data} = draft
  const item = {...data, title:data.title.trim(), id, planDate:date, reminded:false}
  if(draft.id) delete item.seriesFrom
  base.nextId = Math.max(id+1, s.nextId)
  if (date > s.lastLogicalDate) {
    base.schedules.push({...item, date, createdAt:item.createdAt || now, auto:true})
  } else {
    base.todos.splice(index < 0 ? 0 : index, 0, {...item, completed:false,
      focused:!!item.focused, carriedOver:date < s.lastLogicalDate})
  }
  return base
}

function nextOccurrence(task, day) {
  if (task.repeat === '单次') return
  const weekdays = task.weekdays?.length ? task.weekdays :
    task.repeat === '工作日' ? [1,2,3,4,5] :
    task.repeat === '每周' ? [new Date((task.planDate||day)+'T12:00').getDay()] : null
  for(let i=1; i<=7; i++) {
    const next = Ki(day,i)
    if(!weekdays || weekdays.includes(new Date(next+'T12:00').getDay())) return next
  }
}

function Vh(s, task) {
  const updated = toggleBase(s,task)
  if (task.completed) {
    updated.schedules = updated.schedules.filter(p => p.seriesFrom !== task.id)
    updated.todos = updated.todos.map(t=>t.id===task.id?{...t,repeatHandled:false}:t)
    return updated
  }
  const date=nextOccurrence(task,s.lastLogicalDate)
  if (!date) return updated
  updated.todos=updated.todos.map(t=>t.id===task.id?{...t,repeatHandled:true}:t)
  return putTask(updated,{...task,id:0,repeatHandled:false,scheduleId:undefined,seriesFrom:task.id,
    uid:undefined,date,completed:false,focused:false,steps:task.steps?.map(x=>({...x,done:false}))})
}

function Jo(s, now=new Date()) {
  const day=mo(now,s.settings.rollover)
  const trash=s.trash.filter(x=>now-x.at<30*86400000)
  if(trash.length!==s.trash.length) s={...s,trash}
  if(day>s.lastLogicalDate) {
    // A completed recurring todo from pre-1.4 may have no next occurrence yet.
    for(const item of s.todos) {
      if(!item.completed || item.repeatHandled || item.repeat==='单次' || s.schedules.some(p=>p.seriesFrom===item.id)) continue
      const date=nextOccurrence(item,s.lastLogicalDate)
      s=putTask(s,{...item,id:0,date,repeatHandled:false,uid:undefined,seriesFrom:item.id,
        scheduleId:undefined,focused:false,completed:false})
    }
    s={...s,lastLogicalDate:day,todos:s.todos.filter(x=>!x.completed)
      .map(x=>({...x,carriedOver:true}))}
  }
  for(const p of scheduled(s)) {
    if(p.date>day || !(p.auto ?? (s.settings.autoAdd && p.date===day))) continue
    const task={...p,id:s.nextId,planDate:p.date,completed:false,focused:false,
      scheduleId:p.id,repeat:p.repeat||'单次',carriedOver:p.date<day}
    s={...s,nextId:s.nextId+1,todos:[task,...s.todos]}
  }
  return s
}

// Keep integer minute fields readable by previous builds, plus sub-minute
// remainders in the same daily record. A completed cycle increments sessions only.
function secondsFor(log,key) {
  return (key==='free' ? log.free||0 : log.byCategory[key])*60 +
    (W(log.tails?.[key]) ? log.tails[key] : 0)
}
function credit(s, start, end, key) {
  while(start < end) {
    const date=mo(new Date(start),s.settings.rollover)
    const boundary=new Date(Ki(date,1)+'T00:00')
    boundary.setHours(s.settings.rollover)
    const until=Math.min(end,+boundary)
    const row=s.focusLogs.find(x=>x.date===date) ||
      {date,minutes:0,sessions:0,free:0,byCategory:{core:0,urgent:0,habit:0,misc:0}}
    const total=secondsFor(row,key)+Math.round((until-start)/1000)
    const minutes=Math.floor(total/60)
    const next={...row,tails:{...row.tails,[key]:total%60}}
    if(key==='free') next.free=minutes
    else next.byCategory={...row.byCategory,[key]:minutes}
    next.minutes=Math.floor([...Wn,'free'].reduce((sum,k)=>sum+secondsFor(next,k),0)/60)
    s={...s,focusLogs:[...s.focusLogs.filter(x=>x.date!==date),next]}
    start=until
  }
  return s
}

function useLedger(timer,save,loaded) {
  const cursor=w.useRef(null)
  // Track only active intervals. Flush on pause, early completion, reset, lock
  // or natural expiry. The old timer keeps the remaining duration on pause.
  w.useLayoutEffect(()=>{
    const r=timer.round
    const prior=cursor.current
    const active=loaded && r?.end && !r.rest
    if(prior) {
      const continuing=active && prior.end===r.end
      const stop=r && !r.end && !r.rest ? prior.end-r.left*1000 : Date.now()
      const until=Math.min(prior.end,stop)
      const seconds=Math.floor((until-prior.from)/1000)
      if(seconds>0 && (!continuing || seconds>=15 || until>=prior.end)) {
        const start=prior.from
        prior.from+=seconds*1000
        const end=prior.from
        save(state=>credit(state,start,end,prior.key))
      }
      if(continuing) return
    }
    cursor.current=active ? {end:r.end,from:r.end-r.left*1000,key:r.task?.cat||'free'} : null
  },[timer.now,timer.round,loaded])
}

function useReminder(s,save,loaded,hidden,notify,open) {
  const reveal=w.useRef(open)
  reveal.current=open
  w.useEffect(()=>{
    if(!loaded||hidden) return
    function check() {
      const now=Date.now()
      const due=[...s.todos,...scheduled(s).filter(x=>x.auto&&x.planDate)].filter(x=>!x.completed && x.time && x.planDate && !x.reminded &&
        new Date(x.planDate+'T'+x.time).getTime()<=now)
      if(!due.length) return
      const mark=t=>due.includes(t)?{...t,reminded:true}:t
      save(state=>({...state,todos:state.todos.map(mark),schedules:state.schedules.map(mark)}))
      jm(s.soundEnabled,s.settings.volume)
      reveal.current()
      notify('日程提醒 · '+due.map(x=>x.time+' '+x.title).join('、'))
    }
    check()
    const id=setInterval(check,1000)
    return ()=>clearInterval(id)
  },[s.todos,s.schedules,loaded,hidden,s.soundEnabled,s.settings.volume])
}

function useDesktop(s,loaded,notify) {
  const {openKey,pasteKey}=s.settings
  w.useEffect(()=>{
    if(loaded && lr) B('set_keys',{keys:[openKey,pasteKey]}).catch(()=>notify('快捷键已占用'))
  },[loaded,openKey,pasteKey])
}

function weekly(s,day) {
  const dates=Cl(day)
  const rows=s.focusLogs.filter(x=>dates.includes(x.date))
  const groups=[...s.settings.categories,{id:'free',name:'自由专注',color:'#8893aa'}]
    .map(c=>({...c,seconds:rows.reduce((sum,row)=>sum+secondsFor(row,c.id),0)}))
  return {day,dates,groups,total:groups.reduce((sum,c)=>sum+c.seconds,0),
    done:s.history.filter(x=>dates.includes(x.date)),
    pending:s.todos.filter(x=>!x.completed)}
}
function duration(n) {
  return (n>=3600?Math.floor(n/3600)+'时':'')+(n>=60?Math.floor(n/60)%60+'分':'')+
    (n%60||!n?n%60+'秒':'')
}
function reportRows(r,last) {
  const label=x=>r.groups.find(c=>c.id===x.cat)?.name||''
  return [['周报',r.dates[0],r.dates[6]],['本周专注',duration(r.total),'上周',duration(last.total)],
    ['分类','时长（秒）','占比'],...r.groups.map(c=>[c.name,c.seconds,share(c,r)]),
    ['完成日期','任务','分类'],...r.done.map(x=>[x.date,x.title,label(x)]),
    ['待处理','任务','分类'],...r.pending.map(x=>[x.planDate||r.day,x.title,label(x)])]
}
function share(c,r) {return Math.round(100*c.seconds/(r.total||1))+'%'}
