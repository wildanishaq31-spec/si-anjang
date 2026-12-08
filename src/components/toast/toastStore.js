// Store toast global (tanpa Context) agar bisa dipanggil dari mana saja:
// komponen, handler, maupun modul non-React seperti services/api.js.
//
//   import { toast } from '../components/toast/toastStore';
//   toast.success('Perubahan tersimpan', 'Data iuran diperbarui');
//   toast.error('Gagal menyimpan', err.message);
//   toast.success('Transaksi dihapus', null, { action: { label: 'Urungkan', onClick: undo } });

const MAX_VISIBLE = 4;

// Waktu baca: dasar per jenis + ~60 ms per karakter, dibatasi agar tidak terlalu lama.
const BASE_DURATION = { success: 4000, info: 4500, warning: 6000, error: 7000 };

let toasts = [];
const listeners = new Set();
let seq = 0;

function emit() {
  listeners.forEach((l) => l());
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSnapshot() {
  return toasts;
}

function readingTime(variant, title, description) {
  const chars = String(title || '').length + String(description || '').length;
  return Math.min(BASE_DURATION[variant] + chars * 60, 15000);
}

export function dismiss(id) {
  const t = toasts.find((x) => x.id === id);
  if (!t || t.leaving) return;
  // Tandai keluar dulu (animasi), baru dihapus dari daftar
  toasts = toasts.map((x) => (x.id === id ? { ...x, leaving: true } : x));
  emit();
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== id);
    emit();
  }, 280);
}

function push(variant, title, description, options = {}) {
  const id = ++seq;
  const item = {
    id,
    variant,
    title: String(title || ''),
    description: description ? String(description) : '',
    action: options.action || null,
    duration: options.duration || readingTime(variant, title, description),
    leaving: false
  };
  toasts = [...toasts, item];
  // Tumpukan dibatasi: yang paling lama keluar lebih dulu
  const active = toasts.filter((x) => !x.leaving);
  if (active.length > MAX_VISIBLE) {
    const oldest = active[0];
    toasts = toasts.map((x) => (x.id === oldest.id ? { ...x, leaving: true } : x));
    setTimeout(() => {
      toasts = toasts.filter((x) => x.id !== oldest.id);
      emit();
    }, 280);
  }
  emit();
  return id;
}

export const toast = {
  success: (title, description, options) => push('success', title, description, options),
  info: (title, description, options) => push('info', title, description, options),
  warning: (title, description, options) => push('warning', title, description, options),
  error: (title, description, options) => push('error', title, description, options),
  dismiss
};
