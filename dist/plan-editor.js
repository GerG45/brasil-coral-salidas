(function () {
  'use strict';
  const Plan = CoralPlan;
  const S = CoralSales;
  const total = rows => rows.reduce((sum, row) => sum + row.amountCents, 0);
  const decimal = cents => (cents / 100).toFixed(2).replace('.', ',');

  function open(record, {showForm, save, formatMoney}) {
    const {sale, revision} = record;
    const money = cents => formatMoney(cents, sale.currency);
    const today = S.today();
    const fixed = sale.installments.filter(Plan.protectedItem);
    const flexible = sale.installments.filter(item => !Plan.protectedItem(item));
    const available = sale.totalCents - total(fixed);
    const emptyRow = () => ({id: Coral.uid(), label: '', dueDate: today, amount: ''});
    const toRows = items => items.filter(item => !Plan.protectedItem(item)).map(item =>
      ({id:item.id, label:item.label || '', dueDate:item.dueDate, amount:decimal(item.amountCents)}));
    const summaryList = items => items.map(item =>
      `<div><span>${esc(item.label || (item.direct ? 'Pago directo' : 'Cuota'))}</span>
        <span>${dateText(item.dueDate)}</span><strong>${money(item.amountCents)}</strong></div>`).join('');
    const fields = `<div class="span2 plan-editor">
      <div class="plan-line"><b>${esc(sale.name)}</b><small>Hoy · ${dateText(today)}</small></div>
      <div class="plan-figures" role="status">
        <span>Acordado<strong>${money(sale.totalCents)}</strong></span>
        <span>Programado<strong data-planned></strong></span>
        <span data-balance><span data-balance-label>Sin asignar</span><strong data-remaining></strong></span>
      </div>
      ${fixed.length ? `<details class="plan-locked"><summary>Con pagos · ${money(total(fixed))} · Solo lectura</summary>
        <div class="plan-list">${summaryList(fixed)}</div></details>` : ''}
      <div class="plan-switch" role="group" aria-label="Modalidad del plan">
        <button type="button" data-mode="monthly">Mensual</button>
        <button type="button" data-mode="custom">A medida</button>
      </div>
      <fieldset class="plan-monthly">
        ${flexible.length ? `<label class="plan-replace"><input name="replace" type="checkbox">Reemplazar las cuotas sin pagos</label>` : ''}
        <div class="plan-options">
          <label class="field">Cantidad de cuotas<input name="months" type="number" min="1" max="60" step="1" value="3" required></label>
          <label class="field">Primer vencimiento<input name="first" type="date" value="${today}" required></label>
          <label class="field">Seña opcional<input name="deposit" type="text" inputmode="decimal" placeholder="0,00" maxlength="20"></label>
          <label class="field">Fecha de la seña<input name="depositDate" type="date" value="${today}"></label>
        </div>
        <p>La seña se suma a la cantidad de cuotas elegida. El resto se reparte por mes.</p>
        <div class="plan-line"><b>Vista previa</b><button type="button" class="text-button" data-copy>Personalizar propuesta</button></div>
        <div class="plan-list" data-preview></div>
      </fieldset>
      <fieldset class="plan-custom">
        <p>Completá cada importe o dejá en blanco los que quieras repartir en partes iguales.</p>
        <div class="plan-rows"></div>
        <div class="plan-line"><button type="button" class="secondary" data-add>+ Agregar cuota</button>
          <button type="button" class="secondary" data-split>Repartir saldo</button></div>
      </fieldset>
      <p data-plan-error role="alert"></p>
      <p class="plan-explain">El plan solo programa vencimientos. Registrá cada cobro cuando recibas el dinero.</p>
    </div>`;

    let rows = toRows(flexible);
    let custom = rows.length > 0;
    const form = showForm('Plan de pagos', fields, 'Guardar plan', async () => {
      const installments = build();
      await save({...sale, installments},revision);
    }, 'Plan de pagos guardado.');
    const box = form.querySelector('.plan-editor');
    const find = selector => box.querySelector(selector);
    const el = form.elements;
    const error = find('[data-plan-error]');
    const grid = find('.plan-rows');
    const preview = find('[data-preview]');
    const monthly = find('.plan-monthly');
    const manual = find('.plan-custom');
    const amount = row => row.amount.trim() ? S.parseAmount(row.amount) : null;

    function build() {
      if (!custom) {
        return Plan.monthly(sale, {
          firstDueDate:el.first.value, count:Number(el.months.value), replace:!!el.replace?.checked,
          depositCents:S.parseAmount(el.deposit.value.trim() || '0'), depositDate:el.depositDate.value
        });
      }
      if (!rows.length && !flexible.length) throw Error('Agregá una cuota antes de guardar.');
      return Plan.revise(sale,rows.map(row => ({...row, amountCents:amount(row)})));
    }

    function figures(planned) {
      const left = sale.totalCents - planned;
      find('[data-planned]').textContent = money(planned);
      find('[data-balance-label]').textContent = left < 0 ? 'Excedente' : 'Sin asignar';
      find('[data-remaining]').textContent = money(Math.abs(left));
      find('[data-balance]').classList.toggle('plan-excess',left < 0);
    }

    function update() {
      error.textContent = '';
      form.querySelector('.sales-error').textContent = '';
      try {
        if (custom) {
          const planned = total(fixed) + rows.reduce((n,row) => n + (amount(row) ?? 0),0);
          figures(planned);
          if (planned > sale.totalCents) error.textContent = 'El plan supera el total acordado.';
          else if (!rows.length && flexible.length) error.textContent = 'Al guardar se quitarán todas las cuotas sin pagos.';
        } else {
          const proposal = build();
          preview.innerHTML = summaryList(proposal.filter(i => !Plan.protectedItem(i)));
          figures(total(proposal));
        }
      } catch (err) {
        preview.innerHTML = '';
        figures(custom || el.replace?.checked ? total(fixed) : total(sale.installments));
        error.textContent = err.message;
      }
    }

    function drawRows() {
      grid.innerHTML = rows.map((row,i) => `<div data-plan-row="${i}">
        <label class="field">Concepto<input data-label type="text" value="${esc(row.label)}" placeholder="Ej. Seña, cuota ${i+1}" maxlength="100"></label>
        <label class="field">Vencimiento<input data-due type="date" value="${esc(row.dueDate)}" required></label>
        <label class="field">Importe (${sale.currency})<input data-amount type="text" value="${esc(row.amount)}" placeholder="0,00" inputmode="decimal" maxlength="20"></label>
        <button class="text-button" type="button" data-remove aria-label="Quitar cuota ${i+1}">Quitar</button>
      </div>`).join('');
      update();
    }

    function switchMode(isCustom, copy = false) {
      if (isCustom && (!rows.length || copy)) {
        try { rows = toRows(build()); }
        catch (err) {
          if (copy) { error.textContent = err.message; return; }
          rows = [emptyRow()];
        }
      }
      custom = isCustom;
      monthly.hidden = monthly.disabled = custom;
      manual.hidden = manual.disabled = !custom;
      find('[data-mode=monthly]').setAttribute('aria-pressed', String(!custom));
      find('[data-mode=custom]').setAttribute('aria-pressed', String(custom));
      if (custom) drawRows();
      else update();
    }

    monthly.oninput = update;
    grid.oninput = event => {
      const input = event.target;
      const row = rows[input.closest('[data-plan-row]').dataset.planRow];
      if (input.hasAttribute('data-label')) row.label = input.value;
      if (input.hasAttribute('data-due')) row.dueDate = input.value;
      if (input.hasAttribute('data-amount')) row.amount = input.value;
      update();
    };
    grid.onclick = event => {
      const remove = event.target.closest('[data-remove]');
      if (!remove) return;
      const index = Number(remove.closest('[data-plan-row]').dataset.planRow);
      rows.splice(index,1);
      drawRows();
      (grid.querySelectorAll('[data-label]')[index] || find('[data-add]')).focus();
    };
    find('[data-add]').onclick = () => {
      rows.push(emptyRow());
      drawRows();
      grid.lastElementChild.querySelector('input').focus();
    };
    find('[data-split]').onclick = () => {
      try {
        const split = Plan.fillRemainder(available, rows.map(amount));
        rows.forEach((row,i) => row.amount = decimal(split[i]));
        drawRows();
      } catch (err) { error.textContent = err.message; }
    };
    find('[data-mode=monthly]').onclick = () => switchMode(false);
    find('[data-mode=custom]').onclick = () => { if (!custom) switchMode(true); };
    find('[data-copy]').onclick = () => switchMode(true,true);
    switchMode(custom);
    return form;
  }
  window.CoralPlanEditor = {open};
})();
