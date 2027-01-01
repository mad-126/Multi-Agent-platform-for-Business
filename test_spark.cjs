const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')

function renderer(lang){
 const sandbox=vm.createContext({
  document:{querySelector:()=>null},
  window:{addEventListener(){}},
  localStorage:{lang},
  navigator:{language:lang},
  location:{hash:''},
 })
 for(const file of ['app.js','ops.js']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'static',file),'utf8'),sandbox)
 }
 return sandbox.spark
}

const reading=(period,value,unit='min')=>({period,value,unit,status:'met'})
const series=(values,unit='min')=>values.map((value,i)=>reading('2026-12-'+String(i+1).padStart(2,'0'),value,unit))
function accessibleName(markup){
 assert.match(markup,/role="img"/)
 const name=markup.match(/aria-label="([^"]+)"/)
 assert.ok(name,'the chart must have an accessible name')
 return name[1].replace(/&#(\d+);/g,(_,code)=>String.fromCharCode(Number(code)))
}

test('English trend describes endpoints, date range and units including zero',()=>{
 const html=renderer('en')(series([0,5]),0)
 const name=accessibleName(html)
 assert.match(name,/Dec 1, 2026/)
 assert.match(name,/Dec 2, 2026/)
 assert.match(name,/0 min/)
 assert.match(name,/5 min/)
 assert.match(html,/<polyline/)
 assert.doesNotMatch(html,/NaN|Infinity/)
})

test('Russian flat trend stays localized and preserves a flat chart',()=>{
 const html=renderer('ru')(series([7,7],'мин'),1)
 const name=accessibleName(html)
 assert.match(name,/Динамика/)
 assert.match(name,/1 дек\./)
 assert.match(name,/2 дек\./)
 assert.match(name,/7 мин.*7 мин/)
 assert.match(html,/points="0\.00,27\.00 240\.00,27\.00"/)
})

test('missing middle or endpoint is announced, rather than inventing a trend',()=>{
 for(const lang of ['en','ru']){
  const missing=lang==='en'?/missing reading/i:/нет замера/i
  let html=renderer(lang)(series([3,null,5]),2)
  let name=accessibleName(html)
  assert.match(name,missing)
  assert.match(name,/3 min.*5 min/)
  assert.match(html,/class="gap"/)
  assert.doesNotMatch(html,/<polyline/)
  html=renderer(lang)(series([null,0]),2)
  name=accessibleName(html)
  assert.match(name,missing)
  assert.match(name,/0 min/)
 }
})

test('one or zero readings have a useful fallback',()=>{
 const spark=renderer('en')
 assert.match(accessibleName(spark([])),/No readings/)
 const name=accessibleName(spark(series([4]),3))
 assert.match(name,/4 min/)
 assert.match(name,/not enough readings/i)
})

test('description covers only the visible twelve readings and escapes the unit',()=>{
 const html=renderer('en')(series([...Array(13).keys()],'m"<&'),4)
 const name=accessibleName(html)
 assert.doesNotMatch(name,/Dec 1, 2026/)
 assert.match(name,/Dec 2, 2026/)
 assert.match(name,/Dec 13, 2026/)
 assert.match(name,/1 m"<&.*12 m"<&/)
 assert.doesNotMatch(html,/aria-label="[^"]*m"<&/)
})
