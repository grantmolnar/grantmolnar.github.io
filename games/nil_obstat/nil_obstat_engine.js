'use strict';
// The same rules run in the game and in the optional crossing worker.
// Keep the factory self-contained so a file:// page can use a Blob worker.
function makeRules(){
// Coordinates in the masonry and in Echidna's carried frame.
// t is a heading mod 36. b is the signed turn still working its way down the tail.
const L=20, DY=.625, delta=Math.PI/18, count=36;
const cardinal='EWNS', twists='PM', plain='EWNSPM';
const alphabet='EWNSPMabcdefgh';
const moves={E:[1,0,0],W:[-1,0,0],N:[0,1,0],S:[0,-1,0],P:[0,0,1],M:[0,0,-1]};
const parts={};
for(let i=0;i<8;i++){
 let code=alphabet[6+i],first=cardinal[i>>1],second=twists[i%2];
 moves[code]=[moves[first][0],moves[first][1],moves[second][2]];
 parts[code]=first+second
}
const pair=(a,b)=>alphabet[6+2*cardinal.indexOf(a)+twists.indexOf(b)];
function act([x,v,t,b],c,f=1){
 const [dx,dy,d]=moves[c];
 // Interpolate the signed angle before wrapping. A step with no turn lets
 // the last bend propagate out of the tail.
 return [x+dx*f,v+dy*f,f===1?(t+d+count)%count:t+d*f,b+(d-b)*f];
}
const id=([x,v,t,b])=>((x*65536+v)*36+t)*3+b+1;
const xs=[1.23,.59,0,-.85,-1.68,-2.56,-3.34,-4.02],
      ys=[0,0,0,.095,.065,-.10,-.13,.018],
      widths=[.435,.60,.38,.405,.354,.275,.20,.10];
// A node turns later the farther it is from the waist. The edges of each
// link are the external common tangents of its two circles.
function figure(angle,bend){
 const spine=[];
 let X=0,Y=0;
 for(let j=0;j<xs.length;j++){
   const dir=angle-(j<=2?0:(j-2)*.235*delta*bend);
   let u=xs[j],v=ys[j];
   if(j>2){u-=xs[j-1];v-=ys[j-1]}
   X=(j>2?X:0)+u*Math.cos(dir)-v*Math.sin(dir);
   Y=(j>2?Y:0)+u*Math.sin(dir)+v*Math.cos(dir);
   spine.push({x:X,y:Y,r:widths[j]});
 }
 return spine;
}
function prism(x0,x1,y0,y1,a=0,b=a,kind='pier'){
  return {x0,x1,y0,y1,a,b,kind,xy:[x0,y0,x1,y0+a*(x1-x0),x1,y1+b*(x1-x0),x0,y1]};
}
function slit(x,y,w,g,m,D=4){
  return [prism(x-w/2,x+w/2,-D,y-g-m*w/2,0,m),
          prism(x-w/2,x+w/2,y+g-m*w/2,D,m,0)];
}
function throat(x,y,d,w,g,m,D){
  return [-1,1].flatMap(k=>slit(x+d*k,y+d*k*m,w,g,m,D));
}
function room(params,mode=0){
 const {s,loop,start}=params, shear=(params.m??1)/L;
 const H=params.h||5.5,B=params.b||10.5;
 function pose([x,v,t,b]){return [x,v*DY+s*x+shear*x*x/2,s+shear*(mode===1?start[0]:x),t*delta,b]}
 const blocks=params.stones.slice();
 if(!loop)blocks.push(prism(-B-8,-B,-H,H,0,0,'end'),prism(B,B+8,-H,H,0,0,'end'));
 const cache=new Map();
 function stones(x){
   const k=loop?Math.round(x/L):0;
   if(cache.has(k))return cache.get(k);
   let set=[];
   for(let i=loop?k-1:0;i<=(loop?k+1:0);i++)for(const a of blocks){
     set.push({...a,xy:a.xy.map((q,j)=>j%2?q:q+i*L),x0:a.x0+i*L,x1:a.x1+i*L})
   }
   for(let i=-16;i<16;i+=4){
     const X=k*L+i;
     set.push(prism(X,X+4,-H-20,-H,0,0,'floor'),prism(X,X+4,H,H+20,0,0,'top'))
   }
   cache.set(k,set);return set;
 }
 const figures=new Map();
 function shape(t,b){
   const code=(t+3)*16+b;
   if(!Number.isInteger(t)||!Number.isInteger(b))return figure(t*delta,b);
   if(!figures.has(code))figures.set(code,figure(t*delta,b));
   return figures.get(code)
 }
 // Distance from a convex stone to a chain of tapered links in the
 // transported frame. Outside contact, a closest pair is either on a
 // stone edge and an end circle, or on a stone vertex and a link.
 const gateIndex=blocks.findIndex(x=>x.kind==='gate');
 function pressure(state){
   const [U,V,r]=params.plate,[x,y,f]=pose(state);
   const u=U-x,v=V-y-f*u;
   const depth=r-pointGap(shape(state[2],state[3]),u,v);
   return {u,v,r,depth,open:depth>1e-7}
 }
 // A gate can never intersect Echidna when the pressure stone is free.
 // Positive clearance from the gate OR positive plate overlap suffices.
 // The maximum is continuous through the moment of release. Use it in
 // the same adaptive swept test as every other stone in the chamber.
 function gap(state,contact=null,only=null){
   if(gateIndex<0||only!==null)return stoneGap(state,contact,only);
   let clear=stoneGap(state,contact);
   if(clear<=0&&!contact)return clear;
   const amount=pressure(state).depth;
   if(amount>=clear)return clear;
   let sample=contact?{}:null;
   let free=Math.max(amount,stoneGap(state,sample,gateIndex));
   if(contact&&free<clear)Object.assign(contact,sample,{pressure:amount});
   return Math.min(clear,free)
 }
 function stoneGap(state,contact=null,only=null){
  let [x,y,f,angle,bend]=pose(state);
  const spine=shape(state[2],bend);
  let ans=2;
  let left=2,right=-2,base=2,top=-2;
  for(let p of spine){
    left=Math.min(left,p.x-p.r);right=Math.max(right,p.x+p.r);
    base=Math.min(base,p.y-p.r);top=Math.max(top,p.y+p.r)
  }
  let msg=contact;
  const masonry=stones(x);
  for(const wall of only===null?masonry:[masonry[only]]){
   if(only===null&&wall.kind==="gate")continue;
   let x0=wall.x0-x,x1=wall.x1-x;
   if(x0>=right+ans||x1<=left-ans)continue;
   const z=wall.xy;
   const y0=z[1]-y-x0*f,y1=z[3]-y-x1*f,y2=z[5]-y-x1*f,y3=z[7]-y-x0*f;
   if(Math.min(y0,y1)>=top+ans||Math.max(y2,y3)<=base-ans)continue;
   let q=[x0,y0,x1,y1,x1,y2,x0,y3];
   // A low lintel clears every link behind the waist.
   const len=wall.kind==="arch"?3:spine.length;
   for(let i=0;i<len;i++){
     const p=spine[i],a=i+1<len?spine[i+1]:p;
     if(Math.min(p.x-p.r,a.x-a.r)>=x1+ans||Math.max(p.x+p.r,a.x+a.r)<=x0-ans||
        Math.min(p.y-p.r,a.y-a.r)>=Math.max(y2,y3)+ans||Math.max(p.y+p.r,a.y+a.r)<=Math.min(y0,y1)-ans)continue;
     const dx=a.x-p.x,dy=a.y-p.y,dr=a.r-p.r,D=dx*dx+dy*dy;
     const root=D?Math.sqrt(D-dr*dr):1;
     let inside=true;
     for(let j=0;j<8;j+=2){
       const u=q[j],v=q[j+1],ex=q[(j+2)%8]-u,ey=q[(j+3)%8]-v;
       const rx=u-p.x,ry=v-p.y;
       if(ex*ry-ey*rx>0)inside=false;
       let t=Math.max(0,Math.min(1,-(ex*rx+ey*ry)/(ex*ex+ey*ey)));
       let U=u+t*ex,V=v+t*ey;
       let g=Math.sqrt((U-p.x)**2+(V-p.y)**2)-p.r;
       if(g<ans){
        ans=g;if(msg)Object.assign(msg,{x:U,y:V,wall,part:i})
       }
       if(D){
        // Vertex to link, minimizing distance minus interpolated radius.
        const k=(rx*dx+ry*dy+dr*Math.abs(rx*dy-ry*dx)/root)/D;
        if(k>0&&k<1){
          g=Math.sqrt((rx-k*dx)**2+(ry-k*dy)**2)-p.r-k*dr;
          if(g<ans){ans=g;if(msg)Object.assign(msg,{x:u,y:v,wall,part:i+k})}
        }
        const det=dx*ey-dy*ex;
        if(det!==0){
         const l=(rx*ey-ry*ex)/det,h=(rx*dy-ry*dx)/det;
         if(l>0&&l<1&&h>0&&h<1&&ans>0){
           ans=-.001;if(msg)Object.assign(msg,{x:u+ex*h,y:v+ey*h,wall,part:i+l})
         }
        }
       }
       if(!msg&&ans<=0)return ans
     }
     if(inside&&ans>0){ans=-p.r;if(msg)Object.assign(msg,{x:p.x,y:p.y,wall,part:i})}
     if(!msg&&ans<=0)return ans;
   }
  }
  return ans
 }
 const byPose=new Map();
 function rest(a){
   let n=id(a);
   if(!byPose.has(n))byPose.set(n,gap(a));
   return byPose.get(n)
 }
 function allow(a,c){
   const end=act(a,c),endGap=rest(end);
   if(endGap<=1e-7)return false;
   const [X,V,T]=moves[c];
   // Bound relative speed by the speed of relevant stone points and the
   // largest possible speed of a link endpoint. Test the whole swept body.
   // Stone points farther horizontally than 6.2 plus plate radius cannot cross the body
   // (even with a pressure disk) within one step. In mode 1 the angle
   // stays fixed but the waist follows the same curve.
   const reach=mode===1?Math.abs(a[0]-start[0])+1:6.2+(params.plate?.[2]||0);
   let speed=Math.abs(X)*Math.hypot(1,reach*shear)+Math.abs(V)*DY;
   const db=T-a[3];
   let rate=0;
   for(let i=1;i<=5;i++)rate+=Math.abs(T-.235*i*db)*.91;
   speed+=Math.max(rate,1.24*Math.abs(T))*delta;
   if(endGap+rest(a)>speed+2e-7)return true;
   return clear(.5,.5,0);
   function clear(t,h,n){
     const g=gap(act(a,c,t));
     if(g<=1e-7)return false;
     if(g>h*speed+1e-7)return true;
     if(n===16)return false;
     return clear(t-h/2,h/2,n+1)&&clear(t+h/2,h/2,n+1);
   }
 }
function pointGap(body,u,v){
 let best=Infinity;
 for(let i=0;i<body.length;i++){
  const a=body[i],b=body[i+1],rx=u-a.x,ry=v-a.y;
  best=Math.min(best,Math.sqrt(rx*rx+ry*ry)-a.r);
  if(!b)break;
  // A tapered link is the convex hull of two disks. Minimise the
  // distance to each interpolated centre less its radius.
  const dx=b.x-a.x,dy=b.y-a.y,dr=b.r-a.r,H=dx*dx+dy*dy;
  const k=(rx*dx+ry*dy+dr*Math.abs(rx*dy-ry*dx)/Math.sqrt(H-dr*dr))/H;
  if(k>0&&k<1)best=Math.min(best,Math.sqrt((rx-k*dx)**2+(ry-k*dy)**2)-a.r-k*dr)
 }
 return best
}
function goalInfo(z){
 if(params.r){
   const near=[{},{}];
   const gaps=near.map((c,i)=>gap(z,c,i));
   const lit=gaps.map(d=>d<=2*params.r);
   return {gaps,near,lit,ok:lit.every(Boolean)}
 }
 const [x,y]=pose(z);
 return {ok:x===0&&Math.abs(y)<1e-6}
}
function won(a){return goalInfo(a).ok}
 return {start,gap,rest,allow,won,goalInfo,pose,pressure,gateIndex,pointGap,blocks:stones(0),H,B,loop,params,shape}
}

// The Ferry • deterministic sampling and exact verification.
function die(seed){
 let v=seed|0;
 return ()=>{
   v|=0;v=v+0x6d2b79f5|0;
   let t=Math.imul(v^v>>>15,1|v);
   t=t+Math.imul(t^t>>>7,61|t)^t;
   return ((t^t>>>14)>>>0)/4294967296
 }
}
function graph(p,limit=1500) {
 const w=room(p),q=[],byId=new Map(),goals=[];
 if(w.rest(w.start)<.014||w.won(w.start))return null;
 function add(z){
   const k=id(z),known=byId.get(k);if(known)return known;
   const n={k,z,prev:[],next:[],ok:w.won(z),d:Infinity,e:Infinity};
   q.push(n);byId.set(k,n);
   if(n.ok)goals.push(n);
   return n
 }
 add(w.start);
 // Resolve ordinary moves first. If they cannot reach a goal we can
 // discard this candidate without testing eight simultaneous moves per state.
 function expand(n,choices){
   if(n.ok)return true;
   for(const c of choices){
     if(!w.allow(n.z,c))continue;
     const child=add(act(n.z,c));
     if(q.length>limit)return false;
     n.next.push([child,c]);child.prev.push([n,c])
   }
   return true
 }
 for(const n of q)if(!expand(n,plain))return null;
 if(!goals.length)return null;
 const ordinary=q.length,pairs=alphabet.slice(plain.length);
 for(let i=0;i<q.length;i++)if(!expand(q[i],i<ordinary?pairs:alphabet))return null;
 for(const f of ['d','e']){
   const work=goals.slice();
   for(const n of goals)n[f]=0;
   for(const n of work)for(const [b,c] of n.prev)if(!Number.isFinite(b[f])&&(f==='e'||plain.includes(c))){
     b[f]=n[f]+1;work.push(b)
   }
 }
 return {w,q,goals}
}
function reaches(g,pass){
 const waiting=[g.q[0]],seen=new Set(waiting);
 for(const z of waiting)for(const [n,c] of z.next){
   if(seen.has(n)||!Number.isFinite(n.e)||!pass(z.z,c,n.z))continue;
   if(n.ok)return true;
   seen.add(n);waiting.push(n)
 }
 return false
}
function check(p,limit=1500,debug=false){
 const g=graph(p,limit);if(!g)return null;
 const a=g.q[0],{d,e}=a;
 if(!Number.isFinite(d)||d<10||d>27||e<7||d<Math.abs(p.start[0])+Math.abs(p.start[1])+3)return null;
 const f=room(p,1);
 if(reaches(g,(z,c)=>f.allow(z,c)))return null;
 const either=reaches(g,(z,c)=>moves[c][2]===0);
 if(either)return null;
 const both=!reaches(g,(z,c)=>moves[c][2]!==-1)&&!reaches(g,(z,c)=>moves[c][2]!==1);
 // Family constraints are imposed on the complete graph, Pair included.
 if(p.family===1&&(!both||!narCheck(g,p)))return null;
 if(p.family===4){
   const x=p.start[0],side=Math.sign(x);
   if(reaches(g,(z,c,m)=>m[0]*side<=Math.abs(x)+1))return null;
   if(!reaches(g,(z,c,m)=>m[0]*side>=0))return null
 }
 if(p.family===5&&!handOK(g))return null;
 const updown=!reaches(g,(z,c)=>moves[c][1]!==-1)&&!reaches(g,(z,c)=>moves[c][1]!==1);
 const cross=!reaches(g,(z,c)=>moves[c][0]!==-1)&&!reaches(g,(z,c)=>moves[c][0]!==1);
 const arch=p.stones.some(s=>s.kind==='arch');
 let essential=false;
 if(arch){
   const solid=room({...p,stones:p.stones.map(s=>s.kind==='arch'?{...s,kind:'pier'}:s)});
   essential=solid.rest(p.start)<=1e-7||!reaches(g,(z,c)=>solid.allow(z,c))
 }
 if(!debug&&!both&&!updown&&!cross&&!essential&&!p.plate)return null;
 const hints=[];
 let stuck=0;
 for(const n of g.q){
   if(n.ok)continue;
   if(!Number.isFinite(n.e)){stuck++;continue}
   const c=n.next.find(([m,c])=>Number.isFinite(n.d)?plain.includes(c)&&m.d===n.d-1:m.e===n.e-1);
   n.hint=c;
   hints.push([n.k,c[1]])
 }
 if(stuck>g.q.length*.10)return null;
 let route='',z=a,branches=0;
 while(!z.ok){
   if(z.next.filter(([t,c])=>plain.includes(c)&&t.d<Infinity).length>1)branches++;
   route+=z.hint[1];z=z.hint[0]
 }
 return {p,hints,route,d,e,n:g.q.length,stuck,branches,both,updown,cross,essential}
}

// A slot behind the start and two successive low spans. The bow has
// to thread both gaps. The steering sweep has to go under both spans.
function narrow(rand,right){
 const channels=[
  [-1,-2,-3.054,0.063,0.54,1.044,-0.599,-1.241,-0.553,0.691,1.113,0.068,1.342,1.387,0.668,1.141,-0.148],
  [1,-2,-3.169,0.436,0.64,1.165,0.681,-1.296,0.28,0.579,1.064,0.45,1.29,-0.502,0.561,1.043,0.596],
  [-1,-1,-2.922,-0.021,0.506,1.014,-0.362,-1.402,-0.463,0.651,1.101,0.092,1.213,1.087,0.692,1.094,0.412],
  [0,-3,-2.917,0.548,0.514,1.164,0.319,-1.392,0.458,0.569,1.06,0.798,1.216,-0.388,0.583,1.0,0.906],
  [1,-3,-3.123,-0.004,0.508,1.024,-0.415,-1.435,0.544,0.59,1.062,0.21,1.073,-0.159,0.669,0.961,0.432],
  [1,-2,-2.909,0.016,0.538,1.111,0.252,-1.25,0.468,0.617,1.043,0.509,1.363,-0.679,0.594,0.973,0.59],
  [0,-3,-3.009,0.039,0.535,1.06,0.636,-1.374,-0.22,0.627,1.014,-0.392,1.366,1.089,0.614,0.964,0.875],
  [0,-2,-2.895,0.392,0.641,1.018,0.972,-1.292,0.295,0.582,0.992,0.131,1.348,-0.356,0.649,0.984,0.801],
  [0,-1,-2.916,0.362,0.576,1.103,0.806,-1.229,0.174,0.677,0.939,0.572,1.316,-0.271,0.628,1.165,0.458],
  [-1,-2,-3.095,0.093,0.577,1.044,-0.596,-1.232,-0.602,0.597,0.973,-0.438,1.228,1.319,0.567,1.032,0.218],
  [-1,-2,-3.046,0.22,0.572,1.07,-0.282,-1.224,-0.608,0.684,1.104,0.222,1.352,1.071,0.602,1.163,0.38],
  [1,-3,-2.897,-0.244,0.492,1.122,-0.216,-1.244,0.462,0.687,0.964,0.235,1.378,-0.523,0.561,0.963,-0.301],
  [0,-1,-3.068,0.077,0.535,1.016,-0.094,-1.244,-0.524,0.709,1.073,-0.549,1.246,0.932,0.65,1.085,0.512],
  [1,-2,-3.035,0.228,0.54,1.091,0.92,-1.399,0.586,0.575,1.05,-0.046,1.234,-0.502,0.691,1.068,0.707],
  [-1,-2,-2.927,0.54,0.507,1.123,0.413,-1.414,0.64,0.677,0.957,-0.359,1.354,-0.555,0.557,1.172,0.18]
 ];
 const jitter=x=>(2*rand()-1)*x;
 const a=channels[Math.floor(rand()*channels.length)],v=a[0],t=a[1],s=.25+jitter(.09),stones=[];
 function slot(x,y,w,h,m,green){
   const pair=slit(x,y+x*(s-.25),w,h,m+s-.25,5.5);
   if(green)pair[1].kind='arch';
   stones.push(...pair)
 }
 slot(-6.85,.462+v*.625-.325*t,.72,.845,.08+t*.17,false);
 for(let i=2;i<17;i+=5){
   const f=i===2?.55:i===7?.65:1;
   slot(a[i]+jitter(.06*f),a[i+1]+jitter(.06*f),a[i+2]+jitter(.039*f),
        a[i+3]+jitter(.037*f),a[i+4]+jitter(.105*f),i<12)
 }
 const p={s,m:2,stones,start:[-5,v,(t+36)%36,0],nar:true};
 return right?p:mirror(p)
}
// Fill each arch in isolation. A winning route must contain a resting
// position where the sweep would penetrate that fill by at least .033.
// This excludes moves that barely graze a rail between visible positions.
function narCheck(g,p){
 const arches=p.stones.filter(b=>b.kind==='arch');
 return arches.length===2&&arches.every(arch=>{
   const fill=room({...p,stones:[{...arch,kind:'pier'}]});
   return fill.rest(p.start)>=.014&&!reaches(g,(z,c,m)=>fill.rest(m)>-.033)
 })
}

function bend(rand,right){
 const r=x=>x*(2*rand()-1),pick=a=>a[Math.floor(a.length*rand())],h=3.7,b=9.6;
 const d=pick([2,2,2,1]),v=pick([4,5,5]),t=pick([-2,-1,0,1]),s=.14+.1*d+r(.05);
 const x=-d-.48+r(.38),y=.965+r(.088),w=.48+r(.08),m=r(.035);
 const stones=[prism(-b,1.94,-h,-.968+r(.14),0,0,'bar'),prism(x,2.46,y,y+w,m,m,'bar'),prism(2.46,3.08,-h,h)];
 const p={start:[-d,v,(t+36)%36,0],m:2,b,h,s,stones};
 return right?p:mirror(p)
}
// The end of the quay abuts the wall. Vary the free end alone.
function tuneBend(p,j){
 const [bank,quay]=p.stones;
 const rise=j(.042),tip=j(.19),right=p.start[0]<0;
 p.stones[0]=prism(bank.x0,bank.x1,bank.y0,bank.y1+j(.045),0,0,'bar');
 p.stones[1]=prism(quay.x0+(right?tip:0),quay.x1+(right?0:tip),quay.y0+rise,quay.y1+rise,quay.a,quay.b,'bar');
 return p
}

// Reverse through the grate. The longest reach goes first. The hull must
// take over the blue stone after the oar has run out on the far side.
function hand(rand,right){
 const seeds=right?[8,21,46,271,453,634,651,760,813,834,926,984,1258,1265,1291,1518,1552,1681,1707,1820,1943,2032,2094,2115,2263,2432,2502,2523,2590,2600,2639,2671,2759,2836,2883,2892,2943,2971,2999,3030,3106,3192,3224,3299,3345,3402,3442,3588,3864,4009,4126,4134,4251,4457,4484,4486,4536,4612,4693,4736,4823,4910,4919,4922,4949]:[25,28,46,54,213,271,489,547,582,612,651,694,760,813,834,926,984,1009,1093,1118,1169,1254,1258,1432,1518,1552,1556,1702,1766,1813,1820,2132,2144,2237,2312,2322,2323,2432,2499,2502,2543,2591,2600,2639,2671,2808,2817,2839,2971,3027,3048,3054,3076,3240,3345,3402,3485,3508,3519,3544,3588,3611,3633,3653,3794,3852,3864,4009,4016,4126,4134,4246,4251,4409,4434,4457,4484,4486,4612,4644,4782];
 const roll=die(seeds[Math.floor(rand()*seeds.length)]);
 const dir=right?1:-1,pick=a=>a[Math.floor(roll()*a.length)],r=x=>x*(rand()*2-1);
 const v=pick([-2,-1,0,1,2]),t=pick([-3,-2,-1,0,1,2,3]),k=pick([-2,-1,0,1,2]),k2=pick([-2,-1,0,1,2]),k3=pick([-1,0,1]);
 const m=pick([-.4,0,.4,.8]),m2=pick([-.4,0,.4,.8]),m3=pick([-.4,0,.4,.8]),y=pick([-.96,-.73,-.53,-.27,-.02]);
 const off=r(.075),s=.35+off,stones=[];
 function slot(x,y,w,h,m,gate=false){
   const [a,b]=slit(dir*x,y+off*x+r(.064),w+r(.03),h+r(.046),dir*(m+off+r(.068)),4.75);
   stones.push(a,b);
   if(gate)stones.push(prism(a.x0,a.x1,a.y1,b.y0,a.b,b.a,'gate'))
 }
 const a=-4.36+r(.047),b=-1.085+r(.028);
 slot(-7.84,.625*v+.294-.145*t,.64,.90,-.35+.175*t);
 slot(a,a*(.35+.05*a)+k*.47,.58,1.08,m);
 slot(b,b*(.35+.05*b)+k2*.45,.48,1.25,m2,true);
 slot(1.53+r(.038),.652+k3*.56,.58,.88,m3);
 const x=-2.36+r(.03);
 return {m:2,h:4.75,b:9.3,s:dir*s,start:[-7*dir,v,(dir<0?36-t:18+t)%36,0],stones,plate:[x*dir,y+x*off+r(.071),.83+r(.027)]}
}
// Each move changes x by at most one. Every winning route necessarily
// visits all four columns. Verify every viable state, including Pair.
function handOK(g){
 const w=g.w,side=Math.sign(w.start[0]),gate=w.params.stones[w.gateIndex];
 const [x,y,r]=w.params.plate;
 if(w.pressure(w.start).open||Math.min(Math.abs(x-gate.x0),Math.abs(x-gate.x1))<r+.05)return false;
 for(const {z,e} of g.q){
   const d=z[0]*side;
   if(!Number.isFinite(e)||d<1||d>4)continue;
   if(w.gap(z,null,w.gateIndex)>=-.00001)return false;
   if(d===1||d===4){
     const {u,v}=w.pressure(z),body=w.shape(z[2],z[3]);
     if(w.pointGap(d===4?body.slice(0,3):body.slice(2),u,v)<r+.001)return false
   }
 }
 return true
}

// A narrow approach, a lifting stone, a barred channel and a final slit.
// The stone lies on the approach side and must be held by the sweep.
// Each setting selects starting height and heading, the offsets and
// slopes of three slots, the low arch if any, and the height of the stone.
function funGate(rand,right=rand()<.5){
 const cfgs=[
  [-2,-2,1,0,0,0.8,0,0.4,-1,-0.45],
  [-1,1,1,0,0,0.8,0.4,0.8,-1,-0.5],
  [-1,-3,-2,0,-1,0.8,0,-0.4,-1,-0.87],
  [1,3,0,1,-2,-0.4,0.4,0.4,-1,0.21],
  [1,-1,-2,-1,-2,-0.4,0.8,0,-1,-0.76],
  [-1,3,1,-1,-1,0.8,0.4,0,-1,-0.33],
  [-1,2,-2,1,1,0.8,0.8,0.8,-1,-1.03],
  [-2,1,1,0,-2,0.8,0,0,-1,0.02],
  [-1,-3,1,-1,-2,0.4,0,0.4,1,-0.29],
  [0,2,1,-1,-2,0.8,-0.4,-0.4,-1,0.24],
  [-1,3,1,2,-2,0.4,-0.4,0.4,-1,0.84],
  [-1,2,0,2,-1,0.4,0,-0.4,-1,0.22],
  [0,-1,1,-1,-1,-0.4,0.8,0.8,-1,-0.47],
  [-2,-2,1,0,-1,0.4,-0.4,-0.4,-1,0.1],
  [0,0,-2,-1,-2,0.8,0.8,-0.4,-1,-0.4],
  [-2,-1,1,1,0,0,0.8,0.4,-1,0.13],
  [-1,-2,-2,0,0,0.8,0.8,0.8,-1,-0.58],
  [1,-1,-1,1,1,0,-0.4,0.4,-1,-0.44],
  [-1,-1,1,2,1,0.8,0.4,0.8,0,0.14]
 ];
 const options=right?[0,1,2,3,4,5,6,7,8,10,11,12,13,14,15,17,18]:[1,2,6,7,8,9,10,11,13,15,16];
 const r=x=>x*(2*rand()-1),i=options[Math.floor(rand()*options.length)];
 const [v,t,k,k2,k3,m,m2,m3,j,y]=cfgs[i];
 const dir=right?1:-1,off=r(.073),s=.3+off;
 const stones=[];
 function slot(x,y,w,h,m,arch=-1,gate=false){
   const q=slit(dir*x,y+off*x,w,h,dir*(m+off),5.5);
   if(arch>=0)q[arch].kind='arch';
   stones.push(...q);
   const [a,b]=q;
   if(gate)stones.push(prism(a.x0,a.x1,a.y1,b.y0,a.b,b.a,'gate'))
 }
 const a=-3.76,b=-1.22;
 slot(-7.9,.625*v+.57-.325*t+r(.09),.8,.93+r(.065),.11+.17*t+r(.09));
 slot(a+r(.029),a*(.3+.05*a)+k*.42+r(.082),.52+r(.04),1.19+r(.054),m+r(.115),j);
 slot(b+r(.032),b*(.3+.05*b)+k2*.42+r(.074),.52+r(.04),1.35+r(.095),m2+r(.123),-1,true);
 slot(1.39+r(.052),.514+k3*.45+r(.102),.59+r(.054),1.11+r(.076),m3+r(.123));
 const edge=dir===1?-7.28:4.32;
 stones.push(prism(edge,edge+2.96,(v===2||t===4?2.6:1.97)+edge*dir*off,5.5,dir*off,0,'bar'));
 const x=-2.5+r(.091);
 return {m:2,s:dir*s,start:[-6*dir,v,(dir<0?18-t:36+t)%36,0],stones,plate:[x*dir,y+r(.135)+x*off,.79+r(.047)]}
}

function backwater(rand,right){
 const pick=a=>a[Math.floor(rand()*a.length)],j=x=>(rand()*2-1)*x;
 const dir=right?1:-1, s=.285+j(.095),d=pick([4,5,6]),v=pick([-1,0,1]),t=pick([-2,-1,0,1,2]);
 const start=[-d,v,t+18,0],x=-d+2.24+j(.4);
 const f=s-.1*d, angle=f+t*.175;
 const center=v*.625-s*d+.05*d*d+(x+d)*angle;
 const y=pick([-.9,-.55,0,.55,.9,1.28]);
 const h=3.6;
 const stones=[...slit(x,center+j(.32),.58+j(.1),.925+j(.15),angle+j(.33),h),
  ...slit(1.45+j(.3),y+s*1.45,.58+j(.1),.84+j(.115),s+.05+j(.5),h)];
 if(rand()<.55)stones.push(prism(3.3,3.85,1.28+j(.92),h));
 const p={m:2,s,start,stones,h,b:d+2.2};
 return right?p:mirror(p)
}
function mirror(p){
 const [x,v,t]=p.start;
 return {...p,s:-p.s,start:[-x,v,(54-t)%36,0],stones:p.stones.map(b=>prism(-b.x1,-b.x0,b.xy[3],b.xy[5],-b.a,-b.b,b.kind)),...(p.plate?{plate:[-p.plate[0],p.plate[1],p.plate[2]]}:{})}
}
function spawn(rand,i){
 const k=i>>1,build=[backwater,narrow,spit,funGate,bend,hand][k];
 const p=build(rand,i%2===0);
 p.family=k;
 return p
}
function spit(rand,right){
 const r=x=>x*(2*rand()-1),pick=a=>a[Math.floor(a.length*rand())],h=4.15,b=9.7;
 const v=pick([4,5]),t=pick([-1,0,1,2]),s=.247+r(.064);
 const x=.8+r(.6),y=1.05+r(.2),w=.52+r(.08),end=3+r(.73);
 const stones=[prism(-b,-2.35,y,y+w,0,0,'bar'),prism(-2.35,x,y,y+w,0,0,'arch'),prism(end,end+.74,-h,h)];
 const T=v*.625-5*s+1.25-.32*t+.56;
 stones.push(prism(-7.52,-6.88,y+w,Math.min(h,Math.max(y+w+.18,T-.88)),0,0));
 if(rand()<.75)stones.push(prism(.77,end,-h,-.82+r(.55),0,0,'bar'));
 const p={start:[-5,v,(36+t)%36,0],m:2,b,h,s,stones};
 return right?p:mirror(p)
}

// Perturb a promising channel, keeping each pair of opposed piers and
// each moving grille aligned. Every draw is then checked from scratch.
function tune(p,k,r,scale){
 if(k===1)scale*=.52;
 const j=n=>n*scale*(r()*2-1);
 const H=p.h||5.5;
 p.s+=j(.019);
 if(r()<.31*scale)p.start[2]=(p.start[2]+(r()<.5?1:35))%36;
 if(k===4)return tuneBend(p,j);
 if(k===2){
   const rise=j(.112),tip=j(.195);
   p.stones=p.stones.map(a=>{
     if(a.kind==='arch'||(a.kind==='bar'&&a.y0>-2)){
       const l=a.kind==='arch'&&a.x0> -2?a.x0+tip:a.x0;
       const u=a.kind==='arch'&&a.x1< 2?a.x1+tip:a.x1;
       return prism(l,u,a.y0+rise,a.y1+rise,a.a,a.b,a.kind)
     }
     return a
   });
 }else{
   const col=new Map();
   p.stones=p.stones.map(a=>{
     if(!col.has(a.x0))col.set(a.x0,[j(.072),j(.096),j(.067),j(.055)]);
     const [dx,dy,da,g]=col.get(a.x0);
     const lo=a.y0===-H,hi=a.y1===H;
     const u=lo?-H:a.y0+dy+(hi?g:-g),v=hi?H:a.y1+dy+(lo?-g:g);
     return prism(a.x0+dx,a.x1+dx,u,v,lo?0:a.a+da,hi?0:a.b+da,a.kind)
   });
 }
 if(p.plate){p.plate[0]+=j(.06);p.plate[1]+=j(.14);p.plate[2]+=j(.048)}
 return p
}
function norm(route){
 return route.replace(/[WEMP]/g,c=>({W:'E',E:'W',P:'M',M:'P'})[c])
}
// A small, cheap test before exploring all reachable positions. Visit the
// candidates that invalidate the parent route first. Keep the rest in reserve.
function oldRouteWorks(p,route){
 const w=room(p);
 let z=p.start;
 for(const c of route){
   if(!w.allow(z,c))return false;
   z=act(z,c)
 }
 return w.won(z)
}
function* drawChannel(seed,k,back,recent=[]){
 const i=2*k+Number(back),r=die(seed),base=RANGES[i];
 const offset=Math.floor(r()*base.length);
 const tic=performance.now(),reserve=[];
 let searches=0;
 function tryRoom(p,anchor,attempt){
   searches++;
   const q=check(p,670);
   if(!q)return;
   if(attempt<base.length+3&&recent.some(c=>q.route===c||norm(q.route)===c))return;
   return {...q,seed,k,back,anchor,attempt,searches,ms:performance.now()-tic}
 }
 for(let attempt=0;attempt<4;attempt++){
   const j=(offset+attempt)%base.length,anchor=base[j];
   const p=tune(spawn(die(anchor),i),k,r,[1,.83,.58,.36][attempt]);
   if(p.stones.some(b=>b.y0+.05>=b.y1||b.xy[3]+.05>=b.xy[5]))continue;
   if(oldRouteWorks(p,TRACES[i][j])){reserve.push([p,anchor,attempt]);continue}
   const q=tryRoom(p,anchor,attempt);
   if(q)return q;
   yield
 }
 for(const a of reserve){
   const q=tryRoom(...a);
   if(q)return q;
   yield
 }
 for(let attempt=4;attempt<base.length+4;attempt++){
   const anchor=base[(offset+attempt)%base.length];
   const q=tryRoom(spawn(die(anchor),i),anchor,attempt);
   if(q)return q;
   yield
 }
 throw Error('No safe crossing')
}

// A worker can finish at once. A browser without workers gets a chance
// to paint the board between attempts at finding a suitable crossing.
function generate(...args){
 const task=drawChannel(...args);
 let step;
 do{step=task.next()}while(!step.done);
 return step.value
}

const RANGES=[[1809,1881,969,1331,2007,1778,1094,1857,1800,2112,1635,2166,2242,1119,2146,1052,1319,1040,1665,2253,1055,2426,913,2323,2191,1607,1577,1537,1366,2386],[2392,1367,1319,2242,1119,2426,1582,1536,913,1990,1259,2323,1577,1537,1542,1607,1061,1366,1083,1360,1146,2249,2420,1978,1506,1147,1238,1209,1347,2071],[0,42,134,17,14,301,352,266,18,178,238,270,315,182,81,126,20,151,116,421,250,457,112,1,291,13,165,49,261,23],[14,549,642,351,52,20,151,286,998,504,248,49,621,732,471,259,857,674,254,8,23,207,255,13,457],[1811,1640,1556,2126,1185,1577,1860,1972,1305,1551,1748,1466,1661,1086,1221,2161,1875,1775,1810,2048,1256,1839],[1185,1875,1811,1640,2208,1556,1860,1256,1972,1305,2115,1771,1551,1488,1466,1086,2161,1221,1775,1810,2048],[2317,2332,2376,2334,2414,2336,2394,2410,2329,2337,2390,2413,2318,2412,2342,2408,2385,2341,2371,2363,2416,2374,2373,2411,2400,2360,2347,2399,2391,2407],[2419,2398,2371,2322,2379,2346,2348,2359,2316,2376,2342,2357,2345,2329,2333,2336,2413,2405,2337,2330,2356,2355,2368,2314,2361,2422,2401,2374,2334,2341],[15,26,31,83,91,97,108,125,153,189,208,239,265,388,419,427,502,667,724,796,1508,1558,1570,1575,1610,1614,1638,1707,1730,1757],[26,31,37,114,153,189,239,265,427,617,629,667,739,791,796,828,926,1244,1322,1396,1398,1442,1500,1570,1618,1730,1995,2298,2301,2412],[4,5,6,8,9,13,14,17,18,19,21,22,23,25,27,30,31,32,35,36,38,42,43,45,46,53,54,55,56,60],[2,3,4,5,7,8,9,10,13,14,17,24,25,30,33,38,44,46,49,50,53,55,64,65,68,69,73,75,78,83]];
const TRACES=[["ENMMMEPSEMME","EPSPPEMEENMMN","EMMMEPSEME","EENMEMEPSE","ESPPPEEENE","EPEESEEMMN","ESPPEEEPEMN","SEEPPPEEPPSSPPNPPEPPPN","EENEEPPSSPPPNPPEPPN","NEEMMEMEES","ENMMMEMEMEPSME","EEPPEEPSPSPPNPPEPPN","ENEMMEMEMEPS","NEEMMEEPSE","EEPSEENMEMN","EEPPEEPSPPPPEPPEPPN","SEESPPPEEEMMN","EESPPEEEMNMMN","EENEPEEPSPWPPEPPPEPPN","PSEEEEEMMN","ESPPPEEEMN","ESPPPEEEMEMN","EESPPENPPPEPPEPPEPPN","EEPEEPSPSPPNPPEPPEPPN","ESEPPEPPEEMNMNE","ESEPPPEEPSPPNPPEPPEPPN","EEPEPPNEEPSPSPWNPEPPEPPN","EEEPNEPPSPPPEPPEPPN","SESEPPPPEEPPSNPPEPPPEPPN","ENEEPPESPPPPEPPEPPN"],["MSMWMWWPWN","MSWWWWPPPN","MSWSWMMWWWPPN","WNWPPWWPPWMS","WNWPPWWMSW","WSMMMWWWPNPPW","WSWMMMWWWPN","WNWPWPWWMS","WWSMMWNMMMWMMWMMWMMN","WNWPPPWPWMSW","SWWWWSWPPN","WWMWMWSMSMMNMMWMMWMMN","WWMWMMNWWMSMSMENMWMMWMMN","WWWMNMWMSMMMWMMWMMN","WPNWPWPWMSWSW","SWWMMMWMWMSMNMMWMMWMMN","MSWWMMWMWMSMSNMMWMMMWMMN","SWSWMMMMWWMMSNMMWMMMWMMN","WSWMMMWWWPNPPN","WSMMMWWWWPPN","WPNWWMWMSMSMMMWMMWMMN","WPPNWMWWWMS","WSWWMMMWNWW","WPNWWWSMSMSMMNMWMMMWMMN","WWPPNWMMWWMMW","WNWPWPPWPWMSPW","WSWSMMMWNMMMWMMMWMMWMMN","SWWSWMMNMMWMNMMWMMMWMMN","SWSWWMMMMMWMMMWMMMWMMN","WNPPWWPPWMSW"],["PNPEEEENMMMMMMESS","PNPPNEMMESEMEMMMMME","WPNEPPNEMMESEEMMMMMME","PNPPNEMMESEEMMMMMME","PNEEESEMMMME","PNPEEEEMMMMMMES","PNEEMSEEMMMMMME","PNEEMSEEMMMMMMME","EEPEENMMMMMMESS","PEEEENMMMMMMMESS","PEEEENMMMMMMESS","EPEEENMMMMMMMESS","EPEEENMMMMMMESS","PNPPNEENMEMEMMMMMMESS","PNEEMSEMEMMMMME","PNPEEEEMMMMMES","EPEPEEMNMMMMESS","EPEPEENMMMMMMMESS","PNPPNEEMPEEMMMMMMES","PNPPNEEMPEENMMMMMMMESS","EPEPEENMMMMMESS","EEPPEENMMMMMESS","WPNEPPNEMMESEMEMMMMME","WPNPEPNEMMESEMEMMMMME","PNPPNEMMESEEMMMMME","PNEEMEEMMMMES","PNEEMEEMMMES","EEPEENMMMMMESS","PNEEEEMMMMMMME","PEEEEMMMMMES"],["MNWWWSWPPPPW","MNWWWSWPPPPPW","MNMWWWWPPPPPPWS","MNMWWWWPPPPPWS","MNMWWWWNPPPPPPWSS","WMWMWWPNPPPPWSS","WMWMWWNPPPPPPPWSS","MWWWWNPPPPPPPWSS","WMWWWNPPPPPPPWSS","MNMMNWWPMWPWNPPPPPPPWSS","MWWWWNPPPPPPWSS","WWMWWNPPPPPWSS","MNMMNWWPMWPWNPPPPPPWSS","MNMMNWWPMWPWPPPPPWS","MNMMNWWPMWPWPPPPWS","MNWWPWWPPPWS","MWNWPSWWPPPPPPW","WMWMWWNPPPPPWSS","WMWWWNPPPPPPWSS","MNWWWWPPPPPPPW","MWWWWPPPPPWS","MWWWWPPPPWS","WWMWWNPPPPPPWSS","MNWWPWWPPPPWS","WWMMWWNPPPPPWSS"],["NEMEEMEEMSEMESSSSWPPW","MEEEEEMSEMSMESSSWPW","MEEEEMEMSEMSMSSMSMW","EMEEEESEMSMSMSMSMW","EEEEEMSEESSSSWPPW","MEEEMEEMESESSSWSPPPW","MEEMEEMEEMSMMESSWSMW","EMEEEESEMESSSSWW","EEEEEMSEESSSSWW","EMEEEMEEMESSSSWPW","EEEEMEEESSSWSPPPW","EMEEEMEEESSSSWW","EMEEEEMESESSSWSPPW","EEEEMEEMESSSSWW","EMEEEEEESSSSWW","EMEEEEMSEESSSWSW","MEEEEEMSEMESSSSWW","MEEEEEMSEESSSSWMW","MEEMEEEMEESSSWSPPW","MEEEEEMSMEESSSWSW","MEEEMEEMSEMESSSSWW","MEEEEEMMESMESSSSWW"],["WWPWWWSWWSSSSEMME","WPWWWWPSWPWSSSSEE","NWPWWPWWPSWPWSSSSEMME","WPWWWWPSWPSPWSSSEME","WPWWWWPWPSSPSPSPE","PWWWWPWPSWPSSPSPSPE","PWPWWWPWWPSPPWSSESPE","PWWPWWWPSWPWSSSSEE","WPWWWWSWPWSSSSEE","WWPWWWSWWSSSSEE","NWPWWPWWPSWWSSSSEME","NWPWWPWWPWSPWSSSSEME","WPWWWPWWPWSSSSEME","NWWWPWWPSWWSSSESE","WPWWWPWWWSSSSEE","WWWWPWWPWSSSSEE","WPWWWWPSWWSSSESE","WPWWWWWPWSSSSEE","WPWWWWPSWWSSSSEPE","WPWWPWWPWWSSSESMME","WPWWWWPSPWWSSSESE"],["PNPPNEEESEMEE","PNMEMEENEMEMMMSE","PNEEMESEEE","PNMEMEEMMEMEE","NEMEMEMEMEE","MSMMEEEEEMME","PNMEMEENEMEMMSME","MMSMEEEEEME","MSMEEPEEEEN","PENEESEMEE","PNPPNEEESEMEME","MSEMEPEEEEN","MEMEPEPNEEME","MSEMSEEPPEEEN","PNEMEEMEMEE","PNMEMEMEMEMEE","MENEENEEMSE","NEMEEMMEMEE","PNPPNEEEMEMEE","NEMEENEMEMMSME","MSMMEEEEEME","MEMEEPPNEEME","EEPPEPEEEN","PNPPNMEMENEMEMEMSE","MSEEPEEEPE","PNPPNEMEEMEEME","MESEEPEEPE","PNPPNEEEEMEME","PNPPNEMEEEMEE","PNPPNEEMEEMEE"],["PWMNPWWPSPWWW","PWWNWPSPWWW","MNWPWNWPSPWWW","MNWPWNWPWWSPW","MNMMWNWWSWWPPW","PWMNPWWNWWPPSW","PWNWNWWPPWPPSW","MNMMWNWWSWWPW","MNPWPWNWWPWPPPSW","PWMNWPWWNWPSW","MNWPWWPWWPW","PWMNPWWNWWPSPW","WNWPWNWWPSPW","MNMMNWWNWSPWWPW","PWWNWPSWPWW","PWWPWMNWWW","MNMMNWWWPWWPW","MWWMWMWWWN","WNWPWNWWPPSW","PWPWWMNWWW","MNWPWNWPWWWPS","WMWMWMWWWN","MNMMNPWPWNWPWWPPSW","MNMNWWWPWWPW","MNMMNPWPWNWPWPWPSW","WWMMWMWWWN","WNWPWWNWPSPW","MNMNWPWNWPPWWPSW","MNMMNPWPWNWPWWPSPW","MNMNWPWNWPPWWSPW"],["WWPWSSSSEEEMMESE","WWSSSSEEMESE","WWSWSSSEEEMESE","NWWSMSSSEEMESE","NWWWSSSSEEMEMMESE","WWWSSSEEMEMMESE","WWWSSSESEEMMESE","WWSSSSSEEME","WPWSWSSESEEMESE","WWSSSEMEMESE","WWSSSSEEMMESE","WWWSSSESEEMESE","WWSSSSMEEMESE","WWWSSSSEEMEMMESE","WWWSSSSEMEEMMESE","WWWSSSESEMEMESE","WWPWSSSESEEMMESE","PWWMSSSEEESE","WWSSSSEMEMMESE","WWSWSSESEEMESE","NWWPWSSSSEEEMMESE","WWWSSSSEEEMMESE","WWWSSSSEEMEMESE","NWWWSSSSEEEMMESE","WWWSSSSEEEMESE","WPWPWSSSESEEMMESE","NWWWSSSESEEMMESE","PWPWWSSSSEEEMESE","NWWSSSSEMEMESE","WPWWSSSSEEEMMESE"],["EESSSSWWPWSW","EESESSSWWWPWSW","MEEMESSSSWWWPWSW","EEESSSSWPWWPWSW","EMESESSWSWWPWSW","EESSSWPWPWSW","EEESSSWSWWPWSW","EESSSSPWWPWSW","EEESSSWSWPWPWSW","EESESSSWWWPPWSW","EESSSSWPWPWSW","MEEPSSSWWWSW","EEMESSSSWWWPWSW","EESSSSWPWPPWSW","EESESSWSWWPWSW","EEESSSSWWWPPWSW","EMEESSSSWWWPWSW","EEESSSSWWWPWSW","EEESSSSWWPWPPWSW","ESEMESSSWSWWPW","EMESESSSWWWPWSW","MEEESSSWWWPWSW","EEESSSSWPWWPW","EEESSSSWWPWPWSW","MEEMESSSWSWWPWSW","NEESSSSWPWPWSW","EEMESSSWSWWPWSW","NEMEESSSWSWWPWSW","EMEMESSSSWWPWWPSW","NEEESSSSWWWPWSW"],["EMNEEMEEEMNME","EPEEEPEMNEE","EENEEMEEMME","ENENMMEEMEEE","ENEPEEEMEME","EESEEPPEEME","EMNEMEENEEME","EPEEEPEEMNE","EENEEEMNMEME","EENMEMEEMEME","EPEPSEENEEPE","EEPSEENPEEE","EEMNEEMEESE","EEEEMEPSEME","ENEMNEEMMEEE","EENMEMENEEME","PENEMEENEEPE","ENEENEMEMEME","PENEENEMEEME","EENMEEMEMEE","PENEMEENMEEMME","EEPSEPEEEME","EPPEEEENMEME","ENENEMEMEMEME","EENMEEMMEEE","EPEMNEENMEEME","ENEEMEMEEMME","EMNEEMENEEME","ENENPMMMEEMEEME","ENPEPEEMEEE"],["WWPWNWWWPWPN","WWPNWPWWSWW","WWPNPWWWWSW","WNWPNWWPPWSWPW","WWWWPWPWPW","WNWNPWWPPWWPW","WNWWMWWPWPW","WNMWWWWNPWPW","WNWWNWPWPWPW","WWPPNWWPWWMSPW","WMWWWMWPNWW","WWPWWWPWPW","WPPWMSWWWWSW","WNWPNWWPPWWPW","WMWSWWNMWWPW","WWPNWPWWSWPW","WMMWWWMWNWPPW","WWNWWPPWWPW","WWNWWPPWPWW","WNPWWPPWMWWSW","WWNPWWPWPWW","WWPPNWWPWWSW","WWPNWWWWWS","MWNWPNWWPWSWPW","WWNWNWPPWWPW","WNWPPNWPWWSWPW","WWPNWWWPWPW","WMWWWWNPWPW","WNPWWPWWWSW","WNPWPWWWWSW"]];
return {L,DY,delta,count,cardinal,twists,plain,alphabet,moves,parts,pair,act,id,figure,room,drawChannel,generate};
}
const {L,DY,delta,count,cardinal,twists,plain,alphabet,moves,parts,pair,act,id,figure,room,drawChannel}=makeRules();
// Chamber order. The group on a room selects the tracks in the dust.
const chapters=JSON.parse(document.getElementById('descent').textContent);
const rooms=chapters.map(c=>c.room);
const names=chapters.map(c=>c.name),scenes=chapters.map(c=>c.scene);
const carvings=chapters.map(c=>c.inscription),finalCarving="Nil obstat.";
const figures=chapters.map(c=>c.result);
const descriptions=chapters.map(c=>c.description);

// All masonry and inlays are painted once in the stone frame. The transformation
// used to carry them into the player's view is the one used in gap().
const tau=2*Math.PI;
const {cos,sin,abs,min,max}=Math;
const bound=(x,l,h)=>min(h,max(l,x));
const $=id=>document.getElementById(id);
const canvas=$('stage'),screen=canvas.getContext('2d',{alpha:false});
let ctx=screen,texture=null,tileWidth=0;
function fill(style){ctx.fillStyle=style;ctx.fill()}
function edge(style,w){ctx.strokeStyle=style;ctx.lineWidth=w;ctx.stroke()}
function poly(p,color,ink,w=.02,close=true){
  ctx.beginPath();ctx.moveTo(p[0],p[1]);
  for(let i=2;i<p.length;i+=2)ctx.lineTo(p[i],p[i+1]);
  if(close)ctx.closePath();
  if(color)fill(color);
  if(ink)edge(ink,w);
}
function line(x,y,u,v,c,w=.02){poly([x,y,u,v],null,c,w,false)}
function circle(x,y,r,c,s,w=.02){
 ctx.beginPath();ctx.arc(x,y,r,0,tau);
 if(c)fill(c);if(s)edge(s,w);
}
function rect(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
function diamond(x,y,r,c,h=r){poly([x-r,y,x,y+h,x+r,y,x,y-h],c)}
function surround(x,y,r,stops){
 let a=ctx.createRadialGradient(x,y,0,x,y,r);
 stops.forEach((c,i)=>a.addColorStop(i/(stops.length-1),c));circle(x,y,r,a);
}
function blend(x,y,u,v,...colors){
 const a=ctx.createLinearGradient(x,y,u,v);colors.forEach((c,i)=>a.addColorStop(i/(colors.length-1),c));return a;
}
function seeded(seed){
 return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
}
function bake(world){
 const rand=seeded(7845),step=60;
 const loop=world.loop,H=world.H,B=world.B;
 tileWidth=loop?L:32;
 const left=-tileWidth/2;
 if(!texture)texture=document.createElement('canvas');
 // One texel of overlap on each horizontal edge prevents hairline seams.
 texture.width=tileWidth*step+2;texture.height=32*step;
 ctx=texture.getContext('2d',{alpha:false});ctx.lineJoin='round';ctx.lineCap='round';
 ctx.translate(texture.width/2,texture.height/2);ctx.scale(step,-step);
 rect(left-1,-16,tileWidth+2,32,'#071215');
 if(ferry)riverSurface(left,tileWidth,H,B,rand);
 else{
   // The flagstones carry long courses right through the field of view.
   ctx.save();
   ctx.beginPath();ctx.rect(loop?-11:-B,-H,loop?22:2*B,H*2);ctx.clip();
   rect(left-1,-H,tileWidth+2,H*2,'#112326');
   const shades=['#21383a','#203638','#223b3b','#21393a','#233b3c','#213838','#273c3c'];
   for(let j=-6;j<5;j++){
     let y=j+.5;
     for(let i=-9;i<9;i++){
       let x=2*i+(j%2)*1;
       let pal=shades[Math.floor(rand()*shades.length)];
       poly([x+.07,y+.019,x+1.95,y+.019,x+1.985,y+.068,x+1.985,y+.96,x+1.915,y+.985,x+.054,y+.985,x+.015,y+.953,x+.015,y+.084],pal);
       line(x+.085,y+.95,x+1.914,y+.95,'#9bb9a72a',.028);
       line(x+.05,y+.092,x+.05,y+.92,'#c4d4bc0e',.035);
       if(rand()<.34){
         const u=x+rand()*1.32+.34,s=rand()<.5?.12:-.12;
         poly([u,y,u+s,y+.22,u+.82*s,y+.31,u+1.9*s,y+.46],null,'#0b202569',.019,false)
       }
     }
   }
   // Thin gold course lines turn small changes of pitch into long visible levers.
   for(let sign of [-1,1]){
     const y=sign*4.55;
     line(-15,y,15,y,'#0e2022',.17);line(-15,y,15,y,'#927f52',.044);
     line(-15,y+sign*.45,15,y+sign*.45,'#b19760',.045);
     for(let j=-15;j<15;j++){
       let yy=y+sign*.22;
       diamond(j,yy,.10,'#ae9256');diamond(j,yy,.053,'#273a38');
       line(j+.22,yy,j+.78,yy,'#ad965aa8',.03);
     }
   }
   for(let j=-7;j<=7;j++){
     for(let k=-4;k<=4;k+=2){
       const y=k+.5;
       diamond(2*j,y,.076,'#09191c');diamond(2*j,y,.046,'#8c976f');
     }
   }
   for(let n=-1;n<=1;n++){
     if(!loop&&n!==0)continue;
     const x=20*n;
     // Concentric grooves in stone make the unipotent distortion visible.
     for(const r of [3.32,3.44,3.71])circle(x,0,r,null,r===3.44?'#92876886':'#141f20aa',.036);
     for(let k=0;k<48;k++){
       const a=k/48*tau, r=k%3===0?3.67:3.58;
       line(x+cos(a)*3.48,sin(a)*3.48,x+cos(a)*r,sin(a)*r,'#bca5739e',.025);
     }
     for(let k=0;k<8;k++){
       ctx.save();ctx.translate(x,0);ctx.rotate(tau*(k+.5)/8);
       poly([.82,0,2.1,.095,3.22,0,2.1,-.095],'#daba7510','#b899532f',.018);
       ctx.restore()
     }
     if(loop){
       const mx=x+10;
       circle(mx,-2.5,1.35,'#152e36','#89acb585',.052);
       circle(mx,-2.5,1.13,null,'#6c8b92',.027);
       ctx.beginPath();ctx.arc(mx,-2.5,.68,Math.PI*.33,Math.PI*1.74);
       ctx.bezierCurveTo(mx-.48,-2.92,mx-.38,-2.14,mx+.34,-1.91);fill('#b6cfd0aa');
       diamond(mx+.55,-2.35,.1,'#bfddd6',.18)
     }
   }
   for(let r=0;r<12500;r++){
     let x=(rand()-.5)*tileWidth,y=(rand()-.5)*11;
     rect(x,y,.01+rand()*.062,.015+rand()*.022,rand()<.4?'#c6d8b717':'#060e1024')
   }
   const tint={bronze:'#60311139',falls:'#0f454e28',iron:'#7b1b202e',gate:'#360f142e'}[scenes[level]];
   if(tint)rect(left-1,-H,tileWidth+2,H*2,tint);
   oldTracks();
   ctx.restore();
 }
 // The courses along the edges and the facing at the ends of the court.
 function parapet(x,y,rot,span){
   ctx.save();ctx.translate(x,y);ctx.rotate(rot);
   rect(-span,0,span*2,2.35,'#0e191b');
   for(let j=-span;j<span;j+=1.25){
     poly([j+.02,.08,j+1.23,.08,j+1.21,.73,j+.03,.73],rand()<.6?'#4d5148':'#58594e');
     line(j+.095,.66,j+1.14,.66,'#a79770',.05);
     line(j+.05,.1,j+.05,.63,'#7d7d65',.05);
     rect(j,.84,1.18,.36,'#303c38')
   }
   line(-span,.01,span,.01,'#bfa46d',.066);
   line(-span,.21,span,.21,'#272a25',.048);
   rect(-span,.72,2*span,1.8,blend(0,.71,0,2.5,'#0913121a','#071215'));
   ctx.restore();
 }
 parapet(0,H,0,loop?12.5:ferry?B:10.5);parapet(0,-H,Math.PI,loop?12.5:ferry?B:10.5);
 if(!loop){parapet(-B,0,Math.PI/2,H);parapet(B,0,-Math.PI/2,H)}
 if(!world.params.r){
 // The seal is inlaid. It distorts exactly like the floor.
 surround(0,0,3.25,['#f2af4655','#e9943624','#f2a53400']);
 circle(0,0,1.31,'#27312d','#ba8745',.046);
 circle(0,0,1.22,null,'#866032',.025);
 for(let j=0;j<16;j++){
   ctx.save();ctx.rotate(j*tau/16);
   poly([-.114,.66,0,j%2?1.04:1.24,.114,.66,0,.55],j%2?'#e2aa56':'#ffe49b');
   ctx.restore()
 }
 circle(0,0,.68,'#342e1c','#ffc566',.065);
 circle(0,0,.525,'#101c1b','#ffe5a1',.035);
 }
 // A dark recess below each upright and faceted, chipped stone tops.
 for(let phase=0;phase<2;phase++){
   for(const b of world.blocks){
     if((b.kind!=='pier'&&b.kind!=='bar')||b.x1<left-.1||b.x0>-left+.1)continue;
     const mid=(b.x0+b.x1)/2;
     const blue=ferry?b.kind==='pier'&&b.x1-b.x0>1:loop&&abs(mid)>5;
     if(phase===0){
       ctx.save();ctx.translate(.12,-.12);poly(b.xy,'#070c0ccb','#020d0c40',.15);ctx.restore();continue
     }
     const x=b.x0,W=b.x1-x,y=b.y0,h=b.y1-y;
     if(b.kind==='bar'){
       ctx.save();ctx.translate(x,y);ctx.transform(1,b.a,0,1,0,0);
       rect(0,0,W,h,blue?'#34474c':'#403b34');
       for(let j=0,n=Math.ceil(W/.89);j<n;j++){
         const u=j*W/n,w=W/n;
         rect(u+.025,.02,w-.05,h-.045,blue?'#567179':'#706b57');
         rect(u+.036,h-.14,w-.07,.06,blue?'#a4cccb':'#cdbd94');
       }
       rect(0,.05,W,.04,blue?'#92c2cd':'#d1b276');
       rect(.07,0,.072,h,blue?'#9bc6d5':'#e3cb94');
       rect(W-.15,0,.072,h,blue?'#9bc6d5':'#e3cb94');
       ctx.restore(); continue;
     }
     ctx.save();
     poly(b.xy,blue?'#385158':'#5c5b4d','#071716',.13);ctx.clip();
     for(let j=-8;j<8;j++){
       const v=j*.87+.14;
       const hull=[x+.019,v+.04,x+W-.019,v+.04,x+W-.019,v+.855,x+.019,v+.855];
       const color=blue?['#53747b','#415c63','#5c7377']:['#7e7964','#696959','#73705f','#898069'];
       poly(hull,color[Math.floor(rand()*color.length)],'#303934',.032);
       line(x+.06,v+.82,x+W-.07,v+.82,blue?'#9ab4ac':'#c8b995',.04);
       if(rand()<.37)poly([x+W-.02,v+.59,x+W*.67,v+.51,x+W*.6,v+.34],null,'#07191b66',.019,false);
     }
     rect(x-.01,-8,W+.02,16,blend(x,0,x+W,0,'#ffe2a83b','#fff1c70c','#0916145e'));
     for(const side of [0,1]){
       const v=side?b.y1:b.y0, s=side?b.b:b.a, dy=side?-1:1;
       if(abs(v)>5.2)continue;
       const cap=min(.375,(h+min(0,W*(b.b-b.a)))*.43);
       poly([x,v,x+W,v+s*W,x+W,v+s*W+dy*cap,x,v+dy*cap],blue?'#324b52':'#4b4030');
       line(x,v,x+W,v+s*W,blue?'#b0ddd6':'#ffdc8b',.14);
       line(x,v+dy*cap,x+W,v+s*W+dy*cap,blue?'#a4c4c7':'#c99b52',.048);
       diamond(x+W/2,v+s*W*.5+dy*cap*.54,.072,blue?'#c5e2dd':'#ffe095',.105);
     }
     ctx.restore();
     line(x,b.y0,x,b.y1,'#e6d4af91',.046);
     line(x+W,b.xy[3],x+W,b.xy[5],'#342c23b8',.046);
   }
 }
 for(const b of world.params.stones)if(b.kind==='arch')lintel(b);
 // Recessed sconces in the border.
 for(let i=-1;i<=1;i++){
   if(i!==0&&!loop)continue;
   for(const dx of [-5,5])for(const d of [-1,1]){
     const x=i*20+dx,y=d*(ferry?H+.37:5.87);
     if(abs(x)>-left+.5)continue;
     surround(x,y,2.7,['#ffb74172','#ffc54229','#ffaf3400']);
     diamond(x,y,.49,'#28291f',.54);circle(x,y,.33,'#412918','#d09e4c',.07);
     circle(x,y,.21,'#f79a37');circle(x,y,.125,'#fff4c0')
   }
 }
 ctx=screen;
}

// The drawing and the contact test share the same row of circles.
// Between two circles the boundary is their pair of common tangents.
function skin(points,first=0,last=points.length-1,extra=0){
 const path=new Path2D();
 for(let i=first;i<=last;i++){
   const a=points[i];
   path.moveTo(a.x+a.r+extra,a.y);path.arc(a.x,a.y,a.r+extra,0,tau);
   if(i===last)break;
   const b=points[i+1],r=a.r+extra,s=b.r+extra;
   const z=Math.atan2(b.y-a.y,b.x-a.x),d=Math.acos((a.r-b.r)/Math.hypot(b.x-a.x,b.y-a.y));
   const c=cos(z-d),v=sin(z-d),u=cos(z+d),w=sin(z+d);
   path.moveTo(a.x+c*r,a.y+v*r);path.lineTo(b.x+c*s,b.y+v*s);
   path.lineTo(b.x+u*s,b.y+w*s);path.lineTo(a.x+u*r,a.y+w*r);path.closePath()
 }
 return path
}
function robe(shape,color,stroke=null,n=.018){
 const p=new Path2D(shape);
 if(color){ctx.fillStyle=color;ctx.fill(p)}
 if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=n;ctx.stroke(p)}
}
function heroine(){
 // A draped upper body with a bronze fillet, a plait and two armlets.
 const lineInk='#271a20',tan='#ce744d',light='#ffd492',gold='#ffd872',plait='#4c2222';
 const skinTone=blend(-.45,.7,.49,1.06,'#a74e35','#f7ac68','#ffda9d');
 robe('M-.24 .17Q-.56 .1-.46 .53C-.63 .92-.34 1.17-.34 1.36Q-.21 1.74 .13 1.56Q.38 1.54 .39 1.21Q.47 .96 .29 .53Z',plait,lineInk,.05);
 for(let i=0;i<4;i++){
   const y=.96-i*.165,x=-.36+.05*sin(i*2);
   circle(x,y,.121,'#763025',lineInk,.02);
   robe('M'+(x-.07)+' '+y+'q.08 .12 .15 .03',null,'#ca7540',.027)
 }
 // Arms and hands extend along the tailward sweep of the shoulders.
 for(let sign of [-1,1]){
   ctx.save();ctx.scale(sign,1);
   robe('M.26 .81Q.49 .86 .53 .65L.56 .45Q.54 .32 .41 .22L.35 .27L.39 .49L.25 .65Z',skinTone,lineInk,.034);
   robe('M.38 .59L.54 .62L.55 .53L.4 .49Z',gold,'#633126',.021);
   line(.492,.46,.447,.345,light,.047);
   circle(.393,.257,.087,light,lineInk,.023);
   line(.38,.31,.47,.26,gold,.049);
   ctx.restore()
 }
 robe('M-.21 .14L-.31 .49Q-.49 .86-.16 .9L-.14 1.12H.14L.16 .91Q.43 .91 .37 .63L.23 .18Z',skinTone,lineInk,.039);
 // Ivory chiton and oxblood sash.
 robe('M-.29 .91Q-.19 .63 .36 .57L.22 .15L-.24 .09Q-.25 .45-.38 .66Z','#fff3ce','#542b22',.03);
 robe('M-.31 .78Q-.26 .44 .22 .26L.19 .16L-.23 .13Z','#c79961');
 robe('M.23 .94L.40 .79Q.27 .56-.25 .31L-.30 .51Q.03 .65 .23 .94Z','#bc4431','#572520',.024);
 line(-.21,.42,.30,.81,'#ff9e57',.03);
 robe('M-.24 .9Q0 .68 .23 .91',null,'#ffe180',.036);
 circle(.274,.813,.069,gold,'#5d2f21',.02);
 // Face in three-quarter profile.
 robe('M-.25 1.25Q-.25 1.57 .04 1.54Q.25 1.52 .272 1.35L.27 1.24L.34 1.15L.266 1.127Q.25 .98 .13 .96Q-.055 .92-.19 1.12Z',skinTone,lineInk,.035);
 robe('M-.31 .98Q-.48 1.31-.25 1.48Q-.12 1.7 .18 1.56Q.31 1.52 .319 1.34Q.06 1.31-.056 1.2Q-.126 1.08-.21 1.06L-.22 .89Z',plait,lineInk,.038);
 robe('M-.31 1.23Q-.13 1.43 .28 1.47M-.29 1.34Q-.17 1.56 .03 1.57',null,'#b85131',.043);
 robe('M-.265 1.09Q-.08 1.38 .32 1.42',null,gold,.047);
 diamond(.083,1.375,.068,'#fff4ab',.11);diamond(.083,1.375,.034,'#22ab8c',.057);
 circle(-.204,1.043,.068,gold,'#643622',.02);
 robe('M.05 1.208Q.135 1.25 .21 1.206M.13 1.157l.055 .015M.23 1.065l-.06 .004',null,lineInk,.039);
}
function echidna(a,b){
 const s=figure(a,b),body=skin(s);
 ctx.save();
 ctx.fillStyle='#071b1c';ctx.fill(skin(s,0,7,.046));
 ctx.fillStyle='#ffe0ac';ctx.fill(body);
 ctx.fillStyle='#292824';ctx.fill(skin(s,0,2,-.026));
 ctx.fillStyle='#82dfba';ctx.fill(skin(s,2,7));
 ctx.save();ctx.clip(skin(s,2,7));
 ctx.fillStyle='#126059';ctx.fill(skin(s,2,7,-.034));
 for(let i=2;i<s.length-1;i++){
   const p=s[i],q=s[i+1],phi=Math.atan2(p.y-q.y,p.x-q.x);
   const N=i<5?3:4;
   for(let j=0;j<N;j++){
     const t=(j+.5)/N,r=p.r+(q.r-p.r)*t;
     ctx.save();ctx.translate(p.x+(q.x-p.x)*t,p.y+(q.y-p.y)*t);ctx.rotate(phi);
     const w=Math.hypot(p.x-q.x,p.y-q.y)/N;
     for(const d of [-1,1]){
       poly([w*.56,0,0,r*d*.84,-w*.72,r*d*.52,-w*.49,0],d===-1?'#20887b':'#55cda1','#a4e9bc',.015)
     }
     diamond(0,0,w*.45,'#143f46',r*.45);diamond(0,0,w*.22,'#dbedb2',r*.21);
     if((i===3||i===5)&&j===0){
       rect(-.053,-r,.106,2*r,blend(0,-r,0,r,'#d17739','#fff0a3','#d69849'));
     }
     ctx.restore();
   }
 }
 ctx.restore();
 ctx.save();ctx.clip(body);ctx.rotate(a-Math.PI/2);heroine();ctx.restore();
 ctx.rotate(a);
 circle(0,0,.36,'#1b201e');circle(0,0,.317,'#cf8438','#fff1b0',.048);
 circle(0,0,.235,'#39231c');diamond(0,0,.168,'#ffe68b',.207);
 ctx.restore();
 return body
}
function sightLines(state){
 const a=state[2]*delta,b=state[3];
 ctx.save();
 if(!ferry){
   ctx.setLineDash([.14,.11]);
   line(-5.25*cos(a),-5.25*sin(a),4*cos(a),4*sin(a),'#9ae5cb9e',.031);
   ctx.setLineDash([]);
 }
 for(let j of [-1,1]){
   for(let i=1;i<=6;i++){
     const x=i*j;
     const slope=world.params.m/L,climb=slope*x*x/2;
     line(x-.25,climb-.25*slope*x,x+.25,climb+.25*slope*x,'#16211dd0',.111);
     line(x-.25,climb-.25*slope*x,x+.25,climb+.25*slope*x,'#f9e2b7',.05);
     circle(x,climb,.084,'#ffdf9f','#22251c',.026);
   }
 }
 // Unobstructed arcs up to the next three turns. The distal end can
 // still be straightening from the preceding turn.
 for(let dir of [-1,1]){
   let t=a,h=b;
   for(let j=1;j<=3;j++){
     const e=figure(t,h);t+=dir*delta;h=dir;
     const g=figure(t,h);
     for(let l of [0,7]){
       line(e[l].x,e[l].y,g[l].x,g[l].y,'#fff3bd8a',.038);
       circle(g[l].x,g[l].y,.065,'#102b2b','#ffefb3',.036)
     }
   }
 }
 ctx.restore()
}

function drawHound(ctx, heads, phase=0, walk=0, look=1){
  const shade = heads===2;
  const [ink,deep,brown,clay,amber,sand,gold,glint,jade] = shade ?
    ['#092d34','#144846','#236563','#3c8380','#65b9a3','#9de9c9','#99fbd4','#e0ffea','#18444a'] :
    ['#231b25','#44212a','#793328','#ad4930','#df7941','#ffc17d','#efad47','#ffe7a0','#2fa88a'];
  const {sin,cos}=Math, step=Math.min(1,Math.max(0,walk));
  function paint(d,fill,stroke=null,w=1.5){
    const path=new Path2D(d);
    if(fill){ctx.fillStyle=fill;ctx.fill(path)}
    if(stroke){ctx.lineWidth=w;ctx.strokeStyle=stroke;ctx.stroke(path)}
  }
  function rim(d,fill){
    paint(d,null,shade?gold:sand,4.4);
    paint(d,fill,ink,2.35);
  }
  function disc(x,y,r,fill){
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill()
  }
  function leg(x,front,far,offset){
    const p=phase+offset, lift=Math.max(0,sin(p))*step;
    ctx.save();
    ctx.translate(x,-59);
    // The paw plants on the ground during the return half of the stride.
    ctx.transform(1,0,step*.31*cos(p),1-lift*.175,0,0);
    const coat = far?brown:clay;
    if(front){
      rim('M-9 -6 Q-14 3 -6 17 L-4 33 -5 49 Q-14 49 -14 56 L2 56 Q4 55 2 50 L4 32 Q4 23 8 16 Q12 7 10 -2 Z',coat);
      paint('M-6 15 Q-5 9 -2 9 L-1 47 -3 48 Z M-12 54 Q-10 49 -3 51 L0 54Z',far?clay:sand);
      paint('M-5 42 H2',null,gold,2.6);
      paint('M-8 55L-7 53 M-4 55 L-3 53',null,deep,1.2);
    }else{
      rim('M-12 -5 Q-14 7 -17 17 Q-17 20 -12 24 L5 36 L1 49 Q-7 50 -8 56 H9 Q11 53 9 50 L14 33 Q8 26 6 20 Q15 5 11 -4 Z',coat);
      paint('M-12 19 Q-10 11 0 6 L-9 19 9 33Z M8 35 L6 48 4 48Z M-6 54 Q-3 49 4 51 L7 54Z',far?clay:amber);
      paint('M3 42 L10 44',null,gold,2.6);
      paint('M-2 55L-1 53 M2 55 L3 53',null,deep,1.2);
    }
    ctx.restore()
  }
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  leg(-10,true,true,Math.PI);
  leg(28,false,true,Math.PI*.3);
  ctx.save();
  ctx.translate(50,-70);
  ctx.rotate(.22*sin(phase*1.5));
  rim('M-3 -5 C12 -7 21 -17 20 -32 C19 -48 7 -49 10 -37 C4 -38 2 -53 15 -52 C35 -52 47 -7 2 7Z',clay);
  paint('M5 -3 Q27 -15 23 -36 M13 -49 Q20 -49 23 -41',null,amber,2.8);
  ctx.restore();
  leg(48,false,false,Math.PI*1.3);
  leg(-31,true,false,0);
  const rise= -step*2*cos(phase)**2+.55*sin(phase);
  ctx.translate(0,rise);
  rim('M-39 -73 Q-27 -88 -2 -80 Q11 -77 22 -80 C35 -82 51 -80 57 -72 Q62 -65 58 -56 L52 -47 Q45 -50 37 -45 L32 -46 Q31 -56 26 -55 Q14 -55 2 -46 Q-12 -36 -28 -40 Q-43 -44 -43 -60Z',clay);
  paint('M-28 -78 C-12 -86 -8 -72 24 -78 Q46 -81 53 -72 Q41 -75 34 -70 Q10 -67 -3 -62 Q-18 -61 -28 -78Z',amber);
  paint('M-36 -63 Q-25 -42 -11 -46 C3 -49 14 -62 31 -56 Q23 -58 3 -44 Q-15 -32 -32 -43Z',deep);
  paint('M-13 -52 Q8 -65 25 -64',null,sand,2.2);
  paint('M-3 -72 L1 -75 5 -72 1 -69 Z M8 -73 L12 -76 16 -73 12 -70Z M19 -74 L23 -77 27 -74 23 -71Z',brown);
  paint('M53 -70 Q40 -81 32 -63 Q30 -55 34 -49 Q35 -46 32 -42 L41 -36 Q46 -40 53 -45 Q62 -64 53 -70Z',clay);
  paint('M33 -49 Q27 -58 36 -68 Q42 -74 49 -70 M36 -61 Q40 -66 47 -65',null,amber,2);
  paint('M-37 -56 L-35 -41 L-26 -40 Q-18 -41 -18 -51Z',clay);
  paint('M-38 -53 Q-38 -44 -35 -40 M-32 -61 Q-18 -61 -20 -45',null,amber,2.6);
  // Individual necks converge at the withers. Each eye and ear is in profile.
  function head(x,y,angle,j,yaw=1){
    const breathe=sin(phase+j*1.9);
    y+=breathe*1.3;
    const face=[clay,amber,clay][j];
    const mane=[brown,clay,brown][j];
    const s=x-8*yaw,t=y+9;
    if(yaw===1){
      const neck='M'+s+' '+t+' Q'+(x+4)+' '+(y+18)+' -37 -54 Q-21 -46 -3 -75 Q'+(x+18)+' '+(y-7)+' '+(x-1)+' '+(y-10)+'Z';
      rim(neck,mane);
      paint('M'+(x-1)+' '+(y+5)+' Q'+(x+15)+' '+(y+15)+' -18 -62 L-10 -75 Q'+(x+18)+' '+y+' '+x+' '+(y-8)+'Z',face);
    }else{
      rim(`M${x-11} ${y-6} Q-19 -88 -39 -77 Q-35 -58 -13 -68 Q${x+9} ${y+27} ${x+11} ${y-2}Z`,mane);
      paint(`M${x+2} ${y+8} Q${x+6} ${y+23} -8 -76 Q-10 -89 ${x-7} ${y+9}`,face);
    }
    ctx.save();ctx.translate(x,y);
    if(Math.abs(yaw)<.27){
      // A short front view as the upper head follows the sound along the quay.
      rim('M-14 -6L-22 -22Q-8 -17 0 -10Q8 -17 22 -22L14 -6Q17 4 6 12L0 16L-6 12Q-17 4 -14 -6Z',face);
      for(const k of [-1,1]){
        ctx.save();ctx.scale(k,1);
        paint('M3 -2L12 -6L9 0L5 1Z',ink);disc(7,-2,1.6,glint);
        ctx.restore();
      }
      paint('M0 -8L7 8L0 13L-7 8Z',sand);paint('M-6 6H6L0 12Z',ink);
      ctx.restore();return;
    }
    ctx.scale(Math.sign(yaw)*(.46+.54*Math.abs(yaw)),1);
    ctx.rotate(angle+.029*breathe);
    rim('M-2 -9 Q6 -12 9 -22 Q12 -16 10 -5Z',brown);
    // Long narrow muzzle with a pale blaze, dark cheek, and relaxed jaw.
    const skull='M-42 0 L-26 -4 Q-16 -17 -5 -13 Q4 -13 9 -8 L5 10 Q-3 16 -13 10 Q-21 12 -33 13 Q-39 12 -39 8 Q-43 6 -42 0Z';
    paint(skull,null,sand,3.8);
    paint(skull,face,ink,2);
    paint('M-40 1 L-25 -3 Q-19 -11 -12 -11 L-20 -2 Q-28 3 -40 3Z',sand);
    paint('M-38 7 Q-19 9 -11 3 Q-21 11 -35 12Z',ink);
    paint('M-33 12 L-14 8 Q-20 12 -33 12',sand);
    paint('M-43 0 Q-43 -2 -35 -1 Q-33 2 -38 6 Q-44 5 -43 0Z',ink);
    paint('M-23 -2 Q-16 -8 -10 -5 Q-13 3 -23 -2Z',ink,ink,1);
    disc(-17.5,-3,2.25,glint);disc(-18.1,-3.2,.95,ink);
    paint('M-21 -7 L-14 -10',null,glint,1.6);
    // Ears swept back.
    rim('M-6 -9 Q6 -12 21 -18 Q20 -8 14 -2 Q10 4 7 8 Q0 9 -6 -9Z',deep);
    paint('M-3 -8 Q6 -8 18 -15 Q13 -3 5 0Z',brown);
    paint('M-3 -9 Q8 -11 20 -18',null,sand,1.6);
    paint('M-5 2 Q-3 7 1 9',null,glint,1.5);
    ctx.restore()
  }
  if(shade){
    head(3-47*look,-117+5*look,.07+.11*look,0,look*2-1);
    head(-51,-83,.035,1);
  }else{
    head(-40,-114,.24,0);
    head(-51,-83,.035,1);
    head(-42,-53,-.19,2);
  }
  // Bronze collar and pendant.
  paint('M-7 -84 Q-12 -60 -44 -51 L-40 -42 Q-6 -48 1 -80Z',gold,ink,2.5);
  paint('M-5 -80 Q-12 -58 -41 -47',null,deep,3.6);
  for(const [x,y] of [[-8,-74],[-14,-65],[-31,-52],[-38,-48]])disc(x,y,1.6,glint);
  disc(-22,-58,7,ink);disc(-22,-58,5.5,glint);disc(-22,-58,3.8,deep);
  paint('M-22 -62 L-19 -58 -22 -54 -25 -58Z',shade?gold:jade);
  ctx.restore()
}

// The same quay appears on entry and on the return to the water.
function paintLanding(stage,t=1){
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  ctx.drawImage(relief('river'),0,0,900,210);
  // The punt lies behind the edge of the paved road.
  ctx.save();ctx.translate(87,158);ctx.scale(-.56,.56);ctx.translate(-642,-173);
  ferryman();ctx.restore();
  // Out of the hills, the colonnade opens to the level road of the dead.
  ctx.save();ctx.translate(899,0);
  robe('M-264 169L-204 109L-157 100L-116 62L-70 44L-58 9L1 0V170Z','#14242a');
  robe('M-198 169L-156 131L-97 115L-55 67L0 49V170Z','#0f1c20');
  for(let k=0;k<3;k++){
    const a=k*.12+.75;
    ctx.save();ctx.translate(-173+84*k,168);ctx.scale(a,a);
    robe('M-24 -135L95 -135L95 -102Q53 -153 15 -81L15 0H-14V-112Z','#122229');
    robe('M8 -7V-79Q40 -145 101 -105',null,'#725944',3);
    robe('M-24 -134H98M-21 -128H88',null,'#795d46',3);
    rect(-13,-103,25,105,blend(-13,0,12,0,'#5e5143','#364245','#131d23'));
    for(const x of [-9,-3,3])line(x,-102,x,-10,'#111c21',2);
    for(const y of [-117,-13]){
      rect(-19,y,38,12,'#202628');rect(-19,y,38,2,'#a88258');
    }
    ctx.restore()
  }
  for(let i=0;i<5;i++){
    const x=-274+12*i,y=162-7*i;
    rect(x,y,-188-x,6,i%2?'#16262a':'#1b2829');line(x,y,-188,y,'#67523f',2);
  }
  ctx.restore();
  rect(0,168,900,26,blend(0,168,0,194,'#7a6550','#443a36','#14222b'));
  line(0,168,900,168,'#edcc88',2.6);
  line(0,178,900,178,'#100f18',3);line(0,180,900,180,'#bb9369',1.8);
  for(let x=0;x<940;x+=63){
    line(x,168,x-7,177,'#291e1a',2);line(x+25,180,x+25,193,'#171820',2)
  }
  // Splintered mooring post, scored where the bronze ring has slipped.
  ctx.save();ctx.translate(158,171);ctx.rotate(.08);
  robe('M-13 3L-14 -73L-8 -57L0 -81L4 -65L14 -72L12 3Z','#382f29','#0b191d',3);
  robe('M1 -79L3 -64L14 -72L8 -56L3 -47L5 -58L-4 -56Z','#cc9c67');
  line(-11,-64,-10,-6,'#956940',2.2);line(10,-59,10,-1,'#dfb87b',2);
  for(const y of [-43,-36,-29]){
    line(-15,y-3,15,y,'#101719',7);line(-15,y-4,15,y-1,'#d2a364',3)
  }
  circle(0,-28,4,'#f8cf88','#312c27',2);circle(-1,-18,9,null,'#161c20',7);
  circle(-1,-18,9,null,'#bc9158',3);ctx.restore();
  if(stage===1){
    ctx.save();ctx.translate(605,166);
    robe('M-73 0V-69L-65 -80H61L73 -71V0Z',blend(0,-80,0,0,'#68615a','#332f2f'),'#201f21',3);
    robe('M-72 -70L-64 -79H60L70 -71H-72Z','#978167');
    rect(-79,-5,158,7,'#766552');rect(-79,-5,158,2,'#c09c66');
    // Weathered red-ochre ox in profile.
    robe('M-20 -32L-9 -15H-2L-11 -34M25 -35L15 -15H23L35 -35','#7d3929','#c4875e',1.4);
    robe('M-46 -39L-63 -45L-56 -53L-46 -54L-38 -51Q-34 -60 -22 -59Q-11 -54 18 -57Q42 -61 44 -40L44 -15H37L30 -31Q5 -25 -18 -30L-23 -15H-30L-29 -30Q-39 -29 -40 -42Z','#9f442e','#d49665',1.7);
    robe('M-50 -52Q-61 -53 -65 -65Q-53 -55 -44 -58Q-37 -60 -33 -66Q-34 -54 -50 -52Z','#efbe81');
    robe('M37 -53 Q53 -55 52 -40L56 -28',null,'#c2744d',3);
    circle(-53,-48,2.2,'#f3c578');
    robe('M-20 -79L-9 -67L-18 -48L-15 -42L-22 -35M47 -79L37 -69L43 -61',null,'#241f2280',2);ctx.restore();
  }
  const smooth=z=>{z=bound(z,0,1);return z*z*(3-2*z)};
  const approach=stage===2?smooth(t/.93):0;
  const reply=stage===2?smooth((t-.32)/.52):0;
  const turn=stage===2?smooth((t-.16)/.34):0;
  function hound(n,x,travel){
    const d=n===2?-1:1;
    const walk=Math.pow(Math.sin(Math.PI*travel),.42);
    ctx.save();ctx.translate(x,174);ctx.scale(d*1.03,1.03);
    drawHound(ctx,n,1+tau*(n===2?95:417)*(travel-1)/70,walk,turn);ctx.restore()
  }
  const shadeX=270+95*reply;
  surround(shadeX,110,143,['#7fffd333','#7fffd316','#81ffc900']);
  hound(2,shadeX,reply);
  if(stage===2)hound(3,975-417*approach,approach);
  ctx.restore()
}

const mural=$('mural'),ink=mural.getContext('2d');
const mw=900,mh=210;
const plates=new Map();
function relief(kind){
 if(plates.has(kind))return plates.get(kind);
 const layer=document.createElement('canvas');layer.width=2*mw;layer.height=2*mh;
 const old=ctx;
 ctx=layer.getContext('2d');ctx.scale(2,2);
 ctx.lineJoin='round';ctx.lineCap='round';
 const bank=kind!=='gate',seed=seeded(197);
 rect(0,0,mw,mh,blend(0,0,0,202,...(bank?['#0e2128','#355658','#93b1a0']:['#201d22','#49352b','#a96a38'])));
 const moon=bank?390:444;
 surround(moon,83,203,bank?['#e9df9977','#a7e4bb22','#bdd8b600']:['#ffc5619a','#f8b75522','#f69f4400']);
 circle(moon,73,bank?33:29,bank?'#f9df9f':'#efb955');
 for(let r of [41,46,57])circle(moon,73,r,null,bank?'#f6dda481':'#ffd58870',1.4);
 for(let j=0;j<36;j++){
   let a=j*tau/36;
   line(moon+cos(a)*48,73+sin(a)*48,moon+cos(a)*53,73+sin(a)*53,'#f6d277ae',1);
 }
 // Layered mountain passes and the farther shore.
 for(let k=0;k<3;k++){
   let pts=[0,220,0,89];
   for(let x=0;x<940;x+=20){
    let y=105+k*22-abs(moon-x)*.235+sin(x*.018+2*k)*14+seed()*18;
    pts.push(x,y)
   }
   pts.push(940,220);poly(pts,(bank?['#365859','#29484c','#172f37']:['#885036','#543330','#311f23'])[k])
 }
 function cypress(x,h,y,col){
   rect(x-1,y-h,2,h,col);
   robe('M'+x+' '+(y-h)+'q'+(-.18*h)+' '+(.71*h)+' 0 '+(.92*h)+'q'+(.18*h)+' '+(-.24*h)+' 0 '+(-.92*h)+'Z',col)
 }
 if(bank){
   for(let j=0;j<22;j++){
    let x=seed()<.5?seed()*300:560+seed()*340;
    cypress(x,28+seed()*65,143,'#142d32');
   }
   rect(0,133,900,85,blend(0,133,0,213,'#728986','#315256','#0b252e'));
   for(let i=0;i<130;i++){
     let x=seed()*920,y=134+seed()*74;
     line(x,y,x+seed()*55+2,y,seed()<.5?'#0d2d3b87':'#a7d1be5c',1.4)
   }
   for(let i=0;i<18;i++){
     let y=134+i*4,dx=seed()*(16+i*2);
     line(moon-dx,y,moon+dx*.83,y,'#ffdc886e',2.6)
   }
   poly([0,26,65,50,105,116,156,138,226,159,342,166,366,175,362,187,351,197,368,210,0,210],'#0b1d23');
   for(let i=0;i<12;i++)cypress(32+seed()*105,48+seed()*125,169,'#0d2025');
   poly([0,172,350,172,360,177,355,183,347,187,310,184,0,190],'#705c48');
   line(0,171,346,171,'#ceb279',2.8);
   for(let i=0;i<8;i++){let x=12+i*46;line(x,174,x-4,184,'#261f23',2)}
   if(kind==='landing'){
      poly([409,177,453,165,721,153,836,129,900,105,900,210,418,210,432,199,409,192],'#131d23');
      poly([410,171,900,171,900,187,487,188,454,184,409,181],'#715345');
      line(409,171,900,171,'#efc589',2.7);
      for(let i=0;i<11;i++){const x=417+i*47;line(x,172,x+4,187,'#231f22',2)}
      for(let j=0;j<29;j++){const x=720+seed()*190,h=seed()*19;line(x,171,x-8,171-h,'#899579',1.2)}
   }
   for(let k=0;k<40;k++){
    let x=seed()*145, h=seed()*26;line(x,174,x-6,174-h,'#83aaa8',1.1)
   }
 }else{
   // A wall pierced by a massive central arch and paired side aisles.
   rect(0,141,900,38,'#362928');
   for(let i=0;i<6;i++){
    let y=131+7*i;rect(301-7*i,y,285+14*i,7,'#251f22');rect(301-7*i,y,285+14*i,2,'#a46941')
   }
   for(let i=0;i<11;i++){
     let x=345+i*20;
     line(x,0,x,130,'#261b20',4);
     diamond(x,124,5,'#2b1a20',11)
   }
   for(let y of [29,105])line(337,y,553,y,'#2d1e23',5);
   for(let x of [56,183,317,572,706,836]){
    let w=(x===317||x===572)?50:34;
    rect(x-w/2,0,w,166,blend(x-w/2,0,x+w/2,0,'#1d2024','#433332','#261e23','#10191f'));
    for(let j=1;j<=4;j++)line(x-w*.5+j*w/5,0,x-w*.5+j*w/5,151,'#a2774c55',2);
    rect(x-w*.7,147,w*1.4,22,'#1a171b');rect(x-w*.7,147,w*1.4,3,'#9e6d49');
    rect(x-w*.64,140,w*1.28,6,'#342824');line(x-w*.64,140,x+w*.64,140,'#bd905c',2)
   }
   for(let col of ['#271e23','#17191e']){
     let q=col==='#271e23'?0:-8;
     for(let x of [116,249,640,771]){
       ctx.beginPath();ctx.arc(x,61+q,63,Math.PI,2*Math.PI);edge(col,17)
     }
   }
   rect(0,168,900,42,blend(0,169,0,210,'#685341','#211b1e'));
   for(let y of [169,180,191])line(0,y,900,y,'#b48455',2.4);
   for(let x=0;x<900;x+=63)line(x,170,x+(x-450)*.03,190,'#201c21',2);
   for(let x of [248,642]){
    surround(x,104,94,['#ffad47a0','#f9933826','#f58d3100']);
    poly([x-5,168,x-4,123,x-19,112,x+19,112,x+4,123,x+5,168],'#211a1c','#a67744',1.5);
    line(x-20,112,x+20,112,'#ffca6e',3)
    ctx.save();ctx.translate(x,111);
    robe('M-11 0Q-20 -11 -10 -24Q-11 -10 -5 -10Q0 -14 -1 -40 Q13 -29 8 -11L15 -20 Q18 -6 9 0Z','#f88b32');
    robe('M-6 0Q-10 -8 0 -18Q-1 -10 6 -6L5 0Z','#ffeda5');ctx.restore()
   }
 }
 for(let i=0;i<68;i++){const x=seed()*900,y=seed()*149;circle(x,y,seed()*1.45+.35,bank?'#fff4c55d':'#ffd16c80')}
 rect(0,0,900,210,blend(0,0,900,0,'#081419b0','#08141905','#08141900','#08141905','#081419b0'));
 rect(0,194,900,16,'#091417');rect(0,195,900,2,'#8b7047');
 for(let x=12;x<=900;x+=23){diamond(x,202,3,'#bc9654');line(x+7,202,x+16,202,'#946f43',1.4)}
 rect(0,208,900,2,'#917346');
 ctx=old;plates.set(kind,layer);return layer
}
function ferryman(){
 // Thin punt, pole, hood and lantern.
 ctx.save();ctx.translate(642,173);ctx.lineJoin='round';ctx.lineCap='round';
 robe('M-130 -31 Q-124 5 77 0 Q128 -1 140 -41L127 -35 Q91 -15 -70 -18Q-106 -16 -130 -31Z','#121920','#c28c4f',2.4);
 robe('M-114 -21Q0 7 116 -27',null,'#b57842',3);
 robe('M-130 -31Q-146 -39 -139 -56Q-124 -43 -130 -31','#d8a45a');
 line(-20,-31,-10,-74,'#d9b777',3);
 robe('M-36 -17Q-25 -65 3 -103Q-2 -126 17 -138Q32 -148 46 -135Q59 -121 53 -103L61 -73L88 -19Q53 -10 -36 -17Z','#131b24','#e1af6a',2);
 robe('M6 -102Q10 -133 21 -132Q40 -129 38 -116L30 -90Z','#0a1318');
 robe('M10 -114L23 -111L22 -102L34 -105L19 -75L12 -88L14 -98L6 -104Z','#b2aaa0');
 line(13,-117,19,-116,'#ffdd89',2);
 robe('M28 -132Q61 -110 20 -84M57 -79Q28 -80 11 -33M45 -71L65 -25M23 -63L38 -27',null,'#5f6059',3);
 line(36,-155,110,18,'#deb479',4);
 robe('M33 -98Q46 -86 56 -64L76 -79L80 -70Q59 -43 42 -52L29 -73','#303036','#af7955',2);
 circle(77,-71,4.5,'#e7bb83');
 robe('M7 -91L-9 -74L-55 -84L-56 -75L1 -58L20 -73','#242933','#b18052',2);
 circle(-55,-80,5,'#deb576');
 line(-55,-79,-55,-62,'#f4cd87',1.5);
 surround(-55,-52,60,['#ffb83fc2','#ff922832','#e0781e00']);rect(-62,-63,14,23,'#65391e');rect(-60,-61,10,18,'#ffdb87');
 ctx.restore()
}
// One memorial, viewed first from the left, then past the break in the stone,
// then close enough to see the space between the herdsman's hand and the dog.
function bronzeRelief(index){
 const i=index-2,rand=seeded(1781);
 const black='#251b1c', dark='#502a20', russet='#a44e2b', gold='#e7a458', bright='#ffe098';
 function relief(d,c=gold){
   ctx.save();ctx.translate(0,2.4);robe(d,black,black,3.6);ctx.restore();
   robe(d,null,bright,3.1);robe(d,c,black,1.65);
 }
 const cut=(d,c=dark,w=1.6)=>robe(d,null,c,w);
 function ox(x,y,s){
   ctx.save();ctx.translate(x,y);ctx.scale(s,s);
   const red=blend(0,-53,0,37,'#f68b49','#ba4426','#772b20');
   relief('M-58 0L-53 37 -74 67 -88 67 -84 60 -66 33 -84 0 M27 -13Q21 15 51 28L70 55 85 57 82 51 76 48 59 18 57 -16Z',dark);
   relief('M44 -30Q71 -34 89 -12T127 -15Q125 -1 110 -2C85 0 80 -29 50 -23Z',russet);
   relief('M-87 -23Q-81 -56 -45 -49L12 -46Q55 -56 60 -25Q63 -15 50 3L34 28 47 55 41 68 31 68 36 57 21 35Q15 30 19 11Q-15 29 -46 13L-74 26 -100 45 -112 43 -103 37 -99 37 -76 14 -81 1Z',red);
   robe('M-68 -40Q-52 -50 -26 -42Q-3 -40 36 -46Q31 -36 -23 -36L-45 -24Z M50 -30Q51 -10 28 -6Q23 -27 50 -30', '#f99153');
   cut('M-49 6Q-35 -13 -56 -33M40 -39Q7 -38 20 9M17 -5Q0 12 -28 9');
   line(32,60,44,60,black,3);line(-103,38,-98,44,black,3);
   relief('M-92 -25Q-114 -45 -116 -65Q-100 -52 -82 -45L-70 -29Z',gold);
   relief('M-74 -48Q-96 -55 -101 -35L-124 -19Q-132 -11 -120 -5L-98 -6Q-86 16 -62 0L-46 -24Q-56 -51 -74 -48',red);
   robe('M-124 -17L-99 -32 -93 -29 -117 -12 -115 -6 -124 -8Z',gold);
   circle(-121,-13,2.1,black);circle(-96,-28,4,black);circle(-97,-29,1.65,bright);
   cut('M-120 -7L-100 -13M-87 -15L-74 -8 -64 -17M-101 -35L-90 -39',black,2);
   relief('M-83 -42Q-58 -57 -52 -79Q-48 -48 -78 -33Z',bright);
   robe('M-78 -30Q-63 -44 -52 -38Q-60 -25 -78 -30Z',dark,gold,1.5);
   ctx.restore()
 }
 function runner(){
   ctx.save();ctx.translate(531,0);
   const skin=blend(0,44,0,170,'#eda653','#c57736','#914426');
   // Far arm bends back. The running figure's crook and cloak trail the herd.
   cut('M-26 115L-68 25C-77 6 -103 19 -91 32',black,8);
   cut('M-26 115L-68 25C-77 6 -103 19 -91 32',gold,4);
   relief('M-20 89Q-24 110 -50 130L-92 125 -108 117 -123 122 -104 129 -92 140 -49 150Q-37 152 15 112Z',skin);
   relief('M1 92L65 107Q76 109 73 117Q70 138 55 159L76 169 75 173 42 173Q36 172 40 161L49 121Q14 128 -14 113Z',skin);
   cut('M3 109Q21 117 46 115M59 127L48 158M-46 143L-83 134',bright,2);
   cut('M38 164L56 161M47 163L54 173 M-102 125L-107 130',black,2.7);
   relief('M64 40Q27 5 -22 24Q-45 31 -70 24Q-54 47 -26 41L-50 62Q-8 58 17 40L37 48Z',russet);
   relief('M45 38L-3 46 -36 76 -43 75 -46 80 -43 89 -35 90 -27 82 -1 62 45 59Z',skin);
   cut('M-28 78L-2 50 23 45M-45 82L-38 81M-44 86L-37 85',bright,1.8);
   cut('M-56 31Q-30 38 -2 28T48 36 M-26 52Q-3 47 13 35',gold,2);
   relief('M29 68Q39 35 68 33L67 48Q63 74 37 79L17 97 -4 82Z',skin);
   relief('M37 37Q30 59 3 72L-10 85Q-29 82 -40 95L-29 98 -55 110 -32 113 -39 123 -6 119 21 130 30 108 1 90 26 69Z',gold);
   robe('M28 57L0 88 12 94 -33 108 -11 95 -25 94 -5 91ZM-23 117L8 103 -2 112 15 125 1 113 21 109 18 120 24 110 13 98Z',russet);
   robe('M6 88L33 66 25 67 33 56 4 84ZM-11 106L7 100 -1 106 -20 109Z',bright);
   cut('M-4 81L20 93M-10 86L19 98',black,3);
   cut('M-6 88L18 98',bright,1.4);
   // Fillet, curls, clipped beard.
   relief('M49 39L61 23 61 14 82 15 83 24 88 32 84 32 80 43 70 41 63 52Z',gold);
   robe('M56 39Q45 30 56 19Q57 11 70 10Q83 8 86 20L71 21 67 30 58 40Z',black,gold,2);
   for(let j=0;j<5;j++)circle(56+4.8*j,27-10*sin(.55*j),3.5,dark,russet,1.15);
   robe('M67 30Q73 39 84 34L81 50Q64 47 67 30',black);
   cut('M53 25L83 19M57 24L39 18',bright,2.7);
   cut('M74 26L82 25M77 29L80 28',black,2);
   circle(65,50,5,dark,bright,1.5);
   // The extended hand.
   relief('M46 48Q55 41 67 51Q85 65 98 77L129 100 143 103 152 111Q152 115 148 114L141 110 145 118 143 122 140 122 135 117 131 118 124 110 87 93Q68 80 51 71Q37 63 46 48Z',skin);
   robe('M52 51Q62 49 70 61L89 78Q72 69 52 51 M91 80Q112 88 129 103L106 93Z',bright);
   cut('M138 114L143 121M134 117L138 121M128 101L124 109',dark,1.3);
   cut('M46 65Q43 56 49 52 M90 80L95 78',russet,2.5);
   ctx.restore()
 }
 function hound(){
   ctx.save();ctx.translate(690,0);
   const red=blend(0,86,0,170,'#f5ae56','#ac522c','#6c3025');
   relief('M175 139Q226 156 234 125Q247 95 272 111Q252 111 243 137Q228 174 171 152Z',russet);
   relief('M73 77Q103 68 135 95L168 106Q197 98 208 118Q223 148 193 161L140 169 135 159 105 155 80 170 64 158 56 128Z',red);
   cut('M110 93L171 115Q194 103 201 124M110 101L145 117',gold,2.2);
   relief('M197 135Q175 114 145 147L167 155 123 161Q109 158 107 172H162L195 161',russet);
   cut('M119 164L116 171M125 165L123 171 M160 144L179 152',gold,2);
   relief('M107 120Q124 147 96 160L33 173H0Q-4 162 12 161L51 158 87 133Z',red);
   cut('M8 167L6 172M15 166L12 172M23 167L22 172M72 153L98 142',bright,2);
   function head(x,y,a,near){
     ctx.save();ctx.translate(x,y);ctx.rotate(a);
     relief('M9 -13Q41 -14 70 17L57 37Q45 25 31 23L14 21 -8 4Z',red);
     relief('M-54 -3L-31 -8Q-17 -27 9 -18L13 -16 31 -23 27 -8Q25 7 15 13Q4 22 -13 14L-45 16Q-55 14 -54 -3Z',near?gold:russet);
     robe('M-52 0L-33 -5Q-26 -14 -14 -15L-24 -4 -48 3Z',bright);
     robe('M-55 -4Q-45 -8 -43 -2Q-46 8 -53 5Z M-50 7Q-39 11 -15 4Q-32 14 -48 11Z',black);
     robe('M-9 -12Q13 -15 40 -28Q37 -11 14 3L7 9Z',dark,black,2);
     cut('M-5 -12Q14 -14 39 -27Q31 -17 18 -12 M-23 -10L-10 -15',bright,1.6);
     cut('M-26 -2Q-20 0 -11 -5',black,3);
     if(!near){circle(-18,-4,3,black);circle(-19,-4,1.7,bright)}
     cut('M-6 3L2 9M-5 8L1 12',dark,1.5);
     ctx.restore()
   }
   head(57,91,-.27,0);head(72,140,-.12,1);
   relief('M101 77Q124 105 95 153L105 158Q134 116 114 82Z',gold);
   for(let j=0;j<6;j++)circle(106+11*sin(j*.67),87+j*12,2.6,black);
   circle(115,121,10,black,bright,2);
   circle(115,121,7,gold);
   diamond(115,121,4,'#363029',6);
   ctx.restore()
 }
 function club(){
  ctx.save();ctx.translate(893,69);ctx.rotate(-.47);
  relief('M0 -19L22 -24 26 -33 32 -32 35 -23 61 -20 69 -15 110 -9 169 -7 175 6 88 12 74 24 69 23 68 15 32 21 26 32 19 31 17 22 0 21 -11 14 -14 -7Z',blend(0,-19,0,21,'#c47f3a','#7d4220','#452b1d'));
  robe('M-11 -5L0 -16 6 -14 10 4 8 19 0 19 -9 12Z',dark,gold,1);
  cut('M-6 2L0 -9 5 -6 6 12 -2 11 -2 3 1 1',russet,2);
  cut('M1 -8Q17 -15 62 -13L107 -7M8 2L45 -4M82 5L39 10 14 16',gold,2);
  for(const x of [23,54,98]){
    const y=x===54?-5:6;
    circle(x,y,6,black,russet,2);
    circle(x-1,y-1,3.5,gold);
  }
  ctx.restore()
 }
 ctx.save();
 ctx.lineJoin='round';ctx.lineCap='round';
 rect(0,0,900,194,blend(0,0,0,194,'#211e1c','#564035','#32231f'));
 surround(i===0?521:469,107,454,['#ca784b77','#8a553955','#4b312900']);
 for(let k=0;k<820;k++){
   const x=900*rand(),y=195*rand();
   line(x,y,x+3+rand()*12,y-rand()*4,k%3?'#130e1618':'#ffd48228',rand()*1.9);
 }
 ctx.save();
 const scale=[1,1.044,1.691][i],u=[59,-293,-429][i],v=[0,-4,-63][i];
 ctx.scale(scale,scale);ctx.translate(u,v);
 line(0,177,1100,177,'#ad7040',2);
 if(!i){
   ox(13,80,.79);ox(137,93,.83);ox(293,104,1);
 }else{hound();club()}
 runner();
 ctx.restore();
 // The cracked stone at the leading edge occludes the next panel.
 function pier(x,flip){
   ctx.save();ctx.translate(x,0);ctx.scale(flip,1);
   const slab=blend(0,0,115,0,'#1c2023','#46332b','#2d2625','#563927','#201c20');
   poly([11,-5,6,32,23,52,-3,78,14,109,8,114,5,161,-8,190,119,200,123,-5],slab,black,3);
   cut('M11 0L6 32 23 52 -3 78 14 109 8 114 5 161 -8 190',gold,2);
   for(let k=1;k<7;k++){line(k*15+17,0,k*15+17,194,'#201e20',5);line(k*15+20,0,k*15+20,194,'#98603a',1.3)}
   cut('M23 52L45 66 64 53 54 81 70 106',black,3);
   ctx.restore()
 }
 if(i===0){pier(757,1);pier(928,-1)}
 else if(i===1) {pier(73,-1);pier(851,1)}
 else {pier(41,-1);pier(875,1)}
 // The same scars recur at the two scales.
 ctx.save();ctx.scale(scale,scale);ctx.translate(u,v);
 for(let k=0;k<975;k++){
   const x=1040*rand(),y=173*rand();
   line(x,y,x+rand()*6,y-rand(),k%3?'#1d0c1829':'#ffdfaa38',rand()*1.75);
 }
 ctx.restore();
 for(let j=0;j<2;j++){
   for(let x=-40;x<945;){
     let w=27+rand()*58,y=181+j*11+rand()*5-15*(abs(x-450)/450)**5;
     poly([x,y,x+w*.24,y-4,x+w,y-2,x+w+8,203,x,203],j?black:dark,black,2);
     line(x+w*.24,y-4,x+w,y-2,j?'#735240':'#c78954',2);x+=w+3
   }
 }
 ctx.restore()
}
function causeway(){
 const r=seeded(988);
 // Worn limestone across the foreground. The joints wear away down the middle.
 rect(0,142,900,53,blend(0,141,0,195,'#264348','#bcd4b6','#849d91','#20383c','#102730'));
 for(let j=0;j<3;j++){
   const top=[143,151,166][j],bottom=[151,166,180][j];
   for(let x=-110+(j%2)*35;x<1000;x+=83){
     const a=x+(x-450)*(top-143)/940,b=x+(x-450)*(bottom-143)/940;
     const y=top+r()*1.1,d=r()*2;
     poly([a,y,a+81,y,a+82,bottom-3,b+79,bottom-1,b+3,bottom,b,bottom-1],
       ['#84a397','#9cb29c','#739387','#91a999'][Math.floor(4*r())],'#2c5052',1.5);
     line(a+3,y+1,a+77,y+1,'#e5e5bd',1.1);
     line(b+2,bottom-1,b+79-d,bottom-1,'#3d595b',1.5);
   }
 }
 rect(0,146,900,26,blend(0,146,0,172,'#c4d4aa00','#e2e4bbd9','#d7e2c5ad','#bdc9a800'));
 for(let i=0;i<380;i++){
   const x=r()*900,y=151+r()*16;
   line(x,y,x+2+r()*32,y+(r()-.5),i%4?'#f3f9d25a':'#617a734b',.5+r()*1.1)
 }
 for(let x=0;x<900;x+=93){
   rect(x+1,181,91,13,'#213639');
   line(x+3,183,x+89,183,'#7d8e7c',2);
   line(x+3,186,x+89,186,'#0f292e',1);
   diamond(x+45,188,3,'#ac9159')
 }
 line(0,179,900,179,'#c4c197',2);
}
function drawSluice(raised){
 ctx.save();
 const [x,a]=chapters[level].grille;
 ctx.translate(x,0);
 // Ashlar piers, chain wheels and suspended bronze grille.
 for(let j of [-1,1]){
   ctx.save();ctx.scale(j,1);
   rect(137,-1,46,177,blend(137,0,182,0,'#101f27','#446063','#153033','#0b2129'));
   for(let y=5;y<170;y+=25){
     line(138,y,182,y,'#101f26',2);line(141,y+2,178,y+2,'#72877a',1.5)
   }
   rect(131,167,59,13,'#142a30');rect(133,165,54,3,'#9c9b71');
   rect(131,31,58,10,'#14292c');rect(131,31,58,2,'#a5986a');
   line(136,44,136,158,'#9d8552',2);
   ctx.restore()
 }
 ctx.save();ctx.translate(0,raised?-109:0);
 for(let x=-120;x<=120;x+=30){
   poly([x-5,-10,x+5,-10,x+5,146,x,162,x-5,146], '#19272a','#ba9560',1.7);
   line(x-2,0,x-2,146,'#587473',1.4)
 }
 for(let y of [70,133]){
   rect(-137,y-5,274,11,'#18272b');rect(-137,y-5,274,2,'#ccab68');
   for(let x=-120;x<=120;x+=30)circle(x,y+1,2.6,'#e2ba6d')
 }
 ctx.restore();
 rect(-193,0,386,27,'#18252a');
 for(const y of [4,22])line(-193,y,193,y,'#9c804c',2);
 for(const j of [-1,1]){
   ctx.save();ctx.translate(j*160,19);
   circle(0,0,16,'#182328','#cfa365',2);circle(0,0,12,null,'#94683d',2);
   ctx.rotate(raised?.5:0);
   for(let k=0;k<6;k++){ctx.rotate(tau/6);line(0,0,0,12,'#d1a368',2)}
   circle(0,0,4,'#edd390');ctx.restore()
 }
 if(raised)surround(a,161,47,['#84fcef90','#74e8f500']);
 ctx.beginPath();ctx.ellipse(a,162,39,9,0,0,tau);fill(raised?'#7bf7e1':'#24577a');edge(raised?'#e4fff7':'#82d7ed',2);
 ctx.beginPath();ctx.ellipse(a,162,31,6,0,0,tau);edge(raised?'#379d98':'#82d7ed',1.6);
 ctx.restore()
}
let lastRaised=false;
const board=document.querySelector('.board');
function inMural(paint){
 const old=ctx;ctx=ink;ctx.save();
 try{
  ctx.setTransform(2,0,0,2,0,0);ctx.globalAlpha=1;ctx.lineJoin=ctx.lineCap='round';paint()
 }finally{ctx.restore();ctx=old}
}
function gateView(t=0){
 ctx.drawImage(relief('gate'),0,0,mw,mh);
 if(t>=1)return;
 const d=t*t*(3-2*t);
 ctx.save();ctx.translate(447-592*d,174);ctx.scale(1.075,1.075);
 drawHound(ctx,3,tau*592*d/70,Math.pow(Math.sin(Math.PI*d),.5));ctx.restore()
}
function muralLabel(text){
 mural.setAttribute('aria-label',text);
 $('frieze').setAttribute('aria-label',text+' Enlarge mural and inscription.')
}
function scenePaint(raised=false,empty=false){
 lastRaised=raised;board.classList.toggle('raised',raised);
 if(ferry){
   const rec=book[level],arrived=wonGame&&!review;
   muralLabel(rec.back?(arrived?'The empty ferry is back at the steps.':'Charon turns the empty skiff toward the queue.'):
     (arrived?'A pale passenger has stepped ashore by the arcade.':'A passenger boards the ferry. More wait beneath the cypresses.'));
   inMural(()=>ferryMural(rec.serial-1,arrived));
   return
 }
 const kind=scenes[level];
 muralLabel(empty?'The gate between the two fires stands empty.':descriptions[level]+(world.params.plate?(raised?' The bars are up.':' The bars are down.'):''));
 inMural(()=>{
   if(kind==='river')paintLanding(level);
   else if(kind==='gate')gateView(empty?1:0);
   else{
     ctx.drawImage(middleRelief(kind),0,0,mw,mh);
     if(world.params.plate)drawSluice(raised)
   }
 })
}

function passer(x,y,k,crook=false){
     ctx.save();ctx.translate(x,y);ctx.scale(k,k);
     surround(0,-43,60,['#98ede560','#72ffdf00']);
     robe('M-37 -2 Q-8 -17 -11 -53 Q-16 -81 1 -84 Q12 -86 14 -62L7 -60L21 -20L13 -14L11 1L-7 -1Z',blend(0,-80,0,1,'#dafad9','#82c9b9','#4d8686'), '#def9ce',1.5);
     robe('M-1 -63 Q7 -81 12 -64 L9 -62L10 -58L6 -57L4 -52Z M-16 -6Q-3 -18 -7 -49 Q2 -28 -16 -6 M6 -49L10 -7L1 -22Z','#26545d');
     robe('M-7 -44L1 -31L14 -37M-9 -55Q-7 -44 14 -42',null,'#d7fad9',1.4);
     if(crook){
       robe('M20 -1L12 -100C10 -123 -21 -115 -12 -95',null,'#1a2b2a',8);
       robe('M20 -1L12 -100C10 -123 -21 -115 -12 -95',null,'#ffc479',4);
       robe('M-8 -47L4 -38L16 -44',null,'#7eaf9b',7);
       robe('M-8 -49L4 -40L16 -46',null,'#d1fcd7',2);
       circle(16,-45,4,'#dbf6cc')
     }
     ctx.restore()
}
// The three intervening landscapes. Paint once at twice their design size.
function middleRelief(kind) {
 const key='descent/'+kind+level;
 if(plates.has(key))return plates.get(key);
 const layer=document.createElement('canvas'),old=ctx;
 layer.width=1800;layer.height=420;
 ctx=layer.getContext('2d');ctx.scale(2,2);ctx.lineCap=ctx.lineJoin='round';
 const random=seeded(794);
 const gold='#f9c470',rock='#1b1c22';
 function peaks(y,s,col){
   let pts=[-30,214];
   for(let x=-30;x<960;x+=24)pts.push(x,y-(Math.abs(x-450)*.22+24*Math.sin(x/57)+32*random())*s);
   poly([...pts,960,214],col)
 }

 function falls(){
   rect(0,0,900,210,blend(0,0,0,157,'#0c252e','#39686d','#a5d8c0'));
   surround(439,102,206,['#ebf8c978','#bcf9da35','#79bfad00']);
   peaks(121,1.1,'#376063');
   for(let i=0;i<95;i++){
     const x=random()*900,h=12+65*random(),bottom=100+random()*45;
     robe('M'+x+' '+bottom+'q-11 -6 0 -'+h+'q12 '+(h*.91)+' 0 '+h+'Z','#21424877')
   }
   // A watercourse crossing the gorge high above the dead.
   for(let x=240;x<951;x+=111){
     ctx.save();ctx.translate(x,58);
     robe('M-10 -18H121V93H101V35A46 43 0 0 0 9 35V93H-10Z','#19343a');
     robe('M4 33A51 50 0 0 1 106 33',null,'#66867a',2);
     for(let j=0;j<3;j++)line(-8,35+14*j,8,35+14*j,'#395551',1.6);
     rect(-14,28,27,8,'#365553');line(-14,28,13,28,'#849e85',2);
     rect(-10,-21,114,4,'#7db4a2');line(-10,-13,104,-13,'#506d60',3);
     ctx.restore()
   }
   poly([0,0,139,13,181,62,227,62,263,115,301,119,321,152,0,164],'#10272e');
   poly([900,-10,752,-6,725,41,574,40,572,64,530,76,528,108,491,133,492,166,900,166],'#11282d');
   poly([748,6,716,125,685,125,678,147,900,168,900,20],'#0e2228');
   rect(0,140,900,62,blend(0,140,0,195,'#91c9b8','#387477','#0c252e'));
   for(let k=0;k<190;k++){
     let x=random()*900,y=142+random()*52;
     line(x,y,x+5+random()*54,y,k%2?'#16373d91':'#c5f9d69b',random()*2)
   }
   for(let [x,y,w] of [[609,39,58],[680,40,20],[583,39,8],[537,78,50],[505,108,20]]){
     ctx.save();ctx.translate(x,y);
     let D=141-y;
     const foam=blend(0,0,w,0,'#b1f4da','#529a9a','#24636a','#95d7b9');
     poly([0,0,w,0,w-4,D-22,w+4,D+5,-12,D+5,-3,D/2],foam);
     for(let i=0;i<13;i++){
       let z=random()*w;
       line(z,1,z-3,random()*D,i%3?'#a4efda99':'#eeffdcaa',.5+random()*2)
     }
     line(-3,0,w,0,'#defbdd',3);
     for(let i=0;i<28;i++)circle(random()*(w+35)-23,D-random()*10,2+random()*8,'#cdfed942');
     for(let i=0;i<10;i++){
       let a=random()*(w+30)-26,b=D+random()*29;
       line(a,b,a+6+random()*36,b,'#befed991',1+random()*1.5)
     }
     ctx.restore()
   }
   surround(586,137,98,['#baffe337','#9be1c100']);
   poly([0,30,125,115,224,135,337,136,406,148,340,159,360,172,251,194,0,194],'#10232b');
   causeway();
   const chamber=chapters[level].key;
   if(chamber==='double'){
     for(const [x,y,k] of [[232,163,1.16],[344,160,1.02],[447,158,.94],[551,156,.86],[644,154,.76]])passer(x,y,k,x===232)
   }else if(chamber==='colonnade'){
     for(const [x,y,k] of [[233,158,.71],[342,155,.52],[291,161,1.1]])passer(x,y,k)
   }else if(chamber==='lock')passer(687,158,.85);
   for(let i=0;i<55;i++){
     let x=i%2?random()*120:790+random()*110,h=15+random()*68;
     robe('M'+x+' 198 q2 -'+(h*.87)+' -17 -'+h+' q27 '+(h*.19)+' 17 '+h,i%3?'#142c31':'#295253')
   }
   if(chamber==='bolt'){
     rect(0,0,900,194,blend(0,0,900,0,'#040e16b0','#0c111762','#67261655','#46110abb'));
     surround(707,128,195,['#ff9e4892','#eb61274d','#86361b00']);
     for(let i=0;i<68;i++){const x=570+300*random(),y=140*random();line(x,y,x+1,y-3-random()*6,'#ffd19b97',1.2)}
     for(let i=0;i<13;i++){
       ctx.save();ctx.translate(835-10*i,6+9*i);ctx.rotate(-.74);
       if(i%2===0){ctx.beginPath();ctx.ellipse(0,0,14,6,0,0,tau);edge('#211b1a',7);edge('#ac703f',2)}
       else {line(-13,0,13,0,'#181c1c',6);line(-12,-1,12,-1,'#b57f54',1.5)}
       ctx.restore()
     }
   }else if(chamber==='lock'||chamber==='sluice'){
     rect(0,0,900,194,chamber==='lock'?'#07181e30':'#060d1b5e')
   }
 }
 function iron(){
   rect(0,0,900,210,blend(0,0,0,172,'#291c2a','#ad3931','#ff9240'));
   surround(449,93,191,['#ffe688','#ff7a3271','#e2512800']);
   peaks(126,1.16,'#843031');peaks(158,1.17,'#562430');
   // Terraced citadel over the chasm.
   for(const s of [-1,1]){
     ctx.save();ctx.translate(450,0);ctx.scale(s,1);
     poly([0,133,39,133,72,110,115,108,125,124,204,99,257,55,350,12,450,27,450,210,0,210],'#2b1d29');
     for(let j=0;j<5;j++){
       const x=j*29,y=47+13*j;
       rect(x-1,y,35,120-y,'#291b26');
       rect(x-1,y-5,38,7,'#191823');
       line(x+2,y-6,x+37,y-6,'#762f28',1.6);
       rect(x+28,y-11,4,12,'#2b1c27');rect(x+18,y-11,5,12,'#2b1c27')
     }
     poly([0,26,45,42,45,108,0,108],'#241924');
     line(0,24,48,41,'#391c27',5);
     line(0,29,39,43,'#81412f',1.8);
     for(let x of [19,41,69,98,127]){
       const base=44+x*.45;
       rect(x,base,3,112-base,'#181622');line(x+3,base,x+3,104,'#60302b',1.5)
     }
     for(let x of [25,55,83]){
       let y=48+x*.42;
       rect(x,y,5,17,'#f78a38');rect(x+2,y,2,17,'#ffcf5c');
     }
     poly([1,113,55,124,70,143,137,156,156,194,0,195],'#702732');
     poly([0,108,36,129,40,140,89,149,93,165,180,192,0,192],'#e95728');
     for(let j=0;j<8;j++){
       let w=28+j*8;
       rect(-1,99+4*j,w,4,'#451f29');rect(-1,99+4*j,w,1.3,'#fa8944')
     }
     poly([164,154,196,144,201,116,275,106,312,59,379,-5,450,-5,450,210,220,210],'#181823');
     ctx.restore()
   }
   surround(450,88,58,['#ffb545bb','#f6582700']);
   robe('M436 99V72A14 14 0 0 1 464 72V99Z',blend(0,59,0,99,'#ff822c','#fff9b4'));
   for(let j=0;j<71;j++){
     let u=random()*195-95,v=132+random()*61;
     line(450+u,v,458+u+random()*8,v,'#ffe67675',1.6)
   }
   // The links alternate edge on and flat. Two-tone bevels turn toward the pit.
   const fy=x=>164-.00103*(x-450)**2;
   for(let i=-10;i<=10;i++){
     const x=450+i*43,y=fy(x);
     ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan(-.00206*(x-450)));
     const lg=Math.hypot(1,.00206*(x-450));ctx.scale(lg,1);
     if(i%2===0){
       const link='M-15 -14H15A14 14 0 0 1 15 14H-15A14 14 0 0 1 -15 -14Z';
       robe(link,null,'#1a1421',12);
       robe(link,null,blend(0,-18,0,19,'#844031','#291b29','#5f302a','#f27631'),7);
       robe('M-18 18H16',null,'#ffbf57',1.5)
     }
     ctx.restore()
   }
   for(let i=-9;i<=9;i+=2){
     const x=450+i*43;
     ctx.save();ctx.translate(x,fy(x));ctx.rotate(Math.atan(-.00206*(x-450)));
     ctx.scale(Math.hypot(1,.00206*(x-450)),1);
     line(-24,0,24,0,'#151522',13);line(-22,2,22,2,'#81402f',5);line(-22,5,22,5,'#f78e3d',1.8);
     ctx.restore()
   }
   for(let x of [133,767]){
     ctx.save();ctx.translate(x,106);
     surround(0,-18,94,['#ffe57dce','#fa5c2a50','#e7492300']);
     poly([-4,89,-9,19,-33,0,33,0,9,19,4,89],'#201924','#92412a',3);
     robe('M-23 -2Q-35 -15 -16 -43Q-16 -32 -8 -24Q2 -32 -3 -70 Q25 -45 13 -22Q23 -27 26 -38 Q32 -15 19 -2Z','#ff722c');
     robe('M-14 -1Q-22 -12 -10 -25Q-10 -15 -3 -17Q2 -20 4 -45Q20 -20 11 -1Z','#ffdc67');
     robe('M-6 -2Q-10 -10 4 -23L5 -1Z','#fff7b0');line(-31,-1,31,-1,gold,3);
     ctx.restore()
   }
 }
 if(kind==='bronze')bronzeRelief(level);
 else if(kind==='falls')falls();
 else iron();
 for(let i=0;i<96;i++){
   const x=random()*900,y=random()*184;
   if(kind==='iron')line(x,y,x+1,y-random()*4,'#ffb656ae',random()*2);
   else circle(x,y,.35+random()*1.2,'#fff9bf72')
 }
 rect(0,0,900,210,blend(0,0,900,0,'#081419a0','#08141905','#08141900','#08141905','#081419a0'));
 rect(0,194,900,16,'#091417');rect(0,195,900,2,'#8b7047');
 for(let x=12;x<=900;x+=23){diamond(x,202,3,'#bc9654');line(x+7,202,x+16,202,'#946f43',1.4)}
 rect(0,208,900,2,'#917346');
 ctx=old;plates.set(key,layer);return layer
}

function riverSurface(left,tileWidth,H,B,rand){
 // The long wave crests are parallel in the river's frame.
 rect(left-1,-H,tileWidth+2,H*2,blend(0,H,0,-H,'#102833','#1e4448','#12333b','#164047','#0b2730'));
 const depths=['#091f3266','#37636257','#10334077','#071d2d4e','#244f5047'];
 for(let j=0;j<36;j++){
   const y=H-2*H*j/36,amp=.025+rand()*.07;
   const r=[];
   for(let i=-64;i<=64;i++)r.push(i*.25,y+amp*sin(i*.52+j*.9)+rand()*.046);
   poly([...r,16,y-.4,-16,y-.4],depths[j%depths.length])
 }
 for(let i=0;i<1120;i++){
   const u=(rand()-.5)*2*B,v=(rand()-.5)*2*H,q=.02+rand()**2*.68;
   line(u,v,u+q,v+rand()*.033,rand()<.47?'#7cacac33':'#061f3265',.011+rand()*.036)
 }
 for(let i=0;i<110;i++){
   const u=(rand()-.5)*(2+rand()*3),v=(rand()-.5)*H*2,q=rand()*.49;
   line(u,v,u+q,v,rand()<.24?'#e0be7566':'#bad6aa35',.02+rand()*.042)
 }
 for(let side of [1,-1]){
   const y=side*(H-.42);
   line(-B,y,B,y,'#8da99674',.045);line(-B,y+.18*side,B,y+.18*side,'#558a8d92',.032);
   for(let i=0;i<220;i++){
    const u=(rand()-.5)*B*2,v=side*(H-.13-rand()*.57);line(u,v,u+.45*rand(),v,'#b9e8d269',.022)
   }
 }
 for(let j=-5;j<=5;j+=2){
   const y=j*.66;
   line(-B,y,B,y,'#8fc0af35',.024);
   for(let i=-4;i<=4;i++){
     const x=2*i+(j%3)*.5;
     poly([x-.24,y+.086,x,y,x-.24,y-.086],null,'#accfc140',.035,false)
   }
 }
 for(let k=0;k<3;k++){
   const y=1.64+.32*k;
   circle(0,0,y,null,'#c3d4aa56',.018)
 }
}

// The fixed hull is 3.765 units long. The lowest part of the stern can
// travel beneath a green rail. The ring is the fixed pivot at (0,0).
function skiffHull(){
 return 'M-2.135 .103Q-.927 -.096 1.41 .051Q1.484 .193 1.542 .191Q1.69 .178 1.588 -.018L1.442 -.231Q1.358 -.325 1.141 -.341L.236 -.357C-.76 -.278 -1.38 -.118 -1.67 -.134Q-1.962 -.125 -2.135 .103Z'
}
// Bring the hood down near stone. Measure from just above the aft bench
// in the same tilted frame as the masonry. No effect on legal moves.
function crouch(x,y,f,angle,flip,raised){
 const c=cos(angle),s=sin(angle);
 const u=x-.89*c-.19*flip*s,v=y-.89*s+.19*flip*c+(u-x)*f;
 let space=.50;
 for(const b of world.blocks){
   if(u<b.x0-space||u>b.x1+space||b.kind==='arch'||(raised&&b.kind==='gate'))continue;
   const q=b.xy;
   for(let i=0;i<8;i+=2){
     const j=(i+2)%8;
     const dx=q[i]-u,dy=q[i+1]-v-dx*f;
     const ex=q[j]-q[i],ey=q[j+1]-q[i+1]-ex*f;
     const t=bound(-(dx*ex+dy*ey)/(ex*ex+ey*ey),0,1);
     space=min(space,Math.hypot(dx+t*ex,dy+t*ey))
   }
 }
 return min(.36,.50-space)
}
function skiff(angle,bend,deck=null){
 const ink='#140f15',brass='#ffdc8a',ivory='#fff0bd';
 const passenger=!book[level].back&&(!wonGame||review||!world.won(vis));
 const flip=ctx===screen&&book[level].p.start[2]>9&&book[level].p.start[2]<27?-1:1;
 const spine=figure(0,bend),tip=spine[7],tx=tip.x,ty=tip.y*flip;
 ctx.save();
 ctx.rotate(angle);ctx.scale(1,flip);ctx.lineJoin=ctx.lineCap='round';
 // Broken reflections under the keel.
 for(const [x,y,len,c] of [[-.33,-.38,1.51,'#031519bb'],[.34,-.418,.65,'#ebb863af'],
     [-1.57,-.238,.44,'#eab579a6'],[-1.2,-.321,.64,'#fddc92aa'],[-.87,-.417,.4,'#9bdbc172'],
     [1.04,-.387,.27,'#ffefafac'],[-.08,-.457,.38,'#e5dfab89'],[.78,-.496,.23,'#94bdb670']]){
   line(x,y,x+len,y,c,.028)
 }
 // Gunwale on the far side.
 robe('M-2.045 .086Q-.26 .005 1.54 .138L1.325 -.195L-1.62 -.1Z','#48251a',ink,.065);
 robe('M-2 .089Q-.25 .019 1.52 .137',null,'#d69453',.035);
 // The shade sits forward by the lantern.
 if(passenger){
   surround(.986,.205,.427,['#9fffdba6','#8ee6cc00']);
   robe('M.716 -.045Q.84 .063 .843 .242Q.875 .554 1.047 .439Q1.123 .371 1.099 .286L1.156 .175L1.09 .118L1.143 -.051Z',blend(1,.434,1,.005,'#f2ffe6','#9de1c4','#539786'),'#183638',.038);
   robe('M.926 .325Q1.025 .4 1.067 .301L1.037 .185L.983 .21Z','#305359');
   robe('M.891 .221L.939 .111L1.066 .076M.856 .011L.939 .111',null,'#ecffdf',.024)
 }
 // Charon stands aft. His hood and cloak lean into the pole.
 const duck=deck?crouch(deck.x,deck.y,deck.f,angle,flip,deck.raised):0;
 ctx.save();ctx.beginPath();ctx.rect(-1.6,-.015,1.4,.8);ctx.clip();
 ctx.translate(-.89,.50-duck);ctx.rotate(-duck*.65);ctx.translate(.89,-.44);
 robe('M-1.398 -.108Q-1.22 .126 -1.136 .311Q-1.044 .657 -.796 .534L-.586 .325L-.659 .244L-.576 -.075Z',blend(-1.178,.464,-.75,.015,'#bd5530','#72242a','#261721'),ink,.057);
 robe('M-1.339 .02Q-1.189 .166 -1.107 .313Q-1.013 .604 -.814 .51L-.634 .344',null,'#ffbd6b',.036);
 robe('M-1.196 .033L-1.037 .388L-.959 .428L-1.015 .087Z','#d15c38');
 robe('M-.991 .314Q-.913 .523 -.652 .335L-.735 .091L-.898 .176Z','#0d111a');
 robe('M-.807 .3L-.645 .258L-.703 .225L-.748 .103L-.808 .197Z','#f2d9a5');
 circle(-.746,.321,.021,ivory);
 ctx.restore();
 robe('M-.961 .16L-.724 .063L-.465 .201L-.419 .124L-.655 -.014L-1.046 .073Z','#842f27',ink,.029);
 // Light on the prow.
 line(1.371,-.045,1.371,.313,ink,.052);
 line(1.382,.34,1.224,.34,brass,.027);
 surround(1.269,.202,.531,['#ffce50ca','#ffa72548','#f3ad4a00']);
 rect(1.194,.113,.159,.174,'#ffad38');
 rect(1.223,.127,.097,.148,'#fffacf');
 for(const y of [.11,.293])line(1.182,y,1.362,y,'#412532',.041);
 line(1.222,.308,1.325,.308,ivory,.022);
 // The raised prow and three short gold marks repeat the painted ferry.
 robe(skiffHull(),blend(0,.099,0,-.353,'#e18c40','#8a401a','#32191b'),ink,.078);
 robe('M-2.057 .065Q-.882 -.135 1.435 .051Q1.512 .245 1.584 .13',null,ivory,.04);
 robe('M-1.919 -.02Q-.206 -.266 1.439 -.154M-.953 -.17Q.282 -.382 1.272 -.277',null,'#e89f50',.031);
 for(const x of [1.035,1.132,1.229])line(x,-.047,x+.062,-.15,'#ffd38a',.023);
 // An unbladed contus. The dry section is straight through both hands.
 // Below the stern, the flexible end tracks the final link during turns.
 const sx=-1.04,sy=.102+.085*ty-.25*duck,slope=.109-.165*ty-.12*duck;
 const staff=x=>sy+(x-sx)*slope;
 const nx=spine[6].x+.15,ny=spine[6].y*flip;
 const cy=ny*.86+.14*(ty+(sy-ty)*(nx-tx)/(sx-tx));
 const shaft=new Path2D();
 shaft.moveTo(.705,staff(.705));
 shaft.lineTo(sx,sy);
 shaft.bezierCurveTo(sx-.95,staff(sx-.95),nx,cy,tx,ty);
 for(const [w,c] of [[.129,ink],[.077,'#bc7540'],[.041,'#ffe6ab']]){
   ctx.lineWidth=w;ctx.strokeStyle=c;ctx.stroke(shaft)
 }
 // A short bronze shoe and two glints mark the very end of the pole.
 const pitch=Math.atan2(cy-ty,nx-tx);
 ctx.save();ctx.translate(tx,ty);ctx.rotate(pitch);
 line(-.019,0,.27,0,ink,.151);
 line(-.019,0,.27,0,'#af6933',.095);
 line(-.016,.016,.234,.016,brass,.033);
 line(.226,-.044,.226,.044,ivory,.036);
 ctx.restore();
 line(tx-.04,ty-.092,tx+.249,ty-.092,'#fff4c9ec',.026);
 line(tx+.175,ty-.158,tx+.432,ty-.158,'#9bd1bfaf',.021);
 for(const x of [sx,-.41])circle(x,staff(x),.054,'#ffda99',ink,.021);
 // The gold ring remains visible amidships, separate from the pole.
 for(const [r,c,w] of [[.221,ink,.147],[.22,'#cb812e',.099],[.217,ivory,.055]])circle(0,0,r,null,c,w);
 ctx.restore()
}

// Charon brings a shade across the water and poles back for the next one.
function ferryMural(index,arrived=false){
 const back=!!(index&1),left=back===!!arrived,rand=seeded(197);
 const ochre='#e0b979',night='#091a21';
 ctx.save();
 rect(0,0,900,210,blend(0,0,0,138,'#0a1d26','#32575b','#99c6aa'));
 surround(450,74,213,['#ffe3a76f','#cde6ac2a','#eeea9200']);
 for(let i=0;i<64;i++)circle(900*rand(),110*rand(),rand()+.48,'#ffe8b6aa');
 circle(450,62,28,'#ffe1a5');
 for(let r of [34,38,47])circle(450,62,r,null,'#e8ce8c8f',1.4);
 for(let j=0;j<36;j++){
   const a=j*tau/36;line(450+cos(a)*39,62+sin(a)*39,450+cos(a)*44,62+sin(a)*44,'#ffdf9aa0',1)
 }
 for(let i=0;i<3;i++){
   const points=[-2,145];
   for(let x=-2;x<960;x+=22)points.push(x,88+i*17+sin(x/47+2*i)*12+rand()*14-abs(x-450)*.205);
   poly([...points,960,145],['#395b5e','#22434b','#122b35'][i])
 }
 // The grove and the arcade remain on their own banks when the boat turns.
 for(let j=0;j<19;j++){
   let x=rand()*212,h=58+rand()*81;
   robe('M'+x+' 139q-19 -12 -1 -'+h+'q19 '+(h*.90)+' 1 '+h,j%3?'#0a2028':'#11282c')
 }
 rect(0,129,900,68,blend(0,129,0,197,'#6d9188','#274e58','#0b2732'));
 for(let i=0;i<160;i++){
   const x=180+rand()*535,y=130+rand()*64;
   line(x,y,x+2+rand()*41,y,rand()<.4?'#113441ae':'#acceba6e',1.35)
 }
 for(let i=0;i<19;i++){
   let y=131+i*3.4,r=rand()*(12+i*1.85),x=450+8*sin(y);
   line(x-r,y,x+r,y,'#ffdf9b94',2.5)
 }
 for(let j=0;j<3;j++){
   ctx.save();ctx.translate(768+j*77,153);ctx.scale(.85+.09*j,.85+.09*j);
   robe('M-24 -138H99V-105Q54 -148 13 -80V0H-15V-108Z','#101d22');
   robe('M10 -10V-80Q41 -143 92 -105M-23 -137H99M-20 -131H96',null,'#89684c',3);
   rect(-13,-106,26,111,blend(-13,0,13,0,'#735f4c','#354344','#121b22'));
   for(const x of [-9,-3,3])line(x,-103,x,-10,'#111d22',2);
   for(const y of [-116,-11]){rect(-18,y,36,12,'#171f22');rect(-18,y,36,2,'#c39256')}
   ctx.restore()
 }
 for(const side of [0,1]){
   ctx.save();if(side){ctx.translate(900,0);ctx.scale(-1,1)}
   poly([0,149,205,149,216,162,204,170,218,180,175,195,0,195],night);
   for(let j=0;j<2;j++){
     const y=150+12*j;
     rect(0,y,209,11,blend(0,y,0,y+11,'#745d49','#312f2e'));
     line(0,y,209,y,j?'#b18b5d':ochre,2);
     for(let x=22+24*j;x<208;x+=52)line(x,y,x-4,y+11,'#231c1e',2)
   }
   line(189,150,189,115,'#1b2424',13);line(184,150,184,112,'#9b744b',2);
   for(let y of [112,123,128])line(182,y,197,y-1,ochre,2.5);
   ctx.restore()
 }
 function shade(x,y,k,veil=1){
   ctx.save();ctx.translate(x,y);ctx.scale(k,k);ctx.globalAlpha=veil;
   surround(0,-43,58,['#9effdf70','#78f6d800']);
   robe('M-29 0Q-10 -21 -12 -59Q-11 -85 2 -85Q14 -85 17 -61L12 -57L23 -22L14 -17L14 0Z',blend(0,-83,0,0,'#e3ffe1','#8fd8bc','#468485'),'#ddffdf',2);
   robe('M1 -64Q10 -78 15 -64L11 -61L9 -55L4 -53Z M-20 -1Q-6 -17 -8 -48Q3 -15 -20 -1M6 -44L9 -4L1 -20Z','#264d53');
   robe('M-7 -47L3 -32L14 -36M-7 -57Q-7 -46 13 -41',null,'#dcffe2',2);
   ctx.restore()
 }
 shade(38,149,.72,.54);shade(84,149,.86,.76);shade(139,149,1);
 if(!left)shade(733,149,.96);
 const x=left?343:557;
 ctx.save();ctx.translate(x,169);ctx.scale(back?-1:1,1);
 // Keel and reflections.
 for(let j=0;j<26;j++){
   let a=rand()*208-104,b=4+rand()*16;
   line(a,b,a+13+rand()*22,b,'#061622bc',2)
 }
 for(let i=0;i<5;i++)line(95-rand()*19,i*4+3,95+rand()*21,i*4+3,'#ffbb5985',2.7)
 robe('M-135 -39Q0 -6 134 -38Q105 -4 -93 -7Z','#091616');
 if(!arrived&&!back)shade(52,-20,.92);
 // Hood, beard, folded cloak, ferryman’s pole and both hands.
 ctx.save();ctx.translate(-46,-16);
 robe('M-64 3Q-39 -39 -35 -73L-26 -87Q-31 -123 -6 -126Q12 -133 24 -96L19 -84L31 -64L16 -52L36 2Z',blend(-29,-74,10,-4,'#371e24','#171722','#0e1820'),'#efbd74',2.4);
 robe('M-28 -87Q-25 -123 -4 -120Q-20 -105 -11 -83L-28 -56L-15 -86M-43 -8L-29 -50L-32 -9M-16 -6L-5 -52L4 -13Z','#7b4234');
 robe('M-7 -94Q5 -122 20 -99L15 -81L7 -69Z','#07111b');
 robe('M-2 -93L10 -91L19 -91L24 -85L19 -84L12 -63L8 -72L3 -69Z','#d9c4a1');
 line(11,-96,16,-97,'#ffdc83',2.2);
 robe('M-15 -85L-33 -59L-26 -43L-6 -51L-4 -59L-14 -60L4 -78M8 -65L24 -53L55 -83L46 -87L25 -76L14 -85','#42282b','#c68356',2);
 // The contus runs straight through the hands down to a bronze shoe.
 const staff=x=>-52-(x+2)*.69;
 line(-127,staff(-127),86,staff(86),night,8);
 line(-127,staff(-127),86,staff(86),'#fac777',4.5);
 line(-126,staff(-126),-109,staff(-109),'#b37640',5);
 line(-114,staff(-114),-110,staff(-110),'#ffe19f',5);
 for(const u of [-2,47])circle(u,staff(u),5.3,'#f2c98b','#1d1c1f',2);
 ctx.restore();
 // A lantern above the prow.
 line(97,-24,97,-77,night,5);line(97,-75,81,-75,ochre,2);
 line(81,-74,81,-64,ochre,2);
 surround(81,-53,60,['#ffda66ee','#ff862e54','#f8883300']);
 rect(73,-65,16,23,'#935821');rect(76,-64,10,19,'#fff2a0');
 for(let y of [-66,-42])line(72,y,90,y,'#ffc969',2);
 robe('M-139 -50Q-70 -6 130 -43Q123 -57 138 -58Q151 -59 146 -45Q136 -16 109 -7Q73 3 -55 0Q-126 0 -139 -50Z',blend(0,-44,0,0,'#8a4b2d','#261d20','#111520'),'#e9b36a',2.7);
 robe('M-128 -35Q-64 2 113 -29M-103 -15Q-34 7 100 -15',null,'#ad6b41',2.3);
 for(let j=0;j<3;j++)line(94+j*10,-32-j,103+j*10,-21-j,ochre,2.5);
 for(let i=0;i<3;i++)line(-177-i*5,15+i*3,-150+i*12,15+i*3,i===0?'#d9d589':'#76b6af',i===0?2.5:1.4);
 ctx.restore();
 const spark=seeded(index+4096);
 for(let i=0;i<33;i++){
   let u=235+spark()*422,v=7+spark()*158;circle(u,v,spark()*1.7+.35,'#ffeda377')
 }
 rect(0,193,900,17,night);line(0,194,900,194,'#93704e',2);
 for(let i=12;i<900;i+=23){diamond(i,201,3,'#ba995b');line(i+6,201,i+16,201,'#9d7453',1.3)}
 ctx.restore()
}

// Old prints in the dust are part of the floor. They do not affect a move.
function trackPrint(x,y,angle,r,color){
 ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(r,r);
 for(let j=0;j<4;j++){
   ctx.save();ctx.translate(j===1||j===2?.17:.064,(j-1.5)*.148);ctx.scale(1.26,1);
   circle(0,0,.063,color);ctx.restore()
 }
 robe('M-.19 -.07Q-.24 -.24 -.07 -.16Q.11 0 -.07 .16Q-.24 .24 -.19 .07Z',color);
 ctx.restore();
}
function oldTracks(){
 const level=min(9,world.params.group);
 const random=seeded(741+level);
 const stages=[
  [[-2.8,3,.35,3]], [[2.85,-3,.3,3]], [[-4.8,-2.2,-.2,3]],
  [[-2.1,3.23,-.16,5]], [[-4,3.75,-.18,3]], [[-4,-3,.25,3],[2.4,2.9,-.15,5]],
  [[-3,-3.6,.15,4],[2,3.95,-.5,4]], [[-4,-3,.15,6]],
  [[-4.5,-2.8,.1,6],[-5,-3.3,.25,5],[1.8,3.2,-.55,6]],
  [[-4.3,-1,.2,5],[-2.25,-3,1.25,7],[.8,-.4,.25,5],[1.8,-3.75,1.59,7]]
 ];
 for(let [u,v,a,n] of stages[min(9,level)]||[]){
  for(let j=0;j<n;j++){
   const m=(j%2?.21:-.21)+(random()-.5)*.13;
   const x=u+j*.94*cos(a)-m*sin(a),y=v+j*.94*sin(a)+m*cos(a);
   const r=1.13+random()*.25;
   if(abs(y)>4.5)continue;
   ctx.globalAlpha=(level===9?.36:.45)+.33*random();
   trackPrint(x-.03,y-.045,a,r,'#94a2856b');trackPrint(x,y,a,r,'#0b191cf2');
  }
 }
 ctx.globalAlpha=1;
}
// Lay out the decorated surface along the long axis of the prism.
// Local x runs along the opening and local y across it.
function facing(b){
 const w=b.x1-b.x0,h=b.y1-b.y0;
 ctx.translate(b.x0,b.y0);ctx.transform(1,b.a,0,1,0,0);
 if(w>=h)return [w,h];
 ctx.transform(0,1,1,0,0,0);return [h,w]
}
function lintel(b,top=false,lit=false){
 ctx.save();
 const [l,d]=facing(ferry&&b.b&&!b.a?{...b,a:b.b}:b);
 if(!top){
  rect(0,-.05,l,d+.1,'#0a1c1b');
  rect(.06,.03,l-.12,d-.06,blend(0,0,0,d,'#103f39','#256457','#15493c'));
  for(let j=.25;j<l-.12;j+=.38)line(j,.04,j,d-.04,'#0a211f80',.033);
 }else{
  // The two rails catch the light while the stern or pole is beneath them.
  if(lit){
    rect(0,0,l,d,'#7af3bd2c');
    for(const v of [0,d]){
      rect(0,v-.2,l,.4,blend(0,v-.2,0,v+.2,'#43ffc400','#6bffce85','#43ffc400'))
    }
  }
  for(let side of [0,1]){
   ctx.save();ctx.translate(0,side*d);ctx.scale(1,side?-1:1);
   rect(0,0,l,.115,'#09211b');rect(0,.023,l,lit?.085:.057,lit?'#efffcb':'#8ceac1');
   rect(.12,.093,l-.24,.031,'#48b695');
   ctx.restore()
  }
  for(let j of [0,l-.19]){
   rect(j,0,.19,d,'#284438');rect(j+.038,0,.09,d,'#a88149');
   line(j+.042,.025,j+.042,d-.035,'#ffe7a4',.04)
  }
  const n=max(1,Math.round(l/.76));
  for(let j=0;j<n;j++){
   const u=.18+(l-.36)*(j+.5)/n,q=(l-.36)/(2*n);
   ctx.beginPath();ctx.moveTo(u-q,.11);ctx.bezierCurveTo(u-q,d-.02,u+q,d-.02,u+q,.11);
   edge('#091f1ecc',.13);edge(lit?'#daffdd':'#9ef3cb',lit?.081:.053);
   diamond(u,d-.11,.083,'#ffdb95',.105)
  }
 }
 ctx.restore()
}
function drawBars(b,active){
 ctx.save();
 const [l,d]=facing(b),t=active?'#86ffdf':'#89caff';
 if(!active){
  rect(0,0,l,d,'#091b30dd');
  for(const v of [.05,d-.05])line(0,v,l,v,'#478dcb',.048);
  const n=Math.max(4,Math.round(l/.37));
  for(let j=0;j<n;j++){
   const x=(j+.5)*l/n;
   rect(x-.087,-.02,.174,d+.04,blend(x-.087,0,x+.087,0,'#4074a6','#c4eeff','#688ebe','#2e496a'));
   diamond(x,d/2,.086,'#122543',.113);
  }
  line(0,d/2,l,d/2,'#3c77a3',.06);
  circle(l/2,d/2,.32,'#0d263c','#a6ddff',.045);
  shackle(l/2,d/2,.57,'#c6eaff')
 }else{
  ctx.setLineDash([.11,.17]);line(.11,d/2,l-.11,d/2,'#71dabe67',.043);ctx.setLineDash([])
 }
 for(let x of [-.09,l+.01]){
  surround(x+.04,d/2,.72,[active?'#2de8a988':'#49b7ff7a','#1469cf00']);
  rect(x,-.07,.08,d+.14,t)
 }
 ctx.restore()
}
function shackle(u,v,s,t){
 ctx.save();ctx.translate(u,v);ctx.scale(s,s);
 ctx.beginPath();ctx.arc(0,.08,.17,0,Math.PI);edge(t,.087);
 rect(-.212,-.225,.424,.356,t);
 circle(0,-.025,.061,'#11273a');rect(-.03,-.164,.06,.14,'#11273a');
 ctx.restore()
}
function pressureDisk(p,top){
 const {u,v,r,open}=p,t=open?'#94ffda':'#9cdaff';
 ctx.save();ctx.translate(u,v);
 if(!top){
  surround(0,0,1.85*r,[open?'#44d89d99':'#55b6ffae','#2555a000']);
  circle(0,0,r+.018,'#0a1b2a','#091828',.077);
  circle(0,0,r-.07,open?'#125044':blend(0,r,0,-r,'#3573bb','#102b50'),t,.076);
  circle(0,0,r-.21,null,open?'#7bf3cd':'#82c8ff',.027);
  if(!open)shackle(0,0,1.4,'#d5f3ff');
 }else{
  ctx.beginPath();
  for(let i=0;i<4;i++){
   const a=i*tau/4+.15;ctx.moveTo(cos(a)*r,sin(a)*r);
   ctx.arc(0,0,r,a,a+tau/4-.3)
  }
  edge(open?'#072728cc':'#091e2a',.094);edge(t,.052);
  for(let i=0;i<4;i++){ctx.rotate(tau/4);diamond(0,r,.082,t,.12)}
  if(open){
    // Keep the waist clasp visible as it crosses the plate.
    const d=Math.hypot(u,v);
    if(d<.68){const a=d>.05?Math.atan2(v,u):Math.PI/2;ctx.translate(.75*r*cos(a),.75*r*sin(a))}
    circle(0,0,.29,'#10372fde',t,.04);
    poly([-.128,0,-.031,-.096,.157,.107],null,'#bfffe6',.069,false)
  }
 }
 ctx.restore()
}
// Cache one full-height copy of each lintel for a visual overlap test.
const railProbes=new WeakMap();
function underRail(b,z){
 const fixed=Number(!!review?.freeze);
 let variants=railProbes.get(b);
 if(!variants){variants=[];railProbes.set(b,variants)}
 if(!variants[fixed]){
   const p=world.params;
   variants[fixed]=room({...p,stones:[{...b,kind:'pier'}],plate:null},fixed)
 }
 return variants[fixed].gap(z,null,0)<-1e-7
}
function archFront(x,y,f,z){
 for(const b of world.params.stones){
  if(b.kind!=='arch')continue;
  ctx.save();ctx.transform(1,-f,0,1,-x,-y+f*x);lintel(b,true,ferry&&underRail(b,z));ctx.restore()
 }
}

// Sight and press-and-hold share the collision model’s exact outline.
const trace=document.createElement('canvas');
trace.width=trace.height=640;
const traceInk=trace.getContext('2d');
function silhouette(angle,bend,blocked,current=false){
 const spine=figure(angle,bend),ink=traceInk;
 ink.setTransform(64,0,0,-64,320,320);
 ink.clearRect(-5,-5,10,10);
 ink.fillStyle=blocked?'#ff926e':current?'#fff3cacf':'#fff1bc';
 ink.fill(skin(spine));
 ink.globalCompositeOperation='destination-out';
 ink.fill(skin(spine,0,7,-.058));
 ink.globalCompositeOperation='source-over';
 if(!ferry){
   ink.fillStyle=blocked?'#ff562444':'#fbe9b03a';
   ink.fill(skin(spine,0,7,-.058))
 }
 ctx.save();ctx.scale(1,-1);ctx.drawImage(trace,-5,-5,10,10);ctx.restore();
 if(!current)circle(0,0,.255,null,blocked?'#ff926e':'#fff1bc',.05)
}
// The clasp path in the masonry frame. Each step lies on a parabola,
// so even the replay uses the true intermediate point of each slide.
function routeInk(){
 const r=review,path=log();
 const end=r.freeze?r.last:path.length-1;
 ctx.save();
 for(let pass of [0,1]){
  ctx.beginPath();
  const [x,y]=world.pose(path[0]);ctx.moveTo(x,y);
  for(let k=1;k<=end;k++){
    const c=r.commands[k],s=path[k-1];
    const t=r.freeze&&r.hit&&k===r.last?r.hit.t:1;
    const [u,v]=world.pose(s),[a,b]=world.pose(act(s,c,t/2)),[m,n]=world.pose(act(s,c,t));
    ctx.quadraticCurveTo(2*a-(u+m)/2,2*b-(v+n)/2,m,n)
  }
  if(pass)ctx.setLineDash([.13,.12]);
  edge(pass?'#ffdf97df':'#122222cf',pass?.066:.119)
 }
 ctx.setLineDash([]);
 for(let i=0;i<=end;i++){
  if(r.hit&&r.freeze&&i===end)continue;
  const [u,v]=world.pose(path[i]);
  if(i>0&&(path[i-1][0]===path[i][0]&&path[i-1][1]===path[i][1]))continue;
  circle(u,v,i?.085:.145,i<=r.pos?'#ffe5a8':'#143638','#f4cd86',.032);
 }
 ctx.restore()
}
function drawGate(state){
 const [x,y,f,a,b]=world.pose(state);
 if(sight&&!review&&!wonGame){
  let r=world.params.r;
  ctx.fillStyle='#78efbb36';ctx.fill(skin(figure(a,b),0,7,r));
  for(const s of world.params.stones){
   const p=s.xy.map((k,j)=>j%2?k-y-f*(s.xy[j-1]-x):k-x);
   poly(p,null,'#ffe4a650',2*r)
  }
 }
}
function tick(x,y){
 surround(x,y,.98,['#79efc47a','#68dd9b00']);
 circle(x,y,.355,'#10372f','#90f0c4',.054);
 poly([x-.16,y+.006,x-.038,y-.115,x+.19,y+.13],null,'#baffdc',.075,false)
}
function gateMarks(state,info){
 const [x,y,f,a,b]=world.pose(state);
 const body=figure(a,b);
 for(let i=0;i<2;i++){
   const sign=i*2-1,lit=info.lit[i];
   const r=world.params.r,stone=world.params.stones[i],z=(i?stone.y0:stone.y1)-y+f*x;
   if(lit){tick(-x,z+sign*.52);continue}
   let u,v,q=info.near[i];
   if(info.gaps[i]<1.66&&Number.isFinite(q.part)){
     const j=Math.floor(q.part),p=body[j],p1=body[j+1]||p,d=q.part-j;
     const dx=p.x+(p1.x-p.x)*d-q.x,dy=p.y+(p1.y-p.y)*d-q.y;
     const h=r/Math.hypot(dx,dy);
     u=q.x+dx*h;v=q.y+dy*h
   }else{
     const h=-sign*r/Math.hypot(1,f);
     u=-x+f*h;v=z+h
   }
   surround(u,v,1.05,['#fff5b88c','#e3bc6700']);
   const g=ctx.createRadialGradient(u-.12,v+.15,.03,u,v,r);
   g.addColorStop(0,'#ffffff');g.addColorStop(.58,'#fbefc1');g.addColorStop(1,'#ae834c');
   circle(u,v,r-.018,g,'#ffefbd',.036);
  }
}

function redraw(state,ghost=null,hit=null,flare=0){
 const [x,y,f,a,bend]=world.pose(state),v=state[1]*DY;
 const {width:w,height:h}=canvas.getBoundingClientRect();
 if(!h||!w)return;
 const pr=min(3,devicePixelRatio||1),W=Math.round(w*pr),H=Math.round(h*pr);
 if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
 const sc=min(w/15.05,h/(world.params.r?12.6:10.7));
 const dx=bound((x-(world.loop?10:0))*(world.loop ? .108 : .207),-1.12,1.12);
 const dy=bound((v-.5*world.params.m*x*x/L)*.12,-.48,.48);
 const cx=w/2+sc*dx,cy=h/2-sc*dy;
 ctx.setTransform(W/w,0,0,H/h,0,0);
 rect(0,0,w,h,'#071215');
 ctx.save();ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();ctx.translate(cx,cy);ctx.scale(sc,-sc);
 ctx.lineCap='round';ctx.lineJoin='round';
 ctx.save();ctx.transform(1,-f,0,1,-x,-y+f*x);
 const wide=tileWidth+2/60;
 ctx.save();ctx.scale(1,-1);
 const k=world.loop?Math.round(x/L):0;
 for(let i=world.loop?k-1:0;i<=(world.loop?k+1:0);i++){
   if(abs(i*L-x)<tileWidth/2+10)ctx.drawImage(texture,i*L-wide/2,-16,wide,32)
 }
 ctx.restore();
 const plate=world.params.plate?world.pressure(state):null;
 if(plate&&plate.open!==lastRaised)scenePaint(plate.open);
 if(plate){
  const door=world.params.stones[world.gateIndex];
  drawBars(door,plate.open);
  if(ghost){
    const willOpen=world.pressure(ghost).open;
    if(willOpen!==plate.open||hit?.wall?.kind==='gate'){
      ctx.save();ctx.setLineDash([.14,.10]);
      poly(door.xy,null,hit?'#ff9b75':willOpen?'#90ffdc':'#f3d390',.08);
      ctx.restore()
    }
  }
 }

 if(review)routeInk();
 if(hit?.wall)poly(hit.wall.xy,'#ff70462b','#ff9f73',.06);
 ctx.restore();
 if(plate)pressureDisk(plate,false);
 const tx=k*L-x,ty=-y-f*tx;

 const guard=!!world.params.r;
 if(guard)drawGate(state);
 if(!guard&&flare>0)surround(tx,ty,1.5+2*flare,['#fcdf9f99','#fab94844','#e4ae4600']);
 const visible=abs(cx+sc*tx-w/2)<w/2-sc*.46&&abs(cy-sc*ty-h/2)<h/2-sc*.46;
 if(!guard&&visible){
   circle(tx,ty,.44,null,'#ffefb6',.05);
   diamond(tx,ty,.16,'#ffe9af',.21);
 }

 if(sight&&!review&&!wonGame)sightLines(state);
 if(ferry)skiff(a,bend,{x,y,f,raised:plate?.open});
 else{
   surround(0,0,2.85,['#49efb317','#46e4a20b','#46e4a200']);
   echidna(a,bend)
 }
 archFront(x,y,f,state);
 if(plate)pressureDisk(plate,true);
 if(guard&&(!wonGame||review))gateMarks(state,world.goalInfo(state));

 if(ferry&&sight&&!review&&!wonGame&&!ghost)silhouette(a,bend,false,true);
 if(!ferry&&sight&&!review&&!wonGame){ctx.strokeStyle='#c0ffe0';ctx.lineWidth=.038;
   const sp=figure(a,bend);
   for(let j=0;j<sp.length;j++){
     circle(sp[j].x,sp[j].y,sp[j].r,null,'#eaffdc5a',.021)
   }
 }
 if(ghost){
   const [gx,gy,gf,ga,gb]=world.pose(ghost);
   ctx.save();ctx.translate(gx-x,gy-y-f*(gx-x));ctx.transform(1,gf-f,0,1,0,0);
   silhouette(ga,gb,!!hit);ctx.restore()
 }
 if(hit?.wall){
   let u=hit.wx-x,vy=hit.wy-y-u*f;
   circle(u,vy,.285,'#8c3020','#ffba8d',.04);
   line(u-.108,vy-.108,u+.108,vy+.108,'#fff1dd',.062);
   line(u-.108,vy+.108,u+.108,vy-.108,'#fff1dd',.062)
 }
 ctx.restore();
 const shade=ctx.createRadialGradient(w/2,h/2,min(w,h)*.25,w/2,h/2,Math.hypot(w,h)*.52);
 shade.addColorStop(0,'#05131700');shade.addColorStop(.78,'#050e1234');shade.addColorStop(1,'#01090d99');
 rect(0,0,w,h,shade);
 if(!guard&&!visible&&(!world.loop||abs(x-k*L)<7.5)){
   // Only one sun exists. Off camera, point toward its nearest projection.
   let u=bound(cx+tx*sc,13,w-13),v=bound(cy-ty*sc,16,h-16);
   ctx.save();ctx.translate(u,v);ctx.rotate(Math.atan2(-ty,tx));poly([-5,7,6,0,-5,-7,-3,0],'#f7cf76','#24180b',1);ctx.restore();
 }
 $('degrees').textContent=(Math.round(a*180/Math.PI)+360)%360+'°';

}

// A separate walk and a move hint table for each chamber. Shear is the same throughout.
const roman=['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII'];
const goal='Bring the gold clasp at Echidna’s waist to the sun.';
const hasArch=p=>p.stones.some(b=>b.kind==='arch');
const prompts=rooms.map(p=>{
 if(p.r)return 'Span the opening. Leave no gap wide enough for a pearl.';
 if(p.plate&&hasArch(p))return 'The blue stone lifts the bars. Only the tail fits under the arch. Reach the sun.';
 if(p.plate)return 'The blue stone lifts the bars. Bring the clasp to the sun.';
 return hasArch(p)?'Only the tail fits under a green arch. Bring the clasp to the sun.':goal
});
function objective(p){
 if(ferry)return crossingObjective(p);
 if(p.r)return 'Span the opening without touching either stone. A pearl marks each gap. When the pearl can no longer fit, a check mark takes its place. You need both checks at once. <b>Sight</b> shows how close you are. The colored bands should meet at both ends.';
 const start='Bring the <b>gold clasp</b> at Echidna’s waist to the center of the sun. ';
 if(p.plate){
   const gate='Any part of her body can press the <strong class="blue">blue stone</strong>. The bars stay up while she holds it down. You can’t release the stone if the bars would catch her. ';
   return start+gate+(hasArch(p)?'Only the tail fits under the <strong class="green">green arch</strong>.':'You can finish with the bars up.')
 }
 if(hasArch(p))return start+'Only her tail fits under a <strong class="green">green arch</strong>. Her head, shoulders and clasp must go around.';
 return start+'She can slide sideways or back up without turning.'
}
function progress(s){
 if(ferry)return crossingProgress(s);
 if(world.params.r){
   const [below,above]=world.goalInfo(s).lit;
   return below&&above?'Both gaps are closed.':below?'Lower gap closed. The upper pearl still fits.':above?'Upper gap closed. The lower pearl still fits.':prompts[level]
 }
 if(world.won(s))return 'The clasp reaches the sun.';
 if(world.params.plate){
   if(world.pressure(s).open)return 'The bars are up. Keep the stone pressed until she’s clear.';
   if(hasArch(world.params)&&s[0]>world.params.stones[world.gateIndex].x1)return 'The bars have dropped. Bring the clasp to the sun.';
   return 'The bars are down. Any part of her body can press the stone.'
 }
 if(level===0&&log().length>1)return 'Keep an eye on the floor as you slide toward the sun.';
 if(level===1&&log().length>2)return 'The curved arrows turn Echidna 10° at a time.';
 if(level===2&&log().length>2)return 'Hold an arrow to preview a move. Drag clear of the arrows to cancel.';
 return prompts[level]
}
const wording={E:'Right',W:'Left',N:'Up',S:'Down',P:'Counterclockwise',M:'Clockwise'};
const describe=c=>parts[c]?wording[parts[c][1]]+' + '+wording[parts[c][0]].toLowerCase():wording[c];

const boatTypes=['Backwater','The Narrows','The Mole','The Lock','The Slip','The Transfer'];
const notices=['Singuli ascendant.','Navis vacua redeat.'];
const tips=[
 'The pole leads the way. Where will its tip be when the ring reaches the sun?',
 'Watch the first arch as you steer the bow through the second gap.',
 'The pole can slip under the green span. How far past the sun must the ring go to get around the end?',
 'Once the ring is through the gate, what can still hold the blue stone down?',
 'Look for the free end of the quay. How far back must you go to swing the bow around it?',
 'The stern goes through first. What will hold the stone down once the stern is past?'
];
function crossingObjective(p){
 return 'Bring the <b>gold ring</b> on Charon’s ferry to the center of the sun.'+
 (hasArch(p)?' Only the pole and stern fit under a <strong class="green">green arch</strong>. The arch lights up while either is underneath.':'')+
 (p.plate?' The bars stay up while the boat or pole presses the <strong class="blue">blue stone</strong>. You can’t release the stone if the bars would catch either one.':'')
}
function promptText(){
 const p=world.params;
 if(p.family===4)return 'Take the ring around the end of the quay to the sun.';
 if(p.plate)return 'The blue stone lifts the bars. Bring the ring to the sun.';
 if(hasArch(p))return 'Bring the ring to the sun. The pole and stern fit under green arches.';
 return 'Bring the gold ring to the sun. Watch the tip of the pole.'
}
function crossingProgress(s){
 if(world.won(s))return 'The ring reaches the sun.';
 if(world.params.plate)return world.pressure(s).open?'The bars are up. Keep the stone pressed until the ferry is clear.':'The bars are down. The boat or the pole can press the stone.';
 return promptText()
}


const OPENING={"p":{"s":0.23664573884103446,"m":2,"stones":[{"x0":-7.21,"x1":-6.489999999999999,"y0":-5.5,"y1":0.8430842229561417,"a":0,"b":-0.44335426115896553,"kind":"pier","xy":[-7.21,-5.5,-6.489999999999999,-5.5,-6.489999999999999,0.5238691549216863,-7.21,0.8430842229561417]},{"x0":-7.21,"x1":-6.489999999999999,"y0":2.5330842229561417,"y1":5.5,"a":-0.44335426115896553,"b":0,"kind":"pier","xy":[-7.21,2.5330842229561417,-6.489999999999999,2.213869154921686,-6.489999999999999,5.5,-7.21,5.5]},{"x0":-3.269236491313169,"x1":-2.7473511082586253,"y0":-5.5,"y1":-1.15510661238442,"a":0,"b":0.6425355189013062,"kind":"pier","xy":[-3.269236491313169,-5.5,-2.7473511082586253,-5.5,-2.7473511082586253,-0.8197767169764618,-3.269236491313169,-1.15510661238442]},{"x0":-3.269236491313169,"x1":-2.7473511082586253,"y0":0.9588319135447425,"y1":5.5,"a":0.6425355189013062,"b":0,"kind":"arch","xy":[-3.269236491313169,0.9588319135447425,-2.7473511082586253,1.2941618089527007,-2.7473511082586253,5.5,-3.269236491313169,5.5]},{"x0":-1.7351919888790115,"x1":-1.0891377639722664,"y0":-5.5,"y1":-1.0242920988652213,"a":0,"b":-0.4650654684833717,"kind":"pier","xy":[-1.7351919888790115,-5.5,-1.0891377639722664,-5.5,-1.0891377639722664,-1.3247496096371383,-1.7351919888790115,-1.0242920988652213]},{"x0":-1.7351919888790115,"x1":-1.0891377639722664,"y0":0.9903561845136052,"y1":5.5,"a":-0.4650654684833717,"b":0,"kind":"arch","xy":[-1.7351919888790115,0.9903561845136052,-1.0891377639722664,0.6898986737416881,-1.0891377639722664,5.5,-1.7351919888790115,5.5]},{"x0":1.1032792563729454,"x1":1.6909685742564033,"y0":-5.5,"y1":-0.18888855746452296,"a":0,"b":0.845988467929419,"kind":"pier","xy":[1.1032792563729454,-5.5,1.6909685742564033,-5.5,1.6909685742564033,0.3082898281901889,1.1032792563729454,-0.18888855746452296]},{"x0":1.1032792563729454,"x1":1.6909685742564033,"y0":1.7149611255659856,"y1":5.5,"a":0.845988467929419,"b":0,"kind":"pier","xy":[1.1032792563729454,1.7149611255659856,1.6909685742564033,2.2121395112206974,1.6909685742564033,5.5,1.1032792563729454,5.5]}],"start":[-5,0,33,0],"nar":true,"family":1},"hints":[[-35389340,"P"],[-35389336,"N"],[-35389344,"P"],[-35389229,"E"],[-35389341,"P"],[-35389451,"e"],[-35389339,"P"],[-28311341,"E"],[-42467117,"E"],[-35389337,"N"],[-35389225,"E"],[-35389455,"P"],[-21233453,"E"],[-28311337,"E"],[-42467113,"E"],[-28311338,"E"],[-42467114,"E"],[-35389330,"M"],[-35389230,"E"],[-35389450,"e"],[-14155565,"S"],[-21233449,"M"],[-21233450,"M"],[-35389226,"E"],[-28311442,"M"],[-28311342,"E"],[-42467218,"E"],[-42467118,"E"],[-42467219,"E"],[-35389223,"S"],[-35389227,"E"],[-14155673,"E"],[-14155569,"P"],[-21233554,"d"],[-21233454,"E"],[-35389331,"M"],[-28311339,"E"],[-42467215,"M"],[-42467115,"E"],[-35389219,"M"],[-7077785,"M"],[-14155669,"E"],[-14155564,"S"],[-14155572,"P"],[-42467108,"E"],[-42467220,"E"],[-35389216,"M"],[-35389224,"S"],[-7077893,"N"],[-7077781,"M"],[-7077789,"M"],[-7077782,"M"],[-14155774,"E"],[-14155674,"E"],[-21233459,"E"],[-14155567,"P"],[-14155575,"P"],[-35389220,"M"],[-42467216,"M"],[-42467104,"M"],[-42467105,"M"],[-35389221,"M"],[-14155670,"E"],[-7077886,"M"],[-7077786,"M"],[-7077784,"M"],[-7077792,"M"],[-7077887,"M"],[-14155771,"M"],[-14155671,"E"],[-14155571,"P"],[-21233455,"E"],[-21233463,"P"],[-14155570,"P"],[-14155578,"P"],[-42467101,"M"],[-42467109,"E"],[-14155775,"E"],[-7077783,"M"],[-7077787,"M"],[-7077795,"M"],[-14155776,"E"],[-14155568,"P"],[-21233460,"E"],[-21233458,"E"],[-14155573,"P"],[-42467106,"M"],[-7077790,"M"],[-7077798,"E"],[-7077793,"M"],[-35389228,"E"],[-35389452,"e"],[-42467235,"P"],[-35389338,"N"],[-14155566,"S"],[-42467107,"E"],[-14155672,"E"],[-35389105,"M"],[-7077892,"N"],[-42467217,"M"],[-42467230,"a"],[-35389110,"h"]],"route":"PNEEESEMMMME","d":12,"e":9,"n":106,"stuck":1,"branches":12,"both":true,"updown":true,"cross":false,"essential":true,"seed":14,"k":1,"back":false,"anchor":14,"attempt":0,"searches":1,"ms":0};
const crossings=[],recent=[];
// Retain the most recent twelve routes. Generate a single crossing ahead.
const kinds=[1,4,5,0,3,2];
let nextTrip=null,worker=null,request=null,completed=0,serial=0,objectURL;
function storyName(r){return '№ '+r.serial+' · '+boatTypes[r.k]}
function addTrip(q){
 q.path=[q.p.start];q.best=Infinity;q.serial=++serial;
 if(book.length>=12)book.shift();
 book.push(q);
 recent.unshift(q.route);if(recent.length>48)recent.pop();

 enter(book.length-1);
 plan()
}
function unlockNext(){
 if(!ferry)return;
 $('more').disabled=!nextTrip;
 $('more').textContent=nextTrip?'New crossing':'Charting a crossing…';
 const movingOn=level+1<book.length;
 $('next').disabled=!movingOn&&!nextTrip;
 $('next').textContent=movingOn?'Crossing '+book[level+1].serial+'  →':nextTrip?'Next crossing  →':'Charting a crossing…'
}
function accept(q){
 nextTrip=q;request=null;unlockNext()
}
let pendingDraw=null;
function localWork(){
 // Yield after each candidate. Suspend the fallback entirely in the descent.
 if(!request||worker||pendingDraw)return;
 const job=request,task=drawChannel(...job);
 function tick(){
   if(request!==job||worker){pendingDraw=null;return}
   if(!ferry){pendingDraw=tick;return}
   const step=task.next();
   if(step.done){pendingDraw=null;accept(step.value)}
   else setTimeout(tick,24)
 }
 pendingDraw=true;setTimeout(tick,24)
}
function startWorker(){
 if(typeof Worker==='undefined')return;
 try{
   const js='"use strict";const {generate}=('+makeRules.toString()+')();self.onmessage=e=>postMessage(generate(...e.data));';
   objectURL=URL.createObjectURL(new Blob([js],{type:'text/javascript'}));
   worker=new Worker(objectURL);
   worker.onmessage=e=>accept(e.data);
   worker.onerror=e=>{e.preventDefault();worker.terminate();worker=null;localWork()}
 }catch{worker=null}
 finally{if(objectURL)URL.revokeObjectURL(objectURL)}
}
function plan(){
 if(serial%kinds.length===0){
   do{
     for(let i=kinds.length-1;i>0;i--){
       const j=Math.floor(Math.random()*(i+1));[kinds[i],kinds[j]]=[kinds[j],kinds[i]]
     }
   }while(kinds[0]===book.at(-1).k)
 }
 request=[Math.floor(Math.random()*4294967296),kinds[serial%kinds.length],!!(serial%2),recent.slice()];
 unlockNext();
 if(worker){
   try{worker.postMessage(request);return}
   catch{worker.terminate();worker=null}
 }
 localWork()
}
function takeNext(){
 if(!ferry||!nextTrip)return;
 $('chooser').close();const trip=nextTrip;nextTrip=null;addTrip(trip)
}

// One suggested action for each solvable position. The compressed lookup
// comes from reverse search. Collision and victory never consult it.
const guidesByKey={"bank":"4qnpZAISAgLiDAICAgICAgICAgICAgICAgICogsCAgICAgICAgICAgICAgICAgICAhICwgoCAgICAgICAgICAgICAgICAgICAhIC8gQCMvIEAgICAgICAgICAgICAgIEBAQCAgISAvIEAhICAhUFImIiAuACAAAAAAAAAAAAAAAFBQUEBAQEBAQSAvIEAhUFBQUFBQUFBQQEBAQEBAQEBAICAtACAAAAAAAFBQUAAAAAAAAEBAQEBAQSAvAEABUFBQUFBQUFBQQEBAQEBAQEBAAAANACAAAFBQUFBQUFBQUAAAAEBAQEBAQQAPMEAxUFBQUFBQUFBQQEBAQEBAQEBAMDA9MCAwMDAwMFBQUFBQUFBQUEBAQEBAQTA/MEAxMDAwUFBQUFBQQEBAQEBAQEBAMDA9MCAwMDAwMDAwMFBQUFBQUUBCOjBQMTAwMDAwMFBQUEBAQEBAQEBAQDAwPTAgMDAwMDAwMDAwMDJYMGAxMDAwMDAwMDAwQEBAQEBAMDAwMDA9MCAwMDAwMTAyOzBgMTAwMDAwMDAwMDAwMDAwMDAwMDAwPTAgMDEwMj4wYDEwMDAwMDwwEDA+MCAyODDcLBaiICArIMIgICAgICAgICAgICAgICAgICwgoiAhICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAiDCByICEgICAgICAgICAgICAgICAgICAgICAgICAgICBAQEAgICAgICAgICILADMjLSAiICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQQEBAQEBAICAgICAiCwAyICEgICFQX0AQQUBAQCAgICAgICAgICAgICAgIAAAAAAAAAAAAAAAAFBQUFBQUEBAQEBAQEBAQCAgIgsAMiAhUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAUFBQQEBAQEBAQEBAQEBCCwAyUFFQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAAAAAAABQUFAAAAAAAABQUFBQUFAAAAAAAABAQEBAQEBAQEBAQEILADIwMVBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMFBQUDAwMDAwMFBQUFBQUFBQUDAwMEBAQEBAQEBAQEBAQgsAMjAxMDAwUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwUFBQMDAwMDAwMDAwUFBQUFBQUFBQQEBAQEBAQEBAMDAyCwAyMDEwMDAwMDBQUFBQUFBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDBQUFAwMDAwMDAwMDAwMDBQUFFQUj8AQjAxMDAwMDAwMDAwUFBQQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwUFBQMDAwMDAwMDAwMDAxMD0AUjAxMDAwMDAwMDAwMDAwQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwMDAwUFBQMDAwMDAwMDAyOABiMDEwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFAwMDAwMDI7AGIwMTAwPTAgMDAwMDAwMDAwMDAwMDBQUFAwMDI9MLAwMDAwMFBQUjwsFqIgICAgICAgICAgIC0gbCBCICAgICAgICAgICAgICAgICAgICAgICAgICApIBAgICAgICAgIg8AEyAiLiAyICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQQEBAQEBAICAgICAgICAgICAiDwASICAgICAiKEAyICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQQEBAQEBAQEBAICAgICAgICAiDwASICAgICAgICAhUFpAIEFAQEBAQEAgICAgICAgICAgICAgICAAAAAAAABQUFBQUFBQUFBAQEBAQEBAQEBAQEAgICAgICIPABIgICAgICBQUFBQUFBQUFFQUiAiQEFAQEBAQEBAQEBAQEBAQEAgICAgICAAAAAAAABQUFBQUFAAAABQUFBQUFBAQEBAQEBAQEBAQEBAQEAgICIPABIAAABQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAAABQUFAAAABQUFBQUFBQUFAAAABQUFBAQEBAQEBAQEBAQEBAQEBAQEIPABIwMDAwMDBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDBQUFAwMDAwMDBQUFBQUFAwMDAwMDBAQEBAQEBAQEBAQEBAQEAwMDIPABIwMDAwMDAwMDBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDBQUFAwMDAwMDBQUFBQUFBQUFAwMDBAQEBAQEBAQEBAQEAwMDAwMDIPABIwMDAwMDAwMDAwMDBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDBQUFAwMDAwMDAwMDBQUFBQUFBQUFBAQEBAQEBAQEAwMDAwMDAwMDIPABIwMDAwMDAwMDAwMDAwMDBQUFBQUFBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDBQUFAwMDAwMDAwMDAwMDFQUjwwEjAzDwASMDAwMDAwMDAwMDAwMDAwMDAwUFBQQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwUFBQMDAwMDAwMDAxMDoAUjAwMDAwMDAwMDAwMDAwMDAwMDAwMEBAQEBAQDAwMDAwMDAwMDAwMDAwMDAwMDAwMFBQUDAwMDAwMj0AUjAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMFBQUDAwMjgAYjAwMDAwPjAwMDAwMDAwMDAwMDBQUFI4MN0q1qAgICAgIi0gUCEgICAgICogUCAgICAgICAgICAiLyBAISAgICAgICAgICAgICAgICAgICAgLSAgICAgICAgICAgICAgICAgICAgICAgICIpIEAhICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQQEBAQEBAQEBAICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAiK0AwQUBAQCAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIVBaICJAQUBAQEBAQEBAQCAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUVBWIkBBQEBAQEBAQEBAQEBAQEBAQEBAICAgAAAAUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAgAAAAAAAAAAAAAAAAUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAAAAAUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAAAAAAAAAMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAAAAAMDAwUFBQMDAwUFBQUFBQUFBQMDAwUFBQQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwUFBQMDAwMDAwUFBQUFBQMDAwMDAwQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwUFBQMDAwMDAwUFBQUFBQUFBQMDAwQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwUFBQMDAwMDAwMDAwUFBQUFBSWTAQMTAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMFBQUFBQUEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMFBQUDAwMDAwMDAwMTA9MCAxMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwUFBQQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwUFBQMDAwMDAyOzAwMTAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMEBAQEBAQDAwMDAwMDAwMDAwMDAwMDAwMDAwMFBQUDAwMjkwQjAwMDAwMDAwMDAwMDAwMDAwMDAwODAwMDAwMDAwMDAwMDAwMDAwMDBQUFI/MEIwMTAwMDAwPTBQMDAwMDJdKtagICEgKyDAICAgICAgICEgKSBwISAgKCAwICAgICAgICAgICAgICAgICAgICEgLiBgISAgIFBQUFBQUFBQUEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgICAgICAgISAoIGAhUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAICAgICAgICAgICAgICAgICAgICAgICAgICAhUFIqQCMgLyAQIVBQUBAQUBAQEFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUVBSJiJAQEBAQEEgLCASAAACUBARUFBQEBAQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgAAAAAAAAAAAAUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQEBAQEBAREBlAEgAAAlMQERAQEFBQUBAQEEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQAAAADAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQTA2QwACNjAxUFBQUFBQMDAwQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBBMDMDzTAQMVBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQTAwQxAfMBAxMDAwUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBBEBowIDEwMDAwMDBQUFI2QEFAQEAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBAQEBAQEAwMDI6MCAxMDAyOjAgMTAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUEBAQDAwMTA+MCM4MDIwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFBQUFAwMDAwMDEwPjBiMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDA6MCAwMTA5MHIwMDAwMDAwMDAwMDgwyyqGoCIrIMAgICAgISAiLCCgICAgICAgICAgICAgICAgICAgICEgIi4gYhAQECAgEFBQUEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgISAiLBBjkBARUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAgICAgICAgICAgICAgUFBSXhBQEpMQEUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUlkgECJQWiAjUFJ2EBEgICBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAAAAAAAABQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQX0AQQgAMEBARQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFlAEkBAQTA/MBAxMDAwQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFZDwM0wIDEwMDBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQWTBAMTAwMEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUVBZMEAyMDIzQkBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUhhAYjAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUVBSGzBiMDEwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFFQXDBwMTAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwOzAgPzBwMTAwMDAwMDAwODDCMD8sBqAgICAgLxCiQEFAQEBAQEBAQEBAQEAgIC8QokBBQEBAQEBAQEBAQEBAICAtIDkQckBBQEBAQEBAQEBAQEBAICAtECAQEFBQUFBQUVBSJyMYsDRZEBJAQUBAQEBAQEBAQEBAQCAgLAAQAAAAAAkQEBAQUFBQUFBQUFBQUFBRUFIaECIAA1wQEkBBQEBAQEBAQEBAQEBAEBAbMDAwMFBQUFBQUFBQUFBQUVBSHYAQgB8QIkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAaMCAwMFBQUFBQUFBQUFBQUVBSFkSLEDJAQUBAQEBAQEBAQEBAQEBAQDAwODAwMDBQUFBQUFBQUFBQUFFQUh8QQkBBQEBAQEBAQEBAQEBAMDA7MDAwMDAwMFBQUFBQUFBQUVBSGEBiQEBAQEBAMDA7MDAwMDAwMDAwMFBQUFBQUVBSHjBiMDA7MDAwMDAwMDAwMDAwMFBQUFBQUlkwfTAwMDAwMDAwMDAwMDAwMDFQUhgJ1rAAAQAIAGJwcHFQWgBQDQ8msAAAUFBSXQBQbkBSQEBA==","sill":"4sTpZAKkDQQEBAQEBAQEBAQEAgIC1AsEBAQEBAQEBAQEBAQEBAQEBAQEBBAAxAoEBAQEBAQEBAQEBAQEBAQEBAQEBBAAggWyAvQCBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPAEABUFBRUFYiUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPMEAxAAAAAAAAUFBQUFBQUFBQUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPMEAxMDAwMDAwMDAwUFBQUFBQUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPMEAxMDAwMDAwMDAwMDAwUFBQUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPMEAxMDAwMDAwMDAwMDAwMDAwUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPMEAxMDAwMDAwMDAwMDAwMDAwMDAwUFBdQCBAQEBAQEBAQUBCCDBgMTAwMDAwMDAwMDAwMDAwMDAwMDAwPUAgQEBAQEEwPjBgMTAwMDAwMDAwMDAwMDAwMDAwMDAwPUAgQEEwOTBwMTAwMDAwMDAwMDAwMDAwMDAwMDAwPjAgPSzmokBAQCAgKCDCUFBQQEBAQEBAQEBAQEBAQEBAICApIKJQUVBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQgkgclBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQgsAM14gIlBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQgsAMgABUFBSWSASUFFQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEILADIwMTAwMAAAAFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQgsAMjAxMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCCwAyMDEwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEILADIwMTAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQgsAMjAxMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBBAAlAFAsAMjAxMDAwMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBBQEI9AFIwMTAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQTA7AGIwMTAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUEBAQTA+AGIwPjAgMDAwMDAwMDBQUFBQUFBQUFBQUFEwODDAMDBQUFFQWytGoC8gwCFQUFBAQEBAQEBAQEAgICgATiBgIVBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQg8AEyAuIDAhUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCDwASAAABUFItICAhUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCDwASAAAAAAAAAAABUFwgElBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQg8AEjAwMDAwMDAwMAAAAFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQg8AEjAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQg8AEjAwMDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQg8AEjAwMDAwMDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQg8AEjAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQQBAQQBAQEBAQEBAQEBAQEIPABIwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEFAQj9AEEFAQEIPABIwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEI4QDQPABIwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBAQEI4AGIwMDAwMDAwMDAwMDwwEDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBSO3BuMEAwMFBQUFBQUFBQUllLtqBAQUBCLyBCUFFQUFBAQEBAQEAgIClAQEBAQEBAQEBAQEBAQEBBICIpIEJQUVBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgISAiKyAyUFFQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAAAAAAAAAAAJdICJQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAAAAAAAAAAAAAAAFQUikgElBRUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBCP0ASQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBBQEI9MCJAQUBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUUBCPkAwQUBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUVBfQEBBQEBAQEBAQEBAMDA/MEAwMFBQUFBQUVBaMFJASyqGqSDQICEgKSBwL0AwQEBAQEBAQEBAQEBAQEBAQEEgK0BgQUBAQEAQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgISAtQFJAQEIQQkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQAAAAAAAAVBSKiAiUFNZIBJAQEITQkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQAAAAAAAAAAAAFBQUlwgECFQUFBQUFJWIlBQUlZCQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBSUxJQUFJZQBJAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFJQE1BSPEASQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFI/QBJAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFJaQCJAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFFQXUAiQEBAQEBAQEBCMEBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBSXUAjMDpAIEFAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFBQUFJYQGJAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFJbQGJAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDwwEDAwMDAwMDAyXkBiQEBAQEBAQEBAQEBAMDA9QLJAQEoqhqtAwEBAQEBAICAiLECgQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEIrQGIQEBFQU0BBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAiLUBQQRAQETA2QEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAAABQUFJeICggICEQEBI5QBBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwUFBQUFBSWSASUFBRUFkgEkBAQBAQH0AQQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBWIkBAQhpAIEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFFQU7NQWEAwQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUVBQKEBAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUVBeQDBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBRUF1AUEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFBQUFFQWDBiQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFFQXkBgQUBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMVBZQHBBQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDA+MCA8QHBBQEBAQEBAMDA7QMBBQEBITAagQEBAQEAQEBoQskBBQEBAQEBAQEBAEBAeICAiuBBgEBAQEBJWEkBBQEBAQEBAQEBAEBAfQBBAQEBAQAAADRBQEBAQEBAwMDI5EBJAQUBAQEBAQEBAQBAQHEAQQEyQJiAiUF9AEEBAQEBBEBoQIkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDA6ECAQEFBQUFBQUFBQUVBZQBOAixAyQEFAQEBAQEBAQEBAQEBAQEAwMDswMDAwUFBQUFBQUFBRUFoQUkBBQEBAQEBAQEBAMDA5MEAwMDAwMFBQUFBQUVBSHxBCQEFAQEBAQEBAQEAwMDkwQDAwMDAwMDAwUFBRUFIfEEJAQUBAQEBAQEBAQDAwOTBAMDAwMDAwMDAwMDBQUFJYMGJAQTAwOTBAMDAwMDAwMDAwMDEwOTBwOjBAMDAwMDAwMDAwMDEwPTCwMDAwMDAwMDAwMDEwO0gmsEBAQEBAAAABAA2AUhARUFBSXEBATU8msEBAQEBAICAhICpAskBAQwIAAABQUFJQ==","pier":"pJzpZAQSAgLkDAQEBAQEBAQEBAQEBAQEAgICpAsEBAQEBAQEBAQEBAQEBAQEBAQEBBAAxAoEBAQEBAQEBAQEBAQEBAQEBAQEBBAA8gQCNfQEBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPAEABUFBRUFIpIB9AIEBAQEBAQEBAQEBAQEBAQEBAQEBBAA8AQAFQUFBQUFBQUFBQUFBQUFBQUFBQUF1AIEBAQEBAQEBAQEBAQEBAQEBAQEBBAA8AQAFQUFBQUFBQUFBQUFBQUFBQUFBQUF1AIEBAQEBAQEBAQEBAQEBAQEBAQEBBAA8AQAFQUFBQUFBQUFBQUFBQUFBQUFBQUF1AIEBAQEBAQEBAQEBAQEBAQEBAQEBBAA8AQAFQUFBQUFBQUFBQUFBQUFBQUFBQUF1AIEBAQEBAQEBAQEBAQEBBAA0AUAFQUFBQUFBQUFBQUFBQUFBQUFBQUF1AIEBAQEBAQEBAQEBCCABgAVBQUFBQUFBQUFBQUFBQUFBQUFBQXUAgQEBAQEFAQgsAYAFQUFBQUFBQUFBQUFBQUFBQUFBQUF1AIEBAQEBCPgBgAVBQX0BAQEI4MN8sFqAvQMBBQEBAQEBAQEBAQEBAICAvQKBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAia3A7QEBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCCwAyUFNYIDAhQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCCwAyUFFQUFFQXyASUFFQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEILADJQUVBQUFBQUFBQUFBQUlAgIVBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQgsAMlBRUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCCwAyUFFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEILADJQUVBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQgsAMlBRUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCDwBCUFFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEEADQBSUFFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEEwOABiUFFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEEwOwBiUFFQUF0AIAAAUFBQQEBAQEBAQEBAQEBAQEBBMDhAwEBAQEBBMDwsFqJAQUBAQEBAQCAgKHBkL0BAQUBAQEBAQEBAQEBAQEBAQEBAQCAgKiAgICJvABJQUFJZQEBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCDwASUFBQUFBSWyAwIUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQg8AElBQUFBQUFBQUVBaICJQUVBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQg8AElBQUFBQUFBQUFBQUFBQUlkgECFQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEIPABJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEIPABJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEIPABJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEIPABJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEIPABJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEIPQBBDDwASUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBBQEI/AEJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEFAQjoAUlBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQUBCPQBSUFBQUFBeMDAwMEBAQEBAQEBAQEBAQTA/MMA4KuagICIoIGApIGAgIFBQUCAgIl8gQkBBQEBAQEBAQEBAQEBAICAuIDAgICAgICAgIFBQUCAgIFBQUlkgQkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAgUFBQICAgUFBQUFBSWyAyUFFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAgICAgICBQUFAgICBQUFBQUFBQUFFQXSAiUFFQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAgICAgICBQUFAgICBQUFBQUFBQUFBQUFFQUiwgECFQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAgICAgICBQUFAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAgICAAAABQUFAAAABQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAAAAAAAAAAABQUFAAAABQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAAAAAAAAAAABQUFAAAABQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAAAAAAAAAAABQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEIGQEFAQEBAQEBAQEAAAAAAAAAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEI6QCBBAAAAMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBBQEI4MDIwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEFAQj4wMjAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQXzAQMDBQUFBQUFBQUFBAQEBAQEBAQEBAQEEwPzBCMlBQUFBQUFBQX0BAQEBAQEBAQEEwOSu2oCAgUFBRICkgeyBAICAgICAgICBQUFAgICFQW0BiQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAgUFBQICAgUFBRUF1AUkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgIFBQUCAgIFBQUFBQUVBSLEBCQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAgUFBQICAgUFBQUFBQUFBQUFBSXyAQI1lAEkBAQEBAQRAQQkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgIFBQUCAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUlYiQEFAQEEQEEJAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAgICAAAABQUFAAAABQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFJTIlBRQEBCEEJAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAAAAAAAAAAABQUFAAAABQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFJQIlBRUFBSEEJAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAAAAAAAAAAABQUFAAAABQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFAhUFBRUFBSUEJAQEBAQEEwMEJAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAAAAAAAAAAABQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFJQIkBBQEBBEBNCQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAAAAAAAAAMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBSUCJAQUBAQRAWQkBAQEBAQj9AEEFAQEAAAAAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQUCIQERAQEhlAE0BCPUAiMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQEVBQUVBQUh0wUjAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUlswYjAxMDAwUFBQUFBQUFBQUFBaML4rVqAgIVBYIMAgICAgICAgIFBQUSAiLkBiQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAgUFBQICAhUFIoQGJAQEIQQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAgICAgICBQUFAgICBQUFFQUipAUEFAQEIQIkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAgUFBQICAgUFBQUFBQUFBRUFlAQkBAQEBAQhNAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgIFBQUCAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBcIBAhQEBAQEBCE0JAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAgICAgICBQUFAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQViJQUFBQUFEQFkJAQEEQEEBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAgUFBQICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFMiUFFQUFJWQEFAQEEwE0BBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAgUFBQAAAAUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFMgIlBWQkBAQEBAQjZAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgIAAAAFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUCBQUBASUFZAQUBAQEBAQhlAEEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAAAAAAAAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQU0JAQEBAQEBAQEIdQBM8QBBBQEBAQEBAAAAAMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFIwIiAhEBAREB8wQkBBMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFMgIRAQEl0wUjAxMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFAQElBeMGIwMTAwMDAwMFBQUFBQUFBQWjCyMDysxqJAQUBAQEBAQEBAQCAgKkCyQEBAQEBAQEBAQEBAICAsIDAskGCWQEFAQEBAQEBAQEBAQEAgICogICAgICAgUFBQUFBRUFIsQEBAQBAQEVBZQBBBQEBAQEBAQEBAQEBAICAvEBAQEFBQUBAQEFBQViAgIFBQUFBQUFBQUVBfIBAhUFBQQEBAEBARMDwQEkBBQEBAQEBAQEBAICApIBAgICAgKiAgICBQUFBQUFBQUFFQWUASICAgUFBQUFBREBoQIkBBQEBAQEBAQEBAICAgQEBAQEBAQEBAEBAQEBAcIBAgIFBQUFBQUFBQUFBQUFBQUVBWQEFAQEAQEBqQIBASUxJAQUBAQEBAQEBAQCAgIEBAQBAQHCAQICAAAABQUFBQUFBQUFBQUFBQUFBQUFBQUFFQU0MwP0AQQEAQEBBAQEI2EkBBQEBAQEBAQEBAICAvABAAAFBQUFBQUFBQVjAwMFBQUFBQUFBQUVBSHEAQQUBAQEBAQBAQETA8EBJAQUBAQEBAQEBAQCAgKQAQAAAAAAAwMD8wEDAwUFBQUFBQUFBQUFBRUFZCQEBAEBAQEBAQEBAeMDJAQUBAQEBAQAAAADAwMDAwOjAgMDBQUFBQUFBQUFBQUFJTQEFAQEAQEBIaQFBBMDA7MDAwMFBQUFBQUFBQUVBTQjAwPDCgMDBQUFBQUFBQUFFQUhHJKCawICAgICBQUFBQUFFQWhCwEBBQUFAQEB9AokBAQBAQEBAQG3GwcHBQUFBQUFBQUFBQUFJZQEBBQEBCEBwAUAAAUFBQUFBaQFBBQEBCHEBAQQAAAAAAAAAADxBQEBEQEBIfQEBAQDAwOiomsCAqQLJAQEBAQEAgICAgICAQEBBQUFAQEBBRUlxAohAQEBAQGFGwUFpAsgAAAAAAAAAAAAAAADAwMFBQUFBQUFBQUllAQEFAQEEQGjBQMDAAAAAAAAkwEDA8G5a4MoNQW1AdQFIgICBQUF8wQDFQUFBQUFBQUF1AUEFAQEBAQEIdMFAwMDAwPS3msCFQUFBRUlxAoEFAQEAQEBBQUFBQUFFQXEBAQRAQERAfQEJBQEBAQBAQHX3mvKBQoK8gYCYDUF9AQEBAEBAQUFBRUFIcQEIQEBEQH09GoEBAQEBAQEBBAA4AaUBQQEBAQEBAQEEACwBiUFhAUEBAQEBAQEBBAAgAYlBRUFBfQEBAQEBAQEBAQQANAFABUFBQUFBQUFBfQEBAQEBAQEBAQQANAFABUFBQUFBQUFBfQEBAQEBAQEBAQQANAFABUFBQUFBQUFBfQEBBQEBAQEBBAA0AUAFQUFBQUFBQUFpAUkBAQQADRCwAQAFQUFBQUFBQUFBQUFBQUF8wQzdAQUBAQCAgKFAdACABUFBQUFBQUFBTAAAAAAAAQEBAQEBAAAAKQFJAQEAQEBAgICBQUFBQUFFQXzAQMVBQUFBQUFBQXzAQMDIYEGAQGDAwMVBQUFBQUFBQWjDQPytWokBBICAoAMJQUUBAQEBAQEBAQEBAQCAgLiAwICILAGABUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAiCABiUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAiDQBSUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAiCgBSUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAiDwBAAVBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgIgkAQlBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQikAQlBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQjMyQEFAQEBAQEBAQEBAQEBAQEIuADJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEEwPzASQEFAQEBAQEBBAaCuADJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEI9MCJAQUBAQgBCQEBCKAAyUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBCOzAyQEMDQEFAQEItQCIwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEEwOTBLQBBBEBARICBQUFJaMCAwMFBQUFBQUFBQUFBQUFBQUFBQUEBAQTA+EGAQHDBAMDAwMDAwMDFAQjgw3ypmoCEgICAgICpAUEBBICINIFJQUFBQUFBAQEBAQEBAQEAgICtAMEBAQEBAQEBBICIKIFJQUVBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQSAiDwBCUFFQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEEgIg8AQAFQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEEgIgwAQAFQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEEgIg4AMlBRUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBICINACJQUVBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQSAiDQAiUFFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEEQHBASQEFAQEBAQEBAQEBAQEEgIg0AIlBRUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBCHUAgQUBAQEBAQEBAQEBAQi0AIlBRUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBCG0AwQUBAQEBAQEBAQSAoMDAxUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBBEB4wMkBBQEBAQEBAQEBBIC0wIDFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFAQhkwQkBCQEARAEBCICkwQDAwMDAwMDAwMDAwMDAxMDIfQEMwMnBCEBAREBwwQDAwMDAwMDAyPjBYKhaqIH0gUlBQUFBQUFBQUCAgLEBAQEBAQEBAQEBAQEIvIEJQUVBQUFBQUFBQUEBAQEBAQEBAQCAgKkAgQEBAQEBAQEBAQEBAQEBAQEBAQEFAQiwgQCFQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEEgKSBCUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBICILIDJQUVBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQSAiCAAyUFFQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEEgIg0AIlBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQSAiBgABUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBBEBxAEkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQSAiBgABUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBCGhAiQEFAQEBAQEBAQEBAQEBAQEBAQEEgIgYAAVBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQhhAMkBAQEBAQEBAQEBAQEBAQEBAQSAiBnBxUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBREB5AMkBAQEBAQEBAQEBAQEBAQSAiBjAxUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFIZQEBBQEBAQEBAQEBAQEBBICJ4MDAwMFBQUFBQUFBQUFBQUFBQUFBQUVBSPBBCQEFAQEBAQEBAQEEgLDBAMDAwMDAwMDAwMDI6QFJAQEBAQEBAQEEQHjBQODBgPSoGolBQUFBQUlpAUEBAQEBBICoAUiAhUFBQUFBSXEBAQEBAQEBAQEBAQEBAQEIvIEJQUFBQUFBQUFJfQBJAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEFAQikgQlBRUFBQUFBQUFBSX0ASQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBIC4gMlBRUFBQUFBQUFBQUFBSX0ASQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAhUFJYIDAhUFBQUFBQUFBQUFBQUFBSX0ASQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgUFBQUFBSWiAgIVBQUFBQUFBQUFBQUFBQUFBQUl9AEkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgIFBQUFBQUFBQUVBZIBJQUVBQUFBQUFBQUFBQUFBQUFBQUFBQUltAMEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFJeQDJAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFJZQEJAQEBAQEBAQEBAQEBAQEBAQEAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFJcQEBBQEBAQEBAQEBAQEBAQEBAICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBSXBBCQEFAQEBAQEBAQEBAQEAgICBQUFBQUFBQUF8wEDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBSX0BCQEBAQEBAQEBAQEBAICAgUFBeMDAwMFBQUFBQUFBQUFBQUlpAUEFAQEBAQEBAQEAQEBowUDAyPRBSQEEQEBkqBqRbQGBAQioAUiAjWkBQQEBAQEBAQEBAQEEgKiBSUFBSWUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEEgLCBCUFFQUFJeQDBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCKSBAIVBQUFBQUlsQMkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBICIrIDAhUFBQUFBQUFBSWxAyQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICFQUl0gIlBQUFBQUFBQUFBQUlsQMkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgUFBQUFBSXyASUFBQUFBQUFBQUFBQUFBSWUBCQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgUFBQUFBQUFBRUFImICFQUFBQUFBQUFBQUFBQUFBQUFJcQEJAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFJfQEBBQEBAQEBAQEBAQEBAQEBAQEBAICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBSXxBCQEFAQEBAQEBAQEBAQEBAQEAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFJaQFJAQEBAQEBAQEBAQEBAQEAgICBQUFBQUFBQUF8QEBAQUFBQUFBQUFBQUFBQUFBSXUBQQUBAQEBAQEBAQEBAQCAgIFBQXhAwEBBQUFBQUFJdEFJAQUBAQEBAQEBAQBAQHxBAEBJYQGJAQEAQEBsqdqAoQMBAQEBAQEBAQEBAQSArIFtAUEBAQEBAQEBAQEBAQEBAQEBBIC8gQ1hAUEFAQEBAQEBAQEBAQEBAQEBAQEEgLyBAIlBfQEBBQEBAQEBAQEBAQEBAQEBAQEBAEBAcIEJQUFFQX0BAQUBAQEBAQEBAQEBAQEBAQEBAQBAQGSBCUFBQUFBRUF9AQEFAQEBAQEBAQEBAQEBAQEBAQEAQEB4gMlBRUFBQUFBRUF9AQkBAQEBAQEBAQEBAQEBAQEBAQBAQGyAyUFFQUFBQUFBQUFFQWkBSQEBAQEBAQEBAQEBAQEBAEBAdICAhUFBQUFBQUFBQUFBQUFBQUFBRUF1AUEFAQEBAQEBAQEBAQEAQEB0gICAgUFBQUFBQUFBQUFBQUFBQUFBRUF0QUkBBQEBAQEBAQEBAEBAdECAQEFBQUFBQUFBQUFBQUFBQUFBQUVBYQGJAQEBAQEBAQEAQEB4QMBAQUFBQUFBQUFBRUFtAYEFAQEBAQEAQEB8QQBARUFsQYkBBQEBAEBAbQMBBQEBAEBAQ==","lowarch":"opXoZCICAgICAgICAoIMAhICAgICAgICAgICAgICAuIFMvIEAgICAgICAgICAgICAgICAgICAgISAvIEAiIC8gQCAgICAgICAgICAgICAgICAgICAhIC8gQCEgICIsIEAgICAgICAgICAgICAgICAgICAgISAvIEAhICAhICIpIEAgICAgICAgICAgICAgICAgICAgISAvIEAhICAgICAhICIuIDAgICAgICAgICAgICAgICAgICAgIQAPIEAhICAgICAgICAhICIrIDAgICAgICAgICAgICAgICAgIQAKIFAhICAgICAgICAgICAgICAiKCAwICAgICAgICAgICAgICEAAgpAUEEgICAgICAgICAgICAgICAgICEgLSAgICAgICAgICAgICAgICINQFBBQEBAICAgICAgICAgICAgICAgICAtICAgICAgICAgICAgIQAIQGBBQEBAQEBAAAAAAAAAAAAAAAAAAAANICAgICAgICAgIQACCEBgQUBAQAAADCBAICAgICAgICILAGALAFAAAAAAAQAMLkaroFIgISAgICAgICAgLQBSICMvIEIgICAgICAgICAgICAgICAgICAgICwAQiAiICIpIEIgISAgICAgICAgICAgICAgICAgICAgICAgICAgIlsAMiAhICAhICkgQCEgICAgICAgICAgICAgICAgICAgICAgICAgICAgICJbADIgISAgICAgIisgMiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIgsAMkBBICAgICAhICItICIgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAAAAILADJAQUBAQCAgICAgISAiLyASICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAhAAIOADJAQUBAQEBAQCAgICAgICAgIikgEiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIQACCQBCQEFAQEBAQEBAQEAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICEAAgwAQkBBQEBAQEBAQEBAQEBAICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAhAAIPAEJAQUBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIgoAUkBBQEBAQEBAQEBAQEBAQEBAQEBAAAAAAAAAAAAAAAAAAAAAAAAAICAgICAgICAgICAgICAgICAhAA0AUkBBQEBAQEBAAAALADAAAAAAACAgICAgICAgIQACDQBSQEEAAA8AQAAAAAAAAAACCS1moCAhICggYCEgIC1AUkBAQCAgISAqIFIgICAgICAgICAgICAgICxAQkBAQEBAQCAgIiwgQiAhICAgICAgICAgICAgICAgICAgICAgICArQDJAQEBAQEBAQEEgIikgQCEgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICJfQBJAQEBAQEBAQEBAQEEgLiAyICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAiX0ASQEBAQEBAQEBAQEBAQEBBICggMiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIFBQUl9AEkBAQEBAQEBAQEBAQEBAQEBAQiogIiAhICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgAAAAUFBQUFBSX0ASQEBAQEBAQEBAQEBAQEBAQEBAQEBBICwgEiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIQACCEAyQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAhAA5AMkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIQAJQEJAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAAAAEAAglAQkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgICAgICAgIAAAAFBQUlxAQkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQAAAAAAAAAAAACAgICAgICAgICAgIAAAAFBQUVBfQEJAQEBAQEBAQEBAQEAAAA4AMAAAAAAAAAAAUFBQUFBRUFoAUkBBQEBAMDA6AFAAAFBQUVBSDk1WoEBAQEBBIC0gUiAgICAgICAgKSBAICBQUFBAQEBAQEBAQEBAQEEgLyBCICEgICAgICAgICAgICAgICAgIChQMFBQUFBQQEBAQEBAQEBAQEBAQEBCLCBAISAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQUBCLiAyICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBBQEIoIDIgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEFAQiogIiAhICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBQEIsIBIgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEIgIiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAAAAFBQUFBQUVBSBgJQUVBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgICAgICAgIAAAAAAAAFBQUFBQUloAIAEAAVBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgIAAAAFBQUFBQUFBQUlgwMlBRQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAgICAgICAgAAAAUFBQUFBQUFBRUF4wMkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAgAAAAUFBQUFBQUFBRUFxAQkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwPEAQQEBAQEBAQEAAAAAAAABQUFBQUFBQUFFQUj9AQEFAQEBAQEBAQEAwMDkAQAAAMDAwUFBQUFBQUFBSXUBQQTAwODBgMDFQXUyGoEBAQEBCLUBSICAgICAsIEAgIFBQUFBQUEBAQEBAQEBAQipAUiAgICAgICAgICAgICAgK1AwUFBQUFBQUFBAQEBAQEBAQEFAQi9AQiAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQSAvQEIgICAgICAgICAgICAgICAgICAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEEgLEBCICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBCKUBCICAgICAgICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBBIC5AMiAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQUBAISAgIx8gEiAgICAgIAAAAFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQhwgEiAhICAgAAAAUFBQUFBQUFBQUFBQUFBSWQASUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCHCAQISAgIFAAAFBQUFBQUFBQUFBQUVBSOjAgMTAxUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCGSAQISAgIFAAAFBQUFBQUFBQUFBQUVBSODAyQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEKGAgAAAQAAMTBQUFBQUFBQUFFQUj4wMkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAyUwIAAAEwMxIwMDBQUFBQUFJcQEJAQEBAQEBAQEBAQEBAQEBAQEAwMD0AIAABMDZCMDAwUFBSWkBQQUBAQEBAQDAwOkBSMDAxMDkslqAoIMAgIFBQUFBQUEBAQSArQGIgICAgIC5QMFBQUFBQUFBQUFBQQEBAQEBCKEBiICAgICAgICAgICAgUFBQUFBQUFBTICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBCLUBSICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBBQEIqIFIgICAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEFAQiwgQiAhICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBCKSBAISAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQh0gICEgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEIaICAhICAhAAASUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCHyAQISAgIQADElBQUFBQUFBQUFBQUlwwElBRUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCHAAQAQAAAQAGElBQUFBQUVBSPTAgMTAxUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCGQAQAQAAAjkQElBQUVBSOzAyMDFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDJWAAIwPxASUFBSWTBCQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDlAEzA6ECQ/QEJAQEBAQEBAQEBAQEAwMD1AsEEwMD8sJq4gwCAgQEBCKyDAICBAQEFAQi4gYCFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUF8gECAgQEBAQEBBQEIoIGJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUF8gECAgQEBAQEBAQEBBQEItIFAhUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBfEBAQEEBAQEBAQEBAQEBAQUBCLyBDUFAQEJAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUF8QEBAQQEBAQEBAQEBAQEBAQEBAQEBCLLBAsLJQEBFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUF9AEEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBICsgMCFQUFJTEBFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFYQEBBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEEQHSAgISAgIAAAAgYQEVBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQVlBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQRAfQBIAAAAAAAAAAAIJEBARUFBQUFBRUFI2MlBQUFBQUFBQUFBQUFBQU0BAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQTA8QBBBQEBAAAACDzAQMVBQUlowIDEwMDlAEEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBMDZCQUAwMDkwMzxAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAxMDNCwMDIQJBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMTA5QKBBQEBAQEBAQEBAMDA9QLBBMDA9KVawKBBuQEBAQEBAQEBAQEBAQEBAQEBAQRAeIDAhICAgICAiXBBAEBBQUFBAQEAQEBAwMD0QEB1AIEEAAAAAAAAAAAAAAAFQXBAQHhAgEBhAYkBAQDAwMGBgbTAgMVFSU0JBQEFAEBAbEf8cVrAQEFBQUEBAQBAQEBAQEl5AMkBAQAAAAAAAACAgICAgIVBZQEBAQBAQEDAxUFBQUFBbAGAAAQAMbpawYGhAYkBAQEBAQCAgICAgL0BCEBAQEBAYLfawIVBQUFBQUFBQXECgQUBAQCAgICAgIFBQUFBQUFBQUFBQUFBQUlgAMAABUF9AQkFAQEBAQEBAQEBAEBAQEBAQUFBQUFBQUFBQUFBRUFjAPU62skBAQEBAQBAQEBAQEBAQG0AwQEEAAAIAAVBQUlFQXNBw0NBQUFBQUFJcQBIwMDEwMzIAAVBQXCxWsCAgUFBQICAgICAgUFBQUFBQUFBSXCCgICAgICAgICBQUFBQUFBQUFBQUFBQUFBQUFggYkBBQEBAICAtICAgICAgIFBQUFBQUVBQMQAAAVBQUFBQUFBQUVBfQEIAAANAQEBAQEBAQEAQEBAQEBwgECAgUFBQUFBQUFBRUFIAMlBQUFBQUFBQUFBQUlJTc1oAEkBBQEBAQEBAQEBAAAAPMBAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBSAzAxUFBQUFBQUFBQUFBQUFBSUAIgIiAmAkBBQEBAQEBAQEBAAAAIMDAwMDAwMFBQUFBQUFBQUFBQUFBQUVBSBjAyUFABAFBQUFBQUFBQUAEAAAEgICEgIwJAQUBAQEBAQEBAQAAADjAwMDBQUFBQUFBQUFBQUFFQUg4AEAABMDFAQEBAQEBAQEAAAABAQEEgIAJAQUBAQEBAQEBAQAAACTBAMDBQUFBQUFBQUFFQUgtAMEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAAAAJMEAwMDAwMFBQUFBQUVBSCUBAQUBAQEBAQEBAQEBAQEBAQEBAQAAACjBAMjhAYkBAQEBAQEBAQEBAQEBAQAAACkCwQEBAQEBAQEBAQEBAQEAAAApAsEFAQEBAQEBAQEBAQEAAAA1NFqJAQEAgICAgICAgICAgIC9AokBAQEBAQCAgICAgICAgICAgICAgIFBQUFBQUFBQUCAgIFBQUFBQUFBQUFBQUFBQUVBbQGJAQEBAQEBAQEAgICAgICAgICAgICBQUFBQUFBQUFAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFJaQFJAQEBAQEBAQEBAQEAgICAgICAgICBQUFBQUFBQUFAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQUFBQUlsgMkBBQEBAQEBAQEBAQEBAQEBAEBAQEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFAAAVBQUFBQUFBQUFBQUFBQUFBQUllAEEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBAQEBAQEBAQEBAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQUwABUFBQUFBQUFBQUFBQUFBQUFBSJkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwEBAQEBAQEBAQUFBQUFBQUFBQUFBQUFBQUFBRUFMyAAFQUFBQUFBQUFBQUFBAQEAAAAIjQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDAQEBAQEBBQUFBQUFBQUFBQUFBQUFFQVjIAAABQUFBQUFBAQEBAQEBAQEAAAAIgQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFFQXDAQMUJAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFFQXUAgQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMDAwMjgwKUAyQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAxMDtAYkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMTA5QHBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAxMDpAsEBAQEBAQEBAMDAxMDsrRqAsIMJAQUBAQCAgICAgICAgICAgLyAwIiggYkBBQEBAQEBAICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQICAgUFBQUFBQUFBQUFBQUFBRUF0gUkBBQEBAQEBAQEBAICAgICAgICAgICAgICAgUFBQUFBQUFBQICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBSXyBCQEFAQEBAQEBAQEBAQEAgICAgICAgICAgICBQUFBQUFBQUFAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFJRUFlAEEJAQixAEEFAQEBAQEBAQEBAQEBAQEBAQEAQEBAQEBAQEBBQUFBQUFBQUFAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQVkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQEBAQEBAQEBAQEBAQEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUANAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEBAQEBAQEBAQEBAQEBAQEBAQEFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBQMDFQUFBQUFBQUFBQUFBAQEEAAEBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQUFBQUFBQUFBQUFBQUFBQUFBRUFAyMDFQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFFQUzIwMTAxQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwMDAxMDIwMDFQUFBQUFBQUFBQUFFQVjIyQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDI/MBJQUVBQUVBfQBBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAxMDI4MDAyUF8wEkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAxMDI/MDswIkBBQEBAMDA5QBBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMTA9QLBAQEBAQEBAQTA4K0aiQEFAQEAgICogUCAgUFBRUFFQUi9AQEFAQEBAQEAgICAgICAgICAgICggMCAgUFBQUFBQUFBQUFBQUFBQUFBRUFIpQEBBQEBAQEBAQEBAICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRQEIrQDBBQEBAQEBAQEBAQEBAICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBCKiAiQEFAQEBAQEBAQEBAQEBAQEAgICAgICAgICAgICAgICBQUFBQUFBQUFAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEFAQilAEEFAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBAQEBAQEBAQEBBQUFBQUFBQUFAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBAQEBAQEBAQEBAQEBAQEBAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDEwMjkwEDFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDEwMjowIlBRUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAxMDI7MDAxUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAxMDI5MEAxUFBQUFBQUFBQUFBQQEBAQEBAMDA4QDBAQEBAQEBAQEBAQEBAQEBAQTAyPzBAMVBQUFBQUFBQWkBQQEAwMDEwODBgMVBQWCtGoCAgUFBQUFBRUFFQX0BAQx8QEiAgICAgICAgIyAgIFBQUFBQUFBQUCAgIFBQUFBQUFBQUFBQUFBQUFBQUVBSLkAwQUBAQh8QEiAgICAgICAgICAgIFBQUFBQUFBQUCAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUUBCKEAwQUBAQEBAQh8QEiAgICAgICAgIFBQUFBQUFBQUCAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQUBCLyASQEFAQEBAQEBAQEIfEBIgICAgICBQUFBQUFBQUFAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEIjIkBBQEBAQEBAQEBAQEBAQEBCHxASEBAQUFBQUFBQUFBQEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCHxASEBAQEBAQEBAQEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCHxASEBAQEBAQEBAQEBAQEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCHxASEBAQEBAQEBAQEBAQEBAQEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCHxASMDAwMDAyMzIwMTAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQhwwLzASMDFQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEIaMFAxUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCHTBQMVBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQBAQE0BAQEBAQEBAQEBAQEBAQEBAQEBAQhgwYDFQUFBQUFBQUFBQUFAwMDxAQEBCGzBgMVBQUFBQWCtGoCAgICAhUFIiLCCgICBQUFBQUFAgICBQUFBQUFFQUVBSLxByICEgICAgICAgICBQUFBQUFBQUFAgICBQUFBQUFBQUFBQUFBQUFFAQitAMEMbEDIgISAgICAgIFBQUFBQUFBQUCAgIFBQUFBQUFBQUFBQUFBQUFBQUEBAQUBCLUAgQUBAQhsQMiAhICAgUFBQUFBQUFBQICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBCLEASQEBAQEBAQEBCGxAyICFQUFBQUFBQUFAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEIbEDJQUVBQUFBQUBAQEFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQhsQMhAREBAQEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCGxAyEBEQEBAQEBAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEIbEDUSEBAQEBAQEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCGjBQMTAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQh0wUjAwMFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQhgwYjAwMFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQhswYjAwMFBQUFBQUFBQUFBQUBAQHkAwQEIeMGAxMDAwUFBQUFBbMMAxMDA9KzagICBQUFBQUFwgoCEgICAgICAgICAgICBQUFBQUFBQUFwgoCEgICAgICAgICBQUFBQUFBQUFAgICsgWCBQISAgICAgIFBQUFBQUFBQUCAgIFBQXCBCQEIQHyBAISAgIFBQUFBQUFBQUCAgIFBQUFBQXkAgQiZAQUBAQEBAQRAfIEAhUFBQUFBQUFBQICAgUFBQUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQRAfEEARUFBQUFBQEBAQUFBQUFBQUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQRAfEEAREBAQEBAQUFBQUFBQUFBQUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQRAfEEIQEBAQEBAQEBBQUFBQUFBQUFBQUF1AIEBAQEBAQEBAQEBAQEBAQEBAQEBBEB0QUhAREBAQUFBQUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQRAYMGIwMTAwMFBQUFBQXUAgQEBAQEBAQEBAQEBAQEBAQEBAQEEQGzBiMDEwMDBQUF1AIEBAQEBAQEBAQEBAQEBAQEBAQEBBEB4wYjAxMDA7EFAZMHIwOjDQ==","recess":"wvToZAISAgLiDAISAgICAgICAgICAgISAoIFkgYCEgICAgICAgICAgICEgLyBAIy0gUCEgICAgICAgICAgICEgLyBAISAgIi8gQiAhICAgICAgICAgICAhIC8gQCEgICAgICEgLCBAISAgICAgICAgICAgICAgIVBfIEAhICAgICAgICAgICAgICAiWCAyICAgICAgICAgICAgICAgUFBRUF8gQCEgICAgICAgICAgICAgICJYIDAhICAgICAgICAgICAgUFBQUFBRUF8gQCEgICAgICAgICAgICBQUFJYIDAhICAgICAgICAgUFBRUFIKIFAhICAgICAgICAgUFBQUFBSWCAwICAgICAgICBQUFFQUg0gUCEgICAgICBQUFBQUFBQUFJYIDAgICAgIFBQUVBSCCBgISAgIFBQUFBQUFBQUFBQUlgAMAAAUFBRUFILAGABUFBQUFBcAEAAAFBQUlswwDAyWy3moCog0CEgICAgICAgICAgICAgICJeIDAjKyBgISAgICAgICAgICAgIFBQUl4gMCIgIi0QUiAhICAgICAgICAgUFBQUFBSXiAwISAgICAgIiogUiAgICAgICAgIFBQUFBQUFBQUl4gMCEgICAgICAgICEgLyBAISAgICAgIFBQUFBQUFBQUFBQUl4gMCEgICAgICAgICAgICEgKSBCICAgICAgUFBQUFBQUFBQUFBQUFBSXiAwISAgICAgICAgICAgIVBeIDAhICAgICAgUFBQUFBQUFBQUFBQUFBQUFBSXiAwISAgICAgICAgIFBQUVBYIDIgICAgICAgICBQUFBQUFBQUFBQUFJcAEIgISAgICAgIFBQUFBQUVBdICIgICAgICAgICBQUFBQUFBQUFFQUn8AQiAhICAgUFBQUFBQUFBRUFpAIiAgICAgICAgIAAAAFBQUFBQUVBSCgBSICFQUFBQUFBQUFBQUFFQX0ASQEBAAAAAAAAAAAAAUFBQUFBRUFINAFJQUVBQUFBQUFBQUFBQUVBfQBBBAAAAAAAAAAAAMDAwUFBQUFBSWABiMDowQDAwMDAwMDAwMDAwMDAyWDDYKpawICAgICFQXyBAIVBQUFBQUFBQXEBCICAgICAgICAgICAgUFBRUF4gMCEgICAgICBQUFBQUFBQUFBQUFwAQiAgICAgICAgIFBQUFBQUVBbIDIgICAgICBQUFBQUFBQUFBQUFFQUtkAQiAgICAgIFBQUFBQUFBQUVBYADIAAAAAAABQUFBQUFBQUFBQUFFQXwBCAAAAUFBQUFBQUFBQUFBRUF0AIgAAAAAAATAwMDFQUFBQUFFQUj8AQjAwMDAwMFBQUFBQUFBQUVBaACIAAAAwMDEwMzAxUFBRUFI6AFIwMDAwMDAwMDowQDYwMjAyPQBdMGAzPys2sCAgICAgICAgICAgICAgICAiXCBAISAgIFBQUlAeAEAAACAgICAgICAgICAgIFBQUFBQUl4AMAEAAAAAAAIDElBQUFBQUlpAIkBAQAAAAAAAAAAAAAAAAAAAAFBQUFBQUFBQUVBYADIAAAAAAAAAAAIGElBQUlgAMjAwMDAwMDAwMDAwMDAwMDAwMFBQUFBQUVBSGgAiAAAAMDAwMDAyORAUXjAyMjAwMDAwMDAwMDAwMDAwMFBQUFBQUVBfABIAAAAwMDEwOTByMDAwMDAwMDAwMDAwMDA9MLA+KuawICIoIGAgLQBQAAAgICAgICAgICFQXwBAAAAAAAAAAAEAAnwAQAAAAAAAAAAAAAAAUFBQUFBRUFtAMkBAQAAAAAAAAAAAAQANkBsAIkBBAAAAMDAwMDAwMDAwMDAwMDAwUFBQUFBSXUAgQUBAQDAwMDAwMDAwPTBQMTAwMDAwMDAwMDAwMDAwMDAwMFBQUVBSH0AQQUBAQDAwMTA+MGAxMDEwMDAwMDAwMDAwMDAwMDBQUFBQUFJcQBBBMDA6MIAxMDAwMDAwMDA9C6awAAAgICAgICJfQEBBAAAAAAAAUFBQICAvAEAAAAAAAAAAAAAACUBBIEBAQEBAQAAAAAAAAAAAAAAAAQAOQDBBAAAAAAAAMDA8QEBBQEBAQEBAQEBAQEBAMDA6MFIwOEBQQTAwMjhAwzA9LvagISAgICAgICAgIgogsiAgICAgICAgICAgIgogsCEgICAgICAgICAgICIKALAAAAAAAAAAAAAAAAAAAlwCsAAAICAiLQBQAQAADkAyQUBAQEAAAAAAAAAAAAAAAAAAAABQUFJfAEBBAAAAAAAAAAABAA5AMkBAQAAAADAwOikGsCEgICEgKyDAICAgICFQXSCwISAgICAgIFBQUVBYIFMvIEJAQSAgICAgICAgIFBQUFBQUVBcAEIgISAgIFBQUFBQUl5AMEFAQEAgICAgICBQUFFQWgBSICFQUFBQUFBQUFJcIEAgIAAAAlygEKoAQAFQUFBQUFBQUFJdAEACf0ASQUBAQEAgICAgICIgAAACLAASUFBQUFBQUFBSWkAiAAAAAAALMBhAMEFAQEAAAAAAAAAAAAAAAAJZAB1AMgAAAAAAAAAAAAAAAQACeTBAMTAwMwAAAAAAAVBdMFAwMTAyOStmsCAiKEDCICAgICAgUFBRUFwgQiAgICAgICAgIFBQUVBfAEIAAAAAAABQUFBQUFlAQEBAAAAAAAAAAAAAAAACCyAwICIhUFkAEAEAAABQUFBQUFJYQDBBQEBAAAAAAAAAAAAAAAACCBAyQEFAQEAAAAAAAAEgKQAQAQAAAFBQUVBaQCJAQEBAQEAAAAAAAAAAAAAAAAIJMEAxMDAwAAAAAAABUFIfMEAwMDAwMDAwMDAwMj8ASF2GszIwMTAwMDAwMltAMkBAQEBAQEBAQDAwMDAwMDAwMDAwMjtAMEBAAAAAAAACIzIwMTAwMVBSGkAiQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAyPjAwMTAwMEBAQAAAAlMwP0AwQEBAQEBAQEAwMDAwMDAwMDAwMDI8QEBBODBwMDEwPUz2sEBAQEBAQEBAEBAREBtAMEBAQEBAQEBAQEBAQEBAEBAQEBAQEBAQEBAQEBAbQDBBQEBAQEBAMDAwMDAwMDAwMDAwEBAREBpAIEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwEBAQEBAQMDAyWDAyMDEwMDBAQEAwMDAwMDAwMDAwMDEwOEAwQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDEwOTBCQEFAQTAwODBgMDAwMDAwMDI/MEwPVqAAAAAAAgsAwAAAAAACCwDAAAAAAAIIQGIgIC0gUCAgICAgICAtQFJAQEAgIC0gUCAgICAgAAAAICAqQFJAQEAgIC0AUAAAAAACAEBBQEBAICAuIB1AIkBAQEBAQEBAQEBAQEBAQEBAQCAgLgAwAAAAAAIDMkBBQEBAQEBAQEBAQEBAQEBAEBAQEBAREBxAEkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEBAQEBAQHzAQMTAwMglAEEFAQEBAQEBAQEAwMDAQEBAQEBAQEBEQGUASQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwEBAREBIbQDBBQEBAQEBAMDAwQEBAMDAwMDAwMDAxEBZCQEBAMDA5QBBAQEBAQDAwMDAwMDAwMDAwMDAwMjxAQEEwMDAwMDAwMDAwMDAwMDAwMDAwMDJTQkBAQDAwOjAgMDAwMDAwMDI6MFA6MBIwMDAwMDBQUFJQQjAwPyxGoCEgICsgwiAgICAgICAgICAgICAgKABOIGIgICAgICAgICAgICAgICAgICAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQUgsgYiAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBSCCBiICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFINQFBBQEBAICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBSLCBCQEFAQEBAQEBAQEBAQEAgICAgICAgICAgICAgICAgICAgICAgICBQUFAgICAgICAgICAgICAgICAgICAgICAgICBAQEIuADJAQUBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgIFBQUCAgICAgICAgICAgICAgICAgICAgICAgIEBAQEBAQisAMkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgUCAgQEBAQEBAQEBAICAoADJAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUVBQMQBAQUBAQEBAQEBAQCAgIEBAQBAQHAASQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBAQEBAQEBAQEBBQUFFQXDASMDAxMDIAMkBBQEBAQEBAQEBAQEBAMDAwEBASFgJAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMh4wIwMyQEFAQEBAQEAwMDAwMDAQEBAQEBITAkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAxMDI8MEJAQTAwMDAwMDAwMDAwMDAwMBAQEhNAQUBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMTAyPTBQNDAwMDAwMDAwPUAgQEBAQEAwMDAwMDAwMDAwMDAwMDI9MLAwMDAwMDAwMjgrRqAhICAgICAgICAgICAtIEArIGIgICAgICAgICAgICAgICAgICAgICBQUFBQUFwgECAgICAgICAgICAhICggYiAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUCAgISAtIFIgICAgICAgICAgICAgICAgICAgICAgICAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFAgICEgKiBSICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQICAhICwgQkBBQEBAICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBBICIIIDAhUFBQQEBAQEBAQEBAQEBAQEBAICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBCKCAwIVBQUEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgICAgIFBQUCAgICAgICAgICAgICAgICAgICAgICAgIEBAQEBAQEBAQi0gICFQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAgICAQEBAQEBAQEBAQEBAQEBBQUFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBAQEBAQEBAQEBAQEIqACABUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgEBAQEBAQEBAQEBAQEBAQEBASHBAQERAQEBAQEEBAQEBAQEBAQEBAQEBAQSAhEBwAEAFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBAQEBAQEBAQEBEQEhowIhAQEEBAQDAwMEBBQEBAQEBAQEBAEBAQEBASFgABUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAxMDswMkBCAAAyQEFAQEAQEBAwMDAwMDAQEBITMDEwMDBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDEwOUBDMDNCMDAwMDAwMDAwMDAwMDAwEBAaQCBAQEBAQEBAQDAwMDAwMDAwMDAwMTA4MGIwMD8wQDAwMDAwMDAxMD4waSrWoiAhICAgICAgICAvIEAgICAgISAiCiBQISAgICAgICAgICAgICAgICAgICAgLSAgICAgICAgICAgICAgICEgIg8gQiAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUCAgICAgICAgISAiDCBCICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQICAgICAgICAhICIJIEIgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFAgICAgICAgICEgIgkAHCAgISAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUCAgICAgICAgISAiCQASICEgICAgICBQUFBQUFBAQEBAQEAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFAgICAgICAgICEgIgkAEiAhICAgUFBQUFBQUFBQQEBAQEBAQEBAICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAICAgICAhICIJABIgIVBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQCAgISAiKQASUFFQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEAgICAgICAgICAQEBAQEBAQEBAQEBAQEBJfEBAREBAQEBAQQEBAQEBAQEBAICAhICkAElBRUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgEBAQEBAQEBAREBIdECIQEBBAQEBAQEBAQEBAQEAgICEgIRATAlBRUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQEBAQEBAREBIbQDJAQEBAQEBAQEBAQEBAQEAQEBAQEBEQEHJQUVBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMjlAQEFAQEBAQEBAQEAQEBAQEBAwMDAwMDEQGkAgQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDI/QEBBQEBAMDAwMDAwMDA/MEAwMDAwMDAwMjowUjAyMDAyMDA/KsaiICAgICAgICAqIFAgICAgISAiLyBCICEgICAgICAgICAgICAgICAgIC0gICAgICAgICAgICAgICAgICAgICAhIC8gQCEgICAgICAgICAgICAgICAgICAgICAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFAgICAgICAgICAgICAgICEgISAuIDAhICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQICAgICAgICAgICAgICAgICAgICAiKCAwISAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUCAgICAgICAgICAgICAgICAgICAgICAgISAqICAhICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQICAgICAgICAgICAgICAgICAgICAgICAgICAgICAiJiJQUFAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBQUFBQUFBQUFBQUFAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBQUFBQUFBQUFBQUFBQUFBAQEAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBQUFJWEhAQEBAQEBAQEBAQECAgICAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQCAgICAgICAgICAgICAgICAgICAgICAgIBAQERAaECAREBAQEBAQQEBAICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAICAgICAgICAgEBAQEBAQEBAQEBASGBAwERAQEEBAQEBAQCAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQCAgICAgIBAQEBAQEBAQEh4QMBFAQEBAQEBAQEAgICAgICAgICBQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEAQEBAQEBAQEBEQHEBAQUBAQEBAQEBAQBAQEBAQEBAQEFBQGEAwQEBAQEBAQEAwMDAwMDAwMDEwPzBCQEFAQEAQEBAQEBAQEB8wQDAwMDAxMD1AUjAwMDAwMDAwOirWoCEgICJaIFAgICAgICAgISAqIFIgICAgICIZIEAgICAgICAgICAgICAgICAgICAgISAsIEIgISAgICAgIh9AEiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIiIrIDIgISAgICAgICAgIh8QEhAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQECAgICAgICAgICAgICAgISAhICItICIgISAgICAgICAgICAgIh8QEhAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQECAgICAgICAgICAgICAgICAgICAgISAiLyASICEgICAgICAgICAgICAgICIfEBIQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAgICAgICAgICAgICAgICAgICAgICAgICAgICEgKSASICAgICAgICAgICAgICAgICAgICAiHxASEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAiHxASEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQICAgICAgICAgICAgICAgICAiHhAwERAQEBAQEBAQECAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUCAgICAgICAgICAgICAgICAgIhkQQhAQEBAQECAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUEBAQCAgICAgICAgICAgICAgIhwQQhAQECAgICAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQCAgICAgICAgIBAQEh8QQBFAQEAgICAgICAgICAgICAgICAgICAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEAgICAgICAQEBIaQFBBQEBAICAgICAgICAgICAgEBAeQDBAQEBAQBAQEBAQEhoQUkBBQEBAEBAQEBAQEBAfMEAwMDAwMh1AUhAQEBAQGyp2oC0gVF0gUCAgICAgICAgICAhIC8gQiAjGSBAICAgICAgICAgICAgICAgICAgICAgICAgICIsIEAhICAiHiAwISAgICAgICAgICAgICAgICAgICAgICAgICAgISAiIisgMiAgICAgIhsQMiAhICAgICAgICAgICAgICAgICAgICAgICAgICAgICAhICEgIi0gIiAgICAgICAgIhsQMhAREBAQEBAQEBAQEBAQEBAQICAgICAgICAgICAgICAgICAgICAhICIvIBIgICAgICAgICAgICIbEDIQERAQEBAQEBAQEBAQEBAQECAgICAgICAgICAgICAgICAgICAgICAgICAgIikgECEgICAgICAgICAgICAgICIbEDIQERAQEBAQEBAQEBAQEBAQECAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIhkQQhAQEBAQEBAQEBAQECAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIhwQQhAREBAQEBAQICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAiHxBCEBEQEBAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBQUFBQUFBQUFAgICAgICAgICAgICIaEFIQESAgICAgICAgICAgICAgICAgICAgICAgIBAQEBAQEBAQEFBQUFBQUFBQUFBQUCAgICAgICAgICAgIh0QUiAgICAgICAgICAgICAgICAgIBAQEBAQHUAgQEAQEBAQEBAgICIYEGARICAgICAgICAgICAgEBAcEEAQEhgQYhAREBAQEBAQEBAdKzagICAgICEgKiCwICAgICAgICAgICAgICEgLCCgISAgICAgICAgICAgICAgICAgICAgLyBDKCBQISAgICAgICAgICAgICAgICAgICAgLCBCICIgLyBAISAgICAgICAgICAgICAgICAgICAgLCBAISAgISAvIEAhICAgICAgICAgICAgICAgICAgICAuIDIgISAgICAgISAvEEAREBAQEBAQEBAQEBAQICAgICAgICArIDIgICAgICAgICAgICEgLxBAERAQEBAQEBAQEBAQECAgICAgICAgLSAgICAgICAgICAgICAgICAgICAgICEgKhBSEBAQEBAQEBAQICAgICAgICAtICAgICAgICAgICAgICAgICAgICAgISAtEFIQEBAQEBAgICAgICAgIC0gICAgICAgICAgICAgICAgICAgICAhICgQYBEQEBAgICAgICAgIC0QIBAQEBAQEBAQICAgICAgICAgICAhICgQYhARICAgICAgICAuEDAQEBAQEBAQECAgISArEGIgICAgICAgIC8QQBAREB4QYBEgICAgIC4QwBEQEB","double":"4ufpZLANwPFrMvAMIAAiArAMIAAgANDVazIC4AwgAAASArAMIAAAAAAAEgKADCAAAAAAAAAAABUF0AsgAAAAAAAAAACADKK7awICAAAAAAAAEgKADAAAAAAAAAAAAAAAEgKUCiAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABICkAogABAAAAAAAAAAAAAAAAAAAAAAAAAAABUFwAoAEAAQAAAAAAAAAAAAAAAAAAAAAAAVBZAKICAAEAAAAAAAAAAAAAAA0rprAgISArIMAgICAgICAgISAvIKAgICAgICAgICAgICAgICAgICAgISApQKJAQEAgICAgICBAQEAAAAAAAAAAAABQUFFQWTCiQEFAQEAwMDAwMDAwMDAwMDAwMDAwMDFQUh4wkjAxMDEwMDAwMDAwMDAwMDAwMDAwMDwwojIwMTAwMDAwO01msEBAAAAAAAAPD+awAABQUFFQUpkP5rAAAFBQXUCyAAAAAAANXyawXQCyUVBQUFBQUF","colonnade":"pOboZAQSAgLkDAQEBAQEBAQEAgIChAwEBAQEBAQEBAQEBAQEBAQEBAQEBBICxAoEBAQEBAQEBAQEBAQEBAQEBAQEBBAA8gQCNfQEBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPAEABUFBSXEBAQEBAQEBAQEBAQEBAQEBAQEBAQEEADwBAAVBQUFBQUVBZQEBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPAEABUFBQUFBQUFBQUFBQUFBQUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPAEABUFBQUFBQUFBQUFBQUFBQUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPAEABUFBQUFBQUFBQUFBQUFBQUFBQUFBdQCBAQEBAQEBAQEBAQEBAQUBCCgBQAVBQUFBQUFBQUFBQUFBQUFBQUFBQXUAgQEBAQEBAQEBAQEFAQg0AUAFQUFBQUFBQUFBQUFBQUFBQUFBQUF1AIEBAQEBAQEBBQEIIAGABUFBQUFBQUFBQUFBQUFBQUFBQUFBdQCBAQEBAQUBCCwBgAVBQUFBQUFBQWUBAQEBAQEI7QMBAQTA7TPagQSAgK0DAQUBAQEBAQEBAQEBAQCAgLXBZQFJAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICJbADNTLkAyQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCCwAyUFJQUihAMkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQgsAMlBRUFBRUFIqICJAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEILADJQUVBQUFBQUFBQUVBcIBAhUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCCwAyUFFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEILADJQUVBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQgsAMlBRUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBAAwAQlBRUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBQEIPAEJQUVBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQUBCCgBSUFFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEFAQj0AUlBRUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCOABiUFFQUF5AMEBAQEBAQEBAQEBAQEBCO0DAQEI8S7akKEBgQSAgKABiUFBSXUBQQUBAQEBAQEBAQCAgLwBCUFBRUFIqQFBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAiXwASUFBQUFBRUFIvQEBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCDwASUFBQUFBQUFBRUFIsQEBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCDwASUFBQUFBQUFBQUFBRUFIpQEBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCDwASUFBQUFBQUFBQUFBQUFBQUFBRUFIjIlBSUFwgEkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCDwASUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFxAEEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEIPABJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQWUAQQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQg8AElBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBWQkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQUBCBkBDDwASUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFNCQEBAQEBAQEBAQEAwQEBAQEBAQEBAQEBBQEIJAEJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQUEJAQEBAQEBAQEIwQEFAQEBAQEBAQEFAQjwAQlBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQjNAQUBAQEBAQUBCPwBCUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQMDAyNkBBQEBBQEI6AFJQUFBQUFBQUFBQUF0wOUAQQkBCPQBdQGBDPiumoCAgUFBRUFggwCAgUFBQUFBQUFBRUF5AYkBAQCAgKEAwQEAgICAgICBQUFBQUFBQUFBQUFFQUihAYkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgIEBAQCAgICAgIFBQUFBQUFBQUFBQUFBQUVBdIFJAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgIEBAQCAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUVBSL0BAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgIEBAQCAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUllAQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICBAQEAgICAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFJaQCBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgQEBAICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBSX0AQQUBAQEBAQUBAQRBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICBAQEAgICAAAABQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFJZIBJAQUBAQEBAQRASMEJAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAAABAQEAAAAAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFJWQkBAQEBAQEBAQUBCM0JAQEBAQEBAQEBAQEFAQgNAQUBAQAAAAAAAADAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUlNCQEBAQEBAQEBBMDlAEkBAQEBAQTA6MCAxMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBSUCIQUVBQUDAwMjxAEkBAQjgwMjAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUCFQUFFQUFBQUFI/QBQ+MDIyUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUF8wcDFQUFBQUFBQUFBQUFBQUF0wsD4sJqAgIVBeIMAgIFBQUVBZQHJAQEBAQEAgIClAEEBAQEBAICAgICApIBAgIFBQUFBQUVBeQGBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICApIBAgIFBQUFBQUFBQUVBSLUBSQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICApIBAgIFBQUFBQUFBQUFBQUVBSKkBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAgICkgECAgUFBQUFBQUFBQUFBQUFBQUFBRUFIuQDJAQEAQEBIwQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAgICYgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQXUAgQUBAQEBAQBAQEjNAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgIwAAAFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBfQBJAQEBAQEBAQEAQEBI2QEFAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICBAQEAAAAAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQWUASQEBAQEBAQEBAQEBAQEBCOUAQQUBAQEBAQEBAQEBAQEBAQEBAQEBAQAAAAAAAADAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBWIlBQUEBAQEBAQEBAQDAwP0AQQUBAQUBCMzJAQUBAQDAwMDAwMDAwNjAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBTIlBQUFBQUBAQEDAwPkAjPzASMDEwMDAwMDYwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQUCJQUVBQUVBeMGA6MBAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUl0wgDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBcMKAxUFBQUFBQUFBcTlaiEBAeQMIQEB5AwhAQHkDCEBAcIEAgIFBQUFBQUFBQUFBQUVBSG0AwQUBAQBAQEFBQUlNCEBAYADAAAFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBSGkAgQEBAQEBAQEBAQEAQEBAwMDFQVkIQEB0AIAAAMDAwUFBQUFBQUFBQUFBdMBAyGSASQEBAQEBAQEBAQEBAQEBAQEBAMDAxMDlAEkBAQBAQE0BAQEBAQEBAQAAAAFBQUDAwMDAwOTAwMhYiICFQUFBAQEBAQEBAQEBAQEEwP0ASQEBAQEBAQUBAQEBAQEBAQEAwMDAwMDAwMDwwMDITQkBAQBAQElswTDBgMh4wwDAyXjDAMDJfWqawUF4QGEAwQEBAQEBAQEBAQEBBQEBAQEBAQBAQGQBAAAAAAAAAAA+QEJCSWkAiQEBAQEBAQEBAQEBAQUBAQEBAQEAwMDAQEBBQUFJaQCBBQEBAMDA8QHFAQEBAQEBAMDAwMDAwUFBbLTa0XiAwISAgLEAQQQAAAAAAAAAAAQAPQEBDHkAwQEAAAAAAAAIGQgAAAAAAAAAAAAAADg4msQBQUVBQUVBaALAAAAAAAgAyMDAwMDAwUFBRUFBRUlpAgkBAQAAAAAAAAAAAAAAAAgMwMTAwMDAwMDAwO6uGsiAhICAgICAgICAhICogsiAgICAgICAgICAgISAqQLBBICAgICAgICAgICAhICpAsEEgIEAgICAgICAgICAgIC0gsCEgICAgICAgICEgKhCyICEgICAgICAgICEgI=","lock":"osvoZAKkDQQUBAQEBAQCAgKEDAQEBAQEBAQEBAQEBAQEBAQEAgICsgW0BQQEBAQEBAQEBAQEBAQEBAQEBAQEEgLyBAIy9AQEBAQEBAQEBAQEBAQEBAQEBAQEBBAA8gQCIgIixAQEBAQEBAQEBAQEBAQEBAQEBAQEBBAA8gQCEgICAgICIpQEBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPIEAhICAgICAgICAhIC5AMEBAQEBAQEBAQEBAQEBAQEBAQEBBAA8gQCEgICAgICAgICAgICAgICAgICAgIC1AIEBAQEBAQEBAQEBAQEBAQEBAQEBBAA8gQCEgICAgICAgICAgICAgICAgICAgIC1AIEBAQEBAQEBAQEBAQEBAQEBCCiBQISAgICAgICAgICAgICAgICAgICAgLUAgQEBAQEBAQEBAQEBAQEINAFABAAAAAAAAAAAAICAgICAgICAgICAtQCBAQEBAQEBAQEBAQggAYAEAAAAAAAAAAAAAAAAAAAAAAABQUF0gICAgQEBAQEBBAAsAYAEAAAAAAAAAAAkAQAAAUFBRAA4wYDswUDAxUFI4MNss9qAhQEBAQEBAICAtILAhICAgQEBAQEBAQEBAQEBAQEBAICAvAEMjKSBCICAgUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAiWwAyICIgIisgMiAhUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCCwAyICEgICEgKCAyICFQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEILADIgISAgICAgISAiLyASICFQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEILADIgISAgICAgICAgICAgIikgECEgICBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEILADIgISAgICAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQgsAMiAhICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBBQEIJAEIAAQAAAAAAAAAAACAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQQAPAEIAAQAAAAAAAAAAAAAAACAgIAAAAFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQQAKAFIAAQAAAAAAAAAAAAAAAFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQQANAFIwMTAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUTAyPQBSMDEwMDAwMDswMDAwUFBQUFBQUFBQUFBRUFI4AG8wUDAwUFBSXUyGoyAiKiBSICFAQEAgIC0AUiAgISAvIEIgIVBQUEBAQEBAQEBAQEBAQCAgLABCICAgICAhICwgQCFQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICJvABIgICAgICAgICEgLiAyUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCDwASICAgICAgICAgICAiKCAyUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCDwASICAgICAgICAgICAgICAhICogICFQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEIPABIgICAgICAgICAgICAgICAgICAgICImIlBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQg8AEiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQg8AEgAAAAAAAAAAAAAAAAAAACAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQUBCA0BDDwASQEBAAAAAAAAAAAAAAAAAAAAAICAgAAAAUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBBQEIOADJAQEBAQEAAAAAAAAAAAAAAAABQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEEADABCQEBAQEBAMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBBMD8AQkBAQEBAQDAwMDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUTAyPwBCQEBAQEBAMDAwMDAwMDAwMDA6MCAwMFBQUFBQUFBQUFBQUFBQUFBQUVBSOgBSQEBAQEBAMDA8MEAwMFBQUFBQUFBQUl9MdqBAQEBAQCAgISAtIFAhUFBQQEBAICAsQEBAQEBAQEBAQCAgICAgISAvIEJQUFBQUFBAQEBAQEBAQEBAQEAgIC1AIEBAQEBAQEBAQEBAQEBAICAgICAgICAiKSBCUFFQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAgICAgICAgICIrIDJQUVBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgIi0gIlBRUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAgICAgICAgICAhIC8gElBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgICAgICAgICEgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAAAAAAAAAAAAAAAAAAAAAICAgICAgICAgICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAAAAAAAAAAAAAQEBAAAAAAAAAAAAAAAAAICAgAAAAUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAAAAAAAAAQEBAQEBAAAAAAAAAAAAAUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBBQEIMABABAAAAAAAAQEBAQEBAMDAwMDAwQEBAQEBAMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBBMD0wIkBAQEBAQDAwMDAwMAAAAEBAQEBAQDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQTA7QDIyMDAwMDAwMDAwQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRMDwwQDEwMDAwMDBAQEBAQEAwMDAwMDAwMDAwMD8wEDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFowUDEwMDAwMDAwMD8wQDAwUFBQUFBRUF9MdqBAQEBAQEBAQCAgIitAYEEgICxAQEBAQEBAQEBAICAgICAiLSBSQEFAQEBAQEBAQEBAQEAgICxAEEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAiKkBQQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgISAiLCBAIUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgIi4gMCFQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAgICAgICAgICAgICAgICEgIiogGiAQIVBQUFBQUAAAAEBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAAAAAAAAAAAAAAAAAICAgICAgICAgICAgUFBQUFBQUFBRUFYiUFBQUFBWQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAAAAAAABAQEAAAAAAAAAAAAAgICAAAABQUFBQUFBQUFBQUFFQUxNQXEAQQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQAAAAAAAAEBAQEBAQAAAAAAAAFBQUFBQUFBQUFBQUFBQUFBQUVBdECARQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwAAAAQEBAQEBAMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBRUF0wIDFAQEBAQEBAQEBAQEFAQjkwEDEwMDAwMDAwMDBAQEBAQEAwMDAAAABAQEBAQEAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFFQXTAgMUBAQEBAQEBAQjowIjAxQEBAQEBAMDAwMDAwMDAwQEBAQEBAMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBRUF0wIDFAQEFAQjgwMkBBMDEwMDAwMDAwMDBAQEBAQEAwMDAwMDAwMDAwMDAwMDAwMDBQUFBQUFFQXTAgMUBAQj4wMjIwMTAwMDAwMEBAQEBAQDAwMDAwMDAwMDAwPTAQPTAgMz8wQjAxMDAwMDAwMDA8TBagQEIoQMBAQEBAQEBAQCAgIitAYkBAQCAgLkAwQEBAQEBAQEBAQEAgICAgICItQFJAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAgICEgIi9AQkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgIikgQCFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAgICAgICAgICAgICEgKCAyEBAQEBAQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAAAAAAAAAAAAAICAgICAgICAgICAgUFBQIVFQKSASQEBAEBAQUFBQUFBSNTBAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMEBAQAAAAAAAACAgIAAAAFBQUFBQUFBQUVBWQoCAjUAgQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMEBAQEBAQAAAAFBQUFBQUFBQUFBQUFBQUVBZQEBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwQEBAQEBAMDAwMDAwUFBQUFBQUFBQUFBRUFlAQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDBAQEBAQEAwMDAwMDAwMDBQUFBQUFBQUFFQWUBAQUBAQEBAQjkwEjAxMDAwMDAwMDAwQEBAQEBAMDAwMDAwQEBAQEBAMDAwMDAwMDAwMDAwUFBQUFBRUFlAQEIwPTAiMDAwQEBAQEBAMDAwMDAwMDAwQEBAQEBAMDAwMDAwMDAwMDAwMDAwUFBRUFowTEAyQEBAMDAwMDAwMDAwMDAwQEBAQEBAMDAwMDAwMDAwMDAwMDAwMDAxUFpAgjIwMDAwMDAwMDBAQEBAQEAwMDAwMD8wojAwMDAwMDAwPU12oEEgIC8gW0BgQEBAQEBAQEBAQEBAQEBAQEBAQEAgIC1AIEBAICAgICAgICAiL0BAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgIC9AEEBAQEBAQEBAICAgICAgICAgICAiKyAyEBAQEBAQQEBAQEBAQEBAQEBBMBASQEFAQEBAQEBAQEAgICxAEEBAQEBAQEBAQEBAAAAAAAAAICAgICAgICAgICAiX0ASQEBAEBAQEBAQEBAQUFBQQEBAQEBBMDMSQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEwAEgAAACAgIAAAAFBQUFBQUVBSG0AwQEEwNhJAQUBAQEBAQEBAQEBAQEBAQDAwOwAwAABQUFBQUFBQUFFQUh8QQkBBQEBAQEBAQEBAMDA5MEAwMFBQUFBQUFBQUVBSHxBCQEFAQEBAQEBAQEAwMDkwQDAwMDAwUFBQUFBRUFIfEEJAQUBAQEBAQEBAQDAwOTBAMDAwMDAwMDBQUFFQUh8QSjBgMDAwMDAwMDAwMDFQUhowsDAwMDAwMDAwMDAxMDIaMLAwMDAwMDAwMDAwMTA7SCawQEBAQEBAQEAgICAgICAgICEgKIBDEkBBQEBAQEBAEBAZQEBAQEBAQEBAQEBAQAAAAAAAACAgICAgICAgIlpAIEIQEhMSEBFAQEBAQEAwMDBQUFJbQDBHQEEAAAAAAAAAAAAgICBQUFBQUFJeMDAxQEBAQEBAMDAxUFYbAEIAAAAAAAAAAA9NRrBAQEBAQEBAQi9AokBAQEBAQEBAQEBAQEBAQCAgICAgIigQbkBAREBBQEBAAAAAICAgICAiLUCwQQAAAAAAACAgIVBYAMIAAABQUFFQWkxmskBAQSAgICAhIChAwEFAQEAgICAgICEgKEDAQUBBQEBAQEBBICtAwkBAQCAgISAg==","bolt":"4o7pZAISAgICAgKwDAAAAAAAAAAAAgICAgICAgICAgIC8AoAAAAAAAAAAAAAAAAAAAAAAAAAABAAggWwBQAAAAAAAAAAAAAAAAAAAAAAAAAAEADyBAIiAvAEAAAAAAAAAAAAAAAAAAAAAAAAAAAQAPAEABAAABICIpIB8AIAAAAAAAAAAAAAAAAAAAAAAAAAABAA8AQAEAAAAAAAAAAAAgICAgICAgICAAAA0AIAAAAAAAAAAAAAAAAAAAAAAAAAABAA8AQAEAAAAAAAAAAAAAAAAAAAAAAAAAAA0AIAAAAAAAAAAAAAAAAAAAAAAAAAABAA8AQAEAAAAAAAAAAAAAAAAAAAAAAAAAAA0AIAAAAAAAAAAAAAAAAAAAAAAAAAABAA8AQAEAAAAAAAAAAAAAAAAAAAAAAAAAAA0AIAAAAAAAAAAAAAAAAAABAA0AUAEAAAAAAAAAAAAAAAAAAAAAAAAAAA0AIAAAAAAAAAAAAAACCABgAQAAAAAAAAAAAAAAAAAAAAAAAAAADQAgAAAAAAAAAAILAGABAAAAAAAAAAAAAAAAAAAAAAAAAAANACAAAAAAAg4AYAEAAA8AQAABAA8AwA8sFqgg0iAgICAgICAgICAgICAgLyCiICAgICAgICAgICAgAAAAAAAAAAAAICAgICAgICAgICAgICAiW3A7IEIgISAgICAgICAgICAgIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgsAMiAjKCAyICEgICAgICAgICAgICAgICAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAILADIAASAgISAqICIgICAgICAgICAgICAgICAgICAgICAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAILADIAASAgICAgICAgISAmIiAgICAgICAgICAgICAgICAgICAgICAgICAgIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgsAMgABICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACCwAyAAEgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAILADIAAUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgsAMgABMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwAAAAAAAAAAAAAAAAAAAAAAAAAAACDwBCAAEwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAAADAAAAAAAAAAAAAAAAAAAAEAAgoAUgABMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwAAAwAAAAAAAAAAAAAAAAAAABAAI9AFIAATAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMAAAMAAAAAAAAAAAAAAAAAAAAQACOABiAAEwMDgAMAAwAAAAAAAAAAAAAAAAAAABMDI9ALAAAAAAATAyOEyWoyArQGIgICAgICAgIC8AQgAAAihAYiAgIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAg8AEgAAACAgIi1AUiAgIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAg8AEgAAAAAAAAAAARAaQFIgICAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIPABIAAAAAAAAAAAAAAAEQEhwgQiAgIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAg8AEgAAAAAAAAAAAAAAABAQEBAQEBAQEBAQEBAQEBAQEh0gICEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIPABIAAAAAAAAAAAAAAAAQEBAQEBAQEBAQEBAQEBAQEBIaICIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIPABIAAAAAAAAAAAAAAAAQEBAQEBAQEBAQEBAQEBAQEBIfQBIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIPABIAAAAAAAAAAAAAAAAQEBAQEBAQEBAQEBAQEBAQEBIcIBIAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAg8AEgAAAAAAAAAAAAAAABAQEBAQEBAQEBAQEBAQEBAQEhkgEgABAAAAAAAAAAAAAAAAAAAAAAABAAIMABQPABIAAAAAAAAAAAAAAAAQEBAQEBAQEBAQEBAQEBAQEBIWAgABAAAAAAAAAAAAAAAAAAAAAAACDwBCAAAAAAAAAAAAAAAAEBAQEBAQEBAQEBAQEBAQEBASEwIAAQAAAAAAAAAAAAAAAAAAADAwMgoAUgAAAAAAAAAAAAAAADAwMDAwMDAwMDAwMDAwMDAwMlACAAEAAAAAAAAAAAAAAAAAAAAxMj0AUgAAAAAAAAAACwAwAAAAAAAAAAAAAAAAAAI7AGwwaSu2oCAgICAgICAiLSCwICAgICAgICAgICAgICEgKSBwISAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIi4gYCEgICAAAAAAAAAAAAAAAAAAAAAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICEgKyBgISAgIAAAAAAAAAAAAAAAAAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgISAiGiBSICEAAAAAAAAAAAAAAAAAAAAAAAAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAQEBAQEBIQEx8gMCEgICAAAAAAAAAAAAAAAAAAAAAAAAAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAQEBAQEBAQEBAQEBEQGyAwISAgICAgIAAAAAAAAAAAAAAAAAAAAAAAACAgICAgICAgICAgICAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUBAQEBAQEBAQEBAQERAYQDBBQEBAQEBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAUFBQUFBQUFBQUFBQUFBQMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwEBAQEBAQEBAQEBAREB1AIEEwMDAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAQEBAQEBAQEBAQEBEQH0ASAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAIAATAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMBAQEBAQEBAQEBAQERAcABABAAAAAAAAAAAAAAAAAAAAAAAAMDABMDI/MBAxMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwEBAQEBAQEBAQEBAREBYCAAAAAAAAAAAAAAAAAAAAAAAAAAACATkwMjAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMBAQEBAQEBAQEBAQERATAgAAAAAAAAAAAAAAAAAAAAAAAAAAAgkwQjAxMDEwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDEwMAIAAQAAAAAAAAAAAAAAAAAAAAAAAg8wQjIwMDAwMDAwMDAwMDwAQAAAAAAAAAACDB32oiAhICAgICAgICAgICAqILIgICAgICAgICAgICAgICoQQBIbIGAhICAgICAgICAgICAgICApEEAQEBAQERASHSBQISAgICAgICAgICAgICAgKRBAEBAQEBAQEBAQEBEQEh8gQCAgICAgICAgICAgICAgICApEEAQEBAQEBAQEBAQERASHABAAEBQUABQUFBQUFBQUFBQUFBQUFkQQBAQEBAQEBAQEBAREBIbQDJAQEBAQEAwMDAwMDAwMDAwMDAwMDAwMDAwMDkQQBAQEBAQEBAQEBAREBIaQCJAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDkQQBAQEBAQEBAQEBAREBIcQBJAQEBAQEAwMDAwMDAwMDAwMDAwMDEwMBoQYBAQEBAQEBAQEBAREBIWQkBAQEBAQDAwMDAwMDAwMDAwMDAwMDAwMTAyOxBgEBAQEBAQEBAQEBEQEhNAQUBAQDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMj4QYBAQEBAQEBAQEBAREBIQQjAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMjwwoDAwMDAwMDAwMDAwMDAxMD0wz0lWsEEAAAEADi8WsgACAAtAwEEAAAEAAgoLprAAAAAAAAAAAAAAAAAAAAAAAgkAfQAwAAAAAAAAAAAAAAAAAAAAAAIOAGIADAAwAAAAAAAAAAAAAAAAAAAAAAIIAGIAAQAAAAAACwAwAAAAAAAAAAAAAAAAAAAAAAEADwBCAAAAAAAAAAAAAAAAAAAAAAALADAAAAAAAAAAAAAAAAAAAAAAAAAAAQAMAEIAAAAAAAAAAAAAAAAAAAAAAAsAMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACDgAyAAAAAAAAAAAAAAAAAAAAAAALADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgRQWgAiAAAAAAAAAAAAAAAAAAAAAAALADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFBQUlwAEgAAAAAAAAAAAAAAAAAAAAAACwAwAAAwMDEwNjAzAAAxAAAAAAAAAAAAAAAAAAAAAAAAAAAAUFBRICNAQEBAQEAAAEAAAAAAAAAAAAAAAAAAAAAAAA0wOjAiMDAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQEBAQEBAQEBAAAAAAAAAAAAAAAAAAAAAAAAAAAALMGIwMDAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwMDAAADAAAAAAAAAAAAAAAAAAAAAAAAAAAA4wYgABAAAAAAAAAAAAAAAAAAAAAAAAMDAwMDA6MCAwMAAADAByAAADMDA+C6agAQAAAAAACADAAQAAAAAAAAAAAAAAAAAAAAAAAAAADgAgAg4AYAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAgsAYAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAg0AUgABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAILADMKABABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAsAMgABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACCAAyAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAINACIAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAFXAASAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwMDAwMDAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJZABIAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAATAyOTASAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACVgIAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAwMj4AIQEAAAAAAAAAAAAAAAAAAAAAAAAAAAABICMCAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwMDI+MDIAAAAAAAAAAAAAAAAAAAAAAAAAAABQUFACAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEwMjwwQDEAAAAAAAAAAAAAAAAwMDAwMDswMDAwAAAAAAAAAAAAAAAAMDAyOgBQAQAAADAwPTBQMDEwMjgwbyrWoCEgICAgICAgICAgIC0gQCIIIGIgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICEgIg0gUiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgISAiCiBQISAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgISAiDwATKCAiICEgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICEgIg8AEiAhICAhICIgIiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgISAiDwASICEgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICIrAPIwMTAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMVBcABIwMTAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMTAyMDIwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDFQUVBWAjAxMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAxMD8wEjAxMDAwMDAwMDAwMDAwMDAwMDAwMDAxUFIgAjAxMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAyODAwMTAwMDAwMDAwMDAwMDAwMDAwMDAwMQAAASAwMTAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMTAyPjAyMDAwMDAwMDAwMDAwMDAwMDAwQEBAQEBAMDBAMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAxMDI/MEEAMDAwMDAwMDAwMDA8MEAwMDAwMDAwMDAwMj0wUDEwMD0q1qAhICAgICAtIFAgICAgIiIvIEIQEBAQEBAQEBAQEBAQEBAgICggMCAgICAgICAgEBAQICAgICAgICAhICIpIEIgICAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAgICAgICAgICAgICEgIisgMiAgIBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQECAgICAgICAgICAgICAgICAgIi0gICEQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAgICAgICAgICAgICAgICAgICAgICEQHCASICEQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAgICAgICAgICAgICAgICAgICAgICAQEBAQEBAQEBAgICAgICAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAgICAgICAgICAgICAgICAgICAgICAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAgICAgICAgICBQUFBAQEBAQEBAQEAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBQUFBQUFAwMDAwMDAwMDAwMDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAwMDAwMDAwMDAwMDAwMDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBIfEBAREBAQEBAQEBAQEBAQEBAQEBAQMBAQMBAQMDAwMDAwMDAwEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAREBIdECIQEBAQEBAQEBAQEBAQEBAQEBAQEBAwMDAwMDAwMDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEQEhsQMhAQEBAQEBAQEBAQEBAQEBAQEDAwMDAwMDAwMBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQERASGTBCEBAQEBAQEBAQEBAQEBAQMDAwMDA7EDAQEBAQEBAQEBAQEBAQERASHzBCMDAwEBAQEBAdEFAQERASHTBQMRAQPCoGoCkgfSBQIRAQEBAQEBAQECAgKSBAICAgICAgICAQEBAQEBIiLCBAISAgIBAQEBAQEBAQEBAQEBAQEBAQECAgICAgICAgICAgICAgICAgICAgICAgIBAQEBAQEBAQEBAQEBAQEBAQEBAQERASLiAyICAgEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAREBIoIDIgICAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBIqICAhEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBASJiIgICAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEQEhwQEhAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQERAdECIQERAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQERAbMDIQERAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQERAZMEIQERAQEBAQEBAQEBAQEBAQEBAQEBAQGBAwEBAQEBAQEBAQEBAQEBAQEBEQHzBCEBEQEBAQEBAQEBoQUBAQEBAREB0wUhAQEBAQEBAQHyrGoiAhEBAQICAgICAsIEAgICAgICAgICAgISAqIFAhEBAQEBAQEBAQEBAQEBAQICAgICAgICAsIBAgICAgICAgICAgIBAQEBAQEBAQEBAQEBAQESAiKSBAIRAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEisgMCEgICAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBItICAhICAgEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBARICIpIBIgIRAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQECAgICAgICAgICAgIBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQERAQERAQERAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEh8QEBEQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEQEh0QIhAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQERASGxAyEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAREBIZEEIQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEB0QIBAQEBAQEBAQEBAQEBAQEBAQEBASHxBCEBAQEBAQEBAQEBAfEEAQEBAQEBAQEh0QUBEQEBAQEBAQEB8qxqIgICAgICAgICAgICwgQCAgICAgICAgICAiLyBCICEQEBAQEBAQEBAQEBAgICAgICAgICogICAgICAgICAgEBAQEBAQEBAQEBAREBIiLiAyICEQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAgICAgICAgICAgICAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEQESAuIDAhEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBARICggMCEQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEgIiwgEiAhEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQICAiICIgICAgICAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEQEhYSEBEQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBIaECIQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBIYEDIQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBIeEDIQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEQHBBAERAQEBAQEBAQEBAQEBAQEBAQEBAQGBAwEBAQEBAQEBAQEBAQEBAQEBEQGhBQERAQEBAQEBAQEBAQHxBAEBAQEBEQHTBSEBEQEBAQEBwqdq0gUCEgICAgICAgICAgICwgQCAgICAgICAhICIvIEIgICAQEBAQEBAQEBAQEBAgICAgICAgIC8gECAgICAgICAgICAgEBAQEBAQEBAQEBARICwgQiAgIBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQECAgICAgICAgICAgICAgICAgIBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQESAiKyAyICEQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBItICIgIRAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEi8gEiAhEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQICAiIyIgISAgIBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQECAgICAgIBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQERASEBAREBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAREB8QEhAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQERAdECIQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEQGxAyEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAREBkQQhAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQExAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQERASHBBAERAQEBAQEBAQEBAQEBAQGRBAEBAQEBAQEBAQEBAQEBIfEEIQERAQEBAQEBAQEBAQGhBQEBIdEFIQHSoGoCEgICAgIC0gUCAhICIqIFIgICAgICAgICAgICAgICkgQCAgICAgICAgICAhIC8gQiAhEBAQEBAQEBAQEBAQEBAQICAgICAgICAgICAgICAjICAgICAgICAgICAgICAgICAgEBAQEBAQEBAQEBARICwgQCEgICAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAgICAgICAgICAgICAgICAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBIiKyAyICAgEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAREBEgIi0gIiAgIBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQESAiLyASICAgEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQICAhICIjIiAgICAgIBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQECAgICAgICAgIBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQERASGRASEBEQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEQGhAiEBEQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEQGBAyEBEQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEQHhAyEBEQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEQEhkQQhAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQHRAgEBAQEBAQEBAQEBAQEBAQEBAQEBIfEEAREBAQEBAQEBAQEBAQEBAcEEAQEBAQEBAQEhoQUhAREBAQEBAQEBAfKsaiICEgICJaIFAgICAgISAiKiBQIRAQEBAQEhkgQCAgICAgICAgICAgEBAQEBARIC8gQiAgIBAQEBAQEh9AEiAgICAgICAgICAgICAgICAgICAgIBAQEBAQEBAQEBAQEBAQESApIEIgICAQEBAQEBAQEBIfEBIQEBAgICAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBIiKCAyICEQEBAQEBAQEBAQEBIfEBIQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEgISAiKiAiICEgICAQEBAQEBAQEBAQEBIfEBIQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEgIiwgEiAhICAgEBAQEBAQEBAQEBAQEBASHxASEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQICAhICYgISAgICAgIBAQEBAQEBAQEBAQEBAQEBAQEhsQMBEQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAgICAgICAgICAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBIeEDIQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBIZEEIQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBIcEEAREBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBASHxBAERAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQHBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBIfEEIQERAQEBAQEBAQEBAQEBAQGRBAEBAQEBAQEBAQEBIaEFIQEBAQEBAQEBAQEBoQUBAREBgQYBEQEBkqBq0gYCAgICAiLSBQI1ogUCAgICAgICAgICAgICAiLyBCICAiGSBAICAgICAgICAgICAgICAQEBAQEBAQEBEgIikgQiAhEBASHiAwISAgICAgIBAQEBAQEBAQEBAQEBAQEBAQEBAQESApIEAhICAgEBASGxAyEBEQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBIiKCAwISAgIBAQEBAQEhsQMhAREBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBARICEgIiogIiAgIBAQEBAQEBAQEhsQMhAREBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBARICIsIBAhICAgEBAQEBAQEBAQEBASGRBAERAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQECAgICAgIiAgISAgICAgIBAQEBAQEBAQEBAQEBAQEhwQQBEQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAgICAgICAQEBAQEBAQEBAQEBAQEBAQEBAQEBIfEEAREBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBASHxBCEBEQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBIaEFIQERAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQGRAQEBAQEBAQEBAQEBAQEBAQEBAQEBIdEFIQEBAQEBAQEBAQEBAQEBAQEB4QMBAQEBAQEBASHRBSEBEQEBAQEBAQEBAQEBAQEBwQQBASGBBiEBAQEBAbKnagIiggwCAgICAgICAhIC8goCAgICAgICAgICAgEBAQEBARIC8gQyggUCEgICAgICAQEBAQEBAQEBAQEBAQEB8gQCIgLxBAERAQEBAQEBAQEBAQEBAQEBAQEBAQHCBCICAhEB8QQBEQEBAQEBAQEBAQEBAQEBAQEBAQEBkgQiAgIBAQERAfEEAREBAQEBAQEBAQEBAQEBAQEBAQEBAeIDIgIRAQEBAQERAfEEAREBAQEBAQEBAQEBAQEBAQEBAQEBAbIDIgICAgICAQEBAQEBEQGhBQERAQEBAQEBAQEBAQEBAQEBAQHSAgISAgICAgIBAQEBAQEBAQEBAQERAdEFAREBAQEBAQEBAQEBAQEBAdICAgIBAQEBAQEBAQEBAQEBAQEBAQERAdEFIQERAQEBAQEBAQEBAQHRAgEBAQEBAQEBAQEBAQEBAQEBAQEBEQGBBiEBAQEBAQEBAQEBAbEDAQEBAQEBAQEBAQEBAQERAbEGAREBAQEBAQEBAfEEAQERAbEGIQERAQEBAQGxDCEBAQEBAQ==","sluice":"lObBZiICAgICAiWqBSICEgICJdAFABAAAIAGAAAQAML4awICEgKCBgISAgLUBSICAgUFBSWkBSoKCgUFBSXQBQCQB5T4awQSAgISAtIFAhICAgUFBSWgBSAAAAUFBSWgBQAAAAAAFQXk92sEEgICAgICJaIFIgICAgICFQWgBSAAEAAAFQX0BCAAAAAAAAAAABUF4vdrAhICAhUF0gUCAgICAgICAhUFoAUAFQUFBQUFJcQEBAQEBAQAAAACAgIAAAAl0wUDFQUFgAYAACDyoWs2BuQMBDDgOSUFFQUFBQUFJZQEBBQEBAQEBAQEBAICAgICAgICAhUF8wQlBRUFBQUFBSWUBAQEBAQEBAQEAAAAAAAAEAAgowUlBQWwBgAAIOKUayICAhICggwkBBICAgICAoQMBBQEBAAAAAAAACDiBQKkBSQEBAQEBAAAAAAAABAA9AQkBAQKCgrABgDkBgQEBAQEBAQEBAQEAgICpQgFBQUFBQUFBSX0AQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEEQGABiMlBQUFBQUFBQUlxAEEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBEBNCAAAAAAAAAAABUF8wQDFQUFBQUFBQUFJfAEABAAAAAAABAA0wUDgAcAiohrIgISAgIiggwiAgICAgISAsITAgLTBQMDAwMDAwMDAwMDBQUFJZQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgLkAyMDAxMDIzMlBRUFBSWkAiQEBAICAgQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBIC9AEkBAQUBCPzASUFFQUFFQUFBQUVBZQBBBICAgQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAZQBBBQEBAQEBBMDI4MDAxUFBQUFBQUFBQUFBSViAgIEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQhZCQEBAMDAwMDAxMDkwQDEwMVBQUFBQUFBQUlMAAQAAAEBAQDAwOUAQQEAwMDkgEkBBMDAwMDAxMDowUDFQUFBQUFFQX0BAQTAwMDAwMTA+KIayICAiKyDAISAgISAiKBDAERAQEFBQUVBYEMAREBAQEBAQUFBRUF1AUEBAQEBAICAvMEIwMDAwMDAQEBBQUFFQX0BAQEBAQEBAQEBAQEBAQEBAQEEQHzBAMTAwMFBQUFBQUllAQEBAQEBAQEBAQEBAQEBAEBAdMFIwOEAiQEBAICAiL0AQQEBAQEIaECAQEBAQERAcEEAQEBAQEFBQUlBCICAgICAgUFBeIDIQERAQEBAQERASPDBAMTAwMDAwMVBSEHBxUFBeoDIQERAQEBAQERAfwEIyMDEwMDAwMDowUDAwMDAxMDwYlrIgIiArEMIQEVBQUlgQwhAREBAQUFBSWDDCEBAQEBAQUFBSWDDAMTAwMDAwMFBQUlgRsBAQEBASEKxAUhAQEBAQHTBQMDAwMDAQEBAhEFFcQEIQEBAQEBAQEBEQH0BAQTAxMDAwMDAwEBAfQEBAQBAQEBAQERAaMF8Z9rIQEBJeEMIQEBJaEpAQEl2AUIwQYBAQMDAwEBASX0BAQRAQEBAQEBAQEhxAQEEQEBAwMDAwMDAwMDEQEplAQEFAQEAQEBAQEBIaMFA8MHlNBrBCHSBYEHAQERASH0BCQEBAEBAQEBAREBKZAEJAQRAQEDAwMDAwMRASGUBCQEBAQEBAEBAREBowUjAwPh12uEBgQSAgKCBgICAQEBIfIEJAQUBAQBAQEBAQEhxAQEEQEBAQEBAwMDAQEBEQGWBCQEFAQEBAQEAQEBIaMFAxMDA+LXa9QFBBQEBAICAqQFBAQEBAQBAQEBAQEl9AQEFAQEBAQEAQEBIcwEJAQRAQEBAQEDAwMRAfQEBAQEBAQEBAQhowUjAxMDA+LXa9QLBBQEBAEBAREBEQEpxARBgwYhAREBAQEBAeMMA8LWawICAgICEgIiK9QLBBEBAQEBAREBgwwhAREBAQEBAZTjayEBAZEN","well":"pIjqZAQEBAQEBAQEBAQEBAQEBAQEBAQEEADECgQEBAQEBAQEBAQEBAQEBAQEBAQEEADABwDkAgQEBAQEBAQEBAQEBAQEBAQEBAQEEADgBiUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPAEABUFBQUFBQUFBQUFBQUFBQUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPAEABUFBQUFBQUFBQUFBQUFBQUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPAEABUFBQUFBQUFBQUFBQUFBQUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPAEABUFBQUFBQUFBQUFBQUFBQUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPAEABUFBQUFBQUFBQUFBQUFBQUFBQUFBdQCBAQEBAQEBAQEBAQEBAQEBAQEBAQQAPAEABUFBQUFBQUFBQUFBQUFBQUFBQUFBdQCBAQEBAQUBCOwBgAVBQUFBQUFBQUFBQUFBQUFBQUFBQXUAgQEI5AHABUFBQUFBQUFBQUFBQUFBQUFBQUFBfMCwAcAFQUFBQUFBQUFBQUFBQUFBQUFBQUF9NBqJAQEBAQEBAQEAgICpAskBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQg5AYkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQgsgYkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQg0AUlBRUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCCwAyUFFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEILADJQUVBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQgsAMlBRUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCCwAyUFFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEILADJQUVBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQgsAMlBRUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBCPDASQEMLADJQUVBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQTA+AGJQUVBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQTA5AHJQUVBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQTA/MKAwMEBAQEBAQEBAQEBAQTA5LBaiQEFAQEBAQEBAQEAgICkAQAACCCBiQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAAAINIFJAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMg8AFF0gIlBRQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAyDwASUFBRUF8AEAFQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDIPABJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDIPABJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDIPABJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDIPABJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDIPABJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBQEBAQEBAQEBAQEBAQEBAQDAwMg8AElBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQj9AEkBAQEBAQDAwMg8AElBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQUBCPTAiQEEwMDIPABJQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEEwOTBAMw8AElBQUFBQUFBQUFBQUzAwMFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQTA9MLAwMDAwMDAwMTA5K1agKyBQICBAQEEAAQAPIENDEEJAQEBAQEAQEBAgKUAwQEBAQEAAAAAAAAAAAAAAAAAAAAFQXEBAQhAQQRBAQEBAQEEQEBJAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQAAAAAAAAAAAAAAAADAwMFBQUVBbIDJQURAQEBAQEBAQEBAQERATEkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwUFBQUFBRUFIqICJQUVBQUFBQUBAQEBAQERAWEkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBRUFwAEAFQUFBQUFBQUFBQUFBQUFEQEhYSQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFIZEBJAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBSGRASQEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQUhkQEkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFIZEBJAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBSGRASQEFAQEEwPEAQQUBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBSGRATQzowIkBBQEBAMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFIfMEJAQTAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBSGjBSMDEwMDAwMDAwMDAwMDBQUFBQUFBQUFgwMDAwUFBQUFBRUFIdMFIwMTAwMDAwMDAwOzBQMhgwYjAxMDA7KuaiICAsQEBAQCAgICAgIEBAQQABAA1AUkBAQEBAQUBCFiAqQBBAQEBAQEBAQEBAQEBAQAAAAAAAAAAAAAAAAAAAAVBaIEQiQEFAQEFAQhlAEEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAAAAAAAAAAAAAAAAwMDBQUFFQWyAwIlBQIhBBEBAREB9AEEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDBQUFBQUFFQUn8gElBRUFBQIFBQUFFQUFEQGkAgQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUVBSAwJQUVBQUFBQUFBQUFBQUFBQUl1AIEFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQWEAwQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBSOEAwQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBbQDBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFxAMzMyQEFAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQWjBSQEFAQEBAQEAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQWEBgQUBAQDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBbQGBBMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBZMBAwMFBQUFBQUFBQUVBeMGAxMDAwMDAwMDAwMDA9MEA+MGIwMTAwMDAwOCtGoCAgICAhIC4gYiAgICAgIFBQWEAwQEBAQEBAQEAgICAgICBAQEEAAQAKQFJAQEBAQEBAQEEQHJASQEFAQEBAQEBAQEBAQEBAQEBAQEAAAAAAAAAAAAAAAAAwMDFQXCBCQEBAEBAQEBASHxASQEFAQEBAQEBAQEBAQEBAQEBAQEAAAAAAAAAwMDAwMDAwMDBQUFFQXSAjUxAiUFBQUFBREB0QIkBBQEBAQEBAQEBAQEBAQEBAQEBAMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBSXCASUFBRUFAhEFBRUFBSWBAyQEFAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQXhAyQEFAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQWRBCQEFAQEBAQEBAQEBAQEBAQEBAQEAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFJZEEJAQUBAQEBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBS30BAQUBAQEBAQEBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBSHUBQQUBAQEBAQEBAQDAwMDAwMDAwMDAwMDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBSGEBiQEBAQEBAMDAwMDAwMDAwMDAwMDAwUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFIbQGJAQEAwMDAwMDAwMDAwMDAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQUh5AYjAwMDAwMDAwMDAwMDAwMFBQWBBJMHAxMDAwMDAwMDA7MMA9e2atIFAhICAgICAgICAgUFBQUVJZQBJAQEAgICsAIAEAAnxAQEFAQEAQEBAQEBAQEBAQEBJfQBJAQEAgICZAQEAAAAAAAAAAAAAAAAwgQkBAQEBAQBAQEBAQERAYQDJAQEBAQEBAQEBAQEBAQEAwMDAwMDkgSLAQsYCAjEBCQEBAQEBAMDA6IFAhUFBSULxAUkBAQDAwPRBQEBBQUFAhXUBSQEBAMDA9EFAQEFBQUVBdQFJAQEAwMD0QUBAQUFBSXUBSQEBAMDA9EFAQEFBQUlgwYjA+EFAQEFBQUlsQwBAQUFBSWxDAEBBQUFJdDnapIHsAQAEAAAAAAAAAAAAAAAJZEFyQEJFQUF4wMDAwMDAwMDAwAAAKDUawAgNAQQAADgCwAgNCMDAwUFBQUFBQUFBRUFFQXwCQAgkwEDEwMDAwMDAwMDAwMDFQXhBgERAQElNAQSAgIAAAAQACCjAgMDhAkEFAQEAAAAEAAg8wwDIPMMMPMMMNL5arIMAgIFAgIFBQUl8goCEgICAgICAgICEgIDNQXECiQEBAICAgICAgICAhICQ+wKFCICAgICAgICAhICM5QLIgICAgICAgICEgLZCglkIgICAgICAgICEgKcGSMjAwMDAwMTA7MMAxMDAxMD4wwDIwPjDDPh5GsBAQUVJQ==","threshold":"osvoZAKiDQISAgICAgICAgKCDAICAgICAgICAgICAgICAgICAgICsgWyBQICAgICAgICAgICAgICAgICAgICEgLyBAIy8gQCAgICAgICAgICAgICAgICAgICAhIC8gQCIgIiwgQCAgICAgICAgICAgICAgICAgICAhIC8gQCEgICAgICIpIEAgICAgICAgICAgICAgICAgICAgISAvIEAhICAgICAgICAhIC4gMCAgICAgICAgICAgICAgICAgICAhIC8gQCEgICAgICAgICAgICAgICAgICAgIC0gICAgICAgICAgICAgICAgICAgAAABAA8AQAEAAAAAAAAAAAAAAAAAAAAAAAAAAA0gICAgICAgICAgICAgICAgAAACCgBQAQAAAAAAAAAAAAAAAAAAAAAAAAAADSAgICAgICAgICAgICAAAAINAFABAAAAAAAAAAAAAAAAAAAAAAAAAAANICAgICAgICAgICAgIggAYAEAAAAAAAAAAAAAAAAAAAAAAAAAAA0AIAAAAAAAAAABAAsAYAEAAAAAAAAAAAkAQAAAAAABAA4AYAsAUAABAAIIMNss9qAhICAgICAgICAtILAhICAgICAgICAgICAgICAgICAgICAvAEMjKSBCICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAiWwAyICIgIisgMiAhICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAiCwAyICEgICEgKCAyQEEgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICILADIgISAgICAgISAiLyASQEFAQEAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICILADIgISAgICAgICAgICAgIilAEEFAQEBAQEBAQEAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICILADJAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAAAAAAAAgsAMkBBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAgICAgICAgICAgICAgICAgICAhAAIJAEJAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgICAgIQAPAEJAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgIAAAAAAAAAAAAAAAAQAKAFJAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgIAAAAAAAAAAAAAAAAAAAAQANAFJAQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQAAAAAAAAAAAAAAAAAAAAQACDQBSAAEAAAAAAAsAMAAAMDAwMDAwMDAwMDAxMDI4AG8wUDAwMDAyPUyGoyAiKiBSICEgICAgIC1AUiAgISAvIEIgISAgICAgICAgICAgICAgICAgLEBCICAgICAhICwgQCEgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICJfQBIgICAgICAgICEgLkAyICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAiD0ASICAgICAgICAgICAiKEAyQEBAICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAiD0ASICAgICAgICAgICAgICAhICpAIEFAQEBAQEAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICIPQBIgICAgICAgICAgICAgICAgICAgICImQkBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIg9AEkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAAAAAAAACAgIg9AEkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgICAgICAgICAgICAgICAgICAgICAgICAgIAAAAQACAwADD0ASQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgICAgICAgAAAAAAAAAAAAAAAAAAABAAIOQDJAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICAAAAAAAABQUFBQUFBQUFBQUFFQXEBCQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAAAAAAAAAUFBQUFBQUFBQUFBRUF9AQkBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQAAAADAwMDAwMDAwMDAwMDAwMTAyP0BCMDAwMDAwMDAwMDAwMDAwMDA6MCAwMDAwMDAwMDAwMDAwMDAwMDAwMTAyOkBSMDAwMDAwMDA8MEAwMDAwMDAwMDAwMj8sdqAgIFBQUCAgISAoEGIgISAgLCBAICBQUFBQUFAgICAgICEgLRBSICEgICAgICAgICAgIC0gICAgICAgICAgUFBQUFBQICAgICAgICAiKhBSICEgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBQUFBQUFAgICAgICAgICAgICIvEEIgISAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUCAgICAgICAgICAgICAgIiwQQiAhICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQICAgICAgICAgICAgICAgICAhICkQQiAhICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQQEBAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQERAQEBEQEh8gEiAhICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQQEBAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAREBIfIBAhICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQQEBAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAREBIcIBIgICAAAABQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFAwMDBQUFBAQEBAQEAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEQEhkgEgAAAFAAAFBQUFBQUFBQUFBQUFBQUVBSPDAQMTAwMDAwMDAwMEBAQEBAQEBAQBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQERASFgIAAgAAETAwMTAwMDAwMDAwMTA9MCIwMDBAQEBAQEBAQEBAQEAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEQEhMCAAIwMjASMDEwMDAwMDEwOzAyMjAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMTAygAJAQjAyMxIwMTAwMTA8MEAxMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDA/QBJAQEEwORASMDIwOjBQMTAwMDAwMDAwOTBoLIagICBQUFBQUFBQUFIuEG4gQCAgUFBQUFBQUFBQICAiKxBiICEgICAgICAgICwgECAgICAgICAgICAgICAgUFBQUFBQUFBQICAgICAiKBBiICEgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBQUFBQUFBQUFAgICAgICEgIi0gUiAhICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQICAgICAgICAgICAiKiBQISAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIFBQUFBQUFBQUBAQEBAQEBAQEBAQEBAQERASGSBCICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgUFBQUFBQUFBQUFBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAREBIdICIgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFAQEBBQUFBQUFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBEQEhogIiAgIQAAEXAQERAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEFBQUFBQUFBQUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQERASHyASAAABAAJwEhAREBAQEBAQEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQMDAwUFBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAREBIcABABAAABAAJzEhAREBAQEBARMDI5MBAxMDAwMDAwMDAwMDAwEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAREBIZQBBBMDAxMDkQEjAxMDAyOjAiMDEwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDEwMhZAQUBAQjwQEzM4MDIwMTAxMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAxMDZAQjA6ECswQjIwMTAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwPEATMD8wcjAxMDAwMDAwMDA4LQapINAgIikgciAgICAgICAgICAgICAgICAgICAgLSAgICEgIi4gYCEgICAgICAgICAgICAgICAgICAgIC0gICAgICAgICAiKCBiUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBdECAQEBAQEBAQEBAQERAdsFCxEVAgICAgICAgICAgICAgICAgICAgIC0QIBAQEBAQEBAQEBAQEBAQEBAQEBASGbBEUBIQEBAQEBAQEBAQEBAQEBAQEBAQEB0QIBAQEBAQEBAQEBAQEBAQEBAQEBASHiAwI1MSEBAQEBAQEBAQEBAQEBAQEBAQEBAfEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEhggMCFQUFFQVhIQEBAQEBAQEBAQEBAQEBAQEBAQEBkQEBAQUFBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBASGgAgAQAAAFBQUlkQEhAQEBAQEDAwMDAwMDAwMDAwMBAQFhAQEDAwMBAQFhAQEBAQEBAQEBAQEBAQEBAQEBAQEhxAEEFAQEAwMDAwMD8QEjAwMjkwEjAxUFBQEBAQMDA8MBAwMDAwMDAwMDAwMDAwMDAwMDAwMhZCQEBAQEBBMD0wUjAwPzAQMDAwMDAwMDAwMDAwMDAwMDAwMDITQkBAQjgwkDAwMDAwMDAwMDAwMDAwMDAwMDAyVM8wkDAwMDAwMDAwMDA4MMA7GiawEBAQEBEQGbBcEEAQEFBQUBAQEBAQERAfAEAAAVBQEBFQUFBRXzBAMDpAUkBAQEBAQTAzMD0QQBAQEBAQEBAYHlawEBBQUFAQEBAQEB8AQAJQXUBQQEBAQEAwMDBQUFAwMDEwPRCwEBpNVrSpQNJBQEBAQiMQEBFQWgBSUFBSWkBQQUBAQEBAQDAwMFBQUBAQEh0QsEcyUFBSXJ4msJ","watch":"oJzpZAAABAQEAgICsAwAAAAAAAAAAAAAAAICAgUFBQUFBRUFwAoAAAAAAAAAAAAAAAAAAAAAAAAAABAAggWwBQAAAAAAAAAAAAAAAAAAAAAAAAAAEADwBAAiAiLABAAAAAAAAAAAAAAAAAAAAAAAAAAAEADwBAAQAAAFBQUVBSIyJQXgAgAAAAAAAAAAAAAAAAAAAAAAAAAAEADwBAAQAAAAAAAAAAAAAAAAAAAAAAAAAADQAgAAAAAAAAAAAAAAAAAAAAAAAAAAEADwBAAQAAAAAAAAAAAAAAAAAAAAAAAAAADQAgAAAAAAAAAAAAAAAAAAAAAAAAAAEADwBAAQAAAAAAAAAAAAAAAAAAAAAAAAAADQAgAAAAAAAAAAAAAAAAAAAAAAAAAAIPAEABAAAAAAAAAAAAAAAAAAAAAAAAAAANACAAAAAAAAAAAAAAAQACDQBQAQAAAAAAAAAAAAAAAAAAAAAAAAAADQAgAAAAAAAAAAEAAggAYAEAAAAAAAAAAAAAAAAAAAAAAAAAAA0AIAAAAAABAAI7AGABAAAAAAAAAAAAAAAAAAAAAAAAAAANACAAAQACPgBgDABQAjgw3CwWokBBQEBAICAtILIAAQAAAAAAAAAAAEBAQEBAQCAgLACgAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFBQUAAAAgsAMy8AMAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAILADIAAiAtICIAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgsAMgABAAAAICAiXCASAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACCwAyAAEAAAAAAAAAAABQUFBQUFBQUFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAILADIAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgsAMgABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACCwAyAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAgAECwAyAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEACgBSAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAINAFIAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAggAYgABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACCwBiAA8AMAAAAAAAAAAAAAAAAAACCwDAAAIMLBaiAAEAAAAAAAAgICgAYyAsIEIAAQAAAAAAAAAAAAAAAAAAAAAAAEBAQCAgIFBQUFBQUyAgIFBQUFBQUg8AEgAAASApAEABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACDwASAAAAAAABICggMgABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACDwASAAAAAAAAAAABQEIvIBIAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAg8AEgAAAAAAAAAAAAAAAAAAAVBSIyIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIPABIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIPABIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIPABIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIPABIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAgMCAAAAAAACDwASAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAIPABwAIgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAKAFIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEADQBSAAAAAAAAAAAAAAAAAAAAAAAAAAADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAgAYgAADABAAAAAAAAAAAAAAAEADiumoCAgAAABIC0gUgABQEBAICAqAFAAAAAAAAAAASAvIEIAAQAAAAAAAAAAAAAAAEBAQCAgKAAwAAAAAAAAAAAAAAAAAAAAAAAAAAEgKSBCAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFAQiggMgABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABQEIqICIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEgKSASAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEADAAQAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQACOgAiAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEACwAyAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEACQBCAAEAAQAAAAAAAAAAAAAAAAAAAAAACAAwAAAAAAAAAAAAAAAAAAAAAAEADwBCAgABAAAAAAAKAFAAAAAAATA5KuagKEBiICAoAGAAAAAAAUBCL0BCQEBAQEBAAABAAAAAICAuADAAAAAAAAAAAAAAAAAAAAAAAUBCKUBCQEBAQEBAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABQEIrQDJAQEBAQEAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAQEItACJAQEBAQEAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEgLCASAAEAAABAQEAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAIAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEBAQAAAAAAAAQACPwASAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQEBAQEBAAAABMDgAMgABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQEBAQEBAQEBBMDkAQAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAkAEAAAAAAAAAAAAAAAAAAAAAAAUFBQQEBAQEBBMDwAQgABAAEAAAAAAAAAAA8wQDAwUFBQQEBCOgBeC1agAAAAAAIoIGIAAQAACQBAAAAAAAAAAAAAAAAAAAAAAAIqIFIAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAiwAQgABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACLSAjUxAiAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFAQiwAElBQUVBQIRAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFBQUCBQUAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEBAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEBAQEBAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAjBAQUBAQUBCPAASAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACM0BDOAAwAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAl8AQAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABQUFJdAFABAAAAAAAAAAAAAAAAMDA8MEAwMlsAYA1bVqBQUVBeQGBBICApIEAgIFBQUFBQUFBQUAAAASAtQFIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABQUFBQUFBQUFBQUFAAAAAAAAAAAAEgLwBAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFBQUFBQUAAAAAAAAAAAAAAAAAAAAAAAAUBCLgAyAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACLCATUxMCAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAUFBRUFIQAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFBQUVBQAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQEBAQEBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAIwQEFAQEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAjNAQUBAQDAwMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAUBCOAAwAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEBAQEBAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVBZAEIAAAAAAAAAAAAAAABAQEBAQEBAQEBAQEBAQEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFQXwBCAAEAAAAAAABAQEBAQEBAQEBAQEBAQEAAAAAAAABAQEAwMDBQUFAAAAAAAAAAAAAAAAAAAAAAAABQUFJdMFJAQUBAQEBAQEBAQDAwPTBAPkBiQEBLTDagQEIoAGAAQAAAAAAAAAAAAAAAAEBAQEBAQCAgIFBQUFBQUFBQUFBQUFBQXAAQAAAAAAAAAAIsAEIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgICBQUFBQUFBQUFBQUFBQUFYAAAAAAAAAAAAAAAAAAAAAAAIuADABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAItACABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAUFBQUFBSUwIAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFBQUlACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQEBAMDAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAANCMDAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAZCMDAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAA4wEDAxAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQEBAQEBAQEBAMDAwUFBQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACCDAyAAEAAAAAAAAAAAAAAAAAAAAAAABAQEAwMDZAQEBAQEBAQEAwMDBQUFBQUFBQUFAAAAAAAAAAAAAAAAAAAAAAAAAAAAJZAEABAAAAAAAAAAAAAAAPQBBAQEBAQEBAQDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBaMFAxQEBAQEBAMDA/QBBAQDAwOTAQMDBQUFBQUFBQUFBQUFBQUFgtlqhAYEBAQEBAQEBAQEBAICAsAEAAAAAAAQACKQBAAQAAAAAAAAAAAAAAAAAAAAAAAEBAQEBAQEBAQCAgLQAgAAAAAAAAAAAAAAAAAAAAAAAAAAIoADIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABQUFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAi8AEgABAAAAAAAAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQEBAICAiVgABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAICAhUFMCAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAIDMDFQUFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAgYwMVBQUAAAAAAAAAAAAAAAAAAAAAAAAAAAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgkwEDFQUFAAAAAAAAAAAAAAAAAAAABAQEBAQEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAI/MBAxUFBQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQEBAMDA/MBAwMFBQUFBQUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACDAyUFFQUFAAAAAAAAAAAAAAAAAwMDkwQDAwUFBQUFBQUFBQUFBQAAAAAAACWTBAMVBQUEBAQEBAQEBATF62oFBeIMAgIFBQUEBAQUBCKyAyUFBQQEBAQEBAQEBAQEBAQEBAQEBAICArIDAgIFBQUFBQUFBQUFBQUFBQUEBAQEBAQUBCLSAgICBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEIsIBAhUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBQEJAUFFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEImAiAgIFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQUBCIyJQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEFAQjMyUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBCNkIwMDBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEFAQkBQUVBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQjwwEDFQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEFAQj0wIDAwUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAMDA7MDAwMFBQUFBQUFBQUFBQUFBQUEBAQUBCOzAyUFBQQEBAQEBAQEBLMGAwMFBQWy8GoCAgUFBYUBkgQCFQUFBQUFBAQEBAQEAgICkgQCAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBCGCAwIVBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQCAgKiAgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEEQHyASUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBBEBwgECFQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEEQGSAQIVBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQRAWICFQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDFQUxARUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBCEEIwMDJWEBFQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEFAQh0QIlBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMFBQUxAQEFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQRAeEDJQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAwMDoQIBAQUFBQUFBQUFBQUFBRUFwQQkBAQEBAQEBAQ0JAQEBAQEBAQEAwMDktNqogYCAhUFggYlBRUFBYQDBAQEBAQEBAQCAgIFBQUFBQUFBQUFBQUFBQUFBQUlogUCFQUFBQUFBAQEAgICpAIEBAQEBAQEBAICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFwgQCFQUFBQUFBQUFBAQEBAQEBAQEBAQEAgIClAEEBAQEBAQEBAICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFBQUFJdICJQUVBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQh8gECFQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEIZQBIgICBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEEQFkIgICBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEFAQiBCICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBCE0IQEBBQUFBQUFARUFBRUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBCHzASUFNQElBRUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRQEIdMCgQElBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBSHBBAEUBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQDAwMFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUl1AUEBAQEBAQjAwOzAwMDBQUFBQUFwrVqAvIMJQUFBAQEBAQEBAQEAgICkgQCAhUFggYlBRUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgUFBQUFBQUFBQUFBQUFBRUFogUlBRUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBRUFwgQlBRUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUF4gMlBRUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFFQXSAiUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFxAEEFAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEEQGUAQQUBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQiNAQUBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQhkQEBFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEEQGhAiUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBBEBgQMlBSUFAQEABQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQXjAzUTEAUFFAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQWQBQEkBBQEBAQEBAEBAeEDAQEFBQUFBQUFBQUFBQUVBbQGBBQEBKMFAwMVBaKnagLSBgIg0gUCFQUFBAQEBAQEAgICkgQCAgUFBQUFBRUFIKIFJQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEAgICNAQEBAQEAgICBQUFBQUFBQUFBQUFBQUFFQUi8gQlBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUVBcIEJQUVBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUFBQUl4gMlBRUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBSUi0gIlBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBRUFImQEFAQEBAQEBAQEAgICBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFFAQiNAQUBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQiBAQUBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQUBCHBASUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBBEB0QIlBRUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBBEBsQMlBRUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFIeEDJQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEAQEBZAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQUhwQQlBQUFBQUEBAQEBAQEBASRBAEBBQUFBQUFBQUFBQUFJaMFAyUFBAQUBAQBAQGhBQEBJZMG0qBqJQUFBQUF0gUCAgUFBSWiBSUFFQUFBAQEBAQEBAQEAgICsgMCAgUFBQUFBQUFBQUFBRUFIsIEJQUVBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQCAgIFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBSKSBAIVBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUVBSWyAyUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBSXSAiUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBBIC8gECFQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEFAQCEgQEFAQEAgICBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEIZQBIQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEFAQh8QElBRUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBBQEIdECJQUVBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQUBCGxAyUFFQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFFQUhkQQlBQUFBQUFBQUFBQUFBQUEBAQEBAQBAQHRAgEBBQUFBQUFBQUFBQUFBQUFBQUFJfEEJQUFBQUFBQUFBAQEBAQEwQQBAQUFBQUFBRUF0QUBFQUFBAQEAQEB8qxqJQUVBQUFBQWiBQICBQUFBQUFJaIFAhUFBQUFBQQEBAQEBAQEBAICAoIDAgIFBQUFBQUFBQUFBQUFBQUVBSLCBCUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFkgQlBRUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBSUlggMlBRUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBSWiAiUFFQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEIsIBIgIVBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQSAgQkBAQEBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQhYSQEEQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEEQGhAiUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBBEBgQMlBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQUBCGxAwEVBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUEBAQUBCGRBAEVBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQBAQHEAQQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFJcEEJQUVBQUFBQUFBQUFBQUFBQWRBAEBBQUFBQUFBQUFFQWhBSUFBQUFBQUFBQUFBQUFBfEEAQEVBYEGARUFBcKgagIVBQWCBgICFQXSBQIVBQUFBQUlwgQCAgUFBQUFBQUFBQUFBSXyBCUFBQUFBQUFBSW0AwQEAgICBQUFBQUFBQUFBQUFBQUFBQUFFQUikgQlBRUFBQUFBQUFBSX0ASQEBAQEBAQEBAQEBAICAgUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFkgQCFQUFBQUFBQUFBQUFJfQBJAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFJSWCAyUFBQUFBQUFBQUFBQUFBSX0ASQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFIqICJQUFBQUFBQUFBQUFBQUFBQUFJfQBJAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEIsQBBBICAgUFBQUFBQUFBQUFBQUFBQUFBSWBAyQEEQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFJeEDARUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBSWRBAEVBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUFBQUFBQUlkQQlBRUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBSXBBCUFFQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFBQUFBQUFJfEEJQUFBQUFBQUFBQUFBQUFBQUF4QMBAQUFBQUFBQUFBQUFBSWhBQEVBQUFBQUFBQUFBQUFBQXBBAEBBQUFFQXRBSUFBQUFBQUFBcKnatIFAjXSBQICBQUFBQUFFQWiBSUFBSXCBAICBQUFBQUFBQUFBQUFBQUFBQUFJcIEJQUVBQUl5AMEFAQEAgICBQUFBQUFBQUFBQUFBQUFBQUFFQUikgQCFQUFBQUFJeQDBBQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUF4gMlBQUFBQUFBQUlsQMkBBQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFJdICJQUVBQUFBQUFBQUlsQMkBBQEBAEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBSXyASICFQUFBQUFBQUFBQUFJeEDJAQRAQEFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQSApQBJAQEAgICBQUFBQUFBQUFBQUFJcEEARUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQQEBAQEBAQEBAQEBAQEBAQEBAQEBAEBAQUFBQUFBQUFBQUFBSXBBCUFFQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAQEBAQEBAQEBAQEBAQEBAQEBAQEAQEBBQUFBQUFBQUFBQUFJfEEJQUVBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUloQUlBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUEBAQEBAQEBAQEBAQEBAQEBAQEBAQBAQEFBQUFBQUFBQUFBQUl0QUBFQUFBQUFBQUFBQUFBQUFBQUFsQMBAQUFBQUFBQUFBSXRBSUFFQUFBQUFBQUFBQUFBQUFkQQBAQUFBSWBBgEVBQUFBQUFBQXSs2oCAgUFBQUFBSWiCwICBQUFBQUFBQUFBQUFFQXyBDWEBQQSAgIFBQUFBQUFBQUFBQUFBQUVBfIEAiUF9AQEEQEBBQUFBQUFBQUFBQUFBQUFBQUFwgQlBQUVBfQEBBEBAQUFBQUFBQUFBQUFBQUFBQUFBZIEJQUVBQUVBfQEBBEBAQUFBQUFBQUFBQUFBQUFBQUFBZIEAhUFBQUFBRUF9AQEEQEBBQUFBQUFBQUFBQUFBQUFBQUF5AMEEgICBQUFBQUFFQWhBQEVBQUFBQUFBQUFBQUFBQUFBQWEAyQEBAQEBAEBAQUFBQUFBRUFoQUlBRUFBQUFBQUFBQUFBQUFBdQCBBQEBAQEBAQEBAEBAQUFBQUFBRUF0QUlBQUFBQUFBQUFBQUFBQXUAgQEBAQEBAQEBAQEAQEBBQUFBQUFFQWBBgEVBQUFBQUFBQUFBQXUAgQEBAQEBAQEBAQEAQEBBQUFBQUFFQWBBiUFFQUFBQUFBQUFwQQBAQUFBRUFsQYlBQUFBQUFBQWxBQHhBgEVBQUFBQU="};
const guideData=chapters.map(c=>guidesByKey[c.key]);
function unpack(raw){
 const table=new Map();
 let n=0,scale=1,last=-1;
 for(const byte of atob(raw)){
  const code=byte.charCodeAt(0);n+=(code&127)*scale;
  if(code&128)scale*=128;
  else {last+=1+Math.floor(n/16);table.set(last,alphabet[n%16]);scale=1;n=0}
 }
 return table
}
const code=([x,y,t,b])=>(((x+128)*1024+y+512)*36+t)*3+b+1;

let level=0,world,state,vis,sight=false,gesture=null,animation=0,reminder=0,wonGame=false,preview=null;
let pending=null,guide='',table;
const descent=rooms.map(r=>({path:[r.start],best:Infinity}));
let ferry=false,book=descent;
const log=()=>book[level].path;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const capitals=s=>s.toUpperCase().replace(/U/g,'V').replace(/\./g,'').replace(/ /g,' · ');
let visibleLatin='',endTitle=false,filmFrame=0,afterFilm;
function fitLetters(){
 const el=$('carved');
 el.style.fontSize='';
 const w=el.getBoundingClientRect().width,space=$('inscription').clientWidth*.883;
 if(w>space&&space>0)el.style.fontSize=parseFloat(getComputedStyle(el).fontSize)*space/w+'px';
 const offset=ferry?0:(chapters[level].offset||0);
 const room=max(0,(space-el.getBoundingClientRect().width)/2-1);
 el.style.left=bound(offset*mural.getBoundingClientRect().width/900,-room,room)+'px'
}
function engrave(done=false,reveal=false){
 const block=$('inscription'),el=$('carved');
 if(ferry){
   endTitle=false;block.className='';
   visibleLatin=notices[+book[level].back];
   el.textContent=capitals(visibleLatin);fitLetters();return
 }
 const lines=carvings[level].split('\n');
 const incomplete=chapters[level].reveal;
 const part=incomplete?lines.pop():'';
 const base=lines.join('\n');
 visibleLatin=done?carvings[level]:base;
 endTitle=false;
 block.className=done?(reveal&&incomplete?'done reveal':'done'):'';
 el.textContent=capitals(base);
 if(world.params.r){
   const second=document.createElement('span');second.className='last';
   second.textContent=capitals(lines.slice(2).join('\n'));
   el.textContent=capitals(lines.slice(0,2).join('\n'));el.append(second)
 }
 if(incomplete){
   const row=document.createElement('span');
   row.className=done?'extra':'extra gap';
   if(done)row.textContent=capitals(part);
   else row.setAttribute('aria-hidden','true');
   el.append(row)
 }
 fitLetters()
}
function stopCoda(){
 cancelAnimationFrame(filmFrame);filmFrame=0;clearTimeout(afterFilm);
 $('frieze').disabled=false;$('endTools').hidden=true;
}
function stillEnd(pause=false){
 stopCoda();scenePaint(false,true);endTitle=true;
 $('victory').hidden=true;
 $('inscription').className='finale';
 $('carved').textContent=capitals(finalCarving);
 $('stage').setAttribute('aria-label','Echidna spans the opening. Both gaps are closed.');
 fitLetters();
 if(pause)afterFilm=setTimeout(()=>{$('endTools').hidden=false},700);
 else $('endTools').hidden=false
}
function runCoda(){
 stopCoda();
 $('carved').textContent='';$('inscription').className='silent';
 $('frieze').disabled=true;endTitle=false;
 $('stage').setAttribute('aria-label','Echidna spans the opening. Both gaps are closed.');
 muralLabel('The three-headed hound leaves the gate.');
 const start=performance.now(),quiet=reduced.matches;
 let last=-100,onBank=false,resting=false;
 function draw(now){
   const time=now-start;
   if(time>=(quiet?2700:6430)){stillEnd(true);return}
   filmFrame=requestAnimationFrame(draw);
   if(time-last<32)return;
   last=time;
   const bank=time>=(quiet?460:2480);
   if(quiet&&resting&&bank===onBank)return;
   if(!quiet&&time>5320&&time<6150&&resting)return;
   resting=quiet||time>5220;
   if(bank&&!onBank){
     onBank=true;
     muralLabel('On the far bank the three-headed hound meets the two-headed hound beside the broken post.')
   }
   inMural(()=>{
     if(!bank)gateView(quiet?0:bound((time-420)/1840,0,1));
     else paintLanding(2,quiet?1:bound((time-2490)/2720,0,1));
     if(!quiet){
       const dim=max(0,1-abs(time-2480)/230,(time-6160)/270);
       if(dim>0){ctx.globalAlpha=dim;rect(0,0,900,210,'#091417')}
     }
   })
 }
 draw(start)
}
function showDetail(){
 abandon();
 const dialog=$('detail'),c=$('enlarged');
 $('stoneName').textContent=ferry?storyName(book[level]):roman[level]+' · '+names[level];
 c.getContext('2d').drawImage(mural,0,0);c.setAttribute('aria-label',mural.getAttribute('aria-label'));
 $('stoneWords').textContent=capitals(endTitle?finalCarving:visibleLatin);
 $('copyWords').textContent='Copy Latin';
 dialog.classList.add('fitted');$('zoom').setAttribute('aria-pressed','false');$('zoom').textContent='Enlarge';
 dialog.showModal();dialog.scrollTop=0
}
$('zoom').onclick=()=>{
 const fitted=$('detail').classList.toggle('fitted'),pan=$('enlarged').parentElement;
 $('zoom').setAttribute('aria-pressed',!fitted);$('zoom').textContent=fitted?'Enlarge':'Fit';
 pan.scrollLeft=(pan.scrollWidth-pan.clientWidth)/2
};
$('copyWords').onclick=async()=>{
 const text=endTitle?finalCarving:visibleLatin;
 let ok=false;
 try{await navigator.clipboard.writeText(text);ok=true}catch{
   const t=document.createElement('textarea');t.value=text;t.style.cssText='position:absolute;left:0;top:0;width:1px;opacity:0';
   $('detail').append(t);t.select();
   try{ok=document.execCommand('copy')}catch{}
   t.remove();$('copyWords').focus()
 }
 $('copyWords').textContent=ok?'Copied':'Select text to copy'
};
$('frieze').onclick=showDetail;
$('repeat').onclick=runCoda;$('endingCompare').onclick=startReview;
$('playWatch').onclick=()=>enter(level,true);$('endMenu').onclick=menu;
new ResizeObserver(fitLetters).observe($('inscription'));

function message(txt,style='',timeout=0){
 clearTimeout(reminder);const m=$('msg');m.dataset.s=style;m.textContent=txt;
 if(timeout)reminder=setTimeout(context,timeout)
}
function context(){
 if(wonGame)return;
 if(pending!==null){
   if(!pending)return message('Choose one turn and one step. Tap Pair again to cancel.','hint');
   return message(describe(pending)+' selected. Choose '+(twists.includes(pending)?'a straight arrow.':'a turn.'),'hint')
 }
 if(!log().length||log().length===1)return message(ferry?promptText():prompts[level]);
 if(!table.has(ferry?id(state):code(state)))return message('No solution from here. Try Undo.','warn');

 message(progress(state),world.params.plate&&world.pressure(state).open?'good':'')
}
function controls(){
 $('counter').textContent=(log().length-1)+(log().length===2?' move':' moves');
 $('undo').disabled=log().length===1&&pending===null;
 $('restart').disabled=log().length===1;
 $('pair').setAttribute('aria-pressed',pending!==null);
 for(const c of plain)$(c).classList.toggle('selected',pending===c);
 for(let btn of document.querySelectorAll('[data-guide]'))btn.removeAttribute('data-guide');
 if(guide){
   if(!parts[guide])$(guide).setAttribute('data-guide','');
   else if(pending===null)$('pair').setAttribute('data-guide','');
   else for(const c of parts[guide])if(c!==pending)$(c).setAttribute('data-guide','')
 }
}
function stop(){cancelAnimationFrame(animation);animation=0;vis=state}
function paint(){if(review)return compareFrame();if(state)redraw(vis||state,preview?.end||null,preview?.hit||null,wonGame?1:0)}
function transition(from,to,duration,render=null){
 cancelAnimationFrame(animation);const t0=performance.now();
 function draw(now){
  const z=bound((now-t0)/duration,0,1),g=z*z*(3-2*z);
  vis=from.map((v,i)=>{
    let d=to[i]-v;
    if(i===2&&abs(d)>18)d-=Math.sign(d)*36;
    return v+d*g
  });
  if(render)render(z);else paint();
  if(z<1)animation=requestAnimationFrame(draw);
  else {animation=0;vis=state}
 }
 if(reduced.matches)draw(t0+duration+1);else draw(t0)
}
let finishGuard,review=null;
function paintProgress(){
 const el=$('trail');el.replaceChildren();
 if(ferry){
   el.removeAttribute('role');el.removeAttribute('aria-label');
   el.textContent=book[level].back?'←  Return':'Outward  →';return
 }
 el.setAttribute('role','img');
 el.setAttribute('aria-label',book.filter(b=>isFinite(b.best)).length+' of '+rooms.length+' chambers solved');
 for(const [i,b] of book.entries()){
   const diamond=document.createElement('i');
   if(isFinite(b.best))diamond.className='done';
   if(i===level)diamond.classList.add('here');
   if(i&&scenes[i]!==scenes[i-1])diamond.classList.add('break');
   el.append(diamond)
 }
}
function finish(protect=true){
 const record=book[level],n=log().length-1;
 if(ferry&&!Number.isFinite(record.best))completed++;
 record.best=min(record.best,n);
 wonGame=true;clearTimeout(reminder);
 $('manual').hidden=true;$('victory').hidden=false;
 $('victory').inert=protect;
 clearTimeout(finishGuard);
 if(protect)finishGuard=setTimeout(()=>{$('victory').inert=false},440);
 $('score').textContent=n+' moves'+(record.best<n?'  ·  Best '+record.best:'');
 if(ferry){
   $('reflection').textContent='Minimum without Pair · '+record.d+' moves\nMinimum with Pair · '+record.e+' moves';
   unlockNext();scenePaint(world.params.plate&&world.pressure(state).open);return
 }
 $('next').disabled=false;
 $('reflection').textContent=figures[level].note||'';
 const next=rooms[level+1];
 $('next').textContent=next?roman[level+1]+'  ·  '+names[level+1]+'  →':'View all chambers';
 if(world.params.r){
   $('victory').hidden=true;
   if(protect)runCoda();else stillEnd()
 }else engrave(true,protect);
 paintProgress()
}
function enter(i,reset=false){
 stopCoda();abandon();stop();clearTimeout(reminder);clearTimeout(finishGuard);
 review=null;level=i;wonGame=false;pending=null;guide='';
 const rec=book[i],p=ferry?rec.p:rooms[i];
 board.dataset.room=ferry?'ferry':chapters[i].key;
 board.dataset.scene=ferry?'water':scenes[i];
 board.style.setProperty('--rows',ferry?1:carvings[i].split('\n').length);
 world=room(p);table=ferry?new Map(rec.hints):unpack(guideData[i]);
 if(reset)rec.path=[p.start];
 state=vis=log().at(-1);
 const name=ferry?boatTypes[rec.k]:names[i];
 $('name').textContent=name;$('number').textContent=ferry?rec.serial:roman[i];
 $('victory').inert=false;$('next').disabled=false;
 $('victory').hidden=true;$('review').hidden=true;$('manual').hidden=false;
 $('reflection').textContent='';
 $('insight').textContent='';$('insight').hidden=true;
 $('stage').setAttribute('aria-label',(ferry?'Charon’s ferry in ':'Echidna in ')+name+'. '+(ferry?promptText():prompts[i]));
 $('objective').innerHTML=objective(p);
 $('clue').textContent=ferry?tips[rec.k]:figures[i].clue;$('advice').open=false;
 engrave();paintProgress();scenePaint(p.plate&&world.pressure(state).open);bake(world);controls();
 if(world.won(state))finish(false);else context();
 paint()
}

// Each side retains its own book and cursor. Rebuild the active scene from
// its route, never from the other mode's transient canvas or hint table.
const cursors=[{level:0,sight:false},{level:0,sight:false}];
function switchMode(){
 abandon();
 cursors[+ferry]={level,sight,pending,guide,replay:review&&[review.pos,review.freeze]};
 ferry=!ferry;book=ferry?crossings:descent;
 const saved=cursors[+ferry];
 sight=saved.sight;$('sight').setAttribute('aria-pressed',sight);
 document.body.classList.toggle('ferry',ferry);
 document.title='Nil Obstat · '+(ferry?'The Ferry':'The Descent');
 $('brandName').textContent=ferry?'The Ferry':'Nil Obstat';
 $('modeName').textContent=ferry?'The Descent':'The Ferry';
 $('switchMode').title=ferry?'Return to Echidna’s chambers':'Endless crossings with Charon';
 $('levelsName').textContent=ferry?'Crossings':'Chambers';
 $('advice').querySelector('summary').textContent=ferry?'Clue for this crossing':'Clue for this chamber';
 $('instructions').querySelector('.close-ok').textContent=ferry?'Back to the ferry':'Back to the chamber';
 if(ferry&&!book.length){startWorker();addTrip(OPENING);return}
 enter(saved.level);
 if(ferry&&typeof pendingDraw==='function'){
   const tick=pendingDraw;pendingDraw=true;setTimeout(tick,24)
 }
 if(saved.replay){startReview();seek(...saved.replay)}
 else if(!wonGame){
   pending=saved.pending??null;guide=saved.guide||'';controls();
   if(guide&&pending===null)hint();else context()
 }
}
$('switchMode').onclick=switchMode;

// Compare the exact accepted commands. Holding the tilt preserves the
// path of the clasp. A fixed replay ends at the first point of contact.
// A collision-free replay still has to meet the objective.
function startReview(){
 stop();
 const fixed=room(world.params,1),path=log(),commands=[''];
 let hit=null,last=path.length-1;
 for(let i=1;i<path.length;i++){
   const z=path[i-1],target=path[i];
   const c=[...alphabet].find(x=>id(act(z,x))===id(target));
   commands.push(c);
   if(!hit&&!fixed.allow(z,c)){
     hit=collision(c,z,fixed);hit.pose=act(z,c,hit.t);hit.cmd=c;last=i
   }
 }
 review={fixed,hit,last,pos:last,freeze:true,commands,closed:fixed.won(path.at(-1))};
 // Keep observations about the chamber separate from the move-by-move comparison.
 const observation=ferry?'':figures[level].comparison||'';
 $('insight').textContent=observation;$('insight').hidden=!observation;
 $('victory').hidden=true;$('review').hidden=false;
 if(world.params.r){
   stopCoda();scenePaint();engrave();
   $('stage').setAttribute('aria-label',prompts[level])
 }else if(ferry)scenePaint(world.params.plate&&world.pressure(state).open);
 else engrave(true);
 seek(last,true)
}
function seek(j,freeze=review.freeze){
 const r=review,last=freeze?r.last:log().length-1;
 r.pos=bound(j,0,last);r.freeze=freeze;
 $('real').setAttribute('aria-pressed',!freeze);$('fixed').setAttribute('aria-pressed',freeze);
 $('moveRange').max=last;$('moveRange').value=r.pos;$('stepReadout').textContent=r.pos+' / '+last;
 $('prevMove').disabled=!r.pos;$('nextMove').disabled=last===r.pos;
 const atHit=r.pos===r.last&&r.hit;
 const title=r.pos?'Move '+r.pos+' · '+describe(r.commands[r.pos])+'. ':'';
 let note='';
 if(atHit){
   const subject=ferry?'The ferry':'Echidna';
   if(r.hit.wall?.kind==='gate'){
     const before=world.pressure(log()[r.pos-1]).open,after=world.pressure(log()[r.pos]).open;
     note=title+(freeze?'Nothing holds the stone down. The bars catch '+(ferry?'the ferry.':'Echidna.'):
       after?(before?'The stone stays down and the bars stay up.':'The stone goes down and the bars rise.'):
       subject+(before?' clears the bars as they fall.':' clears the bars.'))
   }else note=title+(freeze?r.hit.text:ferry?'The channel tilts and the ferry clears the stone.':'The room tilts and Echidna clears the stone.')
 }else if(!r.hit&&!r.closed){
   const [lower,upper]=r.fixed.goalInfo(log().at(-1)).lit;
   const left=lower?'the upper gap stays open':upper?'the lower gap stays open':'both gaps stay open';
   note=freeze?'Every move is legal, but '+left+'.':'With the floor tilting, both gaps are closed at the end.'
 }else if(!r.hit)note='This route works in both views.';
 else if(!r.pos)note='Both views start here. With the tilt fixed, the first collision is on move '+r.last+'.';
 else if(r.pos>r.last)note=title+'The fixed replay stops at move '+r.last+'.';
 else note=title+'With the tilt fixed, the first collision is on move '+r.last+'.';
 $('difference').textContent=note;paint()
}
function compareFrame(){
 const r=review,live=world;
 const hit=r.freeze&&r.pos===r.last?r.hit:null;
 if(r.freeze)world=r.fixed;
 try{redraw(hit?hit.pose:log()[r.pos],null,r.freeze?hit:null)}
 finally{world=live}
}
function endReview(){
 review=null;$('review').hidden=true;$('insight').hidden=true;$('victory').hidden=false;
 if(ferry)scenePaint(world.params.plate&&world.pressure(state).open);
 else if(world.params.r)stillEnd();else engrave(true);
 paint()
}
$('moveRange').oninput=e=>seek(+e.target.value);
$('fixed').onclick=()=>seek(review.pos,true);$('real').onclick=()=>seek(review.pos,false);
$('prevMove').onclick=()=>seek(review.pos-1);$('nextMove').onclick=()=>seek(review.pos+1);
$('closeReview').onclick=endReview;
function collision(c,state,world){
 let best=Infinity,t=1;
 for(let j=1;j<=160;j++){
   let g=world.gap(act(state,c,j/160));
   if(g<best){best=g;t=j/160}
   if(g<=0)break
 }
 const mid=act(state,c,t),hit={t};world.gap(mid,hit);
 const [x,y,f]=world.pose(mid);
 hit.wx=x+hit.x;hit.wy=y+hit.y+hit.x*f;
 const part=ferry?(hit.part>4.52?'The pole':hit.part>2.35?'The stern':hit.part<.55?'The bow':hit.part<1.6?'The hull':'The ring'):
   (hit.part>2.2?'Her tail':hit.part<.55?'Her head':hit.part<1.6?'Her shoulder':'The clasp');
 hit.text=part+' would hit stone.';
 if(hit.wall?.kind==='arch')hit.text=ferry?'Only the pole and stern fit under the green arch.':'Only the tail fits under the green arch.';
 if(hit.wall?.kind==='gate'){
  hit.text=world.pressure(state).open?'The bars would fall. Keep the stone pressed.':'The bars are down. Press the blue stone first.'
 }
 return hit
}
function shift(c){
 if(wonGame||!moves[c])return;
 const from=state;stop();guide='';controls();
 if(!world.allow(state,c)){
   const hit=collision(c,state,world);
   message(hit.text,'warn',2600);
   transition(state,state,830,z=>{
     const amount=reduced.matches?0:min(.92,hit.t*.94)*Math.sin(Math.PI*min(1,z*2.35));
     vis=act(from,c,amount);redraw(vis,null,z<.97?hit:null)
   });
   return
 }
 pending=null;state=act(state,c);log().push(state);controls();
 if(world.won(state))finish();else context();
 transition(from,state,parts[c]?300:moves[c][2]?220:195)
}
function back(){
 if(wonGame)return;abandon();
 if(pending!==null){togglePair();return}
 if(log().length===1)return;
 const from=state;stop();log().pop();state=log().at(-1);guide='';
 controls();context();transition(from,state,165)
}
function hint(){
 if(wonGame)return;
 abandon();pending=null;stop();paint();
 guide=table.get(ferry?id(state):code(state));
 controls();
 if(!guide)return message('Use Undo until a solution is possible again.','warn');
 if(parts[guide])message('Tap Pair, then '+describe(guide).toLowerCase()+'.','hint');
 else message((twists.includes(guide)?'Turn ':'Slide ')+describe(guide).toLowerCase()+'.','hint')
}
function togglePair(){
 if(wonGame)return;
 abandon();pending=pending===null?'':null;
 if(pending===null||!parts[guide])guide='';
 controls();context()
}
function joint(a,b){
 if(!a||!b||twists.includes(a)===twists.includes(b))return '';
 return twists.includes(a)?pair(b,a):pair(a,b)
}
function command(c){
 if(pending===null)return shift(c);
 let both=joint(pending,c);
 if(both)return shift(both);
 pending=pending===c?'':c;
 if(guide&&!parts[guide]?.includes(c))guide='';
 controls();context()
}
function abandon(){
 if(gesture){
  clearTimeout(gesture.timer);
  for(let b of document.querySelectorAll('.held'))b.classList.remove('held');
  gesture=null;
  if(preview){preview=null;context();paint()}
 }
}
function showPreview(){
 if(!gesture||gesture.away)return;
 const c=gesture.link||joint(pending,gesture.c)||(pending===null?gesture.c:'');
 if(!c)return;
 stop();const hit=world.allow(state,c)?null:collision(c,state,world);
 preview={end:act(state,c),hit};
 if(hit)message(hit.text,'warn');
 else if(world.won(preview.end))message(progress(preview.end),'good');
 else if(world.params.plate){
   const future=world.pressure(preview.end).open;
   const now=world.pressure(state).open;
   message(describe(c)+' · '+(future===now?(now?'Bars stay up.':'Bars stay down.'):(future?'Bars rise.':'Bars fall.')),'hint')
 }
 else message(describe(c)+' · Release to move.','hint');
 paint()
}
$('pair').onclick=togglePair;
// Suppress the compatibility click when a touch opens the victory panel.
for(const c of plain){
 const b=$(c);
 b.oncontextmenu=e=>e.preventDefault();
 b.addEventListener('touchstart',e=>{if(e.cancelable)e.preventDefault()},{passive:false});
 b.addEventListener('pointerdown',e=>{
   if(e.button!==0||gesture||wonGame)return;
   e.preventDefault();b.setPointerCapture(e.pointerId);b.classList.add('held');
   gesture={pid:e.pointerId,c,away:false,link:'',timer:setTimeout(showPreview,230)}
 });
 function over(e){
   let r=b.getBoundingClientRect();
   if(e.clientX>=r.left-3&&e.clientX<=r.right+3&&e.clientY>=r.top-4&&e.clientY<=r.bottom+4)return c;
   let id=document.elementFromPoint(e.clientX,e.clientY)?.closest('button')?.id;
   return pending===null&&twists.includes(c)&&id&&id.length===1&&cardinal.includes(id)?id:''
 }
 b.addEventListener('pointermove',e=>{
   if(gesture?.pid!==e.pointerId)return;
   const pressed=over(e),off=!pressed,link=joint(c,pressed);
   if(gesture.away===off&&gesture.link===link)return;
   clearTimeout(gesture.timer);gesture.away=off;gesture.link=link;
   for(const i of plain)$(i).classList.toggle('held',!off&&(i===c||i===pressed));
   if(off){preview=null;context();paint()}else showPreview()
 });
 b.addEventListener('pointerup',e=>{
   if(gesture?.pid!==e.pointerId)return;
   const pressed=over(e);
   abandon();if(pressed===c)command(c);else if(pressed)shift(joint(c,pressed))
 });
 for(const e of ['pointercancel','lostpointercapture'])b.addEventListener(e,a=>{if(gesture?.pid===a.pointerId)abandon()});
 b.addEventListener('click',e=>{if(e.detail===0&&!gesture)command(c)})
}
function menu(){
 if(filmFrame)stillEnd();
 abandon();const holder=$('list');holder.replaceChildren();
 const dialog=$('chooser');
 $('chooserName').textContent=ferry?'Crossings':'Chambers';
 $('totals').textContent=ferry?completed+' of '+serial+' crossings complete':
   book.filter(b=>isFinite(b.best)).length+' of '+rooms.length+' solved';
 $('more').hidden=!ferry;
 if(ferry)unlockNext();
 const entries=Array.from(book.keys());
 if(ferry)entries.reverse();
 for(const i of entries){
   const rec=book[i],b=document.createElement('button'),solved=isFinite(rec.best);
   const resume=rec.path.length>1&&!room(ferry?rec.p:rooms[i]).won(rec.path.at(-1));
   b.dataset.i=i;
   if(i===level)b.setAttribute('aria-current','true');
   const number=document.createElement('span');number.className='roman';number.textContent=ferry?rec.serial:roman[i];
   const title=document.createElement('span');title.className='title';title.textContent=ferry?boatTypes[rec.k]:names[i];
   if(ferry){
     const direction=document.createElement('small');
     direction.textContent=rec.back?'Return':'Outward';title.append(direction)
   }
   const tag=document.createElement('span');tag.className=solved?'check':'choice';
   tag.textContent=resume?'Resume':solved?'✓ '+rec.best+' moves':i===level?'Here':'Play';
   b.append(number,title,tag);holder.append(b);
   b.onclick=()=>{dialog.close();if(i!==level||review)enter(i)}
 }
 dialog.showModal();dialog.scrollTop=0;
 if(!ferry)holder.querySelector('[aria-current]').scrollIntoView({block:'nearest'})
}
$('more').onclick=takeNext;
$('sight').onclick=()=>{
 sight=!sight;$('sight').setAttribute('aria-pressed',sight);
 if(!wonGame){
  if(sight)message(ferry?'The outline shows how much room the boat and pole need.':world.params.r?'Bring the bands together at both gaps.':'Gold dots mark sideways steps. Arcs trace three turns each way.','hint',4500);
  else context()
 }
 paint()
};
function portrait(){
 ctx=$('portrait').getContext('2d');ctx.setTransform(1,0,0,1,0,0);
 rect(0,0,840,310,'#0c2023');
 ctx.translate(498,150);ctx.scale(92,-92);ctx.lineCap="round";ctx.lineJoin="round";
 surround(0,0,4,['#2b5245','#0c2023']);
 for(let r of [1.65,1.72,1.84])circle(0,0,r,null,'#ab945e66',.022);
 for(let j=0;j<36;j++){let a=j*tau/36;line(cos(a)*1.72,sin(a)*1.72,cos(a)*1.8,sin(a)*1.8,'#d2ac645c',.025)}
 if(ferry)skiff(.46,1);else echidna(.46,1);
 ctx=screen
}
$('help').onclick=()=>{if(filmFrame)stillEnd();abandon();portrait();$('instructions').showModal();$('instructions').scrollTop=0};
$('levels').onclick=menu;
$('replay').onclick=startReview;
$('restart').onclick=$('again').onclick=()=>enter(level,true);
$('undo').onclick=back;$('hint').onclick=hint;
$('next').onclick=()=>{
 if(level+1<book.length)enter(level+1);
 else if(ferry)takeNext();else menu()
};
for(const d of document.querySelectorAll('dialog')){
 for(const c of d.querySelectorAll('.close,.close-ok'))c.onclick=()=>d.close();
 d.addEventListener('click',e=>{
   if(e.target===d){const b=d.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)d.close()}
 })
}
window.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]')||e.altKey||e.ctrlKey||e.metaKey||gesture)return;
 const key=e.key.toLowerCase();
 if(review){
   if(key==='escape')endReview();
   else if(document.activeElement!==$('moveRange')&&['arrowleft','arrowright'].includes(key)){e.preventDefault();seek(review.pos+(key==='arrowright'?1:-1))}
   return
 }
 if(wonGame){if(key==='escape'&&filmFrame)stillEnd();return}
 if(key===' '&&document.activeElement.tagName==='BUTTON'&&document.activeElement.matches(':focus-visible'))return;
 const c={arrowleft:'W',arrowright:'E',arrowup:'N',arrowdown:'S',w:'N',s:'S',a:'W',d:'E',q:'P',e:'M'}[key];
 if(c){e.preventDefault();if(!e.repeat||!animation&&pending===null)command(c)}
 else if(key==='z')back();
 else if(key==='h')hint();
 else if((key==='f'||key==='escape'&&pending!==null)&&!e.repeat)togglePair();
 else if(key===' '){e.preventDefault();$('sight').click()}
});
window.addEventListener('blur',abandon);
new ResizeObserver(paint).observe(canvas);
enter(0);
