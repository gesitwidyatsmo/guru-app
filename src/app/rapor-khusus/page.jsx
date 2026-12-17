'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import Swal from 'sweetalert2';
import {
	Sparkles,
	UserCheck,
	Printer,
	Clock,
	Save,
	Loader2,
	RefreshCw,
	AlertTriangle,
	FileSpreadsheet,
	LogIn,
	BookOpen,
} from 'lucide-react';
import Loader from '@/app/components/loading';
import LembarNilaiCeklisEditor from '@/components/rapor-khusus/LembarNilaiCeklisEditor';
import LembarBiodataEditable from '@/components/rapor-khusus/LembarBiodataEditable';
import RaporKhususPreviewPrint from '@/components/rapor-khusus/RaporKhususPreviewPrint';

const WORKSPACE_TABS = [
	{ key: 'nilai', label: 'Nilai & Ceklis', shortLabel: 'Nilai', icon: FileSpreadsheet },
	{ key: 'biodata', label: 'Biodata Siswa', shortLabel: 'Biodata', icon: UserCheck },
	{ key: 'cetak', label: 'Cetak Rapor', shortLabel: 'Cetak', icon: Printer },
];

export default function RaporKhususPage() {
	const [loading, setLoading] = useState(true);
	const [errorMsg, setErrorMsg] = useState('');
	const [expiredInfo, setExpiredInfo] = useState(null);

	const [statusInfo, setStatusInfo] = useState(null);
	const [tahunAjaran, setTahunAjaran] = useState('2026/2027');
	const [semester, setSemester] = useState(1);
	const [semesterLabel, setSemesterLabel] = useState('1 (Ganjil)');
	const [sekolah, setSekolah] = useState({});
	const [kkaConfig, setKkaConfig] = useState(null);

	const [students, setStudents] = useState([]);
	const [activeStudentId, setActiveStudentId] = useState('');
	const [activeTab, setActiveTab] = useState('nilai');

	const [dirtyBiodata, setDirtyBiodata] = useState({});
	const [dirtyRapor, setDirtyRapor] = useState({});
	const [savingBiodata, setSavingBiodata] = useState(false);
	const [savingRapor, setSavingRapor] = useState(false);

	const fetchData = useCallback(async (showSpinner = true) => {
		try {
			if (showSpinner) setLoading(true);
			setErrorMsg('');
			const res = await fetch('/api/rapor-khusus', { cache: 'no-store' });
			const json = await res.json().catch(() => ({}));

			if (res.status === 410 || json?.expired) {
				setExpiredInfo({
					message: json?.error || 'Masa akses halaman khusus sementara telah berakhir.',
					expiresAt: json?.expires_at || '',
				});
				return;
			}

			if (!res.ok) {
				throw new Error(json?.error || 'Gagal memuat data halaman khusus.');
			}

			setExpiredInfo(null);
			setStatusInfo(json.status || null);
			setTahunAjaran(json.tahun_ajaran || '2026/2027');
			setSemester(json.semester || 1);
			setSemesterLabel(json.semester_label || '1 (Ganjil)');
			setSekolah(json.sekolah || {});
			setKkaConfig(json.kka_config || null);

			const loadedStudents = json.students || [];
			setStudents(loadedStudents);
			setActiveStudentId((prev) =>
				prev && loadedStudents.some((s) => s.siswa?.id === prev)
					? prev
					: loadedStudents[0]?.siswa?.id || ''
			);
		} catch (err) {
			console.error('Error load /rapor-khusus:', err);
			setErrorMsg(err?.message || 'Terjadi kesalahan saat memuat data.');
		} finally {
			if (showSpinner) setLoading(false);
		}
	}, []);

	useEffect(() => {
		fetchData(true);
	}, [fetchData]);

	const activeStudent = useMemo(
		() => students.find((s) => s.siswa?.id === activeStudentId) || students[0] || null,
		[students, activeStudentId]
	);

	const updateStudentEntry = useCallback((siswaId, updater) => {
		setStudents((prev) =>
			prev.map((entry) => {
				if (entry.siswa?.id !== siswaId) return entry;
				return typeof updater === 'function' ? updater(entry) : { ...entry, ...updater };
			})
		);
	}, []);

	const handleBiodataFieldChange = useCallback(
		(field, value) => {
			if (!activeStudent?.siswa?.id) return;
			const sid = activeStudent.siswa.id;
			setDirtyBiodata((prev) => ({ ...prev, [sid]: true }));
			updateStudentEntry(sid, (entry) => ({
				...entry,
				siswa: {
					...entry.siswa,
					[field]: value,
					...(field === 'no_hp' ? { telepon_siswa: value } : {}),
					...(field === 'nama_wali' ? { wali_siswa: value } : {}),
				},
			}));
		},
		[activeStudent, updateStudentEntry]
	);

	const handleBiodataBatchChange = useCallback(
		(patch) => {
			if (!activeStudent?.siswa?.id) return;
			const sid = activeStudent.siswa.id;
			setDirtyBiodata((prev) => ({ ...prev, [sid]: true }));
			updateStudentEntry(sid, (entry) => ({
				...entry,
				siswa: {
					...entry.siswa,
					...patch,
				},
			}));
		},
		[activeStudent, updateStudentEntry]
	);

	const handleUpdateRaporStudent = useCallback(
		(updater) => {
			if (!activeStudent?.siswa?.id) return;
			const sid = activeStudent.siswa.id;
			setDirtyRapor((prev) => ({ ...prev, [sid]: true }));
			updateStudentEntry(sid, updater);
		},
		[activeStudent, updateStudentEntry]
	);

	const handleSaveBiodata = async (targetEntry = activeStudent, silent = false) => {
		const entry = targetEntry || activeStudent;
		const sid = entry?.siswa?.id;
		if (!sid) return false;

		try {
			setSavingBiodata(true);
			const res = await fetch('/api/rapor-khusus', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'save_biodata',
					siswa_id: sid,
					biodata: entry.siswa,
				}),
			});
			const json = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(json?.error || 'Gagal menyimpan biodata.');

			if (json.siswa) {
				updateStudentEntry(sid, (prev) => ({
					...prev,
					siswa: {
						...prev.siswa,
						...json.siswa,
					},
				}));
			}
			setDirtyBiodata((prev) => ({ ...prev, [sid]: false }));

			if (!silent) {
				Swal.fire({
					icon: 'success',
					title: 'Tersimpan',
					text: json.message || 'Biodata siswa berhasil diperbarui di database.',
					timer: 1500,
					showConfirmButton: false,
				});
			}
			return true;
		} catch (err) {
			Swal.fire({
				icon: 'error',
				title: 'Gagal',
				text: err?.message || 'Terjadi kesalahan saat menyimpan biodata.',
			});
			return false;
		} finally {
			setSavingBiodata(false);
		}
	};

	const handleSaveRapor = async (targetEntry = activeStudent, silent = false) => {
		const entry = targetEntry || activeStudent;
		const sid = entry?.siswa?.id;
		if (!sid) return false;

		try {
			setSavingRapor(true);
			const res = await fetch('/api/rapor-khusus', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'save_rapor',
					siswa_id: sid,
					semester,
					tahun_ajaran: tahunAjaran,
					mapels: (entry.mapels || []).map((m) => ({
						mapel_id: m.id,
						nilai_akhir: m.nilai_akhir,
						tp_ids: (m.tp_list || []).map((tp) => tp.id),
						tp_scores: m.tp_scores || {},
						deskripsi_tertinggi: m.deskripsi_tertinggi || '',
						deskripsi_terendah: m.deskripsi_terendah || '',
					})),
					ekskul_mapels: (entry.ekskul_mapels || []).map((em) => ({
						id: em.id,
						nilai_akhir: em.nilai_akhir,
						deskripsi_tertinggi: em.deskripsi_tertinggi || '',
					})),
					ekstrakurikuler: entry.ekstrakurikuler || [],
					ketidakhadiran: entry.ketidakhadiran || {
						sakit: 0,
						izin: 0,
						tanpa_keterangan: 0,
						catatan_wali_kelas: '',
					},
				}),
			});
			const json = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(json?.error || 'Gagal menyimpan nilai rapor.');

			setDirtyRapor((prev) => ({ ...prev, [sid]: false }));
			if (!silent) {
				Swal.fire({
					icon: 'success',
					title: 'Tersimpan',
					text: json.message || 'Seluruh nilai, ceklis TP, ekskul, dan catatan berhasil disimpan!',
					timer: 1500,
					showConfirmButton: false,
				});
			}
			return true;
		} catch (err) {
			Swal.fire({
				icon: 'error',
				title: 'Gagal',
				text: err?.message || 'Terjadi kesalahan saat menyimpan nilai.',
			});
			return false;
		} finally {
			setSavingRapor(false);
		}
	};

	const handleSaveActiveAll = async () => {
		if (!activeStudent?.siswa?.id) return;
		const sid = activeStudent.siswa.id;
		const needBio = Boolean(dirtyBiodata[sid]);
		const needRapor = Boolean(dirtyRapor[sid]);

		let bioOk = true;
		let raporOk = true;
		if (needBio) bioOk = await handleSaveBiodata(activeStudent, true);
		if (needRapor || !needBio) raporOk = await handleSaveRapor(activeStudent, true);

		if (bioOk && raporOk) {
			Swal.fire({
				icon: 'success',
				title: 'Tersimpan',
				text: `Data rapor dan biodata ${activeStudent.siswa.nama_lengkap} berhasil disimpan!`,
				timer: 1500,
				showConfirmButton: false,
			});
		}
	};

	const handleRefresh = async () => {
		const hasAnyDirty =
			Object.values(dirtyBiodata).some(Boolean) || Object.values(dirtyRapor).some(Boolean);
		if (hasAnyDirty) {
			const res = await Swal.fire({
				icon: 'warning',
				title: 'Ada Perubahan Belum Disimpan',
				text: 'Muat ulang akan menimpa perubahan yang belum disimpan. Lanjutkan?',
				showCancelButton: true,
				confirmButtonText: 'Ya, Muat Ulang',
				cancelButtonText: 'Batal',
			});
			if (!res.isConfirmed) return;
		}
		setDirtyBiodata({});
		setDirtyRapor({});
		await fetchData(true);
	};

	const activeSid = activeStudent?.siswa?.id || '';
	const isActiveBiodataDirty = Boolean(dirtyBiodata[activeSid]);
	const isActiveRaporDirty = Boolean(dirtyRapor[activeSid]);

	if (expiredInfo) {
		return (
			<div className='min-h-screen bg-[#FFFDF5] text-black font-sans flex items-center justify-center p-6'>
				<div className='bg-white border-2 border-black p-6 sm:p-8 shadow-[4px_4px_0px_0px_#0D0D0D] text-center max-w-xl w-full'>
					<div className='w-14 h-14 bg-rose-100 border-2 border-black flex items-center justify-center mx-auto mb-4'>
						<AlertTriangle className='w-7 h-7 text-rose-600' strokeWidth={2.5} />
					</div>
					<h2 className='text-lg sm:text-xl font-black text-black mb-2'>
						Akses Halaman Khusus Telah Berakhir
					</h2>
					<p className='text-sm text-gray-700 font-bold mb-6'>{expiredInfo.message}</p>
					<Link
						href='/login'
						className='inline-flex items-center gap-2 px-4 py-2 bg-[#F5C518] text-black font-black border-2 border-black shadow-[2px_2px_0px_0px_#0D0D0D] hover:shadow-none hover:translate-x-0.5 hover:translate-y-0.5 transition-all text-xs sm:text-sm cursor-pointer'>
						<LogIn className='w-4 h-4' strokeWidth={2.5} />
						Masuk ke Portal Guru App
					</Link>
				</div>
			</div>
		);
	}

	return (
		<div className='min-h-screen print:min-h-0 bg-[#FFFDF5] print:bg-transparent text-black font-sans'>
			{/* =================================================================== */}
			{/* TOP HEADER: IDENTIK DENGAN ERAPOR LAYOUT CLIENT                     */}
			{/* =================================================================== */}
			<header className='bg-white border-b-[3px] border-black sticky top-0 z-40 shadow-[0_4px_0px_0px_#0D0D0D] print:hidden'>
				{/* Baris Atas: Brand & Info Periode */}
				<div className='max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2 sm:py-2.5'>
					<div className='flex items-center justify-between gap-2 sm:gap-3'>
						{/* Sisi Kiri: Identitas Modul */}
						<div className='flex items-center gap-2 sm:gap-3 min-w-0'>
							<div
								className='w-8 h-8 sm:w-10 sm:h-10 shrink-0 bg-[#F5C518] text-black border-2 border-black rounded-none shadow-[2px_2px_0px_0px_#0D0D0D] sm:shadow-[2.5px_2.5px_0px_0px_#0D0D0D] flex items-center justify-center'
								title='Portal E-Rapor Khusus'>
								<BookOpen className='w-4 h-4 sm:w-5 sm:h-5 shrink-0' strokeWidth={2.5} />
							</div>

							<div className='min-w-0'>
								<div className='flex items-center gap-1.5 sm:gap-2 flex-wrap'>
									<span className='px-1.5 py-0.2 bg-black text-[#F5C518] text-[9px] font-black uppercase tracking-wider rounded-none shrink-0'>
										Kurikulum Merdeka
									</span>
									<span className='px-1.5 py-0.2 bg-[#00A693] text-white text-[9px] font-black uppercase tracking-wider rounded-none shrink-0'>
										Akses Khusus Sementara
									</span>
									<span className='text-[10px] sm:text-[11px] font-bold text-gray-600 truncate hidden md:inline'>
										Fase D • {sekolah.nama_sekolah || 'SMP IT Tebuireng 4 Al-Ishlah'}
									</span>
								</div>
								<h1 className='text-sm sm:text-xl font-black text-black tracking-tight leading-tight truncate mt-0.5'>
									E-RAPOR DIGITAL
								</h1>
							</div>
						</div>

						{/* Sisi Kanan: Chip Periode Akademik & Masa Berlaku */}
						<div className='flex items-center gap-2 shrink-0 flex-wrap justify-end'>
							{statusInfo && (
								<span className='hidden sm:inline-flex items-center gap-1 px-2.5 py-1 bg-amber-100 text-amber-950 border-2 border-black rounded-xl text-[11px] font-black'>
									<Clock className='w-3.5 h-3.5 shrink-0' />
									<span>Aktif s.d. {statusInfo.expiresLabel}</span>
								</span>
							)}
							<span className='px-2.5 py-1 bg-white text-black border-2 border-black rounded-xl shadow-[2px_2px_0px_0px_#000] text-[11px] sm:text-xs font-black'>
								{tahunAjaran} • Sem {semester}
							</span>
						</div>
					</div>
				</div>

				{/* Baris Bawah: Contextual Navigation Bar (Siswa Khusus + 3 Tab E-Rapor) */}
				<div className='border-t-2 border-black bg-[#F8F7F0]'>
					<div className='max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 py-1.5 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden'>
						<div className='flex items-center justify-between gap-2 sm:gap-3 py-0.5 min-w-max flex-nowrap'>
							{/* Pemilih 2 Siswa Khusus */}
							<div className='flex items-center gap-1.5 sm:gap-2 shrink-0'>
								{students.map((entry, idx) => {
									const s = entry.siswa || {};
									const isSelected = s.id === activeSid;
									const isEntryDirty = Boolean(dirtyBiodata[s.id] || dirtyRapor[s.id]);
									return (
										<button
											key={s.id}
											type='button'
											onClick={() => setActiveStudentId(s.id)}
											className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-black transition-all cursor-pointer rounded-xl border-2 border-black shrink-0 whitespace-nowrap ${
												isSelected
													? 'bg-[#00A693] text-white shadow-[2px_2px_0px_0px_#000]'
													: 'bg-white text-gray-800 hover:bg-yellow-100'
											}`}>
											<span
												className={`w-4 h-4 rounded text-[10px] font-black flex items-center justify-center ${
													isSelected ? 'bg-black text-[#F5C518]' : 'bg-gray-200 text-black'
												}`}>
												{idx + 1}
											</span>
											<span>{s.nama_lengkap}</span>
											<span className='opacity-80 text-[10px] hidden sm:inline'>
												({entry.kelas?.nama_kelas || s.kelas})
											</span>
											{isEntryDirty && (
												<span
													className='w-2 h-2 rounded-full bg-yellow-300 border border-black'
													title='Ada perubahan belum disimpan'
												/>
											)}
										</button>
									);
								})}
							</div>

							<div className='w-px h-5 bg-black/20 shrink-0' />

							{/* Tab Navigasi ala ERaporLayoutClient */}
							<nav className='flex items-center gap-1.5 sm:gap-2 shrink-0 flex-nowrap'>
								{WORKSPACE_TABS.map((tab) => {
									const Icon = tab.icon;
									const isCurrent = activeTab === tab.key;
									const hasBadge =
										(tab.key === 'nilai' && isActiveRaporDirty) ||
										(tab.key === 'biodata' && isActiveBiodataDirty);
									return (
										<button
											key={tab.key}
											type='button'
											onClick={() => setActiveTab(tab.key)}
											className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-black transition-all cursor-pointer rounded-xl border-2 border-black shrink-0 whitespace-nowrap ${
												isCurrent
													? 'bg-[#F5C518] text-black shadow-[2px_2px_0px_0px_#000]'
													: 'bg-white text-gray-800 hover:bg-yellow-100'
											}`}>
											<Icon className='w-3.5 h-3.5 shrink-0' />
											<span className='hidden sm:inline'>{tab.label}</span>
											<span className='inline sm:hidden'>{tab.shortLabel}</span>
											{hasBadge && (
												<span className='w-2 h-2 rounded-full bg-rose-500 border border-black' />
											)}
										</button>
									);
								})}
							</nav>

							<div className='flex items-center gap-1.5 shrink-0'>
								<button
									type='button'
									onClick={handleRefresh}
									title='Muat ulang data dari database'
									className='p-1.5 bg-white hover:bg-gray-100 text-black border-2 border-black rounded-xl shadow-[2px_2px_0px_0px_#000] cursor-pointer'>
									<RefreshCw className='w-3.5 h-3.5' />
								</button>
								<button
									type='button'
									onClick={handleSaveActiveAll}
									disabled={savingBiodata || savingRapor || !activeStudent}
									className='flex items-center gap-1.5 px-3 py-1.5 bg-emerald-300 hover:bg-emerald-400 text-black text-xs font-black border-2 border-black rounded-xl shadow-[2px_2px_0px_0px_#000] disabled:opacity-50 cursor-pointer shrink-0 whitespace-nowrap'>
									{savingBiodata || savingRapor ? (
										<Loader2 className='w-3.5 h-3.5 animate-spin' />
									) : (
										<Save className='w-3.5 h-3.5' />
									)}
									<span>Simpan Semua</span>
								</button>
							</div>
						</div>
					</div>
				</div>
			</header>

			{/* =================================================================== */}
			{/* KONTEN UTAMA                                                        */}
			{/* =================================================================== */}
			<main className='max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8 print:p-0 print:m-0 print:max-w-none'>
				{loading ? (
					<div className='p-16 text-center bg-white border-3 border-black rounded-2xl shadow-[4px_4px_0px_0px_#000] space-y-4'>
						<Loader />
						<p className='text-sm font-black text-black'>Menyiapkan data E-Rapor khusus...</p>
						<p className='text-xs font-bold text-gray-500'>
							Memuat data Nadhif Asyamarakhondi &amp; Al Kahfi Maladewa Safi&apos;i
						</p>
					</div>
				) : errorMsg ? (
					<div className='p-10 text-center bg-white border-2 border-black rounded-2xl shadow-[4px_4px_0px_0px_#000] space-y-3'>
						<AlertTriangle className='w-8 h-8 mx-auto text-rose-500' />
						<h3 className='text-base font-black text-black'>Gagal Memuat Data E-Rapor</h3>
						<p className='text-xs font-medium text-gray-600 max-w-md mx-auto'>{errorMsg}</p>
						<button
							type='button'
							onClick={() => fetchData(true)}
							className='inline-flex items-center gap-1.5 px-4 py-2 bg-yellow-300 hover:bg-yellow-400 text-black font-black text-xs rounded-xl border-2 border-black shadow-[2px_2px_0px_0px_#000] cursor-pointer'>
							<RefreshCw className='w-3.5 h-3.5' />
							<span>Coba Muat Ulang</span>
						</button>
					</div>
				) : (
					<>
						{activeStudent && activeTab === 'nilai' && (
							<LembarNilaiCeklisEditor
								studentEntry={activeStudent}
								sekolah={sekolah}
								semester={semester}
								semesterLabel={semesterLabel}
								tahunAjaran={tahunAjaran}
								onUpdateStudent={handleUpdateRaporStudent}
								onSave={() => handleSaveRapor(activeStudent, false)}
								saving={savingRapor}
								isDirty={isActiveRaporDirty}
							/>
						)}

						{activeStudent && activeTab === 'biodata' && (
							<LembarBiodataEditable
								siswa={activeStudent.siswa}
								sekolah={sekolah}
								onChangeField={handleBiodataFieldChange}
								onBatchChange={handleBiodataBatchChange}
								onSave={() => handleSaveBiodata(activeStudent, false)}
								saving={savingBiodata}
								isDirty={isActiveBiodataDirty}
							/>
						)}

						{activeStudent && activeTab === 'cetak' && (
							<RaporKhususPreviewPrint
								studentEntry={activeStudent}
								sekolah={sekolah}
								semester={semester}
								semesterLabel={semesterLabel}
								tahunAjaran={tahunAjaran}
								kkaConfig={kkaConfig}
							/>
						)}
					</>
				)}
			</main>
		</div>
	);
}
