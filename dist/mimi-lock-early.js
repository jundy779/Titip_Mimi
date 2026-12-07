// Kunci web: tandai <html data-locked> sebelum isi halaman sempat tergambar (lihat src/scripts/mimi-weblock.js).
(() => {
  try {
    const lock = JSON.parse(localStorage.getItem('mimi-weblock-v1') || 'null');
    if (lock && typeof lock.id === 'string') document.documentElement.dataset.locked = '1';
  } catch {}
})();
