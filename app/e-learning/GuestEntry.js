'use client';
import {useEffect,useRef,useState} from 'react';
import {supabase} from '../../lib/supabaseClient';
import Learning from './Learning';
import css from './learning.module.css';

const storageKey='smd.learning.invite';
export default function GuestPage(){
  const [key,setKey]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(true);
  const pending=useRef(false);
  function exit(message=''){
    try{sessionStorage.removeItem(storageKey)}catch{}
    setKey('');setError(message)
  }
  useEffect(()=>{
    let live=true;
    async function resume(){
      try{
        const passcode=sessionStorage.getItem(storageKey);
        if(!passcode)return;
        const {data,error}=await supabase.rpc('smd_guest_learning',{passcode,task:'home',payload:{}});
        if(!live)return;
        if(error||!data?.guest_name){
          if(error?.message.includes('Kode tidak valid'))exit('Sesi sebelumnya berakhir. Silakan daftar kembali.');
          else setError('Sesi belum bisa dimuat. Muat ulang halaman untuk mencoba lagi.');
        }else setKey(passcode)
      }catch{if(live)setError('Sesi tidak dapat dimuat. Pastikan penyimpanan browser aktif.')}
      finally{if(live)setBusy(false)}
    }
    resume();return ()=>{live=false}
  },[]);
  async function enter(e){
    e.preventDefault();
    if(pending.current)return;
    const fields=new FormData(e.currentTarget);
    const input=Object.fromEntries([...fields].map(([k,v])=>[k,v.trim()]));
    if(Object.values(input).some(v=>!v))return setError('Lengkapi nama, jabatan, dan unit.');
    pending.current=true;setBusy(true);setError('');
    try{
      sessionStorage.setItem('smd.storage.check','1');sessionStorage.removeItem('smd.storage.check');
      const {data,error}=await supabase.rpc('smd_guest_join',input);
      if(error||!data){
        setError(error?.code==='P0001'?error.message:'Pendaftaran belum berhasil. Periksa koneksi dan coba kembali.');
        return
      }
      sessionStorage.setItem(storageKey,data);setKey(data)
    }catch{setError('Periksa koneksi dan izinkan penyimpanan browser, lalu coba kembali.')}
    finally{pending.current=false;setBusy(false)}
  }
  if(key)return <Learning guestCode={key} onExit={exit}/>;
  return <main className={css.learn}><section className={css.guest}>
    <small>AKSES TAMU</small><h1>E-Learning</h1>
    <p>Isi identitas untuk membaca materi dan mengikuti tes. Admin pelatihan dapat melihat identitas dan hasil tes Anda.</p>
    <form onSubmit={enter}>
      <label>Nama lengkap<input autoComplete="name" name="full_name" required placeholder="Nama peserta" maxLength={90}/></label>
      <label>Jabatan<input autoComplete="organization-title" name="position_name" required placeholder="Contoh: Asisten Plasma" maxLength={80}/></label>
      <label>Unit<input autoComplete="organization" name="unit_name_input" required placeholder="Nama unit, PT, atau koperasi" maxLength={80}/></label>
      {error&&<p role="alert">{error}</p>}
      <button className={css.primary} disabled={busy}>{busy?'Memproses…':'Masuk E-Learning'}</button>
    </form>
    <p>Gunakan tab yang sama untuk pre-test dan post-test. Menutup tab atau keluar akan mengakhiri akses ke sesi ini.</p>
  </section></main>
}