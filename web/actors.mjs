import {localModel,pocketScreen} from './stock.mjs'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {apron,carryLamp,createFriend} from './friend.mjs'

const scale=.722,footLift=.002,swimCentre=.4
const { clamp, smoothstep, lerp } = T.MathUtils
const close = (x,y,k,dt) => lerp(x,y,1-Math.exp(-k*dt))

// Short contact penumbra. Its plane lives on the actual deck, never on the
// airborne character or on a projected screen-space floor.
export function contact(parent,width) {
  const N=32, pixels=new Uint8Array(N*N*4)
  for (let i=0;i<N*N;i++) {
    const r=((i%N+.5)/N*2-1)**2+((Math.floor(i/N)+.5)/N*2-1)**2
    pixels[i*4+3]=Math.round(255*(1-Math.min(1,r))**3)
  }
  const tex=new T.DataTexture(pixels,N,N)
  tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  const foot=new T.Mesh(new T.PlaneGeometry(width,width*.62),
    new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,toneMapped:false}))
  foot.rotation.x=-Math.PI/2
  parent.add(foot)
  return foot
}

// A short skeletal handoff. Restore the live, unblended sample before
// advancing the mixer. This matters for tracks constant across two ticks,
// particularly the tiny lid, lip and skirt channels.
function poseBuffer(turn){
  const bones=[]
  turn.traverse(o=>{
    if(o===turn||o.isBone)bones.push({o,p:o.position.clone(),q:o.quaternion.clone(),s:o.scale.clone(),
      pos:new T.Vector3(),rot:new T.Quaternion(),size:new T.Vector3()})
  })
  let applied=false
  function hold(){
    applied=false
    for(const {o,p,q,s} of bones){
      p.copy(o.position);q.copy(o.quaternion);s.copy(o.scale)
    }
  }
  function clear(){
    if(!applied)return
    for(const {o,pos,rot,size} of bones){
      o.position.copy(pos);o.quaternion.copy(rot);o.scale.copy(size)
    }
  }
  function mix(weight){
    applied=weight>0
    if(!applied)return
    for(const {o,p,q,s,pos,rot,size} of bones){
      pos.copy(o.position);rot.copy(o.quaternion);size.copy(o.scale)
      o.position.lerp(p,weight);o.quaternion.slerp(q,weight);o.scale.lerp(s,weight)
    }
  }
  return {hold,clear,mix}
}

function traveller(parent, gltf, cat) {
  const pivot=new T.Group()
  const turn=new T.Group()
  parent.add(pivot)
  pivot.add(turn)
  const body=gltf.scene
  turn.add(body)
  pivot.name=cat?'Meow-O':'骨头 · 知白'
  turn.scale.setScalar(scale)
  if(!cat)body.rotation.y=Math.PI
  body.traverse(o=>{
    if(!o.isMesh)return
    // Only architecture is baked into the one-shot shadow map.
    o.castShadow=false
    o.receiveShadow=true
    if(o.isSkinnedMesh)o.frustumCulled=false
    // Preserve albedo, roughness, metallic and normal maps. A warm side
    // card catches only the pile at the silhouette of the dark costume.
    if(cat&&['velvet','silk','hide','cashmere','down'].includes(o.material.name)){
      o.material.onBeforeCompile=s=>{
        s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
          float pile=1.-max(0.,dot(normalize(vViewPosition),normal));
          float brassCard=max(0.,dot(normal,normalize(vec3(-.55,.83,-.11))));
          outgoingLight+=vec3(.38,.157,.050)*pow(pile,2.1)*brassCard+.058*sqrt(max(diffuseColor.rgb,vec3(0.)));
          #include <opaque_fragment>`)
      }
      o.material.customProgramCacheKey=()=> 'joy-velvet-1'
    }
  })
  const mixer=new T.AnimationMixer(body)
  const clips={}
  for(const name of cat ? ['idle','walk','held','land'] : ['idle','walk']) {
    const clip=gltf.animations.find(c=>c.name===name)
    if(!clip)throw Error(pivot.name+' · '+name)
    clips[name]=mixer.clipAction(clip).play()
  }
  const joints=Object.fromEntries((cat?
    ['Head','ArmL','ArmR','ElbowR','ElbowL','HandL','HandR','EarL','EarR','Tail00','Chest','ThighL','ThighR','ShinL','ShinR','BootL','BootR']:
    ['head','lantern','chest','arm_1','forearm_1','hand_1','bell1','bell2','bell3','bell4','bell5','bell6']
  ).map(key=>[key,body.getObjectByName(cat?key:'M_·_'+key)]))
  const rest=Object.values(joints).map(o=>({o,q:o.quaternion.clone()}))
  const shadow=contact(parent,cat?.78:1.23)
  const across=new T.Vector3(1,0,0)
  const pointing=new T.Quaternion()
  const draw=new T.Quaternion().setFromAxisAngle(across,-.7)
  let phase=0,step=0,aloft=0,aiming=0,land=1,settle=0,impact=0,lastGround=true,first=true
  let pitch=0, sway=0,spin=0,previous=0,skid=0
  // Allocate the regular exit samples at load time, never at contact.
  const emergence=cat?poseBuffer(turn):null
  let release=null
  function update(dt, x,y,z,face,vx,vy,grounded,angle,t,aim,sliding=false,elevation=.45,landingIn=Infinity) {
    release?.clear()
    const speed=Math.abs(vx)
    const speedMix=smoothstep(speed,.025,.74)
    const yaw=face*(cat&&aim?1.34:.81+.63*speedMix)
    turn.rotation.y=first?yaw:close(turn.rotation.y,yaw,16,dt)
    const acceleration=first||!dt?0:clamp((vx-previous)/dt,-15,15)
    previous=vx
    first=false
    const fall=clamp(vy/12,-1,1)
    pitch=close(pitch,angle*(grounded?-.31:-.83)-.003*acceleration-(grounded?0:.092*face*fall),13,dt)
    pivot.position.set(x,y+footLift,z)
    pivot.rotation.z=pitch
    shadow.position.set(x,y+.008,z)
    shadow.visible=!!grounded
    shadow.material.opacity=cat?.54:.45
    if(cat){
      // The desktop pet clip includes its descent. Bring its feet down
      // on approach, keeping the actual collision as the start of the squat.
      const plant=.24
      if(!grounded){
        if(vy<0)impact=clamp(-vy/10,0,1)
        if(landingIn<plant){
          land=plant-landingIn
          settle=Math.min(settle+12*dt,smoothstep(land,0,.18))
        }else settle=Math.max(0,settle-10*dt)
      }else if(!lastGround){
        land=plant
        settle=1
      }else if(settle){
        // Let the closed eyes, rebound and tail play through when still.
        // Running, sliding, aiming or jumping can interrupt the recovery.
        land=Math.min(1,land+dt*(.8+.2*smoothstep(land,.32,.45)))
        const interrupt=aim||sliding?1:speedMix
        settle=Math.max(0,Math.min(settle-6*dt*interrupt,1-smoothstep(land,.8,.99)))
      }
    }
    lastGround=grounded
    skid=close(skid,sliding&&grounded?1:0,18,dt)
    step=close(step,speedMix*(1-skid),20,dt)
    aiming=close(aiming,aim?1:0,17,dt)
    aloft=close(aloft,grounded?0:1,grounded?29:15,dt)
    const jump=cat?aloft*(1-settle):0
    const walk=step*(1-settle-jump)*(grounded?1:cat?.52:.23)
    phase=(phase+Math.min(cat?3.15:2.33,speed/((cat?.78:1.05)*scale))*dt)%1
    for(const {o,q} of rest)o.quaternion.copy(q)
    clips.idle.time=(t+(cat?0:.39))%clips.idle.getClip().duration
    clips.idle.weight=Math.max(0,1-walk-jump-settle)
    clips.walk.time=phase*clips.walk.getClip().duration
    clips.walk.weight=walk
    if(cat) {
      clips.held.time=t%clips.held.getClip().duration
      clips.held.weight=jump
      clips.land.time=land
      clips.land.weight=settle
    }
    mixer.update(0)
    for(const {o,q} of rest)q.copy(o.quaternion)
    if(cat) {
      const ear=Math.max(0,Math.sin(t*1.63+.4))**36
      joints.EarL.rotateZ(.085*ear+.092*jump)
      joints.EarR.rotateZ(-.105*ear-.092*jump)
      joints.Head.rotateX((-.1-.55*elevation)*aiming-.075*fall-.042*Math.sin(t*1.3))
      joints.Head.rotateY(-.18*face*(1-step))
      joints.Tail00.rotateZ(.08*Math.sin(3*t)+.28*fall)
      // Both leg links have the same length. A little extra knee flexion
      // makes the impact legible at game scale. Lower the visual root by
      // exactly the lost reach, leaving the collider and ankles in place.
      const flex=(.178+.068*impact)*settle*(1-skid)*smoothstep(land,.24,.327)*(1-smoothstep(land,.352,.528))
      const half=Math.min(joints.ShinL.rotation.x,joints.ShinR.rotation.x)*.5
      const leg=-2*joints.ShinL.position.y*joints.ThighL.scale.y
      const bend=.68*skid+flex
      turn.position.y=scale*leg*(Math.cos(half+bend)-Math.cos(half))
      joints.Chest.rotateX(.104*step-.086*aiming+.28*skid+.39*flex)
      for (const side of ['L','R']) {
        joints['Thigh'+side].rotateX(-bend)
        joints['Shin'+side].rotateX(2*bend)
        joints['Boot'+side].rotateX(-bend)
      }
      const near=turn.rotation.y>=0?'R':'L',far=near==='R'?'L':'R'
      pointing.setFromAxisAngle(across,-1.32-.68*elevation)
      joints['Arm'+near].quaternion.slerp(pointing,aiming)
      joints['Arm'+far].quaternion.slerp(draw,aiming)
      joints['Elbow'+near].rotateX(-.26*aiming)
      joints['Elbow'+far].rotateX(-1.04*aiming)
      if(release&&(grounded||aim||!release.advance(dt)))release=null
      return joints['Hand'+near]
    } else {
      // Keep the lamp inside the glove hierarchy. Gravity tips the bell
      // pendants back after a change of direction or deck inclination.
      spin+=(36*(-sway-angle-.012*acceleration)-6.5*spin)*dt
      sway=clamp(sway+spin*dt,-.39,.39)
      joints.head.rotateX(.19*aiming-.023*Math.sin(2.35*t))
      carryLamp(body,joints.arm_1,joints.forearm_1,joints.hand_1,turn.rotation.y)
      joints.lantern.rotateZ(.44*sway)
      for(let j=1;j<=6;j++)joints['bell'+j].rotateZ(.62*sway+.019*Math.sin(4*t+j))
    }
  }
  // During swimming the rig rolls about the chest. On land its pivot is
  // at the feet. Carry the final world orientation and the radial arm to
  // the dry hierarchy, turning around the chest until the boots fall
  // underneath. The player, collider and ground pivot keep their own path.
  function leaveWater(carrier,duration,pose){
    pose.hold()
    const local=o=>parent.worldToLocal(o.getWorldPosition(new T.Vector3()))
    const facing=parent.getWorldQuaternion(new T.Quaternion()).invert()
      .multiply(turn.getWorldQuaternion(new T.Quaternion()))
    const radial=local(turn).sub(local(carrier)).applyQuaternion(facing.clone().invert())
    // A depth boost followed by a sharp reversal can move the target yaw
    // through the antipode. Interpolate yaw in its continuous range so a
    // changing shortest quaternion arc cannot flip the face in one tick.
    const course=turn.rotation.y
    const tilt=facing.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),-course))
    const level=new T.Quaternion(),unroll=new T.Quaternion()
    const upright=new T.Vector3(0,swimCentre,0)
    const down=upright.clone().negate()
    const axis=new T.Quaternion(),arm=new T.Vector3()
    let age=0
    function advance(dt){
      age+=dt
      if(age>=duration)return false
      const u=smoothstep(age,0,duration)
      axis.copy(pivot.quaternion).invert()
      const heading=lerp(course,turn.rotation.y,u)
      pose.mix(1-u)
      turn.rotation.set(0,heading,0)
      turn.quaternion.premultiply(unroll.copy(axis).multiply(tilt).slerp(level,u))
      arm.copy(radial).lerp(down,u).applyQuaternion(turn.quaternion)
      turn.position.set(0,swimCentre-footLift,0).applyQuaternion(axis).lerp(upright,u).add(arm)
      return true
    }
    return {advance,clear:pose.clear}
  }
  // Borrow the real skeleton for one dive. Preserve the land pose even when
  // the transition is interrupted, including the root, eyes and skirt bones.
  function immerse(scene) {
    const wasGrounded=shadow.visible
    shadow.visible=false
    const saved=[]
    pivot.traverse(o=>saved.push([o,o.position.clone(),o.quaternion.clone(),o.scale.clone()]))
    // Re-entering before the feet have swung down starts from the visible
    // pose, while an aborted dip must be able to resume the interrupted arc.
    const prior=release,interrupted=prior?poseBuffer(turn):null
    interrupted?.hold()
    prior?.clear()
    release=null
    const tail=Array.from({length:15},(_,i)=>body.getObjectByName('Tail'+String(i).padStart(2,'0')))
    // Keep the displayed leap and the mixer's unmodified sample separate.
    // A stationary channel is not rewritten on every AnimationMixer.update.
    const fins=[...rest,...tail.slice(1).map(o=>({o,q:o.quaternion}))]
      .map(({o,q})=>({o,raw:q.clone(),air:o.quaternion.clone(),delay:Math.max(0,tail.indexOf(o))*.015}))
    const launch=pivot.rotation.z,heading=turn.rotation.y
    const float=new T.Group()
    scene.add(float)
    float.add(pivot)
    // Only the liquid environment expands. The existing rig keeps its
    // authored world scale and the camera stays on the same chest socket.
    pivot.position.set(0,-swimCentre,0)
    pivot.rotation.set(0,0,0)
    const stride=Object.values(clips).map(c=>[c,c.weight,c.time])
    let phase=0,roll=0,strength=0,yaw=heading,clock=null
    let look=Math.sign(heading)||1,course=look,glide=0
    const lip=body.getObjectByName('LipBase8')
    function breath(out){
      return lip.localToWorld(out.set(0,.012,.071))
    }
    function swim(dt,p,entry) {
      interrupted?.clear()
      const {x,y,z,vx,vy,vz,face,time}=p
      const u=entry?clamp(entry.age/Math.max(.001,entry.duration),0,1):1
      const settle=smoothstep(u,.012,.78)
      const carry=smoothstep(u,.02,.89)
      // The current pushes on the leading shoulder first. The same
      // pressure brings both knees up on a feet-first landing.
      const n=entry?.normal
      const up=n?-n.y:0,across=n?-n.x:0,depth=n?-n.z:0
      const effort=entry?.calm ? .53 : 1
      const tuck=smoothstep(u,0,.27)*(1-smoothstep(u,.32,.69))
      const open=smoothstep(u,.19,.54)*(1-smoothstep(u,.6,.9))
      const kick=smoothstep(u,.45,.74)*(1-smoothstep(u,.79,1))
      const press=effort*smoothstep(u,.015,.42)*(1-smoothstep(u,.49,1))
      const stroke=effort*smoothstep(u,0,.19)*(1-smoothstep(u,.57,1))
      const brace=effort*smoothstep(u,0,.22)*(1-smoothstep(u,.68,1))
      const reach=.5+.5*up,knee=(1-.32*up)*tuck
      const drive=smoothstep(Math.hypot(vx,vy,vz),.11,3.55)
      // After the chest clears a vertical entry the first sweep pitches
      // the body onto its swimming line. Use take-off heading here; early
      // steering can reverse face before the trailing boot is through.
      const heave=effort*smoothstep(u,.082,.508)*(1-smoothstep(u,.566,1))
      const pitch=(heading<0?-1:1)*heave*(.466-.128*up)*(1-.73*Math.abs(across))*(1-.68*drive)
      strength=close(strength,drive,7,dt)
      // Look into a turn before bringing the shoulders and then the boots
      // around. Input still changes swimming direction on this very tick.
      look=close(look,face,17,dt)
      course=close(course,look,13,dt)
      glide=close(glide,p.glide||0,10,dt)
      phase+=dt*(3.48+5.3*strength-1.08*glide*(1-strength))
      const beat=Math.sin(phase)
      const floatTrim=(1-strength)*(.15+.6*glide+.079*Math.cos(phase-.56))
      yaw=close(yaw,course*clamp(.76+.42*strength+.29*glide-.22*vz,.53,1.98),10,dt)
      const slope=clamp(.874-.19*vy,.08,1.79)
      roll=close(roll,-course*(.093+slope*strength+floatTrim),7.2,dt)
      turn.rotation.y=lerp(heading,yaw,carry)
      pivot.rotation.z=launch*(1-carry)
      float.rotation.set(.46*depth*press,0,(roll+.033*beat)*carry*(1-.54*press)-.49*across*press-pitch)
      float.position.set(x,y,z)
      for(const {o,raw} of fins)o.quaternion.copy(raw)
      // Mix all original channels, including the face, skirt and small
      // pendants. Do not restart the blink cycle on first contact.
      for(const [c,w] of stride)c.weight=lerp(w,+(c===clips.idle),settle)
      if(entry&&clock===null)clock=clips.idle.time
      if(clock!==null&&u>0)clock+=dt
      clips.idle.time=(clock??time)%clips.idle.getClip().duration
      mixer.update(0)
      for(const {o,raw} of fins)raw.copy(o.quaternion)
      // Scull lightly at rest. The reaching paw extends through the power
      // stroke while the opposite knee folds and recovers under the body.
      for(const side of ['L','R']){
        const s=side==='L'?1:-1
        const pull=s*beat
        const recover=Math.max(0,s*Math.cos(phase))
        const scull=(1-strength)*Math.cos(phase+.34)
        const spread=lerp(.45-.14*strength+.32*recover+.22*scull,.08+.49*(1-reach)*tuck+.93*open+.14*kick,stroke)
        const swing=lerp(-.57-.51*strength-(.63+.59*strength)*pull,
          -.38-(.24+.5*reach)*tuck-.54*open+.63*kick,stroke)
        const arc=lerp(-.15-.33*strength-.18*pull,.17,stroke)
        joints['Arm'+side].rotation.set(swing,s*arc,s*spread)
        joints['Elbow'+side].rotation.set(lerp(-.28-.63*recover,-.25-.48*tuck-.13*kick,stroke),s*.07,-.12*s)
        joints['Hand'+side].rotateX(.31*pull+.17*scull*(1-stroke))
        const trail=s*Math.sin(phase-.47)
        const bend=Math.max(0,-s*Math.sin(phase-.84))
        joints['Thigh'+side].rotation.set(lerp(-.33+.47*trail,-.24-.56*knee+.37*kick,brace),0,.19*s)
        joints['Shin'+side].rotation.x=lerp(.37+.87*bend,.39+.75*knee-.25*kick,brace)
        // Point the boots into the wake while moving. A fully extended
        // kick retains some ankle flexion even as the knee changes sign.
        joints['Boot'+side].rotation.x=lerp(.24+.095*strength-.24*s*Math.sin(phase-1.04),.07-.23*knee+.37*kick,brace)
        joints['Ear'+side].rotateX(-.12*strength+.038*pull-.17*tuck*effort)
      }
      joints.Chest.rotateY(.13*Math.cos(phase))
      joints.Chest.rotateX((.18*tuck-.08*kick)*effort)
      joints.Head.rotateX(-.109-.703*strength-.036*vy-.15*up*press+.08*tuck*effort-.42*Math.abs(pitch)-.45*floatTrim)
      joints.Head.rotateY(-.27*course+.14*(look-course)-.077*Math.cos(phase))
      for(let i=0;i<tail.length;i++){
        const lag=u-.013*i
        const drag=effort*smoothstep(lag,0,.31)*(1-smoothstep(lag,.37,.81))
        tail[i].rotateX(.073*Math.sin(phase*.68-.29*i)+(i===0?.38*strength:0)-(i===0?.36:.034)*up*drag)
        tail[i].rotateZ(.079*Math.cos(phase*.55-.28*i))
      }
      if(u<1){
        for(const {o,air,delay} of fins){
          // Paws close to the membrane react before the tip of the tail.
          o.quaternion.slerp(air,1-smoothstep(u,delay,delay+.49))
        }
      }
      interrupted?.mix(1-carry)
    }
    function restore(options){
      const outward=options?.release?leaveWater(float,options.duration??.29,prior?poseBuffer(turn):emergence):null
      shadow.visible=wasGrounded
      parent.add(pivot)
      float.removeFromParent()
      for(const [c,w,t] of stride){c.weight=w;c.time=t}
      for(const [o,v,q,s] of saved){o.position.copy(v);o.quaternion.copy(q);o.scale.copy(s)}
      if(outward)prior?.clear()
      release=outward??prior
    }
    return {swim,restore,carrier:float,breath}
  }
  return {pivot,turn,body,joints,update,immerse,shadow}
}

export async function createActors(parent,stock) {
  const loader = new GLTFLoader()
  // The first authored mip in the original KTX2 saves three 2048² maps
  // on pocket displays. No retargeting or hand-painted colour variants.
  const pocket=stock?.small??pocketScreen()
  const [a,b]=await Promise.all(['meow-o',pocket?'bone-lantern-mobile':'bone-lantern'].map(id=>
    (stock?.model??localModel)(loader,'actors/'+id+'.glb')))
  const cat=traveller(parent,a,true)
  const guide=traveller(parent,b,false)
  const friend=createFriend(cat,guide,scale)
  const bow=new T.Group()
  bow.name='Meow-O · 手部挂点'
  parent.add(bow)
  let followerX,target=null,moor=0,waitAt=null
  const hand=new T.Vector3()
  function update(dt,{x,y,z=3.6,vx=0,vy=0,grounded=true,face=1,angle=0,time=0,aim=false,sliding=false,docked=false,landingIn=Infinity}) {
    friend.restore()
    dt=clamp(dt,0,.084)
    // The tall traveller keeps the lower walk. Behind the drums there are
    // cantilever arms at head height. The clear path is on the front lip.
    if(followerX==null||Math.abs(followerX-x)>9){
      // The Inn threshold opens just inside the first lifting drum.
      // Start to its inboard side, clear of the drum even during the reveal.
      const behind=x-.92*face
      const start=Math.abs(x)<9.5&&Math.abs(behind)>6.94?x+.92*face:behind
      followerX=clamp(start,-12.08,12.08)
    }
    const previous=followerX
    const gap=x-followerX
    // Follow motion, not the facing switch: turning in place should not
    // send the companion racing through the cat to change sides.
    const following=Math.abs(gap)>.92?x-Math.sign(gap)*.92:followerX
    // Once past the drum, follow its outer lip back to the door.
    // Freezing the guide at +/-6.94 left him 5 m behind on a return trip.
    let goal=clamp(following,-12.08,12.08)
    if(!docked||Math.abs(x)>2.8)moor=0
    else{
      if(!moor)moor=Math.sign(followerX)||-face
      goal=moor*Math.max(1.45,x*moor+.9)
    }
    // A truck can finish docking as an invitation begins. If its usual
    // waiting place is across the player, keep the current one through
    // the release until the traveller moves or the hoist leaves.
    const standing=docked&&grounded&&!aim&&!sliding&&Math.abs(vx)<.12
    if(!standing||x!==waitAt)waitAt=null
    if(standing&&friend.active&&(previous-x)*(goal-x)<=0)waitAt=x
    if(waitAt!=null)goal=previous
    followerX=clamp(close(previous,goal,9,dt),previous-5*dt,previous+5*dt)
    const fv=dt?clamp((followerX-previous)/dt,-5,5):0
    const fface=Math.abs(gap)>.2?Math.sign(gap):face
    const bypass=apron(followerX)
    guide.update(dt,followerX,0,3.52+1.65*bypass,fface,fv,0,true,angle,time,aim||y>.8)
    const pass=(1-smoothstep(Math.abs(x-followerX),.19,.91))*(1-smoothstep(y,.36,1.87))
    // Yield to the traveller at foot level. Above their shoulder the
    // narrowed jump lane must stay behind the open lid and lamp shade.
    const clear=docked?(1-smoothstep(Math.abs(x),1.32,1.97))*smoothstep(y,.026,.426):0
    // The guide only advances once the horizontal gap exceeds .92 m.
    // Pick a free side of the curved lip during the pass: interpolating
    // through it put the two bodies at identical depth on the shoulder.
    // Match the guide's full offset on the outer arc. They may stop
    // shoulder to shoulder here and begin the invitation without walking.
    const front=(bypass<.46?.83+1.65*bypass:0)*pass*(1-clear)
    const dx=aim&&target?target.x-x:0
    const facing=Math.abs(dx)>.15?Math.sign(dx):face
    const elevation=aim&&target?clamp(Math.atan2(target.y-y-.37,Math.abs(dx)),-.43,.81):.45
    const catZ=z+Math.max(0,front-Math.max(0,z-3.6))
    const socket=cat.update(dt,x,y,catZ,facing,vx,vy,grounded,angle,time,aim,sliding,elevation,landingIn)
    friend.update(dt,{y,vx,grounded,sliding,aim})
    socket.getWorldPosition(hand)
    bow.position.copy(parent.worldToLocal(hand))
  }
  return {update,bow,friend,cat:cat.pivot,bone:guide.pivot,shadow:cat.shadow,immerse:cat.immerse,set target(point){target=point}}
}
