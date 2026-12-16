const assert = require('node:assert/strict');
const {test} = require('node:test');
const Plan = require('../dist/payment-plan.js');
const Sales = require('../dist/sales-model.js');

function sale() {
  return {
    ...Sales.blankSale(), status: 'confirmed', name: 'Coro Prueba', totalCents: 10001, people: 3,
    members: [{id: 'a', name: 'Sol Prueba'}, {id: 'b', name: 'Luz Prueba'}],
    installments: [{id: 'q', amountCents: 5000, dueDate: '2027-01-31', payments: [
      {id: 'p', amountCents: 600, date: '2027-01-15', method: 'Efectivo', note: ''}
    ]}]
  };
}

test('Un cobro grupal previo se reparte también entre las plazas sin nombre y conserva los centavos', () => {
  const draft = sale();
  const original = structuredClone(draft);
  assert.deepEqual(Plan.balances(draft), [
    {id: 'a', name: 'Sol Prueba', totalCents: 3334, paidCents: 200, balanceCents: 3134},
    {id: 'b', name: 'Luz Prueba', totalCents: 3334, paidCents: 200, balanceCents: 3134},
    {id: '', name: '', totalCents: 3333, paidCents: 200, balanceCents: 3133}
  ]);
  assert.deepEqual(draft, original);
  delete draft.members;
  draft.people = 0;
  assert.deepEqual(Plan.balances(draft), []);
  assert.equal(Plan.validate(draft), draft);
});

test('Los pagos individuales se imputan por id y el grupal se distribuye sin generar saldos negativos', () => {
  const draft = sale();
  const payments = draft.installments[0].payments;
  payments.push({...payments[0], id: 'personal', amountCents: 3300, memberId: 'a'});
  payments.push({...payments[0], id: 'group', amountCents: 3, memberId: ''});
  const rows = Plan.balances(draft);
  assert.deepEqual(rows.map(row => row.paidCents), [3334, 285, 284]);
  assert.equal(rows.reduce((sum, row) => sum + row.balanceCents, 0), 6098);
  payments.reverse();
  assert.deepEqual(Plan.balances(draft), rows);
  draft.members.shift();
  assert.throws(() => Plan.validate(draft), /pago de un coreuta/);
});

test('Rechaza importes individuales excesivos, ids desconocidos y listas o precios inconsistentes', () => {
  const draft = sale();
  const payment = draft.installments[0].payments[0];
  for (const memberId of ['falso', null, 7]) {
    payment.memberId = memberId;
    assert.throws(() => Plan.validate(draft), /pago de un coreuta/);
  }
  payment.memberId = 'b';
  payment.amountCents = 3335;
  assert.throws(() => Plan.validate(draft), /supera/);
  payment.amountCents = 1;
  for (const member of [null, {id: 'a', name: 'Otro'}, {id: '../p', name: 'Mal'}, {id: 'c', name: ' '}]) {
    assert.throws(() => Plan.validate({...draft, members: [...draft.members, member]}), /coreuta/i);
  }
  assert.throws(() => Plan.validate({...draft, people: 1}), /cantidad/);
  assert.throws(() => Plan.validate({...draft, people: 1e12}), /cantidad/);
  assert.throws(() => Plan.validate({...draft, unitCents: 3333}), /total/);
  const perPerson = {...draft, unitCents: 3333, totalCents: 9999};
  assert.equal(Plan.validate(perPerson), perPerson);
});

test('El reparto a gran escala es independiente del número de centavos', () => {
  const draft = sale();
  draft.totalCents = 1e12;
  draft.people = 10000;
  const installment = draft.installments[0];
  installment.amountCents = draft.totalCents;
  installment.payments[0].amountCents = draft.totalCents - 1;
  const rows = Plan.balances(draft);
  assert.equal(rows.length, draft.people);
  assert.equal(rows.filter(row => row.balanceCents !== 0).length, 1);
  assert.equal(rows.at(-1).balanceCents, 1);
});

test('Genera vencimientos mensuales sin desplazar el día ni modificar cobros o cuotas anteriores', () => {
  const draft = sale();
  const original = structuredClone(draft);
  const next = Plan.schedule(draft, '2028-01-31', 4);
  assert.deepEqual(next.slice(1).map(row => row.dueDate), ['2028-01-31', '2028-02-29', '2028-03-31', '2028-04-30']);
  assert.deepEqual(next.map(row => row.amountCents), [5000, 1251, 1250, 1250, 1250]);
  assert.equal(new Set(next.map(row => row.id)).size, next.length);
  assert.deepEqual(next[0], draft.installments[0]);
  assert.notEqual(next[0].payments, draft.installments[0].payments);
  Sales.validateSale({...draft, installments: next});
  assert.deepEqual(draft, original);
  assert.equal(Plan.schedule(draft, '2026-12-30', 60)[3].dueDate, '2027-02-28');
});

test('Evita calendarios imposibles o con cuotas a cero', () => {
  const draft = sale();
  for (const count of [0, 1.5, 61, Infinity, '2']) assert.throws(() => Plan.schedule(draft, '2027-12-31', count), /60 cuotas/);
  for (const date of ['2027-02-29', '2027-10-32', '', '2027-13-01', '9999-12-01']) {
    assert.throws(() => Plan.schedule(draft, date, 2), /vencimiento/);
  }
  assert.throws(() => Plan.schedule({...draft, totalCents: 5001}, '2027-01-01', 2), /no alcanza/);
  assert.throws(() => Plan.schedule({...draft, totalCents: 5000}, '2027-01-01', 1), /distribuido/);
});
