import * as T from "three";

const hash=(x,z,s=0)=>{
  const a=Math.sin(x*127.1+z*311.7+s*74.7)*43758.5453;
  return a-Math.floor(a);
};
const box=new T.BoxGeometry();
const ball=new T.IcosahedronGeometry(1,1);
const pole=new T.CylinderGeometry(.65,1,1,8);
const surface=(color,emissive=0)=>new T.MeshStandardMaterial({color,emissive,roughness:.83});
const walls=[0xe8e1d4,0xad9b81,0xd9cab2,0xe6e4dc,0xb8a494].map(c=>surface(c));
const saltaWalls=[0xfcf9ef,0xf3ead8,0xf2d5a6,0xf9e4b8,0xf4ded7].map(c=>surface(c));
const saltaTrim=surface(0xeeeae0);
const plasterModels=new WeakMap();
const reveal=surface(0x4e4841), saltaGlass=surface(0x53616a);
const streetMark=surface(0xa4a091);
const tile=[0xae8c81,0xd4b0a4,0xa38a86,0xdfc1ae,0x968784].map(c=>surface(c));
const greyRoof=surface(0x999894);
const towerGlass=[0x3a4957,0x4b6269,0x474950].map(c=>new T.MeshPhysicalMaterial({color:c,roughness:.24,metalness:.55,clearcoat:.38}));
const towerConcrete=surface(0xb3b0a7);
const towerDark=surface(0x273243);
const beacon=surface(0xff473f,0xff211a);beacon.emissiveIntensity=2.8;
const cableMetal=surface(0x4a4139);
const streetCable=new T.MeshBasicMaterial({color:0x272629});
const cableSheath=surface(0x574337,0x815729);
const cableSegment=new T.CylinderGeometry(1,1,1,6);
const aerialObstruction=1.91;
const stucco=surface(0xf4c996), trim=surface(0x784637), iron=surface(0x272d38);
const fountain=surface(0x538387), rose=surface(0x9e4738);
const doors=surface(0x402e2b), glass=surface(0x8c6141,0xa55d21);
const lawn=surface(0x2f463b), stone=surface(0x8c8177), road=surface(0x343e4b);
const districtGround=surface(0x514b3d), yard=surface(0x65664d);
const curb=surface(0x68645e), avenue=surface(0x46505b);
const treeColors=[0x304d3f,0x42614c,0x617155].map(c=>surface(c));
const bulb=surface(0xffd7a3,0xffbd70);bulb.emissiveIntensity=1.8;
const windowLight=[0xc99567,0xe4cfaf,0x4c474a,0x92a9bf].map((c,i)=>{
  const mat=surface(c,i===2?0:c);mat.emissiveIntensity=i===2?0:i===0?1.08:.80;return mat;
});
const amber=surface(0x8d5836,0xff9944);amber.emissiveIntensity=.62;
const glow=new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:`
    varying vec2 p;
    void main(){p=position.xz*2.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}
  `,
  fragmentShader:`
    varying vec2 p;
    void main(){float a=max(0.,1.-dot(p,p));gl_FragColor=vec4(1.,.64,.34,.24*a*a);}
  `
});
const disc=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);

function applyTextures(materials,textures,meters,plaster=false){
  for(const mat of materials){
    Object.assign(mat,textures);
    mat.onBeforeCompile=shader=>{
      if(plaster){
        shader.vertexShader="varying vec3 saltaSurface;\n"+shader.vertexShader;
        shader.fragmentShader="varying vec3 saltaSurface;\n"+shader.fragmentShader.replace("#include <color_fragment>",`
          #include <color_fragment>
          float stain = 1. - smoothstep(.015, .23 + .035 * sin(saltaSurface.x*19.+saltaSurface.z*23.), saltaSurface.y);
          diffuseColor.rgb *= mix(vec3(1.), vec3(.61,.53,.45), stain*.45);
        `);
      }
      shader.vertexShader=shader.vertexShader.replace("#include <uv_vertex>",`
        #include <uv_vertex>
        vec3 p = (instanceMatrix * vec4(position, 1.)).xyz;
        vec3 n = normalize(mat3(instanceMatrix) * normal);
        vec3 a = abs(n);
        vec2 scaled = (a.y > .35 ? p.xz : a.x > a.z ? p.zy : p.xy) * ${((plaster?9:18)/meters).toFixed(4)};
        ${plaster?"saltaSurface = p;":""}
        vMapUv = scaled;
        vNormalMapUv = scaled;
        vRoughnessMapUv = scaled;
      `);
    };
    mat.customProgramCacheKey=()=>`andean-surface-${meters}-${plaster}`;
    mat.normalScale.setScalar(.38);
    mat.needsUpdate=true;
  }
}

let assets, terrain;
export function loadAndeanAssets(){
  if(assets)return assets;
  const loader=new T.TextureLoader();
  async function textures(name,mats,meters,plaster=false){
    const maps=await Promise.all(["Diffuse","nor_gl","Rough"].map(s=>loader.loadAsync(new URL(`./assets/${name}-${s}.jpg`,import.meta.url).href)));
    maps[0].colorSpace=T.SRGBColorSpace;
    for(const t of maps)t.wrapS=t.wrapT=T.RepeatWrapping;
    applyTextures(mats,{map:maps[0],normalMap:maps[1],roughnessMap:maps[2]},meters,plaster);
  }
  assets=Promise.allSettled([
    textures("concrete_wall_001",[...walls.slice(0,4),towerConcrete,greyRoof,rose,stucco],3.5),
    textures("white_plaster_02",saltaWalls,2.1,true),
    textures("brick_wall_001",[walls[4]],2.7),
    textures("roof_tiles_14",tile,2.6),
    textures("asphalt_02",[road,avenue],5),
    textures("concrete_pavement",[curb,stone],2.5),
    loader.loadAsync(new URL("./assets/salta-valley-dem.png",import.meta.url).href).then(({image})=>{terrain=valleyTerrain(image);})
  ]);
  return assets;
}

function chamfer(){
  const s=new T.Shape();
  for(const [i,[x,y]] of [[-.5,-.29],[-.29,-.5],[.29,-.5],[.5,-.29],[.5,.29],[.29,.5],[-.29,.5],[-.5,.29]].entries()){
    if(i)s.lineTo(x,y);else s.moveTo(x,y);
  }
  s.closePath();
  return new T.ExtrudeGeometry(s,{depth:1,bevelEnabled:false}).rotateX(-Math.PI/2).translate(0,-.5,0);
}
const block=chamfer();
const perimeter=[
  [-.30,-.5],[0,-.5],[.30,-.5],[.5,-.30],[.5,0],[.5,.30],[.30,.5],[0,.5],
  [-.30,.5],[-.5,.30],[-.5,0],[-.5,-.30],
];
const parcels=perimeter.map(([ax,az],i)=>{
  const [bx,bz]=perimeter[(i+1)%perimeter.length], s=new T.Shape();
  const points=[[ax,az],[bx,bz],[bx*.56,bz*.56],[ax*.56,az*.56]];
  points.forEach(([x,z],j)=>j?s.lineTo(x,-z):s.moveTo(x,-z));
  s.closePath();
  const mass=new T.ExtrudeGeometry(s,{depth:1,bevelEnabled:false}).rotateX(-Math.PI/2).translate(0,-.5,0);
  const roofPoints=points.map(([x,z])=>new T.Vector3(x,0,z));
  for(let j=0;j<2;j++)roofPoints.push(roofPoints[j].clone().lerp(roofPoints[3-j],.47).setY(1));
  const pitched=new T.BufferGeometry().setFromPoints(roofPoints);
  pitched.setIndex([0,4,5,0,5,1,4,3,2,4,2,5,0,3,4,1,5,2]);pitched.computeVertexNormals();
  const dx=bx-ax,dz=bz-az;
  return {mass,pitched,ax,az,dx,dz,turn:-Math.atan2(dz,dx)};
});
const gable=(()=>{
  const s=new T.Shape();
  s.moveTo(-.5,0);s.lineTo(.5,0);s.lineTo(0,1);s.closePath();
  return new T.ExtrudeGeometry(s,{depth:1,bevelEnabled:false}).translate(0,0,-.5);
})();

export function saltaStreetWires(n,acrossStreet=true){
  const spans=[];
  for(const side of [-1,1]){
    const edge=side<0?-.5:n-.5;
    for(let i=0;i<n-1;i+=2){
      for(let k=0;k<4;k++){
        const p=edge+side*(.31+k*.021), h=.81+k*.052;
        spans.push({from:[i,h,p],to:[Math.min(n-1,i+2),h+.034,p],sag:.045+k*.013});
        spans.push({from:[p,h,i],to:[p,h+.034,Math.min(n-1,i+2)],sag:.05+k*.011});
      }
      spans.push({from:[i,.97,edge+side*.31],to:[i+.28,.72,edge+side*.43],sag:.03});
      spans.push({from:[edge+side*.31,.97,i],to:[edge+side*.43,.72,i+.28],sag:.03});
    }
  }
  if(acrossStreet)for(const t of [1,n-2])for(let k=0;k<3;k++){
    spans.push({from:[t+k*.055,3.34+k*.065,-.85],to:[t+.22+k*.055,3.23+k*.065,n-.15],sag:.38+k*.052,overhead:true});
  }
  return spans;
}

export function wirePoint({from,to,sag},t){
  const bow=(Math.cosh(1.5)-Math.cosh(3*(t-.5)))/(Math.cosh(1.5)-1);
  return from.map((value,i)=>value+(to[i]-value)*t-(i===1?sag*bow:0));
}

function wireMesh(wires){
  const positions=[],indices=[];
  for(const wire of wires){
    const curve=new T.Curve();
    curve.getPoint=(t,target=new T.Vector3())=>target.fromArray(wirePoint(wire,t));
    const tube=new T.TubeGeometry(curve,wire.overhead?64:12,wire.overhead?.014:.008,6,false);
    const offset=positions.length/3;
    for(const value of tube.attributes.position.array)positions.push(value);
    for(const index of tube.index.array)indices.push(index+offset);
    tube.dispose();
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);
  const mesh=new T.Mesh(geometry,streetCable);
  mesh.userData.saltaGeometry=true;
  return mesh;
}

export function andeanCity(root,scene,pad,{overlay=false,models,low=false,district,hybrid=false}={}){
  const n=scene.size, mid=(n-1)/2, batches=new Map(), buildings=[];
  const metro=!overlay&&!district, street=hybrid||metro;
  const occupied=new Set(scene.static.map(([x,y])=>x+":"+y)), cables=[];
  const stamp=new T.Object3D();
  const decorativeWires=[];
  let solids=null;
  function plasterModel(original,paint){
    if(!plasterModels.has(original))plasterModels.set(original,new Map());
    const paints=plasterModels.get(original);
    if(!paints.has(paint)){
      const material=new T.MeshStandardMaterial({color:paint.color,map:original.map,roughness:.85});
      const plasterMap=paint.map;
      material.onBeforeCompile=shader=>{
        shader.uniforms.plasterMap={value:plasterMap};
        shader.vertexShader="varying vec3 plasterPosition; varying vec3 plasterNormal;\n"+shader.vertexShader
          .replace("#include <uv_vertex>",`#include <uv_vertex>
            plasterPosition = (instanceMatrix * vec4(position, 1.)).xyz;
            plasterNormal = abs(normalize(mat3(instanceMatrix) * normal));
          `);
        shader.fragmentShader=`varying vec3 plasterPosition; varying vec3 plasterNormal;
          ${plasterMap?"uniform sampler2D plasterMap;":""}\n`+shader.fragmentShader
          .replace("#include <map_fragment>",`
            vec3 lime = vec3(.83);
            ${plasterMap?`vec3 n = plasterNormal;
            vec2 projection = n.y > .55 ? plasterPosition.xz : n.x > n.z ? plasterPosition.zy : plasterPosition.xy;
            lime = texture2D(plasterMap, projection * 4.286).rgb;`:""}
            ${original.map?`vec4 baked = texture2D(map, vMapUv);
            float feature = 1. - smoothstep(.035,.15,dot(baked.rgb,vec3(.2126,.7152,.0722)));
            float vertical = 1. - smoothstep(.65,.95,plasterNormal.y);
            diffuseColor.rgb = mix(baked.rgb,diffuseColor.rgb * lime,vertical*(1.-.87*feature));
            diffuseColor.a *= baked.a;`:"diffuseColor.rgb *= lime;"}
          `);
      };
      material.customProgramCacheKey=()=>`salta-model-plaster-${Boolean(plasterMap)}-${Boolean(original.map)}`;
      paints.set(paint,material);
    }
    return paints.get(paint);
  }
  function batch(geometry,mat,matrix,shadows=false){
    const key=geometry.id+":"+mat.id;
    if(!batches.has(key))batches.set(key,{geometry,mat,matrices:[],shadows:false});
    const item=batches.get(key);
    item.shadows||=shadows;item.matrices.push(matrix);
  }
  function place(name,x,z,w,h,d,turn=0,y=0,lod=1,occludes=false){
    if(overlay)return false;
    const asset=models?.get(name+":"+lod)??models?.get(name+":1");
    if(!asset)return false;
    const size=asset.bounds.getSize(new T.Vector3()), center=asset.bounds.getCenter(new T.Vector3());
    stamp.position.set(x,y,z);stamp.rotation.set(0,turn,0);
    stamp.scale.set(w/Math.max(size.x,.001),h/Math.max(size.y,.001),d/Math.max(size.z,.001));
    stamp.updateMatrix();
    const transform=stamp.matrix.clone().multiply(new T.Matrix4().makeTranslation(-center.x,-asset.bounds.min.y,-center.z));
    const paint=hybrid&&["adobe-house","apartment-block","pencil-building"].includes(name)&&
      saltaWalls[Math.floor(hash(x,z,41)*saltaWalls.length)];
    for(const {geometry,mat,matrix} of asset.parts)
      batch(geometry,paint?plasterModel(mat,paint):mat,transform.clone().multiply(matrix),lod===1);
    if(occludes){
      stamp.position.y+=h/2;stamp.scale.set(w,h,d);stamp.updateMatrix();
      const proxy=new T.Mesh(box);
      proxy.matrixWorld.copy(stamp.matrix);solids.push(proxy);
    }
    return true;
  }
  function add(geometry,mat,x,y,z,w,h,d,turn=0,tilt=0,occludes=false){
    stamp.position.set(x,y,z);stamp.scale.set(w,h,d);stamp.rotation.set(0,turn,tilt,"YXZ");
    stamp.updateMatrix();
    batch(geometry,mat,stamp.matrix.clone());
    if(solids&&occludes){
      const mesh=new T.Mesh(geometry,mat);mesh.matrixWorld.copy(stamp.matrix);solids.push(mesh);
    }
  }
  const slab=(mat,x,y,z,w,h,d,turn=0,tilt=0,solid=false)=>add(box,mat,x,y,z,w,h,d,turn,tilt,solid);
  function tree(x,z,scale=1){
    if(place("plane-tree",x,z,.35*scale,.57*scale,.35*scale,0,0,2))return;
    add(pole,trim,x,.18*scale,z,.027*scale,.36*scale,.027*scale);
    for(let k=0;k<3;k++)add(ball,treeColors[k],x+(k-1)*.074*scale,(.34+k%2*.09)*scale,z,
      .12*scale,.18*scale,.12*scale,k);
  }
  function lamp(x,z,height=.42){
    if(!place("city-street-lamp",x,z,.09,height,.075)){
      add(pole,iron,x,height*.45,z,.019,height*.90,.019);
      slab(iron,x,height*.90,z,.064,.024,.064);
      add(ball,bulb,x,height*.85,z,.027,.032,.027);
    }
    add(disc,glow,x,.014,z,.73,1,.73);
  }
  function cable(x,y,z){
    const alongX=hash(x,y)>.5;
    function segment(mat,offset,height,length,radius,tilt=0){
      add(cableSegment,mat,x+(alongX?offset:0),height,z+(alongX?0:offset),
        radius,length,radius,alongX?0:-Math.PI/2,tilt);
    }
    const altitude=hybrid?1.34:aerialObstruction;
    const poleHeight=altitude+.35;
    const sag=t=>altitude+.29*(2*t)**2;
    for(const offset of [-.45,.45]){
      if(!place("concrete-utility-pole",x+(alongX?offset:0),z+(alongX?0:offset),.084,poleHeight,.084))
        segment(cableMetal,offset,poleHeight/2,poleHeight,.023);
      segment(stucco,offset,sag(offset),.077,.036);
    }
    for(let i=0;i<12;i++){
      const a=-.45+i*.075,b=a+.075,dy=sag(b)-sag(a);
      segment(cableSheath,(a+b)/2,(sag(a)+sag(b))/2,Math.hypot(.075,dy)+.005,.013,-Math.atan2(.075,dy));
    }
    cables.push({cell:[x,y],position:[x,altitude,z]});
  }
  function colonial(x,z,w,d,turn,floors,model){
    const h=floors/3, base=.034, paint=saltaWalls[Math.floor(hash(x,z,41)*saltaWalls.length)];
    const front=(u,v)=>[x+u*Math.cos(turn)+v*Math.sin(turn),z-u*Math.sin(turn)+v*Math.cos(turn)];
    const facade=(mat,u,y,v,width,height,depth)=>{
      const [px,pz]=front(u,solids?Math.min(v,.5-depth/2):v);
      slab(mat,px,y,pz,width,height,depth,turn,0,mat===saltaTrim);
    };
    const fitted=model&&place(floors===2?"adobe-house":"apartment-block",x,z,w,h,d,turn,base,low?2:1,Boolean(solids));
    if(fitted)return;
    slab(paint,x,base+h/2,z,w,h,d-.046,turn,0,true);
    slab(tile[Math.floor(hash(x,z,13)*tile.length)],x,base+h+.017,z,w,.034,d,turn,0,true);
    const v=d/2;
    facade(saltaTrim,0,base+h-.028,v,w,.063,.048);
    facade(saltaTrim,0,base+h+.021,v,w,.019,.056);
    facade(paint,0,base+.043,v-.010,w,.083,.024);
    for(const u of [-.29,0,.29]){
      for(let f=0;f<floors;f++){
        const y=base+(f+.5)/3, door=f===0&&u===0, h=door?.31:.18, x=u*w;
        facade(reveal,x,y,v-.02,.17,h+.023,.012);
        facade(door?doors:saltaGlass,x,y,v-.013,.128,h,.009);
        for(const edge of [-1,1])facade(saltaTrim,x+edge*.089,y,v,.023,h+.036,.043);
        facade(saltaTrim,x,y+h*.5+.016,v,.219,.027,.048);
        for(const offset of [-.034,0,.034])facade(door?trim:iron,x+offset,y,v-.003,.005,h-.012,.009);
        if(door)continue;
        facade(paint,x,y-h*.5-.006,v+.009,.218,.018,.055);
        if(f===1&&hash(x,z,34)>.38){
          facade(paint,x,y-.108,v+.028,.220,.025,.073);
          facade(iron,x,y-.027,v+.056,.207,.008,.008);
          for(const bar of [-.084,-.042,0,.042,.084])facade(iron,x+bar,y-.065,v+.056,.006,.080,.006);
        }else for(const side of [-1,1])facade(doors,x+side*.050,y,v+.005,.026,.153,.015);
      }
    }
  }
  function metroTower(x,z,floors,frontage=false){
    const story=.19, base=.034, height=floors*story;
    const glazed=hash(x,z,82)>.56;
    const stepped=!frontage&&floors>=12&&hash(x,z,104)>.42;
    const crown=stepped?floors-3:floors, podium=crown*story;
    const facade=glazed?towerGlass[Math.floor(hash(x,z,38)*towerGlass.length)]:
      saltaWalls[Math.floor(hash(x,z,41)*saltaWalls.length)];
    slab(facade,x,base+podium/2,z,.952,podium,.952,0,0,true);
    slab(glazed?towerConcrete:saltaTrim,x,base+podium+.018,z,1,.036,1,0,0,true);
    if(stepped){
      slab(facade,x,base+(podium+height)/2,z,.73,height-podium,.73,0,0,true);
      slab(saltaTrim,x,base+height+.018,z,.76,.036,.76,0,0,true);
    }
    const roof=base+height+.036;
    slab(towerConcrete,x-.17,roof+.049,z+.13,.23,.098,.19,0,0,true);
    if(hash(x,z,107)>.56)add(pole,towerDark,x+.21,roof+.077,z-.15,.093,.154,.093,0,0,true);
    for(const turn of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
      const dx=Math.round(Math.sin(turn)), dz=Math.round(Math.cos(turn));
      const panel=(mat,u,y,w,h,edge=.483,d=.014)=>
        slab(mat,x+u*dz+edge*dx,y,z-u*dx+edge*dz,w,h,d,turn);
      for(let floor=0;floor<floors;floor++){
        const narrow=floor>=crown, edge=narrow?.372:.483, span=narrow?.73:1;
        const y=base+(floor+.5)*story;
        if(glazed||floor%3===0)panel(saltaTrim,0,y+story*.41,.989*span,.022,edge);
        for(const u of [-.31,0,.31]){
          const streetLevel=floor===0, door=streetLevel&&u===0;
          const light=hash(x+u+dx,z+floor+dz,92);
          const material=door?doors:light>.965?windowLight[1]:light>.54?towerGlass[1]:light>.21?towerGlass[0]:towerDark;
          panel(material,u*span,y,(door?.19:streetLevel?.25:glazed?.274:.184)*span,
            door?.178:streetLevel?.14:glazed?.135:.117,edge);
        }
        if(!low&&!glazed&&floor>0&&floor%3===1&&hash(x+dx,z+dz,105)>.48){
          panel(saltaTrim,0,y-.062,.49*span,.018,edge+.003,.017);
          panel(iron,0,y-.035,.48*span,.028,edge+.009,.007);
        }
      }
      if(hash(x+dx,z+dz,108)>.32)
        panel(glazed?towerDark:tile[1],0,base+story-.020,.80,.023,.491,.018);
      if(glazed||!frontage)for(const u of [-.47,-.154,.154,.47])
        panel(towerConcrete,u,base+podium/2,.020,podium);
    }
  }
  function metroStreet(x,y,z){
    const ns=x%3===1, ew=y%3===1;
    if(!ns&&!ew)slab(stone,x,.035,z,.98,.008,.98);
    for(const [dx,dz] of [[-1,0],[1,0],[0,-1],[0,1]]){
      const a=x+dx,b=y-dz;
      const blocked=a<0||a>=n||b<0||b>=n||occupied.has(a+":"+b);
      if(blocked){
        slab(stone,x+dx*.415,.044,z+dz*.415,dx?.17:1,.020,dz?.17:1);
        slab(curb,x+dx*.328,.044,z+dz*.328,dx?.021:1,.020,dz?.021:1);
      }else if(ns&&ew){
        for(let k=-2;k<=2;k++)
          slab(streetMark,x+dx*.35+dz*k*.096,.037,z+dz*.35+dx*k*.096,
            dx?.046:.052,.001,dz?.046:.052);
      }
    }
    if(ns&&!ew)slab(streetMark,x,.037,z,.017,.001,.36);
    if(ew&&!ns)slab(streetMark,x,.037,z,.36,.001,.017);
  }
  function streetWiring(){
    const wires=saltaStreetWires(n,hybrid);
    decorativeWires.push(...wires);
    for(const {from:[x,y,z], to:[tx,ty,tz], overhead} of wires){
      if(overhead){
        for(const [px,py,pz] of [[x,y,z],[tx,ty,tz]]){
          slab(cableMetal,px,py/2,pz,.021,py,.023);
          slab(iron,px,.72,pz,.062,.11,.044);
        }
      }
    }
  }
  function recordBuilding(){
    const bounds=new T.Box3();
    for(const mesh of solids){
      if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
      bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
    }
    buildings.push({meshes:solids,bounds});solids=null;
  }
  function streetCanyon(){
    slab(road,mid,.026,mid,n+.47,.016,n+.47);
    for(let side=0;side<4;side++){
      const turn=side*Math.PI/2, dx=Math.round(Math.sin(turn)), dz=Math.round(Math.cos(turn));
      const point=(t,offset)=>[mid+t*dz-dx*(n/2+offset),mid-t*dx-dz*(n/2+offset)];
      const strip=(mat,t,offset,y,w,h,d)=>{const [x,z]=point(t,offset);slab(mat,x,y,z,w,h,d,turn);};
      strip(stone,0,.32,.046,n+.42,.036,.23);
      strip(curb,0,.205,.048,n+.42,.04,.035);
      for(let i=0;i<n;i++){
        const t=i-mid, [x,z]=point(t,.84), [px,pz]=point(t,.305);
        const variation=hash(x,z,87), tower=hybrid&&side===0&&i===Math.floor(n*.26);
        solids=[];
        if(hybrid)colonial(x,z,1,.82,turn,4+Math.floor(variation*3),!tower&&i%5===1);
        else metroTower(x,z,8+Math.floor(variation*9),true);
        if(tower){
          slab(rose,x,1.31,z,.38,2.62,.38,0,0,true);
          for(const y of [1.06,1.51,1.94,2.38,2.63])slab(stucco,x,y,z,.43,.052,.43,0,0,true);
          for(const y of [1.73,2.16,2.49])slab(doors,x,y,z+.192,.125,.20,.029);
          add(pole,rose,x,2.79,z,.31,.29,.31,0,0,true);
          slab(iron,x,3.01,z,.02,.25,.02);slab(iron,x,3.04,z,.13,.021,.02);
        }
        recordBuilding();
        if(i%4===0)tree(px,pz,.87);
        if(i%4===2)lamp(px,pz,.63);
        if(i%3!==2){
          const [cx,cz]=point(t+.12,.119);
          place(i%4===0?"city-taxi":"family-sedan",cx,cz,.196,.166,.48,turn+Math.PI/2,.034);
        }
        strip(streetMark,t,.018,.035,.51,.001,.012);
        if(i%2===0){
          strip(cableMetal,t,.31,.525,.024,1.05,.024);
          strip(iron,t+.28,.43,.72,.054,.086,.032);
        }
      }
    }
    streetWiring();
  }
  function churchRoof(x,z,y,w,d,pitch,shade){
    add(gable,tile[shade],x,y,z,w,pitch,d);
    const angle=Math.atan2(pitch,w/2);
    for(const s of [-1,1])for(let i=0;i<5;i++){
      const offset=s*w*(i+.5)/10;
      slab(tile[(shade+i%2)%tile.length],x+offset,y+pitch*(1-Math.abs(offset)*2/w)+.008,
        z,Math.hypot(w/10,pitch/5)*.99,.015,d+.014,0,-s*angle);
    }
  }
  function courtyard(x,z,width,roomHeight,detailed){
    add(block,curb,x,.025,z,width+.045,.05,width+.045);
    add(block,lawn,x,.053,z,width*.61,.017,width*.61);
    slab(stone,x,.065,z,width*.045,.008,width*.52);
    if(detailed||hash(x,z)>.63)tree(x+width*.105,z-width*.08,width*.56);
    parcels.forEach(({mass,pitched,ax,az,dx,dz,turn},i)=>{
      const floors=2+Math.floor(hash(x,z,i+3)*5), h=floors*roomHeight, top=h+.05;
      const facade=walls[Math.floor(hash(x,z,i+17)*walls.length)];
      const style=hash(x,z,i+55), roofMat=style<.22?greyRoof:tile[Math.floor(style*tile.length)];
      add(mass,facade,x,h*.5+.05,z,width,h,width,0,0,true);
      if(roofMat===greyRoof)add(mass,greyRoof,x,top+.012,z,width,.025,width,0,0,true);
      else add(pitched,roofMat,x,top,z,width,roomHeight*.57,width,0,0,true);
      const nx=dz/Math.hypot(dx,dz), nz=-dx/Math.hypot(dx,dz);
      const bays=width>2?2:1;
      for(let floor=0;floor<floors;floor++)for(let bay=0;bay<bays;bay++){
        const t=(bay+1)/(bays+1), y=.05+(floor+.53)*roomHeight;
        const px=x+(ax+dx*t)*width, pz=z+(az+dz*t)*width;
        const light=hash(x+bay*.17,z+floor*.19,i);
        if(!detailed&&light>.70)continue;
        if(detailed){
          slab(trim,px+nx*.006,y,pz+nz*.006,roomHeight*.48,roomHeight*.64,.018,turn);
          slab(stucco,px+nx*.013,y-roomHeight*.31,pz+nz*.013,roomHeight*.53,.014,.032,turn);
        }
        slab(windowLight[light<.29?0:light<.54?1:2],px+nx*.007,y,pz+nz*.007,roomHeight*.37,roomHeight*.51,.016,turn);
        if(detailed)slab(iron,px+nx*.015,y,pz+nz*.015,.009,roomHeight*.51,.006,turn);
        if(detailed&&floor===0&&i%3===1)
          slab(tile[i%tile.length],px+nx*.024,y+roomHeight*.36,pz+nz*.024,roomHeight*.65,.018,.078,turn);
        if(detailed&&floor===1&&i%3===0){
          slab(stucco,px+nx*.015,y-roomHeight*.37,pz+nz*.015,roomHeight*.67,.018,.047,turn);
          slab(iron,px+nx*.035,y-roomHeight*.22,pz+nz*.035,roomHeight*.66,.035,.008,turn);
        }
      }
    });
  }
  function downtown(x,z){
    add(block,curb,x,.035,z,2.83,.07,2.83);
    add(block,towerConcrete,x,.24,z,2.37,.37,2.38);
    for(const side of [-1,1]){
      const tx=x+side*.63, tz=z+side*.48;
      const floors=10+Math.floor(hash(tx,tz,85)*21), story=.148;
      const w=.94+hash(tx,tz,14)*.19, d=.79+hash(tx,tz,22)*.28;
      const base=.39, h=floors*story, roof=base+h;
      const glass=towerGlass[Math.floor(hash(tx,tz,8)*towerGlass.length)];
      slab(glass,tx,base+h/2,tz,w,h,d);
      slab(towerConcrete,tx,roof+.036,tz,w+.045,.072,d+.045);
      slab(towerDark,tx+.14,roof+.14,tz-.09,w*.48,.19,d*.44);
      slab(beacon,tx+.15,roof+.25,tz-.09,.069,.058,.067);
      for(const sign of [-1,1]){
        for(const offset of [-.46,0,.46]){
          slab(towerConcrete,tx+w*offset,base+h/2,tz+sign*d*.506,.021,h,.033);
          slab(towerConcrete,tx+sign*w*.506,base+h/2,tz+d*offset,.033,h,.021);
        }
        for(let floor=0;floor<floors;floor++){
          const y=base+(floor+.54)*story;
          for(let column=-1;column<=1;column++){
            const value=hash(tx+column*.17,tz+floor*.23,sign+18);
            if(value<.48)slab(windowLight[value<.16?0:value<.33?1:3],tx+column*w*.27,y,tz+sign*d*.509,w*(.12+value*.14),.057,.008);
            const other=hash(tx+floor*.11,tz+column*.19,sign+52);
            if(other<.52)slab(windowLight[other<.27?0:1],tx+sign*w*.509,y,tz+column*d*.27,.014,.061,d*.17);
          }
        }
      }
      const equipment=hash(tx,tz,88);
      slab(towerConcrete,tx-.19,roof+.11,tz+.16,.22,.13,.27);
      slab(towerDark,tx-.19,roof+.181,tz+.16,.155,.018,.185);
      if(equipment>.45)add(pole,greyRoof,tx+.27,roof+.14,tz+.21,.095,.20,.095);
      else add(pole,iron,tx-.21,roof+.29,tz-.16,.009,.44,.009);
    }
  }
  if(!overlay){
  const groundSize=district?182:116;
  slab(district?districtGround:road,mid,-.058,mid,groundSize,.11,groundSize);
  }
  for(let x=0;x<n;x++)for(let y=0;y<n;y++){
    const z=n-1-y;
    if(occupied.has(x+":"+y)){
      if([[1,0],[-1,0],[0,1],[0,-1]].every(([dx,dy])=>!occupied.has((x+dx)+":"+(y+dy)))){
        cable(x,y,z);
        continue;
      }
      if(overlay){
        add(block,amber,x,.035,z,.72,.029,.72);
        continue;
      }
      solids=[];
      const type=hash(x,z,67);
      const asset=type<.48?"apartment-block":type<.78?"pencil-building":"adobe-house";
      const height=asset==="adobe-house"?.44:.74+hash(x,z,68)*.57;
      if(hybrid){
        const front=[[0,1], [1,0], [0,-1], [-1,0]].findIndex(([dx,dz])=>!occupied.has((x+dx)+":"+(y-dz)));
        slab(curb,x,.028,z,1,.056,1);
        colonial(x,z,1,1,Math.max(0,front)*Math.PI/2,4+Math.floor(type*5),type<.46);
      }else if(metro)metroTower(x,z,8+Math.floor(type*18));
      else if(place(asset,x,z,.84,height,.84,Math.floor(hash(x,z,69)*4)*Math.PI/2,.045,low?2:1,true)){
        add(block,curb,x,.022,z,.97,.044,.97);
        if(!low&&asset!=="adobe-house"&&hash(x,z,70)>.42)
          place("ac-unit-on-ground-blocks",x+.18,z+.11,.13,.065,.12,0,.045+height);
      }else courtyard(x,z,.92,.188,true);
      recordBuilding();
    }else if(metro)metroStreet(x,y,z);
    else if(hybrid){
      if(x%3!==1&&y%3!==1)slab(avenue,x,.033,z,.97,.003,.97);
      if(x%3===1&&y%3!==1)slab(streetMark,x,.035,z,.013,.001,.34);
      if(y%3===1&&x%3!==1)slab(streetMark,x,.035,z,.34,.001,.013);
      for(const [dx,dz,w,d] of [[-1,0,.17,1],[1,0,.17,1],[0,-1,1,.17],[0,1,1,.17]]){
        const neighborX=x+dx,neighborY=y-dz;
        if(occupied.has(neighborX+":"+neighborY)&&[[1,0],[-1,0],[0,1],[0,-1]].some(([a,b])=>occupied.has((neighborX+a)+":"+(neighborY+b)))){
          slab(stone,x+dx*.415,.044,z+dz*.415,w,.020,d);
          slab(curb,x+dx*.329,.044,z+dz*.329,dx?.021:w,.026,dz?.021:d);
        }
      }
    }
  }
  if(street)streetCanyon();
  if(district){
    district({root,mid,n,low,hybrid,place,tree,lamp,slab,decorativeWires,buildingMaterials:{walls,saltaWalls,tile,greyRoof,towerGlass,towerConcrete,road,lawn,yard,stone,stucco,saltaTrim,iron,windowLight,saltaGlass,streetMark},buildings});
  }else if(!overlay){
  const pitch=3.55;
  for(let ix=-11;ix<=11;ix++)for(let iz=-13;iz<=9;iz++){
    let x=mid+ix*pitch, z=mid+iz*pitch;
    if(x>-.5&&x<n-.5&&z>-.5&&z<n-.5)continue;
    if(x<-.5)x=Math.min(x,-2.58);
    if(x>n-.5)x=Math.max(x,n+1.58);
    if(z<-.5)z=Math.min(z,-2.58);
    if(z>n-.5)z=Math.max(z,n+1.58);
    if(Math.abs(x-mid)<4.7&&z>n&&z<n+6.3)continue;
    const downtownEdge=Math.max(Math.abs(x-mid),Math.abs(z-mid));
    if(downtownEdge<n/2+9&&hash(x,z,20)>.20){
      const asset=hash(x,z,29)>.36?"office-tower":"pencil-building";
      const height=2.7+3.4*hash(x,z,30);
      if(place(asset,x,z,2.18,height,2.18,Math.floor(hash(x,z,28)*4)*Math.PI/2,.04,low||downtownEdge>n/2+4?2:1)){
        add(block,curb,x,.02,z,2.74,.04,2.74);
        add(ball,beacon,x,height+.046,z,.035,.035,.035);
        place("ac-unit-on-ground-blocks",x+.49,z+.42,.22,.105,.16,0,height+.04);
      }else downtown(x,z);
    }else if(place(hash(x,z,29)<.72?"adobe-house":"apartment-block",x,z,2.53,.62+hash(x,z,31)*.77,2.47,
      Math.floor(hash(x,z,28)*4)*Math.PI/2,.035,2)){
      add(block,curb,x,.017,z,2.79,.034,2.79);
    }else courtyard(x,z,2.78,.185,Math.hypot(ix,iz)<5);
    for(const side of [-1,1]){
      const edge=side*1.47;
      slab(amber,x+edge,.010,z,.028,.009,2.62);
      slab(amber,x,.010,z+edge,2.62,.009,.028);
      for(const segment of [-1.08,0,1.08]){
        add(disc,glow,x+edge,.015,z+segment,.82,1,1.65);
        add(disc,glow,x+segment,.015,z+edge,1.65,1,.82);
      }
      add(ball,bulb,x+edge,.21,z+1.04,.045,.035,.045);
      add(ball,bulb,x+1.04,.21,z+edge,.045,.035,.045);
    }
  }
  const plaza=n+2.25;
  add(block,stone,mid,.036,plaza,5.72,.074,3.75);
  for(const dx of [-1.72,1.72])for(const dz of [-.91,.91]){
    add(block,lawn,mid+dx,.08,plaza+dz,1.44,.04,1.1);
    tree(mid+dx,plaza+dz,1.3);lamp(mid+dx*.62,plaza+dz*.61);
  }
  add(pole,stone,mid,.15,plaza,.62,.17,.62);
  add(pole,fountain,mid,.235,plaza,.50,.032,.50);
  slab(stucco,mid,.31,plaza,.11,.27,.11);
  place("bus-stop",mid-2.39,plaza-1.58,.52,.26,.25,0,.074);
  place("newsstand-kiosk",mid+2.38,plaza-1.42,.39,.32,.30,0,.074);
  for(const side of [-1,1])for(let i=0;i<4;i++)
    place("black-steel-street-bollard",mid+side*(.65+i*.48),plaza-1.71,.046,.085,.046,0,.074);
  place("city-taxi",mid-2.91,plaza-.42,.14,.112,.29);
  place("family-sedan",mid+2.96,plaza+.49,.14,.107,.29,Math.PI);
  place("non-step-city-bus",mid-2.97,plaza+.72,.20,.20,.66);
  const churchZ=n+4.55;
  if(!place("village-church",mid,churchZ,2.2,2.35,1.66)){
  slab(rose,mid,.59,churchZ,1.44,1.18,1.17);
  churchRoof(mid,churchZ,1.18,1.53,1.25,.34,1);
  slab(doors,mid,.32,churchZ-.595,.34,.61,.032);
  add(ball,glass,mid,.92,churchZ-.616,.125,.125,.025);
  for(const dx of [-.60,-.25,.25,.60]){
    slab(stucco,mid+dx,.57,churchZ-.603,.065,1.10,.049);
    slab(stucco,mid+dx,.065,churchZ-.603,.10,.11,.075);
  }
  for(const side of [-1,1]){
    const x=mid+side*.85, h=side>0?1.92:1.38;
    slab(rose,x,h*.48,churchZ-.09,.36,h,.49);
    slab(stucco,x,h*.61,churchZ-.09,.42,.075,.55);
    slab(stucco,x,h,churchZ-.09,.42,.073,.55);
    slab(glass,x,h-.22,churchZ-.344,.11,.19,.026);
    add(pole,tile[1],x,h+.16,churchZ-.09,.28,.27,.28);
    slab(iron,x,h+.39,churchZ-.09,.021,.18,.021);
    slab(iron,x,h+.42,churchZ-.09,.094,.02,.021);
    lamp(x+side*.28,churchZ-.77);
  }
  }
  }
  for(const {geometry,mat,matrices,shadows} of batches.values()){
    const mesh=new T.InstancedMesh(geometry,mat,matrices.length);
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
    mesh.receiveShadow=mat!==glow;
    mesh.castShadow=shadows||geometry===gable||walls.includes(mat)||saltaWalls.includes(mat)||mat===rose;
    root.add(mesh);
  }
  if(decorativeWires.length)root.add(wireMesh(decorativeWires));
  scene.goals.forEach(([x,y],i)=>pad(root,x,n-1-y,i));
  return {buildings,cables,traffic:[],water:[]};
}

const mountainMaterial=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,dithering:true});
const strataMaterial=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,dithering:true,fog:false});
export const andeanOrbitRadius=37;
function valleyTerrain(image){
  const canvas=document.createElement("canvas");
  canvas.width=image.width;canvas.height=image.height;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  ctx.drawImage(image,0,0);
  const data=ctx.getImageData(0,0,image.width,image.height).data;
  const sample=(x,z)=>{const i=(z*image.width+x)*4;return (data[i]*256+data[i+1])/4;};
  const center=sample(image.width>>1,image.height>>1);
  const resolution=160, width=214;
  const geo=new T.PlaneGeometry(width,width,resolution,resolution).rotateX(-Math.PI/2);
  const p=geo.attributes.position, colors=[], ground=new T.Color(), haze=new T.Color(0x52677b);
  for(let i=0;i<p.count;i++){
    const x=i%(resolution+1),z=Math.floor(i/(resolution+1)),r=Math.hypot(p.getX(i),p.getZ(i));
    const h=sample(Math.round(x/resolution*(image.width-1)),Math.round(z/resolution*(image.height-1)))-center;
    const apron=T.MathUtils.smoothstep(r,andeanOrbitRadius+3,andeanOrbitRadius+9);
    p.setY(i,-.18+apron*h/84);
    ground.set(0x39434a).lerp(haze,T.MathUtils.clamp(.19+r/130-h/5300,.12,.88));
    colors.push(ground.r,ground.g,ground.b);
  }
  geo.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  return geo;
}
const ridgeGeometries=[0,1,2].map(layer=>{
  const vertices=[], colors=[], indices=[], segments=224;
  const ridgeColor=new T.Color([0x152941,0x29435e,0x496077][layer]);
  const haze=new T.Color(0x52677b);
  for(let i=0;i<=segments;i++){
    const a=i/segments*2*Math.PI, radius=62+layer*19;
    const r=radius+Math.cos(a*7+layer)*2.5;
    const contour=Math.sin(a*3+layer*.75)*.34+Math.sin(a*7+layer*.41)*.26+Math.sin(a*13+layer)*.13+Math.sin(a*27)*.052;
    const h=2.1+layer*1.45+Math.pow(Math.max(.08,contour+.43),1.45)*(8+layer*6);
    const c=ridgeColor.clone().multiplyScalar(.94+.06*Math.sin(a*11+layer));
    const base=c.clone().lerp(haze,.68);
    vertices.push(Math.cos(a)*r,-.3,Math.sin(a)*r,Math.cos(a)*r,h,Math.sin(a)*r);
    colors.push(base.r,base.g,base.b,c.r,c.g,c.b);
    if(i<segments){const j=i*2;indices.push(j,j+1,j+2,j+1,j+3,j+2);}
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  return geometry;
});
const quebradaGeometry=(()=>{
  const vertices=[], colors=[], indices=[], segments=144, bands=12;
  const palette=[0x705147,0x834d46,0x995a48,0xba8160,0x89805c,0x677260,0x947858,0xa56851,0x704d51,0xb48466,0x9f745d,0x735c58];
  const fog=new T.Color(0x52677b);
  for(let i=0;i<=segments;i++){
    const a=i/segments*2*Math.PI;
    const summit=3.4+Math.pow(.55+.26*Math.sin(a*5)+.13*Math.sin(a*11+1)+.09*Math.cos(a*23),1.6)*10;
    for(let j=0;j<=bands;j++){
      const t=j/bands, r=46+11*t+1.7*Math.sin(a*9)+.7*Math.cos(a*20+t*4);
      const fold=Math.sin(a*7+t*2)*.32+Math.cos(a*17-t*3)*.20;
      vertices.push(Math.cos(a)*r,-.12+summit*t+fold*Math.sin(t*Math.PI),Math.sin(a)*r);
      const color=new T.Color(palette[Math.min(j,bands-1)]).lerp(fog,.27+.35*(1-t));
      colors.push(color.r,color.g,color.b);
      if(i<segments&&j<bands){
        const k=i*(bands+1)+j,l=k+bands+1;
        indices.push(k,k+1,l,k+1,l+1,l);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));geometry.setIndex(indices);
  return geometry;
})();
const skyGeometry=new T.SphereGeometry(146,48,24);
const skyMaterial=new T.ShaderMaterial({
  uniforms:{daylight:{value:false}},
  side:T.BackSide,depthWrite:false,
  vertexShader:`
    varying vec3 direction;
    void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,
  fragmentShader:`
    varying vec3 direction;
    uniform bool daylight;
    float rand(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.54);}
    float noise(vec2 p){
      vec2 i=floor(p), u=fract(p);u=u*u*(3.-2.*u);
      return mix(mix(rand(i),rand(i+vec2(1.,0.)),u.x),mix(rand(i+vec2(0.,1.)),rand(i+1.),u.x),u.y);
    }
    void main(){
      vec3 d=normalize(direction);
      float h=max(0.,d.y);
      vec3 sky=mix(vec3(.24,.37,.49),vec3(.012,.035,.098),1.-exp(-h*3.25));
      vec3 dusk=normalize(vec3(-.4,.045,-1.));
      float sunset=pow(max(0.,dot(d,dusk)),6.)*exp(-h*10.);
      sky+=vec3(.23,.096,.038)*sunset;
      vec2 uv=d.xz/(.22+h)*vec2(2.1,1.14);
      float f=.62*noise(uv)+.27*noise(uv*2.07+2.)+.11*noise(uv*4.29-7.);
      float cloud=smoothstep(.31,.77,f)*smoothstep(.008,.14,h)*(1.-smoothstep(.64,.94,h));
      sky=mix(sky,sky*.38+vec3(.018,.03,.052),cloud*.8);
      if(daylight){
        sky=mix(vec3(.52,.70,.91),vec3(.043,.205,.55),1.-exp(-h*4.4));
        float cumulus=smoothstep(.54,.77,f)*smoothstep(.055,.21,h)*(1.-smoothstep(.68,.92,h));
        sky=mix(sky,vec3(.83,.86,.91),cumulus*.73);
        vec3 sun=normalize(vec3(-.62,.68,.39));
        float angle=max(0.,dot(d,sun));
        sky+=vec3(1.,.91,.72)*(.22*pow(angle,24.)+3.5*smoothstep(.9996,.99994,angle));
      }
      gl_FragColor=vec4(sky,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb+=(rand(gl_FragCoord.xy)-.5)/255.;
    }`
});
const blueSky=skyMaterial.clone();
blueSky.uniforms.daylight.value=true;

export function setAndeanDaylight(dome,daylight){
  if(dome)dome.material=daylight?blueSky:skyMaterial;
}

export function andeanHorizon(root,mid,salta=false){
  const dome=new T.Mesh(skyGeometry,skyMaterial);
  dome.position.set(mid,0,mid);dome.renderOrder=-10;root.add(dome);
  if(terrain){
    const landscape=new T.Mesh(terrain,strataMaterial);
    if(salta)landscape.scale.set(2.18,1,2.18);
    landscape.position.set(mid,0,mid);root.add(landscape);
    return dome;
  }
  for(const geometry of ridgeGeometries){
    const ridge=new T.Mesh(geometry,mountainMaterial);
    if(salta)ridge.scale.set(1.55,1,1.55);
    ridge.position.set(mid,0,mid);root.add(ridge);
  }
  const strata=new T.Mesh(quebradaGeometry,strataMaterial);
  if(salta)strata.scale.set(1.55,1,1.55);
  strata.position.set(mid,0,mid);root.add(strata);
  return dome;
}
