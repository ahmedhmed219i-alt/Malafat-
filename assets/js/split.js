/* تقسيم ملف PDF */
(function () {
  'use strict';
  var UI = window.UI, $ = UI.$;

  var file = null, out = { blob: null, name: '' };
  var fileInfo = $('#fileInfo'), runBtn = $('#run'), errorEl = $('#error');
  var rangeField = $('#rangeField'), rangeInput = $('#range');
  var resultEl = $('#result'), resMeta = $('#resMeta'), downloadBtn = $('#download');
  var prog = UI.progress($('#progress'));

  UI.initDrop({ drop: $('#drop'), input: $('#fileInput'), onFiles: addFiles });
  Array.prototype.forEach.call(document.querySelectorAll('input[name=mode]'), function (r) {
    r.addEventListener('change', function () {
      rangeField.hidden = currentMode() !== 'range';
    });
  });
  runBtn.addEventListener('click', run);
  downloadBtn.addEventListener('click', function () { if (out.blob) UI.downloadBlob(out.blob, out.name); });

  function currentMode() {
    var r = document.querySelector('input[name=mode]:checked');
    return r ? r.value : 'range';
  }

  async function addFiles(files) {
    UI.hideError(errorEl);
    resultEl.classList.remove('show');
    var f = files[0];
    if (!f || !UI.isPdfFile(f)) { UI.showError(errorEl, 'اختار ملف PDF.'); return; }
    try {
      var bytes = await UI.readArrayBuffer(f);
      var doc = await UI.openPdf(bytes);
      file = { name: f.name, bytes: bytes, pages: doc.getPageCount() };
      fileInfo.textContent = '';
      var row = document.createElement('div');
      row.className = 'file-item';
      var main = document.createElement('div');
      main.className = 'fi-main';
      var n = document.createElement('span'); n.className = 'fi-name'; n.textContent = file.name;
      var m = document.createElement('span'); m.className = 'fi-meta';
      m.textContent = file.pages + ' صفحة · ' + UI.formatBytes(bytes.byteLength);
      main.appendChild(n); main.appendChild(m); row.appendChild(main);
      fileInfo.appendChild(row);
      rangeInput.value = '1-' + Math.min(2, file.pages);
      runBtn.disabled = false;
    } catch (err) {
      file = null; runBtn.disabled = true; fileInfo.textContent = '';
      UI.showError(errorEl, 'ملف «' + f.name + '»: ' + err.message);
    }
  }

  async function run() {
    if (!file) return;
    UI.hideError(errorEl);
    resultEl.classList.remove('show');
    var mode = currentMode();
    UI.setBusy(runBtn, true, 'جاري التقسيم…');
    prog.show(); prog.set(5);
    try {
      var src = await UI.openPdf(file.bytes);
      var base = UI.baseName(file.name);
      if (mode === 'range') {
        var pages = UI.parseRanges(rangeInput.value, file.pages);
        var doc = await PDFLib.PDFDocument.create();
        var copied = await doc.copyPages(src, pages.map(function (p) { return p - 1; }));
        copied.forEach(function (p) { doc.addPage(p); });
        prog.set(80);
        var bytesOut = await doc.save({ useObjectStreams: true });
        out.blob = new Blob([bytesOut], { type: 'application/pdf' });
        out.name = 'split-' + pages[0] + '-' + pages[pages.length - 1] + '.pdf';
        resMeta.textContent = pages.length + ' صفحة · ' + UI.formatBytes(out.blob.size);
      } else {
        var zip = new JSZip();
        for (var i = 0; i < file.pages; i++) {
          var d = await PDFLib.PDFDocument.create();
          var cp = await d.copyPages(src, [i]);
          d.addPage(cp[0]);
          var b = await d.save({ useObjectStreams: true });
          zip.file('page-' + UI.pad(i + 1) + '.pdf', b);
          prog.set(5 + Math.round(((i + 1) / file.pages) * 85));
        }
        out.blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
        out.name = 'split-pages.zip';
        resMeta.textContent = file.pages + ' ملف PDF في ZIP · ' + UI.formatBytes(out.blob.size);
      }
      prog.set(100);
      resultEl.classList.add('show');
      UI.downloadBlob(out.blob, out.name);
      UI.toast('تم التقسيم');
    } catch (err) {
      UI.showError(errorEl, err.message || String(err));
    } finally {
      UI.setBusy(runBtn, false);
      setTimeout(function () { prog.hide(); }, 600);
    }
  }
})();
