import * as T from 'three';

export function randomSource(seed) {
  return () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
}

// A folded blade has two faces down its length. Give each face its own vertex
// colours so a leaflet still catches light when seen from below the crown.
export function foliage(painted=false) {
  const positions=[], colors=[], indices=[], brushUV=[];
  function vertex(p,c,light) {
    positions.push(p.x,p.y,p.z); colors.push(c.r*light,c.g*light,c.b*light);
  }
  function blade(curve,side,width,color,steps=5,margin=null) {
    const first=positions.length/3;
    for(let i=0;i<=steps;i++) {
      const u=i/steps, p=curve(u);
      const w=width*(.037+Math.pow(Math.sin(Math.PI*Math.pow(u,.79)),.69));
      vertex(p.clone().addScaledVector(side,-w*(margin?margin(i,-1):1)),color,.79-.16*u);
      vertex(p.clone().addScaledVector(new T.Vector3(0,1,0),w*.48),color,1.18-.19*u);
      vertex(p.clone().addScaledVector(side,w*(margin?margin(i,1):1)),color,.94-.15*u);
      if(painted) brushUV.push(u,0,u,.5,u,1);
      if(i) {
        const n=first+i*3;
        indices.push(n-3,n,n-2, n-2,n,n+1, n-2,n+1,n-1, n-1,n+1,n+2);
      }
    }
  }
  function mesh(material) {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    if(painted) g.setAttribute('uv',new T.Float32BufferAttribute(brushUV,2));
    g.setIndex(indices);g.computeVertexNormals();
    const m=new T.Mesh(g,material ?? new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.81}));
    m.castShadow=m.receiveShadow=true;
    return m;
  }
  return {blade,mesh};
}

export function coconutPalm(seed,height,leanX,leanZ,barkMap,distant=false,paint=null) {
  const rand=randomSource(seed), tree=new T.Group(), crown=new T.Group();
  const axis=u=>new T.Vector3(leanX*(.15*u+.85*u*u),height*u,leanZ*(.25*u+.75*u*u));
  const trunkPos=[],trunkColor=[],trunkUV=[],idx=[];
  const n=15, scars=55;
  const angles=Array.from({length:n},(_,j)=>2*Math.PI*(j+.11*(rand()-.5))/n);
  const ring=(u,r,hex) => {
    const base=trunkPos.length/3,p=axis(u),col=new T.Color(hex);
    for(let j=0;j<n;j++){
      const a=angles[j],rr=r*(1+.034*Math.cos(3*a+.3)+.021*Math.sin(5*a+u*2));
      trunkPos.push(p.x+rr*Math.cos(a),p.y+.012*Math.sin(a+u*5),p.z+rr*Math.sin(a));
      trunkUV.push(j/n,u*height*.73);
      const tone=.94+.09*rand();
      trunkColor.push(col.r*tone,col.g*tone,col.b*tone);
      if(base){const k=(j+1)%n;idx.push(base-n+j,base+j,base-n+k,base-n+k,base+j,base+k);}
    }
  };
  for(let i=0;i<=scars;i++){
    const u=i/scars,r=.15+.10*(1-u)+.15*Math.exp(-u*17);
    ring(u,r*1.012,u>.93?'#ddd9aa':'#e5dfcd');
    if(i<scars){
      ring(u+.19/scars,r*.997,'#ddd7c9');
      ring(u+.70/scars,r,u>.90?'#dfd8ac':'#eee9de');
    }
  }
  const bark=new T.BufferGeometry();
  bark.setAttribute('position',new T.Float32BufferAttribute(trunkPos,3));
  bark.setAttribute('color',new T.Float32BufferAttribute(trunkColor,3));
  bark.setAttribute('uv',new T.Float32BufferAttribute(trunkUV,2));
  bark.setIndex(idx);bark.computeVertexNormals();
  const trunk=new T.Mesh(bark,paint?.bark ?? new T.MeshStandardMaterial({map:barkMap,vertexColors:true,roughness:.97}));
  trunk.castShadow=trunk.receiveShadow=true;tree.add(trunk);
  crown.position.copy(axis(1));tree.add(crown);
  const leaves=foliage(Boolean(paint)), ribs=foliage(Boolean(paint));
  const greens=['#526829','#596d27','#6e8232','#3e5d2c','#67813a','#788632','#486830'];
  const tau=Math.PI*2;
  for(let f=0;f<23;f+=distant?2:1){
    const layer=f<9?0:f<18?1:2;
    const angle=f*2.39996+rand()*.2;
    const forward=new T.Vector3(Math.cos(angle),0,Math.sin(angle));
    const side=new T.Vector3(-forward.z,0,forward.x);
    const length=(layer===2?1.65:2.65)+rand()*1.10;
    const rise=[1.35,2.8,3.55][layer]+.6*rand();
    const fall=[2.6,2.85,2.55][layer]+.55*rand();
    const curl=(rand()-.5)*1.2;
    const axisAt=u=>forward.clone().multiplyScalar(length*(u+.14*Math.sin(u*Math.PI)))
      .addScaledVector(side,curl*u*u).setY(rise*u-fall*u*u+layer*.055);
    const dry=layer===0&&f%5===0;
    ribs.blade(axisAt,side,.062,new T.Color(dry?'#9d8151':'#9ba14f'),16);
    const pairs=paint?(distant?10:15+f%4):(distant?23:layer===2?45:56);
    const phase=rand()*tau;
    // Group nearby brush tips and leave occasional splits through to the sky.
    if(paint){
      // A continuous inner wash makes a readable frond, with torn, asymmetric margins.
      const notch=(i,sign)=>{
        const split=(i+(sign>0?3:0))%7;
        return (split===0?.22:split===1?.48:1)*(.84+.16*Math.sin(i*.72+phase+sign));
      };
      const mass=u=>axisAt(u).add(new T.Vector3(0,-.055*Math.sin(Math.PI*u),0));
      leaves.blade(mass,side,distant?.22:.30,new T.Color(dry?'#a49857':greens[(f*3)%greens.length]),42,notch);
    }
    const spread=paint ? .82+.29*Math.sin(phase) : 1;
    for(let k=1;k<pairs;k++) for(const sign of [-1,1]){
      const u=(k+.22*rand()+(paint?.45*Math.sin(k*1.35+sign*phase):0))/pairs, joint=axisAt(u);
      const span=(.09+.69*Math.pow(Math.sin(u*Math.PI),.6))*(.70+.33*rand())*spread*(paint?1.18+.17*Math.cos(k*1.57+phase):1);
      const direction=side.clone().multiplyScalar(sign).addScaledVector(forward,.21+.80*u+.13*rand()).normalize();
      const edge=new T.Vector3(-direction.z,0,direction.x);
      const lift=.13+.22*rand()+.10*Math.sin(k*.27+phase);
      const sag=(.25+.37*rand()+.29*(1-u))*(paint?1.22:1);
      const shape=v=>joint.clone().addScaledVector(direction,span*v)
        .addScaledVector(forward,.10*span*v*v).setY(joint.y+span*(lift*Math.sin(Math.PI*v)-sag*v*v));
      const shadeIndex=dry?0:Math.floor(rand()*greens.length);
      const tint=new T.Color(dry?(rand()<.5?'#ad9859':'#928954'):greens[paint?(f*3+Math.floor(k/12))%greens.length:shadeIndex]);
      const brushWidth=paint ? (distant?3.6:3.15)*(.91+.31*Math.sin(k*1.57+phase)) : (distant?1.65:1);
      leaves.blade(shape,edge,(.024+.014*rand())*brushWidth,tint,distant?2:4);
    }
  }
  crown.add(ribs.mesh(paint?.foliage),leaves.mesh(paint?.foliage));
  const fruitGeo=new T.SphereGeometry(.14,9,7),fruitMat=new T.MeshStandardMaterial({color:'#7e793e',roughness:.86});
  for(let i=0;i<8;i++){
    const fruit=new T.Mesh(fruitGeo,fruitMat),a=i*2.4;
    fruit.position.set(.19*Math.cos(a),-.19-rand()*.22,.19*Math.sin(a));fruit.scale.y=1.25;
    fruit.castShadow=true;crown.add(fruit);
  }
  return {tree,crown};
}
