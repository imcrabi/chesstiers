"""Offline promotion integration and preview smoke tests."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re
root=Path(__file__).resolve().parents[1]
html='''<html><body><a data-user-activity-key="profile" href="/member/alice">alice</a><div class="player-tagline"><a href="/member/alice">alice</a><span class="user-tagline-rating">490</span></div><span class="time-selector-icon rapid"></span></body></html>'''
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    p=b.new_page(viewport={'width':1280,'height':800});errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_content(html)
    p.evaluate("window.fixtureLocation=new URL('https://www.chess.com/game/live/123456');window.fixtureStorage=new Map()")
    p.evaluate('''window.after=false;window.force=0;window.chrome={runtime:{lastError:null,sendMessage(m,cb){if(m.forceRefresh)force++;setTimeout(()=>cb({ok:true,fetchedAt:Date.now(),stats:{chess_rapid:{last:{rating:after?500:490,rd:50,date:Math.floor(Date.now()/1000)},record:{win:after?21:20,loss:20}}}}),20)}},storage:{sync:{get(d,cb){cb({...d,calcMode:'single',datasetId:'prd_v0_4_approx',includeDaily:false})}},onChanged:{addListener(){}}}};''')
    p.add_style_tag(path=root/'src/content.css')
    for name in ['distributions.js','ars.js','promotion.js','content.js']:
        source=(root/'src'/name).read_text()
        if name=='content.js':source=source.replace('  "use strict";', '  "use strict"; const location=window.fixtureLocation; const sessionStorage={getItem:k=>fixtureStorage.get(k),setItem:(k,v)=>fixtureStorage.set(k,v)};',1)
        p.add_script_tag(content=source)
    p.wait_for_function('force===1 && document.querySelector(".ct-badge")?.textContent.includes("5+")')
    p.wait_for_timeout(150)
    p.evaluate('''after=true;document.body.insertAdjacentHTML('beforeend','<div class="game-over-stat-card-component game-over-stat-card-rating"><span class="game-over-stat-card-value">500</span><span class="game-over-stat-card-delta">+10</span></div>')''')
    p.wait_for_selector('.ct-reveal');p.wait_for_selector('.ct-promoted');assert p.locator('.ct-reveal-new').inner_text()=='4-';assert p.locator('.ct-reveal-old').inner_text()=='5+';assert p.locator('.ct-promoted .ct-inline-tier-label').all_text_contents()==['5+','4-'];assert p.locator('.ct-promoted .ct-inline-tier > .ct-badge-icon svg').count()==2;assert p.locator('.game-over-stat-card-value + .ct-badge').get_attribute('data-tier')=='4-'
    p.wait_for_timeout(6400);assert p.locator('.ct-reveal-new').evaluate('e=>getComputedStyle(e).opacity')=='1'
    p.keyboard.press('Escape');assert p.locator('.ct-reveal').count()==0
    p.wait_for_timeout(2200);assert p.locator('.ct-reveal').count()==0
    assert p.evaluate('force')==2
    assert not errors,errors
    # The preview is independent of game history and is explicitly labelled.
    p=b.new_page();p.on('pageerror',lambda e:errors.append(str(e)));p.set_content(re.sub(r'<script src="[^"]+"></script>','',(root/'src/preview.html').read_text()));p.add_style_tag(path=root/'src/content.css')
    for name in ['distributions.js','promotion.js','preview.js']:p.add_script_tag(path=root/'src'/name)
    p.locator('#sound').uncheck();p.locator('#replay').click();p.wait_for_selector('.ct-reveal');assert 'PREVIEW' in p.locator('.ct-reveal-score').inner_text();p.keyboard.press('Escape');p.locator('#replay').click();assert p.locator('.ct-reveal').count()==1
    p.emulate_media(reduced_motion='reduce');assert p.locator('.ct-reveal-new').evaluate('e=>getComputedStyle(e).animationName')=='none'
    assert not errors,errors
    print('PASS: fixed rules, fresh pre/post game ARS, correct post-game badge, cinematic reveal, keyboard dismiss, deduplication, preview and reduced motion')
    b.close()
