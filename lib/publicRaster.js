// On-demand public raster screening: geometries stay in the SMD server/browser.
// It reads native-resolution source pixels using HTTP Range; no national data download.
import {fromUrl} from 'geotiff';

export const VERSION='2026-12-raster-v4-batch-gfc-mirror';
const GCS='https://storage.googleapis.com/earthenginepartners-hansen/GFC-2025-v1.13/Hansen_GFC-2025-v1.13_';
const JRC='https://data.source.coop/epoch/jrc-tmf/v1_2025/';
// The JRC's original host may be temporarily unavailable. Epoch mirrors the
// official V4 native global COG byte-for-byte; geotiff reads indexed ranges only.
const GFC='https://data.source.coop/epoch/jrc-global-forest-cover-2020/v4/JRC_GFC2020_V4_COG.tif';
const MAX_PIXELS=2500000, MAX_VERTICES=20000, MAX_OVERLAY=900;
export const RASTER_KEYS=['gfw','jrc','jrc_degradation','jrc_baseline','sbtn_baseline','sbtn'];
const SBTN='https://storage.googleapis.com/lcl_public/SBTN_NaturalLands/v1_1/classification/natLands_v1_1_';
const META={
 sbtn_baseline:{source:'SBTN Natural Lands Map v1.1; Mazur et al. (2025); CC BY-SA 4.0; natural land baseline only',version:'v1.1 2020',from:'2020-12-31',to:'2020-12-31',citation:'https://github.com/wri/natural-lands-map'},
 sbtn:{source:'Derived screening: SBTN v1.1 natural forest (classes 2,5,8,9) (Mazur et al. 2025, CC BY-SA 4.0) x Hansen GFC v1.13 loss 2021-2025; not independent SBTN conversion monitoring',version:'SBTN v1.1 x Hansen v1.13',from:'2021-01-01',to:'2025-12-31',citation:'https://github.com/wri/natural-lands-map'},
 gfw:{source:'Hansen/UMD/Google/USGS/NASA Global Forest Change 2025 v1.13; tree-cover loss (not confirmed deforestation)',version:'2025 v1.13',from:'2021-01-01',to:'2025-12-31',citation:'https://storage.googleapis.com/earthenginepartners-hansen/GFC-2025-v1.13/download.html'},
 jrc:{source:'European Commission JRC TMF v1.2025; year of first deforestation, mirrored by Epoch/Source Cooperative',version:'TMF v1.2025',from:'2021-01-01',to:'2025-12-31',citation:'https://forobs.jrc.ec.europa.eu/TMF/data'},
 jrc_degradation:{source:'European Commission JRC TMF v1.2025; year of first degradation, mirrored by Epoch/Source Cooperative',version:'TMF v1.2025',from:'2021-01-01',to:'2025-12-31',citation:'https://forobs.jrc.ec.europa.eu/TMF/data'},
 jrc_baseline:{source:'European Commission JRC Global Forest Cover 2020 V4 (doi:10.2905/JRC.3KATEH8), mirrored by Epoch/Source Cooperative',version:'GFC2020 V4',from:'2020-12-31',to:'2020-12-31',citation:'https://forobs.jrc.ec.europa.eu/GFC/v4'}
};
function xy(p){return Array.isArray(p)&&p.length>=2&&p.slice(0,2).every(Number.isFinite)&&p[0]>=90&&p[0]<=145&&p[1]>=-15&&p[1]<=10;}
export function geometryInfo(g){
 const point=g?.type==='Point';let polys=[],points=[];
 if(point){if(!xy(g.coordinates))throw Error('Invalid Indonesian WGS84 point');points=[g.coordinates];}
 else {polys=g?.type==='Polygon'?[g.coordinates]:g?.type==='MultiPolygon'?g.coordinates:[];if(!Array.isArray(polys)||!polys.length)throw Error('Point or polygon required');
 for(const poly of polys){if(!Array.isArray(poly)||!poly.length)throw Error('Invalid polygon');for(const ring of poly){if(!Array.isArray(ring)||ring.length<4||!ring.every(xy)||ring[0][0]!==ring.at(-1)[0]||ring[0][1]!==ring.at(-1)[1])throw Error('Invalid closed ring');for(const p of ring){points.push(p);if(points.length>MAX_VERTICES)throw Error('Raster plot exceeds 20,000 vertices');}}}}
 let w=Infinity,s=Infinity,e=-Infinity,n=-Infinity;for(const p of points){w=Math.min(w,p[0]);e=Math.max(e,p[0]);s=Math.min(s,p[1]);n=Math.max(n,p[1]);}
 if(e-w>.35||n-s>.35)throw Error('Raster bounding box exceeds 0.35 degrees; split into blocks');
 return {point,polys,coord:point?points[0]:null,bbox:[w,s,e,n]};
}
export function years(end){if(!/^\d{4}-\d{2}-\d{2}$/.test(end)||new Date(end).toISOString().slice(0,10)!==end||end<'2021-01-01')throw Error('Invalid end date');const yr=+end.slice(0,4);return Math.min(2025,end.slice(5)==='12-31'?yr:yr-1);}
const ns=n=>(n<0?'S':'N')+Math.abs(n),ew=n=>(n<0?'W':'E')+Math.abs(n);
export function nominalTiles(info){
 const [w,s,e,n]=info.bbox;const minX=Math.floor(w/10)*10,maxX=Math.floor((info.point?e:e-1e-10)/10)*10;
 const minY=Math.floor(s/10)*10,maxY=Math.floor((info.point?n:n-1e-10)/10)*10;
 const out=[];for(let x=minX;x<=maxX;x+=10)for(let y=minY;y<=maxY;y+=10){const top=y+10;out.push({x,top,id:ns(top)+'_'+ew(x),hansen:String(Math.abs(top)).padStart(2,'0')+(top<0?'S':'N')+'_'+String(Math.abs(x)).padStart(3,'0')+(x<0?'W':'E'),bbox:[x,y,x+10,top]});}
 // At latitude exactly on a nominal boundary, the north tile owns its southern edge;
 // use the tile directly south instead because raster origin is inclusive, bottom exclusive.
 if(info.point&&Math.abs(n/10-Math.round(n/10))<1e-12){const top=n;const x=minX;return [{x,top,id:ns(top)+'_'+ew(x),hansen:String(Math.abs(top)).padStart(2,'0')+(top<0?'S':'N')+'_'+String(Math.abs(x)).padStart(3,'0')+(x<0?'W':'E'),bbox:[x,top-10,x+10,top]}];}
 return out;
}
export function urls(tile,key){
 if(key==='sbtn_baseline')return [SBTN+tile.hansen+'.tif'];
 if(key==='sbtn')return [GCS+'lossyear_'+tile.hansen+'.tif',GCS+'datamask_'+tile.hansen+'.tif',SBTN+tile.hansen+'.tif'];
 if(key==='gfw')return [GCS+'lossyear_'+tile.hansen+'.tif',GCS+'datamask_'+tile.hansen+'.tif'];
 if(key==='jrc_baseline')return [GFC];
 return [JRC+tile.id+'/'+(key==='jrc'?'DeforestationYear':'DegradationYear')+'.tif',JRC+tile.id+'/AnnualChange_2025.tif'];
}
const intersect=(a,b)=>[Math.max(a[0],b[0]),Math.max(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3])];
function covers(a,b,t=1e-10){return a[0]<=b[0]+t&&a[1]<=b[1]+t&&a[2]>=b[2]-t&&a[3]>=b[3]-t}
function intervalsAt(polys,y){const all=[];for(const poly of polys){const crosses=[];for(const ring of poly)for(let i=1;i<ring.length;i++){const a=ring[i-1],b=ring[i];if((a[1]>y)!==(b[1]>y))crosses.push(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]));}crosses.sort((a,b)=>a-b);for(let i=0;i+1<crosses.length;i+=2)all.push([crosses[i],crosses[i+1]]);}
 all.sort((a,b)=>a[0]-b[0]);const merged=[];for(const p of all){const q=merged.at(-1);if(q&&p[0]<=q[1])q[1]=Math.max(q[1],p[1]);else merged.push(p);}return merged;
}
// Ellipsoid surface element at pixel midpoint; native geographic grid, ha.
export function pixelHa(lat,dx,dy){const a=6378137,e2=0.00669437999014,p=lat*Math.PI/180,d=Math.PI/180;return a*a*(1-e2)*Math.cos(p)/(1-e2*Math.sin(p)**2)**2 * Math.abs(dx*dy)*d*d/10000;}
function windowFor(info,grid,domain){
 const [w,s,e,n]=domain,{x0,y0,dx,dy,width,height}=grid;
 if(info.point){const x=Math.floor((info.coord[0]-x0)/dx),y=Math.floor((y0-info.coord[1])/dy);if(x<0||x>=width||y<0||y>=height)return null;return [x,y,x+1,y+1];}
 const l=Math.max(0,Math.floor((w-x0)/dx)),r=Math.min(width,Math.ceil((e-x0)/dx));
 const t=Math.max(0,Math.floor((y0-n)/dy)),b=Math.min(height,Math.ceil((y0-s)/dy));
 if(r<=l||b<=t)return null;if((r-l)*(b-t)>25000000)throw Error('Raster window exceeds safe processing budget.');return [l,t,r,b];
}
async function openGrid(url,signal){
 const tiff=await fromUrl(url,{blockSize:65536,cacheSize:48,allowFullFile:false},signal);const im=await tiff.getImage();
 const keys=im.getGeoKeys(),origin=im.getOrigin(),res=im.getResolution(),bbox=im.getBoundingBox();
 if(keys?.GeographicTypeGeoKey!==4326||keys.GTRasterTypeGeoKey!==1||!(res[0]>0&&res[1]<0)||!origin.slice(0,2).every(Number.isFinite)||!bbox.every(Number.isFinite))throw Error('Unsupported raster CRS or grid');
 const g={im,bbox,x0:origin[0],y0:origin[1],dx:res[0],dy:-res[1],width:im.getWidth(),height:im.getHeight(),nodata:im.getGDALNoData()};
 if(!covers([g.x0,g.y0-g.height*g.dy,g.x0+g.width*g.dx,g.y0],bbox,1e-6)||g.dx>.001||g.dy>.001)throw Error('Unexpected raster extent or resolution');return g;
}
function sameGrid(a,b){return a.width===b.width&&a.height===b.height&&['x0','y0','dx','dy'].every(k=>Math.abs(a[k]-b[k])<1e-9)}
const rasterData=(g,win,signal)=>g.im.readRasters({window:win,samples:[0],interleave:true,signal});
function valueOf(key,v,m,last,cls){
 if(!Number.isInteger(v))return null;
 if(key==='sbtn_baseline')return v>=2&&v<=21?v<=11:null;
 if(key==='sbtn'){if(m!==1||v<0||v>25||!Number.isInteger(cls)||cls<2||cls>21)return null;return [2,5,8,9].includes(cls)&&v>=21&&v<=last-2000;}
 if(key==='gfw'){if(m!==1||v<0||v>25)return null;return v>=21&&v<=last-2000;}
 if(key==='jrc_baseline'){return v===0?false:v===1?true:null;}
 if(![1,2,3,4,6].includes(m)||!(v===0||v>=1982&&v<=2025))return null;
 return v>=2021&&v<=last;
}
export function scanWindow(info,grid,win,data,mask,key,last,nominal,classes,deadline=Infinity){
 const [l,t,r,b]=win,{x0,y0,dx,dy}=grid,width=r-l;
 let sampled=0,valid=0,matched=0,area=0,coveredArea=0,pointValue=null;const rects=[];let overflow=false;
 function flush(row,first,stop){if(first===null)return;if(rects.length>=MAX_OVERLAY){overflow=true;return;}const a=x0+first*dx,z=x0+stop*dx,n=y0-row*dy,s=n-dy;rects.push([[[a,s],[z,s],[z,n],[a,n],[a,s]]]);}
 for(let row=t;row<b;row++){
  if(Date.now()>=deadline)throw Error("TIMEOUT");
  const y=y0-(row+.5)*dy,pa=pixelHa(y,dx,dy);
  const segs=info.point?[[l,r]]:intervalsAt(info.polys,y).map(([a,z])=>[Math.max(l,Math.ceil((Math.max(a,nominal[0])-x0)/dx-.5)),Math.min(r,Math.ceil((Math.min(z,nominal[2])-x0)/dx-.5))]);
  if(!info.point&&(y<=nominal[1]||y>nominal[3]))continue;
  for(const [start,stop] of segs){let first=null;for(let c=start;c<stop;c++){const i=(row-t)*width+c-l;sampled++;const v=Number(data[i]),m=mask?Number(mask[i]):null;const hit=valueOf(key,v,m,last,classes?Number(classes[i]):null);
   if(hit!==null){valid++;coveredArea+=pa;if(info.point)pointValue=v;if(hit){matched++;area+=pa;if(first===null)first=c;}else if(first!==null){flush(row,first,c);first=null;}}
   else if(first!==null){flush(row,first,c);first=null;}
  }flush(row,first,stop);}
 }
 return {sampled,valid,matched,area,coveredArea,rects,overflow,pointValue};
}
// Only share identical reads within this request. Some TIFF operations
// do not observe AbortSignal, so also bound the wait for each tile.
function requestReader(signal,deadline){
 const grids=new Map(),windows=new Map();
 function cached(map,id,start){
  if(signal.aborted||Date.now()>=deadline)throw Error('TIMEOUT');
  if(!map.has(id))map.set(id,start());
  return map.get(id);
 }
 return {
  grid:url=>cached(grids,url,()=>openGrid(url,signal)),
  pixels:(url,g,win)=>cached(windows,url+'|'+win.join(','),()=>rasterData(g,win,signal))
 };
}
async function tileRead(info,tile,key,last,reader,deadline){
 const u=urls(tile,key);const g=await reader.grid(u[0]);const domain=intersect(info.bbox,tile.bbox);
 const covered=covers(g.bbox,domain);
 const win=windowFor(info,g,intersect(domain,g.bbox));if(!win)return {covered:false,sampled:0,valid:0,matched:0,area:0,coveredArea:0,rects:[],overflow:false,pointValue:null};
 const [m,c]=await Promise.all([u[1]?reader.grid(u[1]):null,u[2]?reader.grid(u[2]):null]);if((m&&!sameGrid(g,m))||(c&&!sameGrid(g,c)))throw Error('Source coverage/classification grid does not match data grid');
 // Half-open pixel rows keep strip boundaries disjoint, even across holes.
 const [left,top,right,bottom]=win;
 const height=Math.max(1,Math.floor(MAX_PIXELS/(right-left)));
 const total={covered,sampled:0,valid:0,matched:0,area:0,coveredArea:0,rects:[],overflow:false,pointValue:null};
 for(let row=top;row<bottom;row+=height){
  const w=[left,row,right,Math.min(bottom,row+height)];
  const [data,mask,classes]=await Promise.all([reader.pixels(u[0],g,w),m?reader.pixels(u[1],m,w):null,c?reader.pixels(u[2],c,w):null]);
  const part=scanWindow(info,g,w,data,mask,key,last,tile.bbox,classes,deadline);
  for(const field of ['sampled','valid','matched','area','coveredArea'])total[field]+=part[field];
  total.pointValue=part.pointValue??total.pointValue;
  if(part.overflow||total.rects.length+part.rects.length>MAX_OVERLAY)total.overflow=true;
  else total.rects.push(...part.rects);
 }
 return total;
}
export async function analyzeRaster(g,end,options){
 return (await analyzeBatch([g],end,options))[0];
}
export async function analyzeBatch(geometries,end,{timeout=24000}={}){
 const infos=geometries.map(geometryInfo),last=years(end);
 const deadline=Date.now()+timeout,controller=new AbortController();
 const reader=requestReader(controller.signal,deadline);
 let timer;
 const expired=new Promise((_,reject)=>{
  timer=setTimeout(()=>{reject(Error('TIMEOUT'));controller.abort();},timeout);
 });
 try{
 async function one(info){
 const tiles=nominalTiles(info);
 const results=await Promise.all(RASTER_KEYS.map(async key=>{
  const meta=META[key];const baseline=['jrc_baseline','sbtn_baseline'].includes(key);const effective=baseline?meta.to:String(last)+'-12-31';
  // Annual source cannot establish events in a partially elapsed calendar year.
  if(!baseline&&last<2021)return {key,...meta,status:'INCOMPLETE',covered:false,reason:'No complete post-cutoff annual period at selected date',method:'NATIVE_RASTER'};
  const parts=await Promise.allSettled(tiles.map(t=>Promise.race([tileRead(info,t,key,last,reader,deadline),expired])));let sampled=0,valid=0,matched=0,area=0,coveredArea=0,spatial=true,overflow=false,rects=[],pointValue=null,failed=0;
  for(const x of parts){if(x.status==='rejected'){failed++;spatial=false;continue;}const v=x.value;sampled+=v.sampled;valid+=v.valid;matched+=v.matched;area+=v.area;coveredArea+=v.coveredArea;pointValue=v.pointValue??pointValue;spatial=spatial&&v.covered;overflow=overflow||v.overflow;if(rects.length+v.rects.length>MAX_OVERLAY)overflow=true;else rects.push(...v.rects);}
  const failures=parts.filter(p=>p.status==='rejected').map(p=>p.reason?.message);
  const timed_out=failures.includes('TIMEOUT');
  const oversized=failures.some(m=>m?.startsWith('Raster window exceeds'));
  const spatial_complete=spatial&&sampled>0&&sampled===valid;
  const temporal=baseline||effective===end;
  const complete=spatial_complete&&temporal;
  const reason=['Native pixel center indication; approximate whole-pixel area (not clipped polygon).',key==='jrc_baseline'?'Forest extent in 2020, not deforestation.':key==='sbtn_baseline'?'2020 natural-land presence only; not a measured extent or loss.':key==='sbtn'?'Indication derived from natural forest baseline classes 2,5,8,9 and Hansen loss through '+effective+'; not an independent SBTN loss dataset or confirmed conversion. CC BY-SA 4.0 attribution: Mazur et al. 2025.':'Annual records through '+effective+'; not confirmation of land-use conversion.',timed_out?'Batas waktu pembacaan raster tercapai.':'',oversized?'Area terlalu besar. Bagi plot menjadi blok lebih kecil.':'',failed?failed+' tile(s) unreadable.':'',sampled===0?'No native pixel centers sampled.':'',valid<sampled?'NoData/water/out-of-domain pixels excluded.':'',!temporal?'Requested period not fully covered by annual dataset.':'',!spatial?'Spatial coverage incomplete.':'',overflow?'Detailed pixel overlay omitted due to display limit.':''].filter(Boolean).join(' ');
  const overlay=matched&&!overflow?info.point?{type:'Point',coordinates:info.coord}:{type:'MultiPolygon',coordinates:rects}:null;
  return {key,...meta,to:effective,timed_out,oversized,spatial_complete,status:matched?'MATCH':complete?'NO_MATCH':failed===tiles.length?'ERROR':'INCOMPLETE',covered:complete,area_ha:!info.point&&valid>0&&key!=='sbtn_baseline'?area:null,point_hits:info.point&&matched?1:0,overlay,point_value:pointValue,pixel_count:matched,valid_pixels:valid,sampled_pixels:sampled,sampled_area_ha:coveredArea,reason,method:'NATIVE_RASTER',source_id:meta.citation,retrieved_at:new Date().toISOString()};
 }));
 return {version:VERSION,sources:results};
 }
 // Share source grids across all plots. A stalled source on one plot must
 // not prevent the other plots from starting within the same deadline.
 return await Promise.all(infos.map(one));
 }finally{clearTimeout(timer);}
}
