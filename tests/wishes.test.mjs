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

test('a confirmed hit draws exactly one localised blessing and keeps the ordinary lifetime',t=>{
  let roll=0
  const random=t.mock.method(Math,'random',()=>roll)
  for(const [key,normal,english] of [['silverdemon','升官发财','Rank and riches'],['glintile','前程似锦','A bright future']]){
    const {step,wishes,el,en}=rehearse()
    const before=random.mock.callCount()
    roll=.0999
    assert(wishes.hit(key))
    assert.equal(step(.13),'一发入魂')
    assert.equal(el.dataset.event,key)
    assert.equal(el.dataset.degree,'grand')
    assert(!wishes.hit(key),'one contact cannot count twice')
    en()
    assert.equal(step(1.1),'Jackpot in one shot!')
    en(false)
    assert.equal(step(.38),'一发入魂')
    assert.equal(random.mock.callCount(),before+1)
    assert.equal(step(.02),'')
    assert.equal(step(5),'')
    roll=.1
    assert(wishes.hit(key))
    assert.equal(step(.12),normal)
    en()
    assert.equal(step(1.49),english)
    assert.equal(step(.02),'')
    assert.equal(random.mock.callCount(),before+2)
  }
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
  for(const key of ['drop','jump','slide','gallery','vault','miss','turn','raise','play','lower14','lower0',
    'enter','kick','dodge','lantern','carp','camellia','won','lost','leave','full']){
    const one=rehearse()
    assert(!one.wishes.hit(key))
    assert(one.wishes.say(key))
    assert(one.step(.1))
    assert(!['一发入魂','十连九金'].includes(one.step(.1)),key)
  }
  assert.equal(random.mock.callCount(),0,'ordinary events never enter the draw')
})

test('nine golds is a single completion draw, never a pickup, loss, return or partial collection',t=>{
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
      assert.equal(claim,'十连九金')
      assert.equal(wishes.showing,'won')
      en()
      assert.equal(step(.2),'Nine golds in ten pulls!')
      en(false)
      assert.equal(step(.8),'十连九金')
      assert.equal(step(.63),'')
      assert.equal(step(3),'')
    }else assert.notEqual(claim,'十连九金')
    crossing.wet=false;crossing.result=status
    const returned=step(.2)
    assert.equal(returned,status==='lost'?'东山再起':status==='won'?'满载而归':'出入平安')
    assert.equal(random.mock.callCount(),before+Number(complete))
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

test('the first drop yields to the playable jump lane and never reappears in flight',()=>{
  for(const [platform,x] of [['east4',7.23],['west4',-7.23],['floor',1.87]]){
    const {step,sim,player,wishes}=rehearse()
    Object.assign(player,{platform,x:9.1})
    sim.started=true
    sim.events.push({type:'drop'})
    assert.equal(step(.1),'喜从天降')
    player.x=x
    assert.equal(step(.12),'')
    player.grounded=false
    assert.equal(step(.04),'')
    assert(wishes.say('silverdemon'))
    player.grounded=true
    assert.equal(step(.13),'升官发财')
  }
})
