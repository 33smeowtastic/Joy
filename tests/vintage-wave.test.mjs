import test from 'node:test'
import assert from 'node:assert/strict'
import {vintageWave,vintageHeight,vintageFine} from '../web/vintage-wave.mjs'

const close=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<=tol,`${a} vs ${b}`)
const eps=1e-5
const dx=(f,x,z)=>(f(x+eps,z)-f(x-eps,z))/(2*eps)
const dz=(f,x,z)=>(f(x,z+eps)-f(x,z-eps))/(2*eps)

test('The optical slopes match the collision height on the edge, flanks and centre of an off-axis splash',()=>{
  const x0=-.73,z0=1.114
  for(const [age,force] of [[0,0],[.019,1],[.1,1.1],[.15,-.81],[.42,1],[.83,.9],[1.9,-.7],[2.6,1]]){
    const time=3+age,source=[x0,z0,age,force]
    const height=(x,z)=>vintageHeight(x,z,time,source,.9,.36)
    for(const r of [0,.035,.12,.36,.74,1.32,1.87,2.49,3.03]){
      for(let i=0;i<6;i++){
        const x=x0+r*Math.cos(i),z=z0+r*Math.sin(i)
        const [h,a,b]=vintageWave(x,z,time,source,.9,.36)
        close(height(x,z),h)
        close(dx(height,x,z),a,2e-7)
        close(dz(height,x,z),b,2e-7)
        assert.ok(Math.hypot(a,b)<.64)
      }
    }
    const peak=vintageWave(x0,z0,time,source)
    assert.deepEqual(peak,vintageWave(x0,z0,time,{x:x0,z:z0,age,strength:force}))
    assert.deepEqual(peak,vintageWave(x0,z0,time,{x:x0,y:z0,z:age,w:force}))
  }
})

function offset(x,z,t,f=1){
  return vintageHeight(x,z,3+t,[0,0,t,f])-vintageHeight(x,z,3+t)
}

test('Impact starts at rest, displaces the centre, rebounds once and drains. Leaving pulls in the opposite direction',()=>{
  for(const t of [-.1,0,2.24,3])assert.equal(offset(.27,-.11,t),0)
  assert.ok(Math.abs(offset(0,0,.0001))<5e-7)
  assert.ok(offset(0,0,.08)<-.04&&offset(0,0,.08)>-.075)
  assert.ok(offset(0,0,.4)>.011&&offset(0,0,.4)<.03)
  assert.ok(Math.abs(offset(0,0,1.06))<.0001)
  assert.equal(offset(1.9,1.46,.12),0)
  for(const r of [0,.38,.72,1.9])for(const t of [.1,.4,.9,1.2]){
    close(offset(r,.02,t,-.6),-.6*offset(r,.02,t))
  }
})

test('One irregular wavefront carries the crest away from the swimmer and loses height',()=>{
  const last=Array(8).fill(0)
  let previous=.05
  for(const t of [.17,.32,.53,.89,1.35]){
    let peak=0
    for(let i=0;i<last.length;i++){
      const a=i*Math.PI/4
      let r=0,best=0
      for(let s=t;s<2.1*t+.32;s+=.01){
        const h=offset(Math.cos(a)*s,Math.sin(a)*s,t)
        if(h>best){best=h;r=s}
      }
      assert.ok(r>last[i]+.12)
      last[i]=r
      peak=Math.max(peak,best)
    }
    assert.ok(Math.max(...last)-Math.min(...last)>.014)
    assert.ok(peak>.002&&peak<previous)
    previous=peak
  }
})

test('Slosh is bounded and calm mode reduces both displacement and reflected slope',()=>{
  for(let i=0;i<72;i++){
    const x=Math.sin(i)*2.82,z=Math.cos(i)*2.82,time=i*.18
    const a=vintageWave(x,z,time,null,1,1)
    assert.ok(Math.abs(a[0])<.036)
    assert.deepEqual(a,vintageWave(x,z,time,null,1,2))
    const source=[x+.12,z-.24,.12,1]
    const b=vintageWave(x,z,time,source)
    const c=vintageWave(x,z,time,source,.35)
    b.forEach((v,j)=>close(.35*v,c[j]))
  }
})

test('Capillary slopes share a height potential and lose contrast before a pixel spans a crest',()=>{
  let previous=.1
  for(const footprint of [0,.07,.12,.2,.27,.33]){
    let sum=0
    for(let i=0;i<40;i++){
      const x=i*.13-2.1,z=Math.sin(i),time=i*.4
      const f=(s,t)=>vintageFine(s,t,time,footprint)
      close(dx((s,t)=>f(s,t)[1],x,z),dz((s,t)=>f(s,t)[0],x,z),1e-7)
      const [a,b]=f(x,z)
      sum+=a*a+b*b
    }
    const rms=Math.sqrt(sum/40)
    assert.ok(rms<previous)
    previous=rms
  }
  assert.equal(previous,0)
})
