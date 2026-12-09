"""Offline regression for provisional badges and mode diagnostics."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root = Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM', '/usr/bin/chromium'), args=['--no-sandbox'])
    page = browser.new_page(viewport={'width':390,'height':760})
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.set_content('<main><section class="profile-card"><div class="profile-header"><h1 class="profile-card-username">testplayer</h1></div></section></main>')
    page.evaluate('''window.fixtureLocation=new URL('https://www.chess.com/member/testplayer');window.settingsListener=null;
    window.chrome={runtime:{lastError:null,sendMessage(msg,cb){const now=Math.floor(Date.now()/1000);cb({ok:true,stats:{chess_rapid:{last:{rating:1255,rd:155,date:now},record:{win:30,loss:30}},chess_blitz:{last:{rating:1130,rd:250,date:now},record:{win:40}},chess_bullet:{last:{rating:1158,rd:80,date:now-95*86400},record:{win:40}},chess_daily:{last:{rating:610,rd:85,date:now},record:{win:5}}}})}},storage:{sync:{get(defaults,cb){cb({...defaults,hideOriginalRating:false})}},onChanged:{addListener(fn){window.settingsListener=fn}}}}''')
    page.add_style_tag(path=root/'src/content.css')
    for js in ['distributions.js','ars.js','promotion.js','content.js']:
        source=(root/'src'/js).read_text()
        if js=='content.js':source=source.replace('  "use strict";','  "use strict"; const location=window.fixtureLocation;',1)
        page.add_script_tag(content=source)
    page.wait_for_selector('.ct-profile-hero[data-tier="3+"]')
    badge=page.locator('.ct-profile-hero')
    assert '~3+' in badge.inner_text() and 'PROV' in badge.inner_text()
    badge.hover()
    tooltip=page.locator('#ct-hover-tooltip.ct-visible')
    tooltip.wait_for()
    text=tooltip.inner_text()
    for expected in ('RD','Low confidence','1255','155','Reduced confidence (RD 155)','RD too high (250 > 200)','Inactive (95d > 90d)','Too few games (5/10)','last rating only'):
        assert expected in text, (expected,text)
    for width in (390,320):
        page.set_viewport_size({'width':width,'height':760})
        page.mouse.move(1,1);badge.hover()
        box=tooltip.bounding_box()
        assert box['x']>=0 and box['x']+box['width']<=width+1,box
    page.evaluate("settingsListener({hideOriginalRating:{newValue:true}},'sync')")
    page.mouse.move(1,1);page.locator('.ct-profile-hero').hover()
    text=page.locator('#ct-hover-tooltip.ct-visible').inner_text()
    assert '1255' not in text and 'RD too high' in text
    assert not errors,errors
    browser.close()
    print('PASS: provisional profile badge, actual RD and reasons in both hover modes, historical rating and narrow viewport')
