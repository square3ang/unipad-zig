// Run with node tests/wasm-lights.mjs [converter.wasm]
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const wasm = await WebAssembly.compile(await readFile(process.argv[2] ?? 'web/ableton-converter.wasm'));
const als = gzipSync(`<Ableton><LiveSet><Tracks><MidiTrack>
  <DeviceChain><DeviceChain><Devices><MidiEffectGroupDevice><Branches>
    <MidiEffectBranch>
      <ZoneSettings><KeyRange><Min Value="36"/><Max Value="36"/></KeyRange></ZoneSettings>
      <DeviceChain><MidiToMidiDeviceChain><Devices>
        <MxDeviceMidiEffect><LomId Value="13"/></MxDeviceMidiEffect>
      </Devices></MidiToMidiDeviceChain></DeviceChain>
    </MidiEffectBranch>
  </Branches></MidiEffectGroupDevice></Devices></DeviceChain></DeviceChain>
</MidiTrack></Tracks></LiveSet></Ableton>`);
// Two simultaneous LED slots with different colors.
const lights = Buffer.from('4d546864000000060000000101e04d54726b00000015009028150090291681708028000080290000ff2f00', 'hex');

for (const [file, separator] of [['0save', '\n'], ['DemoLights', '\n'], ['0save', '\r'], ['Lights.txt', '\r\n']]) {
  const { exports: ex } = await WebAssembly.instantiate(wasm);
  function put(bytes) {
    const ptr = ex.wasm_alloc(bytes.length) >>> 0;
    assert(ptr);
    new Uint8Array(ex.memory.buffer, ptr, bytes.length).set(bytes);
    return ptr;
  }
  function add(name, bytes) {
    const path = Buffer.from(name);
    const rc = ex.wasm_add_file(put(path), path.length, put(bytes), bytes.length);
    assert(rc >= 0);
  }
  add('Project/Demo.als', als);
  add('Project/DemoLights/flash.mid', lights);
  add(`Project/DemoLights/${file}`, Buffer.from([
    'id13temp1, id13temp1 120;',
    'id13midifile, id13midifile ./MIDIext/DemoLights/flash.mid;',
    'id13temp2, id13temp2 120;',
  ].join(separator)));
  assert.equal(ex.wasm_convert(put(Buffer.from('Demo')), 4), 0);
  const zip = Buffer.from(ex.memory.buffer, ex.wasm_out_zip_ptr(), ex.wasm_out_zip_len());
  const entry = 'keyLED/1 8 1 1';
  const start = zip.indexOf(entry);
  assert(start >= 0);
  const led = zip.subarray(start + entry.length, zip.indexOf('PK\x01\x02')).toString();
  assert.equal(led, 'on 7 1 auto 21\non 7 2 auto 22\ndelay 250\noff 7 1\noff 7 2\n', file);
}
