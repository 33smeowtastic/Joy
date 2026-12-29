// Keep the cadence deadline separate from the time of the last drawn frame.
// Resetting both to each vsync would turn a 75 Hz display into a 37.5 Hz loop.
export function createPacing(){
  let last=0,due=0,period=0,rate=0
  function reset(now){
    last=now;due=0;period=rate=0
  }
  function frame(now,hz){
    const elapsed=now-last
    if(elapsed<=0)return 0
    if(hz!==rate){
      rate=hz
      period=1000/hz
      due=last+period
    }
    // Desktop compositors can deliver alternating early/late intervals
    // around a steady 60 Hz cadence. Keep due anchored to the grid.
    if(now<due-(hz===60?2.4:.64))return 0
    // Never accumulate work while stalling or changing refresh rates.
    due=now-due>=period-.64?now+period:due+period
    last=now
    return elapsed*.001
  }
  return {reset,frame}
}
