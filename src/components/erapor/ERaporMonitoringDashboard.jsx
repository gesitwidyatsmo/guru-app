'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import Swal from 'sweetalert2';
import * as XLSX from 'xlsx';
import {
	Activity,
	AlertTriangle,
	BookOpen,
	CheckCircle2,
	ClipboardCheck,
	Copy,
	Download,
	Eye,
	FileDown,
	FileText,
	Filter,
	Grid,
	ImageDown,
	Info,
	Layers,
	Lock,
	Printer,
	RefreshCw,
	Search,
	ShieldCheck,
	Unlock,
	Users,
	X,
} from 'lucide-react';
import Loader from '@/app/components/loading';
import AcademicPeriodChip, { ArchiveBanner } from '@/app/components/AcademicPeriodChip';
import { useAcademic } from '@/context/AcademicContext';
import {
	exportMatrixPerTingkatToJpg,
	exportMatrixStackedToJpg,
	filterMatrixRowsForKelasSubset,
} from '@/lib/eraporMatrixJpg';
import { exportMatrixTableToPdf } from '@/lib/eraporMatrixPdf';

function formatDateTimeShort(iso) {
	if (!iso) return '-';
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return '-';
	return d.toLocaleString('id-ID', {
		day: '2-digit',
		month: 'short',
		year: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
	});
}

function getStatusBadgeClass(status) {
	if (status === 'selesai') return 'bg-emerald-200 text-emerald-950 border-black';
	if (status === 'parsial') return 'bg-amber-200 text-amber-950 border-black';
	return 'bg-rose-200 text-rose-950 border-black';
}

function getStatusLabel(status) {
	if (status === 'selesai') return '100%';
	if (status === 'parsial') return 'Parsial';
	return 'Belum';
}

export default function ERaporMonitoringDashboard({ mode = 'kepsek', cetakHref = '/kepsek/rapor/cetak' }) {
	const isReadOnly = mode === 'kepsek';
	const { tahunAjar, semester: academicSemester } = useAcademic();
	const tahunAjaran = tahunAjar || '2026/2027';
	const semester = academicSemester || 1;

	const [data, setData] = useState(null);
	const [loading, setLoading] = useState(true);
	const [errorMsg, setErrorMsg] = useState('');
	const [activeTab, setActiveTab] = useState('kelas'); // 'kelas' | 'matrix' | 'guru'
	const [toastMsg, setToastMsg] = useState(null);
	const [updatingKelasId, setUpdatingKelasId] = useState('');

	// Filter Tab 1: Per Kelas
	const [kelasSearch, setKelasSearch] = useState('');
	const [kelasTingkatFilter, setKelasTingkatFilter] = useState('ALL');
	const [kelasPrintFilter, setKelasPrintFilter] = useState('ALL');
	const [detailKelas, setDetailKelas] = useState(null);

	// Filter Tab 2: Matriks Mapel × Kelas
	const [matrixMode, setMatrixMode] = useState('both'); // 'kuan' | 'kual' | 'both'
	const [matrixTingkatFilter, setMatrixTingkatFilter] = useState('ALL'); // 'ALL' | 'VII' | 'VIII' | 'IX'
	const [selectedCell, setSelectedCell] = useState(null);

	// Filter Tab 3: Per Guru
	const [guruSearch, setGuruSearch] = useState('');
	const [guruStatusFilter, setGuruStatusFilter] = useState('ALL');

	const showToast = useCallback((msg, type = 'success') => {
		setToastMsg({ msg, type });
		setTimeout(() => setToastMsg(null), 3500);
	}, []);

	const fetchMonitoring = useCallback(async () => {
		try {
			setLoading(true);
			setErrorMsg('');
			const url = `/api/erapor/monitoring?tahun_ajaran=${encodeURIComponent(tahunAjaran)}&semester=${semester}`;
			const res = await fetch(url, { cache: 'no-store' });
			if (!res.ok) {
				const errJson = await res.json().catch(() => ({}));
				throw new Error(errJson.error || 'Gagal memuat data monitoring E-Rapor.');
			}
			const json = await res.json();
			setData(json);
		} catch (err) {
			console.error('Error fetch monitoring E-Rapor:', err);
			setErrorMsg(err.message || 'Terjadi kesalahan saat memuat data monitoring.');
		} finally {
			setLoading(false);
		}
	}, [tahunAjaran, semester]);

	useEffect(() => {
		fetchMonitoring();
	}, [fetchMonitoring]);

	const summary = useMemo(
		() =>
			data?.summary || {
				total_kelas: 0,
				total_siswa_aktif: 0,
				total_mapel_kelas: 0,
				mapel_kuantitatif_selesai: 0,
				mapel_kuantitatif_parsial: 0,
				mapel_kuantitatif_belum: 0,
				persen_kuantitatif: 0,
				mapel_kualitatif_selesai: 0,
				mapel_kualitatif_parsial: 0,
				mapel_kualitatif_belum: 0,
				persen_kualitatif: 0,
				kelas_printed_complete: 0,
				kelas_belum_print: 0,
				kelas_needs_reprint: 0,
				kelas_siap_cetak: 0,
				kelas_locked_wali: 0,
				absensi_selesai_kelas: 0,
				catatan_selesai_kelas: 0,
				ekskul_selesai_kelas: 0,
				pleno_selesai_kelas: 0,
				is_locked_global: false,
				locked_at_global: null,
			},
		[data]
	);

	const filteredKelasList = useMemo(() => {
		const list = data?.kelas_list || [];
		const q = kelasSearch.trim().toLowerCase();
		return list.filter((k) => {
			if (kelasTingkatFilter !== 'ALL' && k.tingkat !== kelasTingkatFilter) return false;
			if (kelasPrintFilter === 'PRINTED' && !k.is_printed_complete) return false;
			if (kelasPrintFilter === 'NOT_PRINTED' && k.is_printed_complete) return false;
			if (kelasPrintFilter === 'REPRINT' && !k.needs_reprint) return false;
			if (q) {
				const matchNama = String(k.nama_kelas || '').toLowerCase().includes(q);
				const matchWali = String(k.wali_nama || '').toLowerCase().includes(q);
				if (!matchNama && !matchWali) return false;
			}
			return true;
		});
	}, [data, kelasSearch, kelasTingkatFilter, kelasPrintFilter]);

	const filteredGuruList = useMemo(() => {
		const list = data?.guru_list || [];
		const q = guruSearch.trim().toLowerCase();
		return list.filter((g) => {
			const kuanPending = g.total_penugasan - g.kuan_selesai;
			const kualPending = g.total_penugasan - g.kual_selesai;
			const isAllDone = kuanPending === 0 && kualPending === 0;

			if (guruStatusFilter === 'PENDING' && isAllDone) return false;
			if (guruStatusFilter === 'KUAN_PENDING' && kuanPending === 0) return false;
			if (guruStatusFilter === 'KUAL_PENDING' && kualPending === 0) return false;
			if (guruStatusFilter === 'DONE' && !isAllDone) return false;

			if (q) {
				const matchGuru = String(g.guru_nama || '').toLowerCase().includes(q);
				const matchItem = (g.items || []).some(
					(it) =>
						String(it.kelas_nama || '').toLowerCase().includes(q) ||
						String(it.mapel_nama || '').toLowerCase().includes(q) ||
						String(it.mapel_resmi || '').toLowerCase().includes(q)
				);
				if (!matchGuru && !matchItem) return false;
			}
			return true;
		});
	}, [data, guruSearch, guruStatusFilter]);

	const displayedMatrix = useMemo(() => {
		const raw = data?.matrix;
		if (!raw) return { mapels: [], kelas: [], cells: {}, wali_rows: [], wali_cells: {} };
		if (matrixTingkatFilter === 'ALL') return raw;
		const filteredKelas = (raw.kelas || []).filter((k) => k.tingkat === matrixTingkatFilter);
		const sliced = filterMatrixRowsForKelasSubset(raw, filteredKelas);
		return {
			...raw,
			kelas: filteredKelas,
			mapels: sliced.mapels,
			wali_rows: sliced.wali_rows,
		};
	}, [data, matrixTingkatFilter]);

	const handleTogglePrintStatus = async (kelasItem) => {
		if (isReadOnly) return;
		const nextState = !kelasItem.is_printed_complete;
		const confirmRes = await Swal.fire({
			icon: 'question',
			title: nextState ? `Tandai ${kelasItem.nama_kelas} Selesai Cetak?` : `Batalkan Status Cetak ${kelasItem.nama_kelas}?`,
			text: nextState
				? 'Kelas ini akan tercatat sudah selesai dicetak pada periode ini.'
				: 'Status cetak kelas ini akan dikembalikan menjadi Belum Dicetak.',
			showCancelButton: true,
			confirmButtonText: nextState ? 'Ya, Tandai Selesai' : 'Ya, Batalkan',
			cancelButtonText: 'Tutup',
		});
		if (!confirmRes.isConfirmed) return;

		try {
			setUpdatingKelasId(kelasItem.id);
			const res = await fetch('/api/erapor/print-status', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					kelas_id: kelasItem.id,
					tahun_ajaran: tahunAjaran,
					semester,
					is_printed_complete: nextState,
				}),
			});
			const json = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(json.error || 'Gagal memperbarui status cetak.');
			showToast(
				nextState
					? `Kelas ${kelasItem.nama_kelas} ditandai selesai cetak.`
					: `Status cetak kelas ${kelasItem.nama_kelas} direset.`
			);
			await fetchMonitoring();
		} catch (err) {
			Swal.fire({ icon: 'error', title: 'Gagal', text: err.message });
		} finally {
			setUpdatingKelasId('');
		}
	};

	const handleCopyWhatsAppReminder = async () => {
		const list = (data?.guru_list || []).filter(
			(g) => g.kuan_selesai < g.total_penugasan || g.kual_selesai < g.total_penugasan
		);

		if (list.length === 0) {
			showToast('Semua guru sudah menuntaskan nilai Kuantitatif & Kualitatif!', 'success');
			return;
		}

		const lines = [
			`*PENGINGAT PENGISIAN E-RAPOR*`,
			`Periode: ${tahunAjaran} • Semester ${semester}`,
			``,
			`Mohon Bapak/Ibu Guru berikut melengkapi penyimpanan nilai E-Rapor:`,
			``,
		];

		list.forEach((g, idx) => {
			const pendingItems = (g.items || [])
				.filter((it) => it.kuan_status !== 'selesai' || it.kual_status !== 'selesai')
				.map((it) => {
					const tags = [];
					if (it.kuan_status !== 'selesai') tags.push(`Kuan ${it.kuan_count}/${it.total_siswa}`);
					if (it.kual_status !== 'selesai') tags.push(`Kual ${it.kual_count}/${it.total_siswa}`);
					return `${it.kelas_nama} - ${it.mapel_nama} (${tags.join(', ')})`;
				});
			lines.push(`${idx + 1}. *${g.guru_nama}*`);
			pendingItems.forEach((p) => lines.push(`   • ${p}`));
		});

		const text = lines.join('\n');
		try {
			await navigator.clipboard.writeText(text);
			showToast(`Daftar pengingat ${list.length} guru berhasil disalin untuk WhatsApp!`);
		} catch {
			Swal.fire({
				title: 'Salin Pengingat WhatsApp',
				input: 'textarea',
				inputValue: text,
				confirmButtonText: 'Tutup',
			});
		}
	};

	const handleExportExcel = () => {
		if (!data) return;
		const wb = XLSX.utils.book_new();

		const kelasRows = (data.kelas_list || []).map((k, idx) => ({
			No: idx + 1,
			Kelas: k.nama_kelas,
			Tingkat: k.tingkat,
			'Wali Kelas': k.wali_nama,
			'Siswa Aktif': k.total_siswa,
			'Total Mapel': k.total_mapel,
			'Kuantitatif Selesai': k.mapel_kuantitatif_selesai,
			'Kuantitatif Parsial': k.mapel_kuantitatif_parsial,
			'Kuantitatif Belum': k.mapel_kuantitatif_belum,
			'Persen Kuantitatif (%)': k.persen_kuantitatif,
			'Kualitatif Selesai': k.mapel_kualitatif_selesai,
			'Kualitatif Parsial': k.mapel_kualitatif_parsial,
			'Kualitatif Belum': k.mapel_kualitatif_belum,
			'Persen Kualitatif (%)': k.persen_kualitatif,
			'Absensi Wali': `${k.absensi_count}/${k.total_siswa}`,
			'Catatan Wali': `${k.catatan_wali_count}/${k.total_siswa}`,
			'Ekskul Siswa': `${k.ekskul_count}/${k.total_siswa}`,
			...(semester === 2 ? { 'Pleno Kenaikan': `${k.pleno_count}/${k.total_siswa}` } : {}),
			'Kunci Wali': k.is_locked_wali ? 'Terkunci' : 'Terbuka',
			'Status Cetak': k.needs_reprint
				? 'Perlu Cetak Ulang'
				: k.is_printed_complete
				? 'Selesai Cetak'
				: k.is_siap_cetak
				? 'Siap Cetak'
				: 'Belum Cetak',
			'Waktu Cetak': k.printed_at ? formatDateTimeShort(k.printed_at) : '-',
		}));

		const guruRows = (data.guru_list || []).map((g, idx) => ({
			No: idx + 1,
			'Nama Guru': g.guru_nama,
			'Total Mapel-Kelas': g.total_penugasan,
			'Kuantitatif Selesai': g.kuan_selesai,
			'Kuantitatif Parsial': g.kuan_parsial,
			'Kuantitatif Belum': g.kuan_belum,
			'Kualitatif Selesai': g.kual_selesai,
			'Kualitatif Parsial': g.kual_parsial,
			'Kualitatif Belum': g.kual_belum,
			'Rincian Belum Tuntas': (g.items || [])
				.filter((it) => it.kuan_status !== 'selesai' || it.kual_status !== 'selesai')
				.map((it) => {
					const miss = [];
					if (it.kuan_status !== 'selesai') miss.push('Kuan');
					if (it.kual_status !== 'selesai') miss.push('Kual');
					return `${it.kelas_nama} - ${it.mapel_nama} [${miss.join('+')}]`;
				})
				.join('; '),
		}));

		const wsKelas = XLSX.utils.json_to_sheet(kelasRows);
		const wsGuru = XLSX.utils.json_to_sheet(guruRows);
		XLSX.utils.book_append_sheet(wb, wsKelas, 'Ringkasan Kelas');
		XLSX.utils.book_append_sheet(wb, wsGuru, 'Progres Guru');

		const safeTa = String(tahunAjaran || '').replace(/[^\w.-]+/g, '-');
		XLSX.writeFile(wb, `Monitoring_ERapor_${safeTa}_Sem${semester}.xlsx`);
		showToast('File Excel rekap monitoring berhasil diunduh.');
	};

	const handleExportMatrixJpgPerTingkat = async () => {
		try {
			const filenames = await exportMatrixPerTingkatToJpg({
				matrix: data?.matrix,
				matrixMode,
				tahunAjaran,
				semester,
				summary,
				selectedTingkat: matrixTingkatFilter,
			});
			showToast(
				filenames.length > 1
					? `${filenames.length} gambar PNG per tingkat (VII, VIII, IX) berhasil diunduh untuk WA.`
					: `Gambar PNG (${filenames[0]}) berhasil diunduh.`
			);
		} catch (err) {
			showToast(err.message || 'Gagal mengekspor matriks per tingkat ke PNG.', 'error');
		}
	};

	const handleExportMatrixJpgStacked = () => {
		try {
			const filename = exportMatrixStackedToJpg({
				matrix: data?.matrix,
				matrixMode,
				tahunAjaran,
				semester,
				summary,
				selectedTingkat: matrixTingkatFilter,
			});
			showToast(`Gambar PNG susun vertikal (${filename}) berhasil diunduh.`);
		} catch (err) {
			showToast(err.message || 'Gagal mengekspor matriks susun vertikal ke PNG.', 'error');
		}
	};

	const handleExportMatrixPdf = () => {
		try {
			const filename = exportMatrixTableToPdf({
				matrix: data?.matrix,
				matrixMode,
				tahunAjaran,
				semester,
				summary,
				selectedTingkat: matrixTingkatFilter,
			});
			showToast(`Dokumen PDF vektor (${filename}) berhasil diunduh.`);
		} catch (err) {
			showToast(err.message || 'Gagal mengekspor matriks ke PDF.', 'error');
		}
	};

	if (loading && !data) {
		return <Loader />;
	}

	return (
		<div className='space-y-6'>
			<ArchiveBanner />

			{toastMsg && (
				<div
					className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl border-2 border-black shadow-[4px_4px_0px_0px_#000] text-xs sm:text-sm font-black flex items-center gap-2 ${
						toastMsg.type === 'error' ? 'bg-rose-300 text-black' : 'bg-emerald-300 text-black'
					}`}>
					<CheckCircle2 className='w-4 h-4 shrink-0' />
					<span>{toastMsg.msg}</span>
				</div>
			)}

			{/* Header */}
			<div className='bg-white border-3 border-black rounded-2xl p-5 sm:p-6 shadow-[4px_4px_0px_0px_#000] flex flex-col lg:flex-row lg:items-center justify-between gap-4'>
				<div className='space-y-1.5'>
					<div className='flex flex-wrap items-center gap-2'>
						<span className='px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider bg-indigo-200 border border-black rounded-md text-black'>
							{isReadOnly ? 'Mode Monitoring Eksekutif (Baca Saja)' : 'Pusat Kontrol & Monitoring'}
						</span>
						<span
							className={`px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider border border-black rounded-md flex items-center gap-1 ${
								summary.is_locked_global ? 'bg-amber-300 text-black' : 'bg-emerald-200 text-black'
							}`}>
							{summary.is_locked_global ? <Lock className='w-3 h-3' /> : <Unlock className='w-3 h-3' />}
							<span>{summary.is_locked_global ? 'Global Lock Aktif' : 'Input Terbuka'}</span>
						</span>
					</div>
					<h2 className='text-xl sm:text-2xl font-black text-black flex items-center gap-2.5'>
						<Activity className='w-6 h-6 text-indigo-700 shrink-0' />
						<span>Monitoring Progres & Cetak E-Rapor</span>
					</h2>
					<p className='text-xs sm:text-sm font-medium text-gray-600'>
						Pantau keterisian nilai Kuantitatif (Angka) dan Kualitatif (Deskripsi) per kelas & guru, kelengkapan data wali kelas, serta status selesai cetak rapor.
					</p>
				</div>

				<div className='flex flex-wrap items-center gap-2.5'>
					<AcademicPeriodChip />
					<button
						type='button'
						onClick={fetchMonitoring}
						disabled={loading}
						className='px-3.5 py-2 bg-white hover:bg-gray-100 text-black font-black text-xs rounded-xl border-2 border-black shadow-[2px_2px_0px_0px_#000] flex items-center gap-1.5 cursor-pointer disabled:opacity-50'>
						<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
						<span>Refresh</span>
					</button>
					<button
						type='button'
						onClick={handleExportExcel}
						disabled={!data}
						className='px-3.5 py-2 bg-emerald-300 hover:bg-emerald-400 text-black font-black text-xs rounded-xl border-2 border-black shadow-[2px_2px_0px_0px_#000] flex items-center gap-1.5 cursor-pointer disabled:opacity-50'>
						<Download className='w-3.5 h-3.5' />
						<span>Export Excel</span>
					</button>
					<Link
						href={cetakHref}
						className='px-3.5 py-2 bg-yellow-300 hover:bg-yellow-400 text-black font-black text-xs rounded-xl border-2 border-black shadow-[2px_2px_0px_0px_#000] flex items-center gap-1.5'>
						<Printer className='w-3.5 h-3.5' />
						<span>Pratinjau & Cetak</span>
					</Link>
				</div>
			</div>

			{errorMsg && (
				<div className='p-4 bg-rose-100 border-2 border-black rounded-2xl shadow-[3px_3px_0px_0px_#000] flex items-center justify-between gap-3 text-rose-950'>
					<div className='flex items-center gap-2 text-xs sm:text-sm font-bold'>
						<AlertTriangle className='w-5 h-5 shrink-0' />
						<span>{errorMsg}</span>
					</div>
					<button
						type='button'
						onClick={fetchMonitoring}
						className='px-3 py-1 bg-white border-2 border-black rounded-lg text-xs font-black cursor-pointer'>
						Coba Lagi
					</button>
				</div>
			)}

			{/* 5 KPI Cards */}
			<div className='grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4'>
				{/* KPI 1: Status Print */}
				<div className='bg-white border-2 border-black rounded-2xl p-4 shadow-[3px_3px_0px_0px_#000] flex flex-col justify-between gap-2'>
					<div className='flex items-center justify-between'>
						<span className='text-[11px] font-black uppercase text-gray-600'>Kelas Selesai Print</span>
						<div className='p-1.5 bg-emerald-200 border border-black rounded-lg'>
							<Printer className='w-4 h-4 text-black' />
						</div>
					</div>
					<div className='text-2xl font-black text-black'>
						{summary.kelas_printed_complete}{' '}
						<span className='text-sm font-bold text-gray-500'>/ {summary.total_kelas} Kelas</span>
					</div>
					<div className='flex flex-wrap gap-1.5'>
						<span className='px-2 py-0.5 text-[10px] font-black bg-sky-100 border border-black rounded-md'>
							Siap Cetak: {summary.kelas_siap_cetak}
						</span>
						{summary.kelas_needs_reprint > 0 && (
							<span className='px-2 py-0.5 text-[10px] font-black bg-amber-300 border border-black rounded-md'>
								Cetak Ulang: {summary.kelas_needs_reprint}
							</span>
						)}
					</div>
				</div>

				{/* KPI 2: Nilai Kuantitatif (Angka) */}
				<div className='bg-white border-2 border-black rounded-2xl p-4 shadow-[3px_3px_0px_0px_#000] flex flex-col justify-between gap-2'>
					<div className='flex items-center justify-between'>
						<span className='text-[11px] font-black uppercase text-gray-600'>Kuantitatif (Angka)</span>
						<div className='p-1.5 bg-blue-200 border border-black rounded-lg'>
							<BookOpen className='w-4 h-4 text-black' />
						</div>
					</div>
					<div>
						<div className='flex items-baseline justify-between'>
							<span className='text-2xl font-black text-black'>{summary.mapel_kuantitatif_selesai}</span>
							<span className='text-xs font-bold text-gray-600'>
								/ {summary.total_mapel_kelas} Mapel-Kelas ({summary.persen_kuantitatif}%)
							</span>
						</div>
						<div className='w-full h-2.5 bg-gray-200 border border-black rounded-full overflow-hidden mt-1.5'>
							<div
								className='h-full bg-blue-500 transition-all'
								style={{ width: `${summary.persen_kuantitatif}%` }}
							/>
						</div>
					</div>
					<div className='flex flex-wrap gap-1.5 text-[10px] font-black'>
						<span className='px-2 py-0.5 bg-amber-100 border border-black rounded-md'>
							Parsial: {summary.mapel_kuantitatif_parsial}
						</span>
						<span className='px-2 py-0.5 bg-rose-100 border border-black rounded-md'>
							Belum: {summary.mapel_kuantitatif_belum}
						</span>
					</div>
				</div>

				{/* KPI 3: Nilai Kualitatif (Deskripsi) */}
				<div className='bg-white border-2 border-black rounded-2xl p-4 shadow-[3px_3px_0px_0px_#000] flex flex-col justify-between gap-2'>
					<div className='flex items-center justify-between'>
						<span className='text-[11px] font-black uppercase text-gray-600'>Kualitatif (Deskripsi)</span>
						<div className='p-1.5 bg-purple-200 border border-black rounded-lg'>
							<FileText className='w-4 h-4 text-black' />
						</div>
					</div>
					<div>
						<div className='flex items-baseline justify-between'>
							<span className='text-2xl font-black text-black'>{summary.mapel_kualitatif_selesai}</span>
							<span className='text-xs font-bold text-gray-600'>
								/ {summary.total_mapel_kelas} Mapel-Kelas ({summary.persen_kualitatif}%)
							</span>
						</div>
						<div className='w-full h-2.5 bg-gray-200 border border-black rounded-full overflow-hidden mt-1.5'>
							<div
								className='h-full bg-purple-500 transition-all'
								style={{ width: `${summary.persen_kualitatif}%` }}
							/>
						</div>
					</div>
					<div className='flex flex-wrap gap-1.5 text-[10px] font-black'>
						<span className='px-2 py-0.5 bg-amber-100 border border-black rounded-md'>
							Parsial: {summary.mapel_kualitatif_parsial}
						</span>
						<span className='px-2 py-0.5 bg-rose-100 border border-black rounded-md'>
							Belum: {summary.mapel_kualitatif_belum}
						</span>
					</div>
				</div>

				{/* KPI 4: Kelengkapan Wali Kelas */}
				<div className='bg-white border-2 border-black rounded-2xl p-4 shadow-[3px_3px_0px_0px_#000] flex flex-col justify-between gap-2'>
					<div className='flex items-center justify-between'>
						<span className='text-[11px] font-black uppercase text-gray-600'>Data Wali Kelas</span>
						<div className='p-1.5 bg-teal-200 border border-black rounded-lg'>
							<ClipboardCheck className='w-4 h-4 text-black' />
						</div>
					</div>
					<div className='space-y-1 text-xs font-bold text-black'>
						<div className='flex items-center justify-between'>
							<span className='text-gray-600'>Absensi:</span>
							<span className='font-black'>
								{summary.absensi_selesai_kelas}/{summary.total_kelas} Kelas
							</span>
						</div>
						<div className='flex items-center justify-between'>
							<span className='text-gray-600'>Catatan Wali:</span>
							<span className='font-black'>
								{summary.catatan_selesai_kelas}/{summary.total_kelas} Kelas
							</span>
						</div>
						<div className='flex items-center justify-between'>
							<span className='text-gray-600'>Ekstrakurikuler:</span>
							<span className='font-black'>
								{summary.ekskul_selesai_kelas}/{summary.total_kelas} Kelas
							</span>
						</div>
						{semester === 2 && (
							<div className='flex items-center justify-between'>
								<span className='text-gray-600'>Pleno Kenaikan:</span>
								<span className='font-black'>
									{summary.pleno_selesai_kelas}/{summary.total_kelas} Kelas
								</span>
							</div>
						)}
					</div>
				</div>

				{/* KPI 5: Status Kunci */}
				<div className='bg-white border-2 border-black rounded-2xl p-4 shadow-[3px_3px_0px_0px_#000] flex flex-col justify-between gap-2'>
					<div className='flex items-center justify-between'>
						<span className='text-[11px] font-black uppercase text-gray-600'>Status Kunci Rombel</span>
						<div className='p-1.5 bg-amber-200 border border-black rounded-lg'>
							<ShieldCheck className='w-4 h-4 text-black' />
						</div>
					</div>
					<div className='text-2xl font-black text-black'>
						{summary.kelas_locked_wali}{' '}
						<span className='text-sm font-bold text-gray-500'>/ {summary.total_kelas} Dikunci</span>
					</div>
					<div className='text-[11px] font-bold text-gray-600'>
						{summary.is_locked_global
							? `Global Lock aktif (${formatDateTimeShort(summary.locked_at_global)})`
							: `${summary.total_siswa_aktif} Siswa Aktif terpantau`}
					</div>
				</div>
			</div>

			{/* Navigasi 3 Tab */}
			<div className='flex flex-wrap items-center gap-2 bg-white p-2 border-2 border-black rounded-2xl shadow-[3px_3px_0px_0px_#000]'>
				<button
					type='button'
					onClick={() => setActiveTab('kelas')}
					className={`px-4 py-2 text-xs sm:text-sm font-black rounded-xl border-2 transition-all flex items-center gap-2 cursor-pointer ${
						activeTab === 'kelas'
							? 'bg-black text-yellow-300 border-black shadow-[2px_2px_0px_0px_#000]'
							: 'bg-gray-50 text-black border-transparent hover:bg-gray-100'
					}`}>
					<Users className='w-4 h-4' />
					<span>Per Kelas / Rombel ({data?.kelas_list?.length || 0})</span>
				</button>
				<button
					type='button'
					onClick={() => setActiveTab('matrix')}
					className={`px-4 py-2 text-xs sm:text-sm font-black rounded-xl border-2 transition-all flex items-center gap-2 cursor-pointer ${
						activeTab === 'matrix'
							? 'bg-black text-yellow-300 border-black shadow-[2px_2px_0px_0px_#000]'
							: 'bg-gray-50 text-black border-transparent hover:bg-gray-100'
					}`}>
					<Grid className='w-4 h-4' />
					<span>Matriks Mapel × Kelas</span>
				</button>
				<button
					type='button'
					onClick={() => setActiveTab('guru')}
					className={`px-4 py-2 text-xs sm:text-sm font-black rounded-xl border-2 transition-all flex items-center gap-2 cursor-pointer ${
						activeTab === 'guru'
							? 'bg-black text-yellow-300 border-black shadow-[2px_2px_0px_0px_#000]'
							: 'bg-gray-50 text-black border-transparent hover:bg-gray-100'
					}`}>
					<BookOpen className='w-4 h-4' />
					<span>Per Guru Pengampu ({data?.guru_list?.length || 0})</span>
				</button>
			</div>

			{/* TAB 1: PER KELAS / ROMBEL */}
			{activeTab === 'kelas' && (
				<div className='bg-white border-2 border-black rounded-2xl shadow-[4px_4px_0px_0px_#000] overflow-hidden'>
					<div className='p-4 sm:p-5 border-b-2 border-black bg-gray-50 flex flex-wrap items-center justify-between gap-3'>
						<div className='flex flex-wrap items-center gap-2.5 flex-1'>
							<div className='relative flex-1 min-w-[200px] max-w-xs'>
								<Search className='w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2' />
								<input
									type='text'
									value={kelasSearch}
									onChange={(e) => setKelasSearch(e.target.value)}
									placeholder='Cari nama kelas atau wali kelas...'
									className='w-full pl-9 pr-3 py-1.5 bg-white border-2 border-black rounded-xl text-xs font-bold focus:outline-none'
								/>
							</div>
							<div className='flex items-center gap-1.5'>
								<Filter className='w-3.5 h-3.5 text-gray-600' />
								<select
									value={kelasTingkatFilter}
									onChange={(e) => setKelasTingkatFilter(e.target.value)}
									className='px-2.5 py-1.5 bg-white border-2 border-black rounded-xl text-xs font-bold cursor-pointer'>
									<option value='ALL'>Semua Tingkat</option>
									<option value='VII'>Kelas VII</option>
									<option value='VIII'>Kelas VIII</option>
									<option value='IX'>Kelas IX</option>
								</select>
							</div>
							<select
								value={kelasPrintFilter}
								onChange={(e) => setKelasPrintFilter(e.target.value)}
								className='px-2.5 py-1.5 bg-white border-2 border-black rounded-xl text-xs font-bold cursor-pointer'>
								<option value='ALL'>Semua Status Print</option>
								<option value='PRINTED'>Selesai Print</option>
								<option value='NOT_PRINTED'>Belum Print</option>
								<option value='REPRINT'>Perlu Cetak Ulang</option>
							</select>
						</div>
						<span className='text-xs font-black text-gray-600'>
							Menampilkan {filteredKelasList.length} dari {data?.kelas_list?.length || 0} kelas
						</span>
					</div>

					<div className='overflow-x-auto'>
						<table className='w-full text-left border-collapse min-w-[960px]'>
							<thead>
								<tr className='bg-yellow-100 border-b-2 border-black text-[11px] font-black uppercase text-black'>
									<th className='p-3 border-r border-black/20'>Kelas & Wali</th>
									<th className='p-3 border-r border-black/20 text-center'>Siswa</th>
									<th className='p-3 border-r border-black/20'>Kuantitatif (Angka)</th>
									<th className='p-3 border-r border-black/20'>Kualitatif (Deskripsi)</th>
									<th className='p-3 border-r border-black/20'>Data Wali Kelas</th>
									<th className='p-3 border-r border-black/20 text-center'>Kunci</th>
									<th className='p-3 border-r border-black/20'>Status Print</th>
									<th className='p-3 text-center'>Aksi</th>
								</tr>
							</thead>
							<tbody className='divide-y divide-gray-200 text-xs'>
								{filteredKelasList.length === 0 ? (
									<tr>
										<td colSpan={8} className='p-8 text-center text-gray-500 font-bold'>
											Tidak ada rombel yang sesuai dengan filter.
										</td>
									</tr>
								) : (
									filteredKelasList.map((k) => {
										const isAbsenDone = k.total_siswa > 0 && k.absensi_count >= k.total_siswa;
										const isCatatanDone = k.total_siswa > 0 && k.catatan_wali_count >= k.total_siswa;
										const isEkskulDone = k.total_siswa > 0 && k.ekskul_count >= k.total_siswa;
										const isPlenoDone = k.total_siswa > 0 && k.pleno_count >= k.total_siswa;

										return (
											<tr key={k.id} className='hover:bg-indigo-50/40 transition-colors'>
												<td className='p-3 border-r border-gray-200'>
													<div className='font-black text-sm text-black'>{k.nama_kelas}</div>
													<div className='text-[11px] font-semibold text-gray-600'>{k.wali_nama}</div>
												</td>
												<td className='p-3 border-r border-gray-200 text-center font-black'>
													{k.total_siswa}
												</td>
												<td className='p-3 border-r border-gray-200 min-w-[165px]'>
													<div className='flex items-center justify-between font-black mb-1'>
														<span>
															{k.mapel_kuantitatif_selesai}/{k.total_mapel} Mapel
														</span>
														<span className='text-[11px] text-blue-700'>{k.persen_kuantitatif}%</span>
													</div>
													<div className='w-full h-2 bg-gray-200 border border-black rounded-full overflow-hidden'>
														<div
															className='h-full bg-blue-500'
															style={{ width: `${k.persen_kuantitatif}%` }}
														/>
													</div>
													<div className='text-[10px] font-bold text-gray-600 mt-1'>
														Parsial: {k.mapel_kuantitatif_parsial} • Belum: {k.mapel_kuantitatif_belum}
													</div>
												</td>
												<td className='p-3 border-r border-gray-200 min-w-[165px]'>
													<div className='flex items-center justify-between font-black mb-1'>
														<span>
															{k.mapel_kualitatif_selesai}/{k.total_mapel} Mapel
														</span>
														<span className='text-[11px] text-purple-700'>{k.persen_kualitatif}%</span>
													</div>
													<div className='w-full h-2 bg-gray-200 border border-black rounded-full overflow-hidden'>
														<div
															className='h-full bg-purple-500'
															style={{ width: `${k.persen_kualitatif}%` }}
														/>
													</div>
													<div className='text-[10px] font-bold text-gray-600 mt-1'>
														Parsial: {k.mapel_kualitatif_parsial} • Belum: {k.mapel_kualitatif_belum}
													</div>
												</td>
												<td className='p-3 border-r border-gray-200'>
													<div className='flex flex-wrap gap-1'>
														<span
															className={`px-1.5 py-0.5 text-[10px] font-black border border-black rounded ${
																isAbsenDone ? 'bg-emerald-200' : 'bg-gray-100 text-gray-700'
															}`}>
															Absen {k.absensi_count}/{k.total_siswa}
														</span>
														<span
															className={`px-1.5 py-0.5 text-[10px] font-black border border-black rounded ${
																isCatatanDone ? 'bg-emerald-200' : 'bg-gray-100 text-gray-700'
															}`}>
															Catatan {k.catatan_wali_count}/{k.total_siswa}
														</span>
														<span
															className={`px-1.5 py-0.5 text-[10px] font-black border border-black rounded ${
																isEkskulDone ? 'bg-emerald-200' : 'bg-gray-100 text-gray-700'
															}`}>
															Ekskul {k.ekskul_count}/{k.total_siswa}
														</span>
														{semester === 2 && (
															<span
																className={`px-1.5 py-0.5 text-[10px] font-black border border-black rounded ${
																	isPlenoDone ? 'bg-emerald-200' : 'bg-gray-100 text-gray-700'
																}`}>
																Pleno {k.pleno_count}/{k.total_siswa}
															</span>
														)}
													</div>
												</td>
												<td className='p-3 border-r border-gray-200 text-center'>
													{summary.is_locked_global ? (
														<span className='inline-flex items-center gap-1 px-2 py-0.5 bg-amber-200 border border-black rounded-md text-[10px] font-black'>
															<Lock className='w-3 h-3' /> Global
														</span>
													) : k.is_locked_wali ? (
														<span className='inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-200 border border-black rounded-md text-[10px] font-black'>
															<Lock className='w-3 h-3' /> Wali
														</span>
													) : (
														<span className='inline-flex items-center gap-1 px-2 py-0.5 bg-gray-100 border border-black rounded-md text-[10px] font-bold text-gray-700'>
															<Unlock className='w-3 h-3' /> Terbuka
														</span>
													)}
												</td>
												<td className='p-3 border-r border-gray-200'>
													{k.needs_reprint ? (
														<div>
															<span className='inline-flex items-center gap-1 px-2 py-0.5 bg-amber-300 border border-black rounded-md text-[10px] font-black'>
																<AlertTriangle className='w-3 h-3' /> Perlu Cetak Ulang
															</span>
															<div className='text-[10px] text-gray-600 mt-0.5'>
																Print: {formatDateTimeShort(k.printed_at)}
															</div>
														</div>
													) : k.is_printed_complete ? (
														<div>
															<span className='inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-300 border border-black rounded-md text-[10px] font-black'>
																<CheckCircle2 className='w-3 h-3' /> Selesai Print
															</span>
															<div className='text-[10px] text-gray-600 mt-0.5'>
																{formatDateTimeShort(k.printed_at)}
																{k.printed_by_name ? ` • ${k.printed_by_name}` : ''}
															</div>
														</div>
													) : k.is_siap_cetak ? (
														<span className='inline-flex items-center gap-1 px-2 py-0.5 bg-sky-200 border border-black rounded-md text-[10px] font-black'>
															Siap Cetak
														</span>
													) : (
														<span className='inline-flex items-center gap-1 px-2 py-0.5 bg-rose-100 border border-black rounded-md text-[10px] font-black text-rose-900'>
															Belum Print
														</span>
													)}
												</td>
												<td className='p-3 text-center'>
													<div className='flex items-center justify-center gap-1.5'>
														<button
															type='button'
															onClick={() => setDetailKelas(k)}
															className='px-2.5 py-1 bg-white hover:bg-yellow-200 text-black font-black text-[11px] rounded-lg border-2 border-black shadow-[1px_1px_0px_0px_#000] flex items-center gap-1 cursor-pointer'>
															<Eye className='w-3.5 h-3.5' />
															<span>Detail</span>
														</button>
														<Link
															href={cetakHref}
															className='px-2.5 py-1 bg-indigo-200 hover:bg-indigo-300 text-black font-black text-[11px] rounded-lg border-2 border-black shadow-[1px_1px_0px_0px_#000] flex items-center gap-1'>
															<Printer className='w-3.5 h-3.5' />
															<span>Cetak</span>
														</Link>
														{!isReadOnly && (
															<button
																type='button'
																disabled={updatingKelasId === k.id}
																onClick={() => handleTogglePrintStatus(k)}
																className={`px-2.5 py-1 text-[11px] font-black rounded-lg border-2 border-black shadow-[1px_1px_0px_0px_#000] cursor-pointer disabled:opacity-50 ${
																	k.is_printed_complete
																		? 'bg-gray-200 hover:bg-gray-300'
																		: 'bg-emerald-300 hover:bg-emerald-400'
																}`}>
																{k.is_printed_complete ? 'Reset Print' : 'Tandai Print'}
															</button>
														)}
													</div>
												</td>
											</tr>
										);
									})
								)}
							</tbody>
						</table>
					</div>
				</div>
			)}

			{/* TAB 2: MATRIKS MAPEL × KELAS */}
			{activeTab === 'matrix' && (
				<div className='bg-white border-2 border-black rounded-2xl shadow-[4px_4px_0px_0px_#000] overflow-hidden'>
					<div className='p-4 sm:p-5 border-b-2 border-black bg-gray-50 flex flex-col gap-3'>
						<div className='flex flex-wrap items-center justify-between gap-3'>
							<div className='flex flex-wrap items-center gap-2'>
								<span className='text-xs font-black uppercase text-gray-700'>Tampilan Matriks:</span>
								{[
									{ id: 'both', label: 'Keduanya (Kuan & Kual)' },
									{ id: 'kuan', label: 'Kuantitatif (Angka)' },
									{ id: 'kual', label: 'Kualitatif (Deskripsi)' },
								].map((opt) => (
									<button
										key={opt.id}
										type='button'
										onClick={() => setMatrixMode(opt.id)}
										className={`px-3 py-1.5 text-xs font-black rounded-xl border-2 border-black transition-all cursor-pointer ${
											matrixMode === opt.id
												? 'bg-yellow-300 text-black shadow-[2px_2px_0px_0px_#000]'
												: 'bg-white text-gray-700 hover:bg-gray-100'
										}`}>
										{opt.label}
									</button>
								))}
							</div>
							<div className='flex flex-wrap items-center gap-2'>
								<Filter className='w-3.5 h-3.5 text-gray-600' />
								<select
									value={matrixTingkatFilter}
									onChange={(e) => {
										setMatrixTingkatFilter(e.target.value);
										setSelectedCell(null);
									}}
									className='px-2.5 py-1.5 bg-white border-2 border-black rounded-xl text-xs font-bold cursor-pointer'>
									<option value='ALL'>Semua Tingkat (VII–IX)</option>
									<option value='VII'>Khusus Kelas VII</option>
									<option value='VIII'>Khusus Kelas VIII</option>
									<option value='IX'>Khusus Kelas IX</option>
								</select>
							</div>
						</div>

						<div className='flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-200'>
							<div className='flex flex-wrap items-center gap-2 text-[11px] font-bold'>
								<span className='px-2 py-0.5 bg-emerald-200 border border-black rounded'>100% Lengkap</span>
								<span className='px-2 py-0.5 bg-amber-200 border border-black rounded'>Parsial</span>
								<span className='px-2 py-0.5 bg-rose-200 border border-black rounded'>Belum</span>
								<span className='px-2 py-0.5 bg-gray-100 border border-black rounded text-gray-500'>— Tidak Diajar</span>
							</div>
							<div className='flex flex-wrap items-center gap-2'>
								<button
									type='button'
									onClick={handleExportMatrixJpgPerTingkat}
									disabled={!(displayedMatrix.mapels?.length > 0 && displayedMatrix.kelas?.length > 0)}
									title='Mengunduh gambar PNG lossless terpisah per tingkat (VII, VIII, IX) agar tajam saat dibagikan ke WhatsApp'
									className='px-3 py-1.5 bg-sky-300 hover:bg-sky-400 text-black font-black text-xs rounded-xl border-2 border-black shadow-[2px_2px_0px_0px_#000] flex items-center gap-1.5 cursor-pointer disabled:opacity-50'>
									<ImageDown className='w-3.5 h-3.5' />
									<span>
										{matrixTingkatFilter === 'ALL'
											? 'PNG per Tingkat (WA)'
											: `PNG Kelas ${matrixTingkatFilter}`}
									</span>
								</button>
								<button
									type='button'
									onClick={handleExportMatrixJpgStacked}
									disabled={!(displayedMatrix.mapels?.length > 0 && displayedMatrix.kelas?.length > 0)}
									title='Mengunduh 1 file PNG lossless dengan blok Kelas VII, VIII, dan IX tersusun vertikal'
									className='px-3 py-1.5 bg-amber-200 hover:bg-amber-300 text-black font-black text-xs rounded-xl border-2 border-black shadow-[2px_2px_0px_0px_#000] flex items-center gap-1.5 cursor-pointer disabled:opacity-50'>
									<Layers className='w-3.5 h-3.5' />
									<span>PNG Susun Vertikal</span>
								</button>
								<button
									type='button'
									onClick={handleExportMatrixPdf}
									disabled={!(displayedMatrix.mapels?.length > 0 && displayedMatrix.kelas?.length > 0)}
									title='Mengunduh PDF A4 Landscape vektor (1 halaman per tingkat) — 100% tajam dikirim sebagai Dokumen WA'
									className='px-3 py-1.5 bg-rose-200 hover:bg-rose-300 text-black font-black text-xs rounded-xl border-2 border-black shadow-[2px_2px_0px_0px_#000] flex items-center gap-1.5 cursor-pointer disabled:opacity-50'>
									<FileDown className='w-3.5 h-3.5' />
									<span>Export PDF (Tajam)</span>
								</button>
							</div>
						</div>
					</div>

					{selectedCell && (
						<div className='p-4 bg-indigo-50 border-b-2 border-black flex flex-wrap items-center justify-between gap-3'>
							<div className='space-y-1 text-xs'>
								<div className='font-black text-sm text-black flex items-center gap-2'>
									<Info className='w-4 h-4 text-indigo-700' />
									<span>
										{selectedCell.mapel_resmi} • Kelas {selectedCell.kelas_nama}
									</span>
								</div>
								{selectedCell.is_wali_row ? (
									<>
										<div className='font-bold text-gray-700'>
											{selectedCell.is_ekskul_row ? 'Pembina / Wali Kelas:' : 'Wali Kelas:'}{' '}
											<span className='text-black'>{selectedCell.guru_nama}</span>
										</div>
										<div className='flex flex-wrap gap-3 font-bold'>
											<span>
												{selectedCell.mapel_resmi}:{' '}
												<strong className='text-teal-900'>
													{selectedCell.count}/{selectedCell.total_siswa} siswa
												</strong>{' '}
												({formatDateTimeShort(selectedCell.updated_at)})
											</span>
										</div>
									</>
								) : (
									<>
										<div className='font-bold text-gray-700'>
											Guru Pengampu: <span className='text-black'>{selectedCell.guru_nama}</span>
										</div>
										<div className='flex flex-wrap gap-3 font-bold'>
											<span>
												Kuantitatif:{' '}
												<strong className='text-blue-800'>
													{selectedCell.kuan_count}/{selectedCell.total_siswa} siswa
												</strong>{' '}
												({formatDateTimeShort(selectedCell.kuan_updated_at)})
											</span>
											<span>
												Kualitatif:{' '}
												<strong className='text-purple-800'>
													{selectedCell.kual_count}/{selectedCell.total_siswa} siswa
												</strong>{' '}
												({formatDateTimeShort(selectedCell.kual_updated_at)})
											</span>
										</div>
									</>
								)}
							</div>
							<button
								type='button'
								onClick={() => setSelectedCell(null)}
								className='p-1.5 bg-white border-2 border-black rounded-lg cursor-pointer hover:bg-gray-100'>
								<X className='w-4 h-4' />
							</button>
						</div>
					)}

					<div className='overflow-x-auto'>
						<table className='w-full text-left border-collapse'>
							<thead>
								<tr className='bg-yellow-100 border-b-2 border-black text-[11px] font-black uppercase'>
									<th className='p-3 sticky left-0 z-10 bg-yellow-100 border-r-2 border-black min-w-[200px]'>
										Mata Pelajaran
									</th>
									{(displayedMatrix.kelas || []).map((k) => (
										<th key={k.id} className='p-2.5 text-center border-r border-black/20 min-w-[92px]'>
											{k.nama_kelas}
										</th>
									))}
								</tr>
							</thead>
							<tbody className='divide-y divide-gray-200 text-xs'>
								{(displayedMatrix.mapels || []).length === 0 ? (
									<tr>
										<td colSpan={10} className='p-8 text-center text-gray-500 font-bold'>
											Belum ada data mata pelajaran aktif pada periode ini.
										</td>
									</tr>
								) : (
									(displayedMatrix.mapels || []).map((m) => (
										<tr key={m.id} className='hover:bg-gray-50'>
											<td className='p-3 sticky left-0 z-10 bg-white border-r-2 border-black font-bold text-black'>
												<div>{m.mapel}</div>
												{m.nama_resmi && m.nama_resmi !== m.mapel && (
													<div className='text-[10px] font-medium text-gray-500 truncate max-w-[210px]'>
														{m.nama_resmi}
													</div>
												)}
											</td>
											{(displayedMatrix.kelas || []).map((k) => {
												const cell = displayedMatrix.cells?.[`${k.id}__${m.id}`];
												if (!cell) {
													return (
														<td
															key={k.id}
															className='p-2 text-center border-r border-gray-200 bg-gray-50 text-gray-400 font-bold'>
															—
														</td>
													);
												}
												return (
													<td key={k.id} className='p-1.5 text-center border-r border-gray-200'>
														<button
															type='button'
															onClick={() => setSelectedCell(cell)}
															className='w-full py-1 px-1 rounded-lg hover:ring-2 hover:ring-black transition-all cursor-pointer flex flex-col items-center gap-0.5'>
															{matrixMode === 'kuan' && (
																<span
																	className={`w-full px-1.5 py-0.5 rounded border text-[10px] font-black ${getStatusBadgeClass(
																		cell.kuan_status
																	)}`}>
																	{cell.kuan_count}/{cell.total_siswa}
																</span>
															)}
															{matrixMode === 'kual' && (
																<span
																	className={`w-full px-1.5 py-0.5 rounded border text-[10px] font-black ${getStatusBadgeClass(
																		cell.kual_status
																	)}`}>
																	{cell.kual_count}/{cell.total_siswa}
																</span>
															)}
															{matrixMode === 'both' && (
																<div className='flex items-center justify-center gap-1 w-full'>
																	<span
																		title={`Kuantitatif: ${cell.kuan_count}/${cell.total_siswa}`}
																		className={`px-1.5 py-0.5 rounded border text-[10px] font-black ${getStatusBadgeClass(
																			cell.kuan_status
																		)}`}>
																		A
																	</span>
																	<span
																		title={`Kualitatif: ${cell.kual_count}/${cell.total_siswa}`}
																		className={`px-1.5 py-0.5 rounded border text-[10px] font-black ${getStatusBadgeClass(
																			cell.kual_status
																		)}`}>
																		D
																	</span>
																</div>
															)}
														</button>
													</td>
												);
											})}
										</tr>
									))
								)}
								{(displayedMatrix.wali_rows || []).length > 0 && (displayedMatrix.kelas || []).length > 0 && (
									<>
										<tr className='bg-teal-100 border-y-2 border-black'>
											<td
												colSpan={1 + (displayedMatrix.kelas?.length || 0)}
												className='px-3 py-2 text-[11px] font-black uppercase tracking-wide text-teal-950'>
												Ekstrakurikuler &amp; Data Wali Kelas
											</td>
										</tr>
										{(displayedMatrix.wali_rows || []).map((row) => (
											<tr key={row.id} className='hover:bg-teal-50/40'>
												<td className='p-3 sticky left-0 z-10 bg-white border-r-2 border-black font-bold text-black'>
													<div>{row.label}</div>
													{row.sublabel && (
														<div className='text-[10px] font-semibold text-teal-700'>{row.sublabel}</div>
													)}
												</td>
												{(displayedMatrix.kelas || []).map((k) => {
													const cell = displayedMatrix.wali_cells?.[`${k.id}__${row.id}`];
													if (!cell) {
														return (
															<td
																key={k.id}
																className='p-2 text-center border-r border-gray-200 bg-gray-50 text-gray-400 font-bold'>
																—
															</td>
														);
													}
													return (
														<td key={k.id} className='p-1.5 text-center border-r border-gray-200'>
															<button
																type='button'
																onClick={() => setSelectedCell(cell)}
																className='w-full py-1 px-1 rounded-lg hover:ring-2 hover:ring-black transition-all cursor-pointer flex items-center justify-center'>
																<span
																	className={`w-full px-1.5 py-0.5 rounded border text-[10px] font-black ${getStatusBadgeClass(
																		cell.status
																	)}`}>
																	{cell.count}/{cell.total_siswa}
																</span>
															</button>
														</td>
													);
												})}
											</tr>
										))}
									</>
								)}
							</tbody>
						</table>
					</div>
				</div>
			)}

			{/* TAB 3: PER GURU PENGAMPU */}
			{activeTab === 'guru' && (
				<div className='bg-white border-2 border-black rounded-2xl shadow-[4px_4px_0px_0px_#000] overflow-hidden'>
					<div className='p-4 sm:p-5 border-b-2 border-black bg-gray-50 flex flex-wrap items-center justify-between gap-3'>
						<div className='flex flex-wrap items-center gap-2.5 flex-1'>
							<div className='relative flex-1 min-w-[200px] max-w-xs'>
								<Search className='w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2' />
								<input
									type='text'
									value={guruSearch}
									onChange={(e) => setGuruSearch(e.target.value)}
									placeholder='Cari nama guru, mapel, atau kelas...'
									className='w-full pl-9 pr-3 py-1.5 bg-white border-2 border-black rounded-xl text-xs font-bold focus:outline-none'
								/>
							</div>
							<select
								value={guruStatusFilter}
								onChange={(e) => setGuruStatusFilter(e.target.value)}
								className='px-2.5 py-1.5 bg-white border-2 border-black rounded-xl text-xs font-bold cursor-pointer'>
								<option value='ALL'>Semua Status</option>
								<option value='PENDING'>Belum Lengkap (Kuan / Kual)</option>
								<option value='KUAN_PENDING'>Kuantitatif Belum 100%</option>
								<option value='KUAL_PENDING'>Kualitatif Belum 100%</option>
								<option value='DONE'>Selesai 100%</option>
							</select>
						</div>
						<button
							type='button'
							onClick={handleCopyWhatsAppReminder}
							className='px-3.5 py-2 bg-emerald-300 hover:bg-emerald-400 text-black font-black text-xs rounded-xl border-2 border-black shadow-[2px_2px_0px_0px_#000] flex items-center gap-1.5 cursor-pointer'>
							<Copy className='w-3.5 h-3.5' />
							<span>Salin Pengingat WA</span>
						</button>
					</div>

					<div className='overflow-x-auto'>
						<table className='w-full text-left border-collapse min-w-[820px]'>
							<thead>
								<tr className='bg-yellow-100 border-b-2 border-black text-[11px] font-black uppercase'>
									<th className='p-3 border-r border-black/20'>Guru Pengampu</th>
									<th className='p-3 border-r border-black/20 text-center'>Tugas</th>
									<th className='p-3 border-r border-black/20 text-center'>Kuantitatif (Angka)</th>
									<th className='p-3 border-r border-black/20 text-center'>Kualitatif (Deskripsi)</th>
									<th className='p-3'>Mapel / Kelas Belum Selesai</th>
								</tr>
							</thead>
							<tbody className='divide-y divide-gray-200 text-xs'>
								{filteredGuruList.length === 0 ? (
									<tr>
										<td colSpan={5} className='p-8 text-center text-gray-500 font-bold'>
											Tidak ada data guru yang sesuai dengan filter.
										</td>
									</tr>
								) : (
									filteredGuruList.map((g, idx) => {
										const pendingItems = (g.items || []).filter(
											(it) => it.kuan_status !== 'selesai' || it.kual_status !== 'selesai'
										);
										return (
											<tr key={g.guru_id || `unassigned-${idx}`} className='hover:bg-indigo-50/40'>
												<td className='p-3 border-r border-gray-200 font-black text-black'>
													{g.guru_nama}
												</td>
												<td className='p-3 border-r border-gray-200 text-center font-black'>
													{g.total_penugasan}
												</td>
												<td className='p-3 border-r border-gray-200 text-center'>
													<span
														className={`inline-block px-2.5 py-0.5 rounded-lg border border-black font-black ${
															g.kuan_selesai >= g.total_penugasan
																? 'bg-emerald-200'
																: g.kuan_selesai > 0 || g.kuan_parsial > 0
																? 'bg-amber-200'
																: 'bg-rose-200'
														}`}>
														{g.kuan_selesai}/{g.total_penugasan}
													</span>
												</td>
												<td className='p-3 border-r border-gray-200 text-center'>
													<span
														className={`inline-block px-2.5 py-0.5 rounded-lg border border-black font-black ${
															g.kual_selesai >= g.total_penugasan
																? 'bg-emerald-200'
																: g.kual_selesai > 0 || g.kual_parsial > 0
																? 'bg-amber-200'
																: 'bg-rose-200'
														}`}>
														{g.kual_selesai}/{g.total_penugasan}
													</span>
												</td>
												<td className='p-3'>
													{pendingItems.length === 0 ? (
														<span className='inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-200 border border-black rounded-lg text-[11px] font-black'>
															<CheckCircle2 className='w-3.5 h-3.5' /> Semua Tuntas
														</span>
													) : (
														<div className='flex flex-wrap gap-1.5'>
															{pendingItems.map((it) => {
																const tags = [];
																if (it.kuan_status !== 'selesai') {
																	tags.push(`Kuan ${it.kuan_count}/${it.total_siswa}`);
																}
																if (it.kual_status !== 'selesai') {
																	tags.push(`Kual ${it.kual_count}/${it.total_siswa}`);
																}
																return (
																	<span
																		key={`${it.kelas_id}__${it.mapel_id}`}
																		className='px-2 py-0.5 bg-rose-100 border border-black rounded-md text-[10px] font-bold text-rose-950'>
																		<strong>{it.kelas_nama}</strong> • {it.mapel_nama}{' '}
																		<span className='text-gray-700'>[{tags.join(' | ')}]</span>
																	</span>
																);
															})}
														</div>
													)}
												</td>
											</tr>
										);
									})
								)}
							</tbody>
						</table>
					</div>
				</div>
			)}

			{/* Modal Detail Kelas */}
			{detailKelas && (
				<div className='fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4'>
					<div className='bg-white border-3 border-black rounded-2xl shadow-[6px_6px_0px_0px_#000] max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden'>
						<div className='p-4 sm:p-5 bg-yellow-300 border-b-2 border-black flex items-center justify-between'>
							<div>
								<h3 className='text-lg font-black text-black'>
									Detail Kelengkapan E-Rapor — Kelas {detailKelas.nama_kelas}
								</h3>
								<p className='text-xs font-bold text-gray-800'>
									Wali Kelas: {detailKelas.wali_nama} • {detailKelas.total_siswa} Siswa Aktif •{' '}
									{detailKelas.total_mapel} Mata Pelajaran
								</p>
							</div>
							<button
								type='button'
								onClick={() => setDetailKelas(null)}
								className='p-1.5 bg-white border-2 border-black rounded-lg hover:bg-rose-200 cursor-pointer'>
								<X className='w-5 h-5' />
							</button>
						</div>

						<div className='p-4 sm:p-5 overflow-y-auto space-y-4'>
							<div className='grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs'>
								<div className='p-2.5 bg-blue-50 border-2 border-black rounded-xl'>
									<div className='text-[10px] font-black uppercase text-gray-600'>Kuantitatif</div>
									<div className='text-base font-black'>
										{detailKelas.mapel_kuantitatif_selesai}/{detailKelas.total_mapel} Mapel
									</div>
								</div>
								<div className='p-2.5 bg-purple-50 border-2 border-black rounded-xl'>
									<div className='text-[10px] font-black uppercase text-gray-600'>Kualitatif</div>
									<div className='text-base font-black'>
										{detailKelas.mapel_kualitatif_selesai}/{detailKelas.total_mapel} Mapel
									</div>
								</div>
								<div className='p-2.5 bg-teal-50 border-2 border-black rounded-xl'>
									<div className='text-[10px] font-black uppercase text-gray-600'>Absen & Catatan</div>
									<div className='text-base font-black'>
										{detailKelas.absensi_count} / {detailKelas.catatan_wali_count} Siswa
									</div>
								</div>
								<div className='p-2.5 bg-emerald-50 border-2 border-black rounded-xl'>
									<div className='text-[10px] font-black uppercase text-gray-600'>Status Print</div>
									<div className='text-sm font-black'>
										{detailKelas.needs_reprint
											? 'Perlu Cetak Ulang'
											: detailKelas.is_printed_complete
											? 'Selesai Print'
											: 'Belum Print'}
									</div>
								</div>
							</div>

							<div className='border-2 border-black rounded-xl overflow-hidden'>
								<table className='w-full text-left border-collapse text-xs'>
									<thead>
										<tr className='bg-gray-100 border-b-2 border-black font-black uppercase text-[11px]'>
											<th className='p-2.5'>Mata Pelajaran</th>
											<th className='p-2.5'>Guru Pengampu</th>
											<th className='p-2.5 text-center'>Kuantitatif (Angka)</th>
											<th className='p-2.5 text-center'>Kualitatif (Deskripsi)</th>
										</tr>
									</thead>
									<tbody className='divide-y divide-gray-200'>
										{(detailKelas.mapel_details || []).map((m) => (
											<tr key={m.mapel_id}>
												<td className='p-2.5 font-bold text-black'>
													<div>{m.mapel_nama}</div>
													{m.mapel_resmi && m.mapel_resmi !== m.mapel_nama && (
														<div className='text-[10px] text-gray-500'>{m.mapel_resmi}</div>
													)}
												</td>
												<td className='p-2.5 font-semibold text-gray-700'>{m.guru_nama}</td>
												<td className='p-2.5 text-center'>
													<span
														className={`inline-block px-2 py-0.5 rounded border font-black ${getStatusBadgeClass(
															m.kuan_status
														)}`}>
														{m.kuan_count}/{m.total_siswa} ({getStatusLabel(m.kuan_status)})
													</span>
												</td>
												<td className='p-2.5 text-center'>
													<span
														className={`inline-block px-2 py-0.5 rounded border font-black ${getStatusBadgeClass(
															m.kual_status
														)}`}>
														{m.kual_count}/{m.total_siswa} ({getStatusLabel(m.kual_status)})
													</span>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</div>
					</div>
				</div>
			)}
		</div>
	);
}
