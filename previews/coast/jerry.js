import * as T from 'three';
import { GLTFLoader } from './node_modules/three/examples/jsm/loaders/GLTFLoader.js';

export async function sunbather(landY, pigment) {
  const [model, contact] = await Promise.all([
    new GLTFLoader().loadAsync(new URL('./assets/jerry.glb', import.meta.url).href),
    new T.TextureLoader().loadAsync(new URL('./assets/jerry-contact.png', import.meta.url).href)
  ]);
  const group = new T.Group(), x = 2.85, z = 5.75;
  group.name = 'Jerry on the beach';
  group.position.set(x, landY(x,z) + .025, z);
  const up = new T.Vector3(landY(x-.5,z)-landY(x+.5,z),1,landY(x,z-.5)-landY(x,z+.5)).normalize();
  group.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),up);
  group.rotateY(-1.63);
  group.updateMatrixWorld(true);

  // Measure cloth height along the local normal so the model and towel follow
  // the same dune, even where feet and ears extend away from its tangent plane.
  const point = new T.Vector3();
  function clothHeight(u,v) {
    point.set(u,0,v).applyMatrix4(group.matrixWorld);
    const lift = .031 + .006*Math.cos(u*6+v*3);
    let h=(landY(point.x,point.z)+lift-point.y)/up.y;
    return (landY(point.x+up.x*h,point.z+up.z*h)+lift-point.y)/up.y;
  }
  const towel=model.scene.getObjectByName('Towel'), mouse=model.scene.getObjectByName('Jerry');
  // Apply the same terrain displacement to the towel and the posed figure.
  for (const mesh of [mouse,towel]) {
    const geometry=mesh.geometry, positions=geometry.attributes.position;
    const uv=mesh===towel ? new Float32Array(positions.count*2) : null;
    for(let i=0;i<positions.count;i++){
      const u=positions.getX(i),v=positions.getZ(i);
      positions.setY(i,positions.getY(i)+clothHeight(u,v));
      if(uv){uv[2*i]=u/2.22+.5;uv[2*i+1]=.5-v/2.96;}
    }
    if(uv)geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
    geometry.computeBoundingBox();geometry.computeBoundingSphere();
  }
  const cloth=new T.MeshLambertMaterial({vertexColors:true, map:contact});
  cloth.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',`
      float occlusion=1.-texture2D(map,vMapUv).r;
      diffuseColor.rgb*=mix(vec3(1.),vec3(.31,.31,.44),occlusion);
    `).replace('#include <opaque_fragment>',`
      float lightAmount=smoothstep(.03,.57,reflectedLight.directDiffuse.g/max(.001,diffuseColor.g));
      outgoingLight=diffuseColor.rgb*mix(vec3(.66,.69,.78),vec3(1.04,1.02,.97),lightAmount);
      #include <opaque_fragment>
    `);
  };

  towel.material=cloth;towel.receiveShadow=true;group.add(towel);
  mouse.material=new T.MeshLambertMaterial({vertexColors:true});
  mouse.material.onBeforeCompile = shader => {
    shader.uniforms.pigment={value:pigment};
    shader.fragmentShader='uniform sampler2D pigment;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 skyUp=normalize(mat3(viewMatrix)*vec3(0.,1.,0.));
      float sky=.5+.5*dot(normal,skyUp);
      float sun=smoothstep(.01,.66,reflectedLight.directDiffuse.g/max(.001,diffuseColor.g));
      float wash=texture2D(pigment,gl_FragCoord.xy/190.).r-.5;
      outgoingLight=diffuseColor.rgb*(mix(vec3(.64,.65,.77),vec3(1.13,1.06,.98),.53*sky+.47*sun)+.055*wash);
      #include <opaque_fragment>
    `);
  };
  mouse.castShadow=mouse.receiveShadow=true;group.add(mouse);
  return group;
}
