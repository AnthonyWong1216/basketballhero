'use strict';

function createSkinnedPlayer() {
  const {mesh,triangles,rest,clips}=PLAYER_DATA;
  const count=mesh.length/11, normals=new Float32Array(count*3), points=new Float32Array(count*6);
  const xyz=i=>mesh.slice(i*11,i*11+3);
  for(let j=0;j<triangles.length;j+=3) {
    const a=triangles[j], b=triangles[j+1], c=triangles[j+2];
    const n=cross(sub(xyz(b),xyz(a)),sub(xyz(c),xyz(a)));
    for(const i of [a,b,c]) for(let k=0;k<3;k++) normals[3*i+k]+=n[k];
  }
  const original=[], topMask=[], shortsMask=[], colors=new Float32Array(count*3);
  const lengths=rest.map(([p,parent])=>parent<0?0:Math.hypot(...sub(p,rest[parent][0])));
  for(let i=0;i<count;i++) {
    const [x,y,z]=xyz(i), a=Math.abs(x), grain=.985+.015*Math.cos(i*7.63);
    let color=0xbc886a;
    if(y>.74 && y<1.022 && a<.24 && z<.18) color=y>1.009?0x536987:0x242932;
    if(y>.44 && y<.603 && a<.24) color=y>.569||y<.464?0x383f4c:0x777a81;
    if(y<.173) color=y<.084?(y<.026?0xadafa7:0xecebe0):0xdbd9d5;
    if(y>1.745 || (y>1.695 && z<.043 && a<.10) || (y>1.713 && z<.092 && a>.068)) color=0x212326;
    original.push(color);
    const neckline=1.53-.095*(1-clamp(a/.095,0,1));
    topMask.push(y>1.022 && y<neckline && a<(.187-.04*clamp((y-1.28)/.23,0,1)) ? (a>.135||y>neckline-.013 ? 2 : 1) : 0);
    shortsMask.push(y>.696 && y<=1.022 && a<.252 && z<.22 ? (a>.18||y>.997||y<.717 ? 2 : 1) : 0);
    colors.set(scale(rgb(color),grain),i*3);
    const n=unit(Array.from(normals.subarray(i*3,i*3+3)));
    normals.set(n,i*3);
  }
  function setOutfit({top,shorts,topColor,shortsColor}) {
    const paint=(color,fallback)=>rgb(/^#[0-9a-f]{6}$/i.test(color)?parseInt(color.slice(1),16):fallback);
    const shirt=paint(topColor,0x29496a), pants=paint(shortsColor,0xa8aeb5), accent=rgb(0xe5e8df);
    for(let i=0;i<count;i++) {
      const col=top==='yip2'&&topMask[i] ? (topMask[i]===2?accent:shirt)
        : shorts==='yip2'&&shortsMask[i] ? (shortsMask[i]===2?scale(pants,.54):pants) : rgb(original[i]);
      colors.set(scale(col,.985+.015*Math.cos(i*7.63)),i*3);
    }
  }
  const child=[1,2,3,4,-1,6,7,8,-1,10,11,-1,13,14,15,-1,17,18,-1];
  const identity=[[1,0,0],[0,1,0],[0,0,1]];
  const apply=(axis,v)=>[0,1,2].map(k=>axis[0][k]*v[0]+axis[1][k]*v[1]+axis[2][k]*v[2]);
  function rotation(u,v) {
    u=unit(u); v=unit(v);
    let k=cross(u,v), c=dot(u,v);
    if(c<-.999) { k=unit(cross(u,Math.abs(u[0])>.8?[0,1,0]:[1,0,0])); return identity.map(e=>sub(scale(k,2*dot(k,e)),e)); }
    return identity.map(e=>add(add(e,cross(k,e)),scale(cross(k,cross(k,e)),1/(1+c))));
  }
  const ranges={idle:[64,100],forward:[45,112],backward:[9,75],side:[6,75]};
  let clock=0, pose=null;
  function take(key,frame,mirror=false) {
    const data=clips[key], n=Math.floor(frame), f=frame-n, a=data[n], b=data[Math.min(n+1,data.length-1)];
    const swap=[0,1,2,3,4,12,13,14,15,16,17,18,5,6,7,8,9,10,11];
    return rest.map((_,i)=>{
      const j=(mirror?swap[i]:i)*3;
      return [0,1,2].map(k=>(a[j+k]+(b[j+k]-a[j+k])*f)*(mirror&&k===0?-1:1));
    });
  }
  function update(dt,forward,right) {
    const kind=Math.abs(right)>Math.abs(forward)*.85?'side':forward>.05?'forward':forward<-.05?'backward':'idle';
    const [start,end]=ranges[kind], step=dt*(kind==='idle'?25:30), period=end-start-6;
    clock+=step;
    const t=clock%period;
    let target=take(kind,start+6+t,kind==='side'&&right<0);
    if(t>period-6) {
      const first=take(kind,start+t-period+6,kind==='side'&&right<0), f=(t-period+6)/6;
      target=target.map((p,i)=>add(scale(p,1-f),scale(first[i],f)));
    }
    const mix=pose?1-Math.exp(-dt*24):1;
    pose=target.map((p,i)=>mix===1?p:add(scale(pose[i],1-mix),scale(p,mix)));
    return solve(pose);
  }
  function solve(target) {
    const pivots=[];
    for(let i=0;i<rest.length;i++) {
      const [,parent]=rest[i];
      const dir=parent<0?[0,0,0]:unit(sub(target[i],target[parent]));
      pivots.push(parent<0?[0,0,0]:add(pivots[parent],scale(dir,lengths[i])));
    }
    const ground=.074-Math.min(pivots[11][1],pivots[18][1]);
    for(const p of pivots) p[1]+=ground;
    // Preserve the captured wrists, but don't inherit the actor's low crouch
    // and clavicle positions directly on the differently proportioned mesh.
    const source=pivots.map(p=>p.slice());
    const lift=clamp(.90-pivots[0][1],0,.10);
    const blend=(a,b,t)=>add(scale(a,1-t),scale(b,t));
    pivots[0][1]+=lift;
    for(const i of [1,2,3,4]) {
      const [p,parent]=rest[i], neutral=sub(p,rest[parent][0]);
      const captured=sub(source[i],source[parent]);
      const v=blend(captured,neutral,i<3?.62:.77);
      pivots[i]=add(pivots[parent],scale(unit(v),lengths[i]));
    }
    for(const [clavicle,shoulder,elbow,wrist,sign] of [[5,6,7,8,1],[12,13,14,15,-1]]) {
      pivots[clavicle]=add(pivots[2],[sign*.025,.124,.049]);
      const delta=[sign*.995,-.057,.08];
      pivots[shoulder]=add(pivots[clavicle],scale(unit(delta),lengths[shoulder]));
      const target=add(source[wrist],[sign*.026,lift*.65,.035]);
      if(sign*target[0]<.17) target[0]=sign*.17;
      limb(pivots,shoulder,elbow,wrist,target,[sign*.47,-1,-.23]);
    }
    for(const [hip,knee,foot,sign] of [[9,10,11,1],[16,17,18,-1]]) {
      pivots[hip]=add(source[hip],[0,lift,0]);
      limb(pivots,hip,knee,foot,source[foot],[sign*.12,0,1]);
    }
    return orient(pivots);
  }
  function orient(pivots, fingers=null, planted=false) {
    const axes=[];
    for(let i=0;i<rest.length;i++) {
      const [p,parent]=rest[i], next=child[i];
      if(next!==-1) axes.push(rotation(sub(rest[next][0],p),sub(pivots[next],pivots[i])));
      else if(i===11||i===18||(planted&&i===4)) axes.push(identity);
      else if(i===8||i===15) {
        const side=i===8?1:-1, v=sub(pivots[i],pivots[parent]);
        axes.push(rotation([side*.04,-.015,.075],fingers?fingers[side>0?0:1]:add(v,[side*.035,-.105,.02])));
      } else axes.push(axes[parent]);
    }
    const hands=[8,15].map(j=>add(pivots[j],apply(axes[j],[j===8?.028:-.028,-.024,.076])));
    return {pivots,axes,hands};
  }
  function limb(pivots,root,joint,end,target,pole) {
    const start=pivots[root], offset=sub(target,start), d=unit(offset), a=lengths[joint], b=lengths[end];
    const reach=clamp(Math.hypot(...offset),Math.abs(a-b)+.001,a+b-.002);
    const along=(a*a+reach*reach-b*b)/(2*reach);
    const bend=unit(sub(pole,scale(d,dot(pole,d))));
    pivots[joint]=add(add(start,scale(d,along)),scale(bend,Math.sqrt(Math.max(0,a*a-along*along))));
    pivots[end]=add(start,scale(d,reach));
  }
  function shooter({dip,lean,jump,ball,guide,fold},base=null,mix=1) {
    const hips=[0,.947-dip+jump,-.052-dip*.27], pivots=[hips];
    const turn=.13-.07*guide, twist=v=>[v[0]*Math.cos(turn)+v[2]*Math.sin(turn),v[1],v[2]*Math.cos(turn)-v[0]*Math.sin(turn)];
    for(const i of [1,2,3,4,5,6,9,12,13,16]) {
      const [p,parent]=rest[i], v=sub(p,rest[parent][0]);
      if(i<4) v[2]+=lean*lengths[i];
      if(i===4) v[2]*=.60;
      if(i===5||i===12) { v[1]*=.88; v[2]*=.67; }
      if(i===6||i===13) { v[1]*=.34; v[2]+=.024; }
      pivots[i]=add(pivots[parent],scale(unit(i===4?v:twist(v)),lengths[i]));
    }
    limb(pivots,9,10,11,[.174,.075+jump,-.048],[.11,0,1]);
    limb(pivots,16,17,18,[-.163,.075+jump,.065],[-.08,0,1]);
    const support=add(ball,[.18+.12*guide,-.083-.30*guide,-.045+.17*guide]);
    const shooting=add(ball,[-.025,-.112,-.095]);
    limb(pivots,6,7,8,support,[.5,-1,.5]);
    limb(pivots,13,14,15,shooting,[-.04,-1,.96]);
    const shootingFingers=unit([.12,.82-1.62*fold,.33+.59*fold]);
    const fingers=[[-.48,.68-.72*guide,.37],shootingFingers];
    const heldBall=add(ball,sub(pivots[15],shooting));
    if(base&&mix<1) {
      const p=pivots.map((point,i)=>add(scale(base.pivots[i],1-mix),scale(point,mix)));
      const solved=orient(p,fingers,true);
      solved.ball=heldBall;
      solved.grip=mix;
      return solved;
    }
    const solved=orient(pivots,fingers,true);
    // If a pose is near full extension, move the ball with the solved wrist.
    solved.ball=heldBall;
    solved.grip=1;
    return solved;
  }
  function draw(solved,position,facing) {
    const {pivots,axes}=solved, [fx,,fz]=facing;
    const ax=new Float32Array(rest.length*12);
    for(let j=0;j<rest.length;j++) {
      const m=axes[j], p=rest[j][0], t=pivots[j];
      for(let k=0;k<3;k++) {
        const at=j*12+k*4;
        for(let l=0;l<3;l++) ax[at+l]=m[l][k];
        ax[at+3]=t[k]-m[0][k]*p[0]-m[1][k]*p[1]-m[2][k]*p[2];
      }
    }
    for(let i=0;i<count;i++) {
      const j=i*11, n=i*3, o=i*6, x=mesh[j], y=mesh[j+1], z=mesh[j+2], nx=normals[n], ny=normals[n+1], nz=normals[n+2];
      let X=0,Y=0,Z=0,NX=0,NY=0,NZ=0;
      for(let k=0;k<4;k++) {
        const w=mesh[j+7+k]; if(!w) continue;
        const a=mesh[j+3+k]*12;
        X+=w*(ax[a]*x+ax[a+1]*y+ax[a+2]*z+ax[a+3]); NX+=w*(ax[a]*nx+ax[a+1]*ny+ax[a+2]*nz);
        Y+=w*(ax[a+4]*x+ax[a+5]*y+ax[a+6]*z+ax[a+7]); NY+=w*(ax[a+4]*nx+ax[a+5]*ny+ax[a+6]*nz);
        Z+=w*(ax[a+8]*x+ax[a+9]*y+ax[a+10]*z+ax[a+11]); NZ+=w*(ax[a+8]*nx+ax[a+9]*ny+ax[a+10]*nz);
      }
      points[o]=position[0]+X*fz+Z*fx; points[o+1]=Y; points[o+2]=position[2]-X*fx+Z*fz;
      const light=(NX*fz+NZ*fx)*sun[0]+NY*sun[1]+(-NX*fx+NZ*fz)*sun[2];
      const shade=.64+.35*Math.max(0,light)+.046*Math.max(0,-light);
      for(let k=0;k<3;k++) points[o+3+k]=colors[i*3+k]*shade;
    }
    return points;
  }
  return {update,shooter,draw,setOutfit,indices:new Uint16Array(triangles)};
}