// One pass computes all three framing masks; no image copies or RGB changes.
export function scanFrame(bytes,width,height){
 let l=width,t=height,r=-1,b=-1,vl=width,vt=height,vr=-1,vb=-1,opaqueBlack=0;
 const cols=new Int32Array(width),rows=new Int32Array(height);
 for(let y=0,i=0;y<height;y++)for(let x=0;x<width;x++,i+=4){
  if(bytes[i+3]>0){if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;}
  if(bytes[i+3]>=250&&Math.max(bytes[i],bytes[i+1],bytes[i+2])<12)opaqueBlack++;
  if(Math.max(bytes[i],bytes[i+1],bytes[i+2])*bytes[i+3]>=3060){
   cols[x]++;rows[y]++;if(x<vl)vl=x;if(x>vr)vr=x;if(y<vt)vt=y;if(y>vb)vb=y;
  }
 }
 const box=(l,t,r,b)=>r>=l?{x:l,y:t,width:r-l+1,height:b-t+1}:null;
 let dl=0,dr=width-1,dt=0,db=height-1;const minCol=Math.max(2,Math.round(height*.06)),minRow=Math.max(2,Math.round(width*.06));
 while(dl<width&&cols[dl]<minCol)dl++;while(dr>=dl&&cols[dr]<minCol)dr--;while(dt<height&&rows[dt]<minRow)dt++;while(db>=dt&&rows[db]<minRow)db--;
 return {alpha:box(l,t,r,b),visible:box(vl,vt,vr,vb),dense:dr>=dl&&db>=dt?box(dl,dt,dr,db):null,opaqueBlackFraction:opaqueBlack/(width*height)};
}
