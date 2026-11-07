# Mettle website

Static site, version 3 (the War Room). No framework, no install step.

| File | What it is |
|---|---|
| `index.html` | All content and markup |
| `styles.css` | Design tokens, layout, sections |
| `main.js` | Nav, signup forms, verdict cards, evidence tabs, GSAP motion, loads the 3D scene |
| `warroom.js` | The Engineering War Room: four engineers, the room, animation clips and the scroll script. Imported only when the visitor nears it |
| `build.sh` | Production build: minified copy in `dist/` |

Runtime libraries come from jsDelivr: GSAP 3.13 (+ ScrollTrigger, SplitText) and Three.js r181.

## Run locally

```sh
python3 -m http.server 8081   # then open http://localhost:8081
```

Use a server, not `file://`: `scene.js` is an ES module.

## Before launch

1. **Signup backend.** Set `SIGNUP_ENDPOINT` at the top of `main.js` to a URL that accepts `POST {"email": "..."}` as JSON (Formspree, Tally, your API). Until then the forms say signup isn't connected and send nothing.
2. **Placeholders.** The founder story and testimonials are hidden (`.placeholder-block[hidden]` in `index.html`). Add real ones before showing them.
3. **Example review.** The PR #812 review, test counts and file names are illustrative and labelled as an example.

## Deploy

```sh
./build.sh            # writes dist/
```

Upload `dist/` to any static host (Netlify, Vercel, Cloudflare Pages, S3 + CloudFront). Turn on gzip/brotli and long cache headers for `.css`/`.js`; most hosts do this by default.

## The War Room (v3)

**How it plays.** The section pins for 560% of the viewport on desktop (330% on phones). Scroll progress is the playhead:
`SCORE` (gestures), `CAMERA` (shots) and the dialogue lines are all pure functions of progress, so scrolling up rewinds exactly.
Breathing, blinking, typing and talking mouths run on real time underneath.

**Dialogue lives in the HTML.** Each line is an `<li data-who data-in data-out>` in "Read the script" (`index.html`).
The scene reads its speech bubbles from that list, so the text is accessible, indexable and edited in one place.

**Characters are built in code** (`buildEngineer` in `warroom.js`): a bone hierarchy plus primitives, animated only
through `AnimationMixer` clips layered additively. They are a stylized "designer toy" look, not film-quality models.

### Replacing them with artist-made GLB characters

Ask for four rigged, seated characters as `.glb` (Draco or meshopt compressed, ≤ 1.5 MB each, ≤ 15k triangles, 1K textures)
in the art direction of the brief (messy hair, beards, thick glasses, oversized hoodies; stylized, not childish).

| Requirement | Value |
|---|---|
| Bones (names used by the clips) | `hips, spine, chest, neck, head, shoulderL/R, elbowL/R, handL/R` |
| Face controls (bones or morph targets) | `lidL/R` (blink), `browL/R`, `mouth` (talk) |
| Clips, or let `warroom.js` keep generating them | `lookCenter, look:<name>, inspect, shrug, present, crossArms, shakeHead, nod, point, react, whisper, drink, breathe, sway, blink, type, talk` |
| Pose | Seated, facing +Z, hips at 0.5 m, forearms resting forward (typing) |

Swap point: replace the body of `buildEngineer` with a `GLTFLoader` load that returns the same `{ root, rest, anchor, head, mixer }`.
Everything else (score, camera, bubbles) stays as is.
