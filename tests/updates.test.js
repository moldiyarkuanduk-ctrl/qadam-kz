import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validUpdate } from '../src/updates.js'
const data=JSON.parse(readFileSync('data/catalog.json','utf8'))
const old={updated_at:'2020-01-01T00:00:00Z'}
test('a newer release is accepted, an older release cannot roll back live data',()=>{
  assert.ok(validUpdate(data,old))
  assert.equal(validUpdate(data,data),false)
  assert.equal(validUpdate(old,data),false)
})
test('malformed responses and unsafe links leave current cards intact',()=>{
  assert.equal(validUpdate({...data,events:null},old),false)
  assert.equal(validUpdate({...data,events:[{...data.events[0],source_url:'javascript:alert(1)'}]},old),false)
  assert.equal(validUpdate({...data,events:[{...data.events[0],category:['not-a-category']}]},old),false)
})
