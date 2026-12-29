// A claimed stick contact stays independent of the action cluster. Two
// unclaimed fingers on the view become a pinch and can never turn into taps.
const $=id=>document.getElementById(id)
const clamp=(v,l=-1,h=1)=>Math.max(l,Math.min(h,v))
const known=/^(Key[AWSDQEFVRC]|Arrow(Up|Down|Left|Right)|ShiftLeft|ShiftRight|Space|Enter|Escape|Digit0|Numpad0|NumpadAdd|NumpadSubtract|Minus|Equal)$/
const pinchGraceMs=80
export const drawDelay=215
export function controls({canvas,menu,room,sound,toss,turn,shoot,use,pause,raise,steady,interact,overTree=()=>false,finishShake=()=>{},resume:fromGame=false}){
  const {view,crossing}=room
  let suppressY=!!fromGame,lostFocus=false,padDenied=false
  const stick=$('pad'),thumb=$('thumb')
  let joy=null,point=null,pulse=false,buttons=[],padId=-1
  let axis=0,lift=0,pinch=0,centering=false
  const fingers=new Map(),keys=new Set(),held=new Map()
  const focus=()=>canvas.focus({preventScroll:true})
  const press=()=>{sound.prime();focus()}
  const modal=()=>menu.open||document.hidden
  const free=()=>!modal()&&!crossing.locked
  const inside=()=>crossing.mode==='wine'
  const ashore=()=>crossing.mode==='hall'
  // A contact owns the same action until it ends. Entering the wine must
  // never reinterpret an old jump as rise or a held land action as a boost.
  let wet=inside(),sprint=null,rise=false,kick=false,slip=false
  let launch=0,launchSide=0,kickSide=0,buttonSide=0
  const cancelLaunch=()=>{launch=launchSide=kickSide=buttonSide=0;kick=false}
  function pushOff(button=false){
    // A modifier must not extend an automatic stride without steering.
    if(ashore()&&(view.aim||buttonSide&&!button))return
    kick=true
    kickSide=Math.sign(keys.has('KeyD')-keys.has('KeyA')||
      keys.has('ArrowRight')-keys.has('ArrowLeft')||joy?.dx||axis)
    // The dedicated action can start a stride on its own. Shift and the
    // secondary mouse button remain modifiers of deliberate travel.
    if(button&&ashore()&&!kickSide){
      const p=room.sim?.player
      if(p?.grounded&&!p.sliding)buttonSide=p.face
    }
  }
  function releaseDial(a){
    // A direction first pressed to aim a coin belongs to that gesture.
    // Do not turn its release order into an unrequested slide or walk.
    if(a?.dial)for(const code of a.dial)keys.delete(code)
    if(a?.kind==='pad'&&(axis||lift))centering=true
  }
  function abortDraw(){
    releaseDial(point)
    if(point?.world)point.world.cancelled=true
    point=null;view.drawHeld=false;toss.cancel()
  }
  function sync(){
    if(wet===inside())return
    wet=inside()
    cancelLaunch()
    for(const code of keys)if(!/^(Key[AD]|Arrow(Left|Right))$/.test(code))keys.delete(code)
    if(point)abortDraw()
    for(const f of fingers.values())f.cancelled=true
    held.clear();sprint=null;pulse=kick=rise=slip=false
    if(joy){
      // Preserve horizontal travel but require a fresh vertical stroke.
      joy.y+=joy.dyPixels||0;joy.dyPixels=joy.dy=0
      thumb.style.transform='translate('+joy.dx*joy.reach+'px,0px)'
    }
  }
  function beginDraw(kind,e={},world){
    if(!ashore()||point||view.aim||!free())return
    point={kind,id:e.pointerId,x:e.clientX,y:e.clientY,start:performance.now(),
      stamp:e.timeStamp,touch:e.pointerType==='touch',world,age:0,dx:0,dy:0}
  }
  function holdTime(a,e){
    return Number.isFinite(e?.timeStamp)&&Number.isFinite(a.stamp)
      ?e.timeStamp-a.stamp:Math.max(a.age,performance.now()-a.start)
  }
  function draw(e,dt=0){
    const a=point
    if(!a)return
    if(!free()||!ashore()||a.world?.pinched)return abortDraw()
    const pointer=a.id!=null
    if(!pointer)a.age+=dt*1000
    if(pointer&&e){
      a.dx=a.x-e.clientX;a.dy=a.y-e.clientY
    }
    if(holdTime(a,e)<drawDelay)return
    const length=Math.hypot(a.dx,a.dy)
    if(pointer&&length<(a.touch?10:7)){
      view.drawHeld=true
      if(a.drawing){toss.cancel();a.drawing=false}
      return
    }
    view.drawHeld=false
    const first=!a.drawing
    if(first){
      if(!shoot(pointer?'pull':a.kind))return abortDraw()
      a.drawing=true
    }
    if(pointer&&(first||e)){
      // Leave enough room below the coin button even on a short landscape screen.
      // Only the scale changes near an edge. The drag direction never does.
      const roomX=a.dx>0?a.x:innerWidth-a.x,roomY=a.dy>0?a.y:innerHeight-a.y
      const edge=Math.min(roomX*length/Math.max(.001,Math.abs(a.dx)),roomY*length/Math.max(.001,Math.abs(a.dy)))
      // Keep a real middle third. The old 64 px phone cap made most
      // deliberate pulls release at exactly the same power.
      const span=Math.min(innerWidth,innerHeight)
      // At the right wall the thumb needs a fine, repeatable two-axis
      // scale. Rotating the same drag close to an edge must not add force.
      const boardReach=a.touch?clamp(span*.43,136,164):clamp(span*.40,182,248)
      // Base the usable stroke on the starting point. A tiny vertical
      // movement of the thumb before a diagonal pull must not change range.
      const downward=Math.min(Math.max(a.x,innerWidth-a.x),(innerHeight-a.y)*1.5)
      const reach=view.atDartboard?clamp(downward*.97,66,boardReach):
        clamp(edge*.92,32,a.touch?clamp(span*.32,95,135):clamp(span*.375,184,246))
      toss.point(a.dx,a.dy,clamp((length-6)/(reach-6),0,1))
    }
  }
  function finishDraw(ok,e){
    const a=point
    if(!a)return
    if(!ok||!free()||!ashore())return abortDraw()
    const short=holdTime(a,e)<drawDelay
    if(!short)draw(e)
    if(point!==a)return
    releaseDial(a)
    point=null;view.drawHeld=false
    if(a.drawing&&!short){toss.release();return}
    if(a.drawing)toss.cancel()
    if(short){
      if(a.world){
        if(a.world.mouse||Math.hypot(a.x-e.clientX,a.y-e.clientY)<11)
          interact(e.clientX,e.clientY,false,a.world.mouse?'mouse':'touch')
      }
      else interact(undefined,undefined,false,'toss')
    }
  }
  function wide(){view.intro=8;view.wide=!view.wide;focus()}
  function resetStick(){
    joy=null
    stick.classList.remove('live')
    thumb.style.transform=''
  }
  function clear({keepPad=false}={}){
    cancelLaunch()
    resetStick();fingers.clear();keys.clear();held.clear()
    point=sprint=null;pulse=kick=rise=slip=view.drawHeld=false
    axis=lift=pinch=0;centering=false
    // During the defeated pose Start must remain edge-triggered. A held
    // button is not a fresh press when control resumes after the fall.
    if(!keepPad)buttons=[]
    toss.cancel()
  }
  function key(e,down){
    sync()
    // Windows IMEs can report a modifier with keyCode 229 or no physical
    // code. Honour the Shift key itself on the game surface, never text.
    const code=e.key==='Shift'&&!/^Shift(Left|Right)$/.test(e.code)?
      e.location===2?'ShiftRight':'ShiftLeft':e.code
    const shift=code==='ShiftLeft'||code==='ShiftRight'
    if(!down){
      // Some IMEs identify only one edge of a modifier with its location.
      if(shift&&e.shiftKey===false){keys.delete('ShiftLeft');keys.delete('ShiftRight')}
      const owned=keys.delete(code)
      if(owned&&code==='KeyF'&&point?.kind==='keys')finishDraw(true,e)
      if(owned&&code==='KeyE'&&free()&&ashore())finishShake()
      return
    }
    if(lostFocus||modal()||e.ctrlKey||e.altKey||e.metaKey||!known.test(code))return
    if((e.isComposing||e.keyCode===229)&&!(shift&&e.target===canvas))return
    if(e.target.closest?.('button,a,input')&&['Space','Enter'].includes(code))return
    e.preventDefault()
    if(code==='Escape'&&!e.repeat){
      if(point||view.aim)abortDraw()
      else pause()
      return
    }
    if(crossing.locked)return
    if(['Equal','NumpadAdd','Minus','NumpadSubtract'].includes(code)){
      view.dial(['Minus','NumpadSubtract'].includes(code)?.129:-.129);return
    }
    if(e.repeat||keys.has(code))return
    if(inside()&&/^(KeyE|KeyQ|KeyF|KeyR)$/.test(code))return
    if(!inside()&&(code==='KeyW'||code==='ArrowUp'&&point?.kind!=='keys'))return
    if(point?.kind==='keys'&&code.startsWith('Arrow'))(point.dial??=new Set()).add(code)
    keys.add(code)
    if(code==='KeyC'){steady();return}
    if(code==='KeyV'){wide();return}
    if(code==='Digit0'||code==='Numpad0'){view.home();return}
    press()
    if(code==='KeyE'&&ashore()){if(!view.aim)use('key');return}
    if(shift&&(inside()||ashore()))pushOff()
    if(!ashore()){
      if(inside()&&code==='Space')rise=true
      return
    }
    if(code==='KeyQ'&&!point&&!view.aim){
      if(e.shiftKey)cancelLaunch()
      turn(e.shiftKey?-1:1)
    }
    if(code==='KeyR'&&!view.aim&&!point)raise()
    if(code==='KeyF')beginDraw('keys',e)
    if(code==='Space')pulse=true
    if(code==='KeyS'||code==='ArrowDown'&&point?.kind!=='keys')slip=true
  }
  addEventListener('keydown',e=>key(e,true));addEventListener('keyup',e=>key(e,false))
  addEventListener('blur',()=>{clear();suppressY=true;lostFocus=true;sound.suspend()})
  addEventListener('pagehide',()=>{clear();suppressY=true;sound.suspend()})
  const resume=()=>{lostFocus=padDenied=false;if(!modal()&&sound.armed)sound.prime()}
  addEventListener('gamepadconnected',()=>{padDenied=false})
  addEventListener('focus',resume)
  addEventListener('pageshow',resume)
  document.addEventListener('visibilitychange',()=>{if(document.hidden){clear();suppressY=true;sound.suspend()}else resume()})
  addEventListener('resize',clear)
  const carry=el=>e=>{e.preventDefault();el.setPointerCapture(e.pointerId);press()}
  function startSprint(e){
    if(e.button!==2||e.pointerType!=='mouse'||point||view.aim||(!inside()&&!ashore()))return false
    carry(e.currentTarget)(e);sprint=e.pointerId;pushOff()
    return true
  }
  function grip(id,begin,end=()=>{},allow=()=>true){
    const button=$(id)
    button.onpointerdown=e=>{
      sync()
      if(!free()||startSprint(e)||e.button!==0||held.has(id))return
      if(!allow(e)){e.preventDefault();focus();return}
      settleStick(true)
      carry(button)(e);held.set(id,e.pointerId);begin(e)
    }
    const release=e=>{
      if(sprint===e.pointerId){sprint=null;if(e.type!=='pointerup')cancelLaunch();return}
      if(held.get(id)!==e.pointerId)return
      if(e.type==='pointerup'&&!sound.armed)sound.prime()
      held.delete(id);end(e.type==='pointerup',e)
    }
    button.onpointerup=button.onpointercancel=button.onlostpointercapture=release
    button.oncontextmenu=e=>e.preventDefault()
    button.addEventListener('click',e=>{
      if(e.detail===0&&free()&&!e.pointerType&&allow(e)){begin(e);end(true,e);focus()}
    })
  }
  // The context key and the branches themselves both support a sustained
  // shake. Capture only this action, preserving native clicks on game links.
  const visit=$('visit')
  if(visit){
    visit.addEventListener('pointerdown',e=>{
      if(!free()||e.button!==0||visit.inert||visit.hidden||visit.dataset.key!=='tree'||held.has('tree'))return
      carry(visit)(e)
      held.set('tree',e.pointerId)
      use('branch')
    })
    const end=e=>{
      if(held.get('tree')!==e.pointerId)return
      held.delete('tree')
      if(e.type==='pointerup'&&free()&&ashore())finishShake()
    }
    for(const kind of ['pointerup','pointercancel','lostpointercapture'])visit.addEventListener(kind,end)
  }
  const direct=e=>e.pointerType==='touch'||e.pointerType==='pen'
  grip('jump',()=>{pulse=true},undefined,e=>direct(e)&&ashore())
  grip('boost',()=>pushOff(true),ok=>{if(!ok)cancelLaunch()},()=>inside()||ashore()&&!view.aim)
  grip('retrieve',()=>raise(),undefined,()=>ashore()&&!point&&!view.aim)
  grip('slide',()=>{slip=true},ok=>{if(!ok)slip=false},ashore)
  grip('toss',e=>{
    if(ashore())beginDraw('button',e)
  },(ok,e)=>{if(point?.kind==='button')finishDraw(ok,e)},ashore)
  grip('gear',e=>{
    if(!ashore())return
    if(view.aim)abortDraw()
    else turn(e.shiftKey?-1:1)
  },undefined,ashore)
  window.addEventListener('wheel',e=>{
    if(!free()||e.metaKey||e.ctrlKey||e.target.closest('dialog,nav,a'))return
    e.preventDefault()
    const px=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1)
    view.dial(clamp(px*.00137,-.166,.166))
  },{passive:false})
  function separation(){
    const [a,b]=[...fingers.values()]
    return Math.hypot(a.x-b.x,a.y-b.y)
  }
  // A floating thumb can travel before the other finger lands. Show the
  // thumb immediately but reserve that contact for a possible pinch until
  // the deadline or an action chord. No timer can outlive a cancel/blur.
  function settleStick(force=false){
    if(!joy?.until||(!force&&(!joy.claimed||performance.now()<joy.until)))return
    joy.until=0
    if(joy.claimed)fingers.delete(joy.id)
  }
  function moveStick(e){
    const dx=e.clientX-joy.x,dy=e.clientY-joy.y
    const dist=Math.hypot(dx,dy)
    const reach=joy.reach
    const range=inside()?dist:Math.abs(dx)
    const k=range?clamp((range-8)/(reach-8),0,1)/range:0
    joy.dx=dx*k;joy.dy=inside()?dy*k:0;joy.dyPixels=dy
    // A resting finger may drift a few pixels just before its partner
    // lands. Reserve one short interval from that first small motion even
    // when audio startup delayed it. A full push keeps the original timing.
    if(joy.until&&dist>=18)joy.until=joy.deadline
    if(!joy.claimed&&dist>8){
      if(joy.until&&dist<18)joy.until=performance.now()+pinchGraceMs
      joy.claimed=true
      if(!joy.until)fingers.delete(e.pointerId)
      stick.classList.add('live')
    }
    if(joy.claimed)thumb.style.transform='translate('+joy.dx*reach+'px,'+joy.dy*reach+'px)'
  }
  function down(e){
    sync()
    if(!free()||startSprint(e)||e.button!==0)return
    e.preventDefault();focus()
    const fixed=e.currentTarget===stick
    // Only a sampled movement or a deliberate action claims a floating
    // thumb. A delayed second touch cannot commit a walk on its own.
    if(fixed)settleStick(true)
    e.currentTarget.setPointerCapture(e.pointerId)
    const touch=e.pointerType==='touch'
    const x=e.clientX,y=e.clientY
    const mouse=!fixed&&e.pointerType==='mouse'
    const f={x,y,ox:x,oy:y,touch,fixed,mouse,pinched:false,start:performance.now()}
    if(mouse){
      if(view.aim||point)return
      sound.prime()
    }
    fingers.set(e.pointerId,f)
    if(!fixed&&ashore()&&fingers.size===1&&overTree(x,y)){
      // Allow a second finger to claim a pinch before shaking a branch.
      f.branch='pending'
      return
    }
    if(mouse){beginDraw('mouse',e,f);return}
    if(touch&&fingers.size>1){
      if(point?.world)abortDraw()
      if(!joy?.claimed||joy.until)resetStick()
      for(const a of fingers.values())a.pinched=true
      pinch=separation()
      return
    }
    if(!joy&&(fixed||x<innerWidth*.49&&y>innerHeight*.48)){
      if(!fixed&&touch)sound.prime()
      const r=stick.getBoundingClientRect()
      // The first AudioContext can take longer than the pinch window to
      // open. Count from contact, sharing that time with device startup.
      const until=touch&&!fixed&&!held.size?f.start+pinchGraceMs:0
      // A player can start walking before the opening has revealed the pad.
      // Cache one positive radius per gesture, even when layout reports zero.
      const reach=(stick.offsetWidth||104)*.318
      joy={id:e.pointerId,reach,x:fixed?r.left+r.width*.5:x,y:fixed?r.top+r.height*.5:y,dx:0,dy:0,claimed:false,until,deadline:until}
      if(fixed){sound.prime();moveStick(e)}
    }else if(!fixed&&touch)beginDraw('screen',e,f)
  }
  function move(e){
    if(modal())return
    // With two mouse buttons, Chrome reports the first release as a
    // pointermove. A captured pointerdown suppresses legacy mouse events.
    // Finish the action that owns this pointer, never the other button.
    if(e.pointerType==='mouse'&&e.buttons!=null){
      if(sprint===e.pointerId){
        if(!(e.buttons&2))sprint=null
        else if(e.button===0&&(e.buttons&1)&&e.target===canvas&&free()&&ashore()&&!point&&!view.aim){
          // The right button was first. Give a subsequent left press its
          // own timestamp and origin while the right one retains capture.
          const f={mouse:true,x:e.clientX,y:e.clientY}
          fingers.set(e.pointerId,f)
          beginDraw('mouse',e,f)
          return
        }
      }
      if(point?.id===e.pointerId&&!(e.buttons&1)){
        if(point.kind==='button')held.delete('toss')
        fingers.delete(e.pointerId)
        finishDraw(true,e)
        return
      }
    }
    const f=fingers.get(e.pointerId)
    if(f){f.x=e.clientX;f.y=e.clientY}
    if(point?.id===e.pointerId){draw(e);return}
    if(f?.mouse)return
    if(f?.pinched){
      if(fingers.size===2){
        const d=separation()
        if(Math.min(d,pinch)>8)view.dial(Math.log(pinch/d))
        pinch=d
      }
      return
    }
    if(e.pointerId===joy?.id){
      moveStick(e)
      if(joy.claimed&&!sound.armed)sound.prime()
    }else if(!f&&e.target===canvas&&e.pointerType==='mouse'&&free()){
      canvas.style.cursor=interact(e.clientX,e.clientY,true)?'pointer':ashore()?'crosshair':'default'
    }
  }
  function up(e){
    if(e.pointerId===sprint){sprint=null;if(e.type!=='pointerup')cancelLaunch();return}
    const f=fingers.get(e.pointerId)
    fingers.delete(e.pointerId)
    if(fingers.size<2)pinch=0
    if(f&&point?.world===f){
      const ok=e.type==='pointerup'&&!f.cancelled&&!f.pinched
      if(ok&&f.touch)sound.prime()
      finishDraw(ok,e);return
    }
    if(f?.branch){
      if(!f.cancelled&&!f.pinched&&free()&&e.type==='pointerup'){
        if(f.branch==='held')finishShake()
        else if(Math.hypot(f.ox-e.clientX,f.oy-e.clientY)<11&&overTree(f.ox,f.oy)){
          use('branch');finishShake()
        }
      }
      return
    }
    if(f?.cancelled&&joy?.id!==e.pointerId)return
    if(f?.mouse){
      if(e.type==='pointerup'&&free()&&ashore()&&!view.aim)interact(e.clientX,e.clientY,false,'mouse')
      return
    }
    if(joy?.id===e.pointerId){
      const dragged=joy.claimed
      if(e.type==='pointerup'&&(joy.claimed||f?.fixed)&&!f?.pinched&&!sound.armed)sound.prime()
      resetStick()
      if(dragged)return
    }
    if(e.type!=='pointerup'||!f||f.cancelled||f.fixed||f.pinched||!free())return
    if(Math.hypot(f.ox-e.clientX,f.oy-e.clientY)<11){sound.prime();interact(f.ox,f.oy,false)}
  }
  for(const area of [canvas,stick]){
    area.onpointerdown=down
    area.onpointercancel=area.onpointerup=area.onlostpointercapture=up
    area.oncontextmenu=e=>e.preventDefault()
  }
  addEventListener('pointermove',move)
  const dead=v=>Math.abs(v||0)<.19?0:clamp((Math.abs(v)-.19)/.81)*Math.sign(v)
  let menuDir=0,repeat=0
  function menuPad(gamepad,b,hit,dt){
    if(hit(1)){pause();return}
    const links=[...menu.querySelectorAll('button,a[href],input')].filter(o=>o.offsetParent&&!o.disabled)
    if(!links.length)return
    const active=document.activeElement
    const dy=(+!!b[13]-+!!b[12])||Math.sign(Math.round(gamepad.axes[1]||0))
    const dx=(+!!b[15]-+!!b[14])||Math.sign(Math.round(gamepad.axes[0]||0))
    const dir=dy||2*dx
    repeat-=dt
    if(dir&&(dir!==menuDir||repeat<=0)){
      if(active?.type==='range'&&dx){
        dx>0?active.stepUp(5):active.stepDown(5)
        active.dispatchEvent(new Event('input',{bubbles:true}))
      }else{
        const next=(links.indexOf(active)+Math.sign(dir)+links.length)%links.length
        links[next].focus({preventScroll:true})
        links[next].scrollIntoView({block:'nearest',inline:'nearest'})
      }
      repeat=dir===menuDir?.142:.41
    }
    const selected=document.activeElement
    if(hit(0)&&links.includes(selected)&&selected.type!=='range')selected.click()
    menuDir=dir
  }
  function connectedPad(){
    if(padDenied)return
    let pads
    try{pads=navigator.getGamepads?.()}
    catch(error){
      // An embedded view may deny the optional API. Avoid throwing every
      // frame, and recheck on a focus, pageshow or controller change.
      if(error?.name!=='SecurityError'&&error?.name!=='NotAllowedError')throw error
      padDenied=suppressY=true
      return
    }
    if(pads)for(let i=0;i<pads.length;i++)if(pads[i])return pads[i]
  }
  function pad(dt){
    if(lostFocus){axis=lift=0;return}
    const gamepad=connectedPad()
    const samePad=gamepad?.index===padId
    if(!samePad&&point?.kind==='pad')abortDraw()
    if(!gamepad){axis=lift=0;centering=false;buttons=[];padId=-1;return}
    padId=gamepad.index
    const b=gamepad.buttons.map(k=>k.pressed)
    if(!b[3])suppressY=false
    if(suppressY)b[3]=false
    const hit=i=>b[i]&&!buttons[i]
    const dir=(a,b)=>+!!a-+!!b
    if(hit(9))pause()
    else if(menu.open)menuPad(gamepad,b,hit,dt)
    else if(free()){
      menuDir=0
      axis=dead(gamepad.axes[0])||dir(b[15],b[14])
      lift=-dead(gamepad.axes[1])||dir(b[12],b[13])
      const zoom=dead(gamepad.axes[3])+dir(b[6],b[7])
      if(zoom)view.dial(zoom*dt*1.31)
      if((axis||lift||b.some(Boolean))&&!sound.armed)sound.prime()
      if(hit(0)){if(inside())kick=true;else if(ashore())pulse=true}
      if(hit(1)&&ashore()){if(view.aim||point)abortDraw();else raise()}
      if(hit(3)&&ashore())use('gamepad')
      if(!b[3]&&buttons[3]&&samePad&&ashore())finishShake()
      if(hit(11))view.home()
      if(hit(8))wide()
      if(!b[2]&&buttons[2]&&point?.kind==='pad')finishDraw(true)
      if(ashore()){
        if(hit(2)&&!view.aim)beginDraw('pad')
        if((hit(4)||hit(5))&&!point&&!view.aim)turn(hit(4)?-1:1)
      }
    }
    buttons=b
  }
  function read(dt){
    sync()
    pad(dt)
    draw(null,dt)
    settleStick()
    for(const f of fingers.values()){
      if(f.branch!=='pending'||f.cancelled||f.pinched||!free())continue
      if(Math.hypot(f.x-f.ox,f.y-f.oy)>13){f.cancelled=true;continue}
      if(performance.now()-f.start>=145&&overTree(f.x,f.y)){
        f.branch='held';use('branch')
      }
    }
    // Let the thumb leave the aiming stick before it can start a slide.
    // Keyboard and touch travel are still available during that interval.
    if(centering&&!axis&&!lift)centering=false
    const drag=joy?.until?null:joy
    const on=(...list)=>+list.some(k=>keys.has(k))
    const aiming=point?.kind==='keys',usingPad=point?.kind==='pad'
    const horizontal=on('ArrowRight')-on('ArrowLeft')
    const vertical=on('ArrowUp')-on('ArrowDown')
    if(view.aim){
      if(aiming)toss.adjust(horizontal,vertical,dt)
      else if(usingPad)toss.adjust(axis,lift,dt)
    }
    const horiz=on('KeyD')-on('KeyA')||(aiming?0:horizontal)
    const steering=horiz||drag?.dx||(usingPad||centering?0:axis)
    const swimming=inside()
    const up=rise||on('KeyW','ArrowUp','Space')
    const down=!!(on('KeyS')||!aiming&&on('ArrowDown'))
    const height=(+up-+down)||-drag?.dy||lift
    // Physics already buffers a jump. A held key across a cancelled leap
    // or an outward crossing must not create a second takeoff.
    const jump=ashore()&&pulse
    const heldRun=on('ShiftLeft','ShiftRight')||sprint!==null||held.has('boost')
    // A quick press, including down/up between rendered frames, commits
    // one push-off. It never carries into a reversal, slide, jump or menu.
    const sliding=down||held.has('slide')||!usingPad&&!centering&&lift<-.51
    const interrupt=!free()||!ashore()||view.aim||jump||slip||sliding
    if(buttonSide&&(steering||interrupt||!room.sim.player.grounded||room.sim.player.sliding||
        !kick&&!launch&&!held.has('boost')))buttonSide=0
    const move=steering||buttonSide
    const side=Math.sign(move)
    const canRun=free()&&ashore()&&side&&!view.aim
    if(!canRun||interrupt)launch=0
    else if(kick&&(!kickSide||kickSide===side)){launchSide=side;launch=.225}
    else if(side!==launchSide)launch=0
    const boost=!!(swimming?kick||heldRun:canRun&&(heldRun||buttons[10]||launch>0))
    launch=Math.max(0,launch-dt)
    const tap=slip&&ashore()&&!jump&&!down&&!held.has('slide')
    pulse=kick=rise=slip=false
    if(!free())return {move:0,lift:0,boost:false,down:false,jump:false}
    return {move,lift:swimming?height:0,boost,...(buttonSide?{autoRun:true}:{}),...(tap?{slideTap:true}:{}),
      down:!swimming&&sliding,jump}
  }
  return {read,clear,sync,get using(){
    if(!free()||!ashore())return false
    if(keys.has('KeyE')||buttons[3]||held.has('tree'))return true
    for(const f of fingers.values())if(f.branch==='held'&&!f.cancelled&&!f.pinched)return true
    return false
  },get lostFocus(){return lostFocus},get pad(){return padId>=0},get usingStick(){return !!joy?.claimed&&!joy.until}}
}
