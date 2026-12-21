import {fromUrl} from 'geotiff';
import proj4 from 'proj4';

const collection='sentinel-2-c1-l2a';
const host='https://e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com/';
const N=200;
export function imageRequest({latitude,longitude,end,consent},today=new Date().toISOString().slice(0,10)){
 if(consent!==true||!Number.isFinite(latitude)||!Number.isFinite(longitude)||latitude< -15||latitude>10||longitude<90||longitude>145)throw Error('Periksa lokasi dan persetujuan pencarian citra.');
 if(!/^\d{4}-\d\d-\d\d$/.test(end)||end<'2021-01-01'||end>today||!Number.isFinite(Date.parse(end))||new Date(end).toISOString().slice(0,10)!==end)throw Error('Tanggal akhir tidak valid.');
 const start=new Date(Date.parse(end)-179*86400000).toISOString().slice(0,10);
 return {latitude,longitude,bbox:[longitude-.01,latitude-.01,longitude+.01,latitude+.01],ranges:[['2020-07-01','2020-12-31'],[start<'2021-01-01'?'2021-01-01':start,end]]};
}
async function scenes({bbox,longitude,latitude},[from,to],signal){
 const q={collections:[collection],bbox,datetime:from+'T00:00:00Z/'+to+'T23:59:59Z',limit:60,query:{'eo:cloud_cover':{lte:70}},fields:{include:['id','collection','properties.datetime','properties.eo:cloud_cover','assets.visual.href','assets.scl.href'],exclude:['geometry','links']}};
 const res=await fetch('https://earth-search.aws.element84.com/v1/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(q),cache:'no-store',redirect:'error',signal});
 if(!res.ok)throw Error('catalog');
 const raw=await res.text();if(raw.length>5000000)throw Error('size');
 return JSON.parse(raw).features.slice(0,60).flatMap(f=>{
  const cloud=f.properties?.['eo:cloud_cover'],date=f.properties?.datetime?.slice(0,10);
  const visual=f.assets?.visual?.href,scl=f.assets?.scl?.href;
  if(f.collection!==collection||!date||date<from||date>to||!Number.isFinite(cloud)||cloud<0||cloud>70||!/^S2[A-Z]_T\d{2}[A-Z]{3}_\d{8}T\d{6}_L2A$/.test(f.id))return [];
  if(!visual?.startsWith(host+collection+'/')||!visual.endsWith('/'+f.id+'/TCI.tif')||scl!==visual.replace(/TCI\.tif$/,'SCL.tif'))return [];
  const [w,s,e,n]=f.bbox||[];
  if(!(w<=longitude&&longitude<=e&&s<=latitude&&latitude<=n))return [];
  return [{id:f.id,date,cloud,visual,scl,tile:f.id.split('_')[1]}];
 }).sort((a,b)=>a.cloud-b.cloud||b.date.localeCompare(a.date));
}
async function crop(url,loc,res,signal){
 const t=await fromUrl(url,{allowFullFile:false,blockSize:65536,cacheSize:16},signal);
 const im=await t.getImage();
 const code=im.getGeoKeys()?.ProjectedCSTypeGeoKey;
 const [ox,oy]=im.getOrigin(),[dx,dy]=im.getResolution();
 if(!/^32[67](4[5-9]|5[0-5])$/.test(String(code))||dx!==res||dy!==-res||im.getSamplesPerPixel()!==(res===10?3:1))throw Error('grid');
 const crs='+proj=utm +zone='+(code%100)+(code>=32700?' +south':'')+' +datum=WGS84 +units=m +no_defs';
 const [x,y]=proj4('EPSG:4326',crs,[loc.longitude,loc.latitude]);
 const west=Math.round(x/20)*20-1000,north=Math.round(y/20)*20+1000;
 const a=(west-ox)/res,b=(oy-north)/res,size=2000/res;
 if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0||a+size>im.getWidth()||b+size>im.getHeight())throw Error('edge');
 const pixels=await im.readRasters({window:[a,b,a+size,b+size],interleave:true,signal});
 if(!(pixels instanceof Uint8Array)||pixels.length!==size*size*(res===10?3:1))throw Error('pixels');
 return {pixels,crs,west,north,code};
}
async function readScene(scene,loc,signal){
 const [rgb,mask]=await Promise.all([crop(scene.visual,loc,10,signal),crop(scene.scl,loc,20,signal)]);
 if(rgb.code!==mask.code||rgb.west!==mask.west||rgb.north!==mask.north)throw Error('alignment');
 let missing=0,blocked=0;
 for(const value of mask.pixels){
  if(value<=1)missing++;
  if(![4,5,6].includes(value))blocked++;
 }
 let centerBlocked=0;
 for(let row=45;row<55;row++)for(let col=45;col<55;col++){
  if(![4,5,6].includes(mask.pixels[row*100+col])){
   if([49,50].includes(row)&&[49,50].includes(col))throw Error('center');
   centerBlocked++;
  }
 }
 if(centerBlocked>25||missing>100||blocked>3000)throw Error('coverage');
 const {pixels,...grid}=rgb;
 return {id:scene.id,date:scene.date,grid,uncertain:blocked/100,rgb:Buffer.from(pixels).toString('base64')};
}
export async function sentinelPair(loc,signal){
 const [before,after]=await Promise.all(loc.ranges.map(range=>scenes(loc,range,signal)));
 const pairs=before.flatMap(a=>after.filter(b=>a.tile===b.tile).map(b=>[a,b])).sort(([a,b],[c,d])=>a.cloud+b.cloud-c.cloud-d.cloud);
 const cache=new Map();
 function read(scene){
  if(!cache.has(scene.id))cache.set(scene.id,readScene(scene,loc,signal));
  return cache.get(scene.id);
 }
 const failed=new Set();
 let tries=0;
 for(const pair of pairs){
  if(signal.aborted||tries>=4)break;
  if(pair.some(s=>failed.has(s.id)))continue;
  tries++;
  const values=await Promise.allSettled(pair.map(read));
  values.forEach((v,i)=>{if(v.status==='rejected')failed.add(pair[i].id)});
  if(values.some(v=>v.status==='rejected'))continue;
  const [a,b]=values.map(v=>v.value);
  if(JSON.stringify(a.grid)===JSON.stringify(b.grid))return {before:a,after:b,size:N,latitude:loc.latitude,longitude:loc.longitude};
 }
 throw Error('No pair');
}
