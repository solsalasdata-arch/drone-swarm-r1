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
      if(e("flight-environment").value!=="hybrid"||e("flight-lighting").value!=="day"||!shown("flight-lighting-control"))
        throw Error("Salta daylight is not the default");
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
      window.viewerQA={e,select};
      return {colors:routes.length,step,helipads:window.helipadText.length};
    })()`);
    console.log(page+": Salta daylight; environment/camera/light preserved both episode steps; "+result.colors+
      " drone/route/delivery colors matched; no helipad labels.");
    if(shots&&page==="index"){
      const clip=await run(`(()=>{
        const {e,select}=viewerQA, draw=window.Vuelo3D.draw;
        window.Vuelo3D.draw=(canvas,...args)=>canvas.id==="cB"||draw(canvas,...args);
        select("flight-quality","high");
        const b=e("cA").nextElementSibling.getBoundingClientRect();
        return {x:b.left,y:b.top+scrollY,width:b.width,height:b.height,scale:1};
      })()`);
      for(const [camera,step] of [["aerial",25],["chase",1],["fpv",4]]){
        await run(`(()=>{const {e}=viewerQA;e("ep").value=2;e("flight-camera").value="${camera}";t=${step};update();})()`);
        const shot=await call("Page.captureScreenshot",{format:"png",clip,captureBeyondViewport:true});
        writeFileSync(join(shots,"salta-ecc-"+camera+".png"),Buffer.from(shot.data,"base64"));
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
