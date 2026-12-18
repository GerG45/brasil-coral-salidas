(function (root) {
  'use strict';

  const escape = text => String(text).replace(/[&<>"']/g, char => (
    {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]
  ));
  const target = 'target="_blank" rel="noopener noreferrer"';
  const invalid = 'Pegá el enlace de un archivo o una carpeta de Google Drive.';

  // Construir el destino con la ruta del archivo evita reenviar parámetros de terceros.
  function destination(value) {
    if (typeof value !== 'string' || !/^https:\/\/(?:drive|docs)\.google\.com\//i.test(value) ||
        /[\s\\]/.test(value) || value.length > 4096) throw Error(invalid);
    const url = new URL(value);
    const params = url.searchParams;
    if ([...params.keys()].some(key => /^(url|continue|redirect.*|next|return.*|dest.*)$/i.test(key))) throw Error(invalid);
    let id, path;
    if (url.hostname === 'drive.google.com') {
      const file = /^\/file\/(?:u\/\d+\/)?d\/([\w-]+)(?:\/(?:view|edit|preview))?\/?$/.exec(url.pathname);
      const folder = /^\/drive\/(?:u\/\d+\/)?folders\/([\w-]+)\/?$/.exec(url.pathname);
      if (file) {
        id = file[1];
        path = '/file/d/' + id + '/view';
      } else if (folder) {
        id = folder[1];
        path = '/drive/folders/' + id;
      } else if (url.pathname === '/open' && params.getAll('id').length === 1) {
        id = params.get('id');
        path = '/open?id=' + id;
      }
    } else {
      const doc = /^\/(document|spreadsheets|presentation|drawings|forms)\/(?:u\/\d+\/)?d\/([\w-]+)(?:\/(?:edit|view|preview))?\/?$/.exec(url.pathname);
      if (doc) {
        id = doc[2];
        path = '/' + doc[1] + '/d/' + id + '/edit';
      }
    }
    if (!id || !/^[\w-]+$/.test(id)) throw Error(invalid);
    const safe = new URL(path, url.origin);
    const key = params.get('resourcekey');
    if (key && /^[\w-]+$/.test(key)) safe.searchParams.set('resourcekey', key);
    const gid = params.get('gid') || new URLSearchParams(url.hash.slice(1)).get('gid');
    if (gid && /^\d+$/.test(gid) && path.startsWith('/spreadsheets/')) safe.hash = 'gid=' + gid;
    return {id, url: safe.href};
  }

  function normalize(receipts = []) {
    if (!Array.isArray(receipts)) throw Error('Revisá los comprobantes de este pago.');
    const seen = new Set();
    return Array.from(receipts, (receipt, i) => {
      const label = receipt?.label === undefined ? '' : receipt.label;
      if (typeof label !== 'string' || label.length > 120) throw Error('El nombre del comprobante admite hasta 120 caracteres.');
      let file;
      try { file = destination(receipt?.url); }
      catch { throw Error('Comprobante ' + (i + 1) + ' inválido. ' + invalid); }
      if (seen.has(file.id)) throw Error('El comprobante ' + (i + 1) + ' ya figura en este pago.');
      seen.add(file.id);
      return {url: file.url, label: label.trim()};
    });
  }

  function validate(receipts) {
    normalize(receipts);
    return receipts;
  }

  function links(receipts) {
    const files = normalize(receipts);
    if (!files.length) return '';
    return '<span class="receipt-links">' + files.map(({url, label}, i) =>
      '<a href="' + escape(url) + '" ' + target + '>' + escape(label || 'Comprobante ' + (i + 1)) +
      ' <span aria-hidden="true">↗</span></a>').join('') + '</span>';
  }

  function fields() {
    return '<section class="receipt-editor span2" aria-label="Comprobantes del pago">' +
      '<div class="receipt-head"><strong>Comprobantes</strong>' +
      '<a href="https://drive.google.com/drive/my-drive" ' + target + '>Abrir Drive ↗</a></div>' +
      '<p>Subí los archivos a Drive y copiá los enlaces. Dejá el acceso general en «Restringido» y compartilos solo con tu equipo.</p>' +
      '<div data-receipt-list></div>' +
      '<div class="receipt-add"><textarea data-receipt-urls aria-label="Enlaces de Drive" rows="2" spellcheck="false" autocapitalize="none" placeholder="Pegá uno o varios enlaces de Drive, uno por línea"></textarea>' +
      '<button type="button" class="secondary" data-receipt-add>Agregar enlaces</button></div>' +
      '<p data-receipt-info role="status"></p></section>';
  }

  function mount(form, receipts) {
    const box = form.querySelector('.receipt-editor');
    const list = box.querySelector('[data-receipt-list]');
    const input = box.querySelector('[data-receipt-urls]');
    const info = box.querySelector('[data-receipt-info]');
    let files = normalize(receipts);
    function render() {
      list.innerHTML = files.map(({url, label}, i) =>
        '<div class="receipt-row"><a href="' + escape(url) + '" ' + target + '>Ver ' + (i+1) + ' ↗</a>' +
        '<input type="text" autocomplete="off" maxlength="120" data-receipt-label="' + i +
        '" aria-label="Nombre del comprobante ' + (i+1) + '" placeholder="Nombre opcional" value="' + escape(label) + '">' +
        '<button type="button" class="text-button" data-receipt-remove="' + i +
        '" aria-label="Quitar comprobante ' + (i+1) + '">Quitar</button></div>'
      ).join('');
    }
    function append() {
      const text = input.value.trim();
      if (!text) throw Error('Pegá los enlaces antes de agregarlos.');
      const additions = text.split(/\s+/).map(url => ({url, label:''}));
      files = normalize(files.concat(additions));
      input.value = '';
      render();
      list.scrollTop = list.scrollHeight;
      info.textContent = files.length === 1 ? '1 comprobante vinculado al guardar.' : files.length + ' comprobantes vinculados al guardar.';
    }
    list.oninput = event => {
      const index = event.target.dataset.receiptLabel;
      if (index !== undefined) files[index].label = event.target.value;
    };
    list.onclick = event => {
      const index = event.target.closest('[data-receipt-remove]')?.dataset.receiptRemove;
      if (index === undefined) return;
      files.splice(Number(index), 1);
      render();
      info.textContent = 'Al guardar se quitará el enlace. El archivo seguirá en Drive.';
      input.focus();
    };
    input.oninput = () => { info.textContent = ''; };
    box.querySelector('[data-receipt-add]').onclick = () => {
      try { append(); }
      catch (error) { info.textContent = error.message; input.focus(); }
    };
    render();
    return () => {
      if (input.value.trim()) append();
      return normalize(files);
    };
  }

  const api = {validate, fields, mount, links};
  if (typeof module !== 'undefined') module.exports = api;
  else root.CoralReceipts = api;
})(globalThis);
