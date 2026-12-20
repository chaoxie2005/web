import { DirectionalLight, FogExp2, HemisphereLight, Mesh, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { renderProfile } from "@/lib/use-device-performance";
import { court } from "./court";
import { racket } from "./racket";
import { shuttlecock } from "./shuttlecock";

export function mountScene(host: HTMLElement, onFailure: () => void) {
  const profile = renderProfile();
  const renderer = new WebGLRenderer({ alpha: true, antialias: !profile.low, powerPreference: "low-power" });
  const camera = new PerspectiveCamera(36, 1, .1, 40);
  const world = new Scene();
  world.fog = new FogExp2(0x042c26, .048);
  const bird = shuttlecock(profile.detail);
  const bat = racket(profile.detail);
  bird.scale.setScalar(1.01);
  bat.scale.setScalar(1.15);
  const key = new DirectionalLight(0xfff9ee, 2.35);
  key.position.set(-4,6,3);
  const rim = new DirectionalLight(0x87ffd6, 2.8);
  rim.position.set(2,3,-2);
  world.add(court(), bird, bat, key, rim, new HemisphereLight(0xe3f6ff, 0x66a696, 1.15));
  const canvas = renderer.domElement;
  let frame = 0, last = 0, elapsed = 0, x = 0, y = 0, slow = 0;
  let fps = profile.fps, ratio = profile.pixelRatio;
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!h || !w) return;
    camera.aspect = w / h;
    camera.position.z = Math.max(6.6, 8.3 / camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  let dragging = false;
  let downX = 0, downY = 0;
  const press = (e: PointerEvent) => {
    dragging = false;
    downX = e.clientX;
    downY = e.clientY;
  };
  const move = (e: PointerEvent) => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) dragging = true;
    const r = host.getBoundingClientRect();
    x = (e.clientX-r.left)/r.width-.5;
    y = (e.clientY-r.top)/r.height-.5;
  };
  const reset = () => { x = y = 0; };
  const swing = () => { elapsed = 5.95; };
  const release = () => { if (!dragging) swing(); };
  host.addEventListener("pointermove", move);
  host.addEventListener("pointerleave", reset);
  host.addEventListener("pointercancel", reset);
  host.addEventListener("pointerdown", press);
  host.addEventListener("pointerup", release);
  canvas.addEventListener("webglcontextlost", onFailure);
  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    const delta = now - last;
    if (delta < 1000/fps-1) return;
    last = now;
    if (delta > 1500 / fps) slow++; else slow = Math.max(0, slow-1);
    if (slow > 15 && ratio > .8) {
      ratio = Math.max(.8, ratio * .75);
      fps = Math.min(fps, 30);
      slow = 0;
      resize();
    }
    elapsed += Math.min(delta, 60)/1000;
    const t = elapsed % 9;
    const hit = Math.max(0, Math.min(1, (t-6.35)/1.45));
    const strike = Math.exp(-Math.pow((t-6.35)*5,2));
    const restore = Math.min(1, Math.max(0, t-7.85));
    const flight = (1 - Math.exp(-hit * 3))*(1-restore);
    bat.position.set(-1.04 + strike*1.1, .22 - strike*.67, -.64 + strike*1.14);
    bat.rotation.set(-.08, -.48 + .13*Math.sin(t*.7) + strike*.45, -.68 + strike*.59);
    const rise = 4*hit*(1-hit)*1.2 - hit*1.8;
    bird.position.set(.95 + 1.77*flight, .18 + .07*Math.sin(t*1.7) + rise*(1-restore), .85 - 10.8*flight);
    bird.rotation.set(.22 + flight*1.32, Math.sin(t*.67)*.15, -.84 + .06*Math.sin(t) + flight*1.45, "ZXY");
    bird.rotateY(elapsed*.57 + flight*3);
    camera.position.x += (x * 1.7-camera.position.x)*.08;
    camera.position.y += (1.05+y*1.3-camera.position.y)*.08;
    camera.lookAt(0,0,0);
    renderer.render(world,camera);
  };
  camera.position.y = 1.05;
  host.appendChild(canvas);
  function running(active: boolean) {
    cancelAnimationFrame(frame);
    if (active) {
      last = performance.now() - 1000/fps;
      draw(performance.now());
    }
  }
  function dispose() {
    running(false);
    observer.disconnect();
    host.removeEventListener("pointermove",move);
    host.removeEventListener("pointerleave",reset);
    host.removeEventListener("pointercancel",reset);
    host.removeEventListener("pointerdown",press);
    host.removeEventListener("pointerup",release);
    canvas.removeEventListener("webglcontextlost",onFailure);
    world.traverse((node) => {
      if ("geometry" in node) {
        const mesh = node as Mesh;
        mesh.geometry.dispose();
        for (const material of [mesh.material].flat()) material.dispose();
      }
    });
    renderer.dispose();
    canvas.remove();
  }
  running(true);
  return { running, dispose, swing };
}
