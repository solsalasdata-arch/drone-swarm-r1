import * as T from "three";
import {GLTFLoader} from "./vendor/loaders/GLTFLoader.js";
import {KTX2Loader} from "./vendor/loaders/KTX2Loader.js";
import {MeshoptDecoder} from "./vendor/libs/meshopt_decoder.module.js";
import {clone} from "./vendor/utils/SkeletonUtils.js";

const variants={
  "adobe-house":[1,2],"apartment-block":[1,2],"pencil-building":[1,2],"office-tower":[1,2],
  "plane-tree":[1,2],"village-church":[1],"city-street-lamp":[1],"concrete-utility-pole":[1],
  "ac-unit-on-ground-blocks":[1],"black-steel-street-bollard":[1],"bus-stop":[1],"newsstand-kiosk":[1],
  "city-taxi":[1],"non-step-city-bus":[1],"family-sedan":[1],"hooded-crow":[1],"quad-rotor-recon-drone":[1],
};

export async function loadModels(renderer){
  const ktx=new KTX2Loader().setTranscoderPath(new URL("./vendor/libs/basis/",import.meta.url).href)
    .setWorkerLimit(2).detectSupport(renderer);
  const loader=new GLTFLoader().setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder);
  const models=new Map();
  try{
    await Promise.allSettled(Object.entries(variants).flatMap(([name,lods])=>lods.map(async lod=>{
      const {scene,animations}=await loader.loadAsync(new URL(`./assets/models/${name}-lod${lod}.glb`,import.meta.url).href);
      if(name==="concrete-utility-pole"){
        for(const child of [...scene.children])if(child.name!=="pole")child.removeFromParent();
      }
      scene.updateMatrixWorld(true);
      const bounds=new T.Box3().setFromObject(scene), parts=[];
      if(bounds.isEmpty())return;
      scene.traverse(mesh=>{
        if(mesh.isMesh)parts.push({geometry:mesh.geometry,mat:mesh.material,matrix:mesh.matrixWorld.clone()});
      });
      models.set(name+":"+lod,{scene,animations,bounds,parts});
    })));
  }finally{ktx.dispose();}
  return models;
}

export function modelScale(bounds,w,h,d){
  const size=bounds.getSize(new T.Vector3());
  return new T.Vector3(w/Math.max(size.x,.001),h/Math.max(size.y,.001),d/Math.max(size.z,.001));
}

export function flyingModel(asset,w,h,d,yaw=0){
  if(!asset)return null;
  const instance=clone(asset.scene);
  const group=new T.Group(), pivot=new T.Group(), center=asset.bounds.getCenter(new T.Vector3());
  group.add(pivot);pivot.add(instance);instance.position.sub(center);
  pivot.scale.copy(modelScale(asset.bounds,w,h,d));group.rotation.y=yaw;
  return {group,instance,animations:asset.animations};
}
