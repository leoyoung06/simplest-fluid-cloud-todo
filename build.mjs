import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib'
import { createRequire } from 'node:module'

const ts = createRequire(import.meta.url)(process.env.FC_TYPESCRIPT || 'typescript')
const read = name => readFileSync(name, 'utf8').replaceAll('\r\n','\n')
const sha = data => createHash('sha256').update(data).digest('hex')
const exe = readFileSync('out/template/fluid-cloud-todo.exe')
if (sha(exe) !== 'e21232321a4bc62d8ae8b54dbed2351b7efb49fe65c6a7356af21f069e8d06a2')
  throw Error('Expected the exact v1.3 categories template')
const html = brotliDecompressSync(exe.subarray(0x902c0f,0x902ce7)).toString()
const assets = [
  {start:9377502,capacity:5761,at:0x902d00,ext:'css'},
  {start:9383288,capacity:65164,at:0x902d20,ext:'js'}
]
const [css, original] = assets.map(({start,at}) =>
  brotliDecompressSync(exe.subarray(start,start+Number(exe.readBigUInt64LE(at)))).toString())

// Reuse the pinned template's React runtime, store validators, native bridge,
// input handling, panel geometry and timer. Refuse ambiguous adapter edits.
function section(start,end,source=original) {
  const i = source.indexOf(start), j = end ? source.indexOf(end,i+1) : source.length
  if (i<0 || j<=i) throw Error('Missing section '+start+' .. '+end)
  return source.slice(i,j)
}
let js = original.slice(0,original.indexOf('function Dh(')) +
  section('function Ad(e=new Date','function $h(') +
  section('function Vh(','function Xh(') +
  section('const Jl=','function Jh(') +
  section('function em(','/**') +
  section('async function ya(','function Cm(') +
  section('function jm(','const dl=') +
  section('const dl=','function Js(){Nt') +
  section('function qs(){f','function P(O){if(!(!n') +
  section('function P(O){if(!(!n', '),Dh(Wr)') + ');' +
  section('function bd(){M.clear','const be=e.todos') +
  section('Co=Nm(M.left);return Oh','a.jsxs("header",{className:"line"').replace('Co=Nm','const Co=Nm') +
  'a.jsx(FocusPanel,{...Wr,M,Co,page:_.id,nav:Nt,pin:d,setPin:f,close:qs,field:Vr,selected:A,select:X,loaded:n,error:r,restore:bd,quick,setQuick,visible:We,adding:y},Ys),' +
  section('St&&a.jsxs("div",{className:"toast',null)
function patch(from,to) {
  if (js.split(from).length!==2) throw Error('Adapter mismatch: '+from)
  js=js.replace(from,()=>to)
}
patch('const Jl="1.3.0"', 'const Jl="1.4.0"')
patch('function Vh(e,t)', 'function toggleBase(e,t)')
patch('Hh(L,s.total/60','Hh(L,0')
patch('const M=Lm(e,Bs','const [quick,setQuick]=w.useState(false),M=Lm(e,Bs')
patch('yo=Jh(e,n,Le,!!M.round)','yo=useDesktop(e,n,Le)')
patch('Ct=M.rest&&L.popout||So','Ct=!!M.round||So')
patch(section('onWheel:P=>{!ut','onMouseEnter:Zd',js),'')
patch('if(!ut||h||d||o||Te)return','if(!ut||h||d||o||Te||St?.startsWith("日程提醒"))return')
patch('[ut,h,d,o,Te,Kr,L.delay]','[ut,h,d,o,Te,Kr,L.delay,St]')
patch('function Fd(e){return','function Fd(e){return (e.planDate===undefined||rt(e.planDate))&&')
patch('rollover:4,autoAdd','rollover:0,autoAdd')
patch('function ga(){const e=mo();','function ga(){const e=mo(new Date(),Dr.rollover);')
patch('function qs(){f(!1)','function qs(){setQuick(false),f(!1)')
patch(section('M.rest?a.jsxs(a.Fragment,{children:[Qn&&','a.jsxs("span",{className:"sub",children:[vo," / ",Bn]})',js) +
      'a.jsxs("span",{className:"sub",children:[vo," / ",Bn]})','null')
patch('R.current=et===2,ne(0)','setQuick(et===2),R.current=false,ne(0)')
patch('function qs(){setQuick', 'function Js(){setQuick(false),Nt(1),X($d()),l.focusEditor(()=>document.getElementById("note-body")?.focus())}function qs(){setQuick')
patch('[y,n,Te,We,_]','[y,n,Te,We,_,quick,Vr.current]')
patch('function Nt(P,O=!1){var Q;', 'function Nt(P,O=!1){var Q;setQuick(false);')
patch('Nt(Number(O.key)-1)','Nt([0,4,2][Number(O.key)-1])')
patch('title:"偏好设置"}]','title:"更多"},{id:"agenda",title:"日程"}]')
patch('return Oh(Co,M.rest?"休息一下":M.title),','useLedger(M,t,n);useReminder(e,t,n,Te,Le,()=>{if(!We)Qr()});return ')
patch('location.hash?a.jsx(Ih,{}):a.jsx(Am,{})','location.hash?null:a.jsx(Am,{})')
patch('a.jsx("button",{type:"button",onClick:()=>B("detach",{id:m}).catch(()=>r("独立窗需桌面版")),children:"独立窗"}),','')
patch('left:Math.max(1,Math.ceil((e.end-t)/1e3))','left:Math.max(0,(e.end-t)/1e3)')
patch('Co=Nm(M.left)','Co=Nm(Math.ceil(M.left))')

const source = ['model.js','panel.jsx'].map(read).join('\n')
const result = ts.transpileModule(source,{fileName:'panel.jsx',reportDiagnostics:true,compilerOptions:{
  jsx:ts.JsxEmit.React,jsxFactory:'w.createElement',jsxFragmentFactory:'w.Fragment',
  target:ts.ScriptTarget.ES2022,removeComments:true,module:ts.ModuleKind.None
}})
if(result.diagnostics.length) throw Error(result.diagnostics.map(d=>d.messageText).join('\n'))
js=js.replace('bo.createRoot(document',()=>result.outputText+'\nbo.createRoot(document')
const styles=section(':root{--smooth','@keyframes breathe',css)+
  section('.shell{font:', '.fluid-cloud{color-scheme',css)+
  read('panel.css').replace(/\s*([{}:;,])\s*/g,'$1')
mkdirSync('out/assets',{recursive:true})
writeFileSync('out/index.html',html)
for(const {start,capacity,at,ext} of assets) {
  const data=ext==='css'?styles:js
  const path=html.match(new RegExp('assets/[^"]+\\.'+ext))[0]
  writeFileSync('out/'+path,data)
  const bytes=brotliCompressSync(Buffer.from(data))
  console.log(ext,bytes.length,'/',capacity)
  if(bytes.length>capacity) throw Error('Resource exceeds original allocation')
  exe.fill(0,start,start+capacity)
  bytes.copy(exe,start)
  exe.writeBigUInt64LE(BigInt(bytes.length),at)
  if(brotliDecompressSync(exe.subarray(start,start+bytes.length)).toString()!==data)
    throw Error('Verification failed')
}
writeFileSync('out/fluid-cloud-todo.exe',exe)
console.log(sha(exe))
