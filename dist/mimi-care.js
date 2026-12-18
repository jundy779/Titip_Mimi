// Waktu simulasi dalam detik. Sampel pose dan bunyi mengikuti ketukan yang sama.
const clamp = t => Math.max(0,Math.min(1,t));
export function smooth(t) {
  const x=clamp(t);
  return x*x*(3-2*x);
}
export const bites = [.39,.61,.835];
export function careMotion() {
  let start=-Infinity, dry=-Infinity, stroke=-Infinity, direction=1, next=0, origin;
  const foamAt=Array(6).fill(-Infinity);
  return {
    reset() {
      start=dry=stroke=-Infinity;
      origin=null;
      foamAt.fill(-Infinity);
    },
    offer(t,point) {
      if(t-start<1.32)return false;
      origin=point?{x:point.x,y:point.y,z:1.21}:{x:.82,y:.44,z:1.21};
      start=t;
      next=0;
      return true;
    },
    wash(t,id,last) {
      foamAt[id]=stroke=t;
      direction=Math.sign(Math.cos(id*2.4));
      if(last) dry=t;
    },
    frame(t,reduced,voice) {
      const age=Math.min(2,t-start), eating=age<1.32, shakeAge=Math.min(2,t-dry);
      const chew=eating?Math.max(...bites.map(at=>Math.exp(-(((age-at+.048)/.061)**2)))):0;
      while(next<bites.length && age>=bites[next] && origin) {
        if(age-bites[next]<.18) voice?.crunch(next);
        next++;
      }
      const power=reduced?0:1;
      const rinse=shakeAge>=.97?0:power*Math.sin(Math.PI*clamp((shakeAge-.12)/.85))**2;
      const rub=t-stroke>=.46?0:power*direction*Math.sin(Math.PI*clamp((t-stroke)/.46))**2;
      return {
        age, eating, chew, origin, foamAt, shakeAge, rinse, rub,
        eatLean:power*smooth(age/.33)*(1-smooth((age-.46)/.57)),
        shake:rinse*Math.sin(shakeAge*33),
        bodyShake:rinse*Math.sin(shakeAge*33-1.28),
        lick:age>1.01 && age<1.22,
        travel:smooth(age/.34), biteSize:1-smooth((age-.31)/.16),
        refill:smooth((age-1.09)/.23)
      };
    }
  };
}
