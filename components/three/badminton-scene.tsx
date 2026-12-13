import { DirectionalLight, FogExp2, HemisphereLight, Mesh, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { renderProfile } from "@/lib/use-device-performance";
import { court } from "./court";
import { racket } from "./racket";
import { shuttlecock } from "./shuttlecock";

export function mountScene(host: HTMLElement) {
  const profile = renderProfile();
  const renderer = new WebGLRenderer({ alpha: true, antialias: !profile.low, powerPreference: "low-power" });
  const camera = new PerspectiveCamera(36, 1, .1, 40);
  const world = new Scene();
  world.fog = new FogExp2(0x032638, .051);
  const bird = shuttlecock(profile.detail);
  const bat = racket(profile.detail);
  bird.scale.setScalar(.84);
  const key = new DirectionalLight(0xfff9ee, 2.9);
  key.position.set(-4,6,3);
  const rim = new DirectionalLight(0x72ffff, 3.6);
  rim.position.set(2,3,-2);
  world.add(court(), bird, bat, key, rim, new HemisphereLight(0xe3f6ff, 0x56bcac, 1.55));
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
  const move = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    x = (e.clientX-r.left)/r.width-.5;
    y = (e.clientY-r.top)/r.height-.5;
  };
  const reset = () => { x = y = 0; };
  const swing = () => { elapsed = 5.95; };
  const start = host.closest(".match-hero")?.querySelector(".hero-start");
  start?.addEventListener("pointerdown",swing);
  host.addEventListener("pointermove", move);
  host.addEventListener("pointerleave", reset);
  host.addEventListener("pointerdown", swing);
  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    const delta = now - last;
    if (delta < 1000/fps-1) return;
    last = now;
    if (delta > 37) slow++; else slow = Math.max(0, slow-1);
    if (slow > 15 && ratio > .8) {
      ratio = Math.max(.8, ratio * .75);
      fps = 30;
      slow = 0;
      resize();
    }
    elapsed += Math.min(delta, 60)/1000;
    const t = elapsed % 9;
    const hit = Math.max(0, Math.min(1, (t-6.35)/1.45));
    const swing = Math.exp(-Math.pow((t-6.32)*5,2));
    const restore = Math.min(1, Math.max(0, t-7.85));
    const flight = (1 - Math.exp(-hit * 3))*(1-restore);
    bat.position.set(-.89 + swing*.62, -.04, -.94+swing*1.35);
    bat.rotation.set(-.18, -.44 + .12*Math.sin(t*.7) + swing, -.52+swing*.44);
    bird.position.set(.54+2.5*flight, -.02+.08*Math.sin(t*1.7)+ (4*hit*(1-hit)*1.27-hit*1.1)*(1-restore), .55-9.8*flight);
    bird.rotation.set(.29+flight*1.45, Math.sin(t*.67)*.15, -.81+.09*Math.sin(t)+flight*1.7, "ZXY");
    bird.rotateY(elapsed*.58);
    camera.position.x += (x * 1.7-camera.position.x)*.08;
    camera.position.y += (1.05+y*1.3-camera.position.y)*.08;
    camera.lookAt(0,0,0);
    renderer.render(world,camera);
  };
  camera.position.y = 1.05;
  draw(performance.now());
  host.appendChild(canvas);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    host.removeEventListener("pointermove",move);
    host.removeEventListener("pointerleave",reset);
    host.removeEventListener("pointerdown",swing);
    start?.removeEventListener("pointerdown",swing);
    world.traverse((node) => {
      if ("geometry" in node) {
        const mesh = node as Mesh;
        mesh.geometry.dispose();
        for (const material of [mesh.material].flat()) material.dispose();
      }
    });
    renderer.dispose();
    canvas.remove();
  };
}
