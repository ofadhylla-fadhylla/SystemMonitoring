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


const findings={
 gfw:['kehilangan tutupan pohon','Citra sebelum dan sesudah kejadian serta catatan tanam ulang diperlukan untuk membedakan pembukaan hutan dari pergantian tanaman.'],
 jrc:['deforestasi hutan tropis lembap','Periksa riwayat tutupan lahan pada lokasi yang ditandai untuk memastikan jenis perubahan yang terjadi.'],
 jrc_degradation:['degradasi hutan tropis lembap','Bandingkan kerapatan tajuk pada citra dari beberapa tahun untuk menilai tingkat gangguan.'],
 jrc_baseline:['tutupan hutan pada 2020','Peta ini menggambarkan kondisi awal. Untuk mengetahui apakah hutan kemudian hilang, bandingkan dengan citra setelah 2020.'],
 sbtn_baseline:['lahan alami pada 2020','Hasil ini hanya menunjukkan keberadaan kelas lahan alami. Luas maupun perubahannya belum dapat disimpulkan dari peta ini saja.'],
 sbtn:['kehilangan tutupan pohon di area yang dipetakan sebagai hutan alami pada 2020','Analisis ini juga menggunakan Hansen sehingga luasnya dapat mencakup area yang sama dengan hasil GFW.'],
 brwa:['irisan dengan wilayah adat yang terpetakan','Verifikasi batas dan hak masyarakat bersama pihak terkait.'],
 peat:['irisan dengan area indikatif fungsi ekosistem gambut','Periksa fungsi lindung atau budidaya yang berlaku. Peta ini tidak memastikan keberadaan tanah gambut di lapangan.']
};
function reportDate(value){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return '';
 const d=new Date(value+'T00:00:00Z');
 return Number.isFinite(+d)?d.toLocaleDateString('id-ID',{dateStyle:'long',timeZone:'UTC'}):'';
}
export function explainOverlay(result,end){
 const paragraphs=[],periodNotes=new Set();
 const place=result.point_only?'di titik yang diperiksa':'di dalam batas plot';
 if(result.raster_error)paragraphs.push('Pembacaan raster publik belum selesai. Penjelasan berikut hanya mencakup data yang berhasil diperoleh.');
 for(const [key,label,,annual] of SOURCES){
  const s=result.sources?.find(row=>row.key===key);
  const [subject,advice]=findings[key];
  const period=annual&&reportDate(s?.to)?(reportDate(s.from)?' sejak '+reportDate(s.from):'')+' hingga '+reportDate(s.to):'';
  const timeout=s?.timed_out||/batas waktu|timeout/i.test(s?.reason||'');
  const match=s?.status==='MATCH';
  if(!match&&(timeout||s?.oversized||!s||['ERROR','UNAVAILABLE'].includes(s.status))){
   const why=timeout?'waktu pembacaan habis':s?.oversized?'area terlalu besar untuk sekali proses':s?.status==='ERROR'?'data tidak dapat dibaca':'data belum tersedia';
   paragraphs.push('Hasil '+label+' belum dapat disimpulkan karena '+why+'. '+(s?.oversized?'Bagi plot menjadi beberapa blok dan ulangi analisis.':timeout?'Ulangi pemeriksaan untuk memastikan ada atau tidaknya '+subject+' '+place+'.':'Periksa ketersediaan data untuk lokasi ini.'));
   continue;
  }
  const complete=s.covered===true;
  const limits=[];
  if(!complete){
   const periodGap=annual&&reportDate(s.to)&&end>s.to&&reportDate(end);
   if(periodGap)periodNotes.add('Untuk sumber tahunan dengan data hingga '+reportDate(s.to)+', perubahan sesudah tanggal tersebut sampai '+reportDate(end)+' belum dinilai.');
   if(!s.spatial_complete)limits.push(timeout?'Sebagian area belum terbaca karena waktu pembacaan habis.':'Cakupan data belum cukup untuk menyimpulkan kondisi seluruh '+(result.point_only?'periode pemeriksaan':'plot')+'.');
   if(!limits.length&&!periodGap)limits.push('Cakupan pemeriksaan masih terbatas.');
  }
  let line;
  if(match){
   const ha=Number(s.area_ha);
   const area=!result.point_only&&key!=='sbtn_baseline'&&Number.isFinite(ha)&&ha>0?
    ' seluas '+(s.method==='NATIVE_RASTER'?'sekitar ':'')+(ha<0.00005?'kurang dari 0,0001':ha.toLocaleString('id-ID',{minimumFractionDigits:4,maximumFractionDigits:4}))+' ha':'';
   line=({gfw:'Data Hansen (GFW)',jrc:'Analisis deforestasi JRC TMF',jrc_degradation:'Analisis degradasi JRC TMF',brwa:'Peta BRWA',peat:'Peta fungsi ekosistem gambut'}[key]||label)+' menunjukkan indikasi '+subject+area+' '+place+period+'. '+advice;
  }else if(complete&&s.status==='NO_MATCH'||s.status==='INCOMPLETE'&&s.valid_pixels>0&&s.pixel_count===0){
   line='Berdasarkan '+label+', tidak ditemukan indikasi '+subject+' '+(complete||s.spatial_complete?place:'pada bagian yang berhasil diperiksa')+period+'.';
  }else{
   line='Data '+label+' belum cukup untuk menilai '+subject+' '+place+'.';
  }
  paragraphs.push([line,...limits].join(' '));
 }
 return [...paragraphs,...periodNotes];
}
