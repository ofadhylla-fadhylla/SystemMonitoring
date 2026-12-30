'use client';

import {useEffect, useRef, useState} from 'react';
import {supabase} from '../../lib/supabaseClient';
import css from './learning.module.css';

const courses = {hulu:'ISPO Hulu', plasma:'ISPO Plasma', petani:'ISPO untuk Petani Plasma'};
const phases = {pre:'Pre-test',post:'Post-test'};
const fmt = t => t ? new Date(t).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'})+' WIB' : 'Belum diatur';
const local = t => t ? new Date(Date.parse(t)+7*3600000).toISOString().slice(0,16) : '';
const status = (w,now) => w.submitted?'Selesai':!w.enabled?'Terkunci':now<Date.parse(w.opens)?'Belum dibuka':now>=Date.parse(w.closes)?'Ditutup':w.started?'Lanjutkan':'Mulai';
async function api(task,payload={}) {
  const {data,error}=await supabase.rpc('smd_learning_v1',{task,payload});
  if(error)throw Error(error.message);
  return data;
}
export default function Learning(){
  const [data,setData]=useState(null),[view,setView]=useState('home'),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [pages,setPages]=useState([]),[index,setIndex]=useState(0),[course,setCourse]=useState('plasma');
  const [exam,setExam]=useState(null),[report,setReport]=useState([]),[now,setNow]=useState(0);
  const tick=useRef(0),lock=useRef(false);
  async function run(fn){
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');
    try{await fn()}catch(e){setError(e.message||'Koneksi gagal. Silakan coba lagi.')}
    finally{lock.current=false;setBusy(false)}
  }
  async function load(){
    const d=await api('home');
    tick.current=Date.parse(d.now)-performance.now();
    setNow(Date.parse(d.now));setData(d)
  }
  const back=()=>run(async()=>{setView('home');setExam(null);await load()});
  useEffect(()=>{
    run(load);
    const id=setInterval(()=>setNow(tick.current+performance.now()),1000);
    return ()=>clearInterval(id);
  },[]);
  useEffect(()=>{
    if(!exam)return;
    const timer=setInterval(()=>run(async()=>{
      const d=await api('home');
      const w=d.windows.find(x=>x.slug===exam.course&&x.phase===exam.phase);
      if(!w?.enabled||Date.parse(d.now)<Date.parse(w.opens)||Date.parse(d.now)>=Date.parse(w.closes)||w.submitted){
        setExam(null);setView('home');await load()
      }else if(w.closes!==exam.closes)setExam(prev=>({...prev,closes:w.closes}))
    }),15000);
    return ()=>clearInterval(timer);
  },[exam?.course,exam?.phase,exam?.closes]);
  function read(k){run(async()=>{setPages(await api('read',{course:k}));setCourse(k);setIndex(0);setView('read')})}
  function start(k,phase){run(async()=>{const d=await api('start',{course:k,phase});setExam({...d,course:k,phase});setView('test')})}
  function save(j,v){run(async()=>{await api('save',{course:exam.course,phase:exam.phase,idx:j,choice:v});setExam({...exam,answers:{...exam.answers,[j]:v}})})}
  function submit(){if(confirm('Kirim jawaban akhir? Tes hanya dapat dikirim satu kali.'))run(async()=>{
    const score=await api('submit',{course:exam.course,phase:exam.phase});
    setExam(null);setView('home');alert('Nilai Anda '+score+' / 100');await load()
  })}
  function schedule(e,w){
    e.preventDefault();const f=new FormData(e.currentTarget);
    const time=k=>f.get(k)?new Date(f.get(k)+':00+07:00').toISOString():null;
    const opens=time('opens'),closes=time('closes'),enabled=f.has('enabled');
    if(enabled&&(!opens||!closes||opens>=closes))return setError('Waktu tutup harus setelah waktu buka.');
    run(async()=>{await api('schedule',{course:w.slug,phase:w.phase,opens,closes,enabled});await load();alert('Jadwal tersimpan.')})
  }
  const page=pages[index];
  return <div className={css.learn}>
    <header><div><small>SMD 2.0 / SERTIFIKASI</small><h1>E-Learning ISPO</h1></div>
    <nav><button disabled={busy} onClick={back}>{view==='home'?'Perbarui status':'Kembali ke kelas'}</button>
    {data?.admin&&view==='home'&&<><button disabled={busy} onClick={()=>setView('schedule')}>Atur jadwal</button><button disabled={busy} onClick={()=>run(async()=>{setReport(await api('report'));setView('report')})}>Hasil peserta</button></>}</nav></header>
    {error&&<div className={css.err} role="alert">{error}</div>}
    {!data&&!error&&<p>Memuat kelas…</p>}
    {data&&view==='home'&&<>
      <p>Pilih kelas untuk membaca materi atau mengerjakan tes. Waktu server · {fmt(now)}</p>
      <div className={css.cards}>{Object.entries(courses).map(([k,name])=><section key={k}>
      <small>{k==='hulu'?'DRAF RINGKASAN':'MATERI SOSIALISASI'}</small><h2>{name}</h2>
      <button className={css.primary} disabled={busy} onClick={()=>read(k)}>Baca materi</button>
      {Object.entries(phases).map(([phase,label])=>{
        const w=data.windows.find(t=>t.slug===k&&t.phase===phase),state=status(w,now);
        return <article key={phase}><h3>{label} · {w.amount} soal</h3>
        <p>{w.opens&&w.closes?<>{fmt(w.opens)}<br/>sampai {fmt(w.closes)}</>:'Jadwal belum ditetapkan'}</p>
        <button disabled={busy||!['Mulai','Lanjutkan'].includes(state)} onClick={()=>start(k,phase)}>{state}{w.score!=null?' · Nilai '+w.score:''}</button></article>
      })}</section>)}</div>
      <p>Soal dan pilihan jawaban diacak per akun. Jawaban tersimpan di server setiap kali pilihan berhasil direkam. Saat tes ditutup, soal kosong bernilai nol.</p>
    </>}
    {view==='read'&&page&&<section>
      <small>{courses[course]} · {index+1} / {pages.length}</small>
      <h2>{page.lines[0]}</h2>
      <select aria-label="Pilih bagian" value={index} onChange={e=>setIndex(+e.target.value)}>{pages.map((p,i)=><option key={i} value={i}>{i+1}. {p.lines[0]}</option>)}</select>
      {page.lines.slice(1).map((v,i)=><p key={i}>{v}</p>)}
      {!!page.table.length&&<div className={css.scroll}><table><tbody>{page.table.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>}
      <nav><button disabled={!index} onClick={()=>setIndex(index-1)}>Sebelumnya</button>
      <button className={css.primary} disabled={index===pages.length-1} onClick={()=>setIndex(index+1)}>Berikutnya</button></nav>
      <p><a href="https://peraturan.go.id/files/perpres-no-16-tahun-2025.pdf" target="_blank" rel="noreferrer">Perpres 16/2025</a> · <a href="https://peraturan.go.id/files/permentan-no-33-tahun-2025.pdf" target="_blank" rel="noreferrer">Permentan 33/2025</a></p>
    </section>}
    {view==='test'&&exam&&<section><h2>{courses[exam.course]} · {phases[exam.phase]}</h2>
      {now>=Date.parse(exam.closes)?<p>Waktu habis. Kembali ke kelas untuk melihat hasil.</p>:<>
      <div className={css.bar}>{Object.keys(exam.answers).length} / {exam.items.length} tersimpan · Tutup {fmt(exam.closes)} {busy?' · Menyimpan…':''}</div>
      {exam.items.map(({q,opts},i)=><article key={i}><h3>{i+1}. {q}</h3>{opts.map((v,j)=><label key={j}><input disabled={busy} type="radio" name={'q'+i} checked={exam.answers[i]===j} onChange={()=>save(i,j)}/> {v}</label>)}</article>)}
      <button className={css.primary} disabled={busy||Object.keys(exam.answers).length!==exam.items.length} onClick={submit}>Kirim jawaban</button></>}
    </section>}
    {view==='schedule'&&<section><h2>Pengaturan jadwal · WIB</h2>
      <p>Atur setiap tes secara terpisah. Nonaktifkan jadwal untuk mengunci akses segera. Mengubah jadwal tidak menghapus nilai atau membuka percobaan kedua.</p>
      {Object.entries(courses).map(([k,label])=><article key={k}><h3>{label}</h3>
      {data.windows.filter(w=>w.slug===k).sort((a,b)=>b.phase.localeCompare(a.phase)).map(w=><form key={JSON.stringify(w)} onSubmit={e=>schedule(e,w)}>
        <b>{phases[w.phase]}</b><label>Buka<input name="opens" type="datetime-local" defaultValue={local(w.opens)}/></label>
        <label>Tutup<input name="closes" type="datetime-local" defaultValue={local(w.closes)}/></label>
        <label><input name="enabled" type="checkbox" defaultChecked={w.enabled}/> Aktifkan</label>
        <button disabled={busy}>Simpan</button></form>)}</article>)}
    </section>}
    {view==='report'&&<section><h2>Hasil peserta</h2>{!report.length?<p>Belum ada peserta yang memulai tes.</p>:<div className={css.scroll}><table><thead><tr>{['Peserta','Kelas','Tes','Mulai','Selesai','Nilai'].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{report.map((r,i)=><tr key={i}><td>{r.name}<br/>{r.email}</td><td>{courses[r.course]}</td><td>{phases[r.phase]}</td><td>{fmt(r.started)}</td><td>{r.done?fmt(r.done):'Belum selesai'}</td><td>{r.score??'—'}</td></tr>)}</tbody></table></div>}</section>}
  </div>
}
