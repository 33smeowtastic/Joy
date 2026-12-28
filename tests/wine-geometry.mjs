// The same open icosahedron as web/vessel.mjs, in unscaled room coordinates.
// The top five panes are absent. No mesh or texture fixture is needed.
import {faceDistance} from '../web/membrane.mjs'

export const normals=[]
const half=Math.PI/5
for(let j=0;j<5;j++){
  for(const [y,phase] of [[-faceDistance/3.86,0],[-.18759247,0],[.18759247,half]]){
    const h=Math.sqrt(1-y*y),a=2*j*half+phase
    normals.push({x:h*Math.sin(a),y,z:h*Math.cos(a)})
  }
}
