import {spring} from './mimi-expression.mjs';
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
    const playing=s.mode==='play' && s.motion!=='rest';
    const moving=s.approach||s.habit==='wander'||s.habit==='dash'||s.habit==='follow';
    const airborne=s.bound>0||s.motion==='pounce'||s.lift>.01;
    const dist=dt>0 && Math.abs(delta)<.4 && !airborne && (moving||playing) ? Math.abs(delta):0;
    const velocity=dist/(dt||1);
    if (moving && s.direction) facing=s.direction;
    else if (dist>.0001) facing=Math.sign(delta);
    else if (playing && !airborne && Math.abs(s.ballX-s.catX)>.2) facing=Math.sign(s.ballX-s.catX);
    const run=damp('run',curve((velocity-.85)/1.12),18,dt);
    phase=(phase+dist/mix(.72,1.08,run))%1;
    const gait=damp('gait',unit(velocity/.47),airborne?36:23,dt);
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
    const rise=active?1:Math.max(stretch,sniff);
    const stand=damp('stand',rise,active?15:9,dt);
    const down=damp('down',low?1:0,low?8:11,dt);
    const flat=Math.min(1,stand+down);
    const loft=damp('hips',rise,active?11.4:8,dt);
    const loaf=damp('loaf',+(s.habit==='loaf'),8,dt);
    const curl=damp('curl',+(s.habit==='sleep'||!!s.doze),7,dt);
    const side=damp('side',+(s.habit==='side'),8,dt);
    const roll=damp('roll',s.habit==='roll' && !still?curve((t-.15)*4)*curve((.88-t)*4):0,14,dt);
    const restYaw={perch:.82,sleep:.93,loaf:-.37,side:-1.12,roll:-1.15,prone:-.89};
    const turn = supper ? mix(s.direction<0 ? -.89 : 1.01,.59,curve((t-.22)*5))
      : perch && !s.approach && !s.doze ? .32
      : moving ? facing*1.23
      : chase ? facing*.91
      : low ? restYaw[s.habit]
      : -.77*stretch-.82*sniff-.76*scratch;
    // Kepala mulai berbelok sebelum bahu, pinggul menyusul.
    const aim=turn || (s.face||0);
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
    const breath=Math.sin(breathPhase)*(.017+.015*unit(side+curl))*(still ? .32 : 1);
    const leap=unit((s.lift||0)/.67+(s.bound||0));
    const seat=damp('seat',perch?curve((t*24-1.53)/.32):0,17,dt);
    const window=blend('window',perch?1:0,4);
    const stalk=damp('stalk',s.crouch||0,airborne?34:20,dt)*stand;
    const beat=phase*2*Math.PI;
    const bob=still?0:gait*Math.cos(2*beat-.28)*(.019+.026*run);
    const pelvis=still?0:gait*Math.cos(2*beat+.94)*(.024+.032*run);
    const spine=still?0:gait*Math.sin(beat+.55);
    const chin=damp('chin',bob,20,dt);
    const crouch=.2*stalk+damp('impact',.16*(s.impact||0),33,dt)+.056*pivot;
    return {bank,trail,pivot,breath,loft,pelvis,spine,chin,lead,seat,window,phase,run,gait,flat,stand,curl,loaf,down,side,roll,stretch,sniff,scratch,yaw,leap,stalk,bob,crouch};
  };
}
