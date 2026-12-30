/* The rooms on the walk. code: one of the design's hand-picked photographs, a aspect, v vanishing point, b back wall (left, top, right, bottom),
   c where to centre the picture, F focal length (picture heights). All fractions of the photograph, measured by hand on a grid.
   spots: things you can see in that picture, nothing more. */
import {keyForCode,isBroken} from '../data/photos';
import {usable} from '../shared/core.jsx';
const HAND=[
{code:'02-7',a:1.5,v:[.54,.5],b:[.4,.3,.71,.585],c:[.54,.5],spots:[[.43,.45,'A curved ramp comes down into the atrium'],[.27,.66,'Long shared benches'],[.52,.12,'Daylight through a glass roof']]},
{code:'14-4',a:4/3,v:[.5,.48],b:[.3,.27,.95,.6],c:[.5,.5],spots:[[.2,.5,'A phone box for private calls'],[.52,.76,'Lockable storage units'],[.86,.58,'Desks behind, in the open room']]},
{code:'04-1',a:1.5,v:[.735,.5],b:[.655,.37,.79,.6],c:[.52,.5],spots:[[.34,.38,'Window through to the next room'],[.4,.76,'One long run of desks'],[.88,.7,'Window ledge seats']]},
{code:'11-3',a:1040/585,v:[.22,.46],b:[.14,.27,.5,.56],c:[.42,.5],spots:[[.5,.6,'Lounge seats near the entrance'],[.72,.5,'Entry gates'],[.47,.4,'A counter to work at']]},
{code:'17-5',a:1067/800,v:[.55,.47],b:[.3,.04,.76,.6],c:[.52,.46],spots:[[.3,.62,'Loose tables on a roof terrace'],[.55,.36,'An open view across the city']]},
{code:'10-3',a:.75,F:.8,v:[.38,.46],b:[.13,.26,.75,.63],c:[.45,.5],spots:[[.41,.44,'Wall screen at the head of the table'],[.45,.13,'Timber baffles overhead'],[.55,.68,'Table seats around eight in the picture']]}];
export const DOORS=HAND.length;
/* A door opens onto a hand-measured photograph only while a listing still publishes it. Otherwise it opens onto
   another listing's own photograph, with plain geometry and nothing said about what is in it. Never two doors to one office. */
export const roomsFor=list=>{const taken=new Set();const hand=HAND.map(room=>{const key=keyForCode(room.code);const l=key&&!isBroken(key)&&list.find(x=>!taken.has(x.id)&&x.photos.some(p=>p.f===key));if(!l)return null;taken.add(l.id);return{...room,f:key,l}});
  const spare=list.filter(l=>!taken.has(l.id)&&usable(l).length);
  return hand.map(room=>{if(room)return room;const l=spare.shift();if(!l)return null;taken.add(l.id);const p=usable(l).find(x=>x.w>=x.h)||usable(l)[0];return{f:p.f,l,a:p.w/p.h,v:[.5,.48],b:[.22,.22,.78,.64],c:[.5,.5],spots:[]}}).filter(Boolean)};
