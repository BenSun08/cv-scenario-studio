import {
  DirectionalLight, HemisphereLight, InstancedMesh, MeshLambertMaterial,
  OrthographicCamera, Scene, Vector3, WebGLRenderer,
} from 'three';
import type { Order } from '@cv/core';
import { panel, shell } from './shell';
import { leaves, shape } from './vehicle';
import type { Camera } from './camera';

export function createRenderer(canvas: HTMLCanvasElement, order: Order) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true });
  if (!context) throw new Error('WebGL2 unavailable');
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const scene = new Scene();
  const material = new MeshLambertMaterial();
  const light = new DirectionalLight(0xffffff, 2.24);
  light.position.set(-4, 7, 5);
  scene.add(new HemisphereLight(0xf6faff, 0xc0d1eb, 2.19), light);
  const bus = shape(order.layout);
  scene.add(shell(bus, material));
  const panels = order.doors.map(door => leaves(door.kind, 0).map(leaf => {
    const part = panel(leaf.width, material);
    scene.add(part);
    return part;
  }));
  const camera = new OrthographicCamera(-1, 1, 1, -1, .01, 120);
  let lastSize = 0;

  function draw(box: Camera, positions: number[]) {
    const w = Math.max(1, Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2)));
    if (w !== lastSize) {
      renderer.setSize(w, Math.round(w * box.height / box.width), false);
      lastSize = w;
    }
    const target = new Vector3(box.x, 1.72, 0);
    camera.position.copy(target).addScaledVector(new Vector3().copy(box.direction), 40);
    camera.lookAt(target);
    camera.top = box.height / 2;
    camera.bottom = -camera.top;
    camera.right = box.width / 2;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    order.doors.forEach((d, i) => leaves(d.kind, positions[i]!).forEach((pose, index) => {
      const group = panels[i]![index]!;
      group.position.set(bus.openings[i]!.x + pose.x, 0, pose.z);
      group.rotation.y = pose.angle;
    }));
    renderer.render(scene, camera);
  }

  return { draw, dispose() {
    scene.traverse(obj => {
      if (obj instanceof InstancedMesh) {
        obj.geometry.dispose();
        obj.dispose();
      }
    });
    material.dispose();
    renderer.dispose();
  } };
}
