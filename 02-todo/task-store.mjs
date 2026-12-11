export const STORAGE_KEY = 'surgu-todo-tasks-v1';

export function parseTasks(json) {
  try {
    const data = JSON.parse(json ?? '[]');
    if (!Array.isArray(data)) return [];
    const ids = new Set();
    return data.filter(task => {
      if (!task || typeof task.id !== 'string' || ids.has(task.id) ||
          typeof task.text !== 'string' || typeof task.done !== 'boolean') return false;
      ids.add(task.id);
      return true;
    });
  } catch {
    return [];
  }
}

export function browserTaskStorage(storage, warn = () => {}) {
  return {
    load() {
      try {
        return parseTasks(storage.getItem(STORAGE_KEY));
      } catch {
        warn();
        return [];
      }
    },
    save(tasks) {
      try {
        if (tasks.length) storage.setItem(STORAGE_KEY, JSON.stringify(tasks));
        else storage.removeItem(STORAGE_KEY);
      } catch {
        warn();
      }
    },
  };
}

const generateId = () => globalThis.crypto?.randomUUID?.() ??
  Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);

export class TaskList {
  #repository;
  #makeId;
  #tasks;

  constructor(repository, makeId = generateId) {
    this.#repository = repository;
    this.#makeId = makeId;
    this.#tasks = repository.load().map(task => ({ ...task }));
  }

  renameOrCreate(text, id = null) {
    const clean = text.trim();
    if (!clean || clean.length > 160) return false;
    if (id === null) {
      let unique = this.#makeId();
      for (let suffix = 1; this.#tasks.some(task => task.id === unique); suffix++) {
        unique = this.#makeId() + '-' + suffix;
      }
      this.#tasks.push({ id: unique, text: clean, done: false });
    } else {
      const task = this.#tasks.find(candidate => candidate.id === id);
      if (!task) return false;
      task.text = clean;
    }
    this.#repository.save(this.list());
    return true;
  }

  deleteItem(id) {
    const index = this.#tasks.findIndex(task => task.id === id);
    if (index < 0) return false;
    this.#tasks.splice(index, 1);
    this.#repository.save(this.list());
    return true;
  }

  setDone(id) {
    const task = this.#tasks.find(candidate => candidate.id === id);
    if (!task) return false;
    task.done = !task.done;
    this.#repository.save(this.list());
    return true;
  }

  list() {
    return this.#tasks.map(task => ({ ...task }));
  }
}
