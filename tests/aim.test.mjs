import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {freeAim,QUICK_RANGE} from '../web/play.mjs'

test('a mouse tap reaches one fixed distance for wide, narrow, tilted and zoomed cameras',()=>{
  assert.equal(QUICK_RANGE,7.25)
  for(const [w,h,z] of [[1280,720,10],[390,844,13],[740,360,45],[360,760,67]]){
    const cam=new T.PerspectiveCamera(31.7,w/h,.08,96)
    cam.position.set(.73,2.53,z)
    cam.lookAt(.43,1.7,3)
    cam.rotateZ(.09)
    cam.updateMatrixWorld()
    const eye=cam.getWorldDirection(new T.Vector3())
    const paw=new T.Vector3(.09,1.22,3.63)
    const p=paw.clone().project(cam)
    const x=(1+p.x)*w/2,y=(1-p.y)*h/2
    for(const [a,b] of [[0,0],[.5*w,h],[w,h],[w*.623,h*.27],[x,y]]){
      const to=freeAim(cam,paw,a,b,w,h)
      assert(Math.abs(to.distanceTo(paw)-7.25)<1e-7)
      assert(Math.abs(to.clone().sub(paw).dot(eye))<1e-7)
      const q=to.project(cam)
      const dx=(q.x-p.x)*w/2,dy=(p.y-q.y)*h/2
      assert(Math.abs(dx*(b-y)-dy*(a-x))<1e-5)
      if(x!==a||y!==b)assert(dx*(a-x)+dy*(b-y)>0)
    }
  }
})
