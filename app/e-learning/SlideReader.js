'use client';

import {useEffect,useRef,useState} from 'react';
import {supabase} from '../../lib/supabaseClient';
import css from './learning.module.css';

export default function SlideReader({course,name,pages,guestCode}){
  const [index,setIndex]=useState(0);
  const [full,setFull]=useState(false);
  const [text,setText]=useState(false);
  const [zoom,setZoom]=useState(false);
  const [image,setImage]=useState(null);
  const [retry,setRetry]=useState(0);
  const shell=useRef(null),touch=useRef(null),cache=useRef(new Map());
  const current=pages[index],total=pages.length,original=course!=='hulu';
  const src=image?.index===index?image.src:undefined;
  const move=n=>{setZoom(false);setIndex(Math.max(0,Math.min(total-1,n)))};
  useEffect(()=>{
    if(!original||text)return;
    let alive=true;
    function load(n){
      const c=cache.current;
      if(!c.has(n)){
        const request=Promise.resolve(guestCode?supabase.rpc('smd_guest_learning',{passcode:guestCode,task:'slide',payload:{course,idx:n}}):supabase.rpc('smd_slide_v1',{course_id:course,slide_index:n}))
        .then(({data,error})=>{if(error||!data)throw Error();return 'data:image/webp;base64,'+data})
        .catch(()=>{c.delete(n);return null});
        c.set(n,request);
      }
      return c.get(n);
    }
    load(index).then(url=>{
      if(!alive)return;
      setImage({index,src:url});
      if(url&&index+1<total)load(index+1);
    });
    return ()=>{alive=false};
  },[course,index,original,text,retry,total,guestCode]);
  useEffect(()=>{
    function keyboard(e){
      if(e.altKey||e.ctrlKey||e.metaKey)return;
      if(e.key==='Escape'){setFull(false);return}
      if(['SELECT','INPUT','TEXTAREA'].includes(e.target.tagName))return;
      if(e.key==='ArrowRight'||e.key==='PageDown'){e.preventDefault();move(index+1)}
      if(e.key==='ArrowLeft'||e.key==='PageUp'){e.preventDefault();move(index-1)}
    }
    function screen(){setFull(document.fullscreenElement===shell.current)}
    document.addEventListener('keydown',keyboard);
    document.addEventListener('fullscreenchange',screen);
    return ()=>{document.removeEventListener('keydown',keyboard);document.removeEventListener('fullscreenchange',screen)};
  },[index,total]);
  useEffect(()=>{
    if(!full)return;
    const prior=document.body.style.overflow;
    document.body.style.overflow='hidden';
    return ()=>{document.body.style.overflow=prior};
  },[full]);
  async function toggle(){
    if(full){
      if(document.fullscreenElement===shell.current)await document.exitFullscreen();
      setFull(false);
    }else{
      setFull(true);
      try{await shell.current.requestFullscreen?.()}catch{/* use fixed viewport */}
    }
  }
  if(!current)return <p>Materi belum tersedia.</p>;
  const [title,...lines]=current.lines;
  return <div ref={shell} className={css.reader+' '+(full?css.expanded:'')}>
    <div className={css.toolbar}>
      <b>{name}</b>
      <select aria-label="Pilih slide" value={index} onChange={e=>{move(+e.target.value);e.target.blur()}}>
        {pages.map((p,i)=><option key={i} value={i}>{i+1}. {p.lines[0]}</option>)}
      </select>
      {original&&<button onClick={()=>{setText(!text);setZoom(false)}}>{text?'Lihat slide':'Baca teks'}</button>}
      <button onClick={toggle}>{full?'Keluar layar penuh':'Layar penuh'}</button>
    </div>
    <div key={index+'-'+text} className={css.stage+' '+(zoom?css.zoom:'')}
      onTouchStart={e=>{touch.current=e.touches.length===1?e.touches[0]:null}}
      onTouchEnd={e=>{
        if(zoom||!touch.current||e.changedTouches.length!==1)return;
        const dx=e.changedTouches[0].clientX-touch.current.clientX;
        const dy=e.changedTouches[0].clientY-touch.current.clientY;
        if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*2)move(index+(dx<0?1:-1));
        touch.current=null;
      }}>
      {original&&!text?src?<img src={src} alt={title} onClick={()=>setZoom(!zoom)} onError={()=>{cache.current.delete(index);setImage({index,src:null})}}/>:
        src===null?<div className={css.notice}>Slide belum bisa dimuat. <button onClick={()=>{setImage(null);setRetry(n=>n+1)}}>Coba lagi</button> <button onClick={()=>setText(true)}>Baca teks</button></div>:
        <div className={css.notice} role="status">Memuat slide…</div>:
        <div className={text?css.transcript:css.hulu}>
          <small>{original?name:'ISPO HULU · DRAF RINGKASAN'}</small>
          <h2>{title}</h2>
          {lines.map((v,i)=><p key={i}>{v}</p>)}
          {!!current.table.length&&<div className={css.scroll}><table><tbody>{current.table.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div>}
        </div>}
    </div>
    <progress max={total} value={index+1} aria-label="Progres slide"/>
    <div className={css.controls}>
      <button disabled={!index} onClick={()=>move(index-1)}>Sebelumnya</button>
      <b aria-live="polite">{index+1} / {total}</b>
      {original&&!text&&src&&<button onClick={()=>setZoom(!zoom)}>{zoom?'Sesuaikan':'Perbesar'}</button>}
      <button className={css.primary} disabled={index===total-1} onClick={()=>move(index+1)}>Berikutnya</button>
    </div>
  </div>
}
