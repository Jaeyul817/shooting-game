import * as THREE from "three";
import { CAVE_ROUTES, blendCaveFloor } from "./cave-geometry.js";
import { createCaveProgress, interactCave } from "./cave-exploration.js";
import { createCombatState, createGuardianState, awakenGuardian, attackGuardian, damagePlayer as applyPlayerDamage, updateCombatTimers, updateGuardian } from "./combat-system.js";

const WORLD_SIZE = 2000;
const HALF = WORLD_SIZE / 2;
const GRID = 200;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9bc8d1);
scene.fog = new THREE.FogExp2(0x9bc8d1, 0.00048);

const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.1, 3200);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.querySelector("#game").prepend(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xd9efff, 0x526044, 2.0));
const sun = new THREE.DirectionalLight(0xfff0d7, 2.25);
sun.position.set(-420, 780, 500);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -1150;
sun.shadow.camera.right = 1150;
sun.shadow.camera.top = 1150;
sun.shadow.camera.bottom = -1150;
sun.shadow.normalBias = 0.035;
scene.add(sun);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = (x, z, cx, cz, sx, sz) => Math.exp(-(((x-cx)/sx)**2 + ((z-cz)/sz)**2));

function heightAt(x, z) {
  let h = 62;
  h += 42 * gauss(x,z,0,780,430,300);       // ancient northern rise
  h += 38 * gauss(x,z,-660,260,360,430);   // wolf forest ridge
  h += 26 * gauss(x,z,610,350,420,340);    // lake highland
  h += 32 * gauss(x,z,650,-470,420,390);   // canyon rim
  h += 18 * gauss(x,z,-560,-410,330,360);  // cave ridge
  h += 12 * Math.sin(x * 0.006) * Math.cos(z * 0.005);
  h += 7 * Math.sin((x + z) * 0.012) * Math.cos(z * 0.009);
  // Low-amplitude terrain detail prevents the broad regions from looking perfectly smooth.
  h += 1.8 * Math.sin(x * 0.034) * Math.cos(z * 0.031);
  h += 1.1 * Math.sin((x - z) * 0.061);
  // broad central valley
  h -= 16 * gauss(x,z,0,120,540,480);
  // lake basin
  h -= 28 * gauss(x,z,650,300,245,190);
  // giant canyon: broad depressed floor with steep shoulders
  const dx = (x - 650) / 330;
  const dz = (z + 500) / 265;
  const r = Math.sqrt(dx*dx + dz*dz);
  h -= 105 * (1 - smooth(0.72, 1.2, r));
  h += 15 * Math.sin(x * 0.018) * Math.sin(z * 0.015) * smooth(0.75, 1.3, r);
  // town plateau
  h += 5 * gauss(x,z,0,-750,260,220);
  // Carve a sloped entrance, a central chamber and three connected underground routes.
  h=blendCaveFloor(h,x,z);
  return h;
}

let terrainMesh=null;
const caveCollisionMeshes=[];
const caveInteractables=[];
const caveProgress=createCaveProgress();
let combatState=createCombatState();
let guardianState=createGuardianState();
let ancientGate=null;
let innerVaultMesh=null;
let guardianMesh=null;
let guardianTelegraph=null;
let guardianMessage="고대 수호자의 핵을 조사하면 봉인이 깨어납니다.";
let playerRespawnTimer=0;
function makeTerrain() {
  const positions = [];
  const colors = [];
  const indices = [];
  const color = new THREE.Color();
  for (let iz = 0; iz <= GRID; iz++) {
    const z = -HALF + WORLD_SIZE * iz / GRID;
    for (let ix = 0; ix <= GRID; ix++) {
      const x = -HALF + WORLD_SIZE * ix / GRID;
      const y = heightAt(x,z);
      positions.push(x,y,z);
      const slopeNoise = Math.sin(x*.018 + z*.013) * .035;
      if (y < 12) color.set(0x766b54);
      else if (y > 145) color.set(0x667b58);
      else if (x > 300 && z > 30 && z < 570) color.set(0x82956a);
      else color.set(0x71965e);
      color.offsetHSL(0, 0, slopeNoise);
      colors.push(color.r,color.g,color.b);
    }
  }
  for (let iz = 0; iz < GRID; iz++) {
    for (let ix = 0; ix < GRID; ix++) {
      const a = iz * (GRID+1) + ix;
      const b = a + 1;
      const c = a + GRID + 1;
      const d = c + 1;
      indices.push(a,c,b,b,c,d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors:true, roughness:1 }));
  mesh.receiveShadow = true;
  terrainMesh=mesh;
  scene.add(mesh);
}
makeTerrain();

function addLabel(text, x, z, color = "#f4f3dc") {
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "rgba(14,31,27,.72)";
  ctx.strokeStyle = "rgba(236,238,210,.7)";
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(8,8,496,112,22); ctx.fill(); ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = "bold 42px sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text,256,64);
  const tex = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map:tex, transparent:true, depthTest:false }));
  sprite.position.set(x, heightAt(x,z)+48, z);
  sprite.scale.set(100,25,1);
  scene.add(sprite);
  return sprite;
}

function addPath(points, radius=3) {
  const curvePoints = points.map(([x,z]) => new THREE.Vector3(x,heightAt(x,z)+1.1,z));
  const curve = new THREE.CatmullRomCurve3(curvePoints);
  const mesh = new THREE.Mesh(
    new THREE.TubeGeometry(curve, Math.max(24,points.length*12), radius, 6, false),
    new THREE.MeshStandardMaterial({ color:0x9b8967, roughness:1 })
  );
  mesh.receiveShadow = true;
  scene.add(mesh);
}

const treeInstances = [];
let seed = 41827;
function rand() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function scatterForest(cx,cz,rx,rz,count,avoidLake=false) {
  for(let i=0;i<count;i++) {
    const x = cx + (rand()*2-1)*rx;
    const z = cz + (rand()*2-1)*rz;
    if (x < -HALF+15 || x > HALF-15 || z < -HALF+15 || z > HALF-15) continue;
    if (avoidLake && Math.hypot((x-650)/245,(z-300)/190)<1.05) continue;
    if (Math.hypot((x-650)/330,(z+500)/265)<1.04) continue;
    if (Math.hypot(x/190,(z+750)/150)<1.15) continue;
    treeInstances.push({x,z,scale:0.7+rand()*0.7,rotation:rand()*Math.PI*2});
  }
}
function buildForestInstances() {
  const greens=[0x315b3d,0x3d7045,0x527c49];
  const trunkGeo=new THREE.CylinderGeometry(1.2,2,12,7);
  trunkGeo.translate(0,6,0);
  const trunkMesh=new THREE.InstancedMesh(trunkGeo,new THREE.MeshStandardMaterial({color:0x59402c,roughness:1}),treeInstances.length);
  const crownMeshes=greens.map((green,i)=>{
    const geo=new THREE.ConeGeometry(8-i*1.2,13,7);
    geo.translate(0,13+i*5,0);
    return new THREE.InstancedMesh(geo,new THREE.MeshStandardMaterial({color:green,roughness:1}),treeInstances.length);
  });
  const dummy=new THREE.Object3D();
  treeInstances.forEach((tree,index)=>{
    dummy.position.set(tree.x,heightAt(tree.x,tree.z),tree.z);
    dummy.rotation.set(0,tree.rotation,0);
    dummy.scale.setScalar(tree.scale);
    dummy.updateMatrix();
    trunkMesh.setMatrixAt(index,dummy.matrix);
    crownMeshes.forEach(mesh=>mesh.setMatrixAt(index,dummy.matrix));
  });
  trunkMesh.castShadow=true;
  trunkMesh.receiveShadow=true;
  scene.add(trunkMesh);
  crownMeshes.forEach(mesh=>{mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);});
}
scatterForest(-660,280,310,390,210);
scatterForest(-250,760,250,180,55);
scatterForest(50,-100,180,260,35);
scatterForest(820,600,150,180,45);
buildForestInstances();

function addRock(x,z,s=1,color=0x77786b) {
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s*5,0),new THREE.MeshStandardMaterial({color,roughness:1}));
  rock.position.set(x,heightAt(x,z)+s*2,z);
  rock.scale.set(1.3,0.8,1);
  rock.rotation.set(rand(),rand(),rand());
  rock.castShadow=true; rock.receiveShadow=true; scene.add(rock);
}
for(let i=0;i<75;i++) {
  const x = 650+(rand()*2-1)*280, z=-500+(rand()*2-1)*220;
  addRock(x,z,0.6+rand()*1.5,0x77786b);
}

const waterAnimations = [];
const waterfallAnimations = [];
const mistAnimations = [];

function addWater() {
  const waterGeometry = new THREE.CircleGeometry(205,72);
  const waterBase = waterGeometry.attributes.position.array.slice();
  const water = new THREE.Mesh(
    waterGeometry,
    new THREE.MeshStandardMaterial({color:0x4fabb8,roughness:.22,metalness:.12,transparent:true,opacity:.86})
  );
  water.rotation.x=-Math.PI/2;
  water.position.set(650, heightAt(650,300)+9, 300);
  water.receiveShadow=true;
  scene.add(water);
  waterAnimations.push({geometry:waterGeometry,base:waterBase});

  const ring = new THREE.Mesh(new THREE.TorusGeometry(208,3,8,96),new THREE.MeshStandardMaterial({color:0xb7d9c9,roughness:.7}));
  ring.rotation.x=Math.PI/2; ring.position.copy(water.position); ring.position.y+=.3; scene.add(ring);

  // Subdivided curtain: vertex motion gives the waterfall a flowing surface.
  const fallGeometry = new THREE.PlaneGeometry(76,58,18,24);
  const fallBase = fallGeometry.attributes.position.array.slice();
  const fallMaterial = new THREE.MeshStandardMaterial({color:0x9be5e7,transparent:true,opacity:.72,roughness:.18,side:THREE.DoubleSide});
  const fall = new THREE.Mesh(fallGeometry,fallMaterial);
  fall.position.set(650, heightAt(650,300)-20, 90);
  fall.rotation.y=Math.PI;
  scene.add(fall);
  waterfallAnimations.push({geometry:fallGeometry,base:fallBase,material:fallMaterial});

  for(let i=0;i<14;i++) {
    const mist = new THREE.Mesh(new THREE.SphereGeometry(3+rand()*5,8,6),new THREE.MeshBasicMaterial({color:0xc5eeee,transparent:true,opacity:.24}));
    const baseX=650+(rand()-.5)*65;
    const baseY=heightAt(650,300)-48+rand()*15;
    const baseZ=75+rand()*35;
    mist.position.set(baseX,baseY,baseZ);
    scene.add(mist);
    mistAnimations.push({mesh:mist,x:baseX,y:baseY,z:baseZ,phase:rand()*Math.PI*2,speed:.45+rand()*.45});
  }
}
addWater();

function animateWater(time) {
  for(const item of waterAnimations) {
    const p=item.geometry.attributes.position;
    for(let i=0;i<p.count;i++) {
      const x=item.base[i*3], y=item.base[i*3+1];
      p.setZ(i,Math.sin(x*.045+time*1.25)*.42+Math.cos(y*.038-time*.9)*.28);
    }
    p.needsUpdate=true;
    item.geometry.computeVertexNormals();
  }
  for(const item of waterfallAnimations) {
    const p=item.geometry.attributes.position;
    for(let i=0;i<p.count;i++) {
      const x=item.base[i*3], y=item.base[i*3+1];
      p.setZ(i,item.base[i*3+2]+Math.sin(x*.16+time*3.2+y*.07)*.65);
    }
    p.needsUpdate=true;
    item.geometry.computeVertexNormals();
    item.material.opacity=.66+Math.sin(time*2.1)*.045;
  }
  for(const item of mistAnimations) {
    const rise=(time*item.speed+item.phase)%(15);
    item.mesh.position.set(item.x+Math.sin(time+item.phase)*2,item.y+rise,item.z+Math.cos(time*.8+item.phase)*2);
    item.mesh.material.opacity=.08+Math.sin((rise/15)*Math.PI)*.2;
  }
}

function addRuins() {
  const stone = new THREE.MeshStandardMaterial({color:0x9a9b85,roughness:1});
  for(let i=0;i<8;i++) {
    const angle=i*Math.PI/4;
    const x=Math.cos(angle)*55, z=800+Math.sin(angle)*55;
    const pillar=new THREE.Mesh(new THREE.CylinderGeometry(5,6,27,8),stone);
    pillar.position.set(x,heightAt(x,z)+13.5,z); pillar.castShadow=true; scene.add(pillar);
    const cap=new THREE.Mesh(new THREE.BoxGeometry(15,4,15),stone);
    cap.position.set(x,heightAt(x,z)+28,z); scene.add(cap);
  }
  const floor=new THREE.Mesh(new THREE.CylinderGeometry(78,78,3,12),stone);
  floor.position.set(0,heightAt(0,800)+1,800); floor.receiveShadow=true; scene.add(floor);
}

function addVillage() {
  const stone = new THREE.MeshStandardMaterial({color:0x9a927d,roughness:1});
  const wood = new THREE.MeshStandardMaterial({color:0x78563a,roughness:1});
  const roof = new THREE.MeshStandardMaterial({color:0x75433a,roughness:1});
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(52,40),stone);
  plaza.rotation.x=-Math.PI/2; plaza.position.set(0,heightAt(0,-750)+.5,-750); scene.add(plaza);
  const fountain = new THREE.Mesh(new THREE.CylinderGeometry(10,12,3,16),new THREE.MeshStandardMaterial({color:0xb5c0b5}));
  fountain.position.set(0,heightAt(0,-750)+2,-750); scene.add(fountain);
  const positions=[[-75,-690],[-105,-790],[70,-680],[105,-785],[-70,-850],[70,-860],[-145,-710],[145,-720]];
  positions.forEach(([x,z],i)=>{
    const baseY=heightAt(x,z);
    const w=24+(i%3)*5, d=20+(i%2)*6, h=13+(i%3)*2;
    const body=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),wood);
    body.position.set(x,baseY+h/2,z); body.castShadow=true; body.receiveShadow=true; scene.add(body);
    const r=new THREE.Mesh(new THREE.ConeGeometry(w*.78,12,4),roof);
    r.position.set(x,baseY+h+6,z); r.rotation.y=Math.PI/4; r.castShadow=true; scene.add(r);
  });
  // Guild: larger multi-storey landmark on the north side of the plaza.
  const guild=new THREE.Mesh(new THREE.BoxGeometry(48,34,38),new THREE.MeshStandardMaterial({color:0x8d7657,roughness:.95}));
  guild.position.set(0,heightAt(0,-665)+17,-665); guild.castShadow=true; scene.add(guild);
  const guildRoof=new THREE.Mesh(new THREE.ConeGeometry(34,17,4),roof);
  guildRoof.position.set(0,heightAt(0,-665)+42,-665); guildRoof.rotation.y=Math.PI/4; scene.add(guildRoof);
}

function addCaveEntrance() {
  const x=-550,z=-400,y=heightAt(x,z);
  const rockMat=new THREE.MeshStandardMaterial({color:0x555c50,roughness:1});
  const arch=new THREE.Mesh(new THREE.TorusGeometry(18,5,8,18,Math.PI),rockMat);
  const entranceFacing=Math.atan2(15,30);
  arch.position.set(x,y+5,z); arch.rotation.set(0,entranceFacing,Math.PI); arch.scale.set(1.5,1,1); arch.castShadow=true; scene.add(arch);
  const dark=new THREE.Mesh(new THREE.CircleGeometry(16,24),new THREE.MeshBasicMaterial({color:0x101718}));
  dark.position.set(x,y+3,z); dark.rotation.y=entranceFacing; dark.scale.set(1.5,1,1); scene.add(dark);
  const marker=new THREE.Mesh(new THREE.TorusGeometry(25,1.1,8,48),new THREE.MeshBasicMaterial({color:0x79c9c0,transparent:true,opacity:.78}));
  marker.rotation.x=Math.PI/2; marker.position.set(x,y+1,z); scene.add(marker);
}
function addCaveNetwork() {
  const rock=new THREE.MeshStandardMaterial({color:0x4b514b,roughness:1,side:THREE.DoubleSide});
  const darkRock=new THREE.MeshStandardMaterial({color:0x303b39,roughness:1,side:THREE.DoubleSide});
  const crystalMat=new THREE.MeshStandardMaterial({color:0x75d6d0,emissive:0x164d50,emissiveIntensity:1.15,roughness:.28,metalness:.18});
  const supportMat=new THREE.MeshStandardMaterial({color:0x67513b,roughness:1});
  for(const route of CAVE_ROUTES) {
    const curve=new THREE.CatmullRomCurve3(route.points.map(([x,z])=>new THREE.Vector3(x,heightAt(x,z)+.2,z)));
    const samples=Math.max(32,route.points.length*18);
    const positions=[],indices=[];
    const segments=16;
    for(let i=0;i<=samples;i++) {
      const t=i/samples;
      const point=curve.getPoint(t);
      const tangent=curve.getTangent(t).setY(0).normalize();
      const side=new THREE.Vector3(tangent.z,0,-tangent.x).normalize();
      const floor=heightAt(point.x,point.z);
      for(let j=0;j<=segments;j++) {
        const angle=Math.PI*j/segments;
        const radius=18+Math.sin(t*Math.PI*3)*1.4;
        const lateral=Math.cos(angle)*radius;
        const vertical=Math.sin(angle)*16.5;
        const p=point.clone().addScaledVector(side,lateral);
        positions.push(p.x,floor+vertical+1.2,p.z);
        if(i<samples && j<segments) {
          const a=i*(segments+1)+j,b=a+segments+1;
          indices.push(a,b,a+1,a+1,b,b+1);
        }
      }
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
    geo.setIndex(indices);geo.computeVertexNormals();
    const roof=new THREE.Mesh(geo,route.name==="main"?rock:darkRock);
    roof.castShadow=true;roof.receiveShadow=true;scene.add(roof);caveCollisionMeshes.push(roof);

    // Timber braces are sparse landmarks, not a continuous tunnel cage.
    const braceCount=Math.max(2,Math.floor(curve.getLength()/58));
    for(let i=1;i<braceCount;i++) {
      const p=curve.getPoint(i/braceCount);
      const y=heightAt(p.x,p.z);
      const tangent=curve.getTangent(i/braceCount).setY(0).normalize();
      const brace=new THREE.Mesh(new THREE.TorusGeometry(16.8,.8,6,24),supportMat);
      brace.position.set(p.x,y+1.4,p.z);
      brace.rotation.y=Math.atan2(tangent.x,tangent.z);
      brace.scale.set(1,1.02,1);
      scene.add(brace);
    }
  }

  // The junction is deliberately wider than the passages so the route split reads clearly.
  const chamberFloor=new THREE.Mesh(new THREE.CircleGeometry(52,48),new THREE.MeshStandardMaterial({color:0x555b50,roughness:1}));
  chamberFloor.rotation.x=-Math.PI/2;
  chamberFloor.position.set(-455,heightAt(-455,-520)+.25,-520);
  scene.add(chamberFloor);
  const chamberCeiling=new THREE.Mesh(
    new THREE.SphereGeometry(52,40,20,0,Math.PI*2,0,Math.PI/2),
    new THREE.MeshStandardMaterial({color:0x3e4843,roughness:1,side:THREE.DoubleSide})
  );
  chamberCeiling.position.set(-455,heightAt(-455,-520)+1.2,-520);
  chamberCeiling.scale.y=.46;
  chamberCeiling.receiveShadow=true;
  scene.add(chamberCeiling);caveCollisionMeshes.push(chamberCeiling);

  const crystalSpots=[[-500,-485],[-465,-535],[-420,-510],[-385,-565],[-485,-600],[-320,-625]];
  crystalSpots.forEach(([x,z],i)=>{
    const height=3+(i%3)*2;
    const crystal=new THREE.Mesh(new THREE.OctahedronGeometry(3.2+(i%2),1),crystalMat);
    crystal.position.set(x,heightAt(x,z)+height,z);
    crystal.scale.set(.8,1.2,.8);
    crystal.rotation.set(.15*i,.4*i,.08*i);
    crystal.castShadow=true;scene.add(crystal);
    caveInteractables.push({type:"relic",mesh:crystal,position:crystal.position,label:"마력 파편"});
    const light=new THREE.PointLight(0x68d9d2,1.15,52,2);
    light.position.copy(crystal.position);scene.add(light);
  });

  // A small underground pool marks the end of the eastern branch.
  const pool=new THREE.Mesh(new THREE.CircleGeometry(17,36),new THREE.MeshStandardMaterial({color:0x347f88,roughness:.2,metalness:.12,transparent:true,opacity:.88}));
  pool.rotation.x=-Math.PI/2;
  pool.position.set(-300,heightAt(-300,-665)+.6,-665);
  scene.add(pool);
  caveInteractables.push({type:"spring",mesh:pool,position:pool.position,label:"지하 샘"});
  const poolRing=new THREE.Mesh(new THREE.TorusGeometry(17,.65,7,40),new THREE.MeshStandardMaterial({color:0x8bd8d1,roughness:.3}));
  poolRing.rotation.x=Math.PI/2;poolRing.position.copy(pool.position);poolRing.position.y+=.2;scene.add(poolRing);

  // West branch: abandoned mine rails, sleepers, a parked ore cart and a timber portal.
  const mineRoute=CAVE_ROUTES.find(route=>route.name==="west-branch");
  const mineCurve=new THREE.CatmullRomCurve3(mineRoute.points.map(([x,z])=>new THREE.Vector3(x,heightAt(x,z)+.6,z)));
  const railMat=new THREE.MeshStandardMaterial({color:0x514b40,metalness:.72,roughness:.38});
  const timberMat=new THREE.MeshStandardMaterial({color:0x60452f,roughness:1});
  for(const offset of [-1.5,1.5]){
    const railPoints=[];
    for(let i=0;i<=32;i++){
      const t=i/32,p=mineCurve.getPoint(t),tan=mineCurve.getTangent(t).setY(0).normalize();
      const side=new THREE.Vector3(tan.z,0,-tan.x);
      railPoints.push(p.addScaledVector(side,offset));
    }
    const railCurve=new THREE.CatmullRomCurve3(railPoints);
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(railCurve,72,.32,6,false),railMat));
  }
  for(let i=1;i<15;i++){
    const t=i/15,p=mineCurve.getPoint(t),tan=mineCurve.getTangent(t).setY(0).normalize();
    const sleeper=new THREE.Mesh(new THREE.BoxGeometry(5.4,.8,2.2),timberMat);
    sleeper.position.set(p.x,heightAt(p.x,p.z)+.7,p.z);
    sleeper.rotation.y=Math.atan2(tan.x,tan.z);
    scene.add(sleeper);
  }
  const cartPoint=mineCurve.getPoint(.78);
  const cart=new THREE.Group();
  const cartBody=new THREE.Mesh(new THREE.BoxGeometry(7,4.5,5.5),new THREE.MeshStandardMaterial({color:0x6b5842,roughness:.85}));
  cartBody.position.y=4.1;cart.add(cartBody);
  const cartLoad=new THREE.Mesh(new THREE.DodecahedronGeometry(2.5,0),new THREE.MeshStandardMaterial({color:0x647e79,metalness:.55,roughness:.32}));
  cartLoad.position.set(0,7,0);cart.add(cartLoad);
  for(const x of [-3.3,3.3])for(const z of [-2.1,2.1]){
    const wheel=new THREE.Mesh(new THREE.CylinderGeometry(1.25,1.25,.8,12),railMat);
    wheel.rotation.z=Math.PI/2;wheel.position.set(x,1.4,z);cart.add(wheel);
  }
  cart.position.set(cartPoint.x,heightAt(cartPoint.x,cartPoint.z),cartPoint.z);
  caveInteractables.push({type:"mine-cache",mesh:cart,position:cart.position,label:"광석 보관함"});
  cart.rotation.y=Math.atan2(mineCurve.getTangent(.78).x,mineCurve.getTangent(.78).z);
  scene.add(cart);
  const mineEnd=mineRoute.points[mineRoute.points.length-1];
  const mineY=heightAt(mineEnd[0],mineEnd[1]);
  for(const x of [-7,7]){
    const post=new THREE.Mesh(new THREE.BoxGeometry(1.6,13,1.6),timberMat);
    post.position.set(mineEnd[0]+x,mineY+6.5,mineEnd[1]);scene.add(post);
  }
  const mineLintel=new THREE.Mesh(new THREE.BoxGeometry(16,1.8,2),timberMat);
  mineLintel.position.set(mineEnd[0],mineY+13,mineEnd[1]);scene.add(mineLintel);

  // Main passage: a wider deep cavern with an ancient sealed gate.
  const deepX=-405,deepZ=-560,deepY=heightAt(deepX,deepZ);
  const deepFloor=new THREE.Mesh(new THREE.CircleGeometry(44,48),new THREE.MeshStandardMaterial({color:0x4a514b,roughness:1}));
  deepFloor.rotation.x=-Math.PI/2;deepFloor.position.set(deepX,deepY+.25,deepZ);scene.add(deepFloor);
  const deepCeiling=new THREE.Mesh(
    new THREE.SphereGeometry(44,40,20,0,Math.PI*2,0,Math.PI/2),
    new THREE.MeshStandardMaterial({color:0x303b38,roughness:1,side:THREE.DoubleSide})
  );
  deepCeiling.position.set(deepX,deepY+1.2,deepZ);deepCeiling.scale.y=.55;
  deepCeiling.receiveShadow=true;scene.add(deepCeiling);caveCollisionMeshes.push(deepCeiling);
  const gateMat=new THREE.MeshStandardMaterial({color:0x343d3b,metalness:.48,roughness:.62});
  const gate=new THREE.Mesh(new THREE.BoxGeometry(25,27,2),gateMat);
  gate.position.set(deepX,deepY+14,-590);scene.add(gate);
  ancientGate=gate;
  caveInteractables.push({type:"gate",mesh:gate,position:gate.position,label:"고대 봉인문"});
  const gateFrame=new THREE.Mesh(new THREE.TorusGeometry(15,1.8,8,36),new THREE.MeshStandardMaterial({color:0x88734c,metalness:.65,roughness:.4}));
  gateFrame.position.set(deepX,deepY+14,-592);scene.add(gateFrame);
  const gateRune=new THREE.PointLight(0xd5a85b,1.8,58,2);
  gateRune.position.set(deepX,deepY+18,-582);scene.add(gateRune);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4,x=deepX+Math.cos(a)*32,z=deepZ+Math.sin(a)*32;
    const spike=new THREE.Mesh(new THREE.ConeGeometry(3.2+(i%3),8+(i%2)*4,6),rock);
    spike.position.set(x,heightAt(x,z)+4,z);spike.rotation.z=Math.cos(a)*.18;spike.rotation.x=Math.sin(a)*.18;scene.add(spike);
  }

  // Inner sanctum beyond the sealed gate: a circular puzzle chamber.
  const sanctumX=-475,sanctumZ=-675,sanctumY=heightAt(sanctumX,sanctumZ);
  const sanctumFloor=new THREE.Mesh(new THREE.CircleGeometry(50,56),new THREE.MeshStandardMaterial({color:0x55534a,roughness:.92,metalness:.12}));
  sanctumFloor.rotation.x=-Math.PI/2;
  sanctumFloor.position.set(sanctumX,sanctumY+.35,sanctumZ);
  sanctumFloor.receiveShadow=true;scene.add(sanctumFloor);
  const sanctumCeiling=new THREE.Mesh(
    new THREE.SphereGeometry(50,40,20,0,Math.PI*2,0,Math.PI/2),
    new THREE.MeshStandardMaterial({color:0x343b38,roughness:1,side:THREE.DoubleSide})
  );
  sanctumCeiling.position.set(sanctumX,sanctumY+1.2,sanctumZ);
  sanctumCeiling.scale.y=.52;sanctumCeiling.receiveShadow=true;
  scene.add(sanctumCeiling);caveCollisionMeshes.push(sanctumCeiling);

  const sanctumStone=new THREE.MeshStandardMaterial({color:0x777565,roughness:.88});
  const sanctumGold=new THREE.MeshStandardMaterial({color:0x9a8050,metalness:.62,roughness:.38});
  for(let i=0;i<8;i++){
    const angle=i*Math.PI/4;
    const x=sanctumX+Math.cos(angle)*42,z=sanctumZ+Math.sin(angle)*42;
    const pillar=new THREE.Mesh(new THREE.CylinderGeometry(2.8,3.6,17,8),sanctumStone);
    pillar.position.set(x,sanctumY+8.5,z);pillar.castShadow=true;scene.add(pillar);
    const capital=new THREE.Mesh(new THREE.BoxGeometry(8,2,8),sanctumGold);
    capital.position.set(x,sanctumY+17.5,z);scene.add(capital);
  }

  const pylonSpots=[
    {id:"north",x:-475,z:-638},
    {id:"southwest",x:-510,z:-697},
    {id:"southeast",x:-440,z:-697}
  ];
  for(const spot of pylonSpots){
    const pylon=new THREE.Group();
    const base=new THREE.Mesh(new THREE.CylinderGeometry(5.2,6.5,2.2,8),sanctumGold);
    base.position.y=1.1;pylon.add(base);
    const shaft=new THREE.Mesh(new THREE.BoxGeometry(4.2,11,4.2),sanctumStone);
    shaft.position.y=7.2;pylon.add(shaft);
    const rune=new THREE.Mesh(new THREE.OctahedronGeometry(2.8,1),new THREE.MeshStandardMaterial({color:0x72bcb4,emissive:0x143b3a,emissiveIntensity:.35,metalness:.35,roughness:.25}));
    rune.position.y=14.2;pylon.add(rune);
    pylon.position.set(spot.x,heightAt(spot.x,spot.z),spot.z);
    pylon.traverse(object=>{if(object.isMesh)object.castShadow=true;});
    scene.add(pylon);
    caveInteractables.push({type:"pylon",id:spot.id,mesh:pylon,position:pylon.position,label:"고대 장치"});
  }

  const vaultBase=new THREE.Mesh(new THREE.CylinderGeometry(11,13,4,12),sanctumGold);
  vaultBase.position.set(sanctumX,sanctumY+2,sanctumZ);scene.add(vaultBase);
  innerVaultMesh=new THREE.Group();
  const vaultCore=new THREE.Mesh(new THREE.IcosahedronGeometry(5.5,1),new THREE.MeshStandardMaterial({color:0x9b8050,emissive:0x33210b,emissiveIntensity:.5,metalness:.55,roughness:.24}));
  vaultCore.position.set(0,0,0);
  const vaultRing=new THREE.Mesh(new THREE.TorusGeometry(8,.7,8,48),sanctumGold);
  vaultRing.position.set(0,0,0);vaultRing.rotation.x=Math.PI/2;
  innerVaultMesh.position.set(sanctumX,sanctumY+10,sanctumZ);
  innerVaultMesh.add(vaultCore,vaultRing);scene.add(innerVaultMesh);
  caveInteractables.push({type:"vault",mesh:innerVaultMesh,position:innerVaultMesh.position,label:"중앙 제단"});

  // Ancient guardian: dormant until the three pylons release the central seal.
  guardianMesh=new THREE.Group();
  const guardianStone=new THREE.MeshStandardMaterial({color:0x59645e,roughness:.72,metalness:.28});
  const guardianGold=new THREE.MeshStandardMaterial({color:0xb28a4e,roughness:.38,metalness:.68,emissive:0x241707,emissiveIntensity:.55});
  const guardianCoreMat=new THREE.MeshStandardMaterial({color:0x8ce8dc,emissive:0x267d78,emissiveIntensity:1.6,metalness:.45,roughness:.2});
  const torso=new THREE.Mesh(new THREE.BoxGeometry(11,13,6),guardianStone);
  torso.position.y=13;guardianMesh.add(torso);
  const chest=new THREE.Mesh(new THREE.OctahedronGeometry(3.2,1),guardianCoreMat);
  chest.position.set(0,14,3.5);guardianMesh.add(chest);
  const head=new THREE.Mesh(new THREE.IcosahedronGeometry(4.2,1),guardianStone);
  head.position.y=23;guardianMesh.add(head);
  const crown=new THREE.Mesh(new THREE.ConeGeometry(3.4,8,6),guardianGold);
  crown.position.y=29;guardianMesh.add(crown);
  for(const side of [-1,1]){
    const shoulder=new THREE.Mesh(new THREE.SphereGeometry(4.1,10,8),guardianGold);
    shoulder.position.set(side*8,18,0);guardianMesh.add(shoulder);
    const arm=new THREE.Mesh(new THREE.BoxGeometry(4.2,11,4.2),guardianStone);
    arm.position.set(side*10,10,0);arm.rotation.z=side*.12;guardianMesh.add(arm);
    const fist=new THREE.Mesh(new THREE.DodecahedronGeometry(3.4,1),guardianGold);
    fist.position.set(side*10,3,0);guardianMesh.add(fist);
    const leg=new THREE.Mesh(new THREE.BoxGeometry(4.5,8,5),guardianStone);
    leg.position.set(side*3.4,3,0);guardianMesh.add(leg);
  }
  for(let i=0;i<4;i++){
    const shard=new THREE.Mesh(new THREE.OctahedronGeometry(2.1,0),guardianCoreMat);
    const angle=i*Math.PI/2;
    shard.position.set(Math.cos(angle)*7,25+Math.sin(angle)*2,Math.sin(angle)*7);
    guardianMesh.add(shard);
  }
  guardianMesh.position.set(sanctumX,sanctumY,sanctumZ);
  guardianMesh.scale.setScalar(.78);
  guardianMesh.visible=false;
  guardianMesh.traverse(object=>{if(object.isMesh)object.castShadow=true;});
  scene.add(guardianMesh);

  guardianTelegraph=new THREE.Group();
  const warningDisc=new THREE.Mesh(new THREE.CircleGeometry(1,48),new THREE.MeshBasicMaterial({color:0xff765d,transparent:true,opacity:.2,depthWrite:false}));
  warningDisc.rotation.x=-Math.PI/2;
  const warningRing=new THREE.Mesh(new THREE.TorusGeometry(1,.45,8,48),new THREE.MeshBasicMaterial({color:0xffa06e,transparent:true,opacity:.95}));
  warningRing.rotation.x=Math.PI/2;
  guardianTelegraph.add(warningDisc,warningRing);
  guardianTelegraph.visible=false;
  scene.add(guardianTelegraph);

  const sanctumLight=new THREE.PointLight(0x68bdb3,1.1,95,2);
  sanctumLight.position.set(sanctumX,sanctumY+18,sanctumZ);scene.add(sanctumLight);

  const junctionLabel=addLabel("수정 분기점",-455,-520,"#b5fff1");
  junctionLabel.position.y=heightAt(-455,-520)+12;
  const springLabel=addLabel("지하 샘",-300,-665,"#b5fff1");
  springLabel.position.y=heightAt(-300,-665)+12;
  const mineLabel=addLabel("폐광",-515,-635,"#e7d3a8");
  mineLabel.position.y=heightAt(-515,-635)+17;
  const deepLabel=addLabel("심층 유적",-405,-560,"#f2d59a");
  deepLabel.position.y=heightAt(-405,-560)+18;
  const sanctumLabel=addLabel("고대 제단",-475,-675,"#f2d59a");
  sanctumLabel.position.y=heightAt(-475,-675)+16;
}

function addCanyonFloor() {
  // A pale winding river marks the lowest traversable part of the canyon.
  const pts=[];
  for(let i=0;i<=14;i++) {
    const z=-760+i*37;
    const x=650+Math.sin(i*.55)*105;
    pts.push([x,z]);
  }
  const curve=new THREE.CatmullRomCurve3(pts.map(([x,z])=>new THREE.Vector3(x,heightAt(x,z)+2,z)));
  const river=new THREE.Mesh(new THREE.TubeGeometry(curve,120,5,7,false),new THREE.MeshStandardMaterial({color:0x579ca7,roughness:.35}));
  scene.add(river);
}
addRuins();

addVillage();

const guildTrainerPosition = new THREE.Vector3(0,heightAt(0,-665),-665);
const trainerBeacon = new THREE.Mesh(new THREE.CylinderGeometry(1.2,1.2,13,10),new THREE.MeshBasicMaterial({color:0x8ce6c1,transparent:true,opacity:.75}));
trainerBeacon.position.set(0,guildTrainerPosition.y+7,-665); scene.add(trainerBeacon);
const trainerRing = new THREE.Mesh(new THREE.TorusGeometry(5,.65,8,32),new THREE.MeshBasicMaterial({color:0xb8f3d8}));
trainerRing.rotation.x=Math.PI/2; trainerRing.position.set(0,guildTrainerPosition.y+1,-665); scene.add(trainerRing);
const instructor=new THREE.Group();
const instructorBody=new THREE.Mesh(new THREE.CapsuleGeometry(2.5,6,4,8),new THREE.MeshStandardMaterial({color:0x315b50,roughness:.8}));
instructorBody.position.y=5; instructor.add(instructorBody);
const instructorHead=new THREE.Mesh(new THREE.SphereGeometry(2.1,14,12),new THREE.MeshStandardMaterial({color:0xd9b99b,roughness:.8}));
instructorHead.position.y=10.2; instructor.add(instructorHead);
const instructorHair=new THREE.Mesh(new THREE.SphereGeometry(2.15,12,8),new THREE.MeshStandardMaterial({color:0x344039,roughness:1}));
instructorHair.position.set(0,11.4,-.2); instructorHair.scale.set(1.05,.65,1); instructor.add(instructorHair);
const instructorStaff=new THREE.Mesh(new THREE.CylinderGeometry(.35,.5,15,7),new THREE.MeshStandardMaterial({color:0x8b6743,roughness:1}));
instructorStaff.position.set(3,7,0); instructorStaff.rotation.z=-.12; instructor.add(instructorStaff);
instructor.position.set(30,guildTrainerPosition.y,-665);
instructor.rotation.y=-Math.PI/2;
instructor.traverse(obj=>{if(obj.isMesh)obj.castShadow=true;});
scene.add(instructor);
addLabel("길드 교관",30,-665,"#c7f2d7");

addCaveEntrance();
addCaveNetwork();
addCanyonFloor();

let climbableCliff=null;
function addCanyonCliffs() {
  // Build a broken, layered rock escarpment around the broad canyon basin.
  const centerX=650, centerZ=-500, radiusX=330, radiusZ=265;
  const segments=160;
  const positions=[], colors=[], indices=[];
  const stoneColor=new THREE.Color();
  for(let i=0;i<=segments;i++) {
    const a=i/segments*Math.PI*2;
    const wobble=1+0.018*Math.sin(a*9)+0.012*Math.cos(a*17);
    const topR=0.99*wobble;
    const lowR=0.61*(1+0.025*Math.sin(a*7+0.4));
    const tx=centerX+Math.cos(a)*radiusX*topR;
    const tz=centerZ+Math.sin(a)*radiusZ*topR;
    const bx=centerX+Math.cos(a)*radiusX*lowR;
    const bz=centerZ+Math.sin(a)*radiusZ*lowR;
    const topY=heightAt(tx,tz)+3;
    const lowY=heightAt(bx,bz)+5;
    const strata=[0,0.28,0.63,1];
    for(let j=0;j<strata.length;j++) {
      const t=strata[j];
      const bulge=Math.sin(a*13+j*2.1)*2.2;
      positions.push(
        THREE.MathUtils.lerp(tx,bx,t)+Math.cos(a)*bulge,
        THREE.MathUtils.lerp(topY,lowY,t)+(j===1?3:0),
        THREE.MathUtils.lerp(tz,bz,t)+Math.sin(a)*bulge
      );
      stoneColor.set(j===0?0x777365:j===1?0x625f53:j===2?0x514f47:0x45483f);
      stoneColor.offsetHSL(0,0,Math.sin(a*11+j)*0.035);
      colors.push(stoneColor.r,stoneColor.g,stoneColor.b);
      if(i<segments && j<strata.length-1) {
        const p=i*strata.length+j, q=p+strata.length;
        indices.push(p,q,p+1,p+1,q,q+1);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const wall=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide}));
  wall.castShadow=true; wall.receiveShadow=true; scene.add(wall); climbableCliff=wall;

  // Two broad switchback routes make the canyon floor reachable without turning
  // the entire escarpment into a walkable slope.
  addPath([[900,-300],[845,-330],[790,-355],[745,-390],[700,-425],[665,-465],[650,-500]],4.2);
  addPath([[430,-390],[470,-420],[520,-450],[565,-485],[610,-520],[650,-555]],3.6);
}

addCanyonCliffs();

const climbSigils=[];
function addClimbingSigils(){
  const locations=[[880,-310],[825,-340],[770,-370],[720,-405],[680,-440],[640,-480],[460,-400],[520,-440],[590,-500]];
  for(const [x,z] of locations){
    const group=new THREE.Group();
    const ring=new THREE.Mesh(new THREE.TorusGeometry(3.2,.35,7,24),new THREE.MeshBasicMaterial({color:0x9cebd5}));
    ring.rotation.x=Math.PI/2; group.add(ring);
    const crystal=new THREE.Mesh(new THREE.OctahedronGeometry(2.2,0),new THREE.MeshStandardMaterial({color:0x83e5d0,emissive:0x1d6658,emissiveIntensity:1.3,roughness:.25,metalness:.25}));
    crystal.position.y=2.4; group.add(crystal);
    group.position.set(x,heightAt(x,z)+1.5,z);
    group.userData={collected:false,phase:climbSigils.length*.83};
    scene.add(group);climbSigils.push(group);
  }
}
addClimbingSigils();


// Main routes are subtle guide paths, not barriers; free exploration remains possible.
addPath([[0,-750],[0,-520],[20,-300],[0,-80],[0,160],[0,430],[0,800]],3.2);
addPath([[0,120],[-240,180],[-460,250],[-650,280]],2.4);
addPath([[0,160],[250,220],[450,280],[650,300]],2.4);
addPath([[0,-250],[220,-340],[440,-430],[650,-500]],2.4);
addPath([[-100,-300],[-280,-350],[-440,-390],[-550,-400]],2.2);

addLabel("고대 유적",0,800);
addLabel("늑대 숲",-660,280);
addLabel("중앙 초원",0,150);
addLabel("정령 호수",650,300);
addLabel("거대 협곡",650,-500);
addLabel("다갈래 동굴",-550,-400);
addLabel("모험가 마을",0,-750);

const player = new THREE.Group();
const body = new THREE.Mesh(new THREE.CapsuleGeometry(2.2,5,4,8),new THREE.MeshStandardMaterial({color:0x293e45,roughness:.8}));
body.position.y=5.2; body.castShadow=true; player.add(body);
const head = new THREE.Mesh(new THREE.SphereGeometry(2.1,12,10),new THREE.MeshStandardMaterial({color:0xe0bd9d,roughness:.8}));
head.position.y=10; head.castShadow=true; player.add(head);
const cloak = new THREE.Mesh(new THREE.BoxGeometry(4.8,5.5,1.1),new THREE.MeshStandardMaterial({color:0x47715d,roughness:1}));
cloak.position.set(0,5.7,-1.5); player.add(cloak);
player.position.set(0,heightAt(0,0),0);
scene.add(player);

const climbState={learned:false,mastery:1,tokens:0,stamina:100,maxStamina:100,active:false,normal:new THREE.Vector3(0,0,1),message:"길드 교관에게서 벽타기를 배울 수 있습니다."};
const climbRaycaster=new THREE.Raycaster();
const cameraRaycaster=new THREE.Raycaster();
const ceilingRaycaster=new THREE.Raycaster();
const upDirection=new THREE.Vector3(0,1,0);
const climbUp=new THREE.Vector3(0,1,0);
const climbPanel=document.createElement("div");
climbPanel.id="climb-panel";
climbPanel.innerHTML='<div class="climb-heading">벽타기 <span id="climb-rank">미습득</span></div><div class="climb-meter"><div id="climb-fill"></div></div><div class="climb-caption" id="climb-caption">길드 교관에게서 기술을 배울 수 있습니다.</div>';
document.querySelector("#game").append(climbPanel);
const climbFill=document.querySelector("#climb-fill");
const climbRank=document.querySelector("#climb-rank");
const climbCaption=document.querySelector("#climb-caption");
let caveMessage="동굴의 빛나는 흔적을 조사해 보세요.";
const cavePanel=document.createElement("div");
cavePanel.id="cave-panel";
cavePanel.style.cssText="position:absolute;left:50%;bottom:108px;transform:translateX(-50%);padding:9px 15px;border:1px solid rgba(151,224,211,.55);border-radius:10px;background:rgba(9,22,22,.78);color:#e8fff6;font:13px sans-serif;letter-spacing:.2px;pointer-events:none;white-space:nowrap;";
document.querySelector("#game").append(cavePanel);

const combatPanel=document.createElement("div");
combatPanel.id="combat-panel";
combatPanel.innerHTML='<div class="combat-heading">계승자 <span id="player-hp-text">HP 100 / 100</span></div><div class="combat-meter"><div id="player-hp-fill"></div></div><div class="combat-caption" id="combat-caption">J: 기본 공격 · 고대 수호자와 마주하면 전투가 시작됩니다.</div>';
document.querySelector("#game").append(combatPanel);
const guardianPanel=document.createElement("div");
guardianPanel.id="guardian-panel";
guardianPanel.innerHTML='<div class="guardian-heading"><span>고대 수호자</span><strong id="guardian-hp-text">600 / 600</strong></div><div class="guardian-meter"><div id="guardian-hp-fill"></div></div><div id="guardian-status">봉인이 풀렸습니다.</div>';
guardianPanel.style.display="none";
document.querySelector("#game").append(guardianPanel);
const playerHpFill=combatPanel.querySelector("#player-hp-fill");
const playerHpText=combatPanel.querySelector("#player-hp-text");
const combatCaption=combatPanel.querySelector("#combat-caption");
const guardianHpFill=guardianPanel.querySelector("#guardian-hp-fill");
const guardianHpText=guardianPanel.querySelector("#guardian-hp-text");
const guardianStatus=guardianPanel.querySelector("#guardian-status");

const keys = {};
let yaw=0, pitch=-0.18, velocityY=0, grounded=true, locked=false;
const move = new THREE.Vector3();
const cameraTarget = new THREE.Vector3();
const cameraOffset = new THREE.Vector3();
const intro = document.querySelector("#intro");
const loading = document.querySelector("#loading");
loading.style.display="none";

document.querySelector("#start").addEventListener("click",()=>{
  intro.style.display="none";
  renderer.domElement.requestPointerLock?.();
});
renderer.domElement.addEventListener("click",()=>{
  if(intro.style.display==="none" && !locked) renderer.domElement.requestPointerLock?.();
});
document.addEventListener("pointerlockchange",()=>{locked=document.pointerLockElement===renderer.domElement;});
document.addEventListener("mousemove",e=>{
  if(!locked)return;
  yaw-=e.movementX*.0022;
  pitch=clamp(pitch-e.movementY*.0018,-.75,.28);
});
document.addEventListener("keydown",e=>{
  keys[e.code]=true;
  if(["Space","ArrowUp","ArrowDown"].includes(e.code)) e.preventDefault();
  if(e.code==="Space" && climbState.active) {
    climbState.active=false; velocityY=13; grounded=false; climbState.message="벽에서 도약했습니다.";
  } else if(e.code==="Space" && grounded){velocityY=18;grounded=false;}
  if(e.code==="KeyG" && !e.repeat) learnClimbingAtGuild();
  if(e.code==="KeyE" && !e.repeat) tryStartClimb();
  if(e.code==="KeyF" && !e.repeat) tryCaveInteraction();
  if(e.code==="KeyJ" && !e.repeat) tryPlayerAttack();
});
document.addEventListener("keyup",e=>keys[e.code]=false);


function learnClimbingAtGuild() {
  const distance=Math.hypot(player.position.x-guildTrainerPosition.x,player.position.z-guildTrainerPosition.z);
  if(distance>48){climbState.message="벽타기 교관은 모험가 길드 앞에 있습니다.";return;}
  if(!climbState.learned){climbState.learned=true;climbState.mastery=1;climbState.stamina=100;climbState.message="벽타기 습득! 협곡의 빛나는 등반 인장을 찾아 G로 숙련도를 올리세요.";}
  else if(climbState.mastery<10 && climbState.tokens>0){
    climbState.tokens--;climbState.mastery++;climbState.stamina=100;
    climbState.message="벽타기 숙련도 상승! 현재 "+climbState.mastery+"단계입니다.";
  } else if(climbState.mastery>=10) climbState.message="벽타기 숙련도가 최대 단계입니다.";
  else climbState.message="등반 인장이 부족합니다. 협곡 길 주변의 청록색 빛을 찾아보세요.";
}
function tryStartClimb() {
  if(!climbState.learned){climbState.message="먼저 길드 교관에게 벽타기를 배워야 합니다.";return;}
  if(!climbableCliff){climbState.message="등반 지형을 불러오지 못했습니다.";return;}
  if(climbState.stamina<=0){climbState.message="스태미나가 부족합니다.";return;}
  const facing=new THREE.Vector3(Math.sin(yaw),0,-Math.cos(yaw)).normalize();
  climbRaycaster.set(player.position.clone().add(new THREE.Vector3(0,6,0)),facing);
  climbRaycaster.far=14;
  const hits=climbRaycaster.intersectObject(climbableCliff,false);
  if(!hits.length){climbState.message="앞쪽에 등반 가능한 암벽이 없습니다.";return;}
  const hit=hits[0],normal=hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
  if(normal.dot(facing)>0) normal.negate();
  climbState.normal.copy(normal);
  player.position.set(hit.point.x+normal.x*3.4,Math.max(player.position.y,hit.point.y-6),hit.point.z+normal.z*3.4);
  velocityY=0;grounded=false;climbState.active=true;
  climbState.message="등반 중 · W/S 상승·하강 · A/D 측면 이동 · Space 도약";
}
function updateClimbing(dt,forward,side) {
  if(!climbState.active)return false;
  if(climbState.stamina<=0.01){climbState.active=false;velocityY=-4;climbState.message="스태미나가 소진되어 등반을 멈췄습니다.";return false;}
  const drain=7.5*(1-(climbState.mastery-1)*.045);
  climbState.stamina=Math.max(0,climbState.stamina-drain*dt);
  const tangent=new THREE.Vector3().crossVectors(climbUp,climbState.normal).normalize();
  const speed=7.2+climbState.mastery*.35;
  const candidate=player.position.clone().addScaledVector(tangent,side*speed*dt).addScaledVector(climbUp,forward*speed*dt);
  const origin=candidate.clone().addScaledVector(climbState.normal,9).addScaledVector(climbUp,6);
  const rayDirection=climbState.normal.clone().negate();
  climbRaycaster.set(origin,rayDirection);climbRaycaster.far=18;
  const hits=climbRaycaster.intersectObject(climbableCliff,false);
  if(hits.length){
    const hit=hits[0],normal=hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
    if(normal.dot(rayDirection)>0) normal.negate();
    climbState.normal.copy(normal);
    player.position.set(hit.point.x+normal.x*3.4,hit.point.y-6,hit.point.z+normal.z*3.4);
    player.rotation.y=Math.atan2(-normal.x,normal.z);
    climbState.message="등반 중 · 스태미나 "+Math.round(climbState.stamina)+"%";
    return true;
  }
  const ground=heightAt(candidate.x,candidate.z);
  if(candidate.y>ground+5 && forward>0){
    player.position.set(candidate.x,ground,candidate.z);climbState.active=false;grounded=true;velocityY=0;climbState.message="절벽 위로 올라왔습니다.";return false;
  }
  climbState.message="암벽 끝입니다. 옆으로 이동하거나 다른 경로를 찾아보세요.";
  return true;
}


function updateClimbingSigils(time){
  for(const sigil of climbSigils){
    if(sigil.userData.collected) continue;
    sigil.rotation.y=time*.9+sigil.userData.phase;
    sigil.position.y=heightAt(sigil.position.x,sigil.position.z)+1.5+Math.sin(time*1.8+sigil.userData.phase)*.8;
    if(player.position.distanceTo(sigil.position)<9){
      sigil.userData.collected=true;sigil.visible=false;climbState.tokens++;
      climbState.message="등반 인장 획득! 현재 "+climbState.tokens+"개 보유.";
    }
  }
}

function tryCaveInteraction() {
  let nearest=null, nearestDistance=Infinity;
  for(const target of caveInteractables){
    if(!target.mesh.visible) continue;
    const distance=Math.hypot(player.position.x-target.position.x,player.position.z-target.position.z);
    if(distance<nearestDistance){nearest=target;nearestDistance=distance;}
  }
  if(!nearest || nearestDistance>16){
    caveMessage="주변에 조사할 대상이 없습니다.";
    return;
  }
  const target=nearest.type==="pylon"?{type:"pylon",id:nearest.id}:nearest.type;
  const result=interactCave(caveProgress,target);
  Object.assign(caveProgress,result.progress);
  caveMessage=result.message;
  if(result.hideTarget) nearest.mesh.visible=false;
  if(result.openGate && ancientGate){
    ancientGate.rotation.y=Math.PI/2;
    ancientGate.position.x+=12.5;
  }
  if(result.activatePylon){
    const rune=nearest.mesh.children[2];
    if(rune?.material){
      rune.material.emissive=new THREE.Color(0x38d9c8);
      rune.material.emissiveIntensity=1.8;
    }
  }
  if(result.openVault && innerVaultMesh){
    const core=innerVaultMesh.children[0];
    if(core?.material){
      core.material.emissive=new THREE.Color(0xf2bd55);
      core.material.emissiveIntensity=2.2;
    }
  }
  if(result.awakenBoss){
    guardianState=awakenGuardian(guardianState).state;
    if(guardianMesh)guardianMesh.visible=true;
    guardianPanel.style.display="block";
    guardianMessage="수호자가 깨어났습니다. J로 공격하세요!";
    combatCaption.textContent="J: 기본 공격 · 붉은 경고 영역에서 벗어나세요.";
  }
  if(result.restoreStamina) climbState.stamina=climbState.maxStamina;
}

function tryPlayerAttack(){
  if(guardianState.phase!=="active")return;
  const toBoss=new THREE.Vector3(guardianMesh.position.x-player.position.x,0,guardianMesh.position.z-player.position.z);
  const distance=toBoss.length();
  const facing=new THREE.Vector3(Math.sin(yaw),0,-Math.cos(yaw)).normalize();
  const facingDot=distance>0?facing.dot(toBoss.normalize()):1;
  const result=attackGuardian(guardianState,combatState,{damage:45,distance,facingDot});
  guardianState=result.state;
  combatState=result.combat;
  if(result.hit){
    guardianMesh.userData.flash=.16;
    guardianMessage=result.defeated?"고대 수호자가 쓰러졌습니다. 보상을 확인합니다.":"공격 적중! 피해 "+result.damage;
  }else if(result.reason==="range") guardianMessage="사거리가 닿지 않습니다.";
  else if(result.reason==="facing") guardianMessage="수호자를 바라보고 공격하세요.";
}

function updateGuardianEncounter(dt){
  combatState=updateCombatTimers(combatState,dt);
  if(guardianState.phase==="defeated"){
    guardianTelegraph.visible=false;
    if(!caveProgress.bossDefeated){
      const defeated=interactCave(caveProgress,"boss-defeated");
      Object.assign(caveProgress,defeated.progress);
    }
    if(!caveProgress.rewardClaimed){
      const reward=interactCave(caveProgress,"boss-reward");
      Object.assign(caveProgress,reward.progress);
      if(reward.claimReward)guardianMessage=reward.message;
    }
    if(combatState.hp<=0 && playerRespawnTimer<=0)playerRespawnTimer=2.2;
    if(playerRespawnTimer>0){
      playerRespawnTimer-=dt;
      if(playerRespawnTimer<=0){
        combatState={...combatState,hp:combatState.maxHp,invulnerability:2.2,defeated:false};
        player.position.set(-475,heightAt(-475,-620),-620);
        velocityY=0;grounded=true;
        guardianMessage="전투 불능에서 회복했습니다. 다시 도전할 수 있습니다.";
      }
    }
    return;
  }
  if(guardianState.phase!=="active")return;
  const bossPosition={x:guardianMesh.position.x,z:guardianMesh.position.z};
  const playerPosition={x:player.position.x,z:player.position.z};
  const result=updateGuardian(guardianState,dt,playerPosition,bossPosition);
  guardianState=result.state;
  if(player.userData.hitFlash>0){
    player.userData.hitFlash=Math.max(0,player.userData.hitFlash-dt);
    if(player.userData.hitFlash===0){body.material.emissive=new THREE.Color(0x000000);body.material.emissiveIntensity=0;}
  }
  if(guardianMesh){
    guardianMesh.rotation.y+=dt*.22;
    const bob=guardianState.patternPhase==="telegraph"?Math.sin(performance.now()*.012)*.35:0;
    guardianMesh.position.y=heightAt(bossPosition.x,bossPosition.z)+bob;
    if(guardianMesh.userData.flash>0){
      guardianMesh.userData.flash=Math.max(0,guardianMesh.userData.flash-dt);
      guardianMesh.scale.setScalar(guardianMesh.userData.flash > 0 ? 0.81 : 0.78);
    }
  }
  if(result.event?.type==="telegraph"){
    guardianMessage=result.event.name+"! 붉은 경고 영역에서 벗어나세요.";
    guardianTelegraph.visible=true;
    guardianTelegraph.position.set(result.event.zone.x,heightAt(result.event.zone.x,result.event.zone.z)+.8,result.event.zone.z);
    guardianTelegraph.scale.setScalar(result.event.zone.radius);
  }
  if(result.event?.type==="strike"){
    guardianTelegraph.visible=false;
    if(result.event.hit){
      const hit=applyPlayerDamage(combatState,result.event.damage);
      combatState=hit.combat;
      if(hit.hit){
        guardianMessage="수호자의 공격에 맞았습니다. 피해 "+hit.damage;
        player.userData.hitFlash=.22;
        body.material.emissive=new THREE.Color(0x8d2424);
        body.material.emissiveIntensity=1.2;
      }
    }else guardianMessage="공격을 피했습니다!";
  }
  if(result.event?.type==="recover")guardianMessage="수호자의 움직임이 잠시 멈췄습니다. 반격 기회!";
  if(combatState.hp<=0 && playerRespawnTimer<=0)playerRespawnTimer=2.2;
  if(playerRespawnTimer>0){
    playerRespawnTimer-=dt;
    if(playerRespawnTimer<=0){
      combatState={...combatState,hp:combatState.maxHp,invulnerability:2.2,defeated:false};
      player.position.set(-475,heightAt(-475,-620),-620);
      velocityY=0;grounded=true;
      guardianMessage="전투 불능에서 회복했습니다. 다시 도전할 수 있습니다.";
    }
  }
}

function regionName(x,z) {
  if(Math.hypot(x/180,(z+750)/160)<1.5)return "모험가 마을";
  if(Math.hypot((x-650)/250,(z-300)/200)<1.25)return "정령 호수";
  if(Math.hypot((x-650)/360,(z+500)/290)<1.2)return "거대 협곡";
  if(Math.hypot((x+455)/250,(z+535)/260)<1.35)return "다갈래 동굴";
  if(Math.hypot((x+660)/350,(z-280)/420)<1.15)return "늑대 숲";
  if(z>600)return "고대 유적";
  return "중앙 초원";
}

const clock=new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt=Math.min(clock.getDelta(),.04);
  animateWater(clock.elapsedTime);
  updateClimbingSigils(clock.elapsedTime);
  updateGuardianEncounter(dt);
  const forward=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0);
  const side=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0);
  const climbingHandled=updateClimbing(dt,forward,side);
  move.set(side,0,-forward);
  if(!climbState.active && !climbingHandled && move.lengthSq()>0) {
    move.normalize().applyAxisAngle(new THREE.Vector3(0,1,0),yaw);
    const speed=keys.ShiftLeft||keys.ShiftRight?25:14;
    const stepX=move.x*speed*dt;
    const stepZ=move.z*speed*dt;
    const nextX=clamp(player.position.x+stepX,-HALF+12,HALF-12);
    const nextZ=clamp(player.position.z+stepZ,-HALF+12,HALF-12);
    const currentGround=heightAt(player.position.x,player.position.z);
    const nextGround=heightAt(nextX,nextZ);
    const horizontalStep=Math.hypot(stepX,stepZ);
    // Walking cannot snap the player up a cliff face; steep upward surfaces need the later climbing skill.
    if(nextGround-currentGround <= Math.max(0.65,horizontalStep*0.65)) {
      player.position.x=nextX;
      player.position.z=nextZ;
      player.rotation.y=Math.atan2(move.x,move.z);
    }
  }
  player.position.x=clamp(player.position.x,-HALF+12,HALF-12);
  player.position.z=clamp(player.position.z,-HALF+12,HALF-12);
  if(!climbState.active){
    velocityY-=42*dt;player.position.y+=velocityY*dt;
    const ground=heightAt(player.position.x,player.position.z);
    if(player.position.y<=ground){player.position.y=ground;velocityY=0;grounded=true;}
    if(grounded)climbState.stamina=Math.min(climbState.maxStamina,climbState.stamina+20*dt);
  }
  // Keep the player's head below cave ceilings during jumps.
  ceilingRaycaster.set(player.position.clone().add(new THREE.Vector3(0,1,0)),upDirection);
  ceilingRaycaster.far=15;
  const ceilingHits=ceilingRaycaster.intersectObjects(caveCollisionMeshes,false);
  if(ceilingHits.length && player.position.y+12.2>ceilingHits[0].point.y){
    player.position.y=ceilingHits[0].point.y-12.2;
    if(velocityY>0)velocityY=0;
  }

  cameraTarget.set(player.position.x,player.position.y+8,player.position.z);
  const distance=24;
  cameraOffset.set(Math.sin(yaw)*distance*Math.cos(pitch),12+Math.sin(pitch)*distance,Math.cos(yaw)*distance*Math.cos(pitch));
  const desiredCamera=cameraTarget.clone().add(cameraOffset);
  const cameraDirection=desiredCamera.clone().sub(cameraTarget).normalize();
  cameraRaycaster.set(cameraTarget,cameraDirection);
  cameraRaycaster.far=distance+16;
  const cameraHits=cameraRaycaster.intersectObjects([terrainMesh,...caveCollisionMeshes],false);
  let cameraBlocked=false;
  if(cameraHits.length){
    const safeDistance=Math.max(3,cameraHits[0].distance-1.8);
    desiredCamera.copy(cameraTarget).addScaledVector(cameraDirection,Math.min(distance,safeDistance));
    cameraBlocked=true;
  }
  camera.position.lerp(desiredCamera,1-Math.pow(.001,dt));
  if(cameraBlocked)camera.position.copy(desiredCamera);
  camera.lookAt(cameraTarget);
  document.querySelector("#location").textContent=regionName(player.position.x,player.position.z);
  climbFill.style.width=(climbState.stamina/climbState.maxStamina*100)+"%";
  climbRank.textContent=climbState.learned?"숙련 "+climbState.mastery+"/10":"미습득";
  const nearGuild=Math.hypot(player.position.x-guildTrainerPosition.x,player.position.z-guildTrainerPosition.z)<48;
  climbCaption.textContent=climbState.active?climbState.message:(nearGuild?"G: "+(climbState.learned?"인장 1개로 숙련도 강화":"벽타기 배우기")+" · 등반 인장 "+climbState.tokens+"개 · "+climbState.message:(climbState.learned?"E: 암벽 등반 시작 · 등반 인장 "+climbState.tokens+"개 · "+climbState.message:climbState.message));
  const nearbyCave=caveInteractables.find(target=>target.mesh.visible && Math.hypot(player.position.x-target.position.x,player.position.z-target.position.z)<16);
  cavePanel.textContent=nearbyCave?("F: "+nearbyCave.label+" 조사 · 파편 "+caveProgress.fragments+"/3 · 장치 "+caveProgress.activatedPylons.length+"/3"):("동굴 탐험 · 파편 "+caveProgress.fragments+"/3 · 장치 "+caveProgress.activatedPylons.length+"/3 · "+caveMessage);
  playerHpFill.style.width=(combatState.hp/combatState.maxHp*100)+"%";
  playerHpText.textContent="HP "+combatState.hp+" / "+combatState.maxHp;
  if(combatState.invulnerability>0)combatCaption.textContent="피격 보호 "+combatState.invulnerability.toFixed(1)+"초 · J: 기본 공격";
  else if(guardianState.phase!=="active")combatCaption.textContent="J: 기본 공격 · "+(guardianState.phase==="defeated"?"보상 획득 완료":"고대 수호자 봉인 상태");
  else combatCaption.textContent="J: 기본 공격 · "+guardianMessage;
  if(guardianState.phase!=="dormant"){
    guardianPanel.style.display="block";
    guardianHpFill.style.width=(guardianState.hp/guardianState.maxHp*100)+"%";
    guardianHpText.textContent=guardianState.hp+" / "+guardianState.maxHp;
    guardianStatus.textContent=guardianState.phase==="defeated"?"처치 완료 · "+(caveProgress.rewardClaimed?"고대 수호자의 핵 획득":"보상 처리 중"):guardianMessage;
  }
  renderer.render(scene,camera);
}
animate();

addEventListener("resize",()=>{
  camera.aspect=innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));
});