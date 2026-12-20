import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial, TorusGeometry } from "three";

export function racket(detail: number) {
  const group = new Group();
  const graphite = new MeshStandardMaterial({color: 0x214548, metalness: .55, roughness: .28});
  const trim = new MeshStandardMaterial({color: 0xb9fa3b});
  const frame = new Mesh(new TorusGeometry(1, .068, 10, detail * 3), graphite);
  frame.scale.y = 1.26;
  group.add(frame);
  for (const angle of [.3, 2.5, 3.5, 5.55]) {
    const band = new Mesh(new TorusGeometry(1, .071, 10, 12, .32).rotateZ(angle), trim);
    band.scale.y = 1.26;
    group.add(band);
  }
  const shaft = new Mesh(new CylinderGeometry(.044,.056,2.1,10), graphite);
  shaft.position.y = -2.25;
  group.add(shaft);
  const cap = new Mesh(new CylinderGeometry(.077,.04,.28,10),trim);
  cap.position.y = -1.37;
  group.add(cap);
  const grip = new Mesh(new CylinderGeometry(.104, .135, 1.47, detail), graphite);
  grip.position.y = -4;
  const handle = new Mesh(new CylinderGeometry(.06, .11, .2, detail), trim);
  handle.position.y = -3.19;
  const end = new Mesh(new CylinderGeometry(.14, .16, .12, detail), trim);
  end.position.y = -4.75;
  group.add(grip, handle, end);

  const wraps: number[] = [];
  for (let i = 0; i < 180; i++) {
    for (const t of [i / 180, (i + 1) / 180]) {
      const radius = .106 + .031 * t;
      wraps.push(Math.cos(24 * Math.PI * t) * radius, -3.28 - 1.44 * t, Math.sin(24 * Math.PI * t) * radius);
    }
  }
  group.add(new LineSegments(new BufferGeometry().setAttribute("position", new Float32BufferAttribute(wraps,3)),
    new LineBasicMaterial({ color: 0x88a9a3 })));
  const lines: number[] = [];
  for (let i=-12; i<=12; i++) {
    const p=i/13, edge=Math.sqrt(1-p*p);
    lines.push(p,-edge*1.26,0,p,edge*1.26,0, -edge,p*1.26,0,edge,p*1.26,0);
  }
  group.add(new LineSegments(new BufferGeometry().setAttribute("position", new Float32BufferAttribute(lines,3)),
    new LineBasicMaterial({color:0xeaffec,transparent:true,opacity:.7})));
  return group;
}
