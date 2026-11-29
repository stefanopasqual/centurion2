// Wall-clock scheduling for the standalone lab. Time is integer tick * dt.
export function createClock({hz=120,maxSteps=30,maxRecoverySeconds=.25}={}){
  if(!Number.isInteger(hz)||hz<=0||!Number.isInteger(maxSteps)||maxSteps<=0||
     !Number.isFinite(maxRecoverySeconds)||maxRecoverySeconds<=0)throw new RangeError('invalid clock options');
  const dt=1/hz;
  let tick=0,remainder=0,dropped=0,busy=false;
  return {
    dt,
    get tick(){return tick;},
    get time(){return tick*dt;},
    get droppedSeconds(){return dropped;},
    advance(elapsed,step){
      if(busy)throw new Error('reentrant clock advance');
      if(!Number.isFinite(elapsed)||elapsed<0||typeof step!=='function')throw new RangeError('invalid advance arguments');
      const accepted=Math.min(elapsed,maxRecoverySeconds);
      let discarded=elapsed-accepted;
      remainder+=accepted;
      const due=Math.floor((remainder+dt*1e-9)/dt),count=Math.min(due,maxSteps);
      let completed=0;
      busy=true;
      try{
      for(;completed<count;completed++){
        step(tick*dt,dt,tick);
        tick++;remainder-=dt;
      }
      // Excess backlog is explicitly reported, never silently carried indefinitely.
      const excess=due-count;
      if(excess){discarded+=excess*dt;remainder-=excess*dt;}
      if(Math.abs(remainder)<dt*1e-9)remainder=0;
      dropped+=discarded;
      return {steps:completed,tick,time:tick*dt,alpha:remainder/dt,overrun:discarded>0,droppedSeconds:discarded};
      }catch(error){
        // Discard all uncommitted time; external callback side effects cannot be rolled back.
        dropped+=discarded+Math.max(0,remainder);
        remainder=0;
        throw error;
      }finally{busy=false;}
    },
    // Call on pause/visibility change; callers must reset their wall-clock timestamp.
    resetRemainder(){if(busy)throw new Error('reentrant clock reset');const discarded=remainder;dropped+=discarded;remainder=0;return discarded;}
  };
}
