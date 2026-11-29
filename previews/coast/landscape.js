import * as T from 'three';
import { coconutPalm, foliage, randomSource } from './palms.js';
import { addBreeze, breezyDepth, createBreeze, updateWind, windUniforms } from './wind.js';

const rand=randomSource(472);
const shift=x=>-.20*x+1.65*Math.sin(x*.096)+.60*Math.sin(x*.251);
function coastDistance(x,z) {
  return 19*(1-Math.hypot(x/55,(z-20-shift(x))/19));
}
function shoreline(x) { return 20+shift(x)-19*Math.sqrt(Math.max(0,1-(x/55)**2)); }
export function landY(x,z) {
  const d=coastDistance(x,z);
  return d*.145 + .20*Math.sin(x*.89+z*.53)*T.MathUtils.smoothstep(d,1,8)
    +.38*Math.sin(x*.23-z*.4)*T.MathUtils.smoothstep(d,3,12);
}
const coastGLSL=`
  float distToBeach(vec2 p){
    float offset=-.20*p.x+1.65*sin(p.x*.096)+.60*sin(p.x*.251);
    return 19.*(1.-length(vec2(p.x/55.,(p.y-20.-offset)/19.)));
  }
`;
// Same panorama and horizon colour for reflected rays and the visible sky.
const daylight=(painted=false)=>`
  uniform sampler2D skyMap;
  vec3 skyColor(vec3 dir) {
    vec2 uv=vec2(atan(dir.z,dir.x)/6.2831853+.5,asin(clamp(dir.y,-1.,1.))/3.14159265+.5);
    vec3 rgb=textureLod(skyMap,uv,0.).rgb;
    float haze=.12+.27*exp(-8.*abs(dir.y));
    return ${painted?'rgb':'mix(rgb,vec3(.67,.78,.83),haze)'};
  }
`;
// Swells arrive in sets, gusts roughen the surface, and each set runs a thin
// sheet of water up the sand before draining back.
const waveGLSL=`
  uniform float time, windGust;
  float swells(vec2 p) {
    float crosswind=sin(p.x*.37+p.y*.26)+.62*sin(p.x*.62-p.y*.18);
    float sets=1.+.34*sin(time*.21+p.x*.045+p.y*.06)+.18*sin(time*.53+p.x*.11-p.y*.03);
    float chop=1.+1.4*windGust;
    return sets*(.035+.009*sin(p.x*.32+p.y*.46))*sin(p.y*1.53+p.x*.40-time*1.39+1.38*crosswind)
      +sets*.022*sin(p.y*2.36-p.x*1.06-time*1.82+.91*sin(p.x*.81))
      +chop*.013*sin(p.x*2.61+p.y*3.18-time*2.52+.78*crosswind)
      +windGust*.007*sin(p.x*4.3-p.y*3.7-time*3.4);
  }
  float runup(vec2 p) {
    float offset=-.20*p.x+1.65*sin(p.x*.096)+.60*sin(p.x*.251);
    float inland=19.*(1.-length(vec2(p.x/55.,(p.y-20.-offset)/19.)));
    float s=fract(time/8.7+p.x*.012);
    float surge=smoothstep(0.,.22,s)*(1.-smoothstep(.22,1.,s));
    return smoothstep(-9.,-1.,inland)*surge*(.075+.03*sin(time*.13+p.x*.05)+.03*windGust);
  }
`;
export async function buildLandscape(scene,renderer,paint=null) {
  const loader=new T.TextureLoader();
  const [sand,normal,waterNormal,sky,bark]=paint ? [null,null,null,paint.sky,null] : await Promise.all(['sand.jpg','sand-normal.jpg','water-normal.jpg','sky.webp','bark.jpg']
    .map(name=>loader.loadAsync('./assets/'+name)));
  if(!paint) sand.colorSpace=sky.colorSpace=bark.colorSpace=T.SRGBColorSpace;
  for(const tex of [sand,normal,waterNormal,bark].filter(Boolean)){
    tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  }
  sky.wrapS=T.RepeatWrapping;
  const time={value:0}, waves={time,windGust:windUniforms.windGust};
  const skyShell=new T.Mesh(new T.SphereGeometry(720,48,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:{skyMap:{value:sky}},
    vertexShader:'varying vec3 dir; void main(){dir=position; gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}',
    fragmentShader:daylight(Boolean(paint))+`varying vec3 dir;void main(){gl_FragColor=vec4(skyColor(normalize(dir)),1.);
      #include <colorspace_fragment>
    }`
  }));
  skyShell.renderOrder=-10;scene.add(skyShell);
  scene.fog=new T.FogExp2(paint?0xf1e1c6:0xb8cbd0,paint ? .0037 : .0058);
  scene.add(new T.HemisphereLight(0xe3f1ff,0xc8ba93,1.35));
  const sun=new T.DirectionalLight(0xffedd3,2.3);
  if(paint) sun.position.set(25,14,7);
  else sun.position.set(-14,21,-15);sun.target.position.set(4,0,5);scene.add(sun,sun.target);
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-26,right:26,top:26,bottom:-26,near:1,far:80});
  if(paint) sun.shadow.radius=2.8;
  sun.shadow.normalBias=.012;sun.shadow.bias=-.00015;
  const ground=new T.PlaneGeometry(134,75,360,200);
  ground.rotateX(-Math.PI/2);ground.translate(0,0,18);
  const colors=[], p=ground.attributes.position,uv=ground.attributes.uv;
  const dry=new T.Color('#fff1d4').multiplyScalar(1.87),wet=new T.Color('#a99f85'),green=new T.Color('#77834d');
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),d=coastDistance(x,z);
    p.setY(i,landY(x,z));
    uv.setXY(i,x/3.1+.14*Math.sin(z*.75),z/3.1+.18*Math.sin(x*.47));
    const edge=6.1+1.1*Math.sin(.59*x)+1.1*Math.sin(.83*z+.4*x);
    const c=wet.clone().lerp(dry,T.MathUtils.smoothstep(d,-.3,2.25))
      .lerp(green,T.MathUtils.smoothstep(d,edge,edge+2.8));
    const mottling=1+.035*Math.sin(x*3.11-z*.81)+.022*Math.cos(x*.52+z*2.89);
    c.multiplyScalar(mottling);colors.push(c.r,c.g,c.b);
  }
  ground.setAttribute('color',new T.Float32BufferAttribute(colors,3));ground.computeVertexNormals();
  const beach=new T.Mesh(ground,paint ? paint.sand(coastGLSL) : new T.MeshStandardMaterial({map:sand,normalMap:normal,
    normalScale:new T.Vector2(.6,.6),vertexColors:true,roughness:.89}));
  beach.receiveShadow=true;scene.add(beach);

  // Dense in the surf zone, progressively coarser towards the horizon.
  const seaGeo=new T.PlaneGeometry(2,2,245,220);
  seaGeo.rotateX(-Math.PI/2);
  const verts=seaGeo.attributes.position;
  const stretch=n=>Math.sign(n)*(19*Math.abs(n)+520*Math.abs(n)**3.8);
  for(let i=0;i<verts.count;i++) verts.setXYZ(i,stretch(verts.getX(i)),0,stretch(verts.getZ(i)));
  const sea=new T.Mesh(seaGeo,paint ? paint.sea(waves,waveGLSL,coastGLSL) : new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{...waves,skyMap:{value:sky},ripples:{value:waterNormal}},
    vertexShader:waveGLSL+`
      varying vec3 world;
      void main(){world=position;world.y=swells(world.xz)+runup(world.xz);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:waveGLSL+coastGLSL+daylight()+`
      uniform sampler2D ripples;
      varying vec3 world;
      float hash(vec2 v){return fract(sin(dot(v,vec2(41.31,79.17)))*23814.64);}
      float foamNoise(vec2 v){
        vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
      }
      void main(){
        vec2 p=world.xz;
        vec3 toEye=normalize(cameraPosition-world);
        float range=distance(cameraPosition,world);
        vec3 a=texture2D(ripples,p*.19+vec2(.012,-.019)*time).xyz*2.-1.;
        vec3 b=texture2D(ripples,mat2(.83,.55,-.55,.83)*p*.54+vec2(-.008,-.023)*time).xyz*2.-1.;
        float chop=1.-smoothstep(13.,135.,range);
        vec2 slope=vec2(swells(p+vec2(.08,0))-swells(p-vec2(.08,0)),
                        swells(p+vec2(0,.08))-swells(p-vec2(0,.08)))/.16;
        vec3 n=normalize(vec3(-slope.x*chop+(a.x*.19+b.x*.10)*chop,1.,
                              -slope.y*chop+(a.y*.19+b.y*.10)*chop));
        float depth=max(0.,-.145*distToBeach(p)+world.y);
        float fres=.035+.88*pow(1.-clamp(dot(toEye,n),0.,1.),4.);
        vec3 water=mix(vec3(.20,.39,.32),vec3(.038,.16,.18),1.-exp(-depth*.53));
        vec3 refl=reflect(-toEye,n);refl.y=abs(refl.y);
        vec3 color=mix(water,skyColor(refl),fres);
        vec3 lightDir=normalize(vec3(-.65,.80,-.65));
        float glint=pow(max(0.,dot(n,normalize(lightDir+toEye))),155.);
        color+=vec3(1.,.93,.76)*glint*.57*chop;
        float foamArea=foamNoise(p*1.37+vec2(.12*time,-.16*time));
        float foamPattern=.43*foamArea+.35*foamNoise(p*6.8+vec2(time*.17))+ .22*foamNoise(p*25.);
        float lip=1.-smoothstep(.009,.065,abs(depth-.017-.06*foamArea));
        float foam=lip*smoothstep(.39,.74,foamPattern);
        color=mix(color,vec3(.87,.91,.83),foam*.68);
        float haze=1.-exp(-.0015*range);
        color=mix(color,vec3(.51,.61,.65),haze*.75);
        float opacity=min(1.,.18+fres*.75+1.-exp(-depth*.94)+foam*.7);
        gl_FragColor=vec4(color,opacity);
        #include <colorspace_fragment>
      }`
  }));sea.renderOrder=2;scene.add(sea);

  // Broad, irregular wooded headlands stay low across the bay.
  for(const [cx,cz,rx,rz,h] of [[111,-50,42,15,3.4],[83,-87,30,14,2.1],[-51,-99,26,10,3.4],[-101,21,41,18,6],[62,106,36,21,6.2]]){
    const hill=new T.PlaneGeometry(rx*2,rz*2,85,38);hill.rotateX(-Math.PI/2);
    const hp=hill.attributes.position,hc=[];
    for(let i=0;i<hp.count;i++){
      const x=hp.getX(i),z=hp.getZ(i);
      const mask=Math.max(0,1-(x/rx)**2-(z/rz)**2);
      const y=h*mask*(.76+.22*Math.sin(x*.15+z*.13)+.15*Math.cos(.31*x-.18*z))+.30*rand()*mask-.28;
      hp.setXYZ(i,x+cx,y,z+cz);
      const c=new T.Color('#52676a').multiplyScalar(.84+rand()*.31);hc.push(c.r,c.g,c.b);
    }
    hill.setAttribute('color',new T.Float32BufferAttribute(hc,3));hill.computeVertexNormals();
    scene.add(new T.Mesh(hill,paint ? paint.hill : new T.MeshStandardMaterial({vertexColors:true,roughness:1})));
  }

  const crowns=[], breezy=new Set(), frondShadow=breezyDepth('frond');
  function plant(palm,x,z,rotation=0,scale=1) {
    const obj=palm.tree.clone();obj.position.set(x,landY(x,z)-.05,z);
    obj.rotation.order='ZXY';obj.rotation.y=rotation;obj.scale.setScalar(scale);scene.add(obj);
    const crown=obj.children[1];
    for(const frond of crown.children.slice(0,2)){
      if(!breezy.has(frond.material)) addBreeze(frond.material,'frond'),breezy.add(frond.material);
      frond.customDepthMaterial=frondShadow;
    }
    crowns.push([obj,crown,rand()*6.28,height(palm)*scale]);
  }
  const height=palm=>palm.crown.position.y;
  const tall=coconutPalm(188,6.25,-.65,-2.10,bark,false,paint), short=coconutPalm(340,4.85,.51,-1.21,bark,false,paint);
  plant(tall,4.5,shoreline(4.5)+4.9);
  if(paint){
    const {sunbather}=await import('./jerry.js');
    scene.add(await sunbather(landY,paint.pigment));
  }
  plant(short,10.2,shoreline(10.2)+1.65,-.50);
  const distant=coconutPalm(874,5.75,.34,-1.1,bark,true,paint);
  for(const x of [-41,-35,-27,-23,18,23,32,35,41,46]){
    const z=shoreline(x)+5+rand()*4;
    plant(distant,x,z,rand()*2-.7,.67+rand()*.30);
  }
  for(const x of [-34,-18,8,24,39]) plant(distant,x,23+shift(x)+rand()*5,rand()*5,.8+rand()*.3);

  const grass=foliage(), greens=['#838449','#888d51','#a8a866','#858952','#b8ab75','#687846'];
  for(let i=0;i<7800;i++) {
    const x=(rand()-.5)*94,z=shoreline(x)+4.6+rand()*20,d=coastDistance(x,z);
    const edge=6+1.1*Math.sin(.59*x)+1.1*Math.sin(.83*z+.4*x);
    if(d<edge+(rand()-.8)*1.6)continue;
    const root=new T.Vector3(x,landY(x,z)-.035,z);
    for(let j=0;j<6;j++){
      const a=rand()*6.28,len=.12+rand()*.28,reach=.11+rand()*.22;
      const dir=new T.Vector3(Math.cos(a),0,Math.sin(a));
      const base=root.clone().addScaledVector(dir,.08*rand());
      grass.blade(u=>base.clone().addScaledVector(dir,reach*u*u).setY(base.y+len*u*(1.3-.48*u)),
        new T.Vector3(-dir.z,0,dir.x),.006+rand()*.009,new T.Color(greens[Math.floor(rand()*greens.length)]),2);
    }
  }
  const meadow=grass.mesh(paint?.grasses);meadow.castShadow=false;scene.add(meadow);
  addBreeze(meadow.material,'grass');
  const breeze=createBreeze();
  return t=>{
    time.value=t;
    updateWind(breeze,t);
    const gust=windUniforms.windGust.value,{x:wx,z:wz}=windUniforms.windDir.value;
    for(const [tree,crown,phase,tall] of crowns){
      // Trunks give a little at the top; the crown nods further downwind.
      const lean=(.004+.016*gust)*(.8+.2*Math.sin(t*1.3+phase))*6/tall;
      tree.rotation.x=wz*lean;tree.rotation.z=-wx*lean;
      const sway=1+2.2*gust, c=Math.cos(-tree.rotation.y), s=Math.sin(-tree.rotation.y);
      const lx=wx*c+wz*s, lz=wz*c-wx*s, nod=.045*gust;
      crown.rotation.x=lz*nod+sway*(.013*Math.sin(t*.92+phase)+.007*Math.sin(t*1.73+phase));
      crown.rotation.z=-lx*nod+sway*.019*Math.sin(t*.77+phase);
    }
  };
}
