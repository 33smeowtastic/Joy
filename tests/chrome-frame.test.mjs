import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'

test('an expanded toolbar holds the idle frame only for the duration of the interaction',()=>{
  const events={}
  let now=0,open=false
  const node=()=>({inert:false,contains:()=>false,matches:()=>false,dataset:{},hidden:true})
  const rim=node(),items=new Map()
  const document={body:{classList:{contains:()=>false}},addEventListener(){},
    querySelector:()=>rim,getElementById(id){if(!items.has(id))items.set(id,node());return items.get(id)}}
  const code=readFileSync(new URL('../web/chrome.mjs',import.meta.url),'utf8')
  const make=vm.runInNewContext(code.replace('export function createChrome','function createChrome')+'\ncreateChrome',{
    document,performance:{now:()=>now},matchMedia:()=>({matches:true}),
    addEventListener:(name,f)=>{events[name]=f}
  })
  const ui=make({room:{sim:{player:{grounded:true,vx:0}},view:{intro:9},crossing:{},actors:{friend:{}},rig:{}},
    toss:{},menu:node(),holdingFrame:()=>open})
  ui.tick({})
  assert(!rim.inert)
  now=8500;ui.tick({})
  assert(rim.inert)
  open=true;ui.tick({})
  assert(!rim.inert&&!items.get('legal').inert)
  now+=8000;ui.tick({move:1})
  assert(!rim.inert&&!items.get('legal').inert)
  open=false;ui.tick({move:1})
  assert(rim.inert&&items.get('legal').inert)
})
