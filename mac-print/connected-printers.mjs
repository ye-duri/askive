// CUPS keeps queues after their printers are unplugged. Match them to a live
// endpoint before offering a destination, then collapse aliases for that device.
const lookupArgs = scope => [
  '--' + scope, '--exec', '/usr/bin/printf', scope + '\t%s\t%s\t%s\n',
  '{service_name}', '{txt_UUID}', '{service_uri}', ';'
];
const serviceQuery = ['-T', '2', '_ipp._tcp', '_ipps._tcp',
  '(', ...lookupArgs('local'), ')', '--or', '(', ...lookupArgs('remote'), ')'];
const normalizeId = id => (id || '').replace(/^urn:uuid:/i, '').toLowerCase();

export async function connectedPrinters(run) {
  const read = (path, args) => run(path, args).catch(() => '');
  const configured = await read('/usr/bin/lpstat', ['-v']);
  const queues = [];
  for (const line of configured.split('\n')) {
    const match = /^device for ([^:]+): (.+)$/.exec(line) || /^(.+?)에 대한 기기: (.+)$/.exec(line);
    if (!match) continue;
    try {
      queues.push({name: match[1], uri: match[2].trim(), url: new URL(match[2])});
    } catch { /* Unknown backend or incomplete device URI. */ }
  }

  const viaService = queue => ['ippusb:', 'dnssd:', 'mdns:'].includes(queue.url.protocol);
  const viaIpp = queue => ['ipp:', 'ipps:', 'http:', 'https:'].includes(queue.url.protocol);
  const [bonjour, hardware] = await Promise.all([
    queues.some(viaService) ? read('/usr/bin/ippfind', serviceQuery) : '',
    queues.some(q => !viaService(q) && !viaIpp(q)) ? read('/usr/sbin/lpinfo', ['--timeout', '2', '-v']) : ''
  ]);
  const services = bonjour.trim().split('\n').map(line => {
    const [scope, name, id, endpoint] = line.split('\t');
    return {scope, name, id: normalizeId(id), endpoint};
  }).filter(s => /^ipps?:\/\//i.test(s.endpoint || ''));
  const attached = new Set(hardware.split('\n').flatMap(line => {
    const match = /^(?:direct|network|serial)\s+(\S+:\/\/\S+)\s*$/.exec(line);
    return match ? [match[1]] : [];
  }));
  const probes = new Map();
  function responding(endpoint) {
    if (!probes.has(endpoint)) {
      const probe = run('/usr/bin/ipptool', ['-T', '2', '-q', endpoint, '/usr/share/cups/ipptool/get-printer-attributes.test'])
        .then(() => true, () => false);
      probes.set(endpoint, probe);
    }
    return probes.get(endpoint);
  }
  const matches = await Promise.all(queues.map(async queue => {
    const {url, uri, name} = queue;
    let key = uri;
    let preferred = false;
    if (viaService(queue)) {
      let serviceName;
      try { serviceName = decodeURIComponent(url.hostname).replace(/\._(?:ipp|ipps|printer|pdl-datastream)\._tcp\..*$/i, ''); }
      catch { return; }
      const id = normalizeId(url.searchParams.get('uuid'));
      const service = services.find(s => (url.protocol !== 'ippusb:' || s.scope === 'local')
        && (id ? s.id === id : s.name.toLowerCase() === serviceName.toLowerCase()));
      if (!service || !await responding(service.endpoint)) return;
      key = service.id || service.endpoint;
      preferred = name.toLowerCase() === service.name.replace(/[^a-z0-9_.-]+/gi, '_').toLowerCase();
    } else if (viaIpp(queue)) {
      const endpoint = uri.replace(/^http(s?):/i, 'ipp$1:');
      if (!await responding(endpoint)) return;
      key = services.find(s => s.endpoint === endpoint)?.id || endpoint;
    } else if (!attached.has(uri)) {
      return;
    }
    return {key, preferred, printer: {name, uri}};
  }));
  const unique = new Map();
  for (const match of matches.filter(Boolean)) {
    if (!unique.has(match.key) || match.preferred && !unique.get(match.key).preferred) unique.set(match.key, match);
  }
  return Array.from(unique.values(), match => match.printer);
}
