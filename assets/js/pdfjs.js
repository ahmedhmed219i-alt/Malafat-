/* تحميل pdf.js محليًا + دالة مساعدة لفتح ملفات PDF */
(function () {
  'use strict';
  var libPromise = null;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('تعذر تحميل: ' + src)); };
      document.head.appendChild(s);
    });
  }

  function ensure() {
    if (libPromise) return libPromise;
    libPromise = (function () {
      var chain = Promise.resolve();
      if (typeof window.pdfjsLib === 'undefined') {
        chain = loadScript('vendor/pdfjs/pdf.min.js');
      }
      return chain.then(function () {
        var lib = window.pdfjsLib;
        if (!lib) throw new Error('محرك عرض PDF مش متاح.');
        lib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';
        /* لما الملف بيتفتح من الجهاز مباشرة (file://) المتصفح بيمنع الـ Worker،
           فبنحمّل ملف الـ worker في نفس الصفحة وpdf.js بيشتغل من غير worker. */
        if (location.protocol === 'file:' && !window.pdfjsWorker) {
          return loadScript('vendor/pdfjs/pdf.worker.min.js').then(function () { return lib; });
        }
        return lib;
      });
    })();
    return libPromise;
  }

  /* يفتح PDF من ArrayBuffer ويرجّع مستند pdf.js */
  function open(arrayBuffer) {
    return ensure().then(function (lib) {
      var copy = new Uint8Array(arrayBuffer.slice(0));
      return lib.getDocument({
        data: copy,
        isEvalSupported: false,
        disableFontFace: false
      }).promise;
    });
  }

  window.PDFJS = { ensure: ensure, open: open };
})();
