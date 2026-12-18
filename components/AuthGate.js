'use client';

import { useEffect, useMemo, useState, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {SpatialDraft,createSpatialDraft} from '../lib/spatialDraft';
import Sidebar from './Sidebar';
import NotificationCenter from './NotificationCenter';
import { supabase, getSupabaseConfigError } from '../lib/supabaseClient';
import { canAccessPath, getRoleLabel, getSystemUserByEmail } from '../lib/systemUsers';
import styles from './AuthGate.module.css';

export default function AuthGate({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLogin = pathname === '/login';

  const [draft,setDraft]=useState(createSpatialDraft);
  const owner=useRef(null);
  const currentDraft=useRef(draft);
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(null);
  const [dbProfile, setDbProfile] = useState(null);
  const [roleSource, setRoleSource] = useState('unverified');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let generation = 0;
    const configError = getSupabaseConfigError();

    if (configError || !supabase) {
      setError(configError || 'Supabase belum terkonfigurasi.');
      setLoading(false);
      return;
    }

    function changeOwner(user) {
      const id=user?.id||null;
      if(owner.current===id)return;
      currentDraft.current.dispose();
      currentDraft.current=createSpatialDraft();
      setDraft(currentDraft.current);
      owner.current=id;
    }
    async function hydrate(currentSession) {
      if (!active) return;
      const attempt=++generation;
      changeOwner(currentSession?.user);
      setError('');
      setSession(currentSession || null);
      setDbProfile(null);
      setRoleSource('unverified');

      if (!currentSession?.user) {
        setDbProfile(null);
        setRoleSource('unverified');
        setLoading(false);
        if (!isLogin) router.replace('/login');
        return;
      }

      const fallback = getSystemUserByEmail(currentSession.user.email);
      if (!fallback) {
        await supabase.auth.signOut();
        setSession(null);
        setLoading(false);
        if (!isLogin) router.replace('/login?unauthorized=1');
        return;
      }

      const email=String(currentSession.user.email||'').toLowerCase();
      const roleResult=await supabase.from('app_user_roles').select('display_name,role,active').eq('email',email).maybeSingle();
      if (!active || attempt!==generation) return;

      if (!roleResult.error) {
        if (!roleResult.data?.active) {
          await supabase.auth.signOut();
          setSession(null);
          setDbProfile(null);
          setLoading(false);
          if (!isLogin) router.replace('/login?unauthorized=1');
          return;
        }
        setDbProfile(roleResult.data);
        setRoleSource('database');
      } else {
        setDbProfile(null);
        setRoleSource('unverified');
        setError('Hak akses tidak dapat diverifikasi. Muat ulang halaman untuk mencoba kembali.');
        setLoading(false);
        return;
      }

      setLoading(false);
      if (isLogin) router.replace('/');
    }

    const start=()=>supabase.auth.getSession().then(({data,error})=>{if(!active)return;if(error)throw error;return hydrate(data.session);}).catch(()=>{if(active){setError('Sesi tidak dapat diverifikasi. Muat ulang halaman.');setLoading(false);}});
    start();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      changeOwner(nextSession?.user);
      setLoading(true);
      // Defer database requests outside Supabase's auth callback.
      setTimeout(()=>{if(active)hydrate(nextSession).catch(()=>{if(active){setError('Hak akses tidak dapat diverifikasi. Muat ulang halaman.');setLoading(false);}});},0);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [isLogin, router]);

  const currentUser = useMemo(() => {
    const fallback=getSystemUserByEmail(session?.user?.email);
    if(!fallback)return null;
    if(roleSource!=='database'||!dbProfile?.active||!dbProfile.role)return null;
    return {...fallback,name:dbProfile.display_name||fallback.name,role:dbProfile.role};
  }, [session,dbProfile,roleSource]);

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    router.replace('/login');
  }

  if (isLogin) return children;

  if (loading) {
    return (
      <div className={styles.centerScreen}>
        <div className={styles.loadingCard}>
          <div className={styles.logo}>SMD</div>
          <strong>System Monitoring Dashboard</strong>
          <span>Memeriksa sesi login…</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.centerScreen}>
        <div className={styles.errorCard}>
          <h2>Login belum dapat digunakan</h2>
          <p>{error}</p><button className={styles.signOutButton} type="button" onClick={()=>window.location.reload()}>Muat ulang</button>
        </div>
      </div>
    );
  }

  if (!session?.user || !currentUser) return null;

  const initials = currentUser.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase())
    .join('');
  const roleLabel = getRoleLabel(currentUser.role);
  const allowedPath = canAccessPath(currentUser.role, pathname);

  return (
    <div className="app-shell">
      <Sidebar currentUser={currentUser} />
      <main className="main-content">
        <header className="topbar">
          <div>
            <div className="eyebrow">SUSTAINABILITY & COMPLIANCE</div>
            <strong>System Monitoring</strong>
          </div>
          <div className={styles.accountArea}>
            <NotificationCenter role={currentUser.role}/>
            {currentUser.role==='admin' ? (
              <button type="button" className={styles.signOutButton} onClick={()=>router.push('/access-control')}>
                User Access
              </button>
            ) : null}
            <div className={styles.accountCopy}>
              <strong>{currentUser.name}</strong>
              <span>{roleLabel}</span>
            </div>
            <div className={styles.userChip}>{initials || 'SM'}</div>
            <button type="button" className={styles.signOutButton} onClick={signOut}>
              Sign out
            </button>
          </div>
        </header>
        {allowedPath ? <SpatialDraft.Provider value={draft}>{children}</SpatialDraft.Provider> : (
          <div className="page-wrap">
            <div className="panel" style={{maxWidth:720,margin:'40px auto',textAlign:'center',padding:32}}>
              <div className="eyebrow">ACCESS CONTROL</div>
              <h1 style={{margin:'8px 0'}}>Access restricted</h1>
              <p style={{color:'#718179'}}>Role <strong>{roleLabel}</strong> does not have access to this module.</p>
              <button className="primary-btn" onClick={()=>router.replace('/')}>Back to Dashboard</button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
