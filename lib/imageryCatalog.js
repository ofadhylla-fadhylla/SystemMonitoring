export function validateImagery(args,today=new Date().toISOString().slice(0,10)){
 const number=v=>v!==null&&v!==undefined&&String(v).trim()!==''?Number(v):NaN;
 const lat=number(args.latitude),lon=number(args.longitude),days=number(args.days),cloud=number(args.cloud),date=args.event_date;
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat< -15||lat>10||lon<90||lon>145)throw Error('Enter valid Indonesian coordinates.');
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date<'2017-01-01'||date>today)throw Error('Select a valid reference date from 2017 onward.');
 if(![15,30,60,90].includes(days)||![20,40,60,100].includes(cloud))throw Error('Invalid search window or cloud threshold.');
 const shift=n=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
 return {lat,lon,date,cloud,bbox:[lon-.01,lat-.01,lon+.01,lat+.01].map(x=>Number(x.toFixed(5))),before:[shift(-days),shift(-1)],after:[date,shift(days)>today?today:shift(days)]};
}
export function sceneRows(response,range,cloud){if(response?.type!=='FeatureCollection'||!Array.isArray(response.features)||response.features.length>60)throw Error('Invalid catalog response.');
 const unique=new Map();
 for(const f of response.features){const p=f.properties||{},date=String(p.datetime||'').slice(0,10),cover=p['eo:cloud_cover'];if(typeof f.id!=='string'||f.id.length>250||f.collection!=='sentinel-2-c1-l2a'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<range[0]||date>range[1]||typeof cover!=='number'||!Number.isFinite(cover)||cover<0||cover>cloud)continue;
 unique.set(f.id,{id:f.id,date,cloud_cover:cover,tile:String(p['grid:code']||'').slice(0,80),platform:String(p.platform||'').slice(0,80)});}
 return {scenes:[...unique.values()].sort((a,b)=>a.cloud_cover-b.cloud_cover||b.date.localeCompare(a.date)),possibly_truncated:response.links?.some(l=>l.rel==='next')||response.features.length===60};
}
