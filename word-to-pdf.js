/* Word إلى PDF */
(function () {
  'use strict';
  var UI = window.UI, $ = UI.$;

  var file = null, out = { blob: null, name: '' };
  var fileInfo = $('#fileInfo'), runBtn = $('#run'), errorEl = $('#error'), statusEl = $('#status');
  var pageSizeSel = $('#pageSize'), scaleSel = $('#scale');
  var preview = $('#preview'), previewPanel = $('#previewPanel');
  var resultEl = $('#result'), resMeta = $('#resMeta'), downloadBtn = $('#download');
  var prog = UI.progress($('#progress'));

  var MARGIN = 40; /* هامش الصفحة بالبوينت */

  UI.initDrop({ drop: $('#drop'), input: $('#fileInput'), onFiles: addFiles });
  runBtn.addEventListener('click', run);
  downloadBtn.addEventListener('click', function () { if (out.blob) UI.downloadBlob(out.blob, out.name); });

  function sanitize(html) {
    var tpl = document.createElement('template');
    tpl.innerHTML = html;
    Array.prototype.forEach.call(tpl.content.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,button,svg,math'), function (n) { n.remove(); });
    Array.prototype.forEach.call(tpl.content.querySelectorAll('*'), function (n) {
      Array.prototype.slice.call(n.attributes).forEach(function (a) {
        var name = a.name.toLowerCase();
        if (name.indexOf('on') === 0) n.removeAttribute(a.name);
        if ((name === 'href' || name === 'src') && /^\s*javascript:/i.test(a.value)) n.removeAttribute(a.name);
      });
    });
    return tpl.innerHTML;
  }

  function waitImages(root) {
    var imgs = Array.prototype.slice.call(root.querySelectorAll('img'));
    return Promise.all(imgs.map(function (img) {
      if (img.complete) return Promise.resolve();
      return new Promise(function (res) { img.onload = img.onerror = res; });
    }));
  }

  async function addFiles(files) {
    UI.hideError(errorEl);
    resultEl.classList.remove('show');
    var f = files[0];
    if (!f || !/\.docx$/i.test(f.name)) {
      UI.showError(errorEl, 'اختار ملف Word بصيغة .docx (الصيغة القديمة .doc مش مدعومة).');
      return;
    }
    try {
      var bytes = await UI.readArrayBuffer(f);
      file = { name: f.name, bytes: bytes };
      fileInfo.textContent = '';
      var row = document.createElement('div');
      row.className = 'file-item';
      var main = document.createElement('div');
      main.className = 'fi-main';
      var n = document.createElement('span'); n.className = 'fi-name'; n.textContent = file.name;
      var m = document.createElement('span'); m.className = 'fi-meta'; m.textContent = UI.formatBytes(f.size);
      main.appendChild(n); main.appendChild(m); row.appendChild(main);
      fileInfo.appendChild(row);
      statusEl.textContent = 'بنقرأ الملف…';

      var res = await window.mammoth.convertToHtml({ arrayBuffer: bytes });
      var html = sanitize(res.value || '');
      if (!html.trim()) throw new Error('الملف مفيهوش نص واضح.');
      preview.innerHTML = html;
      previewPanel.hidden = false;
      preview.style.width = '794px';
      preview.style.maxWidth = 'none';
      await waitImages(preview);
      runBtn.disabled = false;
      statusEl.textContent = 'الملف جاهز للتحويل. راجع المعاينة وبعدين اضغط تحويل.';
    } catch (err) {
      file = null; runBtn.disabled = true; fileInfo.textContent = '';
      previewPanel.hidden = true;
      statusEl.textContent = '';
      UI.showError(errorEl, 'مش قادر أقرأ الملف: ' + (err.message || err));
    }
  }

  async function run() {
    if (!file) return;
    UI.hideError(errorEl);
    resultEl.classList.remove('show');
    UI.setBusy(runBtn, true, 'جاري التحويل…');
    prog.show(); prog.set(10);
    statusEl.textContent = 'بنجهّز الصفحات…';
    try {
      var h = preview.scrollHeight;
      var wanted = parseInt(scaleSel.value, 10) || 2;
      var scale = Math.min(wanted, 12000 / Math.max(h, 1));
      scale = Math.max(1, Math.round(scale * 100) / 100);

      var canvas = await html2canvas(preview, {
        scale: scale,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        windowWidth: 1200
      });
      prog.set(55);

      var jsPDFCtor = window.jspdf && window.jspdf.jsPDF ? window.jspdf.jsPDF : window.jsPDF;
      var pdf = new jsPDFCtor({
        unit: 'pt',
        format: pageSizeSel.value === 'letter' ? 'letter' : 'a4',
        orientation: 'portrait',
        compress: true
      });
      var pw = pdf.internal.pageSize.getWidth();
      var ph = pdf.internal.pageSize.getHeight();
      var imgW = pw - MARGIN * 2;
      var contentH = ph - MARGIN * 2;
      var pxPerPt = canvas.width / imgW;
      var sliceHpx = Math.floor(contentH * pxPerPt);

      var y = 0, first = true;
      while (y < canvas.height) {
        var sliceH = Math.min(sliceHpx, canvas.height - y);
        var c = document.createElement('canvas');
        c.width = canvas.width;
        c.height = sliceH;
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(canvas, 0, y, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
        if (!first) pdf.addPage();
        pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', MARGIN, MARGIN, imgW, sliceH / pxPerPt);
        y += sliceH;
        first = false;
        prog.set(55 + Math.round((y / canvas.height) * 40));
        await new Promise(function (r) { setTimeout(r, 0); });
      }

      out.blob = pdf.output('blob');
      out.name = 'document.pdf';
      resMeta.textContent = pdf.getNumberOfPages() + ' صفحة · ' + UI.formatBytes(out.blob.size);
      resultEl.classList.add('show');
      prog.set(100);
      UI.downloadBlob(out.blob, out.name);
      UI.toast('تم التحويل إلى PDF');
      statusEl.textContent = '';
    } catch (err) {
      UI.showError(errorEl, 'حصلت مشكلة أثناء التحويل: ' + (err.message || err));
    } finally {
      UI.setBusy(runBtn, false);
      setTimeout(function () { prog.hide(); }, 600);
    }
  }
})();
