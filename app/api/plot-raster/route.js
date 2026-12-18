import {adminClient,json,failure,RequestError,reserve} from '../../../lib/secureRequest';
import {rasterGroups} from '../../../lib/rasterBatch';
import {analyzeBatch,geometryInfo,years} from '../../../lib/publicRaster';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
const MAX=1024*1024;
export async function POST(req){
 const started=Date.now();
 try{
  const db=await adminClient(req);
  if(!req.headers.get('content-type')?.includes('application/json'))throw new RequestError(415,'JSON diperlukan.');
  if(Number(req.headers.get('content-length')||0)>MAX)throw new RequestError(413,'File geometri terlalu besar.');
  const raw=await req.text();if(Buffer.byteLength(raw)>MAX)throw new RequestError(413,'File geometri terlalu besar.');
  let input,geometries;try{
   input=JSON.parse(raw);
   geometries=input.geometries??[input.geometry];
   if(!Array.isArray(geometries)||!geometries.length||geometries.length>20)throw Error('Kirim 1-20 plot per permintaan.');
   geometries.forEach(geometryInfo);
   if(rasterGroups(geometries.map(geometry=>({geometry}))).length!==1)throw Error('Ukuran kelompok plot terlalu besar.');
   years(input.end);if(input.end>new Date().toISOString().slice(0,10))throw Error('Tanggal analisis melebihi hari ini.');}
  catch(e){throw new RequestError(400,e.message||'Geometri atau tanggal tidak valid.');}
  await reserve(db,'raster',100);
  const results=await analyzeBatch(geometries,input.end,{timeout:Math.max(1,45000-(Date.now()-started))});
  // Keep numeric results even if a detailed map would exceed the response limit.
  let remaining=3000000;
  for(const result of results)for(const s of result.sources){
   if(!s.overlay)continue;
   const bytes=Buffer.byteLength(JSON.stringify(s.overlay));
   if(bytes<=remaining)remaining-=bytes;
   else {s.overlay=null;s.reason+=' Detail peta melebihi batas tampilan.';}
  }
  return json(input.geometries?{results}:results[0]);
 }catch(error){return failure(error);}
}
