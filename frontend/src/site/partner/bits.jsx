/* Small pieces every partner page uses. */
import React,{useEffect,useRef,useState} from 'react';import {A} from '../shared/core.jsx';import {STATUS} from './options.js';import {resized} from '../data/photos';
export const nf=n=>Number(n||0).toLocaleString('en-IN');
export const dt=(d,y)=>new Date(d.length>10?d:d+'T12:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',...(y?{year:'numeric'}:{})});
export const plural=(n,w,many=w+'s')=>`${nf(n)} ${n===1?w:many}`;
/* Runs an API call and keeps the last answer on screen while the next one loads. */
export const useLoad=(f,deps)=>{const[x,sx]=useState({s:'loading'});const run=useRef(0);const again=()=>{const n=++run.current;sx(o=>({...o,s:o.d?'again':'loading',e:null}));return f().then(d=>{if(n===run.current)sx({s:'ready',d})},e=>{if(n===run.current)sx(o=>({...o,s:'error',e}))})};useEffect(()=>{again();return()=>{run.current++}},deps);return{...x,again,put:d=>sx({s:'ready',d})}};
export const Wait=({x,children,rows=3})=>x.d?children(x.d):x.s==='error'?<div className="gate" role="alert"><p><b>{x.e.status===404?'That listing is not here.':'This did not load.'}</b> {x.e.message}</p><div className="row"><button className="btn" onClick={x.again}>Try again</button><A to="/partner/listings" className="lnk">All listings</A></div></div>:<div className="gate" aria-busy="true"><p role="status">Loading…</p>{Array.from({length:rows},(_,i)=><i key={i} className="skel"/>)}</div>;
/* A photograph held by the image service. A broken one says so instead of showing an empty frame. */
export const Shot=({p,alt='',...r})=>{const[bad,sb]=useState('');if(!p)return<span className="none">No photograph yet</span>;if(bad===p.url)return<span className="none">This photograph did not load</span>;return<img src={resized(p.url,640)} alt={alt} width={p.width} height={p.height} decoding="async" onError={()=>sb(p.url)} {...r}/>};
/* A doorway with two leaves. o is how far it stands open: 0 closed, 1 wide open. */
export const Doorway=({o=0,cls='',children})=><span className={'dw '+cls} style={{'--o':o}}><span className="dw-v">{children}</span><i/><i/></span>;
export const State=({s,off})=><span className="stt" data-s={s}><i aria-hidden="true"/>{STATUS[s]?.t}{s==='APPROVED'&&off?', marked unavailable':''}</span>;
export const leadPhoto=l=>l.heroPhotos[0]||Object.values(l.offerings).flatMap(o=>o.photos||[])[0];
export const openness=l=>l.status==='APPROVED'&&l.availabilityStatus==='unavailable'?.5:STATUS[l.status].o;
/* Today and earlier days as the partner's own calendar has them, not as UTC does. */
const local=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export const today=()=>local(new Date());export const daysBack=n=>{const d=new Date();d.setDate(d.getDate()-n);return local(d)};
export const startsAt=l=>{const a=Object.values(l.offerings).filter(o=>o.enabled&&+o.startingPrice).map(o=>+o.startingPrice);return a.length?`From ₹${nf(Math.min(...a))}`:'On enquiry'};
/* A button that asks once more before it does something with consequences. */
export const Sure=({children,ask,yes,no='Keep it',on,cls='lnk',...r})=>{const[a,sa]=useState(false);const b=useRef();useEffect(()=>{if(a)b.current?.focus()},[a]);return a?<span className="sure" role="group" aria-label={ask}><span>{ask}</span><button type="button" className="btn" ref={b} onClick={()=>{sa(false);on()}} {...r}>{yes}</button><button type="button" className="lnk" onClick={()=>sa(false)}>{no}</button></span>:<button type="button" className={cls} onClick={()=>sa(true)} {...r} data-t={r['data-t']&&r['data-t']+'-ask'}>{children}</button>};
export const was=x=>x.trend==='neutral'?'Same as the period before':`${x.trend==='up'?'Up':'Down'} ${x.previous?Math.abs(Math.round(x.change))+'%':'from none'}${x.previous?`, from ${nf(x.previous)}`:''}`;
