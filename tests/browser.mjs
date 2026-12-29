import { strict as assert } from 'node:assert'
import { mkdir, readFile, stat } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const offline = process.argv.includes('--standalone')
const file = 'release/VF-2-Simulator.html'
// The deployed site asks visitors to sign in. The tests use the offline mode of
// the same code, built as a web site, and check the sign-in page on its own.
const site = 'test-results/site'
await stat(offline ? file : site + '/index.html')
await mkdir('test-results', { recursive: true })
const serve = (outDir) =>
  preview({ configFile: false, build: { outDir }, preview: { host: '127.0.0.1', port: 0 } })
const server = offline ? null : await serve(site)
const url = offline ? pathToFileURL(file).href : 'http://127.0.0.1:' + server.httpServer.address().port + '/'
const errors = []
// PLAYWRIGHT_CHANNEL=chrome uses an installed browser instead of Playwright's own build.
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  args: ['--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
})
const labeled = (page, name) => page.getByRole('button', { name, exact: true })
const button = (page, name) => labeled(page, name).first().click()
const screen = (page) => page.locator('.metal-face .lcd')
const status = (page) => page.locator('.app-header .state')
const waitStatus = (page, value) => status(page).filter({ hasText: value }).waitFor()
const shot = async (page, name) => {
  await page.screenshot({ path: 'test-results/' + (offline ? 'offline-' : '') + name + '.png' })
}
async function checkLicenses(page) {
  assert.match(await page.title(), /unofficial/)
  assert.ok(await page.locator('.app-header').getByText('Unofficial', { exact: true }).isVisible())
  assert.equal(
    await page.locator('.app-header [aria-label="Haas"], [aria-label="Haas NGC panel"]').count(),
    0,
  )
  const icon = await page.locator('link[rel="icon"]').getAttribute('href')
  if (offline)
    assert.equal(icon, 'data:image/svg+xml;base64,' + (await readFile('public/icon.svg')).toString('base64'))
  await button(page, 'Guide')
  await button(page, 'Licenses')
  const guide = page.getByRole('dialog', { name: 'Guide' })
  const docs = [
    ['MIT License', 'LICENSE', 'Copyright (c) 2026 Kenta Tanaka'],
    ['Trademarks and third-party rights', 'TRADEMARKS.md', 'Haas Automation, Inc.'],
    ['Third-party licenses', 'public/third-party.txt', 'Copyright (c) 2024, Mapbox'],
  ]
  for (const [title, path, notice] of docs) {
    const summary = guide.locator('summary').filter({ hasText: title })
    await summary.click()
    const text = guide.locator('pre:visible')
    const body = await text.innerText()
    assert.ok(body.includes(notice), title)
    assert.equal(body.trim(), (await readFile(path, 'utf8')).trim())
    assert.ok(await text.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await summary.click()
  }
  assert.ok(await guide.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await button(page, 'Close')
  console.log('Unofficial label and complete project, trademark and third-party notices passed')
}
async function checkScreens(page) {
  for (const key of [
    'CURRENT COMMANDS',
    'DIAGNOSTIC',
    'POSITION',
    'OFFSET',
    'OFFSET',
    'LIST PROGRAM',
    'SETTING',
    'ALARMS',
    'GRAPHICS',
    'MEMORY',
  ]) {
    await page.locator('button.key[data-name="' + key + '"]').click()
    if (key === 'SETTING') {
      assert.equal(await screen(page).locator('.list-line').count(), 4)
      assert.doesNotMatch(await screen(page).innerText(), /Replace|Setup/)
    }
    const clipped = await page
      .locator('.bezel .display-content')
      .evaluate((el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
    assert.equal(clipped, false, 'Clipped LCD screen: ' + key)
  }
}
async function open(options, machine) {
  const page = await browser.newPage(options)
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('websocket', (socket) => errors.push('Unexpected WebSocket ' + socket.url()))
  await page.route('**/*', async (route) => {
    const target = route.request().url()
    if ((offline && target.split('?')[0] === url) || (!offline && target.startsWith(url)))
      return route.continue()
    errors.push('Unexpected request ' + target)
    await route.abort()
  })
  if (offline) await page.context().setOffline(true)
  await page.goto(url + (machine ? '?machine=' + machine : ''), { waitUntil: 'networkidle' })
  await waitStatus(page, 'Ready')
  await page.evaluate(() => document.fonts.ready)
  assert.ok(await page.locator('.world canvas').evaluate((el) => !!el.getContext('webgl2')))
  assert.equal(await page.locator('.view-error').count(), 0)
  assert.ok((await page.locator('.console-area button').count()) > (machine ? 95 : 120))
  return page
}
async function desktop() {
  const page = await open({ viewport: { width: 1440, height: 900 } })
  const click = (name) => button(page, name)
  const has = (text) => screen(page).getByText(text, { exact: true }).first().waitFor()
  const xyz = async () => page.locator('.dro div span').allTextContents()
  const speed = (n) => page.locator('.speed select').selectOption(String(n))
  assert.deepEqual(await xyz(), ['0.000', '0.000', '70.000'])
  await shot(page, 'desktop')
  await checkLicenses(page)
  console.log('Loaded ' + (offline ? 'offline HTML' : 'local production build') + ' with WebGL 2')
  if (!offline) {
    // Picking the in-scene LCD and keyboard opens their respective enlarged controls.
    await page.mouse.click(536, 428)
    await page.getByRole('dialog', { name: 'Control screen' }).waitFor()
    await click('Close')
    await page.mouse.click(534, 507)
    await page.getByRole('dialog', { name: 'Enlarged keys' }).waitFor()
    await click('Close')
  }
  await click('CYCLE START')
  await waitStatus(page, 'Running')
  await page.locator('.lcd-data').getByText('4800 RPM').first().waitFor()
  await click('FEED HOLD')
  await waitStatus(page, 'Held')
  const before = await xyz()
  await page.waitForTimeout(950)
  assert.deepEqual(await xyz(), before)
  await shot(page, 'feed-hold')
  await click('Setup')
  assert.match(await page.locator('.setup-reason').innerText(), /Held/)
  assert.ok(await labeled(page, 'Open vise').isDisabled())
  assert.ok(await labeled(page, 'Replace and clamp').isDisabled())
  await shot(page, 'setup-held')
  await click('Cancel')
  assert.deepEqual(await xyz(), before)
  await speed(20)
  await click('CYCLE START')
  await waitStatus(page, 'Complete')
  await click('Top')
  await page.waitForTimeout(1200)
  await shot(page, 'pocket')
  assert.deepEqual(await xyz(), ['0.000', '0.000', '70.000'])
  await has('Tool 02')
  await click('Measure surface')
  const box = await page.locator('.world canvas').boundingBox()
  const probe = async (dx) => page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2)
  await probe(0)
  await page
    .locator('.probe')
    .getByText(/Z -5.00/)
    .waitFor()
  await probe(180)
  await page
    .locator('.probe')
    .getByText(/ΔZ 5.00/)
    .waitFor()
  await page.waitForTimeout(500)
  await shot(page, 'measurement')
  await click('End measurement')
  await click('Setup')
  const cm3 = await page.locator('.removed-volume').innerText()
  assert.ok(parseFloat(cm3.match(/[0-9.]+/)[0]) > 20, cm3)
  assert.ok(await labeled(page, 'Replace and clamp').isDisabled())
  await click('Open vise')
  await click('Back to 3D view')
  await waitStatus(page, 'Vise open')
  await click('CYCLE START')
  await waitStatus(page, 'Vise open')
  await shot(page, 'vise-open')
  await click('Setup')
  await click('Close vise')
  assert.equal(await page.locator('.removed-volume').innerText(), cm3)
  await click('Open vise')
  await click('Replace and clamp')
  await waitStatus(page, 'Ready')
  console.log('Cut the complete pocket and four holes, feed hold/resume and stock change passed:', cm3)
  await click('MDI')
  await page.keyboard.type('G90 G00 X12 Y-20 Z40')
  await page.keyboard.press('Enter')
  await click('CYCLE START')
  await waitStatus(page, 'Ready')
  assert.deepEqual(await xyz(), ['12.000', '-20.000', '40.000'])
  await click('HANDLE JOG')
  await click('.01 10.')
  await page.getByRole('slider').hover()
  await page.mouse.wheel(0, -100)
  await page.locator('.dro div span').getByText('12.100').first().waitFor()
  await click('OFFSET')
  await click('OFFSET')
  await page.locator('.offsets tbody tr').first().locator('td').first().click()
  await page.keyboard.type('-380.5')
  await page.keyboard.press('Enter')
  await has('-380.500')
  assert.equal((await xyz())[0], '11.600')
  await click('Setup')
  const width = page.getByLabel('X Width')
  const height = page.getByLabel('Z Thickness')
  await width.fill('0')
  assert.match(await page.locator('.setup-reason').innerText(), /40 to 240/)
  await width.fill('181.3')
  await page.getByLabel('Y Depth').fill('94.2')
  await height.fill('80')
  assert.match(await page.locator('.setup-reason').innerText(), /tool would overlap the new/)
  await click('Cancel')
  await click('Setup')
  assert.equal(await width.inputValue(), '160')
  assert.equal(await height.inputValue(), '32')
  await width.fill('181.3')
  await page.getByLabel('Y Depth').fill('94.2')
  await height.fill('40')
  await click('Brass')
  assert.match(await page.locator('.stock-center code').innerText(), /X -0.500.*Z \+8.000/)
  await click('Open vise')
  await shot(page, 'setup')
  await click('Replace and clamp')
  assert.deepEqual(await xyz(), ['11.600', '-20.000', '40.000'])
  await has('-380.500')
  await has('-466.000')
  await click('GRAPHICS')
  const shape = page.locator('.graphics-view svg rect').first()
  assert.equal(await shape.getAttribute('width'), '181.3')
  assert.equal(await shape.getAttribute('height'), '94.2')
  await click('Setup')
  assert.match(await page.locator('.mounted strong').innerText(), /Brass.*181.3 × 94.2 × 40/)
  await click('Default stock')
  assert.equal(await width.inputValue(), '160')
  await click('Cancel')
  await click('PROGRAM')
  console.log('Variable stock, vise, collision, cancellation and independent offsets passed')
  await click('EMERGENCY STOP')
  await waitStatus(page, 'Emergency stop')
  await click('CYCLE START')
  await waitStatus(page, 'Emergency stop')
  await click('EMERGENCY STOP')
  await waitStatus(page, 'Alarm')
  await click('RESET')
  await waitStatus(page, 'Ready')
  console.log('MDI, jog wheel, offset, latched stop and recovery passed')
  await click('Settings')
  await click('Restore machine and workpiece')
  await click('Restore')
  assert.deepEqual(await xyz(), ['0.000', '0.000', '70.000'])
  await has('Tool 01')
  await page.locator('.file-button').click()
  await page.getByText('O01004.nc', { exact: true }).first().click()
  await click('Top')
  await click('Toolpath')
  await click('CYCLE START')
  await waitStatus(page, 'Complete')
  await has('Tool 03')
  await page.waitForTimeout(700)
  await shot(page, 'frame')
  await click('Toolpath')
  console.log('Restored the setup and completed the cutter compensation example')
  if (offline) {
    await page.close()
    return
  }
  await click('POWER OFF')
  await waitStatus(page, 'Power off')
  await click('POWER ON')
  await waitStatus(page, 'Not homed')
  await click('POWER UP')
  await waitStatus(page, 'Ready')
  await click('POSITION')
  await click('Machine')
  assert.deepEqual(await page.locator('.axis-read span').allTextContents(), ['0.000', '0.000', '0.000'])
  await click('Open door')
  await waitStatus(page, 'Door open')
  await click('CYCLE START')
  await waitStatus(page, 'Door open')
  await page.waitForTimeout(1000)
  await shot(page, 'open')
  await click('Close door')
  await page.waitForTimeout(1200)
  await click('MEMORY')
  await page.locator('.file-button').click()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'test.nc', mimeType: 'text/plain', buffer: Buffer.from('O1234\nG00 X1000\nM30') })
  await page.locator('.validation.invalid').waitFor()
  await page.getByRole('textbox', { name: 'G-code' }).fill('O1234\nG90 G54 G00 X2. Y0.\nG43 H02 Z50.\nM30')
  await page.locator('.validation.valid').waitFor()
  await shot(page, 'editor')
  await click('Save as new and select')
  assert.equal(await page.locator('.file-button b').textContent(), 'test.nc')
  await waitStatus(page, 'Ready')
  const held = await xyz()
  await click('GRAPHICS')
  await page.locator('.graphics-view svg path').first().waitFor()
  await click('CYCLE START')
  await waitStatus(page, 'Ready')
  assert.deepEqual(await xyz(), held)
  await click('PROGRAM')
  await click('SINGLE BLOCK')
  await click('CYCLE START')
  await waitStatus(page, 'Held')
  assert.equal((await xyz())[0], '2.000')
  await click('SINGLE BLOCK')
  await click('CYCLE START')
  await waitStatus(page, 'Complete')
  assert.equal((await xyz())[2], '50.000')
  // JOG LOCK keeps the axis moving after a short click.
  await click('HANDLE JOG')
  await click('.01 10.')
  await click('JOG LOCK')
  await click('+Y')
  await page.waitForFunction(
    (y) => Number(document.querySelectorAll('.dro div span')[1].textContent) > y + 0.5,
    Number((await xyz())[1]),
  )
  await click('JOG LOCK')
  const released = await xyz()
  await page.waitForTimeout(300)
  assert.deepEqual(await xyz(), released)
  await click('Enlarge screen')
  await page.locator('.expanded-lcd').waitFor()
  await click('Close')
  await page.reload({ waitUntil: 'networkidle' })
  await click('LIST PROGRAM')
  await has('test.nc')
  await checkScreens(page)
  await page.setViewportSize({ width: 1280, height: 720 })
  await click('MEMORY')
  await shot(page, 'laptop')
  await page.close()
  console.log(
    'Power up, homing, door hold, file validation, editing, graphics, single block and storage passed',
  )
}
async function toolChange() {
  const page = await open({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const click = (name) => button(page, name)
  const stockView = async () => {
    await click('Top')
    await click('Measure surface')
    await page.waitForTimeout(850)
    const { x, y, width, height } = await page.locator('.world canvas').boundingBox()
    const clip = { x: x + width / 2 - 165, y: y + height / 2 - 220, width: 330, height: 440 }
    const pixels = await page.screenshot({ clip })
    await click('End measurement')
    // Compare the stock and jaws at low resolution. Shadows can vary slightly
    // between frames, but a tool between the camera and stock hides the jaws.
    return page.evaluate(async (png) => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + png
      await image.decode()
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(image, 0, 0, 24, 32)
      return Array.from(ctx.getImageData(0, 0, 24, 32).data)
    }, pixels.toString('base64'))
  }
  await click('Inside')
  await page.locator('.speed select').selectOption('0.5')
  const hold = await labeled(page, 'FEED HOLD').first().elementHandle()
  await click('ATC FWD')
  // Stop in the same animation frame that reaches the handoff, even on software WebGL.
  await page.waitForFunction((button) => {
    if (document.querySelector('progress').value < 0.35) return false
    button.click()
    return true
  }, hold)
  await waitStatus(page, 'Held')
  const progress = () => page.locator('progress').evaluate((bar) => bar.value)
  const held = await progress()
  assert.ok(held < 0.78, 'Missed tool handoff')
  await shot(page, 'atc-held')
  const during = await stockView()
  assert.equal(await progress(), held)
  await click('Inside')
  await page.locator('.speed select').selectOption('5')
  await click('CYCLE START')
  await waitStatus(page, 'Ready')
  await screen(page).getByText('Tool 02', { exact: true }).first().waitFor()
  const after = await stockView()
  const changed = during.filter((value, i) => Math.abs(value - after[i]) > 16).length
  assert.ok(changed < during.length * 0.05, 'Changer obscured the stock measurement view')
  await page.close()
  console.log('Tool handoff, feed hold and unobstructed stock measurement passed')
}
async function mobile() {
  const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const tap = (name) => labeled(page, name).first().tap()
  await shot(page, 'phone')
  await checkLicenses(page)
  await tap('Setup')
  await page.getByLabel('Z Thickness').fill('36')
  await tap('Steel')
  await tap('Open vise')
  await shot(page, 'phone-setup')
  await tap('Replace and clamp')
  await tap('Setup')
  assert.match(await page.locator('.mounted strong').innerText(), /Steel.*160 × 100 × 36/)
  await tap('Cancel')
  await tap('Overview')
  await tap('Enlarge keys')
  const modal = page.getByRole('dialog')
  await labeled(modal, 'HANDLE JOG').tap()
  await tap('Jog')
  await labeled(modal, '+Z').tap()
  await shot(page, 'phone-jog')
  assert.ok(parseFloat(await modal.locator('.axis-read').nth(2).locator('span').textContent()) > 70)
  await tap('Close')
  await checkScreens(page)
  for (const [width, height] of [
    [375, 667],
    [768, 1024],
    [1024, 768],
    [844, 390],
    [667, 375],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(200)
    const data = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      screen: document.querySelector('.bezel').getBoundingClientRect().width,
      keys: document.querySelector('.keypad').getBoundingClientRect().width,
      machine: document.querySelector('.world canvas').getBoundingClientRect().height,
    }))
    assert.ok(data.width <= width + 1, JSON.stringify(data))
    assert.ok(data.screen > 196 && data.keys > 196 && data.machine > 200, JSON.stringify(data))
    await shot(page, width + 'x' + height)
    await tap('Setup')
    await shot(page, 'setup-' + width + 'x' + height)
    const fits = await page
      .locator('.modal-setup')
      .evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1)
    assert.ok(fits, 'Setup controls clipped at ' + width + 'x' + height)
    await tap('Cancel')
    if (width === 667 || height === 1024) {
      await tap('Hide panel')
      const stop = await page.locator('.stop-cover').boundingBox()
      const dro = await page.locator('.dro').boundingBox()
      assert.ok(!dro || dro.x + dro.width < stop.x)
      assert.ok((await page.locator('.world canvas').boundingBox()).height > 200)
      await tap('Show panel')
    }
  }
  // The guide must stay accessible even with the longest status and speed labels.
  await page.locator('.speed select').selectOption('0.25')
  await tap('POWER OFF')
  await tap('POWER ON')
  await waitStatus(page, 'Not homed')
  for (const width of [381, 320]) {
    await page.setViewportSize({ width, height: 667 })
    const header = page.locator('.app-header')
    assert.ok(await header.evaluate((el) => el.scrollWidth <= el.clientWidth), 'Clipped header at ' + width)
    const guide = await labeled(page, 'Guide').boundingBox()
    assert.ok(guide && guide.x + guide.width <= width, 'Guide not fully visible at ' + width)
  }
  await checkLicenses(page)
  await page.close()
  console.log('Touch and responsive layout checks passed')
}
const fanuc = (page) => page.locator('.f-case')
const lcd = (page) => page.locator('.f-case .f-lcd')
async function noClipping(page, label) {
  const clipped = await lcd(page)
    .locator(
      '.f-content, .f-left, .f-axes, .f-menu button, .f-status, .f-actual, .f-rows small, .f-work button',
    )
    .evaluateAll((list) =>
      list
        .filter((el) => el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2)
        .map((el) => el.className + ' ' + el.textContent.slice(0, 40)),
    )
  assert.deepEqual(clipped, [], 'Clipped FANUC screen: ' + label)
}
async function fanucScreens(page) {
  const pages = {
    POS: ['RELATIVE', 'HANDLE', 'MONITOR', 'ALL', 'ABSOLUTE'],
    PROG: ['FOLDER', 'NEXT', 'CHECK', 'PROGRAM'],
    'OFS/SET': ['SETTING', 'WORK', 'OFFSET'],
    SYSTEM: ['DGNOS', 'PARAM'],
    MESSAGE: ['MSG', 'HISTORY', 'ALARM'],
    GRAPH: ['GRAPH'],
  }
  for (const [key, tabs] of Object.entries(pages)) {
    await fanuc(page)
      .locator('.f-key[data-name="' + key + '"]')
      .click()
    for (const tab of tabs) {
      await lcd(page).locator('.f-menu').getByText(tab, { exact: true }).click()
      await lcd(page).locator('.f-menu .on', { hasText: tab }).first().waitFor()
      await noClipping(page, key + ' ' + tab)
    }
  }
}
async function fanucDesktop() {
  const page = await open({ viewport: { width: 1440, height: 900 } }, 'icut4000')
  const click = (name) => button(page, name)
  const xyz = async () => page.locator('.dro div span').allTextContents()
  const speed = (n) => page.locator('.speed select').selectOption(String(n))
  const machine = page.getByLabel('Machine', { exact: true })
  const soft = (name) => click('Soft key ' + name)
  const has = (text) => lcd(page).getByText(text).first().waitFor()
  assert.match(await page.title(), /i-CUT 4000/)
  assert.deepEqual(await xyz(), ['0.000', '0.000', '170.000'])
  await shot(page, 'fanuc-desktop')
  await fanucScreens(page)
  await click('POS')
  // The cycle, feed hold and finished part of the first sample.
  await click('CYCLE START')
  await waitStatus(page, 'Running')
  assert.ok(await machine.isDisabled(), 'The machine can be switched while running')
  await lcd(page).locator('.f-speed').getByText('6000').waitFor()
  await click('FEED HOLD')
  await waitStatus(page, 'Held')
  await has('HOLD')
  const held = await xyz()
  await page.waitForTimeout(600)
  assert.deepEqual(await xyz(), held)
  assert.ok(await machine.isDisabled(), 'The machine can be switched in feed hold')
  await speed(20)
  await click('CYCLE START')
  await waitStatus(page, 'Complete')
  await lcd(page)
    .locator('.f-counters', { hasText: /PARTS COUNT\s*1/ })
    .waitFor()
  await click('Top')
  await page.waitForTimeout(900)
  await shot(page, 'fanuc-pocket')
  console.log('FANUC screens, sample program and feed hold passed')
  // MDI with the panel keys, then the handwheel.
  await click('MDI')
  for (const key of ['G', '9', '0', 'G', '0', '0', 'X', '1', '2', '.', 'EOB', 'INSERT']) await click(key)
  await click('CYCLE START')
  await waitStatus(page, 'Ready')
  assert.equal((await xyz())[0], '12.000')
  await click('JOG/H')
  await click('JOG/H')
  await click('×100')
  await page.getByRole('slider', { name: 'Jog handle' }).hover()
  await page.mouse.wheel(0, -100)
  await page.locator('.dro div span').getByText('12.100').first().waitFor()
  // Offsets, work zero measurement and decimal point input.
  await click('OFS/SET')
  await soft('OFFSET')
  await soft('(OPRT)')
  await page.keyboard.type('250')
  await soft('+INPUT')
  // The cursor starts on the tool in the spindle, now T02.
  await has('118.250')
  await soft('return')
  await soft('WORK')
  await lcd(page).locator('[data-cell="G54 X"]').click()
  await soft('(OPRT)')
  await page.keyboard.type('X0')
  await soft('MEASUR')
  assert.equal((await xyz())[0], '0.000')
  await has('-262.900')
  await shot(page, 'fanuc-work')
  // An alarm at the bad block, then recovery.
  await click('MDI')
  await page.keyboard.type('G91 G00 X900.;')
  await click('INSERT')
  await click('CYCLE START')
  await waitStatus(page, 'Alarm')
  await has('OT0500')
  await noClipping(page, 'alarm')
  await shot(page, 'fanuc-alarm')
  await click('RESET')
  await waitStatus(page, 'Ready')
  await click('EMERGENCY STOP')
  await waitStatus(page, 'Emergency stop')
  await click('EMERGENCY STOP')
  await click('RESET')
  await waitStatus(page, 'Ready')
  console.log('MDI, handwheel, offsets, alarm and emergency stop passed')
  // Word editing on a new program, which stays in this browser.
  await click('EDIT')
  await click('PROG')
  await page.keyboard.type('O77')
  await click('INSERT')
  await page.keyboard.type('G91 G00 X-5.;')
  await click('INSERT')
  await page.keyboard.type('M30;')
  await click('INSERT')
  await click('MEMORY')
  await click('CYCLE START')
  await waitStatus(page, 'Complete')
  await has('O0077')
  // Restore the set-up and run rigid tapping.
  await click('Settings')
  await click('Restore machine and workpiece')
  await click('Restore')
  await page.locator('.file-button').click()
  await page.getByText('O0002.nc', { exact: true }).first().click()
  await click('CYCLE START')
  await waitStatus(page, 'Complete')
  await click('Overview')
  await click('REF')
  for (const axis of ['+Z', '+X', '+Y']) await click(axis)
  if (offline) {
    await page.close()
    return
  }
  // Both machines keep their own state, and the last one comes back on reload.
  await machine.selectOption('vf2')
  await screen(page).waitFor()
  assert.match(await page.title(), /VF-2/)
  await page.reload({ waitUntil: 'networkidle' })
  await screen(page).waitFor()
  await machine.selectOption('icut4000')
  await lcd(page).waitFor()
  await page.goto(url, { waitUntil: 'networkidle' })
  await lcd(page).waitFor()
  await click('PROG')
  await soft('FOLDER')
  await has('O0077')
  await click('POWER OFF')
  await waitStatus(page, 'Power off')
  await click('POWER ON')
  await waitStatus(page, 'Ready')
  await click('Enlarge keys')
  await shot(page, 'fanuc-keys')
  await click('Close')
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.waitForTimeout(400)
  await fanucScreens(page)
  await shot(page, 'fanuc-laptop')
  await page.close()
  console.log('Word editing, tapping, machine selection, storage and power up passed')
}
async function fanucToolChange() {
  const page = await open({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }, 'icut4000')
  const click = (name) => button(page, name)
  await click('MDI')
  await page.keyboard.type('T6 M06;')
  await click('INSERT')
  await click('Inside')
  await page.locator('.speed select').selectOption('0.25')
  const hold = await labeled(page, 'FEED HOLD').first().elementHandle()
  await click('CYCLE START')
  // Stop while the disc turns and no tool is in the spindle.
  await page.waitForFunction((button) => {
    if (document.querySelector('progress').value < 0.6) return false
    button.click()
    return true
  }, hold)
  await waitStatus(page, 'Held')
  const progress = () => page.locator('progress').evaluate((bar) => bar.value)
  const held = await progress()
  assert.ok(held < 0.85, 'Missed the tool change')
  await shot(page, 'fanuc-atc-held')
  await page.waitForTimeout(500)
  assert.equal(await progress(), held)
  await click('CYCLE START')
  await waitStatus(page, 'Ready')
  assert.equal(await fanuc(page).locator('.f-tool b').innerText(), '006')
  await shot(page, 'fanuc-atc-done')
  await page.close()
  console.log('Turret tool change and feed hold passed')
}
async function fanucMobile() {
  const page = await open(
    { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    'icut4000',
  )
  const tap = (name) => labeled(page, name).first().tap()
  await shot(page, 'fanuc-phone')
  await tap('Enlarge keys')
  const modal = page.getByRole('dialog')
  await tap('Operation')
  await labeled(modal, 'JOG/H').tap()
  await labeled(modal, 'JOG/H').tap()
  await tap('Axes')
  await labeled(modal, 'AXIS Z').tap()
  await labeled(modal, '×100').tap()
  await labeled(modal, 'Handle +1 step').tap()
  await modal.getByText('Z 170.100 mm').waitFor()
  await shot(page, 'fanuc-phone-axes')
  await tap('Close')
  for (const [width, height] of [
    [375, 667],
    [768, 1024],
    [1024, 768],
    [844, 390],
    [667, 375],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(200)
    const data = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      screen: document.querySelector('.f-display').getBoundingClientRect().width,
      keys: document.querySelector('.f-operator').getBoundingClientRect(),
      panel: document.querySelector('.f-case').getBoundingClientRect(),
      machine: document.querySelector('.world canvas').getBoundingClientRect().height,
    }))
    assert.ok(data.width <= width + 1, JSON.stringify(data))
    assert.ok(data.screen > 170 && data.machine > 200, JSON.stringify(data))
    assert.ok(data.keys.bottom <= data.panel.bottom, 'Operator panel clipped at ' + width + 'x' + height)
    await shot(page, 'fanuc-' + width + 'x' + height)
  }
  await page.locator('.speed select').selectOption('0.25')
  await tap('EMERGENCY STOP')
  await waitStatus(page, 'Emergency stop')
  for (const width of [381, 320]) {
    await page.setViewportSize({ width, height: 667 })
    const header = page.locator('.app-header')
    assert.ok(await header.evaluate((el) => el.scrollWidth <= el.clientWidth), 'Clipped header at ' + width)
    const guide = await labeled(page, 'Guide').boundingBox()
    assert.ok(guide && guide.x + guide.width <= width, 'Guide not fully visible at ' + width)
    assert.ok(await header.getByText('Unofficial', { exact: true }).isVisible())
  }
  await page.close()
  console.log('FANUC touch and responsive layout checks passed')
}
// Without an account the deployed build shows the sign-in page and nothing else.
async function signIn() {
  const deployed = await serve('dist')
  try {
    const page = await browser.newPage()
    const address = 'http://127.0.0.1:' + deployed.httpServer.address().port + '/'
    await page.route('**/*', (route) =>
      route.request().url().startsWith(address) ? route.continue() : route.abort(),
    )
    for (const query of ['', '?machine=st10', '?standalone', '?mode=standalone']) {
      await page.goto(address + query)
      await page.getByRole('button', { name: 'Sign In', exact: true }).waitFor({ timeout: 20000 })
      assert.equal(await page.locator('.world, .case, .app-header').count(), 0)
    }
    await page.close()
    console.log('Sign-in page blocks the simulator without an account')
  } finally {
    await deployed.close()
  }
}
const lathe = (options) => open(options, 'st10')
// Sample O01001: from Z, to Z and diameter of its cylinders.
const shaft = [
  [-2, -22, 28],
  [-24, -48, 42],
  [-52, -72, 50],
  [-72, -100, 60],
]
const readout = (page) => page.locator('.dro div span').allTextContents()
async function st10Desktop() {
  const page = await lathe({ viewport: { width: 1440, height: 900 } })
  const click = (name) => button(page, name)
  const has = (text) => screen(page).getByText(text, { exact: true }).first().waitFor()
  const mdi = async (code) => {
    await click('MDI')
    await click('ERASE PROGRAM')
    await page.getByRole('dialog').getByRole('button', { name: 'Erase', exact: true }).click()
    await page.keyboard.type(code)
    await page.keyboard.press('Enter')
    await click('CYCLE START')
    await waitStatus(page, 'Ready')
  }
  assert.deepEqual(await readout(page), ['304.000', '208.000'])
  for (const code of ['G18', 'G40', 'G97']) await has(code)
  await shot(page, 'st10-desktop')
  await click('Open door')
  await waitStatus(page, 'Door open')
  await page.waitForTimeout(1200)
  await shot(page, 'st10-door')
  await click('Close door')
  await page.waitForTimeout(1200)
  await waitStatus(page, 'Ready')

  // Turn the stepped shaft and measure two of its diameters.
  await page.locator('.speed select').selectOption('20')
  await click('CYCLE START')
  await waitStatus(page, 'Running')
  await waitStatus(page, 'Complete')
  await click('Profile')
  await page.waitForTimeout(1200)
  await click('Measure surface')
  const box = await page.locator('.world canvas').boundingBox()
  // The view is centered between the jaws and the front face, 50 mm from each.
  const probe = async (dx) => page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2)
  const read = async (n) => {
    const text = await page.locator('.probe code').nth(n).innerText()
    return { od: Number(text.match(/OD Ø([\d.]+)/)[1]), z: Number(text.match(/Z (-?[\d.]+)/)[1]) }
  }
  await probe(0)
  const a = await read(0)
  await probe(110)
  const b = await read(1)
  for (const { od, z } of [a, b]) {
    const step = shaft.find(([from, to]) => z < from - 0.5 && z > to + 0.5)
    if (step) assert.ok(Math.abs(od - step[2]) < 0.03, 'Ø' + od + ' at Z' + z)
  }
  assert.ok(a.od > b.od && b.z > a.z, JSON.stringify([a, b]))
  await shot(page, 'st10-measured')
  await click('End measurement')
  console.log('Turned the stepped shaft and measured it:', JSON.stringify([a, b]))

  // New bar, tailstock by hand, quill by M code, key and foot switch.
  await click('Setup')
  await page.getByLabel('Tailstock position').fill('90')
  assert.match(await page.locator('.tailstock-body').innerText(), /145 to 653/)
  assert.ok(await labeled(page, 'Move and clamp').isDisabled())
  await page.getByLabel('L Stick-out').fill('150')
  assert.match(await page.locator('.stock-center code').innerText(), /Z \+50.000/)
  await click('Open chuck')
  await click('Replace and clamp')
  await waitStatus(page, 'Ready')
  await click('Setup')
  await page.getByLabel('Tailstock position').fill('200')
  await click('Move and clamp')
  await shot(page, 'st10-setup')
  await click('Cancel')
  await click('DIAGNOSTIC')
  await has('RETRACTED')
  await mdi('M21')
  await click('DIAGNOSTIC')
  await has('HOLDING')
  await click('Inside')
  await page.waitForTimeout(900)
  await shot(page, 'st10-tailstock')
  await mdi('M22')
  await click('DIAGNOSTIC')
  await has('RETRACTED')
  await page.locator('button.key[data-name="TS LEFT"]').hover()
  await page.mouse.down()
  await page.waitForTimeout(300)
  await page.mouse.up()
  const quill = await screen(page).locator('.display-content').innerText()
  assert.match(quill, /Tailstock quill\s+([\d.]+ mm|HOLDING)/)
  console.log('Bar change, tailstock and quill passed')

  // The arrow keys jog X and Z.
  await mdi('M22')
  await mdi('G28 U0 W0')
  await click('HANDLE JOG')
  await click('.1 100.')
  const [x0, z0] = (await readout(page)).map(Number)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowLeft')
  const [x1, z1] = (await readout(page)).map(Number)
  assert.ok(x1 < x0 && z1 < z0, [x0, z0, x1, z1].join())

  // Tool geometry from a measured diameter.
  await click('OFFSET')
  await has('X Geom Ø')
  await page.keyboard.type('50')
  await click('X DIAMETER MEASURE')
  assert.equal((await readout(page))[0], '50.000')
  await click('OFFSET')
  await has('X Wear Ø')
  await checkScreens(page)
  await click('GRAPHICS')
  await page.locator('.graphics-view svg path').first().waitFor()
  await shot(page, 'st10-graphics')
  await click('Guide')
  await page.getByRole('dialog', { name: 'Guide' }).getByText('Chuck and tailstock').first().waitFor()
  await click('Close')
  if (!offline) await page.setViewportSize({ width: 1280, height: 720 })
  await click('MEMORY')
  await shot(page, 'st10-laptop')
  await page.close()
  console.log('Jog, offsets, measuring keys, screens and guide of the ST-10 passed')
}
async function st10ToolChange() {
  const page = await lathe({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const click = (name) => button(page, name)
  await click('Inside')
  await page.locator('.speed select').selectOption('0.25')
  const hold = await labeled(page, 'FEED HOLD').first().elementHandle()
  await click('MDI')
  await page.keyboard.type('T0707')
  await page.keyboard.press('Enter')
  await click('CYCLE START')
  await page.waitForFunction((el) => {
    if (document.querySelector('progress').value < 0.4) return false
    el.click()
    return true
  }, hold)
  await waitStatus(page, 'Held')
  const progress = () => page.locator('progress').evaluate((bar) => bar.value)
  const held = await progress()
  assert.ok(held < 0.9, 'Missed the turning turret')
  await shot(page, 'st10-index-held')
  await page.waitForTimeout(400)
  assert.equal(await progress(), held)
  await click('CYCLE START')
  await waitStatus(page, 'Ready')
  await screen(page).getByText('T0707', { exact: true }).first().waitFor()
  await shot(page, 'st10-index-done')
  await page.close()
  console.log('Turret index and feed hold passed')
}
async function st10Mobile() {
  const page = await lathe({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const tap = (name) => labeled(page, name).first().tap()
  await shot(page, 'st10-phone')
  await tap('Enlarge keys')
  const modal = page.getByRole('dialog')
  await labeled(modal, 'HANDLE JOG').tap()
  await tap('Jog')
  await labeled(modal, '-X').tap()
  await shot(page, 'st10-phone-jog')
  assert.ok(parseFloat(await modal.locator('.axis-read').first().locator('span').textContent()) < 304)
  await tap('Close')
  await checkScreens(page)
  for (const [width, height] of [
    [375, 667],
    [768, 1024],
    [1024, 768],
    [844, 390],
    [667, 375],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(200)
    const data = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      screen: document.querySelector('.bezel').getBoundingClientRect().width,
      keys: document.querySelector('.keypad').getBoundingClientRect().width,
      machine: document.querySelector('.world canvas').getBoundingClientRect().height,
    }))
    assert.ok(data.width <= width + 1, JSON.stringify(data))
    assert.ok(data.screen > 196 && data.keys > 196 && data.machine > 200, JSON.stringify(data))
    await shot(page, 'st10-' + width + 'x' + height)
    await tap('Setup')
    await shot(page, 'st10-setup-' + width + 'x' + height)
    const fits = await page
      .locator('.modal-setup')
      .evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1)
    assert.ok(fits, 'Setup controls clipped at ' + width + 'x' + height)
    await tap('Cancel')
  }
  await page.close()
  console.log('ST-10 touch and responsive layout checks passed')
}
try {
  // Name sections on the command line to run them as separate, independent processes.
  const sections = {
    desktop,
    toolChange,
    fanucDesktop,
    fanucToolChange,
    st10Desktop,
    st10ToolChange,
    ...(offline ? {} : { mobile, fanucMobile, st10Mobile, signIn }),
  }
  const chosen = process.argv.slice(2).filter((arg) => !arg.startsWith('--'))
  for (const name of chosen) assert.ok(Object.hasOwn(sections, name), 'Unknown section ' + name)
  for (const [name, run] of Object.entries(sections)) if (!chosen.length || chosen.includes(name)) await run()
  assert.deepEqual(errors, [])
  console.log('No browser errors or external network requests')
} catch (e) {
  // Show what was on screen when a check failed.
  for (const context of browser.contexts())
    for (const page of context.pages()) await shot(page, 'failure').catch(() => {})
  throw e
} finally {
  await browser.close()
  if (server) await server.close()
  if (errors.length) console.error(errors)
}
