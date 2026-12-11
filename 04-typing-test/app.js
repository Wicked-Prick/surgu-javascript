'use strict';

const $ = id => document.getElementById(id);
const input = $('typing'), words = $('words'), viewport = $('viewport');
const sizes = $('sizes'), modes = $('modes');
const options = { time: [15, 30, 60, 120], words: [10, 25, 50, 100] };
const selected = { time: 30, words: 25 };
let mode = 'time', session, state, timer = null, announcedTarget = '', started = false;

function renderOptions() {
  for (const button of modes.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  }
  sizes.setAttribute('aria-label', mode === 'time' ? 'Продолжительность в секундах' : 'Количество слов');
  sizes.replaceChildren();
  for (const size of options[mode]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = mode === 'time' ? size + ' с' : String(size);
    button.dataset.size = size;
    button.setAttribute('aria-pressed', String(selected[mode] === size));
    sizes.append(button);
  }
}

function glyph(unit, caret = false) {
  const span = document.createElement('span');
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

function renderText() {
  const fragment = document.createDocumentFragment();
  const { assessment, phase } = state;
  const { caret } = assessment;
  let active;
  for (const unit of assessment.prefix) fragment.append(glyph(unit));
  for (const [i, word] of assessment.words.entries()) {
    const wrapper = document.createElement('span');
    wrapper.className = word.mixed ? 'word mixed' : 'word';
    const current = phase !== 'finished' && caret?.word === i;
    for (const [k, unit] of word.units.entries()) {
      const atCursor = current && k === caret.char;
      const character = glyph(unit, atCursor);
      if (atCursor) active = character;
      wrapper.append(character);
    }
    if (current && caret.char >= word.units.length) {
      const cursor = document.createElement('span');
      cursor.className = 'caret end';
      active = cursor;
      wrapper.append(cursor);
    }
    fragment.append(wrapper);
    for (const gap of word.gaps) fragment.append(glyph(gap));
  }
  for (const unit of assessment.overflow) fragment.append(glyph(unit));
  words.replaceChildren(fragment);
  if (state.target !== announcedTarget) {
    announcedTarget = state.target;
    $('target-text').textContent = state.target;
  }
  if (active) {
    const row = parseFloat(getComputedStyle(viewport).lineHeight);
    const top = active.getBoundingClientRect().top - words.getBoundingClientRect().top;
    viewport.scrollTop = Math.max(0, top - row);
  }
}

function renderStatus() {
  const { phase, size, remaining, assessment } = state;
  const complete = phase === 'finished';
  $('counter').textContent = mode === 'time' ? remaining + ' с'
    : (complete ? size : Math.min(size, (assessment.caret?.word ?? 0) + 1)) + ' / ' + size;
  $('instruction').textContent = complete ? 'Тест завершён' : phase === 'ready'
    ? 'Начни печатать, чтобы запустить тест' : 'Пробел отделяет слова';
  if (!complete) { $('results').hidden = true; return; }
  input.disabled = true;
  if (timer !== null) { clearInterval(timer); timer = null; }
  $('results').hidden = false;
  $('speed').textContent = state.speed;
  $('accuracy').textContent = state.accuracy + '%';
  $('elapsed').textContent = (state.elapsed / 1000).toFixed(1).replace('.', ',') + ' с';
}

function begin(snapshot, focus = true) {
  if (timer !== null) { clearInterval(timer); timer = null; }
  state = snapshot;
  input.disabled = false;
  input.value = '';
  viewport.scrollTop = 0;
  renderText();
  renderStatus();
  if (focus && started) input.focus({ preventScroll: true });
}

function configure(focus = true) {
  session = TypingCore.createTest({ mode, size: selected[mode] });
  renderOptions();
  begin(session.restart(), focus);
}

function commit() {
  state = session.input(input.value, performance.now());
  if (input.value !== state.value) input.value = state.value;
  renderText();
  renderStatus();
  if (state.phase !== 'running' || timer !== null) return;
  timer = setInterval(() => {
    state = session.tick(performance.now());
    if (state.phase === 'finished') renderText();
    renderStatus();
  }, 100);
}

input.addEventListener('input', event => { if (!event.isComposing) commit(); });
input.addEventListener('compositionend', commit);
input.addEventListener('paste', event => event.preventDefault());
input.addEventListener('drop', event => event.preventDefault());
input.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.isComposing) event.preventDefault();
});
modes.addEventListener('click', event => {
  const button = event.target.closest('button[data-mode]');
  if (!button || mode === button.dataset.mode) return;
  mode = button.dataset.mode;
  configure();
});
sizes.addEventListener('click', event => {
  const button = event.target.closest('button[data-size]');
  if (!button || selected[mode] === Number(button.dataset.size)) return;
  selected[mode] = Number(button.dataset.size);
  configure();
});
$('start').addEventListener('click', () => {
  started = true;
  $('intro').hidden = true;
  $('test-panel').hidden = false;
  input.focus({ preventScroll: true });
});
$('restart').addEventListener('click', () => begin(session.restart()));
$('next').addEventListener('click', () => begin(session.next()));
configure(false);
