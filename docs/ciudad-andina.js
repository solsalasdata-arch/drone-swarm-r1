import * as T from "three";

const hash=(x,z,s=0)=>{
  const a=Math.sin(x*127.1+z*311.7+s*74.7)*43758.5453;
  return a-Math.floor(a);
};
const box=new T.BoxGeometry();
const ball=new T.IcosahedronGeometry(1,1);
const pole=new T.CylinderGeometry(.65,1,1,8);
const basic=color=>new T.MeshBasicMaterial({color});
const surface=(color,emissive=0)=>new T.MeshStandardMaterial({color,emissive,roughness:.83});
const walls=[0xf1dcb5,0xcb9a65,0xedc999,0xc9bb9b,0xb97254].map(c=>surface(c));
const tile=[0xa94c32,0xb56343,0x884237,0xc47b56,0x793b36].map(c=>surface(c));
const stucco=surface(0xf4c996), trim=surface(0x784637), iron=surface(0x272d38);
const fountain=surface(0x538387), rose=surface(0x9e4738);
const doors=surface(0x402e2b), glass=surface(0x8c6141,0xa55d21);
const lawn=surface(0x2f463b), stone=surface(0x8c8177), road=surface(0x343e4b);
const curb=surface(0x68645e), avenue=surface(0x46505b);
const stripe=surface(0xb79862,0x493517), treeColors=[0x304d3f,0x42614c,0x617155].map(c=>surface(c));
const bulb=surface(0xffcd83,0xffad46);bulb.emissiveIntensity=2.3;
const glow=new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:`
    varying vec2 p;
    void main(){p=position.xz*2.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}
  `,
  fragmentShader:`
    varying vec2 p;
    void main(){float a=max(0.,1.-dot(p,p));gl_FragColor=vec4(1.,.55,.17,.35*a*a);}
  `
});
const disc=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);

function chamfer(){
  const s=new T.Shape();
  for(const [i,[x,y]] of [[-.5,-.29],[-.29,-.5],[.29,-.5],[.5,-.29],[.5,.29],[.29,.5],[-.29,.5],[-.5,.29]].entries()){
    if(i)s.lineTo(x,y);else s.moveTo(x,y);
  }
  s.closePath();
  return new T.ExtrudeGeometry(s,{depth:1,bevelEnabled:false}).rotateX(-Math.PI/2).translate(0,-.5,0);
}
const block=chamfer();
const gable=(()=>{
  const s=new T.Shape();
  s.moveTo(-.5,0);s.lineTo(.5,0);s.lineTo(0,1);s.closePath();
  return new T.ExtrudeGeometry(s,{depth:1,bevelEnabled:false}).translate(0,0,-.5);
})();

export function andeanCity(root,scene,pad){
  const n=scene.size, mid=(n-1)/2, batches=new Map(), buildings=[];
  const occupied=new Set(scene.static.map(([x,y])=>x+":"+y));
  const stamp=new T.Object3D();
  let solids=null;
  function add(geometry,mat,x,y,z,w,h,d,turn=0,tilt=0,occludes=false){
    stamp.position.set(x,y,z);stamp.scale.set(w,h,d);stamp.rotation.set(0,turn,tilt,"YXZ");
    stamp.updateMatrix();
    const key=geometry.id+":"+mat.id;
    if(!batches.has(key))batches.set(key,{geometry,mat,matrices:[]});
    batches.get(key).matrices.push(stamp.matrix.clone());
    if(solids&&occludes){
      const mesh=new T.Mesh(geometry,mat);mesh.matrixWorld.copy(stamp.matrix);solids.push(mesh);
    }
  }
  const slab=(mat,x,y,z,w,h,d,turn=0,tilt=0,solid=false)=>add(box,mat,x,y,z,w,h,d,turn,tilt,solid);
  function tree(x,z,scale=1){
    add(pole,trim,x,.18*scale,z,.027*scale,.36*scale,.027*scale);
    for(let k=0;k<3;k++)add(ball,treeColors[k],x+(k-1)*.074*scale,(.34+k%2*.09)*scale,z,
      .12*scale,.18*scale,.12*scale,k);
  }
  function lamp(x,z){
    add(pole,iron,x,.19,z,.019,.38,.019);
    slab(iron,x,.38,z,.064,.024,.064);
    add(ball,bulb,x,.355,z,.027,.032,.027);
    add(disc,glow,x,.014,z,.73,1,.73);
  }
  function roof(x,z,y,w,d,pitch,shade,turn=0,lod=false){
    add(gable,tile[shade],x,y,z,w,pitch,d,turn,0,true);
    if(lod)return;
    const angle=Math.atan2(pitch,w/2);
    for(const s of [-1,1])for(let i=0;i<5;i++){
      const offset=s*w*(i+.5)/10;
      slab(tile[(shade+i%2)%tile.length],x+Math.cos(turn)*offset,y+pitch*(1-Math.abs(offset)*2/w)+.008,
        z-Math.sin(turn)*offset,Math.hypot(w/10,pitch/5)*.99,.015,d+.014,turn,-s*angle);
    }
  }
  function casa(x,z,seed,lod=false){
    const h=.48+seed*.44, shade=Math.floor(seed*tile.length);
    add(block,stone,x,.045,z,.98,.09,.98);
    add(block,walls[shade],x,.12,z,.91,.13,.91);
    for(const side of [-1,1]){
      add(block,walls[(shade+(side>0?1:0))%walls.length],x+side*.292,h/2+.08,z,.32,h,.91,0,0,true);
      roof(x+side*.292,z,h+.08,.342,.925,.112,shade,0,lod);
      slab(walls[shade],x,h*.42+.08,z+side*.332,.36,h*.84,.22,0,0,true);
      roof(x,z+side*.332,h*.84+.08,.235,.38,.075,(shade+1)%tile.length,Math.PI/2,lod);
    }
    if(lod)return;
    slab(lawn,x,.199,z,.31,.02,.39);
    slab(stone,x,.212,z,.045,.008,.41);
    add(ball,treeColors[1],x,.27,z,.065,.084,.065);
    for(const s of [-1,1])for(const dx of [-.29,0,.29]){
      slab(stucco,x+dx,.30,z+s*.457,.119,.236,.025);
      slab(dx===0?doors:glass,x+dx,.30,z+s*.473,.075,.176,.011);
      if(dx){
        slab(iron,x+dx,.469,z+s*.474,.148,.025,.093);
        slab(glass,x+dx,.535,z+s*.471,.062,.092,.019);
        for(let i=-1;i<=1;i++)slab(iron,x+dx+i*.041,.506,z+s*.509,.008,.070,.012);
      }
      slab(stucco,x+s*.457,.355,z+dx,.025,.19,.11);
      slab(glass,x+s*.474,.355,z+dx,.011,.142,.07);
    }
    slab(stucco,x-.29,h+.205,z-.2,.064,.15,.064);
  }
  slab(road,mid,-.058,mid,116,.11,116);
  for(let x=0;x<n;x++)for(let y=0;y<n;y++){
    const z=n-1-y;
    if(occupied.has(x+":"+y)){
      solids=[];
      casa(x,z,hash(x,z));
      const bounds=new T.Box3();
      for(const mesh of solids){
        if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
        bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
      }
      buildings.push({meshes:solids,bounds});solids=null;
    }else{
      if((x+1)%4===0||x===Math.floor(n/2)){
        slab(avenue,x,.001,z,.83,.005,1.005);
        for(const side of [-1,1])slab(curb,x+side*.451,.013,z,.087,.026,1.004);
        slab(stripe,x,.008,z,.017,.008,.36);
        if(y%2===0)lamp(x-.43,z+.28);
      }
      if(y%3===0){
        slab(stone,x+.39,.02,z+.15,.155,.041,.415);
        if(y%2===0)tree(x+.39,z+.19,.72);
        else lamp(x+.40,z+.18);
      }
      if(x%3===1&&y%3===1)lamp(x-.41,z-.32);
    }
  }
  for(let x=-25;x<=n+25;x+=1.6)for(let z=-31;z<=n+19;z+=1.6){
    if(x> -1.1&&x<n+.45&&z> -1.1&&z<n+.45)continue;
    if(Math.abs(x-mid)<3.2&&z>n&&z<n+6)continue;
    const distance=Math.max(Math.abs(x-mid),Math.abs(z-mid));
    const seed=hash(x,z);
    add(block,curb,x,.004,z,1.30,.015,1.30);
    if(distance<13&&seed>.42)casa(x,z,seed,true);
    else{
      const h=.24+seed*.7;
      add(block,walls[Math.floor(seed*walls.length)],x,h*.5,z,.91,h,.91);
      roof(x,z,h,.95,.95,.1,Math.floor(seed*tile.length),0,true);
    }
    if(seed>.30){
      add(ball,bulb,x+.61,.15,z+.64,.025,.032,.025);
      add(disc,glow,x+.61,.011,z+.64,.9,1,.78);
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
  const churchZ=n+4.55;
  slab(rose,mid,.59,churchZ,1.44,1.18,1.17);
  roof(mid,churchZ,1.18,1.53,1.25,.34,1);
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
  for(const {geometry,mat,matrices} of batches.values()){
    const mesh=new T.InstancedMesh(geometry,mat,matrices.length);
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
    mesh.receiveShadow=mat!==glow;
    mesh.castShadow=geometry===gable||walls.includes(mat);
    root.add(mesh);
  }
  scene.goals.forEach(([x,y],i)=>pad(root,x,n-1-y,i));
  return {buildings,traffic:[],water:[]};
}

const mountainMaterial=basic(0xffffff);
const ridgeGeometries=[0,1,2].map(layer=>{
  const vertices=[], colors=[], indices=[], segments=160;
  const near=[0x304968,0x223952,0x182c43][layer];
  for(let i=0;i<=segments;i++){
    const a=i/segments*2*Math.PI, radius=57+layer*17;
    const r=radius+Math.cos(a*7+layer)*2;
    const h=3+Math.pow(Math.max(0,Math.sin(a*4+layer)*.42+Math.sin(a*9+layer*.4)*.24+.42),1.3)*(14+layer*3)
      +hash(i%segments,layer)*1.16;
    const c=new T.Color(near).multiplyScalar(.88+hash(i%segments,layer,1)*.28);
    vertices.push(Math.cos(a)*r,-1,Math.sin(a)*r,Math.cos(a)*r,h,Math.sin(a)*r);
    colors.push(c.r*.56,c.g*.62,c.b*.71,c.r,c.g,c.b);
    if(i<segments){const j=i*2;indices.push(j,j+1,j+2,j+1,j+3,j+2);}
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  return geometry;
});
mountainMaterial.vertexColors=true;mountainMaterial.side=T.DoubleSide;mountainMaterial.fog=false;
const skyGeometry=new T.SphereGeometry(115,24,12);
const skyMaterial=new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,
  vertexShader:`
    varying vec3 direction;
    void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,
  fragmentShader:`
    varying vec3 direction;
    float rand(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.54);}
    float noise(vec2 p){
      vec2 i=floor(p), u=fract(p);u=u*u*(3.-2.*u);
      return mix(mix(rand(i),rand(i+vec2(1.,0.)),u.x),mix(rand(i+vec2(0.,1.)),rand(i+1.),u.x),u.y);
    }
    void main(){
      vec3 d=normalize(direction);
      float h=max(0.,d.y);
      vec3 sky=mix(vec3(.25,.39,.59),vec3(.009,.027,.095),pow(smoothstep(0.,.71,h),.54));
      vec3 dusk=normalize(vec3(-.35,.04,-1.));
      float sunset=pow(max(0.,dot(d,dusk)),9.)*exp(-h*7.);
      sky+=vec3(.28,.139,.064)*sunset;
      vec2 uv=d.xz/max(.07,h+.11)*vec2(3.5,1.7);
      float f=.6*noise(uv)+.27*noise(uv*2.16)+.13*noise(uv*4.71);
      float cloud=smoothstep(.43,.81,f)*smoothstep(.014,.13,h)*(1.-smoothstep(.63,1.,h));
      sky=mix(sky,sky*.36+vec3(.016,.025,.043),cloud*.85);
      gl_FragColor=vec4(sky,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});

export function andeanHorizon(root,mid){
  const dome=new T.Mesh(skyGeometry,skyMaterial);
  dome.position.set(mid,0,mid);dome.renderOrder=-10;root.add(dome);
  for(const geometry of ridgeGeometries){
    const ridge=new T.Mesh(geometry,mountainMaterial);
    ridge.position.set(mid,0,mid);root.add(ridge);
  }
}
