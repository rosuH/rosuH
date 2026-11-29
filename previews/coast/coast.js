import * as T from 'three';
import { OrbitControls } from './node_modules/three/examples/jsm/controls/OrbitControls.js';
import { buildLandscape,landY } from './landscape.js';

async function preview() {
  const canvas=document.querySelector('#coast');
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(54,1,.12,1100);
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=false;controls.enableZoom=false;controls.rotateSpeed=.62;
  controls.minDistance=5.2;controls.maxDistance=28;
  controls.minPolarAngle=.25;controls.maxPolarAngle=Math.PI*.505;
  canvas.style.touchAction='pan-y';
  const watercolor=new URLSearchParams(location.search).get('style')==='watercolor';
  function reset() {
    const narrow=innerWidth<680;
    camera.position.set(narrow?-13.3:-11.6,narrow?2.55:2.37,narrow?7.8:6.0);
    controls.target.set(2.9,2.65,narrow?2.45:.15);
    if(watercolor){
      camera.position.set(-5.98,5.69,17.0);
      controls.target.set(2.88,2.62,2.45);
    }
    controls.update();
  }
  reset();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let paints=null;
  let renderScene=()=>renderer.render(scene,camera);
  if(watercolor){
    const {loadWatercolor,paperRenderer}=await import('./watercolor.js');
    paints=await loadWatercolor();
    renderScene=paperRenderer(renderer,scene,camera,paints.pigment);
    document.body.classList.add('watercolor');
    document.title='rosu · 午后水彩海岸';
  }
  const animate=await buildLandscape(scene,renderer,paints);
  let next=0,previous=0,elapsed=0;
  function draw() {
    camera.position.y=Math.max(camera.position.y,landY(camera.position.x,camera.position.z)+.6,.53);
    camera.lookAt(controls.target);
    renderScene();
  }
  function frame(now) {
    if(!previous||now-previous>=1000/30) {
      elapsed+=previous?Math.min((now-previous)/1000,.12):0;previous=now;
      animate(elapsed);draw();
    }
    next=requestAnimationFrame(frame);
  }
  function schedule() {
    cancelAnimationFrame(next);previous=0;
    if(document.hidden)return;
    if(!reduced.matches)next=requestAnimationFrame(frame);
    else draw();
  }
  controls.addEventListener('change',draw);
  function size() {
    const {clientWidth:w,clientHeight:h}=canvas;
    renderer.setSize(w,h,false);
    camera.aspect=w/h;camera.updateProjectionMatrix();draw();
  }
  new ResizeObserver(size).observe(canvas);size();
  canvas.addEventListener('dblclick',reset);
  document.querySelector('#reset').onclick=reset;
  const toggle=document.querySelector('#visibility');
  toggle.onclick=()=>{
    const solo=document.body.classList.toggle('scene-only');
    toggle.setAttribute('aria-pressed',String(solo));
    toggle.textContent=solo?'显示文字':'隐藏文字';
    controls.enableZoom=solo;canvas.style.touchAction=solo?'none':'pan-y';
    if(solo)window.scrollTo(0,0);
    document.body.style.overflow=solo?'hidden':'';
  };
  document.querySelector('.rosu-theme-toggle__btn').onclick=()=>document.documentElement.classList.toggle('dark');
  canvas.addEventListener('keydown',e=>{
    if(e.key==='Home') { e.preventDefault();reset();return; }
    const delta={ArrowLeft:[-.10,0],ArrowRight:[.10,0],ArrowUp:[0,-.06],ArrowDown:[0,.06]}[e.key];
    if(!delta)return;
    e.preventDefault();
    const offset=new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    offset.theta+=delta[0];offset.phi=T.MathUtils.clamp(offset.phi+delta[1],controls.minPolarAngle,controls.maxPolarAngle);
    camera.position.setFromSpherical(offset).add(controls.target);controls.update();
  });
  document.addEventListener('visibilitychange',schedule);reduced.addEventListener('change',schedule);
  animate(0);schedule();document.body.dataset.ready='true';
}
preview().catch(error=>{
  console.error(error);const status=document.querySelector('#status');status.hidden=false;
  status.textContent='无法载入 3D 海岸，请启用 WebGL 并重新打开本地预览。';
});
