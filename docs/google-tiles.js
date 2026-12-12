import * as T from "three";
import { TilesRenderer, WGS84_ELLIPSOID } from "./vendor/3d-tiles-renderer.min.js";
import { DRACOLoader } from "./vendor/loaders/DRACOLoader.js";
import { GLTFLoader } from "./vendor/loaders/GLTFLoader.js";

const rootURL="https://tile.googleapis.com/v1/3dtiles/root.json";
const ionEndpoint="https://api.cesium.com/v1/assets/2275207/endpoint";
const cities={salta:[-24.7883,-65.4106,1220],jujuy:[-24.1858,-65.2995,1275]};
const metersPerCell=18;
const decoder=new DRACOLoader().setDecoderPath(new URL("./vendor/libs/draco/gltf/",import.meta.url).href);

async function request(url,key,session,signal){
  const target=new URL(url);
  if(target.origin!==new URL(rootURL).origin)throw new Error("Origen de teselas inesperado");
  target.searchParams.set("key",key);
  if(session&&!target.searchParams.has("session"))target.searchParams.set("session",session);
  const response=await fetch(target,{signal,referrerPolicy:"strict-origin-when-cross-origin"});
  if(!response.ok)throw new Error("Google Maps: HTTP "+response.status);
  return response;
}

export async function loadGoogleTiles(credential,provider="google"){
  let key=credential;
  if(provider==="ion"){
    const response=await fetch(ionEndpoint,{
      headers:{Authorization:"Bearer "+credential},signal:AbortSignal.timeout(12000)
    });
    if(!response.ok)throw new Error("Cesium ion: HTTP "+response.status);
    const endpoint=await response.json();
    const url=new URL(endpoint.options?.url);
    if(url.origin!==new URL(rootURL).origin||url.pathname!==new URL(rootURL).pathname||!url.searchParams.has("key"))
      throw new Error("Cesium ion no devolvió el endpoint de Google Maps");
    key=url.searchParams.get("key");
  }
  const root=await (await request(rootURL,key,null,AbortSignal.timeout(12000))).json();
  if(!root.root)throw new Error("Google Maps no devolvió un mapa válido");
  const stack=[root.root];
  let session;
  while(stack.length&&!session){
    const tile=stack.pop();
    if(tile.content?.uri)session=new URL(tile.content.uri,rootURL).searchParams.get("session");
    stack.push(...(tile.children??[]));
  }
  return {root,key,session,provider};
}

export function googleView(source,city,view,onFailure,onReady){
  const {world,camera,renderer,target}=view;
  const [latitude,longitude,height]=cities[city]??cities.salta;
  const origin=WGS84_ELLIPSOID.getEastNorthUpFrame(T.MathUtils.degToRad(latitude),T.MathUtils.degToRad(longitude),
    height,new T.Matrix4());
  const tiles=new TilesRenderer(rootURL);
  tiles.group.matrixAutoUpdate=false;
  tiles.group.matrix.makeRotationX(-Math.PI/2).multiply(origin.invert())
    .premultiply(new T.Matrix4().makeScale(1/metersPerCell,1/metersPerCell,1/metersPerCell));
  const offset=new T.Vector3().setFromMatrixPosition(tiles.group.matrix);
  let center;
  tiles.manager.addHandler(/\.(gltf|glb)(\?|$)/i,new GLTFLoader(tiles.manager).setDRACOLoader(decoder));
  const abort=new AbortController();
  tiles.registerPlugin({
    name:"GOOGLE_TILES",
    fetchData(uri,options){
      if(String(uri)===rootURL)return Promise.resolve(structuredClone(source.root));
      return request(uri,source.key,source.session,AbortSignal.any([abort.signal,options.signal??abort.signal]));
    }
  });
  tiles.setCamera(camera);
  tiles.errorTarget=20;

  const attribution=document.createElement("small");
  attribution.className="google-attribution";
  attribution.hidden=true;
  const logo=document.createElement("img"), credits=document.createElement("span");
  logo.src=new URL("./assets/GoogleMaps_Logo_WithLightOutline_2x.png",import.meta.url).href;
  logo.alt="Google Maps";
  attribution.append(logo);
  if(source.provider==="ion"){
    const ion=document.createElement("img");
    ion.src="https://cesium.com/logo-kit/cesium-ion/Cesium_ion_light_color.svg";
    ion.alt="Cesium ion";
    attribution.append(ion);
  }
  attribution.append(credits);target.after(attribution);
  const copyrights=new Map();
  let firstTile=false,disposed=false,redraw=0;
  const timeout=setTimeout(()=>!firstTile&&onFailure(),20000);
  tiles.addEventListener("tile-visibility-change",({tile,visible})=>{
    if(visible)copyrights.set(tile,tile.engineData.metadata?.asset?.copyright??"");
    else copyrights.delete(tile);
    const sources=[...copyrights.values()].flatMap(s=>s.split(";")).map(s=>s.trim()).filter(Boolean);
    credits.textContent=[...new Set(sources)].join(" · ");
    attribution.hidden=target.hidden||!copyrights.size;
    if(visible&&!firstTile){firstTile=true;clearTimeout(timeout);queueMicrotask(()=>{if(!disposed)onReady();});}
  });
  tiles.addEventListener("load-error",()=>{if(!disposed)onFailure();});
  tiles.addEventListener("needs-update",()=>{
    if(disposed||redraw)return;
    redraw=requestAnimationFrame(()=>{
      redraw=0;
      if(!disposed&&!target.hidden)view.redraw();
    });
  });
  world.add(tiles.group);
  return {
    update(){
      const mid=(view.size-1)/2;
      if(center!==mid){
        center=mid;
        tiles.group.matrix.setPosition(offset.x+mid,offset.y-.9,offset.z+mid);
        tiles.group.matrixWorldNeedsUpdate=true;
      }
      tiles.setResolutionFromRenderer(camera,renderer);
      camera.updateMatrixWorld();
      tiles.group.updateMatrixWorld();
      tiles.update();
    },
    sync(){attribution.hidden=target.hidden||!copyrights.size;},
    dispose(){
      disposed=true;clearTimeout(timeout);cancelAnimationFrame(redraw);abort.abort();
      tiles.group.removeFromParent();tiles.dispose();attribution.remove();
    }
  };
}
