/* PDF إلى Word */
(function () {
  'use strict';
  var UI = window.UI, $ = UI.$;

  var file = null, out = { blob: null, name: '' };
  var fileInfo = $('#fileInfo'), runBtn = $('#run'), errorEl = $('#error'), statusEl = $('#status');
  var pageBreaks = $('#pageBreaks');
  var preview = $('#preview'), previewPanel = $('#previewPanel');
  var resultEl = $('#result'), resMeta = $('#resMeta'), downloadBtn = $('#download');
  var prog = UI.progress($('#progress'));

  UI.initDrop({ drop: $('#drop'), input: $('#fileInput'), onFiles: addFiles });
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
      runBtn.disabled = false;
      statusEl.textContent = '';
    } catch (err) {
      file = null; runBtn.disabled = true; fileInfo.textContent = '';
      UI.showError(errorEl, 'ملف «' + f.name + '»: ' + (err.message || err));
    }
  }

  /* يجمع عناصر النص في سطور منطقية */
  function groupLines(items) {
    var rows = [], cur = null;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (typeof it.str !== 'string' || !it.transform) continue;
      var y = it.transform[5], x = it.transform[4];
      if (!cur || Math.abs(cur.y - y) > 2.5) { cur = { y: y, items: [] }; rows.push(cur); }
      cur.items.push({ x: x, s: it.str, w: it.width || 0, fs: Math.abs(it.transform[3]) || Math.abs(it.transform[0]) || 12 });
    }
    rows.sort(function (a, b) { return b.y - a.y; });
    return rows.map(function (row) {
      var joined = row.items.map(function (i) { return i.s; }).join('');
      var rtl = UI.arabicRatio(joined) >= 0.4;
      var sorted = row.items.slice().sort(function (a, b) { return rtl ? b.x - a.x : a.x - b.x; });
      var text = '';
      for (var k = 0; k < sorted.length; k++) {
        var item = sorted[k];
        if (k > 0) {
          var prev = sorted[k - 1];
          var gap = rtl ? (prev.x - (item.x + item.w)) : (item.x - (prev.x + prev.w));
          var fs = Math.max(6, prev.fs || 12);
          var needSpace = !/\s$/.test(text) && !/^\s/.test(item.s) && gap > Math.max(2.2, fs * 0.26);
          if (needSpace) text += ' ';
        }
        text += item.s;
      }
      text = text.replace(/[ \t]+/g, ' ').trim();
      /* بعض ملفات PDF بتخزّن الحروف في صور العرض (presentation forms) — نرجّعها لحروفها الأصلية */
      try { text = text.normalize('NFKC'); } catch (e) {}
      return { text: text, rtl: rtl };
    });
  }

  async function run() {
    if (!file) return;
    UI.hideError(errorEl);
    resultEl.classList.remove('show');
    UI.setBusy(runBtn, true, 'جاري استخراج النص…');
    prog.show(); prog.set(3);
    var pdf = null;
    try {
      pdf = await PDFJS.open(file.bytes);
      var allPages = [];
      for (var p = 1; p <= pdf.numPages; p++) {
        statusEl.textContent = 'بنقرأ الصفحة ' + p + ' من ' + pdf.numPages + '…';
        var page = await pdf.getPage(p);
        var content = await page.getTextContent();
        allPages.push(groupLines(content.items));
        page.cleanup();
        prog.set(3 + Math.round((p / pdf.numPages) * 60));
      }

      var chars = allPages.reduce(function (s, lines) {
        return s + lines.reduce(function (a, l) { return a + l.text.length; }, 0);
      }, 0);
      if (!chars) throw new Error('الملف مفيهوش نص قابل للاستخراج. لو الملف صور (سكانر) محتاج OCR الأول.');

      var flat = allPages.map(function (lines) { return lines.map(function (l) { return l.text; }).filter(Boolean); });
      preview.textContent = flat.map(function (lines, i) {
        return '— صفحة ' + (i + 1) + ' —\n' + lines.join('\n');
      }).join('\n\n').slice(0, 4000);
      previewPanel.hidden = false;

      var docx = window.docx;
      var children = [];
      allPages.forEach(function (lines, idx) {
        if (idx > 0 && pageBreaks.checked) {
          children.push(new docx.Paragraph({ children: [new docx.PageBreak()] }));
        }
        var wrote = 0;
        lines.forEach(function (line) {
          if (!line.text) return;
          children.push(new docx.Paragraph({
            bidirectional: line.rtl,
            alignment: line.rtl ? docx.AlignmentType.RIGHT : docx.AlignmentType.LEFT,
            spacing: { after: 120 },
            children: [new docx.TextRun({ text: line.text, rightToLeft: line.rtl, size: 24, font: 'Arial' })]
          }));
          wrote++;
        });
        if (!wrote) children.push(new docx.Paragraph({ children: [new docx.TextRun({ text: '' })] }));
        prog.set(63 + Math.round(((idx + 1) / allPages.length) * 30));
      });

      var doc = new docx.Document({
        creator: 'أدوات PDF',
        title: UI.baseName(file.name),
        sections: [{ properties: {}, children: children }]
      });
      out.blob = await docx.Packer.toBlob(doc);
      out.name = 'document.docx';
      resMeta.textContent = pdf.numPages + ' صفحة · ' + UI.formatBytes(out.blob.size) + ' · نص قابل للتعديل';
      resultEl.classList.add('show');
      prog.set(100);
      UI.downloadBlob(out.blob, out.name);
      UI.toast('تم إنشاء ملف Word');
      statusEl.textContent = '';
    } catch (err) {
      UI.showError(errorEl, (err.message || String(err)));
    } finally {
      if (pdf) { try { pdf.destroy(); } catch (e) {} }
      UI.setBusy(runBtn, false);
      setTimeout(function () { prog.hide(); }, 600);
    }
  }
})();
