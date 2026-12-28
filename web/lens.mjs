import * as T from 'three'
const {lerp,clamp,smootherstep,smoothstep}=T.MathUtils
const zaxis=new T.Vector3(0,0,1)
// Taper vertical speed continuously to zero over the final two metres
// before the camera passes the underside of the oak ceiling.
function underBeam(y,limit){
  const u=clamp(y-limit+1,0,2)
  return Math.min(y,limit+1)-.25*u*u
}
const glide=(from,to,k,dt)=>lerp(from,to,1-Math.exp(-Math.max(0,dt)*k))

// The opening dolly, suspension shot, glass crossing and dry camera all work
// in the same metre space. The walk lens always keeps head and paws in frame.
export function createFraming(camera,sim,rig,port,reduced=false,calm=false){
  const follow=new T.Vector3(port.x,port.y+.94,3.6),aim=new T.Vector3(),pos=new T.Vector3()
  const view={wide:false,aim:false,intro:reduced||calm?7:0,scope:0,inspect:false,calm,
    goal:0,zoom:0,zoomAge:0,assist:0,wet:0,cross:0,dial,home,focus:0}
  let rimAge=0,shoulder=0,approach=0,shift=0,lip=0,sideOfJet=0
  let focus=0,tilt=0,sink=0,run=0,roll=0,jump=0
  let pullVelocity=0,panVelocity=0,release=1
  const pairLook=new T.Vector3(),pairEye=new T.Vector3()
  let handoff=null,berth=0,berthPan=0,berthRise=0,holding=null,centre=0,lift=0,sight=18,side=0,pivot=0
  function home(){view.wide=false;view.goal=0;view.zoomAge=.94}
  function dial(delta){
    // Clamp a logarithmic separation, so wheel and fingers give the same ratio.
    if(view.wide){view.wide=false;view.goal=-1.62}
    if(view.intro<5.8){
      const progress=smootherstep(view.intro,1.5,5.8)
      handoff={pos:camera.position.clone(),turn:camera.quaternion.clone(),fov:camera.fov,age:0}
      // The shot's opening distance belongs to the intro, not to the
      // user's zoom setting. One inward notch should approach the cat,
      // never pin the lens at the scale of the entire hall.
      view.intro=5.8;view.goal=delta<0?0:-1.68*(1-progress);view.zoom=view.goal
    }
    view.goal=clamp(view.goal-delta,-1.84,.58)
    view.zoomAge=1.16
  }
  function frame(dt){
    // Chase a descending jumper only as far as the actual impact. Advancing
    // a whole frame past the stopped boots used to pull them back up on
    // screen just before the first stroke, especially on a tall display.
    if(!view.wet&&!view.aim&&(sim.route==='well'||sim.route==='rim'))dt=sim.flightStep??dt
    const p=sim.player,aspect=camera.aspect,portrait=aspect<.86
    const steady=view.calm,less=sim.reduced
    const lowering=rig.phase==='lower'
    const closeIn=(1-smoothstep(Math.abs(p.x),1.58,3.4))*(1-smoothstep(p.y,.6,2))
    const atPier=(rig.ready||lowering)&&!view.routing&&!sim.route?closeIn:0
    berth=glide(berth,atPier,less?12:steady?3.8:4.9,dt)
    // Look past the open hinge. The other viewing side silhouettes the lantern.
    const berthId=rig.ready||rig.selected||rig.tracking?.id
    const countershot=less||steady?-.44:berthId==='silverdemon'?-1.58:1.75
    if(berthId||berth<.01){
      berthPan=glide(berthPan,countershot,6.2,dt)
      // The hinged lid projects further toward the lens than the lamp.
      berthRise=glide(berthRise,berthId==='silverdemon'?.57:1.58,6.2,dt)
    }
    // Keep the suspension in the frame through the first burst of foil.
    const assist=!sim.route&&!view.quickShot&&(view.aim||(rig.busy&&!view.routing&&(!lowering||rig.tracking?.y>3.36||closeIn<.5))||view.inspect)
    const shot=view.lockedOn||rig.tracking||rig.targets?.find(m=>m.front)
    if(shot&&assist)holding=shot
    if(!assist&&focus<.01)holding=null
    view.zoomAge=Math.max(0,view.zoomAge-dt)
    view.zoom=glide(view.zoom,view.goal,less?20:steady?5:10.5,dt)
    if(sim.started)view.intro=Math.max(1.52,view.intro)
    // Keep the establishing shot, then spend more of the first few
    // seconds following the visitor at the actual door.
    view.intro+=dt*(sim.started?4.83:1.37)
    if(less||steady)view.intro=Math.max(view.intro,8)
    // Exact damped travel: grabbing or releasing the bow mid-motion
    // preserves velocity. A distant side pendant on a phone used to halve
    // the cat's projected height on the first frame of a long press.
    const accel=less?29:steady?7.6:9.65
    const fall=Math.exp(-accel*dt)
    const gapAim=focus-Number(assist),carry=pullVelocity+accel*gapAim
    focus=clamp(+assist+(gapAim+carry*dt)*fall,0,1)
    pullVelocity=(pullVelocity-accel*carry*dt)*fall
    view.assist=focus
    const pan=less?29:steady?6.9:8.7
    const coast=Math.exp(-pan*dt)
    const gapPan=view.scope-Number(view.wide),speed=panVelocity+pan*gapPan
    view.scope=clamp(+view.wide+(gapPan+speed*dt)*coast,0,1)
    panVelocity=(panVelocity-pan*speed*dt)*coast
    const sweep=1-smootherstep(view.intro,portrait?.87:1.5,portrait?5.28:5.8)
    const zoom=view.zoom*(1-focus)
    const wide=Math.max(sweep,view.scope,smootherstep(-zoom,.34,1.82))
    const lead=clamp(p.vx,-5.6,5.6)
    const lens=portrait?34.2:31.7
    // A shoulder-height lens, with enough width for a companion on a
    // narrow screen. Keep the old close stop for maximum pinch-in.
    const base=Math.max(5.14,2.53/(2*aspect*Math.tan(lens*Math.PI/360)))
    run=glide(run,steady?0:smoothstep(Math.abs(p.vx),.3,5),3,dt)
    jump=glide(jump,+(p.y>0&&!p.grounded),4.2,dt)
    const trim=zoom>0?.62*zoom:Math.max(-.71,zoom)
    const friend=view.friend,bone=friend?.bone
    const gap=bone?bone.x-p.x:0
    const beside=bone?(1-smoothstep(p.y,.08,.87))*(1-smoothstep(Math.abs(gap),1.14,1.73)):0
    // The lantern-bearer passes in front of each drum, 1.65 m nearer
    // than the walking lane. Ease back only while the pair are together.
    const apron=bone?clamp(bone.z-3.59,0,1.6):0
    lip=glide(lip,apron*beside*(1-.68*run),7.2,dt)
    const depth=base*Math.exp(-trim)*(1+.072*run+.157*jump)+.831*lip
    const fov=lerp(lens,29.2,wide)
    const span=2*Math.tan(fov*Math.PI/360)
    const frameH=depth*span
    // A tall, stationary two-shot needs space behind the shoulder for the
    // lantern. Give it up smoothly to the direction of travel on a run.
    const narrow=1-smoothstep(base*span*aspect,2.47,3.46)
    const shoulderRoom=lerp(.133*lip,.373,narrow)
    const offsetX=clamp(gap,-1,1)*beside*shoulderRoom*(1-run)
    shift=glide(shift,offsetX,6,dt)
    const tx=clamp(p.x+lead*(steady?.111:portrait?.141:.198)+shift,-11.92,11.92)
    if(view.returning){follow.set(p.x,p.y+.68,p.z);view.returning=false}
    follow.x=glide(follow.x,tx,steady?8.4:10.4,dt)
    follow.x=clamp(follow.x,p.x-frameH*aspect*.18,p.x+frameH*aspect*.18)
    const yLift=.452+frameH*(portrait?.086:.118)-lip*(portrait?.034:.199)
    const take=sim.route?11.78:steady?3.05:4.7
    const ty=p.y+yLift+(p.grounded?0:clamp(p.vy*.047,-.36,.29))
    follow.y=glide(follow.y,ty,take,dt)
    follow.y=clamp(follow.y,p.y+.92-frameH*.28,p.y+frameH*.317)
    follow.z=glide(follow.z,p.z,sim.route?12.76:6.8,dt)
    follow.z=Math.max(follow.z,p.z-depth*.073)
    // The coupling shot tracks both ends of an arrow. Pan toward the chosen
    // carriage on tall displays instead of retreating to the whole building.
    let cx=follow.x*.29,cy=Math.max(portrait?5.6:3.67,p.y*.57+2.24)
    let cz=3.85+Math.max(17.3,(14.1+Math.abs(p.x)*1.14)/(aspect*span))
    let offset=0,trackZ=follow.z
    if(holding){
      const a=holding
      // Look at the whole pair while the carriage turns. On the far side of
      // the track keep a little extra distance to avoid chasing its swing.
      cx=lerp(p.x,a.x,portrait?.526:.518)
      cy=lerp(p.y+.61,a.y,portrait?.478:.475)
      // Look *past* the rolled fascia from the central aisle. The end of
      // the upper walk is 4.7 metres in front of either side detent.
      trackZ=lerp(p.z,a.z,.51)
      offset=clamp(cx,-2.02,2.02)-cx
      const bank=steady?0:Math.abs(sim.angle)
      function fit(px,py,pz,sx,sy){
        const w=Math.abs(px-cx),h=Math.abs(py-cy)
        return pz+Math.max((w+sx+bank*h)*2/(aspect*span),(h+sy+bank*w)*2/span)
      }
      cz=Math.max(fit(p.x,p.y+.72,p.z,portrait?1.54:2.26,1.84),
        fit(a.x,a.y,a.z,portrait?1.76:2.04,1.97),15.08)
    }
    const reframe=focus<.025?60:steady?3.85:rig.phase==='turn'?6.8:7.08
    centre=glide(centre,cx,reframe,dt)
    lift=glide(lift,cy,reframe,dt)
    sight=glide(sight,cz,reframe,dt)
    side=glide(side,offset,reframe,dt)
    pivot=glide(pivot,trackZ,reframe,dt)
    const berthZ=3.95+Math.max(8.8,4.12/(span*aspect))*Math.exp(-Math.max(-.7,zoom))
    const fx=lerp(lerp(follow.x,p.x*.43,berth),centre,focus)
    const berthY=Math.min(1.72,(berthZ-p.z)*span*.313)
    const fy=lerp(lerp(follow.y,berthY,berth),lift,focus)
    // Rise with the actor and look down into the pentagonal opening.
    // Keep the glass in frame without letting the eye clip the race.
    // The high walk begins above the jet's full-height camera stop.
    // Crane into its pitch and clearance over the ascent to the apex.
    rimAge=sim.route==='rim'?rimAge+dt:0
    const crane=sim.route==='rim'?smootherstep(rimAge,0,.50):1
    const loft=sim.arc?crane*smootherstep(p.y,.27,7.32)*(1-focus):0
    const dolly=lerp(lerp(depth+follow.z,berthZ,berth),sight,focus)
    const rail=(steady||less?9.27:6.82)-dolly
    const fz=dolly+loft*(rail+Math.hypot(rail,1.38))*.5
    const elevation=loft*(steady||less?.84:2.31)
    const dy=lerp(lerp(clamp(depth*.142,.66,1.82)+elevation,.72,focus),-1.67,wide)
    // Frame the neck and the sluice together on tall displays. The opening
    // can stay closer than a manual overview, which also needs both doors.
    const tall=1-smoothstep(aspect,.46,.84)
    const establish=lerp(26.65,22.22,tall)
    const nearPan=clamp(5.55+establish/(span*aspect),33.2,98.49)
    const inspectPan=clamp(5.55+27.3/(span*aspect),35,107.7)
    const pull=lerp(nearPan,inspectPan,Math.max(view.scope,smootherstep(-zoom,.54,1.84)))
    const h=lerp(fy,6.22+1.26*tall*sweep*(1.-smootherstep(view.intro,.07,2.31)),wide),z=lerp(fz,pull,wide)
    const centreX=lerp(fx,0,wide)
    // On tall screens the neck and the pit set the vertical limits. Set a
    // soft pan stop on the chosen door side to keep the walking lane in shot.
    const gateMargin=lerp(.309,.456,Math.max(smootherstep(sweep,.084,.77),view.scope))
    const roomX=Math.max(.27,(z-p.z)*span*aspect*gateMargin-.14-Math.abs(roll*(h-p.y)))
    const x=portrait&&wide>.01?clamp(centreX,p.x-roomX,p.x+roomX):centreX
    aim.set(x,h,lerp(lerp(follow.z,pivot,focus),.2,wide))
    const dockView=berth*(1-focus)*(1-wide)
    pos.set(x+Math.sin(sweep*Math.PI)*lerp(1.05,.445,tall)+side*focus*(1-wide)+berthPan*dockView,
      h+dy+(less||steady?0:lerp(berthRise,-.41,smoothstep(zoom,.03,.54)))*dockView,z)
    // A measured sidestep before a jump, only with a front carriage. Choose
    // the approach side once and keep it even when the cat runs past centre.
    const close=rig.targets?.find(t=>t.front&&t.z>3.29)
    if(!close||Math.abs(p.x)>4.62)approach=0
    if(!approach&&close)approach=Math.sign(p.x)||(close.id==='glintile'?1:-1)
    const rim=close&&!steady&&!less&&!rig.ready&&!rig.busy&&p.y<7.93
      ?approach*(1-smoothstep(Math.abs(p.x),1.87,4.1))*(sim.route?.41:.177):0
    // From straight ahead the return rail and the floating vat can
    // hide an entire outside ascent. A shallow orbit tracks the fountain
    // on the audience side, then yields to the open pentagon on the dive.
    // Keep a single side on this leap, even if the stick is reversed.
    if((sim.route!=='well'&&sim.route!=='out')||view.wet)sideOfJet=0
    else if(!sideOfJet)sideOfJet=approach||p.face||1
    const liftSide=sideOfJet&&!steady&&!less?(sim.route==='out'?.206:.334)*sideOfJet*
      smootherstep(p.y,0,7.27)*smoothstep(p.z,.14,2.91):0
    const turn=Math.abs(rim)>Math.abs(liftSide)?rim:liftSide
    shoulder=glide(shoulder,turn,sim.route?7.52:4.3,dt)
    const yaw=shoulder*(1-wide)*(1-focus)*(1-berth)
    const arm=pos.z-aim.z
    pos.x+=arm*Math.sin(yaw)
    pos.z-=arm*(1-Math.cos(yaw))
    const pair=friend?.center,join=pair?clamp(friend.focus||0,0,1)*(1-wide)*(1-focus):0
    if(join>0){
      // The pair kneel and meet hands. Frame both faces and the lantern
      // in a close two-shot, then let the travelling camera take over.
      const h=clamp(2.22+(pair.y-.66)*1.7,2.2,2.66)
      // The raised lantern and tail lie on opposite edges of the
      // portrait frame. Compensate for the deck's roll before tightening.
      const arm=Math.max(h,2.01/aspect)/span+1.52*Math.max(0,(bone?.z??pair.z)-pair.z)
      const centreX=pair.x+(.111*(steady?0:sim.angle)+.024)*(1-smoothstep(aspect,.61,.96))
      const centreY=pair.y-.053
      pairLook.set(centreX,centreY,pair.z).sub(aim).multiplyScalar(join)
      pairEye.set(centreX,centreY+arm*.098,pair.z+arm).sub(pos).multiplyScalar(join)
      release=0
    }
    if(release<.29){
      // Jumping or aiming frees the paws immediately. Carry only the
      // remaining two-shot offset as the normal lens follows the action.
      const weight=1-smootherstep(release,0,.29)
      aim.addScaledVector(pairLook,weight)
      pos.addScaledVector(pairEye,weight)
      release+=dt
    }
    tilt=glide(tilt,sim.angle,10,dt)
    sink=glide(sink,sim.heave,2.7,dt)
    const compensate=steady?0:1
    const jolt=compensate*clamp(sink-sim.heave+(tilt-sim.angle)*x,-.54,.49)
    // The release impulse adds to height lag. Limit their combined travel
    // at macro distance, including the diagonal from the rolled room.
    const margin=frameH*.352-Math.abs(follow.x-p.x)*.125
    const safe=clamp(jolt,p.y+.95-follow.y-margin,p.y-follow.y+margin)
    const delta=lerp(safe,jolt,Math.max(wide,focus))*(1-join)
    // A long vertical lens needs the same physical headroom even if its
    // eye is pulled away from the actor. Orbit below the eave, keep the
    // focus on the jump, and leave the solid upper floor visible.
    aim.y=underBeam(aim.y+delta,11.37)
    // Near the apex keep the landing visible below the paws. A stationary
    // look at the horizon would put the far circular rail under the boots
    // and conceal the straight pentagonal lip. Ease this crane move out for
    // comfort and when the user explicitly pulls back.
    const tiltIn=loft*(1-wide)*(steady||less?.31:1)
    const dive=smootherstep(p.y,7.18,10.81)*tiltIn
    const head=p.y+.97-(pos.z-p.z)*span*.316
    const followLip=Math.min(aim.y-head,Math.max(0,aim.y-9.77))
    aim.y-=Math.max(0,followLip)*dive*.78
    pos.y=underBeam(pos.y+delta+.57*tiltIn,11.99+.764*tiltIn)
    roll=glide(roll,steady?0:sim.angle,steady?5:27,dt)
    camera.position.copy(pos)
    camera.up.set(0,1,0).applyAxisAngle(zaxis,-roll)
    camera.lookAt(aim)
    camera.fov=fov
    if(handoff){
      handoff.age+=dt
      const mix=1-smootherstep(handoff.age,0,.46)
      camera.position.lerp(handoff.pos,mix)
      camera.quaternion.slerp(handoff.turn,mix)
      camera.fov=lerp(fov,handoff.fov,mix)
      if(!mix)handoff=null
    }
    camera.near=.085;camera.far=Math.max(95,camera.position.z+36)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    // Focus distance is camera space Z, shared by both passes of the lens.
    const apronFocus=lip*(1-wide)*(1-focus)*(1-join)
    view.focus=-(aim.applyMatrix4(camera.matrixWorldInverse)).z-.419*apronFocus
    view.dof=(1-wide)*(1-focus)*smoothstep(16-depth,1,9)*(1+.68*berth)*(1-.197*apronFocus)
  }
  return {view,frame}
}
