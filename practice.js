'use strict';

const SHOT_MS=800;
const RELEASE_SECONDS=.155, RECOVERY_SECONDS=.76;
const PRACTICE_RIM=[-3.07,3.05,8.65];
const shotTiming=value=>value<70?'early':value>80?'late':'good';
const smooth=t=>{ t=clamp(t,0,1); return t*t*(3-2*t); };
const BALL_RADIUS=.121, STRIDE_SECONDS=.40;
// Curry-style one-motion jumper: compact dip, centerline lift to forehead set
// point, synchronized jump-and-push release, high guide hand & crisp gooseneck.
const SET_POSE=[.108,.125,-.108,1.63,.312,0,0];
const RELEASE_POSE=[.008,.014,-.098,2.07,.332,.82,.25];
const chargePoses=[[0,[.042,.085,-.165,1.03,.385,0,0]],
  [.16,[.132,.155,-.150,1.12,.365,0,0]],
  [.34,[.158,.165,-.128,1.34,.345,0,0]],
  [.56,SET_POSE],[.80,[.082,.095,-.102,1.72,.305,0,0]]];
const finishPoses=[[0,SET_POSE],[RELEASE_SECONDS,RELEASE_POSE],
  [.22,[.010,.018,-.096,2.065,.342,1,1]],
  [.40,[.032,.052,-.106,1.98,.372,1,.98]],
  [.50,[.135,.145,-.135,1.82,.415,.95,.82]],
  [.63,[.065,.085,-.190,1.38,.410,.85,.42]],
  [RECOVERY_SECONDS,[.038,.075,-.235,1.12,.405,.80,.20]]];
function shotPose(keys,time) {
  const i=keys.findIndex(([at])=>at>time);
  const a=keys[Math.max(0,(i<0?keys.length:i)-1)], b=keys[i]||a;
  const t=a===b?0:smooth((time-a[0])/(b[0]-a[0]));
  const [dip,lean,x,y,z,guide,fold]=a[1].map((v,k)=>v+(b[1][k]-v)*t);
  return {dip,lean,jump:0,ball:[x,y,z],guide,fold};
}

function dribbleFrame(phase,side,nextSide,height) {
  const floor=BALL_RADIUS+.005, down=.47, free=clamp((phase-.055)/.89,0,1);
  const travel=free<down ? 1-(free/down)**2 : 1-((1-free)/(1-down))**2;
  const x=(side===0?1:-1)*.355, nextX=(nextSide===0?1:-1)*.355;
  const cross=side!==nextSide;
  return {ball:[x+(nextX-x)*smooth(free),floor+(height-floor)*travel,.285+(cross?.23:.10)*(1-travel)],
    side:free<down?side:nextSide,contact:1-smooth(Math.min(phase,1-phase)/.135)};
}

function createPractice() {
  const position=[-9.65,0,8.65];
  const athlete=createSkinnedPlayer();
  let phase=0, chargeStart=null, pending=null, flight=null, pose=null, side=1, nextSide=1;
  let bounce=dribbleFrame(0,1,1,.92), bounceHeight=.92, strideTime=0, strideBlend=0, strideSpeed=0, strideDir=1;
  let vx=0, vz=0;
  let made=0, attempts=0;
  const facing=()=>unit([PRACTICE_RIM[0]-position[0],0,PRACTICE_RIM[2]-position[2]]);
  const toWorld=p=>{
    const [x,,z]=facing();
    return [position[0]+p[0]*z+p[2]*x,p[1],position[2]-p[0]*x+p[2]*z];
  };
  function meter(value,message,result=shotTiming(value)) {
    $('charge').value=value;
    $('charge-fill').style.strokeDashoffset=`${100-value}`;
    $('charge-value').textContent=`${Math.round(value)}%`;
    $('shot-ui').dataset.result=result;
    if(message && $('shot-result').textContent!==message) $('shot-result').textContent=message;
  }
  const percentage=time=>clamp((time-chargeStart)*100/SHOT_MS,0,100);
  function begin(time) {
    if(pending || flight || chargeStart!==null) return false;
    chargeStart=time;
    meter(0,'蓄力中','idle');
    return true;
  }
  function cancel() {
    if(chargeStart===null) return;
    chargeStart=null;
    meter(0,'按住右鍵','idle');
  }
  function release(time) {
    if(chargeStart===null) return;
    const value=percentage(time), result=shotTiming(value), good=result==='good';
    const elapsed=(time-chargeStart)/1000;
    chargeStart=null;
    // Give a quick tap time to pick up the dribble before the upward motion.
    const lead=Math.max(0,.29-elapsed);
    pending={time,good,value,result,lead,elapsed,first:shotPose(chargePoses,elapsed+lead)};
    attempts++;
    score();
    meter(value,good?'完美出手！':result==='early'?'太早放手':'太晚放手',result);
  }
  function releasePose(shot,t) {
    const frame=shotPose(finishPoses,t);
    const initial=1-smooth(t/RELEASE_SECONDS), set=shotPose(finishPoses,0);
    for(const key of ['dip','lean']) frame[key]+=(shot.first[key]-set[key])*initial;
    frame.ball=add(frame.ball,scale(sub(shot.first.ball,set.ball),initial));
    // One-motion power transfer: rise into the jump as the ball pushes up from the forehead.
    const air=clamp((t-.014)/.405,0,1);
    frame.jump=.24*4*air*(1-air);
    frame.ball[1]+=frame.jump;
    frame.toe=.30*(smooth(t/.028)-smooth((t-.038)/.13))+.18*(smooth((t-.325)/.085)-smooth((t-.419)/.048));
    return frame;
  }
  function launch(time,shot) {
    const {good,value,result}=shot;
    const from=toWorld(athlete.shooter(releasePose(shot,RELEASE_SECONDS)).ball);
    const to=[...PRACTICE_RIM];
    if(!good) {
      to[0]+=result==='early'?-.75:.33;
      to[2]+=(result==='early'?-1:1)*(.53+Math.abs(value-75)*.013);
    }
    const duration=.78+Math.hypot(to[0]-from[0],to[2]-from[2])*.043;
    flight={from,to,good,time,duration,scored:false};
  }
  function score() { $('score').textContent=`命中 ${made} / 出手 ${attempts}`; }
  function update(time,dt,forward,right) {
    const moving=Math.max(1,Math.hypot(forward,right));
    const shooting=chargeStart!==null||pending!==null;
    const sideways=Math.abs(right)>Math.abs(forward)*.85;
    const speed=shooting?0:sideways?2.85:3.75;
    const response=1-Math.exp(-dt*(shooting?24:13));
    vx+=(forward*speed/moving-vx)*response;
    vz+=(right*speed/moving-vz)*response;
    if(Math.abs(vx)<.025) vx=0;
    if(Math.abs(vz)<.025) vz=0;
    const x=clamp(position[0]+vx*dt,-26,-5.05);
    const z=clamp(position[2]+vz*dt,2.0,15.3);
    const dx=x-position[0], dz=z-position[2], distance=Math.hypot(dx,dz);
    position[0]=x; position[2]=z;
    const striding=Math.abs(dz)>Math.abs(dx)*.85 && dt>0 && Math.abs(dz)/dt>.15;
    const settle=1-Math.exp(-dt*15);
    strideBlend+=(Number(striding)-strideBlend)*settle;
    if(striding) {
      const direction=Math.sign(dz);
      // Reverse the same step instead of reflecting both feet across the hips.
      if(direction!==strideDir) strideTime=(STRIDE_SECONDS*1.5-strideTime)%STRIDE_SECONDS;
      strideDir=direction;
      strideSpeed=Math.abs(dz)/dt;
      strideTime=(strideTime+dt)%STRIDE_SECONDS;
    }
    const [fx,,fz]=facing();
    const feet=strideBlend>.002?{blend:strideBlend,targets:[0,1].map(i=>{
      // During stance, cancel the root's lateral velocity in world space.
      // On the other half-cycle, swing the foot ahead along a low arc.
      const half=STRIDE_SECONDS/2;
      const t=(strideTime+i*half)%STRIDE_SECONDS, swing=t>=half, u=t/half-Number(swing);
      const travel=strideDir*strideSpeed*half*(swing?smooth(u)-.5:.5-u);
      return [(i===0?.218:-.218)-fx*travel,.074+(swing?.085*Math.sin(Math.PI*u)**2:0),.04+fz*travel];
    })}:null;
    if(chargeStart===null && !pending && !flight) {
      phase+=dt*(distance>0?2.48:2.18);
      if(phase>=1) { phase%=1; side=nextSide; nextSide=striding&&right<0?0:1; }
    }
    bounceHeight+=((striding?(side!==nextSide?.73:.79):distance>0?.85:.92)-bounceHeight)*settle;
    // Keep the last bounce point during the pickup, rather than cycling a
    // second ball underneath the held one.
    if(!shooting&&!flight) bounce=dribbleFrame(phase,side,nextSide,bounceHeight);
    const base=athlete.update(dt,dt?dx/dt:0,dt?dz/dt:0,feet,bounce);
    pose=base;
    if(chargeStart!==null) {
      const held=Math.max(0,(time-chargeStart)/1000);
      pose=athlete.shooter(shotPose(chargePoses,held),base,smooth(held/.20));
    } else if(pending) {
      const age=Math.max(0,(time-pending.time)/1000), t=age-pending.lead;
      if(t<0) {
        const gather=pending.elapsed+Math.min(age,pending.lead);
        pose=athlete.shooter(shotPose(chargePoses,gather),base,smooth(gather/.20));
      } else {
        pose=athlete.shooter(releasePose(pending,t),base,1-smooth((t-.53)/.23));
        if(!flight&&t>=RELEASE_SECONDS) launch(pending.time+(pending.lead+RELEASE_SECONDS)*1000,pending);
        if(t>=RECOVERY_SECONDS) pending=null;
      }
    }
    if(chargeStart!==null) meter(percentage(time),'蓄力中');
    if(flight) {
      const elapsed=(time-flight.time)/1000;
      if(!flight.scored && elapsed>=flight.duration) {
        flight.scored=true;
        if(flight.good) { made++; score(); $('shot-result').textContent='命中！'; }
      }
      if(elapsed>flight.duration+.82) flight=null;
    }
  }
  function camera() {
    const [x,,z]=facing();
    const eye=add(position,[-x*3.35-z*1.38,2.28,-z*3.35+x*1.38]);
    // Look past the shoulder so both the player and the basket are visible.
    const target=add(position,[x*2.65-z*.33,1.72,z*2.65+x*.33]);
    return {eye,target};
  }
  function drawPlayer(time) {
    shadow(position[0],position[2],.37,.29,0x4d5855,.018);
    let ball;
    if(flight) {
      const t=Math.max(0,(time-flight.time)/1000)/flight.duration;
      if(t<=1) {
        ball=add(flight.from,scale(sub(flight.to,flight.from),t));
        ball[1]+= (1.48+flight.duration*.4)*4*t*(1-t);
      } else {
        const tail=(t-1)*flight.duration;
        ball=add(flight.to,[flight.good?-.23*tail:.9*tail,-2.8*tail-1.6*tail*tail,0]);
        if(ball[1]<.126) ball[1]=.126+Math.min(.3,(.126-ball[1])*.24);
      }
    } else {
      const grip=pose.grip||0;
      ball=toWorld(grip?add(scale(bounce.ball,1-grip),scale(pose.ball,grip)):bounce.ball);
    }
    const spin=flight?{axis:unit(cross(sub(flight.to,flight.from),[0,1,0])),angle:Math.max(0,time-flight.time)*.016}:null;
    drawBasketball(ball,time,spin);
    return athlete.draw(pose,position,facing());
  }
  return {begin,release,cancel,update,camera,drawPlayer,setOutfit:athlete.setOutfit,
    indices:athlete.indices,parts:athlete.parts};
}

function drawBasketball(center,time,spin) {
  const [x,y,z]=center, radius=BALL_RADIUS;
  shadow(x,z,.135,.108,0x535854,.019);
  ellipsoid(x,y,z,radius,radius,radius,0xd37c3e,14,9);
  const angle=spin?.angle??time/440, axis=spin?.axis??[0,0,1], c=Math.cos(angle), s=Math.sin(angle);
  for(let ring=0;ring<3;ring++) {
    const point=i=>{
      const t=i*TAU/20, a=.122*Math.cos(t), b=.122*Math.sin(t);
      const p=ring===2?[0,a,b]:ring===1?[a,0,b]:[a,b,0];
      const rotated=add(add(scale(p,c),scale(cross(axis,p),s)),scale(axis,dot(axis,p)*(1-c)));
      return add(center,rotated);
    };
    for(let i=0;i<20;i++) beam(point(i),point(i+1),.0034,0x502b23,3);
  }
}