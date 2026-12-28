import {createDynamics} from '../web/dynamics.mjs'
import {drawSection} from './section.mjs'

const get=selector=>document.querySelector(selector)
const canvas=get('canvas')
const words={
  zh:{
    title:'平衡实验',study:'快乐发酵池 · 物理示例',diagram:'悬灯、楼层与活动物体的实时剖面',
    tilt:'倾角',offset:'水平位置',height:'相对高度',left:'左移',right:'右移',down:'滑行',jump:'跳跃',reset:'复位',
    guide:'长按左右键移动绿点，观察悬灯和木桶。跳上台阶后，按住滑行再跳可回到下层。',notice:'素材说明'
  },
  en:{
    title:'Balance study',study:'The Vat of Fermented Joy · Physics',diagram:'Live section through the pendulums, decks and moving cargo',
    tilt:'Tilt',offset:'Position',height:'Height',left:'Left',right:'Right',down:'Slide',jump:'Jump',reset:'Reset',
    guide:'Hold left or right to move the green marker. Watch the lanterns swing and the barrels roll. Jump onto a step, then hold Slide and jump to drop through.',notice:'Credits'
  }
}
const language=get('#language')
function translate(lang){
  const next=lang==='zh'?'en':'zh'
  document.documentElement.lang=lang==='zh'?'zh-Hans':'en'
  document.title=words[lang].title+' · Joy'
  for(const node of document.querySelectorAll('[data-label]'))node.textContent=words[lang][node.dataset.label]
  canvas.setAttribute('aria-label',words[lang].diagram)
  language.lang=next
  language.title=next==='zh'?'中文':'English'
  language.setAttribute('aria-label',language.title)
  language.textContent=next==='zh'?'中':'EN'
}
translate(new URLSearchParams(location.search).get('lang')==='en'?'en':'zh')
language.onclick=()=>translate(language.lang)
// Pointer clicks should leave Space available to jump. Keep native keyboard
// focus when a button was reached via Tab and activated by Space or Enter.
for(const button of [language,get('#reset')]){
  button.addEventListener('click',event=>{
    if(event.detail>0||event.pointerType)canvas.focus({preventScroll:true})
  })
}

const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const sim=createDynamics({x:-11.1,reduced:reduced.matches})
const active=new Map(),taps=new Set()
const keys={KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',KeyS:'down',ArrowDown:'down',Space:'jump'}
const controls=document.querySelectorAll('[data-hold]')
const tilt=get('#tilt'),position=get('#position'),height=get('#height')
let frame=0,last=0,until=0,pausedFor=null
function paint(){
  drawSection(canvas,sim)
  const fixed=v=>Math.abs(v)<.005?'0.00':v.toFixed(2).replace('-','−')
  tilt.value=fixed(sim.angle*180/Math.PI)+'°'
  position.value=fixed(sim.player.x)+' m'
  height.value=fixed(sim.player.y)+' m'
}
function animate(now){
  frame=0
  const held=new Set([...active.values(),...taps])
  const dt=last?Math.min(.08,(now-last)/1000):1/60
  sim.step(dt,{move:Number(held.has('right'))-Number(held.has('left')),jump:held.has('jump'),
    down:held.has('down'),reduced:reduced.matches})
  taps.clear()
  paint()
  last=now
  if(held.size)until=now+3800
  if(now<until||!sim.player.grounded)frame=requestAnimationFrame(animate)
  else last=0
}
function style(){
  const held=new Set(active.values())
  for(const button of controls)button.classList.toggle('held',held.has(button.dataset.hold))
}
function press(id,value){
  active.set(id,value)
  taps.add(value)
  style()
  if(!frame)frame=requestAnimationFrame(animate)
}
function release(id){
  if(active.delete(id))style()
}
function stop(){
  active.clear()
  taps.clear()
  style()
  cancelAnimationFrame(frame)
  frame=last=until=0
}
function pause(){
  if(frame&&sim.started)pausedFor=Math.max(0,until-performance.now())
  stop()
}
function resume(){
  if(pausedFor===null||document.hidden||!document.hasFocus())return
  until=performance.now()+pausedFor
  pausedFor=null
  if(!frame)frame=requestAnimationFrame(animate)
}
function reset(){
  pausedFor=null
  stop()
  sim.reset()
  paint()
}
get('#reset').onclick=reset
for(const button of controls){
  button.addEventListener('pointerdown',event=>{
    if(event.button!==0)return
    event.preventDefault()
    button.setPointerCapture(event.pointerId)
    press(event.pointerId,button.dataset.hold)
  })
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    button.addEventListener(type,event=>release(event.pointerId))
  }
  button.addEventListener('contextmenu',event=>event.preventDefault())
  button.addEventListener('click',event=>{
    if(event.detail===0){
      press('activate',button.dataset.hold)
      release('activate')
    }
  })
}
window.addEventListener('keydown',event=>{
  if(event.altKey||event.ctrlKey||event.metaKey||event.isComposing)return
  const key=event.code
  if(key==='Space'&&event.target.closest?.('button,a'))return
  if(!keys[key]&&key!=='KeyR')return
  event.preventDefault()
  if(event.repeat)return
  if(key==='KeyR')reset()
  else press(key,keys[key])
})
window.addEventListener('keyup',event=>release(event.code))
window.addEventListener('blur',pause)
window.addEventListener('focus',resume)
document.addEventListener('visibilitychange',()=>document.hidden?pause():resume())
window.addEventListener('pagehide',pause)
window.addEventListener('pageshow',resume)
new ResizeObserver(paint).observe(canvas)
paint()
