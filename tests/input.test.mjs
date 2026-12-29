import test from 'node:test'
import assert from 'node:assert/strict'
import {controls,drawDelay} from '../web/controls.mjs'
import {createDynamics} from '../web/dynamics.mjs'
import {createSwim} from '../web/submerged.mjs'

const idle={move:0,lift:0,boost:false,down:false,jump:false}
const A=0,B=1,X=2,Y=3,Start=9,Down=13
const noop=()=>{}

// Drive the real input sampler with a minimal event surface. No DOM library,
// graphics context or timer is needed, and each test restores Node's globals.
function rig(t,resume=false,sim){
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
  const globals={window:{addEventListener:listen},addEventListener:listen,navigator,document:doc,matchMedia:()=>({matches:true}),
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
  const input=controls({canvas,menu,room:{crossing,view,sim},resume,pause,
    sound:{armed:true,prime(){status.ms+=status.unlockCost||0},suspend:noop},
    toss:{cancel(){view.aim=false},release(){view.aim=false;status.actions.push('shot')},adjust:(...a)=>{status.aim=a},targetAt:noop,point(...args){status.drag=args;status.actions.push("point")}},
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

test('a foreground change between touch release and click opens a game only once',async t=>{
  const {doc,events,el,menu,status}=rig(t)
  const {createChrome}=await import('../web/chrome.mjs')
  const visit=Object.assign(el('visit'),{
    dataset:{key:'game'},isConnected:true,contains:n=>n===visit,
    closest:selector=>selector.includes('#visit')?visit:null
  })
  doc.body={classList:{contains:()=>false}}
  doc.querySelector=()=>el('header')
  doc.elementFromPoint=()=>visit
  menu.contains=()=>false
  createChrome({room:{},menu,canvas:el('world')})
  const tap={target:visit,pointerType:'touch',pointerId:5,isPrimary:true,button:0,clientX:195,clientY:224.5}
  for(const gap of [20,1800]){
    events.pointerdown(tap)
    events.pointerup({...tap,type:'pointerup'})
    doc.hidden=true
    events.visibilitychange()
    status.ms+=gap
    let blocked=false
    events.click({...tap,clientY:225,detail:1,preventDefault:noop,stopImmediatePropagation(){blocked=true}})
    assert(blocked)
    doc.hidden=false
    events.visibilitychange()
  }
  assert.deepEqual(status.clicked,['visit','visit'])
})

test('at the right wall, thumb jitter on the first few pixels cannot change the final pull',t=>{
  const {touch,read,status,view}=rig(t)
  view.atDartboard=true
  const pulls=[]
  for(const [i,first] of [[1,[240,734]],[2,[222,716]],[3,[227,729]]]){
    touch('down',i,240,716,'toss')
    status.ms+=drawDelay+50
    touch('move',i,...first,'toss')
    read()
    touch('move',i,125,770,'toss')
    read()
    pulls.push(status.drag.slice())
    touch('up',i,125,770,'toss')
    status.ms+=240
  }
  assert.deepEqual(pulls[0],pulls[1])
  assert.deepEqual(pulls[1],pulls[2])
  assert(Math.abs(pulls[0][2]-.766)<.005)
})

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

test('a delayed small pull still has time for the second finger on a cold phone',t=>{
  const {status,touch,read,input}=rig(t)
  touch('down',1,132,451)
  // On the first frame Chrome delivered the 12 px drift after 317 ms.
  // A resting thumb must not use up the whole pinch window.
  status.ms=300
  assert.deepEqual(read(),idle)
  status.ms=317
  touch('move',1,120,451)
  status.ms=343
  assert.deepEqual(read(),idle)
  status.ms=359
  touch('down',2,234,449)
  touch('move',2,295,449)
  touch('move',1,83,449)
  assert(!input.usingStick&&status.zoom<-.5)
  touch('up',1,83,449);touch('up',2,295,449)
  assert.deepEqual(read(),idle)
  assert.deepEqual(status.actions,[])

  touch('down',3,132,451)
  status.ms=560
  touch('move',3,120,451)
  assert.deepEqual(read(),idle)
  touch('move',3,88,451)
  assert.equal(read().move,-1,'an intentional push needs no second delay')
  touch('up',3,88,451)
  touch('down',4,132,451)
  status.ms=760
  touch('move',4,120,451)
  status.ms=850
  assert(read().move<0,'a sustained light drag can still move')
  touch('up',4,120,451)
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
  assert.deepEqual(read(),{...idle,move:-1,jump:true})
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
  touch('down',6,285,720,'toss')
  touch('down',7,132,451)
  touch('move',7,95,451)
  assert.equal(read().move,-1,'the coin can also be held before moving')
  touch('up',6,285,720,'toss')
  touch('up',7,95,451)
  assert.deepEqual(status.actions,['tap','tap'])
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

test('land uses a horizontal stick and one jump action, even when walking diagonally',t=>{
  const {read,key,touch,el,pad}=rig(t)
  for(const code of ['KeyW','ArrowUp']){
    key(code);assert.deepEqual(read(),idle)
    key('KeyD');assert.deepEqual(read(),{...idle,move:1})
    key('Space');assert.deepEqual(read(),{...idle,move:1,jump:true})
    key('Space',false);key('KeyD',false);key(code,false)
  }
  pad.axes[1]=-1;assert.deepEqual(read(),idle);pad.axes[1]=0
  touch('down',1,50,50,'pad')
  for(const [x,y,move] of [[52,-50,0],[85,-92,1],[85,125,1],[6,-44,-1],[6,140,-1]]){
    touch('move',1,x,y,'pad');assert.deepEqual(read(),{...idle,move})
    assert.match(el('thumb').style.transform,/,0px\)$/)
  }
  touch('down',2,310,740,'jump');assert.deepEqual(read(),{...idle,move:-1,jump:true})
  touch('up',2,310,740,'jump')
  touch('down',3,290,680,'slide');assert.deepEqual(read(),{...idle,move:-1,down:true})
  touch('up',3,290,680,'slide');touch('up',1,6,140,'pad')
  touch('down',4,310,740,'jump','mouse');touch('up',4,310,740,'jump','mouse')
  assert.deepEqual(read(),idle)
})

test('the crossing consumes a held jump and remapped actions but keeps horizontal travel',t=>{
  const {crossing,key,read,status,touch,input}=rig(t)
  key('KeyG');key('KeyG',false)
  assert.deepEqual(read(),idle)
  read(10);read()
  key('KeyD');key('ArrowUp');key('Space')
  assert.deepEqual(read(),{...idle,move:1,jump:true})
  crossing.mode='air'
  key('KeyQ')
  assert.deepEqual(read(),{...idle,move:1})
  crossing.mode='wine'
  assert.deepEqual(read(),{...idle,move:1})
  for(const k of ['KeyD','ArrowUp','KeyQ','Space'])key(k,false)
  assert.deepEqual(read(),idle)
  for(const code of ['KeyF','KeyR','KeyG','Enter']){
    key(code);assert.deepEqual(read(),idle)
  }
  read(B,X,Y);read()
  key('Space');key('Space',false)
  assert.deepEqual(read(),{...idle,lift:1})
  assert.deepEqual(read(),idle)
  key('KeyD');key('KeyE')
  crossing.mode='air'
  assert.deepEqual(read(),{...idle,move:1})
  crossing.mode='hall'
  for(const k of ['KeyD','KeyE','KeyF','KeyR','KeyG','Enter'])key(k,false)
  assert.deepEqual(read(),idle)
  crossing.mode='wine'
  touch('down',19,50,50,'gear')
  assert.deepEqual(read(),idle)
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

test('a subframe Shift tap survives one push, never a reversal, text input or focus loss',t=>{
  const {key,events,el,read}=rig(t)
  key('KeyD')
  for(const code of ['ShiftLeft','ShiftRight']){
    key(code);key(code,false)
    const steps=Array.from({length:17},()=>read().boost)
    assert(steps.slice(0,12).every(Boolean)&&!steps[15])
  }
  const modifier={key:'Shift',keyCode:229,isComposing:true,preventDefault(){}}
  events.keydown({...modifier,target:el('text')})
  assert(!read().boost)
  events.keydown({...modifier,target:el('world')})
  events.keyup({...modifier,target:el('world')})
  assert(read().boost)
  key('KeyD',false);key('KeyA')
  assert.deepEqual(read(),{...idle,move:-1})
  key('ShiftRight');key('ShiftRight',false);assert(read().boost)
  events.blur();events.focus();key('KeyA')
  assert(!read().boost)
  key('ShiftLeft')
  for(let i=0;i<40;i++)assert(read().boost)
  key('ShiftLeft',false);assert(!read().boost)
})

test('a modifier release, same-frame reversal or a ratchet chord cannot leave a boost behind',t=>{
  const {key,read,events,el,status}=rig(t)
  key('KeyD')
  const target=el('world')
  const event={key:'Shift',keyCode:229,target,preventDefault(){}}
  events.keydown(event)
  events.keyup({...event,code:'ShiftRight',location:2,shiftKey:false})
  for(let i=0;i<15;i++)read()
  assert(!read().boost)
  key('ShiftLeft')
  events.keydown({code:'KeyQ',target,shiftKey:true,preventDefault(){}})
  key('ShiftLeft',false)
  assert(!read().boost&&status.actions.includes('turn'))
  key('ShiftRight');key('ShiftRight',false);key('KeyD',false);key('KeyA')
  assert.deepEqual(read(),{...idle,move:-1})
  key('KeyF');status.ms=290;read()
  key('ShiftRight');key('ShiftRight',false);key('KeyF',false)
  assert(!read().boost)
})

test('land sprint is held independently of jump, slide and aiming, and clears at the surface',t=>{
  const {key,read,touch,el,pad,crossing,status}=rig(t)
  const mouse=type=>el('world')['onpointer'+type]({type:'pointer'+type,currentTarget:el('world'),
    pointerType:'mouse',pointerId:8,button:2,clientX:101,clientY:209,preventDefault:noop})
  for(const code of ['ShiftLeft','ShiftRight']){
    key(code)
    assert.deepEqual(read(),idle)
    key('KeyD')
    assert.deepEqual(read(),{...idle,move:1,boost:true})
    key('Space')
    assert.deepEqual(read(),{...idle,move:1,jump:true,boost:true})
    key('Space',false);key(code,false)
    assert.deepEqual(read(),{...idle,move:1})
    mouse('down');assert(read().boost)
    mouse('up');assert(read().boost)
    for(let i=0;i<14;i++)read()
    assert(!read().boost)
    key('KeyD',false)
  }
  touch('down',1,8,0,'pad')
  touch('down',2,340,564,'boost')
  assert.deepEqual(read(),{...idle,move:-1,boost:true})
  touch('up',2,340,564,'boost')
  assert.deepEqual(read(),{...idle,move:-1,boost:true})
  for(let i=0;i<14;i++)read()
  assert.deepEqual(read(),{...idle,move:-1})
  touch('up',1,8,0,'pad')
  pad.axes[0]=1
  assert.deepEqual(read(10),{...idle,move:1,boost:true})
  pad.axes[0]=0
  key('KeyD');key('ShiftLeft');key('KeyF')
  status.ms=260;assert(!read().boost)
  assert(status.actions.includes('draw'))
  crossing.mode='wine'
  assert.deepEqual(read(),{...idle,move:1})
})

test('a gamepad aiming down cannot slide or run until the aiming stick re-centres',t=>{
  const {read,status,pad}=rig(t)
  pad.axes=[.56,.73,0,0]
  for(const cancel of [false,true]){
    for(let i=0;i<18;i++){status.ms+=17;read(2)}
    if(cancel)read(2,1)
    assert.deepEqual(read(),idle)
    assert.deepEqual(read(),idle)
    pad.axes[0]=pad.axes[1]=0
    assert.deepEqual(read(),idle)
    pad.axes[0]=.56;pad.axes[1]=.73
    assert(read().down)
  }
})

test('dedicated mouse and touch taps sprint one stride from rest in the facing direction',t=>{
  const sim=createDynamics({x:0})
  const {input,touch,read,status}=rig(t,false,sim)
  const tick=()=>sim.step(1/60,read()).player
  for(const device of ['mouse','touch','pen'])for(const face of [-1,1]){
    input.clear()
    sim.reset({x:0,y:0,face})
    touch('down',7,310,620,'boost',device)
    touch('up',7,310,620,'boost',device)
    const p=tick()
    assert(p.sprinting&&p.vx*face>0)
    for(let i=1;i<13;i++)tick()
    assert(p.sprinting&&p.vx*face>5)
    for(let i=0;i<18;i++)tick()
    assert(p.x*face>1&&p.x*face<1.42)
    assert.equal(p.vx,0)
    assert.deepEqual(read(),idle)
  }
  assert.deepEqual(status.actions,[])
})

test('holding the dedicated button sustains a run, steering takes priority and a tap can be interrupted',t=>{
  const sim=createDynamics({x:0,face:-1})
  const {input,touch,key,read}=rig(t,false,sim)
  const button=(type,device)=>touch(type,9,300,610,'boost',device)
  const tick=()=>sim.step(1/60,read()).player
  for(const device of ['mouse','touch']){
    input.clear()
    sim.reset({x:0,y:0,face:-1})
    button('down',device)
    for(let i=0;i<28;i++)tick()
    const p=sim.player
    assert(p.x< -1.8&&p.vx< -5.9&&p.sprinting)
    button('up',device)
    const vx=p.vx
    tick()
    assert(!p.sprinting&&p.vx>vx&&p.vx<0)
    for(let i=0;i<16;i++)tick()
    assert.equal(p.vx,0)
    key('KeyD')
    button('down',device);button('up',device)
    for(let i=0;i<13;i++)tick()
    assert(p.sprinting&&p.vx>5)
    key('KeyD',false)
    assert.deepEqual(read(),idle)
    button('down',device);button('up',device)
    assert(read().boost)
    key('KeyA')
    assert.deepEqual(read(),{...idle,move:-1})
    key('KeyA',false)
    assert.deepEqual(read(),idle)
  }
})

test('Shift and right-click neither initiate nor renew an unsteered stride',t=>{
  const sim=createDynamics({x:0})
  const {input,touch,key,read,el}=rig(t,false,sim)
  const right=type=>el('world')['onpointer'+type]({type:'pointer'+type,currentTarget:el('world'),
    pointerType:'mouse',pointerId:8,button:2,clientX:100,clientY:200,preventDefault:noop})
  for(const press of [()=>{key('ShiftLeft');key('ShiftLeft',false)},()=>{right('down');right('up')}]){
    input.clear()
    press()
    assert.deepEqual(read(),idle)
    touch('down',7,310,620,'boost');touch('up',7,310,620,'boost')
    for(let i=0;i<12;i++)assert(read().boost)
    press()
    for(let i=0;i<3;i++)read()
    assert.deepEqual(read(),idle)
  }
})

test('a button-only sprint brakes on platforms, but a deliberate direction can still leave the deck',t=>{
  const sim=createDynamics()
  const {input,touch,key}=rig(t,false,sim)
  for(const [x,y,face] of [[-8.9,2.45,1],[6.34,8.419,-1],[-6,4.9,1],[12.3,0,1],[-11.22,8.419,-1]]){
    for(const hz of [12,60]){
      input.clear();sim.reset({x,y,face})
      const p=sim.player,deck=p.platform
      const tick=()=>sim.step(1/hz,input.read(1/hz))
      touch('down',8,300,600,'boost','mouse')
      for(let i=0;i<hz;i++)tick()
      assert(p.grounded&&p.platform===deck&&p.sprintBlocked&&!p.sprinting&&p.vx===0)
      touch('up',8,300,600,'boost','mouse')
      tick()
      assert(!p.sprintBlocked)
      if(Math.abs(x)<10){
        key(face>0?'KeyD':'KeyA')
        for(let i=0;i<hz/4;i++)tick()
        assert(!p.grounded)
      }
    }
  }
})

test('a standalone button never resumes through jump, slide, aim, menu, cancellation or the waterline',t=>{
  const sim=createDynamics({x:0,face:1})
  const {input,touch,events,read,key,crossing,view,menu}=rig(t,false,sim)
  const press=()=>touch('down',4,300,600,'boost','mouse')
  for(const stop of [
    ()=>{key('Space');assert.deepEqual(read(),{...idle,jump:true});key('Space',false)},
    ()=>{key('KeyS');assert.deepEqual(read(),{...idle,down:true});key('KeyS',false)},
    ()=>{view.aim=true;assert.deepEqual(read(),idle);view.aim=false},
    ()=>{key('Escape');assert(menu.open);assert.deepEqual(read(),idle);input.clear();menu.open=false},
    ()=>{touch('cancel',4,300,600,'boost','mouse')},
    ()=>{events.blur();events.focus()},
    ()=>{input.clear()},
    ()=>{crossing.mode='wine';assert.deepEqual(read(),idle);crossing.mode='hall'}
  ]){
    press();assert(read().boost)
    stop()
    assert.deepEqual(read(),idle)
    touch('up',4,300,600,'boost','mouse')
    assert.deepEqual(read(),idle)
  }
})

test('Space rises, boost has its own binding, and no action fires twice across the surface',t=>{
  const {crossing,key,read,touch,el,events,status}=rig(t)
  const mouse=type=>el('world')['onpointer'+type]({type:'pointer'+type,currentTarget:el('world'),
    pointerType:'mouse',pointerId:4,button:2,clientX:100,clientY:200,preventDefault:noop})
  key('ShiftLeft');mouse('down');mouse('up')
  touch('down',1,320,720,'jump')
  assert.deepEqual(read(),{...idle,jump:true})
  crossing.mode='wine';assert.deepEqual(read(),idle)
  touch('up',1,320,720,'jump');key('ShiftLeft',false)
  key('Space');assert.deepEqual(read(),{...idle,lift:1})
  key('ShiftRight');assert.deepEqual(read(),{...idle,lift:1,boost:true})
  key('ShiftRight',false);key('Space',false)
  key('ShiftLeft');key('ShiftLeft',false);assert.deepEqual(read(),{...idle,boost:true})
  mouse('down');mouse('up');assert.deepEqual(read(),{...idle,boost:true})
  assert.deepEqual(read(),idle)
  touch('down',2,320,720,'boost');touch('up',2,320,720,'boost')
  assert.deepEqual(read(),{...idle,boost:true})
  touch('down',3,322,704,'boost','mouse');touch('up',3,322,704,'boost','mouse')
  assert.deepEqual(read(),{...idle,boost:true})
  assert.deepEqual(read(),idle)
  touch('down',5,50,16,'pad');assert.deepEqual(read(),{...idle,lift:1})
  touch('up',5,50,16,'pad')
  mouse('down');assert(read().boost);events.blur();events.focus();assert.deepEqual(read(),idle)
  key('Space');read()
  crossing.mode='hall';assert.deepEqual(read(),idle)
  assert.deepEqual(status.actions,[])
})

test('a button-only stroke moves the swimmer once in the facing direction without synthetic steering',t=>{
  const {input,touch,crossing,read}=rig(t)
  crossing.mode='wine'
  for(const device of ['mouse','touch'])for(const face of [-1,1]){
    input.clear()
    const kicks=[],swim=createSwim(name=>kicks.push(name))
    swim.reset({x:0,y:0,face})
    touch('down',3,300,620,'boost',device)
    touch('up',3,300,620,'boost',device)
    for(let i=0;i<30;i++)swim.update(1/60,read())
    assert.deepEqual(kicks,['kick'])
    assert(swim.player.x*face>.6&&swim.player.kick>0)
    assert.deepEqual(read(),idle)
  }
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
  read(Y);read();read(X);status.ms+=drawDelay;read(X)
  assert(input.pad&&view.aim)
  status.denied='NotAllowedError'
  assert.deepEqual(read(),idle)
  assert(!input.pad&&!view.aim)
  status.denied=''
  events.focus();read(Y);read();read(Y)
  assert.deepEqual(status.actions,['draw','use'])
})

test('return, focus loss and unplugging cannot repeat a launch or toss a coin',t=>{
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
  read();read(X);status.ms+=drawDelay;read(X)
  assert(view.aim)
  status.connected=false
  read()
  assert(!view.aim)
  status.connected=true
  read(X);status.ms+=drawDelay;read(X);read()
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
  key('KeyF');status.ms+=drawDelay;read()
  assert(view.aim)
  key('KeyE');key('KeyE',false)
  key('KeyF',false)
  assert.deepEqual(status.actions,['use','turn','draw','shot'])
  crossing.mode='wine'
  key('KeyE');assert.deepEqual(read(),idle);key('KeyE',false)
  key('KeyQ');assert.deepEqual(read(),idle);key('KeyQ',false)
  assert.deepEqual(read(4),idle);assert.deepEqual(read(5),idle)
  assert.equal(status.actions.length,4)
})

test('a quick tap never locks and a stationary hold waits for an actual reverse drag',t=>{
  const {pointer,key,read,status,view}=rig(t)
  for(const [id,source] of [['world','mouse'],['toss','touch'],['toss','mouse']]){
    const fire=(type,x=200,y=199)=>pointer(type,3,x,y,id,source)
    status.actions=[]
    fire('down');status.ms+=drawDelay-1;read()
    assert.deepEqual(status.actions,[])
    fire('up');assert.deepEqual(status.actions,['tap'])
    fire('down');status.ms+=drawDelay+1;read();assert(!view.aim)
    fire('move',203,200);fire('up',203,200)
    assert.deepEqual(status.actions,['tap'],'no automatic launch on a stationary hold')
    fire('down');status.ms+=drawDelay+1;fire('move',232,247)
    assert(view.aim);assert.deepEqual(status.drag.slice(0,2),[-32,-48])
    fire('up',232,247);assert.equal(status.actions.at(-1),'shot')
    for(const how of ['Escape','cancel','return']){
      status.actions=[]
      fire('down');status.ms+=drawDelay+1;fire('move',240,202)
      if(how==='Escape')key('Escape')
      if(how==='return')fire('move')
      fire(how==='cancel'?'cancel':'up',how==='return'?200:240)
      assert(!view.aim);assert(!status.actions.includes('shot')&&!status.actions.includes('tap'))
    }
  }
})

test('a short F or X press cannot release a locked shot',t=>{
  const {key,read,status}=rig(t)
  key('KeyF');key('KeyF',false)
  read(X);read()
  assert.deepEqual(status.actions,['tap','tap'])
})

test('cold audio cannot turn an object click into a draw or lose a real pull',t=>{
  const {pointer,status,read,view}=rig(t)
  const mouse=(type,stamp,x=201)=>{
    status.stamp=stamp
    pointer(type,1,x,236,'world','mouse')
  }
  status.unlockCost=240
  mouse('down',0)
  read()
  mouse('move',32)
  mouse('up',50)
  assert.deepEqual(status.actions,['tap'])
  mouse('down',240)
  mouse('move',240+drawDelay,141)
  assert(view.aim)
  mouse('up',260+drawDelay,141)
  assert.equal(status.actions.at(-1),'shot')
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

test('the same press cannot take off a second time when a route returns to the hall',t=>{
  const {key,read,touch,crossing}=rig(t)
  for(const control of ['pad','keyboard']){
    const jump=down=>control==='pad'?touch(down?'down':'up',4,300,722,'jump'):key('Space',down)
    jump(true)
    assert(read().jump)
    crossing.mode='air';assert(!read().jump)
    crossing.mode='hall';assert(!read().jump)
    jump(false);assert(!read().jump)
    crossing.mode='air';jump(true);assert(!read().jump)
    crossing.mode='hall';assert(!read().jump)
    jump(false);assert(!read().jump)
  }
})

test('a drag held across the threshold shows its direction before release',t=>{
  const {touch,read,status,view}=rig(t)
  touch('down',1,280,707,'toss')
  status.ms=125;touch('move',1,312,760,'toss')
  read();assert(!view.aim)
  status.ms=drawDelay+30;read()
  assert(view.aim)
  assert.deepEqual(status.drag?.slice(0,2),[-32,-53])
  touch('up',1,312,760,'toss')
  assert.equal(status.actions.at(-1),'shot')
})

test('dial arrows stay consumed on release or cancellation while A and D remain independent',t=>{
  const {key,read,status,view}=rig(t)
  for(const cancel of [false,true]){
    key('KeyA');key('KeyF')
    status.ms+=drawDelay+40
    read()
    assert(view.aim)
    key('ArrowDown');key('ArrowRight')
    assert.deepEqual(read(),{...idle,move:-1})
    if(cancel)key('Escape')
    key('KeyF',false)
    const s=read()
    assert.deepEqual(s,{...idle,move:-1})
    key('KeyA',false);key('Escape',false)
    assert.deepEqual(read(),idle)
    key('ArrowDown',false);key('ArrowRight',false)
    key('ArrowDown')
    assert(read().down)
    key('ArrowDown',false)
    assert.deepEqual(read(),idle)
  }
})

test('one-frame crouch press is visible, expires and cannot turn a fresh jump into a drop',t=>{
  const {touch,read}=rig(t)
  const sim=createDynamics({x:10,y:8.419})
  touch('down',1,180,631,'slide')
  touch('up',1,180,631,'slide')
  sim.step(1/60,read())
  assert(sim.player.sliding&&sim.player.grounded)
  for(let i=0;i<7;i++)sim.step(1/60,read())
  assert(sim.player.sliding)
  touch('down',2,290,741,'jump')
  sim.step(1/60,read())
  assert(!sim.player.sliding&&!sim.player.grounded&&sim.player.vy>0)
  touch('up',2,290,741,'jump')
  for(let i=0;i<95;i++)sim.step(1/60,read())
  assert(!sim.player.sliding&&sim.player.grounded)
})
