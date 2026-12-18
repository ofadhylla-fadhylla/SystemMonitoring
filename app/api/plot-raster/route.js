import {adminClient,json,failure,RequestError,reserve} from '../../../lib/secureRequest';
import {analyzeRaster,geometryInfo,years} from '../../../lib/publicRaster';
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
  let input;try{input=JSON.parse(raw);geometryInfo(input.geometry);years(input.end);if(input.end>new Date().toISOString().slice(0,10))throw Error('Tanggal analisis melebihi hari ini.');}
  catch(e){throw new RequestError(400,e.message||'Geometri atau tanggal tidak valid.');}
  await reserve(db,'raster',20);
  return json(await analyzeRaster(input.geometry,input.end,{timeout:Math.max(1,45000-(Date.now()-started))}));
 }catch(error){return failure(error);}
}
