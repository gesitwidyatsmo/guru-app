'use client';

import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import Swal from 'sweetalert2';
import {
	Printer,
	Calendar,
	CheckCircle2,
	Edit3,
	Check,
	RotateCcw,
	Download,
	Loader2,
	HelpCircle,
	AlertCircle,
} from 'lucide-react';
import BrowserPrintTutorialModal from '@/components/erapor/BrowserPrintTutorialModal';
import { DEFAULT_LOGO_KIRI } from '@/lib/defaultLogos';
import {
	buildRaporDocumentTitle,
	DEFAULT_A4_OFFSET_X_MM,
	DEFAULT_A4_OFFSET_Y_MM,
	formatBiodataTextTitleCase,
	formatCssPaddingMm,
	formatStudentNameTitleCase,
	getTingkatKelas,
	paginateRaporSubjects,
	RAPOR_CLOSING_FIT_STEPS,
	RAPOR_FIT_STEPS,
	RAPOR_PAPER_MODES,
	resolveRaporCoverMinistry,
	resolveRaporPageGeometry,
	resolveStudentBiodataDisplay,
} from '@/lib/eraporPrintUtils';
import { buildRaporKhususPrintBundle } from '@/lib/raporKhususConfig';

const SKIP_PRINT_TUTORIAL_STORAGE_KEY = 'erapor_skip_print_tutorial';
const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function applyFitStep(sheet, stepIndex) {
	const s = RAPOR_FIT_STEPS[stepIndex];
	sheet.style.setProperty('--cap-fs', `${s.fs}pt`);
	sheet.style.setProperty('--cap-lh', String(s.lh));
	sheet.style.setProperty('--cap-py', `${s.py}px`);
	sheet.style.setProperty('--mapel-fs', `${s.mapelFs}pt`);
}

function applyClosingFitStep(sheet, stepIndex) {
	const s = RAPOR_CLOSING_FIT_STEPS[stepIndex];
	sheet.style.setProperty('--cls-fs', `${s.fs}pt`);
	sheet.style.setProperty('--cls-lh', String(s.lh));
	sheet.style.setProperty('--cls-py', `${s.py}px`);
	sheet.style.setProperty('--cls-gap', `${s.gapPx}px`);
	sheet.style.setProperty('--cls-sign-gap', `${s.signGapRem}rem`);
	sheet.style.setProperty('--cls-sign-mb', `${s.signMbPx}px`);
}

const FILL_RESERVE_PX = 16;
const FILL_MAX_EXTRA_PER_ROW_PX = 45;

function FitGradeSheet({ fitKey, header, table, footer }) {
	const sheetRef = useRef(null);
	const areaRef = useRef(null);
	const spacerRef = useRef(null);
	const [fitState, setFitState] = useState({ step: 0, overflow: false });

	const runFit = useCallback(() => {
		const sheet = sheetRef.current;
		const area = areaRef.current;
		const spacer = spacerRef.current;
		if (!sheet || !area) return;

		const rows = Array.from(area.querySelectorAll('tbody > tr'));
		rows.forEach((r) => {
			r.style.height = '';
		});
		sheet.classList.remove('rapor-fit-overflow');

		let chosen = RAPOR_FIT_STEPS.length - 1;
		let fits = false;
		for (let i = 0; i < RAPOR_FIT_STEPS.length; i++) {
			applyFitStep(sheet, i);
			if (area.scrollHeight <= area.clientHeight + 1) {
				chosen = i;
				fits = true;
				break;
			}
		}
		if (!fits) sheet.classList.add('rapor-fit-overflow');

		if (fits && spacer && rows.length > 0) {
			const freePx = spacer.offsetHeight - FILL_RESERVE_PX;
			const extraPerRow = Math.min(FILL_MAX_EXTRA_PER_ROW_PX, Math.floor(freePx / rows.length));
			if (extraPerRow >= 2) {
				const heights = rows.map((r) => r.offsetHeight);
				rows.forEach((r, k) => {
					r.style.height = `${heights[k] + extraPerRow}px`;
				});
			}
		}

		setFitState((prev) =>
			prev.step === chosen && prev.overflow === !fits ? prev : { step: chosen, overflow: !fits }
		);
	}, []);

	useIsoLayoutEffect(() => {
		runFit();
	}, [runFit, fitKey]);

	useEffect(() => {
		let cancelled = false;
		if (typeof document !== 'undefined' && document.fonts?.ready) {
			document.fonts.ready.then(() => {
				if (!cancelled) runFit();
			});
		}
		const onBeforePrint = () => {
			if (typeof window !== 'undefined' && window.matchMedia?.('print')?.matches) return;
			runFit();
		};
		window.addEventListener('beforeprint', onBeforePrint);
		return () => {
			cancelled = true;
			window.removeEventListener('beforeprint', onBeforePrint);
		};
	}, [runFit, fitKey]);

	const activeStep = RAPOR_FIT_STEPS[fitState.step];

	return (
		<div
			ref={sheetRef}
			className='rapor-sheet rapor-sheet-fixed bg-white mx-auto outline outline-4 outline-[#0a0a0a] rounded-2xl shadow-[12px_12px_0px_0px_#0a0a0a]'>
			{(fitState.overflow || fitState.step > 0) && (
				<div
					className={`print:hidden absolute top-1.5 right-3 z-10 px-2 py-0.5 rounded-md border text-[9px] font-black font-sans ${
						fitState.overflow
							? 'bg-rose-100 text-rose-900 border-rose-500'
							: 'bg-sky-50 text-sky-900 border-sky-300'
					}`}>
					{fitState.overflow
						? '⚠ Deskripsi terlalu padat: tidak muat 1 lembar walau font 7pt — ringkas deskripsi capaian'
						: `Auto-fit: font capaian ${activeStep.fs}pt`}
				</div>
			)}
			<div className='rapor-fixed-head'>{header}</div>
			<div ref={areaRef} className='rapor-grade-area'>
				{table}
			</div>
			<div className='rapor-fixed-foot'>{footer}</div>
			<div ref={spacerRef} className='rapor-fixed-spacer' aria-hidden='true' />
		</div>
	);
}

function FitClosingSheet({ fitKey, header, content }) {
	const sheetRef = useRef(null);
	const areaRef = useRef(null);
	const spacerRef = useRef(null);
	const [fitState, setFitState] = useState({ step: 0, overflow: false });

	const runFit = useCallback(() => {
		const sheet = sheetRef.current;
		const area = areaRef.current;
		const spacer = spacerRef.current;
		if (!sheet || !area) return;

		const ekskulRows = Array.from(area.querySelectorAll('.rapor-closing-ekskul-table tbody > tr'));
		const absensiRows = Array.from(area.querySelectorAll('.rapor-closing-absensi-table tbody > tr'));
		const catatanBox = area.querySelector('.rapor-closing-catatan-box');

		const resetStretch = () => {
			ekskulRows.forEach((r) => {
				r.style.height = '';
			});
			absensiRows.forEach((r) => {
				r.style.height = '';
			});
			if (catatanBox) catatanBox.style.minHeight = '';
		};

		resetStretch();
		sheet.classList.remove('rapor-fit-overflow');

		let chosen = RAPOR_CLOSING_FIT_STEPS.length - 1;
		let fits = false;
		for (let i = 0; i < RAPOR_CLOSING_FIT_STEPS.length; i++) {
			applyClosingFitStep(sheet, i);
			if (area.scrollHeight <= area.clientHeight + 1) {
				chosen = i;
				fits = true;
				break;
			}
		}
		if (!fits) sheet.classList.add('rapor-fit-overflow');

		if (fits && chosen === 0 && spacer) {
			const freePx = spacer.offsetHeight - FILL_RESERVE_PX;
			if (freePx >= 12) {
				const baseEkskulHeights = ekskulRows.map((r) => r.offsetHeight);
				const baseAbsensiHeights = absensiRows.map((r) => r.offsetHeight);
				const baseCatatanHeight = catatanBox ? catatanBox.offsetHeight : 0;

				const unitCount = ekskulRows.length + (catatanBox ? 1 : 0);
				const extraPerUnit =
					unitCount > 0 ? Math.min(45, Math.floor((freePx * 0.75) / unitCount)) : 0;

				if (ekskulRows.length > 0 && extraPerUnit >= 2) {
					ekskulRows.forEach((r, idx) => {
						r.style.height = `${baseEkskulHeights[idx] + extraPerUnit}px`;
					});
				}
				if (catatanBox && extraPerUnit >= 2) {
					catatanBox.style.minHeight = `${baseCatatanHeight + extraPerUnit}px`;
				}
				const extraAbsPerRow =
					absensiRows.length > 0
						? Math.min(16, Math.floor((freePx * 0.1) / absensiRows.length))
						: 0;
				if (extraAbsPerRow >= 2) {
					absensiRows.forEach((r, idx) => {
						r.style.height = `${baseAbsensiHeights[idx] + extraAbsPerRow}px`;
					});
				}
			}
		}

		setFitState((prev) =>
			prev.step === chosen && prev.overflow === !fits ? prev : { step: chosen, overflow: !fits }
		);
	}, []);

	useIsoLayoutEffect(() => {
		runFit();
	}, [runFit, fitKey]);

	useEffect(() => {
		let cancelled = false;
		if (typeof document !== 'undefined' && document.fonts?.ready) {
			document.fonts.ready.then(() => {
				if (!cancelled) runFit();
			});
		}
		const onBeforePrint = () => {
			if (typeof window !== 'undefined' && window.matchMedia?.('print')?.matches) return;
			runFit();
		};
		window.addEventListener('beforeprint', onBeforePrint);
		return () => {
			cancelled = true;
			window.removeEventListener('beforeprint', onBeforePrint);
		};
	}, [runFit, fitKey]);

	const activeStep = RAPOR_CLOSING_FIT_STEPS[fitState.step];

	return (
		<div
			ref={sheetRef}
			className='rapor-sheet rapor-sheet-fixed bg-white mx-auto outline outline-4 outline-[#0a0a0a] rounded-2xl shadow-[12px_12px_0px_0px_#0a0a0a]'>
			{(fitState.overflow || fitState.step > 0) && (
				<div
					className={`print:hidden absolute top-1.5 right-3 z-10 px-2 py-0.5 rounded-md border text-[9px] font-black font-sans ${
						fitState.overflow
							? 'bg-rose-100 text-rose-900 border-rose-500'
							: 'bg-sky-50 text-sky-900 border-sky-300'
					}`}>
					{fitState.overflow
						? '⚠ Lembar penutup sangat padat: tidak muat 1 lembar walau font 7.5pt'
						: `Auto-fit penutup: font ${activeStep.fs}pt`}
				</div>
			)}
			<div className='rapor-fixed-head'>{header}</div>
			<div ref={areaRef} className='rapor-closing-area'>
				{content}
			</div>
			<div ref={spacerRef} className='rapor-fixed-spacer' aria-hidden='true' />
		</div>
	);
}

export default function RaporKhususPreviewPrint({
	studentEntry,
	sekolah = {},
	semester = 1,
	semesterLabel = '1 (Ganjil)',
	tahunAjaran = '2026/2027',
	kkaConfig = null,
}) {
	const [activeSheet, setActiveSheet] = useState('semua');
	const [customTanggalRapor, setCustomTanggalRapor] = useState('');
	const [customTempatRapor, setCustomTempatRapor] = useState('');
	const [isEditingTitimangsa, setIsEditingTitimangsa] = useState(false);

	const [pdfActionLoading, setPdfActionLoading] = useState(null);
	const [paperMode, setPaperMode] = useState(RAPOR_PAPER_MODES.NATIVE_216X300);
	const [a4OffsetX, setA4OffsetX] = useState(DEFAULT_A4_OFFSET_X_MM);
	const [a4OffsetY, setA4OffsetY] = useState(DEFAULT_A4_OFFSET_Y_MM);
	const [showPrintTutorial, setShowPrintTutorial] = useState(false);

	const pageGeo = useMemo(
		() =>
			resolveRaporPageGeometry({
				paperMode,
				offsetXMm: a4OffsetX,
				offsetYMm: a4OffsetY,
			}),
		[paperMode, a4OffsetX, a4OffsetY]
	);

	const bundle = useMemo(
		() =>
			buildRaporKhususPrintBundle({
				studentEntry,
				semester,
				tahunAjaran,
				kkaConfigRaw: kkaConfig,
			}),
		[studentEntry, semester, tahunAjaran, kkaConfig]
	);

	const currentTingkat = getTingkatKelas(bundle?.kelas?.nama_kelas || '');
	const tempatRaporDisplay = customTempatRapor.trim() || sekolah.tempat_rapor || 'Kuala Gading';
	const tanggalRaporDisplay = customTanggalRapor.trim() || sekolah.tanggal_rapor || '';
	const isOfficialDate = Boolean(sekolah.is_titimangsa_official) && !customTanggalRapor.trim();

	const raporDocTitle = useMemo(
		() =>
			bundle
				? buildRaporDocumentTitle({
						bundles: [bundle],
						activeSheet,
						semester,
						tahunAjaran,
						selectedKelas: bundle.kelas?.nama_kelas || '',
				  })
				: 'E-Rapor',
		[bundle, activeSheet, semester, tahunAjaran]
	);

	const executeBrowserPrint = useCallback(() => {
		if (typeof document !== 'undefined' && raporDocTitle) {
			document.title = raporDocTitle;
		}
		if (typeof window !== 'undefined') {
			window.print();
		}
	}, [raporDocTitle]);

	const handleBrowserPrint = useCallback(() => {
		try {
			if (typeof window !== 'undefined' && window.localStorage?.getItem(SKIP_PRINT_TUTORIAL_STORAGE_KEY) === '1') {
				executeBrowserPrint();
				return;
			}
		} catch {
			// abaikan
		}
		setShowPrintTutorial(true);
	}, [executeBrowserPrint]);

	const handleConfirmPrintTutorial = useCallback(
		(dontShowAgain = false) => {
			if (dontShowAgain) {
				try {
					window.localStorage?.setItem(SKIP_PRINT_TUTORIAL_STORAGE_KEY, '1');
				} catch {
					// abaikan
				}
			}
			setShowPrintTutorial(false);
			executeBrowserPrint();
		},
		[executeBrowserPrint]
	);

	const handleAdjustA4Offset = useCallback((axis, delta) => {
		if (axis === 'x') {
			setA4OffsetX((prev) => Math.min(6, Math.max(-4, Math.round((prev + delta) * 2) / 2)));
		} else {
			setA4OffsetY((prev) => Math.min(5, Math.max(-3, Math.round((prev + delta) * 2) / 2)));
		}
	}, []);

	const handleResetA4Offset = useCallback(() => {
		setA4OffsetX(DEFAULT_A4_OFFSET_X_MM);
		setA4OffsetY(DEFAULT_A4_OFFSET_Y_MM);
	}, []);

	const handleGeneratePdf = async (action = 'download') => {
		if (!bundle || pdfActionLoading) return;
		try {
			setPdfActionLoading(action);
			const { generateRaporPDF } = await import('@/lib/pdfRapor');
			await generateRaporPDF({
				bundles: [bundle],
				sekolah,
				semester,
				semesterLabel,
				tahunAjaran,
				tempatRapor: tempatRaporDisplay,
				tanggalRapor: tanggalRaporDisplay,
				activeSheet,
				action,
				paperMode: pageGeo.paperMode,
				offsetXMm: pageGeo.offsetXMm,
				offsetYMm: pageGeo.offsetYMm,
			});
		} catch (err) {
			console.error('Gagal membuat PDF:', err);
			Swal.fire({
				icon: 'error',
				title: 'Gagal Membuat PDF',
				text: err?.message || 'Terjadi kesalahan saat menyusun dokumen PDF rapor.',
			});
		} finally {
			setPdfActionLoading(null);
		}
	};

	if (!bundle) return null;

	const bio = resolveStudentBiodataDisplay(bundle.siswa);
	const tempatBiodataDisplay = formatBiodataTextTitleCase(tempatRaporDisplay, 'Kuala Gading');
	const { subjectPages, splitClosingToNewPage } = paginateRaporSubjects(
		bundle.mapel_scores || [],
		{
			maxPerPage: 6,
			closingContext: {
				ekskuls: bundle.ekstrakurikuler || [],
				catatan: bundle.ketidakhadiran?.catatan_wali_kelas || '',
				semester,
				hasPleno: Number(semester) === 2,
			},
		}
	);

	const renderCoverPage = () => (
		<div className='rapor-sheet bg-white mx-auto border-4 border-[#0a0a0a] rounded-2xl shadow-[12px_12px_0px_0px_#0a0a0a] flex flex-col justify-between items-center text-center rapor-cover-sheet'>
			<div className='space-y-2 mt-2'>
				<h1 className='text-[18pt] font-black uppercase tracking-wider m-0 leading-tight'>RAPOR</h1>
				<h2 className='text-[15pt] font-black uppercase tracking-wide m-0 leading-tight'>
					{sekolah.nama_sekolah || 'SMP IT TEBUIRENG 4 AL-ISHLAH'}
				</h2>
			</div>

			<div className='my-auto flex flex-col items-center justify-center'>
				<div className='w-[230px] h-[230px] flex items-center justify-center p-2'>
					<img
						src={sekolah.logo_kiri || DEFAULT_LOGO_KIRI}
						alt='Logo Sekolah'
						className='w-full h-full object-contain'
						onError={(e) => {
							e.currentTarget.src = DEFAULT_LOGO_KIRI;
						}}
					/>
				</div>
			</div>

			<div className='w-full flex flex-col items-center my-6 space-y-4'>
				<div className='w-full max-w-[400px] text-center space-y-1.5'>
					<p className='text-[13pt] font-bold text-gray-900'>Nama Peserta Didik :</p>
					<div className='border-3 border-black py-2.5 px-4 bg-white'>
						<p className='text-[13pt] font-black uppercase tracking-wide text-black m-0'>
							{bundle.siswa.nama_lengkap}
						</p>
					</div>
				</div>

				<div className='w-full max-w-[400px] text-center space-y-1.5'>
					<p className='text-[13pt] font-bold text-gray-900'>NIS / NISN :</p>
					<div className='border-3 border-black py-2.5 px-4 bg-white'>
						<p className='text-[13pt] font-black tracking-wider text-black m-0'>
							{bundle.siswa.nis || '-'} / {bundle.siswa.nisn || '-'}
						</p>
					</div>
				</div>
			</div>

			<div className='mt-auto pt-6 text-center space-y-1 w-full'>
				<h3 className='text-[12pt] font-black uppercase tracking-wider m-0'>
					{resolveRaporCoverMinistry(sekolah)}
				</h3>
				<h4 className='text-[11.5pt] font-black uppercase tracking-wider m-0 text-black'>
					REPUBLIK INDONESIA
				</h4>
			</div>
		</div>
	);

	const renderSchoolIdentityPage = () => (
		<div className='rapor-sheet bg-white mx-auto border-4 border-[#0a0a0a] rounded-2xl shadow-[12px_12px_0px_0px_#0a0a0a] flex flex-col justify-between'>
			<div>
				<div className='text-center mb-8 space-y-1'>
					<h1 className='text-[16pt] font-black uppercase tracking-wide m-0'>RAPOR</h1>
					<h2 className='text-[14pt] font-black uppercase tracking-wide m-0'>
						{sekolah.nama_sekolah || 'SMP IT TEBUIRENG 4 AL-ISHLAH'}
					</h2>
				</div>

				<table className='w-full border-collapse text-[11pt]' style={{ lineHeight: '1.8' }}>
					<tbody>
						<tr>
							<td className='py-1 font-bold align-top' style={{ width: '230px' }}>Nama Satuan Pendidikan</td>
							<td className='py-1 text-center align-top' style={{ width: '20px' }}>:</td>
							<td className='py-1 font-bold uppercase align-top'>{sekolah.nama_sekolah || '-'}</td>
						</tr>
						<tr>
							<td className='py-1 font-bold align-top'>NPSN</td>
							<td className='py-1 text-center align-top'>:</td>
							<td className='py-1 align-top'>{sekolah.npsn || '-'}</td>
						</tr>
						<tr>
							<td className='py-1 font-bold align-top'>NIS / NSS / NDS</td>
							<td className='py-1 text-center align-top'>:</td>
							<td className='py-1 align-top'>{sekolah.nis_nss_nds || '-'}</td>
						</tr>
						<tr>
							<td colSpan='3' className='pt-2 pb-0.5 font-bold uppercase'>Alamat</td>
						</tr>
						<tr>
							<td className='py-0.5 pl-4 font-normal align-top'>Satuan Pendidikan</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5 align-top leading-snug'>{sekolah.alamat || '-'}</td>
						</tr>
						<tr>
							<td className='py-0.5 pl-4 font-normal align-top'>Kelurahan / Desa</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5 align-top'>{sekolah.kelurahan_desa || '-'}</td>
						</tr>
						<tr>
							<td className='py-0.5 pl-4 font-normal align-top'>Kecamatan</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5 align-top'>{sekolah.kecamatan || '-'}</td>
						</tr>
						<tr>
							<td className='py-0.5 pl-4 font-normal align-top'>Kota / Kabupaten</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5 align-top'>{sekolah.kota_kabupaten || '-'}</td>
						</tr>
						<tr>
							<td className='py-0.5 pl-4 font-normal align-top'>Provinsi</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5 align-top'>{sekolah.provinsi || '-'}</td>
						</tr>
						<tr>
							<td className='py-1 font-bold align-top'>Website</td>
							<td className='py-1 text-center align-top'>:</td>
							<td className='py-1 text-blue-900 align-top'>{sekolah.website || '-'}</td>
						</tr>
						<tr>
							<td className='py-1 font-bold align-top'>E-mail</td>
							<td className='py-1 text-center align-top'>:</td>
							<td className='py-1 text-blue-900 align-top'>{sekolah.email || '-'}</td>
						</tr>
					</tbody>
				</table>
			</div>
		</div>
	);

	const renderStudentBiodataPage = () => (
		<div className='rapor-sheet bg-white mx-auto border-4 border-[#0a0a0a] rounded-2xl shadow-[12px_12px_0px_0px_#0a0a0a] flex flex-col text-[9.5pt]'>
			<div>
				<div className='text-center mb-3 pb-1'>
					<h2 className='text-[12pt] font-black uppercase tracking-wider m-0'>IDENTITAS PESERTA DIDIK</h2>
				</div>

				<table className='w-full border-collapse' style={{ lineHeight: '1.45' }}>
					<tbody>
						{[
							['1.', 'Nama Peserta Didik (Lengkap)', bio.namaLengkap, true],
							['2.', 'Nomor Induk / NISN', bio.nisNisn],
							['3.', 'Tempat Tanggal Lahir', bio.ttl],
							['4.', 'Jenis Kelamin', bio.jenisKelamin],
							['5.', 'Agama', bio.agama],
							['6.', 'Status dalam Keluarga', bio.statusDalamKeluarga],
							['7.', 'Anak ke', bio.anakKe],
							['8.', 'Alamat Peserta Didik', bio.alamat],
							['9.', 'Nomor Telepon', bio.teleponSiswa],
							['10.', 'Sekolah Asal', bio.sekolahAsal],
						].map(([no, label, val, isBold]) => (
							<tr key={no}>
								<td className='py-0.5 align-top font-bold' style={{ width: '24px' }}>{no}</td>
								<td className='py-0.5 align-top' style={{ width: '220px' }}>{label}</td>
								<td className='py-0.5 text-center align-top' style={{ width: '15px' }}>:</td>
								<td className={`py-0.5 align-top ${isBold ? 'font-bold' : ''}`}>{val}</td>
							</tr>
						))}
						<tr>
							<td className='py-0.5 align-top font-bold'>11.</td>
							<td className='py-0.5 align-top' colSpan='3'>Diterima di sekolah ini</td>
						</tr>
						<tr>
							<td />
							<td className='py-0.5 pl-4'>Di kelas</td>
							<td className='py-0.5 text-center'>:</td>
							<td className='py-0.5'>{bio.diterimaDiKelas}</td>
						</tr>
						<tr>
							<td />
							<td className='py-0.5 pl-4'>Pada tanggal</td>
							<td className='py-0.5 text-center'>:</td>
							<td className='py-0.5'>{bio.diterimaPadaTanggal}</td>
						</tr>
						<tr>
							<td className='py-0.5 align-top font-bold'>12.</td>
							<td className='py-0.5 align-top' colSpan='3'>Nama Orang Tua</td>
						</tr>
						<tr>
							<td />
							<td className='py-0.5 pl-4'>a. Ayah</td>
							<td className='py-0.5 text-center'>:</td>
							<td className='py-0.5 font-bold'>{bio.namaAyah}</td>
						</tr>
						<tr>
							<td />
							<td className='py-0.5 pl-4'>b. Ibu</td>
							<td className='py-0.5 text-center'>:</td>
							<td className='py-0.5 font-bold'>{bio.namaIbu}</td>
						</tr>
						<tr>
							<td className='py-0.5 align-top font-bold'>13.</td>
							<td className='py-0.5 align-top'>Alamat Orang Tua</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5 align-top leading-snug'>{bio.alamatOrangTua}</td>
						</tr>
						<tr>
							<td />
							<td className='py-0.5 align-top'>Nomor Telepon Orang Tua</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5'>{bio.teleponOrangTua}</td>
						</tr>
						<tr>
							<td className='py-0.5 align-top font-bold'>14.</td>
							<td className='py-0.5 align-top' colSpan='3'>Pekerjaan Orang Tua</td>
						</tr>
						<tr>
							<td />
							<td className='py-0.5 pl-4'>a. Ayah</td>
							<td className='py-0.5 text-center'>:</td>
							<td className='py-0.5'>{bio.pekerjaanAyah}</td>
						</tr>
						<tr>
							<td />
							<td className='py-0.5 pl-4'>b. Ibu</td>
							<td className='py-0.5 text-center'>:</td>
							<td className='py-0.5'>{bio.pekerjaanIbu}</td>
						</tr>
						<tr>
							<td className='py-0.5 align-top font-bold'>15.</td>
							<td className='py-0.5 align-top'>Nama Wali Peserta Didik</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5'>{bio.namaWali}</td>
						</tr>
						<tr>
							<td className='py-0.5 align-top font-bold'>16.</td>
							<td className='py-0.5 align-top'>Alamat Wali Peserta Didik</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5 align-top leading-snug'>{bio.alamatWali}</td>
						</tr>
						<tr>
							<td />
							<td className='py-0.5 align-top'>Nomor Telpon Wali</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5'>{bio.teleponWali}</td>
						</tr>
						<tr>
							<td className='py-0.5 align-top font-bold'>17.</td>
							<td className='py-0.5 align-top'>Pekerjaan Wali Peserta Didik</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5'>{bio.pekerjaanWali}</td>
						</tr>
					</tbody>
				</table>
			</div>

			<div className='flex items-end justify-between px-8 mt-4 rapor-no-break'>
				<div
					className='border-2 border-black flex flex-col items-center justify-center text-center text-xs font-bold text-gray-500 bg-gray-50'
					style={{ width: '3cm', height: '4cm' }}>
					<span>Foto</span>
					<span>3 x 4 cm</span>
				</div>

				<div className='text-center leading-snug' style={{ width: '260px' }}>
					<p className='text-[10pt] mb-1'>
						{tempatBiodataDisplay}, {bio.diterimaPadaTanggal}
					</p>
					<p className='text-[10pt] font-semibold mb-12'>Kepala Sekolah,</p>
					<p className='text-[10.5pt] font-bold underline'>{sekolah.nama_kepsek || '-'}</p>
					<p className='text-[9.5pt]'>NIP. {sekolah.nip_kepsek || '-'}</p>
				</div>
			</div>
		</div>
	);

	const renderStudentHeader = (showTitle = false) => (
		<div className='mb-2.5 text-[9.5pt] leading-tight text-black rapor-no-break'>
			<div className='flex justify-between items-start gap-4 pb-2 border-b-2 border-black'>
				<table className='border-collapse' style={{ width: '58%' }}>
					<tbody>
						<tr>
							<td className='py-0.5 font-semibold align-top' style={{ width: '132px' }}>Nama Peserta Didik</td>
							<td className='py-0.5 text-center align-top' style={{ width: '14px' }}>:</td>
							<td className='py-0.5 font-bold align-top'>{formatStudentNameTitleCase(bundle.siswa.nama_lengkap)}</td>
						</tr>
						<tr>
							<td className='py-0.5 font-semibold align-top'>NIS / NISN</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5 align-top'>{bundle.siswa.nis || '-'} / {bundle.siswa.nisn || '-'}</td>
						</tr>
						<tr>
							<td className='py-0.5 font-semibold align-top'>Nama Sekolah</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5 align-top'>{sekolah.nama_sekolah || '-'}</td>
						</tr>
						<tr>
							<td className='py-0.5 font-semibold align-top'>Alamat Sekolah</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5 align-top leading-snug'>{sekolah.alamat || '-'}</td>
						</tr>
					</tbody>
				</table>

				<table className='border-collapse' style={{ width: '39%' }}>
					<tbody>
						<tr>
							<td className='py-0.5 font-semibold align-top' style={{ width: '105px' }}>Kelas</td>
							<td className='py-0.5 text-center align-top' style={{ width: '14px' }}>:</td>
							<td className='py-0.5 font-bold align-top'>{bundle.kelas.nama_kelas}</td>
						</tr>
						<tr>
							<td className='py-0.5 font-semibold align-top'>Fase</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5 align-top'>{bundle.kelas.fase || 'D'}</td>
						</tr>
						<tr>
							<td className='py-0.5 font-semibold align-top'>Semester</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5 align-top'>{semesterLabel}</td>
						</tr>
						<tr>
							<td className='py-0.5 font-semibold align-top'>Tahun Pelajaran</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5 align-top'>{tahunAjaran}</td>
						</tr>
					</tbody>
				</table>
			</div>
			{showTitle && (
				<div className='text-center mt-2.5 mb-0.5'>
					<h2 className='text-[11.5pt] font-black uppercase tracking-wider m-0'>
						LAPORAN HASIL BELAJAR (RAPOR)
					</h2>
				</div>
			)}
		</div>
	);

	const renderGradeTable = (subjects, startNumber = 1) => (
		<table
			lang='id'
			className='w-full border-collapse border border-black text-[9.5pt] mb-2.5'
			style={{ tableLayout: 'fixed' }}>
			<thead>
				<tr className='bg-gray-100 font-bold text-center text-black'>
					<th className='border border-black p-1 text-center' style={{ width: '36px' }}>No</th>
					<th className='border border-black p-1.5 text-center' style={{ width: '142px' }}>Mata Pelajaran</th>
					<th className='border border-black p-1 text-center' style={{ width: '54px' }}>Nilai<br />Akhir</th>
					<th className='border border-black p-1.5 text-center'>Capaian Kompetensi</th>
				</tr>
			</thead>
			<tbody>
				{subjects.map((m, idx) => (
					<tr key={m.id || `${startNumber}-${idx}`} className='rapor-no-break'>
						<td className='border border-black p-1 text-center align-middle font-bold'>
							{startNumber + idx}.
						</td>
						<td className='rapor-mapel-cell border border-black p-1.5 align-middle font-semibold leading-snug break-words'>
							{m.nama_mapel || m.nama}
						</td>
						<td className='border border-black p-1 text-center align-middle font-bold text-[10pt]'>
							{m.nilai !== undefined && m.nilai !== null ? m.nilai : '-'}
						</td>
						<td className='rapor-capaian-cell border border-black align-middle text-justify break-words whitespace-pre-line'>
							{m.capaian || '-'}
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);

	const renderWaliSignatureOnly = () => (
		<div className='flex justify-end text-[9.5pt] mt-auto pt-2 leading-snug rapor-no-break'>
			<div className='text-center' style={{ width: '250px' }}>
				<p className='mb-0.5'>{tempatRaporDisplay}, {tanggalRaporDisplay}</p>
				<p className='font-semibold' style={{ marginBottom: '3rem' }}>Wali Kelas,</p>
				<p className='font-bold underline'>{bundle.kelas.wali_nama}</p>
				<p>NIP. {bundle.kelas.wali_nip || '-'}</p>
			</div>
		</div>
	);

	const renderClosingSections = () => {
		const ekskulList = bundle.ekstrakurikuler || [];
		const catatanWali = String(bundle.ketidakhadiran?.catatan_wali_kelas || bundle.ketidakhadiran?.catatan || '').trim();
		const isSem2 = Number(semester) === 2;
		const plenoDecision = bundle.pleno_keputusan?.keputusan || '';
		const plenoNote = bundle.pleno_keputusan?.catatan || '';

		return (
			<div
				className='rapor-closing-section flex flex-col'
				style={{
					gap: 'var(--cls-gap, 12px)',
					fontSize: 'var(--cls-fs, 9.5pt)',
					lineHeight: 'var(--cls-lh, 1.38)',
				}}>
				<div className='rapor-no-break'>
					<h4 className='font-bold mb-1 uppercase text-[1em]'>Kegiatan Ekstrakurikuler</h4>
					<table className='rapor-closing-ekskul-table w-full border-collapse border border-black text-[1em]' style={{ tableLayout: 'fixed' }}>
						<thead>
							<tr className='bg-gray-100 font-bold text-center text-black'>
								<th className='border border-black rapor-closing-cell text-center' style={{ width: '36px' }}>No</th>
								<th className='border border-black rapor-closing-cell text-center' style={{ width: '205px' }}>Nama Kegiatan Ekstrakurikuler</th>
								<th className='border border-black rapor-closing-cell text-center'>Predikat &amp; Keterangan</th>
							</tr>
						</thead>
						<tbody>
							{ekskulList.length === 0 ? (
								<tr>
									<td className='border border-black rapor-closing-cell text-center'>1.</td>
									<td className='border border-black rapor-closing-cell'>-</td>
									<td className='border border-black rapor-closing-cell'>-</td>
								</tr>
							) : (
								ekskulList.map((ex, i) => {
									const predText = ex.predikat && ex.predikat !== '-' ? ex.predikat : '';
									const ketText = ex.keterangan && ex.keterangan !== '-' ? ex.keterangan : '';
									const summary = predText ? `${predText}${ketText ? ` — ${ketText}` : ''}` : ketText || '-';
									return (
										<tr key={i} className='rapor-no-break'>
											<td className='border border-black rapor-closing-cell text-center'>{i + 1}.</td>
											<td className='border border-black rapor-closing-cell font-semibold'>{ex.nama_kegiatan || ex.nama_ekskul}</td>
											<td className='border border-black rapor-closing-cell break-words'>{summary}</td>
										</tr>
									);
								})
							)}
						</tbody>
					</table>
				</div>

				<div className='rapor-no-break'>
					<table className='rapor-closing-absensi-table border-collapse border border-black text-[1em]' style={{ width: '260px' }}>
						<thead>
							<tr className='bg-gray-100 font-bold text-center text-black'>
								<th colSpan='3' className='border border-black rapor-closing-cell text-center font-bold'>Ketidakhadiran</th>
							</tr>
						</thead>
						<tbody>
							<tr>
								<td className='border border-black rapor-closing-cell font-semibold' style={{ width: '145px' }}>Sakit</td>
								<td className='border border-black rapor-closing-cell text-center font-bold' style={{ width: '55px' }}>{bundle.ketidakhadiran?.sakit || 0}</td>
								<td className='border border-black rapor-closing-cell text-center' style={{ width: '60px' }}>Hari</td>
							</tr>
							<tr>
								<td className='border border-black rapor-closing-cell font-semibold'>Izin</td>
								<td className='border border-black rapor-closing-cell text-center font-bold'>{bundle.ketidakhadiran?.izin || 0}</td>
								<td className='border border-black rapor-closing-cell text-center'>Hari</td>
							</tr>
							<tr>
								<td className='border border-black rapor-closing-cell font-semibold'>Tanpa Keterangan</td>
								<td className='border border-black rapor-closing-cell text-center font-bold'>{bundle.ketidakhadiran?.tanpa_keterangan ?? 0}</td>
								<td className='border border-black rapor-closing-cell text-center'>Hari</td>
							</tr>
						</tbody>
					</table>
				</div>

				<div className='rapor-no-break'>
					<h4 className='font-bold mb-1 uppercase text-[1em]'>Catatan Wali Kelas</h4>
					<div
						className='rapor-closing-catatan-box border border-black rounded flex items-center text-left'
						style={{
							padding: 'var(--cls-py, 4px) 8px',
							fontSize: catatanWali.length > 220 ? '0.9em' : '1em',
							lineHeight: 'var(--cls-lh, 1.38)',
						}}>
						<div className='w-full break-words whitespace-pre-line'>{catatanWali || '-'}</div>
					</div>
				</div>

				{isSem2 && (
					<div
						className='border border-black rounded rapor-no-break'
						style={{
							padding: 'calc(var(--cls-py, 4px) + 2px) 8px',
							fontSize: '0.95em',
							lineHeight: 'var(--cls-lh, 1.35)',
						}}>
						<h4 className='font-bold uppercase text-[1em] mb-0.5'>Keputusan :</h4>
						<p>Berdasarkan pencapaian kompetensi pada semester ke-1 dan ke-2, peserta didik ditetapkan :</p>
						<p className='font-bold mt-1'>
							{plenoDecision || '(Keputusan kenaikan kelas / kelulusan belum ditetapkan di Pleno)'}
						</p>
						{plenoNote && <p className='text-[0.92em] italic mt-0.5'>Catatan Pleno: {plenoNote}</p>}
					</div>
				)}

				<div className='pt-1 text-[1em] leading-snug rapor-signature-block rapor-no-break'>
					<div className='flex justify-between items-start px-2' style={{ marginBottom: 'var(--cls-sign-mb, 12px)' }}>
						<div className='text-center' style={{ width: '250px' }}>
							<p className='font-semibold'>Mengetahui,</p>
							<p className='font-semibold mb-0.5'>Orang Tua / Wali,</p>
							<div style={{ height: 'var(--cls-sign-gap, 3.25rem)' }} />
							<p className='border-b border-black w-44 mx-auto' />
						</div>
						<div className='text-center' style={{ width: '250px' }}>
							<p className='mb-0.5'>{tempatRaporDisplay}, {tanggalRaporDisplay}</p>
							<p className='font-semibold mb-0.5'>Wali Kelas,</p>
							<div style={{ height: 'var(--cls-sign-gap, 3.25rem)' }} />
							<p className='font-bold underline'>{bundle.kelas.wali_nama}</p>
							<p>NIP. {bundle.kelas.wali_nip || '-'}</p>
						</div>
					</div>

					<div className='flex justify-center'>
						<div className='text-center' style={{ width: '320px' }}>
							<p className='font-semibold'>Mengetahui,</p>
							<p className='font-semibold mb-0.5'>Kepala {sekolah.nama_sekolah || 'Sekolah'},</p>
							<div style={{ height: 'var(--cls-sign-gap, 3.25rem)' }} />
							<p className='font-bold underline'>{sekolah.nama_kepsek || '-'}</p>
							<p>NIP. {sekolah.nip_kepsek || '-'}</p>
						</div>
					</div>
				</div>
			</div>
		);
	};

	const preparedSheetList = [];
	const showCover = activeSheet === 'semua' || activeSheet === 'cover';
	const showSekolah = activeSheet === 'semua' || activeSheet === 'sekolah';
	const showBiodata = activeSheet === 'semua' || activeSheet === 'biodata';
	const showNilai = activeSheet === 'semua' || activeSheet === 'semester' || activeSheet === 'nilai';
	const showEkskulOnly = activeSheet === 'ekskul';

	if (showCover) {
		preparedSheetList.push({
			key: `${bundle.siswa.id}-cover`,
			studentName: bundle.siswa.nama_lengkap,
			label: 'Cover Rapor',
			node: renderCoverPage(),
		});
	}
	if (showSekolah) {
		preparedSheetList.push({
			key: `${bundle.siswa.id}-sekolah`,
			studentName: bundle.siswa.nama_lengkap,
			label: 'Identitas Sekolah',
			node: renderSchoolIdentityPage(),
		});
	}
	if (showBiodata) {
		preparedSheetList.push({
			key: `${bundle.siswa.id}-biodata`,
			studentName: bundle.siswa.nama_lengkap,
			label: 'Biodata Siswa',
			node: renderStudentBiodataPage(),
		});
	}
	if (showNilai) {
		const includeClosing = activeSheet === 'semua' || activeSheet === 'semester';
		subjectPages.forEach((page, pIdx) => {
			const isLastSubjectPage = pIdx === subjectPages.length - 1;
			const renderClosingInline = includeClosing && isLastSubjectPage && !splitClosingToNewPage;
			const endNumber = page.startNumber + Math.max(0, page.items.length - 1);
			const rangeText = page.items.length > 0 ? `Mapel ${page.startNumber}–${endNumber}` : 'Nilai';
			const fitKey = [
				bundle.siswa.id,
				pIdx,
				renderClosingInline ? 'inline' : 'ttd',
				semester,
				tempatRaporDisplay,
				tanggalRaporDisplay,
				bundle.kelas.wali_nama,
				pageGeo.paperMode,
				pageGeo.offsetXMm,
				pageGeo.offsetYMm,
				String(bundle.ketidakhadiran?.catatan_wali_kelas || '').length,
				(bundle.ekstrakurikuler || []).length,
				...page.items.map((m) => `${m.id}:${m.nilai}:${String(m.capaian || '').length}`),
			].join('|');

			preparedSheetList.push({
				key: `${bundle.siswa.id}-nilai-${pIdx}`,
				studentName: bundle.siswa.nama_lengkap,
				label: `Lembar Nilai ${pIdx + 1} (${rangeText})`,
				node: (
					<FitGradeSheet
						fitKey={fitKey}
						header={renderStudentHeader(pIdx === 0)}
						table={renderGradeTable(page.items, page.startNumber)}
						footer={renderClosingInline ? <div className='mt-1'>{renderClosingSections()}</div> : renderWaliSignatureOnly()}
					/>
				),
			});
		});

		if (includeClosing && splitClosingToNewPage) {
			const closingFitKey = [
				bundle.siswa.id,
				semester,
				tempatRaporDisplay,
				tanggalRaporDisplay,
				bundle.kelas.wali_nama,
				pageGeo.paperMode,
				pageGeo.offsetXMm,
				pageGeo.offsetYMm,
				String(bundle.ketidakhadiran?.catatan_wali_kelas || '').length,
				...(bundle.ekstrakurikuler || []).map((ex) => `${ex.nama_ekskul}:${ex.predikat}:${String(ex.keterangan || '').length}`),
			].join('|');
			preparedSheetList.push({
				key: `${bundle.siswa.id}-penutup`,
				studentName: bundle.siswa.nama_lengkap,
				label: 'Lembar Penutup & Pengesahan',
				node: (
					<FitClosingSheet
						fitKey={closingFitKey}
						header={renderStudentHeader(false)}
						content={renderClosingSections()}
					/>
				),
			});
		}
	}
	if (showEkskulOnly) {
		const closingFitKey = [
			bundle.siswa.id,
			'ekskul-only',
			semester,
			tempatRaporDisplay,
			tanggalRaporDisplay,
			bundle.kelas.wali_nama,
			pageGeo.paperMode,
			pageGeo.offsetXMm,
			pageGeo.offsetYMm,
			String(bundle.ketidakhadiran?.catatan_wali_kelas || '').length,
		].join('|');
		preparedSheetList.push({
			key: `${bundle.siswa.id}-ekskul-only`,
			studentName: bundle.siswa.nama_lengkap,
			label: 'Lembar Penutup & Pengesahan',
			node: (
				<FitClosingSheet
					fitKey={closingFitKey}
					header={renderStudentHeader(false)}
					content={renderClosingSections()}
				/>
			),
		});
	}

	return (
		<div className='space-y-6 print:space-y-0'>
			<style
				dangerouslySetInnerHTML={{
					__html: `
						#rapor-print-container,
						#rapor-print-container * {
							font-family: Arial, Helvetica, sans-serif;
						}
						.rapor-sheet {
							width: ${pageGeo.pageWidthMm}mm;
							min-height: ${pageGeo.pageHeightMm}mm;
							padding: ${formatCssPaddingMm(pageGeo.stdPad)};
							box-sizing: border-box;
							color: #000000;
							position: relative;
						}
						.rapor-cover-sheet {
							padding: ${formatCssPaddingMm(pageGeo.coverPad)};
						}
						.rapor-sheet.rapor-sheet-fixed {
							height: ${pageGeo.pageHeightMm}mm;
							min-height: ${pageGeo.pageHeightMm}mm;
							padding: ${formatCssPaddingMm(pageGeo.fixedPreviewPad)};
							display: flex;
							flex-direction: column;
							overflow: hidden;
						}
						.rapor-fixed-head,
						.rapor-fixed-foot {
							flex: 0 0 auto;
						}
						.rapor-grade-area,
						.rapor-closing-area {
							flex: 0 1 auto;
							min-height: 0;
							overflow: hidden;
						}
						.rapor-closing-cell {
							padding: var(--cls-py, 4px) 6px;
							line-height: var(--cls-lh, 1.38);
						}
						.rapor-fixed-spacer {
							flex: 1 1 0;
							min-height: 0;
						}
						.rapor-sheet.rapor-sheet-fixed.rapor-fit-overflow {
							height: auto;
							overflow: visible;
						}
						.rapor-fit-overflow .rapor-grade-area,
						.rapor-fit-overflow .rapor-closing-area {
							flex: 0 0 auto;
							overflow: visible;
						}
						.rapor-capaian-cell {
							font-size: var(--cap-fs, 9.5pt);
							line-height: var(--cap-lh, 1.35);
							padding: var(--cap-py, 5px) 7px;
							overflow-wrap: anywhere;
							hyphens: auto;
						}
						.rapor-mapel-cell {
							font-size: var(--mapel-fs, 9.5pt);
							hyphens: auto;
						}
						@media print {
							@page {
								size: ${pageGeo.pageWidthMm}mm ${pageGeo.pageHeightMm}mm;
								margin: 0mm;
							}
							:root {
								--background: transparent !important;
							}
							html, body {
								margin: 0 !important;
								padding: 0 !important;
								background: transparent !important;
								background-color: transparent !important;
								color: #000000 !important;
								height: auto !important;
								min-height: auto !important;
								overflow: visible !important;
								display: block !important;
								-webkit-print-color-adjust: exact !important;
								print-color-adjust: exact !important;
							}
							body > div,
							body main {
								background: transparent !important;
								background-color: transparent !important;
								margin: 0 !important;
								padding: 0 !important;
								min-height: 0 !important;
								height: auto !important;
								max-width: none !important;
							}
							.print\\:hidden,
							header,
							aside,
							nav,
							footer {
								display: none !important;
							}
							#rapor-print-container {
								display: block !important;
								position: static !important;
								width: 100% !important;
								max-width: 100% !important;
								margin: 0 !important;
								padding: 0 !important;
								background: transparent !important;
							}
							.rapor-sheet {
								width: 100% !important;
								min-height: auto !important;
								height: auto !important;
								max-height: none !important;
								margin: 0 !important;
								padding: ${formatCssPaddingMm(pageGeo.stdPad)} !important;
								box-sizing: border-box !important;
								border: none !important;
								border-radius: 0 !important;
								box-shadow: none !important;
								outline: none !important;
								overflow: visible !important;
								background: transparent !important;
								display: block !important;
							}
							.rapor-sheet.rapor-sheet-fixed,
							.rapor-sheet.rapor-sheet-fixed.rapor-fit-overflow {
								padding: ${formatCssPaddingMm(pageGeo.fixedPrintPad)} !important;
								box-sizing: border-box !important;
								height: auto !important;
								min-height: 0 !important;
								max-height: none !important;
								display: block !important;
								overflow: visible !important;
								outline: none !important;
							}
							.rapor-grade-area,
							.rapor-closing-area {
								overflow: visible !important;
							}
							.rapor-fixed-spacer {
								display: none !important;
							}
							.rapor-cover-sheet {
								min-height: ${pageGeo.coverPrintMinHeightMm}mm !important;
								display: flex !important;
								flex-direction: column !important;
								justify-content: space-between !important;
								padding: ${formatCssPaddingMm(pageGeo.coverPad)} !important;
								box-sizing: border-box !important;
							}
							.rapor-no-break {
								break-inside: avoid !important;
								page-break-inside: avoid !important;
							}
							.print-page-break {
								break-after: page !important;
								page-break-after: always !important;
							}
						}
					`,
				}}
			/>

			{/* Panel Terpadu Pengaturan & Cetak Rapor: Identik dengan RaporPrintWorkspace */}
			<div className='print:hidden bg-white border-3 border-black rounded-2xl shadow-[4px_4px_0px_0px_#000] overflow-hidden'>
				<div className='p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 border-b-2 border-black/15'>
					<div className='space-y-1'>
						<h2 className='text-xl sm:text-2xl font-black text-black flex items-center gap-2'>
							<Printer className='w-6 h-6 text-emerald-600' />
							<span>Cetak Rapor Resmi (216×300mm)</span>
						</h2>
						<p className='text-xs sm:text-sm font-medium text-gray-600'>
							Pratinjau dokumen Rapor Pendidikan Kurikulum Merdeka dengan paginasi 216×300mm dinamis agar tabel &amp; tanda tangan tidak terpotong.
						</p>
					</div>

					<div className='flex flex-wrap items-center gap-2.5'>
						<button
							type='button'
							onClick={() => handleGeneratePdf('download')}
							disabled={Boolean(pdfActionLoading)}
							className='px-3.5 py-2.5 bg-emerald-300 hover:bg-emerald-400 text-black font-black text-xs sm:text-sm rounded-xl border-2 border-black shadow-[3px_3px_0px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] disabled:opacity-50 transition-all flex items-center gap-2 cursor-pointer'>
							{pdfActionLoading === 'download' ? (
								<Loader2 className='w-4 h-4 animate-spin' />
							) : (
								<Download className='w-4 h-4' />
							)}
							<span>{pdfActionLoading === 'download' ? 'Mengunduh...' : 'Unduh PDF'}</span>
						</button>

						<div className='inline-flex items-center gap-1.5'>
							<button
								type='button'
								onClick={handleBrowserPrint}
								title='Cetak langsung HTML via dialog browser'
								className='px-4 py-2.5 bg-yellow-300 hover:bg-yellow-400 text-black font-black text-xs sm:text-sm rounded-xl border-2 border-black shadow-[3px_3px_0px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] transition-all flex items-center gap-2 cursor-pointer'>
								<Printer className='w-4 h-4' />
								<span>Print Browser</span>
							</button>
							<button
								type='button'
								onClick={() => setShowPrintTutorial(true)}
								aria-label='Panduan Pengaturan Cetak'
								title='Lihat panduan pengaturan Print Browser'
								className='p-2.5 bg-white hover:bg-yellow-100 text-black font-black text-xs rounded-xl border-2 border-black shadow-[2px_2px_0px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] transition-all flex items-center justify-center cursor-pointer'>
								<HelpCircle className='w-4 h-4' />
							</button>
						</div>
					</div>
				</div>

				<div className='divide-y-2 divide-black/10'>
					{/* Baris A: Info Siswa & Titimangsa */}
					<div className='px-4 py-3 sm:px-5 space-y-2.5'>
						<div className='flex flex-wrap items-center justify-between gap-3'>
							<div className='flex flex-wrap items-center gap-2.5 text-xs'>
								<span className='px-3 py-1 bg-yellow-200 border border-black rounded-lg font-black'>
									{bundle.kelas.nama_kelas}
								</span>
								<span className='px-3 py-1 bg-gray-100 border border-black rounded-lg font-bold'>
									{bundle.siswa.nama_lengkap} ({bundle.siswa.nis || bundle.siswa.nisn || '-'})
								</span>
								<span className='px-2.5 py-1 bg-gray-100 text-black border border-black rounded-lg font-black'>
									Semester {semester} • {tahunAjaran}
								</span>
							</div>

							<div className='flex items-center gap-2 flex-wrap'>
								<Calendar className='w-4 h-4 text-purple-600 shrink-0' />
								<span className='text-xs font-black text-black'>
									Titimangsa: <strong>{tempatRaporDisplay}</strong>, <strong>{tanggalRaporDisplay || '-'}</strong>
								</span>
								{isOfficialDate ? (
									<span className='inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 bg-emerald-100 text-emerald-900 border border-emerald-400 rounded-md'>
										<CheckCircle2 className='w-3 h-3 text-emerald-700' />
										<span>Disahkan Kurikulum</span>
									</span>
								) : customTanggalRapor ? (
									<span className='inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 bg-blue-100 text-blue-900 border border-blue-400 rounded-md'>
										<Edit3 className='w-3 h-3 text-blue-700' />
										<span>Disesuaikan Sesi Cetak</span>
									</span>
								) : (
									<span className='inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 bg-amber-100 text-amber-900 border border-amber-400 rounded-md'>
										<AlertCircle className='w-3 h-3 text-amber-700' />
										<span>Tanggal Otomatis Periode</span>
									</span>
								)}

								{isEditingTitimangsa ? (
									<div className='flex items-center gap-1.5 flex-wrap'>
										<input
											type='text'
											value={customTempatRapor !== '' ? customTempatRapor : tempatRaporDisplay}
											onChange={(e) => setCustomTempatRapor(e.target.value)}
											placeholder='Kota / Tempat'
											className='px-2 py-1 text-xs font-bold border-2 border-black rounded-lg w-32 bg-gray-50 focus:bg-yellow-50'
										/>
										<input
											type='text'
											value={customTanggalRapor !== '' ? customTanggalRapor : tanggalRaporDisplay}
											onChange={(e) => setCustomTanggalRapor(e.target.value)}
											placeholder='cth: 20 Desember 2026'
											className='px-2 py-1 text-xs font-bold border-2 border-black rounded-lg w-40 bg-gray-50 focus:bg-yellow-50'
										/>
										<button
											type='button'
											onClick={() => setIsEditingTitimangsa(false)}
											className='px-2.5 py-1 bg-emerald-300 hover:bg-emerald-400 text-black border border-black rounded-lg text-xs font-black flex items-center gap-1 cursor-pointer'>
											<Check className='w-3 h-3' /> Terapkan
										</button>
										{(customTanggalRapor || customTempatRapor) && (
											<button
												type='button'
												onClick={() => {
													setCustomTanggalRapor('');
													setCustomTempatRapor('');
													setIsEditingTitimangsa(false);
												}}
												className='px-2 py-1 bg-gray-200 hover:bg-gray-300 text-black border border-black rounded-lg text-xs font-bold cursor-pointer'
												title='Kembalikan ke default'>
												<RotateCcw className='w-3 h-3' />
											</button>
										)}
									</div>
								) : (
									<button
										type='button'
										onClick={() => setIsEditingTitimangsa(true)}
										className='px-2.5 py-1 bg-gray-100 hover:bg-yellow-200 text-black border border-black rounded-lg text-[11px] font-black flex items-center gap-1 cursor-pointer transition-all'>
										<Edit3 className='w-3 h-3' /> Ubah Tanggal Sesi
									</button>
								)}
							</div>
						</div>
					</div>

					{/* Baris B: Halaman Dicetak */}
					<div className='px-4 py-3 sm:px-5 bg-gray-50/70 space-y-2'>
						<div className='flex flex-wrap items-center gap-2'>
							<span className='text-xs font-black text-black mr-1 shrink-0'>Halaman Dicetak:</span>
							<div className='flex flex-wrap items-center gap-1.5'>
								{[
									{ id: 'semua', label: 'Buku Lengkap', isDefault: currentTingkat === 7 },
									{ id: 'cover', label: 'Cover' },
									{ id: 'sekolah', label: 'Data Sekolah' },
									{ id: 'biodata', label: 'Biodata Siswa' },
									{ id: 'semester', label: 'Nilai Semester', isDefault: currentTingkat === 8 || currentTingkat === 9 },
									{ id: 'nilai', label: 'Lembar Nilai' },
									{ id: 'ekskul', label: 'Lembar Penutup' },
								].map((tab) => {
									const isActive = activeSheet === tab.id;
									return (
										<button
											key={tab.id}
											type='button'
											onClick={() => setActiveSheet(tab.id)}
											className={`px-3 py-1.5 text-xs font-bold rounded-xl border-2 transition-all cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
												isActive
													? 'bg-black text-white border-black shadow-[2px_2px_0px_0px_#facc15]'
													: 'bg-white text-gray-800 border-gray-300 hover:border-black hover:bg-yellow-50'
											}`}>
											<span>{tab.label}</span>
											{tab.isDefault && (
												<span
													className={`text-[9.5px] px-1.5 py-0.5 rounded font-black uppercase ${
														isActive ? 'bg-yellow-400 text-black' : 'bg-gray-200 text-gray-700'
													}`}>
													Default
												</span>
											)}
										</button>
									);
								})}
							</div>
						</div>
					</div>

					{/* Baris C: Kertas Printer */}
					<div className='px-4 py-3 sm:px-5 bg-white space-y-2'>
						<div className='flex flex-wrap items-center justify-between gap-2.5'>
							<div className='flex flex-wrap items-center gap-2'>
								<span className='text-xs font-black text-black shrink-0'>Kertas Printer:</span>
								<div className='inline-flex flex-wrap items-center gap-1 bg-gray-100 p-1 border-2 border-black rounded-xl'>
									<button
										type='button'
										onClick={() => setPaperMode(RAPOR_PAPER_MODES.NATIVE_216X300)}
										className={`px-2.5 py-1 text-[11px] font-black rounded-lg transition-all cursor-pointer whitespace-nowrap ${
											!pageGeo.isA4Compensation
												? 'bg-black text-white shadow-[1px_1px_0px_#000]'
												: 'text-gray-700 hover:bg-white'
										}`}>
										Ukuran Asli (216×300 mm)
									</button>
									<button
										type='button'
										onClick={() => setPaperMode(RAPOR_PAPER_MODES.A4_ON_216X300)}
										className={`px-2.5 py-1 text-[11px] font-black rounded-lg transition-all cursor-pointer whitespace-nowrap ${
											pageGeo.isA4Compensation
												? 'bg-emerald-400 text-black border border-black shadow-[1px_1px_0px_#000]'
												: 'text-gray-700 hover:bg-white'
										}`}>
										Printer Hanya Ada A4 (Geser Tengah)
									</button>
								</div>
							</div>

							{pageGeo.isA4Compensation && (
								<div className='flex flex-wrap items-center gap-2 text-[11px] font-bold'>
									<div className='inline-flex items-center gap-1 bg-emerald-50 border border-black rounded-lg px-2 py-1'>
										<span className='text-gray-700'>Geser Kanan:</span>
										<button
											type='button'
											onClick={() => handleAdjustA4Offset('x', -0.5)}
											className='w-5 h-5 rounded bg-white border border-black font-black leading-none hover:bg-yellow-200 cursor-pointer'>
											-
										</button>
										<span className='min-w-[44px] text-center font-black text-black'>
											{pageGeo.offsetXMm >= 0 ? `+${pageGeo.offsetXMm}` : pageGeo.offsetXMm} mm
										</span>
										<button
											type='button'
											onClick={() => handleAdjustA4Offset('x', 0.5)}
											className='w-5 h-5 rounded bg-white border border-black font-black leading-none hover:bg-yellow-200 cursor-pointer'>
											+
										</button>
									</div>

									<div className='inline-flex items-center gap-1 bg-emerald-50 border border-black rounded-lg px-2 py-1'>
										<span className='text-gray-700'>Geser Bawah:</span>
										<button
											type='button'
											onClick={() => handleAdjustA4Offset('y', -0.5)}
											className='w-5 h-5 rounded bg-white border border-black font-black leading-none hover:bg-yellow-200 cursor-pointer'>
											-
										</button>
										<span className='min-w-[44px] text-center font-black text-black'>
											{pageGeo.offsetYMm >= 0 ? `+${pageGeo.offsetYMm}` : pageGeo.offsetYMm} mm
										</span>
										<button
											type='button'
											onClick={() => handleAdjustA4Offset('y', 0.5)}
											className='w-5 h-5 rounded bg-white border border-black font-black leading-none hover:bg-yellow-200 cursor-pointer'>
											+
										</button>
									</div>

									{(pageGeo.offsetXMm !== DEFAULT_A4_OFFSET_X_MM ||
										pageGeo.offsetYMm !== DEFAULT_A4_OFFSET_Y_MM) && (
										<button
											type='button'
											onClick={handleResetA4Offset}
											className='px-2 py-1 bg-gray-100 hover:bg-gray-200 border border-black rounded-lg font-black flex items-center gap-1 cursor-pointer'>
											<RotateCcw className='w-3 h-3' /> Reset
										</button>
									)}
								</div>
							)}
						</div>
					</div>

					{/* Tips Cetak */}
					<div className='px-4 py-2 sm:px-5 bg-sky-50 text-[11px] font-bold text-sky-950 flex flex-wrap items-center justify-between gap-2'>
						<span>
							💡 <strong>Tips Cetak Rapor:</strong> Klik <strong>Print Browser</strong> → buka <strong>More settings</strong> (<strong>Margins: Default</strong>, <strong>Scale: Default</strong>, unceklis <em>Two-sided</em> &amp; <em>Options</em>) atau gunakan tombol <strong>Unduh PDF</strong>.
						</span>
						<button
							type='button'
							onClick={() => setShowPrintTutorial(true)}
							className='underline font-black text-sky-900 hover:text-black shrink-0 cursor-pointer'>
							Lihat Panduan Gambar
						</button>
					</div>
				</div>
			</div>

			{/* Area Lembar Kertas Rapor */}
			<div id='rapor-print-container' className='block space-y-8 py-4 overflow-x-auto print:overflow-visible print:py-0 print:space-y-0'>
				{preparedSheetList.map((sheet, idx) => {
					const isLastSheet = idx === preparedSheetList.length - 1;
					const nextSheet = !isLastSheet ? preparedSheetList[idx + 1] : null;
					return (
						<div key={sheet.key} className={!isLastSheet ? 'print-page-break' : ''}>
							{sheet.node}
							{!isLastSheet && (
								<div className='print:hidden my-4 text-center text-xs font-black text-gray-500 uppercase tracking-widest'>
									─── Akhir {sheet.label} • Lanjut: {nextSheet?.label} ({sheet.studentName}) ───
								</div>
							)}
						</div>
					);
				})}
			</div>

			<BrowserPrintTutorialModal
				isOpen={showPrintTutorial}
				onClose={() => setShowPrintTutorial(false)}
				onProceedPrint={handleConfirmPrintTutorial}
				isA4Compensation={pageGeo.isA4Compensation}
				offsetXMm={pageGeo.offsetXMm}
				offsetYMm={pageGeo.offsetYMm}
				onEnableA4Mode={() => setPaperMode(RAPOR_PAPER_MODES.A4_ON_216X300)}
				onAdjustOffsetX={(delta) => handleAdjustA4Offset('x', delta)}
			/>
		</div>
	);
}
