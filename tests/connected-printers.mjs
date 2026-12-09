import assert from 'node:assert/strict';
import {connectedPrinters} from '../mac-print/connected-printers.mjs';

const usbQueue = 'ippusb://Canon%20SELPHY%20CP1500._ipp._tcp.local./?uuid=abc';
const rawUsb = 'usb://Canon/Other?serial=012';
const direct = 'ipp://studio.local/ipp/print';
const localhost = 'ipp://localhost:54321/ipp/print';
const queues = [
  '_1122에 대한 기기: ' + usbQueue,
  'device for Canon_SELPHY_CP1500: ' + usbQueue,
  'device for unplugged: ' + usbQueue.replace('uuid=abc', 'uuid=def'),
  'device for Other_USB: ' + rawUsb,
  'device for Studio: ' + direct,
  'device for AirPrint: dnssd://Network%20Printer._ipps._tcp.local./',
  'device for disconnected: socket://old-host.local:9100'
].join('\n');
const network = 'ipps://network.local/ipp/print';
const services = ['local\tCanon SELPHY CP1500\tABC\t' + localhost,
  'remote\tCanon SELPHY CP1500\tdef\tipp://remote.local/ipp/print',
  'remote\tNetwork Printer\t\t' + network].join('\n');
let plugged = true;
const probes = [];
async function run(path, args) {
  if (path.endsWith('lpstat')) return queues;
  if (path.endsWith('ippfind')) return services; // An mDNS record can outlive a cable.
  if (path.endsWith('lpinfo')) return plugged ? 'network ipp\ndirect ' + rawUsb : 'network ipp';
  assert.ok(path.endsWith('ipptool'));
  const endpoint = args.at(-2);
  probes.push(endpoint);
  if (endpoint === network || (plugged && endpoint === localhost)) return '';
  throw Error('Unavailable');
}
const names = async () => (await connectedPrinters(run)).map(p => p.name);
assert.deepEqual(await names(), ['Canon_SELPHY_CP1500', 'Other_USB', 'AirPrint']);
assert.equal(probes.filter(p => p === localhost).length, 1);
plugged = false;
assert.deepEqual(await names(), ['AirPrint']);
plugged = true;
assert.deepEqual(await names(), ['Canon_SELPHY_CP1500', 'Other_USB', 'AirPrint']);
assert.deepEqual(await connectedPrinters(async path => {
  if (path.endsWith('lpstat')) return queues;
  throw Error('Discovery unavailable');
}), []);
console.log('PASS: physical discovery, duplicate USB queues, stale advertising, unplug and reconnect.');
