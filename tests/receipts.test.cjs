const {test} = require('node:test');
const assert = require('node:assert/strict');
const receipts = require('../dist/payment-receipts.js');

const drive = 'https://drive.google.com/';
const file = drive + 'file/d/demo-id_1/view?usp=sharing';
const folder = drive + 'drive/u/0/folders/demo-id_2?resourcekey=key_test';
const sheet = 'https://docs.google.com/spreadsheets/d/demo-id_3/edit?usp=sharing#gid=123';

test('Los pagos anteriores siguen sin comprobantes y los nuevos admiten enlaces múltiples', () => {
  assert.equal(receipts.validate(undefined), undefined);
  assert.equal(receipts.links(), '');
  assert.equal(receipts.links([]), '');
  const list = [file,folder,sheet,drive + 'open?id=demo-id_4'].map(url => ({url}));
  assert.equal(receipts.validate(list),list);
  const html = receipts.links(list);
  assert.equal(html.match(/target="_blank" rel="noopener noreferrer"/g).length,4);
  assert.match(html,/resourcekey=key_test/);
  assert.match(html,/#gid=123/);
  assert.match(html,/Comprobante 4/);
  assert.equal(list[0].url,file);
  const many = Array.from({length:120},(_,i) => ({url: drive + 'file/d/id-' + i + '/view'}));
  assert.equal(receipts.validate(many), many);
});

test('Rechaza esquemas inseguros, destinos ajenos, redirecciones y formatos inesperados', () => {
  for (const url of [
    'javascript:alert(1)', 'http://drive.google.com/file/d/test/view',
    'https://drive.google.com.example.org/file/d/a/view',
    'https://drive.google.com@example.org/file/d/a/view',
    'https://example.org@docs.google.com/document/d/a/edit',
    drive + 'url?q=https://example.org', drive + 'drive/my-drive',
    drive + 'open?id=demo&next=https://example.org',
    drive + 'open?id=demo&redirect_uri=https://example.org',
    drive + 'open?id=demo&id=other', drive + 'open?id=%2F%2Fexample.org',
    drive + 'file/d/test/view"onclick="foo', null, 1
  ]) assert.throws(() => receipts.validate([{url}]), /inválido/);
  for (const value of [null, {}, 'url', [null], [{url:file,label:23}], [{url:file,label:'x'.repeat(121)}]]) {
    assert.throws(() => receipts.validate(value));
  }
  assert.throws(() => receipts.links([{url:'javascript:alert(1)'}]));
  const html = receipts.links([{url:file + '&extra=bad',label:'<script>"texto"</script>'}]);
  assert.doesNotMatch(html, /<script>|extra=bad/);
  assert.match(html, /&lt;script&gt;&quot;texto&quot;/);
});

test('Dos enlaces al mismo archivo en un mismo pago se detectan aunque cambie la presentación', () => {
  for (const url of [file,drive + 'file/d/demo-id_1/preview',drive + 'open?id=demo-id_1']) {
    assert.throws(() => receipts.validate([{url:file},{url}]), /ya figura/);
  }
});

test('Se pueden pegar varios enlaces, titular, quitar y guardar sin mutar el pago original', () => {
  const original = [{url:file,label:'Original'}];
  const input = {value:'',focus() {}}, add = {}, list = {}, info = {};
  const controls = {'[data-receipt-urls]':input, '[data-receipt-list]':list,
    '[data-receipt-add]':add, '[data-receipt-info]':info};
  const read = receipts.mount({querySelector: () => ({querySelector: key => controls[key]})},original);
  input.value = folder + '\n' + sheet;
  add.onclick();
  assert.equal(read().length,3);
  list.oninput({target:{dataset:{receiptLabel:'1'},value:'   Carpeta de la seña  '}});
  list.onclick({target:{closest: () => ({dataset:{receiptRemove:'0'}})}});
  assert.equal(read()[0].label,'Carpeta de la seña');
  input.value = file;
  assert.equal(read().length,3);
  assert.equal(read().length,3);
  input.value = 'https://example.org/archivo';
  assert.throws(read,/inválido/);
  assert.equal(input.value,'https://example.org/archivo');
  assert.deepEqual(original,[{url:file,label:'Original'}]);
});
