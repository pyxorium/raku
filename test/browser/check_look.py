# Raku's light mode, the second push (claude/raku-light-mode-plan.md, LM1 to LM17), in the chat sandbox: the look follows
# the device (and changes with it), the Look row and the Light style row in the account menu, the choice remembered and
# on the page before the first paint (public/look.js, with Raku's own script held back), Smoke and clay's dark top bar
# with its menu light, the bowl's colours, the phone width, the offline page, the theme-color lines, and no refusals by
# the page policy. Everything outside Raku is a Playwright route answering 404.
# The dark styles (claude/raku-dark-mode-plan.md, stage 2, DM1 to DM11): the Dark style row (sections 10 on), each night
# style, the two choices separate and mixed, Smoke and clay's bar the same in both looks, the first paint at night, the
# offline page at night, the ✓ in --glaze-light.
# Usage: python3 test/browser/check_look.py <work folder>   (servers.mjs already running)
import re, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

W = Path(sys.argv[1])
OUT = W / 'shots'; OUT.mkdir(exist_ok=True)
RAKU = 'http://127.0.0.1:5180/'
results = []
def check(name, ok, detail=''):
    results.append(bool(ok))
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok or not detail else f'  [{detail}]'))
    sys.stdout.flush()
def wait_for(fn, secs=8):
    end = time.time() + secs
    while time.time() < end:
        try:
            if fn(): return True
        except Exception:
            pass
        time.sleep(0.15)
    return False
def hexrgb(h): return f'rgb({int(h[1:3], 16)}, {int(h[3:5], 16)}, {int(h[5:7], 16)})'

# the page's own colours for each look (src/style.css): the stage behind everything, the strip behind the tabs
STAGE = {'dark': '#171411', 'clear': '#f4f4f3', 'bisque': '#ece5d9', 'porcelain': '#eceef1', 'celadon': '#e8edeb', 'washi': '#f5f0e2', 'smoke': '#efebe7'}
KILN = {'dark': '#26211d', 'clear': '#e7e6e4', 'bisque': '#e4dccf', 'porcelain': '#dee1e6', 'celadon': '#dae2de', 'washi': '#efe6cf', 'smoke': '#26211d'}
NAMES = {'bisque': 'Bisque', 'porcelain': 'Porcelain', 'celadon': 'Celadon', 'washi': 'Washi', 'smoke': 'Smoke and clay', 'clear': 'Clear'}
# the night styles (DM10): stage, strip, address box (--well), the ✓'s colour (--glaze-light); Bisque at night is today's dark
NSTAGE = {'bisque': '#171411', 'porcelain': '#0d0e0f', 'celadon': '#0f1110', 'washi': '#13100c', 'smoke': '#11100e', 'clear': '#0c0c0b'}
NKILN = {'bisque': '#26211d', 'porcelain': '#1b1d1f', 'celadon': '#1d211f', 'washi': '#252018', 'smoke': '#26211d', 'clear': '#1c1c1b'}
NWELL = {'bisque': '#1f1a16', 'porcelain': '#181a1d', 'celadon': '#181d1b', 'washi': '#221c13', 'smoke': '#1f1a16', 'clear': '#1b1b1a'}
L = '[data-style-row="light"] '   # the Light style row
D = '[data-style-row="dark"] '    # the Dark style row (DM5)
COLLECT = """window.__refused = []; document.addEventListener('securitypolicyviolation', (e) => window.__refused.push(e.violatedDirective + ' ' + e.blockedURI));"""

def state(page):
    return page.evaluate("""() => ({ look: document.documentElement.dataset.look, light: document.documentElement.dataset.light, dark: document.documentElement.dataset.dark,
      well: document.querySelector('.addr') ? getComputedStyle(document.querySelector('.addr')).backgroundColor : null,
      stage: getComputedStyle(document.body).backgroundColor, kiln: document.querySelector('.chrome') ? getComputedStyle(document.querySelector('.chrome')).backgroundColor : null,
      scheme: getComputedStyle(document.documentElement).colorScheme,
      themes: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content),
      meta: document.querySelector('meta[name="color-scheme"]').content })""")

def new_page(browser, scheme='dark', width=1280, height=820, saved=None):
    ctx = browser.new_context(viewport={'width': width, 'height': height}, color_scheme=scheme)
    ctx.route(re.compile(r'^https?://(?!127\.0\.0\.1:5180/).*'), lambda r: r.fulfill(status=404, body=''))
    ctx.add_init_script(COLLECT)
    if saved:
        # only into an empty browser, so a choice made on the page survives a reload
        ctx.add_init_script('try {' + ''.join(f"if (localStorage.getItem({k!r}) === null) localStorage.setItem({k!r}, {v!r});" for k, v in saved.items()) + '} catch (e) {}')
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    return ctx, page, errors

def label(page, row=L):   # "Light style: <name>" (or "Dark style: …") as read on screen (the palette bar between them has no words)
    return ' '.join(page.locator(row + '.acct-style-words').inner_text().split())

def open_menu(page):
    if page.locator('.account-menu').is_hidden(): page.click('.account-btn')
    page.wait_for_selector('.account-menu .acct-look')

with sync_playwright() as p:
    browser = p.chromium.launch()

    # 1. A dark device, nothing chosen: Raku is dark, exactly as before; the menu offers Match device, Light, Dark.
    ctx, page, errors = new_page(browser, 'dark')
    page.goto(RAKU); page.wait_for_selector('.chrome .brand')
    s = state(page)
    check('dark device, nothing saved: dark look', s['look'] == 'dark' and s['stage'] == hexrgb(STAGE['dark']) and s['kiln'] == hexrgb(KILN['dark']), s)
    check('dark: color-scheme dark; both theme-color lines keep their own colour (Match device)', s['scheme'] == 'dark' and s['meta'] == 'dark' and s['themes'] == ['#e7e6e4', '#26211d'], s)
    open_menu(page)
    seg = page.locator('.acct-look .rk-seg-btn')
    check('the Look row: Match device, Light, Dark; Match device chosen', seg.all_inner_texts() == ['Match device', 'Light', 'Dark']
          and page.locator('.acct-look .rk-seg-btn[aria-pressed="true"]').inner_text() == 'Match device')
    order = page.evaluate("() => [...document.querySelector('.account-menu').children].map((e) => e.className)")
    check('the rows sit directly above Autoplay (signed out)', 'acct-looks' in order and order.index('acct-looks') + 1 == order.index('acct-autoplay'), order)
    check('Match device: the Light style row (Clear chosen) and the Dark style row (Bisque chosen), each with its note (DM5)',
          label(page) == 'Light style: Clear' and label(page, D) == 'Dark style: Bisque'
          and page.locator(L + '.rk-swatch[aria-pressed="true"]').get_attribute('aria-label') == 'Clear'
          and page.locator(D + '.rk-swatch[aria-pressed="true"]').get_attribute('aria-label') == 'Bisque'
          and page.locator(L + '.acct-style-note').inner_text() == 'Used when your device is light.'
          and page.locator(D + '.acct-style-note').inner_text() == 'Used when your device is dark.'
          and page.locator('.acct-style').evaluate_all('(els) => els.map((e) => e.dataset.styleRow)') == ['light', 'dark'])
    labels = page.locator(L + '.rk-swatch').evaluate_all('(els) => els.map((e) => e.getAttribute("aria-label"))')
    check('six swatches, each a button named for its style', labels == ['Bisque', 'Porcelain', 'Celadon', 'Washi', 'Smoke and clay', 'Clear']
          and page.locator(L + '.rk-swatch').evaluate_all('(els) => els.every((e) => e.tagName === "BUTTON" && e.type === "button")'), labels)
    page.screenshot(path=str(OUT / 'look-01-dark-menu.png'))

    # 2. The device turns light while Raku is open: it follows at once (Clear), and the note goes.
    page.emulate_media(color_scheme='light')
    check('the device turns light: Raku follows (Clear)', wait_for(lambda: state(page)['look'] == 'light'))
    s = state(page)
    check('light: Clear\'s stage and strip, color-scheme light', s['light'] == 'clear' and s['stage'] == hexrgb(STAGE['clear']) and s['kiln'] == hexrgb(KILN['clear'])
          and s['scheme'] == 'light' and s['meta'] == 'light', s)
    check('both rows and their notes stay while the device is light (Match device)', wait_for(lambda: page.locator('.acct-style-note').count() == 2
          and page.locator('.acct-style').count() == 2))
    page.screenshot(path=str(OUT / 'look-02-clear-menu.png'))
    page.emulate_media(color_scheme='dark')
    check('and back to dark with the device', wait_for(lambda: state(page)['look'] == 'dark'))

    # 3. Choosing Light on a dark device: at once, both theme-color lines Clear's, remembered over a reload.
    page.click('.acct-look .rk-seg-btn:has-text("Light")')
    s = state(page)
    check('Light chosen on a dark device: light at once', s['look'] == 'light' and s['stage'] == hexrgb(STAGE['clear']), s)
    check('a choice holds both theme-color lines to what shows', s['themes'] == ['#e7e6e4', '#e7e6e4'], s['themes'])
    check('the Light button keeps the focus after the menu redraws', page.evaluate("() => document.activeElement?.textContent") == 'Light')
    check('remembered in this browser', page.evaluate("() => localStorage.getItem('raku-look')") == 'light')
    for sid in ['bisque', 'porcelain', 'celadon', 'washi', 'clear']:
        page.click(f'{L}.rk-swatch[aria-label="{NAMES[sid]}"]')
        s = state(page)
        check(f'{NAMES[sid]}: a tap changes Raku at once (stage, strip, theme-color, label)', s['light'] == sid and s['stage'] == hexrgb(STAGE[sid]) and s['kiln'] == hexrgb(KILN[sid])
              and s['themes'] == [KILN[sid]] * 2 and label(page) == f'Light style: {NAMES[sid]}', s)
        page.screenshot(path=str(OUT / f'look-03-{sid}-menu.png'))
    page.click(L + '.rk-swatch[aria-label="Washi"]')
    check('the swatch keeps the focus, and is ringed', page.evaluate("() => document.activeElement?.getAttribute('aria-label')") == 'Washi'
          and page.locator(L + '.rk-swatch[aria-pressed="true"]').get_attribute('aria-label') == 'Washi')
    check('with Light only the Light style row shows, without a note', page.locator('.acct-style').count() == 1
          and page.locator(L + '.rk-swatches').count() == 1 and page.locator('.acct-style-note').count() == 0)
    page.keyboard.press('Shift+Tab'); page.keyboard.press('Enter')
    check('by keyboard: Shift+Tab to Celadon, Enter chooses it', state(page)['light'] == 'celadon')
    page.reload(); page.wait_for_selector('.chrome .brand')
    s = state(page)
    check('a reload keeps Light and Celadon', s['look'] == 'light' and s['light'] == 'celadon' and s['stage'] == hexrgb(STAGE['celadon']), s)

    # 4. Dark chosen on a light device: dark, and the Light style row goes.
    page.emulate_media(color_scheme='light')
    open_menu(page)
    page.click('.acct-look .rk-seg-btn:has-text("Dark")')
    s = state(page)
    check('Dark chosen on a light device: dark, both lines dark', s['look'] == 'dark' and s['stage'] == hexrgb(STAGE['dark']) and s['themes'] == ['#26211d'] * 2, s)
    check('with Dark only the Dark style row shows (Bisque), without a note', page.locator(L + '.rk-swatches').count() == 0
          and page.locator(D + '.rk-swatches').count() == 1 and label(page, D) == 'Dark style: Bisque' and page.locator('.acct-style-note').count() == 0)
    page.click('.acct-look .rk-seg-btn:has-text("Match device")')
    check('Match device again: light (the device), Celadon kept, both lines their own', state(page)['look'] == 'light' and state(page)['light'] == 'celadon'
          and state(page)['themes'] == [KILN['celadon'], '#26211d'])
    check('no page errors; nothing refused by the page policy', not errors and page.evaluate('window.__refused') == [], errors + page.evaluate('window.__refused'))
    ctx.close()

    # 4b. Signed in (an account already on this browser, the stand-in's sign-in): the rows sit above Autoplay there too.
    did = 'did:plc:6vxjigxrqizmbo56gojxico3'
    ctx, page, errors = new_page(browser, 'light', saved={'raku-accounts': f'[{{"did":"{did}","handle":"thunderbird.cafe"}}]', 'raku-account': f'"{did}"',
                                                          'standin-sessions': f'{{"{did}":{{"scope":"atproto include:cafe.thunderbird.authRaku"}}}}', 'raku-light-style': 'porcelain'})
    page.goto(RAKU); page.wait_for_selector('.chrome .brand')
    open_menu(page)
    order = page.evaluate("() => [...document.querySelector('.account-menu').children].map((e) => e.className)")
    check('signed in: Sign out, then the Look rows, directly above Autoplay', page.locator('.acct-out').count() == 1
          and order.index('acct-out') < order.index('acct-looks') and order.index('acct-looks') + 1 == order.index('acct-autoplay'), order)
    page.click(L + '.rk-swatch[aria-label="Bisque"]')
    check('signed in: a swatch works the same', state(page)['light'] == 'bisque' and page.locator('.acct-row').count() == 1)
    tick = lambda: page.evaluate("() => getComputedStyle(document.querySelector('.acct-row .tick')).color")
    check('the ✓ by the account in use is drawn in --glaze-light (DM11): Bisque by day', tick() == hexrgb('#1a6b62'), tick())
    page.screenshot(path=str(OUT / 'look-04-signed-in-bisque.png'))
    check('no page errors (signed in)', not errors, errors)
    ctx.close()

    # 5. Before the first paint: with Raku's own script held back, the page is already in the saved look (public/look.js).
    for saved, sid, mode, scheme in [({'raku-look': 'light', 'raku-light-style': 'bisque'}, 'bisque', 'light', 'dark'),
                                     ({}, 'clear', 'light', 'light'), ({'raku-look': 'dark'}, 'clear', 'dark', 'light'),
                                     ({'raku-light-style': 'washi'}, 'washi', 'dark', 'dark')]:
        ctx, page, errors = new_page(browser, scheme, saved=saved)
        held = []
        page.route('**/assets/main.js', lambda r: held.append(r))
        page.goto(RAKU, wait_until='commit')   # (DOMContentLoaded waits for the held module script)
        wait_for(lambda: held and page.evaluate("() => !!document.body && getComputedStyle(document.body).backgroundColor !== 'rgba(0, 0, 0, 0)'"), 6)
        s = page.evaluate("""() => ({ look: document.documentElement.dataset.look, light: document.documentElement.dataset.light, dark: document.documentElement.dataset.dark,
          stage: getComputedStyle(document.body).backgroundColor, themes: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content),
          raku: !!document.querySelector('.chrome') })""")
        want = STAGE[sid] if mode == 'light' else STAGE['dark']
        check(f'first paint, saved {saved or "nothing"} on a {scheme} device: {mode} ({sid}) before Raku\'s script runs',
              not s['raku'] and s['look'] == mode and s['light'] == sid and s['dark'] == 'bisque' and s['stage'] == hexrgb(want), s)
        if saved.get('raku-look') == 'light' and sid == 'bisque':
            page.screenshot(path=str(OUT / 'look-05-first-paint-bisque.png'))
            check('…and its theme-color lines', s['themes'] == ['#e4dccf', '#e4dccf'], s['themes'])
        for r in held: r.continue_()
        ctx.close()

    # 6. Smoke and clay: the top bar stays dark (and its bowl), the pages and the menu in the bar are light.
    ctx, page, errors = new_page(browser, 'light', saved={'raku-light-style': 'bisque'})
    page.goto(RAKU); page.wait_for_selector('.chrome .brand')
    bisque_pot = page.locator('.brand:not(.brand-small) img.brand-pot').get_attribute('src')
    open_menu(page)
    page.click(L + '.rk-swatch[aria-label="Smoke and clay"]')
    s = state(page)
    check('Smoke and clay: light pages, dark top bar', s['light'] == 'smoke' and s['stage'] == hexrgb(STAGE['smoke']) and s['kiln'] == hexrgb('#26211d'), s)
    check('Smoke and clay: theme-color dark (LM17)', s['themes'] == ['#26211d', '#26211d'], s['themes'])
    menu_bg = page.evaluate("() => getComputedStyle(document.querySelector('.account-menu')).backgroundColor")
    words = page.evaluate("() => getComputedStyle(document.querySelector('.acct-look')).color")
    check('its account menu (in the bar) is light, with dark words', menu_bg == hexrgb('#ffffff') and words == hexrgb('#2a231d'), (menu_bg, words))
    smoke_pot = page.locator('.brand:not(.brand-small) img.brand-pot').get_attribute('src')
    dark_pot = 'data:image/svg+xml,' in smoke_pot and '%2326211d' in smoke_pot and '%231f1a16' in smoke_pot
    check('the bowl in the dark bar is drawn in the dark colours (and differs from Bisque\'s)', dark_pot and smoke_pot != bisque_pot)
    address = page.evaluate("() => getComputedStyle(document.querySelector('.addr')).backgroundColor")
    check('the address box keeps today\'s dark well', address == hexrgb('#1f1a16'), address)
    page.screenshot(path=str(OUT / 'look-06-smoke-menu.png'))
    page.keyboard.press('Escape')
    page.screenshot(path=str(OUT / 'look-06-smoke.png'))
    page.reload(); page.wait_for_selector('.chrome .brand')
    reload_pot = page.locator('.brand:not(.brand-small) img.brand-pot').get_attribute('src')
    check('after a reload the bowl is still drawn dark in the bar (refreshBrandPots once in place)', reload_pot == smoke_pot)
    open_menu(page)
    page.click(L + '.rk-swatch[aria-label="Porcelain"]')
    check('leaving Smoke and clay: the bar follows the light style again, and the bowl', state(page)['kiln'] == hexrgb(KILN['porcelain'])
          and page.locator('.brand:not(.brand-small) img.brand-pot').get_attribute('src') not in (smoke_pot, bisque_pot))
    check('no page errors; nothing refused (Smoke and clay)', not errors and page.evaluate('window.__refused') == [], errors)
    ctx.close()

    # 7. The phone width: the sheet from the bottom; the Look row and the swatches each on one line.
    for scheme, saved, tag in [('dark', None, 'dark'), ('light', {'raku-light-style': 'washi'}, 'washi')]:
        ctx, page, errors = new_page(browser, scheme, width=360, height=740, saved=saved)
        page.goto(RAKU); page.wait_for_selector('.bar .brand-small')
        open_menu(page)
        page.locator('.acct-looks').scroll_into_view_if_needed()
        g = page.evaluate("""() => {
          const r = (s) => document.querySelector(s).getBoundingClientRect();
          const btns = [...document.querySelectorAll('.rk-seg-btn')].map((b) => b.getBoundingClientRect());
          const sw = [...document.querySelectorAll('[data-style-row="light"] .rk-swatch')].map((b) => b.getBoundingClientRect());
          const dsw = [...document.querySelectorAll('[data-style-row="dark"] .rk-swatch')].map((b) => b.getBoundingClientRect());
          return { panel: r('.account-menu'), label: r('.acct-look-label'), seg: r('.rk-seg'), btnTops: btns.map((b) => Math.round(b.top)), btnH: btns.map((b) => Math.round(b.height)),
                   swTops: sw.map((b) => Math.round(b.top)), swRight: Math.max(...sw.map((b) => b.right)), scrollW: document.documentElement.scrollWidth,
                   dTops: dsw.map((b) => Math.round(b.top)), dRight: Math.max(...dsw.map((b) => b.right)), dN: dsw.length };
        }""")
        one_line = len(set(g['btnTops'])) == 1 and max(g['btnH']) <= 36 and abs(g['label']['top'] + g['label']['height'] / 2 - (g['seg']['top'] + g['seg']['height'] / 2)) < 4
        check(f'phone ({tag}): "Match device · Light · Dark" fits on one line beside "Look"', one_line and g['seg']['right'] <= g['panel']['right'] - 10, g)
        check(f'phone ({tag}): the six swatches on one line, inside the sheet', len(set(g['swTops'])) == 1 and g['swRight'] <= g['panel']['right'] - 10, g)
        check(f'phone ({tag}): the Dark style row\'s six swatches on one line too, below the light ones', g['dN'] == 6 and len(set(g['dTops'])) == 1
              and g['dRight'] <= g['panel']['right'] - 10 and g['dTops'][0] > g['swTops'][0], g)
        check(f'phone ({tag}): no sideways scrolling', g['scrollW'] <= 360, g['scrollW'])
        page.screenshot(path=str(OUT / f'look-07-phone-{tag}.png'))
        ctx.close()

    # 8. The offline page follows the saved look and style (LM9), and the device when nothing is chosen.
    for scheme, saved, sid, mode in [('dark', None, 'clear', 'dark'), ('light', None, 'clear', 'light'), ('dark', {'raku-look': 'light', 'raku-light-style': 'porcelain'}, 'porcelain', 'light'),
                                     ('light', {'raku-look': 'dark'}, 'clear', 'dark'), ('light', {'raku-light-style': 'smoke'}, 'smoke', 'light')]:
        ctx, page, errors = new_page(browser, scheme, width=800, height=600, saved=saved)
        page.goto(RAKU + 'offline.html')
        s = page.evaluate("""() => ({ look: document.documentElement.dataset.look, bg: getComputedStyle(document.body).backgroundColor,
          h1: getComputedStyle(document.querySelector('h1')).color, themes: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content) })""")
        want = STAGE[sid] if mode == 'light' else STAGE['dark']
        check(f'offline page, {saved or "nothing saved"} on a {scheme} device: {mode} ({sid})', s['look'] == mode and s['bg'] == hexrgb(want), s)
        check(f'offline page ({sid}, {mode}): its own policy refuses nothing', page.evaluate('window.__refused') == [] and not errors, page.evaluate('window.__refused'))
        page.screenshot(path=str(OUT / f'look-08-offline-{mode}-{sid}.png'))
        if scheme == 'dark' and not saved:
            page.emulate_media(color_scheme='light')
            check('offline page follows the device live', wait_for(lambda: page.evaluate('document.documentElement.dataset.look') == 'light'))
        ctx.close()

    # 9. LM18: the Light style row never moves: two lines, the palette bar before the name, a preview while pointing.
    BAR = {'bisque': ['#e4dccf', '#ece5d9', '#fbf8f2', '#2a231d', '#1a6b62'], 'porcelain': ['#dee1e6', '#eceef1', '#fbfbfc', '#1e2329', '#106f65'],
           'celadon': ['#dae2de', '#e8edeb', '#f8f9f9', '#1d2b27', '#17705f'], 'washi': ['#efe6cf', '#f5f0e2', '#fbf9f4', '#402e21', '#217166'],
           'smoke': ['#26211d', '#efebe7', '#faf9f7', '#2a231d', '#196c61'], 'clear': ['#e7e6e4', '#f4f4f3', '#ffffff', '#161413', '#0d665b']}
    GEO = """() => { const r = (e) => e.getBoundingClientRect();
      const row = document.querySelector('[data-style-row="ROW"]');
      return { row: Math.round(r(row).height), top: Math.round(r(row).top),
               sw: [...row.querySelectorAll('.rk-swatch')].map((e) => [Math.round(r(e).left), Math.round(r(e).top)]),
               bar: Math.round(r(row.querySelector('.rk-bar')).left),
               bands: [...row.querySelectorAll('.rk-bar-band')].map((e) => getComputedStyle(e).backgroundColor) }; }"""
    LGEO, DGEO = GEO.replace('ROW', 'light'), GEO.replace('ROW', 'dark')
    for width, tag in [(1280, 'computer'), (360, 'phone')]:
        ctx, page, errors = new_page(browser, 'light', width=width, height=820 if width > 400 else 740)
        page.goto(RAKU); page.wait_for_selector('.account-btn')
        open_menu(page)
        page.locator('.acct-looks').scroll_into_view_if_needed()
        geos = {}
        for sid in ['bisque', 'porcelain', 'celadon', 'washi', 'smoke', 'clear']:
            page.click(f'{L}.rk-swatch[aria-label="{NAMES[sid]}"]')
            page.mouse.move(2, 2)   # away from the swatches, so nothing is previewed
            geos[sid] = page.evaluate(LGEO)
            check(f'{tag}, {NAMES[sid]}: the palette bar shows its strip, page, card, words and turquoise words', geos[sid]['bands'] == [hexrgb(c) for c in BAR[sid]], geos[sid]['bands'])
            if sid in ('porcelain', 'smoke'): page.screenshot(path=str(OUT / f'look-09-{tag}-{sid}.png'))
        same = {(g['row'], tuple(map(tuple, g['sw']))) for g in geos.values()}
        check(f'{tag}: tapping all six styles, the swatches never move (and stay on one line)', len(same) == 1
              and len({t for _, t in geos['clear']['sw']}) == 1, geos)
        check(f'{tag}: the palette bar stays in one place for every style', len({g['bar'] for g in geos.values()}) == 1, [g['bar'] for g in geos.values()])
        lab = page.locator(L + '.acct-style-words').bounding_box(); sw0 = page.locator(L + '.rk-swatch').first.bounding_box()
        check(f'{tag}: two lines: the swatches below the label', sw0['y'] >= lab['y'] + lab['height'] - 1, (lab, sw0))
        if width > 400:
            page.hover(L + '.rk-swatch[aria-label="Washi"]')
            pre = page.evaluate(LGEO)
            check('pointing at Washi (Clear chosen): its name, lighter, and its bar', label(page) == 'Light style: Washi'
                  and page.locator(L + '.acct-style-name.preview').count() == 1 and pre['bands'] == [hexrgb(c) for c in BAR['washi']], (label(page), pre['bands']))
            check('…and nothing moves while previewing', (pre['row'], pre['sw'], pre['bar']) == (geos['clear']['row'], geos['clear']['sw'], geos['clear']['bar']))
            page.screenshot(path=str(OUT / 'look-09-preview-washi.png'))
            page.mouse.move(2, 2)
            check('moving away brings back the chosen style', label(page) == 'Light style: Clear' and page.locator('.acct-style-name.preview').count() == 0
                  and page.evaluate(LGEO)['bands'] == [hexrgb(c) for c in BAR['clear']])
            page.focus(L + '.rk-swatch[aria-label="Porcelain"]')
            check('tabbing to Porcelain previews it too', label(page) == 'Light style: Porcelain' and page.locator('.acct-style-name.preview').count() == 1)
            page.keyboard.press('Shift+Tab')
            check('…and tabbing on to Bisque previews Bisque', label(page) == 'Light style: Bisque')
            page.keyboard.press('Enter')
            check('Enter chooses it: not a preview any more', state(page)['light'] == 'bisque' and label(page) == 'Light style: Bisque'
                  and page.locator('.acct-style-name.preview').count() == 0)
            check('…and the Dark style row is untouched by all that (Bisque, nothing previewed)', label(page, D) == 'Dark style: Bisque'
                  and state(page)['dark'] == 'bisque')
            check('the bar is hidden from screen readers; the swatches are a group named "Light style"',
                  page.locator(L + '.rk-bar').get_attribute('aria-hidden') == 'true' and page.locator(L + '.rk-swatches').get_attribute('aria-label') == 'Light style'
                  and page.locator('.rk-swatch[title]').count() == 0)
        check(f'no page errors ({tag}, the row)', not errors, errors)
        ctx.close()

    # 10. DM5: Dark chosen: only the Dark style row; each night style at once (stage, strip, address box, theme-color,
    # label), remembered over a reload; the saved light style untouched.
    ctx, page, errors = new_page(browser, 'light', saved={'raku-look': 'dark', 'raku-light-style': 'washi'})
    page.goto(RAKU); page.wait_for_selector('.chrome .brand')
    s = state(page)
    check('Dark on a light device, no dark style saved: today\'s dark (Bisque at night, DM2)', s['look'] == 'dark' and s['dark'] == 'bisque'
          and s['stage'] == hexrgb(NSTAGE['bisque']) and s['kiln'] == hexrgb(NKILN['bisque']) and s['themes'] == ['#26211d'] * 2, s)
    open_menu(page)
    dl = page.locator(D + '.rk-swatch').evaluate_all('(els) => els.map((e) => e.getAttribute("aria-label"))')
    check('the Dark style row: six swatches, each a button with the same names as by day (DM6)', dl == ['Bisque', 'Porcelain', 'Celadon', 'Washi', 'Smoke and clay', 'Clear']
          and page.locator(D + '.rk-swatches').get_attribute('aria-label') == 'Dark style', dl)
    for sid in ['porcelain', 'celadon', 'washi', 'smoke', 'clear', 'bisque']:
        page.click(f'{D}.rk-swatch[aria-label="{NAMES[sid]}"]')
        s = state(page)
        check(f'{NAMES[sid]} at night: a tap changes Raku at once (stage, strip, address box, theme-color, label, scheme)', s['dark'] == sid and s['stage'] == hexrgb(NSTAGE[sid])
              and s['kiln'] == hexrgb(NKILN[sid]) and s['well'] == hexrgb(NWELL[sid]) and s['themes'] == [NKILN[sid]] * 2 and s['scheme'] == 'dark'
              and label(page, D) == f'Dark style: {NAMES[sid]}', s)
        page.screenshot(path=str(OUT / f'look-10-night-{sid}-menu.png'))
    page.click(D + '.rk-swatch[aria-label="Celadon"]')
    check('the swatch keeps the focus, and is ringed', page.evaluate("() => document.activeElement?.getAttribute('aria-label')") == 'Celadon'
          and page.locator(D + '.rk-swatch[aria-pressed="true"]').get_attribute('aria-label') == 'Celadon')
    stored = page.evaluate("() => [localStorage.getItem('raku-dark-style'), localStorage.getItem('raku-light-style')]")
    check('remembered under raku-dark-style; the light style (Washi) untouched (DM5)', stored == ['celadon', 'washi'], stored)
    page.keyboard.press('Shift+Tab'); page.keyboard.press('Enter')
    check('by keyboard: Shift+Tab to Porcelain, Enter chooses it', state(page)['dark'] == 'porcelain')
    page.reload(); page.wait_for_selector('.chrome .brand')
    s = state(page)
    check('a reload keeps Dark and Porcelain', s['look'] == 'dark' and s['dark'] == 'porcelain' and s['stage'] == hexrgb(NSTAGE['porcelain']), s)
    check('no page errors; nothing refused (the Dark style row)', not errors and page.evaluate('window.__refused') == [], errors + page.evaluate('window.__refused'))
    ctx.close()

    # 11. Match device with a mix: Smoke and clay by day, Celadon at night. At night Celadon's own bar (Smoke and clay's
    # scoped bar is for its light look only); the device turning light brings Smoke and clay with its dark bar; the two
    # theme-color lines each their own style's.
    ctx, page, errors = new_page(browser, 'dark', saved={'raku-light-style': 'smoke', 'raku-dark-style': 'celadon'})
    page.goto(RAKU); page.wait_for_selector('.chrome .brand')
    s = state(page)
    check('Match device, dark device, Smoke and clay by day and Celadon at night: Celadon all over, its own bar and address box', s['look'] == 'dark'
          and s['dark'] == 'celadon' and s['light'] == 'smoke' and s['stage'] == hexrgb(NSTAGE['celadon']) and s['kiln'] == hexrgb(NKILN['celadon'])
          and s['well'] == hexrgb(NWELL['celadon']), s)
    check('…each theme-color line its own style\'s (Smoke and clay\'s dark, Celadon\'s night strip)', s['themes'] == ['#26211d', NKILN['celadon']], s['themes'])
    page.screenshot(path=str(OUT / 'look-11-mixed-night.png'))
    page.emulate_media(color_scheme='light')
    check('the device turns light: Smoke and clay, with its dark bar', wait_for(lambda: state(page)['look'] == 'light'))
    s = state(page)
    check('…its light pages, the bar #26211d, the address box today\'s dark well', s['stage'] == hexrgb(STAGE['smoke']) and s['kiln'] == hexrgb('#26211d')
          and s['well'] == hexrgb('#1f1a16'), s)
    page.emulate_media(color_scheme='dark')
    check('and back to Celadon at night', wait_for(lambda: state(page)['kiln'] == hexrgb(NKILN['celadon'])))
    check('no page errors (mixed)', not errors and page.evaluate('window.__refused') == [], errors)
    ctx.close()

    # 12. DM4: Smoke and clay's bar is the same in both looks: strip, address bar, address box and the bowl's picture,
    # by day (its scoped dark bar) and at night (its one block).
    bars = {}
    for scheme, tag in [('light', 'day'), ('dark', 'night')]:
        ctx, page, errors = new_page(browser, scheme, saved={'raku-light-style': 'smoke', 'raku-dark-style': 'smoke'})
        page.goto(RAKU); page.wait_for_selector('.chrome .brand')
        bars[tag] = page.evaluate("""() => { const c = (s, p = 'backgroundColor') => getComputedStyle(document.querySelector(s))[p];
          return { strip: c('.chrome'), well: c('.addr'), bowl: document.querySelector('.brand:not(.brand-small) img.brand-pot').getAttribute('src'),
                   stage: c('body') }; }""")
        page.screenshot(path=str(OUT / f'look-12-smoke-{tag}.png'))
        ctx.close()
    check('Smoke and clay: the bar, the address box and the bowl are the same by day and at night (DM4)',
          {k: v for k, v in bars['day'].items() if k != 'stage'} == {k: v for k, v in bars['night'].items() if k != 'stage'}
          and bars['day']['strip'] == hexrgb('#26211d'), bars)
    check('…while its pages change: light by day, its smoky dark at night', bars['day']['stage'] == hexrgb(STAGE['smoke']) and bars['night']['stage'] == hexrgb(NSTAGE['smoke']), bars)

    # 13. Before the first paint at night: the saved dark style is already on the page (public/look.js).
    for saved, sid, scheme in [({'raku-dark-style': 'washi'}, 'washi', 'dark'), ({'raku-look': 'dark', 'raku-dark-style': 'clear'}, 'clear', 'light'),
                               ({'raku-dark-style': 'neon'}, 'bisque', 'dark')]:
        ctx, page, errors = new_page(browser, scheme, saved=saved)
        held = []
        page.route('**/assets/main.js', lambda r: held.append(r))
        page.goto(RAKU, wait_until='commit')
        wait_for(lambda: held and page.evaluate("() => !!document.body && getComputedStyle(document.body).backgroundColor !== 'rgba(0, 0, 0, 0)'"), 6)
        s = page.evaluate("""() => ({ look: document.documentElement.dataset.look, dark: document.documentElement.dataset.dark,
          stage: getComputedStyle(document.body).backgroundColor, themes: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content),
          raku: !!document.querySelector('.chrome') })""")
        check(f'first paint at night, saved {saved} on a {scheme} device: {sid} before Raku\'s script runs', not s['raku'] and s['look'] == 'dark'
              and s['dark'] == sid and s['stage'] == hexrgb(NSTAGE[sid]) and s['themes'][1] == NKILN[sid], s)
        if sid == 'washi': page.screenshot(path=str(OUT / 'look-13-first-paint-washi.png'))
        for r in held: r.continue_()
        ctx.close()

    # 14. The Dark style row never moves either (LM18's shape): two lines, the bar before the name, a preview while pointing.
    NBAR = {'bisque': ['#26211d', '#171411', '#221d19', '#efe6d8', '#7fd6c8'], 'porcelain': ['#1b1d1f', '#0d0e0f', '#191b1d', '#d8e2ef', '#76d7c6'],
            'celadon': ['#1d211f', '#0f1110', '#1a1f1d', '#d6f0e9', '#8ad5c7'], 'washi': ['#252018', '#13100c', '#241e16', '#ead4c3', '#8dd3c6'],
            'smoke': ['#26211d', '#11100e', '#201d19', '#f1e3d6', '#7fd6c8'], 'clear': ['#1c1c1b', '#0c0c0b', '#1a1a18', '#f5f2f0', '#7fd6c8']}
    for width, tag in [(1280, 'computer'), (360, 'phone')]:
        ctx, page, errors = new_page(browser, 'dark', width=width, height=820 if width > 400 else 740)
        page.goto(RAKU); page.wait_for_selector('.account-btn')
        open_menu(page)
        page.locator(D + '.rk-swatches').scroll_into_view_if_needed()
        geos = {}
        for sid in ['porcelain', 'celadon', 'washi', 'smoke', 'clear', 'bisque']:
            page.click(f'{D}.rk-swatch[aria-label="{NAMES[sid]}"]')
            page.mouse.move(2, 2)
            geos[sid] = page.evaluate(DGEO)
            check(f'{tag}, {NAMES[sid]} at night: the palette bar shows its strip, page, card, words and turquoise words', geos[sid]['bands'] == [hexrgb(c) for c in NBAR[sid]], geos[sid]['bands'])
        same = {(g['row'], tuple(map(tuple, g['sw']))) for g in geos.values()}
        check(f'{tag}: tapping all six night styles, the dark swatches never move (one line)', len(same) == 1 and len({t for _, t in geos['bisque']['sw']}) == 1, geos)
        check(f'{tag}: the dark palette bar stays in one place', len({g['bar'] for g in geos.values()}) == 1)
        lab = page.locator(D + '.acct-style-words').bounding_box(); sw0 = page.locator(D + '.rk-swatch').first.bounding_box()
        check(f'{tag}: two lines: the dark swatches below their label', sw0['y'] >= lab['y'] + lab['height'] - 1, (lab, sw0))
        if width > 400:
            page.screenshot(path=str(OUT / 'look-14-both-rows-night.png'))
            page.hover(D + '.rk-swatch[aria-label="Washi"]')
            pre = page.evaluate(DGEO)
            check('pointing at Washi in the Dark row (Bisque chosen): its name, lighter, and its night bar', label(page, D) == 'Dark style: Washi'
                  and page.locator(D + '.acct-style-name.preview').count() == 1 and pre['bands'] == [hexrgb(c) for c in NBAR['washi']], (label(page, D), pre['bands']))
            check('…nothing moves, and the page stays Bisque (only a preview)', (pre['row'], pre['sw'], pre['bar']) == (geos['bisque']['row'], geos['bisque']['sw'], geos['bisque']['bar'])
                  and state(page)['dark'] == 'bisque' and label(page) == 'Light style: Clear')
            page.screenshot(path=str(OUT / 'look-14-preview-washi-night.png'))
            page.mouse.move(2, 2)
            check('moving away brings back Bisque', label(page, D) == 'Dark style: Bisque' and page.locator('.acct-style-name.preview').count() == 0)
            page.focus(D + '.rk-swatch[aria-label="Clear"]')
            check('tabbing to Clear in the Dark row previews it', label(page, D) == 'Dark style: Clear')
            page.keyboard.press('Enter')
            check('Enter chooses it', state(page)['dark'] == 'clear' and page.locator('.acct-style-name.preview').count() == 0)
            check('the dark bar is hidden from screen readers too', page.locator(D + '.rk-bar').get_attribute('aria-hidden') == 'true')
        check(f'no page errors ({tag}, the Dark row)', not errors, errors)
        ctx.close()

    # 15. The offline page at night (its seven names per night style, its own script reading raku-dark-style).
    for scheme, saved, sid in [('dark', {'raku-dark-style': 'porcelain'}, 'porcelain'), ('light', {'raku-look': 'dark', 'raku-dark-style': 'smoke'}, 'smoke'),
                               ('dark', {'raku-dark-style': 'neon'}, 'bisque')]:
        ctx, page, errors = new_page(browser, scheme, width=800, height=600, saved=saved)
        page.goto(RAKU + 'offline.html')
        s = page.evaluate("""() => ({ look: document.documentElement.dataset.look, dark: document.documentElement.dataset.dark, bg: getComputedStyle(document.body).backgroundColor,
          themes: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content) })""")
        check(f'offline page at night, {saved} on a {scheme} device: {sid}', s['look'] == 'dark' and s['dark'] == sid and s['bg'] == hexrgb(NSTAGE[sid])
              and s['themes'][1] == NKILN[sid], s)
        check(f'offline page ({sid} at night): its own policy refuses nothing', page.evaluate('window.__refused') == [] and not errors, page.evaluate('window.__refused'))
        page.screenshot(path=str(OUT / f'look-15-offline-night-{sid}.png'))
        ctx.close()

    # 16. The ✓ at night: --glaze-light in the night style (DM11).
    ctx, page, errors = new_page(browser, 'dark', saved={'raku-accounts': f'[{{"did":"{did}","handle":"thunderbird.cafe"}}]', 'raku-account': f'"{did}"',
                                                         'standin-sessions': f'{{"{did}":{{"scope":"atproto include:cafe.thunderbird.authRaku"}}}}', 'raku-dark-style': 'washi'})
    page.goto(RAKU); page.wait_for_selector('.chrome .brand')
    open_menu(page)
    c = page.evaluate("() => getComputedStyle(document.querySelector('.acct-row .tick')).color")
    check('signed in at night (Washi): the ✓ in Washi\'s --glaze-light', c == hexrgb('#8dd3c6'), c)
    page.screenshot(path=str(OUT / 'look-16-signed-in-washi-night.png'))
    check('no page errors (signed in at night)', not errors, errors)
    ctx.close()
    browser.close()

print(f'\n{sum(results)} of {len(results)} pass')
sys.exit(0 if all(results) else 1)
