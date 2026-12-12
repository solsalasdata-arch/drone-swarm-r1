import * as T from "three";

const gridCenter=[234,0];
const clearance=.62;
const streetWidths={primary:12,secondary:10,tertiary:9,residential:7,living_street:5,
  unclassified:6,pedestrian:5,service:4,footway:2};
const variation=(a,b=0)=>{const v=Math.sin(a*79.31+b*47.69)*49123.19;return v-Math.floor(v);};
const distance=([x,z])=>Math.hypot(x,z);
const materials=new WeakMap();

async function readMap(name){
  const response=await fetch(new URL(`./assets/${name}.json`,import.meta.url));
  if(!response.ok)throw new Error("No se pudo leer el mapa local de Salta");
  return response.json();
}
export async function loadDistrict(){
  const [roads,blocks,real]=await Promise.all([
    readMap("salta-osm"),readMap("salta-blocks"),readMap("salta-overture").catch(()=>null)
  ]);
  const estimated=!real?.buildings?.length;
  const data={...roads,blocks:blocks.blocks,buildings:estimated?blocks.buildings:real.buildings};
  return Object.assign(options=>saltaDistrict(data,options),{estimated});
}

export function scaleFootprint(rings,mid,metersPerCell=18){
  return rings.map(ring=>ring.map(([x,z])=>[mid+(x-gridCenter[0])/metersPerCell,mid+(z-gridCenter[1])/metersPerCell]));
}
export function outsideFlightArea(outer,n,margin=clearance){
  const box=bounds(outer);
  return box.maxX<-.5-margin||box.minX>n-.5+margin||
    box.maxZ<-.5-margin||box.minZ>n-.5+margin;
}
function bounds(points){
  const result={minX:Infinity,maxX:-Infinity,minZ:Infinity,maxZ:-Infinity};
  for(const [x,z] of points){
    result.minX=Math.min(result.minX,x);result.maxX=Math.max(result.maxX,x);
    result.minZ=Math.min(result.minZ,z);result.maxZ=Math.max(result.maxZ,z);
  }
  return result;
}

function meters(tag){
  if(typeof tag==="number")return Number.isFinite(tag)?tag:0;
  const match=tag?.trim().match(/^(\d+(?:[.,]\d+)?)\s*(m|ft|')?$/);
  if(!match)return 0;
  return Number(match[1].replace(",","."))*(match[2]==="ft"||match[2]==="'"?.3048:1);
}
export function buildingHeight(id,tags){
  const specified=meters(tags.height), levels=Number(tags["building:levels"]);
  if(specified>0)return specified;
  if(levels>0)return levels*3;
  if(tags.avenue&&variation(id,12)>.93)return (8+Math.floor(variation(id,13)*8))*3;
  return (2+Math.floor(variation(id)*3))*3;
}

function tinted(material){
  if(!materials.has(material)){
    const m=material.clone();
    m.vertexColors=true;
    materials.set(material,m);
  }
  return materials.get(material);
}
function appendTriangle(batch,a,b,c,shade,uv){
  batch.positions.push(...a,...b,...c);
  for(const s of shade)batch.colors.push(s,s,s);
  batch.uvs.push(...(uv??[a,b,c].flatMap(([x,,z])=>[x*3,z*3])));
}
function signedArea(ring){
  return ring.reduce((s,[x,z],i)=>{const [nx,nz]=ring[(i+1)%ring.length];return s+x*nz-nx*z;},0);
}
function triangulate(rings){
  const ordered=rings.map((r,i)=>(signedArea(r)>0)===(i===0)?r:r.slice().reverse());
  const vectors=ordered.map(r=>r.map(([x,z])=>new T.Vector2(x,z)));
  return [ordered,T.ShapeUtils.triangulateShape(vectors[0],vectors.slice(1))];
}
function fill(batch,points,[a,b,c],height,shade=1){
  const [ax,az]=points[a],[bx,bz]=points[b],[cx,cz]=points[c];
  if((bx-ax)*(cz-az)-(bz-az)*(cx-ax)>0)[b,c]=[c,b];
  const p=[a,b,c].map(i=>[points[i][0],height(points[i]),points[i][1]]);
  appendTriangle(batch,...p,[shade,shade,shade]);
}
function fillRoof(batch,triangle,axis,ridge,height){
  for(const side of [-1,1]){
    const clipped=[];
    for(let i=0;i<3;i++){
      const a=triangle[i],b=triangle[(i+1)%3],da=a[axis]-ridge,db=b[axis]-ridge;
      if(side*da>=0)clipped.push(a);
      if(da*db<0){
        const f=da/(da-db);
        clipped.push(a.map((value,k)=>value+(b[k]-value)*f));
      }
    }
    for(let i=1;i+1<clipped.length;i++)fill(batch,clipped,[0,i,i+1],height,.88);
  }
}

export function fitStreetModel(footprint,streets){
  if(footprint.length!==1)return null;
  const ring=signedArea(footprint[0])>0?footprint[0]:footprint[0].slice().reverse();
  const edges=ring.map(([x,z],i)=>{
    const [bx,bz]=ring[(i+1)%ring.length];
    return [x,z,bx-x,bz-z];
  });
  if(edges.some(([, ,dx,dz],i)=>dx*edges[(i+1)%edges.length][3]-dz*edges[(i+1)%edges.length][2]<-1e-7))return null;
  let frontage,best=Infinity;
  for(const edge of edges){
    const [x,z,dx,dz]=edge,l=Math.hypot(dx,dz);
    if(l<.20)continue;
    const px=x+dx/2,pz=z+dz/2;
    for(const [ax,az,bx,bz] of streets){
      const u=bx-ax,v=bz-az,len=u*u+v*v;
      if(Math.abs(px-ax)>Math.abs(u)+2||Math.abs(pz-az)>Math.abs(v)+2)continue;
      const t=Math.min(1,Math.max(0,((px-ax)*u+(pz-az)*v)/len));
      const score=Math.hypot(px-ax-t*u,pz-az-t*v)+.28*(1-Math.abs(dx*u+dz*v)/(l*Math.sqrt(len)));
      if(score<best){best=score;frontage=edge;}
    }
  }
  if(!frontage||best>1.2)return null;
  const [, ,dx,dz]=frontage, length=Math.hypot(dx,dz), ux=-dx/length,uz=-dz/length;
  const along=ring.map(([x,z])=>x*ux+z*uz), depth=ring.map(([x,z])=>z*ux-x*uz);
  const left=Math.min(...along),right=Math.max(...along),back=Math.min(...depth),front=Math.max(...depth);
  const w=right-left,d=front-back;
  if(Math.min(w,d)<.29||Math.max(w,d)>1.75||Math.max(w/d,d/w)>2.8||signedArea(ring)<w*d*.84)return null;
  const cx=(left+right)/2,cz=(back+front)/2;
  for(const f of [.98,.92,.86]){
    const corners=[-1,1].flatMap(a=>[-1,1].map(b=>{
      const u=cx+a*w*f/2,v=cz+b*d*f/2;
      return [u*ux-v*uz,u*uz+v*ux];
    }));
    if(corners.every(([x,z])=>edges.every(([ax,az,ex,ez])=>ex*(z-az)-ez*(x-ax)>=-1e-7)))
      return {x:cx*ux-cz*uz,z:cx*uz+cz*ux,w:w*f,d:d*f,turn:-Math.atan2(uz,ux)};
  }
  return null;
}

function saltaDistrict(data,{root,mid,n,low,hybrid=false,place,tree,lamp,slab,decorativeWires,buildingMaterials:m,buildings}){
  const metersPerCell=hybrid?9:18, margin=hybrid?1.34:clearance;
  const groups=new Map();
  function batch(material){
    if(!groups.has(material))groups.set(material,{positions:[],colors:[],uvs:[]});
    return groups.get(material);
  }
  const scale=rings=>scaleFootprint(rings,mid,metersPerCell);
  const local=p=>scale([p])[0];
  const near=([x,z],margin=4)=>x>-.5-margin&&x<n-.5+margin&&z>-.5-margin&&z<n-.5+margin;
  const streetSegments=[];
  const facadeAt=(kind,id)=>{
    if(kind==="glass")return m.towerGlass[Math.floor(variation(id)*m.towerGlass.length)];
    if(kind==="brick")return m.walls[4];
    if(kind==="concrete")return m.towerConcrete;
    const colors=hybrid?m.saltaWalls:m.walls.slice(0,4);
    return colors[Math.floor(variation(id)*colors.length)];
  };
  for(const [i,block] of data.blocks.entries()){
    const [rings,faces]=triangulate(scale(block)), points=rings.flat();
    for(const face of faces)fill(batch(m.yard),points,face,()=>.001,.78+variation(i)*.21);
  }
  for(const plaza of data.plazas){
    const [rings,faces]=triangulate(scale(plaza)), points=rings.flat();
    for(const face of faces)fill(batch(m.lawn),points,face,()=>.006);
    const {minX,maxX,minZ,maxZ}=bounds(rings[0]);
    if(maxX-minX>2&&maxZ-minZ>2&&outsideFlightArea(rings[0],n,margin+.3))
      for(const x of [minX+.32,maxX-.32])for(let z=minZ+.37;z<maxZ-.32;z+=.87)
        tree(x,z,.85);
  }
  for(const [kind,line] of data.streets){
    const points=local(line), width=(streetWidths[kind]??5)/metersPerCell;
    const main=kind!=="footway"&&kind!=="service";
    for(let i=1;i<points.length;i++){
      const [ax,az]=points[i-1],[bx,bz]=points[i], dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz);
      if(length<.004)continue;
      if(hybrid&&main)streetSegments.push([ax,az,bx,bz]);
      const turn=-Math.atan2(dz,dx),x=(ax+bx)/2,z=(az+bz)/2, nx=dz/length,nz=-dx/length;
      if(main)slab(m.stone,x,.002,z,length+.035,.012,width+.22,turn);
      slab(kind==="footway"||kind==="pedestrian"?m.stone:m.road,x,.010,z,length+.035,.011,width,turn);
      if(hybrid&&main&&width>.36&&length>.50)
        slab(m.streetMark,x,.018,z,Math.min(length*.32,.31),.001,.011,turn);
      if(!main||distance([x-mid,z-mid])>34||length<.42)continue;
      const count=Math.max(1,Math.floor(length/1.65));
      for(let j=0;j<count;j++){
        const f=(j+.5)/count, px=ax+dx*f,pz=az+dz*f;
        if(near([px,pz],hybrid?2.6:1.1))continue;
        lamp(px+nx*(width/2+.09),pz+nz*(width/2+.09));
        if(variation(i+ax,j+az)>.34)tree(px-nx*(width/2+.08),pz-nz*(width/2+.08),.65);
      }
      if(!near([x,z],hybrid?2.6:1.1)&&length>.65&&variation(i+az,ax)>.86)
        place("city-taxi",x+nx*(width*.30),z+nz*(width*.30),.105,.09,.22,turn+Math.PI/2);
      if(hybrid&&kind==="residential"&&length>1.25&&variation(i+ax,az)>.78){
        const span=Math.min(length*.74,1.8), px=x+nx*(width/2+.09), pz=z+nz*(width/2+.09);
        const ends=[-span/2,span/2].map(t=>[px+t*dx/length,pz+t*dz/length]);
        if(outsideFlightArea(ends,n,margin+.22)){
          for(const [a,b] of ends)if(!place("concrete-utility-pole",a,b,.052,.52,.052))
            slab(m.iron,a,.26,b,.034,.52,.034);
          for(const [y,sag] of [[.48,.065],[.51,.082]])
            decorativeWires.push({from:[ends[0][0],y,ends[0][1]],to:[ends[1][0],y,ends[1][1]],sag});
        }
      }
    }
  }
  for(const [id,tags,footprint] of data.buildings){
    const mapped=scale(footprint);
    if(!outsideFlightArea(mapped[0],n,margin))continue;
    const [rings,faces]=triangulate(mapped), points=rings.flat(), b=bounds(rings[0]);
    const cx=(b.minX+b.maxX)/2,cz=(b.minZ+b.maxZ)/2;
    const viewDistance=distance([cx-mid,cz-mid]), h=buildingHeight(id,tags)/metersPerCell;
    const floorCount=Math.max(1,Math.min(40,Math.round(Number(tags["building:levels"])||h*metersPerCell/3)));
    const fit=hybrid&&viewDistance<(low?13:23)&&fitStreetModel(rings,streetSegments);
    if(fit){
      const {x,z,w,d,turn}=fit;
      const name=floorCount<=3?"adobe-house":floorCount>=10?"office-tower":variation(id,22)<.60?"apartment-block":"pencil-building";
      if(place(name,x,z,w,h,d,turn,.003,low||viewDistance>12?2:1)){
        if(near([cx,cz],5)){
          const box=new T.Box3(new T.Vector3(b.minX,.003,b.minZ),new T.Vector3(b.maxX,h+.003,b.maxZ));
          buildings.push({bounds:box,meshes:[makeOccluder(box)]});
        }
        continue;
      }
    }
    const sourceType=tags["building:material"]??(floorCount>7?(variation(id,9)>.7?"glass":"concrete"):"plaster");
    const type=hybrid&&floorCount<=7&&
      (sourceType!=="brick"||variation(id,29)>=.15)?"plaster":sourceType;
    const facade=facadeAt(type,id), wall=batch(facade);
    const pitched=["gabled","hipped","pyramidal","half-hipped"].includes(tags["roof:shape"])||
      (!tags["roof:shape"]&&floorCount<4&&variation(id,24)>(hybrid?.48:.72));
    const roofHeight=pitched?Math.min(h*.3,(meters(tags["roof:height"])||1.3)/metersPerCell):0;
    const baseY=.003,eaves=h-roofHeight+baseY, story=(eaves-baseY)/floorCount;
    const nearDetail=viewDistance<(low?8:15), trimDetail=!low&&viewDistance<9;
    for(const ring of rings)for(let i=0;i<ring.length;i++){
      const [ax,az]=ring[i],[bx,bz]=ring[(i+1)%ring.length], dx=bx-ax,dz=bz-az, len=Math.hypot(dx,dz);
      if(len<.001)continue;
      const lo=baseY, base=nearDetail?lo+Math.min(story*.52,.10):eaves;
      const weather=(hybrid?.78:.63)+variation(id,i)*.20;
      const repeats=metersPerCell/(type==="brick"?2.7:hybrid&&type==="plaster"?2.1:3.5);
      const u=len*repeats, v=(base-lo)*repeats, top=(eaves-lo)*repeats;
      appendTriangle(wall,[ax,lo,az],[bx,base,bz],[bx,lo,bz],[weather,1,weather],[0,0,u,v,u,0]);
      appendTriangle(wall,[ax,lo,az],[ax,base,az],[bx,base,bz],[weather,1,1],[0,0,0,v,u,v]);
      if(nearDetail){
        appendTriangle(wall,[ax,base,az],[bx,eaves,bz],[bx,base,bz],[1,.93,1],[0,v,u,top,u,v]);
        appendTriangle(wall,[ax,base,az],[ax,eaves,az],[bx,eaves,bz],[1,.93,.93],[0,v,0,top,u,top]);
      }
      if(!nearDetail||len<.10||ring!==rings[0])continue;
      const nx=dz/len,nz=-dx/len,turn=-Math.atan2(dz,dx),bays=Math.max(1,Math.floor(len/(3/metersPerCell)));
      const bayWidth=len/bays;
      for(let f=0;f<floorCount;f++)for(let j=0;j<bays;j++){
        const t=(j+.5)/bays, x=ax+dx*t+nx*.004,z=az+dz*t+nz*.004;
        const rnd=variation(id+i*27,j+f*31),store=f===0&&trimDetail&&rnd>.49;
        const wy=baseY+story*(f+(store?.46:.55)), w=Math.min(bayWidth*(store?.78:.51),.17), ht=story*(store?.78:.55);
        if(trimDetail)slab(m.iron,x,wy,z,w+.012,ht+.009,.009,turn);
        slab(hybrid&&rnd<.94?m.saltaGlass:m.windowLight[rnd<.19?0:rnd<.34?1:rnd>.94?3:2],
          x+nx*.006,wy,z+nz*.006,w,ht,.007,turn);
        if(!trimDetail)continue;
        slab(hybrid?m.saltaTrim:m.stucco,x+nx*.009,wy-ht*.53,z+nz*.009,w+.024,.008,.020,turn);
        slab(m.iron,x+nx*.012,wy,z+nz*.012,.005,ht,.007,turn);
        if(store)slab(m.tile[i%m.tile.length],x+nx*.030,wy+ht*.58,z+nz*.030,w+.030,.011,.055,turn);
        else if(type==="plaster"&&f===1&&rnd>.71){
          slab(m.stucco,x+nx*.035,wy-ht*.59,z+nz*.035,w+.030,.012,.069,turn);
          for(const rail of [-1,0,1])slab(m.iron,x+nx*.066+dx/len*rail*w*.44,wy-ht*.34,
            z+nz*.066+dz/len*rail*w*.44,.005,.048,.005,turn);
          slab(m.iron,x+nx*.066,wy-ht*.12,z+nz*.066,w+.026,.005,.005,turn);
        }
      }
    }
    const roof=batch(pitched||tags["roof:material"]==="roof_tiles"?m.tile[Math.floor(variation(id,4)*m.tile.length)]:m.greyRoof);
    const axis=b.maxX-b.minX<b.maxZ-b.minZ?0:1, ridge=axis===0?cx:cz;
    const halfWidth=Math.max(.001,(axis===0?b.maxX-b.minX:b.maxZ-b.minZ)/2);
    const roofElevation=p=>eaves+roofHeight*Math.max(0,1-Math.abs(p[axis]-ridge)/halfWidth);
    if(roofHeight)for(const ring of rings)for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length];
      const d=(a[axis]-ridge)*(b[axis]-ridge);
      const f=d<0?(ridge-a[axis])/(b[axis]-a[axis]):0;
      const seam=f?[a,a.map((v,k)=>v+(b[k]-v)*f),b]:[a,b];
      for(let j=1;j<seam.length;j++){
        const [x,z]=seam[j-1],[q,w]=seam[j];
        const rise=roofElevation(seam[j-1]),end=roofElevation(seam[j]);
        const along=distance([q-x,w-z])*5;
        appendTriangle(wall,[x,eaves,z],[q,end,w],[q,eaves,w],[.94,.94,.94],[0,0,along,(end-eaves)*5,along,0]);
        appendTriangle(wall,[x,eaves,z],[x,rise,z],[q,end,w],[.94,.94,.94],[0,0,0,(rise-eaves)*5,along,(end-eaves)*5]);
      }
    }
    for(const [a,b,c] of faces){
      if(!roofHeight){fill(roof,points,[a,b,c],()=>eaves,.84);continue;}
      fillRoof(roof,[points[a],points[b],points[c]],axis,ridge,roofElevation);
    }
    if(trimDetail&&!pitched&&variation(id,7)>.63){
      const tri=faces[0]?.map(i=>points[i]);
      if(tri&&Math.min(b.maxX-b.minX,b.maxZ-b.minZ)>.34){
        const [rx,rz]=tri.reduce(([x,z],[a,c])=>[x+a/3,z+c/3],[0,0]);
        place("ac-unit-on-ground-blocks",rx,rz,.12,.072,.09,0,eaves);
      }
    }
    if(near([cx,cz],5)){
      const box=new T.Box3(new T.Vector3(b.minX,baseY,b.minZ),new T.Vector3(b.maxX,h+baseY,b.maxZ));
      buildings.push({bounds:box,meshes:[makeOccluder(box)]});
    }
  }
  for(const [mat,{positions,colors,uvs}] of groups){
    if(!positions.length)continue;
    const geometry=new T.BufferGeometry();
    geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
    geometry.setAttribute("uv",new T.Float32BufferAttribute(uvs,2));
    geometry.computeVertexNormals();
    const mesh=new T.Mesh(geometry,tinted(mat));
    mesh.receiveShadow=true;mesh.castShadow=mat!==m.yard&&mat!==m.lawn;mesh.userData.saltaGeometry=true;
    root.add(mesh);
  }
}

const occluderGeometry=new T.BoxGeometry();
function makeOccluder(box){
  const mesh=new T.Mesh(occluderGeometry);
  mesh.position.copy(box.getCenter(new T.Vector3()));
  mesh.scale.copy(box.getSize(new T.Vector3()));
  mesh.updateMatrixWorld();
  return mesh;
}
