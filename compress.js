/* ضغط PDF */
(function () {
  'use strict';
  var UI = window.UI, $ = UI.$;

  var file = null, out = { blob: null, name: '' };
  var fileInfo = $('#fileInfo'), runBtn = $('#run'), errorEl = $('#error'), statusEl = $('#status');
  var strongOpts = $('#strongOpts'), qualitySel = $('#quality');
  var resultEl = $('#result'), resMeta = $('#resMeta'), downloadBtn = $('#download');
  var prog = UI.progress($('#progress'));

  var PRESETS = {
    low:    { dpi: 110, q: 0.55 },
    medium: { dpi: 150, q: 0.72 },
    high:   { dpi: 200, q: 0.85 }
  };

  UI.initDrop({ drop: $('#drop'), input: $('#fileInput'), onFiles: addFiles });
  Array.prototype.forEach.call(document.querySelectorAll('input[name=mode]'), function (r) {
    r.addEventListener('change', function () { strongOpts.hidden = mode() === 'safe'; });
  });
  runBtn.addEventListener('click', run);
  downloadBtn.addEventListener('click', function () { if (out.blob) UI.downloadBlob(out.blob, out.name); });

  function mode() {
    var r = document.querySelector('input[name=mode]:checked');
    return r ? r.value : 'safe';
  }

  async function addFiles(files) {
    UI.hideError(errorEl);
    resultEl.classList.remove('show');
    var f = files[0];
    if (!f || !UI.isPdfFile(f)) { UI.showError(errorEl, 'اختار ملف PDF.'); return; }
    try {
      var bytes = await UI.readArrayBuffer(f);
      var doc = await UI.openPdf(bytes);
      file = { name: f.name, bytes: bytes, pages: doc.getPageCount(), size: bytes.byteLength };
      fileInfo.textContent = '';
      var row = document.createElement('div');
      row.className = 'file-item';
      var main = document.createElement('div');
      main.className = 'fi-main';
      var n = document.createElement('span'); n.className = 'fi-name'; n.textContent = file.name;
      var m = document.createElement('span'); m.className = 'fi-meta';
      m.textContent = file.pages + ' صفحة · ' + UI.formatBytes(file.size);
      main.appendChild(n); main.appendChild(m); row.appendChild(main);
      fileInfo.appendChild(row);
      runBtn.disabled = false;
      statusEl.textContent = '';
    } catch (err) {
      file = null; runBtn.disabled = true; fileInfo.textContent = '';
      UI.showError(errorEl, 'ملف «' + f.name + '»: ' + err.message);
    }
  }

  async function run() {
    if (!file) return;
    UI.hideError(errorEl);
    resultEl.classList.remove('show');
    UI.setBusy(runBtn, true, 'جاري الضغط…');
    prog.show(); prog.set(8);
    try {
      var blob;
      if (mode() === 'safe') {
        var src = await UI.openPdf(file.bytes);
        prog.set(45);
        var bytesOut = await src.save({ useObjectStreams: true, addDefaultPage: false, objectsPerTick: 200 });
        blob = new Blob([bytesOut], { type: 'application/pdf' });
        prog.set(95);
      } else {
        blob = await compressStrong();
      }
      out.blob = blob;
      out.name = 'compressed.pdf';
      var smaller = blob.size < file.size;
      resMeta.textContent = 'قبل: ' + UI.formatBytes(file.size) + ' ← بعد: ' + UI.formatBytes(blob.size) +
        ' · ' + UI.pct(file.size, blob.size) +
        (smaller ? '' : ' — الملف الأصلي أصغر، الأفضل تستخدمه زي ما هو.');
      resultEl.classList.add('show');
      if (smaller) { UI.downloadBlob(out.blob, out.name); UI.toast('تم الضغط'); }
      else { UI.toast('النسخة المضغوطة مش أصغر من الأصل'); }
    } catch (err) {
      UI.showError(errorEl, 'حصلت مشكلة أثناء الضغط: ' + (err.message || err));
    } finally {
      UI.setBusy(runBtn, false);
      setTimeout(function () { prog.hide(); }, 600);
    }
  }

  async function compressStrong() {
    var preset = PRESETS[qualitySel.value] || PRESETS.medium;
    var scale = preset.dpi / 72;
    var pdf = await PDFJS.open(file.bytes);
    var outDoc = await PDFLib.PDFDocument.create();
    var total = pdf.numPages;
    for (var i = 1; i <= total; i++) {
      statusEl.textContent = 'بمعالجة الصفحة ' + i + ' من ' + total + '…';
      var page = await pdf.getPage(i);
      var base = page.getViewport({ scale: 1 });
      var vp = page.getViewport({ scale: scale });
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      var dataUrl = canvas.toDataURL('image/jpeg', preset.q);
      var img = await outDoc.embedJpg(dataUrl);
      var newPage = outDoc.addPage([base.width, base.height]);
      newPage.drawImage(img, { x: 0, y: 0, width: base.width, height: base.height });
      canvas.width = canvas.height = 0;
      page.cleanup();
      prog.set(8 + Math.round((i / total) * 85));
    }
    statusEl.textContent = 'بنجهّز الملف…';
    var bytes = await outDoc.save({ useObjectStreams: true });
    return new Blob([bytes], { type: 'application/pdf' });
  }
})();
