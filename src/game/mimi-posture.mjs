import {spring} from './mimi-expression.mjs';
// Siklus langkah dihitung dari perpindahan di lantai. Saat bertumpu, kaki
// bergeser ke belakang relatif terhadap tubuh sejauh perpindahan itu.
const mix = (a,b,t) => a + (b-a)*t;
const unit = x => Math.min(1, Math.max(0,x));
const curve = x => unit(x)**2 * (3-2*unit(x));
export function stride(phase, side, rear, run, length=1) {
  const offset = (side<0 ? .5 : 0) + (rear ? mix(.23,.5,run) : 0);
  const t = (phase+offset)%1;
  const stance = mix(.61,.43,run);
  const span = mix(.72,1.08,run)*stance*length;
  const swing = unit((t-stance)/(1-stance));
  // Kecepatan ujung ayunan menyamai kecepatan lantai pada kedua batas.
  const arc=swing*(1-swing);
  const drift=(1-stance)*(1-2*swing)*arc/stance;
  return {
    planted:t<stance, swing,
    forward: span*(t<stance ? .5-t/stance : curve(swing)-.5-drift),
    lift: 16*arc*arc*(1.16-.32*swing)*mix(.137,.21,run),
    roll: 16*arc*arc*(1-1.7*swing)*mix(.54,.86,run)
  };
}

export function posture() {
  let previous, facing=1, phase=0, previousYaw=0, breathPhase=0;
  let lastZ=0, dreamTime=0, elapsed=0, impactTime=10, prevImpact=0;
  const dampers = {};
  const damp=(key,target,rate,dt)=>(dampers[key]??=spring())(target,rate,dt);
  const w = {};
  return (dt,s,still=false) => {
    const blend = (key,target,speed=7) => {
      w[key]=mix(w[key]||0,target,1-Math.exp(-dt*speed));
      return w[key];
    };
    const delta=s.catX-(previous??s.catX);
    previous=s.catX;
    elapsed+=dt;
    const dz=(s.catZ||0)-lastZ;
    lastZ=s.catZ||0;
    const playing=s.mode==='play' && s.motion!=='rest';
    const moving=s.roaming||s.approach||s.habit==='wander'||s.habit==='dash'||s.habit==='follow';
    const airborne=s.arc>0||s.motion==="land"||s.bound>0||s.motion==='pounce'||s.lift>.01;
    const dist=dt>0 && Math.abs(delta)<.4 && !airborne && (moving||playing) ? Math.hypot(delta,dz):0;
    const velocity=dist/(dt||1);
    if (moving && s.direction) facing=s.direction;
    else if (dist>.0001) facing=Math.sign(delta);
    else if (playing && !airborne && Math.abs(s.ballX-s.catX)>.2) facing=Math.sign(s.ballX-s.catX);
    const run=damp('run',curve((velocity-.85)/1.12),18,dt);
    // Variasi rambatan langkah tanpa mempercepat putaran kaki di tempat.
    const variation=still || !s.habitT && !s.roaming ? 0 :
      (.069*Math.sin(4.7*elapsed)+.038*Math.sin(2.31*elapsed))*(1-.58*run);
    const length=1+damp('length',variation,11,dt);
    phase=(phase+dist/(mix(.72,1.08,run)*length))%1;
    const gait=damp('gait',unit(velocity/.47),airborne?36:23,dt);
    const perch=s.habit==='perch';
    const supper=s.habit==='supper';
    const low=s.doze||['sleep','side','loaf','prone','roll'].includes(s.habit);
    const t=s.habitT||0;
    const stretch=blend('stretch',s.habit==='stretch'?Math.sin(Math.PI*t)**2:0,17);
    const nose=s.dining || (supper?curve((t-.32)*4)*(1-curve((t-.86)*7))
      :s.habit==='sniff'?Math.sin(Math.PI*t)**.5:0);
    const sniff=blend('sniff',nose,13);
    const scratch=blend('scratch',s.habit==='scratch'?curve(t*5)*curve((1-t)*5):0,18);
    const chase=playing && s.motion!=='hug';
    const active=moving||chase||airborne;
    const rise=active?1:Math.max(stretch,sniff);
    const stand=damp('stand',rise,active?15:9,dt);
    const down=damp('down',low?1:0,low?8:11,dt);
    const flat=Math.min(1,stand+down);
    const loft=damp('hips',rise,active?11.4:8,dt);
    const loaf=damp('loaf',+(s.habit==='loaf'),8,dt);
    const asleep=s.habit==='sleep'||s.habit==='side'||s.doze;
    dreamTime=asleep&&!still ? dreamTime+dt : 0;
    const cycle=dreamTime%16;
    const shift=.84*curve((cycle-6.4)/2.1)*curve((14.6-cycle)/2.2);
    const curl=damp('curl',asleep?(s.habit==='side'?shift:1-shift):0,7,dt);
    const side=damp('side',asleep?(s.habit==='side'?1-shift:shift):0,8,dt);
    const twitch=(time,period,delay,width)=>{
      const u=unit(((time%period)-delay)/width);
      return Math.sin(Math.PI*u)**2*Math.sin(Math.PI*u*3);
    };
    const toe=twitch(dreamTime,6.9,2.34,.54);
    const ear=twitch(dreamTime,5.2,1.63,.39);
    const rest=!still&&!s.habit&&(!s.gesture||s.gesture==='idle'||s.gesture==='pet')&&!active&&!s.biting&&!asleep;
    // Ada jeda saat berat badan bertumpu di satu kaki.
    const balance=Math.tanh(1.6*Math.sin(.83*elapsed+.46*Math.sin(.51*elapsed)));
    const weight=damp('weight',rest?.73*balance+.13*Math.sin(1.95*elapsed):0,6,dt);

    const roll=damp('roll',s.habit==='roll' && !still?curve((t-.15)*4)*curve((.88-t)*4):0,14,dt);
    const restYaw={perch:.82,sleep:.93,loaf:-.37,side:-1.12,roll:-1.15,prone:-.89};
    const turn = supper ? mix(s.direction<0 ? -.89 : 1.01,.59,curve((t-.22)*5))
      : perch && !s.approach && !s.doze ? .32
      : moving ? facing*1.23
      : chase ? facing*.91
      : low ? restYaw[s.habit]
      : -.77*stretch-.82*sniff-.76*scratch;
    // Kepala mulai berbelok sebelum bahu, pinggul menyusul.
    const visiting=s.mode==='garden' && !s.roaming;
    const goal=s.dining ? .60 : s.roaming ? s.gardenYaw??0 :
      visiting && s.habit==='sniff' ? -1.94 :
      visiting && s.habit==='look' ? (s.platform ? .48 : s.location==='kitchen'?-1.41:1.41) : turn || (s.face||0);
    const aim=previousYaw+Math.atan2(Math.sin(goal-previousYaw),Math.cos(goal-previousYaw));
    const heading=damp('head',aim,moving?14:11,dt);
    const yaw=damp('yaw',aim,moving?9:7.8,dt);
    const angular=dt>0 ? (yaw-previousYaw)/dt : 0;
    previousYaw=yaw;
    const lead=still ? 0 : .38*Math.tanh((heading-yaw)*2.4);
    const bank=damp('bank',still?0:Math.tanh(angular*.23)*stand,17,dt);
    const pivot=damp('pivot',still?0:(s.pivot||0),24,dt);
    const trail=damp('trail',bank,8,dt);
    // Pertahankan fase napas ketika Mimi mulai tidur atau terbangun.
    breathPhase+=dt*(2.35-1.2*unit(side+curl)+gait*.72);
    // Tarik napas sedikit lebih singkat daripada embusan. Fase tetap kontinu.
    const breath=Math.sin(breathPhase+.17*Math.sin(breathPhase))*(.017+.015*unit(side+curl))*(still ? .32 : 1);
    const leap=unit((s.arc||0)/.57+(s.lift||0)/.67+(s.bound||0));
    const seat=damp('seat',perch?curve((t*24-1.53)/.32):0,17,dt);
    const window=blend('window',perch?1:0,4);
    const stalk=damp('stalk',Math.max(s.gather||0,s.crouch||0),airborne?34:20,dt)*stand;
    const beat=phase*2*Math.PI;
    const bob=still?0:gait*Math.cos(2*beat-.28)*(.019+.026*run);
    const pelvis=still?0:gait*Math.cos(2*beat+.94)*(.024+.032*run);
    const spine=still?0:gait*Math.sin(beat+.55);
    const chin=damp('chin',bob,20,dt);
    if((s.impact||0)>prevImpact+.1)impactTime=0;
    prevImpact=s.impact||0;
    impactTime+=dt;
    const absorb=still?0:Math.sin(impactTime*23)*Math.exp(-impactTime*9.5);
    const crouch=.194*stalk+.164*absorb+.056*pivot;
    const flex=still?0:run*gait*Math.sin(beat*2-.52);
    const momentum=still?0:damp('momentum',Math.min(1,velocity/2.65),12,dt);
    // Saat melambat beban berpindah ke depan, lalu bahu kembali tegak.
    const trailingSpeed=damp('trailingSpeed',momentum,5.4,dt);
    const brake=still||airborne?0:Math.max(0,trailingSpeed-momentum);
    const pitch=still?0:damp('pitch',.24*brake+(s.lift||0)*(.5-(s.reach||0))-.12*stalk+.25*absorb,18,dt);
    const faceYaw=Math.atan2(Math.sin(yaw),Math.cos(yaw));
    const glance=-.34*faceYaw*(1-curve((Math.abs(faceYaw)-2.1)/1.04));
    return {brake,weight,toe,ear,glance,length,flex,momentum,pitch,absorb,bank,trail,pivot,breath,loft,pelvis,spine,chin,lead,seat,window,phase,run,gait,flat,stand,curl,loaf,down,side,roll,stretch,sniff,scratch,yaw,leap,stalk,bob,crouch};
  };
}
