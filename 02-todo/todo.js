"use strict";

const STORAGE_KEY = "surgu-todo-tasks-v1";

function parseTasks(json) {
  try {
    const data = JSON.parse(json ?? "[]");
    if (!Array.isArray(data)) return [];
    const ids = new Set();
    return data.filter(task => {
      if (!task || typeof task.id !== "string" || ids.has(task.id) ||
          typeof task.text !== "string" || typeof task.done !== "boolean") return false;
      ids.add(task.id);
      return true;
    });
  } catch {
    return [];
  }
}

function createStore(storage, warn = () => {}, makeId = () =>
  globalThis.crypto?.randomUUID?.() ??
  Date.now().toString(36) + "-" + Math.random().toString(36).slice(2)) {
  let tasks = [];
  try {
    tasks = parseTasks(storage.getItem(STORAGE_KEY));
  } catch {
    warn();
  }

  function save() {
    try {
      if (tasks.length) storage.setItem(STORAGE_KEY, JSON.stringify(tasks));
      else storage.removeItem(STORAGE_KEY);
    } catch {
      warn();
    }
  }

  function renameOrCreate(text, id = null) {
    const clean = text.trim();
    if (!clean || clean.length > 160) return false;
    if (id === null) {
      let unique = makeId();
      for (let suffix = 1; tasks.some(task => task.id === unique); suffix++) {
        unique = makeId() + "-" + suffix;
      }
      tasks.push({ id: unique, text: clean, done: false });
    } else {
      const task = tasks.find(candidate => candidate.id === id);
      if (!task) return false;
      task.text = clean;
    }
    save();
    return true;
  }

  function deleteItem(id) {
    const index = tasks.findIndex(task => task.id === id);
    if (index < 0) return false;
    tasks.splice(index, 1);
    save();
    return true;
  }

  function setDone(id) {
    const task = tasks.find(candidate => candidate.id === id);
    if (!task) return false;
    task.done = !task.done;
    save();
    return true;
  }

  return { renameOrCreate, deleteItem, setDone, list: () => tasks.map(task => ({ ...task })) };
}

function mount(doc) {
  const panel = doc.querySelector("#tasks");
  const empty = doc.querySelector("#empty");
  const count = doc.querySelector("#count");
  const warning = doc.querySelector("#storage-warning");
  const add = doc.querySelector("#add");
  const modal = doc.querySelector("#task-modal");
  const form = doc.querySelector("#task-form");
  const input = doc.querySelector("#task-text");
  const title = doc.querySelector("#modal-title");
  const template = doc.querySelector("#task-template");
  let editingId = null;
  let previousFocus = add;

  function warn() {
    warning.hidden = false;
    warning.textContent = "Хранилище недоступно. После перезагрузки изменения могут пропасть.";
  }

  // Доступ к свойству localStorage тоже может быть запрещён браузером.
  let storage;
  try {
    storage = doc.defaultView.localStorage;
  } catch {
    warn();
  }
  const store = createStore(storage, warn);

  function openModal(id = null, trigger = add) {
    previousFocus = trigger;
    editingId = id;
    const task = store.list().find(candidate => candidate.id === id);
    title.textContent = task ? "Редактирование задачи" : "Новая задача";
    input.value = task?.text ?? "";
    input.setCustomValidity("");
    modal.showModal();
    input.focus();
    if (task) input.select();
  }

  function closeModal() {
    form.reset();
    editingId = null;
    input.setCustomValidity("");
    modal.close();
  }

  function createTask() {
    if (!store.renameOrCreate(input.value, editingId)) {
      input.setCustomValidity("Введите название задачи (не более 160 символов).");
      input.reportValidity();
      return;
    }
    closeModal();
    renderTodoList();
    add.focus();
  }

  function deleteItem(id) {
    store.deleteItem(id);
    renderTodoList();
    add.focus();
  }

  function setDone(id) {
    store.setDone(id);
    renderTodoList();
    const item = [...panel.children].find(row => row.dataset.id === id);
    item?.querySelector("input").focus();
  }

  function renderTodoList() {
    const tasks = store.list();
    const fragment = doc.createDocumentFragment();
    for (const task of tasks) {
      const item = template.content.firstElementChild.cloneNode(true);
      item.dataset.id = task.id;
      const checkbox = item.querySelector("input");
      const edit = item.querySelector(".edit");
      const del = item.querySelector(".delete");
      checkbox.checked = task.done;
      item.classList.toggle("done", task.done);
      item.querySelector(".task-text").textContent = task.text;
      edit.setAttribute("aria-label", "Изменить: " + task.text);
      del.setAttribute("aria-label", "Удалить: " + task.text);
      checkbox.addEventListener("change", () => setDone(task.id));
      edit.addEventListener("click", () => openModal(task.id, edit));
      del.addEventListener("click", () => deleteItem(task.id));
      fragment.append(item);
    }
    panel.replaceChildren(fragment);
    empty.hidden = tasks.length > 0;
    count.textContent = "Выполнено: " + tasks.filter(task => task.done).length + " из " + tasks.length;
  }

  add.addEventListener("click", () => openModal());
  doc.querySelector("#cancel").addEventListener("click", closeModal);
  input.addEventListener("input", () => input.setCustomValidity(""));
  form.addEventListener("submit", event => {
    event.preventDefault();
    createTask();
  });
  modal.addEventListener("close", () => {
    // Уведомление о закрытии может прийти уже после открытия нового редактора.
    if (modal.open) return;
    form.reset();
    editingId = null;
    if (previousFocus.isConnected) previousFocus.focus();
  });
  renderTodoList();
}

if (typeof document !== "undefined") mount(document);
if (typeof module !== "undefined") module.exports = { createStore, parseTasks, STORAGE_KEY, mount };
