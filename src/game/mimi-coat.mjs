// Pola digambar sekali di atlas UV. Sumbu tengah dada ada di u=.5,
// sedangkan punggung melintasi batas kiri dan kanan tekstur.
export function paintCoat(g, n, kind) {
  g.save();
  g.scale(n/512,n/512);
  const grad=g.createLinearGradient(0,0,0,512);
  const head=kind==='head', paw=kind==='leg', tail=kind==='tail';
  const colors=head ? ['#e79755','#ffcb84','#ffe1a1','#fff4df']
    : paw ? ['#de8344','#f3aa59','#ffdb97','#fff7e6']
    : ['#f3af65','#ffc379','#f5b061','#ffcb83'];
  colors.forEach((color,i)=>grad.addColorStop([0,.43,.69,1][i],color));
  g.fillStyle=grad;
  g.fillRect(0,0,512,512);
  const stroke = (d,c) => {g.fillStyle=c;g.fill(new Path2D(d));};
  const ivory='#fff5df', copper='#ce723c';
  if(head) {
    for(const side of [-1,1]){
      g.save(); g.translate(256,0);g.scale(side,1);
      stroke('M-1 186 Q6 256 22 307 L21 299 Q37 332 65 337 L59 330 Q112 354 156 332 L143 348 Q193 327 256 345 V512 H-1Z',ivory);
      stroke('M-1 0 H16 Q15 132 0 187 Q-6 99 -1 0',copper);
      stroke('M26 0 H54 Q33 87 33 150 L27 137 L22 161 Q18 96 26 0',copper);
      stroke('M65 0 H101 Q62 57 61 136 L55 120 L51 135 Q52 42 65 0','#dc8041');
      // Tepi warna gading di pipi terurai mengikuti lengkung tulang pipi.
      stroke('M12 278 Q25 310 60 325 L47 323 Q79 344 119 337 Q73 360 30 332Z','#fff6deaa');
      stroke('M36 166 Q41 101 53 98 Q45 142 36 166 M70 135 Q76 92 99 65 Q81 103 70 135','#ffe6aa9c');
      stroke('M256 205 Q197 178 162 232 L172 212 Q128 226 73 302 Q124 273 171 249 L167 258 Q217 229 256 260Z',copper);
      stroke('M256 304 Q186 232 89 324 Q166 299 183 301 L178 306 Q229 301 256 323Z','#db7f45');
      stroke('M80 312 Q106 281 144 274 L124 284 Q162 269 185 274 Q129 280 80 312','#ffe6aa94');
      g.restore();
    }
  } else if (tail) {
    for(const y of [82,158,233,310])stroke('M0 '+y+' q122 -25 262 -4 t250 4 v36 q-96 -21 -250 -10 t-262 10Z',copper);
    stroke('M0 0 H512 V68 Q356 43 311 63 L323 54 Q176 75 80 52 L90 58 L0 68Z',ivory);
  } else if(kind==='rear') {
    stroke('M0 104 Q124 93 199 211 Q112 167 0 176Z M512 104 Q388 93 313 211 Q400 167 512 176Z','#df8647');
    stroke('M0 216 Q91 195 161 275 Q83 247 0 284Z M512 216 Q421 195 351 275 Q429 247 512 284Z','#dd7e40');
  } else if(paw) {
    stroke('M0 315 Q179 346 210 318 L200 335 Q250 300 284 319 T512 315 V512 H0Z',ivory);
    stroke('M0 186 Q104 164 191 233 Q86 206 0 228Z M512 186 Q408 164 321 233 Q426 206 512 228Z',copper);
  } else {
    for(const side of [-1,1]){
      g.save();g.translate(256,0);g.scale(side,1);
      stroke('M-1 0 H88 Q101 163 61 212 L70 202 Q45 249 48 286 Q33 314 62 387 L56 366 Q66 417 136 512 H-1Z',ivory);
      for(const [y,l] of [[68,128],[183,96],[272,144],[330,102],[419,132]]){
        g.save();g.translate(256,y);
        stroke('M0 -40 Q-85 -41 -'+l+' 12 Q-81 -10 -76 5 L-92 18 Q-56 4 0 26Z',copper);
        g.restore();
      }
      g.restore();
    }
  }
  // Lapisan halus di bawah garis bulu membantu memperlihatkan volume pipi.
  if(head)for(const x of [171,341]){
    const blush=g.createRadialGradient(x,288,4,x,288,59);
    blush.addColorStop(0,'#ff8f7354');blush.addColorStop(1,'#ffb36c00');
    g.fillStyle=blush;g.fillRect(x-60,228,120,120);
  }
  // Sapuan pendek searah pertumbuhan bulu.
  let seed=192;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  // Gugus meruncing berganti arah di pipi, tengkuk dan dada.
  for(let i=0;i<1080;i++){
    const x=rand()*512,y=rand()*512;
    const fan=head?Math.exp(-(((y-285)/91)**2)):0;
    const direction=Math.tanh((x-256)/65);
    const lean=direction*(.26+fan*1.36)+.15*Math.sin(y*.07+x*.031);
    const length=7+18*rand();
    g.fillStyle=i%4===0?'#9c482417':i%3===0?'#fff9dc3a':'#ffe9b425';
    for(let j=0;j<3;j++){
      const a=x+j*2.6,b=y+rand()*6,h=length*(.56+.44*rand()),d=lean*h;
      g.beginPath();g.moveTo(a-1.2,b);
      g.quadraticCurveTo(a+d*.34,b+h*.65,a+d,b+h);
      g.quadraticCurveTo(a+d*.42+1.5,b+h*.53,a+1.3,b);
      g.fill();
    }
  }
  g.lineCap='round';
  for(let i=0;i<4900;i++){
    const x=rand()*512,y=rand()*512,dx=(x-256)*(head ? .069 : .034)+2.8*Math.sin(y*.05);
    // Bulu pipi tumbuh ke samping. Kelompok helai mengikuti lengkung yang sama.
    const long=i%5===0;
    if(head&&long&&y>230&&y<405){
      const sweep=dx*1.35;
      g.lineWidth=1.15;g.strokeStyle='#fff7dc44';
      for(const shift of [-2,2]){
        g.beginPath();g.moveTo(x,y+shift);
        g.quadraticCurveTo(x+sweep*.7,y+3+shift,x+sweep,y+9+shift);
        g.stroke();
      }
    }
    if(!head && long){
      // Serat halus berpasangan di sisi badan mengikuti arah pertumbuhan bulu.
      g.lineWidth=.95;g.strokeStyle='#fff3ce45';
      g.beginPath();g.moveTo(x-1,y+1);g.quadraticCurveTo(x+dx*.52-2,y+9,x+dx-1,y+14);g.stroke();
      g.strokeStyle='#9d52241a';
      g.beginPath();g.moveTo(x+2,y);g.quadraticCurveTo(x+dx*.52+2,y+8,x+dx+1,y+13);g.stroke();
    }
    g.lineWidth=long?1.9:.85;
    g.strokeStyle=i%3?(long?'#fff4d628':'#fffbe822'):'#a6593214';
    g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+dx*.6,y+6,x+dx,y+(long?15:4)+rand()*7);g.stroke();
  }
  g.restore();
}
