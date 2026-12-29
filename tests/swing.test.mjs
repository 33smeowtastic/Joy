import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Vector3,ShaderLib,Mesh,MeshStandardMaterial} from 'three'
import {normals} from './wine-geometry.mjs'
import {createSwing,linkLength} from '../web/swing.mjs'
import {createDynamics} from '../web/dynamics.mjs'
import {createMembrane} from '../web/membrane.mjs'

// A transform rig only. The joints and payloads need no renderable scene.
function suspension(){
  const rig=new Group()
  function joint(name,y=0,z=0){
    const node=new Group()
    node.name=name
    node.position.set(0,y,z)
    rig.add(node)
    return node
  }
  joint('Crystal',8.16,-1)
  joint('Must',8.16,-1)
  joint('JoySpindle',8.16,-1).add(new Mesh(undefined,new MeshStandardMaterial()))
  joint('JoyCarrier')
  for(const arm of ['West','East','Rear'])joint('JoySuspension'+arm,12.932)
  for(const load of ['Ruby','Gill','GillHigh','Amber'])joint('JoySampler'+load)
  return rig
}

test('the common rail, three pin joints, glass and liquid follow one arc with independent damped loads',()=>{
  for(const hz of [12,60,120]){
    const root=suspension(),swing=createSwing(root)
    const sim=createDynamics({x:-11.1}),dt=1/hz
    sim.membrane=createMembrane(normals)
    const find=name=>root.getObjectByName(name)
    const ring=find('JoySpindle'),vat=find('Crystal'),wine=find('Must')
    const arms=['West','East','Rear'].map(s=>find('JoySuspension'+s))
    const end=new Vector3(),ref=new Vector3()
    let lag=0,maxSeat=0,fluid=0,spread=0
    for(let i=1;i<=9*hz;i++){
      sim.step(dt,{action:true})
      const spin=i*dt*.18
      vat.rotation.y=spin
      const seat=swing(dt,sim,spin)
      lag=Math.max(lag,seat.x)
      maxSeat=Math.min(maxSeat,seat.x)
      fluid=Math.max(fluid,Math.abs(seat.liquid-sim.liquid))
      const angles=seat.loads.map(w=>w.node.rotation.z)
      spread=Math.max(spread,Math.max(...angles)-Math.min(...angles))
      assert(Math.abs(seat.tilt)<=.148&&seat.y>=0)
      for(const arm of arms){
        arm.localToWorld(end.set(0,-linkLength,0))
        ref.copy(arm.position).y-=linkLength
        ref.add(find('JoyCarrier').position)
        assert(end.distanceTo(ref)<1e-6)
      }
      assert(wine.position.equals(vat.position))
      assert(ring.localToWorld(end.set(0,0,0)).distanceTo(vat.position)<1e-6)
      assert(Math.abs(wine.rotation.y-spin)<1e-8)
      const x=seat.x+.41
      assert(Math.abs(sim.membrane.height(x,-1,seat.liquid)-vat.position.y-.41*Math.tan(seat.liquid))<1e-6)
    }
    assert(lag>.11&&maxSeat<-.4&&fluid>.02&&spread>.05)
    assert(Math.abs(sim.angle+sim.cradle.tilt)<.003)
    assert(Math.abs(sim.cradle.liquid+sim.angle)<.002)
  }
})

test('the near shoe retreats to the two side pins before the paws cross the pentagon',()=>{
  const root=suspension(),swing=createSwing(root)
  const sim=createDynamics({x:6.44,y:8.419})
  sim.membrane=createMembrane(normals)
  const table=root.getObjectByName('JoySpindle'),shader={...ShaderLib.standard,uniforms:{}}
  table.children[0].material.onBeforeCompile(shader)
  const stop=shader.uniforms.raceStop
  assert(stop.value>2.64)
  for(let i=0;i<120&&!sim.contact;i++){
    sim.step(1/60,{jump:i===0})
    swing(1/60,sim,sim.time*.18)
    if(Math.abs(sim.player.x)<3.77)assert(stop.value<-.56)
  }
  assert(sim.contact&&sim.cradle.x===0)
  assert(Math.abs(stop.value+.58)<.0001)
  sim.surface(sim.membrane.release({x:0,z:0,vx:0},'surface'))
  for(let i=0;i<121;i++){
    sim.step(1/60)
    swing(1/60,sim,sim.time*.18)
  }
  assert(sim.player.grounded&&stop.value>2.64)
})
