export const SOURCES=[
 ['gfw','GFW / Hansen loss','#dc2626',true],['jrc','JRC TMF deforestation','#b45309',true],
 ['jrc_baseline','JRC Global Forest 2020','#166534',false],['jrc_degradation','JRC TMF degradation','#a855f7',true],
 ['sbtn','SBTN loss','#db2777',true],['brwa','BRWA overlap','#7c3aed',false],['wdpa','WDPA','#0369a1',false],['peat','Peatland / gambut','#795548',false]
];
export function outcome(result){
 const rows=result?.sources||[];
 const match=k=>rows.find(s=>s.key===k)?.status==='MATCH';
 if(['gfw','jrc','sbtn','jrc_degradation'].some(match))return {risk:'High',status:'INDIKASI — REVIEW',summary:'Indikasi kehilangan atau degradasi tutupan terdeteksi. Perlu validasi citra dan riwayat tutupan lahan; tahan persetujuan blok terkait sampai mitigasi diverifikasi.'};
 if(['brwa','wdpa','peat'].some(match))return {risk:'Review',status:'REVIEW SPASIAL',summary:'Ada irisan dengan layer kontekstual. Klarifikasi legalitas, hak masyarakat atau pengelolaan gambut/kawasan lindung; bukan bukti deforestasi.'};
 const full=SOURCES.every(([key])=>rows.some(s=>s.key===key&&s.covered===true&&['MATCH','NO_MATCH'].includes(s.status)));
 if(!full)return {risk:'Incomplete',status:'DATA BELUM LENGKAP',summary:'Belum dapat ditetapkan bebas indikasi karena satu atau lebih sumber/cakupan/periode tidak lengkap.'};
 if(result.point_only)return {risk:'Review',status:'NO INDICATION — POINT',summary:'Tidak ada indikasi pada titik yang diperiksa. Geometri titik tidak membuktikan seluruh batas kebun bebas indikasi.'};
 return {risk:'Low (spatial)',status:'CLEAN & CLEAR (SPATIAL)',summary:'Tidak ditemukan indikasi pada sumber spasial yang dipilih dengan cakupan dan periode yang dinyatakan lengkap. Ini bukan pernyataan kepatuhan EUDR/legalitas secara keseluruhan; validasi citra, legalitas dan ketertelusuran tetap diperlukan.'};
}
export function sourceLabel(s,point){
 if(!s||s.status==='UNAVAILABLE')return 'Belum tersedia';
 if(s.status==='ERROR')return 'Gagal dianalisis';
 if(s.status==='INCOMPLETE')return 'Cakupan/periode kurang';
 const tail=s.covered?'':' (parsial)';
 if(point)return (s.status==='MATCH'?'Indikasi di titik':'Tidak ada di titik')+tail;
 if(s.area_ha!==null&&s.area_ha!==undefined)return Number(s.area_ha).toFixed(4)+' ha'+(s.point_hits?' + '+s.point_hits+' titik':'')+tail;
 return (s.status==='MATCH'?(s.point_hits?s.point_hits+' titik':'Irisan; ha tidak tersedia'):'Tidak ada indikasi; ha N/A')+tail;
}
