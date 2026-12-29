import * as T from 'three'

// The octagonal offcuts, brass eyes and cord are part of the room. Only
// the chalk is redrawn on a language change. No coloured screen behind it.
const chalk='"Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif'
const latin='Manrope,"Noto Sans SC",Arial,sans-serif'
const lettering={
  CrownNotice:{
    zh:[['建设中',98,135],['敬请期待',230,100],['Coming soon',342,75]],
    en:[['Under',91,115],['construction',218,102],['Coming soon',342,77]]
  },
  AmberNotice:{
    zh:[['魔法门',98,135],['建设中',230,100],['Coming soon',342,75]],
    en:[['Magic Gate',91,115],['Under construction',218,102],['Coming soon',342,77]]
  }
}

function paint(ctx,[line,y,size],i,backlit){
  const cjk=line.charCodeAt(0)>255
  const face=cjk?chalk:latin
  const width=i===0?535:693 // clear the knots at the upper corners
  const weight=i===2?400:500
  ctx.font=weight+' '+size+'px '+face
  const fit=Math.min(1,width/ctx.measureText(line).width)
  if(fit<1)ctx.font=weight+' '+Math.floor(size*fit)+'px '+face
  const box=ctx.measureText(line)
  const baseline=y+(box.actualBoundingBoxAscent-box.actualBoundingBoxDescent)/2
  // The moving light on the gate spills across the lower edge. Leave a
  // hairline of dark wood around the strokes, including the small caption.
  if(backlit){
    ctx.strokeStyle='rgba(48,20,10,.83)'
    ctx.lineWidth=10
    ctx.strokeText(line,384,baseline)
  }
  ctx.fillStyle=i===2?'#ebc180':'#f9ebc7'
  ctx.fillText(line,384,baseline)
  // At game distance a very fine chalk stroke keeps thin counters open.
  ctx.strokeStyle=ctx.fillStyle
  ctx.lineWidth=i===2?1:2.25
  ctx.strokeText(line,384,baseline)
}

export function inscribe(root){
  const leaves=[]
  for(const [name,copy] of Object.entries(lettering)){
    const board=root.getObjectByName(name)
    if(!board)continue
    const canvas=document.createElement('canvas')
    canvas.width=768;canvas.height=416
    const ctx=canvas.getContext('2d'),map=new T.CanvasTexture(canvas)
    ctx.textAlign='center'
    ctx.lineJoin='round'
    map.colorSpace=T.SRGBColorSpace
    map.anisotropy=4
    const ink=new T.Mesh(new T.PlaneGeometry(1.096,.594),
      new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,opacity:.955,toneMapped:false}))
    ink.name=name+'Inlay'
    ink.position.z=.026
    board.add(ink)
    leaves.push(()=>{
      const english=document.documentElement.lang==='en'
      const lines=english?copy.en:copy.zh
      const heading=name==='CrownNotice'&&!english?1:2
      board.userData.lines=lines.map(s=>s[0])
      board.userData.inscription=board.userData.lines.slice(0,heading).join(english?' ':'')
      ctx.clearRect(0,0,canvas.width,canvas.height)
      lines.forEach((line,i)=>paint(ctx,line,i,name==='AmberNotice'))
      map.needsUpdate=true
    })
  }
  const refresh=()=>leaves.forEach(render=>render())
  refresh()
  return refresh
}
