/* PDF إلى صور */
(function () {
  'use strict';
  var UI = window.UI, $ = UI.$;

  var file = null, out = { blob: null, name: '' };
  var fileInfo = $('#fileInfo'), runBtn = $('#run'), errorEl = $('#error'), statusEl = $('#status');
  var qualitySel = $('#quality'), formatSel = $('#format'), rangeOn = $('#rangeOn');
  var rangeField = $('#rangeField'), rangeInput = $('#range');
  var resultEl = $('#result'), resMeta = $('#resMeta'), downloadBtn = $('#download');
  var thumbsEl = $('#thumbs'), prog = UI.progress($('#progress'));

  UI.initDrop({ drop: $('#drop'), input: $('#fileInput'), onFiles: addFiles });
  rangeOn.addEventListener('change', function () { rangeField.hidden = !rangeOn.checked; });
  runBtn.addEventListener('click', run);
  downloadBtn.addEventListener('click', function () { if (out.blob) UI.downloadBlob(out.blob, out.name); });

  async function addFiles(files) {
    UI.hideError(errorEl);
    resultEl.classList.remove('show');
    var f = files[0];
    if (!f || !UI.isPdfFile(f)) { UI.showError(errorEl, 'اختار ملف PDF.'); return; }
    try {
      var bytes = await UI.readArrayBuffer(f);
      var pdf = await PDFJS.open(bytes);
      file = { name: f.name, bytes: bytes, pages: pdf.numPages };
      pdf.destroy();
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
      rangeInput.value = '1-' + file.pages;
      runBtn.disabled = false;
      statusEl.textContent = '';
    } catch (err) {
      file = null; runBtn.disabled = true; fileInfo.textContent = '';
      UI.showError(errorEl, 'ملف «' + f.name + '»: ' + (err.message || err));
    }
  }

  function clearThumbs() {
    Array.prototype.forEach.call(thumbsEl.querySelectorAll('img'), function (im) {
      if (im.src) URL.revokeObjectURL(im.src);
    });
    thumbsEl.textContent = '';
  }

  function addThumb(blob, pageNo, filename) {
    var card = document.createElement('div');
    card.className = 'thumb';
    var frame = document.createElement('div');
    frame.className = 'frame';
    var img = document.createElement('img');
    img.alt = 'صفحة ' + pageNo;
    img.src = URL.createObjectURL(blob);
    frame.appendChild(img);
    var cap = document.createElement('div');
    cap.className = 'cap';
    var badge = document.createElement('span');
    badge.className = 'page-num';
    badge.textContent = 'صفحة ' + pageNo;
    cap.appendChild(badge);
    var row = document.createElement('div');
    row.className = 'row';
    var a = document.createElement('a');
    a.className = 'icon-btn';
    a.href = img.src;
    a.download = filename;
    a.title = 'تحميل الصفحة';
    a.setAttribute('aria-label', 'تحميل صفحة ' + pageNo);
    a.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v10m0 0-4-4m4 4 4-4"/><path d="M5 18h14"/></svg>';
    row.appendChild(a);
    card.appendChild(frame); card.appendChild(cap); card.appendChild(row);
    thumbsEl.appendChild(card);
  }

  async function run() {
    if (!file) return;
    UI.hideError(errorEl);
    resultEl.classList.remove('show');
    clearThumbs();
    var scale = parseFloat(qualitySel.value) || 2;
    var fmt = formatSel.value;
    var mime = fmt === 'png' ? 'image/png' : 'image/jpeg';
    var ext = fmt === 'png' ? 'png' : 'jpg';
    var pages;
    try {
      pages = rangeOn.checked ? UI.parseRanges(rangeInput.value, file.pages)
        : Array.from({ length: file.pages }, function (_, i) { return i + 1; });
    } catch (e) {
      UI.showError(errorEl, e.message); return;
    }
    UI.setBusy(runBtn, true, 'جاري التحويل…');
    prog.show(); prog.set(3);
    var pdf = null;
    try {
      pdf = await PDFJS.open(file.bytes);
      var zip = new JSZip();
      var base = UI.baseName(file.name);
      var totalBytes = 0;
      for (var k = 0; k < pages.length; k++) {
        var no = pages[k];
        statusEl.textContent = 'بمعالجة الصفحة ' + no + ' (' + (k + 1) + ' من ' + pages.length + ')…';
        var page = await pdf.getPage(no);
        var vp = page.getViewport({ scale: scale });
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(vp.width));
        canvas.height = Math.max(1, Math.floor(vp.height));
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        var blob = await new Promise(function (resolve) {
          canvas.toBlob(resolve, mime, 0.9);
        });
        var fname = 'page-' + UI.pad(no, String(file.pages).length) + '.' + ext;
        zip.file(fname, blob);
        totalBytes += blob.size;
        addThumb(blob, no, fname);
        canvas.width = canvas.height = 0;
        page.cleanup();
        prog.set(3 + Math.round(((k + 1) / pages.length) * 88));
      }
      statusEl.textContent = 'بنجهّز ملف ZIP…';
      out.blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      out.name = 'pages-' + ext + '.zip';
      resMeta.textContent = pages.length + ' صورة ' + ext.toUpperCase() + ' · ' +
        UI.formatBytes(totalBytes) + ' قبل الضغط · ZIP: ' + UI.formatBytes(out.blob.size);
      resultEl.classList.add('show');
      prog.set(100);
      UI.downloadBlob(out.blob, out.name);
      UI.toast('تم تحويل ' + pages.length + ' صفحة');
      statusEl.textContent = '';
    } catch (err) {
      UI.showError(errorEl, 'حصلت مشكلة أثناء التحويل: ' + (err.message || err));
    } finally {
      if (pdf) { try { pdf.destroy(); } catch (e) {} }
      UI.setBusy(runBtn, false);
      setTimeout(function () { prog.hide(); }, 600);
    }
  }
})();
