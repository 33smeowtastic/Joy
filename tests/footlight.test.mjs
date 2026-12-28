import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {footlight} from '../web/footlight.mjs'
import {foreground} from '../web/cutaway.mjs'
import {resolutionGovernor} from '../web/world.mjs'

test('the shadow lens isolates both actual actors on the floor, only the cat upstairs, and restores the house on exit',()=>{
  const cat=new T.Mesh(),bone=new T.Mesh(),other=new T.Mesh()
  const scene=new T.Scene(),main=new T.WebGLRenderTarget(1,1)
  const bg=scene.background=new T.Color(0xffd0af)
  scene.add(cat,bone,other)
  bone.position.set(-11.9,0,3.5)
  let visits=0,active=main
  const renderer={shadowMap:{autoUpdate:false,needsUpdate:true},getRenderTarget:()=>active,setRenderTarget:t=>{active=t},
    render(s,camera){
      ++visits
      assert.notEqual(active,main)
      assert.equal(s,scene)
      assert.equal(renderer.shadowMap.needsUpdate,false)
      assert.deepEqual([cat,bone,other].map(o=>camera.layers.test(o.layers)),[true,visits===1,false])
      if(visits===3)throw Error('interrupted')
    }}
  const p={x:-11.1,y:0,z:3.6}
  const {cast,floor,lightSpace}=footlight(renderer,scene,{cat,bone})
  const view={dof:1,cross:0}
  cast(p,{dof:0,cross:0},1)
  cast(p,view,.69)
  cast(p,{...view,cross:.6},1)
  assert.equal(visits,0)
  cast(p,view,1)
  assert.equal(visits,1)
  assert.equal(floor.x,0)
  assert.ok(floor.y>.3)
  const feet=new T.Vector3(p.x,0,p.z).applyMatrix4(lightSpace)
  assert.ok(Math.abs(feet.x)<.45&&Math.abs(feet.y)<.45)
  p.y=8.419
  cast(p,view,1)
  assert.equal(floor.x,8.419)
  assert.throws(()=>cast(p,view,1),/interrupted/)
  assert.equal(active,main)
  assert.equal(scene.background,bg)
  assert.equal(scene.overrideMaterial,null)
  assert.equal(renderer.shadowMap.needsUpdate,true)
  for(const mesh of [cat,bone,other])assert.equal(mesh.layers.isEnabled(0),true)
})

test('the amber glimpse matches a tilted perspective, runs only near a foreground hook and cannot leak camera state',async()=>{
  const {sightline}=await import('../web/footlight.mjs')
  for(const aspect of [1280/720,390/844]){
    const scene=new T.Scene(),cat=new T.Mesh(),other=new T.Mesh(),light=new T.PointLight()
    const main=new T.WebGLRenderTarget(1,1),cam=new T.PerspectiveCamera(31,aspect,.085,95)
    cam.position.set(-.71,4.3,12.2);cam.up.set(.1,.995,0);cam.lookAt(.16,2.63,3.2);cam.updateMatrixWorld()
    const bg=scene.background=new T.Color(0x231418)
    scene.add(cat,other,light)
    cat.position.set(-.06,2.25,3.28)
    const pt=cat.position.clone().add(new T.Vector3(.12,.71,-.28))
    let active=main,visits=0,cropped
    const renderer={shadowMap:{needsUpdate:true},getRenderTarget:()=>active,setRenderTarget:t=>{active=t},
      render(s,camera){
        visits++
        assert.notEqual(active,main)
        assert.equal(s.background,null)
        assert.equal(renderer.shadowMap.needsUpdate,false)
        assert.deepEqual([cat,other,light].map(o=>camera.layers.test(o.layers)),[true,false,true])
        cropped=pt.clone().project(camera)
        if(visits===2)throw Error('interrupted')
      }}
    const hook={x:0,y:2.436,z:4.65}
    const {read,rect}=sightline(renderer,scene,cat,{targets:[hook]},false)
    for(const p of [{x:0,y:0,z:3.6,grounded:true},{x:3,y:2,z:5.25},{x:0,y:.05,z:3.6}])read(cam,p,{cross:0})
    read(cam,cat.position,{cross:.4,wet:1})
    assert.equal(visits,0)
    read(cam,cat.position,{cross:0})
    assert.equal(visits,1)
    const v=pt.clone().project(cam)
    assert(Math.abs(((v.x+1)*.5-rect.x)*rect.z-(cropped.x+1)*.5)<1e-6)
    assert(Math.abs(((v.y+1)*.5-rect.y)*rect.w-(cropped.y+1)*.5)<1e-6)
    assert(Math.abs(v.z-cropped.z)<1e-6)
    assert.throws(()=>read(cam,cat.position,{cross:0}),/interrupted/)
    assert.equal(active,main)
    assert.equal(scene.background,bg)
    assert.equal(renderer.shadowMap.needsUpdate,true)
    assert.equal(rect.z,0)
  }
})

test('one foreground carriage softens only across the eye line and leaves no layer or shadow state behind',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(37,1,.085,95)
  const main=new T.WebGLRenderTarget(1824,980),bg=scene.background=new T.Color()
  const cat=new T.Mesh(),light=new T.PointLight()
  const lamps=[new T.Group(),new T.Group()]
  for(const o of lamps)o.add(new T.Mesh())
  scene.add(cat,light,...lamps);camera.position.set(0,3,11);camera.layers.enable(7)
  const mask=camera.layers.mask,at={x:0,y:2.6,z:.13}
  const targets=[{id:0,x:.16,y:3.21,z:3},{id:1,x:.12,y:3.21,z:-4}]
  const rig={targets,carriage:id=>lamps[id]}
  let active=main,visits=[],interrupted=0
  const renderer={shadowMap:{needsUpdate:true},setRenderTarget:t=>{active=t},
    render(s,c){
      visits.push(active)
      if(active!==main){
        assert(active.width<=823)
        assert.equal(s.background,null)
        assert.equal(this.shadowMap.needsUpdate,false)
        assert.deepEqual([cat,light,...lamps.map(o=>o.children[0])].map(m=>c.layers.test(m.layers)),[false,true,true,false])
      }else{
        assert.equal(s.background,bg)
        assert.equal(c.layers.mask,mask)
        assert.equal(lamps[1].visible,true)
        assert.equal(lamps[0].visible,visits.length===1)
      }
      if(visits.length===interrupted)throw Error('stop')
    }}
  const pass=foreground(renderer,scene,rig,false)
  for(const route of ['', 'well','out']){
    for(interrupted=0;interrupted<=(route?2:0);interrupted++){
      visits=[]
      const draw=()=>pass.render(main,camera,at,route)
      if(interrupted)assert.throws(draw,/stop/)
      else{assert.equal(draw(),!!route);assert.equal(visits.length,route?2:1)}
      assert.equal(active,main)
      assert.equal(scene.background,bg)
      assert.equal(camera.layers.mask,mask)
      assert.equal(lamps[0].visible,true)
      assert.equal(lamps[0].children[0].layers.mask,1)
      assert.equal(renderer.shadowMap.needsUpdate,true)
    }
  }
  visits=[];interrupted=0;targets[0].x=3.17
  assert.equal(pass.render(main,camera,at,'well'),false)
  assert.equal(pass.dim.value,0)
})

test('intentional frame caps and a single startup stall do not soften the image, sustained slow frames can recover',()=>{
  const moves=[]
  const sample=resolutionGovernor(scale=>moves.push(scale))
  const run=(n,...args)=>{for(let i=0;i<n;i++)sample(...args)}
  sample(.98)
  run(120,1/18,true,true)
  run(120,1/30,true)
  run(90,1/30)
  assert.deepEqual(moves,[])
  run(112,.078)
  assert.deepEqual(moves,[.84,.69])
  run(400,1/60,false,false,true)
  run(230,1/30,true)
  assert.deepEqual(moves,[.84,.69])
  run(900,1/60)
  assert.deepEqual(moves,[.84,.69,.84,1])
  run(20,.094,true,true)
  assert.equal(moves.at(-1),.84)
})

test('Both high arcs clear the front track without changing layers or waking a hidden pawl',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(32,390/844,.08,95)
  const rail=new T.Group(),rotor=new T.Group(),pawl=new T.Group()
  rail.name='JoyTrack';rotor.name='JoyRotor';pawl.name='JoyPawl'
  for(const o of [rail,rotor,pawl]){o.add(new T.Mesh());scene.add(o)}
  pawl.visible=false
  const beam=rail.children[0]
  beam.layers.enable(6)
  const mask=beam.layers.mask
  const main=new T.WebGLRenderTarget(390,844)
  let target=main,draws=0,fail=false,allocations=0
  const renderer={
    shadowMap:{needsUpdate:true},
    initRenderTarget(t){
      if(!t.userData){t.userData={};allocations++}
    },
    setRenderTarget(t){target=t},
    render(s,c){
      draws++
      if(target!==main){
        assert(c.layers.test(beam.layers)&&rail.visible&&rotor.visible)
      }else if(pass.rail.value>.01){
        assert(!rail.visible&&!rotor.visible&&!pawl.visible)
        if(fail)throw Error('stopped')
      }
    }
  }
  const pass=foreground(renderer,scene,{targets:[]},true)
  pass.resize(390,844)
  assert.equal(allocations,1)
  for(const [height,eyeZ,y,z] of [[10.78,9.53,7.22,-.82],[10.37,7.89,6.85,-3.46]]){
    camera.position.set(-.27,height,eyeZ)
    for(const stop of [false,true]){
      draws=0;fail=stop
      const paint=()=>pass.render(main,camera,{x:-.33,y,z,grounded:false},'well')
      if(fail)assert.throws(paint,/stopped/)
      else assert.equal(paint(),true)
      assert.equal(draws,2)
      assert(pass.rail.value>.9)
      assert.equal(pass.dim.value,0)
      assert(rail.visible&&rotor.visible&&!pawl.visible)
      assert.equal(mask,beam.layers.mask)
      assert.equal(target,main)
      assert.equal(allocations,1)
    }
  }
  camera.position.set(0,6.8,12)
  assert.equal(pass.render(main,camera,{x:0,y:4.7,z:1.45},'well'),false)
  assert.equal(pass.rail.value,0)
})
