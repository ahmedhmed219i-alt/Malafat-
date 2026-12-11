/* أدوات PDF — أدوات مساعدة مشتركة بين كل الصفحات */
(function () {
  'use strict';

  var CFG = window.SITE_CONFIG || {};

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ---------- وحدات القياس ---------- */
  function formatBytes(n) {
    if (n === 0 || n === undefined || n === null) return '0 بايت';
    if (n < 1024) return n + ' بايت';
    var kb = n / 1024;
    if (kb < 1024) return (kb < 10 ? kb.toFixed(1) : Math.round(kb)) + ' كيلوبايت';
    var mb = kb / 1024;
    return mb.toFixed(mb < 10 ? 2 : 1) + ' ميجابايت';
  }

  function pct(before, after) {
    if (!before) return '';
    var d = Math.round((1 - after / before) * 100);
    if (d > 0) return 'أصغر بنسبة ' + d + '%';
    if (d < 0) return 'أكبر بنسبة ' + Math.abs(d) + '%';
    return 'نفس الحجم تقريبًا';
  }

  /* ---------- تنزيل الملفات ---------- */
  function downloadBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 8000);
  }

  function baseName(name) {
    return String(name || 'file').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 70) || 'file';
  }

  /* ---------- التوست ---------- */
  var toastEl, toastTimer;
  function toast(msg, ms) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, ms || 2800);
  }

  /* ---------- قراءة الملفات ---------- */
  function readArrayBuffer(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(new Error('تعذر قراءة الملف: ' + file.name)); };
      fr.readAsArrayBuffer(file);
    });
  }

  function isPdfFile(file) {
    var ok = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
    return ok;
  }

  /* ---------- منطقة السحب والإفلات ---------- */
  function initDrop(opts) {
    var dz = opts.drop;
    var input = opts.input;
    if (!dz || !input) return;
    input.addEventListener('change', function () {
      if (input.files && input.files.length) {
        opts.onFiles(Array.prototype.slice.call(input.files));
      }
      input.value = '';
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('drag'); });
    });
    ['dragleave', 'dragend'].forEach(function (ev) {
      dz.addEventListener(ev, function () { dz.classList.remove('drag'); });
    });
    dz.addEventListener('drop', function (e) {
      e.preventDefault();
      dz.classList.remove('drag');
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length) opts.onFiles(Array.prototype.slice.call(files));
    });
  }

  /* ---------- حالات الواجهة ---------- */
  function setBusy(btn, busy, label) {
    if (!btn) return;
    if (busy) {
      if (!btn.dataset.label) btn.dataset.label = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = '<span class="spin"></span>' + (label || 'جاري التنفيذ…');
    } else {
      btn.disabled = false;
      if (btn.dataset.label) btn.innerHTML = btn.dataset.label;
    }
  }

  function showError(el, msg) {
    if (!el) { toast(msg); return; }
    el.textContent = msg;
    el.classList.add('show');
  }
  function hideError(el) { if (el) el.classList.remove('show'); }

  function progress(el) {
    if (!el) return { show: function () {}, set: function () {}, hide: function () {} };
    var bar = el.querySelector('i');
    return {
      show: function () { el.classList.add('show'); },
      set: function (v) { if (bar) bar.style.width = Math.max(0, Math.min(100, v)) + '%'; },
      hide: function () { el.classList.remove('show'); if (bar) bar.style.width = '0%'; }
    };
  }

  /* ---------- مساحات إعلانات أدسنس ---------- */
  function initAds() {
    var slots = $$('.ad-slot');
    if (!slots.length) return;
    var preview = /[?&]ads=preview/.test(location.search);
    var client = CFG.adsenseClient;
    if (!client) {
      if (preview) slots.forEach(function (s) { s.classList.add('show'); });
      return;
    }
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(client);
    s.crossOrigin = 'anonymous';
    document.head.appendChild(s);
    slots.forEach(function (slot) {
      var key = slot.getAttribute('data-slot-key') || 'adsenseSlotTop';
      var id = CFG[key];
      slot.classList.add('show');
      var ins = document.createElement('ins');
      ins.className = 'adsbygoogle';
      ins.style.display = 'block';
      ins.setAttribute('data-ad-client', client);
      if (id) ins.setAttribute('data-ad-slot', id);
      ins.setAttribute('data-ad-format', 'auto');
      ins.setAttribute('data-full-width-responsive', 'true');
      slot.appendChild(ins);
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
    });
  }

  /* ---------- عدّاد اختياري (بدون تتبع شخصي) ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    initAds();
    var y = $('#year');
    if (y) y.textContent = String(new Date().getFullYear());
  });

  window.UI = {
    $: $, $$: $$,
    formatBytes: formatBytes,
    pct: pct,
    downloadBlob: downloadBlob,
    baseName: baseName,
    toast: toast,
    readArrayBuffer: readArrayBuffer,
    isPdfFile: isPdfFile,
    initDrop: initDrop,
    setBusy: setBusy,
    showError: showError,
    hideError: hideError,
    progress: progress
  };
})();

/* ---------- أدوات مشتركة للأدوات اللي بتشتغل على صفحات PDF ---------- */
(function () {
  'use strict';
  var UI = window.UI;

  /* يحوّل نص زي "1-3, 5, 8-10" لقائمة أرقام صفحات (1-based) */
  UI.parseRanges = function (text, total) {
    var raw = String(text || '').trim();
    if (!raw) throw new Error('اكتب أرقام الصفحات الأول، مثال: 1-3');
    var parts = raw.split(/[،,]/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim().replace(/\s+/g, '');
      if (!p) continue;
      var m = p.match(/^(\d+)\s*-\s*(\d+)$/);
      if (m) {
        var a = parseInt(m[1], 10), b = parseInt(m[2], 10);
        if (a > b) { var t = a; a = b; b = t; }
        if (a < 1 || b > total) throw new Error('الصفحات المطلوبة لازم تكون بين 1 و' + total + '.');
        for (var n = a; n <= b; n++) out.push(n);
        continue;
      }
      if (/^\d+$/.test(p)) {
        var v = parseInt(p, 10);
        if (v < 1 || v > total) throw new Error('الصفحة ' + v + ' مش موجودة. الملف فيه ' + total + ' صفحة.');
        out.push(v);
        continue;
      }
      throw new Error('صيغة النطاق مش مفهومة: «' + p + '». استخدم مثال زي 1-3, 5');
    }
    if (!out.length) throw new Error('مفيش صفحات محددة.');
    /* من غير تكرار، مع الحفاظ على الترتيب */
    var seen = {}, clean = [];
    out.forEach(function (n) { if (!seen[n]) { seen[n] = 1; clean.push(n); } });
    return clean;
  };

  UI.pad = function (n, w) {
    var s = String(n);
    while (s.length < (w || 2)) s = '0' + s;
    return s;
  };

  /* يفتح مستند pdf-lib مع رسالة خطأ عربية مفهومة */
  UI.openPdf = function (bytes) {
    return PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
      .catch(function (e) {
        var msg = String(e && e.message || '');
        if (/encrypt/i.test(msg)) throw new Error('الملف محمي بكلمة سر. شيل الحماية الأول وبعدين جرّب تاني.');
        throw new Error('مش قادر أفتح الملف. يمكن يكون تالف أو مش PDF أصلي.');
      });
  };

  UI.arabicRatio = function (s) {
    var ar = (s.match(/[\u0600-\u06FF]/g) || []).length;
    var la = (s.match(/[A-Za-z]/g) || []).length;
    if (!ar && !la) return 0;
    return ar / (ar + la);
  };
})();
