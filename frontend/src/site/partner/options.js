/* The choices the live listing form offers, word for word. */
export const AMENITIES=['High-speed WiFi','Cafeteria','Printer/Scanner','Reception','Housekeeping','Lounge Area','Phone Booth','Conference Room','Security','Gym Access','Terrace','Pantry','Natural Light','Outdoor Seating','Air Conditioning','Power Backup','Parking','Near Metro Station','Tea/Coffee','Lockers','Mail Handling','Onsite Staff','Cleaning Services','Micro-Roasted Coffee','Lift Access','Unique Common Areas','CCTV Cameras'];
export const OFFER=[
{k:'private-offices',t:'Private offices',s:'Private office',d:'A lockable room for one team.',unit:'month',f:['Fully furnished','Air conditioning','Natural light','Lockable door','Whiteboard','Storage space','Phone line','Ethernet port']},
{k:'dedicated-desks',t:'Dedicated desks',s:'Dedicated desk',d:'The same desk every day.',unit:'month',f:['Ergonomic chair','Monitor mount','Personal storage','Power outlets','Desk lamp','Cable management','Adjustable height','Privacy screen']},
{k:'hot-desks',t:'Hot desks',s:'Hot desk',d:'Any free seat on the shared floor.',unit:'day',f:['Flexible seating','Power outlets','WiFi access','Shared amenities','Daily cleaning','Booking system','Mobile app','Community access']},
{k:'meeting-rooms',t:'Meeting rooms',s:'Meeting room',d:'Rooms booked by the hour.',unit:'hr',f:['Video conferencing','Projector/TV','Whiteboard','Conference phone','Air conditioning','Sound proofing','Flexible seating','Catering options']},
{k:'event-spaces',t:'Event spaces',s:'Event space',d:'Larger rooms for a gathering.',unit:'day',f:['AV equipment','Stage/podium','Flexible layout','Catering kitchen','Sound system','Lighting control','Parking available','Event support']}];
export const offerOf=k=>OFFER.find(o=>o.k===k);
export const UNITS=[['month','a month'],['hr','an hour'],['day','a day']];export const unitText=u=>UNITS.find(x=>x[0]===u)?.[1]||'';
/* o: how far the door stands open for each state. The word is always shown beside it. */
export const STATUS={
DRAFT:{t:'Draft',o:0,d:'Saved on this device only. Nobody else can see it until you send it.'},
PENDING:{t:'Pending review',o:.24,d:'The team is reading it. Nothing to do for now.'},
NEEDS_INFO:{t:'Needs info',o:.12,d:'The team asked for something. Edit the listing and send it again.'},
APPROVED:{t:'Approved',o:1,d:'Public. Any edit takes it off the site until it is approved again.'},
REJECTED:{t:'Rejected',o:0,d:'Not published. The note says why. You can edit it and send it again.'}};
export const ACCOUNT={PENDING:'Waiting for approval',ACTIVE:'Approved',SUSPENDED:'Suspended'};
