import { useCallback, useImperativeHandle, useInsertionEffect, useLayoutEffect, useMemo, useRef, type Ref } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { MathUtils, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { chassis, doorway } from './bus';
import type { Vehicle } from '../presentation/project-runtime';

export type CameraActions = { zoom: (factor: number) => void; turn: (angle: number) => void };

type SceneProps = {
  vehicle: Vehicle;
  input: { door: number; reset: number };
  actions: Ref<CameraActions>;
  labels: Map<number, HTMLElement>;
  onLoss: () => void;
};

function Camera({ vehicle, input, actions, labels, onLoss }: SceneProps) {
  const { camera, gl, size, invalidate } = useThree();
  const controls = useMemo(() => new OrbitControls(camera), [camera]);
  const homeDistance = useRef(0);
  const bounds = useMemo(() => [-.3, vehicle.length + .1].flatMap(x =>
    [0, 3.34].flatMap(y => [-1.4, 1.4].map(z => new Vector3(x, y, z)))
  ), [vehicle.length]);
  const focus = vehicle.doors.find(d => d.number === input.door);

  useLayoutEffect(() => {
    const redraw = () => invalidate();
    controls.enablePan = false;
    controls.minPolarAngle = .16;
    controls.maxPolarAngle = Math.PI / 2 - .04;
    controls.minDistance = 3;
    controls.maxDistance = 85;
    controls.connect(gl.domElement);
    controls.addEventListener('change', redraw);
    if (gl.getContext().isContextLost()) onLoss();
    return () => {
      controls.removeEventListener('change', redraw);
      controls.dispose();
    };
  }, [controls, gl, invalidate, onLoss]);

  useLayoutEffect(() => {
    const aspect = size.width / size.height;
    const halfFov = Math.tan(MathUtils.degToRad(15));
    const length = vehicle.length;
    // Allow for the nose being nearer than the tail in the three-quarter view.
    const distance = focus
      ? Math.max(2.42, 1.72 / aspect) / halfFov
      : Math.max((length * .51 + 1.35) / aspect, 3.12 + length * .054) / halfFov;
    homeDistance.current = distance;
    const direction = focus ? new Vector3(-.115, .09, 1) : new Vector3(-.55, .305, 1);
    controls.target.set(focus?.x ?? length * .43, focus ? 1.62 : 1.55, focus ? 1.25 : 0);
    camera.position.copy(controls.target).addScaledVector(direction.normalize(), distance);
    controls.update();
    invalidate();
  }, [camera, controls, focus?.x, input.reset, invalidate, size, vehicle.length]);

  useImperativeHandle(actions, () => ({
    zoom(factor) {
      const offset = camera.position.clone().sub(controls.target);
      camera.position.copy(controls.target).addScaledVector(offset, factor);
      controls.update();
    },
    turn(angle) {
      const offset = camera.position.clone().sub(controls.target);
      camera.position.copy(controls.target).add(offset.applyAxisAngle(camera.up, angle));
      controls.update();
    },
  }), [camera, controls]);

  useFrame(() => {
    // Fit the whole body between the toolbars as the vehicle turns end-on.
    // Use the home distance here so manual dolly zoom still works independently.
    camera.updateMatrixWorld();
    let zoom = 1;
    if (!focus) {
      const inverse = camera.quaternion.clone().invert();
      const verticalSpace = Math.max(.5, 1 - 168 / size.height);
      const point = new Vector3();
      for (const corner of bounds) {
        point.copy(corner).sub(controls.target).applyQuaternion(inverse);
        const halfHeight = (homeDistance.current - point.z) * Math.tan(MathUtils.degToRad(15));
        zoom = Math.min(zoom, halfHeight * verticalSpace / Math.max(.001, Math.abs(point.y)),
          halfHeight * size.width / size.height * .94 / Math.max(.001, Math.abs(point.x)));
      }
    }
    if (camera.zoom !== zoom) {
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
    }
    // Shorten labels as the doors converge end-on. The fixed door controls stay visible.
    const projected = vehicle.doors.map(d => new Vector3(d.x, focus ? 2.74 : 3.24, 1.32).project(camera));
    const compact = focus ? size.height < 440 : projected.some((v, i) => {
      const previous = projected[i - 1];
      return previous && Math.abs(v.x - previous.x) * size.width / 2 < 70;
    });
    const placed: { x: number; y: number }[] = [];
    for (const [index, door] of vehicle.doors.entries()) {
      const el = labels.get(door.number);
      if (!el) continue;
      const v = projected[index]!;
      const x = (v.x + 1) * size.width / 2;
      const y = (1 - v.y) * size.height / 2;
      const overlaps = (position: number) => placed.some(p =>
        Math.abs(x - p.x) < (compact ? 52 : 70) && Math.abs(position - p.y) < (compact ? 24 : 31));
      const raised = compact && overlaps(y);
      const labelY = raised ? y - 28 : y;
      el.classList.toggle('compact', compact);
      el.classList.toggle('raised', raised);
      const visible = !overlaps(labelY) && (!focus || focus.number === door.number) &&
        camera.position.z > 1.32 && Math.abs(v.x) < .96 && v.y < 1 - 98 / size.height && v.y > -.94 && v.z < 1;
      el.hidden = !visible;
      if (visible) placed.push({ x, y: labelY });
      el.style.left = (v.x + 1) * 50 + '%';
      el.style.top = (1 - v.y) * 50 + '%';
    }
  });

  // RAF errors are outside React's error boundary. Own the last render step
  // so a lost context or a driver exception falls back without a new session.
  useFrame(({ scene }) => {
    try {
      const context = gl.getContext();
      if (context.isContextLost()) return onLoss();
      gl.render(scene, camera);
      if (context.getError() !== context.NO_ERROR) return onLoss();
      gl.domElement.dataset.ready = 'true';
    } catch {
      onLoss();
    }
  }, 1);
  return null;
}

function Ground({ length }: { length: number }) {
  const uniforms = useMemo(() => ({ halfLength: { value: length / 2 } }), [length]);
  return <mesh position={[length / 2, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
    <planeGeometry args={[100, 100]} />
    <shaderMaterial transparent depthWrite={false} uniforms={uniforms}
      vertexShader={`
        varying vec2 p;
        void main() {
          p = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`}
      fragmentShader={`
        varying vec2 p;
        uniform float halfLength;
        void main() {
          vec2 g = abs(fract(p - .5) - .5) / max(fwidth(p), vec2(.001));
          float line = 1. - min(min(g.x, g.y), 1.);
          float fade = 1. - smoothstep(1., 15., length(p * vec2(.72, 1.)));
          float dist = length(max(abs(p) - vec2(halfLength - .6, .91), 0.));
          float shade = .91 * (1. - smoothstep(.05, 1.45, dist));
          gl_FragColor = vec4(mix(vec3(.39,.69,.86), vec3(.006,.016,.036), min(shade * 3., 1.)),
            max(line * fade * .26, shade));
        }`} />
  </mesh>;
}

function Bus({ vehicle }: { vehicle: Vehicle }) {
  const body = useMemo(() => chassis(vehicle.layout), [vehicle.layout]);
  const leaves = useMemo(() => ({ closed: doorway(false), open: doorway(true) }), []);
  useLayoutEffect(() => () => body.dispose(), [body]);
  useLayoutEffect(() => () => { leaves.open.dispose(); leaves.closed.dispose(); }, [leaves]);
  return <>
    <mesh geometry={body}><meshPhongMaterial vertexColors shininess={36} specular="#323b46" /></mesh>
    {vehicle.doors.map(d => <mesh key={d.id} position-x={d.x} geometry={d.open ? leaves.open : leaves.closed}>
      <meshPhongMaterial vertexColors shininess={28} />
    </mesh>)}
  </>;
}

export function Scene(props: SceneProps) {
  const prepared = useRef<WebGLRenderer | null>(null);
  const { onLoss } = props;
  // Use one mounted canvas and acquire its renderer synchronously. A probe
  // followed by a second context request can fail in the first resize interval.
  const prepare = useCallback((canvas: HTMLCanvasElement | null) => {
    if (!canvas || prepared.current?.domElement === canvas) return;
    try {
      const context = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'high-performance' });
      if (!context || context.isContextLost() || !context.getParameter(context.VERSION)) return onLoss();
      const renderer = new WebGLRenderer({ canvas, context, antialias: true, alpha: true });
      renderer.debug.onShaderError = () => { throw new Error('Vehicle shader failed to link'); };
      prepared.current = renderer;
      canvas.addEventListener('webglcontextlost', onLoss);
    } catch {
      onLoss();
    }
  }, [onLoss]);
  const handedOff = useRef(false);
  const createRenderer = useCallback(() => {
    handedOff.current = true;
    return prepared.current!;
  }, []);
  // Fiber releases the factory result. Release an unmeasured canvas ourselves
  // on final removal only, including under Strict Mode effect replay.
  useInsertionEffect(() => () => {
    const renderer = prepared.current;
    if (!renderer) return;
    renderer.domElement.removeEventListener('webglcontextlost', onLoss);
    if (!handedOff.current) renderer.dispose();
  }, [onLoss]);
  return <Canvas ref={prepare} frameloop="demand" camera={{ fov: 30, near: .08, far: 160 }} dpr={[1, 2]}
    gl={createRenderer} flat>
    <hemisphereLight args={['#e9f4ff', '#8997af', 1.65]} />
    <directionalLight position={[-6, 10, 6]} intensity={2.05} />
    <directionalLight position={[5, 5, -6]} color="#c8eaff" intensity={1.5} />
    <Bus vehicle={props.vehicle} />
    <Ground length={props.vehicle.length} />
    <Camera {...props} />
  </Canvas>;
}
