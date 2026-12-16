const {test} = require('node:test');
const assert = require('node:assert/strict');
const Cash = require('../dist/cash-model.js');
const Sales = require('../dist/sales-model.js');
const Plan = require('../dist/payment-plan.js');

const entry = (kind, amountCents, extra = {}) => Cash.validateEntry({
  id: 'test-' + kind, tripId: '', currency: 'USD', date: '2026-12-15',
  kind, amountCents, note: '', method: 'Efectivo', ...extra
});
const payment = {amountCents: 1000, date: '2026-12-16', method: 'Transferencia', note: ''};
const sale = () => ({...Sales.blankSale(), name:'Coro', currency:'USD', people:2, status:'confirmed', totalCents:10000,
  members:[{id:'m',name:'Ana'}], installments:[{id:'q',amountCents:6000,dueDate:'2027-03-15',payments:[{...payment,id:'old'}]}]});

test('Archivar retira el coro del seguimiento y conserva sus ingresos en la moneda recibida', () => {
  const active = Cash.receive(sale(), 'q', {...payment, memberId:'m', receivedCurrency:'ARS', receivedCents:1500000});
  const archived = Sales.validateSale({...active, archived:true});
  const book = Cash.ledger([archived],[]);
  assert.deepEqual(book.totals, Cash.ledger([active],[]).totals);
  assert.equal(book.income.length,2);
  assert.equal(book.totals.ARS.income,1500000);
  assert.deepEqual(Sales.summary([archived]),{confirmed:0,interested:0,byCurrency:{}});
  assert.throws(() => Cash.receive(archived,'q',payment), /Restaurá/);
  const restored = Sales.validateSale({...archived,archived:false});
  assert.deepEqual(restored,active);
  assert.equal(Sales.summary([restored]).byCurrency.USD.balanceCents,8000);
});

test('Archivar un interesado conserva los datos previos y las fichas anteriores siguen activas', () => {
  const old = {...Sales.blankSale(), name:'Coro anterior', representative:'Representante', notes:'Retomar contacto'};
  delete old.archived;
  assert.equal(Sales.validateSale(old),old);
  const archived = {...old,id:'archivado',archived:true};
  assert.deepEqual(Sales.summary([old, archived]),{confirmed:0,interested:1,byCurrency:{}});
  assert.throws(() => Sales.validateSale({...old, archived:'false'}), /archivo/);
  assert.deepEqual(Cash.ledger([{...archived,status:'confirmed',totalCents:12000}],[]).totals,{});
});

test('Las dos cuentas pueden ser negativas y cada movimiento afecta la caja una sola vez', () => {
  const entries = [
    entry('budget', 3600000, {unitCents:1800000,units:2}),
    entry('expense', 8000, {category:'Transporte'}),
    entry('expense', 1500, {category:'Alojamiento',voided:true}),
    entry('advance', 5000, {account:'andy'}),
    entry('advance', 2500, {account:'isis'}),
    entry('contribution', 1500, {account:'andy'}),
    entry('contribution', 3300, {account:'isis', currency:'BRL'})
  ];
  const book = Cash.ledger([sale()],entries);
  assert.deepEqual(book.totals.USD, {income:2500,expenses:15500,andy:-3500,isis:-2500,balance:-13000,budget:3600000,transport:8000});
  assert.equal(book.totals.BRL.balance,3300);
  assert.equal(book.totals.BRL.isis,3300);
  assert.equal(book.personal.andy.length,2);
  assert.equal(book.expenses.length,3);
  assert.equal(book.budgets.length,1);
  assert.equal(book.income.length,3);
});

test('Un cobro en otra moneda acredita la cuota y deja en caja exactamente lo recibido', () => {
  const original = sale();
  const updated = Cash.receive(original, 'q',{...payment,receivedCurrency:'ARS',receivedCents:1500000,memberId:'m'});
  const book = Cash.ledger([updated],[]);
  assert.equal(book.totals.USD.income,1000);
  assert.equal(book.totals.ARS.income,1500000);
  assert.equal(book.income[0].member,'Ana');
  assert.equal(Sales.summary([updated]).byCurrency.USD.paidCents,2000);
  assert.equal(Plan.balances(updated)[0].balanceCents,3500);
  assert.equal(original.installments[0].payments.length,1);
  assert.throws(()=>Cash.receive(original,'q',{...payment,receivedCurrency:'ARS'}),/importe recibido/);
  assert.throws(()=>Cash.receive(original,'q',{...payment,receivedCurrency:'USD',receivedCents:999}),/importe recibido/);
});

test('Cotización manual en unidades recibidas por una acordada y redondeo de medio centavo', () => {
  assert.equal(Cash.creditAtRate(15000000, '1500'),10000);
  assert.equal(Cash.creditAtRate(10001, '2'),5001);
  assert.equal(Cash.creditAtRate(5, '0,0005'),10000);
  assert.equal(Cash.creditAtRate(1000250, '1000,25'),1000);
  for(const input of ['0','-1', '1.200,34','1,0000001','', '3e4']) assert.throws(()=>Cash.creditAtRate(1000,input));
});

test('El cobro directo conserva el plan y respeta el saldo individual y lo aún no distribuido', () => {
  const original = sale();
  const received = Cash.receive(original,'',{...payment,amountCents:4000});
  assert.equal(Cash.unplanned(received),0);
  assert.equal(received.installments[1].direct,true);
  assert.equal(Sales.summary([received]).byCurrency.USD.balanceCents,5000);
  assert.throws(()=>Cash.receive(original,'',{...payment,amountCents:4001}),/sin distribuir/);
  assert.throws(()=>Cash.receive(original,'q',{...payment,memberId:'m',amountCents:4501}),/coreuta/);
  assert.throws(()=>Cash.receive(original,'q',{...payment,amountCents:5001}),/cuota/);
  assert.throws(()=>Cash.receive({...original,status:'interested'},'q',payment),/Confirmá/);
  assert.throws(()=>Cash.receive(original,'otra',payment),/cuota/);
});

test('Rechaza movimientos y presupuestos con datos inválidos', () => {
  assert.throws(()=>entry('advance',0,{account:'andy'}));
  assert.throws(()=>entry('contribution',1500,{account:'toString'}));
  assert.throws(()=>entry('expense',100,{category:'Transporte',date:'2026-02-29'}));
  assert.throws(()=>entry('budget',1000,{units:2,unitCents:499}));
  assert.throws(()=>entry('expense',1000,{category:'Otro',tripId:'a/b'}));
  assert.throws(()=>entry('expense',1000,{category:'Otro',voided:'true'}));
  assert.throws(()=>entry('expense',1000,{category:'Otro',currency:'EUR'}));
  assert.throws(()=>entry('unknown',500));
});
