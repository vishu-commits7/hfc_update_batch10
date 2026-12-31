import { drawFinish, DURATION, type Win } from "../../shared/finishArt";

// A square, looping sticker. Encoding the frames directly makes timing independent
// of the device's refresh rate and doesn't require a camera, codec or screen capture.
const SIZE = 480, DELAY_CS = 6;
const FRAMES = Math.round(DURATION * 100 / DELAY_CS);
const bin = (r: number,g: number,b: number) => ((r>>3)<<10) | ((g>>3)<<5) | (b>>3);

function paletteFor(c: CanvasRenderingContext2D, win: Win, style: number) {
  // Sample representative poses once. A single palette prevents color flicker.
  const counts = new Uint32Array(32768);
  const colors: number[][] = [];
  for (const t of [.65,1.68,2.83]) {
    drawFinish(c,style,t,win);
    const pixels = c.getImageData(0,0,SIZE,SIZE).data;
    for (let i=0;i<pixels.length;i+=12) {
      const r=pixels[i], g=pixels[i+1], b=pixels[i+2], id=bin(r,g,b);
      if (!counts[id]++) colors.push([r,g,b,id]);
    }
  }
  // Median cut, weighting common colors but keeping thin outlines and highlights.
  const groups = [colors];
  for (let pass=0;pass<8;pass++) {
    const n=groups.length;
    for (let k=0;k<n;k++) {
      const group=groups[k];
      if (group.length<=1) continue;
      const ranges=[0,1,2].map(channel=>{
        let low=255,high=0;
        for(const p of group) { low=Math.min(low,p[channel]); high=Math.max(high,p[channel]); }
        return high-low;
      });
      const axis=ranges.indexOf(Math.max(...ranges));
      group.sort((a,b)=>a[axis]-b[axis]);
      let weight=group.reduce((sum,p)=>sum+Math.sqrt(counts[p[3]]),0)/2, split=0;
      while(weight>0 && split<group.length-1) weight-=Math.sqrt(counts[group[split++][3]]);
      groups.push(group.splice(split));
    }
  }
  const palette=new Uint8Array(768);
  groups.forEach((group,i)=>{
    const p=group.reduce((best,v)=>counts[v[3]]>counts[best[3]] ? v : best);
    palette.set(p.slice(0,3),3*i);
  });
  const cache=new Int16Array(32768).fill(-1);
  return {palette, index(r:number,g:number,b:number) {
    const id=bin(r,g,b);
    if(cache[id]!==-1) return cache[id];
    let best=Infinity, nearest=0;
    for(let i=0;i<groups.length;i++) {
      const distance=(r-palette[i*3])**2+(g-palette[i*3+1])**2+(b-palette[i*3+2])**2;
      if(distance<best) {best=distance;nearest=i;}
    }
    return cache[id]=nearest;
  }};
}

// GIF89a LZW. Each entry is addressed by its prefix code and the next color.
function frameWriter(index: ReturnType<typeof paletteFor>["index"]) {
  const table=new Uint16Array(4096*256), used=new Uint32Array(4096);
  return (pixels: Uint8ClampedArray) => {
    const data=new Uint8Array(SIZE*SIZE*2);
    let pos=0, bits=0, word=0, width=9, next=258;
    const emit=(code:number)=>{
      word |= code << bits; bits+=width;
      while (bits>=8) { data[pos++]=word&255; word>>>=8; bits-=8; }
    };
    const clear=()=>{
      for(let j=258;j<next;j++) table[used[j]]=0;
      next=258; width=9;
    };
    emit(256);
    let prefix=index(pixels[0],pixels[1],pixels[2]);
    for(let i=4;i<pixels.length;i+=4) {
      const symbol=index(pixels[i],pixels[i+1],pixels[i+2]);
      const key=(prefix<<8)|symbol;
      if(table[key]) { prefix=table[key]; continue; }
      emit(prefix);
      if(next===1<<width && width<12) width++;
      if(next<4096) { used[next]=key; table[key]=next++; }
      else { emit(256); clear(); }
      prefix=symbol;
    }
    emit(prefix);
    if(next===1<<width && width<12) width++;
    emit(257); if(bits) data[pos++]=word&255;
    clear();
    const blocks=new Uint8Array(pos+Math.ceil(pos/255)+1);
    for(let i=0,j=0;i<pos;i+=255) {
      const length=Math.min(255,pos-i);
      blocks[j++]=length; blocks.set(data.subarray(i,i+length),j);j+=length;
    }
    return blocks;
  };
}

export async function victoryGif(win: Win, style: number, signal: AbortSignal, progress:(percent:number)=>void) {
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=SIZE;
  const c=canvas.getContext("2d",{alpha:false,willReadFrequently:true});
  if (!c) throw Error("Canvas unavailable");
  c.scale(SIZE/720,SIZE/720);
  const {palette,index}=paletteFor(c,win,style);
  const compress=frameWriter(index);
  const dimensions=[SIZE&255,SIZE>>8,SIZE&255,SIZE>>8];
  const parts:BlobPart[]=["GIF89a",new Uint8Array([...dimensions,247,0,0]),palette,
    new Uint8Array([33,255,11]),"NETSCAPE2.0",new Uint8Array([3,1,0,0,0])];
  const descriptor=new Uint8Array([33,249,4,4,DELAY_CS,0,0,0,44,0,0,0,0,...dimensions,0,8]);
  for(let i=0;i<FRAMES;i++) {
    // Yield between frames so the back gesture and match controls stay responsive.
    await new Promise(resolve=>setTimeout(resolve,0));
    if(signal.aborted) throw Error("Cancelled");
    drawFinish(c,style,i*DELAY_CS/100,win);
    parts.push(descriptor,compress(c.getImageData(0,0,SIZE,SIZE).data));
    if((i+1)%3===0) progress(Math.round((i+1)/FRAMES*100));
  }
  parts.push(new Uint8Array([59]));
  return new Blob(parts,{type:"image/gif"});
}
