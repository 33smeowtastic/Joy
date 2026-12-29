import {Object3D,MathUtils,InstancedMesh,DynamicDrawUsage,Sphere,Vector3} from 'three'

// Physical centres, not the edges of the interaction zones. The tree is
// on the outer apron just beyond the end of the rolling cargo strip.
export const FORTUNES=Object.freeze({chest:-12.69,tree:13.16,slot:-8.08})
const {sin,cos,exp,min,max,PI}=Math
const {smootherstep:ease,lerp}=MathUtils
const TAU=2*PI

function nod(t,frequency,decay){
  return t>0?sin(t*frequency)*exp(-decay*t):0
}

// Keep the articulated masters for the Blender take. On the web these
// use a single preallocated buffer per material, including while held.
function pool(parent,prefix){
  const parts=parent.children.filter(o=>o.name.startsWith(prefix)&&!o.isMesh)
  const sample=parts[0].children.find(o=>o.isMesh)
  const batch=new InstancedMesh(sample.geometry,sample.material,parts.length)
  batch.name=prefix.slice(3)+'Batch'
  batch.instanceMatrix.setUsage(DynamicDrawUsage)
  batch.boundingSphere=new Sphere(new Vector3(0,1,0),2.2)
  batch.count=0;batch.visible=false
  parent.add(batch)
  for(const item of parts){
    item.visible=false
    for(const shell of item.children){
      // Very small stow scales amplify the exporter's inverse-matrix
      // rounding. The linked castings are centred on the pivot by design.
      shell.position.set(0,0,0)
      shell.visible=false
    }
  }
  function sync(){
    let n=0
    for(const item of parts)if(item.visible){
      item.updateMatrix()
      batch.setMatrixAt(n++,item.matrix)
    }
    batch.count=n
    batch.visible=n>0
    if(n)batch.instanceMatrix.needsUpdate=true
  }
  return {parts,sync}
}

// These materials only occur on the corresponding prop. Drive the actual
// emissive surfaces so their highlights participate in the hall's bloom.
function filament(parent,name){
  const m=parent.children.find(o=>o.material?.name===name)?.material
  const idle=m?.emissiveIntensity
  return scale=>{if(m)m.emissiveIntensity=idle*scale}
}

function spillCoins(base,emit){
  const spill=pool(base,'JoyFortuneSpill')
  const coins=spill.parts.map((o,i)=>({
    o,home:o.position.clone(),when:.846+.033*i+.142*(i>=13),
    side:o.position.x<0?-1:1,phase:i*2.399963,
    size:.91+.184*sin(3.243*i)
  }))
  let nextClink=0
  return (t,prev,quiet,angle)=>{
    if(!prev)nextClink=0
    const g=9.81*cos(angle)/base.scale.y
    for(let i=0;i<coins.length;i++){
      const {o,home,when,side,phase,size}=coins[i]
      const age=t-when
      if(age<0)continue
      if(prev<=when)coins[i].calm=quiet
      const calm=coins[i].calm
      const lift=calm?.81:(i<13?2.648:1.654)+.653*sin(phase)
      const origin=home.y+.387*ease(when,.47,1.012)
      const radius=.066*size
      const atHeight=y=>(lift+Math.sqrt(lift*lift+2*g*(origin-y)))/g
      const land=atHeight(radius+.001),after=age-land
      const fade=.603+.053*(i%4)
      if(after>=fade+.343||calm&&i%4){
        if(o.visible){
          o.visible=false;o.position.copy(home)
          o.scale.setScalar(.0001);o.rotation.set(0,0,0)
        }
        continue
      }
      // Rise off the actual stack, then pass *over* the gilded rim. The
      // descending section, bounce and rolling run stay in front of it.
      const reach=ease(age,0,atHeight(.692))
      const run=ease(after,0,.436)
      const rock=1-ease(age/land,.47,1)
      const flight=calm?.12:1
      const heading=side*(.103+.089*cos(phase*2.11))+.159*sin(phase*.83)
      const x=home.x+heading*reach+.096*side*run-.232*sin(angle)*run
      const z=lerp(home.z,.635+.028*cos(phase),reach)+.061*run
      const pitch=after<0?flight*1.32*sin(phase+age*16)*rock:
        .5*PI*ease(after,.058,.371)+flight*.164*nod(after-.356,28,13)
      const rest=.001+radius*(Math.abs(cos(pitch))+.151*Math.abs(sin(pitch)))
      const kick=flight*(.941+.221*cos(phase))
      const y=after<0?origin+lift*age-.5*g*age*age:
        rest+max(0,(kick-.5*g*after)*after)
      o.visible=true
      o.position.set(x,y,z)
      o.rotation.set(pitch,0,phase-side*(min(age,land)*15*flight+run*2.33))
      o.scale.setScalar(.0001+size*ease(age,0,.063)*(1-ease(after,fade,fade+.343)))
      if(after>=0&&prev<when+land&&t>=nextClink){
        emit('coins',{strength:quiet?.33:.712+.168*cos(phase)})
        nextClink=t+(quiet?.32:.128)
      }
    }
    spill.sync()
  }
}

function animatedChest(base,emit){
  const lid=base.getObjectByName('JoyFortuneHinge')
  const clasp=base.getObjectByName('JoyFortuneLatch')
  const tray=base.getObjectByName('JoyFortuneLift')
  const seat=tray.position.y
  const fire=pool(tray,'JoyFortuneFlash')
  const gold=filament(tray,'Fortune.Sovereign')
  const spill=spillCoins(base,emit)
  return {tick(t,prev,quiet,angle){
    // The hasp is fully unhooked before the pin turns. The tray rises
    // only after the lip clears the crown and seats before the lid closes.
    const open=ease(t,.122,.827)-ease(t,3.696,4.345)
    const unlock=ease(t,0,.153)-ease(t,4.284,4.504)
    const rise=ease(t,.47,1.012)-ease(t,3.21,3.648)
    const play=quiet?0:1-ease(t,4.46,4.568)
    clasp.rotation.x=-.824*unlock-play*(.229*nod(t-.126,24,6.41)+.067*nod(t-4.403,33,19))
    lid.rotation.x=-1.625*open-play*(.113*nod(t-.729,17.6,8.7)+.039*nod(t-4.316,32,25))
    tray.position.y=seat+.387*rise+.026*play*nod(t-.943,19.2,8.8)
    gold(1+rise*(quiet?.56:1.12+.17*sin(t*6.9)))
    for(let i=0;i<fire.parts.length;i++){
      const o=fire.parts[i]
      const phase=t*(.93+.071*(i%4))+i*.613
      const sparkle=quiet?(i%4?0:.26):max(0,sin(phase*TAU))**7
      const size=rise*sparkle*(.62+.159*(i%4))
      o.visible=size>.01
      o.scale.setScalar(max(.0001,size))
      o.rotation.z=quiet?0:rise*.44*cos(phase*TAU)
    }
    fire.sync()
    if(prev<.061&&t>=.061)emit('latch')
    if(prev<.74&&t>=.74)emit('open')
    spill(t,prev,quiet,angle)
    if(prev<4.29&&t>=4.29)emit('close')
    return 4.59
  }}
}

function animatedTree(base,emit,random){
  const part=name=>base.getObjectByName('JoyFortune'+name)
  const bough=part('Bough')
  const cords=['West','East'].map(s=>part('Cord'+s))
  const forks=Array.from({length:4},(_,i)=>part('Twig'+i))
  const leaves=Array.from({length:8},(_,i)=>part('Leaves'+i))
  const gold=pool(base,'JoyFortuneCoin')
  const coins=gold.parts.map(o=>({o,home:o.position.clone(),from:new Vector3(),born:-1}))
  let holding,nextCoin,nextShake,shakes,serial,release,clink,seed,gather,paid
  function start(){
    holding=false;paid=gather=false;release=.52;nextCoin=.032;clink=0;serial=0
    nextShake=.366;shakes=1;seed=random()*TAU
    emit('shake',{index:0,strength:.38})
  }
  function launch(at,energy,quiet){
    const c=coins[serial%coins.length]
    if(c.born>=0)return false
    const j=serial++,a=seed+j*2.399963
    const i=(5*j+2*Math.floor(j/8))%8
    // Sample the true joint chain on release. The trajectory thereafter
    // no longer inherits any displacement of the stem, twigs or leaves.
    c.from.set(leaves[i].position.x<0?-.036:.036,.026,.135)
    for(let p=leaves[i];p!==base;p=p.parent)c.from.applyQuaternion(p.quaternion).add(p.position)
    c.o.visible=true;c.born=at
    c.size=.85+.216*sin(a*3.38)
    c.lift=quiet?.048:.38+energy*(.951+.644*sin(a*1.39))
    c.roll=cos(a*2.81)
    c.bearing=1.03*sin(a*1.8)+.085
    c.r=.59+.021*cos(a*3)
    c.lean=quiet?.13:1
    return true
  }
  function flight(c,t,angle){
    if(c.born<0)return
    const age=t-c.born,o=c.o
    if(age>=1.126){
      c.born=-1;o.visible=false;o.position.copy(c.home)
      o.rotation.set(0,0,0);o.scale.setScalar(.0001)
      return
    }
    const g=9.81*cos(angle)/base.scale.y
    const floor=.0121*c.size+.001
    const land=(c.lift+Math.sqrt(c.lift*c.lift+2*g*(c.from.y-floor)))/g
    const f=min(1,age/land),bounce=max(0,age-land)
    const settle=(1.018+.21*c.roll)*c.lean
    const drift=.184*sin(angle)*f*f
    // Reach the outside of the rolled rim before the bottom edge of a
    // spinning coin reaches it. A tall and a short spray take different
    // times to clear it, even when the two pieces are released together.
    const clear=(c.lift+Math.sqrt(c.lift*c.lift+2*g*(c.from.y-.539)))/g
    const travel=min(1,age/clear)
    const fan=travel*(2-travel)
    const outward=c.r+.038*c.lean*sin(PI*f)
    const x=lerp(c.from.x,sin(c.bearing)*outward,fan)-drift
    const z=lerp(c.from.z,cos(c.bearing)*outward,fan)+.073*sin(f*PI)
    const y=bounce>0?floor+max(0,(settle-.5*g*bounce)*bounce):
      c.from.y+c.lift*age-.5*g*age*age
    const rock=(1-ease(f,.48,1))*c.lean
    o.position.set(x,y,z)
    o.rotation.set(PI*.5*f+rock*sin(age*16),rock*c.roll*age*14,c.roll*(.18+age*10*c.lean))
    o.scale.setScalar(.0001+c.size*ease(age,0,.064)*(1-ease(age,.929,1.124)))
    if(age>=land&&age-land<.092&&t>=clink){
      emit('coins',{strength:.48+.45*c.lean})
      clink=t+(c.lean<1?.42:.154)
    }
  }
  return {start,
    // Releasing a real grip is different from losing focus, pausing or
    // walking out of reach. Brief re-grips share one shower and one wish.
    finish(){gather=true},
    hold(value){holding=value;if(value)gather=false},
    tick(t,prev,quiet,angle){
    if(holding)release=max(release,t+.041)
    const after=max(0,t-release)
    const power=.38+.62*(1-exp(-min(t,release)*1.17))
    const force=(quiet?.226:1)*power*exp(-3.83*after)*(1-ease(after,.798,1.28))
    const beat=t*14.9+min(t,release)*2.86*power
    const feel=1-exp(-28*t)
    bough.rotation.z=force*(.164*sin(beat)+.028*feel*sin(beat*.72))
    // The shorter limb on the wall side folds back under acceleration.
    // Keep its most extended leaf inside the convex upper pressure ring.
    if(bough.rotation.z<0)bough.rotation.z*=.682
    bough.rotation.y=force*.102*feel*sin(beat-.55)
    forks[1].rotation.y=force*feel*(.47*max(0,-sin(beat))+.206*max(0,-sin(beat-.76)))
    for(let i=0;i<forks.length;i++){
      const u=beat-.551-i*.208
      forks[i].rotation.z=force*.161*feel*sin(u)
      forks[i].rotation.x=force*.12*feel*sin(u*.82+i)
    }
    for(let i=0;i<leaves.length;i++){
      const u=beat-1.047-i*.313
      leaves[i].rotation.z=force*.261*feel*sin(u)
      leaves[i].rotation.y=force*.248*feel*sin(1.23*u+i)
    }
    cords[0].rotation.z=force*.793*feel*sin(beat*.733-1.58)
    cords[1].rotation.z=force*.726*feel*sin(beat*.624-1.792)
    if(holding&&t>=nextShake){
      emit('shake',{index:shakes++,strength:power})
      nextShake=t+.326-.076*power
    }
    for(const c of coins)flight(c,t,angle)
    // A bounded catch-up also prevents a burst after an interrupted frame.
    nextCoin=max(nextCoin,t-.142)
    while(nextCoin<=min(t,release)){
      if(!launch(nextCoin,power,quiet))break
      flight(coins[(serial-1)%coins.length],t,angle)
      nextCoin+=quiet?.153:1/(19+21*power)
    }
    gold.sync()
    if(gather&&!paid&&!holding&&serial>0&&t>=max(1.627,release+.072)){
      paid=true
      emit('harvest',{count:serial})
    }
    return release+1.31
  }}
}

function animatedSlot(base,emit,random){
  const lever=base.getObjectByName('JoyFortuneLever')
  const reels=[0,1,2].map(i=>base.getObjectByName('JoyFortuneReel'+i))
  const lamps=filament(base,'Fortune.Opal'),pilot=filament(base,'Fortune.Pilot')
  const symbols=[],starts=[],turns=[]
  const stops=[1.314,1.879,2.452]
  let quietAt
  function start(){
    quietAt=null
    for(let i=0;i<3;i++){
      const from=reels[i].rotation.x
      const mark=Math.floor(random()*5)
      symbols[i]=mark
      starts[i]=from
      turns[i]=MathUtils.euclideanModulo(mark*TAU/5-from,TAU)
    }
  }
  return {start,tick(t,prev,quiet){
    // If comfort mode is enabled halfway through a pull, brake from each
    // wheel's current phase. Never jump back to its original starting mark.
    if(quiet&&quietAt===null){
      quietAt=prev
      for(let i=0;i<3;i++){
        starts[i]=reels[i].rotation.x
        turns[i]=MathUtils.euclideanModulo(symbols[i]*TAU/5-starts[i]+PI,TAU)-PI
      }
    }
    const pull=ease(t,0,.295)-ease(t,.349,.786)
    const power=ease(t,.08,.346)-ease(t,2.743,3.172)
    lever.rotation.x=1.312*pull-(quiet?0:.139*nod(t-.694,26,8.82)*(1-ease(t,.911,1.234)))
    lamps(1+power*(quiet?.29:.694+.61*sin(t*9)))
    pilot(1+power*(quiet?.27:.812-.69*sin(t*9)))
    if(prev<.224&&t>=.224)emit('lever')
    for(let i=0;i<3;i++){
      const stop=stops[i],start=max(.227+.069*i,quietAt||0)
      const a=t>=stop?1:ease(t,start,stop)
      const spin=turns[i]+(quietAt===null?(i+3)*TAU:0)
      const catchPin=quietAt!==null?0:.087*nod(t-stop,28.4,14.3)*(1-ease(t,stop+.196,stop+.282))
      reels[i].rotation.x=starts[i]+spin*a+catchPin
      if(prev<stop&&t>=stop)emit('stop',{index:i,symbol:symbols[i]})
    }
    if(prev<2.748&&t>=2.748){
      const [a,b,c]=symbols
      const symbol=a===c?a:b
      const matches=Number(a===symbol)+Number(b===symbol)+Number(c===symbol)
      emit('result',{symbols:[...symbols],symbol,matches})
    }
    return 3.36
  }}
}

export function createFortunes(root,random=Math.random){
  const events=[]
  function gift(key,name,animate,up,depth){
    const base=root.getObjectByName(name)
    if(!base)return null
    const anchor=new Object3D()
    anchor.name=name+'Focus'
    anchor.position.set(0,up,depth)
    base.add(anchor)
    const emit=(type,data)=>{
      if(events.length<64)events.push({key,type,...data})
    }
    return {key,base,anchor,run:animate(base,emit,random),time:-1,focus:0}
  }
  const chest=gift('chest','FortuneChest',animatedChest,.67,.403)
  const tree=gift('tree','FortuneTree',animatedTree,1.012,.11)
  const dart=root.getObjectByName('JoyFortuneDart')
  const slot=gift('slot','FortuneSlot',animatedSlot,1.201,.432)
  const get=key=>key==='chest'?chest:key==='tree'?tree:key==='slot'?slot:null
  let watch=null
  // Integrate the dolly independently of the shake pulses. The slow pole
  // approaches the framing limit over the whole hold without a hard stop.
  let held=false,travel=0,speed=0,remaining=0
  function drive(dt){
    if(dt<=0)return
    const slow=.38,fast=9.2
    const gap=travel-1,a=(speed+fast*gap)/(fast-slow)
    const coast=a*exp(-slow*dt),brake=(gap-a)*exp(-fast*dt)
    travel=1+coast+brake
    speed=-slow*coast-fast*brake
    remaining=.58+.69*Math.sqrt(Math.max(0,travel))
  }
  // Quartic return with continuous position and speed, and zero velocity
  // and acceleration at rest. Re-gripping keeps this frame's momentum.
  function retreat(dt){
    if(dt<=0)return
    if(dt>=remaining){remaining=travel=speed=0;return}
    const u=dt/remaining,v=1-u,from=travel
    travel=v**3*(from+(3*from+speed*remaining)*u)
    speed=v**2*(speed*(1-4*u)-12*from*u/remaining)
    remaining-=dt
  }
  function advance(item,dt,sim,calm){
    if(!item||item.time<0)return
    const prev=item.time
    const t=prev+dt
    const end=item.run.tick(t,prev,sim.reduced||calm,sim.angle||0)
    item.time=t<end?t:-1
    if(item===tree){
      // A short tap still shakes the boughs for their minimum duration,
      // but the lens is driven only while the player is actually holding.
      if(held)drive(dt)
      else retreat(dt)
      item.focus=travel
    }else if(item===chest){
      item.focus=ease(t,0,.91)*(1-ease(t,end-.93,end))
    }else item.focus=ease(t,0,.49)*(1-ease(t,end-.621,end))
    if(item===watch&&item.time<0)watch=null
  }
  return {
    update(dt,sim,calm=false){
      advance(chest,dt,sim,calm)
      advance(tree,dt,sim,calm)
      advance(slot,dt,sim,calm)
    },
    play(key){
      const item=get(key)
      if(!item||item.time>=0)return false
      item.time=0;item.run.start?.();watch=item
      return true
    },
    hold(pressed){
      if(!tree||tree.time<0)return
      held=!!pressed
      tree.run.hold(held)
    },
    finishShake(){
      if(tree&&tree.time>=0)tree.run.finish()
    },
    get focus(){return watch?.focus??0},
    get focusKey(){return watch?.key??null},
    drain(callback){
      for(const event of events)callback(event)
      events.length=0
    },
    anchor(key){return key==='dart'?dart:get(key)?.anchor??null},
    owns(key,obj){
      const assembly=get(key)?.base
      for(let n=obj;n&&n!==root;n=n.parent)if(n===assembly)return true
      return false
    },
    busy(key){return (get(key)?.time??-1)>=0}
  }
}
