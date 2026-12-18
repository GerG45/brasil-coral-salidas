(function (root) {
  'use strict';
  const core = typeof module !== 'undefined' ? require('./core.js') : root.Coral;
  const cents = value => Number.isSafeInteger(value) && value >= 0 && value <= 1000000000000;
  const portion = (total, count, index) => Math.floor(total / count) + (index < total % count ? 1 : 0);

  // Settle small balances first so the remaining group money can be split
  // equally, down to the last cent, without exceeding any individual balance.
  function applyGroup(rows, amount) {
    if (!amount || !rows.length) return;
    let count = rows.length;
    for (const row of [...rows].sort((a, b) => a.balanceCents - b.balanceCents)) {
      if (row.balanceCents > Math.floor(amount / count)) break;
      amount -= row.balanceCents;
      row.balanceCents = 0;
      row.paidCents = row.totalCents;
      count--;
    }
    let index = 0;
    for (const row of rows) {
      if (!row.balanceCents) continue;
      const share = portion(amount, count, index++);
      row.paidCents += share;
      row.balanceCents -= share;
    }
  }

  function balances(sale) {
    const {people, totalCents, members = [], unitCents = 0, installments} = sale;
    if (!Number.isSafeInteger(people) || people < 0 || people > 10000) throw Error('Revisá la cantidad de coreutas.');
    if (!cents(totalCents) || !cents(unitCents) || (unitCents && (!people || unitCents * people !== totalCents))) {
      throw Error('El precio por coreuta y la cantidad deben coincidir con el total acordado.');
    }
    if (!Array.isArray(members) || members.length > people) throw Error('Revisá la cantidad de coreutas de la lista.');
    const named = new Map();
    const rows = Array.from({length: people}, (_, index) => {
      const member = members[index];
      const share = portion(totalCents, people, index);
      const row = {id: '', name: '', totalCents: share, paidCents: 0, balanceCents: share};
      if (index < members.length) {
        if (typeof member?.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(member.id) || named.has(member.id)) {
          throw Error('Coreuta inválido o repetido.');
        }
        if (typeof member.name !== 'string' || !member.name.trim() || member.name.length > 160) {
          throw Error('Ingresá el nombre y apellido del coreuta en hasta 160 caracteres.');
        }
        row.id = member.id;
        row.name = member.name;
        named.set(row.id, row);
      }
      return row;
    });
    let groupCents = 0;
    let remaining = totalCents;
    for (const installment of installments) {
      for (const {amountCents, memberId = ''} of installment.payments) {
        if (!cents(amountCents) || !amountCents || amountCents > remaining) throw Error('Revisá el importe cobrado al coro.');
        remaining -= amountCents;
        if (memberId === '') {
          groupCents += amountCents;
          continue;
        }
        const row = named.get(memberId);
        if (!row) throw Error('Hay un pago de un coreuta que ya no figura en la lista. Conservá su ficha.');
        if (amountCents > row.balanceCents) throw Error('El pago supera el importe acordado para un coreuta.');
        row.paidCents += amountCents;
        row.balanceCents -= amountCents;
      }
    }
    // Older sales can have payments but no roster or head count.
    applyGroup(rows, groupCents);
    return rows;
  }

  function validate(sale) {
    balances(sale);
    return sale;
  }

  const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

  function schedule(sale, firstDueDate, count) {
    if (!Number.isInteger(count) || count < 1 || count > 60) throw Error('Elegí entre 1 y 60 cuotas mensuales.');
    if (!validDate(firstDueDate)) throw Error('Ingresá una fecha válida para el primer vencimiento.');
    let remaining = sale.totalCents;
    if (!cents(remaining)) throw Error('Revisá el total acordado.');
    for (const {amountCents} of sale.installments) {
      if (!cents(amountCents) || !amountCents || amountCents > remaining) throw Error('Revisá los importes de las cuotas existentes.');
      remaining -= amountCents;
    }
    if (!remaining) throw Error('El total ya está distribuido en cuotas.');
    if (remaining < count) throw Error('El importe pendiente no alcanza para esa cantidad de cuotas.');
    const first = new Date(firstDueDate);
    const next = structuredClone(sale.installments);
    for (let index = 0; index < count; index++) {
      const date = new Date(first);
      date.setUTCMonth(first.getUTCMonth() + index + 1, 0);
      date.setUTCDate(Math.min(first.getUTCDate(), date.getUTCDate()));
      if (date.getUTCFullYear() > 9999) throw Error('Revisá el año de los vencimientos.');
      next.push({
        id: core.uid(), dueDate: date.toISOString().slice(0, 10),
        amountCents: portion(remaining, count, index), payments: []
      });
    }
    return next;
  }

  const protectedItem = item => Boolean(item.direct || item.payments.length);

  // A deposit is a due date. Only a separately recorded payment affects cash.
  function monthly(sale, {firstDueDate, count, depositCents = 0, depositDate, replace = false}) {
    const installments = replace ? sale.installments.filter(protectedItem) : [...sale.installments];
    if (!cents(depositCents)) throw Error('Revisá el importe de la seña.');
    if (depositCents) {
      if (!validDate(depositDate)) throw Error('Ingresá una fecha válida para la seña.');
      if (!validDate(firstDueDate)) throw Error('Ingresá una fecha válida para el primer vencimiento.');
      if (depositDate > firstDueDate) throw Error('La seña debe vencer antes o el mismo día que la primera cuota.');
      const available = sale.totalCents - installments.reduce((sum, item) => sum + item.amountCents, 0);
      if (depositCents >= available) throw Error('La seña debe dejar saldo para las cuotas. Para un solo pago usá «A medida».');
      installments.push({id: core.uid(), label: 'Seña', amountCents: depositCents, dueDate: depositDate, payments: []});
    }
    const result = schedule({...sale, installments}, firstDueDate, count);
    let number = installments.filter(item => !item.direct && item.label !== 'Seña').length;
    for (const item of result.slice(installments.length)) item.label = 'Cuota ' + (++number);
    return result;
  }

  // Custom rows can only describe unpaid installments. Protected rows always
  // come from the original sale, including their receipts and payment IDs.
  function revise(sale, rows) {
    const previous = new Map(sale.installments.map(item => [item.id, item]));
    const used = new Set();
    let remaining = sale.totalCents;
    const fixed = sale.installments.filter(protectedItem);
    for (const item of fixed) remaining -= item.amountCents;
    const edited = rows.map(({id, label = '', dueDate, amountCents}) => {
      const original = previous.get(id);
      if (!id || used.has(id) || (original && protectedItem(original))) throw Error('Revisá las cuotas. No se pueden modificar las que ya tienen pagos.');
      used.add(id);
      if (!validDate(dueDate)) throw Error('Ingresá una fecha válida para cada vencimiento.');
      if (typeof label !== 'string' || label.trim().length > 100) throw Error('El concepto admite hasta 100 caracteres.');
      if (!cents(amountCents) || !amountCents) throw Error('Cada importe debe ser mayor que cero.');
      if (amountCents > remaining) throw Error('La suma del plan supera el total acordado.');
      remaining -= amountCents;
      return {...original, id, label:label.trim(), dueDate, amountCents, payments:[]};
    });
    const all = [...structuredClone(fixed), ...edited];
    return all.sort((a,b) => a.dueDate.localeCompare(b.dueDate));
  }

  function fillRemainder(available, amounts) {
    let count = 0, index = 0;
    for (const amount of amounts) {
      if (amount === null) count++;
      else if (!cents(amount) || !amount) throw Error('Revisá los importes o dejá los campos vacíos para repartir.');
      else available -= amount;
    }
    if (!count) throw Error('Dejá libres los importes entre los que querés repartir el saldo.');
    if (available < count) throw Error('No hay saldo suficiente para repartir en los campos vacíos.');
    return amounts.map(amount => amount ?? portion(available, count, index++));
  }

  const api = {validate, balances, schedule, protectedItem, monthly, revise, fillRemainder};
  if (typeof module !== 'undefined') module.exports = api;
  else root.CoralPlan = api;
})(globalThis);
