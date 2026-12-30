'use client';
import {usePathname} from 'next/navigation';
import AuthGate from './AuthGate';
import RiskWeightsBootstrap from './RiskWeightsBootstrap';
import dynamic from 'next/dynamic';
const GuestPage=dynamic(()=>import('../app/e-learning/GuestEntry'));

export default function SmdShell({children}){
  const pathname=usePathname();
  if(pathname==='/e-learning/guest')return <GuestPage/>;
  return <AuthGate><RiskWeightsBootstrap>{children}</RiskWeightsBootstrap></AuthGate>;
}
