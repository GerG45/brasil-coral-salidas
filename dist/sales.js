(function () {
  'use strict';

  const statusNames = {interested: 'Interesado', confirmed: 'Confirmado'};
  const installmentNames = {pending: 'Pendiente', partial: 'Pago parcial', overdue: 'Vencida', paid: 'Pagada'};
  const currencies = [['ARS', 'Pesos argentinos (ARS)'], ['USD', 'Dólares (USD)'], ['BRL', 'Reales (BRL)']];
  const paymentMethods = ['Transferencia', 'Efectivo', 'Tarjeta', 'Otro'];

  function salesButton(label, action, cssClass = 'secondary', saleId = '', installmentId = '', paymentId = '') {
    return `<button type="button" class="${cssClass}" data-sales-action="${action}" data-sale="${esc(saleId)}" data-installment="${esc(installmentId)}" data-payment="${esc(paymentId)}">${label}</button>`;
  }

  function amountInput(label, name, cents, required = true) {
    const value = cents ? (cents / 100).toFixed(2).replace('.', ',') : '';
    return field(label, name, value, 'text', `inputmode="decimal" maxlength="20" placeholder="0,00" ${required ? 'required' : ''}`);
  }

  function formatMoney(cents, currency) {
    return new Intl.NumberFormat('es-AR', {style: 'currency', currency, currencyDisplay: 'code'}).format(cents / 100);
  }

  function colorPicker(sale) {
    const selected = CoralSales.colorFor(sale).id;
    const colors = [CoralSales.colorFor(), ...CoralSales.palette];
    return `<fieldset class="sales-color-picker span2"><legend>Color del coro</legend>
      <div class="sales-color-options">${colors.map(color => `<label class="sales-color-option">
        <input type="radio" name="color" value="${color.id}" ${selected === color.id ? 'checked' : ''}>
        <span class="sales-color-label" style="--sale-accent:${color.accent};--sale-tint:${color.tint}">
          <span class="sales-color-dot" aria-hidden="true"></span>${color.label}
        </span>
      </label>`).join('')}</div></fieldset>`;
  }

  function contacts(sale) {
    const whatsapp = sale.whatsapp && `<div><dt>WhatsApp</dt><dd>${esc(sale.whatsapp)}</dd></div>`;
    const email = sale.email && `<div><dt>Correo</dt><dd>${esc(sale.email)}</dd></div>`;
    return `<dl class="sales-contact"><div><dt>Representante</dt><dd>${esc(sale.representative || 'Sin registrar')}</dd></div>${whatsapp}${email}</dl>`;
  }

  function installmentCard(sale, installment, index, today) {
    const {paidCents, balanceCents, status} = CoralSales.installmentStatus(installment, today);
    const money = cents => formatMoney(cents, sale.currency);
    const payments = [...installment.payments].sort((a, b) => b.date.localeCompare(a.date));
    return `<section class="sales-installment">
      <div class="sales-line"><div><h4>${installment.direct ? 'Pago directo' : 'Cuota ' + (index + 1)}</h4><small>${installment.direct ? 'Recibido el' : 'Vence el'} ${dateText(installment.dueDate)}</small></div>
      <span class="chip ${status === 'paid' ? 'green' : ''} ${status === 'overdue' ? 'sales-overdue' : ''}">${installmentNames[status]}</span></div>
      <p>${money(installment.amountCents)} · Cobrado ${money(paidCents)} · Saldo ${money(balanceCents)}</p>
      <div class="actions">${balanceCents && sale.status === 'confirmed' ? salesButton('Registrar pago', 'pay', 'primary', sale.id, installment.id) : ''}
      ${installment.direct ? '' : salesButton('Editar cuota', 'edit-installment', 'secondary', sale.id, installment.id)}
      ${payments.length ? '' : salesButton('Quitar cuota', 'remove-installment', 'text-button', sale.id, installment.id)}</div>
      ${payments.length ? `<ul class="sales-payments" aria-label="Pagos de la cuota">${payments.map(payment => `
        <li class="sales-line"><div><strong>${money(payment.amountCents)}</strong><small>${dateText(payment.date)} · ${esc(payment.method)} · ${esc(sale.members?.find(m => m.id === payment.memberId)?.name || 'Grupal')}</small>
        ${payment.receivedCurrency && payment.receivedCurrency !== sale.currency ? `<small>Recibido en caja · ${formatMoney(payment.receivedCents, payment.receivedCurrency)}</small>` : ''}
        ${payment.note ? `<small>${esc(payment.note)}</small>` : ''}</div>
        ${salesButton('Quitar pago', 'remove-payment', 'text-button', sale.id, installment.id, payment.id)}</li>`).join('')}</ul>` : ''}
    </section>`;
  }

  function saleCard(sale, trips, open, today) {
    const color = CoralSales.colorFor(sale);
    const trip = trips.find(item => item.id === sale.tripId);
    const planned = sale.installments.reduce((sum, installment) => sum + installment.amountCents, 0);
    const {paidCents = 0, balanceCents = 0} = CoralSales.summary([sale], today).byCurrency[sale.currency] || {};
    const money = cents => formatMoney(cents, sale.currency);
    const showPlan = sale.status === 'confirmed' || sale.installments.length > 0;
    const quotaCount = sale.installments.filter(item => !item.direct).length;
    const directCount = sale.installments.length - quotaCount;
    let quotaIndex = 0;
    return `<article data-record="${esc(sale.id)}" tabindex="-1" class="card sales-record${color.id ? ' sales-record-colored' : ''}" style="--sale-accent:${color.accent};--sale-tint:${color.tint}">
      <div class="sales-line"><div><h2>${esc(sale.name)}</h2><p class="muted">${sale.people ? `${sale.people} personas · ` : ''}${esc(trip?.name || 'Sin salida vinculada')}</p></div>
        <span class="chip ${sale.status === 'confirmed' ? 'green' : ''}">${statusNames[sale.status]}</span></div>
      ${contacts(sale)}
      ${sale.notes ? `<p class="sales-notes">${esc(sale.notes)}</p>` : ''}
      ${sale.status === 'confirmed' ? `<div class="sales-financials"><span>Acordado <strong>${money(sale.totalCents)}</strong></span><span>Cobrado <strong>${money(paidCents)}</strong></span><span>Saldo <strong>${money(balanceCents)}</strong></span></div>` : ''}
      <div class="actions">${salesButton('Editar ficha', 'edit', 'secondary', sale.id)}
        ${salesButton('Coreutas y saldos', 'members', 'secondary', sale.id)}
        ${sale.status === 'confirmed' && planned < sale.totalCents ? salesButton('Plan mensual', 'schedule', 'secondary', sale.id) : ''}
        ${salesButton('Archivar coro', 'archive', 'text-button', sale.id)}</div>
      ${showPlan ? `<details class="sales-plan" data-plan="${esc(sale.id)}" ${open ? 'open' : ''}>
        <summary>Cuotas y pagos <small>${quotaCount} cuota${quotaCount === 1 ? '' : 's'}${directCount ? ' · ' + directCount + (directCount === 1 ? ' pago directo' : ' pagos directos') : ''}</small></summary>
        <div class="sales-plan-body">
          ${sale.installments.length ? sale.installments.map(item => installmentCard(sale, item, item.direct ? -1 : quotaIndex++, today)).join('') : '<p class="muted">Todavía no hay cuotas registradas.</p>'}
          ${sale.status === 'confirmed' && planned < sale.totalCents ? `<p class="muted">${money(sale.totalCents - planned)} por distribuir en cuotas.</p>${salesButton('Agregar cuota', 'new-installment', 'secondary', sale.id)}` : ''}
          ${!sale.totalCents ? '<p class="muted">Cargá el importe acordado para armar el plan de cuotas.</p>' : ''}
        </div></details>` : ''}
    </article>`;
  }

  function renderSummary(sales, today, dashboard = false) {
    const totals = CoralSales.summary(sales, today);
    return `<section class="card sales-summary" aria-label="Resumen de ventas">
      <div class="sales-line"><div><h2>${dashboard ? 'Ventas' : 'Resumen'}</h2>${dashboard ? '<p class="muted sales-dashboard-caption">Coros activos, incluso los que todavía no tienen salida asignada.</p>' : ''}</div><div class="actions"><span class="chip">${totals.interested} interesados</span><span class="chip green">${totals.confirmed} confirmados</span>${dashboard ? '<button type="button" class="secondary" data-view="sales">Ver Ventas</button>' : ''}</div></div>
      ${Object.entries(totals.byCurrency).map(([currency, values]) => `<div class="sales-currency">
        <strong>${esc(currency)}</strong><div class="sales-financials">
        ${[['Vendido', values.soldCents], ['Cobrado', values.paidCents], ['Saldo', values.balanceCents], ['Vencido', values.overdueCents]].map(([label, amount]) => `<span>${label}<strong>${formatMoney(amount, currency)}</strong></span>`).join('')}
        </div></div>`).join('')}
    </section>`;
  }

  let dashboardRequest;
  let dashboardLoadedAt = 0;
  async function renderDashboard(main) {
    const panel = document.createElement('div');
    panel.innerHTML = '<section class="card sales-summary"><div class="sales-line"><h2>Ventas</h2><button type="button" class="secondary" data-view="sales">Ver Ventas</button></div><p role="status" class="muted">Cargando resumen de ventas…</p></section>';
    const anchor = main.querySelector('.stats') || main.querySelector('.page-heading');
    if (anchor) anchor.after(panel);
    else main.append(panel);

    if (!dashboardRequest || Date.now() - dashboardLoadedAt > 30000) {
      dashboardLoadedAt = Date.now();
      dashboardRequest = CoralCloud.listSales();
    }
    const request = dashboardRequest;
    try {
      const records = await request;
      if (panel.isConnected) panel.innerHTML = renderSummary(records.map(record => record.sale), CoralSales.today(), true);
    } catch {
      if (dashboardRequest === request) dashboardRequest = undefined;
      if (panel.isConnected) panel.querySelector('[role="status"]').textContent = 'No se pudo cargar el resumen. Podés reintentar desde Ventas.';
    }
  }

  function render(main, trips) {
    const page = document.createElement('section');
    page.className = 'sales-page';
    main.replaceChildren(page);
    let records = [];
    let filter = 'all';
    let scope = '*';
    let cash = [];
    let cashError = '';
    const inScope = value => scope === '*' || value.tripId === scope;
    const panel = CoralCashUI.create({page, trips, showForm, formatMoney, amountInput, paymentMethods,
      save, editSale, paint, getRecords: () => records.filter(r => inScope(r.sale)),
      getCash: () => cash, getScope: () => scope, replaceCash: saved => {
        cash = cash.filter(r => r.entry.id !== saved.entry.id).concat(saved);
      }});

    const archivedRecords = () => records.filter(({sale}) => inScope(sale) && sale.archived);

    function visibleSales() {
      return records.map(record => record.sale)
        .filter(sale => !sale.archived && inScope(sale) && (filter === 'all' || sale.status === filter))
        .sort((a, b) => a.name.localeCompare(b.name, 'es-AR'));
    }

    function paint() {
      if (!page.isConnected) return;
      const openPlans = new Set(Array.from(page.querySelectorAll('details[open]'), details => details.dataset.plan));
      const scroll = page.querySelector('.cash-choirs')?.scrollTop || 0;
      const today = CoralSales.today();
      const visible = visibleSales();
      const archivedCount = archivedRecords().length;
      const archiveButton = archivedCount ? salesButton(`Archivados (${archivedCount})`, 'archives', 'text-button sales-archives') : '';
      const scopes = new Map([['*', 'Todas las salidas'], ['', 'Sin salida vinculada'], ...trips.map(t => [t.id, t.name])]);
      for (const value of [...records.map(r => r.sale), ...cash.map(r => r.entry)]) {
        if (!scopes.has(value.tripId)) scopes.set(value.tripId, 'Salida no disponible · ' + value.tripId.slice(0, 8));
      }
      page.innerHTML = `<div class="cash-heading"><div><span class="eyebrow">Comercial</span><h1>Ventas y caja</h1></div>
        <div class="actions">${selectField('Alcance del panel', 'cash-scope', [...scopes], scope)}
        ${salesButton('Actualizar', 'reload')}${salesButton('+ Nuevo coro', 'new', 'primary')}</div></div>` +
        panel.html(cash.filter(r => inScope(r.entry)).map(r => r.entry), cashError, archiveButton) +
        `<div class="sales-line sales-list-heading"><h2>Fichas de coros</h2>
        ${selectField('Estado', 'sales-filter', [['all', 'Todos los activos'], ...Object.entries(statusNames)], filter)}
        ${visible.length ? salesButton('Exportar PDF', 'report') : ''}</div>
        <div class="sales-list">${visible.length ? visible.map(sale => saleCard(sale, trips, openPlans.has(sale.id), today)).join('') : '<section class="card empty">No hay coros en esta lista.</section>'}</div>`;
      page.querySelector('.cash-choirs').scrollTop = scroll;
    }

    async function load() {
      page.innerHTML = pageTitle('COMERCIAL', 'Ventas', 'Coros, cuotas y pagos.') + '<div class="card" role="status">Cargando ventas…</div>';
      try {
        cashError = '';
        [records, cash] = await Promise.all([CoralCloud.listSales(), CoralCloud.listCash().catch(error => {
          cashError = error.message || 'Sin conexión';
          return [];
        })]);
        paint();
      } catch (error) {
        if (page.isConnected) page.innerHTML = pageTitle('COMERCIAL', 'Ventas', 'Coros, cuotas y pagos.') +
          `<div class="card"><p role="alert">${esc(error.message)}</p>${salesButton('Volver a intentar', 'reload')}</div>`;
      }
    }

    async function save(sale, revision) {
      CoralSales.validateSale(sale);
      const saved = await CoralCloud.saveSale(sale, revision);
      dashboardRequest = undefined;
      records = records.filter(record => record.sale.id !== saved.sale.id).concat(saved);
      if (!inScope(saved.sale)) scope = saved.sale.tripId;
      if (filter !== 'all' && filter !== saved.sale.status) filter = 'all';
      paint();
    }

    function archive(record) {
      const {sale, revision} = record;
      const warning = sale.status === 'confirmed'
        ? 'Los importes de este coro saldrán del resumen comercial. Los pagos registrados seguirán en la caja general.'
        : 'Se conservarán los datos de contacto y las notas.';
      const fields = `<div class="span2"><p>¿Querés archivar <strong>${esc(sale.name)}</strong>? Dejará de aparecer entre los coros activos y en el informe de seguimiento.</p>
        <p>${warning}</p><small>Podés restaurarlo desde Coros → Archivados.</small></div>`;
      showForm('Archivar coro', fields, 'Archivar', () => save({...sale, archived:true}, revision), 'Coro archivado.');
    }

    function showArchives() {
      const archived = archivedRecords().sort((a,b) => a.sale.name.localeCompare(b.sale.name,'es-AR'));
      const rows = archived.map(({sale}) => {
        const trip = trips.find(t => t.id === sale.tripId);
        const context = [statusNames[sale.status], sale.representative, trip?.name || (sale.tripId ? 'Salida no disponible' : 'Sin salida vinculada')];
        return `<li><div><strong>${esc(sale.name)}</strong><small>${esc(context.filter(Boolean).join(' · '))}</small></div>
          <button type="button" class="secondary" data-restore-sale="${esc(sale.id)}" aria-label="Restaurar ${esc(sale.name)}">Restaurar</button></li>`;
      }).join('');
      modal('Coros archivados', `<p class="muted">Al restaurar un coro, vuelve a la lista activa con su estado anterior.</p>
        <ul class="sales-archive-list">${rows}</ul><p class="sales-error" role="alert"></p>`);
      const list = $('#modal .sales-archive-list');
      list.onclick = async event => {
        const control = event.target.closest('[data-restore-sale]');
        if (!control || control.disabled) return;
        const {sale, revision} = archived.find(r => r.sale.id === control.dataset.restoreSale);
        const buttons = list.querySelectorAll('button');
        buttons.forEach(b => b.disabled = true);
        control.textContent = 'Restaurando…';
        try {
          await save({...sale, archived:false}, revision);
          if (list.isConnected && $('#modal').open) closeModal();
          notify('Coro restaurado.');
        } catch (error) {
          if (list.isConnected && $('#modal').open) $('#modal .sales-error').textContent = error.message;
          else notify(error.message);
          buttons.forEach(b => b.disabled = false);
          control.textContent = 'Restaurar';
        }
      };
    }

    function showForm(title, fields, saveLabel, onSubmit, successMessage = 'Guardado en Ventas.') {
      modal(title, `<form id="sales-form"><div class="form-grid">${fields}</div>
        <p class="sales-error" role="alert"></p><div class="modal-actions">${button('Cancelar', 'close')}
        <button class="primary" type="submit">${saveLabel}</button></div></form>`);
      const form = $('#sales-form');
      form.onsubmit = async event => {
        event.preventDefault();
        const submit = form.querySelector('button[type=submit]');
        if (submit.disabled) return;
        const dialog = $('#modal');
        const preventClose = event => event.preventDefault();
        dialog.addEventListener('cancel', preventClose);
        const enabled = [...dialog.querySelectorAll('button:not(:disabled)')];
        enabled.forEach(button => button.disabled = true);
        const submitText = submit.textContent;
        submit.textContent = 'Guardando…';
        const errorText = form.querySelector('.sales-error');
        errorText.textContent = '';
        try {
          await onSubmit(Object.fromEntries(new FormData(form)));
          if (form.isConnected && $('#modal').open) closeModal();
          notify(successMessage);
        } catch (error) {
          errorText.textContent = error.message;
          if (!form.isConnected || !$('#modal').open) notify(error.message);
        } finally {
          dialog.removeEventListener('cancel', preventClose);
          enabled.forEach(button => button.disabled = false);
          submit.textContent = submitText;
        }
      };
      return form;
    }

    function editSale(record) {
      const sale = record ? structuredClone(record.sale) : CoralSales.blankSale();
      if (!record && scope !== '*') sale.tripId = scope;
      const tripOptions = [['', 'Sin salida vinculada'], ...trips.map(trip => [trip.id, trip.name])];
      if (sale.tripId && !trips.some(trip => trip.id === sale.tripId)) tripOptions.push([sale.tripId, 'Salida vinculada no disponible']);
      const fields = field('Nombre del coro', 'name', sale.name, 'text', 'required maxlength="120"') +
        field('Representante', 'representative', sale.representative, 'text', 'maxlength="120"') +
        field('WhatsApp', 'whatsapp', sale.whatsapp, 'tel', 'maxlength="40" autocomplete="tel"') +
        field('Correo', 'email', sale.email, 'email', 'maxlength="254" autocomplete="email"') +
        selectField('Estado', 'status', Object.entries(statusNames), sale.status) +
        selectField('Salida vinculada', 'tripId', tripOptions, sale.tripId) +
        field('Cantidad de coreutas', 'people', sale.people || '', 'number', 'min="0" max="10000" step="1"') +
        selectField('Moneda', 'currency', currencies, sale.currency) +
        selectField('Precio acordado', 'pricing', [['group','Por todo el coro'],['unit','Por coreuta']], sale.unitCents ? 'unit' : 'group') +
        amountInput('Importe', 'total', sale.unitCents || sale.totalCents, false) +
        '<output class="cash-hint span2" data-agreement></output>' + colorPicker(sale) +
        `<label class="field span2">Notas de seguimiento<textarea name="notes" rows="3" maxlength="2000">${esc(sale.notes)}</textarea></label>`;
      const form = showForm(record ? 'Editar coro' : 'Nuevo coro', fields, 'Guardar coro', async ({total, people, pricing, ...values}) => {
        const changes = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim()]));
        if (sale.installments.length && changes.currency !== sale.currency) throw Error('Conservá la moneda del plan de cuotas registrado.');
        const price = CoralSales.parseAmount(total.trim() || '0');
        const unitCents = pricing === 'unit' ? price : 0;
        if (pricing === 'unit' && (!unitCents || !Number(people))) throw Error('Completá la cantidad de coreutas y el precio por persona.');
        await save({...sale, ...changes, unitCents, totalCents: unitCents ? unitCents * Number(people) : price, people: Number(people)}, record?.revision ?? 0);
      });
      const update = () => {
        const {total, people, pricing, currency} = form.elements;
        const out = form.querySelector('[data-agreement]');
        try {
          const price = CoralSales.parseAmount(total.value.trim() || '0');
          const unit = pricing.value === 'unit';
          out.textContent = (unit ? (people.value || 0) + ' × ' + formatMoney(price, currency.value) + ' · ' : '') +
            'Total acordado ' + formatMoney(unit ? price * Number(people.value) : price, currency.value);
        } catch (e) { out.textContent = e.message; }
      };
      form.addEventListener('input', update);
      if (record) form.elements.pricing.addEventListener('change', () => {
        const {pricing, people, total} = form.elements;
        if (people.value && total.value) {
          try {
            const price = CoralSales.parseAmount(total.value);
            const result = pricing.value === 'unit' ? price / Number(people.value) : price * Number(people.value);
            total.value = Number.isSafeInteger(result) ? (result / 100).toFixed(2).replace('.', ',') : '';
          } catch { total.value = ''; }
          update();
        }
      });
      update();
    }

    function editInstallment(record, original) {
      const sale = structuredClone(record.sale);
      const installment = original ? sale.installments.find(item => item.id === original.id) : {id: Coral.uid(), payments: []};
      const fields = field('Vencimiento', 'dueDate', installment.dueDate || '', 'date', 'required') +
        amountInput('Importe de la cuota', 'amount', installment.amountCents);
      showForm(original ? 'Editar cuota' : 'Agregar cuota', fields, 'Guardar cuota', async values => {
        installment.dueDate = values.dueDate;
        installment.amountCents = CoralSales.parseAmount(values.amount);
        if (!original && !sale.installments.includes(installment)) sale.installments.push(installment);
        await save(sale, record.revision);
      });
    }

    function removePayment(record, installmentId, paymentId) {
      confirmAction('Quitar pago', 'El pago se quitará del registro y se recalculará el saldo de la cuota.', async () => {
        const sale = structuredClone(record.sale);
        const installment = sale.installments.find(item => item.id === installmentId);
        installment.payments = installment.payments.filter(payment => payment.id !== paymentId);
        if (installment.direct && !installment.payments.length) sale.installments = sale.installments.filter(i => i !== installment);
        try {
          await save(sale, record.revision);
          notify('Pago quitado.');
        } catch (error) {
          notify(error.message);
        }
      });
    }

    page.addEventListener('click', event => {
      const control = event.target.closest('[data-sales-action]');
      if (!control) return;
      const {salesAction, sale, installment, payment} = control.dataset;
      if (salesAction === 'reload') return load();
      if (salesAction === 'archives') return showArchives();
      if (salesAction === 'report') return CoralSalesReport.print(visibleSales(), {filter, trips});
      if (salesAction === 'new') return editSale();
      const record = records.find(item => item.sale.id === sale);
      if (!record || record.sale.archived) return;
      if (salesAction === 'archive') return archive(record);
      if (salesAction === 'edit') return editSale(record);
      if (salesAction === 'members') return CoralMembers.open(record, trips, {showForm, save, formatMoney});
      if (salesAction === 'schedule') return panel.schedule(record);
      if (salesAction === 'new-installment') return editInstallment(record);
      const entry = record.sale.installments.find(item => item.id === installment);
      if (!entry) return;
      if (salesAction === 'edit-installment') return editInstallment(record, entry);
      if (salesAction === 'pay') return panel.pay(record, entry);
      if (salesAction === 'remove-installment' && !entry.payments.length) {
        return confirmAction('Quitar cuota', 'El importe quedará disponible para volver a distribuirlo.', async () => {
          try {
            await save({...record.sale, installments: record.sale.installments.filter(i => i !== entry)}, record.revision);
            notify('Cuota quitada.');
          } catch (error) { notify(error.message); }
        });
      }
      if (salesAction === 'remove-payment') return removePayment(record, entry.id, payment);
    });
    page.addEventListener('change', event => {
      if (event.target.name === 'cash-scope') {
        scope = event.target.value;
        filter = 'all';
        paint();
        page.querySelector('[name="cash-scope"]').focus();
        return;
      }
      if (event.target.name !== 'sales-filter') return;
      filter = event.target.value;
      paint();
      page.querySelector('[name="sales-filter"]').focus();
    });
    return load();
  }

  window.CoralSalesUI = {render, renderDashboard};
})();
