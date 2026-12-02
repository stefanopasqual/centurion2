// Wall-clock scheduling for the standalone lab. Time is integer tick * dt.
export function createClock({hz=120,maxSteps=30,maxRecoverySeconds=.25}={}){
  if(!Number.isSafeInteger(hz)||hz<=0||!Number.isSafeInteger(maxSteps)||maxSteps<=0||
     !Number.isFinite(maxRecoverySeconds)||maxRecoverySeconds<=0)throw new RangeError('invalid clock options');
  const dt=1/hz;
  let tick=0,remainder=0,dropped=0;
  return {
    dt,
    get tick(){return tick;},
    get time(){return tick*dt;},
    get droppedSeconds(){return dropped;},
    advance(elapsed,step){
      if(!Number.isFinite(elapsed)||elapsed<0)throw new RangeError('invalid elapsed time');
      const accepted=Math.min(elapsed,maxRecoverySeconds);
      const accumulated=remainder+accepted;
      const due=Math.floor((accumulated+dt*1e-9)/dt),count=Math.min(due,maxSteps);
      // Cap the queue to retain at least roughly 26 binary64 fractional bits per tick.
      if(!Number.isSafeInteger(due)||due>2**26)throw new RangeError('clock interval exceeds precision limit');
      const excess=due-count,discarded=elapsed-accepted+excess*dt;
      if(!Number.isFinite(dropped+discarded)||!Number.isSafeInteger(tick+count))throw new RangeError('clock counter overflow');
      remainder=accumulated;
      let completed=0;
      for(;completed<count;completed++){
        step(tick*dt,dt,tick);
        tick++;remainder-=dt;
      }
      // Excess backlog is explicitly reported, never silently carried indefinitely.
      if(excess)remainder=accumulated-due*dt;
      if(Math.abs(remainder)<dt*1e-9)remainder=0;
      dropped+=discarded;
      return {steps:completed,tick,time:tick*dt,alpha:remainder/dt,overrun:discarded>0,droppedSeconds:discarded};
    },
    // Call on pause/visibility change; callers must reset their wall-clock timestamp.
    resetRemainder(){const discarded=remainder;dropped+=discarded;remainder=0;return discarded;}
  };
}
