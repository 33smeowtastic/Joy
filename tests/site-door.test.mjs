import test from 'node:test'
import assert from 'node:assert/strict'
import {checkChora,onRequest} from '../studio/peer.mjs'
import {production,peerOrigin,doorURL} from '../web/veranda.mjs'

test('an unpaired preview cannot open a real Joy or Chora door',async()=>{
  assert.equal(production.joy,null)
  assert.equal(production.chora,'https://chora.brothforge.com')
  for(const origin of [production.chora,'https://preview.example','https://preview.pages.dev']){
    assert.equal(peerOrigin('joy',origin),null)
    for(const id of ['lower0','lower14','upper0','inn'])for(const lang of ['zh','en'])
      assert.equal(doorURL('joy',id,lang,origin),null)
    const result=await onRequest({request:new Request(origin+'/joy-link/peer',{method:'HEAD'})})
    assert.equal(result.status,404)
    assert.equal(result.headers.get('X-Joy-Link'),null)
    assert.equal(result.headers.get('Cache-Control'),'no-store')
  }
})

test('only the fixed Chora ready response can confirm service, with no visitor state',async()=>{
  for(const [status,label,expected] of [[204,'chora/1',true],[200,'chora/1',true],[200,'',false],
      [200,'joy/1',false],[204,'chora/2',false],[302,'chora/1',false],[503,'chora/1',false]]){
    const requests=[]
    const ready=await checkChora((url,options)=>{
      requests.push({url,options})
      return new Response(null,{status,headers:{'X-Joy-Link':label}})
    })
    assert.equal(ready,expected)
    assert.equal(requests.length,1)
    const [{url,options}]=requests
    assert.equal(url,'https://chora.brothforge.com/joy-link/ready')
    assert.equal(options.method,'HEAD')
    assert.equal(options.credentials,'omit')
    assert.equal(options.referrerPolicy,'no-referrer')
    assert.equal(options.headers,undefined)
    assert.equal(options.redirect,'manual')
    assert.equal(options.cache,'no-store')
  }
  assert.equal(await checkChora(()=>Promise.reject(Error('offline'))),false)
  assert.equal(await checkChora(()=>({status:200,redirected:true,headers:new Headers({'X-Joy-Link':'chora/1'})})),false)
})
