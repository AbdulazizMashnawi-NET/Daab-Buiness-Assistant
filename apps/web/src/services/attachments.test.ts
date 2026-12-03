import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RECORD_FILE_CHARS, fileCharsLeft, toAttachment } from './attachments';
import { FileRefused } from './fileSafety';

const file = (name: string, size: number) => ({ name, type: '', size }) as File;
const kind = (mime: 'application/pdf' | 'image/png') => ({ inspect: async () => mime, read: async () => 'data:;base64,aGk=', shrink: async () => 'data:image/jpeg;base64,aGk=' });

test('a picture is always redrawn; a small PDF is kept and a large one is not', async () => {
  const photo = await toAttachment(file('IMG.PNG', 10), RECORD_FILE_CHARS, kind('image/png'));
  assert.deepEqual([photo.name, photo.mimeType, photo.dataUrl], ['IMG.jpg', 'image/jpeg', 'data:image/jpeg;base64,aGk=']);
  assert.equal((await toAttachment(file('a.pdf', 100), RECORD_FILE_CHARS, kind('application/pdf'))).dataUrl, 'data:application/pdf;base64,aGk=');
  assert.equal((await toAttachment(file('b.pdf', 4_000_000), RECORD_FILE_CHARS, kind('application/pdf'))).dataUrl, undefined);
});

test('a refused file never becomes an attachment', async () => {
  const refuse = async () => { throw new FileRefused('activePdf'); };
  await assert.rejects(toAttachment(file('a.pdf', 1), RECORD_FILE_CHARS, { ...kind('application/pdf'), inspect: refuse }), { refusal: 'activePdf' });
});

test('a shrunk picture leaves room on the record for a second one', async () => {
  const asked: number[] = [];
  await toAttachment(file('a.png', 4_000_000), RECORD_FILE_CHARS, { ...kind('image/png'), shrink: async (_f?: Blob, max = 0) => { asked.push(max); return 'x'.repeat(max); } });
  assert.ok(asked[0] * 2 <= RECORD_FILE_CHARS);
});

test('files already on a record count against its room', () => {
  assert.equal(fileCharsLeft([{ id: '1', name: 'a', size: 1, mimeType: 'x', uploadedAt: '', dataUrl: 'x'.repeat(RECORD_FILE_CHARS + 5) }]), 0);
});
