import { BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export function shuttlecock(detail: number) {
  const group = new Group();
  const white = new MeshStandardMaterial({ color: 0xfff9e8, roughness: .7 });
  const dark = new MeshStandardMaterial({ color: 0x102433 });
  const lime = new MeshStandardMaterial({ color: 0xb9fc39 });
  function piece(geometry: BufferGeometry, y: number, material = white) {
    const mesh = new Mesh(geometry, material);
    mesh.position.y = y;
    group.add(mesh);
    return mesh;
  }
  piece(new SphereGeometry(.36, detail, detail / 2, 0, Math.PI * 2, Math.PI / 2), -.86);
  piece(new CylinderGeometry(.37, .36, .41, detail), -.66);
  piece(new CylinderGeometry(.378, .374, .14, detail), -.57, dark);
  piece(new CylinderGeometry(.379, .379, .034, detail), -.57, lime);
  const vanes: BufferGeometry[] = [];
  const shafts: BufferGeometry[] = [];
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI / 8;
    const vertices: number[] = [], indices: number[] = [];
    // Overlapping cambered vanes narrow at both ends.
    const sections = [[.04, .012], [.25, .108], [.64, .164], [1.18, .21], [1.34, .154], [1.41, .028]];
    sections.forEach(([y, width], j) => {
      for (const k of [-1, 0, 1]) {
        vertices.push(width * k, y, .452 + y * .34 + width * k * .32 - Math.abs(k) * .025);
      }
      const a = j * 3;
      if (j) indices.push(a-3,a-2,a, a,a-2,a+1, a-2,a-1,a+1, a+1,a-1,a+2);
    });
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(vertices, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    vanes.push(geo.rotateY(angle));
    shafts.push(new CylinderGeometry(.009, .023, 1.93, 6).rotateX(.328).translate(0,.43,.61).rotateY(angle));
  }
  piece(mergeGeometries(vanes)!, 0, new MeshStandardMaterial({ color: 0xf4faff, side: DoubleSide }));
  piece(mergeGeometries(shafts)!, 0);
  for (const y of [-.14, .015]) piece(new TorusGeometry(.47 + y * .34, .02, 6, detail * 2), y).rotation.x = Math.PI / 2;
  return group;
}
