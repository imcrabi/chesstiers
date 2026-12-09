"""Offline audio integration: actual bundled MP3s, selection, sync and stop."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import base64, json, os, re
root=Path(__file__).resolve().parents[1]
urls={p.name:'data:audio/mpeg;base64,'+base64.b64encode(p.read_bytes()).decode() for p in (root/'assets/audio').glob('*.mp3')}
assert set(urls)=={'ascension.mp3','precision.mp3'}
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    p=b.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_content(re.sub(r'<script src="[^"]+"></script>','',(root/'src/preview.html').read_text()))
    p.evaluate('''urls=>{window.ChessTiersAudioUrls=urls;window.played=[];window.stopped=0;const start=AudioBufferSourceNode.prototype.start,stop=AudioBufferSourceNode.prototype.stop;AudioBufferSourceNode.prototype.start=function(...args){played.push({duration:this.buffer.duration,offset:args[1]});return start.apply(this,args)};AudioBufferSourceNode.prototype.stop=function(...args){stopped++;return stop.apply(this,args)};}''',urls)
    p.add_style_tag(path=root/'src/content.css')
    for name in ['distributions.js','promotion.js','preview.js']:p.add_script_tag(path=root/'src'/name)
    for idx,length in [('14',4.32),('13',3.28)]:
        p.locator('#tier').select_option(idx);p.locator('#replay').click();p.wait_for_selector('.ct-reveal');p.wait_for_function('played.length===stopped+1');
        last=p.evaluate('played.at(-1)');assert abs(last['duration']-length)<.15,last;assert 0<=last['offset']<=.35,last
        p.keyboard.press('Escape');assert p.locator('.ct-reveal').count()==0;assert p.evaluate('stopped')==p.evaluate('played.length')
    p.locator('#sound').uncheck();p.locator('#replay').click();p.wait_for_selector('.ct-reveal');assert p.evaluate('played.length')==2;p.keyboard.press('Escape')
    p.emulate_media(reduced_motion='reduce');p.locator('#sound').check();p.locator('#replay').click();p.wait_for_selector('.ct-cinema-finished');assert p.evaluate('played.length')==2
    assert not errors,errors
    print('PASS: both actual MP3s decode/play, correct track selected, synchronized start, escape stops playback, mute and reduced motion')
    b.close()
