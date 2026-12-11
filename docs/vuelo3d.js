import * as T from "three";
import {OrbitControls} from "./vendor/controls/OrbitControls.js";

const views = new WeakMap();
const mix = (a,b,t) => a+(b-a)*t;
const noise = (x,z,s=0) => ((x*137+z*67+x*z*17+s*127+s*s*17)%293)/293;
const material = (color, props={}) => new T.MeshStandardMaterial({color,...props});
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
const facade=Array.from({length:6},(_,k)=>{
  const shades=["#855047","#734237","#8a7772","#68596b","#9a8170","#68555b"];
  const map=texture(128,256,(g,w,h)=>{
    g.fillStyle=shades[k];g.fillRect(0,0,w,h);
    for(let y=0;y<h;y+=8)for(let x=-16;x<w;x+=32){
      const a=x+(y%16?0:16);
      g.fillStyle=noise(x+16,y,k)>.52?"#ffeac217":"#16091b25";g.fillRect(a+1,y+1,30,6);
      g.fillStyle="#2418193a";g.fillRect(a,y,32,1);g.fillRect(a,y,1,8);
    }
    for(let floor=0;floor<5;floor++)for(let col=0;col<3;col++){
      const x=12+col*40,y=16+floor*48,lit=noise(col,floor,k)>.4;
      g.fillStyle="#28222a";g.fillRect(x-3,y-3,29,33);
      g.fillStyle=lit?"#ffe1a3":"#353346";g.fillRect(x,y,23,26);
      if(lit){g.fillStyle="#e49158";g.fillRect(x,y+20,23,6);}
      g.fillStyle="#523e40";g.fillRect(x+10,y,2,26);g.fillRect(x,y+11,23,2);
      g.fillStyle="#ac8e7b";g.fillRect(x-4,y+26,31,3);
    }
  });
  return material(0xffffff,{map,emissive:0xffffff,emissiveMap:map,emissiveIntensity:.14});
});
const asphalt=material(0xffffff,{map:texture(64,64,(g,w,h)=>{
  g.fillStyle="#4e4852";g.fillRect(0,0,w,h);
  for(let i=0;i<420;i++){g.fillStyle=i%3?"#a894aa21":"#16132142";g.fillRect(i*17%64,(i*47+Math.floor(i/64)*11)%64,1+(i%2),1);}
})});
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
const skyTexture=texture(4,128,(g,w,h)=>{
  const gradient=g.createLinearGradient(0,0,0,h);
  gradient.addColorStop(0,"#222338");gradient.addColorStop(.55,"#675270");gradient.addColorStop(1,"#e0a27c");
  g.fillStyle=gradient;g.fillRect(0,0,w,h);
});
function building(city,x,z,h,seed) {
  const wall=facade[seed], top=paint.base;
  box(city,[wall,wall,top,top,wall,wall],x,h/2,z,.84,h,.84,true);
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
  const m=variant===0?paint.silver:variant===1?paint.pole:paint.glass;
  box(city,m,x,.092,z,.17,.13,.34,true);
  box(city,paint.glass,x,.162,z,.138,.074,.184);
  box(city,m,x,.202,z,.134,.022,.11);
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
    if(!onStreet){const seed=Math.floor(noise(x,y,2)*facade.length);building(ground,x,z,1.45+noise(x,y,3)*1.65,seed);continue;}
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
  const model=new T.Group(), rotors=[];parent.add(model);
  const shell=material(color,{metalness:.24,roughness:.43});
  mesh(model,sphere,shell,0,0,0,.147,.072,.205,true);
  box(model,paint.glass,0,.058,.008,.135,.032,.172);
  for(const sx of [-1,1]){
    box(model,paint.silver,sx*.12,-.091,.00,.031,.027,.37);
    for(const sz of [-1,1]){
      box(model,paint.iron,sx*.111,-.057,sz*.123,.021,.078,.026);
      const arm=box(model,paint.iron,sx*.122,0,sz*.113,.058,.04,.33,true);
      arm.rotation.y=sx*sz*Math.PI/4;
      mesh(model,cylinder,paint.silver,sx*.234,.017,sz*.219,.064,.066,.064,true);
      const rotor=new T.Group();rotor.position.set(sx*.234,.058,sz*.219);model.add(rotor);rotors.push(rotor);
      box(rotor,paint.silver,0,0,0,.26,.011,.037);
      mesh(model,sphere,sz<0?paint.light:sx<0?paint.red:paint.green,sx*.234,-.019,sz*.223,.028,.025,.028);
    }
  }
  box(model,paint.iron,0,-.07,-.165,.107,.098,.09);
  mesh(model,sphere,paint.glass,0,-.079,-.214,.046,.040,.029);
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
  return {model,rotors,marker,shadow,lidar,trail,estimate,estimateLink,lastPath:null,lastLength:-1,color};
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
  renderer.setPixelRatio(software ? .65 : Math.min(devicePixelRatio,1.25));
  renderer.setSize(canvas.width,canvas.height,false);
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.32;
  const world=new T.Scene();
  world.fog=new T.FogExp2(0x755e77,.031);
  world.background=skyTexture;
  const camera=new T.PerspectiveCamera(50,canvas.width/canvas.height,.1,120);
  const controls=new OrbitControls(camera,target);
  controls.maxPolarAngle=Math.PI*.48;controls.minDistance=2;controls.maxDistance=75;
  const city=new T.Group(), airborne=new T.Group();world.add(city,airborne);
  world.add(new T.HemisphereLight(0xffddc9,0x776b9d,1.9));
  const sun=new T.DirectionalLight(0xffc48f,2.8);
  sun.castShadow=true;sun.shadow.mapSize.set(software ? 512 : 1024,software ? 512 : 1024);
  sun.shadow.bias=-.00035;sun.shadow.normalBias=.035;
  world.add(sun,sun.target);
  const v={renderer,world,camera,controls,city,airborne,sun,canvas,target};
  controls.addEventListener("change",()=>{if(!v.updating)renderer.render(world,camera);});
  return v;
}
function cameraMode(v, top) {
  const n=v.size, mid=(n-1)/2, {camera,controls}=v;
  controls.target.set(mid,top?0:.35,mid);
  controls.maxPolarAngle=top?Math.PI/2:Math.PI*.48;
  if(top)camera.position.set(mid,n*1.54,mid+.001);
  else camera.position.set(mid+n*.13,n*.71,mid+n*.80);
  controls.update();
}
function rebuild(v,scene,frame,colors){
  v.city.traverse(o=>{
    if(o.isInstancedMesh)o.dispose();
    if(o.isLine){o.geometry.dispose();o.material.dispose();}
    if(o.isMesh&&o.material.emissiveIntensity===1.5)o.material.dispose();
  });
  for(const d of v.drones||[]){
    d.model.children[0].material.dispose();d.marker.material.dispose();
    d.lidar.children[0].geometry.dispose();d.lidar.children[0].material.dispose();
    d.trail.geometry.dispose();d.trail.material.dispose();
    d.estimate.material.dispose();d.estimateLink.geometry.dispose();d.estimateLink.material.dispose();
  }
  v.city.clear();v.airborne.clear();
  v.blocks=scene.static;v.goals=scene.goals;v.size=scene.size;
  cityBlock(v.city,scene,colors);batchCity(v.city.children[0]);
  v.drones=frame.p.map((_,i)=>drone(v.airborne,colors[i%colors.length]));
  v.birds=frame.d.map(()=>bird(v.airborne));
  const n=v.size,mid=(n-1)/2;
  v.sun.position.set(-n*.45,n,n*.65);v.sun.target.position.set(mid,0,mid);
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
    catch{views.set(canvas,false);return false;}
    canvas.after(target);views.set(canvas,v);
    target.addEventListener("webglcontextlost",e=>{
      e.preventDefault();views.set(canvas,false);show2D(canvas);
      document.dispatchEvent(new Event("flight3dfallback"));
    });
  }
  v.target.hidden=false;canvas.hidden=true;
  v.updating=true;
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
  v.renderer.render(v.world,v.camera);v.updating=false;
  return true;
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
window.Vuelo3D={draw,show2D,topView,available:canvas=>Boolean(views.get(canvas))};
