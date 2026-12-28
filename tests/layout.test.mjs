import test from 'node:test'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
import {restore} from '../studio/decode.mjs'
import {reorder} from '../studio/layout.mjs'

for(const format of [4,8]){
  test('byte layout round trip for '+format+'-byte records',async()=>{
    const original=Uint8Array.from({length:format*73},(_,i)=>i*47+(i>>3))
    const encoded=reorder(original.slice(),format,true)
    assert.notDeepEqual(encoded,original)
    const packet=Uint8Array.from(gzipSync(encoded)).buffer
    const spec={format,stored:packet.byteLength,size:original.byteLength}
    assert.deepEqual(new Uint8Array(await restore(packet,spec)),original)
    await assert.rejects(restore(packet.slice(0,-1),spec),/Incomplete download/)
    await assert.rejects(restore(packet,{...spec,size:spec.size+1}),/Incomplete download/)
  })
}
test('partial records are refused',()=>{
  assert.throws(()=>reorder(new Uint8Array(7),4,true),/Unexpected scene layout/)
})
