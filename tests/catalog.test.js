import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse} from 'yaml'
import {inRange,matches,instant,DAY,audience,funding,order} from '../src/catalog.js'

const now=Date.parse('2026-12-01T10:00:00Z')
const smart={home:'Шымкент',scope:'smart',online:true}
const row=(city,days,extra={})=>({city,country:'Казахстан',grades:[9,10],category:['it'],format:'offline',
  deadline_iso:new Date(now+days*DAY).toISOString(), ...extra})
for(const [days,almaty,kz] of [[.2,false,false],[2.999,false,false],[3,false,false],[6.999,false,false],[7,true,false],[13.999,true,false],[14,true,true],[30,true,true],[60,true,true]]){
  test('Smart geography at '+days+' days',()=>{
    assert.ok(inRange(row('Шымкент',days),smart,now))
    for(const city of ['Алматы','Астана'])assert.equal(inRange(row(city,days),smart,now),almaty)
    assert.equal(inRange(row('Караганда',days),smart,now),kz)
    for(const qualifier of [false,true]){
      const event=row('Ташкент',days,{country:'Узбекистан',format:'hybrid',online_qualifier:qualifier})
      assert.equal(inRange(event,smart,now),kz&&qualifier)
    }
  })
}
test('Online switch, home city and manual geography',()=>{
  const online=row(null,1,{format:'online',country:'Мир'})
  assert.ok(inRange(online,smart,now))
  assert.ok(!inRange(online,{...smart,online:false},now))
  assert.ok(inRange(row('Астана',1),{...smart,home:'Астана'},now))
  assert.ok(inRange(row('Семей',1),{...smart,scope:'kz'},now))
  assert.ok(!inRange(online,{...smart,scope:'kz'},now))
  assert.ok(inRange(row('Лондон',1,{country:'UK'}),{...smart,scope:'all'},now))
})
test('Deadline first, start fallback, expired hidden even with override',()=>{
  const next=new Date(now+14*DAY).toISOString()
  assert.ok(!inRange(row('Алматы',2,{event_date_iso:next}),smart,now))
  assert.ok(inRange(row('Алматы',2,{event_date_iso:next,deadline_iso:null}),smart,now))
  assert.ok(!inRange(row('Шымкент',0),{...smart,scope:'all'},now))
  assert.equal(instant('2027-01-01'),Date.parse('2027-01-01T18:59:59.999Z'))
})
for(const f of Object.keys(funding))test('Funding '+f,()=>{
  for(const status of Object.keys(funding))assert.equal(matches(row('Алматы',9,{final_funding:status}),{funding:f},smart,now),f===status)
})
test('Profile and exact filters',()=>{
  const e=row('Шымкент',2,{age_min:13,age_max:16})
  assert.ok(audience(e,{age:13,grade:9}))
  assert.ok(!audience(e,{age:17}))
  assert.ok(!audience(e,{grade:8}))
  assert.ok(audience(row('Алматы',9),{grade:10,age:16}))
  assert.ok(audience({...e,grades:[]},{grade:10,age:16}))
  assert.ok(!audience({...e,grades:[]},{grade:10,age:18}))
  assert.ok(matches(e,{category:'it',format:'offline'},smart,now,{interests:['it'],grade:9}))
  assert.ok(!matches(e,{},smart,now,{interests:['creative'],grade:9}))
  assert.ok(!matches(e,{format:'hybrid'},smart,now))
  assert.equal(order([row(null,4),e],'soon',now)[0],e)
})
test('Workflow runs at 09:00 and 21:00 UTC+5 with verified build before Pages',()=>{
  const workflow=parse(readFileSync('.github/workflows/catalog.yml','utf8'))
  assert.deepEqual(workflow.on.schedule,[{cron:'0 4,16 * * *'}])
  const hours=workflow.on.schedule[0].cron.split(' ')[1].split(',').map(h=>(+h+5)%24)
  assert.deepEqual(hours,[9,21])
  assert.equal(workflow.jobs.publish.needs,'update')
  const steps=workflow.jobs.update.steps.map(s=>s.run||s.uses)
  assert.ok(steps.includes('python -m pipeline.run')&&steps.indexOf('python -m pipeline.run')<steps.indexOf('npm run build'))
  assert.ok(steps.at(-1).includes('upload-pages-artifact'))
})
