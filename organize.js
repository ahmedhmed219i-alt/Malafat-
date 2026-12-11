/* تدوير وترتيب الصفحات */
(function () {
  'use strict';
  var UI = window.UI, $ = UI.$;

  var file = null, pages = [], out = { blob: null, name: '' };
  var fileInfo = $('#fileInfo'), runBtn = $('#run'), errorEl = $('#error'), statusEl = $('#status');
  var toolbar = $('#toolbar'), grid = $('#grid');
  var resultEl = $('#result'), resMeta = $('#resMeta'), downloadBtn = $('#download');
  var prog = UI.progress($('#progress'));

  UI.initDrop({ drop: $('#drop'), input: $('#fileInput'), onFiles: addFiles });
  runBtn.addEventListener('click', run);
  downloadBtn.addEventListener('click', function () { if (out.blob) UI.downloadBlob(out.blob, out.name); });
  $('#rotateAllRight').addEventListener('click', function () { rotateAll(90); });
  $('#rotateAllLeft').addEventListener('click', function () { rotateAll(-90); });
  $('#reset').addEventListener('click', function () {
    pages.forEach(function (p) { p.rot = 0; p.del = false; });
    render();
  });

  function rotateAll(deg) {
    pages.forEach(function (p) { if (!p.del) p.rot = ((p.rot + deg) % 360 + 360) % 360; });
    render();
  }

  function icon(paths, cls) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon-btn' + (cls ? ' ' + cls : '');
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
    return b;
  }

  async function addFiles(files) {
    UI.hideError(errorEl);
    resultEl.classList.remove('show');
    var f = files[0];
    if (!f || !UI.isPdfFile(f)) { UI.showError(errorEl, 'اختار ملف PDF.'); return; }
    try {
      var bytes = await UI.readArrayBuffer(f);
      var pdf = await PDFJS.open(bytes);
      file = { name: f.name, bytes: bytes, pages: pdf.numPages };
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

      pages = [];
      for (var i = 0; i < pdf.numPages; i++) pages.push({ idx: i, rot: 0, del: false });
      render();
      toolbar.hidden = false;
      runBtn.disabled = false;

      grid.textContent = '';
      for (var p = 0; p < pdf.numPages; p++) {
        statusEl.textContent = 'بنجهّز الصفحات… ' + (p + 1) + ' من ' + pdf.numPages;
        var page = await pdf.getPage(p + 1);
        var vp = page.getViewport({ scale: 0.3 });
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(vp.width));
        canvas.height = Math.max(1, Math.floor(vp.height));
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        page.cleanup();
        pages[p].canvas = canvas;
        grid.appendChild(makeCard(pages[p], p));
      }
      statusEl.textContent = pdf.numPages + ' صفحة — حرّك أو لفّ أي صفحة، وبعدين احفظ.';
      pdf.destroy();
      applyRotationStyles();
    } catch (err) {
      file = null; pages = []; runBtn.disabled = true; grid.textContent = '';
      UI.showError(errorEl, 'ملف «' + f.name + '»: ' + (err.message || err));
    }
  }

  function makeCard(pg, pos) {
    var card = document.createElement('div');
    card.className = 'thumb';
    card.setAttribute('data-pos', String(pos));
    var frame = document.createElement('div');
    frame.className = 'frame';
    frame.appendChild(pg.canvas);
    var cap = document.createElement('div');
    cap.className = 'cap';
    var badge = document.createElement('span');
    badge.className = 'page-num';
    badge.textContent = String(pos + 1);
    cap.appendChild(badge);
    var row = document.createElement('div');
    row.className = 'row';
    var rl = icon('<path d="M9 14 4 9l5-5"/><path d="M4 9h9a6 6 0 0 1 0 12H8"/>');
    rl.setAttribute('data-act', 'rl'); rl.title = 'لفّ يمين';
    var rr = icon('<path d="m15 14 5-5-5-5"/><path d="M20 9h-9a6 6 0 0 0 0 12h5"/>');
    rr.setAttribute('data-act', 'rr'); rr.title = 'لفّ شمال';
    var prev = icon('<path d="m14 6-6 6 6 6"/>'); prev.setAttribute('data-act', 'prev'); prev.title = 'حرّك لقدام';
    var next = icon('<path d="m10 6 6 6-6 6"/>'); next.setAttribute('data-act', 'next'); next.title = 'حرّك لورا';
    var del = icon('<path d="M4 7h16M9 7V5h6v2M6 7l1 12h10l1-12"/>', 'danger');
    del.setAttribute('data-act', 'del'); del.title = 'احذف الصفحة';
    row.appendChild(rl); row.appendChild(rr); row.appendChild(prev); row.appendChild(next); row.appendChild(del);
    card.appendChild(frame); card.appendChild(cap); card.appendChild(row);
    return card;
  }

  grid.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn) return;
    var card = btn.closest('.thumb');
    var pos = parseInt(card.getAttribute('data-pos'), 10);
    var act = btn.getAttribute('data-act');
    var pg = pages[pos];
    if (act === 'rl') pg.rot = ((pg.rot - 90) % 360 + 360) % 360;
    if (act === 'rr') pg.rot = ((pg.rot + 90) % 360 + 360) % 360;
    if (act === 'del') { pg.del = !pg.del; card.classList.toggle('is-del', pg.del); }
    if (act === 'prev' && pos > 0) { var a = pages[pos - 1]; pages[pos - 1] = pg; pages[pos] = a; return render(); }
    if (act === 'next' && pos < pages.length - 1) { var b = pages[pos + 1]; pages[pos + 1] = pg; pages[pos] = b; return render(); }
    applyRotationStyles();
  });

  function applyRotationStyles() {
    Array.prototype.forEach.call(grid.children, function (card, i) {
      var pg = pages[i];
      if (!pg) return;
      var canvas = card.querySelector('canvas');
      var scale = (pg.rot % 180 === 0) ? 1 : 0.68;
      canvas.style.transform = 'rotate(' + pg.rot + 'deg) scale(' + scale + ')';
      card.classList.toggle('is-del', !!pg.del);
      card.querySelector('.page-num').textContent = String(i + 1);
    });
  }

  function render() {
    grid.textContent = '';
    pages.forEach(function (pg, i) {
      if (!pg.canvas) return;
      var card = makeCard(pg, i);
      if (pg.del) card.classList.add('is-del');
      grid.appendChild(card);
    });
    applyRotationStyles();
    var kept = pages.filter(function (p) { return !p.del; }).length;
    if (file) statusEl.textContent = kept + ' صفحة في الملف الجديد من أصل ' + pages.length;
  }

  async function run() {
    if (!file) return;
    var keep = pages.filter(function (p) { return !p.del; });
    if (!keep.length) { UI.showError(errorEl, 'لازم تسيب صفحة واحدة على الأقل.'); return; }
    UI.hideError(errorEl);
    resultEl.classList.remove('show');
    UI.setBusy(runBtn, true, 'جاري الحفظ…');
    prog.show(); prog.set(6);
    try {
      var src = await UI.openPdf(file.bytes);
      var doc = await PDFLib.PDFDocument.create();
      for (var i = 0; i < keep.length; i++) {
        var cp = await doc.copyPages(src, [keep[i].idx]);
        var page = cp[0];
        var orig = page.getRotation().angle || 0;
        page.setRotation(PDFLib.degrees(((orig + keep[i].rot) % 360 + 360) % 360));
        doc.addPage(page);
        prog.set(6 + Math.round(((i + 1) / keep.length) * 88));
      }
      var bytesOut = await doc.save({ useObjectStreams: true });
      out.blob = new Blob([bytesOut], { type: 'application/pdf' });
      out.name = 'organized.pdf';
      resMeta.textContent = keep.length + ' صفحة · ' + UI.formatBytes(out.blob.size);
      resultEl.classList.add('show');
      prog.set(100);
      UI.downloadBlob(out.blob, out.name);
      UI.toast('تم حفظ الملف');
    } catch (err) {
      UI.showError(errorEl, 'حصلت مشكلة: ' + (err.message || err));
    } finally {
      UI.setBusy(runBtn, false);
      setTimeout(function () { prog.hide(); }, 600);
    }
  }
})();
