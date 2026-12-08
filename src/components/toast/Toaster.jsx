import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-react';
import { subscribe, getSnapshot, dismiss } from './toastStore';

const VARIANTS = {
  success: {
    Icon: CheckCircle2,
    icon: 'text-emerald-400 bg-emerald-500/15',
    timer: 'from-emerald-400 to-cyan-400',
    label: 'Berhasil'
  },
  info: {
    Icon: Info,
    icon: 'text-indigo-300 bg-indigo-500/20',
    timer: 'from-indigo-400 to-cyan-400',
    label: 'Informasi'
  },
  warning: {
    Icon: AlertTriangle,
    icon: 'text-amber-300 bg-amber-500/15',
    timer: 'from-amber-400 to-orange-400',
    label: 'Peringatan'
  },
  error: {
    Icon: XCircle,
    icon: 'text-rose-400 bg-rose-500/15',
    timer: 'from-rose-500 to-orange-400',
    label: 'Gagal'
  }
};

// Sukses & info diumumkan "polite"; gagal & peringatan "assertive" (role=alert)
const isUrgent = (variant) => variant === 'error' || variant === 'warning';

function ToastItem({ item }) {
  const v = VARIANTS[item.variant] || VARIANTS.info;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pageHidden, setPageHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setEntered(true));
    const onVis = () => setPageHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Hitung mundur dijeda saat disorot mouse, difokus keyboard, atau tab tidak terlihat
  const paused = hovered || focused || pageHidden;
  const visible = entered && !item.leaving;

  return (
    <div
      role={isUrgent(item.variant) ? 'alert' : 'status'}
      aria-atomic="true"
      // Jeda hover hanya untuk mouse: di layar sentuh "mouseenter" tidak diikuti "mouseleave"
      // sehingga toast akan berhenti menghitung mundur selamanya
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') dismiss(item.id);
      }}
      className={`pointer-events-auto relative flex items-center gap-3 overflow-hidden rounded-2xl bg-slate-900 px-3 py-2.5 text-slate-200 shadow-[0_20px_40px_-18px_rgba(2,6,23,0.65)] ring-1 ring-white/5 transition-[opacity,transform] duration-300 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-opacity ${
        visible ? 'translate-x-0 opacity-100' : 'translate-x-[110%] opacity-0 motion-reduce:translate-x-0'
      }`}
    >
      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-[9px] ${v.icon}`} aria-hidden="true">
        <v.Icon className="h-4 w-4" strokeWidth={2.2} />
      </span>

      <span className="min-w-0 flex-1">
        <span className="sr-only">{v.label}: </span>
        <b className="block text-[13px] font-bold leading-snug text-white">{item.title}</b>
        {item.description && (
          // Pesan gagal/peringatan tampil utuh agar alasan kegagalan terbaca; sukses/info dipotong 2 baris
          <small className={`mt-0.5 block text-[11.5px] leading-snug text-slate-400 ${isUrgent(item.variant) ? '' : 'line-clamp-2'}`}>
            {item.description}
          </small>
        )}
      </span>

      {item.action && (
        <button
          type="button"
          onClick={() => {
            item.action.onClick?.();
            dismiss(item.id);
          }}
          className="h-7 shrink-0 rounded-lg px-2.5 text-[11.5px] font-extrabold text-indigo-300 transition-colors hover:bg-slate-400/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300"
        >
          {item.action.label}
        </button>
      )}

      <button
        type="button"
        onClick={() => dismiss(item.id)}
        aria-label="Tutup notifikasi"
        className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-lg text-slate-400 transition-colors hover:bg-slate-400/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {/* Bilah sisa waktu: akhir animasi = toast ditutup, sehingga jeda animasi = jeda hitung mundur */}
      <span
        aria-hidden="true"
        onAnimationEnd={() => dismiss(item.id)}
        className={`toast-timer absolute bottom-0 left-0 h-0.5 w-full origin-left bg-gradient-to-r ${v.timer}`}
        style={{
          animationDuration: `${item.duration}ms`,
          animationPlayState: paused || item.leaving ? 'paused' : 'running'
        }}
      />
    </div>
  );
}

export default function Toaster() {
  const toasts = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const polite = toasts.filter((t) => !isUrgent(t.variant));
  const urgent = toasts.filter((t) => isUrgent(t.variant));

  // Mobile: lebar penuh di atas BottomNav. Desktop (lg, BottomNav tersembunyi): pojok kanan bawah.
  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-24 z-[70] flex flex-col gap-2 sm:inset-x-auto sm:right-5 sm:w-[360px] lg:bottom-6">
      {/* Dua region aria-live: sukses/info "polite", gagal/peringatan "assertive".
          Region selalu ada di DOM agar pembaca layar sudah memantaunya sebelum toast muncul. */}
      <div className="flex flex-col gap-2" aria-live="polite" aria-relevant="additions">
        {polite.map((t) => (
          <ToastItem key={t.id} item={t} />
        ))}
      </div>
      <div className="flex flex-col gap-2" aria-live="assertive" aria-relevant="additions">
        {urgent.map((t) => (
          <ToastItem key={t.id} item={t} />
        ))}
      </div>
    </div>
  );
}
