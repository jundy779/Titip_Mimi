// Suara Mimi disintesis langsung dengan Web Audio: tanpa file rekaman.
// Baru berbunyi setelah sentuhan pertama (aturan autoplay browser) dan bisa dimatikan.
export const soundKey = 'mimi-sound-v1';

export function makeVoice(storage = globalThis.localStorage) {
  let enabled = true;
  try { enabled = storage?.getItem(soundKey) !== 'off'; } catch {}
  let ctx = null, master = null, purrNode = null, lastMeow = -Infinity;
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;

  let unlocked=false, paused=false;
  function audio() {
    if (!enabled || !AC || paused || !unlocked) return null;
    try {
      if (!ctx) {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = .55;
        master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') ctx.resume().catch(()=>{});
      return ctx;
    } catch { return null; }
  }
  function noiseBuffer(a, seconds, brown = false) {
    const buf = a.createBuffer(1, Math.floor(a.sampleRate * seconds), a.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      if (brown) { last = (last + .02 * white) / 1.02; data[i] = last * 3.5; } else data[i] = white;
    }
    return buf;
  }

  // Meong anak kucing: nada naik lalu turun, disaring dua formant.
  function meow(kind = 'soft') {
    const a = audio();
    if (!a) return;
    const now = a.currentTime;
    if (now - lastMeow < .9) return;
    lastMeow = now;
    const shape = {
      soft: [560, 820, 520, .5, .1], happy: [680, 1050, 760, .38, .13],
      sleepy: [460, 600, 380, .85, .08], ask: [600, 900, 700, .55, .11],
    }[kind] || [560, 820, 520, .5, .1];
    const [low, high, finish, duration, vol] = shape;
    const pitch=.76+Math.random()*.105;
    const f0=low*pitch, peak=high*pitch, end=finish*pitch;
    const len=duration*(1.04+Math.random()*.19);
    const osc = a.createOscillator();
    // Timbre vokal lembut. Nada dasar dan harmonik turun bertahap.
    osc.setPeriodicWave(a.createPeriodicWave(new Float32Array(9),
      Float32Array.of(0,1,.55,.34,.19,.14,.085,.046,.021)));
    osc.frequency.setValueAtTime(f0, now);
    // Serangan vokal sedikit serak, lalu rahang terbuka dan menutup.
    osc.frequency.exponentialRampToValueAtTime(f0*.94, now + len*.065);
    osc.frequency.exponentialRampToValueAtTime(peak, now + len * .32);
    osc.frequency.exponentialRampToValueAtTime(peak*(kind==='ask'?.99:.88), now + len*.59);
    osc.frequency.exponentialRampToValueAtTime(end, now + len);
    const vib = a.createOscillator(), vibGain = a.createGain();
    vib.frequency.value = 6+Math.random()*2; vibGain.gain.setValueAtTime(2,now);
    vibGain.gain.linearRampToValueAtTime(kind==='sleepy'?5:10,now+len*.67);
    vibGain.gain.linearRampToValueAtTime(2,now+len);
    vib.connect(vibGain).connect(osc.frequency);
    const env = a.createGain();
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(vol, now + .05);
    env.gain.setValueAtTime(vol, now + len * .6);
    env.gain.exponentialRampToValueAtTime(.0005, now + len);
    const out = a.createGain(); out.gain.value = 1;
    for (const [f, q, g] of [[930, 2.2, 1.2], [1850, 3.4, .83], [3150, 5, .36]]) {
      const bp = a.createBiquadFilter();
      bp.type = 'bandpass'; bp.Q.value = q;
      bp.frequency.setValueAtTime(f * .8, now);
      bp.frequency.linearRampToValueAtTime(f*1.16, now + len * .35);
      bp.frequency.exponentialRampToValueAtTime(f*.63, now+len);
      const gain = a.createGain(); gain.gain.value = g;
      osc.connect(bp).connect(gain).connect(env);
    }
    env.connect(out).connect(master);
    osc.start(now); vib.start(now);
    osc.stop(now + len + .05); vib.stop(now + len + .05);
  }

  // Dengkur: derau cokelat yang denyutnya sekitar 25 kali per detik.
  function purr(on) {
    const a = on ? audio() : ctx;
    if (!a) return;
    const now = a.currentTime;
    if (on && !purrNode) {
      const src = a.createBufferSource();
      src.buffer = noiseBuffer(a, 2, true); src.loop = true;
      const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
      const pulse = a.createGain(); pulse.gain.value = .5;
      const lfo = a.createOscillator(), depth = a.createGain();
      lfo.frequency.value = 25; depth.gain.value = .5;
      lfo.connect(depth).connect(pulse.gain);
      const breath=a.createOscillator(), depthBreath=a.createGain(), air=a.createGain();
      air.gain.value=.78; breath.frequency.value=.39; depthBreath.gain.value=.21;
      // Kecepatan dengkur mengikuti tarikan napas.
      const pulseDrift=a.createGain();
      pulseDrift.gain.value=1.65;
      breath.connect(pulseDrift).connect(lfo.frequency);
      breath.connect(depthBreath).connect(air.gain); breath.start(now);
      const vol = a.createGain(); vol.gain.setValueAtTime(0, now); vol.gain.linearRampToValueAtTime(.36, now + .35);
      src.connect(lp).connect(pulse).connect(air).connect(vol).connect(master);
      src.start(now); lfo.start(now);
      purrNode = { src, lfo, breath, vol };
    } else if (!on && purrNode) {
      const node = purrNode; purrNode = null;
      node.vol.gain.cancelScheduledValues(now);
      node.vol.gain.setValueAtTime(node.vol.gain.value, now);
      node.vol.gain.linearRampToValueAtTime(0, now + .4);
      node.src.stop(now + .45); node.lfo.stop(now + .45); node.breath.stop(now+.45);
    }
  }

  function burstNoise(times, freq, vol, len) {
    const a = audio();
    if (!a) return;
    const now = a.currentTime, buf = noiseBuffer(a, len);
    times.forEach(offset => {
      const src = a.createBufferSource(); src.buffer = buf;
      const hp = a.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = freq; hp.Q.value = 1.2;
      const g = a.createGain();
      g.gain.setValueAtTime(vol, now + offset); g.gain.exponentialRampToValueAtTime(.0005, now + offset + len);
      src.connect(hp).connect(g).connect(master);
      src.start(now + offset); src.stop(now + offset + len + .02);
    });
  }
  function tone(from, to, len, vol, type = 'sine', at = 0) {
    const a = audio();
    if (!a) return;
    const now = a.currentTime + at, osc = a.createOscillator(), g = a.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, now); osc.frequency.exponentialRampToValueAtTime(to, now + len);
    g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(.0005, now + len);
    osc.connect(g).connect(master); osc.start(now); osc.stop(now + len + .02);
  }

  function footfall(run, room, landing=false) {
    if(!enabled || !unlocked || paused)return;
    const grass=room==='sakura', tile=room==='bath'||room==='kitchen';
    const strength=landing?1.8:1;
    const freq=(grass?235:tile?440:305)*(1+Math.random()*.18);
    burstNoise(landing?[0,.064]:[0],freq,(.036+.026*run)*strength,landing?.12:.064);
    if(grass)burstNoise([.014],1380+Math.random()*450,.019*strength,.115);
    if(tile)burstNoise([.009],1080,.021*strength,.043);
  }
  return {
    get enabled() { return enabled; },
    unlock() { unlocked=true; audio(); },
    pause(value) {
      paused=value;
      if(value)purr(false);
      master?.gain.setTargetAtTime(enabled && !paused ? .55 : 0,ctx.currentTime,.015);
    },
    setEnabled(on) {
      enabled = Boolean(on);
      try { storage?.setItem(soundKey, enabled ? 'on' : 'off'); } catch {}
      if (!enabled) purr(false);
      else audio();
      master?.gain.setTargetAtTime(enabled && !paused ? .55 : 0,ctx.currentTime,.012);
    },
    meow, purr,
    crunch(i=0) {
      burstNoise([0,.027],1720+Math.random()*880,.18-i*.033,.049);
      burstNoise([.018],570,.105,.093);
    },
    splash() {
      burstNoise([0,.075,.18],660,.083,.21);
      tone(390,890,.105,.044,'sine',.03);
      tone(670,1160,.081,.03,'sine',.18);
      for(const delay of [.32,.47,.69]){
        const pitch=530+Math.random()*300;
        tone(pitch,pitch*1.51,.072,.014,'sine',delay);
      }
    },
    wash(id) {
      burstNoise([0,.046],850+Math.random()*780,.09,.16);
      tone(410+id*32,870+Math.random()*320,.084,.041,'sine',.035);
    },
    shake() {
      for(let i=0;i<6;i++) {
        burstNoise([.21+i*.091],700+Math.random()*1250,.088,.124);
        tone(790+Math.random()*340,1460,.062,.024,'sine',.32+i*.089);
      }
    },
    step: footfall,
    land(room) { footfall(1,room,true); },
    pop: () => tone(900, 240, .09, .12),
    chirp: () => { tone(1300, 1900, .1, .08, 'triangle'); tone(1500, 2200, .1, .07, 'triangle', .13); },
    sparkle: () => { tone(1800, 2600, .18, .05); tone(2400, 3200, .2, .04, 'sine', .08); },
  };
}
