import { readFileSync, writeFileSync, mkdirSync } from "node:fs"
import { createHash } from "node:crypto"
import { brotliCompressSync, brotliDecompressSync } from "node:zlib"
import { resolve } from "node:path"
import { useTaskCategories } from "./categories.mjs"

const base = new URL("./", import.meta.url)
const read = path => readFileSync(new URL(path, base), "utf8")
const sha = data => createHash("sha256").update(data).digest("hex")
const html = read("original/index.html")
let js = read("original/app.js")
const css = read("original/style.css") + read("categories.css").replace(/\s*([{}:;])\s*/g, "$1")

// These anchors are specific to the recovered React bundle. Fail on ambiguous edits.
function replace(anchor, value) {
  if (js.split(anchor).length !== 2) throw Error("Expected one match for " + anchor)
  js = js.replace(anchor, () => value)
}
const tasks = "function xm({s:e,change:t,input:n,field:r,current:l,focus:o,toggleTask:i}){"
const oldSelect = js.slice(js.indexOf("function km({s:e,cat:t,set:n})"), js.indexOf(tasks))
if (!oldSelect.startsWith("function km(")) throw Error("Unexpected editor component")
replace(oldSelect + tasks, useTaskCategories.toString().replaceAll("\r\n", "\n") + "\n" + tasks +
  "const cats=useTaskCategories(w,e);")
replace("x=e.todos.filter(y=>y.completed),I=e.todos.filter(y=>!y.completed)",
        "x=cats.visible.filter(y=>y.completed),I=cats.visible.filter(y=>!y.completed)")
replace('title:s.trim(),cat:"core",repeat:"单次"', 'title:s.trim(),cat:cats.draft,repeat:"单次"')
replace('a.jsx(km,{s:e,cat:c.cat,set:y=>m({...c,cat:y,inbox:!1})})',
        'cats.select(c.cat,y=>m({...c,cat:y,inbox:!1}))')
replace("cat:c.cat}:_)})),m(void 0)", "cat:c.cat}:_)})),cats.afterEdit(c.cat),m(void 0)")
replace('!!p.length&&a.jsx("div",{className:"todo-scroll"',
        'cats.bar,!!p.length&&a.jsx("div",{className:"todo-scroll"')
replace('style:{background:y.completed?"var(--accent)":void 0}',
        'style:{borderColor:cats.color(y),background:y.completed?cats.color(y):void 0}')
replace('children:y.title}),y.pinned&&', 'children:y.title}),cats.label(y),y.pinned&&')
replace('a.jsx("input",{ref:r,"aria-label":"添加待办"', 'cats.entry,a.jsx("input",{ref:r,"aria-label":"添加待办"')

const out = new URL("out/", base)
mkdirSync(new URL("assets/", out), { recursive: true })
writeFileSync(new URL("index.html", out), html)
const assets = [
  { start: 9377502, capacity: 5761, lengthAt: 0x902d00, data: css, ext: "css" },
  { start: 9383288, capacity: 65164, lengthAt: 0x902d20, data: js, ext: "js" }
]
for (const asset of assets) {
  const path = html.match(new RegExp('assets/[^"]+\\.' + asset.ext))[0]
  writeFileSync(new URL(path, out), asset.data)
  asset.bytes = brotliCompressSync(Buffer.from(asset.data))
  console.log(asset.ext, asset.bytes.length, "/", asset.capacity)
  if (asset.bytes.length > asset.capacity) throw Error("Asset exceeds original capacity")
}

// Only replace the two static Tauri resources and their lengths in a new copy.
// Verify the entire native template, including the original HTML and resource table.
if (process.argv[2]) {
  const input = resolve(process.argv[2])
  const output = new URL("fluid-cloud-todo.exe", out)
  const native = readFileSync(input)
  for (const { start, capacity, lengthAt } of assets) {
    native.fill(0, start, start + capacity)
    native.fill(0, lengthAt, lengthAt + 8)
  }
  if (sha(native) !== "8e26f7dcbe9c8b5cb3190a01422b3f1bc0cde2bf5d9956d4ac1c71b5a0b9df73")
    throw Error("Native template does not match FluidCloud 1.3.0")
  if (brotliDecompressSync(native.subarray(0x902c0f,0x902ce7)).toString() !== html)
    throw Error("HTML does not match the native template")
  for (const { start, lengthAt, data, bytes } of assets) {
    bytes.copy(native, start)
    native.writeBigUInt64LE(BigInt(bytes.length), lengthAt)
    const end = start + Number(native.readBigUInt64LE(lengthAt))
    if (brotliDecompressSync(native.subarray(start, end)).toString() !== data)
      throw Error("Asset verification failed")
  }
  writeFileSync(output, native, { flag: "wx" })
  console.log(sha(native), output.pathname)
}
