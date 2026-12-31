import * as THREE from 'three';
import { createMocapPlayer } from './mocap.js';

const $ = id => document.getElementById(id);
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const add = (a, b) => a.map((x, i) => x + b[i]);
const sub = (a, b) => a.map((x, i) => x - b[i]);
const scale = (a, n) => a.map(x => x * n);
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const unit = a => scale(a, 1 / (Math.hypot(...a) || 1));

export const PRACTICE_RIM = [-3.07, 3.05, 8.65];

const SHOT_MS = 800;
const RELEASE_SECONDS = .155, RECOVERY_SECONDS = .76;
const shotTiming = value => value < 70 ? 'early' : value > 80 ? 'late' : 'good';
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const BALL_RADIUS = .121, STRIDE_SECONDS = .40;
const LAYUP_RELEASE = .48, LAYUP_END = .87, LAYUP_RANGE = 4.6, LAYUP_RUN = .5;
const LAYUP_POSES = [
  [0, [.07,.19,-.22,1.02,.33,0,0]],
  [.15, [.11,.16,-.19,1.23,.36,0,0]],
  [.30, [.14,.10,-.17,1.52,.37,.25,0]],
  [LAYUP_RELEASE, [.015,.035,-.17,2.05,.43,1,.12]],
  [.60, [.04,.055,-.20,1.94,.42,1,.55]],
  [.75, [.15,.15,-.22,1.45,.38,1,.32]],
  [LAYUP_END, [.06,.10,-.25,1.04,.34,1,0]],
];

// Curry-style one-motion jumper fallback when no external GLB/BVH mocap is loaded.
const SET_POSE = [.108, .125, -.108, 1.63, .312, 0, 0];
const RELEASE_POSE = [.008, .014, -.098, 2.07, .332, .82, .25];
const chargePoses = [
  [0, [.042, .085, -.165, 1.03, .385, 0, 0]],
  [.16, [.132, .155, -.150, 1.12, .365, 0, 0]],
  [.34, [.158, .165, -.128, 1.34, .345, 0, 0]],
  [.56, SET_POSE],
  [.80, [.082, .095, -.102, 1.72, .305, 0, 0]],
];
const finishPoses = [
  [0, SET_POSE],
  [RELEASE_SECONDS, RELEASE_POSE],
  [.22, [.010, .018, -.096, 2.065, .342, 1, 1]],
  [.40, [.032, .052, -.106, 1.98, .372, 1, .98]],
  [.50, [.135, .145, -.135, 1.82, .415, .95, .82]],
  [.63, [.065, .085, -.190, 1.38, .410, .85, .42]],
  [RECOVERY_SECONDS, [.038, .075, -.235, 1.12, .405, .80, .20]],
];

function shotPose(keys, time) {
  const i = keys.findIndex(([at]) => at > time);
  const a = keys[Math.max(0, (i < 0 ? keys.length : i) - 1)], b = keys[i] || a;
  const t = a === b ? 0 : smooth((time - a[0]) / (b[0] - a[0]));
  const [dip, lean, x, y, z, guide, fold] = a[1].map((v, k) => v + (b[1][k] - v) * t);
  return { dip, lean, jump: 0, ball: [x, y, z], guide, fold };
}

function dribbleFrame(phase, side, nextSide, height) {
  const floor = BALL_RADIUS + .005, down = .47, free = clamp((phase - .055) / .89, 0, 1);
  const travel = free < down ? 1 - (free / down) ** 2 : 1 - ((1 - free) / (1 - down)) ** 2;
  const x = (side === 0 ? 1 : -1) * .355, nextX = (nextSide === 0 ? 1 : -1) * .355;
  const crossOver = side !== nextSide;
  return {
    ball: [x + (nextX - x) * smooth(free), floor + (height - floor) * travel, .285 + (crossOver ? .23 : .10) * (1 - travel)],
    side: free < down ? side : nextSide,
    contact: 1 - smooth(Math.min(phase, 1 - phase) / .135),
  };
}

function createBasketballMesh() {
  const texCanvas = document.createElement('canvas');
  texCanvas.width = 512; texCanvas.height = 256;
  const ctx = texCanvas.getContext('2d');
  ctx.fillStyle = '#d67432';
  ctx.fillRect(0, 0, 512, 256);
  // Subtle leather pebble grain
  ctx.fillStyle = 'rgba(70, 28, 10, 0.14)';
  for (let i = 0; i < 1800; i++) {
    ctx.fillRect((i * 73) % 512, (i * 131) % 256, 2, 2);
  }
  ctx.strokeStyle = '#251510';
  ctx.lineWidth = 7;
  // Equator seam
  ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(512, 128); ctx.stroke();
  // Vertical ribs
  for (const x of [128, 384]) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
  }
  // Curved side ribs
  ctx.beginPath();
  for (let x = 0; x <= 512; x += 8) {
    const y = 128 + Math.sin((x / 512) * Math.PI * 2) * 76;
    if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  const texture = new THREE.CanvasTexture(texCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_RADIUS, 24, 18),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.62, metalness: 0.04 })
  );
  mesh.castShadow = true;
  return mesh;
}

function createShadowDisc(rx, rz) {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(1, 24),
    new THREE.MeshBasicMaterial({ color: 0x26322f, transparent: true, opacity: 0.36, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(rx, rz, 1);
  mesh.position.y = 0.024;
  return mesh;
}

export function createPractice(threeScene) {
  const position = [-9.65, 0, 8.65];
  const athlete = window.createSkinnedPlayer();

  // Three.js container for practice actors (hidden outside practice mode)
  const group = new THREE.Group();
  group.visible = false;
  threeScene.add(group);
  const mocap = createMocapPlayer(group);

  // Built-in Yip dynamic Three.js PBR Skinned Mesh (hidden when GLB/BVH mocap is active)
  const yipGeo = new THREE.BufferGeometry();
  const initVerts = athlete.draw(athlete.update(0, 0, 0, null, null), position, [1, 0, 0]);
  const vCount = initVerts.length / 6;
  const yipPos = new Float32Array(vCount * 3);
  const yipNorm = new Float32Array(vCount * 3);
  const yipCol = new Float32Array(vCount * 3);
  yipGeo.setAttribute('position', new THREE.BufferAttribute(yipPos, 3));
  yipGeo.setAttribute('normal', new THREE.BufferAttribute(yipNorm, 3));
  yipGeo.setAttribute('color', new THREE.BufferAttribute(yipCol, 3));
  yipGeo.setIndex(new THREE.BufferAttribute(athlete.indices, 1));
  const yipMesh = new THREE.Mesh(
    yipGeo,
    [new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.66, metalness: 0.04, side: THREE.DoubleSide })]
  );
  yipMesh.castShadow = true;
  yipMesh.receiveShadow = true;
  yipMesh.frustumCulled = false;
  group.add(yipMesh);

  const ballMesh = createBasketballMesh();
  group.add(ballMesh);

  const ballShadow = createShadowDisc(.135, .11);
  group.add(ballShadow);

  // Subtle animated net swish ring on the practice rim
  const swishMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(.215, .145, .34, 14, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xf7f1e2, wireframe: true, transparent: true, opacity: 0.55 })
  );
  swishMesh.position.set(PRACTICE_RIM[0], PRACTICE_RIM[1] - .18, PRACTICE_RIM[2]);
  group.add(swishMesh);
  let swishEnergy = 0;

  let phase = 0, chargeStart = null, pending = null, flight = null, pose = null, side = 1, nextSide = 1;
  let bounce = dribbleFrame(0, 1, 1, .92), bounceHeight = .92, strideTime = 0, strideBlend = 0, strideSpeed = 0, strideDir = 1;
  let vx = 0, vz = 0, layup = null, dashBlend = 0;
  let made = 0, attempts = 0;
  let camEye = null, camTarget = null;

  const facing = () => layup?.direction || unit([PRACTICE_RIM[0] - position[0], 0, PRACTICE_RIM[2] - position[2]]);
  const toWorld = p => {
    const [x, , z] = facing();
    return [position[0] + p[0] * z + p[2] * x, p[1], position[2] - p[0] * x + p[2] * z];
  };

  function meter(value, message, result = shotTiming(value)) {
    $('charge').value = value;
    $('charge-fill').style.strokeDashoffset = `${100 - value}`;
    $('charge-value').textContent = `${Math.round(value)}%`;
    $('shot-ui').dataset.result = result;
    if (message && $('shot-result').textContent !== message) $('shot-result').textContent = message;
  }

  const percentage = time => clamp((time - chargeStart) * 100 / SHOT_MS, 0, 100);

  function begin(time) {
    if (layup || pending || flight || chargeStart !== null) return false;
    chargeStart = time;
    meter(0, '蓄力中', 'idle');
    if (mocap.hasShotClip) mocap.beginCharge();
    return true;
  }

  function cancel() {
    if (layup) {
      layup = null;
      meter(0, '按住蓄力', 'idle');
    }
    if (chargeStart === null) return;
    chargeStart = null;
    meter(0, '按住蓄力', 'idle');
    if (mocap.active) mocap.cancelCharge();
  }

  function tryLayup(time, quiet = false) {
    if (layup || pending || flight || chargeStart !== null) return false;
    const distance = Math.hypot(PRACTICE_RIM[0] - position[0], PRACTICE_RIM[2] - position[2]);
    if (mocap.active || distance > LAYUP_RANGE) {
      if (!quiet) meter(0, mocap.active ? '上籃請先切回內建 Yip' : '靠近籃框再上籃', 'idle');
      return false;
    }
    const direction = facing();
    const courtLimit = (-3.99 - position[0]) / Math.max(.001, direction[0]);
    const total = Math.max(0, Math.min(distance - .92, courtLimit));
    const travel = Math.min(2.0, total * .6);
    layup = { time, start: position.slice(), direction, travel, runDist: total - travel, released: false };
    vx = vz = 0;
    meter(0, '助跑上籃', 'idle');
    return true;
  }

  // Right-left gather, left-foot takeoff, right knee lift. Foot targets in
  // local space counteract root travel during each stance interval.
  const layupTravel = t => t < .32 ? .70 * clamp(t / .32, 0, 1) : .70 + .30 * smooth((t - .32) / .42);
  const layupRoot = (move, age) => {
    const u = clamp(age / LAYUP_RUN, 0, 1);
    const along = age < LAYUP_RUN ? move.runDist * u * (.6 + .4 * u) : move.runDist + move.travel * layupTravel(age - LAYUP_RUN);
    return add(move.start, scale(move.direction, along));
  };
  function layupPose(move, t) {
    const frame = shotPose(LAYUP_POSES, t);
    const air = clamp((t - .32) / .39, 0, 1);
    frame.jump = .34 * 4 * air * (1 - air);
    frame.ball[1] += frame.jump;
    const stride = move.travel;
    const path = at => stride * layupTravel(at);
    const offset = path(t);
    const feet = (plantAt, liftAt, initial, lane) => {
      const lift = t < plantAt ? .09 * Math.sin(Math.PI * clamp((t - initial) / (plantAt - initial), 0, 1)) : 0;
      const spot = path(plantAt) + .12;
      const swing = smooth((t - initial) / (plantAt - initial));
      const follow = smooth((t - liftAt) / (.74 - liftAt));
      return [lane,.075 + frame.jump + lift, (path(initial) - .13 + (spot - path(initial) + .13) * swing - offset) * (1-follow) + .07*follow];
    };
    const right = feet(.15,.20,0,-.155), left = feet(.30,.32,.10,.165);
    const knee = Math.sin(Math.PI * clamp((t-.22)/.49,0,1));
    right[1] += .28*knee;
    right[2] += .30*knee;
    frame.steps = [left,right];
    return frame;
  }

  function release(time) {
    if (chargeStart === null) return;
    const value = percentage(time), result = shotTiming(value), good = result === 'good';
    const elapsed = (time - chargeStart) / 1000;
    chargeStart = null;
    const lead = Math.max(0, .29 - elapsed);
    const mocapDriven = mocap.hasShotClip && mocap.triggerShot();
    pending = { time, good, value, result, lead, elapsed, mocapDriven, first: shotPose(chargePoses, elapsed + lead) };
    attempts++;
    score();
    meter(value, good ? '完美出手！' : result === 'early' ? '太早放手' : '太晚放手', result);
  }

  function releasePose(shot, t) {
    const frame = shotPose(finishPoses, t);
    const initial = 1 - smooth(t / RELEASE_SECONDS), set = shotPose(finishPoses, 0);
    for (const key of ['dip', 'lean']) frame[key] += (shot.first[key] - set[key]) * initial;
    frame.ball = add(frame.ball, scale(sub(shot.first.ball, set.ball), initial));
    const air = clamp((t - .014) / .405, 0, 1);
    frame.jump = .24 * 4 * air * (1 - air);
    frame.ball[1] += frame.jump;
    frame.toe = .30 * (smooth(t / .028) - smooth((t - .038) / .13)) + .18 * (smooth((t - .325) / .085) - smooth((t - .419) / .048));
    return frame;
  }

  function launch(time, shot, fromOverride = null) {
    const { good, value, result } = shot;
    const from = fromOverride || toWorld(athlete.shooter(releasePose(shot, RELEASE_SECONDS)).ball);
    const to = [...PRACTICE_RIM];
    if (!good) {
      to[0] += result === 'early' ? -.75 : .33;
      to[2] += (result === 'early' ? -1 : 1) * (.53 + Math.abs(value - 75) * .013);
    }
    const duration = .78 + Math.hypot(to[0] - from[0], to[2] - from[2]) * .043;
    flight = { from, to, good, time, duration, scored: false };
  }

  function score() { $('score').textContent = `命中 ${made} / 出手 ${attempts}`; }

  function update(time, dt, forward, right, dash = false) {
    if (mocap.active && layup) cancel();
    const moving = Math.max(1, Math.hypot(forward, right));
    const shooting = chargeStart !== null || pending !== null || layup !== null;
    const sideways = Math.abs(right) > Math.abs(forward) * .85;
    const sprinting = dash && !shooting && Boolean(forward || right);
    const speed = shooting ? 0 : sprinting ? (sideways ? 4.35 : 5.75) : sideways ? 2.85 : 3.75;
    const response = 1 - Math.exp(-dt * (shooting ? 14 : 11));
    vx += (forward * speed / moving - vx) * response;
    vz += (right * speed / moving - vz) * response;
    if (Math.abs(vx) < .025) vx = 0;
    if (Math.abs(vz) < .025) vz = 0;
    const layAge = layup ? Math.max(0,(time - layup.time)/1000) : 0;
    const running = layup !== null && layAge < LAYUP_RUN, layT = layAge - LAYUP_RUN;
    const drive = layup ? layupRoot(layup, layAge) : null;
    const x = drive ? drive[0] : clamp(position[0] + vx * dt, -26, -3.99);
    const z = drive ? drive[2] : clamp(position[2] + vz * dt, 2.0, 15.3);
    const dx = x - position[0], dz = z - position[2], distance = Math.hypot(dx, dz);
    position[0] = x; position[2] = z;

    const striding = !layup && Math.abs(dz) > Math.abs(dx) * .85 && dt > 0 && Math.abs(dz) / dt > .15;
    const settle = 1 - Math.exp(-dt * 15);
    dashBlend += (Number((sprinting && distance > 0) || (running && distance > 0)) - dashBlend) * settle;
    strideBlend += (Number(striding) - strideBlend) * settle;
    if (striding) {
      const direction = Math.sign(dz);
      if (direction !== strideDir) strideTime = (STRIDE_SECONDS * 1.5 - strideTime) % STRIDE_SECONDS;
      strideDir = direction;
      strideSpeed = Math.abs(dz) / dt;
      strideTime = (strideTime + dt) % STRIDE_SECONDS;
    }
    const [fx, , fz] = facing();
    const feet = strideBlend > .002 ? {
      blend: strideBlend,
      targets: [0, 1].map(i => {
        const half = STRIDE_SECONDS / 2;
        const t = (strideTime + i * half) % STRIDE_SECONDS, swing = t >= half, u = t / half - Number(swing);
        const travel = strideDir * strideSpeed * half * (swing ? smooth(u) - .5 : .5 - u);
        return [(i === 0 ? .218 : -.218) - fx * travel, .074 + (swing ? .085 * Math.sin(Math.PI * u) ** 2 : 0), .04 + fz * travel];
      }),
    } : null;

    const dribbling = (!shooting || running) && !flight;
    if (dribbling) {
      phase += dt * ((distance > 0 ? 2.48 : 2.18) - .36*dashBlend);
      if (phase >= 1) { phase %= 1; side = nextSide; nextSide = striding && right < 0 ? 0 : 1; }
    }
    bounceHeight += ((striding ? (side !== nextSide ? .73 : .79) : distance > 0 ? .85 : .92) - bounceHeight) * settle;
    if (dribbling) bounce = dribbleFrame(phase, side, nextSide, bounceHeight);
    if (dribbling) bounce.ball[2] += dashBlend * .13;

    const curSpeed = dt > 0 ? distance / dt : 0;
    const chargeProg = chargeStart !== null ? clamp((time - chargeStart) / SHOT_MS, 0, 1) : 0;

    if (mocap.active) {
      yipMesh.visible = false;
      mocap.update(dt, position, [fx, 0, fz], curSpeed, chargeProg, handPos => {
        if (pending && !flight) launch(time, pending, handPos);
      });
      if (pending && pending.mocapDriven && !mocap.isShooting) {
        if (!flight) launch(time, pending, mocap.getHandPosition(position, [fx, 0, fz]));
        pending = null;
      } else if (pending && !pending.mocapDriven) {
        const age = Math.max(0, (time - pending.time) / 1000), t = age - pending.lead;
        if (!flight && t >= RELEASE_SECONDS) launch(time, pending, mocap.getHandPosition(position, [fx, 0, fz]));
        if (t >= RECOVERY_SECONDS) pending = null;
      }
    } else {
      yipMesh.visible = true;
      const base = athlete.update(dt, dt ? dx / dt : 0, dt ? dz / dt : 0, feet, bounce, dashBlend);
      pose = base;
      if (layup && running) {
        pose = base;
      } else if (layup) {
        const mix = smooth(layT/.11) * (1-smooth((layT-.73)/(LAYUP_END-.73)));
        pose = athlete.shooter(layupPose(layup, layT), base, mix);
        if (!layup.released && layT >= LAYUP_RELEASE) {
          layup.released = true;
          const releaseRoot = layupRoot(layup, LAYUP_RUN + LAYUP_RELEASE);
          const from = add(toWorld(athlete.shooter(layupPose(layup,LAYUP_RELEASE)).ball),sub(releaseRoot,position));
          flight = {from, to:[...PRACTICE_RIM], time:layup.time+(LAYUP_RUN+LAYUP_RELEASE)*1000, duration:.49, good:true, scored:false, layup:true};
          attempts++;
          score();
          meter(0,'上籃出手','idle');
        }
        if (layT >= LAYUP_END) layup = null;
      } else if (chargeStart !== null) {
        const held = Math.max(0, (time - chargeStart) / 1000);
        pose = athlete.shooter(shotPose(chargePoses, held), base, smooth(held / .20));
      } else if (pending) {
        const age = Math.max(0, (time - pending.time) / 1000), t = age - pending.lead;
        if (t < 0) {
          const gather = pending.elapsed + Math.min(age, pending.lead);
          pose = athlete.shooter(shotPose(chargePoses, gather), base, smooth(gather / .20));
        } else {
          pose = athlete.shooter(releasePose(pending, t), base, 1 - smooth((t - .53) / .23));
          if (!flight && t >= RELEASE_SECONDS) launch(pending.time + (pending.lead + RELEASE_SECONDS) * 1000, pending);
          if (t >= RECOVERY_SECONDS) pending = null;
        }
      }
    }

    if (chargeStart !== null) meter(percentage(time), '蓄力中');

    if (flight) {
      const elapsed = (time - flight.time) / 1000;
      if (!flight.scored && elapsed >= flight.duration) {
        flight.scored = true;
        if (flight.good) {
          made++; score();
          $('shot-result').textContent = '命中！';
          swishEnergy = 1.0;
        }
      }
      if (elapsed > flight.duration + .82) flight = null;
    }

    // Net swish decay animation
    if (swishEnergy > 0.005) {
      swishEnergy *= Math.exp(-dt * 4.2);
      const pulse = Math.sin(time * 0.032) * swishEnergy;
      swishMesh.scale.set(1 + Math.abs(pulse) * 0.24, 1 - pulse * 0.14, 1 + Math.abs(pulse) * 0.24);
    } else {
      swishMesh.scale.set(1, 1, 1);
    }

    // Update Three.js transforms for Yip mesh, basketball, and shadows
    updateVisuals(time, dt);
  }

  function updateVisuals(time, dt) {
    let ball;
    if (flight) {
      const t = Math.max(0, (time - flight.time) / 1000) / flight.duration;
      if (t <= 1) {
        ball = add(flight.from, scale(sub(flight.to, flight.from), t));
        ball[1] += (flight.layup ? .52 : 1.52 + flight.duration * .42) * 4 * t * (1 - t);
      } else {
        const tail = (t - 1) * flight.duration;
        ball = add(flight.to, [flight.good ? -.23 * tail : .9 * tail, -2.8 * tail - 1.6 * tail * tail, 0]);
        if (ball[1] < .126) ball[1] = .126 + Math.min(.3, (.126 - ball[1]) * .24);
      }
    } else if (mocap.active) {
      const shooting = chargeStart !== null || pending !== null;
      if (shooting) {
        ball = mocap.getHandPosition(position, facing());
      } else {
        ball = toWorld(bounce.ball);
      }
    } else {
      const grip = pose?.grip || 0;
      ball = toWorld(grip ? add(scale(bounce.ball, 1 - grip), scale(pose.ball, grip)) : bounce.ball);
    }

    ballMesh.position.set(ball[0], ball[1], ball[2]);
    ballShadow.position.set(ball[0], 0.024, ball[2]);
    const hScale = clamp(1 - ball[1] * 0.14, 0.45, 1.0);
    ballShadow.scale.set(.14 * hScale, .115 * hScale, 1);

    if (flight) {
      const axis = unit(cross(sub(flight.to, flight.from), [0, 1, 0]));
      ballMesh.rotateOnWorldAxis(new THREE.Vector3(axis[0], axis[1], axis[2]), dt * 15);
    } else {
      ballMesh.rotation.x += dt * 3.2;
    }

    if (!mocap.active && pose) {
      const skin = athlete.draw(pose, position, facing());
      const wn = athlete.worldNormals;
      const toLinear = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      for (let i = 0; i < vCount; i++) {
        const o = i * 6, p = i * 3;
        yipPos[p] = skin[o]; yipPos[p + 1] = skin[o + 1]; yipPos[p + 2] = skin[o + 2];
        yipNorm[p] = wn[p]; yipNorm[p + 1] = wn[p + 1]; yipNorm[p + 2] = wn[p + 2];
        yipCol[p] = toLinear(skin[o + 3]); yipCol[p + 1] = toLinear(skin[o + 4]); yipCol[p + 2] = toLinear(skin[o + 5]);
      }
      yipGeo.attributes.position.needsUpdate = true;
      yipGeo.attributes.normal.needsUpdate = true;
      yipGeo.attributes.color.needsUpdate = true;
      // Sync draw groups for outfit visibility (body / jersey / shorts)
      yipGeo.clearGroups();
      for (const [offset, count] of athlete.parts) yipGeo.addGroup(offset, count, 0);
    }
  }

  function camera(dt = 0.016) {
    const [x, , z] = facing();
    const jumpLift = pending || layup ? 0.14 : 0, follow = 3.55+.55*dashBlend;
    const goalEye = add(position, [-x * follow - z * 1.12, 2.24 + jumpLift, -z * follow + x * 1.12]);
    const goalTarget = add(position, [x * 2.85 - z * .24, 1.72 + jumpLift * 0.5, z * 2.85 + x * .24]);
    const k = camEye ? 1 - Math.exp(-dt * 9) : 1;
    camEye = camEye ? camEye.map((v, i) => v + (goalEye[i] - v) * k) : goalEye;
    camTarget = camTarget ? camTarget.map((v, i) => v + (goalTarget[i] - v) * k) : goalTarget;
    return { eye: camEye, target: camTarget };
  }

  return {
    begin,
    tryLayup,
    release,
    cancel,
    update,
    camera,
    mocap,
    setVisible(v) {
      group.visible = v;
      if (!v) mocap.cancelCharge();
    },
    setOutfit(cfg) { athlete.setOutfit(cfg); },
  };
}
