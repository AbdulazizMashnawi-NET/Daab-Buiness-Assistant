import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { contentRefusal, inspectFile, safeFileName, safeFileUrl } from './fileSafety';

const latin = (text: string) => new Uint8Array(Buffer.from(text, 'latin1'));
const pdf = (body: string) => latin(`%PDF-1.7\n1 0 obj\n${body}\nendobj\n%%EOF\n`);
const png = (width: number, height: number) => {
  const bytes = Buffer.alloc(32);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return new Uint8Array(bytes);
};
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 100, 0, 200, 1, 1, 0x11, 0, 0xff, 0xd9]);

test('only real PDF, JPEG and PNG content of the claimed kind passes', async () => {
  assert.equal(await contentRefusal(pdf('<< /Type /Catalog >>'), 'application/pdf'), null);
  assert.equal(await contentRefusal(png(800, 600), 'image/png'), null);
  assert.equal(await contentRefusal(jpeg, 'image/jpeg'), null);
  assert.equal(await contentRefusal(latin('<html><script>x</script>'), 'application/pdf'), 'content');
  assert.equal(await contentRefusal(png(800, 600), 'image/jpeg'), 'content');
  assert.equal(await contentRefusal(png(40_000, 40_000), 'image/png'), 'dimensions');
});

test('a PDF that runs, hides or locks something is refused, also when spelled or packed away', async () => {
  assert.equal(await contentRefusal(pdf('<< /S /JavaScript /JS (app.alert(1)) >>'), 'application/pdf'), 'activePdf');
  assert.equal(await contentRefusal(pdf('<< /S /J#61vaScript >>'), 'application/pdf'), 'activePdf');
  assert.equal(await contentRefusal(pdf('<< /Type /EmbeddedFile >>'), 'application/pdf'), 'activePdf');
  assert.equal(await contentRefusal(pdf('<< /Encrypt 2 0 R >>'), 'application/pdf'), 'lockedPdf');
  const packed = deflateSync(Buffer.from('<< /S /Launch >>')).toString('latin1');
  assert.equal(await contentRefusal(pdf(`<< /Type /ObjStm /Filter /FlateDecode >>\nstream\n${packed}\nendstream`), 'application/pdf'), 'activePdf');
  // Packed page content that happens to spell a name is not a name.
  assert.equal(await contentRefusal(pdf('<< /Length 4 >>\nstream\n/JS \nendstream'), 'application/pdf'), null);
});

test('the name must agree with the content, and is cleaned', async () => {
  const file = (name: string, type: string, bytes: Uint8Array) => new File([bytes as BlobPart], name, { type });
  assert.equal(await inspectFile(file('a.PNG', 'image/png', png(10, 10))), 'image/png');
  await assert.rejects(inspectFile(file('a.exe', '', png(10, 10))), { refusal: 'type' });
  await assert.rejects(inspectFile(file('a.pdf', 'text/html', pdf('x'))), { refusal: 'type' });
  await assert.rejects(inspectFile(file('a.pdf', 'application/pdf', png(10, 10))), { refusal: 'content' });
  assert.equal(safeFileName('../..\\evil\u202Egpj.exe', 'image/jpeg'), 'evil gpj.jpg');
});

test('only inline files of the accepted kinds are linked', () => {
  assert.ok(safeFileUrl('data:image/jpeg;base64,aGk='));
  assert.equal(safeFileUrl('javascript:alert(1)'), undefined);
  assert.equal(safeFileUrl('data:text/html;base64,aGk='), undefined);
  assert.equal(safeFileUrl('https://example.com/a.pdf'), undefined);
});
