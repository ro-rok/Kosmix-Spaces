/* The journal, read from the same blog the admin publishes. Addresses stay as they were: /blog and /blog/… */
import React,{useState,useEffect} from 'react';
import {useQuery} from '@tanstack/react-query';
import {api,ApiError} from '@/lib/api';
import {A,go,useLoc,Img} from '../shared/core.jsx';
import {Head} from '../shell/parts.jsx';
import {Door} from './main.jsx';
import {Meta} from '../Meta';
import {SEO,StructuredData} from '@/components/SEO';
import {safeLocality} from '../data/adapt';
import {resized} from '../data/photos';

const date=d=>d?new Date(d).toLocaleDateString('en-IN',{year:'numeric',month:'long',day:'numeric'}):'';
const minutes=b=>b.readingTime??Math.max(1,Math.ceil((b.wordCount||0)/200));
const path=slug=>slug.startsWith('/')?slug:`/blog/${slug}`;
const href=slug=>path(slug).startsWith('/blog')?path(slug):'/blog'+path(slug);
const meta=b=>[b.categories?.[0],date(b.publishedAt),`${minutes(b)} min read`].filter(Boolean).join(', ');

export const Journal=()=>{const{q:query}=useLoc();const category=query.get('category')||'',tag=query.get('tag')||'',search=query.get('search')||'',page=Math.max(1,+query.get('page')||1);
  const[typed,type]=useState(search);useEffect(()=>type(search),[search]);
  const to=next=>{const p=new URLSearchParams({...(category&&{category}),...(tag&&{tag}),...(search&&{search}),...next});for(const[k,v]of[...p])if(!v||(k==='page'&&v==='1'))p.delete(k);go('/blog'+(p.size?'?'+p:''),{replace:true,keep:true})};
  const{data,isError,isLoading,refetch}=useQuery({queryKey:['public-blogs',{page,search,category,tag}],queryFn:()=>api.blog.getBlogs({page,limit:9,search:search||undefined,category:category||undefined,tag:tag||undefined}),staleTime:60_000,retry:1});
  const{data:categories=[]}=useQuery({queryKey:['public-blog-categories'],queryFn:()=>api.blog.getCategories(),staleTime:300_000,retry:1});
  const blogs=data?.blogs??[],pages=data?.totalPages??1,filtered=search||category||tag;const featured=!filtered&&page===1&&blogs.find(b=>b.isFeatured);const rest=featured?blogs.filter(b=>b!==featured):blogs;
  const item=(b,big)=><li key={b.blogId} data-t="art" className={big?'featured':undefined}>{b.featuredImage?.url&&<A to={href(b.slug)} k={'bi'+b.blogId} tabIndex="-1" aria-hidden="true" className="athumb"><Img s={resized(b.featuredImage.url,big?1280:640)} a=""/></A>}<h2><A to={href(b.slug)} k={'b'+b.blogId}>{b.title}</A></h2>{big&&<p className="sm"><b>Featured</b></p>}<p>{b.excerpt}</p><p className="sm">{meta(b)}</p></li>;
  return<div className="pg two jr"><Meta t="Blog – Kosmix Spaces | Workspace Insights & Coworking Guides" d="Discover workspace guides, coworking trends, and startup insights from Kosmix Spaces." path="/blog" trail={[{name:'Blog',url:'/blog'}]}/><Head t="Journal" lead="Notes on choosing and using a workspace."><Door k="jd"/></Head><div>
   <form className="find" role="search" onSubmit={e=>{e.preventDefault();to({search:typed.trim(),page:''})}}><label htmlFor="jq">Search the journal</label><input id="jq" type="search" value={typed} data-t="jq" onChange={e=>type(e.target.value)}/><button className="btn ghost">Search</button></form>
   {categories.length>0&&<div className="tabs" role="group" aria-label="Subject"><button aria-pressed={!category&&!tag} onClick={()=>to({category:'',tag:'',page:''})}>Everything</button>{categories.map(c=><button key={c.name} aria-pressed={category===c.name} onClick={()=>to({category:c.name,tag:'',page:''})}>{c.name} <small>{c.count}</small></button>)}</div>}
   {tag&&<p className="sm">Tagged #{tag}. <button className="lnk" onClick={()=>to({tag:'',page:''})}>Show everything</button></p>}
   {isLoading?<div className="gate" aria-busy="true"><p role="status">Loading articles…</p><i className="skel"/><i className="skel"/></div>
   :isError&&!data?<div className="gate" role="alert"><p><b>Articles could not be loaded.</b></p><button className="btn" onClick={()=>refetch()} data-t="retry">Try again</button></div>
   :blogs.length===0?<div className="empty"><h2>{filtered?'No article matches that.':'No articles have been published yet.'}</h2>{filtered&&<button className="btn" onClick={()=>to({category:'',tag:'',search:'',page:''})}>Show everything</button>}</div>
   :<><ul className="arts">{featured&&item(featured,true)}{rest.map(b=>item(b))}</ul>{pages>1&&<p className="pager"><button className="btn ghost" disabled={page<=1} onClick={()=>to({page:String(page-1)})}>Previous</button><span>Page {page} of {pages}</span><button className="btn ghost" disabled={page>=pages} onClick={()=>to({page:String(page+1)})}>Next</button></p>}</>}</div></div>};

/* Content is drawn as text, block by block: nothing the editor stores is run as markup. */
const Block=({block})=>{switch(block.type){
  case'heading':return<h2>{block.content}</h2>;
  case'subheading':return<h3>{block.content}</h3>;
  case'paragraph':return<p>{block.content}</p>;
  case'quote':return<blockquote>{block.content}</blockquote>;
  case'list':return<ul>{(block.listItems??block.content.split('\n')).filter(Boolean).map((item,i)=><li key={i}>{item}</li>)}</ul>;
  case'image':return block.image?<figure><Img s={resized(block.image.url,1280)} a={block.image.altText}/>{block.image.caption&&<figcaption>{block.image.caption}</figcaption>}</figure>:null;
  default:return null}};

export const Article=({slug,NotFound})=>{const{data:blog,error,isLoading,refetch}=useQuery({queryKey:['public-blog-post',slug],queryFn:()=>api.blog.getPost(slug),staleTime:120_000,retry:false});
  if(isLoading)return<div className="pg"><div className="gate" aria-busy="true"><p role="status">Loading article…</p><i className="skel"/></div></div>;
  /* Only a missing article is "not found"; any other failure can be tried again. */
  if(!blog&&error&&!(error instanceof ApiError&&error.status===404))return<div className="pg"><div className="gate" role="alert"><h1>This article did not load</h1><p>Check your connection and try again.</p><button className="btn" onClick={()=>refetch()} data-t="retry">Try again</button> <A to="/blog" className="btn ghost">All articles</A></div></div>;
  if(!blog)return<NotFound/>;
  const seo=blog.seoMetadata??{},title=`${seo.metaTitle||blog.title} – Kosmix Spaces`,description=seo.metaDescription||blog.excerpt,url=seo.canonicalUrl||`https://kosmixspaces.in/blog/${slug}`,image=seo.ogImage||blog.featuredImage?.url;
  return<article className="pg two inf post"><SEO title={title} description={description} keywords={seo.keywords} canonical={url} ogImage={image}/><StructuredData data={{'@context':'https://schema.org','@type':'BlogPosting',headline:blog.title,description,url,...(image&&{image}),...(blog.publishedAt&&{datePublished:blog.publishedAt})}}/>
   <div className="is"><header className="ph"><p><A to="/blog" k="bb" className="lnk">All articles</A></p><h1>{blog.title}</h1>{blog.excerpt&&<p className="lead">{blog.excerpt}</p>}<p className="sm">{meta(blog)}</p>{blog.categories?.length>0&&<p className="tags">{blog.categories.map(c=><A key={c} to={`/blog?category=${encodeURIComponent(c)}`} k={'bc'+c}>{c}</A>)}</p>}</header>{blog.featuredImage?.url&&<div className="ip"><Img s={resized(blog.featuredImage.url,1280)} a={blog.featuredImage.altText} eager/></div>}</div>
   <div><div className="prose">{(blog.contentBlocks??[]).map((block,i)=><Block key={i} block={block}/>)}</div>
   {blog.tags?.length>0&&<p className="tags">{blog.tags.map(t=><A key={t} to={`/blog?tag=${encodeURIComponent(t)}`} k={'bt'+t}>#{t}</A>)}</p>}
   {blog.associatedWorkspaces?.length>0&&<section className="rel"><h2 className="fh">Workspaces in this article</h2><ul className="arts">{blog.associatedWorkspaces.map(w=><li key={w.workspaceId}><h3><A to={w.slug?'/spaces'+w.slug:'/explore'} k={'bw'+w.workspaceId}>{w.displayName}</A></h3><p className="sm">{[safeLocality(w.locality,w.city),w.city].filter(Boolean).join(', ')}</p></li>)}</ul></section>}
   <p className="nx"><A to="/explore" k="be" className="btn">Explore spaces</A></p></div></article>};
