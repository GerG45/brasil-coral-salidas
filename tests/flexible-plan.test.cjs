const {test} = require('node:test');
const assert = require('node:assert/strict');
const Plan = require('../dist/payment-plan.js');
const Sales = require('../dist/sales-model.js');

const sale = () => ({...Sales.blankSale(), name:'Coro', status:'confirmed', currency:'USD', totalCents:40002});
const monthly = {depositCents:10000, depositDate:'2026-12-16', firstDueDate:'2027-03-31', count:3};

function started() {
  const draft = sale();
  draft.installments = Plan.monthly(draft, monthly);
  const payment = {id:'transfer', date:'2026-12-17', amountCents:1000, method:'Transferencia', note:'',
    receipts:[{url:'https://drive.google.com/file/d/demo-id/view'}]};
  draft.installments[0].payments.push(payment);
  draft.installments[1].direct = true;
  draft.installments[1].payments.push({...payment, id:'cash', amountCents:10001, method:'Efectivo', receipts:[]});
  return Sales.validateSale(draft);
}

test('Seña en diciembre y cuotas desde marzo, sin generar ingresos ni perder centavos', () => {
  const draft = sale();
  const installments = Plan.monthly(draft, monthly);
  assert.deepEqual(installments.map(i => i.label), ['Seña', 'Cuota 1', 'Cuota 2', 'Cuota 3']);
  assert.deepEqual(installments.map(i => i.dueDate), ['2026-12-16', '2027-03-31', '2027-04-30', '2027-05-31']);
  assert.deepEqual(installments.map(i => i.amountCents), [10000,10001,10001,10000]);
  assert.deepEqual(draft.installments, []);
  const result = Sales.validateSale({...draft, installments});
  assert.equal(Sales.summary([result]).byCurrency.USD.paidCents, 0);
  const noDeposit = Plan.monthly(draft, {...monthly, depositCents:0});
  assert.deepEqual(noDeposit.map(i => i.amountCents), [13334,13334,13334]);
});

test('Se puede añadir o reemplazar el plan sin alterar pagos, referencias ni comprobantes', () => {
  const draft = started();
  const original = structuredClone(draft);
  const options = {firstDueDate:'2027-06-01', count:2};
  assert.throws(() => Plan.monthly(draft, options), /distribuido/);
  const replace = Plan.monthly(draft, {...options, replace:true});
  assert.deepEqual(replace.slice(0,2), original.installments.slice(0,2));
  assert.deepEqual(replace.slice(2).map(i => i.amountCents), [10001,10000]);
  assert.deepEqual(draft, original);
  const add = Plan.monthly({...draft, totalCents:50002}, options);
  assert.deepEqual(add.slice(0,4), original.installments);
  assert.deepEqual(add.slice(4).map(i => i.amountCents), [5000,5000]);
  const result = Sales.validateSale({...draft, installments:replace});
  assert.equal(Sales.summary([result]).byCurrency.USD.paidCents, 11001);
});

test('Plan parcial a medida, con conceptos y fechas independientes, conserva las cuotas protegidas', () => {
  const draft = started();
  const original = structuredClone(draft);
  const oldId = draft.installments[2].id;
  const edited = {id:oldId, label:'  Cierre  ', amountCents:2000, dueDate:'2027-09-01'};
  const extra = {id:'extra', label:'Marzo', amountCents:2000, dueDate:'2027-03-20'};
  const revised = Plan.revise(draft, [edited, extra]);
  assert.deepEqual(revised.map(i => i.id), [draft.installments[0].id, 'extra', draft.installments[1].id, oldId]);
  assert.equal(revised[3].label, 'Cierre');
  assert.deepEqual(revised.filter(Plan.protectedItem), original.installments.slice(0,2));
  Sales.validateSale({...draft, installments:revised});
  assert.deepEqual(Plan.revise(draft, []), original.installments.slice(0,2));
  assert.deepEqual(draft, original);
  assert.throws(() => Plan.revise(draft, [extra,extra]), /cuotas/);
  for (const id of original.installments.slice(0,2).map(i => i.id)) {
    assert.throws(() => Plan.revise(draft, [{...extra,id}]), /pagos/);
  }
  assert.throws(() => Plan.revise(draft, [{...extra, amountCents:20002}]), /supera/);
  assert.throws(() => Plan.revise(draft, [{...extra, amountCents:0}]), /cero/);
  assert.throws(() => Plan.revise(draft, [{...extra, dueDate:'2027-02-29'}]), /fecha/);
  assert.throws(() => Plan.revise(draft, [{...extra, label:'a'.repeat(101)}]), /100/);
});

test('Reparto manual conserva los importes escritos y distribuye los centavos solo en los restantes', () => {
  const amounts = [null,1000,null,null];
  assert.deepEqual(Plan.fillRemainder(4002, amounts), [1001,1000,1001,1000]);
  assert.deepEqual(amounts, [null,1000,null,null]);
  assert.throws(() => Plan.fillRemainder(1002, amounts), /suficiente/);
  assert.throws(() => Plan.fillRemainder(1000, [100]), /libres/);
  assert.throws(() => Plan.fillRemainder(1000, [null,-1]), /importes/);
});

test('Rechaza señas inválidas y vencimientos inconsistentes', () => {
  for (const args of [
    {depositCents:40002}, {depositCents:-1}, {depositCents:2.1},
    {depositDate:'2026-12-32'}, {depositDate:'2027-04-01'}, {firstDueDate:''}
  ]) assert.throws(() => Plan.monthly(sale(), {...monthly,...args}));
});
