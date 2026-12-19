// The toy and Mimi advance independently. A pounce locks its direction at takeoff.
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function yarnGame(s,announce,caught){
  let held=false,awake=false,vx=0,vy=0,phase='watch',clock=0,launch=0,lastMove=0;
  let catchX=0,catchY=0,reachAt=0,settleTime=0;
  const flight=.48, height=.67, gravity=8*height/(flight*flight);
  let rise=0, stride=0, queued=0;
  // Lepas benang seketika. Gerak tubuh tetap diselesaikan di semua menu.
  function reset(){
    held=false;vx=vy=stride=queued=0;
    if(s.lift>0){
      if(phase!=='land'){
        phase='land';awake=true;clock=0;reachAt=s.reach;
        settleTime=(rise+Math.sqrt(rise*rise+2*gravity*s.lift))/gravity;
      }
      s.motion='land';s.running=false;
      return;
    }
    awake=false;clock=rise=launch=0;phase='watch';
    Object.assign(s,{motion:'rest',ballX:.84,ballY:.32,lift:0,crouch:0,reach:0,running:false});
  }
  // Saat kembali dari tepi teras, jangan langsung pindah ke batas area benang.
  function advance(dx){
    s.catX=clamp(s.catX+dx,Math.min(-1.32,s.catX),Math.max(1.32,s.catX));
  }
  function fly(dt,brake){
    const drag=brake?8:0;
    const decay=Math.exp(-drag*dt);
    advance(launch*(drag?(1-decay)/drag:dt));
    launch*=decay;
    s.lift=Math.max(0,s.lift+rise*dt-.5*gravity*dt*dt);
    rise-=gravity*dt;
    if(s.lift<1e-7 && rise<0){s.lift=rise=0;s.impact=1;}
  }
  function grab(x,y,time){
    if(phase==='land'||(phase==='hold'||phase==='settle')||Math.hypot(x-s.ballX,y-s.ballY)>.48)return false;
    s.motion='stalk';held=awake=true;vx=vy=0;lastMove=time;return true;
  }
  function pull(x,y,time){
    if(!held)return;
    const dt=clamp((time-lastMove)/1000,.012,.12);
    x=clamp(x,-1.30,1.30);y=clamp(y,.32,2.28);
    vx=clamp((x-s.ballX)/dt,-4,4);vy=clamp((y-s.ballY)/dt,-4,4);
    s.ballX=x;s.ballY=y;lastMove=time;
  }
  function release(time){if(!held)return;held=false;if(time-lastMove>100)vx=vy=0}
  function flick(direction){
    if(phase==='land'){queued=direction;return;}
    if(phase==='hold'||phase==='settle')return;
    s.motion='stalk';awake=true;held=false;vx=direction*2.8;vy=2.9;
  }
  function step(dt,time){
    if(!awake)return;
    clock+=dt;
    if(phase==='land'){
      if(s.lift>0)fly(dt,true);
      s.reach=reachAt*Math.max(0,1-clock/settleTime);
      if(!s.lift){
        const next=queued;
        reset();
        if(next)flick(next);
      }
      return;
    }
    if(!held&&phase!=='hold'&&phase!=='settle'){
      vy-=7*dt;s.ballY+=vy*dt;s.ballX+=vx*dt;
      if(s.ballY<=.32){s.ballY=.32;vy=Math.abs(vy)>.5?-vy*.42:0;vx*=Math.exp(-3.5*dt)}
      if(Math.abs(s.ballX)>1.32){s.ballX=clamp(s.ballX,-1.32,1.32);vx*=-.58}
    }
    const gap=s.ballX-s.catX;
    if(phase==='settle'){
      if(s.lift>0)fly(dt,true);
      const pull=Math.min(1,clock/.15);
      s.reach=reachAt+(.35-reachAt)*pull;
      s.ballX=catchX+(s.catX-catchX)*pull;
      s.ballY=catchY+(.52+s.lift-catchY)*pull;
      if(!s.lift && pull===1){phase='hold';clock=0}
      return;
    }
    if(phase==='hold'){
      const f=clamp((clock-.56)/.57,0,1);
      s.ballX=s.catX+(s.catX>0?-.72:.72)*f*f*(3-2*f);
      s.ballY=.32+.2*(1-Math.min(1,f*2))**2;
      s.reach=.35*(1-f);
      if(f>=1){const x=s.ballX;reset();s.ballX=x;announce('Mimi melepaskan benangnya. Giliranmu lagi.')}
      return;
    }
    if(phase==='jump'){
      const f=Math.min(1,clock/flight);
      fly(dt,false);
      s.reach=Math.sin(Math.PI*f);
      if(clock>.12 && Math.abs(s.ballX-s.catX)<.34 && Math.abs(s.ballY-(.55+s.lift))<.44){
        s.motion='hug';phase='settle';clock=0;held=false;s.crouch=0;catchX=s.ballX;catchY=s.ballY;reachAt=s.reach;
        caught();return;
      }
      if(!s.lift){s.motion='stalk';phase='watch';clock=0;s.reach=0;announce('Hampir! Tadi lolos dari cakar Mimi.')}
      return;
    }
    s.face+=(Math.sign(gap)*.49-s.face)*Math.min(1,6*dt);
    const speed=held&&time-lastMove>100?0:Math.hypot(vx,vy);
    s.running=Math.abs(gap)>.58;
    const goal=s.running?Math.sign(gap)*Math.min((Math.abs(gap)-.55)*7,speed>1?1.65:.66):0;
    stride+=clamp(goal-stride,-dt*9,dt*9);
    advance(stride*dt);
    s.crouch=Math.min(1,clock*(speed>1?2.9:1.5));
    if(Math.abs(gap)<.94&&clock>(speed>1?.34:.85)&&s.ballY<1.91){
      s.motion='pounce';phase='jump';launch=clamp((s.ballX+vx*.12-s.catX)/.34,-2.65,2.65);clock=0;
      rise=4*height/flight;stride=0;s.running=false;s.crouch=0;announce('Hup!');
    }
  }
  reset();return {reset,grab,pull,release,flick,step,get landing(){return phase==='land'}};
}
