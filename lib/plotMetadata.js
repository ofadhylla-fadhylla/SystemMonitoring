export function plotMetadata(properties,index,fallbackUnit=''){
 const p=Object.fromEntries(Object.entries(properties||{}).map(([k,v])=>[k.toLowerCase().replace(/[^a-z0-9]/g,''),v]));
 const pick=(keys)=>{for(const key of keys){const v=p[key];if((typeof v==='string'||typeof v==='number')&&String(v).trim())return String(v).trim().slice(0,100)}return ''};
 return {name:pick(['plotid','blok','block','blockid','blockno','namablok','kodeblok','noblock','noblok','name'])||'Plot '+(index+1),
 tt:pick(['tt','tahuntanam','thntanam','plantingyear','yearplanted','yearplant','yop','tahun']),
 unit:pick(['estate','unit','namaunit','namaestate','kebun','site','sitename'])||fallbackUnit,
 afdeling:pick(['afdeling','afdelingno','afd','division','divisi']),
 basis:pick(['supplybase','statuskebun','tipekebun','jenis','intiplasma'])};
}
