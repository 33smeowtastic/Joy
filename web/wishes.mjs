import {jumpHint} from './membrane.mjs'

// Wishes belong to finished actions. The room clock stops in menus and when
// hidden, so a flourish cannot expire behind the settings sheet.
// A swim clue and the greeting share one line. Reveal them at the same
// point in the gesture so a one-frame clue cannot precede the greeting.
export const wishCue=.8
const handWishes=[
  ['心心相印','Two hearts, one love'],
  ['恭贺新禧','Happy New Year'],
  ['白头偕老','Grow old together']
]
const single=['单抽出金','Gold on your first pull!']
const handful=['十连九金','Nine golds in ten pulls!']
// Free spins store no stakes, balance or value.
// Match the five physical stops in studio/wishreel.py. A pair wins
// over the centre reel. Three of a kind still carries its own symbol.
const reelWishes=[
  ['多籽多福','Seeds of good fortune'],
  ['金铃报喜','Bells bring good news'],
  ['硕果累累','May your work bear fruit'],
  ['福满金杯','A cup full of blessings'],
  ['六六大顺','Smooth sailing ahead']
]
const wallLines={
  first:['一发入魂','First try!'],
  bull:['十全十美','A perfect ten!'],
  dart:['百发百中','Right on target!'],
  high:['偏高 · 鸿运当头','High · Luck is in the air!'],
  low:['偏低 · 步步登高','Low · Onwards and up!']
}
const wallBeat=.33
export const wallResult=key=>key==='bull'||key==='dart'||key==='dartMiss'
const toasts={
  jump:['一跃千里','Leap to new heights',1],
  gallery:['步步高升','Ever higher',2],
  slide:['一路顺风','Fair winds',1],
  vault:['一飞冲天','The sky is yours',3],
  chest:['金玉满堂','A house full of treasures',5],
  tree:['财源滚滚','May fortune pour in',5],
  harvest:['落袋为安','Fortune in your pocket',5],
  turn:['时来运转','Fortune turns',3],
  silverdemon:['升官发财','Rank and riches',5],
  glintile:['前程似锦','A bright future',5],
  raise:['扶摇直上','Onwards and upwards',3],
  miss:['好事将近','Good things await',2],
  play:['旗开得胜','Victory awaits',4],
  lower14:['四季平安','Peace in every season',2],
  lower0:['一路生花','May your path bloom',2],
  enter:['如鱼得水','In your element',3],
  kick:['乘风破浪','Ride the waves',1],
  dodge:['逢凶化吉','Luck on your side',2],
  lantern:['福星高照','Lucky stars above',4],
  carp:['年年有余','Abundance every year',4],
  camellia:['花开富贵','Fortune in bloom',4],
  won:['三喜临门','Threefold joy',5],
  lost:['东山再起','Rise again',4],
  leave:['出入平安','Safe travels',3],
  full:['满载而归','A bountiful return',4]
}
const keepsakes=['lantern','carp','camellia']
const smooth=v=>{v=Math.min(1,Math.max(0,v));return v*v*(3-2*v)}

export function createWishes(room,el,t){
  const {sim,view,crossing,dive}=room
  const seen=new Map(),contacts=new WeakSet(),label=el.firstElementChild
  let now=0,current=null,level=sim.player.y,wasGrounded=sim.player.grounded
  let wet=crossing.wet,sliding=false,lastKick=0,health=3,phase='',finalAt=0
  let found=0,home=sim.player.platform,lastClasp=0
  const waiting=[]
  function say(key){return accept(key)}
  // Other prizes keep the inscription of the actual object. A failed
  // toss and a sharp miss on the outer frame do not earn a draw.
  function hit(id){return (id==='silverdemon'||id==='glintile')&&accept(id)}
  function dart(rings,contact,{first=false,miss}={}){
    if(!Number.isInteger(rings)||rings<0||rings>10)return false
    if(!rings&&miss!=='low'&&miss!=='high')return false
    // Flight times vary with force. Two separate coins can land much
    // closer together than the input delay. Deduplicate by impact, not time.
    if(!contact||typeof contact!=='object'||contacts.has(contact))return false
    contacts.add(contact)
    if(!rings)return accept('dartMiss',null,wallLines[miss])
    const key=rings===10?'bull':'dart'
    const line=wallLines[first?'first':key]
    return accept(key,null,[rings+' 环 · '+line[0],rings+' '+(rings===1?'pt':'pts')+' · '+line[1]],contact)
  }
  function harvest(count){return count>0&&accept('harvest',count>=10?handful:null)}
  function chest(){return accept('chest',single)}
  function spin(symbol,matches){
    if(!Number.isInteger(symbol)||!reelWishes[symbol]||![1,2,3].includes(matches))return false
    return accept('slot',null,reelWishes[symbol])
  }
  function accept(key,alternate,inscription,contact=null){
    const hands=key==='hands'
    const reel=key==='slot'&&inscription
    const wall=wallResult(key)
    if(wall&&!inscription)return false
    if(!hands&&!reel&&!wall&&!Object.hasOwn(toasts,key))return false
    if(hands&&(!room.actors?.friend?.count||room.actors.friend.count===lastClasp||current?.key==='hands'))return false
    const rank=hands||reel||wall?5:toasts[key][2]
    const interval=wall?0:rank<=1?12:rank<3?6.5:rank===3?2.4:.28
    if(now-(seen.get(key)??-20)<interval)return false
    if(current&&(rank<current.rank||rank<=2&&now-current.start<.98))return false
    const length=rank>=5?1.62:rank>=3?1.36:1.02
    // Sample once, after the ordinary cooldown and priority checks. Both
    // languages stay together across menu changes. Neither adds a toast.
    const words=hands?handWishes[Math.floor(Math.random()*handWishes.length)]:
      alternate&&Math.random()<.10?alternate:inscription||toasts[key]
    if(hands)lastClasp=room.actors.friend.count
    const wish={key,rank,start:now,length,words,contact}
    // Two coins can arrive in the very same frame. Only the words wait,
    // never the contact, confetti, or controls. A different scene/action
    // must not inherit an old score.
    if(wall&&wallResult(current?.key)&&(waiting.length||now-current.start<wallBeat)){
      waiting.push(wish)
    }else{
      waiting.length=0
      current=wish
    }
    seen.set(key,now)
    return true
  }
  function inWine(){
    const {game,player}=dive
    const next=game.enemy.phase,hit=game.hp<health
    if(!wet){
      current=null
      phase='';found=lastKick=finalAt=0;health=3
      say('enter')
    }
    if(game.status==='lost'){
      finalAt=0;current=null
      return
    }
    if(next==='recover'&&phase==='rush'&&!hit)say('dodge')
    if(player.kick>lastKick&&player.kick>.4)say('kick')
    if(hit&&current?.rank<=2)current=null
    lastKick=player.kick;phase=next;health=game.hp
    for(let i=0;i<3;i++){
      if(!game.caught[i]||(found&(1<<i)))continue
      found|=1<<i
      say(keepsakes[i])
      if(found===7)finalAt=now+1.36
    }
    if(finalAt&&now>=finalAt&&game.status==='won'&&found===7&&game.caught.every(Boolean)){
      finalAt=0
      say('won')
    }
  }
  function inHall(destination){
    const p=sim.player
    if(wet){
      current=null
      say(crossing.result==='lost'?'lost':crossing.result==='won'?'full':'leave')
      level=p.y
    }
    // A nearby door is a choice. Its toast is issued only by the confirmed
    // inter-site transfer, never by proximity, stopping, or a locked gate.
    if(destination?.gift){
      if(current?.rank<=2)current=null
      return
    }
    if(destination?.outer||destination?.key==='hands'&&room.actors?.friend?.active)return
    for(const ev of sim.events){
      // The opening drop belongs to the room and its sound, never to a toast.
      if(ev.type==='vault')say('vault')
      else if(ev.type==='jump'&&!sim.route)say('jump')
    }
    if(!sliding&&p.sliding&&!p.braced)say('slide')
    if(p.grounded){
      if(!wasGrounded&&p.y>level+.54&&p.platform!==home)say('gallery')
      level=p.y;home=p.platform
    }
    wasGrounded=p.grounded;sliding=p.sliding
  }
  function update(dt,destination){
    now+=dt
    if(crossing.wet||crossing.locked)waiting.length=0
    if(waiting.length&&(!current||now-current.start>=wallBeat)){
      current=waiting.shift()
      current.start=now-Math.min(.115,dt)
    }
    if(current&&now-current.start>=current.length)current=null
    // The player can aim again while the preceding coin is still airborne.
    // Give the contact a readable beat before yielding to the next throw.
    const scoring=wallResult(current?.key)
    if(scoring&&(view.drawHeld||view.aim||view.pendingShot)&&now-current.start>.53)current=null
    if(crossing.wet)inWine()
    else inHall(destination)
    wet=crossing.wet
    // Gameplay messages, the crosshair and the anise's warning take priority.
    // The upper lip passes quickly under a walking character. Yield to
    // the jump command the instant it works, and do not replay a toast
    // about a past step on the way down.
    if(!wet&&current?.rank<=2&&!view.wide&&!view.aim&&!room.rig?.busy&&!room.rig?.ready&&jumpHint(sim.player))
      current=null
    const danger=wet&&(dive.bruise>.01||['warn','rush'].includes(phase))
    const wait=crossing.film<wishCue||(!scoring&&(view.drawHeld||view.aim))||view.intro<2.86&&!sim.started
    if(!current||danger||wait||crossing.locked){
      if(!el.hidden)el.hidden=true
      return
    }
    const {start,length,key,rank,words}=current
    const age=now-start,fade=smooth(age/.115)*smooth((length-age)/.31)
    const still=sim.reduced||view.calm
    const rise=still?0:5*(1-smooth(age/.29))-3*(1-smooth((length-age)/.31))
    const line=t(words[0],words[1])
    if(label.textContent!==line||el.dataset.event!==key){
      label.textContent=line
      el.dataset.event=key
      el.dataset.degree=rank>=4?'grand':'small'
      el.dataset.rail=String(['turn','raise','silverdemon','glintile'].includes(key))
    }
    const atCounter=(wallResult(key)||['chest','tree','harvest','slot'].includes(key))&&sim.player.grounded&&
      ['west4','east4','west2','east2'].includes(sim.player.platform)&&Math.abs(sim.player.vx)<.15
    const position=String(atCounter)
    if(el.dataset.counter!==position)el.dataset.counter=position
    el.style.opacity=fade.toFixed(3)
    el.style.transform='translate(-50%,calc(-50% + '+rise.toFixed(2)+'px))'
    el.hidden=false
  }
  return {say,hit,dart,harvest,chest,spin,update,clear(){waiting.length=0;current=null;el.hidden=true},
    get ringContact(){return el.hidden?null:current?.contact??null},
    get showing(){return !el.hidden&&current?current.key:''}}
}
