// Samples use active milliseconds, never wall time. No stored map URLs or identifiers.
export type Fix=[number,number,number,number]; // latitude, longitude, accuracy in metres, segment time
export type Point=[number,number,number,number]; // latitude, longitude, active time, new leg
export type Route={path:Point[];distance:number;splits:number[];target:number};
const rad=Math.PI/180;
export function validPoint(p:Point){
  return Array.isArray(p)&&p.length===4&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180&&p[2]>=0;
}
export function validRoute(r:Route){
  return !!r && Array.isArray(r.path)&&r.path.length<=1000&&r.path.every(validPoint)&&Number.isFinite(r.distance)&&r.distance>=0&&Number.isFinite(r.target)&&r.target>=0&&Array.isArray(r.splits)&&r.splits.every(x=>Number.isFinite(x)&&x>=0);
}
export function distance(a:Point,b:Point){
  const s=Math.sin((b[0]-a[0])*rad/2)**2+Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin((b[1]-a[1])*rad/2)**2;
  return 12742000*Math.asin(Math.sqrt(Math.min(1,s)));
}
export function trace(route:Route,fixes:Fix[],base:number,run:boolean,first:boolean){
  if(!fixes.length)return route;
  const path=route.path.slice(),splits=route.splits.slice();
  let total=route.distance,changed=false;
  for(const [lat,lon,accuracy,offset] of fixes){
    if(!Number.isFinite(accuracy)||accuracy<=0||accuracy>30||offset<0)continue;
    const p:Point=[lat,lon,base+offset,0];
    if(!validPoint(p))continue;
    const prev=path.at(-1);
    if(prev&&p[2]<=prev[2])continue;
    if(!prev||first||p[2]-prev[2]>30000)p[3]=1;
    else{
      const m=distance(prev,p),ms=p[2]-prev[2];
      if(m<Math.max(3,accuracy*.6)||m>ms*(run?.012:.005)+3)continue;
      if(Math.floor((total+m)/1000)>Math.floor(total/1000)){
        const crossing=prev[2]+ms*((splits.length+1)*1000-total)/m;
        splits.push(Math.round(crossing));
      }
      total+=m;
    }
    first=false;changed=true;
    path.push([+lat.toFixed(6),+lon.toFixed(6),Math.round(p[2]),p[3]]);
    // Bound local storage. Compress the oldest points without bridging a pause.
    if(path.length>1000){
      const older=path.splice(0,500);
      const reduced=older.filter((_,i)=>i%2===0);
      for(let i=1;i<reduced.length;i++)if(older[2*i-1][3])reduced[i]=[...reduced[i].slice(0,3),1] as Point;
      if(older[499][3])path[0]=[path[0][0],path[0][1],path[0][2],1];
      path.unshift(...reduced);
    }
  }
  return changed?{...route,distance:total,path,splits}:route;
}

// Normalized Web Mercator, unwrapping longitudes around the first point.
export function project(path:Point[],width:number,height:number,zoomOut=0){
  const anchor=path[0]?.[1]??0;
  const coords=path.map(([lat,lon,,cut])=>({
    x:(anchor+180+((lon-anchor+540)%360)-180)/360,
    y:(1-Math.asinh(Math.tan(Math.max(-85.0511,Math.min(85.0511,lat))*rad))/Math.PI)/2,cut
  }));
  const xs=coords.map(p=>p.x),ys=coords.map(p=>p.y);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  const z=Math.max(1,Math.min(17,Math.floor(Math.log2(Math.min((width-46)/Math.max(1e-9,right-left),(height-48)/Math.max(1e-9,bottom-top))/256)))-zoomOut);
  const n=2**z,scale=n*256;
  const ox=scale*(left+right)/2-width/2,oy=scale*(top+bottom)/2-height/2;
  const points=coords.map(({x,y,cut})=>({x:x*scale-ox,y:y*scale-oy,cut}));
  const tiles=[];
  for(let x=Math.floor(ox/256);x*256<ox+width;x++){
    for(let y=Math.max(0,Math.floor(oy/256));y<n && y*256<oy+height;y++){
      tiles.push({src:"https://tile.openstreetmap.org/"+z+"/"+((x%n+n)%n)+"/"+y+".png",x:x*256-ox,y:y*256-oy});
    }
  }
  return {points,tiles,z};
}
