/* Round 3 shared layer: the guided finder, the richer brief it produces, and facts used to adapt each property page.
   Behaviour only. Every layout belongs to its concept. Nothing here sends anything. */
import React,{useState,useEffect,useRef} from 'react';
import {useStore,set,get,setBrief,Team,Budget,usable} from './core.jsx';
import {search,offer,mainOffer,span,fit,has,typeName,place,inr,today} from './logic.js';
import {NEEDS} from './content.js';
import {CITIES,PICS,shots,leadOf} from './r2.jsx';
/* ---------- answers the original brief had no place for ---------- */
export const MOVE=[['now','As soon as possible'],['month','Within a month'],['quarter','In one to three months'],['later','More than three months away'],['open','Not decided yet']];
export const MEET=[['rare','Hardly ever'],['weekly','A few times a week'],['daily','Every day'],['clients','We host clients']];
export const PART=[['','Any time of day'],['Morning','Morning'],['Afternoon','Afternoon'],['Early evening','Early evening']];
const P0={move:'',meet:'',day:'',part:''};
export const usePlan=()=>{const s=useStore();const p={...P0,...s.plan};return[p,x=>{const n={...P0,...get().plan,...x};set({plan:n});if('meet'in x){const on=x.meet&&x.meet!=='rare',b=get().brief;const h=b.needs.includes('meeting');if(on&&!h)setBrief({needs:[...b.needs,'meeting']});if(!on&&h)setBrief({needs:b.needs.filter(k=>k!=='meeting')})}}]};
const lab=(L,k)=>L.find(x=>x[0]===k)?.[1];
const nice=d=>new Date(d+'T00:00').toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long'});
export const planLines=(p,l)=>[p.move&&`Move in: ${lab(MOVE,p.move).toLowerCase()}`,p.meet&&`Meetings: ${lab(MEET,p.meet).toLowerCase()}`,!l&&p.day&&`Could visit: from ${nice(p.day)}${p.part?`, ${p.part.toLowerCase()}`:''}`].filter(Boolean);
/* ---------- the guided finder ---------- */
export const Choice=({name,opts,value,on,cls='ch',any})=><div className={cls+'s'} role="group" aria-label={name}>{opts.map(([k,t,d])=><button type="button" key={k} className={cls} aria-pressed={value===k} data-v={k} onClick={()=>on(value===k&&any!==undefined?any:k)}><span>{t}</span>{d&&<small>{d}</small>}</button>)}</div>;
export const STEPS=[
{k:'city',q:'Where should people arrive?',s:'City',h:'You can narrow it to a neighbourhood later.'},
{k:'team',q:'How many of you need to sit together?',s:'Team',h:'Count the people in the room, not the headcount on paper.'},
{k:'type',q:'What sort of room do you need?',s:'Workspace',h:'If you are unsure, leave it open and compare.'},
{k:'meet',q:'How often do you need a meeting room?',s:'Meetings',h:'We use this to look for offices that list one.'},
{k:'budget',q:'Is there a budget per seat?',s:'Budget',h:'It goes into your message. It never hides an office, because listed prices are not comparable.'},
{k:'move',q:'When would you like to move in?',s:'Move in',h:'Listings do not publish dates, so this becomes a question for the workspace.'},
{k:'visit',q:'When could you come and look?',s:'Visit',h:'A preference only. Nothing is booked.'}];
export const useGuide=list=>{const s=useStore(),b=s.brief;const[p,up]=usePlan();const i=Math.min(s.gstep||0,STEPS.length);const go=n=>set({gstep:Math.max(0,Math.min(STEPS.length,n))});
 const val=k=>({city:s.gcity?b.city||'Anywhere in Delhi NCR':b.city,team:`${b.team} ${b.team===1?'person':'people'}`,type:b.type?cap(typeName(b.type)):s.gtype?'Open to suggestions':'',meet:lab(MEET,p.meet),budget:b.budget?`About ${inr(b.budget)}`:s.gbudget?'To discuss':'',move:lab(MOVE,p.move),visit:p.day?nice(p.day):''})[k]||'';
 const r=list?search(list,b,{soft:true}):[];return{b,p,up,i,step:STEPS[i],go,next:()=>{const k=STEPS[i]?.k;set({['g'+k]:1});go(i+1)},prev:()=>go(i-1),val,all:r,top:r.slice(0,3),small:r.length>0&&r.every(l=>fit(l,b.team,b.type).s==='short'),done:i>=STEPS.length}};
const cap=s=>s[0].toUpperCase()+s.slice(1);
/* One control per question. Styling comes from the concept. */
export const Answer=({G,list,k=G.step?.k})=>{const{b,p,up}=G;const n=c=>list.filter(l=>l.city===c).length;const adv=f=>v=>{f(v);if(k!=='visit')setTimeout(G.next,180)};
 if(k==='city')return<Choice name="City" opts={[...CITIES.map(c=>[c,c,`${n(c)} ${n(c)===1?'office':'offices'}`]),['','Anywhere',`All ${list.length}`]]} value={b.city} on={adv(v=>setBrief({city:v,locality:''}))}/>;
 if(k==='team')return<div className="ansteam"><Team id="gteam"/></div>;
 if(k==='type')return<Choice name="Workspace" opts={[['private-offices','Private cabin','A room with a door'],['dedicated-desks','Dedicated desks','The same seats every day'],['managed','Managed office','Set up for one company'],['','Not sure yet','Compare them all']]} value={b.type} on={adv(v=>setBrief({type:v}))}/>;
 if(k==='meet')return<Choice name="Meetings" opts={MEET} value={p.meet} on={adv(v=>up({meet:v}))}/>;
 if(k==='budget')return<div className="ansbud"><label htmlFor="gbudget">₹ per seat, each month</label><Budget id="gbudget"/></div>;
 if(k==='move')return<Choice name="Move in" opts={MOVE} value={p.move} on={adv(v=>up({move:v}))}/>;
 return<div className="ansvis"><label>First day that suits you<input type="date" min={today()} value={p.day} data-t="gday" onChange={e=>up({day:e.target.value})}/></label><label>Time of day<select value={p.part} onChange={e=>up({part:e.target.value})}>{PART.map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label></div>};
/* Why an office is in the answer: only things the listing states. */
const SAY={metro:['Listed near a metro station','No metro station listed nearby'],early:['Open by 8:30 am','Opens after 8:30 am'],late:['Open until 9 pm or later','Closes before 9 pm'],weekend:['Weekend access listed','Weekend access not listed'],meeting:['Meeting rooms listed','Meeting rooms not listed'],phone:['Phone booths listed','Phone booths not listed'],food:['Cafeteria listed','Cafeteria not listed'],light:['Natural light listed','Natural light not listed']};
/* What is missing comes before what is met, so nothing unmet is ever left out. */
export const because=(l,b)=>{const f=fit(l,b.team,b.type),r=[f.t,...b.needs.filter(k=>!has(l,k)).map(k=>SAY[k][1]),...b.needs.filter(k=>has(l,k)).map(k=>SAY[k][0])];if(r.length<3&&l.hours!=='Not published')r.push(`Open ${l.hours}`);return r};
/* ---------- what is particular about one property ---------- */
export const traits=(l,list)=>{const o=[],m=offer(l,'meeting-rooms');
 if(l.open===0&&l.close===1440)o.push(['Day and night',`Listed as open ${l.hours}.`]);else if(l.close>=1260||l.open<=480)o.push(['Hours',`Open ${l.hours}.`]);
 if(l.weekend)o.push(['Weekends','Weekend access is listed.']);
 if(l.amenities.includes('Terrace'))o.push(['Outside','A terrace is listed.']);else if(l.amenities.includes('Outdoor seating'))o.push(['Outside','Outdoor seating is listed.']);
 if(l.amenities.includes('Natural light'))o.push(['Daylight','Natural light is listed.']);
 if(m?.max)o.push(['Meetings',`Rooms listed for ${m.min} to ${m.max} people.`]);
 if(l.metro)o.push(['Metro','Listed as near a station. Ask which one.']);
 if(l.amenities.includes('Phone booth'))o.push(['Calls','Phone booths are listed.']);
 const b=mainOffer(l);if(b?.max)o.push(['Size',`${b.label} listed for ${span(b)}.`]);return o.slice(0,4)};
/* Page shape follows the photographs: many, few, mostly upright, or none. */
export const shape=l=>{const s=shots(l),t=s.filter(p=>p.h>p.w).length;return!s.length?'none':s.length<=2?'few':t>s.length/2?'tall':s.length>=6?'many':'some'};
export const near=(list,l,n=3)=>list.filter(x=>x.id!==l.id&&x.city===l.city).sort((a,c)=>(c.locality===l.locality)-(a.locality===l.locality)||!!leadOf(c)-!!leadOf(a)||a.n-c.n).slice(0,n);
export const byKind=l=>{const g={};shots(l).forEach(p=>(g[PICS[p.f].kind]??=[]).push(p));return Object.entries(g)};
/* Filters now applied, each removable on its own */
export const active=b=>[b.locality&&[b.locality,{locality:''}],b.city&&[b.city,{city:'',locality:''}],b.type&&[cap(typeName(b.type)),{type:''}],...b.needs.map(k=>[NEEDS.find(n=>n.k===k).label,{needs:b.needs.filter(x=>x!==k)}])].filter(Boolean);
export const clearAll=()=>setBrief({city:'',locality:'',type:'',needs:[]});
export const Active=({cls='act'})=>{const{brief:b}=useStore();const a=active(b);return a.length?<ul className={cls}>{a.map(([t,p])=><li key={t}><button onClick={()=>setBrief(p)}>{t}<span aria-hidden="true"> ×</span><span className="vh">, remove filter</span></button></li>)}{a.length>1&&<li><button onClick={clearAll}>Clear all</button></li>}</ul>:null};
export const useWarm=ms=>{const[w,s]=useState(false);useEffect(()=>{const t=setTimeout(()=>s(true),ms);return()=>clearTimeout(t)},[]);return w};
