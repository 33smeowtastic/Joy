import {createSwing} from './swing.mjs'
import {createFortunes} from './fortune.mjs'
import {supply} from './stock.mjs'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {indicators,makeFermenters} from './ferment.mjs'
import {createBalance} from './balancer.mjs'
import {createFreight} from './freight.mjs'
import {createFlotilla} from './flotilla.mjs'
import {createActors} from './actors.mjs'
import {createPendants} from './pendants.mjs'
import {createDynamics} from './dynamics.mjs'
import {cellarMaps} from './varnish.mjs'
import {setupLight,garnish} from './light.mjs'
import {makeOptics} from './optics.mjs'
import {createFraming} from './lens.mjs'
import {batchArchitecture,createOcclusion} from './occlusion.mjs'
import {createLife} from './cellar-life.mjs'
import {bindPour} from './vintage.mjs'
import {createCoupe} from './coupe.mjs'
import {createTallRoom} from './tallroom.mjs'
import {createMembrane} from './membrane.mjs'
import {registerEye,enterLens} from './breakwater.mjs'
import {createDive} from './submerged.mjs'
import {perlage,createCrossing} from './crossing.mjs'
export {createFraming}

// Observe the real loop only. Loading, pause and intentional 18/30 Hz
// throttles must not count against the house. Require sustained headroom
// on the more expensive dry scene before bringing back a sharper image.
export function resolutionGovernor(onResize){
  const levels=[1,.84,.69]
  let index=0,slow=0,good=0,cooldown=0
  let overrun=0,strikes=0,borrowed=false,wasWide=false
  let trial=0,retry=0
  function apply(next){
    index=next;slow=good=overrun=strikes=0;cooldown=.85
    if(!index)borrowed=false
    onResize(levels[index],borrowed)
  }
  return function sample(dt,rest=false,reduced=false,wet=false,opening=false){
    if(!(dt>0)||!Number.isFinite(dt))return
    const wide=opening&&!rest&&!wet&&!reduced
    // A close shot earns its own slow-frame history. A few expensive
    // frames left over from the panorama cannot lock in a lower grade.
    if(wasWide&&!wide)slow=0
    wasWide=wide
    if(wet)trial=retry=0
    if(trial>0){
      trial=Math.max(0,trial-Math.min(.09,dt))
      if(!trial)retry=0
    }
    if(cooldown>0){cooldown-=Math.min(.09,dt);return}
    // The whole cellar is in view only briefly. Waiting for 18 bad
    // frames used to spend most of the opening at the wrong fill rate.
    // Measure excess time, cap the contribution of a late first rAF,
    // and resize once, directly to the appropriate existing quality step.
    if(!index&&wide){
      overrun=Math.max(0,overrun+Math.min(.036,dt-.038))
      strikes=dt>.038?strikes+1:Math.max(0,strikes-2)
      if(strikes>=4&&overrun>.105){
        borrowed=true
        apply(overrun/strikes>.026?2:1)
        return
      }
    }else overrun=strikes=0
    const limit=rest?(reduced?.089:.068):.045
    slow=dt>limit?Math.min(18,slow+1):Math.max(0,slow-2)
    // Both reductions during the opening are temporary. Once outside
    // it, a failed recovery falls back to the normal sustained limit.
    if(slow>=18&&index<levels.length-1){
      // If the higher resolution immediately stalls, require a longer
      // run of good active frames before risking another allocation.
      // Ordinary play never starts a trial of its own.
      if(trial>0){retry=Math.min(120,retry?retry*2:30);trial=0}
      borrowed=wide
      apply(index+1)
      return
    }
    if(index===0||wet||wide)return
    // Restore the original image even if the player stands at the door
    // to look around. A hall idling at its 30 Hz cap never sees 24 ms.
    if(!rest&&dt<.024||borrowed&&!opening&&rest&&dt<.038)good+=dt
    else if(dt>limit)good=Math.max(0,good-.47)
    if(good>(borrowed?2.65:retry||5.7)){
      if(borrowed||retry)trial=4
      apply(index-1)
    }
  }
}

export async function createWorld(canvas,port,{progress=()=>{},tick=()=>{},signal=()=>{},reduced=false,calm=false}={}){
  // Start every download before asking the driver for a context. Give the
  // loader a paint opportunity even when parsing a cached module is instant.
  async function firstPaint(){
    if(!performance.getEntriesByName('first-contentful-paint').length){
      await new Promise(resolve=>{
        let observer
        function painted(){clearTimeout(limit);observer?.disconnect();resolve()}
        const limit=setTimeout(painted,900)
        if(globalThis.PerformanceObserver?.supportedEntryTypes?.includes('paint')){
          observer=new PerformanceObserver(list=>{
            if(list.getEntriesByName('first-contentful-paint').length)painted()
          })
          observer.observe({type:'paint',buffered:true})
        }else requestAnimationFrame(()=>requestAnimationFrame(painted))
      })
    }
  }
  const cover=firstPaint()
  async function graphics(){
    await cover
    const renderer=new T.WebGLRenderer({canvas,powerPreference:'low-power',antialias:false,alpha:false})
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFShadowMap
    renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true
    return renderer
  }
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(30,1,.085,95)
  const sim=createDynamics({...port,reduced})
  const stock=supply(progress,cover)
  let assets
  try{
    assets=await Promise.all([
      stock.model(new GLTFLoader(),'cellar.glb'),createActors(scene,stock),cellarMaps(stock),
      stock.model(new GLTFLoader(),'cuvee.glb'),graphics()
    ])
  }finally{stock.close()}
  progress(.78)
  const [asset,actors,maps,cuvee,renderer]=assets
  const root=asset.scene
  scene.add(root)
  const lights=setupLight(scene,root,maps),decor=garnish(root,scene,maps),rig=createPendants(root,{tick})
  const swing=createSwing(root)
  const balance=createBalance(root),freight=createFreight(root),flow=createFlotilla(root),life=createLife(root,sim),coupe=createCoupe(root,maps),drop=perlage(scene,coupe,signal)
  const pour=bindPour(root,maps),tallRoom=createTallRoom(root)
  const wells=makeFermenters(root),pulse=indicators(root,rig)
  batchArchitecture(root)
  const clip=createOcclusion(root)
  const hdr=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
  if(!hdr)scene.environment=null
  const dive=await createDive({renderer,actors,asset:cuvee,environment:scene.environment,signal})
  const optics=makeOptics(renderer,scene,camera,root,hdr,maps,actors,rig,dive)
  sim.membrane=createMembrane(optics.faces)
  const fortunes=createFortunes(root)
  const crystal=root.getObjectByName('Crystal')
  const mapped=new T.PerspectiveCamera()
  const space={hall:camera,wet:false,amount:0,scale:1,showCell:false,clearance:-100}
  progress(.89)
  const {view,frame}=createFraming(camera,sim,rig,port,reduced,calm)
  const crossing=createCrossing({scene,camera,sim,actors,view,dive,rig,coupe,signal})
  let width,height,quality=1,effects=1,grade=document.documentElement.dataset.quality==='light'?'light':'fine'
  const resize=()=>{
    width=Math.max(1,canvas.clientWidth);height=Math.max(1,canvas.clientHeight)
    camera.aspect=width/height
    view.width=width;view.height=height
    const small=Math.min(width,height)<521||matchMedia('(pointer:coarse)').matches
    // The two grades keep the same scene, faces and cutaways. Smooth limits
    // fill cost from the very first frame, before the governor has samples.
    const light=grade==='light'
    const cap=light?(small?395000:980000):(small?806400:1843200)
    const ratio=light?Math.min(1.12,devicePixelRatio):Math.max(devicePixelRatio,small?1.22:1.24)
    const scale=Math.min(ratio,Math.sqrt(cap/(width*height)))*quality
    const w=Math.round(width*scale),h=Math.round(height*scale)
    // setSize clears the default framebuffer, even for unchanged sizes.
    // A late duplicate resize must not erase a paused or rotated scene.
    const changed=canvas.width!==w||canvas.height!==h
    if(changed)renderer.setSize(w,h,false)
    optics.resize(w,h)
    dive.resize(w,h)
    camera.updateProjectionMatrix()
    return changed
  }
  function setGrade(value){
    const next=value==='light'?'light':'fine'
    if(next===grade)return
    grade=next
    if(resize()&&!document.hidden)draw()
  }
  view.friend=actors.friend
  view.fortunes=fortunes
  // Exercise the actual swimmer, interior and depth shaders once at postage-
  // stamp size while the loader still covers the canvas. Only this private
  // camera visits the wine. The actor and dry scene never advance here.
  const preview=new T.PerspectiveCamera(39,1.5,.08,95)
  preview.position.set(0,1.3,8)
  preview.lookAt(0,1.2,0)
  renderer.setSize(96,64,false)
  renderer.shadowMap.enabled=false
  try{
    dive.enter()
    await dive.prepare(preview)
    dive.draw(preview,null)
  }finally{
    dive.exit()
    renderer.shadowMap.enabled=true
    renderer.shadowMap.needsUpdate=true
    renderer.setRenderTarget(null)
  }
  progress(.925)
  grade=document.documentElement.dataset.quality==='light'?'light':'fine'
  resize()
  let requested=false
  function updateViewport(){
    if(requested)return
    requested=true
    // Orientation can change with the menu or the game clock paused.
    // Repaint the same simulation state, with no free step of game time.
    window.requestAnimationFrame(()=>{
      requested=false
      if(!document.hidden&&resize())draw()
    })
  }
  window.addEventListener('resize',updateViewport)
  document.addEventListener('visibilitychange',updateViewport)
  const screenPoint=new T.Vector3()
  function project(x,y,z){
    const p=screenPoint.set(x,y,z).project(camera)
    return {x:width*(1+p.x)*.5,y:height*(1-p.y)*.5,visible:p.z<1&&p.z>-1}
  }
  function step(dt,raw={}){
    const input=crossing.input(raw)
    const spin=crystal.rotation.y+dt*.18
    sim.membrane.rotate(spin)
    const slow=view.aim&&!sim.reduced?.46:1
    const time=dt*slow
    sim.step(time,input)
    swing(time,sim,spin)
    if(!crossing.wet)fortunes.update(time,sim,view.calm)
    rig.update(time,{angle:sim.angle,reduced:sim.reduced,route:crossing.wet?'':sim.route,player:sim.player,move:input.move||0})
    if(!crossing.wet){
      actors.update(time,{...sim.player,quiet:sim.reduced||view.calm,landingIn:sim.landingIn,angle:sim.angle,time:sim.time,aim:view.aim,docked:!!rig.selected&&rig.phase!=='turn'})
    }
    frame(dt)
    // The same crystal continues to turn, including during a breach.
    flow(time,sim)
    freight(time,sim.reduced)
    balance(sim)
    wells(time,sim,crossing.wet)
    pour(time,sim,camera,crossing.wet)
    pulse(time,sim,view)
    coupe(time,sim)
    drop(time,sim,crossing.wet)
    crossing.step(dt,raw,spin)
    tallRoom(dt,sim,camera)
    decor(time*(sim.reduced?.23:1),sim,dt,camera,crossing.wet,view.aim?null:view.lockedOn)
    if(!crossing.wet){
      life(time,sim,camera)
      lights(time,actors.cat.position,sim,actors.bone.position)
    }
  }
  function draw(){
    view.paintAim?.()
    const wet=space.wet=crossing.wet
    dive.wave(sim.time,crossing.impact.wave,(view.calm||sim.reduced)?.35:1,sim.slosh)
    // Both spaces project the same open pentagon and fifteen solid panes.
    // The eye's position, never the saved image of a previous frame,
    // determines whether the room behind the glass is still in view.
    if(wet){
      space.scale=registerEye(mapped,camera,dive.root)
      space.hall=mapped;space.showCell=true
      const {clearance,immersion}=enterLens(mapped,dive.root,sim,dive.growth)
      space.clearance=clearance
      space.amount=immersion
      // At full size a manual overview can still put the eye outside.
      // Use the same physical test on the final step and the first step
      // back out, keeping the single-scene path for an immersed lens.
      if(immersion>=1){
        space.amount=1
        dive.draw(camera)
        return
      }
    }else{
      space.hall=camera;space.scale=1;space.clearance=-100;space.amount=0
      space.showCell=!!sim.arc&&sim.player.y>4.99
      if(space.showCell)dive.present(crystal.rotation.y,sim.liquid,sim.player,sim.time)
    }
    clip(space.hall,renderer.shadowMap,!wet&&view.intro<5.8&&!view.wide)
    optics.paint(sim,view,coupe,effects,crossing,space)
  }
  const sample=resolutionGovernor((q,borrowed)=>{
    // A temporary change in fill rate must not make the actors' shadows
    // disappear for the last few metres of the tracking shot.
    quality=q;effects=borrowed?1:q
    resize()
  })
  const adapt=(dt,rest)=>{
    if(crossing.transitioning||crossing.edge)return
    sample(dt,rest,sim.reduced,crossing.wet,view.intro<4.7&&!sim.started&&camera.position.z>18)
  }
  step(.001)
  if(view.intro<5.8)optics.prepareFootlight(sim.player)
  progress(.94)
  return {scene,root,sim,rig,view,fortunes,actors,camera,renderer,step,draw,adapt,setGrade,get grade(){return grade},project,crossing,dive,coupe,space}
}
