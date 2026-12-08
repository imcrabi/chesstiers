"""Offline cinematic preview: every rank, responsive layout and fallback."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re
root=Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    def load(p):
        p.set_content(re.sub(r'<script src="[^"]+"></script>','',(root/'src/preview.html').read_text()))
        p.add_style_tag(path=root/'src/content.css');p.add_style_tag(path=root/'src/preview.css')
        for name in ['distributions.js','promotion.js','preview.js']:p.add_script_tag(path=root/'src'/name)
    p=b.new_page(viewport={'width':390,'height':844},reduced_motion='reduce');errors=[];p.on('pageerror',lambda e:errors.append(str(e)));load(p)
    ranks=p.evaluate('ChessTiersDistributions.TIERS.map(t=>t.label)')
    assert p.locator('#tier option').count()==17
    assert p.locator('#tier optgroup').nth(0).locator('option').count()==5
    assert p.locator('#tier optgroup').nth(1).locator('option').count()==12
    for i in range(17):
        p.keyboard.press('Escape');p.locator('#tier').select_option(str(i));p.locator('#replay').click()
        assert p.locator('.ct-reveal-new').inner_text()==ranks[i]
        assert p.locator('.ct-reveal-old').inner_text()==ranks[i+1]
        assert p.locator('.ct-cinema-finished').count()==1
        assert p.locator('.ct-form-subtier').count()==(0 if i%3==2 else 1)
        assert p.locator('.ct-reveal').evaluate('e=>e.style.getPropertyValue("--ct-duration")')==('4.32s' if i%3==2 else '3.28s')
        box=p.locator('.ct-reveal-stage').bounding_box();assert box['y']>=0 and box['y']+box['height']<=844
        assert p.locator('.ct-form-finalmark svg polygon').count()==6
        assert p.locator('.ct-form-finalmark svg rect[opacity="1"]').count()==(3-i%3)
    p.keyboard.press('Escape');assert not errors,errors
    assert p.locator('#gallery section').count()==6
    assert p.locator('.ct-gallery-variants svg').count()==18
    print('PASS: 17 promotions, 18 SVG variants, mobile layout and reduced motion')
    b.close()
