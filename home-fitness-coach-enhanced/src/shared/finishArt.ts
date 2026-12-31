/** Original artwork shared by the live celebration and the exported movie.
 * Units are design pixels. No photos, remote assets or user identifiers. */
export const FINISHERS = [
  { name: "Solar", animal: "Tiger", sky: "#801e39", night: "#251331", light: "#ff953b", flash: "#ffe293", fur: "#ff9934", glove: "#e14326", band: "#e13635" },
  { name: "Volt", animal: "Fox", sky: "#055990", night: "#081a3b", light: "#1be4e5", flash: "#b2fff3", fur: "#2cd3df", glove: "#107ad8", band: "#1173df" },
  { name: "Orbit", animal: "Panda", sky: "#68319e", night: "#190f39", light: "#da8cff", flash: "#ffe6fe", fur: "#fff7eb", glove: "#8156ef", band: "#d54091" },
];
type Brush = CanvasRenderingContext2D;
const ink = "#16162f", snow = "#fff7de", gold = "#ffcb43", turn = 2 * Math.PI;
const unit = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => 1 - (1 - unit(x)) ** 3;
const pop = (x: number) => 1 + 2.7 * (unit(x)-1)**3 + 1.7 * (unit(x)-1)**2;
const pulse = (x: number, length: number) => Math.sin(Math.PI * unit(x / length));
const paths = new Map<string, Path2D>();

function shape(c: Brush, d: string, color: string, edge = 0) {
  if (!paths.has(d)) paths.set(d, new Path2D(d));
  const p = paths.get(d)!;
  c.fillStyle = color; c.fill(p);
  if (edge) { c.strokeStyle = ink; c.lineWidth = edge; c.stroke(p); }
}
function oval(c: Brush, x: number, y: number, w: number, h: number, color: string, edge = 0) {
  c.beginPath(); c.ellipse(x, y, w, h, 0, 0, turn);
  c.fillStyle = color; c.fill();
  if (edge) { c.strokeStyle = ink; c.lineWidth = edge; c.stroke(); }
}
function star(c: Brush, x: number, y: number, size: number, color: string) {
  c.save(); c.translate(x,y); c.scale(size,size);
  shape(c,"M0 -1 Q.08 -.12 .85 0 Q.08 .12 0 1 Q-.08 .12 -.85 0 Q-.08 -.12 0 -1",color);
  c.restore();
}

// Swing each arm around the shoulder, then extend the elbow for a foreshortened glove.
function champion(c: Brush, style: number, t: number) {
  const { fur, glove, band, light } = FINISHERS[style];
  const fox = style === 1, bear = style === 2;
  const leap = pulse(t-.28,.82), land = pulse(t-1.1,.21);
  const charge = pulse(t,.28), cheer = pulse(t-1.36,.47) + pulse(t-1.94,.38);
  const breath = Math.sin(t*4);
  const spin = style === 2 ? turn * unit((t-.34)/.68) : 0;
  const dash = style === 1 ? -340*(1-ease(t/.47)) + leap*42 : 0;
  oval(c,0,149,111-50*leap,14-6*leap,"#0b0f3480");
  c.save();
  c.translate(dash, 8-51*leap-11*cheer+3*breath);
  c.rotate(spin + .12*charge - .09*cheer - .14*leap);
  const squash = charge*.17 + land*.22;
  c.translate(0,138); c.scale(1+squash,1-squash); c.translate(0,-138);
  // Tail and the headband knot trail the body's movement.
  if (!bear) {
    c.save(); c.translate(-31,81); c.rotate(.21*breath+.42*leap);
    shape(c,"M0 -8 Q-62 0 -92 -49 L-93 -38 L-106 -53 Q-120 37 0 18Z",fur,6);
    shape(c,"M-92 -42 L-94 -34 L-104 -46 Q-108 -14 -82 0 L-82 -11 L-67 -6 L-70 -22Z",fox?snow:ink);
    c.restore();
  }
  for (const side of [-1,1]) {
    c.save(); c.scale(side,1); c.translate(21,78); c.rotate(-.14 - leap*(side===1?.78:.33));
    shape(c,"M-23 6 L-1 53 L41 48 L24 -6Z",ink,5);
    shape(c,"M-3 40 Q9 33 29 40 L54 48 Q65 54 57 66 L0 66 Q-8 63 -3 40Z",glove,6);
    shape(c,"M-1 57H59V63H-1Z",snow);
    shape(c,"M17 39H29L24 50H12Z",gold);
    c.restore();
  }
  shape(c,"M-44 7 Q0 -24 44 7L52 84Q3 109 -52 84Z",glove,7);
  shape(c,"M-37 18 L0 35 L39 15 L32 73 Q0 84 -32 73Z",ink);
  shape(c,"M6 36 L-20 60 H-4 L-10 78 L18 49 H3Z",gold);
  shape(c,"M-52 76 Q0 91 52 76 L52 87 Q0 105 -52 87Z",gold,4);
  for (const side of [-1,1]) {
    c.save(); c.translate(-60,-50); c.rotate(.18*Math.sin(8*t+side)+side*.25+leap*.46);
    shape(c,"M0 0 Q-65 19 -107 -8 L-91 15 L-101 28 Q-37 38 5 14Z",band,5);
    c.restore();
  }
  c.save(); c.translate(0,-52 + 4*Math.sin(t*5)); c.rotate(.055*Math.sin(t*5)-.16*charge);
  for (const side of [-1,1]) {
    c.save(); c.scale(side,1);
    if (fox) {
      shape(c,"M30 -56 Q78 -115 84 -94 L88 -7Z",fur,7);
      shape(c,"M51 -53 L77 -83 L79 -28Z",ink);
    } else {
      oval(c,62,-51,33,34,bear?ink:fur,7);
      oval(c,63,-50,19,19,bear?"#71577d":ink);
    }
    c.restore();
  }
  shape(c,"M-88 3 Q-87 -74 0 -73 Q87 -74 88 3 L95 27 L86 26 Q78 72 0 73 Q-78 72 -86 26 L-95 27Z",fur,7);
  for (const side of [-1,1]) {
    c.save(); c.scale(side,1);
    if (!fox && !bear) shape(c,"M7 -70L29 -68L15 -44ZM47 -61L62 -54L45 -41ZM84 1L62 9L84 15ZM85 21L68 26L81 33Z",ink);
    shape(c,"M0 22Q25 13 40 27L79 17Q67 68 0 69Z",snow);
    if (bear) oval(c,39,10,27,32,ink);
    const blink = Math.abs(t-1.15)<.065 || Math.abs(t-2.73)<.07;
    if (blink || cheer>.35) {
      shape(c,"M18 16Q35 -16 54 14Q35 6 18 21Z",bear?snow:ink);
    } else {
      oval(c,36,9,15,20,ink);
      oval(c,31,4,6,7,"white");
      oval(c,40,17,3,3,light);
    }
    oval(c,59,29,11,5,"#f07b66");
    c.restore();
  }
  shape(c,"M-11 21 Q0 17 11 21 Q12 27 0 31Q-12 27 -11 21ZM-22 38 Q0 43 22 38 Q18 61 0 61 Q-18 61 -22 38Z",ink);
  shape(c,"M-12 53Q0 42 12 53Q0 63 -12 53Z","#ff858b");
  shape(c,"M-85 -40 Q0 -26 85 -40L90 -17Q0 -1 -90 -17Z",band,5);
  shape(c,"M-18 -23L0 -42L18 -23L0 -4Z",gold,4);
  star(c,0,-23,11,snow);
  const crown = pop((t-1.02)/.4);
  if (crown>0) {
    c.save(); c.translate(7,-85-25*(1-crown)); c.scale(crown,crown); c.rotate(.12+breath*.06);
    shape(c,"M-42 12L-56 -32L-21 -11L0 -50L22 -11L55 -32L42 12Z",gold,6);
    shape(c,"M-38 -3H38L35 9H-35Z","#ff963e");
    shape(c,"M-10 -8L0 -21L10 -8L0 5Z",glove,3);
    star(c,-31,-11,10,"white"); c.restore();
  }
  c.restore();
  for (const side of [-1,1]) {
    const jab = pulse(t-(side===1?.49:.76),.29);
    const raise = ease((t-1.19)/.42) * (side===1 || bear ? 1 : .28);
    c.save(); c.scale(side,1); c.translate(41,46);
    c.rotate(-.03 - raise*.48 - leap*.29 - cheer*.18);
    shape(c,"M-17 -20L79 -29L83 1L4 23Z",fur,6);
    c.save(); c.translate(raise*26,-raise*6);
    shape(c,"M30 -26L52 -28L58 15L34 17Z",gold,5);
    c.restore();
    c.translate(62 + raise*33 - jab*37,-16-jab*32-raise*17);
    c.rotate(.18+raise*.47); c.scale(1+jab*.8,1+jab*.8);
    shape(c,"M-36 -8Q-35 -40 1 -42Q43 -44 41 -6L30 18Q22 33 -22 27L-38 8Z",glove,6);
    shape(c,"M-26 -14 Q-23 -39 11 -31 Q-13 -27 -26 -14Z",snow);
    shape(c,"M-37 11Q-41 -11 -22 -6Q-10 -2 -16 14Z",glove,4);
    star(c,17,-7,12,gold);
    c.restore();
  }
  c.restore();
}

function stage(c: Brush, style: number, t: number) {
  const {night,sky,light,flash} = FINISHERS[style];
  const skybox = c.createLinearGradient(0,-370,0,340);
  skybox.addColorStop(0,night); skybox.addColorStop(.59,sky); skybox.addColorStop(.97,night);
  c.fillStyle = skybox; c.fillRect(-720,-420,1440,840);
  // Radial streaks followed by a sunset, a neon skyline or two planetary rings.
  c.save(); c.rotate(.12*t); c.fillStyle=light; c.globalAlpha=.12;
  for (let i=0;i<32;i++) { c.rotate(turn/32); c.beginPath(); c.moveTo(0,0); c.lineTo(540,-30); c.lineTo(540,9); c.fill(); }
  c.restore();
  const disc = c.createLinearGradient(0,-185,0,145);
  disc.addColorStop(0,flash); disc.addColorStop(.8,light);
  c.fillStyle=disc; c.beginPath(); c.arc(0,0,185,0,turn); c.fill();
  if (style===0) {
    c.fillStyle=sky;
    for(let i=0;i<7;i++) c.fillRect(-187,i*22,374,2+i*1.6);
    shape(c,"M-660 142L-404 -5L-329 33L-272 -52L-166 67L-129 28L-25 94L142 40L179 65L291 -63L342 7L398 -20L662 143Z",night);
    shape(c,"M-325 28L-272 -52L-220 5L-266 -18L-260 10L-279 -12Z M231 5L291 -63L341 7L295 -26L302 3L280 -18Z",light);
  } else if (style===1) {
    for (let i=-13;i<14;i++) {
      const h=75+48*Math.cos(16*i)+39*Math.sin(9*i);
      c.fillStyle=night; c.fillRect(i*43,146-h,42,h);
      c.fillStyle=light; c.fillRect(i*43,146-h,42,2);
      for (let j=0;j<3;j++) c.fillRect(i*43+6+j*11,152-h,6,10);
    }
    for (let i=0;i<6;i++) {
      c.save();c.translate((t*500+i*185)%1120-560, i*40-130);
      shape(c,"M-110 4L62 -6L40 0Z",flash);c.restore();
    }
  } else {
    c.save(); c.rotate(-.35);
    for (let i=0;i<2;i++) {
      c.lineWidth=6-i*4; c.strokeStyle=flash;
      c.beginPath(); c.ellipse(0,0,325+i*20,60+i*17,0,0,turn); c.stroke();
      oval(c,325*Math.sin(t*2+i*3),60*Math.cos(t*2+i*3),10,10,flash);
    }
    c.restore();
  }
  c.fillStyle=night;c.fillRect(-640,146,1280,270);
  for(let i=2;i>=0;i--) oval(c,0,140+i*10,253+i*8,39,i===1?light:sky,4);
  oval(c,0,139,241,32,night);
  for(let i=0;i<24;i++) {
    const x = ((i*193)%726)-360, y = ((i*97)%455)-258;
    star(c,x,y,3+8*Math.abs(Math.sin(t*3+i)),flash);
  }
}

function effects(c: Brush, style: number, t: number) {
  const {light,flash} = FINISHERS[style];
  const wave = unit((t-1.09)/.55);
  if (wave>0 && wave<1) {
    c.save(); c.globalAlpha=1-wave; c.strokeStyle=flash; c.lineWidth=9;
    c.beginPath(); c.ellipse(0,145,350*wave,66*wave,0,0,turn); c.stroke(); c.restore();
  }
  // Free flight after the landing. Deterministic paths give the clip the same timing as the preview.
  for (let i=0;i<62;i++) {
    const time=t-1.1-(i%7)*.045;
    if (time<=0 || time>2.1) continue;
    const dir = i%2===0?1:-1, x=dir*(45+time*(90+i*61%282)), y=130-time*(390+i*89%530)+time*time*477;
    if(Math.abs(x)>400 || y>187 || Math.abs(x)<100) continue;
    c.save(); c.translate(x,y); c.rotate(time*6+i);
    c.fillStyle=[flash,gold,light,snow,"#ff6d94"][i%5];
    c.fillRect(-6,-4,15,Math.cos(time*9+i)*10); c.restore();
  }
}

function label(c: Brush, text: string, x: number, y: number, size: number, color: string, width: number, outline=0) {
  c.font="900 "+size+"px Arial, sans-serif"; c.textAlign="center"; c.textBaseline="middle";
  if (outline) {
    c.lineWidth=outline; c.strokeStyle=ink; c.strokeText(text,x,y,width);
  }
  c.fillStyle=color; c.fillText(text,x,y,width);
}
export interface Win { exercise: string; mine: number; theirs: number; mode: string }
export const DURATION = 3.6;
export function drawFinish(c: Brush, style: number, t: number, win?: Win) {
  const { flash, light } = FINISHERS[style];
  c.save(); c.lineCap="round"; c.lineJoin="round";
  if (win) c.translate(360,365);
  else { c.translate(360,220); c.scale(1.03,1.03); }
  stage(c,style,t);
  if (!win) { c.translate(-146,8); c.scale(.85,.85); }
  champion(c,style,t);
  effects(c,style,t);
  if (win) {
    label(c,"A P E X   P U L S E    /    A R E N A",0,-309,23,flash,600);
    c.save(); c.translate(0,-223); c.rotate(-.053); c.transform(1,0,-.17,1,0,0);
    const stamp = .78+.22*pop(t/.42)+.05*pulse(t-1.09,.25);
    c.scale(stamp,stamp);
    label(c,"VICTORY",0,10,111,light,603,17);
    label(c,"VICTORY",0,-1,111,snow,603,9);
    c.restore();
    for (const side of [-1,1]) {
      c.save(); c.translate(side*(265+125*(1-ease((t-.12)/.4))),24);
      shape(c,"M-77 -70H77L67 54L0 76L-67 54Z",ink,6);
      shape(c,"M-78 -68H78V-61H-78Z",side<0?light:"#b5b4dc");
      label(c,side<0?"YOU":"RIVAL",0,-34,23,side<0?flash:"#c9c7e7",130);
      label(c,String(side<0?win.mine:win.theirs),0,16,74,snow,116);
      c.restore();
    }
    label(c,win.exercise,0,234,46,snow,642);
    label(c,win.mode.toUpperCase(),0,292,24,flash,540);
    for(const s of [-1,1]) {
      c.save(); c.scale(s,1);
      shape(c,"M190 291L290 286L282 296Z",light);
      star(c,307,290,15,flash); c.restore();
    }
  }
  c.restore();
}
