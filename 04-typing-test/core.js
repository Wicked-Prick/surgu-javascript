(function (root) {
  'use strict';
  const paragraphs = [
    'Утром город просыпается медленно. Свет ложится на крыши, вдоль реки поднимается туман. Одинокий велосипедист едет мимо пустой остановки, пока в маленькой пекарне на углу уже пахнет свежим хлебом.',
    'После снегопада тропа стала белой и тихой. Иногда под ботинками хрустел лёд, а над деревьями слышались птицы. На склоне снег искрился, словно кто-то рассыпал по нему мелкое стекло.',
    'Хороший чертёж начинается с вопроса. Что именно нужно измерить? Потом появляются первые линии, исправления и пометки на полях. Иногда простой эскиз объясняет замысел лучше, чем длинное описание.',
    'Корабль отошёл от причала в сумерках. Береговые огни отражались в воде, и вдали медленно исчезали краны. Моряк на корме проверил канат, убрал перчатки и поднялся к остальным.',
    'В саду стало прохладнее. Ветер перевернул несколько страниц раскрытой книги, а потом совсем затих. Хозяйка сняла с верёвки бельё и оставила чашку на столе до возвращения гостей.',
    'Мы долго смотрели на карту. От станции до озера можно было пройти двумя дорогами: через холм или вдоль ручья. У каждого пути были свои трудности, поэтому решать пришлось вместе.',
    'Лестница скрипела на каждой третьей ступеньке. Сверху доносилась музыка, знакомая и одновременно чужая. Когда дверь открылась, разговоры замерли на мгновение, а потом снова наполнили комнату.',
    'Старый прожектор стоял в углу мастерской. На столе лежали винты и открытая коробка с инструментами. Нескольких деталей не хватало, но к вечеру мастер сумел вернуть прибору прежний свет.',
    'На вокзале время тянулось особенно медленно. Пассажиры переговаривались и время от времени поглядывали на табло. Потом из громкоговорителя прозвучал голос, и люди дружно направились к нужной платформе.'
  ];
  const banks = paragraphs.map(s => s.toLowerCase().split(' '));
  function generateText(variant, count) {
    // Чередуем исходные абзацы, чтобы локальный набор подходил и для длинных тестов.
    const all = [];
    for (let i = 0; all.length < count; i++) {
      all.push(...banks[((variant % banks.length) + i * 5) % banks.length]);
    }
    return all.slice(0, count).join(' ');
  }

  function evaluate(target, value) {
    const expected = target.split(' ');
    const actual = value.split(' ');
    const words = [];
    let correct = 0, wrong = 0, extra = 0, j = 0, caret = null;
    const prefix = [];
    while (j < actual.length - 1 && actual[j] === '') {
      prefix.push({ char: ' ', state: 'extra' });
      extra++; j++;
    }
    const leadingCount = j;
    for (let i = 0; i < expected.length; i++) {
      const expectedChars = Array.from(expected[i]);
      const typedChars = Array.from(actual[j] ?? '');
      const submitted = j < actual.length - 1;
      const active = j === actual.length - 1;
      const units = [];
      let hits = 0, misses = 0;
      for (let k = 0; k < Math.max(expectedChars.length, typedChars.length); k++) {
        const exp = expectedChars[k], got = typedChars[k];
        let state = 'pending', char = exp;
        if (got !== undefined) {
          if (exp === undefined) { state = 'extra'; char = got; extra++; misses++; }
          else if (exp === got) { state = 'correct'; hits++; correct++; }
          else { state = 'wrong'; misses++; wrong++; }
        } else if (submitted) {
          state = 'wrong'; misses++; wrong++;
        }
        units.push({ char, state });
      }
      const gaps = [];
      if (i < expected.length - 1) {
        gaps.push({ char: ' ', state: submitted ? 'separator' : 'pending' });
      } else if (submitted) {
        gaps.push({ char: ' ', state: 'extra' }); extra++;
      }
      if (active) caret = { word: i, char: typedChars.length };
      j++;
      // Один пробел разделяет соседние слова. Повторные и ведущие пробелы лишние.
      if (submitted) while (j < actual.length - 1 && actual[j] === '') {
        gaps.push({ char: ' ', state: 'extra' }); extra++; j++;
      }
      words.push({ units, gaps, mixed: hits > 0 && misses > 0, active });
    }
    const overflow = [];
    for (; j < actual.length; j++) {
      for (const char of actual[j] + (j < actual.length - 1 ? ' ' : '')) {
        overflow.push({ char, state: 'extra' }); extra++;
      }
    }
    const last = words.at(-1);
    const deliveredWords = actual.slice(leadingCount).filter(Boolean).length;
    const complete = deliveredWords >= expected.length &&
      (!last.active || last.units.every(unit => unit.state !== 'pending'));
    return { prefix, words, overflow, correct, wrong, extra, caret, complete };
  }

  function createTest(options) {
    const mode = options.mode;
    const size = options.size;
    let variant = options.variant ?? 0;
    let target, value, startedAt, endedAt, phase;
    const duration = mode === 'time' ? size * 1000 : Infinity;
    function reset() {
      target = generateText(variant, mode === 'words' ? size : 160);
      value = '';
      startedAt = null;
      endedAt = null;
      phase = 'ready';
      return view(0);
    }
    function finish(now) {
      phase = 'finished';
      endedAt = Math.min(now, startedAt + duration);
    }
    function tick(now) {
      if (phase === 'running' && now - startedAt >= duration) finish(now);
      return view(now);
    }
    function input(next, now) {
      if (phase === 'finished') return view(now);
      if (phase === 'ready') {
        if (!next) return view(now);
        phase = 'running';
        startedAt = now;
      }
      if (now - startedAt >= duration) return tick(now);
      value = String(next).replace(/[\r\n\t]/g, ' ');
      let assessment = evaluate(target, value);
      if (mode === 'time' && (assessment.complete || (assessment.caret?.word ?? 0) >= target.split(' ').length - 35)) {
        target = generateText(variant, target.split(' ').length + 160);
        assessment = evaluate(target, value);
      }
      if (mode === 'words' && assessment.complete) finish(now);
      return view(now, assessment);
    }
    function view(now, assessment = evaluate(target, value)) {
      const elapsed = startedAt === null ? 0 : Math.max(0, (endedAt ?? now) - startedAt);
      const total = assessment.correct + assessment.wrong + assessment.extra;
      return {
        mode, size, target, value, phase, elapsed, assessment,
        remaining: mode === 'time' ? Math.max(0, Math.ceil((duration - elapsed) / 1000)) : null,
        accuracy: total === 0 ? 100 : Math.round(100 * assessment.correct / total),
        speed: elapsed > 0 ? Math.round((assessment.correct / 5) / (elapsed / 60000)) : 0
      };
    }
    reset();
    return { input, tick, restart: reset, next: () => { variant++; return reset(); } };
  }

  const core = { evaluate, createTest, generateText };
  if (typeof module === 'object' && module.exports) module.exports = core;
  else root.TypingCore = core;
})(typeof globalThis === 'object' ? globalThis : this);
