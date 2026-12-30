import {contactConfig} from '@/config/contact';
export {LOCALITIES} from '../data/places';
const am=a=>l=>l.amenities.includes(a);
export const NEEDS=[
{k:'metro',label:'Near a metro station',short:'Metro',has:l=>l.metro},
{k:'early',label:'Open by 8:30 am',short:'Early start',has:l=>l.open<=510},
{k:'late',label:'Open until 9 pm',short:'Late finish',has:l=>l.close>=1260},
{k:'weekend',label:'Weekend access listed',short:'Weekends',has:l=>l.weekend},
{k:'meeting',label:'Meeting rooms',short:'Meetings',has:l=>l.offerings.some(o=>o.type==='meeting-rooms')},
{k:'phone',label:'Phone booths',short:'Calls',has:am('Phone booth')},
{k:'food',label:'Cafeteria on site',short:'Lunch',has:am('Cafeteria')},
{k:'light',label:'Natural light',short:'Daylight',has:am('Natural light')}];
export const FEES='No customer fees. If you book, we may earn a partner fee from the workspace.';
export const PRICING='Final pricing on enquiry';
export const ADDRESS='We show the locality only. The exact address is shared once a visit is being arranged.';
export const VERIFIED='Marked verified by Kosmix Spaces. Kosmix says this means its team has visited the space. A visit date is not published, so ask when it was last checked.';
export const TYPES=[
{k:'dedicated-desks',n:'Dedicated desks',d:'Fixed desks for your team inside a shared workspace.',good:'Small teams that want the same seats every day.',ask:'Who sits beside us, and where do we take private calls?'},
{k:'private-offices',n:'Private cabins',d:'A lockable room for your team inside a serviced building.',good:'Teams that need privacy without running an office.',ask:'How many people does this exact room seat comfortably?'},
{k:'managed',n:'Managed offices',d:'An office fitted out and run for one company.',good:'Larger teams, or teams with their own layout in mind.',ask:'Who pays for the fit-out, and what is the lock-in period?'}];
export const HOW=[
['Tell us what matters','Share a locality, team size and budget. Or browse on your own and come to us when you have a shortlist.'],
['Compare what is known','Look at capacity, access hours and amenities side by side. We mark what still needs an answer.'],
['Visit the ones worth your time','Send your preferred days and questions. We coordinate with the workspace. A visit is confirmed only when both sides agree.'],
['Settle the terms','We help with negotiation and questions. You sign directly with the workspace.']];
export const TRUST=[
['What you pay us',FEES+' A partner fee is a payment to us from the workspace, so it is fair to ask how it affects a recommendation.'],
['What “verified” means',VERIFIED],
['Why addresses are withheld',ADDRESS+' This protects partners and visitors from unsolicited contact.'],
['How prices work','Final pricing is on enquiry. Some listings publish a starting figure, usually without saying whether it is per seat or per room. We show it with that warning, and never compare it with your budget.'],
['What happens to your details','Your enquiry is shared with a workspace only when you ask us to make contact. Your name and number are not saved on this device.'],
['How fast we reply','We do not promise a response time. WhatsApp is usually the simplest way to reach the team.']];
export const FAQ=[
['Where do you have spaces?','The listings page shows every city we currently list. If you need another one, ask us before you plan around it.'],
['Do I pay Kosmix Spaces anything?',FEES],
['Can I book a space online?','No. You request a visit, then agree terms with the workspace. Nothing on this site reserves a desk or a room.'],
['Do you offer day passes?','Not as a rule. We focus on dedicated desks, private cabins and managed offices. Some properties list hot desks too.'],
['Can I bring my own questions?','Yes. Each space has a list of open points. Tick the ones that matter, or write your own.']];
export const PARTNER={intro:'List a workspace with a team that sends you briefs, not just clicks.',
why:[['Briefs with context','You see the team size, locality and questions before you host a visit.'],['Fee on success','No listing fee and no monthly charge. A partner fee applies only when a referred client books. The rate is discussed during onboarding.'],['Your address stays private','Public pages show the locality. The exact address is shared when a visit is being arranged.']],
steps:[['Share the details','Workspace types, capacity, amenities and budget ranges.'],['Host our visit','Our team visits to check the information and take photographs.'],['Go live','Your listing appears in public search.'],['Meet teams','We send enquiries. You run the tour and close the agreement.']],
need:['Dedicated desks, private cabins or managed offices','Professional infrastructure and amenities','A clear pricing structure, even if the final quote is negotiable','Someone who replies to enquiries and visit requests']};
export const CONTACT={person:'Swati Kapoor, Founder',phone:contactConfig.phoneNumber,email:contactConfig.email,city:'Delhi, India'};
export const LEGAL={privacy:['Privacy','A privacy policy has not been published yet.','Until it is, ask how your details are stored and who sees them before you share them.'],terms:['Terms of service','Terms of service have not been published yet.','Your agreement for a workspace is made directly with the workspace. Read its terms before you sign.']};
