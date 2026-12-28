import test from 'node:test'
import assert from 'node:assert/strict'
import {controls,drawDelay} from '../web/controls.mjs'
import {createDynamics} from '../web/dynamics.mjs'

const idle={move:0,lift:0,depth:0,boost:false,down:false,jump:false}
const A=0,B=1,X=2,Y=3,Start=9,Down=13
const noop=()=>{}

// Drive the real input sampler with a minimal event surface. No DOM library,
// graphics context or timer is needed, and each test restores Node's globals.
function rig(t,resume=false){
  const events={},nodes=new Map()
  const listen=(name,fn)=>events[name]=fn
  const status={connected:true,denied:'',polls:0,actions:[],clicked:[],ms:0,zoom:0}
  const pad={index:1,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false}))}
  const navigator={getGamepads(){
    status.polls++
    if(status.denied)throw new DOMException('Not available',status.denied)
    return [null,status.connected?pad:null]
  }}
  function el(id){
    if(!nodes.has(id))nodes.set(id,{
      id,type:'button',offsetParent:true,offsetWidth:100,style:{},
      classList:{add:noop,remove:noop},addEventListener:noop,scrollIntoView:noop,
      setPointerCapture:noop,getBoundingClientRect:()=>({left:0,top:0,width:100,height:100}),
      focus(){doc.activeElement=this},
      click(){status.clicked.push(id);if(id==='close')pause()}
    })
    return nodes.get(id)
  }
  const doc={hidden:false,activeElement:null,addEventListener:listen,getElementById:el}
  const globals={window:{addEventListener:listen},addEventListener:listen,navigator,document:doc,
    performance:{now:()=>status.ms},innerWidth:390,innerHeight:844}
  for(const [key,value] of Object.entries(globals)){
    const saved=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>{if(saved)Object.defineProperty(globalThis,key,saved);else delete globalThis[key]})
  }
  const canvas=el('world'),menu={open:false,querySelectorAll:()=>[el('reset'),el('still'),el('close')]}
  function pause(){
    if(menu.open){menu.open=false;canvas.focus();return}
    input.clear();menu.open=true;el('close').focus()
  }
  const crossing={mode:'hall',locked:false}
  const view={aim:false,dial(delta){status.zoom+=delta}},record=name=>()=>status.actions.push(name)
  const input=controls({canvas,menu,room:{crossing,view},resume,pause,
    sound:{armed:true,prime(){status.ms+=status.unlockCost||0},suspend:noop},
    bow:{cancel(){view.aim=false},release(){view.aim=false;status.actions.push('shot')},choose:noop,targetAt:noop,point:record('point')},
    shoot(){view.aim=true;status.actions.push('draw');return true},
    turn:record('turn'),call:record('call'),use:record('use'),raise:record('raise'),interact:record('tap')})
  function key(code,down=true,repeat=false){
    events[down?'keydown':'keyup']({code,repeat,target:canvas,preventDefault:noop})
  }
  function read(...buttons){
    pad.buttons.forEach((button,i)=>button.pressed=buttons.includes(i))
    return input.read(1/60)
  }
  function touch(type,pointerId,clientX,clientY,id='world',pointerType='touch'){
    const currentTarget=el(id)
    const send=type==='move'?events.pointermove:currentTarget['onpointer'+type]
    send({type:'pointer'+type,currentTarget,pointerId,clientX,clientY,button:0,pointerType,timeStamp:status.stamp,preventDefault:noop})
  }
  return {input,crossing,view,events,doc,menu,el,key,read,status,pad,touch,pointer:touch}
}

test('a staggered pinch over the floating stick cannot spring the latch or tap the world',t=>{
  const {input,touch,read,el,status}=rig(t)
  const sim=createDynamics({x:-11.1})
  touch('down',1,132,451)
  status.ms=19
  touch('move',1,120,451)
  assert(el('thumb').style.transform,'the thumb should track the drag immediately')
  sim.step(1/30,read())
  assert(!sim.started)
  status.ms=53
  touch('down',2,234,449)
  touch('move',1,83,449)
  touch('move',2,237,449)
  assert(Math.abs(status.zoom-Math.log(Math.hypot(114,2)/154))<1e-6,'pinch from the latest positions')
  status.ms=172
  touch('up',1,83,449)
  assert(!input.usingStick)
  sim.step(1/30,read())
  touch('up',2,237,449)
  sim.step(1/30,read())
  assert(!sim.started)
  assert.deepEqual(status.actions,[])
})

test('audio unlock shares the pinch window with the first floating drag',t=>{
  const {status,touch,read}=rig(t)
  status.unlockCost=57
  touch('down',1,120,455)
  status.ms=75
  touch('move',1,76,455)
  assert.equal(read().move,0,'a second finger may still claim a pinch')
  status.ms=82
  assert.equal(read().move,-1,'do not add 80ms after the audio device opens')
  touch('up',1,76,455)
  status.unlockCost=285
  touch('down',2,120,455)
  touch('move',2,163,455)
  assert.equal(read().move,1)
  touch('up',2,163,455)
  assert.deepEqual(read(),idle)
})

test('fixed stick and action chords are immediate, an established drag allows a separate tap',t=>{
  const {input,read,status,touch}=rig(t)
  touch('down',1,85,50,'pad')
  assert.equal(read().move,1)
  touch('up',1,85,50,'pad')
  touch('down',2,132,451)
  touch('move',2,95,451)
  touch('down',3,345,685,'jump')
  assert.deepEqual(read(),{...idle,move:-1,jump:true,boost:true})
  touch('up',3,345,685,'jump')
  touch('up',2,95,451)
  touch('down',4,132,451)
  touch('move',4,175,451)
  status.ms=96
  assert.equal(read().move,1)
  assert(input.usingStick)
  touch('down',5,236,449)
  touch('up',5,236,449)
  assert.equal(read().move,1)
  assert.deepEqual(status.actions,['tap'])
  touch('up',4,175,451)
  assert.deepEqual(read(),idle)
  assert.equal(status.zoom,0)
  touch('down',6,285,720,'arrow')
  touch('down',7,132,451)
  touch('move',7,95,451)
  assert.equal(read().move,-1,'the bow can also be held before moving')
  touch('up',6,285,720,'arrow')
  touch('up',7,95,451)
  assert.deepEqual(status.actions,['tap','draw','shot'])
})

test('a tentative drag can be cancelled without leaving a delayed input or a stray tap',t=>{
  const {read,touch,status,events}=rig(t)
  touch('down',1,132,451)
  touch('move',1,132,409)
  touch('up',1,132,451)
  touch('down',2,132,451)
  touch('move',2,132,412)
  touch('cancel',2,132,412)
  touch('down',3,132,451)
  touch('move',3,165,451)
  events.blur();events.focus()
  status.ms=200
  assert.deepEqual(read(),idle)
  assert.deepEqual(status.actions,[])
  touch('down',4,132,451)
  touch('up',4,132,451)
  assert.deepEqual(status.actions,['tap'],'an ordinary tap still reaches the scene')
})

test('a jump carries live input through the film, with no secondary entry key',t=>{
  const {crossing,key,read,status,touch,input}=rig(t)
  key('KeyG');key('KeyG',false)
  assert.deepEqual(read(),idle)
  read(10);read()
  key('KeyD');key('ArrowUp')
  assert.deepEqual(read(),{...idle,move:1,lift:1,boost:true,jump:true})
  crossing.mode='air'
  key('KeyQ')
  assert.deepEqual(read(),{...idle,move:1,lift:1})
  crossing.mode='wine'
  assert.deepEqual(read(),{...idle,move:1,lift:1,depth:-1})
  for(const k of ['KeyD','ArrowUp','KeyQ'])key(k,false)
  assert.deepEqual(read(),idle)
  for(const code of ['KeyF','KeyR','KeyG','Enter']){
    key(code);assert.deepEqual(read(),idle)
  }
  read(B,X,Y);read()
  key('Space');key('Space',false)
  assert.deepEqual(read(),{...idle,jump:true,boost:true})
  assert.deepEqual(read(),idle)
  key('KeyD');key('KeyE')
  crossing.mode='air'
  assert.deepEqual(read(),{...idle,move:1})
  crossing.mode='hall'
  for(const k of ['KeyD','KeyE','KeyF','KeyR','KeyG','Enter'])key(k,false)
  assert.deepEqual(read(),idle)
  crossing.mode='wine'
  touch('down',19,50,50,'gear')
  assert.deepEqual(read(),{...idle,depth:1})
  touch('cancel',19,50,50,'gear')
  assert.deepEqual(read(),idle)
  crossing.locked=true
  for(const k of ['KeyD','KeyQ','KeyE','Space','KeyW'])key(k)
  assert.deepEqual(read(A,B,X,Y),idle)
  input.clear()
  crossing.mode='air';crossing.locked=false
  assert.deepEqual(read(),idle)
  assert.deepEqual(status.actions,[])
})

test('moving and confirming together activates the new focus, never the previous one',t=>{
  const {read,menu,el,doc,status}=rig(t)
  read(Start);read()
  assert(menu.open)
  el('reset').focus()
  read(Down,A)
  assert.equal(doc.activeElement.id,'still')
  read(A);read()
  assert.deepEqual(status.clicked,['still'])
  assert.deepEqual(read(B),idle)
  assert(!menu.open)
  read(Start);read()
  assert.deepEqual(read(A),idle)
  assert(!menu.open)
  assert.deepEqual(read(A),idle)
  read()
  assert(read(A).jump)
  assert(!read(A).jump)
  assert.deepEqual(status.actions,[])
})

test('a denied gamepad API leaves keyboard and touch available and retries on reconnect',t=>{
  const {input,key,read,el,view,events,status}=rig(t)
  status.denied='SecurityError'
  assert.deepEqual(read(),idle)
  assert(!input.pad)
  key('KeyA');assert.equal(read().move,-1);key('KeyA',false)
  const stick=el('pad')
  stick.onpointerdown({currentTarget:stick,button:0,pointerId:1,pointerType:'touch',
    clientX:85,clientY:50,preventDefault:noop})
  assert.equal(read().move,1)
  stick.onpointerup({pointerId:1,type:'pointerup'})
  assert.deepEqual(read(),idle)
  assert.equal(status.polls,1)
  status.denied=''
  events.gamepadconnected()
  read(Y);read();read(X)
  assert(input.pad&&view.aim)
  status.denied='NotAllowedError'
  assert.deepEqual(read(),idle)
  assert(!input.pad&&!view.aim)
  status.denied=''
  events.focus();read(Y);read();read(Y)
  assert.deepEqual(status.actions,['draw','use'])
})

test('return, focus loss and unplugging cannot repeat a launch or release an arrow',t=>{
  const {read,key,events,view,status,pad,doc}=rig(t,true)
  read(Y);read(Y)
  assert.deepEqual(status.actions,[])
  read();read(Y);read(Y)
  assert.deepEqual(status.actions,['use'])
  events.pagehide();events.pageshow();read(Y);read(Y)
  assert.deepEqual(status.actions,['use'])
  read();key('KeyD')
  doc.hidden=true;events.visibilitychange()
  doc.hidden=false;events.visibilitychange()
  assert.deepEqual(read(Y),idle)
  assert.deepEqual(status.actions,['use'])
  read();read(X)
  assert(view.aim)
  status.connected=false
  read()
  assert(!view.aim)
  status.connected=true
  read(X);read(X);read()
  assert.deepEqual(status.actions,['use','draw','draw','shot'])
  pad.axes[0]=1
  assert.equal(read().move,1)
  events.blur();key('KeyA')
  assert.deepEqual(read(Y),idle)
  pad.axes[0]=0
  events.focus()
  assert.deepEqual(read(Y),idle)
  assert.deepEqual(status.actions,['use','draw','draw','shot'])
})

test('holding Start or jump through the last heart cannot retrigger on return',t=>{
  const {crossing,menu,input,read}=rig(t)
  Object.assign(crossing,{mode:'wine',locked:true})
  function tick(...buttons){
    const r=read(...buttons)
    if(!menu.open&&crossing.locked)input.clear({keepPad:true})
    return r
  }
  tick(9)
  assert(menu.open)
  tick()
  for(let i=0;i<8;i++){tick(9);assert(!menu.open)}
  tick()
  for(let i=0;i<6;i++)assert(!tick(0).boost)
  Object.assign(crossing,{mode:'air',locked:false})
  assert(!tick(0).jump)
  crossing.mode='hall'
  assert(!tick(0).jump)
  tick()
  assert(tick(0).jump)
})
test('E is the only keyboard interaction button in the hall and cannot turn the track',t=>{
  const {key,read,crossing,status,view}=rig(t)
  for(const k of ['Enter','KeyG','KeyE','KeyQ']){
    key(k);key(k,true,true);read();key(k,false)
  }
  assert.deepEqual(status.actions,['use','turn'])
  key('KeyF')
  assert(view.aim)
  key('KeyE');key('KeyE',false)
  key('KeyF',false)
  assert.deepEqual(status.actions,['use','turn','draw','shot'])
  crossing.mode='wine'
  key('KeyE');assert.equal(read().depth,1);key('KeyE',false)
  key('KeyQ');assert.equal(read().depth,-1);key('KeyQ',false)
  assert.equal(status.actions.length,4)
})

test('quick click, hold while stationary, moving aim and cancellation are mutually exclusive',t=>{
  const {pointer,key,read,status,view}=rig(t)
  const mouse=(type,x=200)=>pointer(type,3,x,199,'world','mouse')
  mouse('down');status.ms=drawDelay-1;read()
  assert.deepEqual(status.actions,[])
  mouse('up')
  assert.deepEqual(status.actions,['tap'])
  mouse('down');status.ms+=drawDelay;read()
  assert(view.aim)
  mouse('move',254);mouse('up',254)
  assert.deepEqual(status.actions,['tap','draw','point','shot'])
  mouse('down');status.ms+=drawDelay+1;mouse('up')
  assert.deepEqual(status.actions.slice(-2),['draw','shot'])
  status.actions=[]
  mouse('down');key('Escape');mouse('up')
  assert.deepEqual(status.actions,[])
  mouse('down');status.ms+=drawDelay;read();key('Escape');mouse('up')
  assert.deepEqual(status.actions,['draw'])
  mouse('down');status.ms+=drawDelay;read();mouse('cancel')
  assert.deepEqual(status.actions,['draw','draw'])
  assert.equal(view.aim,false)
})

test('cold audio cannot turn an object click into a shot or lose a real hold',t=>{
  const {pointer,status,read,view}=rig(t)
  const mouse=(type,stamp)=>{
    status.stamp=stamp
    pointer(type,1,201,236,'world','mouse')
  }
  status.unlockCost=240
  mouse('down',0)
  read() // The browser has not delivered the queued move and release yet.
  mouse('move',32)
  mouse('up',50)
  assert.deepEqual(status.actions,['tap'])
  mouse('down',240)
  mouse('up',240+drawDelay)
  assert.deepEqual(status.actions,['tap','draw','shot'])
  mouse('down',480)
  status.ms+=drawDelay
  read()
  assert(view.aim)
  mouse('up',status.ms)
  assert.deepEqual(status.actions,['tap','draw','shot','draw','shot'])
})

test('a press cannot fire after a blur, a menu transition, a resize or a swim',t=>{
  const {pointer,read,status,events,menu,crossing}=rig(t)
  const mouse=type=>pointer(type,5,50,340,'world','mouse')
  mouse('down');events.blur();events.focus();mouse('up')
  mouse('down');events.resize();mouse('up')
  mouse('down');menu.open=true;mouse('up');menu.open=false
  mouse('down');crossing.mode='wine';status.ms+=300;read();mouse('up')
  assert.deepEqual(status.actions,[])
})


test('an invisible opening stick ignores finger jitter and still lets a real drag start the room',t=>{
  const {touch,el,read,status}=rig(t)
  const sim=createDynamics({x:11.1})
  el('pad').offsetWidth=0
  touch('down',1,120,455)
  status.ms=24
  touch('move',1,122,455)
  status.ms=104
  sim.step(1/30,read())
  assert.equal(sim.started,false)
  touch('move',1,76,455)
  const pull=read()
  assert.equal(pull.move,-1)
  sim.step(1/30,pull)
  assert.equal(sim.started,true)
  touch('up',1,76,455)
  assert.equal(read().move,0)
})
