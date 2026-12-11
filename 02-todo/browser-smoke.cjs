"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright-core");

const url = process.env.TODO_TEST_URL || "http://127.0.0.1:8000/02-todo/";
const browserPath = process.env.BROWSER_PATH || process.env.CHROMIUM_EXECUTABLE;
const evidencePath = process.env.TODO_TEST_EVIDENCE;

async function main() {
  const { STORAGE_KEY } = await import("./task-store.mjs");
  const b = await chromium.launch({ executablePath: browserPath, headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    const p = await b.newPage({ viewport: { width: 320, height: 640 } });
    p.setDefaultTimeout(4000);
    const pageErrors = [];
    p.on("pageerror", e => pageErrors.push(String(e)));
    const task = p.locator("#tasks > li");
    const modal = p.getByRole("dialog");
    const input = p.getByRole("textbox", { name: "Название" });
    const plus = p.getByRole("button", { name: "Новая задача", exact: true });
    const save = p.getByRole("button", { name: "Сохранить", exact: true });
    const cancel = p.getByRole("button", { name: "Назад без сохранения", exact: true });
    const mark = async (label) => task.filter({hasText: label}).getByRole("checkbox").click();
    const rowTexts = () => task.locator(".task-text").allTextContents();
    const add = async value => {
      await plus.click();
      assert.equal(await input.inputValue(), "");
      await input.fill(value);
      await save.click();
      assert.equal(await modal.isVisible(), false);
    };
    const evidence = name => evidencePath && p.screenshot({path: path.join(evidencePath, name + ".png")});

    assert.equal((await p.goto(url))?.ok(), true);
    assert.equal(await p.getByText("Add a task to get started").isVisible(), true);
    await evidence("todo-empty");
    await plus.focus();
    await p.keyboard.press("Enter");
    assert.equal(await input.evaluate(e => e === document.activeElement), true);
    await save.click();
    assert.equal(await modal.isVisible(), true, "native required validation");
    await input.fill("   ");
    await save.click();
    assert.equal(await modal.isVisible(), true, "whitespace validation");
    assert.equal(await task.count(), 0);
    await input.fill("Отменённая задача");
    await cancel.click();
    assert.equal(await modal.isVisible(), false);
    assert.equal(await plus.evaluate(e => e === document.activeElement), true);
    await plus.click();
    await input.fill("Не сохранять после Escape");
    await p.keyboard.press("Escape");
    assert.equal(await modal.isVisible(), false);
    assert.deepEqual(await rowTexts(), []);

    // Native dialog queues its close event. A subsequent opening must keep its own input.
    const reopenedDraft = await p.evaluate(async () => {
      const dialog = document.querySelector("#task-modal");
      const open = document.querySelector("#add");
      const close = document.querySelector("#cancel");
      const field = document.querySelector("#task-text");
      open.click();
      const closed = new Promise(resolve => dialog.addEventListener("close", resolve, {once: true}));
      close.click();
      open.click();
      field.value = "Новый черновик";
      await closed;
      return field.value;
    });
    assert.equal(reopenedDraft, "Новый черновик");
    await cancel.click();

    await add("   Повторить Map  ");
    await add("<Текст>, ё🙂");
    await add("Повторить Map");
    assert.deepEqual(await rowTexts(), ["Повторить Map", "<Текст>, ё🙂", "Повторить Map"]);
    const ids = await task.evaluateAll(rows => rows.map(row => row.dataset.id));
    assert.equal(new Set(ids).size, 3, "duplicate labels still have unique IDs");
    assert.equal(await p.locator("#empty").isVisible(), false);
    assert.equal(await task.locator(".task-text").nth(1).locator("*").count(), 0, "title is plain text");
    await task.nth(1).getByRole("button", {name:/Изменить/}).click();
    assert.equal(await input.inputValue(), "<Текст>, ё🙂");
    await evidence("todo-editor");
    await input.fill("Уйти без правок");
    await p.keyboard.press("Escape");
    assert.equal((await rowTexts())[1], "<Текст>, ё🙂");
    await task.nth(1).getByRole("button", {name:/Изменить/}).click();
    await input.fill("Изменённая задача");
    await save.click();
    assert.deepEqual(await rowTexts(), ["Повторить Map", "Изменённая задача", "Повторить Map"]);
    assert.deepEqual(await task.evaluateAll(rows => rows.map(row => row.dataset.id)), ids, "edit keeps ID and order");

    await mark("Изменённая задача");
    assert.equal(await task.nth(1).getByRole("checkbox").isChecked(), true);
    assert.match(await task.nth(1).locator(".task-text").evaluate(e => getComputedStyle(e).textDecorationLine), /line-through/);
    await evidence("todo-filled");
    await p.reload();
    assert.equal(await task.nth(1).getByRole("checkbox").isChecked(), true);
    await mark("Изменённая задача");
    assert.equal(await task.nth(1).getByRole("checkbox").isChecked(), false);
    assert.equal(await task.nth(1).locator(".task-text").evaluate(e => getComputedStyle(e).textDecorationLine), "none");
    await p.reload();
    assert.equal(await task.nth(1).getByRole("checkbox").isChecked(), false);

    const long = "Ж".repeat(160);
    await add(long);
    await plus.click();
    await input.fill("X".repeat(161));
    assert.equal((await input.inputValue()).length, 160, "native max length enforced");
    await cancel.click();
    assert.equal((await rowTexts()).at(-1), long);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "no horizontal overflow at 320 px");

    await p.evaluate(() => localStorage.setItem("other-key", "keep"));
    await task.nth(2).getByRole("button", { name: /Удалить/ }).click();
    assert.deepEqual(await rowTexts(), ["Повторить Map", "Изменённая задача", long], "delete targets ID");
    for (let i = 0; i < 3; i++) await task.first().getByRole("button", { name: /Удалить/ }).click();
    assert.equal(await p.getByText("Add a task to get started").isVisible(), true);
    assert.equal(await p.evaluate(key => localStorage.getItem(key), STORAGE_KEY), null);
    assert.equal(await p.evaluate(() => localStorage.getItem("other-key")), "keep");
    await p.reload();
    assert.deepEqual(await rowTexts(), [], "deletion persisted");

    await p.evaluate(key => localStorage.setItem(key, "not json"), STORAGE_KEY);
    await p.reload();
    assert.deepEqual(await rowTexts(), [], "corrupt data does not crash");
    await add("После повреждённых данных");
    await p.reload();
    assert.deepEqual(await rowTexts(), ["После повреждённых данных"]);
    assert.deepEqual(pageErrors, []);
    const restricted = await b.newPage();
    await restricted.addInitScript(() => Object.defineProperty(window, "localStorage", {
      get() { throw new DOMException("Test blocked storage", "SecurityError"); },
    }));
    await restricted.goto(url);
    assert.equal(await restricted.locator("#storage-warning").isVisible(), true);
    await restricted.getByRole("button", {name: "Новая задача", exact:true}).click();
    await restricted.getByRole("textbox", {name: "Название"}).fill("Работает без хранилища");
    await restricted.getByRole("button", {name:"Сохранить", exact:true}).click();
    assert.equal(await restricted.getByText("Работает без хранилища").isVisible(), true);

    console.log("Chromium: PASS empty screen, keyboard entry, required/whitespace/max length, cancel/Escape/reopen, create/edit, duplicate IDs, text rendering, check+strike/uncheck, restore after reload, targeted deletion, unrelated key retention, corrupt/blocked storage, 320px layout; no uncaught errors");
  } finally { await b.close(); }
}

main().catch(e => { console.error(e); process.exitCode = 1; });
