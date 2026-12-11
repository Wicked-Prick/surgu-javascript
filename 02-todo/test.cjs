const assert = require("node:assert/strict");
const { test } = require("node:test");
const model = import("./task-store.mjs");
const ui = import("./todo-view.mjs");

function memory() {
  const data = new Map([["preexisting", "untouched"]]);
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
}
const createList = async (storage, warn, makeId) => {
  const { TaskList, browserTaskStorage } = await model;
  return new TaskList(browserTaskStorage(storage, warn), makeId);
};
test("create, rename, toggle and delete with persistent storage", async () => {
  const storage = memory();
  const { STORAGE_KEY } = await model;
  const app = await createList(storage, () => {}, () => "one");
  assert.equal(app.renameOrCreate("  Повторить Set  "), true);
  assert.deepEqual(app.list(), [{ id: "one", text: "Повторить Set", done: false }]);
  assert.equal(app.renameOrCreate("Проверить Map", "one"), true);
  assert.equal(app.setDone("one"), true);
  const reopened = await createList(storage);
  assert.deepEqual(reopened.list(), [{ id: "one", text: "Проверить Map", done: true }]);
  assert.equal(reopened.setDone("one"), true);
  assert.equal(reopened.list()[0].done, false);
  assert.equal(reopened.deleteItem("one"), true);
  assert.equal(storage.getItem(STORAGE_KEY), null);
  assert.equal(storage.getItem("preexisting"), "untouched");
});
test("different IDs, invalid input and missing IDs", async () => {
  const app = await createList(memory(), () => {}, () => "same");
  assert.equal(app.renameOrCreate("   "), false);
  assert.equal(app.renameOrCreate("x".repeat(161)), false);
  assert.equal(app.renameOrCreate("ok", "missing"), false);
  assert.equal(app.deleteItem("missing"), false);
  assert.equal(app.setDone("missing"), false);
  app.renameOrCreate("A");
  app.renameOrCreate("B");
  assert.deepEqual(app.list().map(x => x.id), ["same", "same-1"]);
});
test("malformed storage and duplicate records", async () => {
  const { parseTasks } = await model;
  assert.deepEqual(parseTasks("broken"), []);
  assert.deepEqual(parseTasks('{"a":1}'), []);
  assert.deepEqual(parseTasks('[null,{"id":"a","text":"ok","done":false},{"id":"a","text":"again","done":true}]'),
    [{id:"a",text:"ok",done:false}]);
});
test("session still works if browser blocks storage", async () => {
  let warnings = 0;
  const app = await createList(undefined, () => warnings++, () => "one");
  app.renameOrCreate("Черновик");
  assert.equal(app.list()[0].text, "Черновик");
  assert.equal(warnings, 2);
});
test("UI entry point wires dialog, edit, checkbox, and deletion", async () => {
  const { mountTodo } = await ui;
  function node() {
    return {
      events: {}, textContent: "", children: [], dataset: {}, isConnected: true,
      classList: { toggle(_, on) { this.done = on; } },
      setAttribute(key, value) { this[key] = value; },
      addEventListener(name, fn) { this.events[name] = fn; },
      emit(name) { this.events[name]?.({ preventDefault() {} }); },
      focus() {}, select() {},
      append(value) { this.children.push(value); },
      replaceChildren(fragment) { this.children = fragment.children; },
      setCustomValidity(text) { this.validationError = text; },
      reportValidity() {},
    };
  }
  const doc = { defaultView: { localStorage: memory() }, createDocumentFragment: node };
  const names = ["tasks","empty","count","storage-warning","add","task-modal","task-form","task-text","modal-title","task-template","cancel"];
  const elements = Object.fromEntries(names.map(name => ["#" + name, node()]));
  doc.querySelector = selector => elements[selector];
  const el = key => elements["#" + key];
  el("task-template").content = {firstElementChild: { cloneNode() {
    const row = node();
    const parts = Object.fromEntries(["input",".edit",".delete",".task-text"].map(part => [part,node()]));
    row.querySelector = selector => parts[selector];
    return row;
  }}};
  const form = el("task-form");
  const modal = el("task-modal");
  const input = el("task-text");
  const list = el("tasks");
  form.reset = () => { input.value = ""; };
  modal.showModal = () => { modal.open = true; };
  modal.close = () => { modal.open = false; modal.emit("close"); };
  mountTodo(doc);
  assert.equal(el("empty").hidden,false);
  el("add").emit("click");
  assert.equal(modal.open, true);
  input.value = "   ";
  form.emit("submit");
  assert.equal(modal.open,true);
  assert.ok(input.validationError);
  input.value = "<Список>";
  input.emit("input");
  form.emit("submit");
  assert.equal(modal.open,false);
  assert.equal(input.value,"");
  assert.equal(list.children[0].querySelector(".task-text").textContent,"<Список>");
  list.children[0].querySelector(".edit").emit("click");
  assert.equal(input.value,"<Список>");
  input.value = "Повторить Map";
  form.emit("submit");
  list.children[0].querySelector("input").emit("change");
  assert.equal(list.children[0].querySelector("input").checked,true);
  assert.equal(list.children[0].classList.done,true);
  mountTodo(doc);
  assert.equal(list.children[0].querySelector(".task-text").textContent,"Повторить Map");
  assert.equal(list.children[0].querySelector("input").checked,true);
  list.children[0].querySelector(".delete").emit("click");
  assert.equal(list.children.length,0);
  assert.equal(el("empty").hidden,false);
});

test("returned task records do not mutate the model", async () => {
  const list = await createList(memory(), () => {}, () => "one");
  list.renameOrCreate("Исходный заголовок");
  const snapshot = list.list();
  snapshot[0].text = "Внешнее изменение";
  snapshot.length = 0;
  assert.equal(list.list()[0].text, "Исходный заголовок");
});
