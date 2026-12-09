/* Chess Tiers / FORM — original vector identity and motion system. */
(() => {
  'use strict';
  const NS='http://www.w3.org/2000/svg', clamp=(x)=>Math.max(0,Math.min(1,x)), mix=(a,b,t)=>a+(b-a)*t;
  const ease=t=>1-Math.pow(1-clamp(t),3), smooth=t=>{t=clamp(t);return t*t*(3-2*t)}, seg=(t,a,b)=>clamp((t-a)/(b-a));
  const C=[80,76,80,76,80,76,80,76];
  // Six four-vertex modules, with consistent point order for morphing.
  // 0 crown / 1 queen / 2 rook / 3 bishop / 4 gate / 5 pawn.
  const shapes=[
    [[22,43,48,61,64,101,42,101],[48,61,80,21,80,55,64,101],[80,21,112,61,96,101,80,55],[112,61,138,43,118,101,96,101],[42,109,118,109,108,120,52,120],[68,7,80,0,92,7,80,14]],
    [[80,16,96,49,80,67,64,49],[16,57,48,48,68,70,48,88],[144,57,112,48,92,70,112,88],[48,88,80,77,112,88,80,119],[68,67,80,55,92,67,80,79],[80,119,91,126,80,133,69,126]],
    [[28,30,49,30,49,60,28,60],[60,30,100,30,100,60,60,60],[111,30,132,30,132,60,111,60],[28,67,132,67,115,83,45,83],[51,89,109,89,115,111,45,111],[39,117,121,117,121,129,39,129]],
    [[80,17,107,44,88,64,61,37],[53,45,79,72,60,91,37,65],[97,72,117,52,126,80,107,102],[60,91,97,72,107,102,53,102],[42,109,118,109,108,122,52,122],C],
    [[29,28,77,28,61,44,45,44],[29,28,45,44,45,101,29,117],[83,28,131,28,115,44,99,44],[131,28,131,117,115,101,115,44],[29,117,45,101,115,101,131,117],[80,49,99,69,80,89,61,69]],
    [[80,25,104,49,80,73,56,49],[64,79,96,79,105,104,55,104],[55,110,105,110,119,123,41,123],C,C,C]
  ];
  const names=['CROWN','SOVEREIGN','BASTION','DIAGONAL','GATE','ORIGIN'];
  const colors=['#DBAD43','#AD80EA','#548DDE','#39AF91','#B08B6C','#939AA6'];
  const parts=t=>shapes[Number(String(t.label)[0])];
  const tierName=t=>names[Number(String(t.label)[0])];
  const steps=t=>t.label.endsWith('+')?3:t.label.endsWith('-')?1:2;
  const pts=p=>p.map((v,i)=>i%2?' '+v.toFixed(2):v.toFixed(2)).join(',');
  function svg(t,{mono=false}={}){
    const color=mono?'currentColor':t.color||colors[Number(String(t.label)[0])];
    return `<svg xmlns="${NS}" viewBox="0 -5 160 165" fill="${color}" aria-hidden="true"><g>${parts(t).map(p=>`<polygon points="${pts(p)}"/>`).join('')}</g><g>${[0,1,2].map(i=>`<rect x="${61+i*14}" y="146" width="10" height="5" rx="1" opacity="${i<steps(t)?1:.13}"/>`).join('')}</g></svg>`;
  }
  globalThis.ChessTiersCrests=Object.freeze({svg,name:tierName,parts,steps});
  let dismissCurrent=null;
  // Preload the packaged tracks and unlock Web Audio on real user interaction.
  // No remote media, no repeated playback on late API results, no autoplay workaround.
  const audioFiles={main:'ascension.mp3',sub:'precision.mp3'};
  let audioContext=null, audioLoading=null;
  const audioBuffers=new Map();
  function audioUrl(file){
    return globalThis.ChessTiersAudioUrls?.[file] || globalThis.chrome?.runtime?.getURL?.('assets/audio/'+file) || new URL('../assets/audio/'+file,document.baseURI).href;
  }
  function prepareAudio(){
    try {
      const AC=globalThis.AudioContext||globalThis.webkitAudioContext;
      if(!AC)return Promise.resolve();
      if(!audioContext||audioContext.state==='closed')audioContext=new AC();
      const ac=audioContext;
      const resumed=ac.resume().catch(()=>{});
      if(!audioLoading)audioLoading=Promise.all(Object.entries(audioFiles).map(async ([kind,file])=>{
        try{
          const response=await fetch(audioUrl(file));
          if(!response.ok)return;
          audioBuffers.set(kind,await ac.decodeAudioData(await response.arrayBuffer()));
        }catch(_){}
      }));
      return Promise.all([resumed,audioLoading]);
    }catch(_){return Promise.resolve();}
  }
  function playSound(subTier,started){
    let stopped=false,source=null;
    function begin(){
      if(stopped||!audioContext||audioContext.state!=='running')return;
      const buffer=audioBuffers.get(subTier?'sub':'main');
      const offset=Math.max(0,(performance.now()-started)/1000);
      if(!buffer||offset>.35||offset>=buffer.duration)return;
      try{
        source=audioContext.createBufferSource();source.buffer=buffer;
        const gain=audioContext.createGain();gain.gain.value=.75;
        source.connect(gain);gain.connect(audioContext.destination);
        source.onended=()=>{try{source.disconnect();gain.disconnect();}catch(_){}};
        source.start(0,offset);
      }catch(_){}
    }
    if(audioBuffers.has(subTier?'sub':'main'))begin();
    else if(audioLoading)audioLoading.then(begin).catch(()=>{});
    return ()=>{stopped=true;try{source?.stop();}catch(_){}};
  }
  function show(diff,preview=false,sound=false){
    if(!diff?.before||!diff?.after||typeof document==='undefined'||document.querySelector('.ct-reveal'))return;
    const before=diff.before,after=diff.after,reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const subTier = before.mainTier===after.mainTier && before.label!==after.label;
    const duration = subTier ? 3.28 : 4.32;
    const overline = diff.projected ? 'PROJECTED PROMOTION' : subTier ? 'SUB-TIER ASCENDED' : 'RANK PROMOTED';
    const oldLine = subTier ? 'CURRENT STEP' : 'CURRENT TIER';
    const stageName = subTier ? tierName(after)+' / REFINED' : tierName(after);
    const headerMeta = preview ? (subTier ? 'SUB-TIER MOTION STUDY' : 'MOTION STUDY') : diff.projected ? 'ARS 2.2 / API SYNC PENDING' : 'ARS 2.2 / PRD 0.6';
    const root=document.createElement('div');root.className='ct-reveal ct-form'+(subTier?' ct-form-subtier':'');root.setAttribute('role','dialog');root.setAttribute('aria-label',preview?(subTier?'Sub-tier promotion animation preview':'Promotion animation preview'):(subTier?'ARS sub-tier promotion':'ARS tier promotion'));root.setAttribute('aria-modal','true');
    root.style.setProperty('--ct-old',before.color);root.style.setProperty('--ct-new',after.color);root.style.setProperty('--ct-duration',duration+'s');
    root.innerHTML=`<div class="ct-form-aura" aria-hidden="true"></div><div class="ct-form-grid" aria-hidden="true"></div><header class="ct-form-header"><b>CT<span> / </span>FORM</b><span>${headerMeta}</span></header><div class="ct-form-word ct-word-next" aria-hidden="true">NEXT</div><div class="ct-form-word ct-word-move" aria-hidden="true">MOVE</div><div class="ct-form-subline" aria-hidden="true"></div><div class="ct-form-subring" aria-hidden="true"></div><div class="ct-form-sweep" aria-hidden="true"></div><div class="ct-form-center"><div class="ct-form-mark">${svg(before)}</div><div class="ct-form-oldline">${oldLine} <strong></strong></div></div><section class="ct-reveal-stage"><div class="ct-form-overline"><span></span> ${overline} <span></span></div><div class="ct-form-lockup"><div class="ct-form-finalmark">${svg(after)}</div><div class="ct-form-rank"><div class="ct-reveal-new"></div><div class="ct-form-name"></div></div></div><div class="ct-form-details"><div class="ct-reveal-transition"><span></span><b>→</b><span></span></div><div class="ct-reveal-score"></div></div><button class="ct-reveal-close" type="button">Continue <span>↵</span></button></section><span class="ct-reveal-old" hidden></span><button class="ct-reveal-skip" type="button">Skip <span>Esc</span></button><div class="ct-form-footer"><span>CHESS TIERS</span><div><i></i></div><span>${subTier?'IDENTITY / 01B':'IDENTITY / 01'}</span></div>`;
    root.querySelector('.ct-reveal-old').textContent=before.label;root.querySelector('.ct-form-oldline strong').textContent=before.label;root.querySelector('.ct-reveal-new').textContent=after.label;root.querySelector('.ct-form-name').textContent=stageName;
    const r=root.querySelectorAll('.ct-reveal-transition span');r[0].textContent=before.label;r[1].textContent=after.label;
    root.querySelector('.ct-reveal-score').textContent=preview?'PREVIEW · NO RATING CHANGE':`${diff.projected?'EST. CT RATING':'CT RATING'} ${Math.round(diff.beforeCT)} → ${Math.round(diff.afterCT)}${diff.projected?' · API PENDING':''}`;
    const old=parts(before),next=parts(after),moving=root.querySelector('.ct-form-mark'),polys=[...moving.querySelectorAll('polygon')],pips=[...moving.querySelectorAll('rect')];
    const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));const a=rgb(before.color),b=rgb(after.color);
    const previous=document.activeElement,skip=root.querySelector('.ct-reveal-skip'),go=root.querySelector('.ct-reveal-close');let raf,timeout,closed=false,finished=false,stopAudio=null;
    function finish(){if(finished||closed)return;finished=true;cancelAnimationFrame(raf);root.classList.add('ct-cinema-finished');go.focus({preventScroll:true});}
    function close(){if(closed)return;closed=true;cancelAnimationFrame(raf);clearTimeout(timeout);stopAudio?.();root.remove();document.removeEventListener('keydown',key,true);reduced.removeEventListener?.('change',motion);dismissCurrent=null;if(previous?.isConnected)previous.focus({preventScroll:true});}
    function key(e){if(e.key==='Escape'||e.key==='Enter'){e.preventDefault();e.stopPropagation();close();}else if(e.key==='Tab'){e.preventDefault();(finished&&document.activeElement===skip?go:skip).focus({preventScroll:true});}}
    function motion(){if(reduced.matches){stopAudio?.();finish();}}
    dismissCurrent=close;skip.addEventListener('click',close);go.addEventListener('click',close);document.body.append(root);skip.focus({preventScroll:true});document.addEventListener('keydown',key,true);reduced.addEventListener?.('change',motion);
    const start=performance.now();
    function frame(now){if(closed||finished)return;const t=(now-start)/1000;
      if(subTier){
        const m=smooth(seg(t,0.82,1.78));
        polys.forEach((p,i)=>p.setAttribute('points',pts(old[i].map((v,j)=>mix(v,next[i][j],m)))));
        moving.querySelector('svg').setAttribute('fill',`rgb(${a.map((v,i)=>Math.round(mix(v,b[i],m))).join(',')})`);
        pips.forEach((p,i)=>p.setAttribute('opacity',String(mix(i<steps(before)?1:.13,i<steps(after)?1:.13,m))));
      } else {
        const m=smooth(seg(t,1.44,2.16)), scatter=Math.sin(Math.PI*seg(t,1.13,2.16));
        polys.forEach((p,i)=>{const ang=i*Math.PI/3-Math.PI/2;const dx=Math.cos(ang)*scatter*39,dy=Math.sin(ang)*scatter*39;p.setAttribute('points',pts(old[i].map((v,j)=>mix(v,next[i][j],m)+(j%2?dy:dx))));});
        moving.querySelector('svg').setAttribute('fill',`rgb(${a.map((v,i)=>Math.round(mix(v,b[i],m))).join(',')})`);
        pips.forEach((p,i)=>p.setAttribute('opacity',String(mix(i<steps(before)?1:.13,i<steps(after)?1:.13,m))));
      }
      if(t>=duration)finish();else raf=requestAnimationFrame(frame);
    }
    if(reduced.matches)finish();else{if(sound)stopAudio=playSound(subTier,start);raf=requestAnimationFrame(frame);}timeout=setTimeout(close,18000);
  }
  globalThis.ChessTiersPromotion=Object.freeze({show,prepareAudio,dismiss(){dismissCurrent?.();}});
})();
