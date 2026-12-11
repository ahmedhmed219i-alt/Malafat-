/* صور إلى PDF */
(function () {
  'use strict';
  var UI = window.UI, $ = UI.$;

  var items = [], out = { blob: null, name: '' };
  var fileList = $('#fileList'), runBtn = $('#run'), clearBtn = $('#clear'), errorEl = $('#error');
  var pageSizeSel = $('#pageSize'), marginSel = $('#margin');
  var resultEl = $('#result'), resMeta = $('#resMeta'), downloadBtn = $('#download');
  var prog = UI.progress($('#progress'));

  var SIZES = { a4: [595.28, 841.89], letter: [612, 792] };

  UI.initDrop({ drop: $('#drop'), input: $('#fileInput'), onFiles: addFiles });
  runBtn.addEventListener('click', run);
  clearBtn.addEventListener('click', function () { items = []; resultEl.classList.remove('show'); render(); });
  downloadBtn.addEventListener('click', function () { if (out.blob) UI.downloadBlob(out.blob, out.name); });

  fileList.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn) return;
    var i = parseInt(btn.getAttribute('data-idx'), 10), act = btn.getAttribute('data-act');
    if (act === 'up' && i > 0) { var t = items[i - 1]; items[i - 1] = items[i]; items[i] = t; }
    if (act === 'down' && i < items.length - 1) { var u = items[i + 1]; items[i + 1] = items[i]; items[i] = u; }
    if (act === 'del') items.splice(i, 1);
    render();
  });

  function icon(paths, cls) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon-btn' + (cls ? ' ' + cls : '');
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
      meta.textContent = it.w + '×' + it.h + ' بكسل · ' + UI.formatBytes(it.size);
      main.appendChild(name); main.appendChild(meta);

      var up = icon('<path d="m6 14 6-6 6 6"/>'); up.setAttribute('data-act', 'up'); up.setAttribute('data-idx', i);
      up.disabled = i === 0; up.setAttribute('aria-label', 'لأعلى');
      var down = icon('<path d="m6 10 6 6 6-6"/>'); down.setAttribute('data-act', 'down'); down.setAttribute('data-idx', i);
      down.disabled = i === items.length - 1; down.setAttribute('aria-label', 'لأسفل');
      var del = icon('<path d="M4 7h16M9 7V5h6v2M6 7l1 12h10l1-12"/>', 'danger');
      del.setAttribute('data-act', 'del'); del.setAttribute('data-idx', i); del.setAttribute('aria-label', 'حذف');

      row.appendChild(main); row.appendChild(up); row.appendChild(down); row.appendChild(del);
      fileList.appendChild(row);
    });
    runBtn.disabled = items.length === 0;
    clearBtn.disabled = items.length === 0;
  }

  /* يقرأ اتجاه الصورة من EXIF (صور الموبايل) */
  function exifOrientation(buffer) {
    var view = new DataView(buffer);
    if (view.byteLength < 4 || view.getUint16(0, false) !== 0xFFD8) return 1;
    var length = view.byteLength, offset = 2;
    while (offset + 4 < length) {
      var marker = view.getUint16(offset, false);
      offset += 2;
      if (marker === 0xFFE1) {
        if (view.getUint32(offset + 2, false) !== 0x45786966) { offset += view.getUint16(offset, false); continue; }
        var tiff = offset + 8;
        var little = view.getUint16(tiff, false) === 0x4949;
        var ifd = view.getUint32(tiff + 4, little);
        var start = tiff + ifd;
        var count = view.getUint16(start, little);
        for (var i = 0; i < count; i++) {
          var entry = start + 2 + i * 12;
          if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little);
        }
        return 1;
      }
      if (marker === 0xFFDA || marker === 0xFFD9) break;
      offset += view.getUint16(offset, false);
    }
    return 1;
  }

  async function bitmapOf(blob) {
    if (window.createImageBitmap) {
      try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch (e) {}
      try { return await createImageBitmap(blob); } catch (e) {}
    }
    return await new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('مش قادر أقرأ الصورة')); };
      img.src = url;
    });
  }

  function canvasToJpegBlob(bmp) {
    var canvas = document.createElement('canvas');
    canvas.width = bmp.width; canvas.height = bmp.height;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0);
    return new Promise(function (resolve) {
      canvas.toBlob(function (b) { resolve(b); }, 'image/jpeg', 0.92);
    });
  }

  async function addFiles(files) {
    UI.hideError(errorEl);
    var ok = files.filter(function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name); });
    if (ok.length !== files.length) UI.toast('تم تجاهل ' + (files.length - ok.length) + ' ملف مش صورة');
    for (var i = 0; i < ok.length; i++) {
      var f = ok[i];
      try {
        var bmp = await bitmapOf(f);
        var isJpeg = /jpe?g$/i.test(f.name) || f.type === 'image/jpeg';
        var isPng = /png$/i.test(f.name) || f.type === 'image/png';
        var bytes = await UI.readArrayBuffer(f);
        var needsRedraw = !isPng && (!isJpeg || exifOrientation(bytes) !== 1);
        items.push({
          name: f.name, size: f.size, w: bmp.width, h: bmp.height,
          blob: f, bytes: bytes, isJpeg: isJpeg, isPng: isPng, needsRedraw: needsRedraw
        });
        if (bmp.close) bmp.close();
      } catch (err) {
        UI.showError(errorEl, 'صورة «' + f.name + '»: ' + (err.message || err));
      }
    }
    render();
  }

  async function run() {
    if (!items.length) return;
    UI.hideError(errorEl);
    resultEl.classList.remove('show');
    UI.setBusy(runBtn, true, 'جاري التحويل…');
    prog.show(); prog.set(4);
    try {
      var doc = await PDFLib.PDFDocument.create();
      var margin = parseInt(marginSel.value, 10) || 0;
      var sizeKey = pageSizeSel.value;
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var bmp = await bitmapOf(it.blob);
        var img;
        if (it.isPng && !it.needsRedraw) {
          img = await doc.embedPng(it.bytes);
        } else if (it.isJpeg && !it.needsRedraw) {
          img = await doc.embedJpg(it.bytes);
        } else {
          var jpegBlob = await canvasToJpegBlob(bmp);
          img = await doc.embedJpg(await UI.readArrayBuffer(jpegBlob));
        }
        var pw, ph;
        if (sizeKey === 'auto') {
          var maxSide = 841.89;
          var k = maxSide / Math.max(bmp.width, bmp.height);
          pw = bmp.width * k; ph = bmp.height * k;
        } else {
          var base = SIZES[sizeKey] || SIZES.a4;
          if (bmp.width > bmp.height) { pw = base[1]; ph = base[0]; } else { pw = base[0]; ph = base[1]; }
        }
        var page = doc.addPage([pw, ph]);
        var availW = Math.max(10, pw - margin * 2), availH = Math.max(10, ph - margin * 2);
        var s = Math.min(availW / bmp.width, availH / bmp.height);
        var w = bmp.width * s, h = bmp.height * s;
        page.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
        if (bmp.close) bmp.close();
        prog.set(4 + Math.round(((i + 1) / items.length) * 85));
      }
      var bytesOut = await doc.save({ useObjectStreams: true });
      out.blob = new Blob([bytesOut], { type: 'application/pdf' });
      out.name = 'images.pdf';
      resMeta.textContent = items.length + ' صورة · ' + doc.getPageCount() + ' صفحة · ' + UI.formatBytes(out.blob.size);
      resultEl.classList.add('show');
      prog.set(100);
      UI.downloadBlob(out.blob, out.name);
      UI.toast('تم إنشاء ملف PDF');
    } catch (err) {
      UI.showError(errorEl, 'حصلت مشكلة: ' + (err.message || err));
    } finally {
      UI.setBusy(runBtn, false);
      setTimeout(function () { prog.hide(); }, 600);
    }
  }

  render();
})();
