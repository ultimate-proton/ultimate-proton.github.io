import { ultimate, proton, merge } from './config.js';
import { readGroups, mergeGroups } from './groups.js';

const el = id => document.getElementById(id);
const file = el('file');
const drop = el('drop');
const text = el('text');
const output = el('output');
const steps = [...document.querySelectorAll('li')];
const custom = Boolean(el('groups'));
const last = steps.length - 1;
const selection = new Set();
const devices = { Computer: '💻 Компьютер', Mobile: '📱 Телефон', Router: '🏡 Роутер' };
const titles = [el('title').textContent, 'Конфиг ProtonVPN', 'Конфиг готов'];
const prompts = [el('subtitle').textContent,
  custom ? 'Выберите файл WireGuard или AmneziaWG либо вставьте его содержимое.' :
    'Выберите файл WireGuard или AmneziaWG для группы AI.'];
if (custom) {
  titles.splice(2, 0, 'Выбор групп');
  prompts.push('Выберите группы для ProtonVPN. Количество серверов обновится при выборе.');
}
let step = 0;
let revision = 0;
let base, profile, result;
const filenames = ['', ''];

function message(value = '', error = false) {
  const node = el(step === last ? 'feedback' : 'status');
  node.classList.toggle('error', error);
  node.textContent = value;
}

function refresh() {
  const config = step ? profile : base;
  el('prompt').textContent = filenames[step] || 'Перетащите файл сюда';
  el('formats').textContent = step ? 'CONF, WG или TXT' : 'YAML, YML или TXT';
  el('choose').textContent = filenames[step] ? 'Заменить файл' : 'Выбрать файл';
  if (config && custom && !step) message(`Найдено групп: ${base.groups.length}`);
  else message(config ? `Тип конфига: ${devices[config.type] ?? config.type}` : '');
}

function updateSelection() {
  el('list').querySelectorAll('.group-count').forEach((counter, index) => {
    counter.textContent = base.groups[index].count + Number(selection.has(index));
  });
  const available = base.groups.filter(group => !group.blocked).length;
  el('total').textContent = `Выбрано: ${selection.size} из ${base.groups.length}`;
  el('all').textContent = selection.size === available ? 'Снять выбор' : 'Выбрать все';
  el('all').disabled = !available;
  el('next').disabled = !selection.size;
  message(available ? '' : 'Фильтры всех групп исключают ProtonVPN.', !available);
}

function renderGroups() {
  const rows = base.groups.map((group, index) => {
    const row = document.createElement('label');
    row.className = 'group-row';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = selection.has(index);
    box.disabled = group.blocked;
    box.onchange = () => {
      if (box.checked) selection.add(index);
      else selection.delete(index);
      updateSelection();
    };
    const title = document.createElement('span');
    title.className = 'group-name';
    title.textContent = group.name;
    row.append(box);
    const icon = String(group.icon ?? '');
    if (/^(https:\/\/|data:image\/)/i.test(icon)) {
      const img = document.createElement('img');
      img.alt = '';
      img.width = img.height = 26;
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.onerror = () => img.remove();
      img.src = icon;
      row.append(img);
    } else if (icon && icon.length <= 8 && !icon.includes('/')) {
      title.textContent = `${icon} ${group.name}`;
    }
    if (group.external) title.append(' *');
    if (group.blocked) title.append(' · исключён фильтром');
    const count = document.createElement('span');
    count.className = 'group-count';
    row.append(title, count);
    return row;
  });
  el('list').replaceChildren(...rows);
  el('external').hidden = !base.groups.some(g => g.external);
  updateSelection();
}

if (custom) {
  el('all').onclick = () => {
    const boxes = el('list').querySelectorAll('input');
    const select = [...boxes].some(box => !box.disabled && !box.checked);
    selection.clear();
    boxes.forEach((box, i) => {
      box.checked = select && !box.disabled;
      if (box.checked) selection.add(i);
    });
    updateSelection();
  };
  el('revise').onclick = () => show(2);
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
  el('subtitle').textContent = prompts[step] ?? (custom
    ? `${result.name} (${profile.type}) · Обновлено групп: ${selection.size}`
    : `${result.name} (${profile.type}) добавлен в группу AI · ${devices[base.type]}`);
  el('editor').hidden = step === last;
  el('result').hidden = step !== last;
  if (custom) el('groups').hidden = step !== 2;
  else el('mode').hidden = step !== 0;
  drop.hidden = step > 1;
  el('manual').hidden = step !== 1;
  el('back').hidden = step === 0;
  el('source').hidden = step !== 0;
  drop.classList.toggle('compact', step === 1);
  file.accept = step ? '.conf,.wg,.txt' : '.yaml,.yml,.txt';
  el('next').disabled = false;
  el('next').firstElementChild.textContent = step === last - 1 ? 'Готово' : 'Дальше';
  if (step === last) {
    output.value = result.output;
    message();
  } else if (step === 2) {
    renderGroups();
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
      selection.clear();
      base = custom ? readGroups(data, selected.name) : ultimate(data, selected.name);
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
el('back').onclick = () => show(step - 1);
el('next').onclick = () => {
  if (!base) return message(custom ? 'Выберите YAML-конфиг с группами прокси.' : 'Сначала выберите корректный файл Ultimate.', true);
  if (!step) return show(1);
  if (!profile) {
    if (!text.value.trim()) message('Выберите файл или вставьте конфиг ProtonVPN.', true);
    return text.focus();
  }
  if (custom && step === 1) return show(2);
  try {
    result = custom ? mergeGroups(base, profile, selection) : merge(base, profile);
    show(last);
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
  selection.clear();
  if (custom) el('list').replaceChildren();
  filenames.fill('');
  text.value = output.value = '';
  show(0);
};
