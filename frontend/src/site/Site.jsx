/* The public website: the approved Immersive design over the live API. */
import React,{Suspense,lazy,useEffect,useLayoutEffect} from 'react';
import {Routes,Route,Navigate,useNavigate,useParams,useLocation} from 'react-router-dom';
import {nav,set,clean,paint,useLoc,useScrollMemory,useListings,useStore,Toast,say} from './shared/core.jsx';
import {Header,Footer,Home,Results,DetailPage,Shortlist,Request,Locations,City,Kinds,Kind,Rooms,Amenities,Teams,About,Faq,Info,Contact,FindPage} from './immersive/main.jsx';
import {Journal,Article} from './immersive/journal.jsx';
import {MeetingRooms} from './immersive/meeting.jsx';
import {PartnerForm} from './shared/forms.jsx';
import {info} from './shared/info.js';
import {listingId} from './data/adapt';
import {FLAGS} from './data/flags';
import {watchContactLinks} from './track';

const Partner=lazy(()=>import('./partner/index.jsx'));
const NotFound=()=><Info x={info('/404')}/>;
const Words=({path,children})=><Info x={info(path)} key={path}>{children}</Info>;
const Detail=()=>{const rest=useParams()['*']||'';const{pathname,search}=useLocation();
  /* /spaces/listing/… is how the sitemap and older links write it */
  if(!rest)return<Navigate to="/explore" replace/>;return<DetailPage id={listingId(rest)} NotFound={NotFound}/>};
const Named=({as:As,param})=><As name={useParams()[param]} NotFound={NotFound}/>;
const Post=()=><Article slug={useParams()['*']} NotFound={NotFound}/>;

export default function Site(){const navigate=useNavigate(),{path}=useLoc(),{state}=useListings();
  nav.navigate=navigate;
  useScrollMemory(state!=='loading'||/^\/(blog|contact|how-it-works|trust|faq|partners|privacy|terms)/.test(path));
  const[,a]=path.split('/');
  useLayoutEffect(()=>{paint();document.documentElement.dataset.site='public';return()=>{delete document.documentElement.dataset.site;delete document.documentElement.dataset.page}},[]);
  useEffect(()=>{document.documentElement.dataset.page=a||'home'},[a]);
  /* once the places are known, a remembered or linked brief is checked against them */
  useEffect(()=>{if(state==='ready')set(s=>({brief:clean(s.brief)}))},[state]);
  useEffect(watchContactLinks,[]);
  return<div className="ks"><a className="skip" href="#main">Skip to content</a><Header/><main id="main" tabIndex="-1"><Routes>
    <Route path="/" element={<Home/>}/>
    <Route path="/explore" element={<Results/>}/>
    <Route path="/spaces/*" element={<Detail/>}/>
    {FLAGS.shortlist&&<Route path="/shortlist" element={<Shortlist/>}/>}
    {FLAGS.shortlist&&<Route path="/compare" element={<Navigate to="/shortlist" replace/>}/>}
    {FLAGS.finder&&<Route path="/find" element={<FindPage/>}/>}
    {FLAGS.meetingRooms&&<Route path="/meeting-rooms" element={<MeetingRooms/>}/>}
    <Route path="/request" element={<Request/>}/>
    <Route path="/locations" element={<Locations/>}/>
    <Route path="/locations/:city" element={<Named as={City} param="city"/>}/>
    <Route path="/workspaces" element={<Kinds/>}/>
    <Route path="/workspaces/:kind" element={<Named as={Kind} param="kind"/>}/>
    <Route path="/gallery" element={<Rooms/>}/>
    <Route path="/amenities" element={<Amenities/>}/>
    {FLAGS.teamFit&&<Route path="/teams" element={<Teams/>}/>}
    <Route path="/about" element={<About/>}/>
    <Route path="/faq" element={<Faq/>}/>
    <Route path="/how-it-works" element={<Words path="/how-it-works"/>}/>
    <Route path="/trust" element={<Words path="/trust"/>}/>
    <Route path="/partners" element={<Words path="/partners"><section className="pf"><h2>Introduce your workspace</h2><PartnerForm/></section></Words>}/>
    <Route path="/privacy" element={<Words path="/privacy"/>}/>
    <Route path="/terms" element={<Words path="/terms"/>}/>
    <Route path="/contact" element={<Contact/>}/>
    <Route path="/blog" element={<Journal/>}/>
    <Route path="/blog/*" element={<Post/>}/>
    <Route path="/partner/*" element={<Suspense fallback={<div className="pg"><h1 className="vh">Partner area</h1><p role="status">Loading…</p></div>}><Partner NotFound={NotFound}/></Suspense>}/>
    <Route path="*" element={<NotFound/>}/>
  </Routes></main><Footer/><Toast/></div>}
