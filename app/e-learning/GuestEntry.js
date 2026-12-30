'use client';
import {useEffect,useState} from 'react';
import {supabase} from '../../lib/supabaseClient';
import Learning from './Learning';
import css from './learning.module.css';

export default function GuestPage(){
  const [key,setKey]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  function exit(message=''){
    sessionStorage.removeItem('smd.learning.invite');setKey('');setError(message)
  }
  async function enter(passcode){
    setBusy(true);setError('');
    try{
      const {data,error}=await supabase.rpc('smd_guest_learning',{passcode,task:'home',payload:{}});
      if(error||!data?.guest_name)return exit('Kode tidak berlaku. Periksa kode atau hubungi admin pelatihan.');
      sessionStorage.setItem('smd.learning.invite',passcode);setKey(passcode)
    }catch{setError('Koneksi gagal. Coba lagi.')}finally{setBusy(false)}
  }
  useEffect(()=>{const code=sessionStorage.getItem('smd.learning.invite');if(code)enter(code)},[]);
  if(key)return <Learning guestCode={key} onExit={exit}/>;
  return <main className={css.learn}><section className={css.guest}>
    <small>AKSES TAMU</small><h1>E-Learning</h1>
    <p>Gunakan kode pribadi dari admin pelatihan untuk membuka materi dan tes tanpa akun SMD.</p>
    <form onSubmit={e=>{e.preventDefault();enter(new FormData(e.currentTarget).get('code').trim())}}>
      <label>Kode undangan<input autoComplete="off" name="code" required placeholder="Tempel kode dari admin" maxLength={64}/></label>
      <button className={css.primary} disabled={busy}>{busy?'Memeriksa…':'Masuk sebagai tamu'}</button>
    </form>
    {error&&<p role="alert">{error}</p>}
    <p>Gunakan kode yang sama untuk melanjutkan tes. Pilih Keluar setelah selesai jika memakai perangkat bersama.</p>
  </section></main>
}