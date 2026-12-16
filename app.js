import { ultimate, proton, merge } from './config.js';

const el = id => document.getElementById(id);
const file = el('file');
const drop = el('drop');
const text = el('text');
const output = el('output');
const steps = [...document.querySelectorAll('li')];
const devices = { Computer: '💻 Компьютер', Mobile: '📱 Телефон', Router: '🏡 Роутер' };
const titles = ['Ультимативный конфиг', 'Конфиг Proton VPN', 'Конфиг готов'];
const prompts = [el('subtitle').textContent,
  'Выберите файл WireGuard или AmneziaWG для группы AI.'];
let step = 0;
let revision = 0;
let base, profile, result;
const filenames = ['', ''];

function message(value = '', error = false) {
  const node = el(step === 2 ? 'feedback' : 'status');
  node.classList.toggle('error', error);
  node.textContent = value;
}

function refresh() {
  const config = step ? profile : base;
  el('prompt').textContent = filenames[step] || 'Перетащите файл сюда';
  el('formats').textContent = step ? 'CONF, WG или TXT' : 'YAML, YML или TXT';
  el('choose').textContent = filenames[step] ? 'Заменить файл' : 'Выбрать файл';
  message(config ? `Тип конфига: ${devices[config.type] ?? config.type}` : '');
}

function show(index) {
  revision++;
  step = index;
  steps.forEach((item, n) => {
    item.classList.toggle('done', n < step);
    if (n === step) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
    item.firstElementChild.textContent = n < step ? '✓' : n + 1;
  });
  el('title').textContent = titles[step];
  el('subtitle').textContent = prompts[step] ?? `${result.name} (${profile.type}) добавлен в группу AI · ${devices[base.type]}`;
  el('editor').hidden = step === 2;
  el('result').hidden = step !== 2;
  el('manual').hidden = el('back').hidden = step !== 1;
  el('source').hidden = step !== 0;
  drop.classList.toggle('compact', step === 1);
  file.accept = step ? '.conf,.wg,.txt' : '.yaml,.yml,.txt';
  el('next').firstElementChild.textContent = step ? 'Готово' : 'Дальше';
  if (step === 2) {
    output.value = result.output;
    message();
  } else refresh();
  el('title').focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function parseProfile() {
  profile = null;
  refresh();
  if (!text.value.trim()) return;
  try {
    profile = proton(text.value);
    refresh();
  } catch (error) {
    message(error.message, true);
  }
}

async function load(files) {
  const request = ++revision;
  if (step) {
    profile = null;
    text.value = '';
  } else base = null;
  filenames[step] = '';
  refresh();
  if (files.length !== 1 || files[0].size > 5 * 1024 * 1024) {
    return message('Выберите один файл до 5 МБ.', true);
  }
  message('Читаем файл…');
  const selected = files[0];
  try {
    const data = await selected.text();
    if (request !== revision) return;
    if (!data.trim()) throw new Error('Файл пуст. Выберите другой.');
    if (step) {
      text.value = data;
      filenames[1] = selected.name;
      parseProfile();
    } else {
      base = ultimate(data, selected.name);
      filenames[0] = selected.name;
      refresh();
    }
  } catch (error) {
    if (request === revision) message(error.message, true);
  }
}

drop.onclick = () => file.click();
file.onchange = () => {
  if (file.files.length) load(file.files);
  file.value = '';
};
drop.ondragover = event => {
  event.preventDefault();
  drop.classList.add('drag');
};
drop.ondragleave = () => drop.classList.remove('drag');
drop.ondrop = event => {
  event.preventDefault();
  drop.classList.remove('drag');
  load(event.dataTransfer.files);
};
text.oninput = () => {
  revision++;
  filenames[1] = '';
  parseProfile();
};
el('back').onclick = () => show(0);
el('next').onclick = () => {
  if (!base) return message('Сначала выберите корректный файл Ultimate.', true);
  if (!step) return show(1);
  if (!profile) {
    if (!text.value.trim()) message('Выберите файл или вставьте конфиг Proton VPN.', true);
    return text.focus();
  }
  try {
    result = merge(base, profile);
    show(2);
  } catch (error) {
    message(error.message, true);
  }
};
el('save').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([result.output], { type: 'application/yaml' }));
  link.download = `${base.type}-Proton.yaml`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  message(`Скачивание ${link.download} началось.`);
};
el('copyBtn').onclick = async () => {
  try {
    await navigator.clipboard.writeText(result.output);
    message('Конфиг скопирован.');
  } catch {
    output.focus();
    output.select();
    message('Текст выделен. Выберите «Копировать» в меню устройства.', true);
  }
};
el('reset').onclick = () => {
  base = profile = result = null;
  filenames.fill('');
  text.value = output.value = '';
  show(0);
};
