(function () {
  'use strict';

  const statusNames = {interested: 'En seguimiento', confirmed: 'Confirmado'};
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

  const routeId = () => /^#ventas\/([A-Za-z0-9_-]{1,128})$/.exec(location.hash)?.[1];
  let currentRoute;
  function watchDay(element, update) {
    const check = () => {
      if (!element.isConnected) {
        clearInterval(timer);
        document.removeEventListener('visibilitychange',check);
      } else if (!document.hidden && !$('#modal')?.open) update();
    };
    const timer = setInterval(check,30000);
    document.addEventListener('visibilitychange',check);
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
      if (!panel.isConnected) return;
      const sales = records.map(record => record.sale);
      let day = CoralSales.today();
      panel.innerHTML = renderSummary(sales, day, true);
      watchDay(panel, () => {
        if (day !== CoralSales.today()) panel.innerHTML = renderSummary(sales, day = CoralSales.today(), true);
      });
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
      save, openChoir, paint, getRecords: () => records.filter(r => inScope(r.sale)),
      getCash: () => cash, getScope: () => scope, replaceCash: saved => {
        cash = cash.filter(r => r.entry.id !== saved.entry.id).concat(saved);
      }});

    const archivedRecords = () => records.filter(({sale}) => inScope(sale) && sale.archived);

    function visibleSales() {
      return records.map(record => record.sale)
        .filter(sale => !sale.archived && inScope(sale) && (filter === 'all' || sale.status === filter))
        .sort((a, b) => a.status.localeCompare(b.status) || a.name.localeCompare(b.name, 'es-AR'));
    }

    const choirs = CoralChoirs.create({trips, salesButton, formatMoney, contacts});
    let lastDay, listY = 0;
    function openChoir(id, paymentId) {
      listY = window.scrollY;
      history.pushState(null, '', '#ventas/' + id);
      paint();
      const target = paymentId && page.querySelector('[data-received="' + paymentId + '"]');
      (target || page.querySelector('h1'))?.focus({preventScroll:true});
      if (target) target.scrollIntoView({block:'center'});
      else window.scrollTo(0,0);
    }
    function back() {
      history.replaceState(null, '', location.pathname + location.search);
      paint();
      window.scrollTo(0,listY);
    }
    function showReceipts(record, entry, id) {
      const {sale, revision} = record;
      const payment = entry.payments.find(p => p.id === id);
      if (!payment) return;
      const fields = `<div class="cash-hint span2"><strong>${esc(sale.name)}</strong> · ${dateText(payment.date)} · ${formatMoney(payment.amountCents,sale.currency)} · ${esc(payment.method)}</div>` +
        CoralReceipts.fields();
      const form = showForm('Comprobantes del pago',fields,'Guardar comprobantes',async () => {
        const updated = structuredClone(sale);
        const item = updated.installments.find(i => i.id === entry.id).payments.find(p => p.id === id);
        item.receipts = readReceipts();
        await save(updated,revision);
      }, 'Comprobantes actualizados.');
      const readReceipts = CoralReceipts.mount(form,payment.receipts);
    }

    function paint() {
      if (!page.isConnected) return;
      const today = lastDay = CoralSales.today();
      const id = routeId();
      const current = records.find(r => r.sale.id === id && !r.sale.archived);
      if (current) {
        if (!inScope(current.sale)) scope = '*';
        page.innerHTML = choirs.detail(current.sale, today);
        return;
      }
      if (id) {
        history.replaceState(null, '', location.pathname + location.search);
        notify('Este coro no está disponible entre los activos.');
      }
      const visible = visibleSales();
      const archivedCount = archivedRecords().length;
      const archiveButton = archivedCount ? salesButton(`Archivados (${archivedCount})`, 'archives', 'text-button sales-archives') : '';
      const scopes = new Map([['*', 'Todas las salidas'], ['', 'Sin salida vinculada'], ...trips.map(t => [t.id, t.name])]);
      for (const value of [...records.map(r => r.sale), ...cash.map(r => r.entry)]) {
        if (!scopes.has(value.tripId)) scopes.set(value.tripId, 'Salida no disponible · ' + value.tripId.slice(0, 8));
      }
      const confirmed = visible.filter(s => s.status === 'confirmed');
      const tracking = visible.filter(s => s.status === 'interested');
      page.innerHTML = `<div class="cash-heading"><div><span class="eyebrow">Comercial</span><h1>Ventas y caja</h1></div>
        <div class="actions">${selectField('Alcance del panel', 'cash-scope', [...scopes], scope)}
        ${salesButton('Actualizar', 'reload')}${salesButton('+ Nuevo coro', 'new', 'primary')}</div></div>
        <div class="actions choir-tools">
          ${selectField('Mostrar coros', 'sales-filter', [['all','Todos los activos'],['confirmed','Confirmados'],['interested','En seguimiento']], filter)}
          ${visible.length ? salesButton('Exportar PDF', 'report') : ''}${archiveButton}</div>` +
        panel.html(cash.filter(r => inScope(r.entry)).map(r => r.entry), cashError,
          filter === 'interested' ? choirs.list(tracking,false,today) : choirs.list(confirmed,true,today)) +
        (filter === 'all' ? choirs.list(tracking,false,today) : '');
    }

    page.addEventListener('click', event => {
      const link = event.target.closest('[data-choir]');
      if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
      event.preventDefault();
      openChoir(link.dataset.choir);
    });
    function onRoute() {
      if (!page.isConnected) return;
      if (lastDay) paint();
    }
    currentRoute = onRoute;
    watchDay(page, () => { if (lastDay && lastDay !== CoralSales.today()) paint(); });

    async function load() {
      lastDay = undefined;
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
      if (saved.sale.archived && routeId() === saved.sale.id) return back();
      if (!revision && page.isConnected) return openChoir(saved.sale.id);
      paint();
    }

    function archive(record) {
      const {sale, revision} = record;
      const warning = sale.status === 'confirmed'
        ? 'Los importes de este coro saldrán del resumen comercial. Los pagos registrados seguirán en la caja general.'
        : 'Se conservarán los datos de contacto y las notas.';
      const fields = `<div class="span2"><p>¿Querés archivar <strong>${esc(sale.name)}</strong>? Dejará de aparecer entre los coros activos y en el informe de seguimiento.</p>
        <p>${warning}</p><small>Podés restaurarlo desde Ventas → Archivados.</small></div>`;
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

    function editSale(record, confirm = false) {
      const sale = record ? structuredClone(record.sale) : CoralSales.blankSale();
      if (confirm) sale.status = 'confirmed';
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
      const fields = field('Concepto', 'label', installment.label || '', 'text', 'maxlength="100" placeholder="Seña, cuota, saldo…"') +
        field('Vencimiento', 'dueDate', installment.dueDate || '', 'date', 'required') +
        amountInput('Importe de la cuota', 'amount', installment.amountCents);
      showForm(original ? 'Editar cuota' : 'Agregar cuota', fields, 'Guardar cuota', async values => {
        installment.label = values.label.trim();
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
      if (salesAction === 'back') return back();
      if (salesAction === 'reload') return load();
      if (salesAction === 'archives') return showArchives();
      if (salesAction === 'report') return CoralSalesReport.print(visibleSales(), {filter, trips});
      if (salesAction === 'new') return editSale();
      const record = records.find(item => item.sale.id === sale);
      if (!record || record.sale.archived) return;
      if (salesAction === 'archive') return archive(record);
      if (salesAction === 'edit') return editSale(record);
      if (salesAction === 'members') return CoralMembers.open(record, trips, {showForm, save, formatMoney});
      if (salesAction === 'confirm') return editSale(record,true);
      if (salesAction === 'collect') return panel.pay(record);
      if (salesAction === 'schedule') return CoralPlanEditor.open(record,{showForm,save,formatMoney});
      if (salesAction === 'new-installment') return editInstallment(record);
      const entry = record.sale.installments.find(item => item.id === installment);
      if (!entry) return;
      if (salesAction === 'edit-installment') return editInstallment(record, entry);
      if (salesAction === 'receipts') return showReceipts(record, entry, payment);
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

  window.CoralSalesUI = {render, renderDashboard, routeId, onRoute: () => currentRoute?.()};
})();
