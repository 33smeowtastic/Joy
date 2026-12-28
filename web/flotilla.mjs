// The three vessels are buoyed by the rising stream. Working in the room's
// frame keeps their gravity response consistent with the stave and cat solver.
const clamp = (n,r) => Math.min(r,Math.max(-r,n));

function animateFill(body,rest) {
  const skins = [];
  for (const child of body.children) {
    if(!['Return.Wine','Return.Surface','Return.Pearl'].includes(child.material?.name)) continue;
    const g = child.geometry, pos = g.attributes.position, rim = [];
    for (let i=0;i<pos.count;i++) {
      const x=pos.getX(i),y=pos.getY(i);
      if(y>-.233) rim.push([i,x,y+x*Math.tan(rest),pos.getZ(i)]);
    }
    skins.push({g,pos,rim});
  }
  return (tilt,t,energy)=>{
    const slope = Math.tan(clamp(tilt,.469));
    for (const {g,pos,rim} of skins) {
      for(const [i,x,h,z] of rim)
        pos.setY(i,h+slope*x+energy*.008*Math.sin(z*12+t*7+x*3));
      pos.needsUpdate = true;
      g.computeVertexNormals();
    }
  };
}

export function createFlotilla(root) {
  const vessels=['Joy_ReturnVat','Joy_ReturnBell','Joy_ReturnTun'].map((key,i)=>{
    const body = root.getObjectByName(key);
    const rest = body.rotation.z;
    const lid = body.getObjectByName(key+'_Lid');
    const sight = body.getObjectByName(key+'_Level');
    const pearls = body.getObjectByName(key+'_Pearls');
    body.traverse(o=>{ if(o.isMesh) o.castShadow=false; });
    return {body,rest,home:body.position.clone(),lid,sight,pearls,rate:[.81,1.07,.66][i],
      fill:lid?animateFill(body,rest):null,phase:[.18,2.1,4.68][i],
      swing:0,omega:0,level:0,wave:0};
  });
  let t = 0;
  return function update(dt,sim) {
    const angle = sim.angle, slosh = sim.slosh, gravitySpeed = sim.omega;
    const motion = sim.reduced?.19:1;
    const elapsed = Math.min(.15,Math.max(dt,0));
    t+=elapsed*motion;
    for (const v of vessels) {
      const {body,rest,home,lid,sight,pearls,rate,phase,fill} = v;
      const a = t*rate+phase;
      const force = motion*.061*Math.sin(a*1.27)-angle*.45-gravitySpeed*.14;
      for(let left=elapsed;left>1e-9;) {
        const h = Math.min(left,1/120);
        v.omega += h*(rate*16*(force-v.swing)-2.8*v.omega);
        v.swing = clamp(v.swing + h*v.omega,.166);
        // The first short pressure pulse excites the liquid before the lid.
        v.wave += h*(35*rate*(-angle-v.level)-3.26*v.wave-1.86*gravitySpeed-.69*v.omega);
        v.level = clamp(v.level+h*v.wave,.207);
        left -= h;
      }
      body.rotation.z = rest + v.swing;
      body.position.set(home.x+motion*.066*Math.cos(a*.8)-angle*.31,
        home.y+motion*.103*Math.sin(a)+clamp(.123*gravitySpeed,.041),
        home.z+.055*motion*Math.cos(a*.61));
      if (sight) sight.rotation.z = v.level-body.rotation.z;
      if (lid) {
        lid.rotation.y=.24*Math.sin(.53*a)+.63*v.swing;
        fill(v.level-body.rotation.z,a,slosh);
      }
      pearls.position.y=.089*motion*Math.sin(a*2.46);
      pearls.rotation.y=.25*Math.sin(a*1.7);
    }
  };
}
