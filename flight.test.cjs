const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
;(async () => {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--mute-audio', '--enable-automation'],
  })
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 810 } })
    const session = await p.context().newCDPSession(p)
    assert(
      (await session.send('Browser.getBrowserCommandLine')).arguments.includes(
        '--mute-audio'
      )
    )
    const live = process.env.LIVE
    const errors = []
    p.on('pageerror', (e) => {
      console.log(e.message)
      errors.push(e.message)
    })
    p.on('console', (m) => {
      if (m.type() === 'error') {
        console.log(m.text().slice(0, 1200))
        // The signed-out arcade shell has separate analytics and save requests.
        if (
          live &&
          m.location().url.split('?')[0] ===
            'https://openwebarcade.com/api/saves' &&
          m.text().includes('401')
        )
          return
        if (
          live &&
          m.location().url === 'https://ferro.openwebarcade.com/' &&
          m.text().includes('static.cloudflareinsights.com/beacon.min.js')
        )
          return
        errors.push(m.text())
      }
    })
    // Playwright does not report file:// responses, so only wait for the
    // stone.js response in live mode. Locally, a missing scan fails boot and
    // surfaces through the pageerror check below.
    const stones = live
      ? p.waitForResponse(
          (r) => new URL(r.url()).pathname.endsWith('/stone.js'),
          { timeout: 120000 }
        )
      : null
    await p.goto(
      live
        ? 'https://ferro.openwebarcade.com/'
        : 'file://' + require('path').resolve('dist/index.html'),
      { timeout: 120000 }
    )
    const packaged = live ? await stones : null
    if (live) assert.ok(packaged.ok(), 'Cliff bundle did not load')
    const g = live ? p.frameLocator('#game') : p
    await g.getByText(/AGL/).waitFor({ timeout: 90000 })
    await g.locator('canvas').click()
    const state = () => g.locator('#info').textContent()
    const capture = async (name) => {
      console.log(name, await state())
      if (process.env.OUT)
        await p.screenshot({
          path: process.env.OUT + '/' + name + '.jpg',
          quality: 96,
        })
    }
    console.log(
      await g.locator('canvas').evaluate((c) => {
        const gl = c.getContext('webgl2')
        return [c.width, c.height, gl.getParameter(gl.SAMPLES), gl.getError()]
      })
    )
    await capture('crest')
    const mode = g.locator('#mode')
    await p.keyboard.press('Space')
    await g.getByText('VECTOR · TIGHT TURN').waitFor()
    await capture('deployed')
    await p.keyboard.press('w')
    await p.keyboard.down('a')
    await p.waitForTimeout(500)
    await capture('vector')
    await p.keyboard.up('a')
    await p.keyboard.press('p')
    await p.keyboard.press('Space')
    assert.match(await mode.textContent(), /VECTOR/)
    await p.keyboard.press('p')
    await p.keyboard.press('Space')
    await g.getByText('CRUISE', { exact: true }).waitFor()
    await p.keyboard.down('Shift')
    await g
      .locator('#mode')
      .filter({ hasText: /^BOOST$/ })
      .waitFor()
    await p.waitForTimeout(850)
    await capture('boost')
    await p.keyboard.up('Shift')
    await p.keyboard.press('r')
    await g.getByText('CRUISE', { exact: true }).waitFor()
    await p.keyboard.press('p')
    await p.keyboard.press('w')
    await g.locator('canvas').evaluate(() => new Promise(requestAnimationFrame))
    assert.doesNotMatch(await state(), /^0 M/)
    assert.equal(await g.locator('#start').isVisible(), false)
    await p.keyboard.press('h')
    await capture('chase')
    await p.keyboard.down('w')
    await p.waitForTimeout(1700)
    await p.keyboard.up('w')
    console.log(
      'mean frame ms',
      await g.locator('canvas').evaluate(async () => {
        const start = performance.now()
        for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame)
        return (performance.now() - start) / 12
      })
    )
    await capture('skimming')
    assert(!/^0 M/.test(await state()))
    await p.waitForTimeout(2300)
    await capture('rock')
    await p.waitForTimeout(1300)
    await capture('shade')
    await p.keyboard.down('a')
    await p.keyboard.down('ArrowUp')
    await p.waitForTimeout(950)
    await p.keyboard.up('a')
    await p.keyboard.up('ArrowUp')
    console.log(
      'mean frame ms',
      await g.locator('canvas').evaluate(async () => {
        const start = performance.now()
        for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame)
        return (performance.now() - start) / 12
      })
    )
    await capture('climb')
    await p.keyboard.press('r')
    await p.mouse.move(700, 450)
    await p.mouse.down()
    await p.mouse.move(430, 420, { steps: 8 })
    await p.mouse.up()
    await p.mouse.wheel(0, -540)
    await p.waitForTimeout(300)
    await capture('profile')
    await p.keyboard.press('r')
    await p.setViewportSize({ width: 1120, height: 720 })
    await p.waitForTimeout(300)
    assert.match(await state(), /^0 M/)
    if (live) {
      const stoneResponse = await p.request.get(packaged.url(), {
        timeout: 120000,
      })
      assert.ok(stoneResponse.ok())
      assert.ok(
        (await stoneResponse.body()).equals(fs.readFileSync('dist/stone.js')),
        'Production cliff scans differ from dist'
      )
      // Large responses can be evicted from Chrome's inspector cache. Compare
      // the inline game including its embedded assets, excluding the host shim.
      const expected = fs
        .readFileSync('dist/index.html', 'utf8')
        .split('<script>')
        .pop()
        .split('</script>')[0]
      const actual = await g
        .locator('script:not([src])')
        .evaluateAll(
          (nodes) =>
            nodes
              .map((n) => n.textContent)
              .sort((a, b) => b.length - a.length)[0]
        )
      assert.ok(
        expected.length > 0 && actual === expected,
        'Production script differs from dist'
      )
    }
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
})()
