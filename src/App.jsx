import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import BottomNav from './components/BottomNav';
import SplashScreen from './components/SplashScreen';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Karyawan from './pages/Karyawan';
import Iuran from './pages/Iuran';
import Pengeluaran from './pages/Pengeluaran';
import Undian from './pages/Undian';
import Rekap from './pages/Rekap';
import Setting from './pages/Setting';
import UserManagement from './pages/User';
import DownloadPage from './pages/Download';
import { api, SEED_KARYAWAN, SEED_USERS, SEED_SETTINGS, calculateLocalDashboardStats } from './services/api';
import Swal from 'sweetalert2';

export default function App() {
  // Auth state
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('anjangsana_session') || sessionStorage.getItem('anjangsana_session');
      return saved ? JSON.parse(saved) : null;
    } catch (e) {
      return null;
    }
  });

  const [activePage, setActivePage] = useState(() => {
    try {
      const path = window.location.pathname.replace(/^\/+/, '').toLowerCase();
      const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
      if (path === 'download' || hash === 'download') return 'download';
    } catch (e) {}
    return 'dashboard';
  });
  const [showSplash, setShowSplash] = useState(() => {
    try {
      const path = window.location.pathname.replace(/^\/+/, '').toLowerCase();
      const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
      if (path === 'download' || hash === 'download') return false;
    } catch (e) {}
    return true;
  });

  // Sync URL changes with activePage
  useEffect(() => {
    const handleUrlChange = () => {
      const path = window.location.pathname.replace(/^\/+/, '').toLowerCase();
      const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
      if (path === 'download' || hash === 'download') {
        setActivePage('download');
      }
    };

    window.addEventListener('popstate', handleUrlChange);
    window.addEventListener('hashchange', handleUrlChange);
    return () => {
      window.removeEventListener('popstate', handleUrlChange);
      window.removeEventListener('hashchange', handleUrlChange);
    };
  }, []);

  const handleNavigate = (page) => {
    setActivePage(page);
    try {
      if (page === 'download') {
        window.history.pushState(null, '', '/download');
      } else {
        window.history.pushState(null, '', '/');
      }
    } catch (e) {}

    // Auto-sync data terbaru dari spreadsheet saat berpindah halaman penting (terutama iuran)
    if (page === 'iuran' || page === 'dashboard' || page === 'rekap') {
      syncServerData();
    }
  };

  // UI & Sync states
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  // Data states initialized IMMEDIATELY from Cache (0ms Instant Load)
  const [karyawanList, setKaryawanList] = useState(() => api.getLocal('karyawan', SEED_KARYAWAN));
  const [iuranList, setIuranList] = useState(() => api.getLocal('iuran', []));
  // Penjaga race condition: sync latar belakang tidak boleh menimpa data saat ada simpan/hapus yang sedang berjalan
  const pendingWritesRef = useRef(0);
  const writeVersionRef = useRef(0);
  // Cegah sync tumpang tindih (focus + visibilitychange + polling bisa jalan bersamaan;
  // respon lama yang datang belakangan dulu bisa menimpa data baru)
  const syncInFlightRef = useRef(false);
  const syncRerunRef = useRef(false);
  const [pengeluaranList, setPengeluaranList] = useState(() => api.getLocal('pengeluaran', []));
  const [undianList, setUndianList] = useState(() => api.getLocal('undian', []));
  const [userList, setUserList] = useState(() => api.getLocal('users', SEED_USERS));
  const [settings, setSettings] = useState(() => api.getLocal('settings', SEED_SETTINGS));

  // Pre-calculate instant dashboard stats immediately
  const [dashboardStats, setDashboardStats] = useState(() => api.getLocalDashboardStats());

  // Auto recalculate local dashboard stats whenever local lists change
  const refreshLocalDashboard = useCallback((customData = {}) => {
    const freshStats = calculateLocalDashboardStats({
      karyawan: customData.karyawan || karyawanList,
      iuran: customData.iuran || iuranList,
      pengeluaran: customData.pengeluaran || pengeluaranList,
      settings: customData.settings || settings
    });
    setDashboardStats(freshStats);
  }, [karyawanList, iuranList, pengeluaranList, settings]);

  // Logout handler
  const handleLogout = useCallback(async () => {
    if (currentUser && currentUser.role !== 'Tamu') {
      api.logout(currentUser.username);
    }
    setCurrentUser(null);
    localStorage.removeItem('anjangsana_session');
    sessionStorage.removeItem('anjangsana_session');
    setActivePage('dashboard');
  }, [currentUser]);

  // Server menolak token (sesi kadaluarsa / password diganti / login lama sebelum update keamanan)
  useEffect(() => {
    const onAuthExpired = (e) => {
      if (!currentUser || currentUser.role === 'Tamu') return;
      setCurrentUser(null);
      localStorage.removeItem('anjangsana_session');
      sessionStorage.removeItem('anjangsana_session');
      setActivePage('dashboard');
      Swal.fire({
        icon: 'warning',
        title: 'Sesi Berakhir',
        text: ((e && e.detail) || 'Silakan login ulang.') + ' Data terakhir yang diinput tidak tersimpan, cek & input ulang setelah login.'
      });
    };
    window.addEventListener('anjangsana:auth-expired', onAuthExpired);
    return () => window.removeEventListener('anjangsana:auth-expired', onAuthExpired);
  }, [currentUser]);

  // Auto Logout Idle Timer (15 Menit)
  useEffect(() => {
    if (!currentUser || currentUser.role === 'Tamu') return;

    let timeout;
    const idleDuration = 15 * 60 * 1000; // 15 menit

    const handleIdleLogout = () => {
      Swal.fire({
        icon: 'warning',
        title: 'Sesi Berakhir',
        text: 'Anda otomatis keluar karena tidak ada aktivitas selama 15 menit.',
        confirmButtonColor: '#2563eb'
      });
      handleLogout();
    };

    const resetTimer = () => {
      clearTimeout(timeout);
      timeout = setTimeout(handleIdleLogout, idleDuration);
    };

    resetTimer();

    const events = ['mousemove', 'mousedown', 'keypress', 'touchstart', 'scroll'];
    events.forEach(ev => window.addEventListener(ev, resetTimer));

    return () => {
      clearTimeout(timeout);
      events.forEach(ev => window.removeEventListener(ev, resetTimer));
    };
  }, [currentUser, handleLogout]);

  // Background SWR Data Synchronizer (Non-blocking)
  const syncServerData = useCallback(async () => {
    if (syncInFlightRef.current) {
      syncRerunRef.current = true;
      return;
    }
    syncInFlightRef.current = true;
    setIsSyncing(true);
    const versionAtStart = writeVersionRef.current;
    try {
      const res = await api.syncAllData();
      // Ada tulis data selama sync berjalan -> hasil sync basi, buang (sync berikutnya akan dijadwalkan)
      if (pendingWritesRef.current > 0 || writeVersionRef.current !== versionAtStart) return;
      if (res?.success && res.data) {
        if (res.data.karyawan) setKaryawanList(res.data.karyawan);
        if (res.data.iuran) setIuranList(res.data.iuran);
        if (res.data.pengeluaran) setPengeluaranList(res.data.pengeluaran);
        if (res.data.undian) setUndianList(res.data.undian);
        if (res.data.settings) setSettings(res.data.settings);
        if (res.data.users) setUserList(res.data.users);
        if (res.data.stats) setDashboardStats(res.data.stats);
      }
    } catch (err) {
      console.warn('Silent sync error:', err);
    } finally {
      syncInFlightRef.current = false;
      setIsSyncing(false);
      if (syncRerunRef.current) {
        syncRerunRef.current = false;
        setTimeout(() => syncServerDataRef.current?.(), 0);
      }
    }
  }, []);
  const syncServerDataRef = useRef(null);
  syncServerDataRef.current = syncServerData;

  // Initial silent background sync on app launch (warms up GAS and preloads users cache)
  useEffect(() => {
    syncServerData();
  }, [syncServerData]);

  useEffect(() => {
    if (currentUser) {
      // Immediate local computation
      refreshLocalDashboard();
      // Background non-blocking sync
      syncServerData();
    }
  }, [currentUser, refreshLocalDashboard, syncServerData]);

  // Sinkronisasi Otomatis Antar-Pengguna (Multi-User Sync: Superadmin & 2 Bendahara)
  // Menjaga data selalu fresh saat berpindah tab atau secara berkala tiap 30 detik
  useEffect(() => {
    if (!currentUser || currentUser.role === 'Tamu') return;

    const handleFocusSync = () => {
      if (!document.hidden) {
        syncServerData();
      }
    };

    window.addEventListener('focus', handleFocusSync);
    document.addEventListener('visibilitychange', handleFocusSync);

    const pollingTimer = setInterval(() => {
      if (!document.hidden) {
        syncServerData();
      }
    }, 30000); // 30 detik polling

    return () => {
      window.removeEventListener('focus', handleFocusSync);
      document.removeEventListener('visibilitychange', handleFocusSync);
      clearInterval(pollingTimer);
    };
  }, [currentUser, syncServerData]);

  // Login handler (Instant redirect)
  const handleLogin = async (username, password) => {
    const res = await api.login(username, password);
    if (res.success) {
      setCurrentUser(res.user);
      localStorage.setItem('anjangsana_session', JSON.stringify(res.user));
      sessionStorage.setItem('anjangsana_session', JSON.stringify(res.user));
      setActivePage('dashboard');
      // Trigger background sync immediately after login
      setTimeout(syncServerData, 100);
    }
    return res;
  };

  // Guest login
  const handleLoginGuest = () => {
    const guestUser = {
      username: 'tamu',
      fullname: 'Pengunjung (Tamu)',
      role: 'Tamu',
      photo: '',
      token: 'guest-token'
    };
    setCurrentUser(guestUser);
    localStorage.setItem('anjangsana_session', JSON.stringify(guestUser));
    sessionStorage.setItem('anjangsana_session', JSON.stringify(guestUser));
    setActivePage('dashboard');

    Swal.fire({
      icon: 'info',
      title: 'Mode Pantau Tamu',
      text: 'Anda masuk dalam mode pantau (hanya melihat Dashboard).',
      toast: true,
      position: 'top-end',
      timer: 2000,
      showConfirmButton: false
    });
  };

  // Calculate unpaid members for badge
  const unpaidCount = useMemo(() => {
    // iuranList kosong = semua belum bayar (dulu badge malah 0)
    if (!karyawanList.length) return 0;
    const now = new Date();
    const curYear = String(now.getFullYear());
    const curMonth = String(now.getMonth() + 1).padStart(2, '0');

    const paidMap = {};
    iuranList.forEach(i => {
      const tgl = String(i.tanggal || '');
      if (tgl.startsWith(`${curYear}-${curMonth}`)) {
        paidMap[i.id_karyawan] = (paidMap[i.id_karyawan] || 0) + (Number(i.nominal) || 0);
      }
    });

    let count = 0;
    karyawanList.forEach(k => {
      if (!paidMap[k.id] || paidMap[k.id] <= 0) {
        count++;
      }
    });
    return count;
  }, [karyawanList, iuranList]);

  // Optimistic Instant CRUD Dispatchers (0ms response)
  // Kirim aksi tulis ke server sambil menahan sync; jika gagal tampilkan error & ambil ulang data server
  const reportWrite = async (promise, label) => {
    pendingWritesRef.current += 1;
    writeVersionRef.current += 1;
    let res;
    try {
      res = await promise;
    } catch (err) {
      res = { success: false, message: err?.message };
    } finally {
      pendingWritesRef.current -= 1;
    }
    if (res && res.success === false && !res.authError) {
      Swal.fire({ icon: 'error', title: `Gagal ${label}`, text: res.message || 'Perubahan tidak tersimpan di server.' });
    }
    setTimeout(syncServerData, 500);
    return res;
  };

  // ID dibuat sekali di client & dikirim ke server agar ID lokal == ID di Sheet (edit/hapus tidak salah sasaran)
  const withClientId = (payload) => (
    (payload.isEdit === 'true' || payload.isEdit === true || payload.id) ? payload : { ...payload, id: String(Date.now()) }
  );

  const handleSaveKaryawan = async (rawPayload) => {
    const payload = withClientId(rawPayload);
    let nextList = [...karyawanList];
    if (payload.isEdit === 'true' || payload.isEdit === true) {
      const idx = nextList.findIndex(k => String(k.id) === String(payload.dataId));
      if (idx !== -1) {
        nextList[idx] = { ...nextList[idx], nama: payload.nama, jabatan: payload.jabatan, nominal_iuran: Number(payload.nominal_iuran), status: payload.status };
      }
    } else {
      nextList.push({
        id: payload.id || String(Date.now()),
        nama: payload.nama,
        jabatan: payload.jabatan,
        nominal_iuran: Number(payload.nominal_iuran),
        status: payload.status || 'Belum'
      });
    }
    setKaryawanList(nextList);
    refreshLocalDashboard({ karyawan: nextList });
    reportWrite(api.saveKaryawan(payload), 'Menyimpan Karyawan');
  };

  const handleDeleteKaryawan = async (id) => {
    const nextList = karyawanList.filter(k => String(k.id) !== String(id));
    setKaryawanList(nextList);
    refreshLocalDashboard({ karyawan: nextList });
    reportWrite(api.deleteKaryawan(id), 'Menghapus Karyawan');
  };

  const handleResetStatusKaryawan = async () => {
    const nextList = karyawanList.map(k => ({ ...k, status: 'Belum' }));
    setKaryawanList(nextList);
    refreshLocalDashboard({ karyawan: nextList });
    reportWrite(api.resetStatusKaryawan(), 'Reset Status');
  };

  const handleSaveIuran = async (payload) => {
    const isEdit = payload.isEdit === 'true' || payload.isEdit === true;
    const itemId = String(isEdit ? payload.dataId : Date.now());
    const petugas = payload.petugas || currentUser?.fullname || currentUser?.username || 'Admin';
    const newItem = {
      id: itemId,
      tanggal: payload.tanggal,
      id_karyawan: payload.id_karyawan,
      nama_karyawan: payload.nama_karyawan,
      periode: payload.periode,
      nominal: Number(payload.nominal),
      metode_pembayaran: payload.metode_pembayaran,
      uang_diterima: Number(payload.uang_diterima),
      kembalian: Number(payload.kembalian),
      petugas
    };

    const prevList = iuranList;
    const nextList = isEdit
      ? prevList.map(i => (String(i.id) === itemId ? newItem : i))
      : [newItem, ...prevList];
    setIuranList(nextList);
    refreshLocalDashboard({ iuran: nextList });

    pendingWritesRef.current += 1;
    writeVersionRef.current += 1;
    let res;
    try {
      // ID yang sama dikirim ke server (idempoten: kirim ulang tidak membuat baris dobel)
      res = await api.saveIuran({ ...payload, id: isEdit ? undefined : itemId, petugas });
    } finally {
      pendingWritesRef.current -= 1;
    }

    if (!res || res.success === false) {
      // Rollback tampilan lokal jika ditolak server (duplikat) atau koneksi gagal
      setIuranList(cur => (isEdit
        ? cur.map(i => (String(i.id) === itemId ? (prevList.find(p => String(p.id) === itemId) || i) : i))
        : cur.filter(i => String(i.id) !== itemId)));
      refreshLocalDashboard({ iuran: prevList });
      syncServerData();
      throw new Error(res?.message || 'Transaksi ditolak oleh server.');
    }

    // Refresh sinkronisasi agar data semua user (admin & bendahara) terupdate
    setTimeout(syncServerData, 500);
    return res;
  };

  const handleDeleteIuran = async (id) => {
    const prevList = iuranList;
    const nextList = prevList.filter(i => String(i.id) !== String(id));
    setIuranList(nextList);
    refreshLocalDashboard({ iuran: nextList });
    pendingWritesRef.current += 1;
    writeVersionRef.current += 1;
    let res;
    try {
      res = await api.deleteIuran(id);
    } finally {
      pendingWritesRef.current -= 1;
    }
    if (res && res.success === false && !res.authError) {
      Swal.fire({ icon: 'error', title: 'Gagal Menghapus Iuran', text: res.message || 'Transaksi tidak terhapus di server.' });
    }
    setTimeout(syncServerData, 500);
    return res || { success: true };
  };

  const handleSavePengeluaran = async (rawPayload) => {
    const payload = withClientId(rawPayload);
    const newItem = {
      id: payload.dataId || payload.id,
      tanggal: payload.tanggal,
      keterangan: payload.keterangan,
      nominal: Number(payload.nominal),
      kategori: payload.kategori
    };

    let nextList = [...pengeluaranList];
    if (payload.isEdit === 'true' || payload.isEdit === true) {
      const idx = nextList.findIndex(p => String(p.id) === String(payload.dataId));
      if (idx !== -1) nextList[idx] = newItem;
    } else {
      nextList = [newItem, ...nextList];
    }
    setPengeluaranList(nextList);
    refreshLocalDashboard({ pengeluaran: nextList });
    reportWrite(api.savePengeluaran(payload), 'Menyimpan Pengeluaran');
  };

  const handleDeletePengeluaran = async (id) => {
    const nextList = pengeluaranList.filter(p => String(p.id) !== String(id));
    setPengeluaranList(nextList);
    refreshLocalDashboard({ pengeluaran: nextList });
    reportWrite(api.deletePengeluaran(id), 'Menghapus Pengeluaran');
  };

  const handleSaveUndian = async (rawPayload) => {
    const payload = withClientId(rawPayload);
    const prevUndian = undianList;
    const prevKaryawan = karyawanList;
    const nextUndian = [
      {
        id: payload.id,
        tanggal: payload.tanggal,
        id_karyawan: payload.id_karyawan,
        nama_pemenang: payload.nama_pemenang,
        periode: payload.periode,
        status: payload.status || 'Bersedia',
        metode: payload.metode || 'Kocok',
        petugas: currentUser ? `${currentUser.fullname || currentUser.username} (@${currentUser.username})` : ''
      },
      ...undianList
    ];
    setUndianList(nextUndian);

    // Tidak Bersedia: status karyawan tetap "Belum"
    const isBersedia = (payload.status || 'Bersedia') === 'Bersedia';
    const nextKaryawan = karyawanList.map(k =>
      isBersedia && String(k.id) === String(payload.id_karyawan) ? { ...k, status: 'Sudah' } : k
    );
    setKaryawanList(nextKaryawan);
    refreshLocalDashboard({ undian: nextUndian, karyawan: nextKaryawan });

    pendingWritesRef.current += 1;
    writeVersionRef.current += 1;
    let res;
    try {
      res = await api.saveUndian(payload);
    } finally {
      pendingWritesRef.current -= 1;
    }
    if (!res || res.success === false) {
      setUndianList(prevUndian);
      setKaryawanList(prevKaryawan);
      refreshLocalDashboard({ undian: prevUndian, karyawan: prevKaryawan });
      syncServerData();
      throw new Error(res?.message || 'Hasil undian ditolak server.');
    }
    setTimeout(syncServerData, 500);
    return res;
  };

  const handleDeleteUndian = async (id) => {
    const item = undianList.find(u => String(u.id) === String(id));
    const nextUndian = undianList.filter(u => String(u.id) !== String(id));
    setUndianList(nextUndian);

    if (item && item.id_karyawan && (!item.status || item.status === 'Bersedia')) {
      const nextKaryawan = karyawanList.map(k =>
        String(k.id) === String(item.id_karyawan) ? { ...k, status: 'Belum' } : k
      );
      setKaryawanList(nextKaryawan);
      refreshLocalDashboard({ undian: nextUndian, karyawan: nextKaryawan });
    }
    reportWrite(api.deleteUndian(id), 'Menghapus Undian');
  };

  const handleSaveUser = async (payload) => {
    const res = await api.saveUser(payload);
    const updated = await api.getUsers();
    if (updated?.data) setUserList(updated.data);
    return res;
  };

  const handleDeleteUser = async (username) => {
    const res = await api.deleteUser(username);
    const updated = await api.getUsers();
    if (updated?.data) setUserList(updated.data);
    if (res && res.success === false) {
      Swal.fire({ icon: 'error', title: 'Gagal Menghapus User', text: res.message || 'User tidak terhapus.' });
    }
    return res;
  };

  const handleSaveInfo = async (infoText) => {
    setSettings(prev => ({ ...prev, info_dashboard: infoText }));
    setDashboardStats(prev => prev ? ({ ...prev, info: infoText }) : prev);
    const res = await api.saveSettingInfo(infoText);
    return res;
  };

  const handleSaveWA = async (templateText) => {
    setSettings(prev => ({ ...prev, wa_template: templateText }));
    const res = await api.saveSettingWA(templateText);
    return res;
  };

  // If not logged in:
  if (!currentUser) {
    if (activePage === 'download') {
      return (
        <div className="min-h-screen bg-[#0b1120] text-slate-100 p-4 sm:p-8 flex flex-col justify-between selection:bg-blue-600 selection:text-white">
          <div className="max-w-5xl w-full mx-auto my-auto">
            <DownloadPage onNavigate={handleNavigate} currentUser={null} />
          </div>
          <div className="text-center pt-2 pb-6">
            <button
              onClick={() => handleNavigate('login')}
              className="px-6 py-3 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-2xl border border-white/15 backdrop-blur-xs shadow-md transition-all cursor-pointer inline-flex items-center gap-2"
            >
              <span>← Kembali ke Halaman Masuk (Login)</span>
            </button>
          </div>
        </div>
      );
    }

    return (
      <>
        {showSplash && <SplashScreen onFinish={() => setShowSplash(false)} />}
        <Login
          onLoginSuccess={handleLogin}
          onLoginGuest={handleLoginGuest}
          onNavigate={handleNavigate}
        />
      </>
    );
  }

  const isTamu = currentUser.role === 'Tamu';
  const isAdmin = currentUser.role === 'Superadmin';

  return (
    <>
      {showSplash && <SplashScreen onFinish={() => setShowSplash(false)} />}
      <div className="min-h-screen bg-[#f8fafc] text-slate-800 flex">
      {/* Sidebar Navigation */}
      <Sidebar
        activePage={activePage}
        onNavigate={handleNavigate}
        currentUser={currentUser}
        onLogout={handleLogout}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        unpaidCount={unpaidCount}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-72">
        <Navbar
          isSyncing={isSyncing}
          onSync={syncServerData}
          onNavigate={handleNavigate}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto pb-24 lg:pb-12">
          {activePage === 'dashboard' && (
            <Dashboard
              stats={dashboardStats}
              loading={false}
              onNavigate={handleNavigate}
              currentUser={currentUser}
            />
          )}

          {activePage === 'download' && (
            <DownloadPage
              onNavigate={handleNavigate}
              currentUser={currentUser}
            />
          )}

          {!isTamu && isAdmin && activePage === 'karyawan' && (
            <Karyawan
              karyawanList={karyawanList}
              onSave={handleSaveKaryawan}
              onDelete={handleDeleteKaryawan}
              onResetAllStatus={handleResetStatusKaryawan}
              loading={false}
            />
          )}

          {!isTamu && activePage === 'iuran' && (
            <Iuran
              iuranList={iuranList}
              karyawanList={karyawanList}
              currentUser={currentUser}
              onSave={handleSaveIuran}
              onDelete={handleDeleteIuran}
              onSync={syncServerData}
              loading={isSyncing}
            />
          )}

          {!isTamu && activePage === 'pengeluaran' && (
            <Pengeluaran
              pengeluaranList={pengeluaranList}
              onSave={handleSavePengeluaran}
              onDelete={handleDeletePengeluaran}
              loading={false}
            />
          )}

          {!isTamu && activePage === 'undian' && (
            <Undian
              undianList={undianList}
              karyawanList={karyawanList}
              onSave={handleSaveUndian}
              onDelete={handleDeleteUndian}
              loading={false}
            />
          )}

          {!isTamu && activePage === 'rekap' && (
            <Rekap
              iuranList={iuranList}
              karyawanList={karyawanList}
              waTemplate={settings?.wa_template}
              loading={false}
            />
          )}

          {!isTamu && isAdmin && activePage === 'setting' && (
            <Setting
              settings={settings}
              onSaveInfo={handleSaveInfo}
              onSaveWA={handleSaveWA}
              apiService={api}
              loading={false}
            />
          )}

          {!isTamu && isAdmin && activePage === 'user' && (
            <UserManagement
              userList={userList}
              onSave={handleSaveUser}
              onDelete={handleDeleteUser}
              loading={false}
            />
          )}
        </main>

        {/* Mobile Bottom Navigation for PWA */}
        <BottomNav
          activePage={activePage}
          onNavigate={handleNavigate}
          onOpenSidebar={() => setSidebarOpen(true)}
          unpaidCount={unpaidCount}
          isTamu={isTamu}
        />
      </div>
    </div>
    </>
  );
}
