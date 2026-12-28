// A balanced delivery shuttle behind the east gallery. The barrel cradle
// stays level with the deck while its bogie runs on an inclined twin rail.
export function createFreight(root){
  const cart=root.getObjectByName('JoyIncline')
  let phase=.018
  return (dt,quiet=false)=>{
    phase=(phase+dt*(quiet?.28:1)/15)%1
    const stroke=Math.min(1,Math.max(0,(.5-Math.abs(phase-.5)-.028)/.421))
    const a=.11+.782*stroke*stroke*(3-2*stroke)
    cart.position.set(6.884+5.3*Math.sin(a*1.132),8.64+2.29*a,-8.38+5.3*Math.cos(a*1.132))
    cart.rotation.y=a*1.132
  }
}
