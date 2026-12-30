import {NEEDS} from './content.js';
export const inr=n=>'₹'+Number(n).toLocaleString('en-IN');
export const offer=(l,t)=>l.offerings.find(o=>o.type===t);
export const mainOffer=(l,type)=>type&&type!=='managed'?offer(l,type):offer(l,'private-offices')||offer(l,'dedicated-desks');
/* The one figure shown for an office: its cheapest monthly desk or cabin, as the server's price sort reads it. */
export const headline=(l,type)=>type?mainOffer(l,type):l.offerings.filter(o=>['private-offices','dedicated-desks','hot-desks'].includes(o.type)&&o.unit==='month'&&o.start>0).sort((a,b)=>a.start-b.start)[0]||mainOffer(l);
export const span=o=>!o||o.max==null?'Not published':o.min===o.max?`${o.max} listed`:`${o.min} to ${o.max} people`;
/* A listed range says what a building offers, not that one room seats everyone, and a range equal to
   the listing form's own pre-filled value may never have been checked. Neither counts as confirmation. */
export const fit=(l,team,type)=>{
  if(type==='managed')return{s:'unknown',t:'Capacity to confirm',d:'The description mentions managed offices, but no capacity is published for them.'};
  const o=mainOffer(l,type);if(!o||o.max==null)return{s:'unknown',t:'Capacity not published',d:'No capacity is published for this workspace type.'};
  const n=o.label.toLowerCase();
  if(team>o.max)return{s:'short',t:`Too small for ${team} as listed`,d:`Its ${n} are listed for up to ${o.max}. Your team is ${team}.`};
  if(team<o.min)return{s:'under',t:`Starts at ${o.min} people`,d:`Its ${n} are listed from ${o.min} people, so ${team} may be below the minimum.`};
  if(o.isFormDefault)return{s:'confirm',t:`Confirm the size for ${team}`,d:`Its ${n} show ${o.min} to ${o.max}, which is what the listing form pre-fills. Ask what the rooms really seat.`};
  if(team>10)return{s:'confirm',t:`Confirm one room for ${team}`,d:`Its ${n} are listed for ${o.min} to ${o.max} in all. Ask for a room that seats ${team} together.`};
  return{s:'ok',t:`Listed range covers ${team}`,d:`Its ${n} are listed for ${o.min} to ${o.max} people. Room size still needs checking on a visit.`}};
const R={ok:0,confirm:1,unknown:2,under:3,short:4};
export const has=(l,k)=>NEEDS.find(n=>n.k===k)?.has(l);
export const met=(l,ns)=>ns.filter(k=>has(l,k)).length;
export const search=(list,b,{q='',sort='fit',soft=false}={})=>{const t=q.trim().toLowerCase();
  const r=list.filter(l=>(!b.city||l.city===b.city)&&(!b.locality||l.locality===b.locality)&&(!b.type||(b.type==='managed'?l.managed:offer(l,b.type)))&&(soft||b.needs.every(k=>has(l,k)))&&(!t||(l.name+' '+l.locality+' '+l.city).toLowerCase().includes(t)));
  const f=l=>R[fit(l,b.team,b.type).s],by={fit:(a,c)=>met(c,b.needs)-met(a,b.needs)||f(a)-f(c)||a.n-c.n,opens:(a,c)=>a.open-c.open||a.n-c.n,closes:(a,c)=>c.close-a.close||a.n-c.n,capacity:(a,c)=>(mainOffer(c,b.type)?.max||0)-(mainOffer(a,b.type)?.max||0),name:(a,c)=>a.name.localeCompare(c.name)||a.n-c.n};
  return r.sort(by[sort]||by.fit)};
export const SORTS=[['fit','Best fit for the brief'],['opens','Opens earliest'],['closes','Closes latest'],['capacity','Largest listed capacity'],['name','Name, A to Z']];
export const price=o=>o?.start?`Listed from ${inr(o.start)}${o.unit?' per '+o.unit:', period not stated'}`:'Price not published';
export const priceNote=o=>o?.start?'Seat or room basis is not stated. Final pricing on enquiry.':'Final pricing on enquiry.';
/* Every unresolved point becomes a question the visitor can carry into the request. */
export const asks=(l,b)=>{const f=fit(l,b.team,b.type),o=mainOffer(l,b.type),m=offer(l,'meeting-rooms');const q=[
  {k:'price',t:'Total cost',q:`What is the full monthly cost for ${b.team}, including GST, deposit and anything charged separately?`,w:o?.start?'A starting figure is listed, without a seat or room basis.':'No price is published for this workspace type.'},
  {k:'fit',t:'Room for the team',q:`Which room would seat ${b.team} people together, and can we see that exact room?`,w:f.d},
  {k:'meeting',t:'Meeting rooms',q:'How are meeting rooms booked, and what do they cost for our team?',w:m?`Meeting rooms are listed${m.max?` for ${m.min} to ${m.max} people`:''}. Booking terms are not published.`:'No meeting room offering is listed.'},
  {k:'vacancy',t:'Current availability',q:'Is a suitable space free now, and from what date?',w:'The public record does not carry a dated vacancy.'}];
  if(!l.weekend)q.push({k:'weekend',t:'Weekend access',q:'Can our team get in at weekends, and at what cost?',w:'Weekend access is not listed for this property.'});
  l.conflicts.forEach(c=>q.push({k:c.k,t:c.t,q:c.q,w:c.d}));
  if(l.twin)q.push({k:'twin',t:'Which centre',q:'Which of the two centres with this name would we visit?',w:l.twin});
  if(!l.photos.length)q.push({k:'photos',t:'Photographs',q:'Can you share current photographs of the space?',w:'No photographs are published for this record.'});
  return q};
const dt=d=>new Date(d+'T00:00').toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short',year:'numeric'});
export const win=v=>v.from?`${v.from===v.to||!v.to?dt(v.from):dt(v.from)+' to '+dt(v.to)}${v.part?', '+v.part.toLowerCase():''}`:'';
export const typeName=t=>({'private-offices':'private cabin','dedicated-desks':'dedicated desks','managed':'managed office'})[t]||'workspace';
export const place=b=>b.locality?`${b.locality}, ${b.city}`:b.city||'Delhi NCR';
export const message=(l,b,v,m={})=>{const A=l?asks(l,b).filter(a=>v.asks.includes(a.k)):[];return[
  'Hello Kosmix Spaces,','',l?`I would like to visit ${l.name} in ${l.locality}, ${l.city}.`:`I am looking for a ${typeName(b.type)} in ${place(b)}.`,'',
  `Team: ${b.team} ${b.team===1?'person':'people'}${b.growth?`, possibly growing to ${b.growth}`:''}`,`Workspace: ${b.type?typeName(b.type):'open to suggestions'}`,b.budget?`Budget in mind: about ${inr(b.budget)} per seat, per month (our preference, not a quote)`:'Budget: to discuss',
  ...(l&&v.from?[`Preferred visit: ${win(v)}`]:[]),...((m.slots||[]).filter(t=>t.d).map(t=>`Or: ${dt(t.d)}${t.t?` at ${t.t}`:''}`)),...(+m.visitors?[`Coming to see it: ${m.visitors} ${+m.visitors===1?'person':'people'}`]:[]),...(m.also?.length?[`We also need: ${m.also.join(', ')}`]:[]),...(b.needs.length?[`Useful to us: ${b.needs.map(k=>NEEDS.find(n=>n.k===k).label.toLowerCase()).join(', ')}`]:[]),
  ...(A.length||m.ask?['','Questions:',...A.map(a=>'- '+a.q),...(m.ask?['- '+m.ask]:[])]:[]),...(m.note?['',m.note]:[]),'','Please confirm what is possible. I understand this is a request, not a booking.',...(m.name||m.company||m.phone||m.email?['']:[]),...[[m.name,m.company].filter(Boolean).join(', '),m.phone,m.email].filter(Boolean)].join('\n')};
export const today=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10)};
/* Digits with the usual spacing. Empty is fine, because the field is optional. */
export const checkPhone=t=>{const x=(t||'').trim();return !x||(/^\+?[\d\s().-]+$/.test(x)&&/^\d{10,13}$/.test(x.replace(/\D/g,'')))?'':'Enter a number with 10 to 13 digits, or leave this empty.'};
export const checkEmail=t=>{const x=(t||'').trim();return !x||/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(x)?'':'Enter an email address, like name@company.com, or leave this empty.'};
/* Said beside the date, never a block: only what the listing states about that day. */
export const dayNote=(l,v)=>{if(!l||!v.from)return'';const a=new Date(v.from+'T12:00'),z=v.to&&v.to>v.from?new Date(v.to+'T12:00'):a;let we=true;for(const d=new Date(a);d<=z&&we;d.setDate(d.getDate()+1))if(d.getDay()%6)we=false;return!we?'':/six days/.test(l.hours)?'Listed as open six days a week. Ask which day it closes.':l.weekend?'':'Weekend access is not listed here, so a weekday is safer.'};
export const checkVisit=v=>{const e={};if(!v.from)e.from='Choose the first day that suits you.';else if(v.from<today())e.from='Choose today or a later date.';if(v.to&&v.from&&v.to<v.from)e.to='The last day must be on or after the first.';return e};
export const widen=(list,b,q='')=>{const o=[];if(b.locality)o.push({t:`Look across ${b.city||'Delhi NCR'}`,p:{locality:''}});if(b.type)o.push({t:'Include every workspace type',p:{type:''}});if(b.needs.length)o.push({t:'Drop the extra preferences',p:{needs:[]}});if(b.city)o.push({t:'Search all of Delhi NCR',p:{city:'',locality:''}});return o.map(x=>({...x,n:search(list,{...b,...x.p},{q}).length})).filter(x=>x.n)};
const park=l=>{const c=l.conflicts.find(c=>c.k==='parking');return c?'Sources differ, ask':l.parking?'Listed':'Not listed'};
export const facts=(l,b)=>{const m=offer(l,'meeting-rooms'),o=mainOffer(l,b.type),f=fit(l,b.team,b.type);return[
 ['capacity','Room for '+b.team,f.t,f.s],['range','Listed capacity',o&&b.type!=='managed'?`${o.label}, ${span(o)}`:'Not published'],['hours','Access hours',l.hours+(l.conflicts.some(c=>c.k==='hours')?' (sources differ)':'')],['weekend','Weekends',l.weekend?'Listed':'Not listed, ask'],['metro','Metro',l.metro?'Listed as near a station':'Not listed'],['meeting','Meeting rooms',m?(m.max?`For ${m.min} to ${m.max} people`:'Listed'):'Not listed'],['parking','Parking',park(l)],['price','Starting figure',price(headline(l,b.type))],['final','Final price','On enquiry'],...(l.internet?[['internet','Internet',`${l.internet} Mbps listed`]]:[]),...(l.metroNote?[['metronote','Nearest metro',l.metroNote]]:[]),...(l.gst?[['gst','GST invoice','Listed']]:[]),...(l.unavailable?[['available','Availability','Marked unavailable by the workspace','short']]:[])]};
