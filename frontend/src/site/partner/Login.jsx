/* Sign in and create account. The doorway beside the form opens a little with every field. */
import React,{useEffect,useRef,useState} from 'react';import {flushSync} from 'react-dom';
import {A,go,useLoc,say,useListings} from '../shared/core.jsx';
import {F} from '../shared/forms.jsx';
import {Pic,pick} from '../shared/r2.jsx';
import {Reach} from '../more/reach.jsx';
import {useAuth} from '@/contexts/AuthContext';
import {api} from '@/lib/api';
import {trackPartnerLogin,trackPartnerSignup} from '@/lib/analytics';
import {emailError,phoneError} from '../data/submit';
import {takeNotice} from './api';
import {Doorway} from './bits.jsx';

const E0={workspaceBrandName:'',contactName:'',phone:'',email:'',password:''};
/* bcrypt reads the first 72 bytes only, so a longer new password is refused rather than cut short. */
const bytes=s=>new TextEncoder().encode(s).length;
const check=(x,neu)=>{const e={};
  if(neu){if(!x.workspaceBrandName.trim())e.workspaceBrandName='Enter the name on your door.';if(!x.contactName.trim())e.contactName='Enter your name.';const p=phoneError(x.phone);if(p)e.phone=p}
  const m=x.email.trim()?emailError(x.email):'Enter your email address.';if(m)e.email=m;
  if(neu?x.password.length<6:!x.password)e.password=neu?'Use at least 6 characters.':'Enter your password.';
  else if(neu&&bytes(x.password)>72)e.password='Use a shorter password: at most 72 characters, fewer with accents or emoji.';
  return e};

export const Login=()=>{const{q}=useLoc();const neu=q.has('new'),next=q.get('next')||'';const{login}=useAuth();const{list}=useListings();
  const[x,sx]=useState(E0),[err,se]=useState({}),[top,st]=useState(''),[busy,sb]=useState(false),[show,ss]=useState(false),[made,sm]=useState('');const form=useRef(),sending=useRef(false);
  const[notice]=useState(takeNotice);
  const to=p=>`/partner/login${p?'?new=1':''}${next?(p?'&':'?')+'next='+encodeURIComponent(next):''}`;
  useEffect(()=>{se({});st('');ss(false)},[neu]);
  const up=(k,v)=>{sx(o=>({...o,[k]:v}));if(err[k])se(({[k]:_,...e})=>e);if(top)st('')};
  const keys=neu?['workspaceBrandName','contactName','phone','email','password']:['email','password'];const o=.4+.22*keys.filter(k=>x[k].trim()).length/keys.length;
  const bad=e=>{flushSync(()=>se(e));form.current?.querySelector('[aria-invalid="true"]')?.focus()};
  const send=async ev=>{ev.preventDefault();if(sending.current)return;const e=check(x,neu);if(Object.keys(e).length)return bad(e);sending.current=true;sb(true);st('');
    try{const email=x.email.trim();
      if(neu){await api.auth.registerPartner({workspaceBrandName:x.workspaceBrandName.trim(),contactName:x.contactName.trim(),phone:x.phone.trim(),email,password:x.password});
        trackPartnerSignup('PENDING',{workspaceBrandName:x.workspaceBrandName.trim(),hasPhone:true,hasEmail:true});
        sm(email);sx({...E0,email});go(to(false),{keep:true});say('Account created. It is waiting for approval.')}
      else{const r=await api.auth.loginPartner({email,password:x.password});trackPartnerLogin();await login(r.accessToken,'partner');say('You are signed in.')}
    }catch(e){flushSync(()=>st(e.status===0?'We could not reach the server. Check your connection and try again.':e.status===429?'Too many tries. Wait a moment and try again.':e.message));form.current?.querySelector('[role=alert]')?.focus()}
    finally{sending.current=false;sb(false)}};
  const f=(k,label,p={},hint)=><F id={'p-'+k} label={label} hint={hint} err={err[k]}><input id={'p-'+k} data-t={'p-'+k} value={x[k]} onChange={e=>up(k,e.target.value)} {...p} {...(err[k]?{'aria-invalid':true,'aria-describedby':`p-${k}-e`}:hint?{'aria-describedby':`p-${k}-h`}:{})}/></F>;
  const face=list.length?pick(list,neu?'16-1':'02-7',['lounge','desks']):null;
  return<div className="lg"><div className="lgf"><h1>{neu?'Open an account':'Partner sign in'}</h1><p className="lead">{neu?'For people who run a workspace. The team approves each account before it can submit a listing.':'For people who list a workspace with us.'}</p>
    {made&&!neu&&<p className="note" data-t="made" role="status"><b>Account created for {made}.</b> It is waiting for approval. You can sign in and look around now.</p>}
    {notice&&!made&&<p className="note" role="status" data-t="notice"><b>{notice}</b></p>}
    {!neu&&next&&!notice&&!made&&<p className="note" role="status">Sign in to open that page.</p>}
    <form onSubmit={send} noValidate ref={form} aria-busy={busy}>{top&&<p className="note bad" role="alert" tabIndex="-1" data-t="p-error"><b>{top}</b></p>}
      {neu&&<>{f('workspaceBrandName','Workspace name',{autoComplete:'organization',maxLength:100})}<div className="lg2">{f('contactName','Your name',{autoComplete:'name',maxLength:100})}{f('phone','Mobile number',{type:'tel',inputMode:'tel',autoComplete:'tel'})}</div></>}
      {f('email','Email',{type:'email',autoComplete:neu?'email':'username',spellCheck:false})}
      <div className="pw">{f('password','Password',{type:show?'text':'password',autoComplete:neu?'new-password':'current-password'},neu?'At least 6 characters.':undefined)}<button type="button" className="lnk" onClick={()=>ss(!show)} aria-pressed={show} data-t="p-show">{show?'Hide':'Show'}<span className="vh"> password</span></button></div>
      <button className="btn" disabled={busy} data-t="p-go">{busy?'One moment…':neu?'Create account':'Sign in'}</button></form>
    <p className="lgs">{neu?'Already have an account?':'New here?'} <A to={to(!neu)} k="lgs" className="lnk" data-t="p-switch">{neu?'Sign in':'Create an account'}</A></p>
    {!neu&&<details className="fgt"><summary>Forgotten your password?</summary><p>There is no reset page yet. Write to the team from the email you registered with, and they will help.</p><Reach k="fg" text="Hello, I need help signing in to my partner account."/></details>}
    <p className="sm">Looking for an office? You do not need an account. <A to="/explore" k="lgo">See the offices</A></p></div>
    <div className="lgd" aria-hidden="true"><Doorway o={o} cls="big">{face?.f&&<Pic l={face.l} f={face.f} alt="" eager big sizes="46vw" key={face.f}/>}</Doorway></div></div>};
