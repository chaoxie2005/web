import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial, TorusGeometry } from "three";

export function racket(detail: number) {
  const group = new Group();
  const graphite = new MeshStandardMaterial({color: 0x19505f, metalness: .5, roughness: .32});
  const trim = new MeshStandardMaterial({color: 0xb9fa3b});
  const frame = new Mesh(new TorusGeometry(1, .052, 10, detail * 3), graphite);
  frame.scale.y = 1.26;
  group.add(frame);
  for (const angle of [.3, 2.5, 3.5, 5.55]) {
    const band = new Mesh(new TorusGeometry(1, .055, 10, 12, .32).rotateZ(angle), trim);
    band.scale.y = 1.26;
    group.add(band);
  }
  const shaft = new Mesh(new CylinderGeometry(.044,.056,3.6,10), graphite);
  shaft.position.y = -3.06;
  group.add(shaft);
  const cap = new Mesh(new CylinderGeometry(.077,.04,.28,10),trim);
  cap.position.y = -1.37;
  group.add(cap);
  const lines: number[] = [];
  for (let i=-12; i<=12; i++) {
    const p=i/13, edge=Math.sqrt(1-p*p);
    lines.push(p,-edge*1.26,0,p,edge*1.26,0, -edge,p*1.26,0,edge,p*1.26,0);
  }
  group.add(new LineSegments(new BufferGeometry().setAttribute("position", new Float32BufferAttribute(lines,3)),
    new LineBasicMaterial({color:0xbcffdf,transparent:true,opacity:.55})));
  return group;
}
