/* Renderizador compartido. Solo consume instantáneas del simulador o la grabación. */
(function () {
  "use strict";
  const terrain = new WeakMap(), TAU = Math.PI * 2;
  const lerp = (a, b, u) => a + (b - a) * u;
  const moved = (a, b) => a[0] !== b[0] || a[1] !== b[1];
  const angle = (a, b) => Math.atan2(a[1] - b[1], b[0] - a[0]) + Math.PI / 2;
  const turn = (a, b, u) => a + Math.atan2(Math.sin(b-a), Math.cos(b-a)) * u;
  function heading(path, end) {
    for (let i = end; i > 0; i--) if (moved(path[i-1], path[i])) return angle(path[i-1], path[i]);
    return 0;
  }
  function disk(g, x, y, r, color) {
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = color; g.fill();
  }
  function face(g, color, ...points) {
    g.beginPath();
    points.forEach(([x,y],i)=>i ? g.lineTo(x,y) : g.moveTo(x,y));
    g.closePath(); g.fillStyle=color; g.fill();
  }
  function box(g, x, y, w, h, rise, [roof, front, side]) {
    const dx=rise*.31;
    face(g,front,[x,y+h],[x+w,y+h],[x+w+dx,y+h-rise],[x+dx,y+h-rise]);
    face(g,side,[x,y],[x,y+h],[x+dx,y+h-rise],[x+dx,y-rise]);
    g.fillStyle=roof; g.fillRect(x+dx,y-rise,w,h);
  }
  const grain=(x,y,i)=>((x*137+y*67+x*y*17+i*127+i*i*17)%293)/293;
  const masonry=[
    ["#77665f","#624039","#3f302f"], ["#656674","#45424a","#32313b"],
    ["#817b76","#625653","#453f43"], ["#615c64","#544043","#3c3037"]
  ];
  function building(g,x,y,h) {
    const rise=.23+h*.22, dx=rise*.31, a=-.42, b=-.29, w=.75, d=.67;
    g.fillStyle="#100f19a0"; g.fillRect(a+.13,b+.16,w+.12,d);
    box(g,a,b,w,d,rise,masonry[Math.floor(h*masonry.length)]);
    for(let row=.08;row<rise-.025;row+=.065){
      g.fillStyle="#17132238"; g.fillRect(a+dx,b+d-row,w,.010);
    }
    for(let i=0;i<4;i++){
      const lit=grain(x,y,i)>.35, wx=a+dx+.062+i*.178, wy=b+d-rise+.068;
      if(lit){g.fillStyle="#ebad5c42";g.fillRect(wx-.025,wy-.032,.139,.14);}
      g.fillStyle=lit?"#ffdc96":"#221e2b";g.fillRect(wx,wy,.089,.072);
      g.fillStyle="#473638";g.fillRect(wx+.041,wy,.010,.072);
    }
    const rx=a+dx, ry=b-rise;
    g.strokeStyle="#bfb2a3a0";g.lineWidth=.021;g.strokeRect(rx+.022,ry+.022,w-.044,d-.044);
    g.fillStyle="#302a34";
    for(let i=0;i<9;i++)g.fillRect(rx+.06+grain(x,y,i)*.61,ry+.08+grain(y,x,i)*.49,.075,.012);
    box(g,rx+.11,ry+.30,.23,.14,.051,["#b4ac9f","#565156","#47434c"]);
    for(let i=0;i<4;i++){g.fillStyle="#5a565d";g.fillRect(rx+.14+i*.043,ry+.272,.021,.073);}
    if(h>.49){
      const tx=rx+.53,ty=ry+.34;
      g.fillStyle="#312b33";g.fillRect(tx-.083,ty,.166,.112);
      g.fillStyle="#736978";g.fillRect(tx-.083,ty-.13,.166,.14);
      g.beginPath();g.ellipse(tx,ty-.13,.083,.046,0,0,TAU);g.fillStyle="#a09591";g.fill();
      g.strokeStyle="#958789";g.lineWidth=.013;g.beginPath();g.moveTo(tx-.083,ty-.04);g.lineTo(tx+.083,ty-.04);g.stroke();
    }
  }
  function parkedCar(g, x, y, yaw, h) {
    g.save(); g.translate(x,y); g.rotate(yaw);
    g.fillStyle="#16151e";g.fillRect(-.077,-.13,.154,.29);
    g.fillStyle=h>.5?"#777b8a":"#8b5853";g.beginPath();g.roundRect(-.064,-.155,.128,.29,.039);g.fill();
    g.fillStyle="#282833";g.fillRect(-.051,-.070,.102,.051);g.fillRect(-.05,.061,.10,.037);
    g.fillStyle="#f8dbaf";g.fillRect(-.048,-.147,.026,.018);g.fillRect(.021,-.147,.026,.018);
    g.fillStyle="#c16862";g.fillRect(-.049,.109,.026,.016);g.fillRect(.022,.109,.026,.016);
    g.restore();
  }
  function utility(g, poles, c) {
    for(const [a,b] of poles){
      for(const offset of [-.11,0,.11]){
        g.beginPath();g.moveTo(a[0]+c*offset,a[1]-c*.27);
        g.quadraticCurveTo((a[0]+b[0])/2+c*offset,(a[1]+b[1])/2+c*.09,b[0]+c*offset,b[1]-c*.27);
        g.lineWidth=Math.max(.65,c*.018);g.strokeStyle="#211b27";g.stroke();
      }
      for(const [x,y] of [a,b]){
        g.strokeStyle="#403039";g.lineWidth=c*.052;g.beginPath();g.moveTo(x,y);g.lineTo(x,y-c*.29);g.stroke();
        g.strokeStyle="#957b68";g.lineWidth=c*.025;g.beginPath();g.moveTo(x-c*.14,y-c*.27);g.lineTo(x+c*.14,y-c*.27);g.stroke();
        for(const offset of [-.11,0,.11])disk(g,x+c*offset,y-c*.27,c*.026,"#b9a18c");
      }
    }
  }
  function background(canvas, grid, blocks, px, c) {
    const cached = terrain.get(canvas);
    if (cached && cached.blocks === blocks && cached.grid === grid) return cached.image;
    const image = document.createElement("canvas");
    image.width = image.height = canvas.width;
    const g = image.getContext("2d"), W = image.width;
    const occupied=new Set(blocks.map(([x,y])=>x*grid+y)), poles=[];
    const free=(x,y)=>x>=0&&x<grid&&y>=0&&y<grid&&!occupied.has(x*grid+y);
    const count=(k, vertical)=>Array.from({length:grid},(_,j)=>vertical ? free(k,j) : free(j,k)).filter(Boolean).length;
    const avenue=Array.from({length:grid},(_,i)=>i).reduce((best,i)=>count(i,true)>count(best,true)?i:best,Math.floor(grid/2));
    const cross=Array.from({length:grid},(_,i)=>i).reduce((best,i)=>count(i,false)>count(best,false)?i:best,Math.floor(grid/2));
    for (let x=0; x<grid; x++) for (let y=0; y<grid; y++) {
      const [a,b]=px(x,y), h=grain(x,y,0), open=free(x,y), vertical=x===avenue, horizontal=y===cross;
      g.save();g.translate(a,b);g.scale(c,c);
      g.fillStyle=open ? (h>.5?"#373641":"#3d3944") : "#57505a";
      g.fillRect(-.5,-.5,1.002,1.002);
      if(open&&(vertical||horizontal)){
        g.fillStyle="#2c2e3a";g.fillRect(-.5,-.5,1,1);
        if(!(vertical&&horizontal)){
          g.save();if(horizontal)g.rotate(TAU/4);
          g.fillStyle="#6e6264";g.fillRect(-.5,-.5,.105,1);g.fillRect(.395,-.5,.105,1);
          g.fillStyle="#b8a5a092";g.fillRect(-.397,-.5,.019,1);g.fillRect(.378,-.5,.019,1);
          g.fillStyle="#c7a35b";g.fillRect(-.024,-.5,.012,1);g.fillRect(.014,-.5,.012,1);
          g.restore();
          if(h>.69)parkedCar(g,vertical?.28:(h-.5)*.6,vertical?(h-.5)*.6:.28,horizontal?TAU/4:0,h);
          if(vertical&&y%4===1)poles.push([[a-.44*c,b+.28*c],[a+.44*c,b+.28*c]]);
        }
      }
      for(let j=0;j<29;j++){
        g.fillStyle=j%3?"#d3bdd115":"#100d1b2b";
        g.fillRect(grain(x,y,j)-.5,grain(y,x,j+1)-.5,.023,.010);
      }
      g.strokeStyle="#af9db117";g.lineWidth=.015;g.strokeRect(-.495,-.495,.99,.99);
      g.restore();
    }
    for (const [x,y] of [...blocks].sort((a,b)=>b[1]-a[1]||a[0]-b[0])) {
      const [a,b]=px(x,y);
      g.save();g.translate(a,b);g.scale(c,c);building(g,x,y,grain(x,y,2));g.restore();
    }
    utility(g,poles,c);
    const dusk=g.createLinearGradient(0,0,W,W);
    dusk.addColorStop(0,"#eb946a26");dusk.addColorStop(.51,"#8158700a");dusk.addColorStop(1,"#15152b59");
    g.fillStyle=dusk;g.fillRect(0,0,W,W);
    terrain.set(canvas, {grid, blocks, image});
    return image;
  }
  function aircraft(g, x, y, c, yaw, phase, color, landed) {
    g.save(); g.translate(x,y); g.rotate(yaw); g.scale(c,c);
    g.lineCap="round";
    for (const side of [-1,1]) {
      g.strokeStyle="#10131b";g.lineWidth=.042;
      g.beginPath();g.moveTo(side*.105,-.18);g.lineTo(side*.16,-.14);g.lineTo(side*.16,.19);g.lineTo(side*.12,.23);g.stroke();
      g.strokeStyle="#9e9ca8";g.lineWidth=.014;
      g.beginPath();g.moveTo(side*.16,-.13);g.lineTo(side*.16,.18);g.stroke();
    }
    for (const dx of [-.26,.26]) for (const dy of [-.23,.23]) {
      g.strokeStyle="#131722";g.lineWidth=.104;
      g.beginPath();g.moveTo(0,dy*.25);g.lineTo(dx,dy);g.stroke();
      g.strokeStyle="#69717f";g.lineWidth=.027;
      g.beginPath();g.moveTo(0,dy*.25-.013);g.lineTo(dx,dy-.013);g.stroke();
      disk(g,dx,dy,.118,"#cbd1ed33");
      g.strokeStyle="#dbd8f196";g.lineWidth=.011;
      g.beginPath();g.arc(dx,dy,.116,0,TAU);g.stroke();
      disk(g,dx,dy,.060,"#171b28");
      disk(g,dx,dy-.008,.048,"#838693");
      g.save(); g.translate(dx,dy); g.rotate(landed ? dx+dy : phase*Math.sign(dx*dy));
      face(g,"#d8dfeb",[-.110,-.013],[-.047,-.019],[.112,.008],[.063,.022]);
      g.restore();
      disk(g,dx,dy,.022,"#282b3e");
      disk(g,dx,dy+(dy<0?-.068:.066),.021,dy<0?"#f7efd2":dx<0?"#ff715e":"#95fac2");
    }
    g.beginPath();g.roundRect(-.069,-.237,.138,.12,.023);g.fillStyle="#171723";g.fill();
    disk(g,0,-.204,.042,"#888996");disk(g,0,-.205,.029,"#15273e");disk(g,-.010,-.215,.010,"#b3e9ff");
    g.beginPath();g.roundRect(-.122,-.178,.244,.35,.077);g.fillStyle=color;g.fill();
    g.strokeStyle="#131823";g.lineWidth=.020;g.stroke();
    g.beginPath();g.roundRect(-.077,-.129,.154,.237,.059);g.fillStyle="#252c3c";g.fill();
    g.fillStyle="#d9e4f2";g.fillRect(-.035,-.092,.07,.015);
    g.fillStyle="#808b99";
    for(let i=0;i<3;i++)g.fillRect(-.045,.020+i*.021,.09,.008);
    disk(g,0,.127,.018,"#e9f6fc");
    g.restore();
  }
  function draw(canvas, scene, frame, prev, paths, colors, fraction, now, radius, contact, pathLength = paths[0].length) {
    const g=canvas.getContext("2d"), W=canvas.width, c=W/scene.size;
    const px=(x,y)=>[(x+.5)*c,(scene.size-y-.5)*c];
    const u=fraction*fraction*(3-2*fraction);
    const project=(a,b)=>px(lerp(a[0],b[0],u),lerp(a[1],b[1],u));
    g.drawImage(background(canvas,scene.size,scene.static,px,c),0,0);
    scene.goals.forEach((p,i)=>{
      const [x,y]=px(...p), r=c*.26, tone=colors[i%colors.length];
      g.beginPath();g.arc(x,y,r,0,TAU);
      g.strokeStyle=tone;g.lineWidth=Math.max(1.5,c*.018);g.stroke();
      g.save();g.translate(x,y);g.scale(c,c);
      box(g,-.07,-.033,.14,.10,.027,["#697077","#33383e","#444951"]);
      g.restore();
    });
    frame.p.forEach((p,i)=>{
      const [x,y]=project(prev.p[i],p), color=colors[i%colors.length];
      if (!frame.r[i] && radius !== null) {
        const r=(radius+.5)*c;
        g.fillStyle=color+"13"; g.fillRect(x-r,y-r,2*r,2*r);
        g.strokeStyle=color+"80"; g.lineWidth=1; g.setLineDash([4,5]);
        g.strokeRect(x-r,y-r,2*r,2*r); g.setLineDash([]);
      }
      g.beginPath(); g.lineJoin="round";g.lineCap="round";
      for (let k=0;k<pathLength-1;k++) {
        const q=px(...paths[i][k]);
        if (k) g.lineTo(...q); else g.moveTo(...q);
      }
      g.lineTo(x,y);
      g.strokeStyle=color+"29";g.lineWidth=Math.max(4,c*.14);g.stroke();
      g.strokeStyle=color+"68";g.lineWidth=Math.max(2.5,c*.072);g.stroke();
      g.strokeStyle=color;g.lineWidth=1.3;g.stroke();
    });
    frame.d.forEach((p,i)=>{
      const from=prev.d[i] || p, [x,y]=project(from,p), yaw=moved(from,p) ? angle(from,p) : 0;
      g.save(); g.translate(x,y); g.rotate(yaw); g.scale(c,c);
      const flap=.09*Math.sin(now/95+i);
      g.fillStyle="#10191b99"; g.beginPath(); g.ellipse(.10,.16,.27,.095,0,0,TAU); g.fill();
      g.fillStyle="#e2d0b4"; g.beginPath();
      g.moveTo(0,-.19); g.lineTo(.075,-.02); g.lineTo(.36,.091+flap); g.lineTo(.13,.13);
      g.lineTo(0,.22); g.lineTo(-.13,.13); g.lineTo(-.36,.091+flap); g.lineTo(-.075,-.02); g.closePath(); g.fill();
      face(g,"#8f776e",[-.36,.091+flap],[-.08,.039],[-.13,.13]);
      face(g,"#8f776e",[.36,.091+flap],[.08,.039],[.13,.13]);
      g.restore();
    });
    frame.p.forEach((p,i)=>{
      const path=paths[i], [x,y]=project(prev.p[i],p), color=colors[i%colors.length];
      const yaw=turn(heading(path,pathLength-2),heading(path,pathLength-1),u);
      if (moved(p,frame.e[i]) || moved(prev.p[i],prev.e[i])) {
        const [a,b]=project(prev.e[i],frame.e[i]);
        g.strokeStyle=color; g.lineWidth=1.5; g.setLineDash([3,3]);
        g.beginPath(); g.moveTo(x,y); g.lineTo(a,b); g.stroke(); g.setLineDash([]);
        g.beginPath(); g.arc(a,b,Math.max(3,c*.10),0,TAU); g.stroke();
      }
      if (frame.hit?.[i]) {
        g.beginPath(); g.arc(x,y,c*(.37+.16*u),0,TAU);
        g.strokeStyle="#ff5e53"; g.lineWidth=2+3*(1-u); g.stroke();
      }
      const bob=frame.r[i]?0:(.045+.022*Math.sin(now/180+i*2))*c;
      g.save();g.translate(x+c*.10,y+c*.14);g.rotate(yaw);g.scale(1,.57);
      const shadow=g.createRadialGradient(0,0,0,0,0,c*.43);
      shadow.addColorStop(0,"#100b19b0");shadow.addColorStop(1,"#100b1900");
      disk(g,0,0,c*.43,shadow);g.restore();
      aircraft(g,x,y-bob,c,yaw,now/12,color,frame.r[i]);
      g.font=`bold ${Math.max(9,c*.24)}px system-ui`; g.textAlign="center"; g.textBaseline="top";
      g.strokeStyle="#152126"; g.lineWidth=3; g.strokeText(i+1,x,y+c*.34);
      g.fillStyle="#fff"; g.fillText(i+1,x,y+c*.34);
    });
    if (contact && !frame.hit) {
      g.strokeStyle=`rgba(255,94,83,${.85-.55*u})`; g.lineWidth=4; g.strokeRect(2,2,W-4,W-4);
    }
  }
  function telemetry(el, frame, step, limit, colors, timedOut) {
    const coord=p=>p.map(x=>Number.isInteger(x) ? x : x.toFixed(1)).join(", ");
    const left=Math.max(0,limit-step);
    el.innerHTML=frame.p.map((p,i)=>{
      const e=frame.e[i], error=Math.hypot(e[0]-p[0],e[1]-p[1]).toFixed(2);
      const state=frame.r[i] ? "En meta" : frame.hit?.[i] ? "Contacto" : timedOut ? "Tiempo agotado" : "En vuelo";
      return `<article style="--drone:${colors[i%colors.length]}"><header><b>Dron ${i+1}</b><small>${state}</small></header>
        <div>Real (${coord(p)}) · Est. (${coord(e)})</div><div>Error: ${error} celdas</div>
        <progress aria-label="Pasos restantes del dron ${i+1}" value="${left}" max="${limit}"></progress><small>${left}/${limit} pasos restantes</small></article>`;
    }).join("");
  }
  function enable3D(update, ready) {
    const select=document.getElementById("view"), button=document.getElementById("top");
    const notice=document.getElementById("flight-notice"), quality=document.getElementById("flight-quality");
    const camera=document.getElementById("flight-camera"), loading=document.getElementById("flight-loading");
    const environment=document.getElementById("flight-environment");
    const lighting=document.getElementById("flight-lighting");
    const lightingControl=document.getElementById("flight-lighting-control");
    const obstacles=document.getElementById("flight-obstacles");
    const osmAttribution=document.getElementById("flight-osm-attribution");
    const overtureAttribution=document.getElementById("flight-overture-attribution");
    const estimatedAttribution=document.getElementById("flight-estimated-attribution");
    const googleForm=document.getElementById("flight-google-config"), googleStatus=document.getElementById("flight-google-status");
    const googleCity=document.getElementById("flight-google-city"), googleInput=document.getElementById("flight-google-key");
    const googleClear=document.getElementById("flight-google-clear");
    const providerInput=document.getElementById("flight-google-provider");
    const stores={google:"vuelo-google-maps-key",ion:"vuelo-cesium-ion-token"};
    const providerStorage="vuelo-tiles-provider", urlKeys={}, enteredKeys={};
    let googleSetup=false, googleLoading=false;
    if(googleForm){
      const url=new URL(location.href);
      const hasCredential=url.searchParams.has("gkey")||url.searchParams.has("iontoken");
      for(const [provider,param] of [["google","gkey"],["ion","iontoken"]]){
        urlKeys[provider]=url.searchParams.get(param)?.trim()??"";
        url.searchParams.delete(param);
      }
      if(hasCredential){
        history.replaceState(history.state,"",url);
      }
      if(providerInput){
        let saved;
        try{saved=localStorage.getItem(providerStorage)||(localStorage.getItem(stores.google)?"google":"ion");}catch{}
        providerInput.value=urlKeys.ion?"ion":urlKeys.google?"google":saved==="google"?"google":"ion";
      }
    }
    const getProvider=()=>providerInput?.value==="ion"?"ion":"google";
    const getKey=(provider=getProvider())=>{
      if(urlKeys[provider]||enteredKeys[provider])return urlKeys[provider]||enteredKeys[provider];
      try{return localStorage.getItem(stores[provider])??"";}catch{return "";}
    };
    const setGoogleStatus=message=>{
      googleStatus.textContent=message;googleStatus.hidden=!message;
    };
    let environmentRequest, displayedEnvironment="urban";
    let failed=false, moduleRequest, pending=false, previousCamera="chase", environmentError=false;
    function loadingState(){
      const hasLighting=!failed&&select.value==="3d"&&["andean","hybrid"].includes(displayedEnvironment);
      if(lightingControl)lightingControl.hidden=!hasLighting;
      if(lighting)lighting.disabled=!hasLighting||Boolean(environmentRequest);
      if(loading)loading.hidden=(!pending&&!environmentRequest&&!googleLoading)||failed||select.value!=="3d";
      if(obstacles)obstacles.hidden=failed||select.value!=="3d"||displayedEnvironment==="urban";
      if(osmAttribution){
        osmAttribution.hidden=failed||select.value!=="3d"||!["salta","hybrid"].includes(displayedEnvironment);
        const estimated=window.Vuelo3D?.saltaEstimated?.();
        if(overtureAttribution)overtureAttribution.hidden=estimated!==false;
        if(estimatedAttribution)estimatedAttribution.hidden=!estimated;
      }
      if(googleForm){
        googleForm.hidden=failed||select.value!=="3d"||!googleSetup;
        googleStatus.hidden=googleForm.hidden||!googleStatus.textContent;
      }
    }
    function fallback(message) {
      if(failed)return;
      failed=true;
      select.querySelector('option[value="3d"]').disabled=true;
      if(select.value==="3d")select.value="flight";
      notice.textContent=message;notice.hidden=false;button.disabled=true;quality.disabled=true;
      if(camera)camera.disabled=true;
      if(environment)environment.disabled=true;
      loadingState();
      update();
    }
    const unavailable=()=>fallback("No se pudo mostrar Vuelo 3D. Mostrando Vuelo 2D.");
    function refresh() {
      update();
      const active=select.value==="3d" && !failed && window.Vuelo3D;
      if(active && ready()){
        const canvases=["cA","cB"].map(id=>document.getElementById(id));
        if(!canvases.every(window.Vuelo3D.available)){
          unavailable();return;
        }
        const suffix=canvases.every(window.Vuelo3D.supportsPostprocessing) ? "" : " (sin postprocesado)";
        quality.querySelector('option[value="high"]').textContent="Alta"+suffix;
        quality.querySelector('option[value="medium"]').textContent="Media"+suffix;
      }
      button.disabled=!active || !ready();
      quality.disabled=button.disabled;
      if(environment)environment.disabled=button.disabled;
      if(camera){
        camera.disabled=button.disabled;
        button.setAttribute("aria-pressed",String(camera.value==="top"));
      }
      loadingState();
    }
    function load3D(){
      if(select.value!=="3d"||moduleRequest)return;
      pending=true;loadingState();
      moduleRequest=import("./vuelo3d.js").then(()=>{
        refresh();
        if(["andean","hybrid"].includes(environment?.value))chooseEnvironment(environment.value);
        return window.Vuelo3D.loading();
      }).then(()=>{pending=false;loadingState();},()=>fallback("No se pudo cargar Vuelo 3D. Mostrando Vuelo 2D."));
    }
    select.onchange=()=>{refresh();load3D();};
    quality.onchange=refresh;
    if(lighting)lighting.onchange=refresh;
    function chooseEnvironment(name){
      if(environmentError){notice.hidden=true;environmentError=false;}
      const request=window.Vuelo3D.loadEnvironment(name,document.getElementById("cA"));
      environmentRequest=request;
      loadingState();
      request.then(()=>{
        if(environmentRequest!==request)return;
        environmentRequest=null;
        displayedEnvironment=name;
        refresh();
      },()=>{
        if(environmentRequest!==request)return;
        environmentRequest=null;
        displayedEnvironment="urban";
        environment.value="urban";
        const label=name==="hybrid"?"Salta híbrida":name==="salta"?"Salta (OpenStreetMap)":"Metrópolis andina";
        notice.textContent="No se pudo cargar "+label+". Mostrando Ciudad urbana.";
        notice.hidden=false;environmentError=true;
        refresh();
      });
    }
    function googleFallback(message){
      googleLoading=false;
      window.Vuelo3D.useGoogle(null);
      environment.value="andean";
      setGoogleStatus(message+" Mostrando Metrópolis andina.");
      chooseEnvironment("andean");
    }
    function chooseGoogle(){
      googleSetup=true;
      const provider=getProvider(), key=getKey(provider);
      if(!key){googleFallback(provider==="ion"?"Configurá un token de Cesium ion.":"Configurá una API key para cargar Google 3D Tiles.");return;}
      const city=googleCity.value, request=window.Vuelo3D.loadGoogle(key,provider);
      googleLoading=false;
      environmentRequest=request;
      setGoogleStatus("");
      loadingState();
      request.then(source=>{
        if(environmentRequest!==request)return;
        environmentRequest=null;googleLoading=true;
        displayedEnvironment="google";
        window.Vuelo3D.useGoogle(source,city);
        refresh();
      },error=>{
        if(environmentRequest!==request)return;
        const http=/^(Google Maps|Cesium ion): HTTP (\d+)$/.exec(error?.message);
        googleFallback(http?`${http[1]} rechazó la solicitud (HTTP ${http[2]}).`:"No se pudo cargar Google 3D Tiles.");
      });
    }
    if(environment)environment.onchange=()=>{
      const name=environment.value;
      if(name==="google"){chooseGoogle();return;}
      googleSetup=false;googleLoading=false;
      if(googleForm)window.Vuelo3D.useGoogle(null);
      chooseEnvironment(name);
    };
    if(googleForm){
      googleForm.onsubmit=event=>{
        event.preventDefault();
        const key=googleInput.value.trim(), provider=getProvider();
        googleInput.value="";
        if(key){
          delete urlKeys[provider];enteredKeys[provider]=key;
          try{localStorage.setItem(stores[provider],key);}catch{}
        }
        try{localStorage.setItem(providerStorage,provider);}catch{}
        environment.value="google";chooseGoogle();
      };
      googleCity.onchange=()=>{if(getKey()){environment.value="google";chooseGoogle();}};
      if(providerInput)providerInput.onchange=()=>{googleInput.value="";environment.value="google";chooseGoogle();};
      googleClear.onclick=()=>{
        const provider=getProvider();
        delete urlKeys[provider];delete enteredKeys[provider];googleInput.value="";
        try{localStorage.removeItem(stores[provider]);}catch{}
        googleFallback("Credencial borrada.");
      };
      document.addEventListener("flightgooglefailure",()=>{
        if(environment.value==="google"&&!environmentRequest)googleFallback("No se pudieron mostrar las teselas de Google Maps.");
      });
      document.addEventListener("flightgoogleready",()=>{googleLoading=false;loadingState();});
    }
    if(camera){
      camera.onchange=()=>{
        if(camera.value!=="top")previousCamera=camera.value;
        refresh();
      };
      button.onclick=()=>{
        if(camera.value==="top")camera.value=previousCamera;
        else {previousCamera=camera.value;camera.value="top";}
        refresh();
      };
    }
    document.addEventListener("flight3dfallback",unavailable);
    if(location.protocol==="file:"){
      fallback("Vuelo 3D requiere servir docs/ por HTTP: python -m http.server -d docs");
    }else{
      load3D();
    }
  }
  window.Vuelo={draw,telemetry,enable3D};
})();
