import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Vector3} from 'three'
import {normals} from './wine-geometry.mjs'
import {createMembrane,insidePoint} from '../web/membrane.mjs'
import {createSwim} from '../web/submerged.mjs'
import {egress,smallScale} from '../web/breakwater.mjs'

test('horizontal steering retains the dive while an actual upward stroke can interrupt it',()=>{
  for(const hz of [12,26,60])for(const move of [-1,1]){
    const swim=createSwim(),p=swim.player
    const start=insidePoint({x:0,y:8.16,z:-1,face:move,vx:.8*move,vy:-10.71})
    swim.reset(start,{calm:false})
    for(let j=0;j<Math.round(.4*hz);j++)swim.update(1/hz,{move})
    const depth=p.y
    for(let j=0;j<Math.round(.5*hz);j++)swim.update(1/hz,{move})
    assert(p.x*move>2&&depth-p.y>.29&&p.y<1.75)
    swim.reset(start,{calm:false})
    for(let j=0;j<hz*.25;j++)swim.update(1/hz,{lift:1})
    assert(p.vy>1,'held movement should not cancel the next deliberate upward stroke')
  }
})

test('the final underwater stroke meets both speed and position of the airborne arc',()=>{
  const membrane=createMembrane(normals),root=new Group()
  for(const duration of [.49,.84,.86])for(const x of [-8,0,7])for(const tilt of [-.115,.08]){
    const p=new Vector3(x,3.54,.31)
    p.vx=x/3
    const point=membrane.release(p,'surface',tilt)
    const normal=membrane.normalAt(point,tilt)
    function chest(age){
      egress(root,p,{point,normal,age,duration})
      return p.clone().sub(root.position).multiplyScalar(smallScale/root.scale.x)
        .add(new Vector3(0,8.16-4.2*smallScale,-1))
    }
    const t=.00001,a=chest(duration-t),b=chest(duration)
    assert(b.distanceTo(new Vector3(point.x,point.y+.4,point.z))<1e-6)
    assert(b.sub(a).divideScalar(t).distanceTo(new Vector3(point.vx,point.vy,0))<.01)
  }
})
