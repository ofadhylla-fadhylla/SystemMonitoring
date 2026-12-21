import {adminClient,body,failure,json,RequestError,reserve} from '../../../lib/secureRequest';
import {validateImagery,sceneRows} from '../../../lib/imageryCatalog';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=30;
async function search(range,bbox,cloud){
 const q={collections:['sentinel-2-c1-l2a'],bbox,datetime:range[0]+'T00:00:00Z/'+range[1]+'T23:59:59Z',query:{'eo:cloud_cover':{lte:cloud}},limit:60};
 let r;try{r=await fetch('https://earth-search.aws.element84.com/v1/search',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/geo+json, application/json'},body:JSON.stringify(q),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});}catch{throw new RequestError(502,'Public Sentinel catalog connection failed.');}
 if(!r.ok)throw new RequestError(502,'Public Sentinel catalog returned an error.');
 const raw=await r.text();if(raw.length>5000000)throw new RequestError(502,'Catalog response exceeds size limit.');
 try{return sceneRows(JSON.parse(raw),range,cloud);}catch{throw new RequestError(502,'Invalid Sentinel catalog response.');}
}
export async function POST(req){try{const db=await adminClient(req);const a=await body(req);if(a.consent!==true)throw new RequestError(400,'Authorize sending the selected coordinate bounding box to the public catalog.');let v;try{v=validateImagery(a);}catch(e){throw new RequestError(400,e.message);}await reserve(db,'imagery',100);const [before,after]=await Promise.all([search(v.before,v.bbox,v.cloud),search(v.after,v.bbox,v.cloud)]);return json({before,after,before_range:v.before,after_range:v.after,bbox:v.bbox,source:'Element 84 Earth Search / Sentinel-2 Collection 1 L2A',retrieved_at:new Date().toISOString()});}catch(e){return failure(e);}}
