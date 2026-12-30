// The frame around the game has its own lifetime. No part of the controls,
// hit testing or simulation depends on how recently the frame was visible.
const $=id=>document.getElementById(id)
const mobile=matchMedia('(any-pointer:coarse)')
const hit=(node,selector)=>node?.closest?.(selector)
const inFrame='#hud > .rim, #hud > #legal'
const inPlay='#actions, #visit, #closed, #tip'
const setHidden=(node,hide)=>{if(node.inert!==hide)node.inert=hide}

export function createChrome({room,toss,menu,canvas,t,holdingFrame=()=>false}){
  const {sim,view,crossing,rig,actors}=room
  const head=document.querySelector('#hud > .rim'),foot=$('legal')
  const visit=$('visit'),lock=$('closed'),tip=$('tip'),msg=$('message')
  const actions=$('actions'),hint=$('restore')
  let clean=false,touch=mobile.matches,live=false,wasMoving=false,wasFilm=true
  let expires=0,prompts=0,explicit=false,subject='',noteUntil=0
  let film=true,moving=false,guard=0,press=null,compat=null,mouse=false
  const ignored=new Set(),playing=new Set()
  let band
  const protectedFocus=node=>node.contains(document.activeElement)&&document.activeElement.matches(':focus-visible')
  const pointed=node=>mouse&&node.matches(':hover')
  const waiting=()=>document.hidden||document.body.classList.contains('departing')||document.body.classList.contains('preparing')
  const duration=()=>touch?5500:3620

  function frame(on){
    live=on
    setHidden(head,!on)
    // The pause panel borrows the actual footer and share button.
    if(!menu.contains(foot))setHidden(foot,!on)
  }
  function reveal(ms=3450,now=performance.now()){
    if(clean||menu.open||waiting())return
    explicit=true
    expires=now+ms
    prompts=now+duration()
    frame(true)
    if(!moving&&!film||actors.friend.active){
      for(const el of [visit,tip,lock,msg])if(!el.hidden)setHidden(el,false)
    }
  }
  function toggle(value=!clean){
    clean=value
    document.body.classList.toggle('cinema',clean)
    const label=clean?t('恢复界面 · I','Show interface · I'):t('隐藏界面 · I','Hide interface · I')
    $('cinema').setAttribute('aria-label',label)
    $('cinema').title=label
    canvas.focus({preventScroll:true})
    if(clean){
      frame(false)
      noteUntil=performance.now()+1850
      hint.textContent=touch?t('轻点画面上沿或下沿恢复界面','Tap the top or bottom edge to restore the interface'):
        t('按 I 或点击画面上下边缘恢复界面','Press I or click the top or bottom edge to restore the interface')
    }else{
      noteUntil=0;hint.hidden=true
      setHidden(actions,false)
      reveal()
    }
    refresh()
  }
  function pause(){
    press=null
    frame(false)
    setHidden(foot,false)
  }
  function resume(){
    band=null
    if(!clean)reveal()
    else frame(false)
    refresh()
  }
  function refresh(){
    if(menu.open)return
    const now=performance.now()
    const held=press||protectedFocus(head)||protectedFocus(foot)||
      pointed($('tools'))||pointed(head.firstElementChild)||pointed(foot)
    // An open toolbar lives outside the playing surface. Stay reachable
    // after touch focus moves to it, even if the idle timer expires.
    const on=!clean&&(holdingFrame()||(!film&&!moving||explicit)&&!!(held||expires>now))
    frame(on)
    const manual=clean&&!touch&&!mobile.matches&&!actions.matches(':active')
    setHidden(actions,manual)
    const contextual=!clean&&!film&&!moving
    const fleeting=now<prompts
    for(const el of [visit,lock,tip]){
      if(el.hidden)continue
      const shaking=el===visit&&view.shaking
      // An eight-second shake is active play. Give the released tree its
      // usual re-grip window before the idle prompt can fade away again.
      if(shaking)prompts=now+duration()
      const holding=shaking||el===visit&&actors.friend.active&&visit.dataset.key==='hands'
      const show=!clean&&(holding||contextual)&&(shaking||fleeting||protectedFocus(el)||pointed(el))
      setHidden(el,!show)
    }
    // Brief guidance can retire. Targeting, warnings and hunt feedback
    // never yield to an idle timer, even if the swimmer is motionless.
    setHidden(msg,msg.dataset.guide==='true'&&(clean||!fleeting&&!moving))
    hint.hidden=!clean||now>=noteUntil||film||view.aim||!$('wish').hidden||
      !!(msg.textContent&&!msg.inert)
  }
  function tick(raw){
    const now=performance.now(),p=sim.player
    // Keep the initial WebGL draw out of the arrival timer, even if the
    // opening camera movement is skipped for reduced motion.
    film=document.body.classList.contains('preparing')||
      (view.intro<5.55&&!sim.started)||crossing.locked||crossing.mode==='air'||crossing.transitioning
    moving=!!(raw.move||raw.lift||raw.jump||raw.down||raw.boost||
      view.aim||toss.busy||rig.busy||view.zoomAge>0||
      (!crossing.wet&&(!p.grounded||Math.abs(p.vx)>.15))||
      actors.friend.active)
    const wasBusy=wasFilm||wasMoving
    if((film&&!wasFilm)||(moving&&!wasBusy)){
      explicit=false;expires=prompts=0
    }
    if(!film&&!moving&&wasBusy){
      expires=now+(wasFilm?3450:touch?1830:0)
      prompts=now+duration()
      explicit=false
    }
    const next=visit.hidden?(lock.hidden?'':lock.textContent):visit.dataset.key==='hands'?actors.friend.phase:visit.dataset.key
    if(next!==subject){
      if(next&&(!moving||actors.friend.active)&&!film)prompts=now+duration()
      subject=next
    }
    wasMoving=moving;wasFilm=film
    refresh()
  }

  // The player's first press near a hidden edge belongs to the frame
  // alone. A second finger during a gesture belongs to the game instead.
  const near=(e,hover=false)=>{
    band??={top:head.getBoundingClientRect().bottom,bottom:foot.getBoundingClientRect().top}
    return e.clientY<=band.top+(hover?35:8)||e.clientY>=band.bottom-(hover?48:10)
  }
  addEventListener('resize',()=>{band=null})
  const cancel=e=>{e.preventDefault();e.stopImmediatePropagation()}
  const remember=e=>{compat={id:e.pointerId,x:e.clientX,y:e.clientY,at:performance.now()}}
  addEventListener('pointerdown',e=>{
    if(menu.open||waiting()||e.button!==0)return
    compat=null
    touch=e.pointerType==='touch'
    mouse=e.pointerType==='mouse'
    const frameHit=hit(e.target,inFrame)
    if(hit(e.target,inPlay)){
      const button=hit(e.target,'#visit,#closed,#tip')
      // These contextual buttons can immediately follow a stick drag, just
      // like the pause controls. Native compatibility clicks can be dropped.
      if(button&&touch&&e.isPrimary&&!playing.size&&!button.inert)
        press={button,id:e.pointerId,x:e.clientX,y:e.clientY,context:true,key:button.dataset.key}
      playing.add(e.pointerId)
      return
    }
    if(playing.size||e.isPrimary===false){
      if(frameHit){ignored.add(e.pointerId);cancel(e)}
      else playing.add(e.pointerId)
      return
    }
    if((!live&&near(e))||(frameHit&&performance.now()<guard)){
      ignored.add(e.pointerId)
      cancel(e)
      guard=0
      if(clean)toggle(false)
      else reveal()
      return
    }
    if(frameHit){
      const button=hit(e.target,'button,a')
      if(button)press={button,id:e.pointerId,x:e.clientX,y:e.clientY}
      reveal()
    }else playing.add(e.pointerId)
  },true)
  function end(e){
    playing.delete(e.pointerId)
    if(ignored.delete(e.pointerId)){
      if(e.type==='pointerup')remember(e)
      cancel(e)
      return
    }
    if(press?.id!==e.pointerId)return
    const {button,x,y,context,key}=press
    press=null
    if(e.type!=='pointerup'||e.pointerType!=='touch')return
    remember(e)
    if((!context&&!live)||menu.open||button.hidden||button.closest('[inert]')||
       (context&&key!==button.dataset.key)||!button.isConnected||Math.hypot(e.clientX-x,e.clientY-y)>12||
       !button.contains(document.elementFromPoint(e.clientX,e.clientY)))return
    // Like the Inn, handle a tap after a fast stick release even when the
    // browser suppresses the compatibility click. Consume any duplicate.
    button.click()
  }
  addEventListener('pointerup',end,true)
  addEventListener('pointercancel',end,true)
  addEventListener('click',e=>{
    if(hit(e.target,'#hud [inert]'))return cancel(e)
    if(!compat||!e.detail)return
    const {id,x,y,at}=compat
    compat=null
    const sameTouch=e.pointerType==='touch'&&e.pointerId===id
    if(sameTouch||performance.now()-at<950&&Math.hypot(e.clientX-x,e.clientY-y)<34)cancel(e)
  },true)
  addEventListener('pointermove',e=>{
    if(e.pointerType!=='mouse'||e.buttons||menu.open||waiting()||clean||playing.size)return
    if(film&&!live)return
    mouse=true;touch=false
    if(near(e,true)||hit(e.target,inFrame)){
      const now=performance.now()
      if(!live)guard=now+115
      reveal(3450,now)
    }
  },{passive:true})
  addEventListener('keydown',e=>{
    if(waiting()||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey)return
    if(menu.open||holdingFrame())return
    if(e.code==='Tab'){
      if(clean)toggle(false)
      reveal(6000)
    }else if(e.code==='KeyI'||clean&&e.code==='Escape'&&!view.aim){
      cancel(e)
      if(!e.repeat)toggle()
    }
  },true)
  addEventListener('focusin',e=>{
    if(hit(e.target,inFrame)&&!menu.open)reveal(5000)
    if(hit(e.target,'#visit,#tip'))prompts=performance.now()+duration()
  })
  function reset(){
    ignored.clear();playing.clear();mouse=false
    // Opening a game can hide this tab between pointerup and its native
    // click. Keep that one duplicate blocked until click or a new press.
    press=null;guard=0;band=null
  }
  addEventListener('blur',reset)
  addEventListener('pagehide',reset)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset()})
  frame(false)
  return {tick,toggle,pause,resume,recall:()=>{prompts=performance.now()+duration()},get clean(){return clean}}
}
