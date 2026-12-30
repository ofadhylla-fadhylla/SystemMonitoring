'use client';
import {useEffect,useState} from 'react';
import {supabase} from '../../lib/supabaseClient';
import css from './learning.module.css';

export async function invitations(action_name,params={}){
  const {data,error}=await supabase.rpc('smd_invite_admin',{action_name,params});
  if(error)throw Error(error.message);
  return data;
}

const time=v=>new Date(v).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB';
export default function Guests(){
  const [list,setList]=useState([]),[fresh,setFresh]=useState([]),[busy,setBusy]=useState(false);
  const [msg,setMsg]=useState(''),[search,setSearch]=useState('');
  const [url,setURL]=useState('');
  async function run(fn){
    setBusy(true);setMsg('');
    try{await fn();setList(await invitations('list'))}
    catch(e){setMsg(e.message)}finally{setBusy(false)}
  }
  useEffect(()=>{setURL(location.origin+'/e-learning/guest');run(async()=>{})},[]);
  function create(e){
    e.preventDefault();
    const form=e.currentTarget,f=new FormData(form);
    const people=f.get('people').split(/\r?\n/).filter(x=>x.trim()).map(x=>{
      const [name,unit]=x.split(/[;\t]/).map(t=>t.trim());return {name,unit:unit||f.get('unit').trim()}
    });
    if(!people.length||people.length>250||people.some(p=>!p.name||!p.unit||p.name.length>90||p.unit.length>80))return setMsg('Isi 1–250 nama beserta unit. Maksimal 90 karakter untuk nama dan 80 untuk unit.');
    if(fresh.length&&!confirm('Pastikan kode sebelumnya sudah diunduh. Buat daftar baru?'))return;
    const expires=new Date(f.get('expires')+':00+07:00').toISOString();
    run(async()=>{setFresh(await invitations('issue',{people,expires}));form.reset()})
  }
  function download(){
    const rows=[['Peserta','Unit','Berlaku sampai','Kode','Alamat'],...fresh.map(p=>[p.name,p.unit,time(p.expires),p.code,url])];
    const csv=rows.map(row=>row.map(v=>'"'+v.replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(';')).join('\r\n');
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));
    a.download='Undangan-E-Learning.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
  }
  async function copy(v){
    try{await navigator.clipboard.writeText(v);setMsg('Tersalin.')}catch{setMsg('Salin secara manual dari daftar.')}
  }
  return <section>
    <h2>Akses tamu</h2>
    <p>Tamu hanya dapat membaca materi dan mengikuti tes sesuai jadwal. Setiap kode mewakili satu peserta. Bagikan kode secara pribadi.</p>
    <div className={css.inviteRow}><code>{url}</code><button onClick={()=>copy(url)}>Salin alamat tamu</button></div>
    <form onSubmit={create} className={css.inviteForm}>
      <label>Unit atau koperasi<input name="unit" placeholder="Contoh: Kebun A" maxLength={80}/></label>
      <label>Berlaku sampai (WIB, maksimal 365 hari)<input type="datetime-local" name="expires" required/></label>
      <label>Nama peserta, satu per baris. Untuk beberapa unit, tempel dua kolom Excel atau tulis Nama;Unit<textarea name="people" rows={4} required placeholder={'Budi;Kebun A\nSari;Kebun B'}/></label>
      <button className={css.primary} disabled={busy}>Buat kode tamu</button>
    </form>
    {msg&&<p role="status">{msg}</p>}
    {fresh.length>0&&<article><h3>{fresh.length} kode baru</h3>
      <p>Kode hanya tampil saat ini. Unduh sebelum meninggalkan halaman. Simpan CSV khusus untuk admin.</p>
      <button onClick={download}>Unduh CSV</button>
      {fresh.map(p=><div key={p.code} className={css.inviteRow}><b>{p.name} · {p.unit}</b><code>{p.code}</code><button onClick={()=>copy('E-Learning untuk '+p.name+' ('+p.unit+')\n'+url+'\nKode pribadi: '+p.code+'\nBerlaku sampai '+time(p.expires))}>Salin undangan</button></div>)}
    </article>}
    <article><h3>Daftar akses</h3><input type="search" aria-label="Cari tamu" placeholder="Nama atau unit" value={search} onChange={e=>setSearch(e.target.value)}/>
    {list.filter(p=>(p.name+' '+p.unit).toLowerCase().includes(search.toLowerCase())).map(p=><div key={p.id} className={css.inviteRow}>
      <b>{p.name} · {p.unit}</b><span>{time(p.expires)}</span>
      {p.revoked?'Dicabut':Date.parse(p.expires)<=Date.now()?'Kedaluwarsa':<button disabled={busy} onClick={()=>{if(confirm('Cabut akses '+p.name+'? Nilai tetap tersimpan.'))run(async()=>{await invitations('revoke',{id:p.id});setFresh(rows=>rows.filter(row=>row.name!==p.name||row.unit!==p.unit))})}}>Cabut akses</button>}
    </div>)}</article>
  </section>
}