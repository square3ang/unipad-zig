// node --wasm-max-mem-pages=4096 tests/wasm-aiff.mjs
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
function add(name, bytes) {
  const path = put(Buffer.from(name));
  const data = put(bytes);
  assert.equal(ex.wasm_add_file(path, name.length, data, bytes.length), 1);
  ex.wasm_free(data, bytes.length);
  ex.wasm_free(path, name.length);
}

// 36.88 MB of silent stereo PCM, with a single marker to check byte order.
const pcm = Buffer.alloc(36_880_000 + 54);
pcm.write('FORM');
pcm.writeUInt32BE(pcm.length - 8, 4);
pcm.write('AIFFCOMM', 8);
pcm.writeUInt32BE(18, 16);
pcm.writeUInt16BE(2, 20);
pcm.writeUInt32BE((pcm.length - 54) / 4, 22);
pcm.writeUInt16BE(16, 26);
pcm.write('400eac44000000000000', 28, 'hex');
pcm.write('SSND', 38);
pcm.writeUInt32BE(pcm.length - 46, 42);
pcm.writeUInt16BE(0x1234, 54 + 400);
add('Samples/source.aiff', pcm);
const branches = Array.from({ length: 8 }, (_, i) => `<DrumBranch>
  <OriginalSimpler><MultiSamplePart>
    <SampleStart Value="${100 * i}"/><SampleEnd Value="${100 * (i + 1)}"/>
    <SampleRef><FileRef><Name Value="source.aiff"/></FileRef></SampleRef>
  </MultiSamplePart></OriginalSimpler>
  <BranchInfo><ReceivingNote Value="${36 + i}"/></BranchInfo>
</DrumBranch>`).join('');
add('Demo.als', gzipSync(`<Ableton><LiveSet><Tracks><MidiTrack><DrumGroupDevice>
  <Branches>${branches}</Branches>
</DrumGroupDevice></MidiTrack></Tracks></LiveSet></Ableton>`));
const rc = ex.wasm_convert(put(Buffer.from('Demo')), 4);
const read = (ptr, len) => Buffer.from(ex.memory.buffer, ptr >>> 0, len);
assert.equal(rc, 0, read(ex.wasm_last_error_ptr(), ex.wasm_last_error_len()).toString());
const zip = read(ex.wasm_out_zip_ptr(), ex.wasm_out_zip_len());
assert(zip.length < 8192);
for (let i = 0; i < 8; i++) {
  const name = `sounds/s_000${i}.wav`;
  const start = zip.indexOf(name);
  assert(start >= 0, name);
  const wav = zip.subarray(start + name.length);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(24), 44100);
  assert.equal(wav.readUInt32LE(40), 400);
  assert.equal(wav.readUInt16LE(44), i === 1 ? 0x1234 : 0);
}
console.log('WASM bytes:', ex.memory.buffer.byteLength, 'ZIP bytes:', zip.length);
