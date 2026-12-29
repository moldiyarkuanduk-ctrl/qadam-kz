import {chromium,webkit} from 'playwright'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {mkdirSync,readFileSync} from 'node:fs'
import {preview} from 'vite'

const file=process.argv[2]
const server=file?null:await preview({preview:{host:'127.0.0.1',port:4196,strictPort:true}})
const url=file?pathToFileURL(file).href:'http://127.0.0.1:4196/'
const path=process.env.SHOTS||'test-results'
mkdirSync(path,{recursive:true})
const catalog=JSON.parse(readFileSync('data/catalog.json','utf8'))
const errors=[]
const check=async page=>{
 const overflow=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('article,dialog[open],.panelbody,.bar,.controls,.hero')].filter(x=>x.scrollWidth>x.clientWidth+2).map(x=>x.className||x.tagName))
 assert.deepEqual(overflow,[])
}
try{
for(const engine of [chromium,webkit]){
 const browser=await engine.launch()
 try{
 for(const width of engine===chromium?[320,390,700,768,940,1024,1280,1440,1920]:[390,1440]){
  const name=engine.name()+'-'+width
  const height=width<600?844:1000
  const page=await browser.newPage({viewport:{width,height},isMobile:width<600&&engine===chromium,hasTouch:width<600,timezoneId:'America/New_York'})
  // Windows WebKit applies the OS display scale before calculating CSS pixels.
  const adjustViewport=async()=>{
    const actual=await page.evaluate(()=>innerWidth)
    if(actual!==width) await page.setViewportSize({width:Math.round(width*width/actual),height:Math.round(height*width/actual)})
  }
  page.setDefaultTimeout(4500)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.clock.setFixedTime(new Date(catalog.updated_at))
  await page.goto(url)
  await page.waitForSelector('article')
  await adjustViewport()
  const inner=await page.evaluate(()=>innerWidth)
  console.log(name,'CSS px',inner)
  assert.ok(Math.abs(inner-width)<=1)
  await page.evaluate(()=>document.fonts.ready)
  await check(page)
  const shot=async suffix=>page.screenshot({path:path+'/'+name+suffix+'.png',animations:'disabled'})
  await shot('')
  if(width===390||width===1440){
   const click=async a=>page.locator('[data-act="'+a+'"]').first().click()
   const submit=()=>page.locator('button[type=submit]').click()
   const count=()=>page.locator('article').count()
   const start=await count()
   await click('mine');await submit()
   assert.ok(await page.locator('[role=alert]').textContent())
   await page.check('[name=interests][value=it]')
   await page.selectOption('[name=grade]','10')
   await check(page);await shot('-profile')
   await submit()
   assert.ok(await count()>0&&await count()<start)
   await page.reload()
   assert.equal(await page.locator('h1').textContent(),'Подборка для тебя')
   await click('all')
   assert.equal(await count(),start)
   await page.locator('.bookmark').first().click()
   await click('saved')
   assert.equal(await count(),1)
   await page.locator('[data-detail]').first().click()
   assert.match(await page.locator('dialog a').getAttribute('href'),/^https:/)
   await check(page)
   await page.keyboard.press('Escape')
   await click('catalog')
   await click('geo');await check(page);await shot('-geo')
   await page.check('input[value=all]');await submit()
   assert.equal(await count(),catalog.events.length)
   await click('filters')
   await page.selectOption('[name=funding]','funded')
   await check(page);await shot('-filters')
   await submit()
   assert.equal(await count(),catalog.events.filter(e=>e.final_funding==='funded').length)
   await click('reset')
   await page.locator('[data-topic=diplomacy]').click()
   assert.ok(await count() < start)
   await page.locator('[data-topic=all]').click()
   await page.fill('input[type=search]','несуществующее событие')
   assert.equal(await count(),0)
   await page.fill('input[type=search]','')
   await page.selectOption('#sort','soon')
   await click('filters')
   await page.selectOption('[name=format]','online')
   await page.selectOption('[name=age]','15')
   await page.selectOption('[name=grade]','9')
   await submit()
   await check(page)
   assert.ok(await count()>0)
   await page.evaluate(()=>{document.querySelector('article h3 button').textContent='Сверхдлинноеназвание'.repeat(20)})
   await check(page)
  }
  console.log(name,'ok')
  await page.close()
 }
 } finally{await browser.close()}
}
assert.deepEqual(errors,[])
}finally{await server?.close()}
