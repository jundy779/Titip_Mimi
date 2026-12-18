// The toy and Mimi advance independently. A pounce locks its direction at takeoff.
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function yarnGame(s,announce,caught){
  let held=false,awake=false,vx=0,vy=0,phase='watch',clock=0,launch=0,lastMove=0;
  let catchX=0,catchY=0,catchLift=0,reachAt=0,settleTime=0;
  function reset(){
    held=awake=false;vx=vy=clock=0;phase='watch';
    Object.assign(s,{motion:'rest',ballX:.84,ballY:.32,lift:0,crouch:0,reach:0,running:false});
  }
  function grab(x,y,time){
    if((phase==='hold'||phase==='settle')||Math.hypot(x-s.ballX,y-s.ballY)>.48)return false;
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
    if(phase==='hold'||phase==='settle')return;
    s.motion='stalk';awake=true;held=false;vx=direction*2.8;vy=2.9;
  }
  function step(dt,time){
    if(!awake)return;
    clock+=dt;
    if(!held&&phase!=='hold'&&phase!=='settle'){
      vy-=7*dt;s.ballY+=vy*dt;s.ballX+=vx*dt;
      if(s.ballY<=.32){s.ballY=.32;vy=Math.abs(vy)>.5?-vy*.42:0;vx*=Math.exp(-3.5*dt)}
      if(Math.abs(s.ballX)>1.32){s.ballX=clamp(s.ballX,-1.32,1.32);vx*=-.58}
    }
    const gap=s.ballX-s.catX;
    if(phase==='settle'){
      const f=Math.min(1,clock/settleTime), pull=Math.min(1,clock/.15);
      s.lift=catchLift*(1-f*f);
      s.reach=reachAt+(.35-reachAt)*pull;
      s.ballX=catchX+(s.catX-catchX)*pull;
      s.ballY=catchY+(.52+s.lift-catchY)*pull;
      if(!s.lift){s.impact=1;phase='hold';clock=0}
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
      const f=Math.min(1,clock/.48);s.lift=4*f*(1-f)*.67;s.reach=Math.sin(Math.PI*f);
      s.catX=clamp(s.catX+launch*dt,-1.32,1.32);
      if(clock>.12 && Math.abs(s.ballX-s.catX)<.34 && Math.abs(s.ballY-(.55+s.lift))<.44){
        s.motion='hug';phase='settle';clock=0;held=false;s.crouch=0;catchX=s.ballX;catchY=s.ballY;catchLift=s.lift;reachAt=s.reach;
        settleTime=Math.max(.15,Math.sqrt(catchLift/8.4));
        caught();return;
      }
      if(f===1){s.motion='stalk';s.impact=1;phase='watch';clock=0;s.reach=0;announce('Hampir! Tadi lolos dari cakar Mimi.')}
      return;
    }
    s.face+=(Math.sign(gap)*.49-s.face)*Math.min(1,6*dt);
    const speed=held&&time-lastMove>100?0:Math.hypot(vx,vy);
    s.running=Math.abs(gap)>.58;
    if(s.running)s.catX+=Math.sign(gap)*Math.min(Math.abs(gap)-.55,dt*(speed>1?1.65:.66));
    s.crouch=Math.min(1,clock*(speed>1?2.9:1.5));
    if(Math.abs(gap)<.94&&clock>(speed>1?.34:.85)&&s.ballY<1.91){
      s.motion='pounce';phase='jump';launch=clamp((s.ballX+vx*.12-s.catX)/.34,-2.65,2.65);clock=0;
      s.running=false;s.crouch=0;announce('Hup!');
    }
  }
  reset();return {reset,grab,pull,release,flick,step};
}
