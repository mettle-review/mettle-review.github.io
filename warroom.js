// The War Room: a 2 a.m. double charge, rewound to the Mettle review that would have stopped it.
// Scroll is the playhead: every pose, light and camera move is a pure function of progress (0–100), so scrolling up rewinds exactly.
// The world is 3D (sky, platform, table, finding tokens, sandbox). The cast are painted figures from assets/cast/:
// one image per character holding three poses side by side (neutral, doubtful, convinced), crossfaded in a shader.
// Everything readable is HTML in index.html; this file only toggles it and pins the name tags to heads.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => x * x * (3 - 2 * x);

// x/z on the platform, height in world units, flip = face the viewer's left, in = when they step in,
// face = [progress, pose] where pose 0 neutral, 1 doubtful (testing), 2 convinced (concedes).
const CAST = {
  purpose:      { x: -2.1, z: -0.5, h: 1.66, flip: false, in: 17,   face: [[0, 0], [17.2, 1], [21, 0], [45, 1], [47.3, 0], [73.5, 2]] },
  architecture: { x: -1.15, z: -1.3, h: 1.78, flip: false, in: 20.2, face: [[0, 0], [20.4, 1], [24, 0], [42.5, 1], [44.8, 0], [50, 1], [52.3, 0], [73.5, 2]] },
  craft:        { x: 0.05, z: -1.65, h: 1.74, flip: false, in: 23.4, face: [[0, 0], [23.6, 1], [27.2, 0], [52.5, 1], [54.6, 0], [55, 1], [56.6, 2]] },
  evidence:     { x: 1.2, z: -1.3, h: 1.64, flip: true, in: 26.6, face: [[0, 0], [26.8, 1], [30.4, 0], [61, 1], [72, 2]] },
  diff:         { x: 2.15, z: -0.5, h: 1.72, flip: true, in: 29.8, face: [[0, 0], [30, 1], [34, 0], [47.5, 1], [49.6, 0], [57.5, 1], [59.1, 2], [62, 0], [73.5, 2]] },
  skeptic:      { x: 2.35, z: 0.75, h: 1.7, flip: false, in: 38.5, face: [[0, 0], [42.5, 1], [60.5, 0], [73, 2]] },
};
const NAMES = Object.keys(CAST);
const PACE = 7; // story-% per second when catching up: the whole story takes at least ~14 s; rewinding is a little quicker
const WARP = [[0, 0], [6, 1.5], [18, 11], [100, 100]]; // scroll % -> story %: the cold open gets more room
const warp = (s) => { let i = 0; while (i < WARP.length - 2 && s > WARP[i + 1][0]) i++; const [a, x] = WARP[i], [b, y] = WARP[i + 1]; return x + (y - x) * clamp01((s - a) / (b - a)); };
const TABLE_Y = 0.92, TABLE_R = 1.3;

// Camera: night sky, down to the table, follow the argument, rise back into the sky (which becomes the hero).
const CAMERA = [
  [0, [0, 5.2, 13], [0, 4.4, -2]],
  [9, [0, 3.4, 9.5], [0, 1.5, 0]],
  [17, [0, 2.55, 6.4], [0, 1.55, -0.4]],
  [33, [0.2, 2.5, 6.0], [0.1, 1.55, -0.4]],
  [42, [0.6, 2.55, 6.3], [0.5, 1.5, -0.1]],
  [60, [0.4, 3.2, 6.3], [0.25, 1.3, -0.1]],
  [78, [0.2, 2.6, 6.3], [0.15, 1.5, -0.2]],
  [91, [0, 2.7, 7.0], [0, 1.7, -0.4]],
  [100, [0, 3.4, 9.0], [0, 40, -4]],
];

export function init({ stage, canvas, mobile, still, progress }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: !!still });
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(mobile ? 50 : 34, 1, 0.1, 200);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.environment = envTex;
  scene.environmentIntensity = 0.35;

  const radial = (stops, size = 256) => {
    const c = document.createElement("canvas"); c.width = c.height = size;
    const x = c.getContext("2d"), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(([o, col]) => g.addColorStop(o, col));
    x.fillStyle = g; x.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };

  // ---------- sky: night to dusk, matching the site's palette ----------
  const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { t: { value: 0 } },
    vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      uniform float t; varying vec3 vDir;
      vec3 s(vec3 c){ return pow(c, vec3(2.2)); }
      void main(){
        float y = vDir.y;
        vec3 nTop = s(vec3(.02,.03,.10)), nMid = s(vec3(.07,.09,.24)), nHor = s(vec3(.17,.18,.42)), nLow = s(vec3(.05,.06,.17));
        vec3 dTop = s(vec3(.11,.16,.43)), dMid = s(vec3(.43,.43,.79)), dHor = s(vec3(.95,.64,.49)), dLow = s(vec3(.72,.62,.85));
        vec3 top = mix(nTop, dTop, t), mid = mix(nMid, dMid, t), hor = mix(nHor, dHor, t), low = mix(nLow, dLow, t);
        vec3 c = y > 0.0 ? mix(mix(hor, mid, smoothstep(0.0, 0.18, y)), top, smoothstep(0.15, 0.75, y)) : mix(hor, low, smoothstep(0.0, -0.25, y));
        float sun = pow(max(dot(vDir, normalize(vec3(-0.25, 0.04, -1.0))), 0.0), 18.0);
        c += s(vec3(1.0, .72, .55)) * sun * 0.9 * t;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  scene.add(sky);

  const starGeo = new THREE.BufferGeometry(), sp = [];
  for (let i = 0; i < (mobile ? 350 : 700); i++) {
    const a = Math.random() * Math.PI * 2, y = 0.08 + Math.random() * 0.92, r = Math.sqrt(1 - y * y);
    sp.push(Math.cos(a) * r * 90, y * 90, Math.sin(a) * r * 90);
  }
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, depthWrite: false }));
  scene.add(stars);

  // haze below the platform: we float above the clouds
  const hazeTex = radial([[0, "rgba(255,236,226,.85)"], [0.45, "rgba(214,196,240,.35)"], [1, "rgba(214,196,240,0)"]]);
  const hazes = [];
  for (let i = 0; i < 9; i++) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: hazeTex, transparent: true, depthWrite: false }));
    const a = (i / 9) * Math.PI * 2;
    m.position.set(Math.cos(a) * 9, -2.6 - (i % 3) * 0.5, Math.sin(a) * 9 - 3);
    m.scale.set(16, 6, 1);
    scene.add(m); hazes.push(m);
  }

  // ---------- platform and table ----------
  const platform = new THREE.Mesh(new THREE.CircleGeometry(4.6, 96), new THREE.MeshStandardMaterial({
    color: 0xD9D5F4, roughness: 0.85, transparent: true, alphaMap: radial([[0, "#fff"], [0.72, "#fff"], [1, "#000"]]), depthWrite: false,
  }));
  platform.rotation.x = -Math.PI / 2; scene.add(platform);

  const table = new THREE.Group(); scene.add(table);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x1A1F52, roughness: 0.35, metalness: 0.1, clearcoat: 0.6, clearcoatRoughness: 0.4 });
  const top = new THREE.Mesh(new THREE.CylinderGeometry(TABLE_R, TABLE_R, 0.06, 96), glass); top.position.y = TABLE_Y; table.add(top);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, TABLE_Y, 24), glass); stem.position.y = TABLE_Y / 2; table.add(stem);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.66, 0.04, 64), glass); foot.position.y = 0.02; table.add(foot);

  // the diff glowing on the table top (decoration; the readable diff is HTML)
  const dc = document.createElement("canvas"); dc.width = dc.height = 512;
  const dx = dc.getContext("2d");
  const g0 = dx.createRadialGradient(256, 256, 0, 256, 256, 256);
  g0.addColorStop(0, "rgba(140,140,240,.28)"); g0.addColorStop(0.7, "rgba(91,99,200,.12)"); g0.addColorStop(1, "rgba(91,99,200,0)");
  dx.fillStyle = g0; dx.fillRect(0, 0, 512, 512);
  [["#9A9DE0", 150], ["#FF8A7E", 200], ["#7FD9A0", 260], ["#7FD9A0", 190], ["#7FD9A0", 280], ["#7FD9A0", 170], ["#7FD9A0", 230], ["#FFB199", 210]].forEach(([col, w], i) => {
    dx.fillStyle = col; dx.globalAlpha = 0.8; dx.fillRect(140 + (i > 1 ? 18 : 0), 150 + i * 28, w, 9);
  });
  const diffTex = new THREE.CanvasTexture(dc); diffTex.colorSpace = THREE.SRGBColorSpace;
  const diffGlow = new THREE.Mesh(new THREE.CircleGeometry(TABLE_R * 0.96, 64), new THREE.MeshBasicMaterial({ map: diffTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  diffGlow.rotation.x = -Math.PI / 2; diffGlow.position.y = TABLE_Y + 0.032; scene.add(diffGlow);

  // seven finding tokens, fanned on the near side of the table, in the order of the HTML list
  const items = [...stage.querySelectorAll(".wr-findings li")].map((li) => ({ li, test: +li.dataset.test, fate: li.dataset.fate, proven: li.hasAttribute("data-proven") }));
  const tokenGeo = new THREE.PlaneGeometry(0.34, 0.2);
  const tokens = items.map((it, i) => {
    const m = new THREE.Mesh(tokenGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }));
    const a = Math.PI * (0.18 + (i / 6) * 0.64);
    m.rotation.set(-Math.PI / 2, 0, Math.PI / 2 - a);
    m.userData.base = new THREE.Vector3(Math.cos(a) * 0.95, TABLE_Y + 0.04, Math.sin(a) * 0.62 + 0.2);
    scene.add(m); return m;
  });

  // the sandbox: a frame that closes around the table while the code runs
  const sandbox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(3.4, 2.3, 3.0)), new THREE.LineBasicMaterial({ color: 0xC9C6FF, transparent: true }));
  sandbox.add(new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.3, 3.0), new THREE.MeshBasicMaterial({ color: 0xB9B5FF, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending })));
  sandbox.position.set(0, 1.15, -0.2); scene.add(sandbox);
  const ringGeo = new THREE.RingGeometry(0.9, 1.0, 96);
  const pulses = [0xFF6B5E, 0x7FD9A0].map((c) => {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.y = TABLE_Y + 0.04; scene.add(m); return m;
  });

  // ---------- light ----------
  const hemi = new THREE.HemisphereLight(0xBFC0F5, 0xF1A27C, 0.4); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xFFF1E6, 0.5); key.position.set(-3, 6, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0xFFB08A, 0.5); rim.position.set(1, 3, -8); scene.add(rim);

  // ---------- the cast ----------
  const shadowTex = radial([[0, "rgba(20,18,60,.55)"], [1, "rgba(20,18,60,0)"]], 128);
  const loader = new THREE.TextureLoader();
  const people = {};
  const figGeo = new THREE.PlaneGeometry(1, 1); figGeo.translate(0, 0.5, 0); // origin at the feet
  NAMES.forEach((n, i) => {
    const c = CAST[n];
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { map: { value: null }, w: { value: new THREE.Vector3(1, 0, 0) }, flip: { value: c.flip ? 1 : 0 }, fade: { value: 0 }, lit: { value: 1 }, rim: { value: 0 } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `
        uniform sampler2D map; uniform vec3 w; uniform float flip, fade, lit, rim; varying vec2 vUv;
        float alphaAt(float u, float v){ return texture2D(map, vec2(u / 3.0, v)).a * w.x + texture2D(map, vec2((u + 1.0) / 3.0, v)).a * w.y + texture2D(map, vec2((u + 2.0) / 3.0, v)).a * w.z; }
        void main(){
          float u = flip > 0.5 ? 1.0 - vUv.x : vUv.x;
          vec4 a = texture2D(map, vec2(u / 3.0, vUv.y)), b = texture2D(map, vec2((u + 1.0) / 3.0, vUv.y)), c = texture2D(map, vec2((u + 2.0) / 3.0, vUv.y));
          float al = a.a * w.x + b.a * w.y + c.a * w.z;
          float reveal = fade * 1.12;
          al *= 1.0 - smoothstep(reveal - 0.1, reveal, vUv.y);
          if (al < 0.01) discard;
          vec3 rgb = (a.rgb * a.a * w.x + b.rgb * b.a * w.y + c.rgb * c.a * w.z) / max(a.a * w.x + b.a * w.y + c.a * w.z, 1e-3);
          rgb *= lit * mix(0.72, 1.0, smoothstep(0.0, 0.32, vUv.y));
          float side = flip > 0.5 ? 0.012 : -0.012; // the sun is behind, to the viewer's left
          float edge = al * (1.0 - alphaAt(u + side, vUv.y)) * smoothstep(0.3, 0.6, vUv.y);
          rgb = mix(rgb, vec3(1.0, 0.78, 0.62), edge * rim * 0.75);
          gl_FragColor = vec4(rgb, al);
          #include <colorspace_fragment>
        }`,
    });
    const fig = new THREE.Mesh(figGeo, mat);
    fig.position.set(c.x, 0, c.z); fig.visible = false; fig.renderOrder = 2;
    scene.add(fig);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.36), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.set(c.x, 0.005, c.z); scene.add(shadow);
    const anchor = new THREE.Vector3();
    people[n] = { c, fig, mat, shadow, anchor, ready: false, off: i * 1.7 };
    loader.load(`assets/cast/${n}.webp`, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const { width, height } = tex.image;
      fig.scale.set(c.h * (width / 3) / height, c.h, 1);
      mat.uniforms.map.value = tex; people[n].ready = true; fig.visible = true;
      if (still) frame();
    });
  });

  // ---------- HTML layer ----------
  const timed = [...stage.querySelectorAll("[data-in]")].map((el) => ({ el, a: +el.dataset.in, b: +el.dataset.out, on: null }));
  const beats = [...stage.querySelectorAll("[data-at]")].map((el) => ({ el, at: +el.dataset.at, on: null }));
  const tags = {}; stage.querySelectorAll(".wr-who").forEach((el) => (tags[el.dataset.who] = { el, q: el.querySelector("q"), text: null }));
  const lines = [...document.querySelectorAll(".script li[data-who]")].map((li) => ({ who: li.dataset.who, a: +li.dataset.in, b: +li.dataset.out, text: li.querySelector("q").textContent }));
  const rows = [...stage.querySelectorAll(".wr-diff tr[data-hl]")].map((tr) => ({ tr, who: tr.dataset.hl.split(" ") }));
  const caps = [...stage.querySelectorAll(".wr-cap li")], count = stage.querySelector(".wr-count"), clock = stage.querySelector(".wr-clock b"), side = stage.querySelector(".wr-side");
  const ui = { count: "", clock: "", hl: null, state: items.map(() => "") };
  if (still) stage.classList.add("opened");

  const clockText = (k) => { // Saturday 2:14 a.m. back to Friday 4:10 p.m.
    const m = Math.round(26 * 60 + 14 - k * 604), h = Math.floor(m / 60) % 24, mm = String(m % 60).padStart(2, "0");
    return `${m >= 24 * 60 ? "Sat" : "Fri"} ${h % 12 || 12}:${mm} ${h < 12 ? "a.m." : "p.m."}`;
  };

  // ---------- camera ----------
  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3() }, A = new THREE.Vector3(), B = new THREE.Vector3();
  function cameraAt(p) {
    let i = 0;
    while (i < CAMERA.length - 2 && p > CAMERA[i + 1][0]) i++;
    const [ta, pa, la] = CAMERA[i], [tb, pb, lb] = CAMERA[i + 1], k = smooth(clamp01((p - ta) / (tb - ta)));
    cam.pos.copy(A.fromArray(pa)).lerp(B.fromArray(pb), k);
    cam.look.copy(A.fromArray(la)).lerp(B.fromArray(lb), k);
    if (mobile) cam.pos.sub(cam.look).multiplyScalar(1.45).add(cam.look); // a narrow screen needs more room around the table
  }
  const W = { w: 1, h: 1 };
  let shift = 0;

  // ---------- frame ----------
  const clock3 = new THREE.Clock(), oneHot = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)], tw = new THREE.Vector3(), tmp = new THREE.Vector3();
  let p = still ? 88 : warp(progress.p * 100);

  function frame() {
    const dt = Math.min(clock3.getDelta(), 0.25), t = clock3.elapsedTime;
    // A fast scroll doesn't skip beats: the story eases toward the scroll position at most PACE story-% a second.
    const target = still ? 88 : warp(progress.p * 100), step = (target - p) * (still ? 1 : 1 - Math.exp(-dt * 3));
    p += still ? step : Math.max(-PACE * 1.6 * dt, Math.min(PACE * dt, step));
    const seg = (a, b) => smooth(clamp01((p - a) / (b - a)));

    // night to dusk
    const dusk = seg(3, 10);
    sky.material.uniforms.t.value = dusk;
    stars.material.opacity = 1 - dusk;
    hazes.forEach((h) => (h.material.opacity = 0.15 + 0.6 * dusk));
    hemi.intensity = 0.35 + 1.0 * dusk; key.intensity = 0.4 + 1.6 * dusk; rim.intensity = 0.3 + 1.4 * dusk;
    diffGlow.material.opacity = 0.25 + 0.75 * seg(10, 14);

    // who is speaking
    const speaking = {};
    const line = still ? null : lines.filter((l) => p >= l.a && p < l.b).sort((a, b) => b.a - a.a)[0];
    if (line) speaking[line.who] = line.text;
    const anyone = Object.keys(speaking).length > 0;

    for (const n of NAMES) {
      const P = people[n], c = P.c;
      if (!P.ready) continue;
      tw.copy(oneHot[c.face[0][1]]);
      for (const [at, pose] of c.face) if (p > at) tw.lerp(oneHot[pose], smooth(clamp01((p - at) / 0.9)));
      P.mat.uniforms.w.value.copy(tw);
      const enter = seg(c.in, c.in + 1.6);
      P.mat.uniforms.fade.value = enter;
      P.mat.uniforms.rim.value = dusk;
      P.mat.uniforms.lit.value = anyone && !speaking[n] ? 0.84 : 1;
      P.shadow.material.opacity = enter;
      const breathe = still ? 0 : Math.sin(t * 1.5 + P.off) * 0.006;
      P.fig.scale.y = c.h * (1 + breathe + (speaking[n] ? 0.012 : 0));
      P.fig.rotation.set(0, Math.atan2(camera.position.x - c.x, camera.position.z - c.z), still ? 0 : Math.sin(t * 0.6 + P.off) * 0.006);
      P.anchor.set(c.x, c.h * 1.02 + P.fig.position.y, c.z);
    }

    // findings: tokens appear, the Skeptic tests each one, five sink, two survive and turn red
    items.forEach((it, i) => {
      const m = tokens[i], b = m.userData.base;
      const shown = seg(34 + i * 0.55, 35.2 + i * 0.55), testing = p >= it.test && p < it.test + 1.5, done = p >= it.test + 1.5;
      const sink = done && it.fate !== "kept" ? seg(it.test + 1.5, it.test + 2.4) : 0;
      const proven = it.proven ? seg(68.5, 70) : 0;
      m.visible = shown > 0.01 && p < 92;
      m.position.set(b.x, b.y - sink * 0.04 + (testing ? 0.06 : 0) + (done && it.fate === "kept" ? 0.03 : 0), b.z);
      m.material.opacity = shown * (1 - sink * 0.85);
      m.material.color.set(testing ? 0xFFC2A4 : done && it.fate === "kept" ? (proven > 0.5 ? 0xFF6B5E : 0xFFB3A8) : 0xffffff);
      const state = p < 34 + i * 0.55 ? "" : testing ? "in testing" : done ? "in " + it.fate : "in";
      if (state !== ui.state[i]) { ui.state[i] = state; it.li.className = state; }
    });
    const box = seg(60.5, 64) * (1 - seg(78, 81));
    sandbox.visible = box > 0.01; sandbox.material.opacity = box * 0.9; sandbox.scale.set(1, Math.max(box, 1e-3), 1); sandbox.position.y = 1.15 * box;
    pulses.forEach((m, j) => {
      const k = clamp01((p - (j ? 71.5 : 69)) / 2.2);
      m.visible = k > 0 && k < 1; m.scale.setScalar(0.3 + k * 1.6); m.material.opacity = (1 - k) * 0.9;
    });

    // camera, with the scene nudged left (desktop) or up (phone) while the cards are showing
    cameraAt(p);
    camera.position.copy(cam.pos); camera.lookAt(cam.look);
    const cards = p >= 10.5 && p < 91.5 ? 1 : 0;
    shift += (cards - shift) * (still ? 1 : 1 - Math.exp(-dt * 4));
    if (mobile) camera.setViewOffset(W.w, W.h, 0, shift * W.h * 0.2, W.w, W.h);
    else camera.setViewOffset(W.w, W.h, shift * Math.min(300, W.w * 0.21), 0, W.w, W.h);

    renderer.render(scene, camera);
    syncUI(speaking);
  }

  function syncUI(speaking) {
    const ink = p >= 8 && p < 92;
    if (ink !== ui.ink) { ui.ink = ink; stage.classList.toggle("ink", ink); }
    for (const x of timed) { const on = p >= x.a && p < x.b; if (on !== x.on) { x.on = on; x.el.classList.toggle("on", on); } }
    for (const x of beats) { const on = p >= x.at; if (on !== x.on) { x.on = on; x.el.classList.toggle("on", on); } }

    const ck = clockText(smooth(clamp01((p - 3) / 6.5)));
    if (ck !== ui.clock) { ui.clock = ck; clock.textContent = ck; }

    const gone = (f) => items.filter((it) => it.fate === f && p >= it.test + 1.5).length, outs = gone("out"), quiet = gone("lesson");
    const ct = p < 38.5 ? "7 findings" : `${outs} disproved${quiet ? " · 1 quieted by a lesson" : ""} · ${7 - outs - quiet} left`;
    if (ct !== ui.count) { ui.count = ct; count.textContent = ct; }

    const hl = p >= 17 && p < 34 ? NAMES.find((n) => speaking[n]) || null : null;
    if (hl !== ui.hl) { ui.hl = hl; rows.forEach((r) => r.tr.classList.toggle("hl", !!hl && r.who.includes(hl))); }

    for (const n of NAMES) {
      const T = tags[n], text = speaking[n] || "";
      if (text !== T.text) { T.text = text; T.el.classList.toggle("on", !!text); if (text) T.q.textContent = text; }
      if (!text) continue;
      tmp.copy(people[n].anchor).project(camera);
      const bw = T.el.offsetWidth, bh = T.el.offsetHeight;
      const right = !mobile && p >= 10.5 && p < 91.5 ? side.offsetLeft - 12 : W.w - 8; // never under the cards
      const x = Math.min(Math.max((tmp.x * 0.5 + 0.5) * W.w, bw / 2 + 8), right - bw / 2);
      const cap = caps.find((c) => c.classList.contains("on"));
      const below = cap && x - bw / 2 < cap.offsetLeft + cap.offsetWidth + 16 ? cap.getBoundingClientRect().bottom - stage.getBoundingClientRect().top + 14 : 70;
      const y = Math.max((-tmp.y * 0.5 + 0.5) * W.h - 10, bh + below);
      T.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }

  const ro = new ResizeObserver(() => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    W.w = w; W.h = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    frame();
  });
  ro.observe(canvas);

  let io = null;
  if (!still) {
    io = new IntersectionObserver(([e]) => { clock3.getDelta(); renderer.setAnimationLoop(e.isIntersecting ? frame : null); });
    io.observe(stage);
  }

  function dispose() {
    renderer.setAnimationLoop(null);
    io && io.disconnect(); ro.disconnect();
    const seen = new Set();
    scene.traverse((o) => {
      if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
      if (o.material && !seen.has(o.material)) {
        seen.add(o.material);
        for (const v of Object.values(o.material.uniforms || o.material)) { const tx = v && v.value !== undefined ? v.value : v; if (tx && tx.isTexture) tx.dispose(); }
        o.material.dispose();
      }
    });
    envTex.dispose(); renderer.dispose();
  }
  addEventListener("pagehide", dispose, { once: true });
  frame();
  return { dispose };
}
