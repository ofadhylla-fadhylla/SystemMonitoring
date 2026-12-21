import {SOURCES} from './plotScreening.js';
import proj4 from 'proj4';

function rings(g){
 if(g?.type==='Polygon')return g.coordinates;
 if(g?.type==='MultiPolygon')return g.coordinates.flat();
 if(g?.type==='GeometryCollection')return g.geometries.flatMap(rings);
 return [];
}
function bounds(points){
 let w=Infinity,s=Infinity,e=-Infinity,n=-Infinity;
 for(const [x,y] of points){w=Math.min(w,x);e=Math.max(e,x);s=Math.min(s,y);n=Math.max(n,y)}
 return [(w+e)/2,(s+n)/2];
}
export function imageFocus(plot,result){
 const hits=['jrc','jrc_degradation','gfw','sbtn'].map(key=>result?.sources?.find(s=>s.key===key&&s.status==='MATCH')).filter(Boolean);
 const src=hits.find(s=>s.overlay?.type==='Point'||rings(s.overlay).length);
 const geom=src?.overlay||plot.geometry;
 const polygons=geom.type==='Polygon'?[geom.coordinates]:geom.type==='MultiPolygon'?geom.coordinates:rings(geom).map(r=>[r]);
 let center=geom.type==='Point'?geom.coordinates:bounds(rings(geom).flat());
 if(polygons.length){
  const dist=([x,y])=>(x-center[0])**2+(y-center[1])**2;
  const polygon=polygons.map(poly=>({poly,d:dist(bounds(poly[0]))})).sort((a,b)=>a.d-b.d)[0].poly;
  // Use the widest interior interval, respecting holes and concave boundaries.
  const mid=bounds(polygon[0])[1];
  let best=0;
  for(const y of [mid,(mid+polygon[0][0][1])/2]){
   const xs=[];
   for(const ring of polygon)for(let i=1;i<ring.length;i++){
    const [a,b]=ring[i-1],[c,d]=ring[i];
    if((b>y)!==(d>y))xs.push(a+(y-b)*(c-a)/(d-b));
   }
   xs.sort((a,b)=>a-b);
   for(let i=1;i<xs.length;i+=2)if(xs[i]-xs[i-1]>best){
    center=[(xs[i]+xs[i-1])/2,y];best=xs[i]-xs[i-1];
   }
   if(best)break;
  }
  if(!best)center=polygon[0][0];
 }
 const [longitude,latitude]=center.map(x=>Number(x.toFixed(5)));
 const label=({jrc:'Indikasi deforestasi JRC TMF',jrc_degradation:'Indikasi degradasi JRC TMF',gfw:'Kehilangan tutupan pohon Hansen',sbtn:'SBTN x Hansen'})[src?.key]||'Lokasi plot';
 return {latitude,longitude,label,overlay:src?.overlay,priority:hits.length?({jrc:0,jrc_degradation:1,gfw:2,sbtn:3})[hits[0].key]:4};
}
export function renderPair(data,plot,target,context=[]){
 const {before,after,size}=data;
 if(size!==200||before.date>='2021-01-01'||after.date<'2021-01-01'||JSON.stringify(before.grid)!==JSON.stringify(after.grid))throw Error('Tanggal atau posisi citra tidak sesuai.');
 const {crs,west,north}=before.grid;
 const project=proj4('EPSG:4326',crs);
 let clipped=false;
 function xy(p,track=false){
  const [x,y]=project.forward(p.slice(0,2));
  const a=(x-west)*.4,b=(north-y)*.4;
  if(track&&(a<0||a>800||b<0||b>800))clipped=true;
  return [a,b];
 }
 function draw(scene){
  const raw=atob(scene.rgb);
  if(raw.length!==size*size*3)throw Error('Citra tidak lengkap.');
  const src=document.createElement('canvas');src.width=src.height=size;
  const c=src.getContext('2d'),pixels=c.createImageData(size,size);
  for(let i=0;i<size*size;i++){
   for(let k=0;k<3;k++)pixels.data[i*4+k]=raw.charCodeAt(3*i+k);
   pixels.data[i*4+3]=255;
  }
  c.putImageData(pixels,0,0);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=800;
  const ctx=canvas.getContext('2d');ctx.drawImage(src,0,0,800,800);
  function outline(g,color,dashed,fill=false,track=false){
   if(!g)return;
   ctx.save();ctx.beginPath();
   if(g.type==='Point'){const [x,y]=xy(g.coordinates,track);ctx.arc(x,y,dashed?29:16,0,2*Math.PI)}
   for(const ring of rings(g)){
    ring.forEach((p,i)=>{const [x,y]=xy(p,track);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)});
    ctx.closePath();
   }
   if(fill){ctx.fillStyle=color+"50";ctx.fill("evenodd");}
   if(dashed)ctx.setLineDash([21,6]);
   ctx.lineWidth=fill?2:dashed?9:6;ctx.strokeStyle='rgba(0,0,0,.65)';ctx.stroke();
   ctx.lineWidth=fill?1:dashed?5:3;ctx.strokeStyle=color;ctx.stroke();ctx.restore();
  }
  for(const {plot:p,result} of context){
   for(const [key,,color,annual] of SOURCES){
    if(!annual)continue;
    const source=result?.sources?.find(s=>s.key===key&&s.status==='MATCH');
    if(source?.overlay)outline(source.overlay,color,false,true);
   }
  }
  for(const {plot:p} of context){
   if(p.id===plot.id)continue;
   outline(p.geometry,'#f2f2f2',false);
   const center=p.geometry.type==='Point'?p.geometry.coordinates:bounds(rings(p.geometry).flat());
   if(!center.every(Number.isFinite))continue;
   const [x,y]=xy(center);
   if(x>10&&x<790&&y>10&&y<790){ctx.font='bold 18px sans-serif';ctx.strokeStyle='#111';ctx.lineWidth=4;ctx.strokeText(p.name.slice(0,18),x,y);ctx.fillStyle='white';ctx.fillText(p.name.slice(0,18),x,y);}
  }
  outline(plot.geometry,'#38edff',false,false,true);
  const center=plot.geometry.type==='Point'?plot.geometry.coordinates:bounds(rings(plot.geometry).flat());
  if(center.every(Number.isFinite)){const [x,y]=xy(center);if(x>10&&x<790&&y>10&&y<790){ctx.font='bold 20px sans-serif';ctx.strokeStyle='#111';ctx.lineWidth=4;ctx.strokeText(plot.name.slice(0,18),x,y);ctx.fillStyle='#38edff';ctx.fillText(plot.name.slice(0,18),x,y);}}
  ctx.fillStyle='rgba(0,0,0,.7)';ctx.fillRect(728,18,55,74);ctx.fillStyle='white';ctx.font='bold 22px sans-serif';ctx.fillText('N',747,41);ctx.beginPath();ctx.moveTo(756,47);ctx.lineTo(746,76);ctx.lineTo(766,76);ctx.closePath();ctx.fill();
  // Mark a sample location instead of obscuring the imagery with pixel polygons.
  if(target.overlay)outline({type:'Point',coordinates:[target.longitude,target.latitude]},'#ffca39',true);
  ctx.fillStyle='rgba(0,0,0,.7)';ctx.fillRect(18,728,232,55);
  ctx.fillStyle='white';ctx.fillRect(34,765,200,5);ctx.font='bold 23px sans-serif';ctx.fillText('500 m',34,755);
  return {url:canvas.toDataURL('image/jpeg',.94),date:scene.date,id:scene.id,uncertain:scene.uncertain};
 }
 const left=draw(before),right=draw(after);
 return {before:left,after:right,clipped,unit:plot.unit||"",overlayKeys:SOURCES.filter(([k,,,annual])=>annual&&context.some(x=>x.result?.sources?.some(z=>z.key===k&&z.status==="MATCH"&&z.overlay))).map(([key])=>key),context:context.length>0,label:target.label,marked:!!target.overlay,latitude:target.latitude,longitude:target.longitude,name:plot.name,id:plot.id};
}
export function pairPage(doc,pair){
 doc.addPage();
 const text=(s,y,size=10,bold=false,x=14,width=182)=>{
  doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);
  doc.text(doc.splitTextToSize(s,width),x,y);
 };
 doc.setTextColor(16,64,59);text('PERBANDINGAN CITRA   /   SENTINEL-2',19,10,true);
 text(pair.name.slice(0,64),30,15,true);
 text(pair.label+'   |   '+pair.latitude+', '+pair.longitude+'   |   WGS84',47,10);
 for(const [s,x,label] of [[pair.before,14,'SEBELUM'],[pair.after,107,'SESUDAH']]){
  text(label+'    '+s.date,59,11,true,x,89);
  doc.addImage(s.url,'JPEG',x,63,89,89);
  text('Area kurang jelas (SCL)  '+s.uncertain.toFixed(1).replace('.',',')+'%',159,9,false,x,89);
  text(s.id,165,8,false,x,89);
 }
 text('Biru muda menunjukkan batas atau titik plot.'+(pair.marked?' Lingkaran kuning menandai lokasi fokus indikasi.':''),175,9);
 text('Kedua gambar mencakup area yang sama seluas 2 x 2 km dengan resolusi 10 m. '+(pair.clipped?'Sebagian batas plot berada di luar gambar.':''),187,9);
 text('Cara membaca perubahan',205,13,true);
 text('Bandingkan pola tajuk dan bukaan lahan pada lokasi yang sama. Jika tutupan pohon berubah menjadi lahan terbuka atau barisan tanaman, periksa citra tahun antara dan riwayat tanam ulang untuk menentukan waktu dan penyebab perubahan.',214);
 text('Awan, bayangan, kabut, dan musim dapat mengubah tampilan citra. Persentase SCL menunjukkan bagian cuplikan di luar kelas vegetasi, nonvegetasi dan air. Dua tanggal ini saja belum membuktikan deforestasi atau tanggal kejadian.',236);
 text('Sumber   |   Contains modified Copernicus Sentinel data (2020, '+pair.after.date.slice(0,4)+'). Sentinel-2 L2A Collection 1, TCI dan SCL. Katalog Element 84 Earth Search. Tanggal akuisisi dalam UTC.',261,8);
}
