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
  function background(canvas, grid, blocks, px, c) {
    const cached = terrain.get(canvas);
    if (cached && cached.blocks === blocks && cached.grid === grid) return cached.image;
    const image = document.createElement("canvas");
    image.width = image.height = canvas.width;
    const g = image.getContext("2d"), W = image.width;
    g.fillStyle = "#243035"; g.fillRect(0, 0, W, W);
    for (let x=0; x<grid; x++) for (let y=0; y<grid; y++) {
      const [a,b] = px(x,y), h = (x*31 + y*17 + x*y*13) % 19;
      g.fillStyle = h < 5 ? "#394641" : h < 12 ? "#303c40" : "#344146";
      g.fillRect(a-c/2+.5,b-c/2+.5,c-1,c-1);
      g.fillStyle = "#cbd5d51c";
      for (let j=0;j<7;j++) g.fillRect(a-c/2+c*((h+j*13)%23)/23,b-c/2+c*((h+j*7)%21)/21,1.5,1);
      if (h % 4 === 0) {
        g.fillStyle = "#b5c7c33a";
        g.fillRect(a-c*.36,b-c*.34,c*.16,1); g.fillRect(a-c*.36,b-c*.34,1,c*.14);
      }
    }
    for (const p of blocks) {
      const [a,b] = px(...p), r=c*.36;
      g.fillStyle="#10161baa"; g.fillRect(a-r+c*.17,b-r+c*.21,2*r,2*r);
      g.fillStyle="#47535b"; g.fillRect(a-r,b-r+c*.13,2*r+c*.08,2*r);
      g.fillStyle="#798b94"; g.fillRect(a-r,b-r,2*r,2*r);
      g.fillStyle="#596b75"; g.fillRect(a-r+c*.045,b-r+c*.045,2*r-c*.09,2*r-c*.09);
      g.fillStyle="#34434b"; g.fillRect(a-c*.21,b-c*.19,c*.24,c*.13);
      g.fillStyle="#a2b0b5"; g.fillRect(a-c*.20,b-c*.20,c*.22,c*.055);
      g.fillStyle="#e2be6c"; g.fillRect(a+c*.17,b+c*.19,c*.11,1.5);
    }
    terrain.set(canvas, {grid, blocks, image});
    return image;
  }
  function aircraft(g, x, y, c, yaw, phase, color, landed) {
    g.save(); g.translate(x,y); g.rotate(yaw); g.scale(c,c);
    g.lineCap="round";
    g.strokeStyle="#121a21"; g.lineWidth=.10;
    for (const dx of [-.23,.23]) for (const dy of [-.22,.22]) {
      g.beginPath(); g.moveTo(0,0); g.lineTo(dx,dy); g.stroke();
      disk(g,dx,dy,.111,"#cee1e14a");
      g.save(); g.translate(dx,dy); g.rotate(landed ? dx+dy : phase*Math.sign(dx*dy));
      g.strokeStyle="#e5f1ee"; g.lineWidth=.026;
      g.beginPath(); g.moveTo(-.101,0); g.lineTo(.101,0); g.stroke(); g.restore();
      disk(g,dx,dy,.034,"#18262f");
    }
    g.fillStyle=color; g.beginPath(); g.roundRect(-.115,-.175,.23,.35,.078); g.fill();
    g.fillStyle="#152732"; g.beginPath(); g.roundRect(-.078,-.105,.156,.185,.035); g.fill();
    disk(g,0,-.139,.039,"#f1faff");
    disk(g,-.074,.115,.025,"#fd765b"); disk(g,.074,.115,.025,"#9dffce");
    g.restore();
  }
  function draw(canvas, scene, frame, prev, paths, colors, fraction, now, radius, contact, pathLength = paths[0].length) {
    const g=canvas.getContext("2d"), W=canvas.width, c=W/scene.size;
    const px=(x,y)=>[(x+.5)*c,(scene.size-y-.5)*c];
    const u=fraction*fraction*(3-2*fraction);
    const project=(a,b)=>px(lerp(a[0],b[0],u),lerp(a[1],b[1],u));
    g.drawImage(background(canvas,scene.size,scene.static,px,c),0,0);
    scene.goals.forEach((p,i)=>{
      const [x,y]=px(...p), r=c*.34;
      disk(g,x,y,r,"#1b2a30"); g.strokeStyle=colors[i%colors.length]; g.lineWidth=Math.max(2,c*.05); g.stroke();
      g.fillStyle="#e3edf0"; g.font=`bold ${Math.max(8,c*.33)}px system-ui`;
      g.textAlign="center"; g.textBaseline="middle"; g.fillText("H",x,y);
    });
    frame.p.forEach((p,i)=>{
      const [x,y]=project(prev.p[i],p), color=colors[i%colors.length];
      if (!frame.r[i] && radius !== null) {
        const r=(radius+.5)*c;
        g.fillStyle=color+"13"; g.fillRect(x-r,y-r,2*r,2*r);
        g.strokeStyle=color+"80"; g.lineWidth=1; g.setLineDash([4,5]);
        g.strokeRect(x-r,y-r,2*r,2*r); g.setLineDash([]);
      }
      g.beginPath(); g.strokeStyle=color+"b8"; g.lineWidth=2;
      for (let k=0;k<pathLength-1;k++) {
        const q=px(...paths[i][k]);
        if (k) g.lineTo(...q); else g.moveTo(...q);
      }
      g.lineTo(x,y); g.stroke();
    });
    frame.d.forEach((p,i)=>{
      const from=prev.d[i] || p, [x,y]=project(from,p), yaw=moved(from,p) ? angle(from,p) : 0;
      g.save(); g.translate(x,y); g.rotate(yaw); g.scale(c,c);
      const flap=.09*Math.sin(now/95+i);
      g.fillStyle="#10191b99"; g.beginPath(); g.ellipse(.10,.16,.27,.095,0,0,TAU); g.fill();
      g.fillStyle="#e2e0cb"; g.beginPath();
      g.moveTo(0,-.19); g.lineTo(.075,-.02); g.lineTo(.36,.091+flap); g.lineTo(.13,.13);
      g.lineTo(0,.22); g.lineTo(-.13,.13); g.lineTo(-.36,.091+flap); g.lineTo(-.075,-.02); g.closePath(); g.fill();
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
      g.fillStyle="#111d24a8"; g.beginPath(); g.ellipse(x+c*.11,y+c*.17,c*.30,c*.18,yaw,0,TAU); g.fill();
      aircraft(g,x,y,c,yaw,now/12,color,frame.r[i]);
      g.font=`bold ${Math.max(9,c*.24)}px system-ui`; g.textAlign="center"; g.textBaseline="top";
      g.strokeStyle="#152126"; g.lineWidth=3; g.strokeText(i+1,x,y+c*.34);
      g.fillStyle="#fff"; g.fillText(i+1,x,y+c*.34);
    });
    g.font="600 12px system-ui"; g.textAlign="left"; g.textBaseline="middle";
    g.fillStyle="#162329ee"; g.fillRect(10,10,contact ? 215 : 160,25);
    g.fillStyle=contact ? "#ff9a91" : "#c2e6df";
    g.fillText(contact ? "CONTACTO REGISTRADO" : "VISTA CENITAL · SIM",19,23);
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
  window.Vuelo={draw,telemetry};
})();
