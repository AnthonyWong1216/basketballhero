import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js';

const TARGET_HEIGHT = 1.88;
const gltfLoader = new GLTFLoader();
const bvhLoader = new BVHLoader();

function cleanBoneName(name) {
  return name
    .replace(/^.*[:|/]/, '')
    .replace(/^mixamorig\d*/i, '')
    .replace(/[_\-\s.]/g, '')
    .toLowerCase();
}

function findBone(root, patterns) {
  const bones = [];
  root.traverse(obj => { if (obj.isBone) bones.push(obj); });
  for (const rx of patterns) {
    const hit = bones.find(b => rx.test(cleanBoneName(b.name)));
    if (hit) return hit;
  }
  return null;
}

function findHands(root) {
  const right = findBone(root, [/^righthand$/, /^rhand$/, /^handr$/, /right.*wrist/, /right.*hand/, /r.*hand/]);
  const left = findBone(root, [/^lefthand$/, /^lhand$/, /^handl$/, /left.*wrist/, /left.*hand/, /l.*hand/]);
  const hips = findBone(root, [/^hips$/, /^pelvis$/, /^root$/, /hip/]);
  return { right, left, hips };
}

function remapClipToTarget(clip, targetRoot) {
  const boneMap = new Map();
  targetRoot.traverse(obj => {
    if (obj.isBone || obj.name) {
      const key = cleanBoneName(obj.name);
      if (key && !boneMap.has(key)) boneMap.set(key, obj.name);
    }
  });
  const tracks = [];
  for (const track of clip.tracks) {
    const dotIdx = track.name.lastIndexOf('.');
    if (dotIdx < 0) continue;
    const rawNode = track.name.slice(0, dotIdx);
    const prop = track.name.slice(dotIdx + 1);
    const key = cleanBoneName(rawNode);
    const matched = boneMap.get(key);
    if (!matched) continue;
    // Keep root/hips position track only (scaled later); keep all quaternion tracks.
    if (prop === 'position' && !/^(hips|pelvis|root|hip)$/.test(key)) continue;
    const cloned = track.clone();
    cloned.name = `${matched}.${prop}`;
    tracks.push(cloned);
  }
  if (!tracks.length) return null;
  return new THREE.AnimationClip(clip.name || 'mocap', clip.duration, tracks);
}

// Build a clean athletic 3D humanoid body directly on top of a BVH skeleton so
// any DeepMotion / Plask / CMU BVH plays immediately with full quaternion twist.
function decorateBvhSkeleton(rootBone, scaleFactor) {
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc48f6e, roughness: 0.72 });
  const jerseyMat = new THREE.MeshStandardMaterial({ color: 0x1d428a, roughness: 0.65 });
  const shortsMat = new THREE.MeshStandardMaterial({ color: 0x162f66, roughness: 0.7 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ea, roughness: 0.55 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x222024, roughness: 0.8 });

  const inv = 1 / Math.max(scaleFactor, 1e-4);
  const jointMat = skinMat;
  rootBone.updateMatrixWorld(true);

  rootBone.traverse(bone => {
    if (!bone.isBone) return;
    const n = cleanBoneName(bone.name);
    if (/head/.test(n) && bone.children.length <= 1) {
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.105 * inv, 14, 12), skinMat);
      head.position.set(0, 0.08 * inv, 0);
      head.castShadow = true;
      bone.add(head);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.108 * inv, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), hairMat);
      cap.position.set(0, 0.095 * inv, -0.005 * inv);
      bone.add(cap);
    }
    if (/arm|forearm|upleg|leg|foot|hand/.test(n)) {
      const jr = /upleg/.test(n) ? 0.072 : /leg/.test(n) ? 0.052 : /arm/.test(n) && !/fore/.test(n) ? 0.05 : /forearm/.test(n) ? 0.038 : 0.032;
      const jm = /upleg/.test(n) ? shortsMat : /foot/.test(n) ? shoeMat : jointMat;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(jr * inv, 10, 8), jm);
      cap.castShadow = true;
      bone.add(cap);
    }
    for (const child of bone.children) {
      if (!child.isBone) continue;
      const offset = child.position.clone();
      const len = offset.length();
      if (len < 1e-4) continue;
      const cn = cleanBoneName(child.name);
      let rTop = 0.042 * inv, rBot = 0.036 * inv, mat = skinMat;
      if (/spine|chest|torso/.test(n) || /spine|chest|neck/.test(cn)) {
        rTop = 0.125 * inv; rBot = 0.115 * inv; mat = jerseyMat;
      } else if (/hips|pelvis/.test(n) && /upleg|thigh|hip/.test(cn)) {
        rTop = 0.095 * inv; rBot = 0.075 * inv; mat = shortsMat;
      } else if (/upleg|thigh/.test(n)) {
        rTop = 0.082 * inv; rBot = 0.062 * inv; mat = shortsMat;
      } else if (/leg|shin|calf|knee/.test(n)) {
        rTop = 0.052 * inv; rBot = 0.036 * inv; mat = skinMat;
      } else if (/foot|ankle|toe/.test(n)) {
        rTop = 0.044 * inv; rBot = 0.038 * inv; mat = shoeMat;
      } else if (/shoulder|clavicle/.test(n)) {
        rTop = 0.055 * inv; rBot = 0.05 * inv; mat = jerseyMat;
      } else if (/arm|upperarm/.test(n) && !/fore/.test(n)) {
        rTop = 0.048 * inv; rBot = 0.04 * inv; mat = skinMat;
      } else if (/forearm|lowerarm/.test(n)) {
        rTop = 0.038 * inv; rBot = 0.03 * inv; mat = skinMat;
      } else if (/hand|wrist/.test(n)) {
        rTop = 0.032 * inv; rBot = 0.025 * inv; mat = skinMat;
      }
      const geo = new THREE.CylinderGeometry(rBot, rTop, len, 10);
      const seg = new THREE.Mesh(geo, mat);
      seg.position.copy(offset).multiplyScalar(0.5);
      seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), offset.clone().normalize());
      seg.castShadow = true;
      bone.add(seg);
    }
  });
}

function classifyClips(clips) {
  const result = { idle: null, dribble: null, shot: null };
  for (const clip of clips) {
    const n = (clip.name || '').toLowerCase();
    if (!result.shot && /shoot|shot|jump|curry|release|throw/.test(n)) result.shot = clip;
    else if (!result.dribble && /drib|run|jog|walk|move|cross/.test(n)) result.dribble = clip;
    else if (!result.idle && /idle|stand|wait|breath|threat/.test(n)) result.idle = clip;
  }
  if (!result.idle && clips.length) result.idle = clips[0];
  return result;
}

export function createMocapPlayer(scene) {
  const container = new THREE.Group();
  container.visible = false;
  scene.add(container);

  let active = false;
  let rigType = null; // 'glb' | 'bvh'
  let modelRoot = null;
  let mixer = null;
  let hands = { right: null, left: null, hips: null };
  let clips = { idle: null, dribble: null, shot: null };
  let actions = { idle: null, dribble: null, shot: null };
  let currentSlot = null;

  let releaseRatio = 0.58;
  let speedScale = 1.0;
  let yawOffsetRad = 0;
  let shotState = null; // { phase: 'charge' | 'play', released: boolean, elapsed: number }
  let onStatus = () => {};

  const tmpVec = new THREE.Vector3();
  const tmpBox = new THREE.Box3();

  function clearModel() {
    if (mixer) { mixer.stopAllAction(); mixer = null; }
    while (container.children.length) container.remove(container.children[0]);
    modelRoot = null;
    rigType = null;
    hands = { right: null, left: null, hips: null };
    clips = { idle: null, dribble: null, shot: null };
    actions = { idle: null, dribble: null, shot: null };
    currentSlot = null;
    shotState = null;
    active = false;
    container.visible = false;
  }

  function rebuildAction(slot) {
    if (!mixer || !clips[slot]) { actions[slot] = null; return; }
    const action = mixer.clipAction(clips[slot]);
    if (slot === 'shot') {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity);
    }
    actions[slot] = action;
  }

  function fadeTo(slot, duration = 0.14) {
    if (!actions[slot] || currentSlot === slot) return;
    const next = actions[slot];
    next.reset().setEffectiveTimeScale(speedScale).setEffectiveWeight(1).play();
    if (currentSlot && actions[currentSlot]) {
      actions[currentSlot].crossFadeTo(next, duration, false);
    }
    currentSlot = slot;
  }

  function normalizeModel(root) {
    root.updateMatrixWorld(true);
    tmpBox.setFromObject(root);
    const size = tmpBox.getSize(new THREE.Vector3());
    const height = Math.max(size.y, 0.01);
    const scale = TARGET_HEIGHT / height;
    root.scale.multiplyScalar(scale);
    root.updateMatrixWorld(true);
    tmpBox.setFromObject(root);
    root.position.y -= tmpBox.min.y;
    root.position.x -= (tmpBox.min.x + tmpBox.max.x) * 0.5;
    root.position.z -= (tmpBox.min.z + tmpBox.max.z) * 0.5;
    return scale;
  }

  async function loadGLB(url, label, targetSlot = null) {
    const gltf = await gltfLoader.loadAsync(url);
    const hasMesh = (() => {
      let found = false;
      gltf.scene.traverse(o => { if (o.isMesh) found = true; });
      return found;
    })();

    // Case 1: Animation-only GLB or slot clip applied onto an existing GLB character
    if (targetSlot && active && rigType === 'glb' && modelRoot && gltf.animations.length) {
      const remapped = remapClipToTarget(gltf.animations[0], modelRoot);
      if (remapped) {
        clips[targetSlot] = remapped;
        rebuildAction(targetSlot);
        onStatus(`已套用 ${targetSlot === 'shot' ? '投籃' : '運球'}動捕：${label}`);
        return true;
      }
    }

    // Case 2: Load as the active 3D character + its clips
    if (hasMesh) {
      clearModel();
      modelRoot = gltf.scene;
      modelRoot.traverse(o => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      container.add(modelRoot);
      normalizeModel(modelRoot);
      rigType = 'glb';
      hands = findHands(modelRoot);
      mixer = new THREE.AnimationMixer(modelRoot);

      const detected = classifyClips(gltf.animations || []);
      if (targetSlot && gltf.animations.length) {
        clips[targetSlot] = gltf.animations[0];
        if (!clips.idle) clips.idle = detected.idle || gltf.animations[0];
      } else {
        clips = detected;
      }
      for (const s of ['idle', 'dribble', 'shot']) rebuildAction(s);
      active = true;
      container.visible = true;
      if (actions.idle) fadeTo('idle', 0);
      else if (actions.shot) {
        actions.shot.reset().play();
        mixer.setTime(0);
        actions.shot.paused = true;
        currentSlot = 'shot';
      }
      const clipSummary = Object.entries(clips).filter(([, c]) => c).map(([k]) => k).join(', ') || '靜態模型';
      onStatus(`已載入 GLB：${label}（${clipSummary}）`);
      return true;
    }

    throw new Error('GLB 檔內找不到網格或可對應的骨架動畫');
  }

  async function loadBVH(url, label, targetSlot = 'shot') {
    const { skeleton, clip } = await bvhLoader.loadAsync(url);
    const rootBone = skeleton.bones[0];

    // Recenter root horizontal X/Z relative to frame 0 so any BVH stays on the player's spot
    for (const track of clip.tracks) {
      if (track.name.endsWith('.position') && track.values.length >= 3) {
        const x0 = track.values[0], z0 = track.values[2];
        for (let i = 0; i < track.values.length; i += 3) {
          track.values[i] -= x0;
          track.values[i + 2] -= z0;
        }
      }
    }

    // If a GLB character is loaded and matches BVH bone names, bind directly to it!
    if (active && rigType === 'glb' && modelRoot) {
      const remapped = remapClipToTarget(clip, modelRoot);
      if (remapped) {
        clips[targetSlot] = remapped;
        rebuildAction(targetSlot);
        onStatus(`已將 BVH 套用到模型（${targetSlot === 'shot' ? '投籃' : '運球'}）：${label}`);
        return true;
      }
    }

    // Otherwise create an articulated BVH humanoid player
    clearModel();
    const wrapper = new THREE.Group();
    wrapper.add(rootBone);
    rootBone.updateMatrixWorld(true);

    // Measure skeleton vertical span at frame 0 to auto-scale (cm vs m)
    let minY = Infinity, maxY = -Infinity;
    rootBone.traverse(b => {
      if (!b.isBone) return;
      b.getWorldPosition(tmpVec);
      if (tmpVec.y < minY) minY = tmpVec.y;
      if (tmpVec.y > maxY) maxY = tmpVec.y;
    });
    const span = Math.max(maxY - minY, 0.01);
    const scale = TARGET_HEIGHT / span;
    wrapper.scale.setScalar(scale);
    decorateBvhSkeleton(rootBone, scale);
    wrapper.updateMatrixWorld(true);
    tmpBox.setFromObject(wrapper);
    wrapper.position.y -= tmpBox.min.y;

    container.add(wrapper);
    modelRoot = wrapper;
    rigType = 'bvh';
    hands = findHands(rootBone);
    mixer = new THREE.AnimationMixer(rootBone);
    clips[targetSlot] = clip;
    if (!clips.idle) clips.idle = clip;
    for (const s of ['idle', 'dribble', 'shot']) rebuildAction(s);
    active = true;
    container.visible = true;

    // Park at frame 0 until shooting
    const initAction = actions[targetSlot] || actions.idle;
    if (initAction) {
      initAction.reset().play();
      mixer.setTime(0);
      initAction.paused = targetSlot === 'shot';
      currentSlot = targetSlot;
    }
    onStatus(`已載入 BVH 動捕（${targetSlot === 'shot' ? '投籃' : '運球'}）：${label}`);
    return true;
  }

  async function loadFile(file, targetSlot = null) {
    yawOffsetRad = 0;
    const ext = file.name.split('.').pop().toLowerCase();
    const url = URL.createObjectURL(file);
    try {
      if (ext === 'bvh') return await loadBVH(url, file.name, targetSlot || 'shot');
      if (ext === 'glb' || ext === 'gltf') return await loadGLB(url, file.name, targetSlot);
      throw new Error(`不支援的格式：.${ext}（請使用 .glb / .gltf / .bvh）`);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Silently check assets/mocap/ for pre-bundled Curry / Mixamo / DeepMotion files on GitHub Pages
  async function tryAutoload() {
    if (location.protocol === 'file:') return false;
    try {
      const res = await fetch('assets/mocap/manifest.json', { cache: 'no-cache' });
      if (!res.ok) return false;
      const manifest = await res.json();
      if (manifest.model) await loadGLB(`assets/mocap/${manifest.model}`, manifest.model);
      if (manifest.shot) {
        const p = `assets/mocap/${manifest.shot}`;
        if (p.toLowerCase().endsWith('.bvh')) await loadBVH(p, manifest.shot, 'shot');
        else await loadGLB(p, manifest.shot, 'shot');
      }
      if (manifest.dribble) {
        const p = `assets/mocap/${manifest.dribble}`;
        if (p.toLowerCase().endsWith('.bvh')) await loadBVH(p, manifest.dribble, 'dribble');
        else await loadGLB(p, manifest.dribble, 'dribble');
      }
      if (typeof manifest.releaseRatio === 'number') {
        releaseRatio = manifest.releaseRatio;
        const slider = document.getElementById('mocap-release');
        const label = document.getElementById('mocap-release-val');
        if (slider) slider.value = String(Math.round(releaseRatio * 100));
        if (label) label.textContent = `${Math.round(releaseRatio * 100)}%`;
      }
      if (typeof manifest.yawOffset === 'number') {
        yawOffsetRad = THREE.MathUtils.degToRad(manifest.yawOffset);
      }
      return true;
    } catch {
      return false;
    }
  }

  function beginCharge() {
    if (!active || !actions.shot) return;
    shotState = { phase: 'charge', released: false, elapsed: 0 };
    const a = actions.shot;
    a.reset().setEffectiveWeight(1).play();
    a.paused = true;
    a.time = 0;
    if (currentSlot && currentSlot !== 'shot' && actions[currentSlot]) {
      actions[currentSlot].fadeOut(0.12);
    }
    currentSlot = 'shot';
  }

  function cancelCharge() {
    if (!active) return;
    shotState = null;
    if (actions.idle && currentSlot !== 'idle') fadeTo('idle', 0.14);
  }

  function triggerShot() {
    if (!active || !actions.shot) return false;
    const a = actions.shot;
    a.paused = false;
    a.setEffectiveTimeScale(speedScale);
    if (!shotState) {
      a.reset().setEffectiveWeight(1).play();
      if (currentSlot && currentSlot !== 'shot' && actions[currentSlot]) {
        actions[currentSlot].fadeOut(0.1);
      }
      currentSlot = 'shot';
    }
    shotState = { phase: 'play', released: false, elapsed: a.time };
    return true;
  }

  function update(dt, position, facing, speed, chargeProgress, onRelease) {
    if (!active || !mixer) return false;
    container.position.set(position[0], position[1], position[2]);
    container.rotation.y = Math.atan2(facing[0], facing[2]) + yawOffsetRad;

    if (shotState && actions.shot) {
      const clipDur = Math.max(clips.shot.duration, 0.1);
      if (shotState.phase === 'charge') {
        // Scrub smoothly through the gather/dip phase (0 -> 55% of release point) while charging
        actions.shot.paused = true;
        actions.shot.time = Math.min(chargeProgress, 1) * clipDur * releaseRatio * 0.55;
        mixer.update(0);
      } else {
        mixer.update(dt * speedScale);
        const progress = actions.shot.time / clipDur;
        if (!shotState.released && progress >= releaseRatio) {
          shotState.released = true;
          if (onRelease) onRelease(getHandPosition(position, facing));
        }
        if (actions.shot.time >= clipDur - 0.015) {
          shotState = null;
          if (actions.idle && actions.idle !== actions.shot) fadeTo('idle', 0.18);
        }
      }
    } else {
      const moving = speed > 0.2;
      if (moving && actions.dribble) {
        fadeTo('dribble', 0.14);
        actions.dribble.paused = false;
        actions.dribble.setEffectiveTimeScale(Math.max(0.7, speed / 3.2) * speedScale);
      } else if (actions.idle) {
        fadeTo('idle', 0.16);
        // If idle is just a single shot BVH, hold frame 0 rather than looping the shot
        actions.idle.paused = (clips.idle === clips.shot);
        actions.idle.setEffectiveTimeScale(speedScale);
      }
      mixer.update(dt);
    }

    // Keep feet grounded cleanly when root motion drifts slightly in Y
    container.updateMatrixWorld(true);
    return true;
  }

  function getHandPosition(fallbackPos, facing) {
    if (active && hands.right) {
      hands.right.getWorldPosition(tmpVec);
      if (hands.left && shotState?.phase === 'charge') {
        const l = new THREE.Vector3();
        hands.left.getWorldPosition(l);
        tmpVec.lerp(l, 0.35);
      }
      return [tmpVec.x, Math.max(0.14, tmpVec.y), tmpVec.z];
    }
    return [fallbackPos[0] + facing[0] * 0.25, 1.95, fallbackPos[2] + facing[2] * 0.25];
  }

  return {
    get active() { return active; },
    get hasShotClip() { return active && Boolean(actions.shot); },
    get isShooting() { return Boolean(shotState); },
    setStatusCallback(fn) { onStatus = fn; },
    setReleaseRatio(r) { releaseRatio = Math.max(0.15, Math.min(0.92, r)); },
    setSpeed(s) { speedScale = Math.max(0.2, Math.min(2, s)); },
    loadFile,
    tryAutoload,
    reset() {
      clearModel();
      onStatus('內建 Yip（可拖放 .glb / .bvh）');
    },
    beginCharge,
    cancelCharge,
    triggerShot,
    update,
    getHandPosition,
  };
}
