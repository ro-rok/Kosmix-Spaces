/* Shared layer: photograph choices, page facts and headless hooks. Every layout belongs to the design. */
import React,{useState,useEffect,useRef} from 'react';
import {A,useLoc,useStore,setBrief,set,toggleNeed,toggleSave,Img,src,usable,Dialog,useTheme} from './core.jsx';import {nav} from './core.jsx';
import {search,widen,offer,fit,has} from './logic.js';
import {LOCALITIES,NEEDS,CONTACT,FEES} from './content.js';
import {CITIES} from '../data/places';
import {PICS,keyForCode,srcSet,useBroken} from '../data/photos';
import {FLAGS} from '../data/flags';
export {PICS,CITIES};
/* ---------- photographs ---------- */
export const shots=l=>usable(l).filter(p=>PICS[p.f]);
export const altR=(l,f)=>`${PICS[f].cap}. ${l.name}, ${l.locality}`;
export const WARN={render:'Supplied by the partner. It may be a design visual, so ask for a current photograph.',party:'Balloons were up on the day of the photograph.',wrapped:'Taken while furniture was still being unwrapped.'};
export const warn=f=>WARN[PICS[f]?.flag];
/* The design chose particular photographs for particular places. Each is used while a listing still publishes it;
   otherwise another listed photograph of the same subject stands in, and if there is none, nothing is shown. */
export const pick=(list,code,kinds=[])=>{const key=keyForCode(code);const own=key&&list.find(l=>usable(l).some(p=>p.f===key));if(own)return{l:own,f:key};
  for(const kind of kinds){for(const l of list){const p=shots(l).find(p=>PICS[p.f].kind===kind&&PICS[p.f].flag!=='people');if(p)return{l,f:p.f}}}
  const l=list.find(l=>shots(l).length);return l?{l,f:leadOf(l)}:{l:undefined,f:undefined}};
/* big: also offer larger copies, for photographs that fill the screen */
export const Pic=({l,f,small,eager,alt,big,sizes,...r})=>{const p=l?.photos.find(x=>x.f===f);if(big&&f){r.srcSet=srcSet(f);if(r.srcSet)r.sizes=sizes||'100vw'}return<Img f={f} s={f&&src(f,small)} a={alt??(l&&PICS[f]?altR(l,f):PICS[f]?.cap||'')} w={p?.w} h={p?.h} eager={eager} {...r}/>};
export const leadOf=l=>{const s=shots(l);return(s.find(p=>PICS[p.f].lead)||s.find(p=>['cabin','desks','lounge','reception'].includes(PICS[p.f].kind)&&!PICS[p.f].flag)||s[0])?.f};
/* Best picture for a listing given the workspace type being looked at */
export const picFor=(l,type)=>{const k={'meeting-rooms':['meeting'],'private-offices':['cabin','desks'],'dedicated-desks':['desks'],'managed':['desks','cabin'],'event-spaces':['event'],'hot-desks':['desks']}[type];return k&&shots(l).find(p=>k.includes(PICS[p.f].kind))?.f||leadOf(l)};
/* One entry per photograph, however many pages of the site it appears on. */
export const rooms=list=>{const seen=new Set();return list.flatMap(l=>shots(l).filter(p=>!seen.has(p.f)&&seen.add(p.f)).map((p,i)=>({l,f:p.f,w:p.w,h:p.h,i:usable(l).indexOf(p),type:p.type,...PICS[p.f]})))};
export const KINDS=[['desks','Desks'],['cabin','Cabins'],['meeting','Meeting rooms'],['lounge','Lounges'],['cafe','Cafés'],['reception','Receptions'],['event','Events'],['terrace','Terraces'],['detail','Details'],['property','The property']];
/* ---------- places ---------- */
export const slug=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const hr=m=>m===0||m===1440?'midnight':`${(m/60|0)%12||12}${m%60?':'+String(m%60).padStart(2,'0'):''} ${m<720?'am':'pm'}`;export const clock=hr;
export const inWords=n=>['No','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen','Twenty'][n]??String(n);
export const joinList=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' and '+a[a.length-1];
export const cityList=()=>joinList(CITIES);
export const cityOf=(list,c)=>{const ls=list.filter(l=>l.city===c);const by={};ls.forEach(l=>(by[l.locality]??=[]).push(l));return{c,ls,by:Object.entries(by).sort((a,b)=>b[1].length-a[1].length),metro:ls.filter(l=>l.metro).length,none:(LOCALITIES[c]||[]).filter(x=>!by[x])}};
/* Width over height of a photograph, from the listing record. */
export const ar=(l,f)=>{const p=l?.photos.find(p=>p.f===f);return p?.w?p.w/p.h:1.5};
/* Opening hours in a sentence; a 24-hour office is named rather than shown as "midnight". Only recorded hours are counted. */
export const hoursText=x=>{const all=x.ls.filter(l=>l.open===0&&l.close===1440),r=x.ls.filter(l=>!all.includes(l)&&l.open<1440&&l.close>0);const a=all.map(l=>`${l.name} is listed as open ${l.hours}. `).join('');return r.length?`${a}${all.length?'The others':'They'} open from ${hr(Math.min(...r.map(l=>l.open)))}, and the latest closes at ${hr(Math.max(...r.map(l=>l.close)))}.`:a.trim()};
export const n_=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
export const mapUrl=(loc,c)=>`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${loc}, ${c}, India`)}`;
export const MapLink=({l,loc,city,children='Open the neighbourhood in Google Maps',...r})=><a href={mapUrl(loc||l.locality,city||l.city)} target="_blank" rel="noreferrer noopener" {...r}>{children}<span className="vh"> (new tab)</span></a>;
/* ---------- workspace categories ---------- */
export const WORK=[
{k:'private-offices',s:'private-offices',t:'Private offices',d:'A lockable room for your team inside a building that somebody else runs.',good:'Teams that take calls all day, or handle work that should not be overheard.',ask:'How many people does this exact room seat comfortably?'},
{k:'managed',s:'managed-offices',t:'Managed offices',d:'An office set up for one company and looked after by the operator.',good:'Larger teams, and teams that want their own front door.',ask:'Who pays for the fit-out, and what is the lock-in period?'},
{k:'dedicated-desks',s:'dedicated-desks',t:'Dedicated desks',d:'The same desks every morning, inside a shared floor.',good:'Small teams that want neighbours and a fixed seat.',ask:'Who sits beside us, and where do we take private calls?'},
{k:'meeting-rooms',s:'meeting-rooms',t:'Meeting rooms',d:'Rooms for interviews, reviews and the conversation that needs a door.',good:'Teams who host clients, and teams whose own office is full.',ask:'How are rooms booked, and what do they cost for our team?'},
{k:'hot-desks',s:'hot-desks',t:'Hot desks',d:'A seat on the shared floor, without a fixed place.',good:'People who are in the office some days and not others.',ask:'Which days are busy, and is a seat guaranteed?'},
{k:'event-spaces',s:'event-spaces',t:'Event spaces',d:'Larger rooms and shared halls for a gathering.',good:'Town halls, launches and training days.',ask:'What is included on the day, and until what hour?'}];
export const workList=(list,k)=>k==='managed'?list.filter(l=>l.managed):list.filter(l=>offer(l,k));
export const workFacts=(list,k)=>{const ls=workList(list,k),o=ls.map(l=>offer(l,k)).filter(o=>o?.max);const f={};ls.forEach(l=>offer(l,k)?.features.forEach(x=>f[x]=(f[x]||0)+1));return{ls,range:o.length?`${Math.min(...o.map(x=>x.min))} to ${Math.max(...o.map(x=>x.max))} people, across all listings`:'Capacity is not published',priced:ls.filter(l=>offer(l,k)?.start).length,features:Object.entries(f).sort((a,b)=>b[1]-a[1]),cities:[...new Set(ls.map(l=>l.city))]}};
/* ---------- amenities ---------- */
export const AMEN=[['Every day',['Wi-Fi','Tea and coffee','Pantry','Cafeteria','Housekeeping','Cleaning']],['Meeting and calling',['Conference room','Phone booth','Printer and scanner','Mail handling']],['The building',['Reception','On-site staff','Lift','Parking','Power backup','Air conditioning','Security','CCTV','Lockers']],['Light and air',['Natural light','Terrace','Outdoor seating','Lounge']]];
export const amenN=(list,a)=>list.filter(l=>l.amenities.includes(a));
/* ---------- about and teams ---------- */
export const ABOUT=[['Who runs it',`${CONTACT.person} leads a small team based in Delhi. When you write, you are writing to them.`],['What we do','We keep a public list of workspaces in Delhi, Gurugram and Noida. We help you narrow it, arrange the visit and settle the terms.'],['What we do not do','We do not own these offices, and nothing here reserves a desk. The agreement is between you and the workspace.'],['How we are paid',FEES]];
/* Operators listed at more than one address, read from the records. */
export const teamsCopy=list=>{const by={};list.forEach(l=>(by[l.name]??=[]).push(l));const many=Object.entries(by).filter(([,ls])=>ls.length>1).sort((a,b)=>b[1].length-a[1].length).slice(0,2);
  return[['One team, one room','Start with the number of people who need to sit together, not the headcount on paper.'],['Room to grow','A listed range shows what a building offers. It does not promise that a larger room will be free when you need it, so ask now.'],['More than one city',`${many.length?many.map(([n,ls])=>`${n} appears at ${ls.length} addresses here`).join(' and ')+'. ':''}If you need a second location, one operator may make the paperwork simpler. Ask us to check.`]]};
/* ---------- hooks ---------- */
let last={so:'',q:''};
export const useResults=(opts={})=>{const s=useStore(),b=s.brief;const{q:query}=useLoc();const[so,ss]=useState(nav.popped&&last.so||{budget_low:'fit',most_enquired:'fit',best_match:'fit',recommended:'fit'}[query.get('sort')]||query.get('sort')||opts.sort||'fit');const[q,sq]=useState(nav.popped?last.q:query.get('query')||query.get('q')||'');useEffect(()=>{if(!nav.popped&&query.get('query'))sq(query.get('query'))},[query.get('query')]);last={so,q};/* sort and name search come back with Back */return{s,b,so,ss,q,sq,run:list=>({r:search(list,b,{q,sort:so}),w:widen(list,b,q)})}};
export const useFinder=(list,n=5)=>{const s=useStore(),b=s.brief;const g=+s.growth||0;const r=search(list,b,{soft:true}).map(l=>({l,f:fit(l,b.team,b.type),met:b.needs.filter(k=>has(l,k)),miss:b.needs.filter(k=>!has(l,k)),grow:g>b.team?fit(l,g,b.type):null}));return{s,b,r:r.slice(0,n),all:r,g}};
export const Growth=({id='growth',...r})=>{const s=useStore();return<input id={id} data-t="growth" inputMode="numeric" placeholder="Optional" value={s.growth||''} onChange={e=>set({growth:+e.target.value.replace(/\D/g,'').slice(0,3)||''})} {...r}/>};
export const Needs=({cls='chk',only})=>{const{brief}=useStore();return NEEDS.filter(n=>!only||only.includes(n.k)).map(n=><label key={n.k} className={cls}><input type="checkbox" data-t={'need-'+n.k} checked={brief.needs.includes(n.k)} onChange={()=>toggleNeed(n.k)}/><span>{n.label}</span></label>)};
export const Save=({l,cls='save',on='Saved',off='Save',children})=>{const y=useStore().saved.includes(l.id);if(!FLAGS.shortlist)return null;return<button className={cls} aria-pressed={y} data-t="save" data-id={l.id} onClick={()=>toggleSave(l)}>{children}<span className="sv">{y?on:off}</span><span className="vh"> {l.name}, {l.locality}</span></button>};
/* Ten coming days as one-tap choices beside the normal date fields. These are the visitor's preferences, not free slots. */
export const Days=({x,l,n=10})=>{const d=[];const t=new Date();t.setHours(12);for(let i=1;d.length<n;i++){const y=new Date(t);y.setDate(t.getDate()+i);if(l&&!l.weekend&&(y.getDay()===0||y.getDay()===6))continue;d.push(y)}return<div className="days" role="group" aria-label="Quick choice for the first day">{d.map(y=>{const iso=new Date(y-y.getTimezoneOffset()*6e4).toISOString().slice(0,10);return<button type="button" key={iso} aria-pressed={x.v.from===iso} onClick={()=>x.up({from:iso,...(x.v.to&&x.v.to<iso?{to:''}:{})})}><small>{y.toLocaleDateString('en-IN',{weekday:'short'})}</small><b>{y.getDate()}</b><small>{y.toLocaleDateString('en-IN',{month:'short'})}</small></button>})}</div>};
export const Empty=({R,w,t='No listing matches all of that.'})=><div className="empty" data-t="empty"><h2>{t}</h2><p>Your shortlist is unchanged. Try one of these:</p><div className="row">{R.q&&<button className="btn" onClick={()=>R.sq('')}>Clear the name search</button>}{w.map(x=><button key={x.t} className="btn" data-t="widen" onClick={()=>setBrief(x.p)}>{x.t} ({x.n})</button>)}<A to="/request" className="btn ghost" k="ereq">Ask the team instead</A></div></div>;
/* ---------- moving parts ---------- */
export const useSeen=(o={rootMargin:'0px 0px -12% 0px'})=>{const r=useRef();useEffect(()=>{const e=r.current;if(!e)return;if(matchMedia('(prefers-reduced-motion: reduce)').matches){e.dataset.seen=1;return}const i=new IntersectionObserver(([x])=>{if(x.isIntersecting){e.dataset.seen=1;i.disconnect()}},o);i.observe(e);return()=>i.disconnect()},[]);return r};
/* ---------- navigation and shell ---------- */
export const NAV2=[['/explore','All spaces'],['/locations','Locations'],['/workspaces','Kinds of workspace'],['/gallery','Rooms'],FLAGS.meetingRooms&&['/meeting-rooms','Meeting rooms'],['/teams','Teams and companies'],FLAGS.finder&&['/find','Find your door'],FLAGS.shortlist&&['/shortlist','Shortlist'],['/request','Enquire']].filter(Boolean);
export const NAV3=[['/how-it-works','How it works'],['/amenities','Amenities'],['/trust','Trust and safety'],['/about','About'],['/faq','Questions'],['/blog','Journal'],['/partners','For partners'],['/contact','Contact'],['/partner/login','Partner login'],['/privacy','Privacy'],['/terms','Terms']];
export const useMenu=()=>{const{path}=useLoc();const[o,so]=useState(false);useEffect(()=>so(false),[path]);return[o,()=>so(true),()=>so(false)]};
export {Dialog};
