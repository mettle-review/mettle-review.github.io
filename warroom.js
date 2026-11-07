// The Engineering War Room.
// Four engineers (the four reviewers) argue about PR #812 around a table. Scroll is the playhead:
// every pose, line of dialogue and camera move is a pure function of scroll progress, so scrolling up rewinds it exactly.
// Idle life (breathing, blinking, typing, talking mouths) runs on real time underneath.
//
// Characters are built in code with a bone hierarchy (hips → spine → chest → neck → head, shoulders → elbows → hands,
// eyelids, brows, mouth) and animated only through AnimationMixer clips, layered additively.
// To swap in artist-made GLBs, keep these bone names and clip names (see README).
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const R = THREE.MathUtils.degToRad;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => x * x * (3 - 2 * x);

// ---------------------------------------------------------------------------
// Cast. Seat angles are around the table's far side so every face reads from the camera.
const CAST = {
  purpose: {
    seat: 160, skin: 0xE2B48F, hair: 0x5A3A22, hairStyle: "long", beard: "full", moustache: true,
    glasses: "round", top: 0xC9B79C, hood: true, pants: 0x3C4A5C, brow: 0, lid: 0.32, prop: "notebook",
  },
  architecture: {
    seat: 115, skin: 0xD9A47E, hair: 0x2E2A27, hairStyle: "longBig", beard: "big", moustache: true,
    glasses: "thick", top: 0x2B3330, hood: true, pants: 0x2E3440, brow: -14, lid: 0.42, prop: "mug",
  },
  diff: {
    seat: 65, skin: 0xF0C8A6, hair: 0x7A4B2A, hairStyle: "messy", beard: "stubble", moustache: false,
    glasses: "round", top: 0x2F7D4F, hood: true, pants: 0x34404D, brow: 6, lid: 0.28, prop: "mug",
  },
  evidence: {
    seat: 20, skin: 0x9C6B4E, hair: 0x1F1A17, hairStyle: "short", beard: "short", moustache: true,
    glasses: "square", top: 0xE6E0D2, hood: false, pants: 0x4A4036, brow: -4, lid: 0.55, prop: "held-mug",
  },
};
const ORDER = ["purpose", "architecture", "diff", "evidence"];
const SEAT_R = 1.62, TABLE_R = 1.2, TABLE_Y = 0.75;

// ---------------------------------------------------------------------------
// The score: who does what, and when (0–100 = scroll progress through the pinned scene).
const SCORE = {
  purpose: [["type", 0, 11], ["lookCenter", 11, 19], ["look:architecture", 19, 28], ["lookCenter", 28, 35], ["shrug", 35, 41],
    ["look:architecture", 41, 47], ["look:diff", 47, 53], ["look:evidence", 53, 58], ["inspect", 58, 81], ["lookCenter", 82, 90], ["present", 90, 97]],
  architecture: [["type", 0, 11], ["lookCenter", 11, 18], ["whisper", 18, 27], ["crossArms", 27, 58], ["shakeHead", 41, 47],
    ["look:diff", 47, 53], ["inspect", 58, 81], ["lookCenter", 82, 87], ["nod", 87, 92], ["lookCenter", 92, 100]],
  diff: [["type", 0, 13], ["lookCenter", 13, 18], ["inspect", 18, 34], ["look:purpose", 35, 41], ["look:architecture", 41, 47],
    ["point", 47, 53], ["look:evidence", 53, 58], ["type", 58, 63], ["inspect", 63, 70], ["type", 70, 77], ["react", 77, 81], ["point", 84, 90], ["lookCenter", 90, 100]],
  evidence: [["drink", 3, 10], ["lookCenter", 11, 21], ["drink", 21, 30], ["look:diff", 47, 53], ["inspect", 53, 58], ["lookCenter", 58, 64],
    ["inspect", 64, 70], ["react", 74, 80], ["lookCenter", 80, 83], ["nod", 83, 88], ["lookCenter", 88, 100]],
};

// Camera: overview, the gossip, each speaker, the investigation, the verdict, pull away.
const SHOT = (who, k = 0.62) => ({ who, k });
const CAMERA = [
  [0, "enter"], [12, "overview"], [17, "overview"], [22, SHOT(["architecture", "purpose"], 0.55)], [31, SHOT(["architecture", "purpose"], 0.55)],
  [36, SHOT("purpose")], [41, SHOT("purpose")], [43, SHOT("architecture")], [47, SHOT("architecture")], [49, SHOT("diff")], [53, SHOT("diff")],
  [55, SHOT("evidence")], [58, SHOT("evidence")], [63, "center"], [80, "center"], [86, "verdict"], [93, "verdict"], [100, "away"],
];

export function init({ stage, canvas, mobile, still, progress }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: !!still }); // still mode draws once and must keep it
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = !mobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const PAPER = new THREE.Color(0xEEF1EC);
  scene.background = PAPER;
  scene.fog = new THREE.Fog(PAPER, 9, 20);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.environment = envTex;
  scene.environmentIntensity = 0.3;
  const camera = new THREE.PerspectiveCamera(mobile ? 46 : 34, 1, 0.1, 60);

  // ---------- shared geometry and materials ----------
  const geo = {
    sphere: new THREE.SphereGeometry(1, 28, 20),
    sphereLo: new THREE.SphereGeometry(1, 14, 10),
    capsule: new THREE.CapsuleGeometry(1, 1, 6, 16),
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 28),
    ico: new THREE.IcosahedronGeometry(1, 1),
    hairCap: new THREE.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
    halfSphere: new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    torus: new THREE.TorusGeometry(1, 0.16, 10, 36),
    torusSq: new THREE.TorusGeometry(1, 0.2, 6, 4),
    hood: new THREE.TorusGeometry(1, 0.42, 12, 24, Math.PI * 1.15),
  };
  const mats = new Map();
  const mat = (color, rough = 0.85, extra = {}) => {
    const key = color + ":" + rough + ":" + JSON.stringify(extra);
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra }));
    return mats.get(key);
  };
  const M = {
    eyeWhite: mat(0xF6F4EF, 0.4), pupil: mat(0x1B2421, 0.3), mouth: mat(0x5A2A26, 0.7),
    frame: mat(0x1B2421, 0.35, { metalness: 0.3 }), lens: new THREE.MeshStandardMaterial({ color: 0xDCE8F0, roughness: 0.05, transparent: true, opacity: 0.18 }),
    wood: mat(0xB98C5E, 0.55), woodDark: mat(0x7E5A3A, 0.6), chair: mat(0x2B3330, 0.7), metal: mat(0x9AA39F, 0.35, { metalness: 0.6 }),
    laptop: mat(0xB9C0BD, 0.35, { metalness: 0.5 }), mug: mat(0xF4F1EA, 0.35), coffee: mat(0x3B2416, 0.2), shoe: mat(0x22201E, 0.6),
    paper: mat(0xF7F5EF, 0.9), green: mat(0x2F7D4F, 0.6), floor: mat(0xD8CBB6, 0.75), wall: mat(0xEDEBE3, 0.95), rug: mat(0xE3E0D5, 1),
  };

  const add = (parent, g, m, pos, scale, rot) => {
    const o = new THREE.Mesh(g, m);
    if (pos) o.position.set(...pos);
    if (scale) typeof scale === "number" ? o.scale.setScalar(scale) : o.scale.set(...scale);
    if (rot) o.rotation.set(...rot);
    o.castShadow = !mobile;
    o.receiveShadow = !mobile;
    parent.add(o);
    return o;
  };
  const bone = (parent, name, pos) => { const b = new THREE.Group(); b.name = name; b.position.set(...pos); parent.add(b); return b; };

  // Screen texture: a code view, shared by every laptop
  const sc = document.createElement("canvas"); sc.width = 256; sc.height = 160;
  const sx = sc.getContext("2d");
  sx.fillStyle = "#1B2421"; sx.fillRect(0, 0, 256, 160);
  let s = 3;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 13; i++) {
    sx.fillStyle = i === 5 || i === 6 ? "#7FC59B" : i === 4 ? "#F09A90" : "#6E7B76";
    sx.fillRect(14 + (i % 4) * 8, 12 + i * 11, 40 + rnd() * 150, 5);
  }
  const screenTex = new THREE.CanvasTexture(sc); screenTex.colorSpace = THREE.SRGBColorSpace;
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTex });

  // ---------- room ----------
  const room = new THREE.Group(); scene.add(room);
  const floor = add(room, new THREE.PlaneGeometry(40, 40), M.floor, [0, 0, 0], null, [-Math.PI / 2, 0, 0]);
  floor.castShadow = false;
  add(room, new THREE.CircleGeometry(2.9, 64), M.rug, [0, 0.004, -0.2], null, [-Math.PI / 2, 0, 0]).castShadow = false;
  const back = add(room, new THREE.PlaneGeometry(30, 9), M.wall, [0, 4.5, -5.2]); back.castShadow = false;
  // window wall: warm light panels with mullions
  const win = new THREE.MeshBasicMaterial({ color: 0xFFF3DD });
  for (let i = 0; i < 4; i++) add(room, geo.box, win, [-4.2 + i * 1.5, 2.3, -5.15], [1.36, 2.6, 0.02]).castShadow = false;
  add(room, geo.box, M.chair, [-2.0, 3.65, -5.12], [6.2, 0.08, 0.06]);
  if (!mobile) {
    // whiteboard with a hand-drawn retry diagram
    const wb = document.createElement("canvas"); wb.width = 512; wb.height = 300;
    const w = wb.getContext("2d");
    w.fillStyle = "#FBFBF8"; w.fillRect(0, 0, 512, 300);
    w.strokeStyle = "#1B2421"; w.lineWidth = 4; w.font = "600 30px sans-serif"; w.fillStyle = "#1B2421";
    w.strokeRect(40, 60, 150, 70); w.fillText("checkout", 52, 105);
    w.strokeRect(300, 60, 150, 70); w.fillText("http.ts", 322, 105);
    w.beginPath(); w.moveTo(190, 95); w.lineTo(300, 95); w.stroke();
    w.strokeStyle = "#B4372C"; w.beginPath(); w.arc(375, 175, 46, 0.2, Math.PI * 1.7); w.stroke();
    w.fillStyle = "#B4372C"; w.fillText("retry ×3", 330, 255);
    const wbTex = new THREE.CanvasTexture(wb); wbTex.colorSpace = THREE.SRGBColorSpace;
    add(room, new THREE.PlaneGeometry(2.4, 1.4), new THREE.MeshStandardMaterial({ map: wbTex, roughness: 0.4 }), [3.6, 2.0, -5.1]).castShadow = false;
    add(room, geo.box, M.metal, [3.6, 1.26, -5.06], [2.5, 0.05, 0.1]);
    // plant
    const pot = add(room, geo.cyl, M.mug, [-4.4, 0.32, -3.6], [0.32, 0.64, 0.32]);
    for (let i = 0; i < 9; i++) add(room, geo.sphereLo, M.green, [-4.4 + Math.sin(i * 2.1) * 0.32, 0.9 + (i % 3) * 0.28, -3.6 + Math.cos(i * 2.1) * 0.32], [0.3, 0.42, 0.3]);
    void pot;
    // shelf with binders
    add(room, geo.box, M.woodDark, [5.4, 1.1, -3.6], [0.4, 2.2, 1.6]);
    for (let i = 0; i < 5; i++) add(room, geo.box, mat([0x2F7D4F, 0x3D3FA6, 0x9A6A08, 0xB4372C, 0x55615C][i], 0.7), [5.2, 1.55, -4.2 + i * 0.28], [0.08, 0.5, 0.22]);
  }
  // pendant lamp over the table
  add(room, geo.cyl, M.chair, [0, 3.6, -0.2], [0.012, 1.6, 0.012]);
  add(room, new THREE.ConeGeometry(0.42, 0.34, 32, 1, true), mat(0x2F7D4F, 0.55, { side: THREE.DoubleSide }), [0, 2.75, -0.2]);

  // table
  const table = new THREE.Group(); room.add(table);
  add(table, geo.cyl, M.wood, [0, TABLE_Y - 0.025, -0.2], [TABLE_R, 0.05, TABLE_R]);
  add(table, geo.cyl, M.woodDark, [0, 0.36, -0.2], [0.12, 0.72, 0.12]);
  add(table, geo.cyl, M.woodDark, [0, 0.02, -0.2], [0.55, 0.04, 0.55]);

  // lights
  scene.add(new THREE.HemisphereLight(0xFFF6E8, 0xC8B9A0, 1.0));
  const key = new THREE.DirectionalLight(0xFFE2BC, 2.4);
  key.position.set(-3.5, 6.5, -4.5); key.target.position.set(0, 0.7, -0.2);
  key.castShadow = !mobile;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 16 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xDDE8F0, 0.7); fill.position.set(4, 3, 6); scene.add(fill);
  const lamp = new THREE.PointLight(0xFFD9A0, 5, 6, 2); lamp.position.set(0, 2.6, -0.2); scene.add(lamp);

  // ---------- engineers ----------
  const center = new THREE.Vector3(0, 0, -0.2);
  const seatPos = (deg) => new THREE.Vector3(SEAT_R * Math.cos(R(deg)), 0, -0.2 - SEAT_R * Math.sin(R(deg)));
  const people = {};

  function buildEngineer(name, c) {
    const root = new THREE.Group(); root.name = name;
    const p = seatPos(c.seat);
    root.position.copy(p);
    root.rotation.y = Math.atan2(center.x - p.x, center.z - p.z);
    scene.add(root);
    const skin = mat(c.skin, 0.65), hairM = mat(c.hair, 0.9), top = mat(c.top, 0.92), pants = mat(c.pants, 0.9);

    // chair
    add(root, geo.box, M.chair, [0, 0.44, -0.04], [0.48, 0.07, 0.46]);
    add(root, geo.box, M.chair, [0, 0.82, -0.27], [0.46, 0.5, 0.06], [-0.12, 0, 0]);
    add(root, geo.cyl, M.metal, [0, 0.22, -0.04], [0.03, 0.42, 0.03]);
    if (!mobile) for (let i = 0; i < 5; i++) add(root, geo.box, M.metal, [Math.sin(i * 1.257) * 0.18, 0.03, -0.04 + Math.cos(i * 1.257) * 0.18], [0.04, 0.03, 0.36], [0, i * 1.257, 0]);

    const hips = bone(root, "hips", [0, 0.5, 0]);
    for (const sx of [-1, 1]) {
      add(hips, geo.capsule, pants, [sx * 0.1, 0, 0.17], [0.075, 0.25, 0.075], [Math.PI / 2, 0, 0]);
      add(hips, geo.capsule, pants, [sx * 0.1, -0.22, 0.36], [0.065, 0.3, 0.065]);
      add(hips, geo.box, M.shoe, [sx * 0.1, -0.47, 0.41], [0.11, 0.07, 0.24]);
    }
    const spine = bone(hips, "spine", [0, 0.04, 0]);
    spine.rotation.x = 0.1;
    add(spine, geo.capsule, top, [0, 0.2, 0], [0.17, 0.22, 0.13]);
    const chest = bone(spine, "chest", [0, 0.26, 0]);
    add(chest, geo.capsule, top, [0, 0.02, 0], [0.205, 0.08, 0.15], [0, 0, Math.PI / 2]);
    if (c.hood) {
      add(chest, geo.hood, top, [0, 0.12, -0.08], [0.11, 0.11, 0.11], [Math.PI / 2 - 0.4, 0, -0.29 * Math.PI]);
      for (const sx of [-1, 1]) add(chest, geo.cyl, mat(0xF2EFE8, 0.8), [sx * 0.035, -0.02, 0.135], [0.006, 0.12, 0.006]);
    } else {
      add(chest, geo.cyl, top, [0, 0.12, 0], [0.06, 0.04, 0.06]);
    }

    const neck = bone(chest, "neck", [0, 0.14, 0]);
    add(neck, geo.cyl, skin, [0, 0.03, 0], [0.05, 0.08, 0.05]);
    const head = bone(neck, "head", [0, 0.08, 0]);
    add(head, geo.sphere, skin, [0, 0.1, 0], [0.13, 0.148, 0.135]);
    add(head, geo.sphereLo, skin, [0, 0.085, 0.132], [0.022, 0.03, 0.028]);
    for (const sx of [-1, 1]) add(head, geo.sphereLo, skin, [sx * 0.128, 0.09, 0], [0.022, 0.034, 0.018]);
    for (const sx of [-1, 1]) {
      const n = sx < 0 ? "R" : "L";
      add(head, geo.sphereLo, M.eyeWhite, [sx * 0.046, 0.118, 0.112], [0.021, 0.019, 0.012]);
      add(head, geo.sphereLo, M.pupil, [sx * 0.046, 0.117, 0.122], [0.0095, 0.0105, 0.006]);
      const lid = bone(head, "lid" + n, [sx * 0.046, 0.121, 0.111]);
      lid.scale.y = c.lid;
      add(lid, geo.halfSphere, skin, [0, 0, 0], [0.024, 0.024, 0.016]);
      const brow = bone(head, "brow" + n, [sx * 0.048, 0.152, 0.122]);
      brow.rotation.z = sx * R(c.brow);
      add(brow, geo.capsule, hairM, [0, 0, 0], [0.008, 0.026, 0.008], [0, 0, Math.PI / 2]);
    }
    const mouth = bone(head, "mouth", [0, 0.042, 0.13]);
    mouth.scale.y = 0.35;
    add(mouth, geo.sphereLo, M.mouth, [0, 0, 0], [0.026, 0.02, 0.008]);

    // hair
    const capTilt = c.hairStyle === "short" ? -0.25 : -0.42;
    add(head, geo.hairCap, hairM, [0, 0.112, -0.008], [0.142, c.hairStyle === "short" ? 0.13 : 0.15, 0.148], [capTilt, 0, 0]);
    if (c.hairStyle === "long" || c.hairStyle === "longBig") {
      const big = c.hairStyle === "longBig" ? 1.18 : 1;
      add(head, geo.capsule, hairM, [0, -0.02, -0.075], [0.12 * big, 0.12 * big, 0.06 * big]);
      for (const sx of [-1, 1]) add(head, geo.capsule, hairM, [sx * 0.12, 0.0, -0.01], [0.032 * big, 0.11 * big, 0.05]);
    }
    if (c.hairStyle === "messy" || c.hairStyle === "longBig") {
      let h = 11;
      const r2 = () => ((h = (h * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < (mobile ? 5 : 9); i++) {
        const a = r2() * Math.PI * 2;
        add(head, geo.ico, hairM, [Math.cos(a) * 0.09, 0.2 + r2() * 0.05, Math.sin(a) * 0.08 - 0.02], 0.035 + r2() * 0.02, [r2(), r2(), r2()]);
      }
    }
    // beards
    if (c.beard === "full") add(head, geo.sphere, hairM, [0, 0.02, 0.055], [0.118, 0.1, 0.09]);
    if (c.beard === "big") { add(head, geo.sphere, hairM, [0, 0.0, 0.055], [0.13, 0.13, 0.1]); add(head, geo.sphereLo, hairM, [0, -0.08, 0.07], [0.08, 0.07, 0.06]); }
    if (c.beard === "short") add(head, geo.sphere, hairM, [0, 0.03, 0.06], [0.115, 0.085, 0.085]);
    if (c.beard === "stubble") add(head, geo.sphere, mat(c.skin - 0x1A1A1A, 0.9), [0, 0.035, 0.05], [0.116, 0.085, 0.09]);
    if (c.moustache) add(head, geo.capsule, hairM, [0, 0.062, 0.135], [0.012, 0.036, 0.01], [0, 0, Math.PI / 2]);
    // glasses
    const rimG = c.glasses === "square" ? geo.torusSq : geo.torus;
    const rimS = c.glasses === "thick" ? 0.05 : 0.043;
    for (const sx of [-1, 1]) {
      add(head, rimG, M.frame, [sx * 0.047, 0.118, 0.138], [rimS, c.glasses === "thick" ? rimS * 0.9 : rimS * 0.85, c.glasses === "thick" ? 0.08 : 0.05], [0, 0, c.glasses === "square" ? Math.PI / 4 : 0]);
      add(head, geo.cyl, M.lens, [sx * 0.047, 0.118, 0.137], [rimS * 0.85, 0.002, rimS * 0.8], [Math.PI / 2, 0, 0]);
      add(head, geo.cyl, M.frame, [sx * 0.118, 0.122, 0.07], [0.004, 0.13, 0.004], [Math.PI / 2, 0, 0]);
    }
    add(head, geo.cyl, M.frame, [0, 0.124, 0.142], [0.004, 0.03, 0.004], [0, 0, Math.PI / 2]);

    // arms
    const hands = {};
    for (const sx of [-1, 1]) {
      const n = sx < 0 ? "R" : "L";
      const sh = bone(chest, "shoulder" + n, [sx * 0.2, 0.04, 0]);
      add(sh, geo.capsule, top, [0, -0.13, 0], [0.058, 0.14, 0.058]);
      const el = bone(sh, "elbow" + n, [0, -0.27, 0]);
      add(el, geo.capsule, top, [0, -0.12, 0], [0.05, 0.13, 0.05]);
      const hand = bone(el, "hand" + n, [0, -0.26, 0]);
      add(hand, geo.sphereLo, skin, [0, -0.02, 0], [0.042, 0.05, 0.03]);
      hands[n] = hand;
      sh.rotation.set(-0.72, 0, sx * 0.1);
      el.rotation.set(-0.95, 0, 0);
    }
    // props
    if (c.prop === "held-mug") {
      const sh = root.getObjectByName("shoulderR"), el = root.getObjectByName("elbowR");
      sh.rotation.set(-0.45, 0, -0.18); el.rotation.set(-1.75, 0, 0);
      const mug = new THREE.Group(); mug.position.set(0, -0.06, 0.03); hands.R.add(mug);
      add(mug, geo.cyl, M.mug, [0, 0, 0], [0.045, 0.1, 0.045]);
      add(mug, geo.cyl, M.coffee, [0, 0.046, 0], [0.04, 0.01, 0.04]);
      add(mug, geo.torus, M.mug, [0.05, 0, 0], [0.025, 0.025, 0.025]);
    }
    // laptop on the table in front
    const lap = new THREE.Group();
    lap.position.set(0, TABLE_Y, 0.56); root.add(lap);
    add(lap, geo.box, M.laptop, [0, 0.008, 0], [0.34, 0.016, 0.23]);
    const lid = new THREE.Group(); lid.position.set(0, 0.016, 0.115); lid.rotation.x = -1.85; lap.add(lid);
    add(lid, geo.box, M.laptop, [0, 0.115, 0], [0.34, 0.23, 0.012]);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.31, 0.2), screenMat); scr.position.set(0, 0.115, -0.007); scr.rotation.y = Math.PI; lid.add(scr);
    if (c.prop === "mug") {
      const m = new THREE.Group(); m.position.set(0.3, TABLE_Y, 0.52); root.add(m);
      add(m, geo.cyl, M.mug, [0, 0.05, 0], [0.045, 0.1, 0.045]);
      add(m, geo.cyl, M.coffee, [0, 0.096, 0], [0.04, 0.01, 0.04]);
      add(m, geo.torus, M.mug, [0.05, 0.05, 0], [0.025, 0.025, 0.025]);
    }
    if (c.prop === "notebook" || name === "evidence") add(root, geo.box, M.paper, [-0.32, TABLE_Y + 0.01, 0.5], [0.16, 0.02, 0.22], [0, 0.3, 0]);

    const anchor = new THREE.Object3D(); anchor.position.set(0, 0.36, 0); head.add(anchor);
    const rest = {};
    root.traverse((o) => { if (o.name) rest[o.name] = { q: o.quaternion.clone(), s: o.scale.clone() }; });
    return { root, rest, anchor, head, mixer: new THREE.AnimationMixer(root), actions: {}, c };
  }
  for (const n of ORDER) people[n] = buildEngineer(n, CAST[n]);

  // ---------- clips ----------
  // Keys are deltas (degrees) on top of each bone's rest pose. Frame 0 is always rest, so makeClipAdditive turns them into layers.
  const tq = new THREE.Quaternion(), te = new THREE.Euler();
  function clip(person, name, duration, spec, scaleSpec = {}) {
    const tracks = [];
    for (const [b, keys] of Object.entries(spec)) {
      const restQ = person.rest[b].q, times = [], vals = [];
      for (const [t, x, y, z] of keys) { times.push(t * duration); tq.setFromEuler(te.set(R(x), R(y), R(z))); const q = restQ.clone().multiply(tq); vals.push(q.x, q.y, q.z, q.w); }
      tracks.push(new THREE.QuaternionKeyframeTrack(b + ".quaternion", times, vals));
    }
    for (const [b, keys] of Object.entries(scaleSpec)) {
      const r = person.rest[b].s, times = [], vals = [];
      for (const [t, x, y, z] of keys) { times.push(t * duration); vals.push(r.x + x, r.y + y, r.z + z); }
      tracks.push(new THREE.VectorKeyframeTrack(b + ".scale", times, vals));
    }
    const cl = new THREE.AnimationClip(name, duration, tracks);
    THREE.AnimationUtils.makeClipAdditive(cl);
    return cl;
  }
  const hold = (x, y, z) => [[0, 0, 0, 0], [0.22, x, y, z], [0.78, x, y, z], [1, 0, 0, 0]];
  const yawTo = (from, to) => {
    const d = people[to].root.position.clone().sub(people[from].root.position);
    d.applyQuaternion(people[from].root.quaternion.clone().invert());
    return THREE.MathUtils.radToDeg(Math.atan2(d.x, d.z));
  };

  for (const n of ORDER) {
    const P = people[n], A = P.actions;
    const side = n === "architecture" ? Math.sign(yawTo("architecture", "purpose")) : 1;
    const defs = {
      lookCenter: clip(P, "lookCenter", 1, { head: hold(-7, 0, 0), chest: hold(5, 0, 0) }),
      inspect: clip(P, "inspect", 1, { chest: hold(16, 0, 0), spine: hold(6, 0, 0), head: hold(12, 0, 0) }),
      shrug: clip(P, "shrug", 1, { shoulderL: hold(18, 0, 22), shoulderR: hold(18, 0, -22), elbowL: hold(-35, 0, 0), elbowR: hold(-35, 0, 0), head: hold(-4, 0, 9), chest: hold(-5, 0, 0) }),
      present: clip(P, "present", 1, { shoulderR: hold(-12, 0, -28), elbowR: hold(30, 0, 0), head: hold(-8, 0, -4), chest: hold(4, 0, 0) }),
      crossArms: clip(P, "crossArms", 1, { shoulderL: hold(28, -38, 12), shoulderR: hold(28, 38, -12), elbowL: hold(-25, 0, 0), elbowR: hold(-25, 0, 0), chest: hold(-6, 0, 0), head: hold(-4, 0, 0) }),
      shakeHead: clip(P, "shakeHead", 1, { head: [[0, 0, 0, 0], [0.15, 0, -15, 0], [0.32, 0, 15, 0], [0.5, 0, -14, 0], [0.68, 0, 12, 0], [0.85, 0, -6, 0], [1, 0, 0, 0]] }),
      nod: clip(P, "nod", 1, { head: [[0, 0, 0, 0], [0.2, 13, 0, 0], [0.38, -2, 0, 0], [0.56, 12, 0, 0], [0.75, 0, 0, 0], [1, 0, 0, 0]] }),
      point: clip(P, "point", 1, { shoulderR: hold(-62, -10, 8), elbowR: hold(50, 0, 0), chest: hold(9, 0, 0), head: hold(-6, 0, 0) }, { browL: hold(0, 0.25, 0), browR: hold(0, 0.25, 0) }),
      react: clip(P, "react", 1, { chest: hold(-7, 0, 0), head: hold(-9, 0, 0), browL: hold(0, 0, 10), browR: hold(0, 0, -10) }, { lidL: hold(0, -0.15, 0), lidR: hold(0, -0.15, 0), mouth: hold(0, 0.5, 0) }),
      whisper: clip(P, "whisper", 1, { chest: hold(4, side * 22, side * 14), head: hold(4, side * 30, side * 10),
        ["shoulder" + (side > 0 ? "L" : "R")]: hold(-55, 0, -side * 12), ["elbow" + (side > 0 ? "L" : "R")]: hold(-70, 0, 0) }),
      drink: clip(P, "drink", 1, { shoulderR: [[0, 0, 0, 0], [0.3, -30, 0, 8], [0.65, -30, 0, 8], [1, 0, 0, 0]], elbowR: [[0, 0, 0, 0], [0.3, -42, 0, 0], [0.65, -42, 0, 0], [1, 0, 0, 0]], head: [[0, 0, 0, 0], [0.32, -16, 0, 0], [0.62, -16, 0, 0], [1, 0, 0, 0]] }, { lidL: [[0, 0, 0, 0], [0.35, 0, 0.3, 0], [0.6, 0, 0.3, 0], [1, 0, 0, 0]], lidR: [[0, 0, 0, 0], [0.35, 0, 0.3, 0], [0.6, 0, 0.3, 0], [1, 0, 0, 0]] }),
    };
    for (const other of ORDER) if (other !== n) { const y = yawTo(n, other); defs["look:" + other] = clip(P, "look:" + other, 1, { neck: hold(0, y * 0.35, 0), head: hold(-3, y * 0.5, 0), chest: hold(0, y * 0.12, 0) }); }
    for (const [k, cl] of Object.entries(defs)) { const a = P.mixer.clipAction(cl); a.play(); a.paused = true; a.setEffectiveWeight(0); A[k] = a; }

    // Real-time life underneath the score
    const off = ORDER.indexOf(n) * 0.37;
    const loops = {
      breathe: clip(P, "breathe", 4, { chest: [[0, 0, 0, 0], [0.5, -2, 0, 0], [1, 0, 0, 0]], spine: [[0, 0, 0, 0], [0.5, 1, 0, 0], [1, 0, 0, 0]] }, { chest: [[0, 0, 0, 0], [0.5, 0.012, 0.03, 0.02], [1, 0, 0, 0]] }),
      sway: clip(P, "sway", 7, { head: [[0, 0, 0, 0], [0.25, 2, 4, 1], [0.5, 0, -1, 0], [0.75, -2, -4, -1], [1, 0, 0, 0]] }),
      blink: clip(P, "blink", 4 + off, {}, { lidL: [[0, 0, 0, 0], [0.92, 0, 0, 0], [0.95, 0, 1 - P.c.lid, 0], [0.98, 0, 0, 0], [1, 0, 0, 0]], lidR: [[0, 0, 0, 0], [0.92, 0, 0, 0], [0.95, 0, 1 - P.c.lid, 0], [0.98, 0, 0, 0], [1, 0, 0, 0]] }),
      type: clip(P, "type", 0.5, { elbowL: [[0, 0, 0, 0], [0.25, 5, 0, 0], [0.5, 0, 0, 0], [0.75, -3, 0, 0], [1, 0, 0, 0]], elbowR: [[0, 0, 0, 0], [0.25, -4, 0, 0], [0.5, 0, 0, 0], [0.75, 5, 0, 0], [1, 0, 0, 0]], handL: [[0, 0, 0, 0], [0.5, 10, 0, 0], [1, 0, 0, 0]], handR: [[0, 0, 0, 0], [0.5, -10, 0, 0], [1, 0, 0, 0]] }),
      talk: clip(P, "talk", 0.42, {}, { mouth: [[0, 0, 0, 0], [0.25, 0, 0.9, 0], [0.45, 0, 0.2, 0], [0.7, 0, 1.1, 0], [1, 0, 0, 0]] }),
    };
    for (const [k, cl] of Object.entries(loops)) { const a = P.mixer.clipAction(cl); a.play(); a.time = off * cl.duration; a.setEffectiveWeight(k === "type" || k === "talk" ? 0 : 1); A["~" + k] = a; }
  }

  // ---------- the PR on the table ----------
  const pr = new THREE.Group(); scene.add(pr);
  const prPanel = new THREE.Group(); pr.add(prPanel);
  add(prPanel, new THREE.PlaneGeometry(0.92, 0.62), new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.8, side: THREE.DoubleSide })).castShadow = false;
  prPanel.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.92, 0.62)), new THREE.LineBasicMaterial({ color: 0x1B2421 })));
  const LINES = 14;
  const lineMesh = new THREE.InstancedMesh(geo.box, new THREE.MeshBasicMaterial(), LINES); prPanel.add(lineMesh);
  const lineDef = [];
  const lc = new THREE.Color();
  s = 5;
  for (let i = 0; i < LINES; i++) {
    const kind = i === 5 ? 0xB4372C : i === 6 || i === 7 ? 0x2F7D4F : 0x9AA59F;
    lineDef.push({ x: -0.38 + (i % 3) * 0.04, w: 0.18 + rnd() * 0.5, y: 0.25 - i * 0.037 });
    lineMesh.setColorAt(i, lc.set(kind));
  }
  const sandbox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.08, 0.78, 0.34)), new THREE.LineBasicMaterial({ color: 0x1B2421, transparent: true }));
  pr.add(sandbox);
  const PIN_LINES = [6, 2, 4, 9, 11, 12, 8];
  const pinGeo = new THREE.ConeGeometry(0.022, 0.06, 12);
  const pins = PIN_LINES.map(() => { const m = new THREE.Mesh(pinGeo, new THREE.MeshBasicMaterial({ color: 0xB4372C, transparent: true })); m.rotation.z = Math.PI / 2; prPanel.add(m); return m; });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.005, 8, 32), new THREE.MeshBasicMaterial({ color: 0xB4372C, transparent: true })); prPanel.add(ring);
  const glowC = document.createElement("canvas"); glowC.width = glowC.height = 128;
  const gx = glowC.getContext("2d"), gg = gx.createRadialGradient(64, 64, 2, 64, 64, 64);
  gg.addColorStop(0, "rgba(61,63,166,.35)"); gg.addColorStop(1, "rgba(61,63,166,0)"); gx.fillStyle = gg; gx.fillRect(0, 0, 128, 128);
  const glowTex = new THREE.CanvasTexture(glowC);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.set(0, TABLE_Y + 0.005, -0.2); scene.add(glow);

  // ---------- HTML layer: bubbles, chapters, HUD, verdict ----------
  const bubbles = {};
  stage.querySelectorAll(".bubble").forEach((b) => (bubbles[b.dataset.who] = b));
  const lines = [...document.querySelectorAll(".script li[data-who]")].map((li) => ({ who: li.dataset.who, a: +li.dataset.in, b: +li.dataset.out, text: li.querySelector("q").textContent, whisper: li.hasAttribute("data-whisper") }));
  const chapters = [...stage.querySelectorAll(".wr-chapter [data-in]")];
  const hudLines = [...stage.querySelectorAll(".wr-hud [data-at]")];
  const hud = stage.querySelector(".wr-hud"), verdict = stage.querySelector(".wr-verdict"), found = stage.querySelector("[data-found]");
  const ui = { ch: -1, hud: -1, v: null, f: "", speak: {} };

  // ---------- camera ----------
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const headPos = (n) => people[n].head.getWorldPosition(new THREE.Vector3()).add(v3(0, 0.1, 0));
  const shots = {
    enter: () => ({ pos: v3(0, mobile ? 3.0 : 2.7, mobile ? 11 : 9.5), look: v3(0, 1.1, -0.6) }),
    overview: () => ({ pos: v3(0, 2.3, mobile ? 5.6 : 4.4), look: v3(0, 1.12, -0.7) }),
    center: () => ({ pos: v3(0, 2.25, mobile ? 3.6 : 3.1), look: v3(0, 1.32, -0.25) }),
    verdict: () => ({ pos: v3(0, 1.95, mobile ? 4.4 : 3.5), look: v3(0, 1.3, -0.45) }),
    away: () => ({ pos: v3(0, 3.2, mobile ? 10 : 8), look: v3(0, 1.1, -0.5) }),
  };
  function shotFor(s) {
    if (typeof s === "string") return shots[s]();
    const who = Array.isArray(s.who) ? s.who : [s.who];
    const target = who.map(headPos).reduce((a, b) => a.add(b), v3(0, 0, 0)).multiplyScalar(1 / who.length);
    const face = center.clone().setY(target.y).sub(target).normalize();
    const close = target.clone().add(face.multiplyScalar(mobile ? 2.6 : 2.1)).add(v3(0, 0.38, 0));
    const ov = shots.overview();
    return { pos: ov.pos.clone().lerp(close, s.k), look: ov.look.clone().lerp(target, s.k + 0.2) };
  }
  const camShots = CAMERA.map(([t, s]) => ({ t, ...shotFor(s) }));
  function cameraAt(p, out) {
    let i = 0;
    while (i < camShots.length - 2 && p > camShots[i + 1].t) i++;
    const a = camShots[i], b = camShots[i + 1], k = smooth(clamp01((p - a.t) / (b.t - a.t)));
    out.pos.copy(a.pos).lerp(b.pos, k);
    out.look.copy(a.look).lerp(b.look, k);
  }
  const cam = { pos: v3(0, 0, 0), look: v3(0, 0, 0) };

  // ---------- frame ----------
  const clock = new THREE.Clock();
  let p = still ? 96 : progress.p * 100;
  const tmp = new THREE.Vector3(), lineScale = new THREE.Vector3(), m4 = new THREE.Matrix4(), qI = new THREE.Quaternion();
  const W = { w: 1, h: 1 };

  function frame() {
    const dt = Math.min(clock.getDelta(), 0.25); // a slow device still catches up with the scroll
    const target = still ? 96 : progress.p * 100;
    p += (target - p) * (still ? 1 : 1 - Math.exp(-dt * 7));
    const seg = (a, b) => smooth(clamp01((p - a) / (b - a)));

    // poses from the score
    for (const n of ORDER) {
      const P = people[n], A = P.actions;
      for (const k in A) if (k[0] !== "~") A[k].setEffectiveWeight(0);
      let typing = 0;
      for (const [g, a, b] of SCORE[n]) {
        if (p < a || p > b) continue;
        if (g === "type") { typing = 1; continue; }
        const act = A[g];
        act.setEffectiveWeight(1);
        act.time = clamp01((p - a) / (b - a)) * act.getClip().duration;
      }
      A["~type"].setEffectiveWeight(typing);
      const talking = lines.some((l) => l.who === n && p >= l.a && p <= l.b && !still);
      A["~talk"].setEffectiveWeight(talking ? 1 : 0);
      P.mixer.update(still ? 0 : dt);
    }

    // the PR: rises from Diff's laptop, settles over the table, opens up for the investigation
    const appear = seg(8, 13);
    const from = people.diff.root.localToWorld(tmp.set(0, TABLE_Y + 0.15, 0.56));
    // floats above head height while people talk, drops to eye level for the investigation
    pr.position.set(0, 1.68 - 0.34 * seg(56, 62) + 0.12 * seg(84, 90), -0.2).lerp(from, 1 - appear);
    const expand = seg(58, 63) * (1 - seg(84, 90) * 0.3);
    pr.scale.setScalar(Math.max(appear * (0.62 + expand * 0.38), 1e-4));
    pr.visible = appear > 0.001;
    pr.lookAt(tmp.set(camera.position.x, pr.position.y, camera.position.z));
    for (let i = 0; i < LINES; i++) {
      const L = lineDef[i], g = clamp01((seg(9, 16) * 1.3 - i * 0.02) / 0.7) * (0.25 + 0.75 * seg(34, 48)) + (p < 34 ? 0 : 0);
      const w = Math.max(L.w * clamp01(g), 1e-4);
      m4.compose(tmp.set(L.x + w / 2, L.y, 0.002), qI, lineScale.set(w, 0.012, 0.004));
      lineMesh.setMatrixAt(i, m4);
    }
    lineMesh.instanceMatrix.needsUpdate = true;
    const box = seg(59, 64) * (1 - seg(80, 84));
    sandbox.visible = box > 0.01; sandbox.material.opacity = box; sandbox.scale.setScalar(0.9 + box * 0.1);
    const pinIn = seg(66, 69);
    let kept = 7;
    pins.forEach((m, j) => {
      const L = lineDef[PIN_LINES[j]], fall = j ? seg(70 + j * 1.2, 74 + j * 1.2) : 0;
      if (fall > 0.5) kept--;
      m.visible = pinIn > 0.01 && fall < 0.99;
      m.position.set(L.x + L.w + 0.05, L.y - fall * 0.5, 0.01);
      m.scale.setScalar(Math.max(pinIn, 1e-4)); m.material.opacity = 1 - fall;
    });
    const L0 = lineDef[PIN_LINES[0]], ringIn = seg(79, 82);
    ring.visible = ringIn > 0.01; ring.material.opacity = ringIn; ring.position.set(L0.x + L0.w + 0.05, L0.y, 0.01);
    glow.material.opacity = appear * (0.6 + 0.4 * seg(86, 92));

    cameraAt(p, cam);
    camera.position.copy(cam.pos);
    camera.lookAt(cam.look);
    renderer.render(scene, camera);
    syncUI(kept);
  }

  function syncUI(kept) {
    let ch = 0;
    chapters.forEach((c, i) => { if (p >= +c.dataset.in) ch = i; });
    if (ch !== ui.ch) { ui.ch = ch; chapters.forEach((c, i) => c.classList.toggle("on", i === ch)); }
    let h = 0;
    hudLines.forEach((l) => { if (p >= +l.dataset.at) h++; });
    const hudOn = p >= 59 && p < 84;
    if (h !== ui.hud) { ui.hud = h; hudLines.forEach((l, i) => l.classList.toggle("on", i < h)); }
    hud.classList.toggle("on", hudOn);
    const f = p < 66 ? "" : kept === 7 && p < 70 ? "7 suspected findings" : kept > 1 ? `${7 - kept} disproved, ${kept} left` : "1 verified · backed by a failing test";
    if (f !== ui.f) { ui.f = f; found.textContent = f; }
    const v = p >= 93;
    if (v !== ui.v) { ui.v = v; verdict.classList.toggle("on", v); }

    // bubbles follow heads
    const rect = W;
    for (const n of ORDER) {
      const b = bubbles[n];
      const line = still ? null : lines.filter((l) => l.who === n && p >= l.a && p <= l.b).pop();
      const key = line ? line.text : "";
      if (ui.speak[n] !== key) {
        ui.speak[n] = key;
        b.classList.toggle("on", !!line);
        b.classList.toggle("whisper", !!(line && line.whisper));
        if (line) b.querySelector("q").textContent = line.text;
      }
      if (line) {
        people[n].anchor.getWorldPosition(tmp).project(camera);
        const x = (tmp.x * 0.5 + 0.5) * rect.w, y = (-tmp.y * 0.5 + 0.5) * rect.h;
        const bw = b.offsetWidth;
        const cx = Math.min(Math.max(x, bw / 2 + 8), rect.w - bw / 2 - 8), cy = Math.max(y, b.offsetHeight + 12);
        b.style.transform = `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px) translate(-50%, -100%)`;
      }
    }
  }

  const ro = new ResizeObserver(() => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    W.w = w; W.h = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    frame();
  });
  ro.observe(canvas);

  let io = null;
  if (!still) {
    io = new IntersectionObserver(([e]) => { clock.getDelta(); renderer.setAnimationLoop(e.isIntersecting ? frame : null); });
    io.observe(stage);
  }

  function dispose() {
    renderer.setAnimationLoop(null);
    io && io.disconnect();
    ro.disconnect();
    for (const n of ORDER) people[n].mixer.stopAllAction();
    const seen = new Set();
    scene.traverse((o) => {
      if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
      if (o.material && !seen.has(o.material)) { seen.add(o.material); for (const v of Object.values(o.material)) if (v && v.isTexture) v.dispose(); o.material.dispose(); }
    });
    envTex.dispose();
    renderer.dispose();
  }
  addEventListener("pagehide", dispose, { once: true });
  frame();
  return { dispose };
}
