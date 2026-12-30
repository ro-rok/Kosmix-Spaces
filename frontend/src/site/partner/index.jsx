/* The partner area. Loaded only when someone opens it. */
import React,{useEffect} from 'react';import './partner.css';
import {A,go,useLoc,say} from '../shared/core.jsx';
import {useAuth} from '@/contexts/AuthContext';
import {api} from '@/lib/api';
import {Meta} from '../Meta';
import {ACCOUNT} from './options.js';
import {Login} from './Login.jsx';import {Overview,Listings,Listing} from './Pages.jsx';import {Analytics} from './Analytics.jsx';import {Builder} from './Builder.jsx';

/* Only a page of this area may follow a sign-in, whatever the address says. */
const safe=n=>/^\/partner(\/(listings(\/[\w-]+)?|analytics))?(\?(edit=true)?(&?step=[123])?)?$/.test(n||'')?n:'';
const NAV=[['/partner','Overview'],['/partner/listings','My listings'],['/partner/analytics','Analytics']];

export default function Partner({NotFound}){
  const{path,q,url}=useLoc(),{user,isLoading,userRole,logout}=useAuth();
  const signedIn=userRole==='partner'&&!!user,login=path==='/partner/login';
  const[,,a,b,...more]=path.split('/');
  const known=login||!a||(a==='analytics'&&!b)||(a==='listings'&&!more.length);
  useEffect(()=>{if(login&&signedIn)go(safe(q.get('next'))||'/partner',{replace:true})},[login,signedIn]);
  if(!known)return<NotFound/>;
  if(isLoading)return<div className="pg" aria-busy="true"><h1 className="vh">Partner area</h1><p role="status">Checking your sign-in…</p></div>;
  if(login)return<><Meta t="Partner Login | Kosmix Spaces" d="Sign in or create a partner account to list a workspace." path="/partner/login" noindex/><Login/></>;
  if(!signedIn)return<Send next={safe(url)}/>;
  const out=async()=>{await api.auth.logoutPartner().catch(()=>{});logout('/partner/login')};
  return<Area me={user} out={out} path={path} a={a} b={b} edit={q.get('edit')==='true'}/>}

const Send=({next})=>{useEffect(()=>{go('/partner/login'+(next&&next!=='/partner'?'?next='+encodeURIComponent(next):''),{replace:true})},[next]);return<div className="pg"><h1 className="vh">Partner sign in</h1><p role="status">Taking you to sign in…</p></div>};

const Area=({me,out,path,a,b,edit})=>{const on=p=>path===p||(p!=='/partner'&&path.startsWith(p))?'page':undefined;
  return<div className="pt"><Meta t="Your workspace | Kosmix Spaces" path={path} noindex/>
    <div className="pbar"><nav aria-label="Partner area">{NAV.map(([to,t])=><A key={to} to={to} k={'pn'+to} aria-current={on(to)}>{t}</A>)}</nav><div><A to="/partner/listings/new" k="pnew" className="btn" data-t="p-new">Add a listing</A><button className="lnk" data-t="p-out" onClick={()=>{say('Signing you out…');out()}}>Sign out</button></div></div>
    {me.status!=='ACTIVE'&&<p className="wt" data-t="p-pending"><b>{ACCOUNT[me.status]??me.status}.</b> You can look around and prepare a draft on this device. Adding photographs and sending a listing open once the team approves your account.</p>}
    {a==='analytics'?<Analytics/>:a==='listings'?b==='new'?<Builder key="new" me={me}/>:b?edit&&me.status==='ACTIVE'?<Builder key={b} id={b} me={me}/>:<Listing key={b} id={b} me={me}/>:<Listings me={me}/>:<Overview me={me}/>}
  </div>};
