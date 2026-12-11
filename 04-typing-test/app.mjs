import { TypingSession } from './core.mjs';

const options = { time: [15, 30, 60, 120], words: [10, 25, 50, 100] };

export class TypingTestApp {
  #document;
  #input;
  #words;
  #viewport;
  #modes;
  #sizes;
  #now;
  #scheduleTick;
  #cancelTick;
  #computedStyle;
  #selected = { time: 30, words: 25 };
  #mode = 'time';
  #session;
  #state;
  #timer = null;
  #announcedTarget = '';
  #started = false;

  constructor(document, {
    now = () => performance.now(),
    scheduleTick = (fn, delay) => setInterval(fn, delay),
    cancelTick = handle => clearInterval(handle),
    computedStyle = element => getComputedStyle(element)
  } = {}) {
    this.#document = document;
    this.#now = now;
    this.#scheduleTick = scheduleTick;
    this.#cancelTick = cancelTick;
    this.#computedStyle = computedStyle;
    this.#input = this.#element('typing');
    this.#words = this.#element('words');
    this.#viewport = this.#element('viewport');
    this.#modes = this.#element('modes');
    this.#sizes = this.#element('sizes');
    this.#bindEvents();
    this.#configure(false);
  }

  #element(id) {
    return this.#document.getElementById(id);
  }

  #bindEvents() {
    this.#input.addEventListener('input', event => { if (!event.isComposing) this.#commit(); });
    this.#input.addEventListener('compositionend', () => this.#commit());
    this.#input.addEventListener('paste', event => event.preventDefault());
    this.#input.addEventListener('drop', event => event.preventDefault());
    this.#input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing) event.preventDefault();
    });
    this.#modes.addEventListener('click', event => {
      const button = event.target.closest('button[data-mode]');
      if (!button || this.#mode === button.dataset.mode) return;
      this.#mode = button.dataset.mode;
      this.#configure();
    });
    this.#sizes.addEventListener('click', event => {
      const button = event.target.closest('button[data-size]');
      if (!button || this.#selected[this.#mode] === Number(button.dataset.size)) return;
      this.#selected[this.#mode] = Number(button.dataset.size);
      this.#configure();
    });
    this.#element('start').addEventListener('click', () => {
      this.#started = true;
      this.#element('intro').hidden = true;
      this.#element('test-panel').hidden = false;
      this.#input.focus({ preventScroll: true });
    });
    this.#element('restart').addEventListener('click', () => this.#begin(this.#session.restart()));
    this.#element('next').addEventListener('click', () => this.#begin(this.#session.next()));
  }

  #renderOptions() {
    for (const button of this.#modes.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === this.#mode));
    }
    this.#sizes.setAttribute('aria-label', this.#mode === 'time' ? 'Продолжительность в секундах' : 'Количество слов');
    this.#sizes.replaceChildren();
    for (const size of options[this.#mode]) {
      const button = this.#document.createElement('button');
      button.type = 'button';
      button.textContent = this.#mode === 'time' ? size + ' с' : String(size);
      button.dataset.size = size;
      button.setAttribute('aria-pressed', String(this.#selected[this.#mode] === size));
      this.#sizes.append(button);
    }
  }

  #glyph(unit, caret = false) {
    const span = this.#document.createElement('span');
    span.className = unit.state;
    if (caret) span.classList.add('caret');
    if (unit.char === ' ' && unit.state === 'extra') {
      span.classList.add('extra-space');
      span.textContent = '·';
      span.title = 'Лишний пробел';
    } else {
      span.textContent = unit.char;
    }
    return span;
  }

  #renderText() {
    const fragment = this.#document.createDocumentFragment();
    const { assessment, phase } = this.#state;
    const { caret } = assessment;
    let active;
    for (const unit of assessment.prefix) fragment.append(this.#glyph(unit));
    for (const [i, word] of assessment.words.entries()) {
      const wrapper = this.#document.createElement('span');
      wrapper.className = word.mixed ? 'word mixed' : 'word';
      const current = phase !== 'finished' && caret?.word === i;
      for (const [k, unit] of word.units.entries()) {
        const atCursor = current && k === caret.char;
        const character = this.#glyph(unit, atCursor);
        if (atCursor) active = character;
        wrapper.append(character);
      }
      if (current && caret.char >= word.units.length) {
        const cursor = this.#document.createElement('span');
        cursor.className = 'caret end';
        active = cursor;
        wrapper.append(cursor);
      }
      fragment.append(wrapper);
      for (const gap of word.gaps) fragment.append(this.#glyph(gap));
    }
    for (const unit of assessment.overflow) fragment.append(this.#glyph(unit));
    this.#words.replaceChildren(fragment);
    if (this.#state.target !== this.#announcedTarget) {
      this.#announcedTarget = this.#state.target;
      this.#element('target-text').textContent = this.#state.target;
    }
    if (active) {
      const row = parseFloat(this.#computedStyle(this.#viewport).lineHeight);
      const top = active.getBoundingClientRect().top - this.#words.getBoundingClientRect().top;
      this.#viewport.scrollTop = Math.max(0, top - row);
    }
  }

  #renderStatus() {
    const { phase, size, remaining, assessment } = this.#state;
    const complete = phase === 'finished';
    this.#element('counter').textContent = this.#mode === 'time' ? remaining + ' с'
      : (complete ? size : Math.min(size, (assessment.caret?.word ?? 0) + 1)) + ' / ' + size;
    this.#element('instruction').textContent = complete ? 'Тест завершён' : phase === 'ready'
      ? 'Начни печатать, чтобы запустить тест' : 'Пробел отделяет слова';
    if (!complete) { this.#element('results').hidden = true; return; }
    this.#input.disabled = true;
    if (this.#timer !== null) { this.#cancelTick(this.#timer); this.#timer = null; }
    this.#element('results').hidden = false;
    this.#element('speed').textContent = this.#state.speed;
    this.#element('accuracy').textContent = this.#state.accuracy + '%';
    this.#element('elapsed').textContent = (this.#state.elapsed / 1000).toFixed(1).replace('.', ',') + ' с';
  }

  #begin(snapshot, focus = true) {
    if (this.#timer !== null) { this.#cancelTick(this.#timer); this.#timer = null; }
    this.#state = snapshot;
    this.#input.disabled = false;
    this.#input.value = '';
    this.#viewport.scrollTop = 0;
    this.#renderText();
    this.#renderStatus();
    if (focus && this.#started) this.#input.focus({ preventScroll: true });
  }

  #configure(focus = true) {
    this.#session = new TypingSession({ mode: this.#mode, size: this.#selected[this.#mode] });
    this.#renderOptions();
    this.#begin(this.#session.restart(), focus);
  }

  #commit() {
    this.#state = this.#session.input(this.#input.value, this.#now());
    if (this.#input.value !== this.#state.value) this.#input.value = this.#state.value;
    this.#renderText();
    this.#renderStatus();
    if (this.#state.phase !== 'running' || this.#timer !== null) return;
    this.#timer = this.#scheduleTick(() => {
      this.#state = this.#session.tick(this.#now());
      if (this.#state.phase === 'finished') this.#renderText();
      this.#renderStatus();
    }, 100);
  }
}
