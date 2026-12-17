import { parseDocument, isMap, isSeq, visit } from './yaml.mjs';
import { formatLists, proxyName } from './config.js';

function readYaml(text) {
  const doc = parseDocument(text, { merge: true, logLevel: 'silent' });
  if (doc.errors.length || !isMap(doc.contents)) {
    throw new Error('Проверьте синтаксис YAML и отступы.');
  }
  // Resolve aliases for preview only; edit the original YAML nodes on export.
  try {
    return { doc, data: doc.toJS({ maxAliasCount: 5000 }) };
  } catch {
    throw new Error('Не удалось прочитать ссылки на YAML-якоря.');
  }
}

function matcher(pattern, fallback) {
  if (!pattern) return () => fallback;
  const rules = String(pattern).split('`').map(part => {
    const insensitive = part.startsWith('(?i)');
    return new RegExp(insensitive ? part.slice(4) : part, insensitive ? 'i' : '');
  });
  return name => rules.some(rule => rule.test(name));
}

function describe(group, proxies, providers, name) {
  const members = group.proxies ?? [];
  if (!Array.isArray(members)) throw new Error(`В группе «${group.name}» ожидается список proxies.`);
  const auto = group['include-all'] || group['include-all-proxies'];
  const sources = group['include-all'] || group['include-all-providers']
    ? Object.keys(providers) : group.use ?? [];
  if (!Array.isArray(sources)) throw new Error(`Проверьте поле use в группе «${group.name}».`);
  let include, exclude;
  try {
    include = matcher(group.filter, true);
    exclude = matcher(group['exclude-filter'], false);
  } catch {
    throw new Error(`Не удалось разобрать фильтр группы «${group.name}».`);
  }
  const types = String(group['exclude-type'] ?? '').toLowerCase().split('|');
  const entries = new Set(members);
  const automatic = auto ? [...proxies.keys()].filter(include).sort() : [];
  for (const item of automatic) entries.add(item);
  let external = false;
  for (const source of sources) {
    const provider = providers[source];
    if (provider?.type !== 'inline' || !Array.isArray(provider.payload)) {
      external = true;
      continue;
    }
    for (const p of provider.payload) {
      if (p?.name && include(p.name) && !types.includes(p.type)) entries.add(p.name);
    }
  }
  const count = [...entries].filter(item => !exclude(item) && !types.includes(proxies.get(item))).length;
  const blocked = exclude(name) || types.includes('wireguard');
  return {
    name: group.name, icon: group.icon, count, external, blocked,
    autoMatch: auto && include(name) && !blocked,
    members, automatic, settings: group
  };
}

export function readGroups(text, filename) {
  const { doc, data } = readYaml(text);
  const groups = data['proxy-groups'];
  if (!Array.isArray(groups) || !groups.length || !isSeq(doc.get('proxy-groups'))) {
    throw new Error('Не найдены группы прокси. Выберите YAML с разделом proxy-groups.');
  }
  if (data.proxies != null && !Array.isArray(data.proxies)) {
    throw new Error('В разделе proxies ожидается список серверов.');
  }
  const proxies = new Map((data.proxies ?? []).map(p => [p?.name, p?.type]));
  const names = new Set(proxies.keys());
  for (const group of groups) {
    if (!group?.name || names.has(group.name)) throw new Error('У каждой группы должно быть уникальное имя.');
    names.add(group.name);
  }
  const providers = data['proxy-providers'] ?? {};
  const name = proxyName(names);
  const visible = [];
  groups.forEach((group, sourceIndex) => {
    if (group.hidden === true) return;
    visible.push({ sourceIndex, ...describe(group, proxies, providers, name) });
  });
  if (!visible.length) throw new Error('В конфиге нет видимых групп прокси.');
  return {
    doc, name, data, type: filename.replace(/\.(ya?ml|txt)$/i, '') || 'config',
    groups: visible
  };
}

export function mergeGroups(base, profile, selection) {
  if (!selection.size) throw new Error('Выберите хотя бы одну группу.');
  const { name, groups, data } = base;
  const doc = base.doc.clone();
  const proxy = doc.createNode({ name, ...profile.proxy });
  formatLists(proxy);
  if (!isSeq(doc.get('proxies'))) doc.set('proxies', doc.createNode(data.proxies ?? []));
  doc.get('proxies').add(proxy);
  const nodes = doc.get('proxy-groups').items;
  const selectedIndices = new Set([...selection].map(i => groups[i].sourceIndex));
  groups.forEach(group => {
    const index = group.sourceIndex;
    const chosen = selectedIndices.has(index);
    if (!chosen && !group.autoMatch) return;
    const settings = group.settings;
    if (!isMap(nodes[index])) nodes[index] = doc.createNode(settings);
    const node = nodes[index];
    if (!chosen) {
      // Prevent include-all from silently adding the new server to unselected groups.
      const current = settings['exclude-filter'];
      node.set('exclude-filter', [current, `^${name}$`].filter(Boolean).join('`'));
      return;
    }
    if (group.blocked) throw new Error(`Фильтр группы «${group.name}» исключает ProtonVPN.`);
    const members = [...new Set([...group.members, ...group.automatic, name])];
    if (settings['include-all']) {
      node.set('include-all', false);
      node.set('include-all-providers', true);
    }
    if (settings['include-all-proxies']) node.set('include-all-proxies', false);
    const list = doc.createNode(members);
    const previous = node.get('proxies');
    list.flow = previous?.flow ?? false;
    // Detach shared lists so changing one group cannot change another.
    if (previous?.anchor) {
      visit(doc, {
        Alias(_, alias) {
          if (alias.resolve(doc) === previous) return doc.createNode(group.members);
        }
      });
    }
    node.set('proxies', list);
  });
  const output = doc.toString({ lineWidth: 0, flowCollectionPadding: false });
  const result = readYaml(output).data;
  if (result.proxies.at(-1)?.name !== name ||
      result['proxy-groups'].some((g, i) => Boolean(g.proxies?.includes(name)) !== selectedIndices.has(i))) {
    throw new Error('Не удалось обновить выбранные группы. Проверьте ссылки и имена в YAML.');
  }
  return { name, output };
}
