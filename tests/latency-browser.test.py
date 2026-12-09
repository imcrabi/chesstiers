"""Offline regression: instant projected promotion with lagging PubAPI."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[1]
html='''<a data-user-activity-key="profile" href="/member/alice">alice</a><div class="player-tagline"><a href="/member/alice">alice</a><span class="user-tagline-rating">490</span></div><span class="time-selector-icon rapid"></span>'''
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    for scenario in ("sync","chain","mismatch"):
        chain=scenario=="chain"
        p=b.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.set_content(html)
        p.evaluate('''window.fixtureLocation=new URL('https://www.chess.com/game/live/123456');window.fixtureStorage=new Map();window.apiRating=490;window.apiCount=20;window.force=0;window.chrome={runtime:{lastError:null,sendMessage(m,cb){if(m.forceRefresh)force++;setTimeout(()=>cb({ok:true,fetchedAt:Date.now(),stats:{chess_rapid:{last:{rating:apiRating,rd:50,date:Math.floor(Date.now()/1000)},record:{win:apiCount,loss:20}}}}),20)}},storage:{sync:{get(d,cb){cb({...d,promotionSound:false})}},onChanged:{addListener(){}}}};''')
        p.add_style_tag(path=root/'src/content.css')
        for name in ['distributions.js','ars.js','promotion.js','content.js']:
            source=(root/'src'/name).read_text()
            if name=='content.js':source=source.replace('  "use strict";', '  "use strict"; const location=window.fixtureLocation; const sessionStorage={getItem:k=>fixtureStorage.get(k),setItem:(k,v)=>fixtureStorage.set(k,v)};',1)
            p.add_script_tag(content=source)
        p.wait_for_function('force===1 && document.querySelector(".ct-badge")?.textContent.includes("5+")')
        p.wait_for_timeout(150)
        p.evaluate('''window.finish=(r,d)=>document.body.insertAdjacentHTML('beforeend',`<div class="game-over-stat-card-component game-over-stat-card-rating"><span class="game-over-stat-card-value">${r}</span><span class="game-over-stat-card-delta">+${d}</span></div>`);finish(500,10)''')
        p.wait_for_selector('.ct-reveal',timeout=1500)
        assert 'PROJECTED PROMOTION' in p.locator('.ct-form-overline').inner_text()
        assert p.locator('.ct-reveal-new').inner_text()=='4-'
        p.wait_for_selector('.ct-projected')
        assert 'API sync pending' in p.locator('.ct-projected').inner_text()
        p.wait_for_function('document.querySelector(".game-over-stat-card-value + .ct-badge")?.textContent.includes("~4-")')
        if scenario!='mismatch':p.keyboard.press('Escape')
        if scenario=='mismatch':
            p.evaluate('apiRating=494;apiCount=21')
            p.wait_for_function('document.querySelector(".ct-change-pill")?.textContent.includes("API synced")',timeout=8000)
            assert p.locator('.ct-reveal').count()==0
            p.wait_for_function('document.querySelector(".game-over-stat-card-value + .ct-badge")?.getAttribute("data-tier")=="5+"')
        elif not chain:
            p.evaluate('apiRating=500;apiCount=21')
            p.wait_for_selector('.ct-promoted',timeout=8000)
            assert p.locator('.ct-reveal').count()==0
            assert 'Promoted' in p.locator('.ct-promoted').inner_text()
            p.wait_for_function('document.querySelector(".game-over-stat-card-value + .ct-badge")?.textContent.includes("4-") && !document.querySelector(".game-over-stat-card-value + .ct-badge")?.textContent.includes("~")')
        else:
            p.evaluate("fixtureLocation.pathname='/game/live/123457';document.querySelector('.game-over-stat-card-component').remove();document.querySelector('.user-tagline-rating').textContent='500'")
            p.wait_for_timeout(750)
            p.evaluate('finish(600,100)')
            p.wait_for_selector('.ct-reveal',timeout=1500)
            assert p.locator('.ct-reveal-new').inner_text()=='4'
            assert 'PROJECTED PROMOTION' in p.locator('.ct-form-overline').inner_text()
            p.keyboard.press('Escape')
            p.evaluate('apiRating=600;apiCount=22')
            p.wait_for_function('document.querySelector(".ct-change-pill")?.textContent.includes("API synced")',timeout=8000)
            assert p.locator('.ct-reveal').count()==0
        assert not errors,errors
        p.close()
    b.close()
    print('PASS: instant stale-API promotion, pending badge, API reconciliation, no duplicate reveal, consecutive-game projection chain, disagreement correction')
