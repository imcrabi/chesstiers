"""Offline English popup regression test (requires Playwright and Chromium)."""
from pathlib import Path
import os, re
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1] / 'src'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM', '/usr/bin/chromium'), args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 360, 'height': 800})
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.set_content(re.sub(r'<script src="[^\"]+"></script>', '', (root/'popup.html').read_text()))
    page.add_style_tag(path=root/'popup.css')
    page.evaluate('''window.chrome = {storage:{sync:{get(defaults,cb){cb(defaults)},set(){}}},runtime:{lastError:null,sendMessage(msg,cb){if(msg.type==='CLEAR_CACHE')return cb({ok:true,cleared:3});if(msg.username==='missing')return cb({ok:false,error:'Account not found'});cb({ok:true,username:msg.username,stats:{chess_rapid:{last:{rating:msg.username==='highrated'?3000:1100,rd:msg.username==='provisional'?155:msg.username==='excluded'?250:60,date:Math.floor(Date.now()/1000)},record:{win:1,loss:0,draw:0}}}})}}};''')
    for name in ['distributions.js','ars.js','promotion.js','popup.js']:
        page.add_script_tag(path=root/name)
    assert page.locator('html').get_attribute('lang') == 'en'
    page.get_by_role('button',name='Clear PubAPI Cache').click()
    assert 'Cleared 3 cached entries' in page.locator('#status-msg').inner_text()
    page.get_by_role('tab',name='Tier Table').click()
    assert page.locator('#tier-table-body tr').count() == 18
    assert page.locator('#tier-table-body svg').count() == 18
    assert 'No minimum' in page.locator('#tier-table-body').inner_text()
    page.get_by_role('tab',name='Lookup').click()
    page.locator('#lookup-username').fill('missing')
    page.locator('#btn-lookup').click()
    assert 'Lookup failed: Account not found' in page.locator('#lookup-result').inner_text()
    page.locator('#lookup-username').fill('alice')
    page.locator('#btn-lookup').click()
    assert 'Eligible modes: 1' in page.locator('#lookup-result').inner_text()
    page.locator('#lookup-username').fill('highrated')
    page.locator('#btn-lookup').click()
    assert page.locator('.lookup-tier-badge').inner_text() == '0+'
    assert 'Above reference range' in page.locator('#lookup-result').inner_text()
    page.locator('#lookup-username').fill('provisional')
    page.locator('#btn-lookup').click()
    assert page.locator('.lookup-tier-badge').inner_text().startswith('~')
    assert 'Low confidence' in page.locator('#lookup-result').inner_text()
    assert 'Reduced confidence (RD 155)' in page.locator('#lookup-result').inner_text()
    assert page.locator('.lookup-next').count()==0
    page.locator('#lookup-username').fill('excluded')
    page.locator('#btn-lookup').click()
    assert page.locator('.lookup-tier-badge').inner_text()=='PROV'
    assert 'RD too high (250 > 200)' in page.locator('#lookup-result').inner_text()
    assert not re.search('[가-힣]', page.locator('body').text_content())
    assert not errors, errors
    browser.close()
    print('PASS: English popup, settings, 18 tiers, lookup success and failure, cache clearing')
