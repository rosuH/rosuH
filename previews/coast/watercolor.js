import * as T from 'three';

// Work in pigment (display) colours. Only convert back to linear light when
// passing the painted result to Three's material output.
const washLibrary = `
  uniform sampler2D pigmentMap;
  vec3 washAt(vec2 p) { return texture2D(pigmentMap,p).rgb; }
  float deposit(float value,float level,float width) {
    float edge=(value-level)/width;
    return exp(-edge*edge);
  }
`;

const sandPaint = `
  vec2 ground = paperPosition.xz;
  float inland = distToBeach(ground);
  vec3 puddle = washAt(ground*.086);
  vec3 bristle = washAt(ground*vec2(.23,.41)+puddle.r*.12);
  float load = smoothstep(.22,.83,puddle.r+.37*(bristle.g-.5));
  vec3 sunlit = mix(vec3(.991,.890,.677),vec3(.889,.620,.421),load*.79);
  float damp = 1.-smoothstep(.18,2.7,inland+(bristle.r-.5)*.48);
  sunlit=mix(sunlit,vec3(.797,.676,.578)+.06*(puddle.g-.5),damp*.85);
  float grass=smoothstep(5.9,9.4,inland+1.75*puddle.r+sin(ground.x*.59));
  sunlit=mix(sunlit,mix(vec3(.718,.718,.426),vec3(.500,.600,.363),load),grass);
  vec3 shade=mix(vec3(.600,.544,.590),vec3(.742,.664,.631),puddle.r);
  shade=mix(shade,vec3(.373,.488,.432),grass*.77);
  // Diffuse the projected leaf edge in paper space, while preserving real occlusion.
  float light=smoothstep(.025,.49,lightWash+.14*(bristle.r-.5));
  vec3 bleed=washAt(ground*vec2(.72,1.78)+.13*bristle.r);
  float pool=smoothstep(.36,.70,.60*bleed.r+.40*puddle.r);
  shade=mix(shade,vec3(.435,.424,.550),.32*pool*(1.-grass));
  shade+=vec3(.082,.064,.035)*(smoothstep(.42,.68,bleed.g)-.5);
  shade+=vec3(.104,.060,.017)*(load-.5);
  vec3 painted=mix(shade,sunlit,light);
  painted-=vec3(.060,.071,.054)*deposit(light,.22,.17)*(.27+.85*bleed.g);
  painted+=vec3(.050,.044,.034)*deposit(light,.78,.12)*pool;
  // Broken horizontal marks collect at the upper edge of the damp sand.
  vec3 flecks=washAt(ground*vec2(2.1,4.3));
  float wrack=smoothstep(.73,.90,flecks.g)*smoothstep(.46,.71,bristle.r);
  painted-=wrack*vec3(.12,.13,.095)*smoothstep(.4,2.5,inland);
  painted-=deposit(load,.61,.07)*vec3(.022,.025,.018);
  painted+=.027*(bristle.b-.5)+.030*(puddle.g-.5);
`;

const vegetalPaint = `
  vec3 source=sRGBTransferOETF(vec4(diffuseColor.rgb,1.)).rgb;
  vec2 p=vec2(paperPosition.x+.47*paperPosition.z,paperPosition.y+.31*paperPosition.z);
  vec3 puddle=washAt(p*.46), brush=washAt(p*1.11);
  float olive=clamp((source.r/source.g-.52)*1.37,0.,1.);
  float dry=smoothstep(.97,1.19,source.r/max(.02,source.g));
  vec3 cool=mix(vec3(.119,.343,.326),vec3(.318,.473,.346),olive);
  vec3 warm=mix(vec3(.358,.604,.417),vec3(.776,.788,.378),olive);
  warm=mix(warm,vec3(.789,.608,.325),dry);
  // A thin leaflet transmits light on its reverse side. Keep the crown centre
  // deep and vary pigment along a whole frond, including its central fold.
  vec3 sunView=normalize(mat3(viewMatrix)*vec3(21.,14.,2.));
  float transmit=abs(dot(sunView,normal));
  float tips=smoothstep(.48,3.0,length(brushLocal.xz));
  float sunSide=smoothstep(-1.9,2.5,brushLocal.x+.23*brushLocal.z);
  float illumination=.34*transmit+.34*tips+.30*sunSide+lightWash*.47+.29*(puddle.r-.5);
  float sunlight=smoothstep(.23,1.06,illumination);
  vec3 painted=mix(cool,warm,.14+.76*sunlight);
  painted+=vec3(.080,.067,.032)*(puddle.r-.45)+.052*(brush.g-.5);
  painted=mix(painted,vec3(.858,.800,.407),smoothstep(.71,.98,sunlight)*(.16+.25*olive));
  float vein=1.-smoothstep(.02,.14,abs(brushUV.y-.5));
  painted+=vein*.035*(.3+sunSide);
  float edge = min(brushUV.y,1.-brushUV.y);
  vec3 stroke = washAt(vec2(brushUV.x*1.45,brushUV.y*.23)+brushLocal.xz*.29);
  float broken = smoothstep(.34,.69,stroke.g+.24*puddle.r);
  float glazing = smoothstep(.30,.75,stroke.r+.36*(sunSide-.5));
  painted=mix(painted,vec3(.095,.335,.340),(.09+.24*(1.-sunlight))*glazing);
  painted=mix(painted,vec3(.884,.785,.399),.28*sunlight*broken);
  painted-=vec3(.077,.084,.043)*(1.-smoothstep(.025,.21,edge))*broken;
  painted+=vec3(.112,.085,.040)*vein*broken*(.32+.68*sunSide);
  painted-=.056*deposit(puddle.r,.62,.064);
`;

const barkPaint = `
  vec2 p=vec2(paperPosition.y*.21,paperPosition.x*.27+paperPosition.z*.20);
  vec3 pool=washAt(p),fibre=washAt(p*vec2(4.1,1.5));
  float tilt=smoothstep(.012,.68,lightWash+.26*(pool.r-.48));
  vec3 painted=mix(vec3(.405,.400,.420),vec3(.821,.663,.485),tilt);
  painted+=.08*(pool.r-.5)+.045*(fibre.g-.5);
  float ring=fract(paperPosition.y*5.6+.18*pool.g+.13*fibre.r);
  painted-=vec3(.067,.061,.048)*(1.-smoothstep(.03,.14,ring))*smoothstep(.23,.71,fibre.g);
  painted+=vec3(.106,.080,.036)*smoothstep(.59,.83,fibre.r);
  painted-=deposit(fibre.r,.42,.06)*.024;
`;

const hillPaint = `
  vec3 pool=washAt(paperPosition.xz*.037);
  vec3 painted=mix(vec3(.444,.588,.618),vec3(.666,.706,.622),
    clamp(lightWash*.56+pool.r*.4,0.,1.));
`;

function washMaterial(fragment, pigment, coast = '', doubleSided = false) {
  const mat = new T.MeshLambertMaterial({vertexColors:true, side:doubleSided?T.DoubleSide:T.FrontSide});
  const varyings='varying vec3 paperPosition,brushLocal; varying vec2 brushUV;\n';
  mat.onBeforeCompile = shader => {
    shader.uniforms.pigmentMap = {value:pigment};
    shader.vertexShader = varyings+shader.vertexShader.replace(
      '#include <project_vertex>', '#include <project_vertex>\npaperPosition=(modelMatrix*vec4(transformed,1.)).xyz;brushLocal=transformed;brushUV=uv;');
    shader.fragmentShader = varyings+washLibrary+coast+shader.fragmentShader.replace(
      '#include <opaque_fragment>', `
        float lightWash=reflectedLight.directDiffuse.g/max(.0001,diffuseColor.g);
        ${fragment}
        outgoingLight=sRGBTransferEOTF(vec4(clamp(painted,0.,1.),1.)).rgb;
        #include <opaque_fragment>
      `);
  };
  mat.customProgramCacheKey = () => fragment;
  return mat;
}

export async function loadWatercolor() {
  const loader=new T.TextureLoader();
  const [pigment,sky]=await Promise.all(['pigment.webp','afternoon-sky.webp'].map(name=>loader.loadAsync('./assets/'+name)));
  pigment.wrapS=pigment.wrapT=sky.wrapS=T.RepeatWrapping;
  sky.colorSpace=T.SRGBColorSpace;
  return {
    sky,pigment,
    foliage:washMaterial(vegetalPaint,pigment,'',true),
    bark:washMaterial(barkPaint,pigment),
    grasses:washMaterial('vec3 painted=mix(vec3(.37,.52,.36),vec3(.78,.75,.43),clamp(.19+lightWash*.69+washAt(paperPosition.xz*.24).r*.42,0.,1.));',pigment,'',true),
    hill:washMaterial(hillPaint,pigment),
    sand:coast=>washMaterial(sandPaint,pigment,coast),
    sea(uniforms,waves,coast) {
      return new T.ShaderMaterial({
        uniforms:{...uniforms,pigmentMap:{value:pigment}},transparent:true,depthWrite:false,
        vertexShader:waves+`
          varying vec3 world;
          void main() {
            world=position; world.y=swells(world.xz)+runup(world.xz);
            gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
          }`,
        fragmentShader:washLibrary+waves+coast+`
          varying vec3 world;
          void main(){
            vec2 p=world.xz;
            float depth=max(0.,-.145*distToBeach(p)+world.y);
            float range=distance(cameraPosition,world);
            vec3 pool=washAt(p*vec2(.033,.101));
            vec3 stroke=washAt(p*vec2(.057,.35)+vec2(.002,-.019)*time+.025*pool.r);
            float wash=smoothstep(.21,.80,.61*pool.r+.39*stroke.g);
            vec3 lagoon=mix(vec3(.493,.774,.721),vec3(.297,.660,.660),wash);
            vec3 blue=mix(vec3(.275,.611,.664),vec3(.376,.690,.710),wash);
            vec3 painted=mix(lagoon,blue,1.-exp(-depth*.39));
            float crest=swells(p);
            float broken=smoothstep(.43,.73,stroke.g+.26*(pool.g-.5));
            float whitecap=smoothstep(.014,.047,crest)*broken;
            painted=mix(painted,vec3(.826,.883,.777),whitecap*.51*(1.-smoothstep(16.,80.,range)));
            float shoreline=1.-smoothstep(.013,.103,abs(depth-.047-.045*pool.r));
            painted=mix(painted,vec3(.996,.937,.784),shoreline*(.26+.61*broken));
            vec3 bristle=washAt(p*vec2(.22,1.2)+vec2(0.,-.034*time));
            float glimmer=smoothstep(.505,.74,bristle.g)*smoothstep(.46,.67,stroke.r);
            glimmer*=smoothstep(-.014,.042,crest)*(1.-smoothstep(18.,65.,range));
            painted=mix(painted,vec3(.986,.886,.604),glimmer*.57);
            painted=mix(painted,vec3(.813,.839,.778),smoothstep(27.,230.,range)*.89);
            painted-=deposit(wash,.56,.038)*.019;
            float alpha=clamp(.27+1.-exp(-depth*1.23)+shoreline*.22,0.,1.);
            gl_FragColor=vec4(sRGBTransferEOTF(vec4(painted,1.)).rgb,alpha);
            #include <colorspace_fragment>
          }`
      });
    }
  };
}

// Composite onto paper after the 3D pass. DOM type stays at native resolution.
export function paperRenderer(renderer,scene,camera,pigment) {
  const target=new T.WebGLRenderTarget(1,1,{colorSpace:T.SRGBColorSpace,samples:2});
  const size=new T.Vector2();
  const inverse=new T.Vector2();
  const triangle=new T.BufferGeometry();
  triangle.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const mat=new T.ShaderMaterial({
    depthTest:false,depthWrite:false,
    uniforms:{page:{value:target.texture},pigmentMap:{value:pigment},texel:{value:inverse}},
    vertexShader:`varying vec2 st;
      void main(){st=position.xy*.5+.5;gl_Position=vec4(position,1.);}`,
    fragmentShader:washLibrary+`
      varying vec2 st; uniform sampler2D page; uniform vec2 texel;
      vec3 ink(vec2 uv){return sRGBTransferOETF(texture2D(page,uv)).rgb;}
      void main(){
        vec2 pixel=gl_FragCoord.xy;
        vec3 paper=washAt(pixel/547.);
        vec2 uv=st+texel*((paper.rg-.5)*2.8);
        vec3 center=ink(uv);
        vec3 left=ink(uv+texel*vec2(-1.6,.65)), right=ink(uv+texel*vec2(1.6,-.65));
        vec3 dark=min(center,min(left,right));
        vec3 paint=mix(center,.5*(left+right),.21);
        paint-=.26*(paint-dark);
        float density=1.-dot(paint,vec3(.22,.69,.09));
        paint-=vec3(.045,.057,.063)*(paper.b-.5)*(.6+density);
        paint=mix(paint,vec3(.996,.967,.878),.014+.052*smoothstep(.68,.86,paper.b));
        gl_FragColor=vec4(paint,1.);
      }`
  });
  const sheet=new T.Mesh(triangle,mat);
  sheet.frustumCulled=false;
  return ()=>{
    renderer.getDrawingBufferSize(size);
    if(target.width!==size.x||target.height!==size.y){
      target.setSize(size.x,size.y);inverse.set(1/size.x,1/size.y);
    }
    renderer.setRenderTarget(target);renderer.render(scene,camera);
    renderer.setRenderTarget(null);renderer.render(sheet,camera);
  };
}
