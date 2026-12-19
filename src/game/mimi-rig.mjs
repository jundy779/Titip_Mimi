import {Bone, Vector3, Quaternion, SkinnedMesh} from 'three';
import {spineLevels, tailLevels} from './kitten.mjs';

// Lapisan garis mengikuti matriks kulit yang sama. Garis tidak ikut raycast.
export function skin(mesh, surface, edgeMaterial) {
  mesh.material = surface;
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  if (edgeMaterial) {
    const edge = new SkinnedMesh(mesh.geometry, edgeMaterial);
    edge.bind(mesh.skeleton, mesh.bindMatrix);
    edge.frustumCulled = false;
    edge.raycast = () => {};
    mesh.add(edge);
  }
  return mesh;
}

export function articulate(body, tail) {
  const up = new Vector3(0,1,0), last = new Vector3(), point = new Vector3();
  const world = new Quaternion(), inverse = new Quaternion();
  return {
    spine(bend, arch, twist) {
      let prev=0;
      for(const [i,b] of body.skeleton.bones.entries()) {
        const y=spineLevels[i], f=i===0 ? 0 : Math.max(0,1-((y-.06)/.72)**2);
        b.position.set((f-prev)*bend,y-(spineLevels[i-1]??0),-(f-prev)*arch);
        // Koreksi ruang induk supaya titik leher tidak bergeser saat memutar.
        b.position.applyAxisAngle(up,-prev*twist);
        b.rotation.y = (f-prev)*twist;
        prev=f;
      }
    },
    tail(curve) {
      // Orientasi absolut ruas diubah ke ruang ruas induk agar putaran
      // pangkal tidak terakumulasi dua kali di ujung.
      curve.updateArcLengths();
      inverse.identity();
      last.set(0,0,0);
      for (const [i,b] of tail.skeleton.bones.entries()) {
        const t=tailLevels[i];
        curve.getPointAt(t,point);
        world.setFromUnitVectors(up,curve.getTangentAt(t));
        b.position.subVectors(point,last).applyQuaternion(inverse);
        b.quaternion.multiplyQuaternions(inverse,world);
        last.copy(point);
        inverse.copy(world).invert();
      }
      tail.boundingSphere=null;
    }
  };
}

// Tulang kepala dan telinga juga menjadi jangkar pita, wajah, dan kumis.
export function joint(parent,name) {
  const bone = new Bone();
  bone.name = name;
  parent.add(bone);
  return bone;
}

// Kontrol telapak dalam ruang badan. Saat melipat kaki, kurangi tekukan
// sendi agar tumit dan lutut tetap di antara telapak dan panggul.
const axis = new Vector3(), up = new Vector3(0,1,0), undo = new Quaternion();
export function stepHind(limb,side,x,y,z,hx,hy,hz,extension) {
  const [ankle,hock,knee,hip]=limb.skeleton.bones;
  const dx=hx-x, dy=hy-y, dz=hz-z;
  limb.position.set(x,y,z);
  // Bawa penampang mengikuti sumbu kaki, bahkan ketika telapak naik
  // melewati pinggul (garuk telinga). Hindari membalik normal kulit.
  axis.set(dx,dy,dz);
  if(axis.lengthSq()>1e-8) limb.quaternion.setFromUnitVectors(up,axis.normalize());
  undo.copy(limb.quaternion).invert();
  ankle.position.set(0,0,0);
  hock.position.set(.31*dx,.31*dy,.31*dz-.096*extension).applyQuaternion(undo);
  knee.position.set(.41*dx+side*.025,.41*dy,.41*dz+.225*extension).applyQuaternion(undo);
  hip.position.set(.28*dx-side*.025,.28*dy,.28*dz-.129*extension).applyQuaternion(undo);
}

// Simpan titik tumpu di lantai meski badan berayun. Saat kaki terangkat,
// lepas koreksi secara bertahap sebelum mencapai puncak ayunan.
export function pawPlant() {
  const floor=new Vector3(), correction=new Vector3(), world=new Vector3();
  let locked=false;
  return (point, parent, inverse, step, support) => {
    if (!support) {
      locked=false;
      correction.setScalar(0);
      return;
    }
    world.copy(point).applyMatrix4(parent);
    if (step.planted) {
      if (!locked) floor.copy(world);
      // Batasi koreksi tanpa memindahkan telapak sekaligus saat berganti arah.
      const gap=world.distanceTo(floor);
      if(gap>.18)floor.lerp(world,1-.18/gap);
      locked=true;
      correction.subVectors(floor,world);
      point.copy(world.addScaledVector(correction,Number(support))).applyMatrix4(inverse);
    } else {
      locked=false;
      const t=Math.min(1,step.swing*2);
      point.copy(world.addScaledVector(correction,support*(1-t*t*(3-2*t)))).applyMatrix4(inverse);
    }
  };
}
