'use client';
import {useEffect,useRef,useState} from 'react';
import {supabase} from '../../lib/supabaseClient';
import Learning from './Learning';
import css from './learning.module.css';

const storageKey='smd.learning.invite';
export default function GuestPage(){
  const [key,setKey]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(true);
  const [nik,setNik]=useState(''),[register,setRegister]=useState(false);
  const plasma=nik.trim()==='00';
  const details=plasma||register;
  const pending=useRef(false);
  function exit(message=''){
    try{sessionStorage.removeItem(storageKey)}catch{}
    setKey('');setNik('');setRegister(false);setError(message)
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
          if(error?.message.includes('Kode tidak valid'))exit('Sesi sebelumnya berakhir. Silakan masuk kembali.');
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
    if(Object.values(input).some(v=>!v))return setError('Lengkapi semua kolom.');
    if(plasma)delete input.work_id;
    else input.registering=register;
    pending.current=true;setBusy(true);setError('');
    try{
      sessionStorage.setItem('smd.storage.check','1');sessionStorage.removeItem('smd.storage.check');
      const {data,error}=await supabase.rpc(plasma?'smd_guest_join':'smd_employee_learning_entry',input);
      if(error||!data){
        setError(error?.code==='P0001'?error.message:error?'Belum berhasil masuk. Periksa koneksi dan coba kembali.':'Periksa NIK dan nama lengkap sesuai pendaftaran. Jika baru pertama kali, pilih Daftar pertama kali. Setelah 5 kali salah nama, tunggu 15 menit atau hubungi admin.');
        return
      }
      sessionStorage.setItem(storageKey,data);setKey(data)
    }catch{setError('Periksa koneksi dan izinkan penyimpanan browser, lalu coba kembali.')}
    finally{pending.current=false;setBusy(false)}
  }
  if(key)return <Learning guestCode={key} onExit={exit}/>;
  return <main className={css.learn}><section className={css.guest}>
    <small>AKSES TAMU</small><h1>E-Learning</h1>
    <p>Sudah pernah mendaftar dengan NIK? Masukkan NIK dan nama lengkap untuk melanjutkan tes.</p>
    <form onSubmit={enter}>
      <label>NIK Karyawan (Nomor Induk Kerja)<input name="work_id" value={nik} onChange={e=>{setNik(e.target.value);setError('')}} required maxLength={40} placeholder="NIK karyawan atau 00" autoComplete="off" aria-describedby="petunjuk"/></label>
      <p id="petunjuk" style={{marginTop:4,color:'#136047'}}><strong>Jika peserta plasma, cukup isi 00 pada kolom NIK.</strong></p>
      <label>Nama lengkap<input autoComplete="name" name="full_name" required placeholder="Nama lengkap sesuai pendaftaran" maxLength={90}/></label>
      {details&&<>
      <label>Jabatan<input autoComplete="organization-title" name="position_name" required placeholder={plasma?'Contoh: Petani Plasma':'Contoh: Asisten Kebun'} maxLength={80}/></label>
      <label>Unit<input autoComplete="organization" name="unit_name_input" required placeholder="Nama unit, PT, atau koperasi" maxLength={80}/></label>
      </>}
      {plasma&&<p>Setiap peserta plasma mendapat sesi sendiri. Gunakan tab ini sampai kedua tes selesai. Jika Anda menutup tab lalu mendaftar lagi, sesi baru akan dibuat.</p>}
      {error&&<p role="alert">{error}</p>}
      <button className={css.primary} disabled={busy}>{busy?'Memproses…':!plasma&&register?'Daftar dan masuk':'Masuk E-Learning'}</button>
      {!plasma&&<button style={{marginTop:10}} type="button" disabled={busy} onClick={()=>{setRegister(!register);setError('')}}>{register?'Sudah terdaftar? Masuk kembali':'Daftar pertama kali'}</button>}
    </form>
    <p>Admin pelatihan dapat melihat identitas dan nilai Anda. Jangan bagikan NIK Anda kepada orang lain.</p>
  </section></main>
}