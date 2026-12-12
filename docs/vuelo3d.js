import * as T from "three";
import {OrbitControls} from "./vendor/controls/OrbitControls.js";
import {HDRLoader} from "./vendor/loaders/HDRLoader.js";
import {EffectComposer} from "./vendor/postprocessing/EffectComposer.js";
import {RenderPass} from "./vendor/postprocessing/RenderPass.js";
import {SSAOPass} from "./vendor/postprocessing/SSAOPass.js";
import {UnrealBloomPass} from "./vendor/postprocessing/UnrealBloomPass.js";
import {OutputPass} from "./vendor/postprocessing/OutputPass.js";
import {FXAAPass} from "./vendor/postprocessing/FXAAPass.js";
import {BokehPass} from "./vendor/postprocessing/BokehPass.js";
import {ShaderPass} from "./vendor/postprocessing/ShaderPass.js";
import {Reflector} from "./vendor/objects/Reflector.js";

const views = new WeakMap();
const reducedMotion=matchMedia("(prefers-reduced-motion: reduce)");
const mix = (a,b,t) => a+(b-a)*t;
const noise = (x,z,s=0) => ((x*137+z*67+x*z*17+s*127+s*s*17)%293)/293;
const flightAltitude=1.91;
const saltaFlightAltitude=1.34;
let andean, andeanRequest, modelAPI, andeanModels, modelRequestAndean, google, googleSource;
let salta, saltaRequest;
const mappedCity=name=>name==="salta"||name==="hybrid";
const localCity=name=>name==="andean"||mappedCity(name);
async function loadGoogle(key,provider){
  await loadAndean();
  google??=await import("./google-tiles.js");
  return google.loadGoogleTiles(key,provider);
}
function useGoogle(source,city){
  googleSource=source?{source,city}:null;
}
function loadAndean(){
  return andeanRequest ??= import("./ciudad-andina.js").then(async module=>{
    await module.loadAndeanAssets();andean=module;
  }).catch(error=>{
    andeanRequest=null;throw error;
  });
}
function loadEnvironment(name,canvas){
  if(name==="urban")return loadStreetModels();
  if(!localCity(name))return Promise.resolve();
  const base=loadAndean(), renderer=views.get(canvas)?.renderer;
  if(renderer)modelRequestAndean ??= Promise.all([base,import("./andean-models.js").then(async module=>{
    andeanModels=await module.loadModels(renderer);modelAPI=module;
  }).catch(()=>{})]);
  const visual=modelRequestAndean??base;
  if(name==="andean")return visual;
  return saltaRequest ??= Promise.all([visual,import("./salta-osm.js").then(module=>module.loadDistrict())])
    .then(([,district])=>{salta=district;})
    .catch(error=>{saltaRequest=null;throw error;});
}
function environmentSetting(){
  const name=document.getElementById("flight-environment")?.value;
  if(name==="google"&&googleSource)return "google";
  if(mappedCity(name)&&salta)return name;
  return andean&&name==="andean"?"andean":"urban";
}
const cameraLooks={
  chase:{fov:58,near:.1,exposure:.94,sky:.22,toneMapping:T.ACESFilmicToneMapping},
  orbit:{fov:50,near:.1,exposure:1,sky:.23,toneMapping:T.ACESFilmicToneMapping},
  aerial:{fov:54,near:.1,exposure:1.05,sky:.22,toneMapping:T.AgXToneMapping},
  top:{fov:50,near:.1,exposure:1.04,sky:.23,toneMapping:T.ACESFilmicToneMapping},
  fpv:{fov:68,near:.18,exposure:.72,sky:.095,toneMapping:T.AgXToneMapping},
};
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
const thinRim = new T.TorusGeometry(1,.011,6,40);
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
const asphalt=pbr(material(0x716b68,{roughness:.47,metalness:.15}),"asphalt_02");
const puddle=material(0x202027,{roughness:.32,metalness:.75,envMapIntensity:.28});
pbr(paint.sidewalk,"concrete_pavement");
const environment=new HDRLoader().loadAsync(new URL("sunset_fairway-hdri.hdr",assets)).then(hdr=>{
  hdr.mapping=T.EquirectangularReflectionMapping;return hdr;
});
const assetsReady=Promise.all([...pendingTextures,environment]);
assetsReady.catch(()=>{});
let streetModels, modelRequest;
function loadStreetModels(){
  return modelRequest ??= import("./vendor/loaders/GLTFLoader.js").then(async ({GLTFLoader})=>{
    const loader=new GLTFLoader();
    const paths=["car-kit/sedan.glb","car-kit/taxi.glb","car-kit/van.glb","street_lamp_01/street_lamp_01.gltf"];
    streetModels=await Promise.all(paths.map(async (path,i)=>{
      try{
        const {scene}=await loader.loadAsync(new URL(path,assets).href);
        const bounds=new T.Box3().setFromObject(scene), size=bounds.getSize(new T.Vector3()), center=bounds.getCenter(new T.Vector3());
        const scale=i===3 ? 1.48/size.y : .39/size.z;
        const model=new T.Group();
        scene.scale.setScalar(scale);
        scene.position.set(-center.x*scale,-bounds.min.y*scale,-center.z*scale);
        if(i===3)scene.traverse(o=>{
          if(o.isMesh)for(const m of [].concat(o.material))if(m.name.endsWith("_bulb")){
            m.emissive.set(0xffbc83);m.emissiveIntensity=2.1;
          }
        });
        model.add(scene);
        return model;
      }catch{return null;}
    }));
  }).catch(()=>{});
}
const shadowTexture=texture(64,64,(g)=>{
  const fade=g.createRadialGradient(32,32,0,32,32,32);
  fade.addColorStop(0,"#10091db3");fade.addColorStop(1,"#10091d00");
  g.fillStyle=fade;g.fillRect(0,0,64,64);
});
const shadowMat=new T.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
const plane=new T.PlaneGeometry(1,1);
const waterShape=new T.CircleGeometry(1,18);
const shore=waterShape.attributes.position;
for(let i=1;i<shore.count;i++){
  const angle=Math.atan2(shore.getY(i),shore.getX(i));
  const scale=.86+.10*Math.sin(angle*3)+.07*Math.cos(angle*5);
  shore.setXY(i,shore.getX(i)*scale,shore.getY(i)*scale);
}
const lightCone=new T.CylinderGeometry(.035,.39,1,16,1,true);
const beamMaterial=new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
  vertexShader:`
    varying vec2 beamUv;
    varying vec3 beamNormal, viewVector;
    void main(){
      beamUv=uv;
      vec4 vertex=vec4(position,1.);
      vec3 n=normal;
      #ifdef USE_INSTANCING
        vertex=instanceMatrix*vertex;
        n=mat3(instanceMatrix)*n;
      #endif
      vec4 p=modelViewMatrix*vertex;
      beamNormal=normalize(normalMatrix*n);
      viewVector=-p.xyz;
      gl_Position=projectionMatrix*p;
    }`,
  fragmentShader:`
    varying vec2 beamUv;
    varying vec3 beamNormal, viewVector;
    void main(){
      float facing=abs(dot(normalize(beamNormal),normalize(viewVector)));
      float fade=sin(beamUv.y*3.14159)*(.4+.6*beamUv.y);
      gl_FragColor=vec4(1.,.62,.3,.085*fade*facing);
    }`,
});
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
const skyline=[0x181721,0x231e29,0x28212b].map(c=>new T.MeshBasicMaterial({color:c}));
const skylineWindow=new T.MeshBasicMaterial({color:0x987253});
function outskirts(city,n){
  const mid=(n-1)/2;
  for(let side=0;side<4;side++)for(let i=0;i<n*2;i++){
    const offset=(i-n)*1.16, distance=n*.82+noise(i,side,6)*4;
    const h=1.4+noise(i,side,9)*5.7, width=.52+noise(i,side,7)*.49;
    const x=mid+(side%2?offset:(side===0?-distance:distance)), z=mid+(side%2?(side===1?-distance:distance):offset);
    const wall=skyline[(i+side)%skyline.length];
    box(city,wall,x,h/2-.6,z,width,h,.9);
    if(i%3===0)box(city,wall,x,h-.42,z,width*.59,.36,.55);
    for(let row=1;row*.46<h-.22;row++)for(const col of [-1,1]){
      if(noise(i,row,side*7+col+2)<.84)continue;
      const y=row*.46-.6;
      if(side%2)box(city,skylineWindow,x+col*width*.22,y,z+(side===1?.452:-.452),.055,.10,.006);
      else box(city,skylineWindow,x+(side===0?1:-1)*(width/2+.002),y,z+col*.21,.006,.10,.055);
    }
  }
}
const storefronts=["CAFÉ","TALLER","MERCADO"].map(text=>material(0xffffff,{map:texture(128,32,(g,w,h)=>{
  g.fillStyle="#332623";g.fillRect(0,0,w,h);g.fillStyle="#e6ca9b";g.font="bold 18px sans-serif";g.textAlign="center";g.fillText(text,w/2,23);
}),emissive:0x5e421e,emissiveIntensity:.28}));
const curtain=material(0xa3765f,{emissive:0x8c4f2f,emissiveIntensity:.27});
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
      if(lit>.69)box(city,curtain,x+a-.035,y+.01,z+side*.46,.029,.146,.006);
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
  if(seed%3===1){
    box(city,wall,x-.11,h+.19,z,.53,.29,.57,true);
    box(city,top,x-.11,h+.35,z,.57,.045,.62);
  }
  if(seed%2===0){
    box(city,paint.interior[1],x,.17,z+.446,.57,.26,.023);
    mesh(city,plane,storefronts[seed/2],x,.349,z+.486,.56,.10,1);
    const awning=box(city,paint.pole,x,.294,z+.51,.62,.031,.17);
    awning.rotation.x=.26;
    for(const a of [-.29,0,.29])box(city,paint.frame,x+a,.17,z+.465,.026,.28,.018);
  }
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
function vehicle(parent,variant){
  const group=new T.Group();parent.add(group);
  if(streetModels?.[variant])group.add(streetModels[variant].clone());
  else car(group,0,0,variant);
  return group;
}
function wires(city,props,x,z,useLampModels) {
  for(const s of [-1,1]){
    const at=x+s*.447;
    mesh(city,cylinder,paint.pole,at,.8,z,.027,1.6,.027,true);
    box(city,paint.iron,at,1.54,z,.075,.038,.29);
    if(useLampModels&&streetModels?.[3]){
      const lamp=streetModels[3].clone();lamp.position.set(at-s*.12,0,z-.16);
      lamp.rotation.y=s*Math.PI/2;props.add(lamp);
    }else{
      mesh(city,cylinder,paint.iron,at-s*.08,.68,z-.16,.013,1.35,.013);
      box(city,paint.iron,at-s*.147,1.4,z-.16,.153,.027,.031);
      box(city,paint.light,at-s*.224,1.385,z-.16,.083,.028,.067);
    }
    mesh(city,lightCone,beamMaterial,at-s*.24,.67,z-.16,1,1.35,1);
    const pool=mesh(city,plane,lampPool,at-s*.24,.011,z-.16,.84,1.10,1);pool.rotation.x=-Math.PI/2;
  }
  for(const dz of [-.1,0,.1]){
    const pts=[];
    for(let k=0;k<=12;k++){
      const t=k/12;pts.push(new T.Vector3(x-.447+.894*t,1.575-.16*4*t*(1-t),z+dz));
    }
    line(city,pts,0x27202d);
  }
}
function cityBlock(root, scene, colors, useLampModels) {
  const n=scene.size, blocked=new Set(scene.static.map(([x,y])=>x+":"+y));
  const ground=new T.Group(), props=new T.Group(), index=(x,y)=>[x,n-1-y];root.add(ground,props);
  const goals=new Set(scene.goals.map(p=>p.join(":")));
  const free=(x,y)=>y<n&&!blocked.has(x+":"+y)&&!goals.has(x+":"+y);
  const traffic=[], water=[], buildings=[];
  outskirts(ground,n);
  for(let x=0;x<n;x++)for(let y=0;y<n;y++){
    const [,z]=index(x,y), onStreet=!blocked.has(x+":"+y);
    box(ground,onStreet?asphalt:paint.lot,x,-.04,z,1.004,.08,1.004);
    if(!onStreet){
      const seed=Math.floor(noise(x,y,2)*6), first=ground.children.length;
      building(ground,x,z,1.24+noise(x,y,3)*2.45,seed);
      const meshes=ground.children.slice(first), bounds=new T.Box3();
      for(const mesh of meshes)bounds.expandByObject(mesh);
      buildings.push({meshes,bounds});
      continue;
    }
    for(const s of [-1,1]){
      if(blocked.has((x+s)+":"+y)||x+s<0||x+s>=n){
        box(ground,paint.sidewalk,x+s*.461,.021,z,.079,.041,1.002);
        box(ground,paint.white,x+s*.413,.005,z,.011,.01,.96);
      }
    }
    const main=x===Math.floor(n/2)||x===Math.floor(n/2)-2;
    if(main){
      for(const s of [-1,1])box(ground,paint.stripe,x+s*.018,.006,z,.012,.01,.89);
      if(free(x,y)&&noise(x,y,2)>.62)vehicle(props,(x+y)%3).position.set(x+.30,0,z+.11);
      if(y%4===1)wires(ground,props,x,z-.3,useLampModels);
    }else if(noise(x,y,4)>.57)box(ground,paint.white,x,.004,z,.012,.008,.32);
    if(noise(x,y,5)>.88&&!goals.has(x+":"+y))mesh(ground,cylinder,paint.iron,x+.17,.002,z-.21,.10,.009,.10);
    if(free(x,y)&&noise(x,y,8)>.75){
      const patch=mesh(ground,waterShape,puddle,x+.12,.003,z-.12,.13+noise(x,y,12)*.13,.30,1);
      patch.rotation.x=-Math.PI/2;water.push([patch.position.x,patch.position.z]);
    }
  }
  for(const x of [Math.floor(n/2),Math.floor(n/2)-2]){
    let start=0;
    for(let end=0;end<=n;end++){
      if(free(x,end))continue;
      if(end-start>=3)traffic.push({car:vehicle(props,(x+start)%3),x:x-.22,from:n-end+.08,to:n-1-start-.08,phase:noise(x,start,4)});
      start=end+1;
    }
  }
  scene.goals.forEach((pos,i)=>deliveryPoint(ground,...index(...pos),colors[i%colors.length]));
  return {traffic,water,buildings};
}
const goalRings=new Map();
function deliveryPoint(parent,x,z,color,street=false){
  const base=street?.034:0;
  box(parent,paint.iron,x,base+.039,z,.13,.078,.10,true);
  box(parent,paint.silver,x,base+.081,z,.136,.012,.105);
  if(!goalRings.has(color))goalRings.set(color,new T.MeshBasicMaterial({color,transparent:true,opacity:.58,depthWrite:false}));
  const ring=mesh(parent,street?thinRim:rim,goalRings.get(color),x,base+.026,z,.26,.26,.26);
  ring.rotation.x=-Math.PI/2;
}
const graphite=material(0x17202a,{metalness:.45,roughness:.36});
function drone(parent,color,dark,asset) {
  const model=new T.Group(), rotors=[], discs=[];parent.add(model);
  const shell=material(dark?0x263240:color,{metalness:.56,roughness:.29});
  const hardware=dark?graphite:paint.silver;
  const silhouette=new T.MeshBasicMaterial({color,depthFunc:T.GreaterDepth,depthWrite:false,transparent:true,opacity:.52});
  const occludedModel=new T.Group();model.add(occludedModel);
  mesh(model,sphere,shell,0,0,0,.158,.079,.208,true);
  mesh(occludedModel,sphere,silhouette,0,0,0,.158,.079,.208).renderOrder=8;
  box(model,paint.glass,0,.058,.008,.135,.032,.172);
  for(let i=0;i<4;i++)box(model,paint.iron,0,.079,-.039+i*.022,.087,.010,.008);
  for(const sx of [-1,1]){
    box(model,hardware,sx*.12,-.091,.00,.031,.027,.37);
    for(const sz of [-1,1]){
      box(model,paint.iron,sx*.111,-.057,sz*.123,.021,.078,.026);
      const arm=box(model,paint.iron,sx*.122,0,sz*.113,.058,.04,.33,true);
      arm.rotation.y=sx*sz*Math.PI/4;
      const armOutline=box(occludedModel,silhouette,sx*.122,0,sz*.113,.058,.04,.33);
      armOutline.rotation.y=arm.rotation.y;armOutline.renderOrder=8;
      mesh(model,cylinder,hardware,sx*.234,.017,sz*.219,.064,.066,.064,true);
      const rotor=new T.Group();rotor.position.set(sx*.234,.058,sz*.219);model.add(rotor);rotors.push(rotor);
      box(rotor,hardware,0,0,0,.26,.011,.037);
      const disc=mesh(model,rotorDisc,rotorBlur,sx*.234,.059,sz*.219);disc.rotation.x=-Math.PI/2;discs.push(disc);
      mesh(model,cylinder,paint.iron,sx*.234,.061,sz*.219,.023,.023,.023);
      mesh(model,sphere,sz<0?paint.light:sx<0?paint.red:paint.green,sx*.234,-.019,sz*.223,.028,.025,.028);
    }
  }
  box(model,paint.iron,0,-.07,-.165,.107,.098,.09);
  mesh(model,sphere,paint.glass,0,-.079,-.214,.046,.040,.029);
  mesh(model,sphere,paint.silver,0,-.081,-.233,.027,.027,.011);
  mesh(model,sphere,paint.glass,0,-.081,-.241,.018,.018,.009);
  const visual=modelAPI?.flyingModel(asset,.75,.25,.71,Math.PI);
  if(visual){
    for(const child of [...model.children])if(child!==occludedModel)child.removeFromParent();
    rotors.length=0;discs.length=0;
    visual.instance.traverse(obj=>{
      if(/^rotor_(FL|FR|RL|RR)$/.test(obj.name))rotors.push(obj);
    });
    model.add(visual.group);
  }
  const downlight=mesh(model,lightCone,beamMaterial,0,-.52,-.08,.65,.85,.65);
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
  return {model,shell,silhouette,rotors,discs,downlight,marker,shadow,lidar,trail,estimate,estimateLink,lastPath:null,lastLength:-1,color};
}
function bird(parent,asset){
  const model=new T.Group();parent.add(model);
  const visual=modelAPI?.flyingModel(asset,.38,.20,.31,Math.PI);
  const fly=visual?.animations.find(clip=>clip.name==="fly");
  if(fly){
    model.add(visual.group);
    const mixer=new T.AnimationMixer(visual.instance);
    mixer.clipAction(fly).play();
    return {model,wings:[],mixer};
  }
  mesh(model,sphere,paint.bird,0,0,0,.064,.071,.17);
  mesh(model,sphere,paint.bird,0,.048,-.13,.044,.045,.047);
  mesh(model,sphere,paint.wing,0,.039,-.175,.016,.014,.029);
  const wings=[-1,1].map(s=>{
    const hinge=new T.Group();model.add(hinge);
    const wing=box(hinge,paint.wing,s*.129,0,.017,.25,.022,.10);wing.rotation.y=s*.23;
    return hinge;
  });
  return {model,wings};
}
const proximityMat=new T.MeshBasicMaterial({color:0xffbf62,transparent:true,opacity:.63,depthWrite:false});
function proximityRing(parent,scale){
  const ring=mesh(parent,rim,proximityMat,0,0,0,scale,scale,scale);
  ring.rotation.x=-Math.PI/2;ring.visible=false;
  return ring;
}
function nearObstacle({x,z},drones,landed){
  return drones.some(({model},i)=>!landed[i]&&Math.hypot(x-model.position.x,z-model.position.z)<=1.5);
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
  world.fog=new T.FogExp2(0x50414e,.040);
  world.background=skyTexture;
  const camera=new T.PerspectiveCamera(50,canvas.width/canvas.height,.1,120);
  const controls=new OrbitControls(camera,target);
  controls.maxPolarAngle=Math.PI*.48;controls.minDistance=2;
  const city=new T.Group(), airborne=new T.Group();world.add(city,airborne);
  const ambient=new T.HemisphereLight(0xffddc9,0x867d93,1.15);world.add(ambient);
  const sun=new T.DirectionalLight(0xffc48f,2.0);
  sun.castShadow=true;
  sun.shadow.bias=-.00035;sun.shadow.normalBias=.035;
  world.add(sun,sun.target);
  const v={renderer,world,camera,controls,city,airborne,sun,ambient,canvas,target,software,halfFloat,auto:"medium"};
  assetsReady.then(results=>{
    if(halfFloat){
      const hdr=results.at(-1);
      v.hdr=hdr;
      if(v.environment!=="google")setLighting(v,localCity(v.environment));
    }
    if(!target.hidden)render(v);
  },()=>{});
  controls.enableDamping=true;controls.dampingFactor=.13;
  controls.addEventListener("change",()=>{
    if(v.updating||target.hidden||v.orbitFrame)return;
    v.orbitFrame=requestAnimationFrame(()=>{
      v.orbitFrame=0;
      if(!target.hidden&&controls.enabled){controls.update();render(v);}
    });
  });
  return v;
}
function setLighting(v,dark){
  const {world,ambient,sun}=v;
  const salta=mappedCity(v.environment), street=v.environment==="hybrid"||v.environment==="andean";
  world.background=dark?null:v.hdr||skyTexture;
  world.backgroundRotation.y=2.15;world.backgroundBlurriness=.035;
  world.environment=v.hdr||null;
  world.environmentIntensity=localCity(v.environment)?.48:dark?.31:.56;world.environmentRotation.y=2.15;
  world.fog.color.setHex(dark?0x334760:0x50414e);
  world.fog.density=salta?.016:dark?.027:.040;
  ambient.color.setHex(street?0xd1e0ee:dark?0xb5ceff:0xffddc9);
  ambient.groundColor.setHex(dark?0x465475:0x867d93);
  ambient.intensity=salta?1.12:localCity(v.environment)?.88:dark?1.27:1.15;
  sun.color.setHex(street?0xffdec0:dark?0xffd5ad:0xffc48f);
  sun.intensity=street?1.84:salta?1.52:dark?.94:2;
  if(street){
    andean.setAndeanDaylight(v.horizon,v.daylight);
    const mid=(v.size-1)/2;
    if(v.daylight){
      world.fog.color.setHex(0xa2bbd4);world.fog.density=.0095;
      world.environmentIntensity=.53;
      ambient.color.setHex(0xe9f0ff);ambient.groundColor.setHex(0xbeb7a9);ambient.intensity=1.45;
      sun.color.setHex(0xfff1df);sun.intensity=2.52;
      if(v.environment==="andean"){
        world.fog.density=.014;
        ambient.intensity=1.62;
        sun.position.set(mid-v.size*.47,v.size*.91,mid+v.size*.34);
      }else sun.position.set(mid-v.size*.62,v.size*.68,mid+v.size*.39);
    }else sun.position.set(-v.size*.65,v.size*.88,v.size*.10);
    v.renderer.shadowMap.needsUpdate=true;
  }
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
  v.bokeh=null;v.film=null;
  if(v.reflection)v.reflection.visible=level==="high"&&v.halfFloat;
  if(level!=="low"&&v.halfFloat){
    const composer=new EffectComposer(renderer);
    composer.addPass(new RenderPass(world,camera));
    const ao=new SSAOPass(world,camera,canvas.width,canvas.height,level==="high"?12:6);
    ao.kernelRadius=level==="high"?7:4;ao.minDistance=.003;ao.maxDistance=.24;composer.addPass(ao);
    composer.addPass(new UnrealBloomPass(new T.Vector2(canvas.width,canvas.height),.18,.27,1.4));
    if(level==="high"){
      v.bokeh=new BokehPass(world,camera,{aperture:.004,maxblur:.004});composer.addPass(v.bokeh);
    }
    composer.addPass(new OutputPass());
    composer.addPass(new FXAAPass());
    if(level==="high"){
      v.film=new ShaderPass({
        uniforms:{tDiffuse:{value:null},time:{value:0}},
        vertexShader:"varying vec2 uvFilm; void main(){uvFilm=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader:`uniform sampler2D tDiffuse;uniform float time;varying vec2 uvFilm;
          void main(){
            vec4 c=texture2D(tDiffuse,uvFilm);vec2 p=uvFilm-.5;
            float grain=fract(sin(dot(gl_FragCoord.xy+time,vec2(12.9898,78.233)))*43758.5453)-.5;
            gl_FragColor=vec4(c.rgb*(1.-.31*dot(p,p))+grain*.024,c.a);
          }`
      });
      composer.addPass(v.film);
    }
    v.composer=composer;
  }
}
function render(v){
  try{
    v.google?.update();
    if(v.composer&&!v.google)v.composer.render();else v.renderer.render(v.world,v.camera);
    if(!v.renderer.getContext().isContextLost())return true;
  }catch{
    // The 2D canvas is still available.
  }
  return fail(v.canvas);
}
function fail(canvas){
  if(views.get(canvas)!==false){
    views.get(canvas)?.google?.dispose();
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
    draw(v.canvas,...v.lastFrame);
  }
  requestAnimationFrame(sample);
}
const cameraSetting=()=>document.getElementById("flight-camera")?.value||"chase";
const eye=new T.Vector3(), aim=new T.Vector3(), center=new T.Vector3();
const swarmBounds=new T.Box3(), chaseBack=new T.Vector3(), chaseRight=new T.Vector3(),
  chaseUp=new T.Vector3(), corner=new T.Vector3();
const chaseOffset=new T.Vector3(), chaseXZ=new T.Vector3(), chaseRay=new T.Raycaster(),
  rayDirection=new T.Vector3(), rayEntry=new T.Vector3();
const maxChaseTilt=T.MathUtils.degToRad(76), overheadBounds=new T.Box3();
const overheadTilts=[86,88,89.99].map(T.MathUtils.degToRad);
const aerialOffset=new T.Vector3();
function fitChase(eye,aim,bounds,camera){
  chaseBack.subVectors(eye,aim).normalize();
  chaseRight.crossVectors(camera.up,chaseBack).normalize();
  chaseUp.crossVectors(chaseBack,chaseRight);
  const vertical=Math.tan(T.MathUtils.degToRad(camera.fov/2))*.86;
  const horizontal=vertical*camera.aspect;
  let retreat=0;
  for(const x of [bounds.min.x,bounds.max.x])
    for(const y of [bounds.min.y,bounds.max.y])
      for(const z of [bounds.min.z,bounds.max.z]){
        corner.set(x,y,z).sub(eye);
        retreat=Math.max(retreat,corner.dot(chaseBack)+Math.max(
          camera.near,Math.abs(corner.dot(chaseRight))/horizontal,Math.abs(corner.dot(chaseUp))/vertical
        ));
      }
  eye.addScaledVector(chaseBack,retreat);
}
function chaseBlocked(eye,active,buildings,clearance=0){
  if(clearance&&buildings.some(({bounds})=>bounds.distanceToPoint(eye)<clearance))return true;
  for(const {model} of active){
    rayDirection.subVectors(model.position,eye);
    chaseRay.far=rayDirection.length();
    chaseRay.set(eye,rayDirection.normalize());
    for(const {meshes,bounds} of buildings){
      if(bounds.containsPoint(eye))return true;
      if(chaseRay.ray.intersectBox(bounds,rayEntry)&&rayEntry.distanceTo(eye)<chaseRay.far&&
        chaseRay.intersectObjects(meshes,false).length)return true;
    }
  }
  return false;
}
function clearChase(eye,aim,bounds,camera,active,buildings,minElevation){
  chaseOffset.subVectors(eye,aim);
  const radius=Math.max(camera.near,chaseOffset.length());
  chaseXZ.set(chaseOffset.x,0,chaseOffset.z);
  if(!chaseXZ.lengthSq())chaseXZ.z=1;
  chaseXZ.normalize();
  const elevation=Math.min(maxChaseTilt,Math.max(minElevation,Math.asin(chaseOffset.y/radius)));
  function tryPose(angle,framing=bounds,distance=radius){
    eye.copy(aim).addScaledVector(chaseXZ,distance*Math.cos(angle));
    eye.y+=distance*Math.sin(angle);
    fitChase(eye,aim,framing,camera);
    return !chaseBlocked(eye,active,buildings);
  }
  for(let angle=elevation;;angle=Math.min(angle+.14,maxChaseTilt)){
    if(tryPose(angle))return;
    if(angle===maxChaseTilt)break;
  }
  overheadBounds.copy(bounds);
  for(const {model} of active){
    overheadBounds.expandByPoint(corner.copy(model.position).addScalar(.48));
    overheadBounds.expandByPoint(corner.copy(model.position).addScalar(-.48));
  }
  overheadBounds.getCenter(aim);
  const overheadDistance=Math.max(3,overheadBounds.max.y-aim.y+camera.near);
  for(const angle of overheadTilts){
    for(let side=0;side<4;side++){
      if(tryPose(angle,overheadBounds,overheadDistance))return;
      chaseXZ.set(-chaseXZ.z,0,chaseXZ.x);
    }
  }
  const vertical=overheadTilts.at(-1), extent=overheadBounds.getSize(corner).length();
  for(const distance of [extent*2,extent*4,extent*6]){
    if(tryPose(vertical,overheadBounds,Math.min(distance,camera.far*.85)))return;
  }
}
function canyonChase(eye,aim,bounds,camera,active,buildings,n,aerial=false){
  bounds.getCenter(aim);
  const heading=aerial?.38:active[0].model.rotation.y;
  const axis=Math.round(heading/(Math.PI/2))*Math.PI/2;
  const bearings=[heading,axis,axis+Math.PI/2,axis-Math.PI/2,axis+Math.PI,heading+.72,heading-.72];
  const streetPoses=[[1.57,2.15],[1.9,2.15],[2.4,2.15],[3.1,2.15]];
  const raisedPoses=[[4.2,2.15],
    [5.2,1.25],[6.5,.60],[8,.12],[12,.025]];
  for(const [height,radius] of aerial?[[3.0,2.6],...raisedPoses]:[...streetPoses,...raisedPoses]){
    for(const angle of bearings){
      eye.set(aim.x+Math.sin(angle)*radius,Math.max(height,aim.y+.04),aim.z+Math.cos(angle)*radius);
      fitChase(eye,aim,bounds,camera);
      if(eye.x<-.43||eye.x>n-.57||eye.z<-.43||eye.z>n-.57)continue;
      if(!chaseBlocked(eye,active,buildings,camera.near*1.5))return;
    }
  }
  clearChase(eye,aim,bounds,camera,active,buildings,0);
}
function updateCamera(v,now,landed){
  const mode=cameraSetting(), changed=v.mode!==mode;
  const n=v.size, mid=(n-1)/2, {camera,controls}=v;
  const local=localCity(v.environment), lowAerial=mode==="aerial"&&local;
  v.mode=mode;controls.enabled=mode==="orbit"||mode==="top"||(mode==="aerial"&&!lowAerial);
  if(changed){
    const look=cameraLooks[mode];
    controls.enablePan=!local;
    controls.maxDistance=controls.enablePan?75:andean.andeanOrbitRadius;
    camera.fov=look.fov;camera.near=look.near;camera.far=v.environment==="urban"?120:mappedCity(v.environment)?240:180;camera.updateProjectionMatrix();
    v.renderer.toneMapping=v.google?T.NoToneMapping:look.toneMapping;v.renderer.toneMappingExposure=look.exposure;
    v.world.backgroundIntensity=look.sky;
  }
  const first=v.drones[0], yaw=first.model.rotation.y;
  const hybrid=v.environment==="hybrid";
  const street=hybrid||v.environment==="andean";
  if(street){
    v.renderer.toneMapping=v.daylight?T.ACESFilmicToneMapping:cameraLooks[mode].toneMapping;
    v.renderer.toneMappingExposure=v.daylight?1.03:cameraLooks[mode].exposure;
  }
  center.set(0,0,0);
  for(const d of v.drones)center.add(d.model.position);
  center.divideScalar(v.drones.length);
  let active;
  if(mode==="fpv"){
    eye.copy(first.model.position);
    eye.y=Math.max(hybrid?saltaFlightAltitude:flightAltitude,eye.y)+.11;
    camera.position.copy(eye);
    camera.lookAt(aim.set(eye.x-Math.sin(yaw)*3,eye.y-(v.environment==="hybrid"?.64:.47),eye.z-Math.cos(yaw)*3));
  }else if(mode==="chase"||lowAerial){
    swarmBounds.makeEmpty();
    active=v.drones.filter((_,i)=>!landed[i]);
    if(!active.length)active=v.drones;
    for(const d of active)swarmBounds.expandByPoint(d.model.position);
    const farthest=swarmBounds.max.z, spread=Math.hypot(swarmBounds.max.x-swarmBounds.min.x,swarmBounds.max.z-swarmBounds.min.z);
    swarmBounds.getCenter(center);
    swarmBounds.expandByScalar(.48);
    if(street){
      canyonChase(eye,aim,swarmBounds,camera,active,v.buildings,n,lowAerial);
      camera.position.copy(eye);controls.target.copy(aim);
      camera.lookAt(aim);
    }else if(lowAerial){
      const salta=mappedCity(v.environment);
      aim.copy(center);aim.y+=.17;
      for(const [dx,dz] of [[.28,1],[-.28,1],[1,.28],[-1,.28],[.28,-1],[-.28,-1]]){
        aerialOffset.set(salta?dz:dx,0,salta?dx:dz).normalize();
        eye.copy(aim).addScaledVector(aerialOffset,salta?Math.max(10,spread*.92):Math.max(3.8,spread*.48));
        eye.y=salta?Math.max(6.6,center.y+4.4):Math.max(2.65,center.y+.83);
        fitChase(eye,aim,swarmBounds,camera);
        if(!chaseBlocked(eye,active,v.buildings))break;
      }
      if(chaseBlocked(eye,active,v.buildings))clearChase(eye,aim,swarmBounds,camera,active,v.buildings,.18);
    }else{
      eye.set(mix(v.avenue,center.x,.60),Math.max(2.7,center.y+1.25),farthest+Math.max(2.6,n*.19));
      aim.copy(center);aim.y-=.55;aim.z-=n*.10;
      clearChase(eye,aim,swarmBounds,camera,v.drones,v.buildings,.28+Math.min(.62,spread*.095));
    }
  }else if(changed){
    controls.target.set(mid,mode==="aerial"?n*.43:0,mode==="aerial"?mid-n*.53:mid);
    controls.maxPolarAngle=mode==="top"?Math.PI/2:Math.PI*.48;
    if(mode==="top"){
      if(local)controls.target.z+=2.35;
      camera.position.set(mid,n*(local?2.15:1.54),controls.target.z+.001);
    }else if(mode==="aerial")camera.position.set(mid+n*.16,n*1.27,mid+n*1.21);
    else camera.position.set(mid+n*.28,n*.76,mid+n*.78);
    controls.update();
  }
  if(!street&&(mode==="chase"||lowAerial)){
    const alpha=changed||!v.cameraTime||reducedMotion.matches ? 1 :
      Math.max(.06,1-Math.exp(-Math.max(0,now-v.cameraTime)/135));
    camera.position.lerp(eye,alpha);controls.target.lerp(aim,alpha);
    fitChase(camera.position,controls.target,swarmBounds,camera);
    const subjects=lowAerial?active:v.drones;
    if(chaseBlocked(camera.position,subjects,v.buildings)){
      if(lowAerial){camera.position.copy(eye);controls.target.copy(aim);}
      else clearChase(camera.position,controls.target,swarmBounds,camera,subjects,v.buildings,0);
    }
    camera.lookAt(controls.target);
  }
  v.cameraTime=now;
  first.model.visible=mode!=="fpv";first.marker.visible=mode!=="fpv";
  if(mode==="fpv"){first.estimate.visible=false;first.estimateLink.visible=false;}
  if(v.bokeh){
    v.bokeh.enabled=mode!=="top"&&mode!=="aerial"&&!(street&&v.daylight);
    v.bokeh.uniforms.focus.value=mode==="fpv"?4:camera.position.distanceTo(center);
  }
  if(v.film)v.film.uniforms.time.value=reducedMotion.matches?0:Math.floor(now/45)%100;
}
function rebuildAirborne(v,frame,colors,dark,models){
  for(const d of v.drones||[]){
    d.shell.dispose();d.silhouette.dispose();d.marker.material.dispose();
    d.lidar.children[0].geometry.dispose();d.lidar.children[0].material.dispose();
    d.trail.geometry.dispose();d.trail.material.dispose();
    d.estimate.material.dispose();d.estimateLink.geometry.dispose();d.estimateLink.material.dispose();
  }
  for(const {mixer} of v.birds||[])mixer?.stopAllAction();
  v.airborne.clear();
  v.cables=v.cablePositions.map(({position})=>{
    const ring=proximityRing(v.airborne,.42);
    ring.position.set(position[0],.09,position[2]);return ring;
  });
  v.drones=frame.p.map((_,i)=>drone(v.airborne,colors[i%colors.length],dark,models?.get("quad-rotor-recon-drone:1")));
  v.birds=frame.d.map(()=>{
    const visual=bird(v.airborne,models?.get("hooded-crow:1"));
    if(dark)visual.ring=proximityRing(visual.model,.32),visual.ring.position.y=-.09;
    return visual;
  });
}
function rebuildSaltaPads(v,goals,colors){
  if(!v.saltaPads){v.saltaPads=new T.Group();v.city.add(v.saltaPads);}
  v.saltaPads.clear();
  goals.forEach(([x,y],i)=>deliveryPoint(v.saltaPads,x,v.size-1-y,colors[i%colors.length],v.environment==="hybrid"));
}
function rebuild(v,scene,frame,colors,environment){
  v.city.traverse(o=>{
    if(o.isInstancedMesh)o.dispose();
    if(o.userData.saltaGeometry)o.geometry.dispose();
    if(o.isLine){o.geometry.dispose();o.material.dispose();}
    if(o.isMesh&&!o.isInstancedMesh&&o.material.emissiveIntensity===1.5)o.material.dispose();
  });
  if(v.reflection){v.reflection.dispose();v.reflection=null;}
  v.city.clear();v.saltaPads=null;
  v.blocks=scene.static;v.goals=scene.goals;v.size=scene.size;
  const n=v.size,mid=(n-1)/2;
  const occupied=new Set(scene.static.map(([x,y])=>x+":"+y));
  const avenues=[Math.floor(n/2),Math.floor(n/2)-2];
  v.avenue=avenues.reduce((best,x)=>{
    const count=col=>Array.from({length:Math.ceil(n/2)},(_,y)=>occupied.has(col+":"+y)).filter(Boolean).length;
    return count(x)<count(best)?x:best;
  });
  v.environment=environment;
  const overlay=environment==="google", dark=environment!=="urban";
  const models=localCity(environment)?andeanModels:null;
  setLighting(v,dark);
  if(overlay){v.world.background=new T.Color(0xa5b9ca);v.world.fog.density=.003;}
  if(v.googleConfig!==(overlay?googleSource:null)){
    v.google?.dispose();v.google=null;
    v.googleConfig=overlay?googleSource:null;
    if(overlay){
      v.redraw=()=>v.lastFrame&&draw(v.canvas,...v.lastFrame);
      v.google=google.googleView(googleSource.source,googleSource.city,v,
        ()=>queueMicrotask(()=>document.dispatchEvent(new Event("flightgooglefailure"))),
        ()=>document.dispatchEvent(new Event("flightgoogleready")));
    }
  }
  const mapped=mappedCity(environment);
  const pad=mapped?()=>{}:(parent,x,z,i)=>deliveryPoint(parent,x,z,colors[i%colors.length],environment==="andean");
  const {traffic,water,buildings,cables=[]}=dark
    ? andean.andeanCity(v.city,scene,pad,
      {overlay,models,low:v.level==="low",district:mapped?salta:null,hybrid:environment==="hybrid"})
    : cityBlock(v.city,scene,colors,v.level!=="low");
  if(mapped)rebuildSaltaPads(v,scene.goals,colors);
  v.horizon=localCity(environment)?andean.andeanHorizon(v.city,mid,mapped):null;
  if(!localCity(environment)&&!overlay)batchCity(v.city.children[0]);
  v.traffic=traffic;v.buildings=buildings;v.streetModels=streetModels;
  v.cablePositions=cables;
  v.usesLampModels=v.level!=="low";
  v.andeanModels=models;v.andeanLow=v.level==="low";
  if(water.length&&v.halfFloat){
    const [x,z]=water.reduce((a,b)=>Math.abs(b[0]-v.avenue)<Math.abs(a[0]-v.avenue)?b:a);
    const mirror=new Reflector(waterShape,{color:0x706775,textureWidth:256,textureHeight:256,multisample:0});
    const material=mirror.material;
    material.fragmentShader=material.fragmentShader.replace("blendOverlay( base.rgb, color ), 1.0",
      "min(base.rgb * vec3(.24,.23,.27), vec3(.18)), .32");
    material.transparent=true;material.depthWrite=false;
    const reflect=mirror.onBeforeRender;
    mirror.onBeforeRender=function(renderer,scene,...args){
      if(!scene.overrideMaterial)reflect.call(this,renderer,scene,...args);
    };
    mirror.position.set(x,.004,z);mirror.scale.set(.15,.26,1);mirror.rotation.x=-Math.PI/2;
    mirror.visible=v.level==="high";v.city.add(mirror);v.reflection=mirror;
  }
  rebuildAirborne(v,frame,colors,dark,models);
  v.sun.position.set(-n*.65,n*.88,n*.10);v.sun.target.position.set(mid,0,mid);
  if(environment==="hybrid"||environment==="andean")setLighting(v,dark);
  Object.assign(v.sun.shadow.camera,{left:-n,right:n,top:n,bottom:-n,far:n*4});
  v.sun.shadow.camera.updateProjectionMatrix();
  v.renderer.shadowMap.needsUpdate=true;
  v.mode=null;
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
    const target=document.createElement("canvas");target.className="flight3d";
    target.setAttribute("role","img");
    target.setAttribute("aria-label","Vista 3D del enjambre");
    target.setAttribute("aria-describedby","t"+canvas.id.slice(1)+" flight-obstacles");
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
    v.lastFrame=[scene,frame,prev,paths,colors,fraction,now,radius,contact,length];
    drawFrame(v,scene,frame,prev,paths,colors,fraction,now,radius,contact,length);
    if(!render(v))return false;
    v.target.hidden=false;canvas.hidden=true;
    v.google?.sync();
    probe(v);
    return true;
  }catch{
    return fail(canvas);
  }finally{
    v.updating=false;
  }
}
function sameCells(a,b){
  return a===b||a?.length===b.length&&a.every(([x,y],i)=>x===b[i][0]&&y===b[i][1]);
}
function updateScene(v,scene,frame,colors,environment){
  const salta=mappedCity(environment);
  if(v.size!==scene.size||v.environment!==environment||
    (salta?!sameCells(v.blocks,scene.static):v.blocks!==scene.static||v.goals!==scene.goals)||
    (environment==="google"&&v.googleConfig!==googleSource)||
    (localCity(environment)&&(v.andeanModels!==andeanModels||v.andeanLow!==(v.level==="low")))||
    (environment==="urban"&&(v.streetModels!==streetModels||
      (streetModels?.[3]&&v.usesLampModels!==(v.level!=="low"))))){
    rebuild(v,scene,frame,colors,environment);
  }else if(salta){
    if(!sameCells(v.goals,scene.goals))rebuildSaltaPads(v,scene.goals,colors);
    if(v.blocks!==scene.static||v.goals!==scene.goals||
      v.drones.length!==frame.p.length||v.birds.length!==frame.d.length){
      rebuildAirborne(v,frame,colors,true,v.andeanModels);
      v.renderer.shadowMap.needsUpdate=true;
    }
    v.blocks=scene.static;v.goals=scene.goals;
  }
}
function drawFrame(v,scene,frame,prev,paths,colors,fraction,now,radius,contact,length){
  configure(v);
  v.controls.enableDamping=!reducedMotion.matches;
  const motionTime=reducedMotion.matches?0:now;
  const environment=environmentSetting();
  updateScene(v,scene,frame,colors,environment);
  const hybrid=environment==="hybrid";
  const street=hybrid||environment==="andean";
  if(street){
    const daylight=document.getElementById("flight-lighting")?.value!=="dusk";
    if(v.daylight!==daylight){v.daylight=daylight;setLighting(v,true);}
  }
  const u=fraction*fraction*(3-2*fraction), n=v.size;
  const xz=(a,b)=>[mix(a[0],b[0],u),n-1-mix(a[1],b[1],u)];
  v.drones.forEach((d,i)=>{
    const [x,z]=xz(prev.p[i],frame.p[i]), path=paths[i], arrived=frame.r[i];
    const a=faceHeading(path,length-2),b=faceHeading(path,length-1), delta=Math.atan2(Math.sin(b-a),Math.cos(b-a));
    const altitude=hybrid?saltaFlightAltitude:flightAltitude;
    const h=mix(prev.r[i] ? .28 : altitude,arrived ? .28 : altitude,u)+(arrived||reducedMotion.matches?0:.046*Math.sin(now/173+i));
    d.model.position.set(x,h,z);
    d.model.rotation.set(0,a+delta*u,Math.sin(u*Math.PI)*delta*.12,"YXZ");
    d.rotors.forEach((r,j)=>r.rotation.y=arrived?j:motionTime*(j%2 ? .048 : -.048));
    d.discs.forEach(disc=>disc.visible=!arrived);
    d.downlight.visible=!arrived&&v.level!=="low"&&!(street&&v.daylight);
    d.marker.position.set(x,h-.14,z); d.marker.material.color.set(frame.hit?.[i]?0xff5036:d.color);
    d.marker.material.opacity=frame.hit?.[i]?1:hybrid?.32:localCity(environment)&&cameraSetting()==="aerial"?.23:.65;
    if(hybrid){
      d.marker.geometry=d.estimate.geometry=thinRim;
      d.marker.material.depthTest=true;
      d.trail.material.opacity=.48;
      d.lidar.children[0].material.opacity=.19;
      d.estimate.material.opacity=.45;d.estimateLink.material.opacity=.34;
    }
    d.marker.scale.setScalar(frame.hit?.[i] ? .48 : .35);
    const [ex,ez]=xz(prev.e[i],frame.e[i]);
    d.estimate.visible=d.estimateLink.visible=Math.hypot(ex-x,ez-z)>1e-5;
    if(d.estimate.visible){
      d.estimate.position.set(ex,.033,ez);
      const positions=d.estimateLink.geometry.attributes.position;
      positions.setXYZ(0,ex,.033,ez);positions.setXYZ(1,x,h-.14,z);positions.needsUpdate=true;
    }
    d.shadow.position.set(x+.15,street?.055:.017,z+.11); d.shadow.visible=!arrived;
    d.lidar.visible=!arrived&&radius!==null;d.lidar.position.set(x,.055,z);d.lidar.scale.setScalar((radius??0)+.5);
    if(d.lastPath!==path||d.lastLength!==length){
      const points=path.slice(0,length).map((p,k)=>new T.Vector3(p[0],.075+k*1e-5,n-1-p[1]));
      d.trail.geometry.dispose();d.trail.geometry=new T.BufferGeometry().setFromPoints(points);
      d.lastPath=path;d.lastLength=length;
    }
    const positions=d.trail.geometry.attributes.position;positions.setXYZ(length-1,x,.075+length*1e-5,z);positions.needsUpdate=true;
  });
  for(const {car,x,from,to,phase} of v.traffic){
    const progress=(motionTime*.00012+phase)%2;
    car.position.set(x,0,mix(from,to,1-Math.abs(progress-1)));
    car.rotation.y=progress<1?0:Math.PI;
  }
  const landed=frame.r.map((arrived,i)=>arrived&&(prev.r[i]||u>=1));
  updateCamera(v,now,landed);
  for(const ring of v.cables??[])ring.visible=nearObstacle(ring.position,v.drones,landed);
  v.birds.forEach(({model,wings,ring,mixer},i)=>{
    const p=frame.d[i],a=prev.d[i]||p,[x,z]=xz(a,p);
    model.position.set(x,(hybrid?1.26:1.7)+.14*Math.sin(motionTime/210+i),z);
    if(ring)ring.visible=nearObstacle(model.position,v.drones,landed);
    if(a[0]!==p[0]||a[1]!==p[1])model.rotation.y=Math.atan2(a[0]-p[0],p[1]-a[1]);
    wings.forEach((w,j)=>w.rotation.z=Math.sin(motionTime/92+i)*.7*(j?1:-1));
    mixer?.setTime(motionTime/1000+i*.17);
  });
  v.target.classList.toggle("flight3d-contact",Boolean(contact));
}
function show2D(canvas) {
  const v=views.get(canvas);
  if(v?.google){v.google.dispose();v.google=null;v.googleConfig=null;}
  const target=canvas.nextElementSibling;
  if(target?.classList.contains("flight3d"))target.hidden=true;
  canvas.hidden=false;
}
window.Vuelo3D={draw,show2D,loadEnvironment,loadGoogle,useGoogle,available:canvas=>Boolean(views.get(canvas)),
  saltaEstimated:()=>salta?.estimated,
  loading:()=>Promise.allSettled([assetsReady]),
  supportsPostprocessing:canvas=>Boolean(views.get(canvas)?.halfFloat)};
