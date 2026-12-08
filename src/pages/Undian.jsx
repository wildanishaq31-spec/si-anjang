import React, { useState, useMemo } from 'react';
import {
  Shuffle,
  Award,
  Sparkles,
  Trash2,
  Calendar,
  User,
  PlusCircle,
  Clock,
  X,
  CheckCircle2,
  Search,
  Info,
  CalendarOff
} from 'lucide-react';
import confetti from 'canvas-confetti';
import Swal from 'sweetalert2';

// Tanggal lokal (WIB) format yyyy-MM-dd. toISOString() memakai UTC sehingga jam 00:00-06:59 WIB tercatat hari/bulan sebelumnya.
const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

const localDateStr = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function Undian({ undianList, karyawanList, onSave, onDelete, loading }) {
  const [isRolling, setIsRolling] = useState(false);
  const [displayName, setDisplayName] = useState('? ? ? ? ?');
  const [selectedWinner, setSelectedWinner] = useState(null);

  // Manual Request Modal State
  const [modalManual, setModalManual] = useState(false);
  const [searchKaryawan, setSearchKaryawan] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState(null);
  const [manualKaryawanId, setManualKaryawanId] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  // Modal Bulan Libur
  const [modalLibur, setModalLibur] = useState(false);
  const [liburPeriode, setLiburPeriode] = useState('');
  const [liburKeterangan, setLiburKeterangan] = useState('');
  const [savingLibur, setSavingLibur] = useState(false);

  // Data lama tanpa kolom status dianggap Bersedia
  const isBersedia = (u) => !u.status || u.status === 'Bersedia';
  const isLibur = (u) => u.status === 'Libur';
  const normP = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');

  // Bulan yang ditetapkan libur (tidak ada acara anjangsana)
  const liburPeriods = useMemo(
    () => new Set((undianList || []).filter(isLibur).map(u => normP(u.periode))),
    [undianList]
  );

  // Periode acara = BULAN DEPAN (kocok/request bulan Desember -> tuan rumah anjangsana Januari tahun berikutnya).
  // Jika bulan depan LIBUR, lompat ke bulan acara berikutnya yang tidak libur. Tidak bisa dipilih manual.
  const periodeAcara = (() => {
    const now = new Date();
    for (let i = 1; i <= 24; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const p = `${BULAN[d.getMonth()]} ${d.getFullYear()}`;
      if (!liburPeriods.has(normP(p))) return p;
    }
    return '';
  })();

  // Pilihan bulan untuk ditetapkan libur: 12 bulan ke depan yang belum punya tuan rumah & belum libur
  const liburOptions = useMemo(() => {
    const now = new Date();
    const terisi = new Set((undianList || []).filter(u => isBersedia(u) || isLibur(u)).map(u => normP(u.periode)));
    const list = [];
    for (let i = 1; i <= 12; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const p = `${BULAN[d.getMonth()]} ${d.getFullYear()}`;
      if (!terisi.has(normP(p))) list.push(p);
    }
    return list;
  }, [undianList]);
  const tuanRumahAcara = (undianList || []).find(u => isBersedia(u) && normP(u.periode) === normP(periodeAcara));
  const drawPeriode = tuanRumahAcara ? null : periodeAcara;
  const manualPeriode = periodeAcara;

  // Eligible candidates: HANYA YANG BERSTATUS 'BELUM'
  const eligibleCandidates = useMemo(() => {
    return (karyawanList || []).filter(k => k.status === 'Belum');
  }, [karyawanList]);

  // Yang sudah menyatakan Tidak Bersedia untuk periode kocok saat ini tidak ikut dikocok lagi
  const declinedIdsForDraw = useMemo(() => {
    if (!drawPeriode) return new Set();
    return new Set((undianList || [])
      .filter(u => u.status === 'Tidak Bersedia' && normP(u.periode) === normP(drawPeriode))
      .map(u => String(u.id_karyawan)));
  }, [undianList, drawPeriode]);

  const drawCandidates = useMemo(
    () => eligibleCandidates.filter(k => !declinedIdsForDraw.has(String(k.id))),
    [eligibleCandidates, declinedIdsForDraw]
  );

  // Autocomplete matching untuk modal manual (HANYA YANG BELUM)
  const matchingManualCandidates = useMemo(() => {
    if (!searchKaryawan.trim()) {
      return eligibleCandidates.slice(0, 8);
    }
    return eligibleCandidates.filter(k =>
      k.nama.toLowerCase().includes(searchKaryawan.toLowerCase())
    ).slice(0, 8);
  }, [eligibleCandidates, searchKaryawan]);

  const openManualModal = () => {
    setSearchKaryawan('');
    setSelectedCandidate(null);
    setManualKaryawanId('');
    setShowDropdown(false);
    if (tuanRumahAcara) {
      Swal.fire({ icon: 'info', title: 'Periode Sudah Terisi', text: `Anjangsana ${periodeAcara} sudah punya tuan rumah: ${tuanRumahAcara.nama_pemenang}. Hapus dulu jika ingin mengganti.` });
      return;
    }
    setModalManual(true);
  };

  const handleSelectCandidate = (k) => {
    setSelectedCandidate(k);
    setSearchKaryawan(k.nama);
    setManualKaryawanId(k.id);
    setShowDropdown(false);
  };

  // extraExcludeIds: nama yang baru saja menolak di sesi ini (state undianList belum tentu sudah terbarui)
  const startKocok = (extraExcludeIds = []) => {
    if (isRolling) return;
    if (!drawPeriode) {
      Swal.fire({ icon: 'info', title: 'Periode Sudah Terisi', text: `Anjangsana ${periodeAcara} sudah punya tuan rumah: ${tuanRumahAcara?.nama_pemenang || '-'}. Kocok berikutnya bisa dilakukan bulan depan.` });
      return;
    }
    if (eligibleCandidates.length === 0) {
      Swal.fire({
        icon: 'info',
        title: 'Siklus Telah Selesai',
        text: 'Semua anggota telah mendapatkan giliran tuan rumah! Silakan Reset Status di menu Data Karyawan untuk mengulang siklus.',
        confirmButtonColor: '#2563eb'
      });
      return;
    }
    const exclude = new Set(extraExcludeIds.map(String));
    const pool = drawCandidates.filter(k => !exclude.has(String(k.id)));
    if (pool.length === 0) {
      Swal.fire({
        icon: 'info',
        title: 'Tidak Ada Kandidat Tersisa',
        text: `Semua anggota yang belum giliran sudah menyatakan tidak bersedia untuk periode ${drawPeriode}. Gunakan "Request Tuan Rumah" atau hapus salah satu catatan Tidak Bersedia.`,
        confirmButtonColor: '#2563eb'
      });
      return;
    }

    const periodeKocok = drawPeriode;
    setIsRolling(true);
    let counter = 0;
    const totalFlips = 35;
    const intervalTime = 60;

    const interval = setInterval(() => {
      const randomIndex = Math.floor(Math.random() * pool.length);
      setDisplayName(pool[randomIndex].nama);
      counter++;

      if (counter >= totalFlips) {
        clearInterval(interval);
        const winner = pool[Math.floor(Math.random() * pool.length)];
        setDisplayName(winner.nama);
        setIsRolling(false);
        setSelectedWinner(winner);

        setTimeout(() => askKesediaan(winner, periodeKocok, extraExcludeIds), 400);
      }
    }, intervalTime);
  };

  // Setiap nama yang muncul WAJIB dicatat: Bersedia atau Tidak Bersedia
  const askKesediaan = async (winner, periodeKocok, extraExcludeIds) => {
    const result = await Swal.fire({
      title: 'Nama Terpilih',
      html: `Calon tuan rumah periode <b>${escapeHtml(periodeKocok)}</b>:<br><b style="font-size: 1.3rem; color: #2563eb;">${escapeHtml(winner.nama)}</b><br><small class="text-muted">Jabatan: ${escapeHtml(winner.jabatan)}</small><br><br>Apakah yang bersangkutan <b>bersedia</b> menjadi tuan rumah?`,
      icon: 'question',
      showDenyButton: true,
      confirmButtonColor: '#16a34a',
      denyButtonColor: '#e11d48',
      confirmButtonText: 'Bersedia — Tetapkan',
      denyButtonText: 'Tidak Bersedia — Kocok Ulang',
      allowOutsideClick: false,
      allowEscapeKey: false
    });

    const bersedia = result.isConfirmed;
    try {
      await onSave({
        isEdit: 'false',
        dataId: '',
        tanggal: localDateStr(new Date()),
        id_karyawan: winner.id,
        nama_pemenang: winner.nama,
        periode: periodeKocok,
        status: bersedia ? 'Bersedia' : 'Tidak Bersedia',
        metode: 'Kocok'
      });
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Gagal Menyimpan', text: err.message || 'Hasil undian tidak tersimpan.' });
      setDisplayName('? ? ? ? ?');
      return;
    }

    if (bersedia) {
      confetti({ particleCount: 120, spread: 80, origin: { y: 0.6 } });
      Swal.fire({
        icon: 'success',
        title: 'Tuan Rumah Berhasil Ditetapkan',
        text: `${winner.nama} bersedia menjadi tuan rumah periode ${periodeKocok}.`,
        timer: 2000,
        showConfirmButton: false
      });
      return;
    }

    setDisplayName('? ? ? ? ?');
    const lanjut = await Swal.fire({
      icon: 'info',
      title: 'Dicatat: Tidak Bersedia',
      text: `${winner.nama} tercatat tidak bersedia untuk periode ${periodeKocok}. Kocok ulang sekarang?`,
      showCancelButton: true,
      confirmButtonColor: '#f59e0b',
      confirmButtonText: 'Kocok Ulang',
      cancelButtonText: 'Nanti'
    });
    if (lanjut.isConfirmed) startKocok([...extraExcludeIds, winner.id]);
  };

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    if (savingManual) return;
    // Nama boleh dipilih dari dropdown ATAU diketik persis sama dengan nama karyawan berstatus Belum
    const candidate = eligibleCandidates.find(k => String(k.id) === String(manualKaryawanId)) ||
      eligibleCandidates.find(k => normP(k.nama) === normP(searchKaryawan));
    if (!candidate) {
      Swal.fire({ icon: 'warning', title: 'Pilih Anggota', text: 'Pilih nama dari daftar. Hanya karyawan berstatus "Belum" yang bisa request tuan rumah.' });
      return;
    }
    if (tuanRumahAcara) {
      Swal.fire({ icon: 'info', title: 'Periode Sudah Terisi', text: `Anjangsana ${periodeAcara} sudah punya tuan rumah: ${tuanRumahAcara.nama_pemenang}.` });
      return;
    }

    setSavingManual(true);
    try {
      await onSave({
        isEdit: 'false',
        dataId: '',
        tanggal: localDateStr(new Date()),
        id_karyawan: candidate.id,
        nama_pemenang: candidate.nama,
        periode: manualPeriode,
        status: 'Bersedia',
        metode: 'Request'
      });

      setModalManual(false);
      setManualKaryawanId('');
      setSearchKaryawan('');
      setSelectedCandidate(null);

      Swal.fire({
        icon: 'success',
        title: 'Request Tuan Rumah Tercatat',
        text: `${candidate.nama} tercatat sebagai tuan rumah (request) periode ${manualPeriode}.`,
        timer: 1800,
        showConfirmButton: false
      });
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Gagal Menyimpan', text: err.message });
    } finally {
      setSavingManual(false);
    }
  };

  const openLiburModal = () => {
    if (liburOptions.length === 0) {
      Swal.fire({ icon: 'info', title: 'Tidak Ada Bulan Kosong', text: '12 bulan ke depan sudah terisi tuan rumah atau libur.' });
      return;
    }
    setLiburPeriode(liburOptions[0]);
    setLiburKeterangan('');
    setModalLibur(true);
  };

  const handleLiburSubmit = async (e) => {
    e.preventDefault();
    if (savingLibur) return;
    if (!liburPeriode) return;
    const ket = liburKeterangan.trim() || 'Libur';
    setSavingLibur(true);
    try {
      await onSave({
        isEdit: 'false',
        dataId: '',
        tanggal: localDateStr(new Date()),
        id_karyawan: '',
        nama_pemenang: ket,
        periode: liburPeriode,
        status: 'Libur',
        metode: 'Libur'
      });
      setModalLibur(false);
      Swal.fire({
        icon: 'success',
        title: 'Bulan Libur Ditetapkan',
        text: `${liburPeriode} ditetapkan libur (${ket}). Kocok & request otomatis melompat ke bulan berikutnya.`,
        timer: 2200,
        showConfirmButton: false
      });
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Gagal Menyimpan', text: err.message });
    } finally {
      setSavingLibur(false);
    }
  };

  const handleDelete = (item) => {
    const bersedia = isBersedia(item);
    const libur = isLibur(item);
    Swal.fire({
      title: libur ? 'Batalkan Bulan Libur?' : (bersedia ? 'Hapus Tuan Rumah?' : 'Hapus Catatan Tidak Bersedia?'),
      text: libur
        ? `${item.periode} tidak lagi libur dan bisa diisi tuan rumah.`
        : bersedia
        ? `Batalkan ${item.nama_pemenang} sebagai tuan rumah ${item.periode}? Status karyawan ini akan otomatis dikembalikan menjadi "Belum".`
        : `Hapus catatan ${item.nama_pemenang} tidak bersedia (${item.periode})? Status karyawan tidak berubah.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Ya, Hapus',
      cancelButtonText: 'Batal'
    }).then(res => {
      if (res.isConfirmed) {
        onDelete(item.id);
        Swal.fire({ icon: 'success', title: 'Dihapus', timer: 1300, showConfirmButton: false });
      }
    });
  };

  // Nomor urut hanya untuk tuan rumah (Bersedia), dari yang terlama
  const nomorUrutMap = useMemo(() => {
    const m = {};
    const bersediaList = (undianList || []).filter(isBersedia);
    bersediaList.forEach((u, idx) => { m[String(u.id)] = bersediaList.length - idx; });
    return m;
  }, [undianList]);
  const totalBersedia = Object.keys(nomorUrutMap).length;
  const totalTolak = (undianList || []).filter(u => u.status === 'Tidak Bersedia').length;
  const totalLibur = (undianList || []).filter(isLibur).length;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Undian Anjangsana</h2>
        <p className="text-xs sm:text-sm text-slate-500 font-medium">
          Pengundian tuan rumah pertemuan keluarga besar Puskesmas Cermee secara adil
        </p>
      </div>

      {/* Interactive Randomizer Card */}
      <div className="relative overflow-hidden rounded-3xl bg-[#111536] text-white p-8 sm:p-12 shadow-2xl border border-slate-800 text-center">
        <div className="absolute top-0 right-0 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-purple-500/10 rounded-full blur-3xl pointer-events-none"></div>

        <div className="relative z-10 max-w-2xl mx-auto space-y-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-amber-300 text-xs font-semibold backdrop-blur-xs mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Pengacak Otomatis</span>
            </div>
            <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Undian Tuan Rumah
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-1 font-medium">
              Kocok untuk memilih salah satu dari{' '}
              <span className="text-amber-400 font-bold">{drawCandidates.length} anggota</span> yang belum giliran
              {drawPeriode && <> untuk periode <span className="text-amber-400 font-bold">{drawPeriode}</span></>}.
            </p>
          </div>

          {/* Display Name Box */}
          <div className="relative mx-auto max-w-xl p-6 sm:p-8 rounded-2xl bg-white/5 border border-white/15 backdrop-blur-md shadow-inner flex items-center justify-center min-h-[120px]">
            <span className={`text-2xl sm:text-4xl font-extrabold tracking-wider transition-all duration-75 text-center ${isRolling ? 'text-amber-300 scale-105' : 'text-white'
              }`}>
              {displayName}
            </span>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              onClick={() => startKocok()}
              disabled={isRolling || eligibleCandidates.length === 0}
              className="px-6 py-3.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-extrabold text-sm rounded-xl shadow-lg shadow-amber-500/20 hover:shadow-amber-500/30 hover:-translate-y-0.5 active:translate-y-0 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Shuffle className={`w-4 h-4 ${isRolling ? 'animate-spin' : ''}`} />
              <span>{isRolling ? 'MENGACAK NAMA...' : 'KOCOK SEKARANG'}</span>
            </button>

            <button
              onClick={openManualModal}
              className="px-5 py-3.5 bg-white/10 hover:bg-white/20 text-white font-bold text-sm rounded-xl border border-white/15 backdrop-blur-xs transition-all flex items-center gap-2 cursor-pointer"
            >
              <PlusCircle className="w-4 h-4 text-blue-300" />
              <span>Request Tuan Rumah</span>
            </button>

            <button
              onClick={openLiburModal}
              className="px-5 py-3.5 bg-white/10 hover:bg-white/20 text-white font-bold text-sm rounded-xl border border-white/15 backdrop-blur-xs transition-all flex items-center gap-2 cursor-pointer"
            >
              <CalendarOff className="w-4 h-4 text-slate-300" />
              <span>Atur Bulan Libur</span>
            </button>
          </div>
        </div>
      </div>

      {/* Urutan Anjangsana / Riwayat Undian */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-purple-50 text-purple-600">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900">Daftar Urutan Anjangsana</h3>
              <p className="text-xs text-slate-400 font-medium">Semua nama yang muncul saat kocok & request: bersedia maupun tidak bersedia</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
              {totalBersedia} Tuan Rumah
            </span>
            <span className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1 rounded-full">
              {totalTolak} Tidak Bersedia
            </span>
            {totalLibur > 0 && (
              <span className="text-xs font-bold text-slate-600 bg-slate-100 border border-slate-200 px-3 py-1 rounded-full">
                {totalLibur} Libur
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(undianList || []).length === 0 ? (
            <div className="md:col-span-2 bg-white rounded-2xl p-10 text-center text-slate-400 border border-slate-200/80">
              Belum ada data undian yang tersimpan. Silakan klik "Kocok Sekarang" di atas!
            </div>
          ) : (
            (undianList || []).map((item) => {
              if (isLibur(item)) {
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl p-4 border border-dashed border-slate-300 bg-slate-50 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-slate-300 text-white flex items-center justify-center">
                        <CalendarOff className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-slate-600">
                          LIBUR — {item.periode}
                        </h4>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-slate-100 text-slate-600 border-slate-300">
                            Tidak ada anjangsana
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500">{item.nama_pemenang}</span>
                          {item.petugas && (
                            <span className="text-[10px] font-medium text-slate-400">oleh {item.petugas}</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => handleDelete(item)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      title="Batalkan libur"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              }
              const bersedia = isBersedia(item);
              const nomorUrut = nomorUrutMap[String(item.id)];
              const metode = item.metode || '';

              return (
                <div
                  key={item.id}
                  className={`rounded-2xl p-4 border shadow-xs flex items-center justify-between hover:shadow-md transition-all group ${
                    bersedia ? 'bg-white border-slate-200/80' : 'bg-rose-50/40 border-rose-200/70'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <div className={`w-10 h-10 rounded-xl text-white font-extrabold text-sm flex items-center justify-center shadow-sm ${
                      bersedia ? 'bg-gradient-to-tr from-blue-600 to-indigo-600' : 'bg-rose-400'
                    }`}>
                      {bersedia ? `#${nomorUrut}` : <X className="w-5 h-5" />}
                    </div>
                    <div>
                      <h4 className={`text-sm font-bold transition-colors ${bersedia ? 'text-slate-900 group-hover:text-blue-600' : 'text-slate-500 line-through decoration-rose-300'}`}>
                        {item.nama_pemenang}
                      </h4>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          bersedia ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}>
                          {bersedia ? 'Bersedia' : 'Tidak Bersedia'}
                        </span>
                        {metode && (
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            metode === 'Request' ? 'bg-sky-50 text-sky-700 border-sky-200' : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}>
                            {metode === 'Request' ? 'Request' : 'Hasil Kocok'}
                          </span>
                        )}
                        {item.petugas && (
                          <span className="text-[10px] font-medium text-slate-400">oleh {item.petugas}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-xs text-slate-400 font-medium mt-0.5">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          {item.periode}
                        </span>
                        <span>•</span>
                        <span>{item.tanggal}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => handleDelete(item)}
                    className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                    title="Hapus catatan"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Modal Manual Request (SEARCHABLE DENGAN FILTER HANYA YG BELUM) */}
      {modalManual && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900">Request Tuan Rumah Manual</h3>
              <button
                onClick={() => setModalManual(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleManualSubmit} className="space-y-4 pt-4">
              {/* Searchable Karyawan Input (Hanya Yg Belum) */}
              <div className="relative">
                <label className="block text-xs font-bold text-slate-700 tracking-tight mb-1.5">
                  Cari Karyawan (Hanya Yg Belum) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchKaryawan}
                    onChange={(e) => {
                      setSearchKaryawan(e.target.value);
                      setShowDropdown(true);
                    }}
                    onFocus={() => setShowDropdown(true)}
                    placeholder="Ketik & pilih nama karyawan..."
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all"
                    required
                  />
                </div>

                {/* Dropdown Suggestions (Hanya Yg Belum) */}
                {showDropdown && matchingManualCandidates.length > 0 && (
                  <div className="absolute z-30 left-0 right-0 mt-1 bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden divide-y divide-slate-100 max-h-56 overflow-y-auto">
                    {matchingManualCandidates.map(k => (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => handleSelectCandidate(k)}
                        className="w-full text-left p-3 hover:bg-blue-50/80 transition-colors flex items-center justify-between cursor-pointer"
                      >
                        <div>
                          <div className="text-sm font-bold text-slate-800">{k.nama}</div>
                          <div className="text-xs text-slate-400">
                            Jabatan: <span className="font-semibold text-blue-600">{k.jabatan}</span>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                          Belum
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Pilih Periode Tuan Rumah */}
              <div>
                <label className="block text-xs font-bold text-slate-700 tracking-tight mb-1.5">
                  Periode Anjangsana
                </label>
                <div className="w-full px-3.5 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-sm font-bold text-blue-600">
                  {manualPeriode}
                </div>

                <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-1.5 font-medium">
                  <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>Otomatis bulan depan (bulan pelaksanaan anjangsana).</span>
                </div>
              </div>

              {/* Catatan Kuning */}
              <div className="p-3 bg-amber-50/80 rounded-2xl border border-amber-200/80 text-xs text-amber-800 leading-relaxed font-medium flex items-start gap-2">
                <span className="text-sm">💡</span>
                <span>
                  Anggota yang ditetapkan manual akan otomatis ditandai statusnya menjadi <b>Sudah</b> dalam siklus undian.
                </span>
              </div>

              {/* Tombol Aksi */}
              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setModalManual(false)}
                  className="w-1/2 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingManual}
                  className="w-1/2 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-600/20 cursor-pointer transition-all disabled:opacity-60"
                >
                  {savingManual ? 'Menyimpan...' : 'Tetapkan Tuan Rumah'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Bulan Libur */}
      {modalLibur && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900">Atur Bulan Libur</h3>
              <button
                onClick={() => setModalLibur(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleLiburSubmit} className="space-y-4 pt-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 tracking-tight mb-1.5">
                  Bulan Libur <span className="text-rose-500">*</span>
                </label>
                <select
                  value={liburPeriode}
                  onChange={(e) => setLiburPeriode(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-700 focus:bg-white focus:outline-none focus:border-blue-600 cursor-pointer"
                >
                  {liburOptions.map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-1.5 font-medium">
                  <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>Hanya bulan yang belum punya tuan rumah.</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 tracking-tight mb-1.5">
                  Keterangan
                </label>
                <input
                  type="text"
                  value={liburKeterangan}
                  onChange={(e) => setLiburKeterangan(e.target.value)}
                  placeholder="Contoh: Hari Raya Idul Fitri"
                  maxLength={80}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all"
                />
              </div>

              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-600 leading-relaxed font-medium flex items-start gap-2">
                <span className="text-sm">📅</span>
                <span>
                  Bulan libur tidak bisa diisi tuan rumah. Jika bulan depan libur, kocok & request otomatis untuk bulan acara berikutnya.
                </span>
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setModalLibur(false)}
                  className="w-1/2 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingLibur}
                  className="w-1/2 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shadow-md cursor-pointer transition-all disabled:opacity-60"
                >
                  {savingLibur ? 'Menyimpan...' : 'Tetapkan Libur'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
