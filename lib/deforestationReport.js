import {SOURCES,outcome,sourceLabel} from './plotScreening.js';

const fmt=n=>n!==null&&n!==undefined&&Number.isFinite(Number(n))?Number(n).toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:4}):'-';
const safe=v=>String(v??'').replace(/[–—]/g,'-').replace(/×/g,'x').replace(/↑/g,'N').replace(/[^\x20-\x7E\u00C0-\u00FF]/g,'');
const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'');
const annualKeys=['gfw','jrc','jrc_degradation','sbtn'];
const src=(r,k)=>r.sources?.find(s=>s.key===k);
const risk=r=>outcome(r).risk;
const groupKey=(p,site)=>p.unit?.trim()||site||'Seluruh area kajian';
const areaOf=rows=>rows.reduce((a,{result})=>a+(result.point_only?0:Number(result.area_ha)||0),0);
const labelRisk=r=>({'High':'Indikasi / High','Review':'Review','Incomplete':'Data belum lengkap','Low (spatial)':'Low (spasial)'})[risk(r)]||risk(r);
export function reportGroups(plots,results,site){
 const by=new Map(results.map(r=>[r.id,r.result])),groups=new Map();
 for(const plot of plots){
  const result=by.get(plot.id);if(!result)continue;
  const name=groupKey(plot,site);
  if(!groups.has(name))groups.set(name,{name,rows:[]});
  groups.get(name).rows.push({plot,result});
 }
 return [...groups.values()];
}
export async function createDeforestationReport(doc,options){
 const {plots,results,companyName,siteName,end,pairs=[],before,after,beforeDate,afterDate,evidenceRef,makeMapImage,onProgress=()=>{}}=options;
 const company=companyName||'GeoWatch - System Monitoring';
 const groups=reportGroups(plots,results,siteName),all=groups.flatMap(g=>g.rows);
 const high=all.filter(({result})=>risk(result)==='High'),highPoly=high.filter(({result})=>!result.point_only);
 let y=18,figure=0,tables=0;
 const ink=[26,35,32],green=[19,60,48],muted=[90,100,95];
 function page(){doc.addPage();y=18}
 function ensure(h){if(y+h>277)page()}
 function text(str,opts={}){
  const {size=10.5,bold=false,color=ink,x=18,width=174,align='left',gap=2}=opts;
  doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(...color);
  const lines=doc.splitTextToSize(safe(str),width),lh=size*.43+0.6;
  for(const line of lines){ensure(lh);doc.text(line,align==='center'?x+width/2:x,y,{align});y+=lh}
  y+=gap;
 }
 function heading(t){ensure(16);y+=3;text(t,{size:12,bold:true,color:green,gap:3})}
 function grid(headers,widths,rows,{font=8.5,caption}={}){
  const x0=18;
  const row=(cells,header=false,total=false)=>{
   doc.setFont('helvetica',header||total?'bold':'normal');doc.setFontSize(font);
   const lines=cells.map((v,i)=>doc.splitTextToSize(safe(v),widths[i]-3));
   const lh=font*.42+0.7,h=Math.max(1,...lines.map(l=>l.length))*lh+3;
   if(y+h>277){page();if(!header)row(headers,true)}
   let x=x0;
   for(let i=0;i<cells.length;i++){
    doc.setDrawColor(120,130,126);doc.setLineWidth(.12);
    if(header||total){doc.setFillColor(header?227:239,header?234:242,header?231:240);doc.rect(x,y,widths[i],h,'FD')}
    else doc.rect(x,y,widths[i],h);
    doc.setTextColor(...ink);doc.setFont('helvetica',header||total?'bold':'normal');doc.setFontSize(font);
    doc.text(lines[i],x+1.5,y+3.4);x+=widths[i];
   }
   y+=h;
  };
  ensure(20);
  if(caption)text('Tabel '+(++tables)+'. '+caption,{size:9,color:muted,gap:1});
  row(headers,true);
  rows.forEach((values,i)=>row(values,false,['Jumlah','Total'].includes(values[0])));
  y+=4;
 }
 function pairMaps(pair){
  ensure(244);const panelW=57,imgW=108,blockH=108,gap=5;
  for(const [scene,label] of [[pair.before,'Sebelum'],[pair.after,'Sesudah']]){
   const start=y,x=18,side=x+imgW+gap;
   doc.addImage(scene.url,'JPEG',x,start,imgW,blockH);
   doc.setDrawColor(171,181,174);doc.setLineWidth(.2);doc.rect(x,start,imgW,blockH);doc.rect(side,start,panelW,blockH);
   const panelText=(s,yy,size=8,bold=false,c=ink)=>{
    doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(...c);
    const lines=doc.splitTextToSize(safe(s),panelW-6);doc.text(lines,side+3,yy);
    return yy+lines.length*(size*.42+.5);
   };
   let a=panelText(label.toUpperCase()+' | '+scene.date,start+6,9.5,true,green)+1;
   a=panelText(pair.name.slice(0,50),a,9,true)+2;
   a=panelText('Legenda',a,8,true)+1;
   const legend=[['#38edff','Batas / titik plot fokus'],...(pair.context?[['#f2f2f2','Batas blok sekitar']]:[]),...SOURCES.filter(([k])=>pair.overlayKeys?.includes(k)).map(([,label,color])=>[color,label]),...(pair.marked?[['#ffca39','Titik contoh indikasi']]:[])];
   for(const [color,label] of legend){doc.setFillColor(color);doc.setDrawColor(140);doc.rect(side+3,a-2.7,3,2.5,'FD');doc.setFontSize(7.3);doc.setFont('helvetica','normal');doc.setTextColor(...ink);const lines=doc.splitTextToSize(safe(label),panelW-11);doc.text(lines,side+8,a);a+=lines.length*3.2+1}
   a+=2;
   a=panelText('Cakupan 2 x 2 km; 10 m',a,7.5)+1;
   a=panelText('SCL kurang jelas: '+scene.uncertain.toFixed(1)+'%',a,7.5)+1;
   panelText('Sentinel-2 L2A | '+scene.id,start+blockH-13,6.8);
   y=start+blockH+5;
   text('Gambar '+(++figure)+'. '+label+' - '+scene.date+' | '+pair.name,{size:9,color:muted,align:'center',gap:2});
  }
  text('Lokasi fokus '+Number(pair.latitude).toFixed(5)+', '+Number(pair.longitude).toFixed(5)+' (WGS84). '+(pair.clipped?'Sebagian batas plot berada di luar citra. ':'')+(pair.context?'Irisan indikasi ditampilkan sama pada kedua tanggal untuk membantu perbandingan; tidak menunjukkan tahun kejadian.':'Citra lama menampilkan batas dan lokasi fokus; ambil ulang untuk memperoleh overlay indikasi terbaru.'),{size:8.2,color:muted,gap:3});
 }
 const title=high.length?'LAPORAN ANALISIS INDIKASI DEFORESTASI':'LAPORAN PENILAIAN RISIKO SPASIAL';
 const cover=()=>{
  text(title,{size:15,bold:true,align:'center',gap:1,color:green});
  text(company.toUpperCase(),{size:14,bold:true,align:'center',gap:1});
  if(siteName)text(siteName,{size:10,align:'center',gap:1});
  text('Periode 1 Januari 2021 - '+end,{size:10,align:'center',gap:1});
  text('Departemen System Monitoring & Certification',{size:10,bold:true,align:'center',gap:4,color:green});
 };
 cover();
 heading('Ringkasan hasil');
 text(all.length+' plot diperiksa. '+high.length+' plot menunjukkan indikasi kehilangan/degradasi tutupan. '+all.filter(x=>risk(x.result)==='Incomplete').length+' plot memiliki data belum lengkap sebagai status utama.');
 text('Citra pembanding tersedia untuk '+pairs.length+' lokasi fokus. Citra hanya mencakup cuplikan area terpilih. Luas indikasi per sumber dihitung terpisah karena area dapat beririsan.');
 grid(['Unit kebun','Plot','Indikasi','Luas blok indikasi (ha)'],[70,22,26,56],groups.map(g=>[g.name,g.rows.length,g.rows.filter(x=>risk(x.result)==='High').length,fmt(areaOf(g.rows.filter(x=>risk(x.result)==='High')))]).concat([['Jumlah',all.length,high.length,fmt(areaOf(highPoly))]]),{caption:'Rekapitulasi indikasi per unit'});
 text('Luas blok indikasi adalah penjumlahan luas poligon plot berisiko, bukan luas deforestasi dan belum merupakan keputusan eksklusi. Poligon yang saling bertumpang tindih dapat menyebabkan hitung ganda. Titik tidak dimasukkan dalam total luas poligon.',{size:9,color:muted});
 let n=0;
 for(const group of groups){
  page();heading((++n)+'. Analisis '+group.name);
  const byId=new Set(group.rows.map(x=>x.plot.id));
  const gp=pairs.filter(p=>byId.has(p.id));
  if(gp.length){
   for(let i=0;i<gp.length;i++){
    if(i)page();
    pairMaps(gp[i]);
    onProgress('Menyusun peta '+group.name+' ('+(i+1)+'/'+gp.length+')');await new Promise(r=>setTimeout(r,0));
   }
   page();
  }else{
   const first=group.rows.find(x=>risk(x.result)==='High')||group.rows[0];
   if(first&&makeMapImage){doc.addImage(makeMapImage(first.plot,first.result),'JPEG',18,y,174,87);y+=92;text('Gambar '+(++figure)+'. Peta skematik '+first.plot.name+' (bukan citra satelit).',{size:9,color:muted,align:'center'});}
   text('Citra sebelum/sesudah belum tersedia untuk unit ini. Verifikasi visual masih diperlukan.',{color:muted});
  }
  heading('Hasil analisis dan rekomendasi');
  const positives=group.rows.filter(x=>risk(x.result)==='High');
  const incomplete=group.rows.filter(x=>x.result.raster_error||SOURCES.some(([k])=>!src(x.result,k)?.covered));
  text('Unit '+group.name+' terdiri dari '+group.rows.length+' plot dalam kajian. '+(positives.length?'Teridentifikasi '+positives.length+' plot dengan indikasi spasial, yaitu '+positives.slice(0,12).map(x=>x.plot.name).join(', ')+(positives.length>12?' dan '+(positives.length-12)+' plot lainnya':'')+'.':'Tidak ada indikasi kehilangan/degradasi yang terdeteksi pada sumber yang berhasil dibaca.'));
  for(const key of annualKeys){
   const found=group.rows.filter(x=>src(x.result,key)?.status==='MATCH');
   if(!found.length)continue;
   const numeric=found.filter(x=>!x.result.point_only&&src(x.result,key).area_ha!=null&&Number.isFinite(Number(src(x.result,key).area_ha)));
   const sum=numeric.reduce((a,x)=>a+Number(src(x.result,key).area_ha),0);
   text(SOURCES.find(x=>x[0]===key)[1]+' menunjukkan indikasi pada '+found.length+' plot'+(numeric.length?', dengan jumlah luas indikasi yang tersedia sekitar '+fmt(sum)+' ha':'')+'. '+(found.some(x=>!src(x.result,key).covered)?'Sebagian hasil masih parsial. ':'')+'Luas adalah penjumlahan per plot; plot bertumpang tindih dapat dihitung ganda. Perlu pemeriksaan riwayat tutupan dan tanaman.',{size:10});
  }
  if(incomplete.length)text(incomplete.length+' plot memiliki satu atau lebih sumber dengan cakupan atau periode yang belum lengkap. Kondisi ini tidak dapat disimpulkan bebas indikasi.');
  if(positives.length){
   text('Sebagai tindakan kehati-hatian, direkomendasikan menahan persetujuan pasokan dari '+positives.length+' plot berindikasi sampai verifikasi selesai. Luas poligon blok yang direkomendasikan untuk ditinjau '+fmt(areaOf(positives))+' ha. Eksklusi aktual memerlukan keputusan pengelola.');
   grid(['No.','Blok / Afdeling','Luas (ha)','Tahun tanam','Indikasi sumber'],[13,49,29,33,50],positives.map(({plot,result},i)=>[i+1,[plot.name,plot.afdeling].filter(Boolean).join(' / '),fmt(result.area_ha)+(result.point_only?' (deklarasi)':''),plot.tt||'Belum tersedia',annualKeys.filter(k=>src(result,k)?.status==='MATCH').map(k=>({gfw:'Hansen',jrc:'JRC def.',jrc_degradation:'JRC deg.',sbtn:'SBTN x Hansen'})[k]).join(', ')]).concat([['Total',positives.length+' plot',fmt(areaOf(positives)),'-','Luas poligon']]),{caption:'Daftar blok untuk verifikasi dan rekomendasi mitigasi'});
  }
  onProgress('Menyusun analisis '+group.name);await new Promise(r=>setTimeout(r,0));
 }
 heading((n+1)+'. Rekapitulasi hasil dan mitigasi');
 text('Risiko awal aspek spasial '+(high.length?'tinggi pada '+high.length+' plot yang memiliki indikasi.':'memerlukan penilaian berdasarkan kelengkapan sumber dan hasil irisannya.'));
 text(high.length?'Rekomendasi tindak lanjut: verifikasi citra historis, tahun tanam, riwayat replanting dan legalitas. Jika deforestasi dikonfirmasi, keluarkan blok terkait dari pasokan TBS, perbarui peta pasokan serta kendalikan dokumen panen dan penerimaan TBS PKS.':'Pertahankan pemantauan berkala dan lengkapi bukti citra, legalitas, serta ketertelusuran sebelum menetapkan keputusan.');
 text('Laporan ini merupakan screening spasial. Hasil positif memerlukan validasi. Data belum tersedia tidak dianggap 0 ha. Tidak ada keputusan pengeluaran blok otomatis.');
 page();heading('Lampiran A. Rekapitulasi seluruh plot');
 text('Luas per plot dihitung geodesik untuk poligon atau menggunakan luas deklarasi untuk titik. TT dan unit berasal dari atribut input atau isian pengguna.',{size:9});
 grid(['Unit','Blok','Luas (ha)','TT','Risiko'],[39,42,28,28,37],all.map(({plot,result})=>[groupKey(plot,siteName),plot.name,fmt(result.area_ha)+(result.point_only?' (deklarasi)':''),plot.tt||'-',labelRisk(result)]),{caption:'Hasil screening seluruh plot'});
 page();heading('Lampiran B. Rincian overlay per sumber');
 for(const group of groups){
  heading(group.name);
  for(let i=0;i<SOURCES.length;i+=4){
   const chunk=SOURCES.slice(i,i+4);
   grid(['Blok',...chunk.map(([,label])=>label)],[34,35,35,35,35],group.rows.map(({plot,result})=>[plot.name,...chunk.map(([k])=>sourceLabel(src(result,k),result.point_only))]),{font:8,caption:'Matriks overlay'});
   await new Promise(r=>setTimeout(r,0));
  }
 }
 if(before&&after&&validDate(beforeDate)&&validDate(afterDate)&&beforeDate<afterDate&&evidenceRef?.trim()){
  page();heading('Lampiran C. Peta pembanding yang diunggah');
  for(const [img,label,date] of [[before,'Sebelum',beforeDate],[after,'Sesudah',afterDate]]){
   const h=Math.min(105,174*img.height/img.width),w=h*img.width/img.height;
   ensure(h+15);text(label+' | '+date,{bold:true});doc.addImage(img.url,'JPEG',18,y,w,h);y+=h+4;
  }text('Referensi pengguna: '+evidenceRef);
 }else if(before||after){text('Lampiran manual belum lengkap atau tanggal/referensi tidak valid.',{color:muted});}
 page();heading('Metode, cakupan dan referensi');
 text('Overlay WGS84 PostGIS menggunakan master internal serta raster publik Hansen/JRC/SBTN. Luas raster adalah estimasi luas sel utuh berdasarkan pusat piksel. Data antar sumber tidak dijumlahkan. BRWA dan KHG/FEG merupakan konteks spasial; indikasi gambut bukan peta fisik tanah gambut. WDPA tidak diperiksa.');
 text('Perbandingan Sentinel-2 menggunakan citra RGB L2A Collection 1 serta SCL. Kedua tanggal memakai grid dan skala yang sama. Awan, bayangan, musim, replanting dan perbedaan sensor harus dinilai. Tidak ada klasifikasi deforestasi otomatis dari dua foto.');
 if(pairs.length)text('Contains modified Copernicus Sentinel data (2020, '+[...new Set(pairs.map(p=>p.after.date.slice(0,4)))].join(', ')+'). Element 84 Earth Search.');
 const refs=[...new Set(all.flatMap(({result})=>(result.sources||[]).filter(s=>s.source).map(s=>[SOURCES.find(x=>x[0]===s.key)?.[1]||s.key,s.source,s.from,s.to,s.source_id].filter(Boolean).join(' | '))))];
 for(const r of refs)text(r,{size:8.5,color:muted});
 text('SBTN: Mazur et al. 2025, CC BY-SA 4.0. https://creativecommons.org/licenses/by-sa/4.0/',{size:8.5,color:muted});
 onProgress('Menyiapkan unduhan PDF');
 for(let i=1;i<=doc.getNumberOfPages();i++){
  doc.setPage(i);doc.setDrawColor(206,215,209);doc.line(18,283,192,283);doc.setFontSize(8);doc.setFont('helvetica','normal');doc.setTextColor(...muted);
  doc.text(safe(company).slice(0,65)+' | '+i+' / '+doc.getNumberOfPages(),192,289,{align:'right'});
 }
 return doc;
}
