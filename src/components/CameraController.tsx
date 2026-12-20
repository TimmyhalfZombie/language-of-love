import { useEffect, useLayoutEffect, useMemo, useRef, type ComponentRef, type MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import gsap from 'gsap';
import * as THREE from 'three';
import type { ClumpData } from '../utils/daisyCoordinates';
import type { TextAtlas } from '../utils/textAtlas';
import { WordPicker, type PickHit } from '../utils/wordPicker';
import type { CameraState, DaisyUniforms } from '../animations/growthTimeline';

const DEG = Math.PI / 180;
const OVERVIEW_TARGET = new THREE.Vector3(0, 4.2, 0);
const TARGET_LERP_FACTOR = 0.25;
const RESET_DURATION = 1.2;
// Zoom: log-distance change per mouse-wheel notch (deltaY 100) → ~16 % closer per notch,
// so the overview → readable-text trip takes ~20 notches instead of ~80.
const ZOOM_LOG_PER_NOTCH = 0.18;
// How fast queued zoom glides out (per second); higher = snappier, lower = floatier.
const ZOOM_SMOOTHING = 11;
const MAX_DIST = 30;
// Auto-rotate only in the wide overview, and only after the user has been idle for a while,
// so the view never drifts away from the point being zoomed into.
const AUTO_ROTATE_MIN_DIST = 12;
const AUTO_ROTATE_IDLE_MS = 4000;
// Re-pick the surface under the cursor at most this often while the wheel keeps spinning.
const REPICK_MS = 120;
const REPICK_PX = 3;
// A click is a press that barely moved and was quick; it waits a moment so a double-click
// (zoom in) does not also scatter the flower.
const CLICK_MOVE_PX = 6;
const CLICK_MAX_MS = 400;
const CLICK_DELAY_MS = 300;
// Click interactions (timings must match wordShaders):
// 1. loves me / loves me not — the whole pluck + "loves me" + regrowth takes ~13 s
const PLUCK_TOTAL = 13.2;
// 3. translation wave — ring travel + hold + flip back
const WAVE_TOTAL = 8;
// 4. seeds — at most one new sprout every this many seconds; 5 slots, 4 visible at once
const SPROUT_GAP = 1.8;
const SPROUT_SLOTS = 5;
const COMP_STEM = 0;
const COMP_LEAF = 1;
const COMP_DISC = 2;
const COMP_RAY = 3;

type OrbitControlsHandle = ComponentRef<typeof OrbitControls>;

interface CameraControllerProps {
  cam: CameraState;
  uniforms: DaisyUniforms;
  daisy: ClumpData;
  atlas: TextAtlas;
  geometryRef: MutableRefObject<THREE.InstancedBufferGeometry | null>;
  unlocked: boolean;
  zoomedIn: boolean;
  onZoomChange: (zoomedIn: boolean) => void;
  onFirstInteract: () => void;
}

function computeCamPosition(
  radius: number,
  azDeg: number,
  elDeg: number,
  aspect: number,
  target: THREE.Vector3,
  out: THREE.Vector3
): void {
  const r = radius / Math.min(1, Math.max(0.2, aspect) * 0.95);
  const finalAz = azDeg * DEG;
  const finalEl = Math.max(2, elDeg) * DEG;
  out.set(
    target.x + r * Math.cos(finalEl) * Math.sin(finalAz),
    Math.max(0.25, target.y + r * Math.sin(finalEl)),
    target.z + r * Math.cos(finalEl) * Math.cos(finalAz)
  );
}

/**
 * Controls the camera during the 30 s opening choreography, then hands off seamlessly
 * to drei OrbitControls with wheel/pinch zoom-to-cursor and readable MIN_DIST limit.
 */
export default function CameraController({
  cam,
  uniforms,
  daisy,
  atlas,
  geometryRef,
  unlocked,
  onZoomChange,
  onFirstInteract,
}: CameraControllerProps) {
  const { camera, size, gl } = useThree();
  const controlsRef = useRef<OrbitControlsHandle>(null);
  const pickerRef = useRef<WordPicker | null>(null);

  const targetRef = useRef(new THREE.Vector3(0, 1.2, 0));
  const desiredTargetRef = useRef(new THREE.Vector3(0, 1.6, 0));
  const recenterActiveRef = useRef(false);
  const zoomedInRef = useRef(false);
  const tweenSwayRef = useRef<gsap.core.Tween | null>(null);

  // Zoom-to-point state: camera AND target are scaled about `anchor` (the sentence under the
  // cursor), so that point stays under the cursor and the camera ends up facing the text.
  const zoomVelRef = useRef(0); // pending log-distance change (negative = closer)
  const anchorRef = useRef(new THREE.Vector3());
  const lastPickRef = useRef({ x: -1, y: -1, t: 0 });
  const lastInteractMsRef = useRef(0);
  const sproutRef = useRef({ next: 0, last: -100 });

  // each flower's ray petals: their angle around the head (same formula as petalFrac in the
  // shader) and the sentences they are made of
  const petalsByFlower = useMemo(() => {
    const A = daisy.attributes;
    const out: Array<Array<{ frac: number; ids: number[] }>> = [];
    const maps: Array<Map<string, { frac: number; ids: number[] }>> = [];
    const up = new THREE.Vector3(0, 1, 0);
    const xAx = new THREE.Vector3(1, 0, 0);
    const r1 = new THREE.Vector3();
    const r2 = new THREE.Vector3();
    const d = new THREE.Vector3();
    for (let i = 0; i < daisy.count; i++) {
      if (Math.round(A.iMeta[i * 4]) !== COMP_RAY) continue;
      const fi = Math.round(A.iFlower[i * 4]);
      if (fi < 0 || fi > 8) continue;
      const hx = A.iHinge[i * 3], hy = A.iHinge[i * 3 + 1], hz = A.iHinge[i * 3 + 2];
      const key = `${hx.toFixed(4)},${hy.toFixed(4)},${hz.toFixed(4)}`;
      const m = (maps[fi] ??= new Map());
      let pt = m.get(key);
      if (!pt) {
        const ax = daisy.headAxes[fi].clone().normalize();
        r1.crossVectors(ax, Math.abs(ax.y) < 0.9 ? up : xAx).normalize();
        r2.crossVectors(ax, r1);
        d.set(hx, hy, hz).sub(daisy.headBases[fi]);
        pt = { frac: Math.atan2(d.dot(r2), d.dot(r1)) / (Math.PI * 2), ids: [] };
        m.set(key, pt);
      }
      pt.ids.push(i);
    }
    maps.forEach((m, fi) => (out[fi] = m ? [...m.values()] : []));
    return out;
  }, [daisy]);

  // the GPU picker is created lazily, the first time it is needed
  const getPicker = (): WordPicker | null => {
    if (!pickerRef.current && geometryRef.current) {
      pickerRef.current = new WordPicker(gl, geometryRef.current, uniforms, atlas, daisy.count);
    }
    return pickerRef.current;
  };

  const resetAnimRef = useRef({
    active: false,
    elapsed: 0,
    startTarget: new THREE.Vector3(),
    endTarget: new THREE.Vector3(),
    startSpherical: new THREE.Spherical(),
    endSpherical: new THREE.Spherical(),
  });

  // Compute readable MIN_DIST (~40 px tall typical RAY sentence), clamped [0.25, 1.2]
  const minDist = useMemo(() => {
    const persp = camera as THREE.PerspectiveCamera;
    const fovDeg = persp.fov || 38;
    const halfFovRad = THREE.MathUtils.degToRad(fovDeg * 0.5);
    const raw = (daisy.hTypical * size.height) / (2 * Math.tan(halfFovRad) * 40);
    return THREE.MathUtils.clamp(raw, 0.25, 1.2);
  }, [camera, daisy.hTypical, size.height]);

  const minDistRef = useRef(minDist);
  minDistRef.current = minDist;

  useEffect(() => {
    console.info(
      `[zoom] MIN_DIST=${minDist.toFixed(4)} (hTypical=${daisy.hTypical.toFixed(4)}, viewportH=${size.height})`
    );
  }, [minDist, daisy.hTypical, size.height]);

  // Fixed near = 0.01, far = 250
  useLayoutEffect(() => {
    const persp = camera as THREE.PerspectiveCamera;
    if (persp.near !== 0.01 || persp.far !== 250) {
      persp.near = 0.01;
      persp.far = 250;
      persp.updateProjectionMatrix();
    }
    camera.up.set(0, 1, 0);
  }, [camera]);

  const curves = useMemo(
    () =>
      [0, 1, 2].map(
        (i) =>
          new THREE.CubicBezierCurve3(
            daisy.stems[i].P0,
            daisy.stems[i].P1,
            daisy.stems[i].P2,
            daisy.stems[i].P3
          )
      ),
    [daisy.stems]
  );

  // Pre-allocated scratch helpers (zero per-frame GC)
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const centroid = useMemo(() => new THREE.Vector3(), []);
  const fixed = useMemo(() => new THREE.Vector3(), []);
  const nextTarget = useMemo(() => new THREE.Vector3(), []);
  const targetDelta = useMemo(() => new THREE.Vector3(), []);
  const endPosScratch = useMemo(() => new THREE.Vector3(), []);
  const offsetScratch = useMemo(() => new THREE.Vector3(), []);
  const interpSpherical = useMemo(() => new THREE.Spherical(), []);
  const ndcScratch = useMemo(() => new THREE.Vector3(), []);

  const view = useMemo(() => {
    const raw = new URLSearchParams(window.location.search).get('view');
    if (!raw) return null;
    const nums = raw.split(',').map(Number);
    return nums.length >= 4 && nums.every((n) => Number.isFinite(n)) ? nums : null;
  }, []);

  // Dispose GPU WordPicker on unmount or geometry/atlas dependency change
  useEffect(() => {
    return () => {
      pickerRef.current?.dispose();
      pickerRef.current = null;
    };
  }, [gl, uniforms, atlas, daisy.count]);

  // Initialize / hand off OrbitControls seamlessly when unlocked flips
  useLayoutEffect(() => {
    if (!unlocked) {
      tweenSwayRef.current?.kill();
      tweenSwayRef.current = null;
      resetAnimRef.current.active = false;
      recenterActiveRef.current = false;
      zoomVelRef.current = 0;
      zoomedInRef.current = false;
      onZoomChange(false);
      return;
    }

    const ctrl = controlsRef.current;
    if (!ctrl) return;

    if (view) {
      Object.assign(cam, { radius: view[0], az: view[1], el: view[2], ty: view[3], follow: 0 });
    }

    const aspect = size.width / Math.max(1, size.height);
    targetRef.current.set(0, cam.ty, 0);
    computeCamPosition(cam.radius, cam.az, cam.el, aspect, targetRef.current, camera.position);
    camera.up.set(0, 1, 0);

    desiredTargetRef.current.copy(targetRef.current);
    ctrl.target.copy(targetRef.current);
    ctrl.update();
  }, [unlocked, cam, camera, view, onZoomChange]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep references up to date for event handlers
  const sizeRef = useRef(size);
  sizeRef.current = size;

  // Capture-phase wheel/touch zoom-to-cursor, background double-click, Escape reset
  useEffect(() => {
    if (!unlocked) return;

    const dom = gl.domElement;
    const persp = camera as THREE.PerspectiveCamera;

    const ensurePicker = getPicker;

    const startResetToOverview = () => {
      const ctrl = controlsRef.current;
      if (!ctrl) return;

      const r = resetAnimRef.current;
      r.active = true;
      r.elapsed = 0;
      ctrl.enabled = false;
      r.startTarget.copy(ctrl.target);
      r.endTarget.copy(OVERVIEW_TARGET);

      offsetScratch.copy(camera.position).sub(ctrl.target);
      r.startSpherical.setFromVector3(offsetScratch);

      const aspect = sizeRef.current.width / Math.max(1, sizeRef.current.height);
      computeCamPosition(22, 228, 5, aspect, OVERVIEW_TARGET, endPosScratch);
      offsetScratch.copy(endPosScratch).sub(OVERVIEW_TARGET);
      r.endSpherical.setFromVector3(offsetScratch);

      // Take shortest azimuthal path
      let dTheta = r.endSpherical.theta - r.startSpherical.theta;
      while (dTheta > Math.PI) dTheta -= Math.PI * 2;
      while (dTheta < -Math.PI) dTheta += Math.PI * 2;
      r.endSpherical.theta = r.startSpherical.theta + dTheta;

      recenterActiveRef.current = false;
      zoomVelRef.current = 0;

      if (zoomedInRef.current) {
        zoomedInRef.current = false;
        onZoomChange(false);
        tweenSwayRef.current?.kill();
        tweenSwayRef.current = gsap.to(uniforms.uSway, {
          value: 1,
          duration: 0.4,
          ease: 'power2.out',
        });
      }
    };

    const cancelReset = () => {
      if (resetAnimRef.current.active) {
        resetAnimRef.current.active = false;
        if (controlsRef.current) {
          controlsRef.current.enabled = true;
        }
      }
    };

    const markInteract = () => {
      lastInteractMsRef.current = performance.now();
      onFirstInteract();
      cancelReset();
    };

    // A point on the ray through (clientX, clientY) at `dist` from the camera, used when the
    // cursor is over empty background (behaves like standard zoom-to-cursor).
    const rayPoint = (clientX: number, clientY: number, dist: number, out: THREE.Vector3) => {
      const rect = dom.getBoundingClientRect();
      ndcScratch.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
        0.5
      );
      ndcScratch.unproject(persp).sub(camera.position).normalize();
      return out.copy(camera.position).addScaledVector(ndcScratch, dist);
    };

    // Aim the zoom at the sentence under the cursor (or the ray point if none).
    // Throttled: while the wheel keeps spinning in place, reuse the last anchor.
    const aimAt = (clientX: number, clientY: number, force = false): PickHit | null => {
      const now = performance.now();
      const lp = lastPickRef.current;
      const moved = Math.hypot(clientX - lp.x, clientY - lp.y) > REPICK_PX;
      if (!force && !moved && now - lp.t < REPICK_MS) return null;
      lastPickRef.current = { x: clientX, y: clientY, t: now };
      const picker = ensurePicker();
      const hit = picker ? picker.pick(clientX, clientY, persp) : null;
      const ctrl = controlsRef.current;
      if (hit) {
        anchorRef.current.copy(hit.point);
      } else if (ctrl) {
        rayPoint(clientX, clientY, camera.position.distanceTo(ctrl.target), anchorRef.current);
      }
      return hit;
    };

    const wheelPixels = (e: WheelEvent) =>
      e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 100 : e.deltaY;

    const onWheel = (e: WheelEvent) => {
      // We own the wheel completely: no page scroll, no browser zoom (ctrl+wheel), no
      // OrbitControls dolly (its zoom is disabled; see <OrbitControls enableZoom={false}>).
      e.preventDefault();
      e.stopPropagation();
      markInteract();

      const notches = THREE.MathUtils.clamp(wheelPixels(e) / 100, -3, 3);
      if (notches < 0) {
        // zoom IN toward whatever is under the cursor
        recenterActiveRef.current = false;
        aimAt(e.clientX, e.clientY);
        zoomVelRef.current += notches * ZOOM_LOG_PER_NOTCH;
      } else if (notches > 0) {
        // zoom OUT straight back from the current target, then drift back to the clump
        const ctrl = controlsRef.current;
        if (ctrl) anchorRef.current.copy(ctrl.target);
        recenterActiveRef.current = true;
        zoomVelRef.current += notches * ZOOM_LOG_PER_NOTCH;
      }
    };

    let down = { x: 0, y: 0, t: 0 };
    let clickTimer: number | undefined;

    const onPointerDown = (e: PointerEvent) => {
      markInteract();
      recenterActiveRef.current = false;
      down = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    };

    // Click (or tap):
    //   white petals  -> 1. loves me, loves me not
    //   stem / leaf   -> 3. translation wave in the clicked sentence's language
    //   golden centre -> 4. seeds drift off and sprout a tiny daisy nearby
    const scatterAt = (clientX: number, clientY: number) => {
      const picker = ensurePicker();
      const hit = picker ? picker.pick(clientX, clientY, persp) : null;
      if (!hit) return;
      const A = daisy.attributes;
      const comp = Math.round(A.iMeta[hit.id * 4]);
      const fi = Math.round(A.iFlower[hit.id * 4]);
      const now = uniforms.uTime.value as number;

      if (comp === COMP_RAY && fi >= 0) {
        if (now - (uniforms.uPluckStart.value as number) < PLUCK_TOTAL) return;
        startPluck(fi, hit.id, now);
      } else if (comp === COMP_DISC && fi >= 0) {
        startSprout(fi, now);
      } else if (comp === COMP_STEM || comp === COMP_LEAF || comp >= 4) {
        if (now - (uniforms.uWaveStart.value as number) < WAVE_TOTAL) return;
        uniforms.uWaveStart.value = now;
        (uniforms.uWaveOrigin.value as THREE.Vector3).copy(hit.point);
        (uniforms.uWaveUV.value as THREE.Vector4).fromArray(A.iUV, hit.id * 4);
        const text = daisy.phraseLookup[hit.id]?.text;
        const entry = text ? atlas.entries.find((e) => e.text === text) : undefined;
        uniforms.uWaveAspect.value = entry ? entry.aspect : A.iShape[hit.id * 4] / A.iShape[hit.id * 4 + 1];
      }
    };

    const startPluck = (fi: number, clickedId: number, now: number) => {
      const petals = petalsByFlower[fi];
      if (!petals || petals.length < 2) return;
      const clicked = petals.find((pt) => pt.ids.includes(clickedId));
      const a0 = (clicked ? clicked.frac : petals[0].frac) - 0.004;
      const fract = (x: number) => x - Math.floor(x);
      const order = petals.map((pt) => ({ pt, a: fract(pt.frac - a0 + 1) })).sort((x, y) => x.a - y.a);
      const keys = uniforms.uPluckA.value as THREE.Vector4[];
      const flat = new Array(40).fill(2);
      order.slice(0, 40).forEach((o, k) => (flat[k] = o.a));
      keys.forEach((v, k) => v.set(flat[k * 4], flat[k * 4 + 1], flat[k * 4 + 2], flat[k * 4 + 3]));
      // the last petal's longest sentence becomes the "loves me" that floats up
      const last = order[Math.min(order.length, 40) - 1].pt;
      let hero = last.ids[0];
      for (const id of last.ids) if (daisy.attributes.iShape[id * 4] > daisy.attributes.iShape[hero * 4]) hero = id;
      uniforms.uPluckN.value = Math.min(order.length, 40);
      uniforms.uPluckA0.value = a0;
      uniforms.uPluckHero.value = hero;
      uniforms.uPluckF.value = fi;
      uniforms.uPluckStart.value = now;
    };

    const startSprout = (fi: number, now: number) => {
      const slots = uniforms.uSproutA.value as THREE.Vector4[];
      const spots = uniforms.uSproutPos.value as THREE.Vector3[];
      if (now - sproutRef.current.last < SPROUT_GAP) return;
      sproutRef.current.last = now;
      const k = sproutRef.current.next;
      sproutRef.current.next = (k + 1) % SPROUT_SLOTS;
      // the oldest sprout withers so at most four stay
      const old = slots[(k + 1) % SPROUT_SLOTS];
      if (old.w >= 0) old.y = Math.min(old.y, now);
      // land on the ground on the viewer's side of the clump (so it is seen), away from the others
      const viewAng = Math.atan2(camera.position.z, camera.position.x);
      const spot = new THREE.Vector3();
      for (let tries = 0; tries < 16; tries++) {
        const ang = viewAng + (Math.random() - 0.5) * 2.0;
        const r = 3.0 + Math.random() * 1.0;
        spot.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
        const clash = slots.some((s, j) => j !== k && s.w >= 0 && now - s.y < 0 && spots[j].distanceTo(spot) < 1.0);
        if (!clash) break;
      }
      spots[k].copy(spot);
      // yaw turns the little daisy's face (local +z) toward where the viewer is now
      const yaw = Math.atan2(camera.position.x - spot.x, camera.position.z - spot.z);
      slots[k].set(now, 1e6, yaw, fi);
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (moved > CLICK_MOVE_PX || e.timeStamp - down.t > CLICK_MAX_MS) return;
      const x = e.clientX;
      const y = e.clientY;
      window.clearTimeout(clickTimer);
      clickTimer = window.setTimeout(() => scatterAt(x, y), CLICK_DELAY_MS);
    };

    // 2-finger pinch: same zoom-to-point, anchored at the pinch midpoint
    let prevPinchDist = 0;

    const onTouchStart = (e: TouchEvent) => {
      markInteract();
      if (e.touches.length >= 2) {
        e.preventDefault();
      }
      if (e.touches.length === 2) {
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        prevPinchDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        aimAt((t0.clientX + t1.clientX) * 0.5, (t0.clientY + t1.clientY) * 0.5, true);
      } else {
        prevPinchDist = 0;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length < 2) return;
      e.preventDefault();
      lastInteractMsRef.current = performance.now();
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const midX = (t0.clientX + t1.clientX) * 0.5;
      const midY = (t0.clientY + t1.clientY) * 0.5;

      if (prevPinchDist > 1) {
        const ratio = dist / prevPinchDist;
        if (ratio > 1.002) {
          recenterActiveRef.current = false;
          aimAt(midX, midY);
          zoomVelRef.current -= Math.log(ratio);
        } else if (ratio < 0.998) {
          const ctrl = controlsRef.current;
          if (ctrl) anchorRef.current.copy(ctrl.target);
          recenterActiveRef.current = true;
          zoomVelRef.current -= Math.log(ratio);
        }
      }
      prevPinchDist = dist;
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        prevPinchDist = 0;
      }
    };

    const onGesture = (e: Event) => {
      e.preventDefault();
    };

    // Double-click a sentence: glide straight in to it, stopping at the readable limit.
    // Double-click empty background: glide back to the overview.
    const onDblClick = (e: MouseEvent) => {
      window.clearTimeout(clickTimer);
      markInteract();
      const hit = aimAt(e.clientX, e.clientY, true);
      if (hit === null) {
        startResetToOverview();
        return;
      }
      recenterActiveRef.current = false;
      const d = camera.position.distanceTo(hit.point);
      const goal = minDistRef.current * 1.02;
      zoomVelRef.current = d > goal ? Math.log(goal / d) : 0;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        startResetToOverview();
      }
    };

    // dev only: lets headless checks find what is under a screen point (never shipped in a build)
    if (import.meta.env.DEV) {
      (window as unknown as { __daisyPick?: unknown }).__daisyPick = (x: number, y: number) => {
        const hit = ensurePicker()?.pick(x, y, persp);
        if (!hit) return null;
        return {
          id: hit.id,
          comp: Math.round(daisy.attributes.iMeta[hit.id * 4]),
          flower: Math.round(daisy.attributes.iFlower[hit.id * 4]),
        };
      };
    }

    dom.addEventListener('wheel', onWheel, { capture: true, passive: false });
    dom.addEventListener('pointerdown', onPointerDown, { capture: true });
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('touchstart', onTouchStart, { capture: true, passive: false });
    dom.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
    dom.addEventListener('touchend', onTouchEnd, { capture: true });
    dom.addEventListener('touchcancel', onTouchEnd, { capture: true });
    dom.addEventListener('dblclick', onDblClick);
    window.addEventListener('gesturestart', onGesture, { passive: false });
    window.addEventListener('gesturechange', onGesture, { passive: false });
    window.addEventListener('keydown', onKeyDown);

    return () => {
      dom.removeEventListener('wheel', onWheel, { capture: true });
      dom.removeEventListener('pointerdown', onPointerDown, { capture: true });
      dom.removeEventListener('pointerup', onPointerUp);
      window.clearTimeout(clickTimer);
      dom.removeEventListener('touchstart', onTouchStart, { capture: true });
      dom.removeEventListener('touchmove', onTouchMove, { capture: true });
      dom.removeEventListener('touchend', onTouchEnd, { capture: true });
      dom.removeEventListener('touchcancel', onTouchEnd, { capture: true });
      dom.removeEventListener('dblclick', onDblClick);
      window.removeEventListener('gesturestart', onGesture);
      window.removeEventListener('gesturechange', onGesture);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    unlocked,
    gl,
    camera,
    geometryRef,
    uniforms,
    atlas,
    daisy.count,
    onFirstInteract,
    onZoomChange,
    offsetScratch,
    endPosScratch,
    ndcScratch,
  ]);

  // Target easing & reset glide run BEFORE drei OrbitControls.update() (priority -2 vs -1)
  useFrame((_, dt) => {
    if (!unlocked) return;
    const ctrl = controlsRef.current;
    if (!ctrl) return;

    const clampedDt = Math.min(dt, 0.05);
    const reset = resetAnimRef.current;

    if (reset.active) {
      reset.elapsed += clampedDt;
      const rawT = Math.min(1, reset.elapsed / RESET_DURATION);
      const easeT = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;

      ctrl.target.lerpVectors(reset.startTarget, reset.endTarget, easeT);
      interpSpherical.set(
        THREE.MathUtils.lerp(reset.startSpherical.radius, reset.endSpherical.radius, easeT),
        THREE.MathUtils.lerp(reset.startSpherical.phi, reset.endSpherical.phi, easeT),
        THREE.MathUtils.lerp(reset.startSpherical.theta, reset.endSpherical.theta, easeT)
      );
      offsetScratch.setFromSpherical(interpSpherical);
      camera.position.copy(ctrl.target).add(offsetScratch);
      camera.up.set(0, 1, 0);
      camera.lookAt(ctrl.target);

      if (rawT >= 1) {
        desiredTargetRef.current.copy(reset.endTarget);
        reset.active = false;
        ctrl.enableDamping = false;
        ctrl.update();
        ctrl.enableDamping = true;
        ctrl.enabled = true;
      }
      return;
    }

    // ---- zoom to point: glide the queued zoom out smoothly, scaling camera AND target about
    // the anchor (the sentence under the cursor). The anchor stays put on screen, the view
    // direction is preserved, and the camera converges onto the text itself, never into
    // the empty space between the flowers.
    const zv = zoomVelRef.current;
    if (Math.abs(zv) > 1e-5) {
      const step = zv * (1 - Math.exp(-ZOOM_SMOOTHING * clampedDt));
      zoomVelRef.current = zv - step;
      let s = Math.exp(step);
      const anchor = anchorRef.current;
      if (s < 1) {
        // the limit: never closer to the text than the readable MIN_DIST
        const dA = camera.position.distanceTo(anchor);
        const sMin = dA > 1e-6 ? minDistRef.current / dA : 1;
        if (sMin >= 1) {
          s = 1;
          zoomVelRef.current = 0;
        } else if (s < sMin) {
          s = sMin;
          zoomVelRef.current = 0;
        }
      } else {
        const dT = camera.position.distanceTo(ctrl.target);
        const sMax = dT > 1e-6 ? MAX_DIST / dT : 1;
        if (s > sMax) {
          s = Math.max(1, sMax);
          zoomVelRef.current = 0;
        }
      }
      if (s !== 1) {
        camera.position.sub(anchor).multiplyScalar(s).add(anchor);
        ctrl.target.sub(anchor).multiplyScalar(s).add(anchor);
      }
    }

    const alpha = 1 - Math.pow(1 - TARGET_LERP_FACTOR, clampedDt * 60);

    if (!recenterActiveRef.current) {
      // nothing else steers the target: keep the recenter helper in sync with the zoom
      desiredTargetRef.current.copy(ctrl.target);
    } else {
      const dist = camera.position.distanceTo(ctrl.target);
      const recenterW = THREE.MathUtils.smoothstep(dist, 8, 20);
      if (recenterW > 1e-4) {
        desiredTargetRef.current.lerp(OVERVIEW_TARGET, recenterW * alpha);
        if (desiredTargetRef.current.distanceToSquared(OVERVIEW_TARGET) < 1e-6 && dist > 19.5) {
          recenterActiveRef.current = false;
        }
      }
    }

    nextTarget.copy(ctrl.target).lerp(desiredTargetRef.current, alpha);
    targetDelta.subVectors(nextTarget, ctrl.target);
    if (targetDelta.lengthSq() > 1e-12) {
      ctrl.target.copy(nextTarget);
      camera.position.add(targetDelta);
    }
  }, -2);

  // Opening choreography + post-unlock sway hold
  useFrame((_, dt) => {

    if (!unlocked) {
      if (view) {
        Object.assign(cam, { radius: view[0], az: view[1], el: view[2], ty: view[3], follow: 0 });
      }

      centroid.set(0, 0, 0);
      for (let i = 0; i < 3; i++) {
        const tipT = uniforms.uTip.value[i];
        const budS = uniforms.uBud.value[i];
        curves[i].getPoint(tipT, tmp);
        tmp.y += 0.25 + 0.4 * budS;
        centroid.add(tmp);
      }
      centroid.multiplyScalar(1 / 3);

      fixed.set(0, cam.ty, 0);
      targetRef.current.copy(fixed).lerp(centroid, cam.follow);

      const aspect = size.width / Math.max(1, size.height);
      computeCamPosition(cam.radius, cam.az, cam.el, aspect, targetRef.current, camera.position);
      camera.up.set(0, 1, 0);
      camera.lookAt(targetRef.current);
      return;
    }

    const ctrl = controlsRef.current;
    if (!ctrl || resetAnimRef.current.active) return;

    // Ensure world +Y up vector always
    camera.up.set(0, 1, 0);

    const dist = camera.position.distanceTo(ctrl.target);

    // Slow auto-rotate only in the wide overview after a few idle seconds; never while zooming.
    ctrl.autoRotate =
      !zoomedInRef.current &&
      dist > AUTO_ROTATE_MIN_DIST &&
      Math.abs(zoomVelRef.current) < 1e-4 &&
      performance.now() - lastInteractMsRef.current > AUTO_ROTATE_IDLE_MS;

    // Hold flower still & stop autoRotate when zoomed in (< 3), restore when > 4
    if (!zoomedInRef.current && dist < 3) {
      zoomedInRef.current = true;
      onZoomChange(true);
      tweenSwayRef.current?.kill();
      tweenSwayRef.current = gsap.to(uniforms.uSway, {
        value: 0,
        duration: 0.4,
        ease: 'power2.out',
      });
    } else if (zoomedInRef.current && dist > 4) {
      zoomedInRef.current = false;
      onZoomChange(false);
      tweenSwayRef.current?.kill();
      tweenSwayRef.current = gsap.to(uniforms.uSway, {
        value: 1,
        duration: 0.4,
        ease: 'power2.out',
      });
    }

    void dt;
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={unlocked}
      enableDamping
      dampingFactor={0.06}
      // zoom is handled above (zoom-to-text with a readable limit); OrbitControls only rotates
      enableZoom={false}
      enablePan={false}
      rotateSpeed={0.6}
      // the readable limit is enforced against the text surface in the zoom code; a tiny
      // minDistance here just keeps OrbitControls from fighting it
      minDistance={0.05}
      maxDistance={MAX_DIST}
      maxPolarAngle={Math.PI / 2 - 0.04}
      autoRotateSpeed={0.35}
    />
  );
}
