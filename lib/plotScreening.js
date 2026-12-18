export const SOURCES=[
 ['gfw','GFW / Hansen loss','#dc2626',true],['jrc','JRC TMF deforestation','#b45309',true],
 ['jrc_baseline','JRC Global Forest 2020','#166534',false],['jrc_degradation','JRC TMF degradation','#a855f7',true],
 ['sbtn_baseline','SBTN Natural Lands 2020','#15803d',false],['sbtn','SBTN × Hansen (indikasi)','#db2777',true],['brwa','BRWA overlap','#7c3aed',false],['peat','Indikatif KHG/FEG gambut','#795548',false]
];
export function outcome(result){
 const rows=result?.sources||[];
 const match=k=>rows.find(s=>s.key===k)?.status==='MATCH';
 if(['gfw','jrc','sbtn','jrc_degradation'].some(match))return {risk:'High',status:'INDIKASI — REVIEW',summary:'Indikasi kehilangan atau degradasi tutupan terdeteksi. Perlu validasi citra dan riwayat tutupan lahan; tahan persetujuan blok terkait sampai mitigasi diverifikasi.'};
 if(['brwa','peat'].some(match))return {risk:'Review',status:'REVIEW SPASIAL',summary:'Ada irisan dengan layer kontekstual. Klarifikasi legalitas, hak masyarakat atau pengelolaan ekosistem gambut; bukan bukti deforestasi.'};
 const full=SOURCES.every(([key])=>rows.some(s=>s.key===key&&s.covered===true&&['MATCH','NO_MATCH'].includes(s.status)));
 if(!full)return {risk:'Incomplete',status:'DATA BELUM LENGKAP',summary:'Belum dapat ditetapkan bebas indikasi karena satu atau lebih sumber/cakupan/periode tidak lengkap.'};
 if(result.point_only)return {risk:'Review',status:'NO INDICATION — POINT',summary:'Tidak ada indikasi pada titik yang diperiksa. Geometri titik tidak membuktikan seluruh batas kebun bebas indikasi.'};
 return {risk:'Low (spatial)',status:'CLEAN & CLEAR (SPATIAL)',summary:'Tidak ditemukan indikasi pada sumber spasial yang dipilih dengan cakupan dan periode yang dinyatakan lengkap. WDPA tidak termasuk sumber yang diperiksa. Ini tidak membuktikan bebas konversi ekosistem non-hutan dan bukan pernyataan kepatuhan EUDR/legalitas secara keseluruhan; validasi citra, legalitas dan ketertelusuran tetap diperlukan.'};
}
// Never add areas from overlapping sources. Positive evidence overrides a negative
// result; otherwise prefer complete local or public data over a partial result.
export function mergeRaster(local,remote){
 const by=new Map((remote?.sources||[]).map(s=>[s.key,s]));
 const sources=(local.sources||[]).map(s=>{
  const r=by.get(s.key);if(!r)return s;
  if(s.status==='MATCH'&&r.status==='MATCH')return (s.covered||!r.covered)?{...s,reason:[s.reason,'Raster publik juga menunjukkan indikasi; luas tidak dijumlahkan.'].filter(Boolean).join(' ')}:{...r,reason:r.reason+' Master internal juga menunjukkan indikasi; luas tidak dijumlahkan.'};
  if(s.status==='MATCH')return s;
  if(r.status==='MATCH')return r;
  if(s.covered&&s.status==='NO_MATCH')return s;
  if(r.covered&&r.status==='NO_MATCH')return r;
  if(r.valid_pixels>0||!s.source||['UNAVAILABLE','ERROR'].includes(s.status))return r;
  return {...s,reason:[s.reason,'Raster publik: '+(r.reason||r.status)].filter(Boolean).join(' ')};
 });
 // Preserve possible newly returned keys if a database schema is older.
 for(const r of by.values())if(!sources.some(s=>s.key===r.key))sources.push(r);
 return {...local,sources,raster_version:remote?.version||null};
}
export function sourceLabel(s,point){
 if(!s||s.status==='UNAVAILABLE')return 'Belum tersedia';
 if(s.status==='ERROR'||s.status==='INCOMPLETE'){
  if(s.timed_out)return 'Waktu habis - hasil belum lengkap';
  if(s.oversized)return 'Area terlalu besar - bagi per blok';
  if(s.status==='ERROR')return 'Sumber tidak terbaca';
  if(s.spatial_complete&&s.to)return (point?'Tidak ada indikasi di titik':'Tidak ada overlap')+' s.d. '+s.to+' (periode parsial)';
  return 'Cakupan/periode belum lengkap';
 }
 if(s.status==='NO_MATCH'){
  if(!s.covered)return 'Cakupan belum lengkap';
  if(!point&&s.key!=='sbtn_baseline')return 'Tidak ada overlap (0,0000 ha)';
 }
 const tail=s.covered?'':' (parsial'+(s.to?' s.d. '+s.to:'')+')';
 if(s.key==='sbtn_baseline')return (s.status==='MATCH'?'Kelas natural terdeteksi (2020)':'Kelas natural tidak terdeteksi pada sampel (2020)')+tail;
 if(point)return (s.status==='MATCH'?'Indikasi di titik':'Tidak ada di titik diperiksa')+tail;
 if(s.area_ha!==null&&s.area_ha!==undefined)return (s.method==='NATIVE_RASTER'?'~':'')+Number(s.area_ha).toFixed(4)+' ha'+(s.point_hits?' + '+s.point_hits+' titik':'')+tail;
 return (s.status==='MATCH'?(s.point_hits?s.point_hits+' titik':'Irisan; ha tidak tersedia'):'Tidak ada indikasi; ha N/A')+tail;
}
