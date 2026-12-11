/* أرقام صفحات + علامة مائية */
(function () {
  'use strict';
  var UI = window.UI, $ = UI.$;

  var file = null, out = { blob: null, name: '' };
  var fileInfo = $('#fileInfo'), runBtn = $('#run'), errorEl = $('#error');
  var numEnabled = $('#numEnabled'), numFormat = $('#numFormat'), numCustom = $('#numCustom');
  var numCustomField = $('#numCustomField'), numPos = $('#numPos'), numStart = $('#numStart');
  var numSize = $('#numSize'), numColor = $('#numColor');
  var wmEnabled = $('#wmEnabled'), wmText = $('#wmText'), wmSize = $('#wmSize');
  var wmOpacity = $('#wmOpacity'), wmOpacityOut = $('#wmOpacityOut'), wmColor = $('#wmColor'), wmDiagonal = $('#wmDiagonal');
  var resultEl = $('#result'), resMeta = $('#resMeta'), downloadBtn = $('#download');
  var prog = UI.progress($('#progress'));

  var FONT_STACK = '"IBM Plex Sans Arabic",system-ui,-apple-system,"Segoe UI",Tahoma,"Noto Naskh Arabic","Noto Sans Arabic",Arial,sans-serif';

  UI.initDrop({ drop: $('#drop'), input: $('#fileInput'), onFiles: addFiles });
  runBtn.addEventListener('click', run);
  downloadBtn.addEventListener('click', function () { if (out.blob) UI.downloadBlob(out.blob, out.name); });
  numFormat.addEventListener('change', function () { numCustomField.hidden = numFormat.value !== 'custom'; });
  wmOpacity.addEventListener('input', function () { wmOpacityOut.textContent = wmOpacity.value + '%'; });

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
      runBtn.disabled = false;
    } catch (err) {
      file = null; runBtn.disabled = true; fileInfo.textContent = '';
      UI.showError(errorEl, 'ملف «' + f.name + '»: ' + err.message);
    }
  }

  function makeText(text, sizePt, color, scale) {
    scale = scale || 4;
    var px = Math.max(8, sizePt * scale);
    var font = '600 ' + px + 'px ' + FONT_STACK;
    var meas = document.createElement('canvas').getContext('2d');
    meas.font = font;
    var m = meas.measureText(text);
    var pad = Math.ceil(px * 0.14);
    var w = Math.max(1, Math.ceil(m.width) + pad * 2);
    var h = Math.max(1, Math.ceil(px * 1.32));
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d');
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (/[\u0600-\u06FF]/.test(text)) ctx.direction = 'rtl';
    ctx.fillText(text, w / 2, h / 2 + px * 0.03);
    return { canvas: c, w: w / scale, h: h / scale };
  }

  /* يحسب مكان الصورة مع مراعاة دوران الصفحة نفسها */
  function place(page, img, o) {
    var r = ((page.getRotation().angle % 360) + 360) % 360;
    var size = page.getSize();
    var W = size.width, H = size.height;
    var visW = (r % 180 === 0) ? W : H;
    var visH = (r % 180 === 0) ? H : W;
    var px, py;
    if (r === 90) { px = W - o.cy; py = o.cx; }
    else if (r === 180) { px = W - o.cx; py = H - o.cy; }
    else if (r === 270) { px = o.cy; py = H - o.cx; }
    else { px = o.cx; py = o.cy; }
    var theta = r + (o.extra || 0);
    var rad = theta * Math.PI / 180;
    var dx = Math.cos(rad) * (o.w / 2) - Math.sin(rad) * (o.h / 2);
    var dy = Math.sin(rad) * (o.w / 2) + Math.cos(rad) * (o.h / 2);
    page.drawImage(img, {
      x: px - dx, y: py - dy, width: o.w, height: o.h,
      rotate: PDFLib.degrees(theta), opacity: o.opacity
    });
    return { visW: visW, visH: visH };
  }

  function numberText(n, total, start) {
    var shown = n + start - 1;
    var last = total + start - 1;
    var f = numFormat.value;
    if (f === 'n') return String(shown);
    if (f === 'page-n') return 'صفحة ' + shown;
    if (f === 'page-n-of-t') return 'صفحة ' + shown + ' من ' + last;
    var custom = numCustom.value || '{n}';
    return custom.replace(/\{n\}/g, shown).replace(/\{total\}/g, last);
  }

  async function run() {
    if (!file) return;
    if (!numEnabled.checked && !(wmEnabled.checked && wmText.value.trim())) {
      UI.showError(errorEl, 'فعّل الترقيم أو اكتب نص العلامة المائية الأول.'); return;
    }
    UI.hideError(errorEl);
    resultEl.classList.remove('show');
    UI.setBusy(runBtn, true, 'جاري التطبيق…');
    prog.show(); prog.set(4);
    try {
      var doc = await UI.openPdf(file.bytes);
      var pages = doc.getPages();
      var total = pages.length;
      var start = parseInt(numStart.value, 10);
      if (isNaN(start) || start < 0) start = 1;
      var sizeNum = parseFloat(numSize.value) || 11;
      var margin = 24;
      var rgb = hexToRgb(numColor.value);

      var wmImg = null, wmMeta = null;
      if (wmEnabled.checked && wmText.value.trim()) {
        var wm = makeText(wmText.value.trim(), parseFloat(wmSize.value) || 48, hexToRgb(wmColor.value).css, 4);
        wmImg = await doc.embedPng(wm.canvas.toDataURL('image/png'));
        wmMeta = wm;
      }

      for (var i = 0; i < total; i++) {
        var page = pages[i];
        var r = ((page.getRotation().angle % 360) + 360) % 360;
        var sz = page.getSize();
        var visW = (r % 180 === 0) ? sz.width : sz.height;
        var visH = (r % 180 === 0) ? sz.height : sz.width;

        if (numEnabled.checked) {
          var t = makeText(numberText(i + 1, total, start), sizeNum, rgb.css, 4);
          var img = await doc.embedPng(t.canvas.toDataURL('image/png'));
          var cx, cy;
          var pos = numPos.value;
          cx = visW / 2; cy = margin + t.h / 2;
          if (pos === 'bl') cx = margin + t.w / 2;
          if (pos === 'br') cx = visW - margin - t.w / 2;
          if (pos === 'tc' || pos === 'tl' || pos === 'tr') cy = visH - margin - t.h / 2;
          if (pos === 'tl') cx = margin + t.w / 2;
          if (pos === 'tr') cx = visW - margin - t.w / 2;
          place(page, img, { cx: cx, cy: cy, w: t.w, h: t.h, extra: 0 });
        }

        if (wmImg) {
          var extra = wmDiagonal.checked ? 45 : 0;
          place(page, wmImg, {
            cx: visW / 2, cy: visH / 2, w: wmMeta.w, h: wmMeta.h,
            extra: extra, opacity: (parseInt(wmOpacity.value, 10) || 15) / 100
          });
        }
        prog.set(4 + Math.round(((i + 1) / total) * 88));
      }

      var bytesOut = await doc.save({ useObjectStreams: true });
      out.blob = new Blob([bytesOut], { type: 'application/pdf' });
      out.name = 'numbered.pdf';
      resMeta.textContent = total + ' صفحة · ' + UI.formatBytes(out.blob.size);
      resultEl.classList.add('show');
      prog.set(100);
      UI.downloadBlob(out.blob, out.name);
      UI.toast('تم تطبيق التعديلات');
    } catch (err) {
      UI.showError(errorEl, 'حصلت مشكلة: ' + (err.message || err));
    } finally {
      UI.setBusy(runBtn, false);
      setTimeout(function () { prog.hide(); }, 600);
    }
  }

  function hexToRgb(hex) {
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '#000000');
    var r = 0, g = 0, b = 0;
    if (m) { r = parseInt(m[1], 16); g = parseInt(m[2], 16); b = parseInt(m[3], 16); }
    return { r: r / 255, g: g / 255, b: b / 255, css: 'rgb(' + r + ',' + g + ',' + b + ')' };
  }
})();
