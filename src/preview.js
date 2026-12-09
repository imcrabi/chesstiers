'use strict';
const tiers=globalThis.ChessTiersDistributions.TIERS,crests=globalThis.ChessTiersCrests;
const select=document.getElementById('tier');
const groups=[document.createElement('optgroup'),document.createElement('optgroup')];groups[0].label='Main-tier promotions · 5';groups[1].label='Sub-tier promotions · 12';groups.forEach(g=>select.append(g));
for(let i=16;i>=0;i--){const option=document.createElement('option');option.value=String(i);option.textContent=`${tiers[i+1].label} → ${tiers[i].label}`;groups[tiers[i+1].mainTier===tiers[i].mainTier?1:0].append(option);}select.value='14';
function describe(){const i=Number(select.value),sub=tiers[i+1].mainTier===tiers[i].mainTier;document.getElementById('motion-info').textContent=sub?'PRECISION / 3.28 s · same crest, new step':'ASCENSION / 4.32 s · new crest, new identity';}select.addEventListener('change',describe);describe();
const gallery=document.getElementById('gallery');if(gallery){for(let g=0;g<6;g++){const section=document.createElement('section');const main=tiers[g*3+1];section.style.setProperty('--crest',main.color);section.innerHTML=`<div class="ct-gallery-main">${crests.svg(main)}<div><b>Tier ${g}</b><small>${crests.name(main)}</small></div></div><div class="ct-gallery-variants">${[tiers[g*3+2],main,tiers[g*3]].map(t=>`<div>${crests.svg(t)}<span>${t.label}</span></div>`).join('')}</div>`;gallery.append(section);}}
async function replay(sound=false){const i=Number(select.value),promotion=globalThis.ChessTiersPromotion; if(sound)await Promise.race([promotion.prepareAudio(),new Promise(r=>setTimeout(r,1200))]); promotion.show({before:tiers[i+1],after:tiers[i]},true,sound);}
document.getElementById('replay').addEventListener('click',()=>replay(document.getElementById('sound')?.checked));
