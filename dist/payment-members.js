(function () {
  'use strict';
  const clean = name => name.trim().replace(/\s+/g, ' ');
  const key = name => clean(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function open(record, trips, {showForm, save, formatMoney}) {
    const {sale, revision} = record;
    const members = (sale.members || []).map(member => ({...member}));
    const original = new Map(members.map(({id, name}) => [id, name]));
    const paid = new Set(sale.installments.flatMap(item => item.payments.map(payment => payment.memberId)).filter(Boolean));
    const trip = trips.find(item => item.id === sale.tripId);
    const passengers = (trip?.passengers || []).map(p => clean(`${p.firstName || ''} ${p.lastName || ''}`)).filter(Boolean);
    const prices = new Map();
    function money(cents) {
      if (!prices.has(cents)) prices.set(cents, formatMoney(cents, sale.currency));
      return prices.get(cents);
    }

    const fields = `<div class="payment-members span2">
      <div class="payment-members-head"><strong>${esc(sale.name)}</strong><span class="chip" data-count></span></div>
      <p>${sale.people ? 'Los pagos grupales se reparten entre los saldos pendientes, incluidos los lugares sin nombre.' : 'Primero indicá la cantidad de coreutas en Editar ficha.'}</p>
      <div data-add-box>
        <label class="field">Nombre y apellido<textarea data-names rows="2" placeholder="Escribí un nombre o pegá varios, uno por renglón."></textarea></label>
        <div class="actions"><button type="button" class="secondary" data-add>Agregar a la lista</button>
        ${passengers.length ? `<button type="button" class="text-button" data-import>Traer de ${esc(trip.name)}</button>` : ''}</div>
      </div>
      <p data-info role="status"></p>
      <input type="search" data-search aria-label="Buscar coreuta" placeholder="Buscar coreuta…">
      <div class="payment-members-grid" data-roster></div>
      <p data-none hidden>Sin coincidencias.</p>
      <label class="payment-members-confirm" hidden><input type="checkbox">Confirmo que corregí el nombre de la misma persona y que sus pagos siguen correspondiéndole.</label>
    </div>`;
    const form = showForm('Coreutas y saldos', fields, 'Guardar coreutas', async () => {
      if (names.value.trim()) appendNames();
      validate(members);
      if (!confirm.hidden && !confirm.querySelector('input').checked) throw Error('Confirmá la corrección de los nombres con pagos.');
      const updated = members.map(member => ({...member, name: clean(member.name)}));
      await save({...sale, members: updated}, revision);
    });
    const box = form.querySelector('.payment-members');
    const names = box.querySelector('[data-names]');
    const roster = box.querySelector('[data-roster]');
    const search = box.querySelector('[data-search]');
    const info = box.querySelector('[data-info]');
    const confirm = box.querySelector('.payment-members-confirm');

    function validate(list) {
      if (list.length > sale.people) throw Error(`Hay ${list.length} nombres para ${sale.people} lugares. Quitá los que sobren o ampliá la cantidad en Editar ficha.`);
      const keys = new Set();
      for (const {name} of list) {
        if (!clean(name) || clean(name).length > 160) throw Error('Revisá los nombres. Cada uno debe tener de 1 a 160 caracteres.');
        if (keys.has(key(name))) throw Error(`Se repite «${clean(name)}». Si son dos personas, agregá una referencia para distinguirlas.`);
        keys.add(key(name));
      }
    }

    function filter() {
      const term = key(search.value);
      let matches = 0;
      for (const row of roster.querySelectorAll('[data-row]')) {
        row.hidden = !key(members[row.dataset.row].name).includes(term);
        if (!row.hidden) matches++;
      }
      box.querySelector('[data-none]').hidden = !term || !!matches;
    }

    function paint() {
      box.querySelector('[data-count]').textContent = `${members.length} de ${sale.people} con nombre`;
      box.querySelector('[data-add-box]').hidden = members.length >= sale.people;
      search.hidden = members.length < 8;
      search.value = '';
      // Saldo e identidad se vinculan por ID. El nombre puede estar a medio editar.
      const draft = members.map(member => ({...member, name: clean(member.name) || '—'}));
      const rows = CoralPlan.balances({...sale, members: draft});
      roster.innerHTML = !members.length ? '' : `<div class="payment-members-columns" aria-hidden="true">
        <span>Nombre y apellido</span><span>Acordado</span><span>Cobrado</span><span>Saldo</span></div>` +
        members.map(({id, name}, i) => {
          const row = rows[i];
          return `<div class="payment-members-row" data-row="${i}">
            <input aria-label="Nombre y apellido del coreuta ${i+1}" maxlength="160" autocomplete="off" value="${esc(name)}">
            ${[['Acordado', row.totalCents], ['Cobrado', row.paidCents], ['Saldo', row.balanceCents]].map(([label, cents]) =>
              `<span><small>${label}</small>${money(cents)}</span>`).join('')}
            ${paid.has(id) ? '<span class="chip green">Con pago</span>' : `<button type="button" class="text-button" data-remove="${i}" aria-label="Quitar coreuta ${i+1}">Quitar</button>`}
          </div>`;
        }).join('');
      filter();
    }

    function appendNames() {
      const lines = names.value.split(/\r?\n/).map(clean).filter(Boolean);
      if (!lines.length) throw Error('Escribí un nombre o pegá la lista antes de agregar.');
      const additions = lines.map(name => ({name, id: Coral.uid()}));
      validate([...members, ...additions]);
      members.push(...additions);
      names.value = '';
      info.textContent = 'Lista actualizada. Guardá los cambios para aplicarlos.';
      paint();
      roster.scrollTop = roster.scrollHeight;
    }

    search.oninput = filter;
    roster.oninput = event => {
      const index = event.target.closest('[data-row]').dataset.row;
      const member = members[index];
      member.name = event.target.value;
      if (paid.has(member.id)) {
        confirm.hidden = !members.some(item => paid.has(item.id) && clean(item.name) !== original.get(item.id));
        confirm.querySelector('input').checked = false;
      }
    };
    roster.onclick = event => {
      const button = event.target.closest('[data-remove]');
      if (!button || paid.has(members[button.dataset.remove].id)) return;
      members.splice(Number(button.dataset.remove), 1);
      info.textContent = 'El lugar queda sin nombre al guardar. La cantidad y el total acordado se conservan.';
      paint();
    };
    box.querySelector('[data-add]').onclick = () => {
      try { appendNames(); }
      catch (error) { info.textContent = error.message; }
    };
    const fromTrip = box.querySelector('[data-import]');
    if (fromTrip) fromTrip.onclick = () => {
      const seen = new Set([...members.map(member => member.name), ...names.value.split('\n')].map(key));
      const newNames = passengers.filter(name => !seen.has(key(name)));
      names.value = [names.value.trim(), ...newNames].filter(Boolean).join('\n');
      info.textContent = newNames.length ? 'Revisá los nombres y quitá los de otros coros antes de agregarlos.' : 'Ya están todos los nombres de esta salida.';
      names.focus();
    };
    if (!sale.people) form.querySelector('button[type="submit"]').disabled = true;
    paint();
  }

  window.CoralMembers = {open};
})();
