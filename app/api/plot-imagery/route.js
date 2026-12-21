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
  await reserve(db,'imagery',100);
  const controller=new AbortController();
  let timer;
  try{
   const stop=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('timeout'))},Math.max(1,48000-(Date.now()-started)))});
   return json(await Promise.race([sentinelPair(loc,controller.signal),stop]));
  }catch(e){
   const reasons={before:'Tidak ada kandidat yang memenuhi filter untuk 2020.',after:'Tidak ada kandidat yang memenuhi filter sesudah 2020.',both:'Tidak ada kandidat yang memenuhi filter untuk kedua periode.',tile:'Petak satelit sebelum dan sesudah tidak cocok.',size:'Daftar citra terlalu besar.'};
   const msg=controller.signal.aborted?'Batas waktu pencarian 48 detik tercapai.':e.message==='unmatched'?e.detail:Object.hasOwn(reasons,e.message)?reasons[e.message]:'Katalog Sentinel-2 tidak dapat dibaca.';
   throw new RequestError(502,msg+' Pilih plot lain atau gunakan lampiran manual.');
  }finally{clearTimeout(timer);controller.abort()}
 }catch(e){return failure(e)}
}
