// One batch shares grid metadata, a deadline and a bounded pixel budget.
export const MAX_PLOTS=400;
export function rasterGroups(plots){
 const groups=[];
 let tile=null;
 let group=[],area=0,vertices=0,bytes=0;
 for(const p of plots){
  let w=Infinity,e=-Infinity,n=-Infinity,s=Infinity,count=0;
  function visit(c){
   if(typeof c[0]==='number'){
    count++;w=Math.min(w,c[0]);e=Math.max(e,c[0]);s=Math.min(s,c[1]);n=Math.max(n,c[1]);
   }else c.forEach(visit);
  }
  visit(p.geometry.coordinates);
  const region=Math.floor(w/10)+'|'+Math.floor(s/10);
  const size=JSON.stringify(p.geometry).length+1;
  const cost=Math.max(.001,e-w)*Math.max(.001,n-s);
  if(group.length&&(tile!==region||group.length>=20||area+cost>.1225||vertices+count>20000||bytes+size>1000000||e-w>.35||n-s>.35)){
   groups.push(group);group=[];area=vertices=bytes=0;
  }
  tile=region;group.push(p);area+=cost;vertices+=count;bytes+=size;
  if(e-w>.35||n-s>.35){groups.push(group);group=[];area=vertices=bytes=0;}
 }
 if(group.length)groups.push(group);
 return groups;
}
