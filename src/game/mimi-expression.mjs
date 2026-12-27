// Pegas teredam kritis dengan solusi analitik. dt dalam detik.
export function spring() {
  let value = 0, velocity = 0;
  return (goal, rate, dt) => {
    const offset = value - goal;
    const change = velocity + rate * offset;
    const decay = Math.exp(-rate * dt);
    velocity = (velocity - rate * change * dt) * decay;
    value = goal + (offset + change * dt) * decay;
    return value;
  };
}

export function expressions(random = Math.random) {
  const settle = spring(), listenLeft = spring(), listenRight = spring();
  let caress = 0, release = -10;
  const ease = u => u*u*(3-2*u);
  const chin = spring(), ear = spring(), cheek = spring(), crown = spring();
  let tapped = -10, pawAt = -10, pawSide = 1, lastMove = -10, lastX = 0;
  const gazeX = spring(), gazeY = spring(), neckX = spring(), neckY = spring();
  const bite = spring(), touch = spring(), tilt = spring(), stalk = spring(), ribbon = spring();
  let until = -1, x = 0, y = 0, next = 1.1, side = 1;
  let blinkAt = 1.7, flickAt = 2.6, glanceX = 0, glanceY = 0;
  return {
    boop(t) { tapped = t; },
    notice(t, px, py, mouse = false) {
      const elapsed = t - lastMove;
      if (mouse && elapsed > 0 && elapsed < .18 && Math.abs(px - lastX) > .12 &&
          Math.abs(px - lastX) / elapsed > 3 && py > -.65 && py < .25 && t - pawAt > 1.6) {
        pawAt = t;
        pawSide = Math.sign(px) || 1;
      }
      if (elapsed > 0) { lastMove = t; lastX = px; }
      until = t + 2.2; x = px; y = py;
    },
    frame(t, dt, s, still, sleep) {
      if (t >= next) {
        glanceX = random() < .45 ? 0 : random() * 1.1 - .55;
        glanceY = glanceX ? random() * .45 - .12 : 0;
        next = t + 1.4 + random() * 2.6;
      }
      const free = !still && !s.flutter && !s.drag && s.lookAt == null && (s.mode !== 'play' || s.motion === 'rest') &&
        !s.biting && !s.petted && (!s.habit || s.habit === 'idle');
      const interested = free && t < until;
      const targetX = interested ? x : free ? glanceX : s.lookX;
      const targetY = interested ? y : free ? glanceY : s.lookY;
      const zone = s.contact?.zone, sideOfTouch = s.contact?.side || 0;
      const liftChin = chin(zone === 'chin' ? 1 : 0, 17, dt);
      const rub = cheek(zone === 'cheek' ? sideOfTouch : 0, 19, dt);
      const press = crown(zone === 'crown' ? 1 : 0, 20, dt);
      const fold = ear(zone === 'ear' ? sideOfTouch : 0, 24, dt);
      const boop = t - tapped >= .38 ? 0 : Math.sin(Math.PI * Math.min(1, (t - tapped) / .38)) ** 2;
      const paw = t - pawAt < .48 && free && s.gesture === 'idle' && s.mode === 'play'
        ? pawSide * Math.sin(Math.PI * Math.min(1, (t - pawAt) / .48)) ** 2 : 0;
      const gx = gazeX(targetX * (1 - sleep), 42, dt);
      const gy = gazeY(targetY * (1 - sleep), 42, dt);
      const hx = neckX(gx, 13, dt), hy = neckY(gy, 13, dt);
      const pet = touch(s.petted ? 1 : 0, s.petted ? 23 : 10, dt);
      const lean = tilt(still ? 0 : interested ? -.16 * gx : -.08 * gx, 8, dt);
      const hunt = stalk(s.mode === 'play' && s.motion === 'stalk' ? 1 : 0, 17, dt);
      // Telinga dekat sumber bergerak lebih cepat daripada leher dan telinga jauh.
      const attention = interested && sleep < .08 ? gx : 0;
      const swivelL = listenLeft(attention * (attention < 0 ? .34 : .12), 26, dt);
      const swivelR = listenRight(attention * (attention > 0 ? .34 : .12), 26, dt);
      if (s.petted && !still) caress += dt;
      else {
        if (caress >= .36) release = t;
        caress = 0;
      }
      if (!free || sleep > .08 || s.petted) release = -10;
      // Jangan menumpuk kedipan biasa di atas mata yang baru terbuka.
      const relaxed = t-release < .65;
      if (t > blinkAt + .26 || (relaxed && blinkAt < release+.85))
        blinkAt = t + 2.1 + random() * 3.8;
      const u = t - blinkAt;
      const blink = u < 0 ? 1 : u < .09 ? 1-ease(u/.09) : ease((u-.09)/.17);
      const lid = relaxed ? ease((t-release)/.65) : blink;
      if (t > flickAt + .4) {
        flickAt = t + 2 + random() * 5;
        side = random() < .5 ? -1 : 1;
      }
      const phase = Math.max(0, (t - flickAt) / .4);
      const flick = still ? 0 : Math.sin(phase * Math.PI * 3) * Math.sin(phase * Math.PI) * .15;
      const bow = ribbon(still ? 0 : lean - pet * .13 + s.gait * .07 + (s.impact || 0) * .23, 15, dt);
      // Remas bergantian setelah Mimi tenang. Lepaskan pose sebelum berlari atau tos.
      const resting = !still && !(sleep > .08) && !s.drag && !s.biting && !(s.gait > .05) &&
        (!s.habit || s.habit === 'idle') && (!s.gesture || s.gesture === 'idle' || s.gesture === 'pet') &&
        (!s.motion || s.motion === 'rest');
      const strength = settle(resting && s.petted ? 1 : 0, resting ? 6 : 24, dt);
      const knead = resting ? strength : 0;
      const shift = Math.sin(t * 7.2) * knead;
      return { swivelL:still?0:swivelL, swivelR:still?0:swivelR, knead, shift, liftChin, rub, press, fold, boop, paw, bite: bite(s.biting ? 1 : 0, 24, dt), gx, gy, hx, hy, pet, lean, hunt, lid, bow, left: side < 0 ? flick : 0, right: side > 0 ? flick : 0 };
    },
  };
}

// Koordinat relatif kepala, termasuk saat Mimi menunduk atau melompat.
export function contact(x, y) {
  const side = Math.sign(x);
  if (Math.hypot(x, y + .13) < .112) return { zone:'nose', side:0 };
  if (y > .42 && y < .9 && Math.abs(Math.abs(x) - .53) < .22) return { zone:'ear', side };
  if ((x/.86)**2 + (y/.7)**2 > 1) return null;
  if (y < -.26 && Math.abs(x) < .4) return { zone:'chin', side:0 };
  if (y > .22) return { zone:'crown', side:x };
  return { zone:'cheek', side };
}
