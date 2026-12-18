// Siklus langkah dihitung dari perpindahan di lantai. Saat bertumpu, kaki
// bergeser ke belakang relatif terhadap tubuh sejauh perpindahan itu.
const mix = (a,b,t) => a + (b-a)*t;
const unit = x => Math.min(1, Math.max(0,x));
const curve = x => unit(x)**2 * (3-2*unit(x));
export function stride(phase, side, rear, run) {
  const offset = (side<0 ? .5 : 0) + (rear ? mix(.23,.5,run) : 0);
  const t = (phase+offset)%1;
  const stance = mix(.61,.43,run);
  const span = mix(.72,1.08,run)*stance;
  const swing = unit((t-stance)/(1-stance));
  return {
    planted:t<stance, swing,
    forward: span*(t<stance ? .5-t/stance : curve(swing)-.5),
    lift: Math.sin(Math.PI*swing)**2 * mix(.145,.23,run)
  };
}

export function posture() {
  let previous, facing=1, phase=0, heading=0;
  const w = {};
  return (dt,s,still=false) => {
    const blend = (key,target,speed=7) => {
      w[key]=mix(w[key]||0,target,1-Math.exp(-dt*speed));
      return w[key];
    };
    const delta=s.catX-(previous??s.catX);
    previous=s.catX;
    const playing=s.mode==='play' && s.motion!=='rest';
    const moving=s.approach||s.habit==='wander'||s.habit==='dash'||s.habit==='follow';
    const airborne=s.bound>0||s.motion==='pounce'||s.lift>.01;
    const dist=dt>0 && Math.abs(delta)<.4 && !airborne && (moving||playing) ? Math.abs(delta):0;
    const velocity=dist/(dt||1);
    if (moving && s.direction) facing=s.direction;
    else if (dist>.0001) facing=Math.sign(delta);
    else if (playing && !airborne && Math.abs(s.ballX-s.catX)>.2) facing=Math.sign(s.ballX-s.catX);
    const run=blend('run',curve((velocity-.85)/.85),12);
    phase=(phase+dist/mix(.72,1.08,run))%1;
    const gait=blend('gait',unit(velocity/.42),14);
    const perch=s.habit==='perch';
    const supper=s.habit==='supper';
    const low=s.doze||['sleep','side','loaf','prone','roll'].includes(s.habit);
    const t=s.habitT||0;
    const stretch=blend('stretch',s.habit==='stretch'?Math.sin(Math.PI*t)**2:0,17);
    const nose=supper?curve((t-.32)*4)*(1-curve((t-.86)*7))
      :s.habit==='sniff'?Math.sin(Math.PI*t)**.5:0;
    const sniff=blend('sniff',nose,13);
    const scratch=blend('scratch',s.habit==='scratch'?curve(t*5)*curve((1-t)*5):0,18);
    const chase=playing && s.motion!=='hug';
    const active=moving||chase||airborne;
    const stand=blend('stand',active?1:Math.max(stretch,sniff),active?10:6);
    const down=blend('down',low?1:0,low?4.4:6);
    const flat=Math.min(1,stand+down);
    const loaf=blend('loaf',+(s.habit==='loaf'),5);
    const curl=blend('curl',+(s.habit==='sleep'||!!s.doze),4);
    const side=blend('side',+(s.habit==='side'),4);
    const roll=blend('roll',s.habit==='roll' && !still?curve((t-.15)*4)*curve((.88-t)*4):0,10);
    const restYaw={perch:.82,sleep:.93,loaf:-.37,side:-1.12,roll:-1.15,prone:-.89};
    const turn = supper ? mix(1.01,.59,sniff)
      : perch && !s.approach && !s.doze ? .32
      : moving ? facing*1.23
      : chase ? facing*.91
      : low ? restYaw[s.habit]
      : -.77*stretch-.82*sniff-.76*scratch;
    // Kepala mulai berbelok sebelum bahu, pinggul menyusul.
    const aim=turn || (s.face||0);
    heading=mix(heading,aim,1-Math.exp(-dt*(moving?15:9)));
    const yaw=blend('yaw',heading,moving?14:10);
    const lead=still ? 0 : Math.max(-.28,Math.min(.28,heading-yaw));
    const leap=unit((s.lift||0)/.67+(s.bound||0));
    const seat=blend('seat',perch?curve((t*24-1.53)/.32):0,14);
    const window=blend('window',perch?1:0,4);
    const stalk=(s.crouch||0)*stand;
    const bob=still?0:gait*Math.cos(phase*4*Math.PI)*(.022+.032*run);
    const crouch=.2*stalk+.14*(s.impact||0);
    return {lead,seat,window,phase,run,gait,flat,stand,curl,loaf,down,side,roll,stretch,sniff,scratch,yaw,leap,stalk,bob,crouch};
  };
}
