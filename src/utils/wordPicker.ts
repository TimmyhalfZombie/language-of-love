import * as THREE from 'three';
import { pickVertex, pickFragment } from '../shaders/wordShaders';
import type { TextAtlas } from './textAtlas';
import type { DaisyUniforms } from '../animations/growthTimeline';

export interface PickHit {
  id: number;
  point: THREE.Vector3;
}

/**
 * On-demand 1x1 GPU picker for instanced sentence quads.
 * Uses FloatType (worldPos + 1-based id in a single pass) when EXT_color_buffer_float is available,
 * and falls back cleanly to two 1x1 RGBA8 passes otherwise.
 */
export class WordPicker {
  private gl: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private material: THREE.ShaderMaterial;
  private mesh: THREE.Mesh;
  private rt: THREE.WebGLRenderTarget;
  private hasFloatRT: boolean;
  private floatBuf = new Float32Array(4);
  private byteBuf = new Uint8Array(4);
  private clearColor = new THREE.Color();
  private rayDir = new THREE.Vector3();
  private ndc = new THREE.Vector3();
  private count: number;

  constructor(
    gl: THREE.WebGLRenderer,
    geometry: THREE.InstancedBufferGeometry,
    uniforms: DaisyUniforms,
    atlas: TextAtlas,
    count: number
  ) {
    this.gl = gl;
    this.count = count;

    const ctx = gl.getContext();
    this.hasFloatRT =
      gl.capabilities.isWebGL2 &&
      (gl.extensions.has('EXT_color_buffer_float') || Boolean(ctx.getExtension('EXT_color_buffer_float')));

    this.rt = new THREE.WebGLRenderTarget(1, 1, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      type: this.hasFloatRT ? THREE.FloatType : THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
    });

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        ...uniforms,
        uMap: { value: atlas.texture },
        uAtlasSize: { value: new THREE.Vector2(atlas.canvas.width, atlas.canvas.height) },
        uPickMode: { value: this.hasFloatRT ? 0 : 1 },
      },
      vertexShader: pickVertex,
      fragmentShader: pickFragment,
      side: THREE.DoubleSide,
      depthTest: true,
      depthWrite: true,
      transparent: false,
      blending: THREE.NoBlending,
    });

    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.mesh);
  }

  pick(clientX: number, clientY: number, camera: THREE.PerspectiveCamera): PickHit | null {
    const rect = this.gl.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    if (localX < 0 || localY < 0 || localX >= rect.width || localY >= rect.height) {
      return null;
    }

    const prevTarget = this.gl.getRenderTarget();
    const prevAutoClear = this.gl.autoClear;
    const prevClearAlpha = this.gl.getClearAlpha();
    this.gl.getClearColor(this.clearColor);
    // Only restore a view offset that was actually ACTIVE before picking. After
    // clearViewOffset() three.js keeps `camera.view` (enabled = false) holding the last 1×1
    // pick window; re-applying that would lock the main camera onto a single pixel and
    // break the whole view from the second pick on.
    const prevView = camera.view && camera.view.enabled ? { ...camera.view } : null;

    let hit: PickHit | null = null;

    try {
      camera.setViewOffset(rect.width, rect.height, localX, localY, 1, 1);
      camera.updateProjectionMatrix();
      this.gl.autoClear = false;
      this.gl.setRenderTarget(this.rt);
      this.gl.setClearColor(0x000000, 0);

      if (this.hasFloatRT) {
        this.material.uniforms.uPickMode.value = 0;
        this.gl.clear(true, true, false);
        this.gl.render(this.scene, camera);
        this.gl.readRenderTargetPixels(this.rt, 0, 0, 1, 1, this.floatBuf);

        const rawId = this.floatBuf[3];
        if (rawId >= 0.5) {
          const id = Math.round(rawId) - 1;
          if (id >= 0 && id < this.count) {
            hit = {
              id,
              point: new THREE.Vector3(this.floatBuf[0], this.floatBuf[1], this.floatBuf[2]),
            };
          }
        }
      } else {
        // Fallback pass A: 24-bit instance ID
        this.material.uniforms.uPickMode.value = 1;
        this.gl.clear(true, true, false);
        this.gl.render(this.scene, camera);
        this.gl.readRenderTargetPixels(this.rt, 0, 0, 1, 1, this.byteBuf);

        if (this.byteBuf[3] > 0) {
          const rawId = this.byteBuf[0] + this.byteBuf[1] * 256 + this.byteBuf[2] * 65536;
          const id = rawId - 1;
          if (id >= 0 && id < this.count) {
            // Fallback pass B: 24-bit distance
            this.material.uniforms.uPickMode.value = 2;
            this.gl.clear(true, true, false);
            this.gl.render(this.scene, camera);
            this.gl.readRenderTargetPixels(this.rt, 0, 0, 1, 1, this.byteBuf);
            const q = this.byteBuf[0] + this.byteBuf[1] * 256 + this.byteBuf[2] * 65536;
            const dist = (q / 16777215) * 100;

            this.ndc.set((localX / rect.width) * 2 - 1, -(localY / rect.height) * 2 + 1, 0.5);
            this.ndc.unproject(camera);
            this.rayDir.copy(this.ndc).sub(camera.position).normalize();
            hit = {
              id,
              point: camera.position.clone().addScaledVector(this.rayDir, dist),
            };
          }
        }
      }
    } finally {
      if (prevView) {
        camera.setViewOffset(
          prevView.fullWidth,
          prevView.fullHeight,
          prevView.offsetX,
          prevView.offsetY,
          prevView.width,
          prevView.height
        );
      } else {
        camera.clearViewOffset();
      }
      camera.updateProjectionMatrix();
      this.gl.setRenderTarget(prevTarget);
      this.gl.setClearColor(this.clearColor, prevClearAlpha);
      this.gl.autoClear = prevAutoClear;
    }

    return hit;
  }

  dispose(): void {
    this.rt.dispose();
    this.material.dispose();
  }
}
