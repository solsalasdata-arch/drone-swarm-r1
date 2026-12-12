import assert from "node:assert/strict";
import {writeFileSync} from "node:fs";
import {join} from "node:path";

const origin=process.env.VIEWER_URL ?? "http://127.0.0.1:18765";
const debuggerURL=process.env.CHROME_CDP ?? "http://127.0.0.1:9225";
const shots=process.env.VIEWER_SHOTS;
for(const page of ["index","simulador"]){
  const target=await fetch(debuggerURL+"/json/new?about:blank",{method:"PUT"});
  assert(target.ok,"Chrome DevTools Protocol is unavailable");
  const tab=await target.json(), ws=new WebSocket(tab.webSocketDebuggerUrl);
  const pending=new Map(), errors=[];
  let id=0, loaded;
  ws.onmessage=({data})=>{
    const message=JSON.parse(data);
    if(message.id){
      const [resolve,reject]=pending.get(message.id);
      pending.delete(message.id);
      if(message.error)reject(message.error);else resolve(message.result);
    }
    if(message.method==="Page.loadEventFired")loaded();
    if(message.method==="Runtime.exceptionThrown"||
       message.method==="Runtime.consoleAPICalled"&&message.params.type==="error"||
       message.method==="Log.entryAdded"&&message.params.entry.level==="error"&&
       !message.params.entry.url?.endsWith("/favicon.ico"))errors.push(message.params);
  };
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  const call=(method,params={})=>new Promise((resolve,reject)=>{
    pending.set(++id,[resolve,reject]);ws.send(JSON.stringify({id,method,params}));
  });
  async function run(expression){
    const result=await call("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});
    assert(!result.exceptionDetails,JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  try{
    for(const domain of ["Page","Runtime","Log","Network"])await call(domain+".enable");
    await call("Network.setCacheDisabled",{cacheDisabled:true});
    await call("Page.bringToFront");
    await call("Emulation.setDeviceMetricsOverride",{width:1180,height:950,deviceScaleFactor:1,mobile:false});
    const ready=new Promise(resolve=>loaded=resolve);
    await call("Page.addScriptToEvaluateOnNewDocument",{source:`
      window.helipadText=[];
      document.addEventListener("DOMContentLoaded",()=>{
        if(typeof playing!=="undefined")playing=false;
        const quality=document.getElementById("flight-quality");
        if(quality)quality.value="low";
        for(const canvas of document.querySelectorAll("#cA,#cB")){
          canvas.dataset.captureSize=canvas.width;
          canvas.width=canvas.height=256;
        }
      });
      const paintText=CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText=function(text,...args){
        if(text==="H")window.helipadText.push(text);
        return paintText.call(this,text,...args);
      };
    `});
    await call("Page.navigate",{url:origin+"/"+page+".html"});
    await ready;
    const result=await run(`(async()=>{
      const e=id=>document.getElementById(id);
      const select=(id,value)=>{e(id).value=value;e(id).dispatchEvent(new Event("change"));};
      const wait=async predicate=>{
        const deadline=performance.now()+180000;
        while(!predicate()){
          if(!e("flight-notice").hidden||performance.now()>deadline)
            throw Error(e("flight-notice").textContent||"Loading timed out");
          await new Promise(resolve=>setTimeout(resolve,100));
        }
      };
      const shown=id=>getComputedStyle(e(id)).display!=="none";
      await wait(()=>!e("flight-environment").disabled&&e("flight-loading").hidden);
      playing=false;
      if(e("flight-environment").value!=="andean"||e("flight-lighting").value!=="day"||!shown("flight-lighting-control"))
        throw Error("Metrópolis daylight is not the default");
      if(performance.getEntriesByType("resource").some(({name})=>name.endsWith("/salta-osm.js")||name.includes("/car-kit/")))
        throw Error("Non-default environments loaded assets on startup");
      for(const side of ["A","B"]){
        const canvas=e("c"+side).nextElementSibling;
        if(canvas.getAttribute("role")!=="img"||canvas.getAttribute("aria-describedby")!=="t"+side+" flight-obstacles")
          throw Error("A 3D view has no accessible description");
      }
      const snapshots=()=>["sA","sB"].map(id=>e(id).textContent).join("|");
      const step=snapshots();
      select("flight-quality","low");
      select("flight-lighting","dusk");
      select("flight-lighting","day");
      select("flight-camera","fpv");
      select("flight-camera","chase");
      select("flight-environment","urban");
      await wait(()=>e("flight-loading").hidden);
      if(shown("flight-lighting-control"))throw Error("Lighting shown in urban");
      select("view","flight");
      if(shown("flight-lighting-control"))throw Error("Lighting shown in 2D");
      select("view","grid");
      select("view","3d");
      const T=await import("three"), original=T.Scene.prototype.updateMatrixWorld;
      let scene;
      T.Scene.prototype.updateMatrixWorld=function(...args){
        if(this.children.some(o=>o.isDirectionalLight))scene=this;
        return original.apply(this,args);
      };
      try{
        select("flight-environment","hybrid");
        await wait(()=>e("flight-loading").hidden);
      }finally{T.Scene.prototype.updateMatrixWorld=original;}
      if(!scene||!shown("flight-lighting-control")||snapshots()!==step)
        throw Error("The scene, light control or episode state was not preserved");
      if(["cA","cB"].some(id=>e(id).nextElementSibling.hidden)||window.helipadText.length)
        throw Error("A 3D panel is hidden or helipad text was drawn");
      const markers=[],routes=[],goals=[];
      scene.traverse(node=>{
        const color=node.material?.color?.getHexString();
        if(node.geometry?.type==="TorusGeometry"){
          if(node.renderOrder===10)markers.push(color);
          if(node.scale.x===.26&&node.position.y<.10)goals.push(color);
        }
        if(node.type==="Line"&&node.material?.type==="LineBasicMaterial"&&node.material.opacity===.48)routes.push(color);
      });
      if(!routes.length||JSON.stringify(routes)!==JSON.stringify(goals)||routes.length!==markers.length||
         markers.some((color,i)=>color!=="ff5036"&&color!==routes[i]))
        throw Error("Drone/route/delivery colors differ: "+JSON.stringify({markers,routes,goals}));
      function checkChase(action){
        const draw=window.Vuelo3D.draw, results={};
        window.Vuelo3D.draw=function(canvas,scene,frame,prev,paths,colors,fraction,now,...rest){
          if(window.viewerQA.singlePanel&&canvas.id==="cB")return true;
          const updateMatrix=T.PerspectiveCamera.prototype.updateMatrixWorld;
          let camera;
          T.PerspectiveCamera.prototype.updateMatrixWorld=function(...args){
            if(this.fov===58)camera=this;
            return updateMatrix.apply(this,args);
          };
          try{
            const ok=draw(canvas,scene,frame,prev,paths,colors,fraction,now,...rest);
            if(!ok||!camera)throw Error("Missing Salta chase render");
            const {x,z}=camera.position;
            if(x<-.43||x>scene.size-.57||z<-.43||z>scene.size-.57)
              throw Error("Chase behind the frontage: "+camera.position.toArray());
            const mix=(a,b,u)=>a+(b-a)*u, u=fraction*fraction*(3-2*fraction);
            const active=frame.p.flatMap(([x,y],i)=>{
              if(frame.r[i]&&(prev.r[i]||fraction===1))return [];
              const cruising=e("flight-environment").value==="hybrid"?1.34:1.91;
              const altitude=mix(prev.r[i]?.28:cruising,frame.r[i]?.28:cruising,u)+
                (frame.r[i]?0:.046*Math.sin(now/173+i));
              return [new T.Vector3(mix(prev.p[i][0],x,u),altitude,scene.size-1-mix(prev.p[i][1],y,u))];
            });
            for(const p of active)for(const x of [-.47,.47])for(const y of [-.47,.47])for(const z of [-.47,.47]){
              const clip=p.clone().add(new T.Vector3(x,y,z)).project(camera);
              if(Math.abs(clip.x)>.87||Math.abs(clip.y)>.87||Math.abs(clip.z)>=1)
                throw Error("Active drone outside chase: "+JSON.stringify(clip));
            }
            results[canvas.id]=active.length;
            return ok;
          }finally{T.PerspectiveCamera.prototype.updateMatrixWorld=updateMatrix;}
        };
        try{action();}
        finally{window.Vuelo3D.draw=draw;}
        if(!results.cA||(!results.cB&&!window.viewerQA.singlePanel))throw Error("No active swarm in chase");
        return results;
      }
      window.viewerQA={e,select,wait,checkChase};
      const modes={}, preset=e("scene")?"scene":"preset";
      checkChase(()=>select(preset,"colaborativo"));
      playing=false;
      select("flight-environment","andean");
      await wait(()=>e("flight-loading").hidden);
      const metroRings=[], streetMeshes=[];
      scene.traverse(node=>{
        if(node.geometry?.type==="TorusGeometry"&&node.scale.x===.26&&node.position.y<.10)
          metroRings.push(node);
        if(node.isInstancedMesh)streetMeshes.push(node);
      });
      if(metroRings.length!==goals.length)throw Error("Metrópolis delivery rings are missing");
      const down=new T.Vector3(0,-1,0);
      for(const ring of metroRings)for(const [dx,dz] of [[.26,0],[-.26,0],[0,.26],[0,-.26]]){
        const point=ring.getWorldPosition(new T.Vector3()).add(new T.Vector3(dx,0,dz));
        const ray=new T.Raycaster(point.clone().add(new T.Vector3(0,.10,0)),down,0,.10);
        if(ray.intersectObjects(streetMeshes,false).length)throw Error("A Metrópolis delivery ring is below the street");
      }
      for(const {value} of e(preset).options){
        modes[value]=checkChase(()=>select(preset,value));
        playing=false;
        if(preset==="scene")checkChase(()=>{t=1;update();});
        else checkChase(()=>e("stepbtn").click());
      }
      return {colors:routes.length,step,helipads:window.helipadText.length,modes};
    })()`);
    console.log(page+": Metrópolis daylight by default; environment/camera/light preserved both episode steps; "+result.colors+
      " drone/route/delivery colors matched; no helipad labels.");
    console.log(page+": hybrid chase checked; Metrópolis framed both panels at steps 0 and 1: "+JSON.stringify(result.modes));
    console.log(page+": Metrópolis delivery rings clear the street surface.");
    if(shots&&page==="index"){
      await run(`(()=>{
        const {e,select}=viewerQA;
        select("scene","colaborativo");
        playing=false;e("play").textContent="Reproducir";
        for(const id of ["cA","cB"])e(id).width=e(id).height=Number(e(id).dataset.captureSize);
        select("flight-quality","high");
      })()`);
      const landing=await call("Page.captureScreenshot",{format:"png"});
      writeFileSync(join(shots,"overnight-landing.png"),Buffer.from(landing.data,"base64"));
      await run(`(()=>{
        const draw=window.Vuelo3D.draw;
        viewerQA.singlePanel=true;
        window.Vuelo3D.draw=(canvas,...args)=>canvas.id==="cB"||draw(canvas,...args);
      })()`);
      for(const [environment,camera,step] of [["andean","aerial",12],["andean","chase",1],["andean","fpv",4],["hybrid","chase",1]]){
        const clip=await run(`(async()=>{
          const {e,select,wait,checkChase}=viewerQA;
          if(e("flight-environment").value!=="${environment}"){
            select("flight-environment","${environment}");
            await wait(()=>e("flight-loading").hidden);
          }
          e("ep").value=2;e("flight-camera").value="${camera}";t=${step};
          if("${camera}"==="chase")checkChase(update);else update();
          const b=e("cA").nextElementSibling.getBoundingClientRect();
          return {x:b.left+scrollX,y:b.top+scrollY,width:b.width,height:b.height,scale:1};
        })()`);
        const shot=await call("Page.captureScreenshot",{format:"png",clip,captureBeyondViewport:true});
        writeFileSync(join(shots,"overnight-"+environment+"-"+camera+".png"),Buffer.from(shot.data,"base64"));
      }
    }
    assert.equal(errors.length,0,JSON.stringify(errors).slice(0,3500));
  }catch(error){
    if(errors.length)console.error(JSON.stringify(errors).slice(0,3500));
    throw error;
  }finally{
    ws.close();await fetch(debuggerURL+"/json/close/"+tab.id);
  }
}
console.log("No JavaScript or WebGL errors.");
