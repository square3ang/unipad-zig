// Run with node --wasm-max-mem-pages=512 tests/wasm-memory.mjs (32 MiB).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const wasm = await readFile(process.argv[2] ?? 'web/ableton-converter.wasm');
const { instance: { exports: ex } } = await WebAssembly.instantiate(wasm);
function put(bytes) {
  const ptr = ex.wasm_alloc(bytes.length) >>> 0;
  assert(ptr);
  new Uint8Array(ex.memory.buffer, ptr, bytes.length).set(bytes);
  return ptr;
}

// Each pad evaluates many overlapping branches but produces few distinct events.
const branch = `<MidiEffectBranch>
  <DeviceChain><MidiToMidiDeviceChain><Devices>
    <MidiChord><Shift1><Manual Value="1" /></Shift1></MidiChord>
  </Devices></MidiToMidiDeviceChain></DeviceChain>
</MidiEffectBranch>`;
const als = gzipSync(`<Ableton><LiveSet><Tracks><MidiTrack>
  <DeviceChain><DeviceChain><Devices><MidiEffectGroupDevice>
    <Branches>${branch.repeat(1536)}</Branches>
  </MidiEffectGroupDevice></Devices></DeviceChain></DeviceChain>
</MidiTrack></Tracks></LiveSet></Ableton>`);
const name = Buffer.from('Lights.als');
const path = put(name);
assert.equal(ex.wasm_add_file(path, name.length, put(als), als.length), 1);
const rc = ex.wasm_convert(path, name.length);
const text = (ptr, len) => Buffer.from(ex.memory.buffer, ptr >>> 0, len).toString();
console.log('WASM bytes:', ex.memory.buffer.byteLength);
assert.equal(rc, 0, text(ex.wasm_last_error_ptr(), ex.wasm_last_error_len()));
const summary = JSON.parse(text(ex.wasm_out_json_ptr(), ex.wasm_out_json_len()));
assert.equal(summary.ledPads, 64);
assert(ex.memory.buffer.byteLength <= 32 * 1024 * 1024);
