import * as T from 'three'
import {besideBoard} from './dartboard.mjs'
import {createShotPan} from './shot-pan.mjs'
const {lerp,clamp,smootherstep,smoothstep}=T.MathUtils
const zaxis=new T.Vector3(0,0,1)
// Taper vertical speed continuously to zero over the final two metres
// before the camera passes the underside of the oak ceiling.
function underBeam(y,limit){
  const u=clamp(y-limit+1,0,2)
  return Math.min(y,limit+1)-.25*u*u
}
const glide=(from,to,k,dt)=>lerp(from,to,1-Math.exp(-Math.max(0,dt)*k))

// Keep both the near visitor and the actual prop in focus. The upper
// pressure drums and the threshold play on different levels, so the
// camera follows the prop's own pivot instead of a fixed horizontal bay.
function counterView(){
  const at=new T.Vector3(),look=new T.Vector3(),eye=new T.Vector3()
  let subject=null,amount=0,active=null,startZoom=0,treeFov=0
  let footing=0,turn=0,velocity=0
  function approach(dt,p,view,less,focus,wide,liningUp){
    const gifts=view.fortunes
    if(active!==gifts?.focusKey){
      active=gifts?.focusKey
      startZoom=view.goal
    }
    const key=p.platform==='west4'?'chest':p.platform==='east4'?'tree':p.platform==='west2'?'slot':p.platform==='east2'?'dart':null
    const anchor=key&&gifts?.anchor(key)
    let near=0
    if(anchor){
      const d=Math.abs(p.x-anchor.parent.position.x)
      near=key==='dart'?smootherstep(p.x,6.92,8.12):key==='chest'?1-smootherstep(d,2.16,3.33):
         1-smootherstep(d,key==='tree'?1.45:1.31,key==='slot'?2.22:2.64)
    }
    // A brief touch between two jumps must not start a turn towards the wall.
    footing=key==='dart'&&p.grounded?Math.min(.14,footing+dt):0
    if(key==='dart'&&footing<.14&&!liningUp)near=0
    if(near>0)subject=key
    const dart=subject==='dart'
    if(dart){
      // One critically damped turn for approach, departure and changes of
      // intent. Reversing an unfinished aim retains the current velocity.
      const manual=(1-wide)*(1-smootherstep(Math.abs(view.zoom),.02,.61))
      const target=near*(1-focus)*(liningUp?1-view.scope:manual)
      const k=less||view.calm?3.45:3.85,decay=Math.exp(-k*dt)
      const gap=turn-target,carry=velocity+k*gap
      turn=clamp(target+(gap+carry*dt)*decay,0,1)
      velocity=(velocity-k*carry*dt)*decay
    }else turn=velocity=0
    amount=glide(amount,near,dart?3.95:view.calm?4.5:6.3,dt)
    if(amount<.001&&!near&&turn<.0001){amount=0;subject=null}
    return amount
  }
  function compose(p,view,aim,pos,weight,action,aspect,span,less){
    treeFov=0
    if(!subject||!(weight||action||turn))return 0
    const gifts=view.fortunes
    const anchor=gifts.anchor(subject)
    if(!anchor)return 0
    anchor.getWorldPosition(at)
    const tree=subject==='tree',box=subject==='chest',dart=subject==='dart'
    const effort=gifts.focusKey===subject?clamp(gifts.focus||0,0,1):0
    const decrease=view.calm||less
    const push=decrease?0:effort
    const slot=tree||box?0:push
    // On a tall phone retain the warm upper-door placard to the left
    // even when the visitor is pressed against the far edge of the tree.
    const sign=tree?(1-smootherstep(aspect,.57,1))*smootherstep(p.x,10.95,12.23):0
    const x=dart?lerp(p.x,at.x,.505):p.x+clamp(at.x-p.x,-2.13,1.72)*(tree?.636:box?.557:.642)-.205*sign-(box?.065:0)
    const z=lerp(p.z,at.z,.36)
    // Keep a saved pinch-in inside the two-subject framing range at the
    // tree. It should never start closer than the end of the dolly.
    const treeZoom=tree?Math.max(0,view.zoom):0
    // The long-press prompt stays put. On tall phones allow room for the
    // controls and the bottom safe area underneath it (see frame.css).
    const floorLine=tree&&aspect<1&&view.height>764?Math.min(.657,1-320/view.height):.751
    const closeHeight=2.45/(floorLine-.063)
    const width=dart?Math.max(2.61,Math.abs(at.x-p.x)*lerp(.785,1.075,smoothstep(aspect,1.05,1.48))+lerp(1.67,2.33,smoothstep(aspect,1.05,1.48))):(tree?4.29:box?4.75:3.67)-.406*slot+.48*sign-.86*treeZoom
    const height=dart?3.04:(tree?closeHeight*1.27:box?4.08:4.28)-.755*slot-.74*treeZoom
    // The shallower side view foreshortens the gap between paw and rim
    // less. Leave both the same breathing room on a narrow phone.
    const field=Math.max(height,width/aspect),arm=field/span*(dart?(decrease?1.17:1.093):1)
    const y=p.y+(dart?.994:tree?Math.min(1.15,field*(floorLine-.5)-.025):box?.966:.902)
    const yaw=dart?(decrease?-.335:-.43):tree?-.284:box?.253:-.078*(decrease?.23:1)*(.53+.47*slot)
    const rise=dart?.042:(box?.199:.105+.038*slot)*(decrease?.48:1)
    look.set(x,y,z)
    eye.set(x+arm*yaw,y+Math.min(2.53,arm*rise),z+arm)
    if(dart){
      // Mixing Cartesian eye positions makes the longer arm dominate the
      // first (or last) few frames. Orbit at the same angular speed from
      // any saved zoom. Move the pivot with the changing visible span.
      const dx=pos.x-aim.x,dy=pos.y-aim.y,dz=pos.z-aim.z
      const before=Math.max(.01,pos.distanceTo(aim)),ratio=eye.distanceTo(look)/before
      const blend=smoothstep(turn,.006,.994)
      const scale=ratio**blend
      const mix=Math.abs(ratio-1)<.001?blend:(scale-1)/(ratio-1)
      const angle=lerp(Math.atan2(dx,dz),Math.atan(yaw),blend)
      const pitch=lerp(Math.asin(clamp(dy/before,-1,1)),Math.atan2(eye.y-y,arm*Math.hypot(1,yaw)),blend)
      const length=before*scale,flat=length*Math.cos(pitch)
      aim.lerp(look,mix)
      pos.set(aim.x+flat*Math.sin(angle),aim.y+length*Math.sin(pitch),aim.z+flat*Math.cos(angle))
      return Math.max(0,p.z-z+.19)*blend
    }
    // The resting view respects the player's chosen distance.
    weight*=1-smootherstep(Math.abs(view.zoom-treeZoom),.02,.61)
    aim.lerp(look,weight)
    pos.lerp(eye,weight)
    const resting=Math.max(0,p.z-z+.19)*weight
    if(!(tree||box)||!push)return resting

    // Move from that very frame to a close shot of the cat under the rain,
    // or the cat beside the raised tray. A new wheel or pinch during the
    // interaction can still take over. An old zoom must never lock it out.
    const amount=push*action*(1-smootherstep(Math.abs(view.zoom-startZoom),.015,.34))
    if(!amount)return resting
    const reach=Math.abs(p.x-at.x),far=smootherstep(reach,.86,1.32)
    // A closer eye gives the player more of the frame. Widen the lens
    // as it travels so the shaking crown and its coins stay in view.
    const tall=1-smootherstep(aspect,.57,1)
    const shortPortrait=aspect<=1&&view.height<=764
    const landscape=aspect>1&&view.height>510
    const footroom=landscape?.837:floorLine
    const across=tree?2.36+.092*far:3.73+.68*smootherstep(reach,1.36,2.08)
    const closeField=Math.max(tree?(shortPortrait?4.53:(landscape?2.325:2.367)/(footroom-.067)):3.115,across/aspect)
    const endSpan=tree?2*Math.tan(lerp(53,58,tall)*Math.PI/360):span
    if(tree){
      const lift=shortPortrait?1.04:Math.min(1.12,closeField*(footroom-.5)-(landscape?.064:.081))
      look.set(lerp(p.x,at.x,.6),p.y+lift,lerp(p.z,at.z,.46-.055*tall))
      treeFov=Math.atan(.5*span*(endSpan/span)**amount)*360/Math.PI
    }else look.set(x,p.y+1.025,p.z)
    const before=pos.distanceTo(look)
    const depth=closeField/endSpan
    const bearing=tree?lerp(-.30,-.35-.17*far,tall):yaw
    const pitch=tree?lerp(-.113,.044,tall):.313
    eye.set(look.x+depth*bearing,look.y+Math.min(2.59,depth*pitch),look.z+depth)
    // Equal steps along the curve produce equal ratios on screen even
    // when a saved wide zoom puts the eye several galleries away.
    const ratio=eye.distanceTo(look)/Math.max(.1,before)
    const mix=Math.abs(ratio-1)<.001?amount:(ratio**amount-1)/(ratio-1)
    aim.lerp(look,mix)
    pos.lerp(eye,mix)
    return lerp(resting,tree?Math.max(0,p.z-look.z+.11):.07,mix)
  }
  return {approach,compose,get treeFov(){return treeFov}}
}

// The opening dolly, suspension shot, glass crossing and dry camera all work
// in the same metre space. The walk lens always keeps head and paws in frame.
export function createFraming(camera,sim,rig,port,reduced=false,calm=false){
  const follow=new T.Vector3(port.x,port.y+.94,3.6),aim=new T.Vector3(),pos=new T.Vector3()
  const view={wide:false,aim:false,intro:reduced||calm?7:0,scope:0,inspect:false,calm,
    goal:0,zoom:0,zoomAge:0,assist:0,wet:0,cross:0,dial,home,focus:0}
  const counter=counterView(),panShot=createShotPan(camera,sim,view,rig)
  const threshold=port.id==='lower14'||port.id==='lower0'
  let entryRate
  let rimAge=0,shoulder=0,approach=0,shift,lip=0,exitSide=0
  let focus=0,tilt=0,sink=0,run=0,roll=0,jump=0
  let pullVelocity=0,panVelocity=0,release=1,afterThrow=0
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
    if(!view.wet&&!view.aim&&sim.route==='rim')dt=sim.flightStep??dt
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
    // The right-hand practice bay is only a few paces across. Stay with
    // its disc and the paw instead of panning away to the ceiling rail.
    view.atDartboard=!!view.fortunes?.anchor('dart')&&besideBoard(p)
    const assist=!sim.route&&!view.quickShot&&(!view.atDartboard||rig.busy)&&(view.aim||(rig.busy&&!view.routing&&(!lowering||rig.tracking?.y>3.36||closeIn<.5))||view.inspect)
    const shot=rig.tracking||rig.targets?.find(m=>m.front)
    if(shot&&assist)holding=shot
    if(!assist&&focus<.01)holding=null
    view.zoomAge=Math.max(0,view.zoomAge-dt)
    view.zoom=glide(view.zoom,view.goal,less?20:steady?5:10.5,dt)
    // Yield the opening dolly to a stride or turn at the sill. A faster
    // pan toward centre can carry the paws opposite the requested step.
    // Ease back into the shot after stopping or leaving the threshold.
    if(threshold&&sim.started&&view.intro<5.8&&p.grounded&&p.vx&&Math.abs(p.x-port.x)<1.3)entryRate=.04
    else if(entryRate!==undefined)entryRate=glide(entryRate,4.83,5.5,dt)
    else if(sim.started)view.intro=Math.max(1.52,view.intro)
    view.intro+=dt*(sim.started?entryRate??4.83:1.37)
    if(less||steady)view.intro=Math.max(view.intro,8)
    // Exact damped travel: grabbing or releasing the coin mid-motion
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
    // A previous pinch can leave the right wall entirely off screen.
    // Temporarily fit paw and board through the impact, then return to
    // the saved wheel / pinch distance without changing the zoom setting.
    if(view.atDartboard&&view.pendingShot)afterThrow=.92
    else afterThrow=Math.max(0,afterThrow-dt)
    const liningUp=view.atDartboard&&!view.wide&&(view.drawHeld||view.aim||afterThrow>0)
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
    // Make space above the upper worktop without snapping on takeoff.
    // The approach, departure and any cancelled jump share the same spring.
    const cabinet=counter.approach(dt,p,view,less,focus,wide,liningUp)
    const depth=base*Math.exp(-trim)*(1+.072*run+.157*jump+.128*cabinet)+.831*lip
    const fov=lerp(lens,29.2,wide)
    const span=2*Math.tan(fov*Math.PI/360)
    const frameH=depth*span
    // A tall, stationary two-shot needs space behind the shoulder for the
    // lantern. Give it up smoothly to the direction of travel on a run.
    const narrow=1-smoothstep(base*span*aspect,2.47,3.46)
    const shoulderRoom=lerp(.133*lip,.373,narrow)
    const offsetX=clamp(gap,-1,1)*beside*shoulderRoom*(1-run)
    // The companion is already standing at the door on the first frame.
    // Prime the pair's offset before an immediate step on a narrow phone.
    if(shift===undefined){
      shift=threshold&&!sim.started?offsetX:0
      follow.x+=shift
    }
    shift=glide(shift,offsetX,6,dt)
    // Keep the walking lead shorter than the tracking lag. Otherwise the
    // lens passes the paws on the first stride and makes left look right.
    // The existing jump blend restores the longer sightline in the air.
    const leadTime=lerp(1/30,steady?.111:portrait?.141:.198,smoothstep(jump,0,.45))
    const tx=clamp(p.x+lead*leadTime+shift,-11.92,11.92)
    if(view.returning){
      // The swimmer used a level eye. Release the old crane's roll and
      // reacquire the moving dry deck through the same physical angle.
      follow.set(p.x,p.y+.68,p.z)
      roll=tilt=0;sink=sim.heave
      view.returning=false
    }
    follow.x=glide(follow.x,tx,steady?8.4:10.4,dt)
    follow.x=clamp(follow.x,p.x-frameH*aspect*.18,p.x+frameH*aspect*.18)
    const yLift=.452+frameH*(portrait?.086:.118)-lip*(portrait?.034:.199)
    const take=sim.route?11.78:steady?3.05:4.7
    const ty=p.y+yLift+.33*cabinet+(p.grounded?0:clamp(p.vy*.047,-.36,.29))
    follow.y=glide(follow.y,ty,take,dt)
    follow.y=clamp(follow.y,p.y+.92-frameH*.28,p.y+frameH*(.317+.055*cabinet))
    follow.z=glide(follow.z,p.z,sim.route?12.76:6.8,dt)
    follow.z=Math.max(follow.z,p.z-depth*.073)
    // The coupling shot tracks the paw and the target. Pan toward the chosen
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
    // The high walk starts above the minimum camera stop.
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
    // Leave a fraction of a stride either side of the portrait pan stop.
    const stride=threshold?sweep*clamp((Math.abs(p.x)-Math.abs(port.x))*.64,-.33,.33):0
    // The rolling rail can move the paws toward, as well as away from,
    // the portrait edge. Compensate in the matching direction at entry.
    const bank=roll*(h-p.y)
    const marginX=threshold?lerp(Math.abs(bank),Math.sign(port.x)*bank,smootherstep(sweep,0,.12)):Math.abs(bank)
    const roomX=Math.max(.27,(z-p.z)*span*aspect*gateMargin-.14-marginX+stride)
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
    // hide the outgoing swimmer. Retain the slight orbit on the way out.
    // Keep a single side on this leap, even if the stick is reversed.
    if(sim.route!=='out'||view.wet)exitSide=0
    else if(!exitSide)exitSide=approach||p.face||1
    const liftSide=exitSide&&!steady&&!less?.206*exitSide*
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
    const worktop=cabinet*(1-focus)*(1-wide)
    const closeFocus=counter.compose(p,view,aim,pos,worktop,cabinet*(1-focus)*(1-view.scope),aspect,span,less)
    // Comfort suppresses the drop and damps the bank. A small, rate-limited
    // change in the deck and lighting still shows which end is downhill.
    if(steady){
      const next=glide(roll,sim.angle*.236,3.84,dt)
      roll+=clamp(next-roll,-.046*dt,.046*dt)
    }else roll=glide(roll,sim.angle,27,dt)
    camera.up.set(0,1,0).applyAxisAngle(zaxis,-roll)
    const shotFov=counter.treeFov||fov
    panShot(dt,aim,pos,shotFov)
    camera.position.copy(pos)
    camera.lookAt(aim)
    camera.fov=shotFov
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
    // The toys sit behind the rail. Extend the sharp span to include
    // their worktop while the actor remains on the near edge of the lens.
    view.sharpSpan=3.6*worktop
    view.focus=-(aim.applyMatrix4(camera.matrixWorldInverse)).z-.419*apronFocus-closeFocus
    view.dof=(1-wide)*(1-focus)*smoothstep(16-depth,1,9)*(1+.68*berth)*(1-.197*apronFocus)
  }
  return {view,frame}
}
