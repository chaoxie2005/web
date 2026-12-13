import { BufferGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, PlaneGeometry } from "three";

export function court() {
  const group = new Group();
  const floor = new Mesh(new PlaneGeometry(12, 18), new MeshBasicMaterial({ color:0x076858 }));
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);
  const marks: number[] = [], net: number[] = [];
  for (const z of [-8.6,-7.6,-2.7,2.7,7.6,8.6]) marks.push(-5,.01,z,5,.01,z);
  for (const x of [-5,-4.4,4.4,5]) marks.push(x,.01,-8.6,x,.01,8.6);
  marks.push(0,.01,-8.6,0,.01,-2.7,0,.01,2.7,0,.01,8.6, -5,1.5,0,5,1.5,0);
  for (let i=0;i<=100;i++) net.push(i/10-5,.6,0,i/10-5,1.5,0);
  for (let i=6;i<15;i++) net.push(-5,i/10,0,5,i/10,0);
  for (const coords of [marks,net]) group.add(new LineSegments(
    new BufferGeometry().setAttribute("position", new Float32BufferAttribute(coords,3)),
    new LineBasicMaterial({color:0xb9ffef, transparent:true, opacity:coords===marks ? .68 : .18})));
  group.position.set(0,-2.15,-4);
  group.rotation.y = .46;
  return group;
}
