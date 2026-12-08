"""Offline Chromium DOM regression test; requires playwright and Chromium."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os

root = Path(__file__).resolve().parents[1]
mock = '''window.calls = {}; window.settingsListener = null;
window.chrome = {runtime:{lastError:null,sendMessage(msg,cb){
  window.calls[msg.username]=(window.calls[msg.username]||0)+1;
  setTimeout(()=>cb(msg.username==='faileduser'?{ok:false}:msg.username==='missinguser'?{ok:false,notFound:true}:{ok:true,stats:{chess_rapid:{last:{rating:1100,rd:60,date:Math.floor(Date.now()/1000)},record:{win:30,loss:30}},chess_blitz:{last:{rating:1400,rd:60,date:Math.floor(Date.now()/1000)},record:{win:40,loss:30}}}}),30);
}},storage:{sync:{get(defaults,cb){cb(defaults)}},onChanged:{addListener(fn){window.settingsListener=fn}}}};'''
html = '''<html><body><nav><a href="/member/alice">alice</a></nav><main>
<h1 class="profile-card-username">alice</h1><a href="/stats/live/rapid/alice"><span class="stat-section-user-rating">1100</span></a>
<div class="friends-list"><div><a href="/member/bob"><img width="20" height="20"></a><a href="/member/bob"><span class="user-tagline-compact-username">bob</span></a></div>
<div><span class="league-player-username" data-username="carol">carol</span><span>750</span></div><div><a href="/member/faileduser">faileduser</a></div></div>
<div class="user-popover-component" style="display:none"><a href="/member/bob">bob</a></div></main></body></html>'''
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM', '/usr/bin/chromium'), args=['--no-sandbox'])
    page = browser.new_page(viewport={'width':1100,'height':800})
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.set_content(html)
    page.evaluate(mock)
    page.evaluate("window.fixtureLocation = new URL('https://www.chess.com/member/alice')")
    page.add_style_tag(path=root/'src/content.css')
    for js in ['distributions.js','ars.js','promotion.js','content.js']:
        source = (root/'src'/js).read_text()
        if js == 'content.js':
            source = source.replace('  "use strict";', '  "use strict"; const location = window.fixtureLocation; ', 1)
        page.add_script_tag(content=source)
    page.wait_for_function("document.querySelector('.ct-profile-hero .ct-badge-tag') !== null")
    assert page.locator('.ct-profile-hero').count()==1
    assert page.locator('.ct-profile-rank').evaluate("el => getComputedStyle(el).fontSize")=='34px'
    page.wait_for_function("document.querySelectorAll('.ct-social-list .ct-badge-tag').length === 2")
    assert page.locator('.ct-social-list').count()==3
    assert page.locator('.ct-social-list').last.inner_text().strip()=='—'
    assert page.locator('nav .ct-badge').count()==0
    assert page.locator('.ct-social-preview').count()==0
    page.evaluate("document.querySelector('.user-popover-component').style.display='block'")
    page.wait_for_selector('.ct-social-preview .ct-badge-tag', timeout=4000)
    assert page.evaluate('calls.bob')==1
    page.evaluate("document.querySelector('.friends-list').insertAdjacentHTML('beforeend','<a href=\"/member/david\">david</a>')")
    page.wait_for_function("[...document.querySelectorAll('.ct-social-list')].some(e => e.getAttribute('aria-label').startsWith('david '))")
    page.evaluate("settingsListener({showListTiers:{newValue:false}},'sync')")
    page.wait_for_function("!document.querySelector('.ct-social-list')")
    assert page.locator('.ct-profile-hero').count()==1
    page.evaluate("settingsListener({replaceProfileRatings:{newValue:false}},'sync')")
    page.wait_for_function("!document.querySelector('.ct-profile-hero, .ct-social-preview, [data-ct-profile-stat]')")
    assert page.locator('.stat-section-user-rating').is_visible()
    page.evaluate("settingsListener({replaceProfileRatings:{newValue:true},showListTiers:{newValue:true},calcMode:{newValue:'single'}},'sync')")
    page.wait_for_function("document.querySelector('.ct-profile-caption')?.textContent.includes('ARS 2.1')")
    assert page.locator('.ct-profile-hero .ct-badge-tag').count()==1
    page.evaluate("fixtureLocation.pathname='/leagues'; document.querySelector('main').innerHTML='<div class=\"league-standings\"><a href=\"/member/erin\">erin</a><span>999</span></div>'")
    page.wait_for_function("document.querySelector('.ct-social-list')?.getAttribute('aria-label').startsWith('erin ')")
    assert page.locator('.ct-profile-hero').count()==0
    assert page.get_by_text('999',exact=True).is_visible()
    # Regression: Korean URL and a completely unknown nickname class, inside a user-card.
    page.evaluate("""fixtureLocation.pathname='/ko/member/newplayer'; document.querySelector('main').innerHTML='<div class="user-card" style="display:flex;align-items:center"><img width="100" height="100"><div class="renamed-heading" style="font-size:28px">NewPlayer</div><span>국기</span><button>프로필 편집</button></div>'""")
    page.wait_for_function("document.querySelector('.ct-profile-hero')?.getAttribute('aria-label').startsWith('newplayer ')")
    assert page.locator('.renamed-heading + .ct-profile-hero').is_visible()
    page.wait_for_function("!document.querySelector('.ct-profile-hero').hasAttribute('aria-busy')")
    # Header not yet loaded: show URL-based fallback, then relocate when nickname appears.
    page.evaluate("""fixtureLocation.pathname='/ko/member/faileduser'; document.querySelector('main').innerHTML='<div>프로필 로딩 중</div>'""")
    page.wait_for_selector('main > .ct-profile-fallback')
    assert page.locator('.ct-profile-fallback').is_visible()
    page.wait_for_function("document.querySelector('.ct-profile-detail')?.textContent === 'API request failed'")
    page.evaluate("document.querySelector('main').insertAdjacentHTML('beforeend','<div class=unknown-title>faileduser</div>')")
    page.wait_for_selector('.unknown-title + .ct-profile-hero')
    assert page.locator('.ct-profile-hero').count()==1
    assert page.locator('.ct-profile-fallback').count()==0
    page.evaluate("settingsListener({enabled:{newValue:false}},'sync')")
    page.wait_for_function("!document.querySelector('[data-ct-badge]')")
    assert not errors, errors
    print('PASS: profile hero, compact list, hidden preview, shared fetch cache, dynamic names, independent switches, legacy settings ignored, SPA navigation, original league points, global cleanup')
    browser.close()
