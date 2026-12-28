import test from 'node:test'
import assert from 'node:assert/strict'
import {rangeFor} from '../studio/range.mjs'

test('music sniff, suffix repeat, open-ended reads and unsatisfiable ranges',()=>{
  assert.deepEqual(rangeFor(null,12),{start:0,end:11,code:200})
  assert.deepEqual(rangeFor('bytes=0-1',12),{start:0,end:1,code:206})
  assert.deepEqual(rangeFor('bytes=5-',12),{start:5,end:11,code:206})
  assert.deepEqual(rangeFor('bytes=3-977',12),{start:3,end:11,code:206})
  assert.deepEqual(rangeFor('bytes=-6',12),{start:6,end:11,code:206})
  for(const v of ['bytes=3-1','bytes=16-','bytes=-0','bytes=1-3,4-8'])assert.equal(rangeFor(v,12).code,416)
})
