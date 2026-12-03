import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RECORD_FILE_CHARS, fileCharsLeft, toAttachment } from './attachments';

const file = (name: string, type: string, size: number) => ({ name, type, size }) as File;
const tools = { read: async () => 'data:x;base64,aGk=', shrink: async () => 'data:image/jpeg;base64,aGk=' };

test('a small file is kept as it is, a large picture is shrunk, a large PDF is not kept', async () => {
  assert.equal((await toAttachment(file('a.pdf', 'application/pdf', 100), RECORD_FILE_CHARS, tools)).dataUrl, 'data:x;base64,aGk=');
  const photo = await toAttachment(file('IMG.PNG', 'image/png', 4_000_000), RECORD_FILE_CHARS, tools);
  assert.deepEqual([photo.name, photo.mimeType], ['IMG.jpg', 'image/jpeg']);
  assert.equal((await toAttachment(file('b.pdf', 'application/pdf', 4_000_000), RECORD_FILE_CHARS, tools)).dataUrl, undefined);
});

test('a shrunk picture leaves room on the record for a second one', async () => {
  const asked: number[] = [];
  await toAttachment(file('a.jpg', 'image/jpeg', 4_000_000), RECORD_FILE_CHARS, { ...tools, shrink: async (_f: Blob, max: number) => { asked.push(max); return 'x'.repeat(max); } });
  assert.ok(asked[0] * 2 <= RECORD_FILE_CHARS);
});

test('files already on a record count against its room', () => {
  assert.equal(fileCharsLeft([{ id: '1', name: 'a', size: 1, mimeType: 'x', uploadedAt: '', dataUrl: 'x'.repeat(RECORD_FILE_CHARS + 5) }]), 0);
});
