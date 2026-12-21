'use client';
import {imageFocus,renderPair} from '../lib/plotImages';
import {plotMetadata} from '../lib/plotMetadata';
import {createDeforestationReport} from '../lib/deforestationReport';
import {MAX_PLOTS,rasterGroups} from '../lib/rasterBatch';
import {SpatialDraft,useSpatialField} from '../lib/spatialDraft';
import {useContext,useEffect,useMemo,useRef,useState} from 'react';
import {supabase} from '../lib/supabaseClient';
import {importLayer} from '../lib/geowatch';
import {SOURCES,explainOverlay,outcome,sourceLabel,mergeRaster} from '../lib/plotScreening';
import styles from './PlotScreening.module.css';

const PUBLIC_KEYS=['gfw','jrc','jrc_baseline','jrc_degradation','sbtn_baseline','sbtn'];
const today=()=>new Date().toISOString().slice(0,10);
const col=k=>SOURCES.find(s=>s[0]===k)?.[2]||'#71827b';
const feature=(g,properties={})=>({type:'Feature',geometry:g,properties});
const fc=features=>({type:'FeatureCollection',features});
const displayHa=n=>Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});
const dateOK=x=>/^\d{4}-\d{2}-\d{2}$/.test(x||'');
function exportName(s){return (s||'GeoWatch').replace(/[^a-zA-Z0-9_-]+/g,'_').slice(0,70)}
function getCoordinates(g){if(!g)return [];if(g.type==='GeometryCollection')return g.geometries.flatMap(getCoordinates);if(g.type==='Point')return [g.coordinates];if(g.type==='MultiPoint'||g.type==='LineString')return g.coordinates;if(g.type==='MultiLineString'||g.type==='Polygon')return g.coordinates.flat();if(g.type==='MultiPolygon')return g.coordinates.flat(2);return []}
function makeMapImage(plot,result){
 const canvas=document.createElement('canvas');canvas.width=1100;canvas.height=550;const ctx=canvas.getContext('2d');ctx.fillStyle='#f1f6f2';ctx.fillRect(0,0,1100,550);
 const xy=getCoordinates(plot.geometry),xs=xy.map(p=>p[0]),ys=xy.map(p=>p[1]);const w=Math.min(...xs),e=Math.max(...xs),s=Math.min(...ys),n=Math.max(...ys);
 const scale=Math.min(960/Math.max(e-w,.0001),410/Math.max(n-s,.0001));const X=x=>550+(x-(w+e)/2)*scale,Y=y=>275-(y-(s+n)/2)*scale;
 function draw(g,color,outline=false){if(!g)return;if(g.type==='GeometryCollection'){g.geometries.forEach(x=>draw(x,color,outline));return;}if(g.type==='Point'||g.type==='MultiPoint'){const pts=g.type==='Point'?[g.coordinates]:g.coordinates;for(const p of pts){ctx.beginPath();ctx.arc(X(p[0]),Y(p[1]),outline?10:6,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke()}return;}
  const polys=g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];
  ctx.strokeStyle=color;ctx.lineWidth=outline?5:3;ctx.fillStyle=color+(outline?'16':'66');
  for(const poly of polys){ctx.beginPath();for(const ring of poly){ring.forEach((p,i)=>i?ctx.lineTo(X(p[0]),Y(p[1])):ctx.moveTo(X(p[0]),Y(p[1])));ctx.closePath()}ctx.fill('evenodd');ctx.stroke()}
  if(g.type==='LineString'||g.type==='MultiLineString'){const lines=g.type==='LineString'?[g.coordinates]:g.coordinates;for(const line of lines){ctx.beginPath();line.forEach((p,i)=>i?ctx.lineTo(X(p[0]),Y(p[1])):ctx.moveTo(X(p[0]),Y(p[1])));ctx.stroke()}}
 }
 draw(plot.geometry,'#163f53',true);for(const s of result.sources||[])if(!['jrc_baseline','sbtn_baseline'].includes(s.key))draw(s.overlay,col(s.key));draw(plot.geometry,'#163f53',true);
 ctx.fillStyle='#163f53';ctx.font='bold 20px sans-serif';ctx.fillText('N ↑',1020,40);ctx.font='16px sans-serif';ctx.fillText('WGS84 | '+w.toFixed(6)+', '+s.toFixed(6)+' — '+e.toFixed(6)+', '+n.toFixed(6),30,530);
 return canvas.toDataURL('image/jpeg',.92);
}
async function leaflet(){
 if(window.L)return window.L;
 if(!document.querySelector('link[data-leaflet]')){const l=document.createElement('link');l.rel='stylesheet';l.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';l.dataset.leaflet='1';document.head.appendChild(l)}
 await new Promise((resolve,reject)=>{const old=document.querySelector('script[data-leaflet]');if(old){if(window.L)return resolve();old.addEventListener('load',resolve,{once:true});old.addEventListener('error',reject,{once:true});return}const s=document.createElement('script');s.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';s.dataset.leaflet='1';s.onload=resolve;s.onerror=reject;document.body.appendChild(s)});
 if(!window.L)throw Error('Peta tidak tersedia');return window.L;
}
function PlotMap({plots,results,focus}){
 const el=useRef(null),map=useRef(null),group=useRef(null);const [error,setError]=useState('');
 useEffect(()=>{let cancel=false;leaflet().then(L=>{if(cancel||!el.current)return;if(!map.current){map.current=L.map(el.current).setView([-2.3,117.5],5);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(map.current)}if(group.current)group.current.remove();group.current=L.featureGroup().addTo(map.current);
 const drawn=[];for(const p of plots){const r=results.find(x=>x.id===p.id);const g=L.geoJSON(feature(p.geometry),{style:{color:'#155b72',weight:3,fillOpacity:.08},pointToLayer:(f,ll)=>L.circleMarker(ll,{radius:8,color:'#155b72',fillOpacity:.8})}).addTo(group.current);const label=document.createElement('span');label.textContent=p.name;g.bindTooltip(label);drawn.push([p.id,g]);for(const s of r?.result?.sources||[]){if(!s.overlay||['jrc_baseline','sbtn_baseline','wdpa'].includes(s.key))continue;L.geoJSON(s.overlay,{style:{color:col(s.key),weight:2,fillOpacity:.4},pointToLayer:(f,ll)=>L.circleMarker(ll,{radius:6,color:col(s.key),fillOpacity:.85})}).addTo(group.current)}}
 const target=drawn.find(x=>x[0]===focus)?.[1]||group.current;const b=target.getBounds();if(b.isValid())map.current.fitBounds(b.pad(.12),{maxZoom:17});map.current.invalidateSize();
 }).catch(()=>{if(!cancel)setError('Peta tidak dapat dimuat. Hasil analisis tetap tersedia.')});return()=>{cancel=true}},[plots,results,focus]);
 useEffect(()=>()=>{map.current?.remove();map.current=null;group.current=null},[]);
 return <><div ref={el} className={styles.map}/>{error&&<p role="alert">{error}</p>}<div className={styles.legend}><span><i style={{background:'#155b72'}}/> Plot</span>{SOURCES.filter(([k])=>!['jrc_baseline','sbtn_baseline'].includes(k)).map(([k,l,c])=><span key={k}><i style={{background:c}}/>{l}</span>)}</div><small>Peta menampilkan irisan sumber yang tersedia dan sel raster terindikasi; luas raster adalah estimasi, bukan irisan presisi. SBTN: Mazur et al. 2025, CC BY-SA 4.0; overlay turunannya mengikuti lisensi tersebut; tidak adanya warna bukan bukti bebas indikasi. Basemap OSM menerima permintaan tile sesuai tampilan peta.</small></>
}
function MasterData({layers,onRefresh}){
 const [key,setKey]=useState('gfw'),[title,setTitle]=useState(''),[from,setFrom]=useState('2021-01-01'),[to,setTo]=useState(today()),[data,setData]=useState(null),[coverage,setCoverage]=useState(null),[attest,setAttest]=useState(false),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[peatMaster,setPeatMaster]=useState(null);
 useEffect(()=>{let alive=true;supabase.from('smd2_peat_imports').select('title,metadata_date,expected_features').eq('active',true).maybeSingle().then(r=>{if(alive&&!r.error)setPeatMaster(r.data)});return()=>{alive=false}},[]);
 const temporal=SOURCES.find(s=>s[0]===key)?.[3];
 const manualSources=SOURCES.filter(([k])=>!['sbtn','sbtn_baseline'].includes(k)&&!(k==='peat'&&peatMaster));
 async function register(e){e.preventDefault();setMsg('');if(!attest||!data||!coverage||!title.trim()||!dateOK(to)||!dateOK(from)||from>to||to>today())return setMsg('Lengkapi sumber, periode, cakupan dan konfirmasi.');
 if(temporal&&from!=='2021-01-01')return setMsg('Layer loss harus telah difilter mulai 1 Januari 2021.');if(key==='jrc_baseline'&&to!=='2020-12-31')return setMsg('Gunakan baseline 31 Desember 2020.');
 setBusy(true);try{let gj;try{gj=await importLayer(data,'other')}catch(err){if(!/\.(geojson|json)$/i.test(data.name)||data.size>100000)throw err;const p=JSON.parse(await data.text());if(p.type!=='FeatureCollection'||!Array.isArray(p.features)||p.features.length!==0)throw err;gj=p}
 const cv=await importLayer(coverage,'protected_area');const notes=JSON.stringify({title:title.trim(),from,to,version:crypto.randomUUID(),data_file:data.name,coverage_file:coverage.name});
 const insert=[{layer_name:title.trim(),layer_type:'other',source_name:'GW2:'+key+':data',geojson:gj,notes,monitoring_date:to},{layer_name:title.trim()+' — cakupan',layer_type:'other',source_name:'GW2:'+key+':coverage',geojson:cv,notes,monitoring_date:to}];
 const r=await supabase.from('spatial_layers').insert(insert);if(r.error)throw r.error;setMsg('Master tersimpan. Analisis berikutnya menggunakan versi ini.');setAttest(false);onRefresh?.();}catch(e){setMsg(e.message||'Gagal menyimpan sumber');}finally{setBusy(false)}}
 return <details className={styles.panel}><summary>Pengaturan data sumber (administrator)</summary><p>Daftarkan master regional yang telah diizinkan, termasuk poligon cakupan validnya. Jangan menggunakan batas kebun sebagai pengganti cakupan sumber. Untuk loss, file harus sudah difilter 1 Januari 2021 hingga tanggal akhir analisis; JRC Global Forest merupakan baseline 31 Desember 2020. SBTN memakai raster publik otomatis; master gambut terindeks diperbarui melalui impor administrator. Format GeoJSON/KML WGS84, atau SHP ZIP dengan .prj WGS84/UTM/Web Mercator, maksimum 100.000 vertex per sumber untuk kalkulasi.</p><div className={styles.sourceGrid}>{SOURCES.map(([k,l])=>{const d=layers.find(x=>x.source_name==='GW2:'+k+':data');return <div key={k}><strong>{l}</strong><small>{k==='peat'&&peatMaster?peatMaster.title+' · '+peatMaster.expected_features+' poligon (indeks PostGIS)':d?d.layer_name+' · '+(d.monitoring_date||'-'):PUBLIC_KEYS.includes(k)?'Raster publik otomatis; master internal belum tersedia':'Belum tersedia'}</small></div>})}</div>
 <form onSubmit={register} className={styles.form}>
  <label>Sumber<select value={key} onChange={e=>{setKey(e.target.value);setAttest(false);if(e.target.value==='jrc_baseline'){setFrom('2020-12-31');setTo('2020-12-31')}else{setFrom('2021-01-01');setTo(today())}}}>{manualSources.map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
  <label>Nama, versi, rujukan dataset<input required value={title} onChange={e=>{setTitle(e.target.value);setAttest(false)}} placeholder="Nama sumber dan versi"/></label>
  <label>Awal periode / tanggal referensi<input type="date" value={from} required onChange={e=>{setFrom(e.target.value);setAttest(false)}}/></label><label>Akhir periode / tanggal referensi<input type="date" value={to} max={today()} required onChange={e=>{setTo(e.target.value);setAttest(false)}}/></label>
  <label>File data indikasi / overlap<input type="file" required accept=".geojson,.json,.kml,.zip" onChange={e=>{setData(e.target.files?.[0]||null);setAttest(false)}}/></label><label>File poligon cakupan sumber<input type="file" required accept=".geojson,.json,.kml,.zip" onChange={e=>{setCoverage(e.target.files?.[0]||null);setAttest(false)}}/></label>
  <label className={styles.check}><input type="checkbox" checked={attest} onChange={e=>setAttest(e.target.checked)}/> Saya berwenang menggunakan sumber ini; periode, cakupan, dan kelengkapan data sudah diperiksa. File kosong berarti sumber memang tidak memiliki indikasi dalam cakupan tersebut, bukan data gagal diunduh.</label>
  <button disabled={busy||!attest} className={styles.secondary}>{busy?'Menyimpan...':'Simpan master sumber'}</button>{msg&&<p role="status">{msg}</p>}
 </form></details>
}
async function imageEvidence(file){if(!file)return null;if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10*1024*1024)throw Error('Gunakan JPG, PNG atau WebP maksimum 10 MB');const bitmap=await createImageBitmap(file);try{if(bitmap.width*bitmap.height>16000000)throw Error('Maksimum 16 juta piksel');const c=document.createElement('canvas');const scale=Math.min(1,1300/Math.max(bitmap.width,bitmap.height));c.width=Math.round(bitmap.width*scale);c.height=Math.round(bitmap.height*scale);c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);return {url:c.toDataURL('image/jpeg',.86),width:c.width,height:c.height,name:file.name};}finally{bitmap.close()}}
export default function PlotScreening({scope,layers,onRefresh,companyName,siteName}){
 const draft=useContext(SpatialDraft);
 const [admin,setAdmin]=useState(null),[mode,setMode]=useSpatialField(scope+'/mode','polygon'),[name,setName]=useSpatialField(scope+'/name',''),[lat,setLat]=useSpatialField(scope+'/lat',''),[lon,setLon]=useSpatialField(scope+'/lon',''),[ha,setHa]=useSpatialField(scope+'/ha',''),[plots,setPlots]=useSpatialField(scope+'/plots',[]),[results,setResults]=useSpatialField(scope+'/results',[]),[end,setEnd]=useSpatialField(scope+'/end',today()),[autoRaster,setAutoRaster]=useSpatialField(scope+'/autoRaster',true),[busy,setBusy]=useSpatialField(scope+'/busy',false),[error,setError]=useSpatialField(scope+'/error',''),[uploadInfo,setUploadInfo]=useSpatialField(scope+'/uploadInfo',''),[focus,setFocus]=useSpatialField(scope+'/focus',''),[query,setQuery]=useSpatialField(scope+'/query',''),[review,setReview]=useSpatialField(scope+'/review',false),[reportBusy,setReportBusy]=useSpatialField(scope+'/reportBusy',false),[before,setBefore]=useSpatialField(scope+'/before',null),[after,setAfter]=useSpatialField(scope+'/after',null),[beforeDate,setBeforeDate]=useSpatialField(scope+'/beforeDate',''),[afterDate,setAfterDate]=useSpatialField(scope+'/afterDate',''),[evidenceRef,setEvidenceRef]=useSpatialField(scope+'/evidenceRef','');
 useEffect(()=>{let alive=true;supabase.rpc('smd_is_admin').then(r=>{if(alive)setAdmin(!r.error&&r.data===true)});return()=>{alive=false}},[]);
 const [unitInput,setUnitInput]=useSpatialField(scope+'/unitInput','');
 const [reportProgress,setReportProgress]=useSpatialField(scope+'/reportProgress','');
 const [pairs,setPairs]=useSpatialField(scope+'/sentinel',[]);
 const [pick,setPick]=useSpatialField(scope+'/imagePlot','');
 const [fetching,setFetching]=useSpatialField(scope+'/imageBusy',false);
 const [imageMessage,setImageMessage]=useSpatialField(scope+'/imageMessage','');
 const [approved,setApproved]=useState('');
 const reset=()=>{setPairs([]);setImageMessage('');setApproved('');setResults([]);setReview(false)};
 function add(items){if(plots.length+items.length>MAX_PLOTS)throw Error('Maksimum '+MAX_PLOTS+' plot per analisis.');setPlots(old=>[...old,...items]);reset();setFocus(items[0]?.id||'')}
 async function upload(e){const file=e.target.files?.[0];e.target.value='';if(!file||busy)return;setError('');setUploadInfo('');try{const geo=await importLayer(file,'company_boundary');if(geo.features.some(f=>getCoordinates(f.geometry).some(([x,y])=>x<90||x>145||y< -15||y>10)))throw Error('Koordinat hasil impor di luar cakupan Indonesia. Periksa CRS/.prj file.');add(geo.features.map((f,i)=>({id:crypto.randomUUID(),...plotMetadata(f.properties,i,unitInput.trim()||siteName),geometry:f.geometry,declared:null})));setUploadInfo(file.name+' · '+geo.features.length+' plot dibaca; koordinat WGS84 siap dianalisis.');}catch(err){setError(err.message)}}
 function point(e){e.preventDefault();setError('');try{const a=Number(ha),x=Number(lon),y=Number(lat);if(!name.trim()||!lat.trim()||!lon.trim()||!ha.trim()||!Number.isFinite(a)||a<=0||a>=4||!Number.isFinite(x)||!Number.isFinite(y)||x<90||x>145||y< -15||y>10)throw Error('Isi nama, area (>0 hingga <4 ha), latitude dan longitude Indonesia yang valid.');add([{id:crypto.randomUUID(),name:name.trim(),geometry:{type:'Point',coordinates:[x,y]},declared:a,tt:'',unit:unitInput.trim()||siteName}]);setName('');setLat('');setLon('');setHa('')}catch(err){setError(err.message)}}
 const groups=useMemo(()=>rasterGroups(plots),[plots]);
 const pending=results.filter(row=>row.error||row.result?.raster_error||row.result?.sources?.some(s=>s.timed_out||s.status==='ERROR')).length;
 async function run(retry=false){
  if(!plots.length||busy||admin!==true)return;
  setBusy(true);setError('');setReview(false);
  const output=new Map(retry?results.map(row=>[row.id,row]):[]);
  const targets=plots.filter(p=>{
   const row=output.get(p.id);
   return row?.error||!row?.result||row.result.raster_error||row.result.sources?.some(s=>s.timed_out||s.status==='ERROR');
  });
  if(!retry)setResults([]);
  let quota=false;
  try{
   for(const group of rasterGroups(targets)){
    const ready=[];
    for(const p of group){
     if(!draft.active())return;
     try{
      const r=await supabase.rpc('smd2_gw_screen',{p_plot:p.geometry,p_declared_ha:p.declared,p_end:end});
      if(r.error)throw r.error;
      ready.push({id:p.id,geometry:p.geometry,result:r.data});
     }catch(e){output.set(p.id,{...output.get(p.id),id:p.id,error:e.message||'Plot tidak dapat dianalisis'});}
    }
    if(autoRaster&&ready.length){
     try{
      if(quota)throw Error('Kuota raster habis. Hanya hasil internal tersedia.');
      const session=await supabase.auth.getSession();
      if(!draft.active())return;
      const token=session.data.session?.access_token;
      if(!token)throw Error('Sesi login diperlukan.');
      const response=await fetch('/api/plot-raster',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({geometries:ready.map(p=>p.geometry),end}),signal:AbortSignal.timeout(65000)});
      if(response.status===429){quota=true;setError('Kuota raster habis. Analisis internal tetap berjalan. Coba ulang plot terkendala setelah pukul 07.00 WIB berikutnya.');throw Error('Kuota raster habis.');}
      const data=await response.json();
      if(!response.ok||!Array.isArray(data.results)||data.results.length!==ready.length||data.results.some(r=>!Array.isArray(r?.sources)))throw Error(data.error||'Raster publik tidak dapat dibaca.');
      ready.forEach((p,i)=>{p.result=mergeRaster(p.result,data.results[i]);});
     }catch(e){for(const p of ready)p.result={...p.result,raster_error:e.message||'Raster publik tidak dapat dibaca.'};}
    }
    for(const {id,result} of ready){
     const previous=output.get(id)?.result;
     if(previous&&result.raster_error)output.set(id,{id,result:{...previous,raster_error:result.raster_error}});
     else if(previous){
      const sources=result.sources.map(s=>{
       const prior=previous.sources.find(old=>old.key===s.key);
       if(!prior||!['ERROR','UNAVAILABLE'].includes(s.status)||!['MATCH','NO_MATCH','INCOMPLETE'].includes(prior.status))return s;
       return prior;
      });
      output.set(id,{id,result:{...result,sources}});
     }else output.set(id,{id,result});
    }
    setResults(plots.map(p=>output.get(p.id)).filter(Boolean));
   }
  }catch(e){setError(e.message||'Analisis gagal')}finally{setBusy(false)}
 }
 const rows=useMemo(()=>plots.filter(p=>p.name.toLowerCase().includes(query.toLowerCase())).map(p=>({p,r:results.find(x=>x.id===p.id)})),[plots,results,query]);
 const complete=plots.length>0&&results.length===plots.length&&results.every(x=>!!x.result&&!x.error);
 const choices=useMemo(()=>plots.flatMap(p=>{
  const result=results.find(r=>r.id===p.id)?.result;
  return result?[{plot:p,target:imageFocus(p,result)}]:[];
 }).sort((a,b)=>a.target.priority-b.target.priority),[plots,results]);
 const selected=choices.find(c=>c.plot.id===pick)||choices[0];
 const consentId=selected?[selected.plot.id,selected.target.longitude,selected.target.latitude,end].join('|'):'';
 const currentPairs=pairs.filter(pair=>choices.some(c=>c.plot.id===pair.id&&c.target.latitude===pair.latitude&&c.target.longitude===pair.longitude&&c.target.label===pair.label)&&pair.end===end);
 async function compare(){
  if(!selected||!complete||approved!==consentId||fetching||busy||admin!==true)return;
  setFetching(true);setImageMessage('');setApproved('');setReview(false);
  try{
   const {plot,target}=selected;
   const session=await supabase.auth.getSession();
   if(!draft.active())return;
   const token=session.data.session?.access_token;
   if(!token)throw Error('Login diperlukan.');
   const response=await fetch('/api/plot-imagery',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({latitude:target.latitude,longitude:target.longitude,end,consent:true}),signal:AbortSignal.timeout(60000)});
   if(response.status===429)throw Error('Kuota pencarian citra hari ini habis. Coba lagi setelah 07.00 WIB atau lampirkan citra manual.');
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'Gagal membaca citra.');
   if(data.latitude!==target.latitude||data.longitude!==target.longitude||data.after.date>end)throw Error('Lokasi atau tanggal tidak cocok.');
   const near=plots.filter(p=>{
    const coords=getCoordinates(p.geometry);
    let w=Infinity,e=-Infinity,s=Infinity,n=-Infinity;
    for(const [x,y] of coords){w=Math.min(w,x);e=Math.max(e,x);s=Math.min(s,y);n=Math.max(n,y)}
    return p.id===plot.id||(w<=target.longitude+.012&&e>=target.longitude-.012&&s<=target.latitude+.012&&n>=target.latitude-.012);
   }).map(p=>({plot:p,result:results.find(r=>r.id===p.id)?.result}));
   const pair={...renderPair(data,plot,target,near),end};
   setPairs(old=>[...old.filter(p=>p.id!==plot.id),pair]);setReview(false);
  }catch(e){setImageMessage(e.name==='TimeoutError'?'Browser berhenti menunggu setelah 60 detik.':e.message||'Citra tidak tersedia.')}finally{setFetching(false)}
 }
 const statement=complete?results.some(x=>outcome(x.result).risk==='High')?'INDIKASI DEFORESTASI / DEGRADASI':results.every(x=>outcome(x.result).status==='CLEAN & CLEAR (SPATIAL)')?'CLEAN & CLEAR — SCREENING SPASIAL':'PENILAIAN SPASIAL — REVIEW / DATA BELUM LENGKAP':'';
 async function download(){
 if(!complete||!review||reportBusy||fetching||busy)return;
 setReportBusy(true);setError('');setReportProgress('Menyiapkan laporan...');
 try{
  const {jsPDF}=await import('jspdf');const doc=new jsPDF({compress:true,unit:'mm',format:'a4'});
  await createDeforestationReport(doc,{plots,results,companyName,siteName,end,pairs:currentPairs,before,after,beforeDate,afterDate,evidenceRef,makeMapImage,onProgress:setReportProgress});
  doc.save(exportName(companyName||'GeoWatch')+'_Analisis_Spasial_'+end+'.pdf');
 }catch(e){setError(e.message||'Gagal generate report')}finally{setReportBusy(false);setReportProgress('')}
 }
 async function evidence(e,set){const file=e.target.files?.[0];setError('');try{set(await imageEvidence(file));setReview(false)}catch(err){set(null);setError(err.message)}}
 return <div className={styles.root}>
 {plots.length>0&&<small>Draf tetap tersedia saat berpindah menu di tab ini. Unduh laporan sebelum memuat ulang halaman, menutup tab, atau keluar dari akun.</small>}
 <div className={styles.split}><section className={styles.panel}><h2>Input kebun</h2><p>Pilih metode menurut luas plot.</p><div className={styles.switch}><button className={mode==='polygon'?styles.active:styles.inactive} onClick={()=>setMode('polygon')}>≥ 4 ha · Polygon</button><button className={mode==='point'?styles.active:styles.inactive} onClick={()=>setMode('point')}>&lt; 4 ha · Koordinat</button></div>
<label className={styles.label}>Unit / Estate (opsional)<input disabled={busy||fetching||reportBusy} value={unitInput} onChange={e=>setUnitInput(e.target.value)} placeholder={siteName||'Mis. SIP 1'}/><small>Digunakan bila atribut unit tidak tersedia di file.</small></label>
 {mode==='polygon'?<label className={styles.upload}>Upload polygon kebun<input disabled={busy} type="file" accept=".geojson,.json,.kml,.zip" onChange={upload}/><small>GeoJSON, KML atau SHP ZIP (.shp + .prj + .dbf opsional) · WGS84, UTM dan Web Mercator dikonversi otomatis · satu feature = satu plot/blok · maksimum {MAX_PLOTS} plot</small>{uploadInfo&&<small role="status">{uploadInfo}</small>}</label>:<form onSubmit={point} className={styles.form}><label>Nama / ID plot<input required value={name} onChange={e=>setName(e.target.value)} placeholder="Plot 01"/></label><label>Luas (ha)<input required type="number" step="any" min="0.000001" max="3.999999" value={ha} onChange={e=>setHa(e.target.value)}/></label><label>Latitude<input required type="number" step="any" value={lat} onChange={e=>setLat(e.target.value)} placeholder="-2.770413"/></label><label>Longitude<input required type="number" step="any" value={lon} onChange={e=>setLon(e.target.value)} placeholder="104.597030"/></label><button className={styles.secondary} disabled={busy}>Tambah titik</button></form>}
 <label className={styles.label}>Tanggal akhir analisis<input type="date" value={end} min="2021-01-01" max={today()} disabled={busy} onChange={e=>{setEnd(e.target.value);reset()}}/></label><div className={styles.queue}>{plots.map(p=><div key={p.id}><button className={styles.textButton} onClick={()=>setFocus(p.id)}>{p.name}</button><span>{p.geometry.type==='Point'?'Titik':'Polygon'}</span><button aria-label={'Hapus '+p.name} disabled={busy} onClick={()=>{setPlots(ps=>ps.filter(x=>x.id!==p.id));setUploadInfo('');reset()}}>×</button></div>)}{!plots.length&&<small>Belum ada plot.</small>}</div>
 <label className={styles.check}><input type="checkbox" checked={autoRaster} disabled={busy} onChange={e=>{setAutoRaster(e.target.checked);reset()}}/> Gunakan raster publik Hansen, JRC dan SBTN otomatis</label><small>Dataset tahunan sampai 31 Desember 2025. SBTN Natural Lands 2020 adalah baseline, bukan dataset loss; indikasi SBTN × Hansen dihitung dari kelas hutan alami dan loss Hansen. Permintaan tile/range saja ke penyedia raster, bukan file kebun. Maksimum 100 permintaan raster per pengguna per hari, direset pukul 07.00 WIB. Setiap permintaan memuat hingga 20 plot dan dapat memerlukan sekitar satu menit. Periode yang belum tersedia tidak diasumsikan nol.</small>
 {plots.length>0&&autoRaster&&<small>{plots.length} plot dalam {groups.length} kelompok raster. {groups.length>100?'Jumlah kelompok melebihi kuota sehari. Hasil internal tetap diproses.':''}</small>}
 {pending>0&&!busy&&<button className={styles.secondary} disabled={admin!==true} onClick={()=>run(true)}>Coba ulang plot terkendala ({pending})</button>}
 <button className={styles.primary} onClick={()=>run(false)} disabled={!plots.length||busy||admin!==true||!dateOK(end)}>{busy?'Menganalisis '+results.length+'/'+plots.length:'Analisis spasial'}</button>{admin===false&&<small>Analisis memerlukan akses administrator.</small>}
 </section><section className={styles.panel}><h2>Peta overlay</h2><PlotMap plots={plots} results={results} focus={focus}/></section></div>
 {error&&<p className={styles.error} role="alert">{error}</p>}
 <section className={styles.panel}><div className={styles.sectionHead}><div><h2>Hasil analisis</h2><p>{results.length} dari {plots.length} plot · Cut-off 31 Desember 2020</p></div><input placeholder="Cari plot..." value={query} onChange={e=>setQuery(e.target.value)} aria-label="Cari plot"/></div>
 <div className={styles.tableWrap}><table><thead><tr><th>Plot ID</th><th>Negara</th><th>Luas (ha)</th><th>Overall Risk</th><th>Screening Status</th><th>GFW Loss</th><th>JRC Forest 2020</th><th>JRC Loss</th><th>JRC Degradation</th><th>SBTN Natural 2020</th><th>SBTN × Hansen</th><th>BRWA Overlap</th><th>Indikatif FEG</th></tr></thead><tbody>{rows.map(({p,r})=>{const result=r?.result,o=result?outcome(result):null;return <tr key={p.id}><td><button className={styles.textButton} onClick={()=>setFocus(p.id)}>{p.name}</button></td><td>Indonesia</td><td>{result?displayHa(result.area_ha):p.declared??'—'}</td><td><span className={o?.risk==='High'?styles.red:o?.risk?.startsWith('Low')?styles.green:styles.grey}>{o?.risk||'—'}</span></td><td>{r?.error||o?.status||'Belum dianalisis'}{result?.raster_error&&<small> · Raster belum lengkap</small>}</td>{['gfw','jrc_baseline','jrc','jrc_degradation','sbtn_baseline','sbtn','brwa','peat'].map(k=><td key={k}>{result?sourceLabel(result.sources.find(s=>s.key===k),result.point_only):'—'}</td>)}</tr>})}{!rows.length&&<tr><td colSpan={13}>Tambahkan plot untuk memulai.</td></tr>}</tbody></table></div>
 {results.some(x=>x.result)&&<details><summary>Baca penjelasan hasil analisis dan cakupan data</summary>{results.filter(x=>x.result).map(({id,result})=><div key={id}><h3>{plots.find(p=>p.id===id)?.name}</h3>{result.raster_error&&<p role="alert">Raster publik: {result.raster_error}</p>}{explainOverlay(result,end).map((paragraph,i)=><p key={i}>{paragraph}</p>)}<details><summary>Rujukan teknis</summary><div className={styles.sourceGrid}>{SOURCES.map(([key,label])=>{const s=result.sources.find(x=>x.key===key);return <div key={key}><strong>{label}</strong><span>{sourceLabel(s,result.point_only)}</span><small>{s?.source||''} {s?.from||''} {s?.to||''} {s?.reason||''}</small></div>})}</div></details><p>{outcome(result).summary}</p></div>)}</details>}
 </section>
 <section className={styles.panel}><h2>Generate laporan</h2><p>{statement||'Jalankan analisis seluruh plot untuk membuat laporan.'}</p>{complete&&selected&&<section>
 <details><summary>Periksa identitas blok, unit dan tahun tanam</summary><p>Perbaiki atribut sebelum mengambil citra. Perubahan identitas menghapus pasangan citra lama agar label peta sesuai.</p><div className={styles.tableWrap}><table><thead><tr><th>Blok</th><th>Unit</th><th>Afdeling</th><th>TT</th></tr></thead><tbody>{plots.map(p=><tr key={p.id}>{['name','unit','afdeling','tt'].map(key=><td key={key}><input aria-label={key+' '+p.name} disabled={fetching||reportBusy||busy} maxLength={100} value={p[key]||''} onChange={e=>{setPlots(old=>old.map(q=>q.id===p.id?{...q,[key]:e.target.value}:q));setPairs([]);setApproved('');setReview(false)}}/></td>)}</tr>)}</tbody></table></div></details>
 <h3>Citra sebelum dan sesudah</h3>
 <p>Bandingkan Juli–Desember 2020 dengan 180 hari terakhir hingga {end} (mulai 2021). SMD memilih citra dari petak satelit yang sama dan menyaring awan. Tanggal akuisisi dapat berbeda dari tanggal akhir.</p>
 <label className={styles.label}>Plot untuk laporan
 <select value={selected.plot.id} disabled={fetching||reportBusy} onChange={e=>{setPick(e.target.value);setApproved('');setImageMessage('')}}>
 {choices.map(({plot,target})=><option key={plot.id} value={plot.id}>{plot.name} · {target.label}</option>)}</select></label>
 <p>Fokus 2 × 2 km di {selected.target.latitude}, {selected.target.longitude}. {selected.target.overlay?'Lokasi contoh dari indikasi spasial.':'Fokus pada plot karena tidak ada geometri indikasi yang dapat ditampilkan.'}</p>
 <label className={styles.check}><input type="checkbox" checked={approved===consentId} disabled={fetching} onChange={e=>setApproved(e.target.checked?consentId:'')}/> Saya setuju mengirim kotak lokasi sekitar titik ini (0,02° × 0,02°) dan periode pencarian ke Earth Search. Nama dan batas kebun tetap di SMD.</label>
 <button className={styles.secondary} disabled={approved!==consentId||busy||fetching||reportBusy||admin!==true} onClick={compare}>{fetching?'Memeriksa citra sebelum dan sesudah…':'Ambil citra Sentinel-2 & masukkan ke PDF'}</button>
 <p><small>Satu permintaan memeriksa hingga 12 kandidat per periode dalam batas waktu server 48 detik. Kuota bersama katalog citra 100 pencarian per pengguna per hari, direset pukul 07.00 WIB. Periksa awan dan posisi sebelum membuat PDF.</small></p>
 {imageMessage&&<p role="alert" className={styles.error}>{imageMessage} {currentPairs.some(p=>p.id===selected.plot.id)?'Pasangan sebelumnya tetap terlampir.':'PDF tetap dapat dibuat tanpa citra otomatis untuk plot ini.'}</p>}
 {currentPairs.map(pair=><div key={pair.id}>
 <h4>{pair.name} · {pair.label}</h4>
 <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:12}}>
 {[pair.before,pair.after].map((scene,i)=><div key={scene.id}><strong>{i?'Sesudah':'Sebelum'} · {scene.date}</strong><img style={{width:'100%',display:'block'}} src={scene.url} alt={pair.name+' '+scene.date}/><small>Area kurang jelas (SCL) {scene.uncertain.toFixed(1)}%</small></div>)}</div>
 <p>Biru muda menunjukkan batas atau titik plot fokus. {pair.context?'Batas blok sekitar ditampilkan putih; warna indikasi sesuai legenda overlay. ':''}{pair.marked?'Lingkaran kuning menunjukkan fokus indikasi. ':''}{pair.clipped?'Sebagian plot berada di luar cuplikan. ':''}Contains modified Copernicus Sentinel data (2020, {pair.after.date.slice(0,4)}).</p>
 <button className={styles.secondary} disabled={reportBusy||fetching} onClick={()=>{setPairs(old=>old.filter(x=>x.id!==pair.id));setReview(false)}}>Hapus pasangan dari laporan</button></div>)}
 </section>}
 <details><summary>Lampirkan citra manual (opsional)</summary><div className={styles.form}><label>Citra sebelum<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>evidence(e,setBefore)}/></label><label>Tanggal akuisisi<input type="date" value={beforeDate} onChange={e=>{setBeforeDate(e.target.value);setReview(false)}}/></label><label>Citra sesudah<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>evidence(e,setAfter)}/></label><label>Tanggal akuisisi<input type="date" value={afterDate} onChange={e=>{setAfterDate(e.target.value);setReview(false)}}/></label><label className={styles.wide}>Referensi lokasi / scene / sumber<input value={evidenceRef} onChange={e=>{setEvidenceRef(e.target.value);setReview(false)}}/></label>{before&&<img className={styles.evidence} src={before.url} alt="Bukti citra sebelum"/>}{after&&<img className={styles.evidence} src={after.url} alt="Bukti citra sesudah"/>}</div></details><label className={styles.check}><input type="checkbox" checked={review} disabled={!complete||busy||fetching} onChange={e=>setReview(e.target.checked)}/> Saya telah meninjau hasil, keterbatasan data, dan bukti yang tersedia.</label><button className={styles.primary} disabled={!complete||!review||reportBusy||busy||fetching} onClick={download}>{reportBusy?(reportProgress||'Membuat PDF...'):'Generate Report PDF'}</button></section>
 {admin===true&&<MasterData layers={layers} onRefresh={()=>{reset();onRefresh?.()}}/>}
 </div>
}
