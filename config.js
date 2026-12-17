import { Document, parseDocument, isSeq, isMap } from './yaml.mjs';

function check(test, message) {
  if (!test) throw new Error(message);
}

export function ultimate(text, filename = '') {
  const doc = parseDocument(text, { logLevel: 'silent' });
  check(!doc.errors.length && isMap(doc.contents), 'Не удалось прочитать YAML. Проверьте формат и отступы.');
  const proxies = doc.get('proxies');
  const groups = doc.get('proxy-groups');
  check(isSeq(proxies) && isSeq(groups), 'Нужен конфиг Ultimate с разделами proxies и proxy-groups.');
  const group = groups.items.find(g => isMap(g) && g.get('name') === 'AI');
  const members = group?.get('proxies');
  check(isSeq(members), 'Не найден список прокси в группе AI.');
  const names = new Set([...proxies.items, ...groups.items].filter(isMap).map(n => n.get('name')));
  const router = doc.has('tproxy-port') || doc.has('routing-mark');
  const mobile = doc.hasIn(['rule-providers', 'ru-apps']) || doc.get('rules')?.items?.some(r => /^RULE-SET,ru-apps,/.test(r?.value));
  const desktop = proxies.items.some(p => isMap(p) && p.get('server') === '162.159.192.2');
  const fallback = ['Computer', 'Mobile', 'Router'].find(n => filename.toLowerCase().includes(n.toLowerCase()));
  const type = router ? 'Router' : mobile ? 'Mobile' : desktop ? 'Computer' : fallback;
  check(type, 'Не удалось определить тип. Выберите Computer.yaml, Mobile.yaml или Router.yaml.');
  return { text, type, names, proxies, members, group };
}

function fields(text) {
  const sections = new Map();
  let section;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split(/[;#]/, 1)[0].trim();
    if (!line) continue;
    if (/^\[(Interface|Peer)\]$/i.test(line)) {
      const name = line.toLowerCase();
      check(!sections.has(name), 'Выберите конфиг с одним Interface и одним Peer.');
      section = Object.create(null);
      sections.set(name, section);
      continue;
    }
    const pair = line.match(/^(\w+)\s*=\s*(.+)$/);
    check(section && pair, 'Проверьте секции [Interface], [Peer] и строки параметров.');
    const key = pair[1].toLowerCase();
    if (key in section && ['address','dns','allowedips'].includes(key)) section[key] += ',' + pair[2];
    else {
      check(!(key in section), 'В конфиге есть повторяющиеся параметры.');
      section[key] = pair[2];
    }
  }
  check(sections.size === 2, 'Нужны обе секции: [Interface] и [Peer].');
  return [sections.get('[interface]'), sections.get('[peer]')];
}

function key(value, name) {
  check(/^[A-Za-z0-9+/]{43}=$/.test(value), `Проверьте ${name}: нужен ключ WireGuard в Base64.`);
  return value;
}

function number(value, min = 0) {
  check(/^\d+$/.test(value) && +value >= min && +value <= 65535, 'Проверьте числовые параметры конфига.');
  return +value;
}

const v3 = ['header-protection-key', 'content-padding-addition', 'rekey-after-time',
  'rekey-timeout', 'reject-after-time', 'keepalive-timeout', 'max-handshake-attempts'];

function amnezia(input) {
  const options = {};
  let version = 0;
  for (const [k, value] of Object.entries(input)) {
    const field = v3.find(item => item.replaceAll('-', '') === k);
    let level;
    if (['randomtrailers', 'disablecookies'].includes(k)) {
      check(/^(on|off|true|false|1|0)$/i.test(value), 'Проверьте RandomTrailers и DisableCookies.');
      options[k === 'randomtrailers' ? 'random-trailers' : 'disable-cookies'] = /^(on|true|1)$/i.test(value);
      level = 3.1;
    } else if (field) {
      if (field === 'header-protection-key') key(value, 'HeaderProtectionKey');
      else check(/^\d+(-\d+)?$/.test(value), `Проверьте диапазон ${field}.`);
      options[field] = value;
      level = 3;
    } else if (/^(jc|jmin|jmax|s[1-4]|itime)$/.test(k)) {
      options[k] = number(value);
      level = k === 'itime' ? 1.5 : /^s[34]$/.test(k) ? 2 : 1;
    } else if (/^h[1-4]$/.test(k)) {
      check(/^\d+(-\d+)?$/.test(value), `Проверьте ${k.toUpperCase()}.`);
      options[k] = value;
      level = value.includes('-') ? 2 : 1;
    } else if (/^(i[1-5]|j[1-3])$/.test(k)) {
      options[k] = value;
      level = 1.5;
    } else continue;
    version = Math.max(version, level);
  }
  if (version >= 3) {
    check(!Object.keys(options).some(k => /^(j[1-3]|itime)$/.test(k)), 'Параметры AWG 1.5 несовместимы с AWG 3.');
    options.version = 3;
  }
  return { options, version };
}

export function proton(text) {
  const [i, p] = fields(text);
  const endpoint = p.endpoint?.match(/^(?:\[([a-f\d:]+)\]|([\w.-]+)):(\d+)$/i);
  check(endpoint, 'Укажите Endpoint в формате сервер:порт.');
  const proxy = {
    type: 'wireguard', server: endpoint[1] || endpoint[2], port: number(endpoint[3], 1),
    'private-key': key(i.privatekey, 'PrivateKey'), 'public-key': key(p.publickey, 'PublicKey'),
    udp: true, mtu: number(i.mtu ?? 1380, 1)
  };
  check(i.address, 'В секции [Interface] нужен Address.');
  for (const address of i.address.split(/\s*,\s*/)) {
    const ip = address.split('/')[0];
    const ipv6 = ip.includes(':');
    let valid = false;
    try {
      valid = ipv6 ? new URL(`http://[${ip}]`).hostname.startsWith('[')
        : /^\d+(\.\d+){3}$/.test(ip) && new URL(`http://${ip}`).hostname === ip;
    } catch {}
    check(valid, 'Проверьте IP в Address.');
    proxy[ipv6 ? 'ipv6' : 'ip'] = ip;
  }
  if (i.dns) {
    proxy.dns = i.dns.split(/\s*,\s*/);
    proxy['remote-dns-resolve'] = true;
  }
  if (p.presharedkey) proxy['pre-shared-key'] = key(p.presharedkey, 'PresharedKey');
  if (p.persistentkeepalive && p.persistentkeepalive !== 'off') proxy['persistent-keepalive'] = number(p.persistentkeepalive);
  if (p.allowedips) proxy['allowed-ips'] = p.allowedips.split(/\s*,\s*/);
  const { options, version } = amnezia(i);
  if (version) proxy['amnezia-wg-option'] = options;
  return { proxy, type: version ? `AWG ${version.toFixed(1)}` : 'WireGuard' };
}

// Mihomo appends sorted include-all-proxies matches after every explicit entry.
function automaticMembers({ group, proxies, members }) {
  const filter = group.get('filter');
  const patterns = filter ? filter.split('`').map(part => new RegExp(part, 'u')) : [];
  const listed = new Set(members.items.map(item => item.value));
  // Keep exclude-filter on the group: Mihomo applies it to explicit entries too.
  return proxies.items.filter(isMap).map(item => item.get('name'))
    .filter(name => name && !listed.has(name) && (!patterns.length || patterns.some(re => re.test(name))))
    .sort();
}

export function proxyName(names) {
  let name = 'ProtonVPN';
  for (let n = 2; names.has(name); n++) name = `ProtonVPN ${n}`;
  return name;
}

export function formatLists(proxy) {
  for (const field of ['dns', 'allowed-ips']) {
    const list = proxy.get(field);
    if (!isSeq(list)) continue;
    list.flow = true;
    for (const item of list.items) item.type = 'QUOTE_SINGLE';
  }
}

export function merge(base, profile) {
  const name = proxyName(base.names);
  const { text } = base;
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  function insertion(seq, values) {
    const doc = new Document(values);
    if (seq === base.proxies) formatLists(doc.contents.items[0]);
    const options = { lineWidth: 0, flowCollectionPadding: false };
    if (seq.flow) {
      const pos = seq.items.at(-1)?.range[1] ?? seq.range[0] + 1;
      doc.contents.flow = true;
      const items = doc.toString(options).trimEnd().slice(1, -1);
      return [pos, (seq.items.length ? ', ' : '') + items];
    }
    const pos = seq.range[1];
    const indent = ' '.repeat(seq.range[0] - text.lastIndexOf('\n', seq.range[0]) - 1);
    const lines = doc.toString(options).trimEnd().split('\n');
    return [pos, (text[pos - 1] === '\n' ? '' : newline) + lines.map(l => indent + l).join(newline) + newline];
  }
  const edits = [insertion(base.proxies, [{ name, ...profile.proxy }])];
  const auto = base.group.get('include-all-proxies', true);
  const additions = [];
  if (auto?.value === true) {
    additions.push(...automaticMembers(base));
    edits.push([auto.range[0], 'false', auto.range[1]]);
  }
  edits.push(insertion(base.members, [...additions, name]));
  let output = text;
  for (const [pos, data, end = pos] of edits.sort((a,b) => b[0] - a[0])) {
    output = output.slice(0, pos) + data + output.slice(end);
  }
  const result = ultimate(output, base.type);
  check(result.names.has(name) && result.members.items.at(-1)?.value === name, 'Не удалось обновить группу AI.');
  return { name, output };
}
