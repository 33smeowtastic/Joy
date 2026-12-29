import {Vector3} from 'three'
import {minDraw} from './coin-arc.mjs'

// Sample just the departure until release. The dial, fading beads
// and coin centres are in CSS pixels, independent of 3D render resolution.
export function createAimGuide(canvas,room,toss){
  let ctx,showing=false
  const sample=new Vector3()
  const {project}=room
  const {PI,cos,sin,max,min}=Math
  const paper='#fff4d7',gold='#ebbc63',ink='rgba(30,9,13,.83)'
  const place=p=>project(p.x,p.y,p.z)
  const clamp=(n,a,b)=>max(a,min(b,n))
  function stroke(path,color,size){
    ctx.lineWidth=size;ctx.strokeStyle=color;ctx.stroke(path)
  }
  function line(x,y,u,v,color,w){
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v)
    ctx.strokeStyle=color;ctx.lineWidth=w;ctx.stroke()
  }
  function bead(x,y,r,c){
    ctx.beginPath();ctx.arc(x,y,r,0,2*PI)
    ctx.fillStyle=c;ctx.fill()
  }
  function rose(o,theta,r,charge,accent,scale=1){
    ctx.save();ctx.translate(o.x,o.y);ctx.rotate(theta);ctx.scale(scale,scale)
    const ring=new Path2D()
    ring.arc(0,0,r,-1.43,1.43)
    stroke(ring,ink,6);stroke(ring,'#dfbd7b',.9)
    for(let i=-8;i<=8;i++){
      const a=i*.1745,u=cos(a),v=sin(a),d=r+(i%4?3:6)
      line((r-3)*u,(r-3)*v,d*u,d*v,ink,3)
      line((r-3)*u,(r-3)*v,d*u,d*v,i?gold:accent,i%4?1:1.5)
    }
    const inner=new Path2D()
    inner.arc(0,0,r-6,-1.41*charge,1.41*charge)
    stroke(inner,ink,4.4);stroke(inner,accent,2.3)
    // A small, square-holed token travels the scale as the grip winds
    // up. No reticle, secondary end marker or automatic hit prediction.
    const a=1.41*(1-charge)
    const x=(r-6)*cos(a),y=(r-6)*sin(a)
    bead(x,y,7.7,ink);bead(x,y,6.2,accent)
    ctx.fillStyle=ink;ctx.fillRect(x-2.3,y-2.3,4.6,4.6)
    const pointer=new Path2D()
    pointer.moveTo(r+5,-4.7);pointer.lineTo(r+12,0);pointer.lineTo(r+5,4.7)
    stroke(pointer,ink,4.1);stroke(pointer,accent,1.7)
    ctx.restore()
  }
  function gauge(o,theta,arc,w,h,small,accent){
    const zoom=small?.88:1,len=148*zoom
    // Choose a free flank of the paw. Never cover the trajectory to a
    // low side pendant or the action cluster beside a portrait thumb.
    const left=cos(theta)>.22||cos(theta)>-.22&&o.x>w*.5
    let x=o.x+(left?-1:1)*(len*.5+57)
    let y=o.y-26
    if(x<len*.5+9||x>w-len*.5-9){
      x=clamp(o.x+(left?1:-1)*(len*.5+60),len*.5+10,w-len*.5-10)
      y=o.y+(sin(theta)<0?45:-54)
    }
    if(y>h-180&&w<700)y=o.y-(sin(theta)<-.85?2:1)*64
    if(arc.board){
      // The east bay turns the camera toward the wall. Keep both the cat
      // and the first part of a rising toss clear, even at arm's length.
      const p=room.sim.player,head=project(p.x,p.y+1,p.z)
      x=clamp(head.x-len*.2,len*.5+12,w-len*.5-12)
      y=head.y-37
    }
    y=clamp(y,72,h-50)
    ctx.save();ctx.translate(x,y);ctx.scale(zoom,zoom)
    const shade=ctx.createLinearGradient(-79,0,79,0)
    shade.addColorStop(0,'rgba(28,9,10,0)')
    shade.addColorStop(.15,'rgba(28,9,10,.85)')
    shade.addColorStop(.85,'rgba(28,9,10,.85)')
    shade.addColorStop(1,'rgba(28,9,10,0)')
    ctx.fillStyle=shade;ctx.fillRect(-79,-22,158,42)
    ctx.font='600 13px "DM Mono",Consolas,monospace'
    ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.fillStyle=paper
    ctx.fillText(Math.floor(100*arc.power+1e-7)+'%',-36,-7)
    ctx.fillText(Math.round(Math.atan2(-arc.y,Math.abs(arc.x))*180/PI)+'°',31,-7)
    bead(-5,-7,1.35,gold)
    line(-52,8,52,8,'#80634e',1)
    line(-52,8,-52+104*arc.power,8,accent,2.2)
    for(let i=0;i<=20;i++){
      const u=i/20,a=-52+104*u
      line(a,i%5?6.4:4.1,a,i%5?9.8:12,arc.power>=u?accent:'#dfbd7b',1)
    }
    const threshold=-52+104*minDraw
    line(threshold,2,threshold,14,arc.power<minDraw?'#ffba77':paper,1.65)
    ctx.restore()
  }
  function draw(){
    const arc=toss.guide||(toss.shot?.waiting?null:toss.shot?.path),impact=toss.impact
    if((!arc&&!impact)||room.crossing.wet){
      if(showing){canvas.hidden=true;showing=false}
      return
    }
    if(!showing){canvas.hidden=false;showing=true}
    const w=innerWidth,h=innerHeight
    const ratio=min(1.6,devicePixelRatio)
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
    }
    ctx??=canvas.getContext('2d')
    ctx.setTransform(ratio,0,0,ratio,0,0)
    ctx.clearRect(0,0,w,h)
    ctx.lineCap='round';ctx.lineJoin='round'
    const small=w<700||h<510
    if(toss.guide){
      const accent=arc.power<minDraw?'#ffba77':'#fff0bb'
      const o=place(arc.from),angle=Math.atan2(arc.y,arc.x)
      const axis=place(arc.launch)
      const px=max(1,Math.hypot(o.x-axis.x,o.y-axis.y)/2)
      const r=arc.board?(small?26:33):small?36:41
      let scale=1,limit=Infinity,bearing=angle
      if(arc.board){
        const last=place(arc.departure(Infinity,sample))
        limit=Math.hypot(last.x-o.x,last.y-o.y)
        scale=clamp(limit/(r+60),.68,1)
        if(arc.power>.025)bearing=Math.atan2(axis.y-o.y,axis.x-o.x)
      }
      rose(o,bearing,r,arc.power,accent,scale)
      gauge(o,angle,arc,w,h,small,accent)
      // Five marks fade into the air. The launch tangent and curvature
      // come from the live pull, never the position of a nearby ornament.
      let d=r+16
      const first=(r+12)*scale+9
      const spacing=clamp((limit-first)/4,6.4,(small?10.8:14)*(1+.36*arc.power))
      for(let i=0;i<5;i++){
        d+=(small?8.2:10.2)*(1+.66*arc.power)
        const pixels=arc.board?first+i*spacing:d
        if(pixels>limit+.01)break
        const p=place(arc.departure(pixels/px,sample))
        const size=(small?3.56:4.1)*(1-i*.184)
        ctx.globalAlpha=.96*(1-i*.223)
        bead(p.x,p.y,size+1.04,ink)
        bead(p.x,p.y,size,gold)
        bead(p.x-.46,p.y-.46,size*.69,paper)
      }
    }else if(toss.shot){
      // The real double-sided token and wake are drawn by the scene.
      // At the wide lens only, lay a fine halo *around* its actual rim.
      const flight=toss.shot,centre=flight.token.position
      const p=place(centre),side=place(sample.copy(centre).setX(centre.x+.093))
      const radius=Math.hypot(side.x-p.x,side.y-p.y)
      if(radius<7){
        const rim=new Path2D()
        rim.arc(p.x,p.y,max(4,radius+1),0,2*PI)
        stroke(rim,'rgba(255,191,66,.24)',3.4);stroke(rim,'#ffde8d',1.1)
      }
    }else if(impact){
      const p=place(impact.end),u=min(1,impact.age/.325)
      // Only an actual impact can throw these flecks.
      if(impact.scored){ctx.globalAlpha=1;return}
      for(let i=0;i<7;i++){
        const a=PI*(1.08+i*.14),travel=(i%2?21:33)*(1-(1-u)**2)
        ctx.globalAlpha=1-u
        bead(p.x+cos(a)*travel,p.y+sin(a)*travel+15*u*u,2.6-1.6*u,i%2?gold:paper)
      }
    }
    ctx.globalAlpha=1
  }
  return draw
}
