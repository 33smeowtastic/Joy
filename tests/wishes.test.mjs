import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWishes} from '../web/wishes.mjs'
import {ports} from '../web/ports.mjs'

function rehearse(friend){
  const player={grounded:true,y:0,vx:0,platform:'floor'}
  const sim={started:false,events:[],player}
  const view={intro:7}
  const game={hp:3,status:'playing',caught:[false,false,false],enemy:{phase:'grace'}}
  const dive={game,player:{kick:0},bruise:0}
  const crossing={wet:false,film:1}
  const el={hidden:true,style:{},dataset:{},firstElementChild:{}}
  let english=false
  const wishes=createWishes({sim,view,dive,crossing,actors:{friend}},el,(z,e)=>english?e:z)
  function step(seconds=.016,door){
    wishes.update(seconds,door)
    sim.events.length=0
    return el.hidden?'':el.firstElementChild.textContent
  }
  return {sim,player,view,dive,game,crossing,el,step,wishes,en(on=true){english=on}}
}

test('no door toast on approach, repeat, spawn or a locked door, only an accepted crossing',()=>{
  for(const port of ports){
    const {step,player,sim,wishes}=rehearse()
    assert.equal(step(6,port),'')
    sim.started=true
    assert.equal(step(4,port),'')
    player.vx=-2;step();player.vx=0
    for(let i=0;i<3;i++){
      assert.equal(step(.2,port),'')
      assert.equal(step(.2),'')
    }
    if(port.outer.rail){
      assert(wishes.say(port.id))
      step(.21,port)
      assert.equal(wishes.showing,port.id)
    }else assert(!wishes.say(port.id))
    assert.equal(step(8,port),'')
  }
})

test('one draw per successful clasp, with the same wish across language changes and pauses',t=>{
  const rolls=[0,.5,.9999]
  const random=t.mock.method(Math,'random',()=>rolls.shift())
  const friend={active:true,count:0}
  const {step,wishes,en,el}=rehearse(friend)
  const hands={key:'hands'}
  assert.equal(step(2,hands),'','offering a hand is not a clasp')
  assert.equal(random.mock.callCount(),0)
  for(const [zh,english] of [
    ['心心相印','Two hearts, one love'],
    ['恭贺新禧','Happy New Year'],
    ['白头偕老','Grow old together']
  ]){
    friend.count++
    assert(wishes.say('hands'))
    assert.equal(step(.15,hands),zh)
    assert.equal(wishes.showing,'hands')
    assert.equal(el.dataset.degree,'grand')
    en()
    assert.equal(step(0,hands),english)
    assert.equal(step(.31,hands),english)
    assert(!wishes.say('hands'),'a held clasp cannot restart the toast')
    en(false)
    assert.equal(step(1.15,hands),zh)
    assert.equal(step(.02,hands),'','same 1.62 second lifetime as other grand wishes')
    assert(!wishes.say('hands'),'a continued hold cannot replay an expired toast')
    assert.equal(step(.6,hands),'')
    assert.equal(random.mock.callCount(),friend.count)
    wishes.clear()
  }
})

test('mounted games and ordinary wall contacts retain their own bilingual greetings',t=>{
  const rng=t.mock.method(Math,'random',()=>0)
  for(const [key,zh,enText] of [['silverdemon','升官发财','Rank and riches'],['glintile','前程似锦','A bright future'],
    ['bull','10 环 · 十全十美','10 pts · A perfect ten!'],['dart','5 环 · 百发百中','5 pts · Right on target!']]){
    const {step,wishes,el,en}=rehearse()
    const contact={}
    const trigger=()=>['dart','bull'].includes(key)?wishes.dart(key==='bull'?10:5,contact):wishes.hit(key)
    assert(trigger())
    assert.equal(step(.13),zh)
    assert.equal(el.dataset.event,key)
    assert.equal(el.dataset.degree,'grand')
    assert(!trigger(),'one contact cannot count twice')
    en()
    assert.equal(step(1.1),enText)
    en(false)
    assert.equal(step(.38),zh)
    assert.equal(step(.02),'')
    assert.equal(step(5),'')
  }
  assert.equal(rng.mock.callCount(),0)
})

test('ten ring results stay bilingual, a new throw clears the previous score even on a miss',()=>{
  const {wishes,view,step,en}=rehearse()
  for(const invalid of [undefined,null,false,true,0,-2,'10',7.1,11,NaN])assert(!wishes.dart(invalid,{}))
  assert.equal(step(),'')
  for(let n=1;n<=10;n++){
    en(false)
    assert(wishes.dart(n,{}))
    assert.equal(step(.13),n+' 环 · '+(n===10?'十全十美':'百发百中'))
    en()
    assert.equal(step(.03),n+(n===1?' pt':' pts')+' · '+(n===10?'A perfect ten!':'Right on target!'))
    view.aim=true
    assert.equal(step(.14),n+(n===1?' pt':' pts')+' · '+(n===10?'A perfect ten!':'Right on target!'))
    assert.equal(step(.25),'')
    view.aim=false
    assert.equal(step(.3),'')
  }
})

test('only a successful opening throw gets First try. Both misses have their own bilingual wish',()=>{
  const {wishes,step,en,view}=rehearse()
  assert(!wishes.say('dartMiss'))
  assert(!wishes.dart(0,{},{miss:'left'}))
  for(const n of [1,6,10]){
    en(false)
    assert(wishes.dart(n,{},{first:true}))
    assert.equal(step(.16),n+' 环 · 一发入魂')
    en()
    assert.equal(step(.05),n+(n===1?' pt':' pts')+' · First try!')
    assert(wishes.dart(n,{},{first:false}))
    assert(!step(.15).includes('First try'))
    step(2)
  }
  for(const [miss,zh,english] of [['high','偏高 · 鸿运当头','High · Luck is in the air!'],['low','偏低 · 步步登高','Low · Onwards and up!']]){
    const contact={}
    view.aim=true;en(false)
    assert(wishes.dart(0,contact,{first:true,miss}))
    assert.equal(step(.15),zh)
    en()
    assert.equal(step(.14),english)
    assert(!wishes.dart(0,contact,{miss}))
    assert.equal(step(.34),'')
    view.aim=false
  }
})

test('a coin can arrive while the next is being aimed, both hits should be readable',()=>{
  const {wishes,view,step}=rehearse()
  view.aim=true
  const first={}
  assert(wishes.dart(5,first))
  assert.equal(step(.15),'5 环 · 百发百中')
  view.aim=false
  view.pendingShot=true
  assert.equal(step(.065),'5 环 · 百发百中')
  assert(wishes.dart(9,{}))
  assert(!wishes.dart(5,first))
  view.pendingShot=false
  assert.equal(step(.14),'9 环 · 百发百中')
  assert.equal(step(1.52),'')
})

test('simultaneous arrivals keep both inscriptions in contact order, with no replay across a clear',()=>{
  const {wishes,view,step,en,el}=rehearse()
  const first={},other={}
  assert(wishes.dart(3,first,{first:true}))
  assert(wishes.dart(0,other,{miss:'high'}))
  assert(!wishes.dart(0,other,{miss:'high'}))
  view.pendingShot=true
  assert.equal(step(.15),'3 环 · 一发入魂')
  assert.equal(step(.16),'3 环 · 一发入魂')
  assert.equal(wishes.ringContact,first)
  view.pendingShot=false
  assert.equal(step(.15),'偏高 · 鸿运当头')
  assert.equal(wishes.ringContact,null)
  assert(Number(el.style.opacity)>.95)
  en()
  assert.equal(step(.31),'High · Luck is in the air!')
  assert.equal(step(2),'')
  en(false)
  assert(wishes.dart(0,{},{miss:'low'}))
  const centre={}
  assert(wishes.dart(10,centre))
  assert.equal(step(.15),'偏低 · 步步登高')
  assert.equal(wishes.ringContact,null)
  assert.equal(step(.33),'10 环 · 十全十美')
  assert.equal(wishes.ringContact,centre)
  assert(wishes.dart(7,{}))
  wishes.clear()
  assert.equal(step(.44),'')
})

test('only a real handful of at least ten coins can draw nine golds, the chest is one free pull',t=>{
  let roll=0
  const rng=t.mock.method(Math,'random',()=>roll)
  const {step,wishes,en}=rehearse()
  assert(!wishes.harvest(0))
  assert(wishes.harvest(9));assert.equal(step(.1),'落袋为安')
  assert.equal(rng.mock.callCount(),0)
  step(2)
  assert(wishes.harvest(10));assert.equal(step(.2),'十连九金')
  en();assert.equal(step(.2),'Nine golds in ten pulls!')
  en(false);assert.equal(step(.7),'十连九金')
  assert.equal(rng.mock.callCount(),1);step(2)
  assert(wishes.chest());assert.equal(step(.1),'单抽出金')
  en();assert.equal(step(.2),'Gold on your first pull!')
  en(false);step(2);roll=.42
  assert(wishes.chest());assert.equal(step(.1),'金玉满堂')
  step(2);assert(wishes.harvest(45));assert.equal(step(.1),'落袋为安')
})

test('walking, sliding, jumping, landing, missing and standing by a target never roll a hit',t=>{
  const random=t.mock.method(Math,'random',()=>0)
  const {step,sim,player,wishes}=rehearse()
  sim.started=true;player.x=5
  for(const v of [2,0,-2,0]){
    player.vx=v
    assert.equal(step(.3),'')
  }
  player.sliding=true
  assert.equal(step(),'一路顺风')
  player.sliding=false
  step(2)
  sim.events.push({type:'jump'});player.grounded=false
  assert.equal(step(),'一跃千里')
  step(2)
  Object.assign(player,{y:2.5,platform:'west1',grounded:true})
  assert.equal(step(),'步步高升')
  step(2)
  sim.events.push({type:'vault'})
  assert.equal(step(),'一飞冲天')
  step(2)
  assert(wishes.say('miss'))
  assert.equal(step(.2),'好事将近')
  step(2)
  assert.equal(step(.3,{key:'crank'}),'')
  assert.equal(step(.3,{url:'game'}),'')
  for(const key of ['jump','slide','gallery','vault','miss','turn','raise','play','lower14','lower0',
    'enter','kick','dodge','lantern','carp','camellia','won','lost','leave','full']){
    const one=rehearse()
    assert(!one.wishes.hit(key))
    assert(one.wishes.say(key))
    assert(one.step(.1))
    assert(!['一发入魂','十连九金'].includes(one.step(.1)),key)
  }
  assert.equal(random.mock.callCount(),0,'ordinary events never enter the draw')
})

test('the wine hunt never draws a coin wish on success, loss, return or partial collection',t=>{
  const random=t.mock.method(Math,'random',()=>0)
  for(const [mask,status] of [[0,'playing'],[3,'playing'],[3,'lost'],[3,'won'],[7,'lost'],[7,'playing'],[7,'won']]){
    const {step,game,crossing,en,wishes}=rehearse()
    const before=random.mock.callCount()
    crossing.wet=true
    step(.2)
    for(let i=0;i<3;i++)game.caught[i]=!!(mask&(1<<i))
    game.status=status
    const last=step(.2)
    const complete=mask===7&&status==='won'
    assert.notEqual(last,'十连九金')
    assert.notEqual(last,'一发入魂')
    assert.equal(random.mock.callCount(),before)
    const claim=step(1.48)
    if(complete){
      assert.equal(claim,'三喜临门')
      assert.equal(wishes.showing,'won')
      en()
      assert.equal(step(.2),'Threefold joy')
      en(false)
      assert.equal(step(.8),'三喜临门')
      assert.equal(step(.63),'')
      assert.equal(step(3),'')
    }else assert.notEqual(claim,'十连九金')
    crossing.wet=false;crossing.result=status
    const returned=step(.2)
    assert.equal(returned,status==='lost'?'东山再起':status==='won'?'满载而归':'出入平安')
    assert.equal(random.mock.callCount(),before)
  }
})

test('events have priority, short actions have cooldowns and no input is required to dismiss',t=>{
  t.mock.method(Math,'random',()=>.8)
  const {step,wishes,el,player,view,sim}=rehearse()
  sim.started=true
  player.sliding=true
  assert.equal(step(),'一路顺风')
  player.sliding=false
  step(1.5)
  player.sliding=true
  assert.equal(step(),'')
  player.sliding=false;player.grounded=false;step()
  Object.assign(player,{y:2.5,platform:'west1',grounded:true})
  assert.equal(step(),'步步高升')
  assert(wishes.say('turn'))
  assert.equal(step(.4),'时来运转')
  assert.equal(el.dataset.rail,'true')
  view.aim=true;assert.equal(step(),'')
  view.aim=false
  assert(wishes.say('silverdemon'))
  assert(!wishes.say('miss'))
  assert(!wishes.say('unknown'))
  assert.equal(step(.21),'升官发财')
  assert.equal(el.dataset.degree,'grand')
  assert.equal(step(2.1),'')
  sim.reduced=true
  assert(wishes.say('glintile'))
  assert.equal(step(.03),'前程似锦')
  const pos=el.style.transform
  step(.25)
  assert.equal(el.style.transform,pos)
})

test('no good-luck text during the film, anise attack, injury or defeat',()=>{
  const {step,game,crossing,dive}=rehearse()
  crossing.wet=true;crossing.film=.43
  assert.equal(step(),'')
  crossing.film=1
  assert.equal(step(.5),'如鱼得水')
  step(2)
  dive.player.kick=.72
  assert.equal(step(),'乘风破浪')
  game.enemy.phase='warn';assert.equal(step(),'')
  game.enemy.phase='rush';assert.equal(step(),'')
  game.hp--;game.enemy.phase='recover';dive.bruise=.5
  assert.equal(step(),'')
  dive.bruise=0
  assert.equal(step(),'')
  game.enemy.phase='rush';step(.9)
  game.enemy.phase='recover';assert.equal(step(),'逢凶化吉')
  game.status='lost';crossing.locked=true
  assert.equal(step(),'')
  crossing.wet=crossing.locked=false;crossing.result='lost'
  assert.equal(step(),'东山再起')
})

test('the last keepsake gets its own wish before the victory and return, including on replay',t=>{
  t.mock.method(Math,'random',()=>.75)
  const {step,game,crossing,en}=rehearse()
  for(let round=0;round<2;round++){
    crossing.wet=true;game.caught.fill(false);game.status='playing'
    step(.7);step(2)
    game.caught[2]=true
    assert.equal(step(),round?'Fortune in bloom':'花开富贵')
    game.caught[0]=true
    assert.equal(step(),round?'Lucky stars above':'福星高照')
    game.caught[1]=true;game.status='won'
    assert.equal(step(),round?'Abundance every year':'年年有余')
    assert.equal(step(1.39),round?'Threefold joy':'三喜临门')
    crossing.wet=false;crossing.result='won'
    assert.equal(step(.19),round?'A bountiful return':'满载而归')
    en()
  }
})

test('a stopped reel gives the same bilingual wish for its carved symbol, including three sixes',()=>{
  const signs=[
    ['多籽多福','Seeds of good fortune'],
    ['金铃报喜','Bells bring good news'],
    ['硕果累累','May your work bear fruit'],
    ['福满金杯','A cup full of blessings'],
    ['六六大顺','Smooth sailing ahead']
  ]
  for(const matches of [1,2,3])for(const [symbol,[zh,english]] of signs.entries()){
    const {wishes,player,step,en,el}=rehearse()
    Object.assign(player,{platform:'west2',y:4.9,x:-8.08})
    assert(wishes.spin(symbol,matches))
    assert.equal(step(.18),zh)
    assert.equal(el.dataset.event,'slot')
    assert.equal(el.dataset.degree,'grand')
    assert.equal(el.dataset.counter,'true')
    en()
    assert.equal(step(.04),english)
    assert(!wishes.spin(symbol,matches))
    assert.equal(step(1.5),'')
  }
  const {wishes,step}=rehearse()
  for(const args of [[-1,2],[5,1],[1.6,3],[4,0],[4,4]])assert(!wishes.spin(...args))
  assert(!wishes.say('slot'))
  assert.equal(step(.2),'')
})

test('the room drop is silent in the wish rail even on the first walk',()=>{
  const {step,sim,player,wishes,en}=rehearse()
  for(let i=0;i<2;i++){
    sim.started=true
    player.x=9.1
    sim.events.push({type:'drop'})
    assert.equal(step(.4),'')
    assert.equal(wishes.say('drop'),false)
    assert.equal(step(1),'')
    en()
  }
})

test('the bottom of the cup has no dive cue to preempt a wish',()=>{
  const {step,sim,player}=rehearse()
  Object.assign(player,{platform:'floor',x:9.1})
  sim.started=true
  sim.events.push({type:'jump'})
  assert.equal(step(.1),'一跃千里')
  player.x=1.87
  assert.equal(step(.12),'一跃千里')
  assert.equal(step(1.84),'')
})
test('a movement wish yields to the playable jump lane and never reappears in flight',()=>{
  for(const [platform,x] of [['east4',7.23],['west4',-7.23]]){
    const {step,sim,player,wishes}=rehearse()
    Object.assign(player,{platform,x:9.1})
    sim.started=true
    sim.events.push({type:'jump'})
    assert.equal(step(.1),'一跃千里')
    player.x=x
    assert.equal(step(.12),'')
    player.grounded=false
    assert.equal(step(.04),'')
    assert(wishes.say('silverdemon'))
    player.grounded=true
    assert.equal(step(.13),'升官发财')
  }
})
