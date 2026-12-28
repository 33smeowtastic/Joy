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
const bullseye=['一发入魂','Jackpot in one shot!']
const fullSet=['十连九金','Nine golds in ten pulls!']
const toasts={
  drop:['喜从天降','A stroke of luck',1],
  jump:['一跃千里','Leap to new heights',1],
  gallery:['步步高升','Ever higher',2],
  slide:['一路顺风','Fair winds',1],
  vault:['一飞冲天','The sky is yours',3],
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
  const seen=new Map(),label=el.firstElementChild
  let now=0,current=null,level=sim.player.y,wasGrounded=sim.player.grounded
  let wet=crossing.wet,sliding=false,lastKick=0,health=3,phase='',finalAt=0
  let found=0,home=sim.player.platform,lastClasp=0
  function say(key){return accept(key)}
  // Only the bow's successful rig.hit callback can enter the bonus draw.
  function hit(id){return (id==='silverdemon'||id==='glintile')&&accept(id,bullseye)}
  function accept(key,alternate){
    const hands=key==='hands'
    if(!hands&&!Object.hasOwn(toasts,key))return false
    if(hands&&(!room.actors?.friend?.count||room.actors.friend.count===lastClasp||current?.key==='hands'))return false
    const rank=hands?5:toasts[key][2]
    const interval=rank<=1?12:rank<3?6.5:rank===3?2.4:.28
    if(now-(seen.get(key)??-20)<interval)return false
    if(current&&(rank<current.rank||rank<=2&&now-current.start<.98))return false
    const length=rank>=5?1.62:rank>=3?1.36:1.02
    // Sample once, after the ordinary cooldown and priority checks. Both
    // languages stay together across menu changes. Neither adds a toast.
    const words=hands?handWishes[Math.floor(Math.random()*handWishes.length)]:
      alternate&&Math.random()<.10?alternate:toasts[key]
    if(hands)lastClasp=room.actors.friend.count
    current={key,rank,start:now,length,words}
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
      accept('won',fullSet)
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
    if(destination?.outer||destination?.key==='hands'&&room.actors?.friend?.active)return
    for(const ev of sim.events){
      if(ev.type==='drop'||ev.type==='vault')say(ev.type)
      else if(ev.type==='jump'&&!sim.route)say('jump')
    }
    if(!sliding&&p.sliding)say('slide')
    if(p.grounded){
      if(!wasGrounded&&p.y>level+.54&&p.platform!==home)say('gallery')
      level=p.y;home=p.platform
    }
    wasGrounded=p.grounded;sliding=p.sliding
  }
  function update(dt,destination){
    now+=dt
    if(current&&now-current.start>=current.length)current=null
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
    const wait=crossing.film<wishCue||view.aim||view.intro<2.86&&!sim.started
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
    el.style.opacity=fade.toFixed(3)
    el.style.transform='translate(-50%,calc(-50% + '+rise.toFixed(2)+'px))'
    el.hidden=false
  }
  return {say,hit,update,clear(){current=null;el.hidden=true},get showing(){return !el.hidden&&current?current.key:''}}
}
