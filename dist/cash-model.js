(function (root) {
  'use strict';
  const S = typeof module !== 'undefined' ? require('./sales-model.js') : root.CoralSales;
  const core = typeof module !== 'undefined' ? require('./core.js') : root.Coral;
  const plan = typeof module !== 'undefined' ? require('./payment-plan.js') : root.CoralPlan;
  const currencies = ['USD', 'ARS', 'BRL'];
  const accounts = {andy: 'Andy', isis: 'Isis y Ger'};
  const categories = ['Transporte', 'Alojamiento', 'Comidas', 'Excursiones', 'Seguro', 'Otro'];
  const unplanned = sale => sale.totalCents - sale.installments.reduce((s, i) => s + i.amountCents, 0);

  function validateEntry(entry) {
    if (!entry || !S.validId(entry.id) || (entry.tripId !== '' && !S.validId(entry.tripId))) throw Error('Revisá el movimiento y la salida.');
    if (!S.validDate(entry.date)) throw Error('Ingresá una fecha válida.');
    if (!currencies.includes(entry.currency) || !S.validCents(entry.amountCents, 1)) throw Error('Ingresá un monto positivo y una moneda válida.');
    if (typeof entry.note !== 'string' || entry.note.length > 500 || typeof entry.method !== 'string' || entry.method.length > 100) throw Error('Revisá la referencia y el medio de pago.');
    if (entry.voided !== undefined && typeof entry.voided !== 'boolean') throw Error('Estado inválido.');
    if (entry.created !== undefined && !Number.isSafeInteger(entry.created)) throw Error('Registro de creación inválido.');
    switch (entry.kind) {
      case 'budget':
        if (!Number.isInteger(entry.units) || entry.units < 1 || entry.units > 10000 || !S.validCents(entry.unitCents, 1) ||
            entry.amountCents !== entry.units * entry.unitCents) throw Error('Revisá la cantidad de unidades y el precio de transporte.');
        break;
      case 'expense':
        if (!categories.includes(entry.category)) throw Error('Elegí el destino del egreso.');
        break;
      case 'advance':
      case 'contribution':
        if (!Object.hasOwn(accounts, entry.account)) throw Error('Elegí la cuenta del préstamo o adelanto.');
        break;
      default: throw Error('Elegí un tipo de movimiento válido.');
    }
    if (new TextEncoder().encode(JSON.stringify(entry)).length > 10000) throw Error('El movimiento supera el tamaño permitido.');
    return entry;
  }

  // A payment belongs to exactly one sale. Its cash value may differ from
  // the amount credited against the contract when currencies differ.
  function receive(sale, installmentId, payment) {
    if (sale.archived) throw Error('Restaurá el coro antes de registrar un pago.');
    const draft = structuredClone(sale);
    if (payment.memberId) {
      const member = plan.balances(sale).find(row => row.id === payment.memberId);
      if (!member || payment.amountCents > member.balanceCents) throw Error('El pago supera el saldo del coreuta. Revisá el importe y la persona.');
    }
    let item = draft.installments.find(i => i.id === installmentId);
    if (!installmentId) {
      if (payment.amountCents > unplanned(draft)) throw Error('El pago supera el importe sin distribuir. Elegí una cuota pendiente.');
      item = {id: core.uid(), amountCents: payment.amountCents, dueDate: payment.date, payments: [], direct: true};
      draft.installments.push(item);
    }
    if (!item) throw Error('Elegí una cuota válida.');
    item.payments.push({...payment, id: core.uid(), created: Date.now()});
    return S.validateSale(draft);
  }

  // The rate is expressed as received currency units per agreed currency unit.
  function creditAtRate(cents, input) {
    const match = /^(\d{1,10})(?:[.,](\d{1,6}))?$/.exec(String(input).trim());
    if (!S.validCents(cents, 1) || !match) throw Error('Ingresá la cotización sin separador de miles y con hasta seis decimales.');
    const scale = 1000000n;
    const rate = BigInt(match[1]) * scale + BigInt((match[2] || '').padEnd(6, '0'));
    if (!rate) throw Error('La cotización debe ser mayor que cero.');
    const value = Number((BigInt(cents) * scale + rate / 2n) / rate);
    if (!S.validCents(value, 1)) throw Error('Revisá el importe equivalente.');
    return value;
  }

  function ledger(sales, entries) {
    const income = [], expenses = [], budgets = [], personal = {andy: [], isis: []};
    const totals = {};
    function row(currency) {
      return totals[currency] ??= {income: 0, expenses: 0, balance: 0, andy: 0, isis: 0, transport: 0, budget: 0};
    }
    for (const sale of sales) {
      const members = new Map((sale.members || []).map(m => [m.id, m.name]));
      if (!sale.archived && sale.status === 'confirmed') row(sale.currency);
      for (const installment of sale.installments) {
        for (const payment of installment.payments) {
          const currency = payment.receivedCurrency ?? sale.currency;
          const amountCents = payment.receivedCents ?? payment.amountCents;
          income.push({sale, installment, payment, date: payment.date, created: payment.created, amountCents, currency, member: members.get(payment.memberId)});
          row(currency).income += amountCents;
        }
      }
    }
    for (const entry of entries) {
      if (entry.voided) continue;
      const values = row(entry.currency);
      if (entry.kind === 'budget') {
        budgets.push(entry);
        values.budget += entry.amountCents;
      } else {
        const outgoing = entry.kind !== 'contribution';
        if (outgoing) {
          values.expenses += entry.amountCents;
          expenses.push(entry);
        } else {
          values.income += entry.amountCents;
          income.push(entry);
        }
        if (entry.kind === 'expense') {
          if (entry.category === 'Transporte') values.transport += entry.amountCents;
        } else {
          personal[entry.account].push(entry);
          values[entry.account] += outgoing ? -entry.amountCents : entry.amountCents;
        }
      }
    }
    for (const v of Object.values(totals)) v.balance = v.income - v.expenses;
    for (const list of [income, expenses, budgets, ...Object.values(personal)]) {
      list.sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
    }
    return {income, expenses, budgets, personal, totals};
  }

  const api = {currencies, accounts, categories, validateEntry, unplanned, receive, creditAtRate, ledger};
  if (typeof module !== 'undefined') module.exports = api;
  else root.CoralCash = api;
})(globalThis);
