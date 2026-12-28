/**
 * The same invitation, gloved hand, face cues and planted boots as Chora
 * 1.0.1 under preview/ (duet.mjs, companions/greeting.mjs,
 * companions/motion.mjs, shots/cast/mantle.mjs and shots/cast/carry.mjs).
 * Joy supplies a flat, tilting deck and a closer side view. No second
 * passenger model, retarget or hidden idle animation.
 *
 * MIT License
 *
 * Copyright (c) 2026 Brothforge
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import {Vector3 as V, Quaternion as Q, Skeleton, MathUtils} from 'three'

const {smoothstep:S,lerp,clamp}=MathUtils
const scaleInChora=.87, spacing=.921, duration=6.8, unwind=.68
const yaw=a=>new Q().setFromAxisAngle(Y,a)
const pulse=(v,a,b,c,d)=>S(v,a,b)-S(v,c,d)


const P=o=>new V().setFromMatrixPosition(o.matrixWorld)
const R=o=>new Q().setFromRotationMatrix(o.matrixWorld)
const point=(a,b)=>new Q().setFromUnitVectors(a.normalize(),b.normalize())
const X=new V(1,0,0),Y=new V(0,1,0),Z=new V(0,0,1)
const turn=(axis,a)=>new Q().setFromAxisAngle(axis,a)
const half=new Q(0,1,0,0)
function rotate(o,rotation,mix=1){
  const local=R(o.parent).invert().multiply(rotation)
  o.quaternion.slerp(local,mix)
  o.updateMatrixWorld(true)
}

// Rotate the original links rather than translating the hand off its
// forearm. Approach over a softly bent elbow to avoid a pole reversal.
function offer({shoulder,elbow,palm},aim,pole,fingers,mix){
  if(!mix)return
  const a=P(shoulder),b=P(elbow),c=P(palm)
  const d=aim.clone().sub(a)
  const upper=a.distanceTo(b),lower=b.distanceTo(c)
  const r=clamp(d.length(),Math.abs(upper-lower)+.003,upper+lower-.001)
  const along=(upper*upper-lower*lower+r*r)/(2*r)
  const out=Math.sqrt(Math.max(0,upper*upper-along*along))
  d.normalize()
  const mid=d.clone().multiplyScalar(along).addScaledVector(pole.projectOnPlane(d).normalize(),out)
  const top=point(b.clone().sub(a),mid.clone()).multiply(R(shoulder))
  const fore=point(c.clone().sub(b),d.multiplyScalar(r).sub(mid)).multiply(R(elbow))
  // Blend link rotations locally. Interpolating both in world space
  // independently causes the elbow to lag behind a rotating upper arm.
  const aLocal=R(shoulder.parent).invert().multiply(top)
  const bLocal=top.clone().invert().multiply(fore)
  const cLocal=fore.clone().invert().multiply(fingers)
  shoulder.quaternion.slerp(aLocal,mix)
  elbow.quaternion.slerp(bLocal,mix)
  palm.quaternion.slerp(cLocal,mix)
  shoulder.updateMatrixWorld(true)
}

const gloveJoints=Array.from({length:20},(_,i)=>'digit'+(1+Math.floor(i/4))+'_'+(1+i%4)+'_-1')
const nestled=new Q(.4612,-.1217,.8604,-.1795).normalize()
const cushion=new V(.008,-.004,.004)
const hollow=new V(.082,-.157,-.042)

function stoop(body,prelude) {
  if(!prelude)return
  const {bend,t,answer,draw,nod}=prelude
  const {chest}=body
  const weight=bend*(.61+.018*Math.cos(2.6*t))
  rotate(chest,turn(Z,.26*bend-.062*answer*draw).multiply(turn(X,-weight))
    .multiply(turn(Y,answer*(.102*draw-.064*nod))).multiply(R(chest)))
}

// A4 gauntlet in the actual right-paw frame. The full palm datum on the
// earlier wardrobe misses the skin here and folds three digits into the cuff.
// Lead with a bent wrist, cradle on the middle joints, oppose with the thumb.
const cupAxis=turn(Z,-.32).multiply(turn(Y,.06)).multiply(turn(X,-.22))
const seat=new V(.061,-.174,-.035)
const restClasp=[
  [[-.2043,0,.30],.495,.32,.05],
  [[.08,0,.679],1.05,.34,.085],
  [[.02,0,.605],1.045,.46,.11],
  [[-.143,0,.275],.201,.171,.083],
  [[-.074,-.92,.042],[0,-.28,0],.14,.04]
].flat().map(row=>{
  const [x,y,z]=typeof row==='number'?[0,0,row]:row
  return turn(Z,z).multiply(turn(Y,y)).multiply(turn(X,x))
})
function cradle(body,cue,fingers,shut){
  const {w,t}=cue
  // On cancellation the fingertip release leads the retreating elbow.
  const answer=w?cue.answer/w:0
  const part=1-shut**12
  const frame=S(w,.2,.68)*answer*(S(t,1.11,2.26)-S(t,4.906,5.407))
  fingers.multiply(new Q().slerp(cupAxis,frame))
  for(let i=0;i<gloveJoints.length;i++){
    const lead=[.065,0,.014,.049,-.11][i>>2]+.012*(i%4)
    const curl=answer*S(w,.16+lead,.55+lead)*(S(t,1.75+lead,2.371+lead)-S(t,4.831-lead,5.26-lead))
    if(curl>0){
      const q=body[gloveJoints[i]].quaternion.slerp(restClasp[i],curl)
      if(i===16)q.premultiply(turn(Z,.27*part*curl))
      if(i===12)q.premultiply(turn(X,-.255*part*curl))
    }
  }
  return hollow.clone().lerp(seat,frame)
}

function greet(body,v,prelude,cat,scale) {
  if(!prelude)return
  const {t,clasp,answer,reach,invite,bend,look,catEyes,boneEyes,close,glove,
    dip,draw,nod,glance,reply,returnPull}=prelude
  const q=v.q.clone()
  if(cat)q.multiply(half)
  const inv=q.clone().invert()
  const local=p=>p.clone().sub(v.p).applyQuaternion(inv).multiplyScalar(1/scale)
  if(cat){
    const chest=body.chest
    chest.rotateX(answer*(.036-.035*draw-.056*dip+.057*nod))
    chest.rotateZ(answer*(.024*nod-.203*draw-.049*returnPull))
    chest.rotateY(answer*(.22+.108*draw+.081*nod))
    chest.updateMatrixWorld(true)
  }
  const partner=local(cat?boneEyes:catEyes)
  const {head}=body
  const sight=partner.sub(P(head)).normalize()
  const pitch=Math.asin(clamp(sight.y,-1,1))
  const forward=cat?1:-1
  const yaw=Math.atan2(forward*sight.x,forward*sight.z)
  const tilt=cat?-.093+.044*Math.sin(1.92*t)+.143*glance-.138*draw+.136*nod:
    .061*Math.sin(1.76*t)-.077*glance+.124*draw-.103*nod
  const nodding=cat?.23*glance+.072*dip-.115*draw+.119*reply-.064*returnPull:
    -.096*glance-.039*dip-.078*nod+.057*returnPull
  // With the lantern behind the guide, the little step towards the
  // audience leaves room to see both profiles as they bow to each other.
  const glanceYaw=prelude.side>0?(cat?-.354:.307):(cat?-.074:.062)
  const aim=turn(Y,clamp(yaw,cat?-.53:-.22,cat?.38:.979)+glanceYaw)
    .multiply(turn(X,-forward*clamp(pitch,cat?-.09:-.959,cat?.992:-.071)+nodding))
    .multiply(turn(Z,tilt))
  rotate(head,aim,look)
  const fingers=inv.clone().multiply(glove)
  if(cat){
    body.other.rotateX(answer*(.18+.215*draw-.077*dip+.095*nod+.065*Math.cos(2.28*t)))
    body.other.rotateZ(answer*(.135*draw-.095*nod))
    body.earL.rotateZ(-.116*look+.107*answer*Math.sin(3.42*t)-.201*answer*dip)
    body.earR.rotateZ(.082*look-.146*answer*Math.cos(3.42*t+.26)+.185*answer*reply)
    body.tail.rotateY(answer*(.42*Math.sin(2.81*t+.64)+.236*draw-.19*nod))
    fingers.multiply(nestled)
    const offset=cushion.clone().applyQuaternion(fingers)
    const paw=local(clasp).sub(offset)
    const root=P(body.shoulder)
    const delta=paw.clone().sub(root)
    // Leave a little elbow flex even at the top of the pull. The taller
    // partner follows the point that the short arm can physically reach.
    const length=root.distanceTo(P(body.elbow))+P(body.elbow).distanceTo(P(body.palm))
    if(delta.length()>length-.008)paw.copy(root).add(delta.setLength(length-.008))
    clasp.copy(paw).add(offset).multiplyScalar(scale).applyQuaternion(q).add(v.p)
    offer(body,paw,new V(-.52,-1,.139),fingers,reach)
  }else{
    const shut=Math.min(close,S(prelude.w,.865,1))
    const anchor=cradle(body,prelude,fingers,shut)
    const gauntlet=local(clasp).sub(anchor.applyQuaternion(fingers))
    gauntlet.y-=.055*(1-shut)
    gauntlet.z+=.191*(1-shut)
    // Lower the palm in front of the hip before standing upright.
    // Blending directly to idle sweeps the gauntlet over the cat's eyes.
    const free=S(t,4.72,5.337)
    gauntlet.lerp(new V(-.325,.671,-.355),free)
    fingers.slerp(R(body.palm),free)
    offer({shoulder:body.shoulder,elbow:body.sleeve,palm:body.palm},gauntlet,
      new V(-.593,-.761,.652),fingers,invite)
  }
}

// Chora's open-pavement carry (shots/cast/carry.mjs). The travelling
// camera sees the lamp side when heading right. Lift the arm a little
// ahead of the mask so the shade does not track across both eyes.
// Work in the actual skeleton frame, without updating the entire suit.
export function carryLamp(g,arm,elbow,palm,yaw){
  const a=.91*S(yaw,.83,1.35)
  if(a===0)return
  const chest=new Q()
  for(let o=arm.parent;o&&o!==g;o=o.parent)chest.premultiply(o.quaternion)
  const upper=chest.clone().multiply(arm.quaternion)
  const lower=upper.clone().multiply(elbow.quaternion)
  const wrist=lower.clone().multiply(palm.quaternion)
  upper.premultiply(turn(X,.59*a))
  lower.premultiply(turn(Y,.32*a)).premultiply(turn(X,-.24*a))
  wrist.premultiply(turn(Z,.158*a)).premultiply(turn(Y,.236*a)).premultiply(turn(X,-.309*a))
  arm.quaternion.copy(chest).invert().multiply(upper)
  elbow.quaternion.copy(upper).invert().multiply(lower)
  palm.quaternion.copy(lower).invert().multiply(wrist)
}

// When Zhibai leans over, brace the lamp in the free hand. Solve the
// original upper arm and forearm to the grip, preserving the authored
// transform from palm to lantern. The nearly upright staff clears both
// the face line and the sloping floor at the deepest point of each bow.
function braceLamp(body,v,cue,scale){
  const amount=S(cue.bend,.008,.64)
  if(!amount)return
  const {lampArm:shoulder,lampElbow:elbow,lampPalm:palm,lamp}=body
  const inv=v.q.clone().invert(),t=cue.t
  const right=cue.side>0
  const axis=new V((right?1:-1)*(.083+.019*Math.sin(t)),1,.055+.026*Math.cos(t*2.2)).applyQuaternion(inv)
  const correction=point(Y.clone().applyQuaternion(R(lamp)),axis)
  const fingers=correction.clone().multiply(R(palm))
  const grip=new V(right?.225-.033*cue.dip:-.078+.042*cue.dip,
    .943+.012*Math.cos(t*2.65)-.012*cue.draw+(right?.024*Math.sin(Math.PI*amount):0),
    right?-.366+.021*cue.dip:.485-.021*cue.dip)
  const palmOffset=P(lamp).sub(P(palm)).applyQuaternion(correction)
  const target=grip.applyQuaternion(inv).divideScalar(scale).sub(palmOffset)
  const pole=new V(right?.685:-.685,-.719,-.016).applyQuaternion(inv)
  offer({shoulder,elbow,palm},target,pole,fingers,amount)
}

function pairedHands(a,b,t,w,scale,side){
  const cue=(lo,hi,out,end)=>pulse(t,lo,hi,out,end)
  const answer=w*cue(.29,1.25,5.02,5.91)
  const look=w*cue(.46,1.19,5.08,5.95)
  const first=cue(1.16,1.89,1.94,2.30)
  const touch=cue(1.98,2.565,4.727,5.146)
  const contact=S(w,.55,1)
  const reach=contact*(.61*first+touch)
  const invite=contact*cue(.74,2.13,5.885,6.482)
  const close=contact*cue(2.158,2.63,4.63,5.06)
  const dip=cue(2.5,2.88,2.975,3.557)
  const draw=cue(2.93,3.55,3.646,4.145)
  const nod=cue(3.686,4.08,4.124,4.492)
  const returnPull=cue(4.092,4.492,4.574,4.965)
  const rise=cue(1.686,2.57,4.87,5.33)
  const bend=w*(.864*cue(.54,1.949,4.836,5.70)+.226*rise+
    .312*dip-.054*draw+.312*nod-.021*returnPull)
  // On a steep landing the higher partner has to kneel. Resolve this in
  // the local deck normal so it works on either side of the gravity bend.
  const level=b.p.clone().sub(a.p).dot(b.u)+4.65*(1-b.u.dot(a.u))
  const kneel=w*cue(1.19,2.281,4.801,5.541)*clamp(.026+level*(level>0?1.22:.64)+.04*S(level,.055,.09),-.14,.54)
  const palm=new V(-.187-.031*dip-.032*draw-.039*nod-.01*returnPull,
    .568-.144*dip+.123*draw-.128*nod+.044*returnPull+.004*Math.sin(t*5.22),
    .205+.051*dip-.019*draw+.051*nod-.007*returnPull)
  const clasp=palm.multiplyScalar(scale).applyQuaternion(a.q.clone().multiply(half)).add(a.p)
  const eyes=(body,x,y,z)=>new V(x,y,z).multiplyScalar(scale/scaleInChora).applyQuaternion(body.q).add(body.p)
  return {t,w,side,answer,reach,invite,bend,look,clasp,close,dip,draw,nod,kneel,returnPull,
    first,glance:cue(1.34,1.86,2.176,2.874),reply:cue(3.316,3.717,3.76,4.025),
    catEyes:eyes(a,0,.697-.023*dip-.019*nod,-.054),boneEyes:eyes(b,-.227*bend,1.704-.411*bend-.87*kneel,-.116-.430*bend),
    // Roll the gauntlet towards the same paw pad in the opposite stance.
    glove:b.q.clone().multiply(yaw((side>0?-.56:0)+.132*draw-.093*nod+.059*returnPull))
      .multiply(new Q(.4495,.787,.0036,.4225).normalize())}
}

const toAxis=(q,a,b)=>q.premultiply(point(a,b))

function put(o,p,q) {
  if (p) o.position.copy(p).applyMatrix4(o.parent.matrixWorld.clone().invert())
  if (q) o.quaternion.copy(R(o.parent)).invert().multiply(q)
  o.updateMatrixWorld(true)
}

// Read the authored axes and link lengths before rotating anything. The cat
// has a normal joint hierarchy. The watcher's three rigid assemblies instead
// have independent layered parents; solve both in a common rest frame.
function solve({hip,knee,ankle,H,K,A,Qh,Qk,Qa,a,side},dy,cat,sit) {
  const h = H.clone()
  h.y += dy
  if(sit)h.add(sit)
  const axis = a.clone().sub(h)
  const d = Math.max(.0001,axis.length())
  axis.multiplyScalar(1/d)
  const first = K.distanceTo(H), second = A.distanceTo(K)
  const along = (first*first-second*second+d*d)/(2*d)
  const bend = Math.sqrt(Math.max(0,first*first-along*along))
  const pole = new V(side*(cat?.042:.096),0,cat?1:-1).projectOnPlane(axis).normalize()
  const k = h.clone().addScaledVector(axis,along).addScaledVector(pole,bend)
  put(hip,h,toAxis(Qh,K.clone().sub(H),k.clone().sub(h)))
  put(knee,k,toAxis(Qk,A.clone().sub(K),a.clone().sub(k)))
  put(ankle,a,Qa)
}

function readLeg({hip,knee,ankle,side}) {
  return {
    hip,knee,ankle,side,H:P(hip),K:P(knee),A:P(ankle),a:P(ankle),
    Qh:R(hip),Qk:R(knee),Qa:R(ankle)
  }
}

function headroom({H,K,A,a}) {
  const r = H.distanceTo(K)+K.distanceTo(A)
  return a.y-H.y+Math.sqrt(Math.max(0,r*r-(H.x-a.x)**2-(H.z-a.z)**2))
}

// Sample a planted ankle in the deck frame, independently for each sole.
// The lifted foot alone follows the turn. The other ankle stays on its
// measured footprint even while the root passes around a curve.
function footfall(leg,v,cat,scale){
  const step=v.steps?.[leg.side]
  if(!step)return
  const orient=q=>cat?q.clone().multiply(half):q.clone()
  const {a,b,k,lift}=step
  const inverse=orient(v.q).invert()
  const mark=p=>leg.a.clone().multiplyScalar(scale).applyQuaternion(orient(p.q)).add(p.p)
  const target=mark(a).lerp(mark(b),k).sub(v.p).applyQuaternion(inverse).divideScalar(scale)
  target.y+=lift/scale
  leg.a.copy(target)
  leg.Qa.premultiply(inverse.multiply(orient(a.q).slerp(orient(b.q),k)))
}

function fitPrelude(g,legs,extra,pelvis){
  g.updateMatrixWorld(true)
  const root=g.matrixWorld.clone().invert()
  const bind=bone=>root.clone().multiply(bone.matrixWorld)
  const height=P(pelvis).applyMatrix4(root).y
  const supports=legs.map(({hip,knee,ankle,side})=>{
    const hock=side<0?extra.hockL:extra.hockR
    const axis=P(hock).sub(P(ankle)).applyQuaternion(R(ankle).invert()).normalize()
    return {hip,knee,hock,ankle,axis}
  })
  // Only the hanging layers share a second inverse-bind palette. Their
  // existing skin weights meet the unmodified chest between waist and hip.
  const copies=new Map(),anchors=[]
  g.traverse(mesh=>{
    if(!mesh.isSkinnedMesh||!/_L(?:2P|3|4D|4G|4S)$/.test(mesh.name))return
    const original=mesh.skeleton
    if(!copies.has(original)){
      const copy=original.clone()
      copy.boneInverses=original.boneInverses.map(x=>x.clone())
      copies.set(original,copy)
      for(const bone of [pelvis,...legs.flatMap(l=>[l.hip,l.ankle])]){
        const i=original.bones.indexOf(bone)
        if(i<0)continue
        const neutral=original.boneInverses[i]
        anchors.push({bone,neutral,current:copy.boneInverses[i],base:bind(bone).multiply(neutral)})
      }
    }
    mesh.skeleton=copies.get(original)
  })
  let active=false
  return (cue,dy,sit)=>{
    if(!cue||dy>=0){
      if(active)for(const a of anchors)a.current.copy(a.neutral)
      active=false
      return
    }
    active=true
    // Limit the ankle lean first, then fit the two original upper links
    // from the authored hip to the new hock. Keep the boot planted.
    const bend=S(-dy,.004,.23)
    for(const {hip,knee,hock,ankle,axis} of supports){
      const h=P(hip),k=P(knee),b=P(hock),a=P(ankle)
      const q=R(hock)
      const shin=b.clone().sub(a)
      const target=axis.clone().applyQuaternion(R(ankle))
      const reach=shin.length()
      const moved=shin.normalize().lerp(target,.74*bend).setLength(reach).add(a)
      const line=moved.clone().sub(h),d=line.length()
      const first=h.distanceTo(k),second=k.distanceTo(b)
      if(d<=Math.abs(first-second)||d>=first+second)continue
      line.normalize()
      const along=(first*first-second*second+d*d)/(2*d)
      const pole=k.clone().sub(h)
      // Keep the folded knee within the trouser tube at full reach.
      pole.x*=1-.95*bend
      pole.projectOnPlane(line).normalize()
      const joint=h.clone().addScaledVector(line,along)
        .addScaledVector(pole,Math.sqrt(Math.max(0,first*first-along*along)))
      put(hip,h,toAxis(R(hip),k.clone().sub(h),joint.clone().sub(h)))
      put(knee,joint,toAxis(R(knee),b.clone().sub(k),moved.clone().sub(joint)))
      put(hock,moved,toAxis(q,a.clone().sub(b),a.clone().sub(moved)))
    }
    // Map the standing vertical line onto the planted hem and the displaced
    // waist. Preserve the original inverse binds, including mesh quantization.
    const drape=g.matrix.clone().set(
      1,sit.x/height,0,0,
      0,1+dy/height,0,0,
      0,sit.z/height,1,0,
      0,0,0,1)
    // Couple both hems before the knee finishes folding. A later handoff
    // allows the back of the trouser tube to push through the overcoat.
    const hem=S(-dy,.001,.05)
    for(const a of anchors){
      a.current.copy(a.bone.matrixWorld).invert().multiply(drape).multiply(a.base)
      if(a.bone!==pelvis&&hem<1){
        const dst=a.current.elements,src=a.neutral.elements
        for(let i=0;i<16;i++)dst[i]=src[i]*(1-hem)+dst[i]*hem
      }
    }
  }
}

const links=[
  ['fall','chest','pelvis'],
  ['rise','pelvis','chest'],
  ['cuff','chest','arm_-1'],
  ['link','chest','forearm_-1']
]
const joint=(sk,k)=>sk.bones.findIndex(b=>b.name==='M_·_'+k)

function palette(original,drape){
  const bones=original.bones.slice(),inverse=original.boneInverses.slice()
  const entries=links.map(([name,source,target])=>{
    const a=joint(original,source),b=joint(original,target)
    const neutral=original.boneInverses[a],current=neutral.clone()
    const bind=(target==='pelvis'?drape:original).boneInverses[b]
    inverse.push(current)
    return {name,source,bone:bones[a],target:bones[b],neutral,bind,current,
      index:bones.push(bones[a])-1}
  })
  const assembled=new Skeleton(bones,inverse)
  const state={assembled,entries,amount:0}
  return state
}

function mantle(root){
  const drape=root.getObjectByName('布料_L2P').skeleton
  const sources=new Map()
  root.traverse(o=>{
    if(!o.isSkinnedMesh)return
    const cloth=/_L(?:3|4D|4S|4G)$/.test(o.name)
    const hardware=/^随身_(watch|onyx|brass|eye)$/.test(o.name)
    if(!cloth&&!hardware)return
    const rig=o.skeleton
    if(!sources.has(rig))sources.set(rig,palette(rig,drape))
    const {assembled,entries}=sources.get(rig)
    const [fall,rise,cuff,link]=entries.map(e=>e.index)
    const chest=joint(rig,'chest'),pelvis=joint(rig,'pelvis')
    const g=o.geometry,p=g.attributes.position
    const ix=g.attributes.skinIndex.clone(),wt=g.attributes.skinWeight.clone()
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
      if(y>1.54)continue
      let c=0,h=0
      for(let j=0;j<4;j++){
        const k=ix.getComponent(i,j)
        if(k===chest)c+=wt.getComponent(i,j)
        if(k===pelvis)h+=wt.getComponent(i,j)
      }
      // Keep the armhole stitching, finger joints and trouser weights.
      if(c+h<.99999)continue
      if(hardware&&x<-.218&&y>1.03&&y<1.405&&z<.1&&c>.99999){
        // The dark links and hinge follow the centre of the sleeve.
        const upper=S(y,1.18,1.33)
        // Seat the inner links at the elbow centre even during the
        // last few frames of the release. The original hardware straddled
        // the outside of the white sleeve when the chest straightened.
        ix.setXYZW(i,cuff,link,0,0)
        wt.setXYZW(i,upper,1-upper,0,0)
      }else if(cloth||(Math.abs(x)<.105&&z>.18&&c>.99999)){
        // Broaden the waist transition behind the upper back, across
        // shell, lining, ribbons and the small hanging centre ornaments.
        const side=S(z,-.08,.13)*(hardware?S(z,.17,.22):1)
        // Spread the lamp-side fold along the outer panel. Leave the
        // fastening, pressed centre and collar on their authored supports.
        const lap=cloth?(1-side)*.8*(1-S(x,.305,.39))*
          (o.name.endsWith('_L4D')?S(x,.08,.24):S(x,.13,.215)):0
        const delta=side*(S(y,.48,1.52)-c)+lap*(S(y,.59,1.2)-c)
        if(Math.abs(delta)<1e-6)continue
        ix.setXYZW(i,chest,pelvis,delta>0?rise:fall,0)
        wt.setXYZW(i,Math.max(0,c+Math.min(0,delta)),Math.max(0,h-Math.max(0,delta)),Math.abs(delta),0)
      }
    }
    g.setAttribute('skinIndex',ix)
    g.setAttribute('skinWeight',wt)
    o.skeleton=assembled
  })
  function settle(cue){
    const amount=S(cue?.bend??0,.025,.71)
    for(const state of sources.values()){
      // The garment's pelvis palette can keep changing during release.
      // Copy it even after the upper-body response has reached zero.
      state.amount=amount
      for(const {bone,target,neutral,bind,current} of state.entries){
        if(!amount){current.copy(neutral);continue}
        current.copy(bone.matrixWorld).invert().multiply(target.matrixWorld).multiply(bind)
        if(amount<1)for(let i=0;i<16;i++){
          current.elements[i]=neutral.elements[i]*(1-amount)+current.elements[i]*amount
        }
      }
    }
  }
  return settle
}

// Work in each GLB's native coordinates, just as the two authored clips
// do. Restore the untouched pose before the next mixer update, even after
// a stationary frame: Three can skip channels whose values haven't changed.
function performer({body:g,pivot,turn:stance,shadow},cat,scale) {
  const find=name=>{
    const o=g.getObjectByName(cat?name:'M_·_'+name)
    if(!o)throw Error('Unmatched duet joint '+name)
    return o
  }
  const body=cat?{
    chest:find('Chest'),head:find('Head'),earL:find('EarL'),earR:find('EarR'),
    shoulder:find('ArmR'),elbow:find('ElbowR'),palm:find('HandR'),other:find('ArmL'),tail:find('Tail00')
  }:{
    chest:find('chest'),head:find('head'),shoulder:find('arm_-1'),sleeve:find('forearm_-1'),
    palm:find('hand_-1'),hockL:find('hock_-1'),hockR:find('hock_1'),
    lampArm:find('arm_1'),lampElbow:find('forearm_1'),lampPalm:find('hand_1'),lamp:find('lantern'),
    ...Object.fromEntries(gloveJoints.map(k=>[k,find(k)]))
  }
  const pelvis=find(cat?'Pelvis':'pelvis')
  const legs=[-1,1].map(side=>{
    const part=name=>find(cat?name+(side===1?'L':'R'):name.toLowerCase()+'_'+side)
    return {hip:part('Thigh'),knee:part('Shin'),ankle:part('Boot'),side}
  })
  const feet=cat?null:fitPrelude(g,legs,body,pelvis)
  const fabric=cat?null:mantle(g)
  const changed=[pivot,stance,shadow,pelvis,...Object.values(body),...legs.flatMap(l=>[l.hip,l.knee,l.ankle])]
  const before=changed.map(o=>[o,new V(),new Q()])
  function restore(){
    for(const [o,p,q] of before){o.position.copy(p);o.quaternion.copy(q)}
    feet?.(null,0,null)
    fabric?.(null)
  }
  function pose(v,cue){
    for(const [o,p,q] of before){p.copy(o.position);q.copy(o.quaternion)}
    pivot.position.copy(v.p)
    shadow.position.copy(v.p);shadow.position.y+=.006
    stance.quaternion.copy(pivot.quaternion).invert().multiply(v.q).multiply(half)
    // Remove BOTH transforms from the solver. The presentation group of
    // the lantern rig already contains the half turn on the public walk.
    g.matrixWorldAutoUpdate=false
    g.matrixWorld.identity()
    g.updateMatrixWorld(true)
    const support=legs.map(readLeg)
    for(const leg of support)footfall(leg,v,cat,scale)
    const {bend,answer,dip,draw,nod,returnPull}=cue
    const sit=cat?
      new V(-.007-.009*nod,0,.006+.021*draw-.011*dip).multiplyScalar(answer):
      new V(-.068*bend-.028*answer*draw,0,-.218*bend-.033*answer*nod)
    let dy=cat?-answer*(.006+.027*dip+.022*nod-.005*returnPull):-.276*bend-cue.kneel
    dy=Math.min(dy,...support.map(headroom))
    pelvis.position.add(sit)
    pelvis.position.y+=dy
    pelvis.updateMatrixWorld(true)
    for(const leg of support)solve(leg,dy,cat,sit)
    feet?.(cue,dy,sit)
    if(!cat){stoop(body,cue);braceLamp(body,v,cue,scale)}
    greet(body,v,cue,cat,scale)
    fabric?.(cue)
    g.matrixWorldAutoUpdate=true
    pivot.updateMatrixWorld(true)
  }
  return {pose,restore,pivot,stance,body}
}

// Replant one boot at a time while stepping into and out of the duet.
function footsteps(at,t,cat){
  const v=at(t),cadence=cat?.174:.244
  v.steps={}
  for(const side of [-1,1]){
    const phase=(t-.065)/(2*cadence)+(side===1?.5:0)
    const key=t-(phase-Math.floor(phase))*2*cadence
    const a=at(key),b=at(key+2*cadence)
    const travel=a.p.distanceTo(b.p),turn=a.q.angleTo(b.q)
    const height=cat?Math.min(.043,.17*travel+.034*turn):Math.min(.061,.18*travel+.065*turn)
    if(height<.0001)continue
    const u=clamp(((t-key)/cadence-.39)/1.22,0,1)
    v.steps[side]={a,b,k:u*u*(3-2*u),lift:height*Math.sin(Math.PI*u)**2}
  }
  return v
}

// Keep the order chosen on the deck. Both poses use the real right paw,
// the same twenty finger joints and the lamp on its original hand.
export const apron=x=>1-S(Math.abs(Math.abs(x)-8.9),.88,2.04)
function marks(cat,guide,scale,t,leaving,w,side){
  const c=cat.pivot.position,g=guide.pivot.position
  const span=spacing*scale/scaleInChora
  const stagger=side>0?.17:0
  const close=1-S(Math.abs(g.x-c.x),.56,.88)
  const end=side*Math.min(c.x*side,11.99-span)
  const z=3.64+1.53*apron(end+side*span)
  function at(guest,hero){
    const p=guest.pivot,u=Y.clone().applyQuaternion(p.quaternion)
    const normal=p.quaternion.clone().multiply(guest.stance.quaternion).multiply(half)
    const heading=side<0?(hero?Math.PI/2+.676:-Math.PI/2-.674):(hero?-1.43:1.46)
    const facing=p.quaternion.clone().multiply(yaw(heading))
    return age=>{
      const stage=Math.min(age,duration-age)
      const strength=leaving?1-S(leaving+age-t,0,unwind):w
      const advance=strength*S(stage,.248,1.718)
      const orient=strength*S(stage,hero?.092:.165,hero?1.035:1.195)
      const mark=p.position.clone()
      // Follow the arc instead of crossing its chord below the drum.
      const guideX=lerp(g.x,end+side*span,advance)
      const guideZ=lerp(3.52+.12*advance,5.17,apron(guideX))
      if(hero){
        mark.x=lerp(mark.x,end,advance)
        // On a close pass, open a gap sideways before aligning the feet
        // in depth. Reverse the same path as the hands come apart.
        const parallel=guideZ+lerp(c.z-g.z,stagger,S(advance,.48,1))
        mark.z=lerp(lerp(mark.z,z+stagger,advance),parallel,close)
      }else{
        mark.x=guideX
        mark.z=guideZ
      }
      return {p:mark,q:normal.clone().slerp(facing,orient),u}
    }
  }
  return [footsteps(at(cat,true),t,true),footsteps(at(guide,false),t,false)]
}

// A short capsule through the real skull, chest and coat. Extend the
// gauntlet target to the lantern too. Tiny figures still have a 44px
// target. Sampling six joints on a press avoids a skinned-mesh raycast.
function testCapsule(x,y,a,b,radius) {
  if(!a.visible||!b.visible)return false
  const dx=b.x-a.x,dy=b.y-a.y
  const f=clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1),0,1)
  return (x-a.x-dx*f)**2+(y-a.y-dy*f)**2<=radius*radius
}

export function createFriend(hero,companion,scale){
  const host=hero.pivot.parent
  const cat=performer(hero,true,scale),guide=performer(companion,false,scale)
  const center=new V(),bone=guide.pivot.position
  let ready=false,active=false,applied=false,phase='idle'
  let time=0,leaving=0,focus=0,count=0,joined=false,side=-1
  function available(){return ready&&!active&&hero.pivot.parent===host}
  function release(){
    if(!active||leaving)return false
    leaving=Number.EPSILON
    phase='release'
    return true
  }
  function toggle(){
    if(active)return release()
    if(!available())return false
    side=Math.sign(bone.x-hero.pivot.position.x)||side
    time=0;leaving=0;joined=false
    active=true;phase='offer'
    return true
  }
  function hit(project,x,y,threshold=1){
    if((!active&&!available())||!Number.isFinite(x+y)||hero.pivot.parent!==host)return false
    const point=(o,rise=0)=>{
      const p=o.getWorldPosition(new V())
      return project(p.x,p.y+rise,p.z)
    }
    const head=point(guide.body.head,.092),hip=point(guide.body.chest,-.109)
    const foot=point(guide.pivot,.10),lantern=point(companion.joints.lantern)
    const handle=point(companion.joints.bell3)
    const unit=point(guide.pivot,.63)
    const px=Math.hypot(unit.x-foot.x,unit.y-foot.y)/.53
    return testCapsule(x,y,head,hip,threshold*Math.max(22,.225*px))
        ||testCapsule(x,y,hip,foot,threshold*Math.max(22,.19*px))
        ||testCapsule(x,y,lantern,handle,threshold*Math.max(22,.135*px))
  }
  function restore(){
    if(!applied)return
    cat.restore();guide.restore()
    applied=false
  }
  function update(dt,{y,vx,grounded,sliding,aim}){
    ready=grounded&&Math.abs(y)<.05&&!aim&&!sliding&&Math.abs(vx)<.12
    center.lerpVectors(hero.pivot.position,bone,.5)
    center.y+=.866
    if(!active)return
    if(!ready)release()
    // Preserve an immediate jump and the paw socket for shooting.
    if(!grounded||aim||y>.05)leaving=unwind
    if(leaving)leaving+=dt
    time+=dt
    if(time>=duration||leaving>=unwind){
      active=false;focus=0;phase='idle'
      return
    }
    const w=1-S(leaving,0,unwind)
    const [a,b]=marks(cat,guide,scale,time,leaving,w,side)
    const cue=pairedHands(a,b,time,w,scale,side)
    cat.pose(a,cue)
    guide.pose(b,cue)
    applied=true
    center.lerpVectors(a.p,b.p,.5)
    center.y+=.866-.036*cue.bend
    focus=w*pulse(time,.12,1.50,4.95,6.58)
    phase=leaving||time>duration-unwind?'release':cue.reach>.76?'hold':time<duration/2?'offer':'finish'
    if(!joined&&phase==='hold'&&time>=2.58){joined=true;count++}
  }
  return {toggle,release,hit,update,restore,center,bone,
    get available(){return available()},get active(){return active},
    get phase(){return phase},get count(){return count},get focus(){return focus}}
}
