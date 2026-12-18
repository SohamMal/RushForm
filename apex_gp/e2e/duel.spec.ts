import { expect, test, type WebSocketRoute } from '@playwright/test';

// Skipped: src/ui/duelLobby.ts is not wired into main.ts, so ?duel= opens nothing. Remove when the duel is back.
test.skip('two drivers share a grid, exchange poses, finish and swap grid slots', async ({browser,baseURL})=>{
  test.setTimeout(180000);
  const context=await browser.newContext({baseURL,viewport:{width:800,height:540}});
  context.setDefaultTimeout(60000);
  // Exercise both game loops without rasterizing two circuits on the software GPU.
  await context.addInitScript(()=>{
    const gl=WebGL2RenderingContext.prototype;
    gl.drawElements=gl.drawArrays=gl.drawElementsInstanced=gl.drawArraysInstanced=()=>{};
  });
  if(!process.env.DUEL_LOCAL) await context.route('http://127.0.0.1:*/**', async route=>{
    const path=new URL(route.request().url()).pathname;
    await route.fulfill({path:'dist'+(path==='/'?'/index.html':path)});
  });
  // Optional in-process RTC test double for environments without UDP sockets.
  if(process.env.DUEL_SIMULATE_RTC) await context.addInitScript(()=>{
    class Wire {
      bus=new BroadcastChannel('test-duel-wire');
      readyState='open'; bufferedAmount=0;
      onopen=()=>{}; onmessage=(event:MessageEvent)=>{void event;};
      constructor(){this.bus.onmessage=e=>this.onmessage(e);}
      send(message:string){this.bus.postMessage(message);}
    }
    class Peer {
      iceGatheringState='complete'; connectionState='new'; localDescription:unknown;
      channel=new Wire(); events=new BroadcastChannel('test-duel-open');
      ondatachannel=(e:{channel:Wire})=>{void e;};
      constructor(){this.events.onmessage=()=>this.channel.onopen();}
      createDataChannel(){return this.channel;}
      createOffer(){return {type:'offer',sdp:'a=candidate:test'};}
      createAnswer(){return {type:'answer',sdp:'a=candidate:test'};}
      setLocalDescription(description:unknown){this.localDescription=description;}
      setRemoteDescription(description:{type:string}){
        if(description.type==='offer')this.ondatachannel({channel:this.channel});
        else {this.events.postMessage('open');setTimeout(()=>this.channel.onopen(),20);}
      }
      close(){this.events.close();this.channel.bus.close();}
    }
    Object.defineProperty(window,'RTCPeerConnection',{value:Peer});
  });
  const peers=new Map<string,WebSocketRoute>();
  await context.routeWebSocket(/peerjs/,socket=>{
    const id=new URL(socket.url()).searchParams.get('id')!;
    peers.set(id,socket);socket.send(JSON.stringify({type:'OPEN'}));
    socket.onMessage(raw=>{
      const message=JSON.parse(String(raw));
      if(process.env.DEBUG_DUEL && message.dst)console.log(message.type,peers.has(message.dst));
      if(message.dst)peers.get(message.dst)?.send(JSON.stringify({...message,src:id}));
    });
  });
  const host=await context.newPage(), guest=await context.newPage();
  if(process.env.DEBUG_DUEL){
    for(const page of [host,guest]){
      page.on('pageerror',error=>console.error(error.message));
      page.on('console',msg=>{if(msg.type()==='error') console.error(msg.text());});
    }
  }
  await host.goto('/?duel=new&quality=low'+(process.env.DUEL_LOCAL?'&transport=local':''));
  await host.getByLabel('Driver name').fill('Soham');
  await host.getByLabel('Laps').selectOption('1');
  await host.getByRole('button',{name:'Create room'}).click();
  const invite=await host.getByLabel('Race invite').inputValue({timeout:60000});
  await guest.goto(invite);
  await guest.getByLabel('Driver name').fill('Mira');
  await guest.locator('select[name=team]').selectOption('2');
  await guest.getByRole('button',{name:'Join race'}).click({noWaitAfter:true});
  await expect(host.locator('[data-rival]')).toHaveText('Mira · SOLARIS',{timeout:60000});
  await expect(guest.locator('[data-rival]')).toHaveText('Soham · APEX GP');
  const start=async()=>{
    await guest.locator('[data-ready]').click();await host.locator('[data-ready]').click();
    await expect(host.locator('.duel-hud')).toContainText('/2',{timeout:20000});
    await expect(guest.locator('.duel-hud')).toContainText('/2',{timeout:20000});
  };
  await start();
  const gridSide=()=>host.evaluate(()=> (window as unknown as {__apex:{sim:{lateral:number}}}).__apex.sim.lateral);
  const first=await gridSide();
  await expect(host.locator('.duel-tag')).toContainText('Mira');
  // Move through each timing gate on both devices using the game's existing simulation hook.
  for(const page of [host,guest]){
    await page.evaluate(async()=>{
      const {sim}= (window as unknown as {__apex:{sim:{timing:{gates:number[]};placeAt:(s:number,l:number,reset:boolean)=>void}}}).__apex;
      for(const g of [...sim.timing.gates,0]){
        for(const s of [g-3,g+3]){
          sim.placeAt(s,0,true);
          // Wait for several rendered frames so the 20 Hz sender observes each side of the gate.
          for(let frame=0;frame<12;frame++) await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
          await new Promise(resolve=>setTimeout(resolve,300));
        }
      }
    });
  }
  await expect(host.locator('.duel-panel h2')).toContainText('wins by',{timeout:15000});
  await expect(guest.locator('.duel-panel h2')).toHaveText(await host.locator('.duel-panel h2').innerText());
  await start();
  expect(first*await gridSide()).toBeLessThan(0);
  await context.close();
});

