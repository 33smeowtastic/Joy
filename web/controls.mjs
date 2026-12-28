// A claimed stick contact stays independent of the action cluster. Two
// unclaimed fingers on the view become a pinch and can never turn into taps.
const $=id=>document.getElementById(id)
const clamp=(v,l=-1,h=1)=>Math.max(l,Math.min(h,v))
const known=/^(Key[AWSDQEFVRC]|Arrow(Up|Down|Left|Right)|Space|Enter|Escape|Digit0|Numpad0|NumpadAdd|NumpadSubtract|Minus|Equal)$/
const direction=/^(Key[AWSD]|Arrow(Up|Down|Left|Right))$/
const pinchGraceMs=80
export const drawDelay=215
export function controls({canvas,menu,room,sound,bow,turn,shoot,use,pause,raise,steady,interact,resume:fromGame=false}){
  const {view,crossing,rig}=room
  let suppressY=!!fromGame,lostFocus=false,padDenied=false
  const stick=$('pad'),thumb=$('thumb')
  let joy=null,point=null,jumpId=null,pulse=false,buttons=[],padId=-1,gamepadAim=false
  let axis=0,lift=0,depth=0,pressed=false,pinch=0
  const fingers=new Map(),keys=new Set(),held=new Map()
  const focus=()=>canvas.focus({preventScroll:true})
  const press=()=>{sound.prime();focus()}
  const modal=()=>menu.open||document.hidden
  const free=()=>!modal()&&!crossing.locked
  const inside=()=>crossing.mode==='wine'
  const ashore=()=>crossing.mode==='hall'
  function wide(){view.intro=8;view.wide=!view.wide;focus()}
  function resetStick(){
    joy=null
    stick.classList.remove('live')
    thumb.style.transform=''
  }
  function clear({keepPad=false}={}){
    resetStick();fingers.clear();keys.clear();held.clear()
    point=jumpId=null;pulse=gamepadAim=pressed=false
    axis=lift=depth=pinch=0
    // During the defeated pose Start must remain edge-triggered. A held
    // button is not a fresh press when control resumes after the fall.
    if(!keepPad)buttons=[]
    bow.cancel()
  }
  function key(e,down){
    const code=e.code
    if(!down){
      if(keys.delete(code)&&code==='KeyF'&&!modal()&&!inside()&&view.aim)bow.release()
      return
    }
    if(lostFocus||modal()||e.isComposing||e.keyCode===229||e.ctrlKey||e.altKey||e.metaKey||!known.test(code))return
    if(e.target.closest?.('button,a,input')&&['Space','Enter'].includes(code))return
    e.preventDefault()
    if(code==='Escape'&&!e.repeat){
      if(view.aim||[...fingers.values()].some(f=>f.mouse)){
        for(const f of fingers.values())if(f.mouse)f.cancelled=true
        bow.cancel()
      }else pause()
      return
    }
    if(crossing.locked)return
    if(['Equal','NumpadAdd','Minus','NumpadSubtract'].includes(code)){
      view.dial(['Minus','NumpadSubtract'].includes(code)?.129:-.129);return
    }
    if(e.repeat)return
    keys.add(code)
    if(code==='KeyC'){steady();return}
    if(code==='KeyV'){wide();return}
    if(code==='Digit0'||code==='Numpad0'){view.home();return}
    press()
    if(code==='KeyE'&&ashore()){if(!view.aim)use('key');return}
    if(!ashore()){
      if(code==='Space')pulse=true
      return
    }
    if(code==='KeyQ')turn(e.shiftKey?-1:1)
    if(code==='KeyR')raise()
    if(code==='KeyF')shoot()
    if(code==='Space'||code==='ArrowUp'||code==='KeyW')pulse=true
    if(view.aim&&/^(Arrow(Left|Right)|Key[AD])$/.test(code))bow.choose(['ArrowLeft','KeyA'].includes(code)?-1:1)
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
  function grip(id,begin,end){
    const button=$(id)
    button.onpointerdown=e=>{
      if(!free()||e.button!==0||held.has(id))return
      settleStick(true)
      carry(button)(e);held.set(id,e.pointerId);begin(e)
    }
    const release=e=>{
      if(held.get(id)!==e.pointerId)return
      if(e.type==='pointerup'&&!sound.armed)sound.prime()
      held.delete(id);end(e.type==='pointerup')
    }
    button.onpointerup=button.onpointercancel=button.onlostpointercapture=release
    button.addEventListener('click',e=>{
      if(e.detail===0&&free()&&!e.pointerType){begin(e);end(true);focus()}
    })
  }
  grip('jump',e=>{jumpId=e.pointerId??'key';pulse=true},()=>jumpId=null)
  grip('arrow',e=>{
    if(ashore()&&shoot())point={id:e.pointerId,x:e.clientX,y:e.clientY}
  },ok=>{if(point){point=null;if(ok)bow.release();else bow.cancel()}})
  grip('gear',e=>{
    if(!ashore())return
    if(view.aim){bow.cycle();if(!view.aim)point=null}
    else turn(e.shiftKey?-1:1)
  },()=>{})
  $('gear').oncontextmenu=e=>{e.preventDefault();if(free()&&ashore()&&e.pointerType!=='touch'){press();turn(-1)}}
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
    if(!joy?.until||(!force&&performance.now()<joy.until))return
    joy.until=0
    if(joy.claimed)fingers.delete(joy.id)
  }
  function moveStick(e){
    const dx=e.clientX-joy.x,dy=e.clientY-joy.y
    const dist=Math.hypot(dx,dy)
    const reach=joy.reach
    const v=clamp((dist-8)/(reach-8),0,1)
    const k=dist?v/dist:0
    joy.dx=dx*k;joy.dy=dy*k
    if(!joy.claimed&&dist>8){
      joy.claimed=true
      if(!joy.until)fingers.delete(e.pointerId)
      stick.classList.add('live')
    }
    if(joy.claimed)thumb.style.transform='translate('+joy.dx*reach+'px,'+joy.dy*reach+'px)'
  }
  function down(e){
    if(!free()||e.button!==0)return
    e.preventDefault();focus()
    const fixed=e.currentTarget===stick
    settleStick(fixed)
    e.currentTarget.setPointerCapture(e.pointerId)
    const touch=e.pointerType==='touch'
    const x=e.clientX,y=e.clientY
    const mouse=!fixed&&e.pointerType==='mouse'
    const f={x,y,ox:x,oy:y,touch,fixed,mouse,pinched:false,start:performance.now()}
    if(mouse){
      if(view.aim)return
      sound.prime()
      // Do not turn a quick click into a draw if audio setup blocks while
      // the release is queued. Frame polling starts once input is live.
      f.start=performance.now()
      f.pressed=e.timeStamp
      f.canAim=ashore()&&!rig?.ready&&!rig?.busy&&!bow.busy
    }
    fingers.set(e.pointerId,f)
    if(mouse)return
    if(touch&&fingers.size>1){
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
      joy={id:e.pointerId,reach,x:fixed?r.left+r.width*.5:x,y:fixed?r.top+r.height*.5:y,dx:0,dy:0,claimed:false,until}
      if(fixed){sound.prime();moveStick(e)}
    }
  }
  function drawMouse(f,e){
    if(!f?.mouse||!f.canAim||f.cancelled||f.pinched||f.drawing||!free()||!ashore())return
    // Move and release carry the actual hold duration even on a busy frame.
    const heldMs=Number.isFinite(e?.timeStamp)&&Number.isFinite(f.pressed)
      ?e.timeStamp-f.pressed:performance.now()-f.start
    if(heldMs<drawDelay)return
    f.canAim=false
    if(view.aim||rig?.ready||rig?.busy)return
    f.drawing=shoot(bow.targetAt(f.ox,f.oy))
    if(f.drawing&&Math.hypot(f.x-f.ox,f.y-f.oy)>5)bow.point(f.x,f.y)
  }
  function move(e){
    if(modal())return
    if(point?.id===e.pointerId){
      if(Math.hypot(point.x-e.clientX,point.y-e.clientY)>12)bow.point(e.clientX,e.clientY)
      return
    }
    const f=fingers.get(e.pointerId)
    if(f){f.x=e.clientX;f.y=e.clientY}
    if(f?.mouse){
      drawMouse(f,e)
      if(f.drawing&&view.aim)bow.point(f.x,f.y)
      return
    }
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
    const f=fingers.get(e.pointerId)
    fingers.delete(e.pointerId)
    if(fingers.size<2)pinch=0
    if(f?.mouse){
      if(f.cancelled||e.type!=='pointerup'||f.pinched||!free()||!ashore()){
        if(f.drawing)bow.cancel()
        return
      }
      drawMouse(f,e)
      if(f.drawing){if(view.aim)bow.release();return}
      if(!view.aim)interact(e.clientX,e.clientY,false,'mouse')
      return
    }
    if(joy?.id===e.pointerId){
      const dragged=joy.claimed
      if(e.type==='pointerup'&&(joy.claimed||f?.fixed)&&!f?.pinched&&!sound.armed)sound.prime()
      resetStick()
      if(dragged)return
    }
    if(e.type!=='pointerup'||!f||f.fixed||f.pinched||!free())return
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
    if(lostFocus){axis=lift=depth=0;return}
    const gamepad=connectedPad()
    if(gamepad?.index!==padId&&gamepadAim){bow.cancel();gamepadAim=false}
    if(!gamepad){axis=lift=depth=0;buttons=[];padId=-1;return}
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
      depth=dir(b[5],b[4])
      const zoom=dead(gamepad.axes[3])+dir(b[6],b[7])
      if(zoom)view.dial(zoom*dt*1.31)
      if((axis||lift||b.some(Boolean))&&!sound.armed)sound.prime()
      if(hit(0))pulse=true
      if(hit(1)&&ashore()){if(view.aim)bow.cancel();else raise()}
      if(hit(3)&&ashore())use('gamepad')
      if(hit(11))view.home()
      if(hit(8))wide()
      if(!b[2]&&buttons[2]&&gamepadAim){if(!inside())bow.release();gamepadAim=false}
      if(ashore()){
        if(hit(2)&&!view.aim){shoot();gamepadAim=view.aim}
        if(hit(4)||hit(5))turn(hit(4)?-1:1)
        if(view.aim&&axis)bow.choose(Math.sign(axis))
      }
    }
    buttons=b
  }
  function read(dt){
    pad(dt)
    for(const f of fingers.values())drawMouse(f)
    settleStick()
    const drag=joy?.until?null:joy
    const on=(...list)=>+list.some(k=>keys.has(k))
    const horiz=on('KeyD','ArrowRight')-on('KeyA','ArrowLeft')
    const vert=on('KeyW','ArrowUp')-on('KeyS','ArrowDown')
    const move=horiz||drag?.dx||axis
    const height=vert||-drag?.dy||lift
    const z=on('KeyE')-on('KeyQ')||(+held.has('gear')-+held.has('arrow'))||depth
    const jump=!!(pulse||on('Space')||jumpId!==null)
    const raised=height>.686
    const stroke=raised&&!pressed
    pressed=raised;pulse=false
    if(!free())return {move:0,lift:0,depth:0,boost:false,down:false,jump:false}
    return {move,lift:height,depth:inside()?z:0,boost:jump,down:height<-.51,jump:jump||stroke}
  }
  return {read,clear,get lostFocus(){return lostFocus},get pad(){return padId>=0},get usingStick(){return !!joy?.claimed&&!joy.until}}
}
