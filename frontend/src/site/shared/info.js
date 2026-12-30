import {HOW,TRUST,FAQ,PARTNER,LEGAL} from './content.js';
/* The pages that are mostly words. */
export const info=path=>{const a=path.split('/')[1];
 if(a==='how-it-works')return{k:'how',t:'How it works',lead:'A local team that helps you decide which offices deserve a visit.',blocks:HOW,num:1,faq:FAQ,next:['/explore','Explore spaces'],d:'Tell us what matters, compare what is known, visit the offices worth your time and settle the terms with the workspace.'};
 if(a==='trust')return{k:'trust',t:'Trust and safety',lead:'What we know, what we do not, and how we are paid.',blocks:TRUST,faq:FAQ,next:['/how-it-works','See how it works'],d:'What “verified” means, why addresses are withheld, how prices work and how Kosmix Spaces is paid.'};
 if(a==='partners')return{k:'partners',t:'For workspace partners',lead:PARTNER.intro,blocks:PARTNER.why,steps:PARTNER.steps,need:PARTNER.need,form:1,next:['/partner/login','Sign in or create a partner account'],d:'List your workspace with Kosmix Spaces and receive briefs from teams looking for space.'};
 if(LEGAL[a]){const[t,l,n]=LEGAL[a];return{k:a,t,lead:l,blocks:[['Until then',n]],next:['/contact','Ask a question'],d:l,noindex:true}}
 return{k:'404',t:'This page is not here',lead:'The link may be old, or the space may have been removed.',next:['/explore','Explore spaces'],noindex:true}};
