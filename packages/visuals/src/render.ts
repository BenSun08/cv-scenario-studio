import {
  DirectionalLight, HemisphereLight, InstancedMesh, MeshLambertMaterial,
  OrthographicCamera, Scene, Vector3, WebGLRenderer,
} from 'three';
import type { Order } from '@cv/core';
import { cabin, mountedButton, panel, shell } from './shell';
import { leaves, shape } from './vehicle';
import type { Camera } from './camera';
import { type VehicleGeometry, buildBody, hardwarePoint, leafPose } from './body';

export function createRenderer(canvas: HTMLCanvasElement, order: Order | VehicleGeometry) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true });
  if (!context) throw new Error('WebGL2 unavailable');
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const scene = new Scene();
  const material = new MeshLambertMaterial();
  const light = new DirectionalLight(0xffffff, 2.24);
  light.position.set(-4, 7, 5);
  scene.add(new HemisphereLight(0xf6faff, 0xc0d1eb, 2.19), light);
  const customer = 'format' in order ? order : null;
  const body = customer && buildBody(customer);
  const bus = body ?? shape(order.layout);
  const exterior = shell(bus, material);
  const interior = body && cabin(body, material);
  const devices = customer?.buttons.map(b => {
    const part = mountedButton(b.mount === 'pole', material);
    scene.add(part);
    return { b, part, index: customer.doors.findIndex(d => d.id === b.door) };
  });
  scene.add(exterior);
  if (interior) scene.add(interior);
  const panels = order.doors.map(door => leaves(door.kind, 0).map(leaf => {
    const part = panel(leaf.width, material);
    scene.add(part);
    return part;
  }));
  const camera = new OrthographicCamera(-1, 1, 1, -1, .01, 120);
  let lastSize = '';

  function draw(box: Camera, positions: number[], inside = false) {
    const w = Math.max(1, Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2)));
    const h = Math.max(1, Math.round(w * box.height / box.width));
    const size = w + 'x' + h;
    if (size !== lastSize) {
      renderer.setSize(w, h, false);
      lastSize = size;
    }
    exterior.visible = !inside;
    if (interior) interior.visible = inside;
    const target = new Vector3(box.x, 1.72, 0);
    camera.position.copy(target).addScaledVector(new Vector3().copy(box.direction), 40);
    camera.lookAt(target);
    camera.top = box.height / 2;
    camera.bottom = -camera.top;
    camera.right = box.width / 2;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    order.doors.forEach((d, i) => {
      const poses = body && customer ? leafPose(body, customer.doors[i]!, positions[i]!) :
        leaves(d.kind, positions[i]!).map(p => ({ ...p, x: p.x + bus.openings[i]!.x }));
      poses.forEach((pose, index) => {
        const group = panels[i]![index]!;
        group.position.set(pose.x, 0, pose.z);
        group.rotation.y = pose.angle;
      });
    });
    if (body && customer && devices) for (const { b, part, index } of devices) {
      const p = hardwarePoint(body, customer, b, positions[index]!);
      part.position.set(p.x, p.y, p.z);
      part.rotation.y = p.angle;
      part.visible = inside || b.mount === 'leaf' || b.mount === 'body';
    }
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
