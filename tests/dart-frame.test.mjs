import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,PerspectiveCamera,Vector3} from 'three'
import {createDynamics} from '../web/dynamics.mjs'
import {createFraming} from '../web/lens.mjs'
import {dartFace,facePoint} from '../web/dartboard.mjs'

// Test the lens against the actual scoring plane, without the cabinet model.
function target(){
  const wall=new Group(),dial=new Group()
  wall.position.copy(dartFace)
  wall.add(dial)
  return {anchor:key=>key==='dart'?dial:null}
}

test('the practice bay frames both the scoring face and the paw, then hands off to the rail beyond it',()=>{
  const fortunes=target()
  const d=dartFace
  for(const [width,height] of [[1088,612],[390,844],[320,844],[844,390]]){
    for(const x of [6,8.08,8.12,9.47,10.82,11.55,12.30]){
      const port={x,y:4.2},sim=createDynamics(port)
      const camera=new PerspectiveCamera(30,width/height,.085,95)
      const {frame,view}=createFraming(camera,sim,{busy:false},port)
      Object.assign(view,{width,height,intro:8,fortunes,aim:true})
      for(let i=0;i<112;i++){sim.step(1/30,{action:true});frame(1/30)}
      const p=sim.player
      assert.equal(p.platform,'east2')
      assert.equal(view.atDartboard,x>=8.12)
      if(!view.atDartboard)continue
      const points=[new Vector3(p.x,p.y,p.z),new Vector3(p.x,p.y+.93,p.z)]
      for(let k=0;k<24;k++){
        const a=k*Math.PI/12
        points.push(facePoint(d.rim*Math.cos(a),d.rim*Math.sin(a)))
      }
      for(const point of points){
        const uv=point.project(camera)
        assert(Math.abs(uv.x)<.94&&Math.abs(uv.y)<.94&&Math.abs(uv.z)<1,JSON.stringify({x,width,height,uv}))
      }
    }
  }
})

test('a drum drop settles before turning, a rebound skips the wall and a running pass eases both ways',()=>{
  const fortunes=target()
  for(const [width,height,hz,calm,reduced] of [[1088,612,60],[390,844,30],[320,844,60,true],[844,390,60,false,true]]){
    for(const mode of ['drop','rebound','run']){
      const port=mode==='run'?{x:6,y:4.2}:{x:10.1,y:6.31}
      const sim=createDynamics(port),camera=new PerspectiveCamera(30,width/height,.085,95)
      const {view,frame}=createFraming(camera,sim,{busy:false},port,reduced,calm)
      Object.assign(view,{width,height,intro:8,fortunes})
      const dir=new Vector3()
      function tick(input){
        sim.step(1/hz,{action:true,reduced,...input})
        frame(1/hz)
        camera.getWorldDirection(dir)
        return Math.atan2(dir.x,-dir.z)*180/Math.PI
      }
      let prev=0,peak=0,maximum=0,landed=-1,rebounded=false
      for(let i=0;i<hz*2;i++)prev=tick()
      for(let i=0;i<hz*5;i++){
        const t=i/hz,again=mode==='rebound'&&landed===i-1&&i>0
        const yaw=tick(mode==='run'?{move:t<.95?1:sim.player.x>6.7?-1:0,boost:true}:
          {jump:i===0||again,down:i===0})
        const p=sim.player
        if(p.platform==='east2'&&landed<0)landed=i
        if(landed>=0&&!p.grounded)rebounded=true
        if(mode==='drop'&&i===landed)assert(Math.abs(yaw)<.01)
        peak=Math.max(peak,Math.abs(yaw-prev)*hz)
        maximum=Math.max(maximum,yaw)
        prev=yaw
      }
      const label=JSON.stringify({width,mode,peak,maximum,prev})
      assert(landed>=0&&peak<(calm||reduced?36:48),label)
      if(mode==='rebound')assert(rebounded&&maximum<.01,label)
      else assert(maximum>16&&maximum<24,label)
      if(mode==='drop')assert(Math.abs(prev-maximum)<.01,label)
      if(mode==='run')assert(Math.abs(prev)<.01,label)
    }
  }
})

test('wall aim temporarily fits a zoomed-out or pinched-in phone and restores that precise distance',()=>{
  const fortunes=target()
  for(const goal of [.58,-1.84,-.49]){
    const port={x:9.47,y:4.2},sim=createDynamics(port),camera=new PerspectiveCamera(30,390/844,.085,95)
    const {view,frame}=createFraming(camera,sim,{busy:false},port)
    Object.assign(view,{width:390,height:844,intro:8,fortunes,goal})
    const dir=new Vector3()
    let prev=0,peak=0
    function advance(n){
      for(let i=0;i<n;i++){
        sim.step(1/60,{action:true});frame(1/60)
        camera.getWorldDirection(dir)
        const yaw=Math.atan2(dir.x,-dir.z)*180/Math.PI
        peak=Math.max(peak,Math.abs(yaw-prev)*60)
        prev=yaw
      }
    }
    advance(230)
    const start=camera.position.clone()
    peak=0
    view.aim=true;advance(22)
    const partial=prev
    view.aim=false;advance(15)
    assert(partial>3&&partial<17&&prev>0)
    view.aim=true;advance(82)
    for(const p of [facePoint(.83),facePoint(-.83),new Vector3(9.47,4.2,3.6)]){
      const v=p.project(camera)
      assert(Math.max(Math.abs(v.x),Math.abs(v.y))<.94)
    }
    advance(60)
    const fit=camera.position.clone()
    view.aim=false;view.pendingShot=true;advance(40)
    view.pendingShot=false;advance(44)
    assert(camera.position.distanceTo(fit)<.01)
    advance(192)
    assert(peak<48,JSON.stringify({goal,peak}))
    assert.equal(view.goal,goal)
    assert(camera.position.distanceTo(start)<.001)
  }
})
