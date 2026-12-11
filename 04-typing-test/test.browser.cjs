'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH || undefined,
    args: ['--disable-dev-shm-usage', '--disable-gpu'],
  });
  const errors = [];
  let checks = 0;
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 690 } });
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(pathToFileURL(path.resolve(__dirname, 'index.html')).href);
    await page.clock.install();
    const box = page.locator('#typing');
    const start = page.getByRole('button', { name: /Начать тест/ });
    const restart = page.getByRole('button', { name: /Заново/ });
    const next = page.getByRole('button', { name: /Следующий тест/ });
    const counter = () => page.locator('#counter').innerText();
    const target = () => page.locator('#target-text').textContent();
    const elapsed = () => page.locator('#elapsed').innerText();
    assert.equal(await start.isVisible(), true);
    assert.equal(await page.locator('#test-panel').isVisible(), false);
    await start.click();
    assert.equal(await box.evaluate(e => e === document.activeElement), true);
    assert.equal(await counter(), '30 с');
    checks++;
    for (const seconds of [15,30,60,120]) {
      await page.getByRole('button', { name: seconds + ' с', exact: true }).click();
      assert.equal(await counter(), seconds + ' с');
      await page.clock.fastForward(1400);
      assert.equal(await counter(), seconds + ' с', 'нет таймера до ввода');
      await page.keyboard.insertText((await target())[0]);
      await page.clock.fastForward(1100);
      assert.equal(await counter(), (seconds - 1) + ' с');
      await page.clock.fastForward(seconds * 1000 + 500);
      assert.equal(await box.isDisabled(), true);
      assert.equal(await elapsed(), seconds + ',0 с');
      assert.equal(await page.locator('#accuracy').innerText(), '100%');
      await restart.click();
      assert.equal(await box.isEnabled(), true);
      assert.equal(await box.inputValue(), '');
      checks++;
    }

    await page.getByRole('button',{name:'Слова',exact:true}).click();
    for (const count of [10,25,50,100]) {
      await page.getByRole('button', { name: String(count), exact: true }).click();
      const phrase = await target();
      assert.equal(phrase.split(' ').length, count);
      assert.equal(await counter(), '1 / ' + count);
      await page.clock.fastForward(2000);
      await box.fill(phrase.slice(0, -1));
      assert.equal(await box.isEnabled(), true, 'не завершать до последнего символа');
      await page.clock.fastForward(12345);
      assert.equal(await box.isEnabled(), true, 'нет временного лимита в режиме слов');
      await page.keyboard.insertText(phrase.at(-1));
      assert.equal(await box.isDisabled(), true, 'последний символ завершает тест');
      assert.equal(await page.locator('#accuracy').innerText(), '100%');
      await restart.click();
      assert.equal(await target(), phrase);
      assert.equal(await counter(), '1 / ' + count);
      await next.click();
      assert.notEqual(await target(), phrase);
      assert.equal((await target()).split(' ').length, count);
      assert.equal(await counter(), '1 / ' + count);
      checks++;
    }

    await page.getByRole('button',{name:'10',exact:true}).click();
    const [first, second] = (await target()).split(' ');
    await page.keyboard.insertText(first.slice(0, 1) + '🙂');
    assert.equal(await page.locator('#words .word').first().locator('.correct').count(), 1);
    assert.equal(await page.locator('#words .word').first().locator('.wrong').count(), 1);
    assert.equal(await page.locator('#words .word').first().evaluate(e => e.classList.contains('mixed')), true);
    await page.keyboard.press('Backspace');
    assert.equal(await page.locator('#words .wrong').count(), 0);
    await page.keyboard.insertText(first.slice(1) + '🙂  ' + second[0]);
    assert.equal(await page.locator('#words .word').first().locator('.extra').count(), 1);
    assert.equal(await page.locator('#words .extra-space').count(), 1);
    assert.equal(await page.locator('#words .word').nth(1).locator('.correct').count(), 1);
    assert.equal(await box.isEnabled(), true);
    checks++;

    // По мере набора длинного текста курсор должен оставаться видимым.
    await page.setViewportSize({ width: 320, height: 640 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.getByRole('button',{name:'100',exact:true}).click();
    await box.fill((await target()).split(' ').slice(0, 65).join(' ') + ' ');
    assert.ok(await page.locator('#viewport').evaluate(e => e.scrollTop > 0));
    const caret = await page.locator('#typing-area .caret').boundingBox();
    const viewport = await page.locator('#viewport').boundingBox();
    assert.ok(caret.y >= viewport.y && caret.y + caret.height <= viewport.y + viewport.height);
    checks++;

    // Длинная ошибочная последовательность не исчезает за правым краем.
    await restart.click();
    await box.fill('x'.repeat(70));
    assert.ok(await page.locator('#words .extra').count() > 50);
    const long = await page.locator('#viewport').evaluate(e => {
      const cursor = e.querySelector('.caret').getBoundingClientRect();
      const bounds = e.getBoundingClientRect();
      return { overflow: e.scrollWidth > e.clientWidth,
        visible: cursor.x >= bounds.left - 1 && cursor.x <= bounds.right + 1 &&
          cursor.y >= bounds.top - 1 && cursor.bottom <= bounds.bottom + 1 };
    });
    assert.deepEqual(long, { overflow: false, visible: true });
    checks++;
    assert.deepEqual(errors, []);
    if (process.env.LAB4_SHOT) await page.screenshot({path: process.env.LAB4_SHOT, fullPage: true});
  } finally { await browser.close(); }
  console.log(`Lab 4: ${checks} Chromium scenarios passed (all mode/length settings, start, completion, restart, next, error states, keyboard, 320 px viewport and scroll).`);
}
run().catch(error => { console.error(error); process.exitCode = 1; });
