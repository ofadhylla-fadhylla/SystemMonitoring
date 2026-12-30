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
  const [list,setList]=useState([]),[open,setOpen]=useState(null),[busy,setBusy]=useState(true);
  const [msg,setMsg]=useState(''),[search,setSearch]=useState(''),[url,setURL]=useState('');
  async function refresh(fn){
    setBusy(true);setMsg('');
    try{
      if(fn)await fn();
      const [a,b]=await Promise.all([invitations('list'),invitations('registration')]);
      setList(a);setOpen(b)
    }catch(e){setMsg(e.message)}finally{setBusy(false)}
  }
  useEffect(()=>{setURL('https://smd-elearning-tamu.vercel.app/');refresh()},[]);
  async function copy(){
    try{await navigator.clipboard.writeText(url);setMsg('Tautan tamu tersalin.')}catch{setMsg('Salin tautan di atas secara manual.')}
  }
  const rows=list.filter(p=>[p.nik,p.name,p.job,p.unit].join(' ').toLowerCase().includes(search.toLowerCase()));
  return <section>
    <h2>Akses tamu</h2>
    <p>Bagikan satu tautan untuk semua peserta. Siapa pun yang memiliki tautan dapat mendaftar dengan NIK karyawan (00 untuk plasma), nama, jabatan, dan unit saat pendaftaran terbuka.</p>
    <div className={css.inviteRow}><code>{url}</code><button onClick={copy}>Salin tautan tamu</button></div>
    <div className={css.inviteRow}>
      <b>Pendaftaran tamu {open===null?'':open?'terbuka':'ditutup'}</b>
      <button disabled={busy||open===null} onClick={()=>refresh(()=>invitations('set_registration',{enabled:!open}))}>{open?'Tutup pendaftaran':'Buka pendaftaran'}</button>
    </div>
    <p>Karyawan dapat melanjutkan dengan NIK dan nama yang sama. Peserta plasma mengisi 00 dan memakai tab yang sama sampai selesai. Sesi berlaku hingga tujuh hari. Menutup pendaftaran tidak memutus sesi aktif. Identitas diisi sendiri dan tidak diverifikasi oleh HR.</p>
    {msg&&<p role="status">{msg}</p>}
    <article><h3>Daftar tamu ({rows.length})</h3>
      <input type="search" aria-label="Cari tamu" placeholder="NIK, nama, jabatan, atau unit" value={search} onChange={e=>setSearch(e.target.value)}/>
      <div className={css.scroll}><table><thead><tr><th>NIK karyawan</th><th>Nama</th><th>Jabatan</th><th>Unit</th><th>Terdaftar</th><th>Akses</th></tr></thead>
      <tbody>{rows.map(p=><tr key={p.id}><td>{p.nik||"—"}</td><td>{p.name}</td><td>{p.job||'—'}</td><td>{p.unit}</td><td>{time(p.issued)}</td>
      <td>{p.revoked?'Dicabut':Date.parse(p.expires)<=Date.now()?'Kedaluwarsa':<button disabled={busy} onClick={()=>{if(confirm('Cabut akses '+p.name+'? Nilai tetap tersimpan.'))refresh(()=>invitations('revoke',{id:p.id}))}}>Cabut akses</button>}</td></tr>)}</tbody></table></div>
    </article>
  </section>
}