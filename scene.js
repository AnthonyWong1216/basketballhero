import * as THREE from 'three';
import { createPractice, PRACTICE_RIM } from './practice.js?v=touch1';

// Geometry is in metres. Four adjacent courts approximate the photo layout.
const canvas = document.querySelector('#court');
const $ = id => document.getElementById(id);
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const TAU = Math.PI * 2;
const add = (a, b) => a.map((x, i) => x + b[i]);
const sub = (a, b) => a.map((x, i) => x - b[i]);
const scale = (a, n) => a.map(x => x * n);
const dot = (a, b) => a.reduce((r, x, i) => r + x * b[i], 0);
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const unit = a => scale(a, 1 / (Math.hypot(...a) || 1));
const rgb = hex => [16, 8, 0].map(s => ((hex >> s) & 255) / 255);
const sun = unit([-0.48, 0.83, 0.35]);

// Expose minimal math helpers for the classic player.js script.
Object.assign(globalThis, { clamp, TAU, add, sub, scale, dot, cross, unit, rgb, sun });

let seed = 173;
function random() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
const posArr = [], colArr = [], uvArr = [];

const toLinear = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

function tri(a, b, c, color) {
  const values = rgb(color).map(toLinear);
  for (const p of [a, b, c]) {
    posArr.push(p[0], p[1], p[2]);
    colArr.push(values[0], values[1], values[2]);
    uvArr.push(p[0] * 0.25, p[2] * 0.25);
  }
}
function quad(a, b, c, d, color, lit) { tri(a, b, c, color, lit); tri(a, c, d, color, lit); }
function ground(x, z, w, d, color, y = 0) {
  quad([x-w/2,y,z-d/2],[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],color);
}
function box(x, y, z, w, h, d, color) {
  const a=[x-w/2,y-h/2,z-d/2], b=add(a,[w,0,0]), c=add(b,[0,0,d]), e=add(a,[0,0,d]);
  const A=add(a,[0,h,0]), B=add(b,[0,h,0]), C=add(c,[0,h,0]), E=add(e,[0,h,0]);
  for (const face of [[a,b,c,e],[A,E,C,B],[a,A,B,b],[b,B,C,c],[c,C,E,e],[e,E,A,a]]) quad(...face,color,true);
}
function beam(a, b, r, color, sides = 6) {
  const axis=unit(sub(b,a)), u=unit(cross(axis, Math.abs(axis[1])>.95?[1,0,0]:[0,1,0])), v=cross(axis,u);
  const offset=i=>add(scale(u,r*Math.cos(i*TAU/sides)),scale(v,r*Math.sin(i*TAU/sides)));
  for(let i=0;i<sides;i++) {
    const p=offset(i), q=offset(i+1);
    quad(add(a,p),add(a,q),add(b,q),add(b,p),color,true);
    tri(a,add(a,q),add(a,p),color,true); tri(b,add(b,p),add(b,q),color,true);
  }
}
function stripe(x, z, X, Z, width, color, y = .013) {
  const d=Math.hypot(X-x,Z-z) || 1, a=-(Z-z)*width/(2*d), b=(X-x)*width/(2*d);
  quad([x+a,y,z+b],[X+a,y,Z+b],[X-a,y,Z-b],[x-a,y,z-b],color);
}
function arc(x, z, r, start, end, color, width = 0, y = .012) {
  const n=Math.ceil(Math.abs(end-start)*12);
  const point=(i,R)=>[x+R*Math.cos(start+(end-start)*i/n),y,z+R*Math.sin(start+(end-start)*i/n)];
  for(let i=0;i<n;i++) {
    if(width) quad(point(i,r-width/2),point(i+1,r-width/2),point(i+1,r+width/2),point(i,r+width/2),color);
    else tri([x,y,z],point(i,r),point(i+1,r),color);
  }
}
function ellipsoid(x, y, z, rx, ry, rz, color, n = 10, m = 6, rough = 0, lit = true) {
  const rings=[];
  for(let j=0;j<=m;j++) {
    const p=j*Math.PI/m, ring=[];
    for(let i=0;i<n;i++) {
      const t=i*TAU/n, q=rough ? 1+rough*(random()-.5) : 1;
      ring.push([x+rx*Math.sin(p)*Math.cos(t)*q,y+ry*Math.cos(p),z+rz*Math.sin(p)*Math.sin(t)*q]);
    }
    rings.push(ring);
  }
  for(let j=0;j<m;j++) for(let i=0;i<n;i++) {
    const k=(i+1)%n;
    quad(rings[j][i],rings[j][k],rings[j+1][k],rings[j+1][i],color,lit);
  }
}

const white=0xf7f1e2, green=0x518977, blue=0x4386a5, orange=0xe5a15c, steel=0x31524a;
function court(cx, cz, redEnd) {
  ground(cx,cz,28,15,0x747d81,.002);
  const line=(x,z,X,Z,w=.055)=>stripe(cx+x,cz+z,cx+X,cz+Z,w,white,.022);
  for(const z of [-7.5,7.5]) line(-14,z,14,z);
  for(const x of [-14,0,14]) line(x,-7.5,x,7.5);
  arc(cx,cz,1.8,0,TAU,orange);
  arc(cx,cz,1.8,0,TAU,white,.055,.022);
  for(const s of [-1,1]) {
    const start=s>0?Math.PI/2:-Math.PI/2, end=start+Math.PI;
    const free=cx+s*8.2, rim=cx+s*12.43;
    ground(cx+s*11.1,cz,5.8,4.9,s===1?green:redEnd,.008);
    arc(free,cz,1.8,start,end,blue);
    arc(free,cz,1.8,start,end,white,.055,.022);
    arc(rim,cz,1.25,start,end,white,.055,.022);
    const maxZ=6.6, radius=6.75, angle=Math.asin(maxZ/radius), delta=Math.sqrt(radius*radius-maxZ*maxZ);
    const a=s>0?Math.PI-angle:-angle;
    arc(rim,cz,radius,a,a+2*angle,white,.055,.022);
    for(const z of [-maxZ,maxZ]) line(s*(12.43-delta),z,s*14,z);
    for(const z of [-2.45,2.45]) {
      line(s*8.2,z,s*14,z);
      for(const x of [9,9.9,10.75,11.6]) line(s*x,z,s*x,z+Math.sign(z)*.13,.045);
    }
    line(s*8.2,-2.45,s*8.2,2.45);
  }
}
function hoop(x, z, facing) {
  const face=x+facing*.037, rim=x+facing*.37;
  box(x,3.48,z,.07,1.08,1.85,0xf3f4e9);
  for(const zz of [-.895,.895]) box(face,3.48,z+zz,.015,1.05,.035,0x253438);
  for(const yy of [2.965,3.995]) box(face,yy,z,.015,.035,1.82,0x253438);
  for(const zz of [-.285,.285]) box(face+facing*.012,3.23,z+zz,.015,.46,.026,0x253438);
  for(const yy of [3.01,3.45]) box(face+facing*.012,yy,z,.015,.026,.59,0x253438);
  box(x+facing*.09,3.05,z,.17,.09,.16,0xe26033);
  const n=16;
  const ring=(i,r,y)=>[rim+r*Math.cos(i*TAU/n),y,z+r*Math.sin(i*TAU/n)];
  for(let i=0;i<n;i++) {
    beam(ring(i,.23,3.05),ring(i+1,.23,3.05),.016,0xe45d31,5);
    for(const d of [-.5,.5]) {
      beam(ring(i,.223,3.035),ring(i+d,.175,2.89),.006,white,3);
      beam(ring(i+d,.175,2.89),ring(i+2*d,.155,2.75),.006,white,3);
    }
    beam(ring(i,.155,2.75),ring(i+1,.155,2.75),.006,white,3);
  }
}
function rack(x, z, faces) {
  const board=2.7, lower=3.09, upper=3.82, mount=board-.085;
  for(const q of [-.57,.57]) {
    box(x,.9,z+q,.28,1.8,.28,0x233b38);
    beam([x,1.6,z+q],[x,upper,z+q],.1,steel,8);
    for(const s of faces) {
      const X=x+s*mount;
      for(const y of [lower,upper]) beam([x,y,z+q],[X,y,z+q],.047,steel);
      for(let j=0;j<3;j++) {
        const a=x+s*mount*j/3, b=x+s*mount*(j+1)/3;
        beam([a,lower,z+q],[b,upper,z+q],.034,steel);
        beam([b,upper,z+q],[b,lower,z+q],.035,steel);
      }
    }
  }
  for(const s of faces) {
    const X=x+s*mount;
    for(const y of [lower,upper]) beam([X,y,z-.65],[X,y,z+.65],.05,steel);
    hoop(x+s*board,z,s);
  }
}
function shadow(x, z, rx, rz, color, y = .009) {
  for(let i=0;i<20;i++) {
    const p=j=>[x+rx*Math.cos(j*TAU/20),y,z+rz*Math.sin(j*TAU/20)];
    tri([x,y,z],p(i),p(i+1),color);
  }
}
function lamp(x, z) {
  beam([x,0,z],[x,8.7,z],.075,0x303d38,8);
  box(x,.15,z,.5,.3,.5,0x858a7e);
  beam([x-.72,8.5,z],[x+.72,8.5,z],.042,0x384541);
  for(const q of [-.5,.5]) {
    box(x+q,8.57,z,.55,.28,.22,0x3b4644);
    box(x+q,8.54,z+.118,.45,.17,.012,0xffedcc);
  }
}
function fence(x, z, X, Z, height) {
  const length=Math.hypot(X-x,Z-z), dx=(X-x)/length, dz=(Z-z)/length;
  const p=(t,y)=>[x+t*dx,y,z+t*dz];
  for(let t=0;t<length;t+=3.1) beam(p(t,0),p(t,height+.12),.042,steel,5);
  for(const y of [.17,height]) beam(p(0,y),p(length,y),.031,steel,5);
  for(const s of [-1,1]) for(let t=-height;t<length+height;t+=.32) {
    const a=Math.max(0,s>0?-t:t-length), b=Math.min(height,s>0?length-t:t);
    if(b>a) beam(p(t+s*a,a),p(t+s*b,b),.0065,0x54756b,3);
  }
}
function tree(x, z, size) {
  shadow(x+size*.32,z-size*.33,size*.53,size*.33,0x53664c,-.018);
  const trunk=[x+(random()-.5)*size*.19,size*.61,z+(random()-.5)*size*.19];
  beam([x,-.025,z],trunk,size*.033,0x635a41,7);
  const hues=[0x40684b,0x4c774e,0x638353,0x728f55,0x53764e];
  for(let i=0;i<8;i++) {
    const t=i*2.4, r=i===0?0:size*(.16+random()*.17), X=trunk[0]+Math.cos(t)*r, Z=trunk[2]+Math.sin(t)*r;
    const Y=size*(i===0?.93:.62+random()*.22), w=size*(.17+random()*.10);
    beam([trunk[0],size*.42,trunk[2]],[X,Y,Z],size*.012,0x635a41,5);
    ellipsoid(X,Y,Z,w,w*.79,w*.94,hues[i%hues.length],8,5,.34);
  }
}
function tower(x, z, w, d, h, color) {
  box(x,h/2,z,w,h,d,color);
  box(x,h+.22,z,w*.79,.45,d*.82,0xd7c6b2);
  box(x+w*.27,h/2,z+d*.51,w*.125,h,.15,0xb98070);
  const floors=Math.floor(h/2.65);
  for(let j=1;j<=floors;j++) {
    const y=j*h/(floors+1);
    for(let i=0;i<5;i++) {
      box(x+w*(i-2)*.169,y,z+d/2+.04,w*.112,.77,.08,0x677979);
      box(x-w/2-.04,y,z+d*(i-2)*.16,.08,.77,d*.093,0x718381);
    }
    box(x,y-.52,z+d*.5,w*1.015,.10,.4,0xcdb8a2);
  }
}

function buildCourtGeometry() {
  ground(0,0,380,360,0x768463,-.14);
  ground(0,0,71,41,0xc2a68b,-.076);
  ground(0,0,63.4,35.8,blue,-.043);
  court(-15.5,8.65,0xa56a68); court(15.5,8.65,green);
  court(-15.5,-8.65,0xa46b68); court(15.5,-8.65,green);
  ground(-15.5,0,31,2.27,0xc68e61,-.019);
  for(const z of [-8.65,8.65]) {
    rack(-31,z,[1]); rack(0,z,[-1,1]); rack(31,z,[-1]);
  }
  for(const x of [-32,-17,0,17,32]) lamp(x,-19.25);
  for(const x of [-32,0,32]) lamp(x,19.8);
  ground(0,-35,81,29,0x568360,-.015);
  stripe(-36,-24,36,-24,.08,white,-.011);
  stripe(-36,-45,36,-45,.08,white,-.011);
  stripe(-36,-24,-36,-45,.08,white,-.011);
  stripe(36,-24,36,-45,.08,white,-.011);
  for(const x of [-28,0,28]) {
    for(const q of [-3.1,3.1]) beam([x+q,0,-29],[x+q,2.2,-29],.043,white);
    beam([x-3.1,2.2,-29],[x+3.1,2.2,-29],.043,white);
  }
  fence(-39,-21,39,-21,3.6); fence(39,-21,39,12,3);
  box(16,1,-24,3.4,2,2.5,0xd2d1bd);
  for(const x of [10,13.6]) for(const z of [-25,-22]) beam([x,0,z],[x,2.15,z],.03,steel);
  const roof=[[10,2.15,-25],[13.6,2.15,-25],[13.6,2.15,-22],[10,2.15,-22]];
  for(let i=0;i<4;i++) tri(roof[i],[11.8,2.94,-23.5],roof[(i+1)%4],0xc96972,true);
  for(let i=0;i<7;i++) box(-29+i*3.5,.32,19,.95,.20,.38,0xaf7956);
  for(let i=0;i<50;i++) {
    const open=i<25, x=open?-69+i*5.6+(random()-.5)*3:(i%2?-1:1)*(39+random()*19);
    const z=open?-47-random()*12:-26+random()*58;
    tree(x,z,3.8+random()*5.4);
  }
  tree(-22,25,7.7); tree(17,25,6.9); tree(28,25,7.3);
  for(let i=0;i<7;i++) tower(21+i*8.5,-74-i*1.1,7.4,10,29+i*2+(i%2)*4,i%2?0xcfb9a5:0xd7c4ac);
  for(let i=0;i<5;i++) tower(-69+i*10,-78-i*1.2,8.2,10,15+(i%3)*5,0xbac1b2);
  const ridge=[2,12,19,26,28,38,44,38,49,53,47,59,45,38,33,29,25,17,10,4];
  const rows=ridge.map((h,i)=> {
    const x=-146+i*15;
    return [[x,-1,-109],[x+(random()-.5)*9,h*.55,-132+random()*9],[x,h,-164+random()*9],[x,1,-192]];
  });
  const rocks=[0x627c73,0x6c827a,0x6f887e,0x87938a,0x788b83];
  for(let i=0;i<rows.length-1;i++) for(let j=0;j<3;j++) {
    const a=rows[i], b=rows[i+1];
    tri(a[j],b[j],a[j+1],rocks[Math.floor(random()*rocks.length)],true);
    tri(a[j+1],b[j],b[j+1],rocks[Math.floor(random()*rocks.length)],true);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geo.computeVertexNormals();
  posArr.length = 0; colArr.length = 0; uvArr.length = 0;
  return geo;
}

function createCourtSurfaceTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f2f2f2';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6500; i++) {
    const x = (i * 97) % 256, y = (i * 53 + Math.floor(i / 256) * 19) % 256;
    const v = 228 + ((i * 29) % 28);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkyDome() {
  return new THREE.Mesh(
    new THREE.SphereGeometry(280, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        void main() {
          vec3 ray = normalize(vDir);
          vec3 horizon = vec3(0.86, 0.875, 0.81);
          vec3 zenith = vec3(0.35, 0.62, 0.79);
          vec3 col = mix(horizon, zenith, smoothstep(-0.04, 0.58, ray.y));
          float light = max(0.0, dot(ray, normalize(vec3(-0.48, 0.60, 0.35))));
          col = mix(col, vec3(1.0, 0.91, 0.72), pow(light, 24.0) * 0.22 + smoothstep(0.997, 0.999, light) * 0.72);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
}

function start() {
  const touch = matchMedia('(any-pointer: coarse)');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, touch.matches ? 1.25 : 1.75));
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.xr.enabled = true;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xdbe0cf, 45, 235);

  const camera = new THREE.PerspectiveCamera(45, Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight), 0.12, 600);
  const xrRig = new THREE.Group();
  xrRig.add(camera);
  scene.add(xrRig);

  // Real outdoor golden-daylight PBR lighting & soft shadows
  scene.add(new THREE.HemisphereLight(0xc8e4f8, 0x5c6d58, 0.95));
  const dirLight = new THREE.DirectionalLight(0xfff1d6, 2.05);
  dirLight.position.set(-28, 42, 22);
  dirLight.castShadow = true;
  const shadowSize = touch.matches ? 1024 : 2048;
  dirLight.shadow.mapSize.set(shadowSize, shadowSize);
  dirLight.shadow.bias = -0.0005;
  dirLight.shadow.normalBias = 0.03;
  dirLight.shadow.camera.near = 6;
  dirLight.shadow.camera.far = 115;
  dirLight.shadow.camera.left = -36;
  dirLight.shadow.camera.right = 16;
  dirLight.shadow.camera.top = 28;
  dirLight.shadow.camera.bottom = -14;
  scene.add(dirLight);
  const fillLight = new THREE.DirectionalLight(0x9ec4e8, 0.45);
  fillLight.position.set(24, 18, -16);
  scene.add(fillLight);

  scene.add(createSkyDome());

  const courtGeo = buildCourtGeometry();
  const courtMesh = new THREE.Mesh(
    courtGeo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: createCourtSurfaceTexture(),
      roughness: 0.84,
      metalness: 0.03,
      side: THREE.DoubleSide,
    })
  );
  courtMesh.castShadow = true;
  courtMesh.receiveShadow = true;
  scene.add(courtMesh);

  let mode = 'orbit', az = .30, elevation = .60, zoom = 59;
  const spawn = [-7, 1.68, 13.3];
  let player = [...spawn], yaw = 2.7, pitch = -.07;
  let session = null, previous = performance.now();
  const keys = new Set(), pointers = new Map(), buttons = new Map();

  const practice = createPractice(scene);
  practice.mocap.setStatusCallback(msg => { $('mocap-status').textContent = msg; });

  let activeShot = null;
  const cancelShot = () => { activeShot = null; practice.cancel(); };
  const joystick = $('joystick'), knob = $('knob');
  let stickId = null, stickF = 0, stickR = 0, dashHold = null;
  function resetStick() {
    stickId = null; stickF = stickR = 0;
    knob.style.transform = '';
  }
  function resetInput() {
    keys.clear(); buttons.clear(); pointers.clear();
    dashHold = null; resetStick(); cancelShot();
  }
  function moveStick(e) {
    if (e.pointerId !== stickId) return;
    const box = joystick.getBoundingClientRect(), radius = (box.width - knob.offsetWidth) / 2;
    const x = (e.clientX - box.left - box.width / 2) / radius;
    const y = (e.clientY - box.top - box.height / 2) / radius;
    const length = Math.hypot(x, y), bounded = Math.max(1, length);
    knob.style.transform = `translate(${x / bounded * radius}px,${y / bounded * radius}px)`;
    const amount = clamp((length - .13) / .87, 0, 1) / (length || 1);
    stickF = -y * amount; stickR = x * amount;
  }
  joystick.addEventListener('pointerdown', e => {
    if (e.button !== 0 || stickId !== null || mode !== 'practice' || session) return;
    e.preventDefault();
    stickId = e.pointerId;
    joystick.setPointerCapture(stickId);
    moveStick(e);
  });
  joystick.addEventListener('pointermove', moveStick);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) joystick.addEventListener(type, e => {
    if (e.pointerId === stickId) resetStick();
  });

  function applyOutfit() {
    const top = $('outfit-top').value, shorts = $('outfit-shorts').value;
    $('outfit').value = top === shorts ? top : 'custom';
    practice.setOutfit({ top, shorts, topColor: $('top-color').value, shortsColor: $('shorts-color').value });
  }
  $('outfit').addEventListener('change', () => {
    $('outfit-top').value = $('outfit-shorts').value = $('outfit').value;
    applyOutfit();
  });
  for (const piece of ['top', 'shorts']) {
    $('outfit-' + piece).addEventListener('change', applyOutfit);
    $(piece + '-color').addEventListener('input', () => { $('outfit-' + piece).value = 'yip2'; applyOutfit(); });
  }

  // Mocap / GLB / BVH controls
  async function handleMocapUpload(file, slot) {
    if (!file) return;
    $('mocap-status').textContent = `載入中：${file.name}…`;
    try {
      await practice.mocap.loadFile(file, slot);
      if (mode !== 'practice') setMode('practice');
    } catch (err) {
      console.error(err);
      $('mocap-status').textContent = `載入失敗：${err.message || err}`;
    }
  }
  $('mocap-model').addEventListener('change', e => handleMocapUpload(e.target.files[0], null));
  $('mocap-shot').addEventListener('change', e => handleMocapUpload(e.target.files[0], 'shot'));
  $('mocap-dribble').addEventListener('change', e => handleMocapUpload(e.target.files[0], 'dribble'));
  $('mocap-release').addEventListener('input', e => {
    const pct = Number(e.target.value);
    $('mocap-release-val').textContent = `${pct}%`;
    practice.mocap.setReleaseRatio(pct / 100);
  });
  $('mocap-speed').addEventListener('change', e => practice.mocap.setSpeed(Number(e.target.value)));
  $('mocap-reset').addEventListener('click', () => {
    practice.mocap.reset();
    $('mocap-model').value = $('mocap-shot').value = $('mocap-dribble').value = '';
  });

  // Drag & drop any .glb / .gltf / .bvh straight onto the court!
  window.addEventListener('dragover', e => {
    e.preventDefault();
    document.body.classList.add('drag-over');
  });
  window.addEventListener('dragleave', e => {
    if (e.relatedTarget === null) document.body.classList.remove('drag-over');
  });
  window.addEventListener('drop', e => {
    e.preventDefault();
    document.body.classList.remove('drag-over');
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    const slot = /drib|run|walk/.test(lower) ? 'dribble' : /shoot|shot|jump|curry|\.bvh$/.test(lower) ? 'shot' : null;
    handleMocapUpload(file, slot);
  });

  const sample = $('outfit-sample'), sampleContext = sample.getContext('2d', { willReadFrequently: true });
  let photoRequest = 0;
  function loadOutfitPhoto(source, temporary = false) {
    const request = ++photoRequest, image = new Image();
    sample.hidden = true;
    $('outfit-sample-status').textContent = '載入照片中…';
    image.onload = () => {
      if (temporary) URL.revokeObjectURL(source);
      if (request !== photoRequest) return;
      const ratio = Math.min(1, 1000 / Math.max(image.naturalWidth, image.naturalHeight));
      sample.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      sample.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      sampleContext.drawImage(image, 0, 0, sample.width, sample.height);
      sample.hidden = false;
      $('outfit-sample-status').textContent = '請點擊衣服或短褲上的顏色。';
    };
    image.onerror = () => {
      if (temporary) URL.revokeObjectURL(source);
      if (request === photoRequest) $('outfit-sample-status').textContent = '請用上方的檔案欄選擇 yip2.jpg。';
    };
    image.src = source;
  }
  $('outfit-photo').onclick = () => {
    resetInput();
    $('outfit-picker').showModal();
    if (photoRequest === 0 && location.protocol === 'file:') loadOutfitPhoto('charater/yip2.jpg');
  };
  $('outfit-file').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    loadOutfitPhoto(URL.createObjectURL(file), true);
  });
  sample.addEventListener('click', e => {
    const rect = sample.getBoundingClientRect();
    const x = clamp(Math.floor((e.clientX - rect.left) * sample.width / rect.width), 0, sample.width - 1);
    const y = clamp(Math.floor((e.clientY - rect.top) * sample.height / rect.height), 0, sample.height - 1);
    try {
      const pixel = sampleContext.getImageData(x, y, 1, 1).data;
      const piece = $('sample-piece').value;
      $(piece + '-color').value = '#' + Array.from(pixel.slice(0, 3), n => n.toString(16).padStart(2, '0')).join('');
      $('outfit-' + piece).value = 'yip2';
      applyOutfit();
      $('outfit-sample-status').textContent = piece === 'top' ? '已套用上衣顏色。' : '已套用短褲顏色。';
    } catch {
      sample.hidden = true;
      $('outfit-sample-status').textContent = '瀏覽器不允許直接從本機路徑取色；請用上方的檔案欄選擇 yip2.jpg。';
    }
  });

  const held = k => keys.has(k) || [...buttons.values()].includes(k);
  function updateHint() {
    $('hint').textContent = {
      orbit: '拖曳旋轉 · 滾輪或雙指縮放', walk: '拖曳轉頭 · WASD、方向鍵或螢幕按鈕移動',
      practice: touch.matches ? '搖桿移動 · A 按住蓄力，放開射波 · B 按住衝刺，近框點按上籃' : 'WASD／方向鍵移動 · Shift 衝刺 · 近框 E 上籃 · 右鍵蓄力投籃',
    }[mode];
  }
  function setMode(next) {
    resetInput(); mode = next;
    document.body.dataset.mode = mode;
    for (const id of ['walk', 'orbit', 'practice']) $(id).setAttribute('aria-pressed', String(id === mode));
    $('mode').textContent = { orbit: '01 / 全場視角', walk: '02 / 第一人稱', practice: '03 / 第三人稱練習' }[mode];
    updateHint();
    $('move').hidden = mode !== 'walk';
    $('practice-hud').hidden = mode !== 'practice';
    practice.setVisible(mode === 'practice');
  }
  $('orbit').onclick = () => setMode('orbit');
  $('walk').onclick = () => setMode('walk');
  $('practice').onclick = () => setMode('practice');
  $('references').addEventListener('click', resetInput);
  touch.addEventListener('change', () => { resetInput(); updateHint(); });
  setMode('practice');
  const walkDirection = () => [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];

  const rimProj = new THREE.Vector3();

  function renderFrame(time) {
    const delta = Math.min((time - previous) / 1000, .05);
    previous = time;

    if (!renderer.xr.isPresenting) {
      const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
      if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
        renderer.setSize(w, h, false);
      }
      camera.aspect = w / h;
      camera.fov = mode === 'orbit' ? 45 : mode === 'practice' ? 52 : 64;
      camera.near = mode === 'orbit' ? 0.5 : 0.12;
      camera.updateProjectionMatrix();

      let eye, target;
      if (mode === 'orbit') {
        const distance = zoom * Math.max(1, 1.30 / (w / Math.max(1, h)));
        eye = [distance * Math.sin(az) * Math.cos(elevation), distance * Math.sin(elevation), distance * Math.cos(az) * Math.cos(elevation)];
        target = [0, 0, 0];
      } else {
        const f = Number(held('KeyW') || held('ArrowUp')) - Number(held('KeyS') || held('ArrowDown'));
        const r = Number(held('KeyD') || held('ArrowRight')) - Number(held('KeyA') || held('ArrowLeft'));
        if (mode === 'practice') {
          const dash = held('ShiftLeft') || held('ShiftRight') || (dashHold !== null && time - dashHold.start >= 190);
          practice.update(time, delta, clamp(f + stickF,-1,1), clamp(r + stickR,-1,1), dash);
          ({ eye, target } = practice.camera(delta));
        } else {
          const step = delta * 5 / Math.max(1, Math.hypot(r, f));
          player[0] = clamp(player[0] + step * (f * Math.sin(yaw) - r * Math.cos(yaw)), -36, 36);
          player[2] = clamp(player[2] + step * (f * Math.cos(yaw) + r * Math.sin(yaw)), -20, 21);
          eye = player; target = add(eye, walkDirection());
        }
      }
      xrRig.position.set(0, 0, 0);
      camera.position.set(eye[0], eye[1], eye[2]);
      camera.lookAt(target[0], target[1], target[2]);
      camera.updateMatrixWorld();

      if (mode === 'practice') {
        rimProj.set(PRACTICE_RIM[0], PRACTICE_RIM[1] + .29, PRACTICE_RIM[2]).project(camera);
        const aim = $('aim');
        aim.hidden = rimProj.z > 1 || Math.abs(rimProj.x) > .93 || Math.abs(rimProj.y) > .93;
        if (!aim.hidden) {
          aim.style.left = `${50 * (rimProj.x + 1)}%`;
          aim.style.top = `${50 * (1 - rimProj.y)}%`;
        }
      }
    }

    renderer.render(scene, camera);
  }

  renderer.setAnimationLoop(renderFrame);

  function pinch() { const [a, b] = pointers.values(); return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  canvas.addEventListener('pointerdown', e => {
    if (mode === 'practice') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    const old = pointers.get(e.pointerId);
    if (!old) return;
    const before = pointers.size === 2 ? pinch() : 0;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2 && mode === 'orbit') {
      if (before > 0) zoom = clamp(zoom * before / Math.max(1, pinch()), 14, 100);
    } else if (pointers.size === 1) {
      const dx = e.clientX - old[0], dy = e.clientY - old[1];
      if (mode === 'orbit') { az -= dx * .007; elevation = clamp(elevation + dy * .006, .10, 1.46); }
      else { yaw -= dx * .004; pitch = clamp(pitch - dy * .004, -1.38, 1.38); }
    }
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, e => pointers.delete(e.pointerId));
  canvas.addEventListener('contextmenu', e => { if (mode === 'practice') e.preventDefault(); });
  canvas.addEventListener('mousedown', e => {
    if (e.button !== 2 || mode !== 'practice' || session || activeShot !== null) return;
    e.preventDefault();
    if (practice.begin(performance.now())) activeShot = 'mouse';
  });
  window.addEventListener('mouseup', e => {
    if (e.button === 2 && activeShot === 'mouse') { activeShot = null; practice.release(performance.now()); }
  });
  $('shoot').addEventListener('pointerdown', e => {
    if (e.button !== 0 || mode !== 'practice' || session || activeShot !== null || !practice.begin(performance.now())) return;
    e.preventDefault();
    activeShot = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
  });
  $('shoot').addEventListener('pointerup', e => {
    if (activeShot === e.pointerId) { activeShot = null; practice.release(performance.now()); }
  });
  for (const type of ['pointercancel', 'lostpointercapture']) $('shoot').addEventListener(type, e => {
    if (activeShot === e.pointerId) cancelShot();
  });
  canvas.addEventListener('wheel', e => {
    if (mode === 'orbit') { e.preventDefault(); zoom = clamp(zoom * Math.exp(clamp(e.deltaY * (e.deltaMode === 1 ? .025 : .0012), -.35, .35)), 14, 100); }
  }, { passive: false });
  window.addEventListener('keydown', e => {
    if ($('photos').open || $('outfit-picker').open || e.target.closest?.('select,input,textarea,summary')) return;
    if (mode === 'practice' && !session && e.code === 'KeyE') {
      e.preventDefault();
      if (!e.repeat) practice.tryLayup(performance.now());
    } else if ((mode !== 'orbit' && /^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(e.code)) ||
               (mode === 'practice' && /^Shift(Left|Right)$/.test(e.code))) {
      e.preventDefault(); keys.add(e.code);
    }
  });
  $('dash').addEventListener('pointerdown', e => {
    if (e.button !== 0 || mode !== 'practice' || session || dashHold !== null) return;
    e.preventDefault();
    dashHold = { id: e.pointerId, start: performance.now() };
    e.currentTarget.setPointerCapture(e.pointerId);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) $('dash').addEventListener(type, e => {
    if (dashHold?.id !== e.pointerId) return;
    const tap = performance.now() - dashHold.start < 190;
    dashHold = null;
    if (type === 'pointerup' && tap) practice.tryLayup(performance.now(), true);
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', resetInput);
  document.addEventListener('visibilitychange', () => { if (document.hidden) resetInput(); });
  for (const button of document.querySelectorAll('[data-key]')) {
    button.addEventListener('pointerdown', e => { buttons.set(e.pointerId, button.dataset.key); button.setPointerCapture(e.pointerId); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, e => buttons.delete(e.pointerId));
  }

  $('vr').onclick = async () => {
    if (!navigator.xr || !window.isSecureContext || location.protocol === 'file:') {
      notice('VR 需要支援 WebXR 的頭盔瀏覽器，並從 HTTPS 或本機 localhost 開啟。'); return;
    }
    let active;
    $('vr').disabled = true;
    try {
      active = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
      session = active;
      const startPos = mode === 'walk' ? player : spawn;
      xrRig.position.set(startPos[0], 0, startPos[2]);
      active.addEventListener('end', () => {
        if (session === active) session = null;
        xrRig.position.set(0, 0, 0);
        $('vr').disabled = false;
      }, { once: true });
      resetInput();
      await renderer.xr.setSession(active);
      notice('');
    } catch (error) {
      if (active) await active.end().catch(() => {});
      $('vr').disabled = false;
      notice('無法開啟 VR。請確認頭盔已連線，並使用支援 WebXR 的瀏覽器。');
      console.warn(error);
    }
  };
}

function notice(text) { $('notice').textContent = text; $('notice').hidden = !text; }
if (location.protocol === 'file:') {
  for (const link of document.querySelectorAll('[data-photo]')) {
    link.href = `background/${link.dataset.photo}`;
    link.querySelector('img').src = link.href;
  }
  $('references').hidden = false;
  $('references').onclick = () => $('photos').showModal();
}
try { start(); }
catch (error) {
  console.error(error);
  notice('無法啟動 3D。請在支援 WebGL 並啟用硬體加速的瀏覽器開啟。');
  for (const id of ['orbit', 'walk', 'practice', 'vr']) $(id).disabled = true;
}
