import * as T from "three";
import {OrbitControls} from "./vendor/controls/OrbitControls.js";
import {HDRLoader} from "./vendor/loaders/HDRLoader.js";
import {EffectComposer} from "./vendor/postprocessing/EffectComposer.js";
import {RenderPass} from "./vendor/postprocessing/RenderPass.js";
import {SSAOPass} from "./vendor/postprocessing/SSAOPass.js";
import {UnrealBloomPass} from "./vendor/postprocessing/UnrealBloomPass.js";
import {OutputPass} from "./vendor/postprocessing/OutputPass.js";
import {FXAAPass} from "./vendor/postprocessing/FXAAPass.js";

const views = new WeakMap();
const mix = (a,b,t) => a+(b-a)*t;
const noise = (x,z,s=0) => ((x*137+z*67+x*z*17+s*127+s*s*17)%293)/293;
function material(color, props={}) {
  const m=new T.MeshStandardMaterial({color,...props});
  m.onBeforeCompile=shader=>{
    shader.vertexShader="varying float heightAboveStreet;\n"+shader.vertexShader.replace("#include <fog_vertex>",
      "#include <fog_vertex>\nheightAboveStreet = dot(mvPosition.xyz, viewMatrix[1].xyz) + cameraPosition.y;");
    shader.fragmentShader="varying float heightAboveStreet;\n"+shader.fragmentShader.replace("#include <fog_fragment>",
      T.ShaderChunk.fog_fragment.replace("mix( gl_FragColor.rgb, fogColor, fogFactor )",
        "mix( gl_FragColor.rgb, fogColor, fogFactor * mix(0.24, 1.0, exp(-0.6 * max(heightAboveStreet, 0.0))) )"));
  };
  return m;
}
const cube = new T.BoxGeometry(1,1,1);
const sphere = new T.SphereGeometry(1,12,8);
const cylinder = new T.CylinderGeometry(1,1,1,12);
const rim = new T.TorusGeometry(1,.023,6,40);
const paint = {};
for (const [key,value] of Object.entries({
  road:0x49434a, lot:0x55505a, sidewalk:0x938184, stripe:0xf0aa46, white:0xd0c1a8,
  iron:0x222737, silver:0x8c9ca8, glass:0x28354a, pole:0x473130, base:0x343646,
  bird:0xd6ba9c, wing:0x766074
})) paint[key]=material(value);
paint.light=material(0xffb86d,{emissive:0xffae58,emissiveIntensity:2});
paint.red=material(0xee5548,{emissive:0xff3027,emissiveIntensity:1.3});
paint.green=material(0x70ffbb,{emissive:0x38ff91,emissiveIntensity:1.1});
paint.car=[material(0x82766d,{metalness:.4,roughness:.26}),material(0x53302c,{metalness:.4,roughness:.26}),material(0x263940,{metalness:.4,roughness:.26})];
paint.interior=[material(0x242530,{roughness:.25}),material(0xffc27e,{emissive:0xffb45e,emissiveIntensity:2.5}),material(0xffdbad,{emissive:0xffcb89,emissiveIntensity:2.8})];
paint.frame=material(0x4e3e36,{metalness:.18,roughness:.72});
paint.silver.metalness=.65;paint.silver.roughness=.31;
paint.iron.metalness=.41;paint.iron.roughness=.48;

function mesh(parent,geometry,mat,x,y,z,sx=1,sy=1,sz=1,shadow=false) {
  const object=new T.Mesh(geometry,mat);
  object.position.set(x,y,z); object.scale.set(sx,sy,sz);
  object.castShadow=shadow; object.receiveShadow=true; parent.add(object);
  return object;
}
const box=(p,m,x,y,z,w,h,d,s=false)=>mesh(p,cube,m,x,y,z,w,h,d,s);
function line(parent, points, color, opacity=1) {
  const object=new T.Line(new T.BufferGeometry().setFromPoints(points),
    new T.LineBasicMaterial({color,transparent:opacity<1,opacity}));
  parent.add(object);
}
function texture(width,height,draw) {
  const c=document.createElement("canvas"); c.width=width;c.height=height;
  draw(c.getContext("2d"),width,height);
  const tx=new T.CanvasTexture(c); tx.colorSpace=T.SRGBColorSpace;return tx;
}
const assets=new URL("./assets/",import.meta.url), textureLoader=new T.TextureLoader();
const pendingTextures=[];
function pbr(m,name,repeatY=1){
  for(const [property,suffix] of [["map","Diffuse"],["normalMap","nor_gl"],["roughnessMap","Rough"]]){
    pendingTextures.push(textureLoader.loadAsync(new URL(name+"-"+suffix+".jpg",assets)).then(map=>{
      map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(1,repeatY);
      if(property==="map")map.colorSpace=T.SRGBColorSpace;
      m[property]=map;m.needsUpdate=true;
    }));
  }
  return m;
}
const facade=[pbr(material(0xa9806e),"brick_wall_001",2),pbr(material(0xa39a92),"concrete_wall_001",2)];
const asphalt=pbr(material(0x68636a),"asphalt_02");
pbr(paint.sidewalk,"concrete_pavement");
const environment=new HDRLoader().loadAsync(new URL("sunset_fairway-hdri.hdr",assets)).then(hdr=>{
  hdr.mapping=T.EquirectangularReflectionMapping;return hdr;
});
const assetsReady=Promise.all([...pendingTextures,environment]);
assetsReady.catch(()=>{});
const hTexture=texture(64,64,(g,w,h)=>{
  g.fillStyle="#35313d";g.fillRect(0,0,w,h);
  g.strokeStyle="#d6cda6";g.lineWidth=2;g.strokeRect(3,3,58,58);
  g.font="bold 38px sans-serif";g.textAlign="center";g.textBaseline="middle";
  g.fillStyle="#fff0cb";g.fillText("H",32,34);
});
const helipad=material(0xffffff,{map:hTexture,emissiveMap:hTexture,emissive:0xffffff,emissiveIntensity:.38});
const shadowTexture=texture(64,64,(g)=>{
  const fade=g.createRadialGradient(32,32,0,32,32,32);
  fade.addColorStop(0,"#10091db3");fade.addColorStop(1,"#10091d00");
  g.fillStyle=fade;g.fillRect(0,0,64,64);
});
const shadowMat=new T.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
const plane=new T.PlaneGeometry(1,1);
const rotorDisc=new T.CircleGeometry(.136,24);
const rotorBlur=new T.MeshBasicMaterial({color:0xbfb9ad,transparent:true,opacity:.18,depthWrite:false,side:T.DoubleSide});
const lampPool=new T.MeshBasicMaterial({color:0xffc27e,map:texture(32,32,g=>{
  const fade=g.createRadialGradient(16,16,0,16,16,16);
  fade.addColorStop(0,"#ffc481ba");fade.addColorStop(1,"#ffc48100");
  g.fillStyle=fade;g.fillRect(0,0,32,32);
}),transparent:true,depthWrite:false,blending:T.AdditiveBlending});
const skyTexture=texture(4,128,(g,w,h)=>{
  const gradient=g.createLinearGradient(0,0,0,h);
  gradient.addColorStop(0,"#222338");gradient.addColorStop(.55,"#675270");gradient.addColorStop(1,"#e0a27c");
  g.fillStyle=gradient;g.fillRect(0,0,w,h);
});
function building(city,x,z,h,seed) {
  const wall=facade[seed%2], top=paint.base;
  box(city,wall,x,h/2,z,.89,h,.88,true);
  const floors=Math.max(2,Math.round(h/.49));
  for(let floor=0;floor<floors;floor++){
    const y=(floor+.54)*h/floors;
    for(let col=-1;col<=1;col++)for(const side of [-1,1]){
      const a=col*.25, lit=noise(x,z,seed+floor*13+col+side+3);
      const pane=paint.interior[lit>.61 ? 1+(lit>.82) : 0];
      box(city,paint.frame,x+a,y,z+side*.442,.145,.23,.015);
      box(city,pane,x+a,y,z+side*.453,.103,.17,.01);
      box(city,paint.frame,x+a,y,z+side*.464,.009,.175,.008);
      box(city,paint.sidewalk,x+a,y-.116,z+side*.459,.165,.024,.046);
      box(city,paint.frame,x+side*.448,y,z+a,.015,.23,.145);
      box(city,pane,x+side*.459,y,z+a,.01,.17,.103);
    }
    if(seed%3===0&&floor>0&&floor<floors-1){
      box(city,paint.iron,x+.26,y-.12,z+.497,.31,.025,.17);
      box(city,paint.iron,x+.26,y-.008,z+.57,.31,.016,.014);
      const stair=box(city,paint.iron,x+.26,y-.3,z+.55,.32,.026,.07);
      stair.rotation.z=.74;
    }
  }
  box(city,paint.sidewalk,x,h-.035,z,.956,.042,.947,true);
  box(city,top,x,h+.04,z,.9,.09,.9,true);
  for(const s of [-1,1]){
    box(city,paint.silver,x+s*.403,h+.09,z,.045,.09,.85);
    box(city,paint.silver,x,h+.09,z+s*.403,.85,.09,.045);
  }
  box(city,paint.silver,x-.21,h+.15,z+.18,.24,.15,.23,true);
  for(let i=0;i<3;i++)box(city,paint.glass,x-.28+i*.061,h+.228,z+.18,.022,.008,.15);
  if(seed%2===0){
    mesh(city,cylinder,paint.pole,x+.22,h+.23,z-.2,.132,.30,.132,true);
    mesh(city,sphere,paint.sidewalk,x+.22,h+.38,z-.2,.142,.052,.142);
  }
}
function car(city,x,z,variant) {
  const m=paint.car[variant];
  mesh(city,sphere,m,x,.102,z,.115,.07,.228,true);
  mesh(city,sphere,paint.glass,x,.148,z+.018,.088,.076,.142);
  mesh(city,sphere,m,x,.192,z+.021,.081,.031,.092);
  box(city,paint.iron,x,.058,z,.184,.031,.38);
  for(const s of [-1,1]){
    box(city,paint.iron,x+s*.081,.056,z-.1,.026,.07,.068);
    box(city,paint.iron,x+s*.081,.056,z+.1,.026,.07,.068);
    box(city,paint.light,x+s*.053,.093,z-.174,.044,.029,.009);
    box(city,paint.red,x+s*.053,.093,z+.174,.04,.026,.009);
  }
}
function wires(city,x,z) {
  for(const s of [-1,1]){
    const at=x+s*.447;
    mesh(city,cylinder,paint.pole,at,.8,z,.027,1.6,.027,true);
    box(city,paint.iron,at,1.54,z,.075,.038,.29);
    box(city,paint.iron,at-s*.088,1.4,z,.18,.027,.031);
    box(city,paint.light,at-s*.164,1.385,z,.083,.028,.067);
    const pool=mesh(city,plane,lampPool,at-s*.18,.011,z,.84,1.10,1);pool.rotation.x=-Math.PI/2;
  }
  for(const dz of [-.1,0,.1]){
    const pts=[];
    for(let k=0;k<=12;k++){
      const t=k/12;pts.push(new T.Vector3(x-.447+.894*t,1.575-.16*4*t*(1-t),z+dz));
    }
    line(city,pts,0x27202d);
  }
}
function cityBlock(root, scene, colors) {
  const n=scene.size, blocked=new Set(scene.static.map(([x,y])=>x+":"+y));
  const ground=new T.Group(), index=(x,y)=>[x,n-1-y];root.add(ground);
  const goals=new Set(scene.goals.map(p=>p.join(":")));
  for(let x=0;x<n;x++)for(let y=0;y<n;y++){
    const [,z]=index(x,y), onStreet=!blocked.has(x+":"+y);
    box(ground,onStreet?asphalt:paint.lot,x,-.04,z,1.004,.08,1.004);
    if(!onStreet){const seed=Math.floor(noise(x,y,2)*6);building(ground,x,z,1.24+noise(x,y,3)*2.45,seed);continue;}
    for(const s of [-1,1]){
      if(blocked.has((x+s)+":"+y)||x+s<0||x+s>=n){
        box(ground,paint.sidewalk,x+s*.461,.021,z,.079,.041,1.002);
        box(ground,paint.white,x+s*.413,.005,z,.011,.01,.96);
      }
    }
    const main=x===Math.floor(n/2)||x===Math.floor(n/2)-2;
    if(main){
      for(const s of [-1,1])box(ground,paint.stripe,x+s*.018,.006,z,.012,.01,.89);
      if(!goals.has(x+":"+y)&&noise(x,y,2)>.62)car(ground,x+.28,z+.11,(x+y)%3);
      if(y%4===1)wires(ground,x,z-.4);
    }else if(noise(x,y,4)>.57)box(ground,paint.white,x,.004,z,.012,.008,.32);
    if(noise(x,y,5)>.88&&!goals.has(x+":"+y))mesh(ground,cylinder,paint.iron,x+.17,.002,z-.21,.10,.009,.10);
  }
  scene.goals.forEach((pos,i)=>{
    const [x,z]=index(...pos);
    box(ground,paint.base,x,.07,z,.74,.14,.74,true);
    box(ground,helipad,x,.148,z,.68,.015,.68);
    const beacon=material(colors[i%colors.length],{emissive:colors[i%colors.length],emissiveIntensity:1.5});
    for(const dx of [-.31,.31])for(const dz of [-.31,.31])mesh(ground,sphere,beacon,x+dx,.174,z+dz,.034,.024,.034);
  });
}
function drone(parent,color) {
  const model=new T.Group(), rotors=[], discs=[];parent.add(model);
  const shell=material(color,{metalness:.56,roughness:.29});
  const silhouette=new T.MeshBasicMaterial({color,depthFunc:T.GreaterDepth,depthWrite:false,transparent:true,opacity:.52});
  const occludedModel=new T.Group();model.add(occludedModel);
  mesh(model,sphere,shell,0,0,0,.158,.079,.208,true);
  mesh(occludedModel,sphere,silhouette,0,0,0,.158,.079,.208).renderOrder=8;
  box(model,paint.glass,0,.058,.008,.135,.032,.172);
  for(let i=0;i<4;i++)box(model,paint.iron,0,.079,-.039+i*.022,.087,.010,.008);
  for(const sx of [-1,1]){
    box(model,paint.silver,sx*.12,-.091,.00,.031,.027,.37);
    for(const sz of [-1,1]){
      box(model,paint.iron,sx*.111,-.057,sz*.123,.021,.078,.026);
      const arm=box(model,paint.iron,sx*.122,0,sz*.113,.058,.04,.33,true);
      arm.rotation.y=sx*sz*Math.PI/4;
      const armOutline=box(occludedModel,silhouette,sx*.122,0,sz*.113,.058,.04,.33);
      armOutline.rotation.y=arm.rotation.y;armOutline.renderOrder=8;
      mesh(model,cylinder,paint.silver,sx*.234,.017,sz*.219,.064,.066,.064,true);
      const rotor=new T.Group();rotor.position.set(sx*.234,.058,sz*.219);model.add(rotor);rotors.push(rotor);
      box(rotor,paint.silver,0,0,0,.26,.011,.037);
      const disc=mesh(model,rotorDisc,rotorBlur,sx*.234,.059,sz*.219);disc.rotation.x=-Math.PI/2;discs.push(disc);
      mesh(model,cylinder,paint.iron,sx*.234,.061,sz*.219,.023,.023,.023);
      mesh(model,sphere,sz<0?paint.light:sx<0?paint.red:paint.green,sx*.234,-.019,sz*.223,.028,.025,.028);
    }
  }
  box(model,paint.iron,0,-.07,-.165,.107,.098,.09);
  mesh(model,sphere,paint.glass,0,-.079,-.214,.046,.040,.029);
  mesh(model,sphere,paint.silver,0,-.081,-.233,.027,.027,.011);
  mesh(model,sphere,paint.glass,0,-.081,-.241,.018,.018,.009);
  const marker=mesh(parent,rim,new T.MeshBasicMaterial({color,transparent:true,opacity:.74,depthTest:false,depthWrite:false}),0,0,0,.38,.38,.38);
  marker.rotation.x=-Math.PI/2;marker.renderOrder=10;
  const shadow=mesh(parent,plane,shadowMat,0,.012,0,.82,.68,1);shadow.rotation.x=-Math.PI/2;
  const lidar=new T.Group();
  const lidarMat=new T.LineDashedMaterial({color,dashSize:.21,gapSize:.14,transparent:true,opacity:.35,depthWrite:false});
  const lidarShape=new T.BufferGeometry().setFromPoints(Array.from({length:65},(_,i)=>new T.Vector3(Math.cos(i*Math.PI/32),0,Math.sin(i*Math.PI/32))));
  const outline=new T.Line(lidarShape,lidarMat);outline.computeLineDistances();lidar.add(outline);parent.add(lidar);
  const trail=new T.Line(new T.BufferGeometry(),new T.LineBasicMaterial({color,transparent:true,opacity:.85}));
  trail.frustumCulled=false;parent.add(trail);
  const estimateMat=new T.MeshBasicMaterial({color,depthTest:false,depthWrite:false,transparent:true,opacity:.82});
  const estimate=mesh(parent,rim,estimateMat,0,.033,0,.19,.19,.19);
  estimate.rotation.x=-Math.PI/2;estimate.renderOrder=11;estimate.visible=false;
  const estimateLink=new T.Line(new T.BufferGeometry().setAttribute("position",
    new T.BufferAttribute(new Float32Array(6),3).setUsage(T.DynamicDrawUsage)),
    new T.LineBasicMaterial({color,depthTest:false,depthWrite:false,transparent:true,opacity:.67}));
  estimateLink.frustumCulled=false;estimateLink.renderOrder=11;estimateLink.visible=false;parent.add(estimateLink);
  return {model,shell,silhouette,rotors,discs,marker,shadow,lidar,trail,estimate,estimateLink,lastPath:null,lastLength:-1,color};
}
function bird(parent){
  const model=new T.Group();parent.add(model);
  mesh(model,sphere,paint.bird,0,0,0,.064,.071,.17);
  const wings=[-1,1].map(s=>{
    const hinge=new T.Group();model.add(hinge);
    const wing=box(hinge,paint.wing,s*.129,0,.017,.25,.022,.10);wing.rotation.y=s*.23;
    return hinge;
  });
  return {model,wings};
}

function batchCity(group) {
  const buckets=new Map();
  const key=m=>Array.isArray(m)?m.map(x=>x.id).join(","):m.id;
  for(const child of group.children){
    if(!child.isMesh)continue;
    const id=[child.geometry.id,key(child.material),child.castShadow].join("/");
    if(!buckets.has(id))buckets.set(id,[]);
    buckets.get(id).push(child);
  }
  for(const items of buckets.values()){
    if(items.length<2)continue;
    const {geometry,material,castShadow}=items[0];
    const batch=new T.InstancedMesh(geometry,material,items.length);
    items.forEach((item,i)=>{item.updateMatrix();batch.setMatrixAt(i,item.matrix);});
    batch.castShadow=castShadow;batch.receiveShadow=true;group.remove(...items);group.add(batch);
  }
}
function setup(target, canvas){
  const renderer=new T.WebGLRenderer({canvas:target,antialias:true,powerPreference:"high-performance"});
  const gl=renderer.getContext(), info=gl.getExtension("WEBGL_debug_renderer_info");
  const software=info && /SwiftShader|llvmpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  const halfFloat=Boolean(gl.getExtension("EXT_color_buffer_half_float") || gl.getExtension("EXT_color_buffer_float"));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.04;
  const world=new T.Scene();
  world.fog=new T.FogExp2(0x81707b,.056);
  world.background=skyTexture;
  const camera=new T.PerspectiveCamera(50,canvas.width/canvas.height,.1,120);
  const controls=new OrbitControls(camera,target);
  controls.maxPolarAngle=Math.PI*.48;controls.minDistance=2;controls.maxDistance=75;
  const city=new T.Group(), airborne=new T.Group();world.add(city,airborne);
  world.add(new T.HemisphereLight(0xffddc9,0x867d93,1.15));
  const sun=new T.DirectionalLight(0xffc48f,2.0);
  sun.castShadow=true;
  sun.shadow.bias=-.00035;sun.shadow.normalBias=.035;
  world.add(sun,sun.target);
  const v={renderer,world,camera,controls,city,airborne,sun,canvas,target,software,halfFloat,auto:"medium"};
  assetsReady.then(results=>{
    if(halfFloat){world.environment=results.at(-1);world.environmentIntensity=.53;}
    if(!target.hidden)render(v);
  },()=>{});
  controls.addEventListener("change",()=>{if(!v.updating&&!target.hidden)render(v);});
  return v;
}
function configure(v){
  const current=qualitySetting();
  const level=current==="auto" ? (v.software||!v.halfFloat?"low":v.auto) : current;
  if(v.level===level)return;
  v.level=level;
  const {renderer,canvas,sun,world,camera}=v;
  const ratio=level==="high" ? Math.min(devicePixelRatio,1.25) : level==="medium" ? .78 : v.software ? .40 : .65;
  renderer.setPixelRatio(ratio);
  renderer.setSize(canvas.width,canvas.height,false);
  const shadowSize=level==="high"?1024:level==="medium"?512:256;
  if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null;}
  sun.shadow.mapSize.setScalar(shadowSize);renderer.shadowMap.needsUpdate=true;
  if(v.composer){
    for(const pass of v.composer.passes)pass.dispose();
    v.composer.dispose();v.composer=null;
  }
  if(level!=="low"&&v.halfFloat){
    const composer=new EffectComposer(renderer);
    composer.addPass(new RenderPass(world,camera));
    if(level==="high"){
      const ao=new SSAOPass(world,camera,canvas.width,canvas.height,12);
      ao.kernelRadius=7;ao.minDistance=.003;ao.maxDistance=.24;composer.addPass(ao);
    }
    composer.addPass(new UnrealBloomPass(new T.Vector2(canvas.width,canvas.height),.27,.35,1.05));
    composer.addPass(new OutputPass());
    composer.addPass(new FXAAPass());
    v.composer=composer;
  }
}
function render(v){
  try{
    if(v.composer)v.composer.render();else v.renderer.render(v.world,v.camera);
    if(!v.renderer.getContext().isContextLost())return true;
  }catch{
    // The 2D canvas is still available.
  }
  return fail(v.canvas);
}
function fail(canvas){
  if(views.get(canvas)!==false){
    views.set(canvas,false);
    show2D(canvas);
    queueMicrotask(()=>document.dispatchEvent(new Event("flight3dfallback")));
  }
  return false;
}
const qualitySetting=()=>document.getElementById("flight-quality")?.value || "auto";
function probe(v){
  if(!v.halfFloat||v.software||v.probing||v.probed||qualitySetting()!=="auto")return;
  v.probing=true;
  let frames=0, elapsed=0;
  function sample(){
    if(v.target.hidden||qualitySetting()!=="auto"){v.probing=false;return;}
    const gl=v.renderer.getContext();
    gl.finish();
    const start=performance.now();
    if(!render(v)){v.probing=false;return;}
    gl.finish();
    elapsed+=performance.now()-start;
    if(++frames<3){requestAnimationFrame(sample);return;}
    v.probing=false;v.probed=true;
    // Reserve half of the frame budget for the other comparison panel.
    const fps=frames*500/elapsed;
    v.auto=fps>55?"high":fps>35?"medium":"low";
    try{configure(v);render(v);}catch{fail(v.canvas);}
  }
  requestAnimationFrame(sample);
}
function cameraMode(v, top) {
  const n=v.size, mid=(n-1)/2, {camera,controls}=v;
  controls.target.set(top?mid:v.avenue,top?0:.6,top?mid:mid*.9);
  controls.maxPolarAngle=top?Math.PI/2:Math.PI*.48;
  if(top)camera.position.set(mid,n*1.54,mid+.001);
  else camera.position.set(v.avenue+.25,Math.max(3.0,n*.36),n-.25);
  controls.update();
}
function rebuild(v,scene,frame,colors){
  v.city.traverse(o=>{
    if(o.isInstancedMesh)o.dispose();
    if(o.isLine){o.geometry.dispose();o.material.dispose();}
    if(o.isMesh&&o.material.emissiveIntensity===1.5)o.material.dispose();
  });
  for(const d of v.drones||[]){
    d.shell.dispose();d.silhouette.dispose();d.marker.material.dispose();
    d.lidar.children[0].geometry.dispose();d.lidar.children[0].material.dispose();
    d.trail.geometry.dispose();d.trail.material.dispose();
    d.estimate.material.dispose();d.estimateLink.geometry.dispose();d.estimateLink.material.dispose();
  }
  v.city.clear();v.airborne.clear();
  v.blocks=scene.static;v.goals=scene.goals;v.size=scene.size;
  const n=v.size,mid=(n-1)/2;
  const occupied=new Set(scene.static.map(([x,y])=>x+":"+y));
  const avenues=[Math.floor(n/2),Math.floor(n/2)-2];
  v.avenue=avenues.reduce((best,x)=>{
    const count=col=>Array.from({length:Math.ceil(n/2)},(_,y)=>occupied.has(col+":"+y)).filter(Boolean).length;
    return count(x)<count(best)?x:best;
  });
  cityBlock(v.city,scene,colors);batchCity(v.city.children[0]);
  v.drones=frame.p.map((_,i)=>drone(v.airborne,colors[i%colors.length]));
  v.birds=frame.d.map(()=>bird(v.airborne));
  v.sun.position.set(-n*.65,n*.88,n*.10);v.sun.target.position.set(mid,0,mid);
  Object.assign(v.sun.shadow.camera,{left:-n,right:n,top:n,bottom:-n,far:n*4});
  v.sun.shadow.camera.updateProjectionMatrix();
  v.renderer.shadowMap.needsUpdate=true;
  cameraMode(v,v.top);
}
function faceHeading(path,end){
  for(let i=end;i>0;i--){
    const a=path[i-1],b=path[i],dx=b[0]-a[0],dy=b[1]-a[1];
    if(dx||dy)return Math.atan2(-dx,dy);
  }
  return 0;
}
function draw(canvas,scene,frame,prev,paths,colors,fraction,now,radius,contact,length=paths[0].length) {
  let v=views.get(canvas);
  if(v===false)return false;
  if(!v){
    const target=document.createElement("canvas");target.className="flight3d";target.setAttribute("aria-label","Vista 3D del enjambre");
    try{v=setup(target,canvas);}
    catch{return fail(canvas);}
    target.hidden=true;
    canvas.after(target);views.set(canvas,v);
    target.addEventListener("webglcontextlost",e=>{
      e.preventDefault();fail(canvas);
    });
  }
  v.updating=true;
  try{
    drawFrame(v,scene,frame,prev,paths,colors,fraction,now,radius,contact,length);
    if(!render(v))return false;
    v.target.hidden=false;canvas.hidden=true;
    probe(v);
    return true;
  }catch{
    return fail(canvas);
  }finally{
    v.updating=false;
  }
}
function drawFrame(v,scene,frame,prev,paths,colors,fraction,now,radius,contact,length){
  configure(v);
  if(v.blocks!==scene.static||v.goals!==scene.goals)rebuild(v,scene,frame,colors);
  const u=fraction*fraction*(3-2*fraction), n=v.size;
  const xz=(a,b)=>[mix(a[0],b[0],u),n-1-mix(a[1],b[1],u)];
  v.drones.forEach((d,i)=>{
    const [x,z]=xz(prev.p[i],frame.p[i]), path=paths[i], arrived=frame.r[i];
    const a=faceHeading(path,length-2),b=faceHeading(path,length-1), delta=Math.atan2(Math.sin(b-a),Math.cos(b-a));
    const h=mix(prev.r[i] ? .28 : 1.91,arrived ? .28 : 1.91,u)+(arrived?0:.046*Math.sin(now/173+i));
    d.model.position.set(x,h,z);
    d.model.rotation.set(0,a+delta*u,Math.sin(u*Math.PI)*delta*.12,"YXZ");
    d.rotors.forEach((r,j)=>r.rotation.y=arrived?j:now*(j%2 ? .048 : -.048));
    d.discs.forEach(disc=>disc.visible=!arrived);
    d.marker.position.set(x,h-.14,z); d.marker.material.color.set(frame.hit?.[i]?0xff5036:d.color);
    d.marker.material.opacity=frame.hit?.[i]?1:.65;
    d.marker.scale.setScalar(frame.hit?.[i] ? .48 : .35);
    const [ex,ez]=xz(prev.e[i],frame.e[i]);
    d.estimate.visible=d.estimateLink.visible=Math.hypot(ex-x,ez-z)>1e-5;
    if(d.estimate.visible){
      d.estimate.position.set(ex,.033,ez);
      const positions=d.estimateLink.geometry.attributes.position;
      positions.setXYZ(0,ex,.033,ez);positions.setXYZ(1,x,h-.14,z);positions.needsUpdate=true;
    }
    d.shadow.position.set(x+.15,.017,z+.11); d.shadow.visible=!arrived;
    d.lidar.visible=!arrived&&radius!==null;d.lidar.position.set(x,.055,z);d.lidar.scale.setScalar((radius??0)+.5);
    if(d.lastPath!==path||d.lastLength!==length){
      const points=path.slice(0,length).map((p,k)=>new T.Vector3(p[0],.075+k*1e-5,n-1-p[1]));
      d.trail.geometry.dispose();d.trail.geometry=new T.BufferGeometry().setFromPoints(points);
      d.lastPath=path;d.lastLength=length;
    }
    const positions=d.trail.geometry.attributes.position;positions.setXYZ(length-1,x,.075+length*1e-5,z);positions.needsUpdate=true;
  });
  v.birds.forEach(({model,wings},i)=>{
    const p=frame.d[i],a=prev.d[i]||p,[x,z]=xz(a,p);
    model.position.set(x,1.7+.14*Math.sin(now/210+i),z);
    if(a[0]!==p[0]||a[1]!==p[1])model.rotation.y=Math.atan2(a[0]-p[0],p[1]-a[1]);
    wings.forEach((w,j)=>w.rotation.z=Math.sin(now/92+i)*.7*(j?1:-1));
  });
  v.target.classList.toggle("flight3d-contact",Boolean(contact));
}
function show2D(canvas) {
  const target=canvas.nextElementSibling;
  if(target?.classList.contains("flight3d"))target.hidden=true;
  canvas.hidden=false;
}
function topView(canvas,top){
  const v=views.get(canvas);
  if(v){v.top=top;cameraMode(v,top);}
}
window.Vuelo3D={draw,show2D,topView,available:canvas=>Boolean(views.get(canvas)),
  supportsPostprocessing:canvas=>Boolean(views.get(canvas)?.halfFloat)};
