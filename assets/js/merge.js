/* دمج ملفات PDF */
(function () {
  'use strict';
  var UI = window.UI, $ = UI.$;

  var items = [], seq = 0, out = { blob: null, name: '' };
  var fileList = $('#fileList'), statusEl = $('#status'), runBtn = $('#run'), clearBtn = $('#clear');
  var errorEl = $('#error'), resultEl = $('#result'), resMeta = $('#resMeta'), downloadBtn = $('#download');
  var prog = UI.progress($('#progress'));

  UI.initDrop({ drop: $('#drop'), input: $('#fileInput'), onFiles: addFiles });
  runBtn.addEventListener('click', run);
  clearBtn.addEventListener('click', function () { items = []; resultEl.classList.remove('show'); render(); });
  downloadBtn.addEventListener('click', function () { if (out.blob) UI.downloadBlob(out.blob, out.name); });

  fileList.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn) return;
    var i = parseInt(btn.getAttribute('data-idx'), 10);
    var act = btn.getAttribute('data-act');
    if (act === 'up' && i > 0) { var t = items[i - 1]; items[i - 1] = items[i]; items[i] = t; }
    if (act === 'down' && i < items.length - 1) { var u = items[i + 1]; items[i + 1] = items[i]; items[i] = u; }
    if (act === 'del') items.splice(i, 1);
    render();
  });

  function icon(paths) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon-btn';
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
    return b;
  }

  function render() {
    fileList.textContent = '';
    items.forEach(function (it, i) {
      var row = document.createElement('div');
      row.className = 'file-item';

      var main = document.createElement('div');
      main.className = 'fi-main';
      var name = document.createElement('span');
      name.className = 'fi-name';
      name.textContent = '(' + (i + 1) + ') ' + it.name;
      var meta = document.createElement('span');
      meta.className = 'fi-meta';
      meta.textContent = it.pages + ' صفحة · ' + UI.formatBytes(it.bytes.byteLength);
      main.appendChild(name); main.appendChild(meta);

      var up = icon('<path d="m6 14 6-6 6 6"/>'); up.setAttribute('data-act', 'up'); up.setAttribute('data-idx', i);
      up.disabled = i === 0; up.title = 'لأعلى'; up.setAttribute('aria-label', 'حرّك لأعلى');
      var down = icon('<path d="m6 10 6 6 6-6"/>'); down.setAttribute('data-act', 'down'); down.setAttribute('data-idx', i);
      down.disabled = i === items.length - 1; down.title = 'لأسفل'; down.setAttribute('aria-label', 'حرّك لأسفل');
      var del = icon('<path d="M4 7h16M9 7V5h6v2M6 7l1 12h10l1-12"/>'); del.className = 'icon-btn danger';
      del.setAttribute('data-act', 'del'); del.setAttribute('data-idx', i); del.title = 'حذف من القائمة'; del.setAttribute('aria-label', 'حذف');

      row.appendChild(main); row.appendChild(up); row.appendChild(down); row.appendChild(del);
      fileList.appendChild(row);
    });

    var totalPages = items.reduce(function (s, it) { return s + it.pages; }, 0);
    var totalSize = items.reduce(function (s, it) { return s + it.bytes.byteLength; }, 0);
    statusEl.textContent = items.length
      ? items.length + ' ملف · ' + totalPages + ' صفحة · ' + UI.formatBytes(totalSize)
      : 'مفيش ملفات لسه.';
    runBtn.disabled = items.length === 0;
    clearBtn.disabled = items.length === 0;
  }

  async function addFiles(files) {
    UI.hideError(errorEl);
    var pdfs = files.filter(UI.isPdfFile);
    if (pdfs.length !== files.length) {
      UI.toast('تم تجاهل ' + (files.length - pdfs.length) + ' ملف مش PDF');
    }
    if (!pdfs.length) { UI.showError(errorEl, 'اختار ملفات PDF بس.'); return; }
    for (var i = 0; i < pdfs.length; i++) {
      var f = pdfs[i];
      try {
        var bytes = await UI.readArrayBuffer(f);
        var doc = await UI.openPdf(bytes);
        items.push({ name: f.name, bytes: bytes, pages: doc.getPageCount() });
      } catch (err) {
        UI.showError(errorEl, 'ملف «' + f.name + '»: ' + err.message);
      }
    }
    render();
  }

  async function run() {
    UI.hideError(errorEl);
    resultEl.classList.remove('show');
    UI.setBusy(runBtn, true, 'جاري الدمج…');
    prog.show(); prog.set(5);
    try {
      var merged = await PDFLib.PDFDocument.create();
      for (var i = 0; i < items.length; i++) {
        var src = await UI.openPdf(items[i].bytes);
        var pages = await merged.copyPages(src, src.getPageIndices());
        pages.forEach(function (p) { merged.addPage(p); });
        prog.set(Math.round(((i + 1) / items.length) * 85));
      }
      var bytesOut = await merged.save({ useObjectStreams: true });
      prog.set(100);
      out.blob = new Blob([bytesOut], { type: 'application/pdf' });
      out.name = 'merged.pdf';
      resMeta.textContent = merged.getPageCount() + ' صفحة · ' + UI.formatBytes(out.blob.size) + ' · من ' + items.length + ' ملف';
      resultEl.classList.add('show');
      UI.downloadBlob(out.blob, out.name);
      UI.toast('تم الدمج وحمّلنا الملف');
    } catch (err) {
      UI.showError(errorEl, 'حصلت مشكلة أثناء الدمج: ' + (err.message || err));
    } finally {
      UI.setBusy(runBtn, false);
      setTimeout(function () { prog.hide(); }, 600);
    }
  }

  render();
})();
