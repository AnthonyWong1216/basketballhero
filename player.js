'use strict';

function createSkinnedPlayer() {
  const {rest,clips}=PLAYER_DATA;
  const mesh=PLAYER_DATA.mesh.slice(), triangles=PLAYER_DATA.triangles.slice();
  const bodyCount=mesh.length/11, bodyIndices=triangles.length;
  const jersey=buildYipJersey(mesh,triangles);
  const shortsStart=mesh.length/11, shortsIndexStart=triangles.length;
  const shortsCloth=buildYipShorts(mesh,triangles);
  const count=mesh.length/11, normals=new Float32Array(count*3), worldNormals=new Float32Array(count*3), points=new Float32Array(count*6);
  const xyz=i=>mesh.slice(i*11,i*11+3);
  for(let j=0;j<triangles.length;j+=3) {
    const a=triangles[j], b=triangles[j+1], c=triangles[j+2];
    const n=cross(sub(xyz(b),xyz(a)),sub(xyz(c),xyz(a)));
    for(const i of [a,b,c]) for(let k=0;k<3;k++) normals[3*i+k]+=n[k];
  }
  const colors=new Float32Array(count*3);
  let showTop=false, showShorts=false;
  const parts=[[0,bodyIndices]];
  const lengths=rest.map(([p,parent])=>parent<0?0:Math.hypot(...sub(p,rest[parent][0])));
  for(let i=0;i<count;i++) {
    const [x,y,z]=xyz(i), a=Math.abs(x), grain=.985+.015*Math.cos(i*7.63);
    let color=0xbc886a;
    if(y>.74 && y<1.022 && a<.24 && z<.18) color=y>1.009?0x536987:0x242932;
    if(y>.44 && y<.603 && a<.24) color=y>.569||y<.464?0x383f4c:0x777a81;
    if(y<.173) color=y<.084?(y<.026?0xadafa7:0xecebe0):0xdbd9d5;
    if(y>1.745 || (y>1.695 && z<.043 && a<.10) || (y>1.713 && z<.092 && a>.068)) color=0x212326;
    colors.set(scale(rgb(color),grain),i*3);
    const n=unit(Array.from(normals.subarray(i*3,i*3+3)));
    normals.set(n,i*3);
  }
  function setOutfit({top,shorts,topColor,shortsColor}) {
    const paint=(color,fallback)=>rgb(/^#[0-9a-f]{6}$/i.test(color)?parseInt(color.slice(1),16):fallback);
    const pants=paint(shortsColor,0x393448);
    const cloth=[paint(topColor,0x171922),rgb(0xc4a476),rgb(0xfff1d9)];
    showTop=top==='yip2'; showShorts=shorts==='yip2';
    parts.length=1;
    if(showTop) parts.push([bodyIndices,shortsIndexStart-bodyIndices]);
    if(showShorts) parts.push([shortsIndexStart,triangles.length-shortsIndexStart]);
    if(showTop) jersey.forEach((kind,i)=>colors.set(cloth[kind],(bodyCount+i)*3));
    if(showShorts) shortsCloth.forEach((shade,i)=>colors.set(scale(pants,shade),(shortsStart+i)*3));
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
  function update(dt,forward,right,feet,dribble,dash=0) {
    const kind=Math.abs(right)>Math.abs(forward)*.85?'side':forward>.05?'forward':forward<-.05?'backward':'idle';
    const [start,end]=ranges[kind], step=dt*(kind==='idle'?25:30+dash*13), period=end-start-6;
    clock+=step;
    const t=clock%period;
    let target=take(kind,start+6+t,kind==='side'&&right<0);
    if(t>period-6) {
      const first=take(kind,start+t-period+6,kind==='side'&&right<0), f=(t-period+6)/6;
      target=target.map((p,i)=>add(scale(p,1-f),scale(first[i],f)));
    }
    const mix=pose?1-Math.exp(-dt*24):1;
    pose=target.map((p,i)=>mix===1?p:add(scale(pose[i],1-mix),scale(p,mix)));
    return solve(pose,feet,dribble,dash*Math.sign(forward));
  }
  function solve(target,feet,dribble,drive) {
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
    const load=feet?.blend||0;
    const lift=clamp(.90-pivots[0][1],0,.10)-load*.067;
    const blend=(a,b,t)=>add(scale(a,1-t),scale(b,t));
    pivots[0][1]+=lift;
    for(const i of [1,2,3,4]) {
      const [p,parent]=rest[i], neutral=sub(p,rest[parent][0]);
      const captured=sub(source[i],source[parent]);
      const v=blend(captured,neutral,i<3?.62:.77);
      if(i<3) v[2]+=(.12*load+.24*drive)*lengths[i];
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
    for(const [index,[hip,knee,foot,sign]] of [[9,10,11,1],[16,17,18,-1]].entries()) {
      pivots[hip]=add(source[hip],[0,lift,0]);
      const target=feet?blend(source[foot],feet.targets[index],feet.blend):source[foot];
      limb(pivots,hip,knee,foot,target,[sign*.12,0,1]);
    }
    const solved=orient(pivots);
    if(!dribble || dribble.contact===0) return solved;
    const {side,ball,contact}=dribble, sign=side===0?1:-1;
    const [root,elbow,wrist]=side===0?[6,7,8]:[13,14,15];
    // Rotate the palm over the ball, then solve for the wrist that puts the
    // palm at the top of the ball. Fade back to the capture during free flight.
    const handAxis=rotation([sign*.04,-.015,.075],[sign*.11,-.64,.78]);
    const palm=add(ball,[0,.121,0]);
    const targetWrist=sub(palm,apply(handAxis,[sign*.028,-.024,.076]));
    limb(pivots,root,elbow,wrist,blend(pivots[wrist],targetWrist,contact),[sign*.45,-1,-.32]);
    const result=orient(pivots);
    result.axes[wrist]=rotation([sign*.04,-.015,.075],blend(apply(solved.axes[wrist],[sign*.04,-.015,.075]),apply(handAxis,[sign*.04,-.015,.075]),contact));
    result.hands[side]=add(pivots[wrist],apply(result.axes[wrist],[sign*.028,-.024,.076]));
    return result;
  }
  function orient(pivots, fingers=null, planted=false, toe=0) {
    const axes=[];
    for(let i=0;i<rest.length;i++) {
      const [p,parent]=rest[i], next=child[i];
      if(next!==-1) axes.push(rotation(sub(rest[next][0],p),sub(pivots[next],pivots[i])));
      else if(i===11||i===18) axes.push(toe?[[1,0,0],[0,Math.cos(toe),Math.sin(toe)],[0,-Math.sin(toe),Math.cos(toe)]]:identity);
      else if(planted&&i===4) axes.push(identity);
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
  function shooter({dip,lean,jump,ball,guide,fold,toe=0,steps=null},base=null,mix=1) {
    const hips=[0,.947-dip+jump,-.052-dip*.25], pivots=[hips];
    // Slight counter-clockwise alignment so the right shoulder and elbow track the rim.
    const turn=.17-.065*guide, twist=v=>[v[0]*Math.cos(turn)+v[2]*Math.sin(turn),v[1],v[2]*Math.cos(turn)-v[0]*Math.sin(turn)];
    for(const i of [1,2,3,4,5,6,9,12,13,16]) {
      const [p,parent]=rest[i], v=sub(p,rest[parent][0]);
      if(i<4) v[2]+=lean*lengths[i];
      if(i===4) v[2]*=.60;
      if(i===5||i===12) { v[1]*=.88; v[2]*=.67; }
      if(i===6||i===13) { v[1]*=.34; v[2]+=.024; }
      pivots[i]=add(pivots[parent],scale(unit(i===4?v:twist(v)),lengths[i]));
    }
    const ankle=.075+jump+.16*Math.sin(toe);
    limb(pivots,9,10,11,steps?.[0] || [.170,ankle,-.048],[.14,0,1]);
    limb(pivots,16,17,18,steps?.[1] || [-.164,ankle,.054],[-.13,0,1]);
    // Curry one-motion release: right elbow tucked tightly under the ball and
    // left guide hand staying high beside the head through the follow-through.
    const support=add(ball,[.142+.155*guide,-.034-(steps ? .57 : .14)*guide,-.032+.058*guide]);
    const shooting=add(ball,[-.012,-.116,-.082]);
    limb(pivots,6,7,8,support,[.62,-1,.46]);
    limb(pivots,13,14,15,shooting,[.06,-1,.95]);
    const shootingFingers=unit([.04,.92-1.92*fold,.28+.58*fold]);
    const fingers=[[-.42,.78-.22*guide,.36],shootingFingers];
    const heldBall=add(ball,sub(pivots[15],shooting));
    if(base&&mix<1) {
      const p=pivots.map((point,i)=>add(scale(base.pivots[i],1-mix),scale(point,mix)));
      const solved=orient(p,fingers,true,toe*mix);
      solved.ball=add(heldBall,sub(p[15],pivots[15]));
      solved.grip=mix;
      return solved;
    }
    const solved=orient(pivots,fingers,true,toe);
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
    for(let i=0;i<(showShorts?count:showTop?shortsStart:bodyCount);i++) {
      if(!showTop && i===bodyCount) i=shortsStart;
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
      const wnx=NX*fz+NZ*fx, wny=NY, wnz=-NX*fx+NZ*fz, nl=Math.hypot(wnx,wny,wnz)||1;
      worldNormals[n]=wnx/nl; worldNormals[n+1]=wny/nl; worldNormals[n+2]=wnz/nl;
      for(let k=0;k<3;k++) points[o+3+k]=colors[i*3+k];
    }
    return points;
  }
  return {update,shooter,draw,setOutfit,indices:new Uint16Array(triangles),parts,worldNormals};
}

// A separate skinned cloth surface, fitted to the base mesh in its rest pose.
// Its own edges and lettering don't depend on the body triangle boundaries.
function buildYipJersey(mesh,triangles) {
  const material=[], faces=[], center=.025, hem=.970, columns=72;
  const vertex=i=>mesh.slice(11*i,11*i+3);
  for(let i=0;i<triangles.length;i+=3) {
    const ids=triangles.slice(i,i+3), p=ids.map(vertex);
    const lo=Math.min(...p.map(v=>v[1])), hi=Math.max(...p.map(v=>v[1]));
    if(hi>=hem && lo<=1.54 && p.every(v=>Math.abs(v[0])<.246)) faces.push({ids,p,lo,hi});
  }
  function surface(angle,y) {
    const x=Math.sin(angle), z=Math.cos(angle);
    let best=null;
    for(const {ids,p,lo,hi} of faces) {
      if(y<lo||y>hi) continue;
      const [a,b,c]=p, ab=sub(b,a), ac=sub(c,a);
      const plane=v=>v[0]*z-v[2]*x;
      const e=plane(ab), f=plane(ac), det=ab[1]*f-ac[1]*e;
      if(Math.abs(det)<1e-9) continue;
      const py=y-a[1], px=plane([-a[0],0,center-a[2]]);
      const u=(py*f-ac[1]*px)/det, v=(ab[1]*px-py*e)/det;
      if(u<-.00001||v<-.00001||u+v>1.00001) continue;
      const point=add(a,add(scale(ab,u),scale(ac,v)));
      const radius=point[0]*x+(point[2]-center)*z;
      // Reject the nearby arm surface, particularly beside the armhole.
      if(radius>0 && Math.abs(point[0])<.207 && (!best||radius>best.radius)) best={ids,w:[1-u-v,u,v],radius};
    }
    return best;
  }
  function upper(angle) {
    const side=Math.abs(Math.sin(angle));
    const rise=clamp(side/.65,0,1), hole=clamp((side-.65)/.35,0,1);
    return (Math.cos(angle)>0?1.426:1.479)+(.11-(Math.cos(angle)>0?0:.053))*rise-.204*hole*hole;
  }
  function addCloth(angle,y,kind,extra=0) {
    const x=Math.sin(angle), z=Math.cos(angle);
    const hit=surface(angle,y)||surface(angle,y-.035)||surface(angle,y-.085);
    const weights=new Map();
    if(hit) for(let n=0;n<3;n++) for(let k=0;k<4;k++) {
      const j=hit.ids[n]*11, bone=mesh[j+3+k];
      weights.set(bone,(weights.get(bone)||0)+mesh[j+7+k]*Math.max(0,hit.w[n]));
    }
    const skin=[...weights].sort((a,b)=>b[1]-a[1]).slice(0,4);
    if(!skin.length) skin.push([2,1]);
    const total=skin.reduce((sum,[,w])=>sum+w,0);
    while(skin.length<4) skin.push([0,0]);
    const index=mesh.length/11;
    // Start fitted at the straps, then hang off the ribs rather than tracing
    // the waist. Roll back inward at the tucked hem and bunch above the band.
    const u=clamp((y-hem)/(upper(angle)-hem),0,1), belly=Math.sin(Math.PI*u)**.8;
    const fold=(.007*Math.cos(angle*7+.55*u)+.004*Math.sin(angle*11-1.4*u))*belly;
    const blouse=.023*Math.exp(-((u-.18)**2)/.017);
    const profile=Math.hypot(Math.sin(angle),Math.cos(angle)*1.30);
    const loose=Math.max((hit?.radius??.092)+.012,.175/profile*belly+.071*(1-belly))+.018*belly+blouse+fold;
    const tucked=.177/profile, blend=clamp(u/.14,0,1);
    const radius=tucked+(loose-tucked)*blend+extra;
    mesh.push(x*radius,y,center+z*radius,...skin.map(([bone])=>bone),...skin.map(([,w])=>w/total));
    material.push(kind);
    return index;
  }
  function quad(a,b,c,d) { triangles.push(a,b,c,a,c,d); }
  const levels=22, rings=new Map();
  function ring(col,row,kind) {
    col%=columns;
    const key=(row*columns+col)*2+kind;
    if(rings.has(key)) return rings.get(key);
    const angle=col/columns*2*Math.PI, top=upper(angle);
    const index=addCloth(angle,row===levels?top:hem+(top-hem-.012)*row/(levels-1),kind);
    rings.set(key,index);
    return index;
  }
  for(let row=0;row<levels;row++) {
    for(let col=0;col<columns;col++) {
      const kind=row===levels-1?1:Math.abs(Math.cos((col+.5)/columns*2*Math.PI))<.21?1:0;
      quad(ring(col,row,kind),ring(col+1,row,kind),ring(col+1,row+1,kind),ring(col,row+1,kind));
    }
  }
  // Block numerals on the front and back. The back uses the same winding
  // around the torso, so both numbers read correctly from their viewing side.
  const digit=['111','001','111','100','111'];
  for(const face of [0,Math.PI]) for(const offset of [-.36,.075]) {
    for(let row=0;row<5;row++) for(let col=0;col<3;col++) {
      if(digit[row][col]==='0') continue;
      const a=face+offset+col*.095, y=1.385-row*.024;
      const p=addCloth(a,y-.024,2,.004), q=addCloth(a+.095,y-.024,2,.004);
      const r=addCloth(a+.095,y,2,.004), s=addCloth(a,y,2,.004);
      quad(p,q,r,s);
    }
  }
  return material;
}

// Two wide leg openings taper into a shared waist, with the inner edges
// meeting below the hips. The hems are actual folded geometry, not paint.
function buildYipShorts(mesh,triangles) {
  const colors=[], columns=48, rows=18;
  for(const sign of [1,-1]) {
    const start=mesh.length/11, thigh=sign>0?9:16, knee=thigh+1;
    for(let row=0;row<=rows+1;row++) for(let i=0;i<columns;i++) {
      const a=i/columns*Math.PI*2, s=Math.sin(a), c=Math.cos(a), u=Math.min(1,row/rows);
      const inward=Math.max(0,-s), outer=Math.max(0,s);
      const rootX=.192*outer, rootY=1.021-.172*inward**.70;
      const rootZ=.023+c*(c>0?.15:.137);
      const fold=(.010*Math.cos(a*5+u*1.5)+.006*Math.sin(a*9-u*2))*Math.sin(Math.PI*u*.91);
      const radius=.106+.011*Math.sin(Math.PI*u)+.008*u+fold;
      const legX=.162+radius*s, legZ=.023+c*(radius+.016);
      const spread=Math.sin(u*Math.PI/2)**.8;
      const x=sign*(rootX+(legX-rootX)*spread-(row>rows?s*.018:0));
      const y=rootY+(.513+.018*outer-.011*c-rootY)*u+(row>rows?.012:0);
      const z=rootZ+(legZ-rootZ)*spread-(row>rows?c*.018:0);
      // Use the same pelvis weight on both sides of the crotch seam.
      const legWeight=clamp(u*2.0+outer*.35,0,1), kneeWeight=.22*u**5;
      mesh.push(x,y,z,0,thigh,knee,0,1-legWeight,legWeight-kneeWeight,kneeWeight,0);
      const waistband=row<=1, hem=row>=rows-1, seam=outer>.984;
      colors.push(waistband?.67:hem||seam?.77:.96+.10*Math.cos(a*5+u*1.5)*Math.sin(Math.PI*u));
      if(row===0) continue;
      const p=start+(row-1)*columns+i, q=start+(row-1)*columns+(i+1)%columns;
      const r=q+columns, t=p+columns;
      if(sign>0) triangles.push(p,t,r,p,r,q);
      else triangles.push(p,r,t,p,q,r);
    }
  }
  return colors;
}