import { useEffect, useLayoutEffect, useMemo, useRef, type ComponentRef, type MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import gsap from 'gsap';
import * as THREE from 'three';
import type { ClumpData, PhraseInfo } from '../utils/daisyCoordinates';
import type { TextAtlas } from '../utils/textAtlas';
import { WordPicker, type PickHit } from '../utils/wordPicker';
import type { CameraState, DaisyUniforms } from '../animations/growthTimeline';

const DEG = Math.PI / 180;
const OVERVIEW_TARGET = new THREE.Vector3(0, 4.2, 0);
const ZOOM_SPEED = 0.9;
const TARGET_LERP_FACTOR = 0.25;
const RESET_DURATION = 1.2;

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
  onCaptionChange: (phrase: PhraseInfo | null) => void;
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
  zoomedIn,
  onZoomChange,
  onCaptionChange,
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
  const lastCaptionMsRef = useRef(0);
  const lastCaptionRef = useRef<PhraseInfo | null>(null);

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
      zoomedInRef.current = false;
      lastCaptionRef.current = null;
      lastCaptionMsRef.current = 0;
      onZoomChange(false);
      onCaptionChange(null);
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
  }, [unlocked, cam, camera, view, onZoomChange, onCaptionChange]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep references up to date for event handlers
  const sizeRef = useRef(size);
  sizeRef.current = size;

  // Capture-phase wheel/touch zoom-to-cursor, background double-click, Escape reset
  useEffect(() => {
    if (!unlocked) return;

    const dom = gl.domElement;
    const persp = camera as THREE.PerspectiveCamera;

    const ensurePicker = (): WordPicker | null => {
      if (!pickerRef.current && geometryRef.current) {
        pickerRef.current = new WordPicker(gl, geometryRef.current, uniforms, atlas, daisy.count);
      }
      return pickerRef.current;
    };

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
      if (lastCaptionRef.current !== null) {
        lastCaptionRef.current = null;
        onCaptionChange(null);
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

    const zoomScaleNotch = Math.pow(0.95, -ZOOM_SPEED);
    const notchFraction = 1 - 1 / zoomScaleNotch;

    const onWheel = (e: WheelEvent) => {
      onFirstInteract();
      cancelReset();

      if (e.deltaY < 0) {
        recenterActiveRef.current = false;
        const picker = ensurePicker();
        const hit = picker ? picker.pick(e.clientX, e.clientY, persp) : null;
        if (hit) {
          const distToHit = camera.position.distanceTo(hit.point);
          if (distToHit <= minDistRef.current + 1e-4) {
            // Do not pass through a picked surface closer than MIN_DIST
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          desiredTargetRef.current.lerp(hit.point, notchFraction);
        }
      } else if (e.deltaY > 0) {
        recenterActiveRef.current = true;
      }
    };

    const onPointerDown = () => {
      onFirstInteract();
      cancelReset();
      recenterActiveRef.current = false;
    };

    // 2-finger pinch zoom-to-midpoint
    let prevPinchDist = 0;
    let pinchMidX = 0;
    let pinchMidY = 0;
    let pinchHit: PickHit | null = null;
    let lastPickMidX = -1;
    let lastPickMidY = -1;

    const onTouchStart = (e: TouchEvent) => {
      onFirstInteract();
      cancelReset();
      if (e.touches.length >= 2) {
        e.preventDefault();
      }
      if (e.touches.length === 2) {
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        prevPinchDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        pinchMidX = (t0.clientX + t1.clientX) * 0.5;
        pinchMidY = (t0.clientY + t1.clientY) * 0.5;
        const picker = ensurePicker();
        pinchHit = picker ? picker.pick(pinchMidX, pinchMidY, persp) : null;
        lastPickMidX = pinchMidX;
        lastPickMidY = pinchMidY;
      } else {
        prevPinchDist = 0;
        pinchHit = null;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length < 2) return;
      e.preventDefault();
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      pinchMidX = (t0.clientX + t1.clientX) * 0.5;
      pinchMidY = (t0.clientY + t1.clientY) * 0.5;

      if (prevPinchDist > 1) {
        const ratio = dist / prevPinchDist;
        if (ratio > 1.002) {
          recenterActiveRef.current = false;
          if (!pinchHit || Math.hypot(pinchMidX - lastPickMidX, pinchMidY - lastPickMidY) > 16) {
            const picker = ensurePicker();
            pinchHit = picker ? picker.pick(pinchMidX, pinchMidY, persp) : null;
            lastPickMidX = pinchMidX;
            lastPickMidY = pinchMidY;
          }
          if (pinchHit) {
            const distToHit = camera.position.distanceTo(pinchHit.point);
            if (distToHit <= minDistRef.current + 1e-4) {
              const ctrl = controlsRef.current;
              if (ctrl) {
                ctrl.target.lerp(pinchHit.point, 0.5);
                desiredTargetRef.current.copy(pinchHit.point);
              }
            } else {
              const f = THREE.MathUtils.clamp(1 - 1 / Math.pow(ratio, ZOOM_SPEED), 0, 0.35);
              desiredTargetRef.current.lerp(pinchHit.point, f);
            }
          }
        } else if (ratio < 0.998) {
          recenterActiveRef.current = true;
        }
      }
      prevPinchDist = dist;
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        prevPinchDist = 0;
        pinchHit = null;
      }
    };

    const onGesture = (e: Event) => {
      e.preventDefault();
    };

    const onDblClick = (e: MouseEvent) => {
      const picker = ensurePicker();
      const hit = picker ? picker.pick(e.clientX, e.clientY, persp) : null;
      if (hit === null) {
        startResetToOverview();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        startResetToOverview();
      }
    };

    dom.addEventListener('wheel', onWheel, { capture: true, passive: false });
    dom.addEventListener('pointerdown', onPointerDown, { capture: true });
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
    onCaptionChange,
    offsetScratch,
    endPosScratch,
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

    const alpha = 1 - Math.pow(1 - TARGET_LERP_FACTOR, clampedDt * 60);

    if (recenterActiveRef.current) {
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

  // Opening choreography + post-unlock sway hold & center-screen caption
  useFrame((_, dt) => {
    const persp = camera as THREE.PerspectiveCamera;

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

    // Center-screen language caption when distance < 3 (throttled <= 250 ms)
    if (dist < 3) {
      const now = performance.now();
      if (now - lastCaptionMsRef.current >= 250) {
        lastCaptionMsRef.current = now;
        if (!pickerRef.current && geometryRef.current) {
          pickerRef.current = new WordPicker(gl, geometryRef.current, uniforms, atlas, daisy.count);
        }
        const picker = pickerRef.current;
        if (picker) {
          const rect = gl.domElement.getBoundingClientRect();
          const hit = picker.pick(
            rect.left + rect.width * 0.5,
            rect.top + rect.height * 0.5,
            persp
          );
          const info = hit ? (daisy.phraseLookup[hit.id] ?? null) : null;
          if (
            info?.lang !== lastCaptionRef.current?.lang ||
            info?.text !== lastCaptionRef.current?.text
          ) {
            lastCaptionRef.current = info;
            onCaptionChange(info);
          }
        }
      }
    } else if (lastCaptionRef.current !== null) {
      lastCaptionRef.current = null;
      onCaptionChange(null);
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
      enableZoom
      zoomSpeed={ZOOM_SPEED}
      enablePan={false}
      rotateSpeed={0.6}
      minDistance={minDist}
      maxDistance={30}
      maxPolarAngle={Math.PI / 2 - 0.04}
      autoRotate={unlocked && !zoomedIn}
      autoRotateSpeed={0.35}
    />
  );
}
