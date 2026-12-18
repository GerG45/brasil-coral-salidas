(function () {
  'use strict';
  const S = CoralSales;
  const byDate = (a, b) => a.dueDate.localeCompare(b.dueDate);
  const tone = sale => {
    const {accent, tint} = S.colorFor(sale);
    return `--sale-accent:${accent};--sale-tint:${tint}`;
  };
  const dateChip = today => `<small class="choir-date">Hoy · ${dateText(today)} · Argentina</small>`;
  function state(row, today) {
    if (row.status === 'paid') return '<span class="chip green">Pagada</span>';
    if (row.status === 'overdue') return '<span class="chip sales-overdue">Vencida</span>';
    if (row.dueDate === today) return '<span class="chip choir-today">Vence hoy</span>';
    return `<span class="chip">${row.paidCents ? 'Pago parcial' : 'Pendiente'}</span>`;
  }
  function schedule(sale, today) {
    return sale.installments.filter(i => !i.direct).map((item, index) => ({
      ...item, ...S.installmentStatus(item, today), label: item.label || 'Cuota ' + (index + 1)
    })).sort(byDate);
  }

  function create({trips, salesButton, formatMoney, contacts}) {
    const tripName = sale => trips.find(t => t.id === sale.tripId)?.name || (sale.tripId ? 'Salida no disponible' : 'Sin salida vinculada');
    const context = sale => [sale.people ? sale.people + (sale.people === 1 ? ' coreuta' : ' coreutas') : '', tripName(sale)].filter(Boolean).join(' · ');
    const figure = (label, text) => `<span class="choir-figure"><small>${label}</small><strong>${text}</strong></span>`;

    function list(sales, confirmed, today) {
      const title = confirmed ? 'Coros confirmados' : 'En seguimiento';
      const rows = sales.map(sale => {
        const money = amount => formatMoney(amount, sale.currency);
        let info;
        if (confirmed) {
          const totals = S.summary([sale], today).byCurrency[sale.currency];
          const next = schedule(sale, today).find(i => i.balanceCents);
          const due = !sale.totalCents ? 'Sin importe' : !totals.balanceCents ? 'Saldado' : 'Sin programar';
          info = figure('Cobrado', money(totals.paidCents)) + figure('Saldo', money(totals.balanceCents)) +
            `<span class="choir-deadline">${next ? state(next,today) + '<small>' + dateText(next.dueDate) + '</small>' : '<small>' + due + '</small>'}</span>`;
        } else {
          info = figure('Representante', esc(sale.representative || 'Sin registrar')) +
            `<span class="choir-note">${esc(sale.notes || sale.whatsapp || sale.email || '')}</span>`;
        }
        return `<li class="choir-row" style="${tone(sale)}">
          <a class="choir-open" href="#ventas/${esc(sale.id)}" data-choir="${esc(sale.id)}">
            <span class="choir-name"><strong>${esc(sale.name)}</strong><small>${esc(context(sale))}</small></span>${info}
            <span class="choir-arrow" aria-hidden="true">→</span>
          </a>
        </li>`;
      });
      return `<section class="choir-directory ${confirmed ? 'is-confirmed' : 'is-tracking'}">
        <div class="cash-line"><h2>${title} <span class="chip ${confirmed ? 'green' : ''}">${rows.length}</span></h2>
        ${confirmed ? dateChip(today) : ''}</div>
        ${rows.length ? `<ul>${rows.join('')}</ul>` : `<p class="cash-empty">No hay coros ${confirmed ? 'confirmados' : 'en seguimiento'} para esta selección.</p>`}
      </section>`;
    }

    function detail(sale, today) {
      const money = amount => formatMoney(amount, sale.currency);
      const button = (label, action, css, installment, payment) => salesButton(label, action, css, sale.id, installment, payment);
      const confirmed = sale.status === 'confirmed';
      const totals = S.summary([sale], today).byCurrency[sale.currency];
      const rows = schedule(sale, today);
      const remaining = CoralCash.unplanned(sale);
      const canPlan = remaining > 0 || rows.some(row => !row.payments.length);
      const labels = new Map(rows.map(row => [row.id, row.label]));
      const payments = sale.installments.flatMap(i => i.payments.map(p => ({...p, installment: i.id})))
        .sort((a,b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
      const unit = sale.unitCents || (sale.people && !(sale.totalCents % sale.people) ? sale.totalCents / sale.people : 0);
      const quota = row => `<li class="choir-quota">
        <span class="choir-name"><strong>${esc(row.label)}</strong><small>${dateText(row.dueDate)}</small></span>
        ${state(row,today)}
        ${figure('Importe', money(row.amountCents))}${figure('Cobrado', money(row.paidCents))}${figure('Saldo', money(row.balanceCents))}
        <div class="actions">
          ${confirmed && row.balanceCents ? button('Cobrar','pay','secondary',row.id) : ''}
          ${button('Editar','edit-installment','text-button',row.id)}
          ${!row.payments.length ? button('Quitar','remove-installment','text-button',row.id) : ''}
        </div>
      </li>`;
      const history = p => {
        const name = sale.members?.find(m => m.id === p.memberId)?.name || 'Coro completo';
        return `<li class="choir-payment" data-received="${esc(p.id)}" tabindex="-1">
          <div class="choir-name"><strong>${esc(labels.get(p.installment) || 'Pago directo')}</strong><small>${dateText(p.date)} · ${esc(p.method)} · ${esc(name)}</small>
            ${p.note ? `<small>${esc(p.note)}</small>` : ''}${CoralReceipts.links(p.receipts)}</div>
          <div class="choir-credit"><strong>${money(p.amountCents)}</strong>
          ${p.receivedCurrency && p.receivedCurrency !== sale.currency ? `<small>Recibido · ${formatMoney(p.receivedCents,p.receivedCurrency)}</small>` : ''}</div>
          <div class="actions">${button('Comprobantes' + (p.receipts?.length ? ' (' + p.receipts.length + ')' : ''),'receipts','secondary',p.installment,p.id)}
          ${button('Quitar pago','remove-payment','text-button',p.installment,p.id)}</div>
        </li>`;
      };
      return `<div class="choir-page">
        <div class="cash-line choir-nav">${button('← Volver a Ventas','back','text-button')}${dateChip(today)}${button('Actualizar','reload','text-button')}</div>
        <article class="card sales-record sales-record-colored" data-record="${esc(sale.id)}" style="${tone(sale)}">
          <div class="cash-line">
            <div><span class="eyebrow">${confirmed ? 'Coro confirmado' : 'En seguimiento'}</span>
            <h1 tabindex="-1">${esc(sale.name)}</h1><small>${esc(context(sale))}${unit ? ' · ' + money(unit) + ' por persona' : ''}</small></div>
            <div class="actions">${button('Editar ficha','edit','secondary')}${button('Coreutas y saldos','members','secondary')}
            ${!confirmed ? button('Confirmar coro','confirm','primary') : totals.balanceCents ? button('+ Registrar pago','collect','primary') : ''}</div>
          </div>
          ${contacts(sale)}${sale.notes ? `<p class="sales-notes">${esc(sale.notes)}</p>` : ''}
          <div class="choir-totals">${figure(confirmed ? 'Acordado' : 'Presupuesto', money(sale.totalCents))}
          ${confirmed ? figure('Cobrado', money(totals.paidCents)) + figure('Por cobrar', money(totals.balanceCents)) +
            figure('Vencido', `<span class="${totals.overdueCents ? 'cash-negative' : ''}">${money(totals.overdueCents)}</span>`) : ''}
          </div>
        </article>
        <section class="card choir-section"><div class="cash-line"><h2>Plan de pagos</h2>
          <div class="actions">${remaining ? button('+ Agregar cuota','new-installment','secondary') : ''}
            ${canPlan ? button(rows.length ? 'Editar plan' : 'Crear plan','schedule',rows.length ? 'secondary' : 'primary') : ''}</div></div>
          ${!sale.totalCents ? '<p>Definí el importe en «Editar ficha» para programar los pagos.</p>' :
            remaining ? `<p>${money(remaining)} por distribuir.${rows.length ? '' : ' Elegí cuotas mensuales con seña opcional o definí cada fecha e importe.'}</p>` :
            !rows.length ? '<p>El importe se cubrió con pagos directos.</p>' : ''}
          ${rows.length ? `<ul>${rows.map(quota).join('')}</ul>` : ''}
        </section>
        <section class="card choir-section"><h2>Pagos recibidos <span class="chip">${payments.length}</span></h2>
          ${payments.length ? `<ul>${payments.map(history).join('')}</ul>` : `<p>${confirmed ? 'Acá aparecerán los cobros y sus comprobantes.' : 'Confirmá el coro para registrar cobros.'}</p>`}
        </section>
        <div class="actions">${button('Archivar coro','archive','text-button')}</div>
      </div>`;
    }
    return {list, detail};
  }
  window.CoralChoirs = {create};
})();
