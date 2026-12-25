export const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
export const smooth = (a,b,x)=>{
  const t=clamp((x-a)/(b-a),0,1);
  return t*t*(3-2*t);
};
const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const routeLength=points=>points.slice(1).reduce((sum,p,i)=>sum+distance(points[i],p),0);
const mainPoints=[[-550,-400],[-535,-430],[-510,-465],[-480,-500],[-445,-530],[-405,-560],[-405,-610],[-435,-650],[-475,-675]];
const junctionProgress=routeLength(mainPoints);
export const CAVE_ROUTES=[
  {name:"main",startProgress:0,points:mainPoints},
  {name:"west-branch",startProgress:junctionProgress,points:[[-480,-500],[-465,-545],[-475,-590],[-515,-635]]},
  {name:"east-branch",startProgress:junctionProgress,points:[[-445,-530],[-390,-535],[-345,-565],[-315,-615],[-300,-665]]}
];
export function caveCarveInfluence(x,z){
  let influence=0;
  for(const route of CAVE_ROUTES){
    for(let i=0;i<route.points.length-1;i++){
      const [ax,az]=route.points[i],[bx,bz]=route.points[i+1];
      const vx=bx-ax,vz=bz-az,length=Math.hypot(vx,vz);
      const t=clamp(((x-ax)*vx+(z-az)*vz)/(length*length),0,1);
      const distanceToSegment=Math.hypot(x-(ax+vx*t),z-(az+vz*t));
      influence=Math.max(influence,1-smooth(18,39,distanceToSegment));
    }
  }
  const chamberDistance=Math.hypot((x+455)*.92,(z+520)*1.08);
  const deepChamberDistance=Math.hypot((x+405)*.92,(z+560)*1.08);
  const innerSanctumDistance=Math.hypot((x+475)*.92,(z+675)*1.08);
  return Math.max(influence,smooth(88,54,chamberDistance)*.92,smooth(78,48,deepChamberDistance)*.95,smooth(70,45,innerSanctumDistance)*.96);
}
export function caveProgressAt(x,z){
  let nearestDistance=Infinity,nearestProgress=0;
  for(const route of CAVE_ROUTES){
    let travelled=0;
    for(let i=0;i<route.points.length-1;i++){
      const [ax,az]=route.points[i],[bx,bz]=route.points[i+1];
      const vx=bx-ax,vz=bz-az,length=Math.hypot(vx,vz);
      const t=clamp(((x-ax)*vx+(z-az)*vz)/(length*length),0,1);
      const distanceToSegment=Math.hypot(x-(ax+vx*t),z-(az+vz*t));
      if(distanceToSegment<nearestDistance){
        nearestDistance=distanceToSegment;
        nearestProgress=route.startProgress+travelled+length*t;
      }
      travelled+=length;
    }
  }
  const chamberDistance=Math.hypot((x+455)*.92,(z+520)*1.08);
  return chamberDistance<54?Math.max(nearestProgress,junctionProgress):nearestProgress;
}
export function caveFloorAt(x,z){
  const descent=smooth(0,160,caveProgressAt(x,z));
  return 76.5+(39-76.5)*descent+Math.sin(x*.025)*Math.cos(z*.021);
}
export function blendCaveFloor(baseHeight,x,z){
  const influence=caveCarveInfluence(x,z);
  return baseHeight+(caveFloorAt(x,z)-baseHeight)*influence;
}
