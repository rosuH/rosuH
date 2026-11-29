import * as T from 'three';
import { OrbitControls } from '../coast/node_modules/three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from '../coast/node_modules/three/examples/jsm/loaders/GLTFLoader.js';

async function preview() {
  const canvas = document.querySelector('canvas');
  const renderer = new T.WebGLRenderer({canvas, antialias:true});
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene();
  scene.background = new T.Color(0xf2ede3);
  scene.fog = new T.FogExp2(0xf2ede3,.070);
  const camera = new T.OrthographicCamera(-2,2,2,-2,.01,60);
  const controls = new OrbitControls(camera,canvas);
  controls.enablePan = false;
  controls.minZoom = .6; controls.maxZoom = 3.8;
  controls.maxPolarAngle = Math.PI*.495;
  const target = new T.Vector3(0,.20,0);
  controls.target.copy(target);
  const buttons = [...document.querySelectorAll('button[data-yaw]')];
  const render = () => renderer.render(scene,camera);
  controls.addEventListener('change',() => {
    const angle=T.MathUtils.radToDeg(controls.getAzimuthalAngle());
    for (const btn of buttons) {
      const gap=Math.abs((angle-Number(btn.dataset.yaw)+540)%360-180);
      btn.setAttribute('aria-pressed',String(gap < 2));
    }
    render();
  });
  function view(yaw) {
    const a=T.MathUtils.degToRad(yaw);
    camera.zoom=1;camera.updateProjectionMatrix();
    camera.position.copy(target).add(new T.Vector3(Math.sin(a)*6,yaw===90?1.25:yaw===0?6.2:3.2,Math.cos(a)*6));
    controls.update();render();
  }
  for(const btn of buttons) btn.onclick=()=>view(Number(btn.dataset.yaw));
  view(55);
  canvas.addEventListener('keydown',e=>{
    if(e.key==='Home')view(55);
    if(!['ArrowRight','ArrowLeft'].includes(e.key))return;
    e.preventDefault();view(T.MathUtils.radToDeg(controls.getAzimuthalAngle())+(e.key==='ArrowRight'?10:-10));
  });
  scene.add(new T.HemisphereLight(0xfff8ed,0xdcc2a7,1.42));
  const key=new T.DirectionalLight(0xffedd6,2.15);
  key.position.set(-2,8,2);key.castShadow=true;
  Object.assign(key.shadow.camera,{left:-2.4,right:2.4,top:2.4,bottom:-2.4,near:.1,far:12});
  key.shadow.mapSize.set(2048,2048);key.shadow.normalBias=.009;key.shadow.bias=-.00015;
  scene.add(key);
  const fill=new T.DirectionalLight(0xfff4eb,.78);fill.position.set(3,3,-4);scene.add(fill);
  const floor=new T.Mesh(new T.PlaneGeometry(200,200),new T.ShadowMaterial({opacity:.08}));floor.position.y=-.036;floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
  const swatch=document.createElement('canvas');swatch.width=swatch.height=128;
  const ctx=swatch.getContext('2d'),gradient=ctx.createRadialGradient(64,64,0,64,64,62);
  gradient.addColorStop(0,'rgba(73,51,33,.23)');gradient.addColorStop(.45,'rgba(73,51,33,.09)');gradient.addColorStop(1,'rgba(73,51,33,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  const shade=new T.MeshBasicMaterial({map:new T.CanvasTexture(swatch),transparent:true,depthWrite:false});
  const contacts=[[0,-.67,1.01,.90],[0,.12,.72,1.24],[-.72,.025,.36,.25],
    [.73,.15,.38,.25],[-.34,.72,.33,.35],[.34,.84,.33,.35]];
  for(const [x,z,w,h] of contacts){
    const contact=new T.Mesh(new T.PlaneGeometry(w,h),shade);
    contact.rotation.x=-Math.PI/2;contact.position.set(x,.001,z);scene.add(contact);
  }
  const {scene:model}=await new GLTFLoader().loadAsync('./sunbathing.glb');
  model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  scene.add(model);
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight,aspect=w/h;
    const half=Math.max(1.18,1.84/aspect);
    renderer.setSize(w,h,false);
    Object.assign(camera,{left:-half*aspect,right:half*aspect,top:half,bottom:-half});
    camera.updateProjectionMatrix();render();
  }
  new ResizeObserver(resize).observe(canvas);resize();
  document.getElementById('status').hidden=true;
}
preview().catch(err=>{console.error(err);document.getElementById('status').textContent='模型加载失败，请刷新本地预览。';});
