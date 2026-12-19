import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

// Use the actual legacy validators and date helpers from the built application.
const bundle = readFileSync('out/assets/index-D1KLwHGF.js','utf8')
const legacy = bundle.slice(bundle.indexOf('function Ad(e=new Date'),bundle.indexOf('function Kh('))
const empty = bundle.slice(bundle.indexOf('function ga(){'),bundle.indexOf('function Rm('))
const api = runInNewContext(legacy+empty+readFileSync('model.js','utf8')+
  '\n;({ga,Ir,Jo,Vh,putTask,withoutTask,weekly,credit,secondsFor,nextOccurrence,reportRows})')
const {ga,Ir,Jo,Vh,putTask,withoutTask,weekly,credit,secondsFor,nextOccurrence}=api
const day='2026-12-19'
const state={...ga(),lastLogicalDate:day,focusLogs:[]}
const base={date:day,cat:'core',title:'模拟任务',repeat:'每周'}
const today=putTask(state,base)
const completed=Vh(today,today.todos[0])
assert.equal(completed.schedules[0].date,'2026-12-26')
assert.equal(Vh(completed,completed.todos[0]).schedules.length,0)
const deleted=withoutTask(completed,completed.schedules[0])
assert.equal(Jo(deleted,new Date('2026-12-26T14:00')).todos.length,0)
const renewed=Jo(completed,new Date('2026-12-26T14:00'))
assert.equal(renewed.todos.length,1)
assert.equal(renewed.todos[0].completed,false)
assert.equal(Jo(renewed,new Date('2026-12-26T14:00')).todos.length,1)
assert.equal(nextOccurrence({repeat:'工作日'},day),'2026-12-21')
const postponed=putTask(renewed,{...renewed.todos[0],date:'2027-01-01'})
assert.equal(postponed.todos.length,0)
assert.equal(postponed.schedules.length,1)
assert.ok(Ir(JSON.stringify(postponed)))
assert.equal(Ir(JSON.stringify({...postponed,schemaVersion:999})),null)
assert.equal(Ir(JSON.stringify({...today,todos:[{...today.todos[0],planDate:'bad'}]})),null)
const start=+new Date('2026-12-20T23:59:30')
let logged=credit(state,start,start+93000,'core')
logged=credit(logged,start+93000,start+118000,'free')
assert.equal(weekly(logged,day).total,30)
assert.equal(weekly(logged,'2026-12-21').total,88)
const restored=Ir(JSON.stringify(logged))
assert.equal(secondsFor(restored.focusLogs[1],'core'),63)
assert.equal(secondsFor(restored.focusLogs[1],'free'),25)
const oldLog={date:day,sessions:1,minutes:25,byCategory:{core:25,urgent:0,habit:0,misc:0}}
assert.equal(weekly({...state,focusLogs:[oldLog]},day).total,1500)
const legacyTask=weekly({...state,todos:[{title:'旧待办',cat:'core'}]},day)
assert.equal(api.reportRows(legacyTask,legacyTask).at(-1)[0],day)
console.log('PASS · recurrence, linked schedules, rollback, legacy data, midnight and weekly boundaries')
