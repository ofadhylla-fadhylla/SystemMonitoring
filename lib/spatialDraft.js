'use client';
import {createContext,useContext,useSyncExternalStore,useCallback,useState} from 'react';

// The authenticated shell owns the draft, even while it rechecks access.
// No coordinates, report data or images are written to browser storage.
export const SpatialDraft=createContext(null);
export function createSpatialDraft(){
 const values=new Map(),listeners=new Set();
 let active=true;
 return {
  subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
  get:key=>values.get(key),
  has:key=>values.has(key),
  active:()=>active,
  dispose(){active=false;values.clear();listeners.clear()},
  update(key,next,initial){
   if(!active)return;
   const prev=values.has(key)?values.get(key):initial;
   const value=typeof next==='function'?next(prev):next;
   if(Object.is(value,prev))return;
   values.set(key,value);
   listeners.forEach(fn=>fn());
  }
 };
}
export function useSpatialField(key,initial){
 const store=useContext(SpatialDraft);
 const [fallback]=useState(initial);
 const read=()=>store.has(key)?store.get(key):fallback;
 const value=useSyncExternalStore(store.subscribe,read,()=>fallback);
 const set=useCallback(next=>store.update(key,next,fallback),[store,key,fallback]);
 return [value,set];
}
