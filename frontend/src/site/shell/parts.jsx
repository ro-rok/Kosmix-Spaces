/* Pieces with the same behaviour in every variant. */
import React,{useEffect,useRef,useState} from 'react';import {A,useStore} from '../shared/core.jsx';import {Pic,CITIES} from '../shared/r2.jsx';import {pointFor,CITY,LINE,path as P_} from '../immersive/map.js';
export const lab=(l,f)=>`${l.name}, ${l.locality}${f?'':'. No photograph published'}`;
export const cityFace={Delhi:'02-7',Gurugram:'17-5',Noida:'14-4'};/* the design's photograph for each city, while it is published */
export const WF={'private-offices':'15-3','managed':'16-1','dedicated-desks':'04-1','meeting-rooms':'10-3','hot-desks':'02-5','event-spaces':'17-5'};
export const Cap=({l,f,k=''})=>l&&<p className="cp"><A to={l.path} k={'cp'+k+f}>{l.name}, {l.locality}</A></p>;
export const Head=({t,lead,children})=><header className="ph"><h1>{t}</h1>{lead&&<p className="lead">{lead}</p>}{children}</header>;
export const None=()=><span className="none">No photograph published</span>;
/* A photograph you can look around in: it is slightly larger than its frame, dragging or the arrow keys moves the view, and it drifts on its own. */
export const Look=({l,f,eager,children,cls='',lead})=>{const r=useRef(),d=useRef(),[p,sp]=useState([0,0]);useEffect(()=>sp([0,0]),[f]);const mv=(x,y)=>sp(([a,b])=>[Math.max(-1,Math.min(1,a+x)),Math.max(-1,Math.min(1,b+y))]);
 return<div className={'look '+cls} ref={r} data-lead={lead||undefined} onPointerDown={e=>{if(e.target.closest('a,button'))return;d.current=[e.clientX,e.clientY];r.current.setPointerCapture?.(e.pointerId)}} onPointerMove={e=>{const b=r.current;if(!d.current){if(e.pointerType==='mouse'){b.style.setProperty('--hx',((e.clientX-b.getBoundingClientRect().left)/b.clientWidth-.5).toFixed(3));b.style.setProperty('--hy',((e.clientY-b.getBoundingClientRect().top)/b.clientHeight-.5).toFixed(3))}return}mv(-(e.clientX-d.current[0])/b.clientWidth*2.4,-(e.clientY-d.current[1])/b.clientHeight*2.4);d.current=[e.clientX,e.clientY]}} onPointerUp={()=>d.current=null} onPointerCancel={()=>d.current=null}>
 {f?<div className="lk" key={f} style={{'--x':p[0],'--y':p[1]}}><Pic l={l} f={f} eager={eager} big draggable="false"/></div>:<None/>}{children}</div>};
export const TeamN=()=>{const n=useStore().brief.team;return<>{n} {n===1?'person':'people'}</>};
export const QA=({f})=><div className="faq">{f.map(([h,p])=><details key={h}><summary>{h}</summary><p>{p}</p></details>)}</div>;
export const Plan=({l})=>{const at=pointFor(l.locality,l.coords);if(!at||!CITY[l.city])return null;const[x,y]=at;return<div className="plan"><svg viewBox={[x-70,y-48,140,96].join(' ')} aria-hidden="true">{Object.keys(CITY).map(c=><path key={c} d={P_(CITY[c])}/>)}<path className="riv" d={LINE}/><circle className="here" cx={x} cy={y} r="3"/><rect x={x-2.6} y={y-3.7} width="5.2" height="7.4"/></svg><p>{l.locality}, {l.city}<small>Approximate position</small></p></div>};
