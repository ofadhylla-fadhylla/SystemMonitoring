'use client';

import { useEffect, useMemo, useState } from 'react';
import { supabase, getSupabaseConfigError } from '../../lib/supabaseClient';
import { SYSTEM_USERS } from '../../lib/systemUsers';
import styles from './page.module.css';

export default function LoginPage() {
  const [selectedUsername, setSelectedUsername] = useState(SYSTEM_USERS[0].username);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const selectedUser = useMemo(
    () => SYSTEM_USERS.find((user) => user.username === selectedUsername) || SYSTEM_USERS[0],
    [selectedUsername]
  );

  useEffect(() => {
    // Read query string only in the browser. This avoids Next.js production
    // prerender errors caused by useSearchParams without a Suspense boundary.
    const params = new URLSearchParams(window.location.search);
    if (params.get('unauthorized') === '1') {
      setError('Akun tersebut tidak terdaftar sebagai pengguna System Monitoring.');
    }
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    const configError = getSupabaseConfigError();
    if (configError || !supabase) {
      setError(configError || 'Supabase belum terkonfigurasi.');
      return;
    }

    setBusy(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({email:selectedUser.email,password});
      if(signInError){
        const invalid=signInError.code==='invalid_credentials'||signInError.code==='email_not_confirmed';
        setError(invalid?'Kredensial tidak valid atau akun belum terkonfirmasi.':signInError.status===429?'Terlalu banyak percobaan. Coba kembali sesuai petunjuk layanan.':'Layanan autentikasi belum dapat memproses login. Coba muat ulang atau hubungi administrator.');
        return;
      }
      window.location.href='/';
    } catch {
      setError('Koneksi autentikasi gagal. Periksa koneksi dan coba kembali.');
    } finally {setBusy(false);}
  }

  return (
    <div className={styles.screen}>
      <section className={styles.brandPanel}>
        <div className={styles.brandTop}>
          <div className={styles.logo}>SM</div>
          <div>
            <div className={styles.brandName}>SYSTEM</div>
            <div className={styles.brandSub}>MONITORING</div>
          </div>
        </div>

        <div className={styles.heroCopy}>
          <span>SUSTAINABILITY &amp; COMPLIANCE</span>
          <h1>Monitoring workspace untuk Sustainability.</h1>
          <p>Dashboard, company profile, monitoring, certification, grievance, supplier risk dan knowledge center dalam satu sistem.</p>
        </div>

        <div className={styles.securityNote}>Private access · Supabase Authentication</div>
      </section>

      <section className={styles.formPanel}>
        <form className={styles.card} onSubmit={handleSubmit}>
          <div className={styles.cardHead}>
            <span>SYSTEM ACCESS</span>
            <h2>Login</h2>
            <p>Pilih nama pengguna lalu masukkan password masing-masing.</p>
          </div>

          <label className={styles.field}>
            <span>User</span>
            <select value={selectedUsername} onChange={(e) => setSelectedUsername(e.target.value)}>
              {SYSTEM_USERS.map((user) => (
                <option key={user.username} value={user.username}>
                  {user.name}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.field}>
            <span>Password</span>
            <div className={styles.passwordWrap}>
              <input
                required
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password"
              />
              <button type="button" onClick={() => setShowPassword((value) => !value)}>
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </label>

          <div className={styles.selectedAccount}>
            Login sebagai <strong>{selectedUser.name}</strong>
          </div>

          {error ? <div className={styles.error}>{error}</div> : null}

          <button className={styles.submit} type="submit" disabled={busy}>
            {busy ? 'Signing in…' : 'Login to System Monitoring'}
          </button>

          <a href="/e-learning/guest" style={{display:'block',textAlign:'center',border:'1px solid #22735c',borderRadius:12,padding:12,color:'#155542',background:'white',fontWeight:700}}>Masuk sebagai Tamu E-Learning</a>
          <p className={styles.help}>Akses tamu hanya untuk materi dan tes dengan kode undangan.</p>
        </form>
      </section>
    </div>
  );
}
