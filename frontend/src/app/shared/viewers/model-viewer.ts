import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, input, signal, viewChild } from '@angular/core';
import { fileExtension } from '@domain/models';
import type * as THREE from 'three';

const SCRIPT_URL = '/vendor/occt/occt-import-js.js';
const WASM_URL = '/vendor/occt/occt-import-js.wasm';

let occtScript: Promise<void> | null = null;

/** Adds the occt-import-js script once; it defines window.occtimportjs. */
function loadOcctScript(): Promise<void> {
  if (window.occtimportjs) return Promise.resolve();
  occtScript ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      occtScript = null;
      script.remove();
      reject(new Error('occt-import-js could not be loaded'));
    };
    document.head.appendChild(script);
  });
  return occtScript;
}

interface OcctMesh {
  color?: number[];
  attributes: { position: { array: number[] }; normal?: { array: number[] } };
  index: { array: number[] };
  brep_faces?: { first: number; last: number; color: number[] | null }[];
}
interface OcctResult {
  success: boolean;
  meshes: OcctMesh[];
}
interface Occt {
  ReadStepFile(content: Uint8Array, params: null): OcctResult;
  ReadIgesFile(content: Uint8Array, params: null): OcctResult;
}

/** 3D view (STEP / IGES): occt-import-js reads the file, three.js draws it. Both are imported on demand. */
@Component({
  selector: 'app-model-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './viewer.scss',
  template: `
    <div class="toolbar">
      <button type="button" class="btn btn--ghost btn--sm" (click)="fit()">ملاءمة</button>
      <button type="button" class="btn btn--ghost btn--sm" [class.is-active]="wireframe()" (click)="toggleWireframe()">
        إطار سلكي
      </button>
    </div>
    <div class="stage" #host></div>
    @if (state() === 'loading') {
      <div class="status">جاري التحميل…</div>
    } @else if (state() === 'error') {
      <div class="status error">تعذّر قراءة النموذج</div>
    }
  `,
})
export class ModelViewer {
  readonly blob = input.required<Blob>();
  readonly fileName = input('');

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly wireframe = signal(false);

  private session: {
    fit(): void;
    setWireframe(on: boolean): void;
    dispose(): void;
  } | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.dispose());

    effect((onCleanup) => {
      const blob = this.blob();
      const name = this.fileName();
      const el = this.host().nativeElement;
      let cancelled = false;
      onCleanup(() => {
        cancelled = true;
        this.dispose();
      });
      this.state.set('loading');
      void (async () => {
        try {
          const [THREE, controlsModule, , bytes] = await Promise.all([
            import('three'),
            import('three/examples/jsm/controls/OrbitControls.js'),
            loadOcctScript(),
            blob.arrayBuffer(),
          ]);
          if (cancelled) return;
          const init = window.occtimportjs!;
          const occt = (await init({ locateFile: (f) => (f.endsWith('.wasm') ? WASM_URL : f) })) as Occt;
          if (cancelled) return;
          const content = new Uint8Array(bytes);
          const ext = fileExtension(name);
          const result = ext === 'iges' || ext === 'igs' ? occt.ReadIgesFile(content, null) : occt.ReadStepFile(content, null);
          if (!result.success || result.meshes.length === 0) throw new Error('read failed');
          this.session = buildScene(THREE, controlsModule.OrbitControls, el, result);
          this.session.setWireframe(this.wireframe());
          if (!cancelled) this.state.set('ready');
        } catch (error) {
          console.error('3D viewer could not read the model', error);
          if (!cancelled) this.state.set('error');
        }
      })();
    });
  }

  protected fit(): void {
    this.session?.fit();
  }

  protected toggleWireframe(): void {
    this.wireframe.update((w) => !w);
    this.session?.setWireframe(this.wireframe());
  }

  private dispose(): void {
    this.session?.dispose();
    this.session = null;
  }
}

function buildScene(
  T: typeof THREE,
  Controls: typeof import('three/examples/jsm/controls/OrbitControls.js').OrbitControls,
  host: HTMLElement,
  result: OcctResult,
) {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(45, 1, 0.1, 1000);
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.domElement.style.display = 'block';
  host.appendChild(renderer.domElement);

  scene.add(new T.HemisphereLight(0xffffff, 0x556655, 1.1));
  const sun = new T.DirectionalLight(0xffffff, 1.6);
  sun.position.set(1, 2, 3);
  camera.add(sun);
  scene.add(camera);

  const group = new T.Group();
  const materials: THREE.MeshStandardMaterial[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const neutral = new T.Color(0x9aa5a1);
  for (const m of result.meshes) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(m.attributes.position.array, 3));
    if (m.attributes.normal) geometry.setAttribute('normal', new T.Float32BufferAttribute(m.attributes.normal.array, 3));
    geometry.setIndex(new T.Uint32BufferAttribute(m.index.array, 1));
    if (!m.attributes.normal) geometry.computeVertexNormals();

    const faces = (m.brep_faces ?? []).filter((f) => f.color);
    const vertexCount = m.attributes.position.array.length / 3;
    let vertexColors = false;
    if (faces.length > 0) {
      // Per-face colors: un-share vertices so each triangle can carry its face's color.
      const flat = geometry.toNonIndexed();
      geometry.dispose();
      const colors = new Float32Array(vertexCount > 0 ? flat.getAttribute('position').count * 3 : 0);
      const base = m.color ?? [neutral.r, neutral.g, neutral.b];
      for (let i = 0; i < colors.length; i += 3) colors.set(base, i);
      for (const f of faces) {
        for (let tri = f.first; tri <= f.last; tri++) {
          for (let v = 0; v < 3; v++) colors.set(f.color!, (tri * 3 + v) * 3);
        }
      }
      flat.setAttribute('color', new T.BufferAttribute(colors, 3));
      geometries.push(flat);
      vertexColors = true;
      addMesh(flat);
    } else {
      geometries.push(geometry);
      addMesh(geometry, m.color);
    }

    function addMesh(g: THREE.BufferGeometry, color?: number[]) {
      const material = new T.MeshStandardMaterial({
        color: vertexColors ? 0xffffff : color ? new T.Color(color[0], color[1], color[2]) : neutral,
        vertexColors,
        metalness: 0.15,
        roughness: 0.65,
        side: T.DoubleSide,
      });
      materials.push(material);
      group.add(new T.Mesh(g, material));
    }
  }
  scene.add(group);

  const controls = new Controls(camera, renderer.domElement);
  controls.enableDamping = true;

  const fit = () => {
    const box = new T.Box3().setFromObject(group);
    const size = box.getSize(new T.Vector3());
    const center = box.getCenter(new T.Vector3());
    const radius = Math.max(size.length() / 2, 1e-6);
    const dist = radius / Math.sin((camera.fov * Math.PI) / 360);
    camera.near = dist / 100;
    camera.far = dist * 100;
    camera.position.copy(center).add(new T.Vector3(1, 0.8, 1.2).normalize().multiplyScalar(dist));
    camera.updateProjectionMatrix();
    controls.target.copy(center);
    controls.update();
  };

  const resize = () => {
    const w = Math.max(host.clientWidth, 1);
    const h = Math.max(host.clientHeight, 1);
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  fit();

  let frame = 0;
  const loop = () => {
    frame = requestAnimationFrame(loop);
    controls.update();
    renderer.render(scene, camera);
  };
  loop();

  return {
    fit,
    setWireframe(on: boolean) {
      for (const m of materials) m.wireframe = on;
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
