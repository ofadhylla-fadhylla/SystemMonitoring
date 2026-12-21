import {adminClient,body,failure,json,RequestError,reserve} from '../../../lib/secureRequest';
import {imageRequest,sentinelPair} from '../../../lib/sentinelPair';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function POST(req){
 const started=Date.now();
 try{
  const db=await adminClient(req),input=await body(req);
  let loc;
  try{loc=imageRequest(input)}catch(e){throw new RequestError(400,e.message)}
  await reserve(db,'imagery',12);
  const controller=new AbortController();
  let timer;
  try{
   const stop=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('timeout'))},Math.max(1,48000-(Date.now()-started)))});
   return json(await Promise.race([sentinelPair(loc,controller.signal),stop]));
  }catch{
   throw new RequestError(502,controller.signal.aborted?'Waktu pengambilan citra habis. Coba lagi atau lampirkan citra manual.':'Pasangan citra belum tersedia. Data mungkin tertutup awan, berada di tepi cakupan, atau sumber tidak merespons. Gunakan lampiran manual bila perlu.');
  }finally{clearTimeout(timer)}
 }catch(e){return failure(e)}
}
