// A measuring diagram. The integrator owns all positions, rotations and contacts.
import {platforms} from '../web/dynamics.mjs'
import {datum,rimHeight} from '../web/membrane.mjs'

const gold='#EBBC63',pale='#DFBD7B',signal='#BFF55C',white='#F0F0F0',ink='#141414'
const circle=Math.PI*2
export function drawSection(canvas,sim){
  const ctx=canvas.getContext('2d')
  const width=Math.round(canvas.clientWidth*Math.min(devicePixelRatio,2))
  if(!width)return
  if(width!==canvas.width){
    canvas.width=width
    canvas.height=Math.round(width*.6)
  }
  const scale=width/30
  const thin=Math.max(.027,1.1/scale)
  function line(color,weight,...points){
    ctx.beginPath()
    for(const point of points)ctx.lineTo(...point)
    ctx.strokeStyle=color
    ctx.lineWidth=weight
    ctx.stroke()
  }
  function disk(x,y,r,fill,edge,weight=thin){
    ctx.beginPath()
    ctx.arc(x,y,r,0,circle)
    if(fill){ctx.fillStyle=fill;ctx.fill()}
    if(edge){ctx.strokeStyle=edge;ctx.lineWidth=weight;ctx.stroke()}
  }
  function path(points,color,edge,weight=thin){
    ctx.beginPath()
    for(const point of points)ctx.lineTo(...point)
    ctx.closePath()
    if(color){ctx.fillStyle=color;ctx.fill()}
    if(edge){ctx.strokeStyle=edge;ctx.lineWidth=weight;ctx.stroke()}
  }
  function cell(x,y,angle,draw){
    ctx.save()
    ctx.translate(x,y)
    ctx.rotate(angle)
    draw()
    ctx.restore()
  }
  ctx.setTransform(scale,0,0,-scale,width/2,scale*15)
  ctx.fillStyle=ink
  ctx.fillRect(-15,-3,30,18)
  ctx.lineJoin='round'
  // Earth frame, including a fixed level line across the whole apparatus.
  for(let x=-14;x<=14;x+=1){
    line(x%5?'#202020':'#2E2E2E',thin, [x,-2.4],[x,14.4])
    for(const y of [-2.5,14.5])line('#686868',thin,[x,y],[x,y+(y<0?1:-1)*(x%5 ? .12 : .27)])
  }
  for(let y=-2;y<=14;y++)line(y%5?'#202020':'#2E2E2E',thin,[-14.4,y],[14.4,y])
  ctx.setLineDash([.13,.18])
  line('#777777',thin,[-14.6,0],[14.6,0])
  line('#595959',thin,[0,-2.3],[0,14.4])
  ctx.setLineDash([])

  cell(0,sim.heave,sim.angle,()=>{
    for(const sign of [-1,1]){
      const x=sign*12.62
      line('#656565',.11,[x,0],[x,13.64],[sign*6.7,13.64])
      line('#494949',thin,[x-sign*.21,.24],[x-sign*.21,13.35],[sign*6.7,13.35])
      for(const y of [0,8.41,13.6])disk(x,y,.15,ink,pale)
      line('#555555',thin,[x,11.97],[x-sign*1.56,13.6])
    }
    for(const deck of platforms){
      const {min,max,y,kind}=deck
      const t=kind==='floor' ? .33 : kind==='gallery' ? .23 : .13
      path([[min,y],[max,y],[max-.13,y-t],[min+.13,y-t]],'#292827',pale,thin)
      for(let x=min+.29;x<max-.2;x+=.46)line('#827560',thin,[x,y-.035],[x-.08,y-t+.019])
      if(kind==='gallery'){
        const end=min<0?max:min,sign=Math.sign(end)
        line('#747474',thin,[end,y-t],[end+sign*.94,y-t-.55],[end+sign*1.55,y-t])
        disk(end+sign*.94,y-t-.55,.07,pale)
      }
    }
    for(const s of sim.swings){
      cell(s.x,s.y,s.roll,()=>{
        const y=-s.length
        line(pale,thin,[0,0],[0,y])
        disk(0,0,.082,pale)
        if(s.kind==='lamp'){
          path([[0,y+.28],[.2,y+.12],[.14,y-.18],[0,y-.28],[-.14,y-.18],[-.2,y+.12]],'#463620',gold)
          disk(0,y,.088,'#FFF1C8')
        }else{
          path([[-.29,y-.11],[-.16,y+.04],[-.12,y+.26],[.12,y+.26],[.16,y+.04],[.29,y-.11]],ink,pale)
          disk(0,y-.18,.06,gold)
        }
      })
    }
    // Orthographic section through the open vessel. The outer ticks mark
    // frame rotation. The wine follows the integrator's independent angle.
    cell(0,datum,0,()=>{
      const h=rimHeight-datum,r=2*h*Math.cos(Math.PI/10)
      const section=[[-r,h],[r,h],[r,-h],[0,-3.86],[-r,-h]]
      disk(0,0,4.12,null,'#3B3B3B')
      for(let i=0;i<60;i++){
        const a=i*circle/60
        cell(0,0,a,()=>line(i%5?'#5B5B5B':pale,thin,[0,4.13],[0,i%5?4.23:4.39]))
      }
      path(section,'#1E1E1E')
      ctx.save()
      ctx.clip()
      cell(0,0,sim.liquid,()=>{
        const wine=ctx.createLinearGradient(0,-3.9,0,0)
        wine.addColorStop(0,'#381621')
        wine.addColorStop(1,'#982943')
        ctx.fillStyle=wine
        ctx.fillRect(-6,-6,12,6)
        for(let j=0;j<12;j++){
          const w=1.6-j*.078,u=-.29*j-.2
          line('#FFFFFF28',thin,[-w,u],[w,u])
        }
        line(gold,thin*1.9,[-6,0],[6,0])
      })
      ctx.restore()
      line(pale,thin*1.6,...section.slice(1),section[0])
      for(const sign of [-1,1]){
        line('#DFBD7B88',thin,[sign*r,h],[0,-h],[sign*r,-h])
        disk(sign*r,h,.09,gold)
      }
      disk(0,0,.14,ink,white)
      line('#DFBD7B88',thin,[0,-3.86],[0,-4.88])
      line(pale,thin,[-1,-4.88],[1,-4.88])
    })
    for(const b of sim.bodies){
      cell(b.x,b.y,b.roll,()=>{
        const r=b.r,h=b.height/2
        switch(b.kind){
          case 'barrel':
            disk(0,0,r,'#302B26',pale,thin*1.3)
            disk(0,0,r*.77,null,gold)
            for(const u of [-.16,0,.16])line(pale,thin,[u,-r*.66],[u,r*.66])
            disk(r*.39,r*.24,.054,gold)
            break
          case 'bottle':
            path([[-r,-h],[r,-h],[r,.2*h],[.045,h*.48],[.045,h],[-.045,h],[-.045,h*.48],[-r,.2*h]],'#672738',pale)
            line(gold,thin,[-r,0],[r,0])
            break
          case 'cup':
            path([[-r,h],[r,h],[.06,0],[-.06,0]],'#A84C48',pale)
            line(pale,thin,[0,0],[0,-h])
            line(pale,thin,[-r,-h],[r,-h])
            break
          case 'orange':
            disk(0,0,r,'#EE8F46')
            disk(0,r*.51,r*.31,white)
            break
          default:
            disk(0,0,r,pale)
            line(ink,thin*.56,[-r*.81,0],[r*.81,0])
        }
      })
    }
    // A tracked point and its projection onto the main deck.
    const p=sim.player
    if(p.y>.08){
      ctx.setLineDash([.12,.14])
      line(signal,thin,[p.x,0],[p.x,p.y])
      ctx.setLineDash([])
    }
    const y=p.y+(p.sliding ? .29 : .56)
    line(signal,thin*1.5,[p.x-.31,p.y],[p.x+.31,p.y])
    disk(p.x,y,.49,'#BFF55C16',signal,thin*1.5)
    disk(p.x,y,.275,signal)
    disk(p.x+.114*p.face,y+.032,.066,'#171A11')
  })
}
