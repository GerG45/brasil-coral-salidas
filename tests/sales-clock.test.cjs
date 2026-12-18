const assert = require('node:assert/strict');
const {test} = require('node:test');
const Sales = require('../dist/sales-model.js');

test('Ventas cambia de día al llegar la medianoche en Argentina', () => {
  assert.equal(Sales.today(new Date('2027-01-01T02:59:59.999Z')), '2026-12-31');
  assert.equal(Sales.today(new Date('2027-01-01T03:00:00.000Z')), '2027-01-01');
  assert.equal(Sales.today(new Date('2028-03-01T02:59:59.999Z')), '2028-02-29');
  assert.equal(Sales.today(new Date('2028-03-01T03:00:00.000Z')), '2028-03-01');
});

test('El saldo de una cuota se considera vencido a partir del día siguiente en Argentina', () => {
  const quota = {dueDate: '2027-04-30', amountCents: 5000, payments: [{amountCents: 1200}]};
  const sale = {status: 'confirmed', currency: 'ARS', totalCents: 5000, installments: [quota]};
  const before = Sales.today(new Date('2027-05-01T02:59:59.999Z'));
  const after = Sales.today(new Date('2027-05-01T03:00:00Z'));
  assert.equal(Sales.installmentStatus(quota, before).status, 'partial');
  assert.equal(Sales.summary([sale], before).byCurrency.ARS.overdueCents, 0);
  assert.equal(Sales.installmentStatus(quota, after).status, 'overdue');
  assert.equal(Sales.summary([sale], after).byCurrency.ARS.overdueCents, 3800);
});

test('Las cuotas admiten concepto opcional de hasta 100 caracteres', () => {
  const quota = {id: 'deposit', dueDate: '2026-12-16', amountCents: 1000, payments: []};
  const sale = {...Sales.blankSale(), name: 'Coro', totalCents: 1000, installments: [quota]};
  assert.equal(Sales.validateSale(sale), sale);
  quota.label = 'S'.repeat(100);
  assert.equal(Sales.validateSale(sale), sale);
  for (const label of ['S'.repeat(101), null, 100]) {
    quota.label = label;
    assert.throws(() => Sales.validateSale(sale), /Concepto de la cuota/);
  }
});

test('El modelo admite pagos anteriores y valida cada comprobante al guardar una ficha', () => {
  const payment = {id: 'p', date: '2026-12-16', amountCents: 100, method: 'Transferencia', note: ''};
  const sale = {...Sales.blankSale(), name: 'Coro', status: 'confirmed', totalCents: 1000,
    installments: [{id: 'deposit', dueDate: '2026-12-16', amountCents: 1000, payments: [payment]}]};
  assert.equal(Sales.validateSale(sale), sale);
  payment.receipts = [
    {label: 'Banco', url: 'https://drive.google.com/file/d/archivo-de-prueba-1/view'},
    {label: 'Recibo', url: 'https://drive.google.com/file/d/archivo-de-prueba-2/view'}
  ];
  assert.equal(Sales.validateSale(sale), sale);
  payment.receipts[1].url = 'https://example.org/';
  assert.throws(() => Sales.validateSale(sale), /Drive/);
});
