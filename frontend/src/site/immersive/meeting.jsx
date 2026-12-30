/* Meeting rooms across every listing, by city, size and equipment. Only what each record states. */
import React,{useState} from 'react';
import {A,Gate} from '../shared/core.jsx';
import {Head,None} from '../shell/parts.jsx';
import {Pic,picFor,n_} from '../shared/r2.jsx';
import {offer,span,price} from '../shared/logic.js';
import {Wa} from '../more/reach.jsx';
import {Meta} from '../Meta';

const View=({list})=>{const[city,sc]=useState(''),[people,sp]=useState(''),[need,sn]=useState([]);
  /* hourly rates first, lowest first, then other published rates, then none */
  const rank=o=>o.start&&o.unit==='hour'?o.start:o.start?1e9:2e9;
  const all=list.filter(l=>offer(l,'meeting-rooms')).map(l=>({l,o:offer(l,'meeting-rooms')})).sort((a,b)=>rank(a.o)-rank(b.o)||a.l.name.localeCompare(b.l.name));
  const cities=[...new Set(all.map(x=>x.l.city))].sort(),kit=[...new Set(all.flatMap(x=>x.o.features))].sort();
  /* a room for more people than needed still works, so only the maximum matters; an unrecorded size cannot be matched */
  const shown=all.filter(({l,o})=>(!city||l.city===city)&&(!(+people>0)||(o.max!==null&&o.max>=+people))&&need.every(k=>o.features.includes(k)));
  const unsized=+people>0?all.filter(({o,l})=>o.max===null&&(!city||l.city===city)).length:0;
  return<><form className="bar mtg" onSubmit={e=>e.preventDefault()}><label>City<select value={city} data-t="mcity" onChange={e=>sc(e.target.value)}><option value="">All cities</option>{cities.map(c=><option key={c}>{c}</option>)}</select></label><label>People in the meeting<input inputMode="numeric" value={people} data-t="mpeople" onChange={e=>sp(e.target.value.replace(/\D/g,'').slice(0,3))}/></label></form>
  {kit.length>0&&<fieldset className="nd"><legend>Must list</legend>{kit.map(k=><label key={k} className="chk"><input type="checkbox" checked={need.includes(k)} onChange={()=>sn(need.includes(k)?need.filter(x=>x!==k):[...need,k])}/><span>{k}</span></label>)}</fieldset>}
  <p className="count" role="status" data-t="mcount">{n_(shown.length,'listing')} with meeting rooms{unsized>0?`. ${n_(unsized,'other')} publish no size, so ask them.`:''}</p>
  {shown.length?<ul className="mrooms">{shown.map(({l,o})=>{const f=picFor(l,'meeting-rooms');return<li key={l.id} data-t="room"><A to={l.path} k={'mp'+l.id} className="ri" tabIndex="-1" aria-hidden="true">{f?<Pic l={l} f={f} small alt=""/>:<None/>}</A><div><h2><A to={l.path} k={'mr'+l.id}>{l.name}</A></h2><p>{l.locality}, {l.city}</p><dl><div><dt>Listed size</dt><dd>{span(o)}{o.isFormDefault&&<small>The listing form’s pre-filled value, so please confirm it.</small>}</dd></div><div><dt>Rate</dt><dd>{price(o)}</dd></div><div><dt>Equipment</dt><dd>{o.features.length?o.features.join(', '):'Not listed'}</dd></div></dl><Wa className="btn ghost" text={`Hello Kosmix Spaces, I am looking for a meeting room at ${l.name} (${l.locality}, ${l.city})${+people>0?` for ${+people} people`:''}. Could you confirm the rate, what it covers, and which times are possible?`}>Ask on WhatsApp</Wa></div></li>})}</ul>
  :<div className="empty"><h2>{all.length?'No listed room matches that.':'No meeting rooms are listed just now.'}</h2>{all.length>0&&<button className="btn" onClick={()=>{sc('');sp('');sn([])}}>Clear the filters</button>}<A to="/request" k="mreq" className="btn ghost">Ask the team instead</A></div>}</>};
export const MeetingRooms=()=><div className="pg"><Meta t="Meeting rooms | Kosmix Spaces" d="Compare meeting rooms in listed workspaces by size, equipment and listed rate." path="/meeting-rooms" trail={[{name:'Meeting rooms',url:'/meeting-rooms'}]}/><Head t="Meeting rooms" lead="Sizes, equipment and starting rates as each listing records them. Nothing here shows which times are free, so confirm before you plan a meeting."/><Gate>{list=><View list={list}/>}</Gate></div>;
