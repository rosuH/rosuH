import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, MeshLambertMaterial, Raycaster, Vector3 } from 'three';
import { coconutPalm } from './palms.js';
import { landY } from './landscape.js';

test('the beach slopes into water and the same palm can be viewed from both sides', () => {
  assert.ok(landY(0,-4)<0 && landY(0,6)>0);
  const {tree,crown}=coconutPalm(188,6.25,-.65,-2.1,null);
  tree.updateMatrixWorld(true);
  const bounds=new Box3().setFromObject(crown).getSize(new Vector3());
  assert.ok(bounds.x>4 && bounds.z>4 && bounds.y>2);
  for (const side of [-1,1]) {
    const ray=new Raycaster(new Vector3(3*side,.25,0),new Vector3(-side,0,0));
    assert.ok(ray.intersectObject(tree.children[0]).length>0);
  }
});

test('watercolour fronds retain the crown position and carry brush coordinates on every blade', () => {
  const material=new MeshLambertMaterial();
  const args=[188,6.25,-.65,-2.1,null];
  const original=coconutPalm(...args);
  const painted=coconutPalm(...args,false,{bark:material,foliage:material});
  assert.deepEqual(painted.crown.position.toArray(),original.crown.position.toArray());
  for (const mesh of painted.crown.children.slice(0,2)) {
    assert.equal(mesh.geometry.attributes.uv.count,mesh.geometry.attributes.position.count);
    assert.equal(mesh.castShadow,true);
  }
});
