import React,{useSyncExternalStore,useEffect,useRef,useState,useLayoutEffect} from 'react';
import {useLocation,useNavigationType} from 'react-router-dom';
import {NEEDS} from './content.js';
import {LOCALITIES,CITIES} from '../data/places';
import {src as photoSrc,isBroken,markBroken,useBroken} from '../data/photos';
import {useListings} from '../data/listings';
import {FLAGS} from '../data/flags';
export {useListings};
const KEY='kosmix-site',THEME='kosmix-theme';
/* ---------- store: one namespace per concept; no personal details are ever written ---------- */
const D={brief:{city:'',locality:'',team:6,budget:'',type:'',needs:[]},growth:'',saved:[],visit:{space:'',from:'',to:'',part:'',asks:[]}};
const fresh=()=>JSON.parse(JSON.stringify(D));
/* Links and saved data can hold anything. Only values the site knows get through, so a bad link can never break a page. */
/* Until the listings have arrived there is nothing to check a place against, so it is kept as written. */
const same=(a,L)=>typeof a!=='string'?'':!L.length?a.trim().slice(0,80):L.find(x=>x.toLowerCase()===a.trim().toLowerCase())||'';const whole=(x,lo,hi,d)=>{const n=Math.round(+x);return Number.isFinite(n)&&n>=lo?Math.min(n,hi):d};
export const clean=b=>{const locality=same(b.locality,Object.values(LOCALITIES).flat());let city=same(b.city,Object.keys(LOCALITIES));if(locality&&city&&LOCALITIES[city]&&!LOCALITIES[city].includes(locality))return clean({...b,locality:''});if(locality&&!city)city=Object.keys(LOCALITIES).find(c=>LOCALITIES[c].includes(locality));return{...b,city,locality,type:same(b.type,['private-offices','dedicated-desks','managed']),team:whole(b.team,1,300,6),budget:whole(b.budget,1,9999999,''),needs:Array.isArray(b.needs)?NEEDS.map(n=>n.k).filter(k=>b.needs.includes(k)):[]}};
const strs=a=>Array.isArray(a)?a.filter(x=>typeof x==='string'):[];
const read=()=>{try{const s=JSON.parse(localStorage.getItem(KEY));return s?{...fresh(),...s,saved:strs(s.saved),brief:clean({...D.brief,...s.brief}),visit:{...fresh().visit,...s.visit,asks:strs(s.visit?.asks)}}:fresh()}catch{return fresh()}};
let S=read();const subs=new Set();
export const get=()=>S;
export const set=f=>{S={...S,...(typeof f==='function'?f(S):f)};try{localStorage.setItem(KEY,JSON.stringify(S))}catch{}subs.forEach(x=>x())};
export const useStore=()=>useSyncExternalStore(f=>(subs.add(f),()=>subs.delete(f)),get);
addEventListener('storage',e=>{if(e.key===KEY){S=read();subs.forEach(x=>x())}if(e.key===THEME)themed()});
const blank=()=>({name:'',phone:'',note:'',ask:'',email:'',company:'',visitors:'',slots:[],also:[]});export let mem=blank(); // memory only
export const clearMem=()=>{Object.assign(mem,blank())};
/* The theme choice is shared with the rest of the application. The public site starts in daylight. */
const readTheme=()=>{try{return localStorage.getItem(THEME)==='dark'?'dark':'light'}catch{return'light'}};
let theme=readTheme();const themes=new Set();
export const paint=()=>{document.documentElement.dataset.theme=theme};
const themed=()=>{theme=readTheme();paint();themes.forEach(x=>x())};
export const useTheme=()=>{const t=useSyncExternalStore(f=>(themes.add(f),()=>themes.delete(f)),()=>theme);return[t,()=>{theme=t==='dark'?'light':'dark';try{localStorage.setItem(THEME,theme)}catch{}paint();themes.forEach(x=>x())}]};
export const setBrief=p=>{const b={...S.brief,...p};let note='';
  if('city'in p&&p.city!==S.brief.city&&b.locality&&!(p.locality)){const ok=!b.city||LOCALITIES[b.city]?.includes(b.locality);if(!ok){note=`${b.locality} is not in ${b.city}, so locality is now open.`;b.locality=''}}
  if(p.locality&&!('city'in p)){const c=Object.keys(LOCALITIES).find(c=>LOCALITIES[c].includes(p.locality));if(c)b.city=c}
  set({brief:b});if(note)say(note)};
export const toggleNeed=k=>setBrief({needs:S.brief.needs.includes(k)?S.brief.needs.filter(x=>x!==k):[...S.brief.needs,k]});
export const toggleSave=l=>{const on=S.saved.includes(l.id);set({saved:on?S.saved.filter(x=>x!==l.id):[...S.saved,l.id]});say(on?`${l.name}, ${l.locality} removed from your shortlist.`:`${l.name}, ${l.locality} saved to your shortlist.`)};
/* ---------- moving between pages, remembering where the visitor was ---------- */
/* A design may wrap page changes in a transition. moved is false when only the query changes. */
export const trans={run:null};
export const nav={popped:false,navigate:null,depth:0};/* popped: the page on screen was reached with Back or Forward */
const spots=new Map();let here='';
const mark=k=>{const was=spots.get(here);spots.set(here,{y:scrollY,k:k||was?.k})};
export const go=(to,{replace,keep,k}={})=>{if(!replace){mark(k);nav.depth+=1}const moved=to.split('?')[0]!==location.pathname;const run=()=>nav.navigate?.(to,{replace,state:{keep:Boolean(keep||replace)}});trans.run?trans.run(run,moved):run()};
export const back=fb=>nav.depth>0?(nav.depth-=1,history.back()):go(fb,{replace:true,keep:true});
let timer;addEventListener('scroll',()=>{clearTimeout(timer);timer=setTimeout(()=>mark(),200)},{passive:true});
export const useLoc=()=>{const{pathname,search}=useLocation();return{path:pathname.length>1?pathname.replace(/\/$/,''):pathname,q:new URLSearchParams(search),url:pathname+search}};
export const useScrollMemory=ready=>{const location=useLocation(),type=useNavigationType();const done=useRef('');const first=useRef(true);
  nav.popped=type==='POP'&&!first.current;
  useLayoutEffect(()=>{history.scrollRestoration='manual';return()=>{history.scrollRestoration='auto'}},[]);
  useLayoutEffect(()=>{here=location.key;if(!ready||done.current===location.key)return;done.current=location.key;const initial=first.current;first.current=false;
    if(type==='POP'){const p=spots.get(location.key);if(!p)return;const was=document.activeElement;const f=()=>scrollTo({top:p.y,behavior:'instant'});f();requestAnimationFrame(()=>{p.y>0&&f();requestAnimationFrame(()=>{p.y>0&&f();const at=document.activeElement;if(at!==was&&at!==document.body)return;if(p.k)document.querySelector(`[data-k="${p.k}"]`)?.focus({preventScroll:true})})});return}
    if(location.state?.keep)return;
    scrollTo({top:0,behavior:'instant'});if(!initial)requestAnimationFrame(()=>document.getElementById('main')?.focus({preventScroll:true}))},[location.key,ready])};
export const A=({to,k,children,onClick,...r})=>{const kk=k||('l'+to);return<a href={to} data-k={kk} {...r} onClick={e=>{onClick?.(e);if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.shiftKey||e.button)return;e.preventDefault();go(to,{k:kk})}}>{children}</a>};
/* ---------- announcements ---------- */
const ts=new Set();let toast={m:'',n:0};
export const say=m=>{toast={m,n:toast.n+1};ts.forEach(f=>f())};
export const Toast=()=>{const t=useSyncExternalStore(f=>(ts.add(f),()=>ts.delete(f)),()=>toast);const[v,sv]=useState(false);useEffect(()=>{if(!t.n)return;sv(true);const i=setTimeout(()=>sv(false),4200);return()=>clearTimeout(i)},[t]);return<div className="toast" role="status" aria-live="polite" data-show={v}>{t.m}</div>};
/* ---------- data ---------- */
/* Shown wherever listings are needed but not yet here. */
export const Gate=({children,rows=3})=>{const{state,list,retry}=useListings();
  if(state==='loading')return<div className="gate" aria-busy="true"><p role="status">Loading listings…</p>{Array.from({length:rows},(_,i)=><i key={i} className="skel"/>)}</div>;
  if(state==='error')return<div className="gate" role="alert"><p><b>The listings did not load.</b> Your brief and shortlist are safe on this device.</p><button className="btn" onClick={retry} data-t="retry">Try again</button></div>;
  return children(list)};
/* ---------- media ---------- */
export const src=photoSrc;
export const TYPE={'private-offices':'private cabins','dedicated-desks':'dedicated desks','hot-desks':'hot desks','meeting-rooms':'meeting rooms','event-spaces':'event spaces','property':'the property'};
export const alt=(l,p)=>`${l.name}, ${l.locality}: listing photograph filed under ${TYPE[p.type]}`;
export const usable=l=>l?l.photos.filter(p=>!isBroken(p.f)):[];
export const Img=({s,a='',f,w,h,small,eager,onError,...r})=>{const[bad,sb]=useState(false);useEffect(()=>sb(false),[s]);if(!s||bad)return<span className="noimg" role={a?'img':undefined} aria-label={a?`${bad?'This photograph did not load':'No photograph available'}. ${a}`:undefined}><span aria-hidden="true">{bad?'This photograph did not load':'No photograph published'}</span></span>;
  return<img src={s} alt={a} width={w} height={h} loading={eager?'eager':'lazy'} decoding="async" onError={e=>{sb(true);if(f)markBroken(f)}} {...r}/>};
export const Photo=({l,i=0,small,eager})=>{useBroken();const p=usable(l)[i];return<Img f={p?.f} s={p&&src(p.f,small)} a={p?alt(l,p):`${l.name}, ${l.locality}`} w={p?.w} h={p?.h} eager={eager}/>};
/* ---------- dialogs ---------- */
export const Dialog=({open,onClose,label,className='',children})=>{const r=useRef();useEffect(()=>{const d=r.current;if(open&&!d.open){d.showModal()}else if(!open&&d.open)d.close()},[open]);
  return<dialog ref={r} className={className} aria-label={label} onCancel={e=>{e.preventDefault();onClose()}} onClick={e=>{if(e.target===r.current)onClose()}}>{open&&children}</dialog>};
export const Lightbox=({l})=>{useBroken();const{path,q}=useLoc();const ps=usable(l);const n=+q.get('photo')||0,p=ps[n-1];const close=()=>back(path);const mv=d=>go(`${path}?photo=${(n-1+d+ps.length)%ps.length+1}`,{replace:true,keep:true});const from=useRef(null);
  useEffect(()=>{if(!p)return;const f=e=>{if(e.key==='ArrowRight')mv(1);if(e.key==='ArrowLeft')mv(-1)};addEventListener('keydown',f);return()=>removeEventListener('keydown',f)});
  return<Dialog open={FLAGS.photoGallery&&!!p} onClose={close} label={`Photographs of ${l.name}, ${l.locality}`} className="lb">{p&&<><figure onPointerDown={e=>{from.current=e.clientX}} onPointerUp={e=>{const d=from.current===null?0:e.clientX-from.current;from.current=null;if(Math.abs(d)>50)mv(d<0?1:-1)}} style={{touchAction:'pan-y'}}><Img key={p.f} f={p.f} s={src(p.f)} a={alt(l,p)} w={p.w} h={p.h} draggable="false" eager/><figcaption><b>{l.name}, {l.locality}</b><span>Filed under {TYPE[p.type]}{p.also.length?` and ${p.also.map(x=>TYPE[x]).join(', ')}`:''}. {n} of {ps.length}</span></figcaption></figure><div className="lbc"><button onClick={()=>mv(-1)} aria-label="Previous photograph">←</button><button onClick={()=>mv(1)} aria-label="Next photograph">→</button><button onClick={close} data-t="close-photo" autoFocus>Close</button></div></>}</Dialog>};
export const openPhoto=(l,i,k)=>go(`${l.path}?photo=${i+1}`,{keep:true,k});
/* ---------- controls ---------- */
export const CitySelect=({id='city',any='All Delhi NCR',...r})=>{const{brief}=useStore();useListings();return<select id={id} data-t="city" value={brief.city} onChange={e=>setBrief({city:e.target.value})} {...r}><option value="">{any}</option>{[...new Set([...CITIES,brief.city].filter(Boolean))].map(c=><option key={c}>{c}</option>)}</select>};
export const LocalitySelect=({id='locality',any='Any locality',...r})=>{const{brief}=useStore();useListings();const cs=brief.city?[brief.city]:Object.keys(LOCALITIES);return<select id={id} data-t="locality" value={brief.locality} onChange={e=>setBrief({locality:e.target.value})} {...r}><option value="">{any}</option>{cs.map(c=><optgroup key={c} label={c}>{(LOCALITIES[c]||[]).map(x=><option key={x}>{x}</option>)}</optgroup>)}</select>};
export const TypeSelect=({id='type',...r})=>{const{brief}=useStore();return<select id={id} data-t="type" value={brief.type} onChange={e=>setBrief({type:e.target.value})} {...r}><option value="">Any workspace</option><option value="dedicated-desks">Dedicated desks</option><option value="private-offices">Private cabins</option><option value="managed">Managed offices</option></select>};
export const Team=({id='team',max=300})=>{const{brief}=useStore();const[t,st_]=useState(String(brief.team));useEffect(()=>st_(String(brief.team)),[brief.team]);const put=n=>setBrief({team:Math.max(1,Math.min(max,n))});
  return<span className="step"><button type="button" aria-label="One person fewer" onClick={()=>put(brief.team-1)} disabled={brief.team<=1}>−</button><input id={id} data-t="team" inputMode="numeric" value={t} aria-label="Team size" onChange={e=>{const v=e.target.value.replace(/\D/g,'').slice(0,3);st_(v);if(+v>0)put(+v)}} onBlur={()=>st_(String(brief.team))}/><button type="button" aria-label="One person more" onClick={()=>put(brief.team+1)}>+</button></span>};
export const Budget=({id='budget',...r})=>{const{brief}=useStore();return<input id={id} data-t="budget" inputMode="numeric" placeholder="Optional" value={brief.budget?Number(brief.budget).toLocaleString('en-IN'):''} onChange={e=>setBrief({budget:+e.target.value.replace(/\D/g,'').slice(0,7)||''})} {...r}/>};
/* Older links used other names for the same things. They still work. */
const legacy=(q,p)=>{if(q.get('privateOffice')==='true'&&!p.type)p.type='private-offices';const add=[q.get('nearMetro')==='true'&&'metro',q.get('meetingRooms')==='true'&&'meeting'].filter(Boolean);if(add.length)p.needs=[...new Set([...(p.needs||[]),...add])];const t=parseInt(q.get('teamSize'),10);if(t>0&&!p.team)p.team=t};
export const useQueryBrief=()=>{const{brief}=useStore();const{q,path}=useLoc();const first=useRef(true);
  useLayoutEffect(()=>{if(nav.popped)return;/* Back keeps what was chosen since, and the address below catches up */const p={};for(const k of['city','locality','type'])if(q.has(k))p[k]=q.get(k);if(+q.get('team'))p.team=+q.get('team');if(+q.get('budget'))p.budget=+q.get('budget');if(q.has('needs'))p.needs=q.get('needs').split(',').filter(Boolean);legacy(q,p);if('city'in p&&!('locality'in p))p.locality='';if(Object.keys(p).length)set(s=>({brief:clean({...s.brief,...p,locality:p.locality??s.brief.locality})}))},[]);
  useEffect(()=>{if(first.current){first.current=false;if(!nav.popped)return}const n=new URLSearchParams(location.search);for(const k of['privateOffice','nearMetro','meetingRooms','teamSize'])n.delete(k);for(const k of['city','locality','type','team','budget'])brief[k]?n.set(k,brief[k]):n.delete(k);brief.needs.length?n.set('needs',brief.needs.join(',')):n.delete('needs');const to=path+(n.size?'?'+n:'');if(to!==location.pathname+location.search)go(to,{replace:true,keep:true})},[brief])};
export const useMedia=m=>{const[v,s]=useState(()=>matchMedia(m).matches);useEffect(()=>{const q=matchMedia(m),f=()=>s(q.matches);q.addEventListener('change',f);return()=>q.removeEventListener('change',f)},[m]);return v};
export const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
