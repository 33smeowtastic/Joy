import {MathUtils} from 'three'
const {clamp,smootherstep,lerp}=MathUtils
const {sin,cos,abs}=Math
export const linkLength=12.932-9.81
const pivotNames=['JoySuspensionWest','JoySuspensionEast','JoySuspensionRear']

// Each load has its own centre of mass, bearing resistance and mechanical
// stop. Gravity alone does not accelerate the heavier samplers any faster.
function pendulum(length,mass,friction,stop,y) {
  return {length,y,loss:friction/(mass*length*length),stop,angle:0,omega:0}
}
function integrate(body,dt,bank,alpha) {
  const {length:l,loss,stop,y,angle,omega}=body
  // In room space the angular acceleration of the beam drives its moving
  // eye. The rotary damper absorbs part of that impulse at the top clevis.
  const driver=alpha*(y/l-1)*.31
  const acceleration=driver-9.81/l*sin(angle+bank)-loss*omega
  body.omega+=dt*acceleration
  body.angle+=dt*body.omega
  if(abs(body.angle)>stop){
    body.angle=clamp(body.angle,-stop,stop)
    body.omega*=-.17
  }
  return acceleration
}

// Continue the foreground cutaway used for the original crystal lip.
// When the eye is coming through the mouth, peel the near half of the
// outer race back to its two trunnions. Use room Z so the cut stays at
// the bearings while the five cleats turn. The original pentagon and
// every rear fitting retain their full geometry, lighting and depth.
function nearRace(table,stop){
  table.traverse(o=>{
    if(!o.isMesh)return
    const finish=o.material,metal=finish.clone()
    metal.customProgramCacheKey=()=>finish.customProgramCacheKey()+'-open-shoe'
    metal.onBeforeCompile=(shader,device)=>{
      finish.onBeforeCompile(shader,device)
      shader.uniforms.raceStop=stop
      shader.vertexShader='varying float raceZ;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        raceZ=(modelMatrix*vec4(transformed,1.)).z;
      `)
      shader.fragmentShader='varying float raceZ; uniform float raceStop;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
        #include <clipping_planes_fragment>
        if(raceZ>raceStop)discard;
      `)
    }
    o.material=metal
  })
}

export function createSwing(root,{native=false}={}){
  const get=name=>root?.getObjectByName(name)
  const vat=get('Crystal'),wine=get('Must'),table=get('JoySpindle'),race=get('JoyCarrier')
  const rods=pivotNames.map(get)
  const stop={value:3}
  if(table&&vat&&!native){
    // The small moving shoe on the near side shares the brass lip's
    // foreground cutaway, and can never obscure a passing swimmer.
    nearRace(table,stop)
    vat.attach(table)
  }
  const main=pendulum(linkLength,183,2080,.148,12.932)
  const loads=[
    ['Ruby',1.91,1.67,4.52,4.225],['Gill',1.413,.42,1.02,3.56],
    ['GillHigh',1.274,.49,.89,7.754],['Amber',2.012,1.36,3.63,7.766]
  ].map(([name,length,mass,damping,y])=>({
    body:pendulum(length,mass,damping,.281/length,y),node:get('JoySampler'+name)
  }))
  const state={x:0,y:0,vx:0,tilt:0,liquid:0,loads}
  let lastTime=0,lastBank=0,lastSpeed=0,release=1,wave=0,waveSpeed=0
  return function swing(dt,sim,spin){
    const p=sim.player
    if(sim.time<lastTime){
      for(const {body} of loads)body.angle=body.omega=0
      wave=waveSpeed=lastBank=lastSpeed=main.angle=main.omega=state.x=0
      release=1
    }
    // Synchronise to the same 120 Hz time already advanced by the floor.
    // An empty render tick cannot add an extra impulse or decay the load.
    const elapsed=clamp(sim.time-lastTime,0,.125)
    lastTime=sim.time
    const alpha=elapsed?clamp((sim.omega-lastSpeed)/elapsed,-3.2,3.2):0
    const steps=Math.max(1,Math.round(120*elapsed)),h=elapsed/steps
    for(let i=1;i<=steps;i++){
      const bank=lerp(lastBank,sim.angle,(i-.5)/steps)
      const a=integrate(main,h,bank,alpha)
      // Extra slope from acceleration of the translated seat. The cellar's
      // main fluid mode already contains bank and table angular acceleration.
      const ax=linkLength*(cos(main.angle)*a-sin(main.angle)*main.omega**2)
      waveSpeed+=h*(-18.2*wave-4.74*waveSpeed-1.46*ax)
      wave+=h*waveSpeed
      for(const {body} of loads)integrate(body,h,bank,alpha)
    }
    lastBank=sim.angle;lastSpeed=sim.omega
    // Engage the centre detent progressively across the final metres of
    // either gallery. The actual jump, strike, swim and release all use the
    // unchanged aperture, so no virtual shift is ever applied to the cat.
    const proximity=(1-smootherstep(abs(p.x),7.62,11.66))*smootherstep(p.y,4.68,8.01)
    const crossing=sim.route==='rim'||sim.route==='out'||sim.contact
    release=crossing?0:Math.min(1,release+elapsed/.92)
    const open=crossing?(1-smootherstep(abs(p.x),3.81,5.72))*smootherstep(p.y,4.88,7.51):0
    stop.value=lerp(2.682,-.58,open)
    const travel=(1-proximity)*smootherstep(release,0,1)
    state.tilt=travel?main.angle*travel:0
    state.liquid=clamp(sim.liquid+travel*clamp(wave,-.061,.061),-.26,.26)
    const x=linkLength*sin(state.tilt),y=linkLength*(1-cos(state.tilt))
    state.vx=dt>0?clamp((x-state.x)/dt,-1.45,1.45):0
    state.x=x;state.y=y
    if(race)race.position.set(x,y,0)
    for(const arm of rods)if(arm)arm.rotation.z=state.tilt
    if(vat)vat.position.set(x,8.16+y,-1)
    if(wine){
      wine.position.copy(vat.position)
      wine.rotation.y=spin
    }
    if(native&&table){
      table.position.copy(vat.position)
      table.rotation.y=spin
    }
    for(const {body,node} of loads)if(node)node.rotation.z=body.angle
    sim.membrane?.place(x,y)
    sim.cradle=state
    return state
  }
}
