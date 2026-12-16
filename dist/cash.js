(function () {
  'use strict';
  const C = CoralCash;
  const S = CoralSales;
  const fixed = cents => (cents / 100).toFixed(2).replace('.', ',');
  const kinds = {budget: 'Presupuesto de transporte', expense: 'Egreso', advance: 'Adelanto', contribution: 'Aporte o devolución'};
  const icon = (path) => `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  const icons = {
    income: icon('M18 6 6 18m0-10v10h10'),
    expenses: icon('M6 18 18 6M8 6h10v10'),
    budget: icon('M5 18a2 2 0 0 1-2-2V6c0-4 18-4 18 0v10a2 2 0 0 1-2 2ZM3 12h18M7 15h1m8 0h1M6 18v3m12-3v3'),
    edit: icon('m4 16 12-12 4 4L8 20l-5 1ZM14 6l4 4')
  };
  function action(label, id, value = '', css = 'secondary', title='') {
    return `<button type="button" class="${css}" data-cash-action="${id}" data-id="${esc(value)}"${title ? ` aria-label="${esc(title)}" title="${esc(title)}"` : ''}>${label}</button>`;
  }
  function create({page, trips, getRecords, getCash, getScope, replaceCash, paint, save, editSale, showForm, amountInput, paymentMethods, formatMoney: money}) {
    const tripNames = new Map(trips.map(trip => [trip.id, trip.name]));
    const tripName = id => id ? tripNames.get(id) || 'Salida no disponible' : 'Sin salida vinculada';
    const totalsLine = (totals, key) => Object.entries(totals).filter(([, values]) => values[key])
      .map(([code,v]) => `<strong class="${v[key] < 0 ? 'cash-negative' : ''}">${money(v[key],code)}</strong>`).join('') || '<strong>0</strong>';
    const sorted = () => getRecords().filter(r => !r.sale.archived).sort((a,b) => a.sale.name.localeCompare(b.sale.name,'es-AR'));
    const balance = sale => S.summary([sale]).byCurrency[sale.currency]?.balanceCents ?? 0;
    const eligible = () => sorted().filter(({sale}) => balance(sale) > 0);
    const byId = id => getRecords().find(record => record.sale.id === id);
    const entryById = id => getCash().find(record => record.entry.id === id);
    const credit = (kind) => kind === 'contribution';
    const who = entry => C.accounts[entry.account];
    const label = entry => entry.kind === 'expense' ? entry.category : kinds[entry.kind] + ' · ' + who(entry);
    const empty = text => `<p class="cash-empty">${text}</p>`;
    const edit = entry => action(icons.edit, 'edit', entry.id, 'text-button cash-edit', 'Editar ' + kinds[entry.kind].toLowerCase() + ' del ' + dateText(entry.date));

    function choir(sale) {
      const {accent, tint} = S.colorFor(sale);
      const confirmed = sale.status === 'confirmed';
      const remaining = balance(sale);
      const paid = sale.totalCents - remaining;
      const price = sale.people && !(sale.totalCents % sale.people) ? money(sale.totalCents / sale.people, sale.currency) : '';
      return `<article class="cash-choir" style="--accent:${accent};--tint:${tint}">
        <div class="cash-line"><h3>${esc(sale.name)}</h3>${action(icons.edit, 'choir-edit', sale.id, 'text-button cash-edit', 'Editar ' + sale.name)}</div>
        <small>${sale.people ? sale.people + (sale.people === 1 ? ' coreuta' : ' coreutas') + (price ? ' × ' + price : '') : 'Cantidad sin definir'}</small>
        <strong>${money(sale.totalCents, sale.currency)}</strong>
        ${confirmed && sale.totalCents ? `<progress value="${paid}" max="${sale.totalCents}" aria-label="Proporción cobrada del coro"></progress><small>${remaining ? 'Saldo ' + money(remaining, sale.currency) : 'Cobrado en su totalidad'}</small>` : `<small>${confirmed ? 'Falta definir el importe' : 'Interesado'}</small>`}
        <div class="cash-links">${action('Ver ficha','find',sale.id,'text-button')}${remaining ? action('Cobrar','collect',sale.id,'text-button') : ''}</div>
      </article>`;
    }

    function transport({budgets, totals}) {
      return `<section class="cash-box cash-budget">
        <div class="cash-line"><h2>${icons.budget} Transporte</h2>${action('+ Presupuesto','budget','','text-button')}</div>
        <div class="cash-scroll">${budgets.map(e => `<div class="cash-quote"><div><small>${esc(e.note || tripName(e.tripId))}</small>
          <span>${e.units} × ${money(e.unitCents,e.currency)}</span><strong>${money(e.amountCents,e.currency)}</strong></div>${edit(e)}</div>`).join('') ||
            empty('Cargá unidades y costo por unidad.')}</div>
        ${budgets.length > 1 ? `<small>Total presupuestado</small><div class="cash-totals">${totalsLine(totals,'budget')}</div>` : ''}
        <small>Pagado en transporte</small><div class="cash-totals">${totalsLine(totals,'transport')}</div>
      </section>`;
    }

    function table(title, headers, rows, noData) {
      return rows.length ? `<div class="cash-scroll" role="region" aria-label="${esc(title)}" tabindex="0"><table>
        <thead><tr>${headers.map(h => `<th scope="col">${h}</th>`).join('')}<th aria-label="Acciones"></th></tr></thead><tbody>${rows.join('')}</tbody></table></div>` : empty(noData);
    }
    function movements(data, incoming) {
      const key = incoming ? 'income' : 'expenses';
      const title = incoming ? 'Ingresos' : 'Egresos';
      const rows = data[key].map(e => {
        const payment = e.payment;
        const {sale} = e;
        const detail = payment ? [e.member, payment.method, payment.note] : [e.method, e.note];
        const name = payment ? sale.name : label(e);
        const amount = money(e.amountCents,e.currency);
        const equivalent = payment && sale.currency !== e.currency ? money(payment.amountCents,sale.currency) : '';
        const control = payment ? action('›','receipt',payment.id,'text-button cash-edit','Ver pago de ' + name + ' del ' + dateText(e.date)) : edit(e);
        return `<tr data-source="${esc(sale?.id)}"><td>${dateText(e.date)}</td>
          <td>${payment ? `<i style="--accent:${S.colorFor(sale).accent}"></i>` : ''}${esc(name)}
          <small>${esc(detail.filter(Boolean).join(' · '))}</small></td>
          <td><strong>${amount}</strong>${equivalent ? `<small>Aplicado · ${equivalent}</small>` : ''}</td><td>${control}</td></tr>`;
      });
      return `<section class="cash-box cash-book"><div class="cash-line"><h2><span class="cash-icon ${key}">${icons[key]}</span>${title}</h2>
        ${incoming ? action('+ Cobrar','pay') : action('+ Egreso','expense')}</div>
        ${table(title, ['Fecha', incoming ? 'Coro / origen' : 'Destino', 'Monto'], rows,
           incoming ? 'Los pagos de los coros y los aportes aparecerán acá.' : 'Los gastos y adelantos aparecerán acá.')}
        <div class="cash-line cash-bottom"><small>Total de ${title.toLowerCase()}</small><div class="cash-totals">${totalsLine(data.totals,key)}</div></div></section>`;
    }
    function account(data, id) {
      const name = C.accounts[id];
      const rows = data.personal[id].map(e => `<tr><td>${dateText(e.date)}</td><td>${kinds[e.kind]}<small>${esc(e.note)}</small></td>
        <td class="${credit(e.kind) ? '' : 'cash-negative'}"><strong>${credit(e.kind) ? '+' : '−'}${money(e.amountCents,e.currency)}</strong></td><td>${edit(e)}</td></tr>`);
      return `<section class="cash-box cash-account"><div class="cash-line"><h2>${name}</h2>
        <div class="cash-totals" aria-label="Saldo de ${name}">${totalsLine(data.totals,id)}</div>
        ${action('+ Movimiento','personal',id,'secondary','Nuevo movimiento de ' + name)}</div>
        ${table(name, ['Fecha', 'Concepto', 'Monto'], rows, 'Sin préstamos ni adelantos.')}
        </section>`;
    }
    function html(entries, error, archiveButton) {
      const sales = sorted().map(r => r.sale);
      const summary = S.summary(sales);
      // La caja conserva los ingresos históricos aunque el coro deje el seguimiento comercial.
      const data = C.ledger(getRecords().map(r => r.sale), entries);
      const currencies = Object.keys(data.totals);
      const commercial = Object.entries(summary.byCurrency).map(([currency,v]) =>
        `<div class="cash-figures"><b>${currency}</b>${[['Acordado', v.soldCents],['Cobrado',v.paidCents],['Por cobrar',v.balanceCents],['Vencido',v.overdueCents]].map(([name, cents]) =>
          `<span>${name}<strong class="${name === 'Vencido' && cents ? 'cash-negative' : ''}">${money(cents, currency)}</strong></span>`).join('')}</div>`).join('');
      const voided = entries.filter(e => e.voided);
      return `<div class="cash-panel">
        <div class="cash-line cash-section"><h2>Coros</h2><div class="cash-labels"><span>${summary.confirmed} confirmados</span><span>${summary.interested} interesados</span></div>${archiveButton || ''}</div>
        <div class="cash-top">
          <div class="cash-choirs">${sales.map(choir).join('') || empty(archiveButton ? 'No hay coros activos. Podés restaurarlos desde Archivados.' : 'Creá un coro para empezar a registrar sus pagos.')}</div>
          ${error ? '' : transport(data)}
        </div>
        ${commercial ? `<div class="cash-commercial">${commercial}</div>` : ''}
        ${error ? `<p role="alert" class="notice warning">No se pudo leer la caja. Tocá Actualizar para consultar los saldos. ${esc(error)}</p>` :
        `<div class="cash-line cash-section"><h2>Caja general</h2><div class="cash-totals">${currencies.length ? currencies.map(code => `<strong class="${data.totals[code].balance < 0 ? 'cash-negative' : ''}">${money(data.totals[code].balance, code)}</strong>`).join('') : 'Sin movimientos'}</div></div>
        <div class="cash-pair">${movements(data,true)}${movements(data,false)}</div>
        <div class="cash-line cash-section"><h2>Préstamos y adelantos</h2><small>Incluidos una sola vez en caja general.</small></div>
        <div class="cash-pair">${account(data,'andy')}${account(data,'isis')}</div>
        ${voided.length ? `<details class="cash-voids"><summary>Movimientos anulados (${voided.length})</summary>
          ${voided.map(e => `<p>${dateText(e.date)} · ${esc(e.kind === 'budget' ? kinds.budget : label(e))} · ${money(e.amountCents,e.currency)} · ${esc(e.note)}</p>`).join('')}</details>` : ''}`}
      </div>`;
    }

    function schedule(record) {
      const {sale} = record;
      const fields = `<div class="cash-hint span2"><b>${esc(sale.name)}</b> · ${money(C.unplanned(sale),sale.currency)} por distribuir. Se conservarán todas las cuotas y pagos actuales.</div>` +
        field('Primer vencimiento','first',S.today(),'date','required') + field('Cantidad de meses','months',1,'number','required min="1" max="60" step="1"') +
        '<div class="cash-schedule span2" role="status"></div>';
      const form = showForm('Plan mensual',fields,'Crear cuotas',async values => {
        await save({...sale,installments: CoralPlan.schedule(sale,values.first,Number(values.months))}, record.revision);
      });
      function preview() {
        const box = form.querySelector('.cash-schedule');
        try {
          const next = CoralPlan.schedule(sale,form.elements.first.value,Number(form.elements.months.value));
          box.innerHTML = next.slice(sale.installments.length).map(i =>
            `<div class="cash-line"><span>${dateText(i.dueDate)}</span><strong>${money(i.amountCents,sale.currency)}</strong></div>`).join('');
        } catch (error) { box.textContent = error.message; }
      }
      form.addEventListener('input',preview);
      preview();
    }

    function pay(record, selected) {
      const options = eligible();
      if (!options.length) {
        modal('Registrar cobro', '<p>Para cobrar necesitás un coro confirmado con saldo pendiente. Podés completar el importe en Editar ficha.</p><div class="modal-actions">' + button('Cerrar','close') + '</div>');
        return;
      }
      const today = S.today();
      const fields = selectField('Coro','choir',options.map(({sale}) => [sale.id, sale.name + ' · ' + tripName(sale.tripId)]), record?.sale.id || '') +
        field('Fecha de pago','date',today,'date',`required max="${today}"`) +
        '<div data-pay-for class="span2 form-grid"></div>' +
        selectField('Moneda recibida','currency', C.currencies) + amountInput('Importe recibido','amount',0) +
        '<div class="span2 form-grid" data-exchange hidden></div>' +
        selectField('Medio de pago','method',paymentMethods,'Transferencia') +
        field('Referencia o nota','note','','text','maxlength="300"') +
        '<output class="cash-hint span2" data-preview></output>';
      const form = showForm('Registrar pago',fields,'Guardar pago',async values => {
        const current = byId(values.choir);
        const {sale} = current;
        const {amountCents, receivedCents} = amounts();
        const payment = {date: values.date, method: values.method, note: values.note.trim(), memberId: values.member,
          amountCents, receivedCents, receivedCurrency: values.currency};
        if (values.rate) payment.rate = values.rate;
        const updated = C.receive(sale,values.quota,payment);
        await save(updated,current.revision);
      });
      const el = form.elements;
      const fx = form.querySelector('[data-exchange]');
      const current = () => byId(el.choir.value).sale;
      let members;
      function amounts() {
        const receivedCents = S.parseAmount(el.amount.value);
        let amountCents = receivedCents;
        if (!fx.hidden) {
          amountCents = el.rate.value.trim() ? C.creditAtRate(receivedCents,el.rate.value) : S.parseAmount(el.equivalent.value);
        }
        return {amountCents, receivedCents};
      }
      function cap() {
        const sale = current();
        const item = sale.installments.find(i => i.id === el.quota.value);
        const due = item ? S.installmentStatus(item).balanceCents : C.unplanned(sale);
        return Math.min(due, members.find(m => m.id === el.member.value)?.balanceCents ?? due);
      }
      function preview() {
        const sale = current();
        const out = form.querySelector('[data-preview]');
        const hint = 'Disponible para este pago · ' + money(cap(),sale.currency);
        try {
          if (!fx.hidden) {
            const wasCalculated = el.equivalent.readOnly;
            el.equivalent.readOnly = !!el.rate.value.trim();
            if (wasCalculated || el.equivalent.readOnly) el.equivalent.value = '';
          }
          const {amountCents} = amounts();
          if (!fx.hidden && el.equivalent.readOnly) el.equivalent.value = fixed(amountCents);
          out.textContent = amountCents > cap() ? 'El importe supera el saldo. ' + hint :
            hint + ' · Saldo del coro después del pago ' + money(balance(sale)-amountCents,sale.currency);
        } catch (error) { out.textContent = hint + (el.amount.value ? ' · ' + error.message : ''); }
      }
      function currency() {
        const sale = current();
        fx.hidden = el.currency.value === sale.currency;
        fx.innerHTML = fx.hidden ? '' :
          field(`Cotización · ${el.currency.value} por 1 ${sale.currency}`, 'rate', '', 'text', 'inputmode="decimal" placeholder="Sin separador de miles"') +
          amountInput('Equivalente en ' + sale.currency, 'equivalent', 0, false) +
          '<small class="span2">Ingresá la cotización o dejala vacía y escribí el equivalente.</small>';
        el.amount.value = fx.hidden ? fixed(cap()) : '';
        preview();
      }
      function refresh() {
        const sale = current();
        members = CoralPlan.balances(sale).filter(m => m.id && m.balanceCents > 0);
        const quotas = sale.installments.filter(i => !i.direct).map((i,idx) => ({i, idx, due:S.installmentStatus(i).balanceCents})).filter(r => r.due)
          .sort((a,b) => a.i.dueDate.localeCompare(b.i.dueDate)).map(({i,idx,due}) => [i.id, 'Cuota ' + (idx+1) + ' · ' + dateText(i.dueDate) + ' · ' + money(due,sale.currency)]);
        if (C.unplanned(sale)) quotas.push(['','Pago directo · ' + money(C.unplanned(sale),sale.currency) + ' sin distribuir']);
        form.querySelector('[data-pay-for]').innerHTML = selectField('Aplicar a','quota',quotas,selected?.id ?? quotas[0][0]) +
          selectField('Quién paga','member',[['','Coro completo'],...members.map(m => [m.id, m.name + ' · ' + money(m.balanceCents,sale.currency)])]) +
          (!members.length ? '<small class="span2">Para registrar pagos individuales cargá los nombres en Coreutas y saldos.</small>' : '');
        el.currency.value = sale.currency;
        currency();
      }
      form.addEventListener('change', event => {
        const key = event.target.name;
        if (key === 'choir') refresh();
        else if (['quota','member','currency'].includes(key)) currency();
      });
      form.addEventListener('input', event => {
        if (['amount','rate','equivalent'].includes(event.target.name)) preview();
      });
      refresh();
    }

    async function persist(entry, revision) {
      const saved = await CoralCloud.saveCash(C.validateEntry(entry), revision);
      replaceCash(saved);
      paint();
    }
    function entryForm(kind, account, record) {
      const entry = record?.entry;
      const personal = !!account;
      const budget = kind === 'budget';
      const today = S.today();
      const tripId = entry?.tripId ?? (getScope() === '*' ? '' : getScope());
      const choices = [['','Sin salida vinculada'], ...tripNames];
      if (tripId && !tripNames.has(tripId)) choices.push([tripId,'Salida no disponible']);
      const fields = (personal ? selectField('Movimiento', 'kind',[['advance','Entregar adelanto o préstamo'],['contribution','Recibir aporte o devolución']],kind) : '') +
        (kind === 'expense' ? selectField('Destino','category',C.categories,entry?.category || '') : '') +
        field('Fecha','date',entry?.date || today,'date',`required max="${today}"`) +
        selectField('Salida','tripId',choices,tripId) +
        selectField('Moneda','currency',C.currencies,entry?.currency || 'USD') +
        (budget ? field('Cantidad de unidades','units',entry?.units ?? 1,'number','required min="1" max="10000" step="1"') +
          amountInput('Costo por unidad','unit',entry?.unitCents) :
          amountInput('Monto','amount',entry?.amountCents) + selectField('Medio de pago','method',paymentMethods,entry?.method || 'Transferencia')) +
        field(budget ? 'Empresa o referencia' : 'Detalle o referencia','note',entry?.note || '','text','maxlength="500"') +
        '<output class="cash-hint span2" data-effect></output>';
      const title = personal ? 'Cuenta de ' + C.accounts[account] : kinds[kind];
      const form = showForm(title, fields, entry ? 'Guardar cambios' : 'Guardar movimiento', async values => {
        const {date, currency, tripId, method, note, category} = values;
        const changed = {id: entry?.id || newId, created: entry?.created ?? Date.now(), kind: values.kind || kind, date, currency, tripId, method: method || '', note: note.trim()};
        if (budget) {
          changed.units = Number(values.units);
          changed.unitCents = S.parseAmount(values.unit);
          changed.amountCents = changed.unitCents * changed.units;
        } else {
          changed.amountCents = S.parseAmount(values.amount);
          if (personal) changed.account = account;
          else changed.category = category;
        }
        await persist(changed,record?.revision || 0);
        if (getScope() !== '*' && tripId !== getScope()) {
          const scope = page.querySelector('[name="cash-scope"]');
          scope.value = tripId;
          scope.dispatchEvent(new Event('change',{bubbles:true}));
        }
      });
      const newId = Coral.uid();
      const preview = () => {
        const el = form.elements;
        const out = form.querySelector('[data-effect]');
        const incoming = personal && credit(el.kind.value);
        const explanation = budget ? 'Presupuesto estimado. Registrá cada pago real como egreso de transporte.' :
          personal ? (incoming ? 'Entra a caja y suma al saldo de ' : 'Sale de caja y resta del saldo de ') + C.accounts[account] + '.' :
          'Se descuenta una vez de la caja general.';
        try {
          const cents = budget ? Number(el.units.value) * S.parseAmount(el.unit.value) : S.parseAmount(el.amount.value);
          out.textContent = (budget ? 'Total ' : incoming ? '+ ' : '− ') + money(cents,el.currency.value) + ' · ' + explanation;
        } catch { out.textContent = explanation; }
      };
      form.addEventListener('input',preview);
      preview();
      if (entry) {
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'danger';
        cancel.textContent = 'Anular';
        cancel.onclick = () => {
          closeModal();
          confirmAction('Anular movimiento', `Se excluirá de los totales este registro de ${money(entry.amountCents,entry.currency)} del ${dateText(entry.date)}. Quedará en el historial.`, async () => {
            try {
              await persist({...entry,voided:true},record.revision);
              notify('Movimiento anulado.');
            } catch (e) { notify(e.message); }
          });
        };
        form.querySelector('.modal-actions').prepend(cancel);
      }
    }

    function receipt(record,id) {
      const {sale} = record;
      const quota = sale.installments.find(i => i.payments.some(p => p.id === id));
      if (!quota) return;
      const p = quota.payments.find(item => item.id === id);
      const person = sale.members?.find(m => m.id === p.memberId)?.name;
      modal('Detalle del ingreso',`<p><strong>${esc(sale.name)}</strong> · ${esc(person || 'Coro completo')}</p>
        <p>${dateText(p.date)} · ${esc(p.method)} · ${quota.direct ? 'Pago directo' : 'Cuota ' + (sale.installments.filter(i => !i.direct).indexOf(quota)+1)}</p>
        <p>Recibido · ${money(p.receivedCents ?? p.amountCents,p.receivedCurrency ?? sale.currency)}<br>
        Aplicado · ${money(p.amountCents,sale.currency)}${p.rate ? ' · Cotización ' + esc(p.rate) : ''}</p><p>${esc(p.note)}</p>
        <div class="modal-actions">${sale.archived ? '<span class="chip">Coro archivado</span>' : '<button type="button" class="secondary" data-show-payment>Ver en la ficha</button>'}${button('Cerrar','close')}</div>`);
      if (!sale.archived) $('#modal [data-show-payment]').onclick = () => {closeModal(); find(sale.id,true);};
    }
    function find(id,open=false) {
      const filter = page.querySelector('[name="sales-filter"]');
      if (filter.value !== 'all' && filter.value !== byId(id).sale.status) {
        filter.value = 'all';
        filter.dispatchEvent(new Event('change',{bubbles:true}));
      }
      const card = page.querySelector('[data-record="' + id + '"]');
      if (!card) return;
      if (open && card.querySelector('details')) card.querySelector('details').open = true;
      card.focus({preventScroll:true});
      card.scrollIntoView({block:'start'});
    }
    page.addEventListener('click', event => {
      const b = event.target.closest('[data-cash-action]');
      if (!b) return;
      const {cashAction:act,id} = b.dataset;
      if (act === 'find') find(id);
      if (act === 'choir-edit') editSale(byId(id));
      if (act === 'pay') pay();
      if (act === 'collect') pay(byId(id));
      if (act === 'budget' || act === 'expense') entryForm(act);
      if (act === 'personal') entryForm('advance',id);
      if (act === 'edit') {
        const record = entryById(id);
        entryForm(record.entry.kind,record.entry.account,record);
      }
      if (act === 'receipt') receipt(byId(b.closest('tr').dataset.source),id);
    });
    return {html, schedule, pay};
  }
  window.CoralCashUI = {create};
})();
