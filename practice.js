'use strict';

const SHOT_MS=1000;
const RELEASE_SECONDS=.14, RECOVERY_SECONDS=.78;
const PRACTICE_RIM=[-3.07,3.05,8.65];
const shotTiming=value=>value<70?'early':value>80?'late':'good';
const smooth=t=>{ t=clamp(t,0,1); return t*t*(3-2*t); };
const SET_POSE=[.105,.105,0,-.155,1.73,.36,0,0];
const RELEASE_POSE=[.014,.015,.16,-.17,2.19,.37,.44,0];
const chargePoses=[[0,[.04,.075,0,-.115,1.19,.39,0,0]],[.19,[.11,.13,0,-.13,1.30,.39,0,0]],[.46,SET_POSE]];
const finishPoses=[[0,SET_POSE],[RELEASE_SECONDS,RELEASE_POSE],
  [.23,[.014,.02,.19,-.17,2.20,.39,.95,1]],
  [.37,[.041,.045,.09,-.17,2.08,.40,1,1]],
  [.48,[.105,.11,0,-.17,1.96,.44,1,.82]],
  [.59,[.063,.10,0,-.17,1.78,.49,1,.58]],
  [RECOVERY_SECONDS,[.08,.16,0,-.24,1.10,.42,1,.35]]];
function shotPose(keys,time) {
  const i=keys.findIndex(([at])=>at>time);
  const a=keys[Math.max(0,(i<0?keys.length:i)-1)], b=keys[i]||a;
  const t=a===b?0:smooth((time-a[0])/(b[0]-a[0]));
  const [dip,lean,jump,x,y,z,guide,fold]=a[1].map((v,k)=>v+(b[1][k]-v)*t);
  return {dip,lean,jump,ball:[x,y,z],guide,fold};
}

function createPractice() {
  const position=[-9.65,0,8.65];
  const athlete=createSkinnedPlayer();
  let phase=0, chargeStart=null, pending=null, flight=null, pose=null, side=1;
  let made=0, attempts=0;
  const facing=()=>unit([PRACTICE_RIM[0]-position[0],0,PRACTICE_RIM[2]-position[2]]);
  const toWorld=p=>{
    const [x,,z]=facing();
    return [position[0]+p[0]*z+p[2]*x,p[1],position[2]-p[0]*x+p[2]*z];
  };
  function meter(value,message,result=shotTiming(value)) {
    $('charge').value=value;
    $('charge-fill').style.height=`${value}%`;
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
    // A very early tap still gathers the ball before extending the shooting arm.
    pending={time,good,value,result,lead:Math.max(0,.31-elapsed),elapsed};
    attempts++;
    score();
    meter(value,good?'完美出手！':result==='early'?'太早放手':'太晚放手',result);
  }
  function launch(time,{good,value,result}) {
    const from=toWorld(athlete.shooter(shotPose(finishPoses,RELEASE_SECONDS)).ball);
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
    const moving=Math.hypot(forward,right);
    const shooting=chargeStart!==null||pending!==null;
    const speed=shooting?0:3.6;
    const step=dt*speed/Math.max(1,moving);
    const x=clamp(position[0]+forward*step,-26,-5.05);
    const z=clamp(position[2]+right*step,2.0,15.3);
    const distance=Math.hypot(x-position[0],z-position[2]);
    position[0]=x; position[2]=z;
    const nextPhase=(phase+dt*(distance>0?2.48:2.18))%1;
    if(nextPhase<phase) side=right<-.05?0:1;
    phase=nextPhase;
    const base=athlete.update(dt,distance?forward:0,distance?right:0);
    pose=base;
    if(chargeStart!==null) {
      const held=Math.max(0,(time-chargeStart)/1000);
      pose=athlete.shooter(shotPose(chargePoses,held),base,smooth(held/.22));
    } else if(pending) {
      const age=Math.max(0,(time-pending.time)/1000), t=age-pending.lead;
      if(t<0) {
        const gather=pending.elapsed+(.46-pending.elapsed)*smooth(age/pending.lead);
        pose=athlete.shooter(shotPose(chargePoses,gather),base,smooth(gather/.22));
      } else {
        const progress=smooth(t/RELEASE_SECONDS);
        const first=shotPose(chargePoses,pending.lead>0?.46:pending.elapsed);
        const frame=shotPose(finishPoses,t);
        if(t<RELEASE_SECONDS) for(const key of ['dip','lean']) frame[key]+= (first[key]-shotPose(finishPoses,0)[key])*(1-progress);
        if(t<RELEASE_SECONDS) frame.ball=add(frame.ball,scale(sub(first.ball,SET_POSE.slice(3,6)),1-progress));
        pose=athlete.shooter(frame,base,1-smooth((t-.56)/.22));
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
      const hand=pose.hands[side], p=phase<.46?1-phase/.46:(phase-.46)/.54;
      const bounce=.126+(Math.max(.3,hand[1]-.12)-.126)*p*p;
      const dribble=[hand[0],bounce,hand[2]+.13*(1-p)];
      const grip=pose.grip||0;
      ball=toWorld(grip?add(scale(dribble,1-grip),scale(pose.ball,grip)):dribble);
    }
    drawBasketball(ball,time);
    return athlete.draw(pose,position,facing());
  }
  return {begin,release,cancel,update,camera,drawPlayer,setOutfit:athlete.setOutfit,indices:athlete.indices};
}

function drawBasketball(center,time) {
  const [x,y,z]=center, radius=.121;
  shadow(x,z,.135,.108,0x535854,.019);
  ellipsoid(x,y,z,radius,radius,radius,0xd37c3e,14,9);
  const angle=time/440, c=Math.cos(angle), s=Math.sin(angle);
  for(let ring=0;ring<3;ring++) {
    const point=i=>{
      const t=i*TAU/20, a=.122*Math.cos(t), b=.122*Math.sin(t);
      const p=ring===2?[0,a,b]:ring===1?[a,0,b]:[a,b,0];
      return [x+p[0]*c-p[1]*s,y+p[0]*s+p[1]*c,z+p[2]];
    };
    for(let i=0;i<20;i++) beam(point(i),point(i+1),.0034,0x502b23,3);
  }
}