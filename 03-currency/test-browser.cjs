const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const { currencies } = await import('./converter.mjs');
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || undefined,
    args: ['--disable-dev-shm-usage', '--disable-gpu'],
    headless: true
  });
  const errors = [];
  const failures = [];
  const passed = [];
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', request => failures.push(request.url()));
    page.setDefaultTimeout(4500);
    const entry = process.env.LAB3_URL || 'http://127.0.0.1:8000/03-currency/';
    const field = index => page.locator('[data-field="' + index + '"]');
    const chooser = index => page.locator('[data-choose="' + index + '"]');
    const choice = code => page.locator('[data-currency="' + code + '"]');
    const search = page.locator('#search');
    const keypad = key => page.locator('[data-key="' + key + '"]');
    const show = async (index, expected) => assert.equal(await field(index).innerText(), expected);
    const visible = async target => assert.ok(await target.isVisible(), 'expected visibility: ' + target);
    const hidden = async target => assert.ok(!await target.isVisible(), 'expected hidden: ' + target);
    const press = async (...keys) => { for (const key of keys) await keypad(key).click(); };
    const number = async index => Number((await field(index).innerText()).split(' ')[0].replace(',', '.'));
    const main = page.locator('#main-screen');
    const picker = page.locator('#picker-screen');

    const origin = new URL(entry).origin;
    await page.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    await page.goto(entry);
    await visible(main);
    await hidden(picker);
    await show(0, '7500 ₽');
    await show(1, '100 $');
    assert.equal(await field(0).getAttribute('aria-pressed'), 'true');
    assert.equal(await field(1).getAttribute('aria-pressed'), 'false');
    passed.push('entry and default pair');

    await press('AC', ...'1234567890', ',', '5', ',');
    await show(0, '1234567890,5 ₽');
    await press('Backspace', 'Backspace', '9', '9', '9');
    await show(0, '123456789099 ₽');
    await press('AC', '0', '0', ',', '5', 'Backspace', 'Backspace', 'Backspace');
    await show(0, '0 ₽');
    await show(1, '0 $');
    await page.keyboard.type('12.5');
    await show(0, '12,5 ₽');
    await page.keyboard.press('Backspace');
    await show(0, '12, ₽');
    await page.keyboard.press('Escape');
    await show(0, '0 ₽');
    await field(1).click();
    assert.equal(await field(1).getAttribute('aria-pressed'), 'true');
    assert.equal(await field(0).getAttribute('aria-pressed'), 'false');
    await press('1', '0', '0');
    await show(0, '7500 ₽');
    await show(1, '100 $');
    passed.push('keypad all keys, physical keyboard and reverse input');

    await chooser(0).click();
    await visible(picker);
    await hidden(main);
    assert.ok(await search.evaluate(el => document.activeElement === el));
    assert.equal(await picker.locator('[aria-pressed="true"]').count(), 2);
    await search.fill('zzz');
    assert.equal(await picker.locator('.empty').innerText(), 'Валюты не найдены');
    await search.fill('  япОнСкая   ');
    assert.equal(await picker.locator('[data-currency]').count(), 1);
    await choice('JPY').click();
    await visible(main);
    await hidden(picker);
    assert.ok(await chooser(0).evaluate(el => document.activeElement === el));
    assert.equal(await number(0), 15306.12244898);
    await chooser(0).click();
    assert.equal(await search.inputValue(), '');
    await search.fill('¥');
    assert.deepEqual(await picker.locator('[data-currency]').evaluateAll(els => els.map(el => el.dataset.currency)), ['CNY', 'JPY']);
    await page.locator('#back').click();
    await visible(main);
    assert.match(await chooser(0).innerText(), /JPY/);
    await chooser(1).click();
    await search.evaluate(el => { el.value = 'EUR'; el.dispatchEvent(new Event('change', {bubbles:true})); });
    assert.equal(await picker.locator('[data-currency]').count(), 1);
    await page.keyboard.press('Escape');
    await hidden(picker);
    assert.match(await chooser(1).innerText(), /USD/);
    passed.push('picker, first click after blur, input and change, search variations, cancellation and focus');

    for (let index = 0; index < 2; index++) {
      for (const {CharCode: code} of currencies) {
        await chooser(index).click();
        await search.fill(code.toLowerCase());
        await choice(code).click();
        await visible(main);
        assert.match(await chooser(index).innerText(), new RegExp('^' + code));
      }
    }
    await chooser(0).click();
    await choice('USD').click();
    await chooser(1).click();
    await choice('USD').click();
    await show(0, '100 $');
    await show(1, '100 $');
    await chooser(1).click();
    assert.equal(await picker.locator('[aria-pressed="true"]').count(), 1);
    await page.keyboard.press('Escape');
    passed.push('all 13 currency choices on both sides and same-currency case');

    await page.reload();
    await press('AC', ',', ...'00000000001');
    await show(0, '0,00000000001 ₽');
    assert.ok(await number(1) > 0, 'a valid nonzero source amount must not display as zero');
    assert.ok(Math.abs((await number(1)) / (1e-11 / 75) - 1) < 1e-7);
    await field(1).click();
    assert.ok(await number(1) > 0);
    passed.push('small nonzero conversion');

    await page.reload();
    for (const width of [320, 360, 430, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const target of [main, picker]) {
        if (target === picker) await chooser(0).click();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'horizontal overflow at ' + width);
        if (target === picker) await page.keyboard.press('Escape');
      }
    }
    if (process.env.LAB3_SCREENSHOTS) {
      await page.setViewportSize({width:430,height:800});
      await page.screenshot({path:path.join(process.env.LAB3_SCREENSHOTS, 'lab3-main.png')});
      await chooser(0).click();
      await search.fill('USD');
      await page.screenshot({path:path.join(process.env.LAB3_SCREENSHOTS, 'lab3-picker.png')});
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(failures, []);
    passed.push('reload, both layouts at five widths, no load or page errors');
    console.log(JSON.stringify({ entry, passed, errors, failures }, null, 2));
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
