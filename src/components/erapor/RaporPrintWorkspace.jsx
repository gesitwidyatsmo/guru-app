'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import Swal from 'sweetalert2';
import {
	Printer,
	Users,
	BookOpen,
	AlertCircle,
	Calendar,
	CheckCircle2,
	Edit3,
	Check,
	RotateCcw,
	ArrowLeft,
} from 'lucide-react';
import Loader from '@/app/components/loading';
import AcademicPeriodChip, { ArchiveBanner } from '@/app/components/AcademicPeriodChip';
import { useAcademic } from '@/context/AcademicContext';
import { DEFAULT_LOGO_KIRI } from '@/lib/defaultLogos';
import {
	computeBalancedRowHeightPx,
	formatBirthPlaceDate,
	formatDateIndo,
	formatGenderIndo,
	formatStudentPhone,
	formatStudentWali,
	getTingkatKelas,
	paginateRaporSubjects,
	resolveRaporCoverMinistry,
} from '@/lib/eraporPrintUtils';

export default function RaporPrintWorkspace({
	mode = 'wali',
	backHref = '/kurikulum/rapor',
	backLabel = 'Kembali ke Manajemen Rapor',
}) {
	const isKurikulumMode = mode === 'kurikulum';
	const { tahunAjar, semester: academicSemester } = useAcademic();
	const tahunAjaran = tahunAjar || '2026/2027';
	const semester = academicSemester || 1;

	const [kelasList, setKelasList] = useState([]);
	const [selectedKelasId, setSelectedKelasId] = useState('');
	const [selectedSiswaId, setSelectedSiswaId] = useState('');

	const [bundleData, setBundleData] = useState(null);
	const [loading, setLoading] = useState(true);
	const [errorMsg, setErrorMsg] = useState('');
	const [activeSheet, setActiveSheet] = useState('semua');

	const [customTanggalRapor, setCustomTanggalRapor] = useState('');
	const [customTempatRapor, setCustomTempatRapor] = useState('');
	const [isEditingTitimangsa, setIsEditingTitimangsa] = useState(false);

	useEffect(() => {
		setCustomTanggalRapor('');
		setCustomTempatRapor('');
		setIsEditingTitimangsa(false);
	}, [tahunAjaran, semester]);

	useEffect(() => {
		async function fetchMaster() {
			try {
				let listK = [];
				if (isKurikulumMode) {
					const resKelas = await fetch('/api/kelas?all=true', { cache: 'no-store' });
					if (resKelas.ok) listK = (await resKelas.json()) || [];
				} else {
					const [resKelas, resMyClass] = await Promise.all([
						fetch('/api/kelas?only_wali=true', { cache: 'no-store' }),
						fetch('/api/wali-kelas/my-class', { cache: 'no-store' }).catch(() => null),
					]);
					if (resKelas.ok) listK = (await resKelas.json()) || [];
					if (listK.length === 0 && resMyClass && resMyClass.ok) {
						const myC = await resMyClass.json();
						if (myC?.kelas) listK = [myC.kelas];
					}
				}

				setKelasList(listK);
				if (listK.length > 0) {
					setSelectedKelasId((prev) => prev || listK[0].id);
				}
			} catch (err) {
				console.error('Error fetching cetak master:', err);
			} finally {
				setLoading(false);
			}
		}
		fetchMaster();
	}, [isKurikulumMode]);

	const fetchRaporData = useCallback(async () => {
		if (!selectedKelasId) return;
		try {
			setLoading(true);
			setErrorMsg('');
			const url = `/api/erapor/cetak?kelas_id=${encodeURIComponent(selectedKelasId)}&semester=${semester}&tahun_ajaran=${encodeURIComponent(tahunAjaran)}`;
			const res = await fetch(url, { cache: 'no-store' });
			if (res.ok) {
				const json = await res.json();
				setBundleData(json);
				setErrorMsg('');
				if (json.students && json.students.length > 0) {
					setSelectedSiswaId((prev) => {
						if (prev === 'ALL') return 'ALL';
						if (prev && json.students.some((s) => s.siswa.id === prev)) return prev;
						return json.students[0].siswa.id;
					});
				} else {
					setSelectedSiswaId('');
				}
			} else {
				const errJson = await res.json().catch(() => ({}));
				const message = errJson.error || 'Gagal memuat data cetak rapor.';
				setErrorMsg(message);
				Swal.fire({
					icon: 'warning',
					title: 'Akses / Data Rapor',
					text: message,
				});
				setBundleData(null);
			}
		} catch (err) {
			console.error('Error fetching cetak data:', err);
			setBundleData(null);
			setErrorMsg('Terjadi kesalahan koneksi saat memuat data cetak rapor.');
		} finally {
			setLoading(false);
		}
	}, [selectedKelasId, semester, tahunAjaran]);

	useEffect(() => {
		fetchRaporData();
	}, [fetchRaporData]);

	const selectedKelasObj = useMemo(
		() => kelasList.find((k) => k.id === selectedKelasId),
		[kelasList, selectedKelasId]
	);
	const currentTingkat = getTingkatKelas(selectedKelasObj?.nama_kelas || selectedKelasObj?.kelas || '');

	const students = useMemo(() => bundleData?.students || [], [bundleData]);
	const sekolah = useMemo(() => bundleData?.sekolah || {}, [bundleData]);

	const tempatRaporDisplay = customTempatRapor.trim() || sekolah.tempat_rapor || 'Kuala Gading';
	const tanggalRaporDisplay = customTanggalRapor.trim() || sekolah.tanggal_rapor || '';
	const isOfficialDate = Boolean(sekolah.is_titimangsa_official) && !customTanggalRapor.trim();
	const semesterLabel = bundleData?.semester_label || (semester === 1 ? '1 (Ganjil)' : '2 (Genap)');

	const displayedBundles = useMemo(
		() => (selectedSiswaId === 'ALL' ? students : students.filter((s) => s.siswa.id === selectedSiswaId)),
		[selectedSiswaId, students]
	);

	const getCapaianTextClass = (text, isDensePage = false) => {
		const len = String(text || '').length;
		if (isDensePage || len > 240) return 'text-[8pt] leading-[1.22] px-2 py-1';
		if (len > 140) return 'text-[8.5pt] leading-[1.28] px-2 py-1.5';
		return 'text-[9.5pt] leading-[1.35] px-2 py-1.5';
	};

	const renderCoverPage = (bundle) => (
		<div className='rapor-sheet bg-white mx-auto border-4 border-[#0a0a0a] rounded-2xl shadow-[12px_12px_0px_0px_#0a0a0a] flex flex-col justify-between items-center text-center rapor-cover-sheet'>
			<div className='space-y-2 mt-2'>
				<h1 className='text-[18pt] font-black uppercase tracking-wider m-0 leading-tight'>
					RAPOR
				</h1>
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
							<td className='py-1 font-bold align-top' style={{ width: '230px' }}>
								Nama Satuan Pendidikan
							</td>
							<td className='py-1 text-center align-top' style={{ width: '20px' }}>
								:
							</td>
							<td className='py-1 font-bold uppercase align-top'>
								{sekolah.nama_sekolah || 'SMP IT TEBUIRENG 4 AL-ISHLAH'}
							</td>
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
							<td colSpan='3' className='pt-2 pb-0.5 font-bold uppercase'>
								Alamat
							</td>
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

	const renderStudentBiodataPage = (bundle) => {
		const s = bundle.siswa || {};
		const ttlDisplay = formatBirthPlaceDate(s.tempat_lahir, formatDateIndo(s.tanggal_lahir));

		return (
			<div className='rapor-sheet bg-white mx-auto border-4 border-[#0a0a0a] rounded-2xl shadow-[12px_12px_0px_0px_#0a0a0a] flex flex-col text-[9.5pt]'>
				<div>
					<div className='text-center mb-3 pb-1'>
						<h2 className='text-[12pt] font-black uppercase tracking-wider m-0'>
							IDENTITAS PESERTA DIDIK
						</h2>
					</div>

					<table className='w-full border-collapse' style={{ lineHeight: '1.45' }}>
						<tbody>
							<tr>
								<td className='py-0.5 align-top font-bold' style={{ width: '24px' }}>1.</td>
								<td className='py-0.5 align-top' style={{ width: '220px' }}>Nama Peserta Didik (Lengkap)</td>
								<td className='py-0.5 text-center align-top' style={{ width: '15px' }}>:</td>
								<td className='py-0.5 align-top font-bold uppercase'>{s.nama_lengkap}</td>
							</tr>
							<tr>
								<td className='py-0.5 align-top font-bold'>2.</td>
								<td className='py-0.5 align-top'>Nomor Induk / NISN</td>
								<td className='py-0.5 text-center align-top'>:</td>
								<td className='py-0.5 align-top'>{s.nis || '-'} / {s.nisn || '-'}</td>
							</tr>
							<tr>
								<td className='py-0.5 align-top font-bold'>3.</td>
								<td className='py-0.5 align-top'>Tempat Tanggal Lahir</td>
								<td className='py-0.5 text-center align-top'>:</td>
								<td className='py-0.5 align-top'>{ttlDisplay}</td>
							</tr>
							<tr>
								<td className='py-0.5 align-top font-bold'>4.</td>
								<td className='py-0.5 align-top'>Jenis Kelamin</td>
								<td className='py-0.5 text-center align-top'>:</td>
								<td className='py-0.5 align-top'>{formatGenderIndo(s.jenis_kelamin)}</td>
							</tr>
							<tr>
								<td className='py-0.5 align-top font-bold'>5.</td>
								<td className='py-0.5 align-top'>Agama</td>
								<td className='py-0.5 text-center align-top'>:</td>
								<td className='py-0.5 align-top'>{s.agama || 'Islam'}</td>
							</tr>
							<tr>
								<td className='py-0.5 align-top font-bold'>6.</td>
								<td className='py-0.5 align-top'>Status dalam Keluarga</td>
								<td className='py-0.5 text-center align-top'>:</td>
								<td className='py-0.5 align-top'>{s.status_dalam_keluarga || 'Anak Kandung'}</td>
							</tr>
							<tr>
								<td className='py-0.5 align-top font-bold'>7.</td>
								<td className='py-0.5 align-top'>Anak ke</td>
								<td className='py-0.5 text-center align-top'>:</td>
								<td className='py-0.5 align-top'>{s.anak_ke || '-'}</td>
							</tr>
							<tr>
								<td className='py-0.5 align-top font-bold'>8.</td>
								<td className='py-0.5 align-top'>Alamat Peserta Didik</td>
								<td className='py-0.5 text-center align-top'>:</td>
								<td className='py-0.5 align-top leading-snug'>{s.alamat || '-'}</td>
							</tr>
							<tr>
								<td className='py-0.5 align-top font-bold'>9.</td>
								<td className='py-0.5 align-top'>Nomor Telepon</td>
								<td className='py-0.5 text-center align-top'>:</td>
								<td className='py-0.5 align-top'>{formatStudentPhone(s)}</td>
							</tr>
							<tr>
								<td className='py-0.5 align-top font-bold'>10.</td>
								<td className='py-0.5 align-top'>Sekolah Asal</td>
								<td className='py-0.5 text-center align-top'>:</td>
								<td className='py-0.5 align-top'>{s.sekolah_asal || '-'}</td>
							</tr>
							<tr>
								<td className='py-0.5 align-top font-bold'>11.</td>
								<td className='py-0.5 align-top' colSpan='3'>Diterima di sekolah ini</td>
							</tr>
							<tr>
								<td />
								<td className='py-0.5 pl-4'>Di kelas</td>
								<td className='py-0.5 text-center'>:</td>
								<td className='py-0.5'>{s.diterima_di_kelas || '-'}</td>
							</tr>
							<tr>
								<td />
								<td className='py-0.5 pl-4'>Pada tanggal</td>
								<td className='py-0.5 text-center'>:</td>
								<td className='py-0.5'>{formatDateIndo(s.diterima_pada_tanggal) || '-'}</td>
							</tr>
							<tr>
								<td className='py-0.5 align-top font-bold'>12.</td>
								<td className='py-0.5 align-top' colSpan='3'>Nama Orang Tua</td>
							</tr>
							<tr>
								<td />
								<td className='py-0.5 pl-4'>a. Ayah</td>
								<td className='py-0.5 text-center'>:</td>
								<td className='py-0.5 font-bold'>{s.nama_ayah || '-'}</td>
							</tr>
							<tr>
								<td />
								<td className='py-0.5 pl-4'>b. Ibu</td>
								<td className='py-0.5 text-center'>:</td>
								<td className='py-0.5 font-bold'>{s.nama_ibu || '-'}</td>
							</tr>
							<tr>
								<td className='py-0.5 align-top font-bold'>13.</td>
								<td className='py-0.5 align-top'>Alamat Orang Tua</td>
								<td className='py-0.5 text-center align-top'>:</td>
								<td className='py-0.5 align-top leading-snug'>{s.alamat_orang_tua || s.alamat || '-'}</td>
							</tr>
							<tr>
								<td />
								<td className='py-0.5 align-top'>Nomor Telepon Orang Tua</td>
								<td className='py-0.5 text-center align-top'>:</td>
								<td className='py-0.5'>{s.telepon_orang_tua || '-'}</td>
							</tr>
							<tr>
								<td className='py-0.5 align-top font-bold'>14.</td>
								<td className='py-0.5 align-top' colSpan='3'>Pekerjaan Orang Tua</td>
							</tr>
							<tr>
								<td />
								<td className='py-0.5 pl-4'>a. Ayah</td>
								<td className='py-0.5 text-center'>:</td>
								<td className='py-0.5'>{s.pekerjaan_ayah || '-'}</td>
							</tr>
							<tr>
								<td />
								<td className='py-0.5 pl-4'>b. Ibu</td>
								<td className='py-0.5 text-center'>:</td>
								<td className='py-0.5'>{s.pekerjaan_ibu || '-'}</td>
							</tr>
							<tr>
								<td className='py-0.5 align-top font-bold'>15.</td>
								<td className='py-0.5 align-top'>Nama Wali Peserta Didik</td>
								<td className='py-0.5 text-center align-top'>:</td>
								<td className='py-0.5'>{formatStudentWali(s)}</td>
							</tr>
							<tr>
								<td className='py-0.5 align-top font-bold'>16.</td>
								<td className='py-0.5 align-top'>Alamat Wali Peserta Didik</td>
								<td className='py-0.5 text-center align-top'>:</td>
								<td className='py-0.5 align-top leading-snug'>{s.alamat_wali || '-'}</td>
							</tr>
							<tr>
								<td />
								<td className='py-0.5 align-top'>Nomor Telpon Wali</td>
								<td className='py-0.5 text-center align-top'>:</td>
								<td className='py-0.5'>{s.telepon_wali || '-'}</td>
							</tr>
							<tr>
								<td className='py-0.5 align-top font-bold'>17.</td>
								<td className='py-0.5 align-top'>Pekerjaan Wali Peserta Didik</td>
								<td className='py-0.5 text-center align-top'>:</td>
								<td className='py-0.5'>{s.pekerjaan_wali || '-'}</td>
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
							{tempatRaporDisplay}, {formatDateIndo(s.diterima_pada_tanggal) || '-'}
						</p>
						<p className='text-[10pt] font-semibold mb-12'>Kepala Sekolah,</p>
						<p className='text-[10.5pt] font-bold underline'>{sekolah.nama_kepsek || '-'}</p>
						<p className='text-[9.5pt]'>NIP. {sekolah.nip_kepsek || '-'}</p>
					</div>
				</div>
			</div>
		);
	};

	const renderStudentHeader = (bundle, showTitle = false) => (
		<div className='mb-3 text-[9.5pt] leading-tight text-black rapor-no-break'>
			{showTitle && (
				<div className='text-center mb-3 pb-1 border-b-2 border-black'>
					<h2 className='text-[11.5pt] font-black uppercase tracking-wider m-0'>
						LAPORAN HASIL BELAJAR (RAPOR)
					</h2>
				</div>
			)}
			<div className='flex justify-between items-start gap-4'>
				<table className='border-collapse' style={{ width: '58%' }}>
					<tbody>
						<tr>
							<td className='py-0.5 font-semibold align-top' style={{ width: '132px' }}>
								Nama Peserta Didik
							</td>
							<td className='py-0.5 text-center align-top' style={{ width: '14px' }}>:</td>
							<td className='py-0.5 font-bold uppercase align-top'>{bundle.siswa.nama_lengkap}</td>
						</tr>
						<tr>
							<td className='py-0.5 font-semibold align-top'>NIS / NISN</td>
							<td className='py-0.5 text-center align-top'>:</td>
							<td className='py-0.5 align-top'>
								{bundle.siswa.nis || '-'} / {bundle.siswa.nisn || '-'}
							</td>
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
							<td className='py-0.5 font-semibold align-top' style={{ width: '105px' }}>
								Kelas
							</td>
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
		</div>
	);

	const renderGradeTable = (subjects, startNumber = 1, { compactRows = false } = {}) => {
		const rowHeightPx = computeBalancedRowHeightPx(subjects, { compact: compactRows });
		const totalPageChars = (subjects || []).reduce((sum, item) => sum + String(item?.capaian || '').length, 0);
		const isDensePage = totalPageChars > 720;

		return (
			<table
				className='w-full border-collapse border border-black text-[9.5pt] mb-2.5'
				style={{ tableLayout: 'fixed' }}>
				<thead>
					<tr className='bg-gray-100 font-bold text-center text-black'>
						<th className='border border-black p-1 text-center' style={{ width: '36px' }}>
							No
						</th>
						<th className='border border-black p-1.5 text-center' style={{ width: '165px' }}>
							Mata Pelajaran
						</th>
						<th className='border border-black p-1 text-center' style={{ width: '54px' }}>
							Nilai<br />Akhir
						</th>
						<th className='border border-black p-1.5 text-center'>
							Capaian Kompetensi
						</th>
					</tr>
				</thead>
				<tbody>
					{subjects.length === 0 ? (
						<tr>
							<td colSpan='4' className='border border-black p-4 text-center italic text-gray-500'>
								Belum ada data mata pelajaran pada kelas ini.
							</td>
						</tr>
					) : (
						subjects.map((m, idx) => (
							<tr
								key={m.id || `${startNumber}-${idx}`}
								className='rapor-no-break'
								style={rowHeightPx ? { height: `${rowHeightPx}px` } : undefined}>
								<td className='border border-black p-1 text-center align-middle font-bold'>
									{startNumber + idx}.
								</td>
								<td className='border border-black p-1.5 align-middle font-semibold leading-snug'>
									{m.nama_mapel || m.nama}
								</td>
								<td className='border border-black p-1 text-center align-middle font-bold text-[10pt]'>
									{m.nilai !== undefined && m.nilai !== null ? m.nilai : '-'}
								</td>
								<td className={`border border-black align-middle text-justify ${getCapaianTextClass(m.capaian, isDensePage)}`}>
									{m.capaian || '-'}
								</td>
							</tr>
						))
					)}
				</tbody>
			</table>
		);
	};

	const renderWaliSignatureOnly = (bundle) => (
		<div className='flex justify-end text-[9.5pt] mt-auto pt-2 leading-snug rapor-no-break'>
			<div className='text-center' style={{ width: '250px' }}>
				<p className='mb-0.5'>
					{tempatRaporDisplay}, {tanggalRaporDisplay}
				</p>
				<p className='font-semibold' style={{ marginBottom: '3.4rem' }}>
					Wali Kelas,
				</p>
				<p className='font-bold underline'>{bundle.kelas.wali_nama}</p>
				<p>NIP. {bundle.kelas.wali_nip || '-'}</p>
			</div>
		</div>
	);

	const renderClosingSections = (bundle) => {
		const ekskulList = bundle.ekstrakurikuler || [];
		const catatanWali = String(bundle.ketidakhadiran?.catatan_wali_kelas || bundle.ketidakhadiran?.catatan || '').trim();
		const isSem2 = Number(semester) === 2;
		const plenoDecision = bundle.pleno_keputusan?.keputusan || '';
		const plenoNote = bundle.pleno_keputusan?.catatan || '';
		const denseCatatanClass = catatanWali.length > 220 ? 'text-[8.5pt] leading-snug' : 'text-[9.5pt] leading-relaxed';

		return (
			<div className='rapor-closing-section space-y-3 text-[9.5pt]'>
				{/* Ekstrakurikuler */}
				<div className='rapor-no-break'>
					<h4 className='font-bold mb-1 uppercase text-[9.5pt]'>Kegiatan Ekstrakurikuler</h4>
					<table className='w-full border-collapse border border-black text-[9.5pt]' style={{ tableLayout: 'fixed' }}>
						<thead>
							<tr className='bg-gray-100 font-bold text-center text-black'>
								<th className='border border-black p-1 text-center' style={{ width: '36px' }}>
									No
								</th>
								<th className='border border-black p-1 px-1.5 text-center' style={{ width: '205px' }}>
									Nama Kegiatan Ekstrakurikuler
								</th>
								<th className='border border-black p-1 px-1.5 text-center'>
									Predikat & Keterangan
								</th>
							</tr>
						</thead>
						<tbody>
							{ekskulList.length === 0 ? (
								<tr>
									<td className='border border-black p-1 text-center'>1.</td>
									<td className='border border-black p-1 px-1.5'>-</td>
									<td className='border border-black p-1 px-1.5'>-</td>
								</tr>
							) : (
								ekskulList.map((ex, i) => {
									const predText = ex.predikat && ex.predikat !== '-' ? ex.predikat : '';
									const ketText = ex.keterangan && ex.keterangan !== '-' ? ex.keterangan : '';
									const summary = predText
										? `${predText}${ketText ? ` — ${ketText}` : ''}`
										: ketText || '-';
									return (
										<tr key={i} className='rapor-no-break'>
											<td className='border border-black p-1 text-center'>{i + 1}.</td>
											<td className='border border-black p-1 px-1.5 font-semibold'>
												{ex.nama_kegiatan || ex.nama_ekskul}
											</td>
											<td className={`border border-black p-1 px-1.5 leading-snug ${summary.length > 140 ? 'text-[8.5pt]' : ''}`}>
												{summary}
											</td>
										</tr>
									);
								})
							)}
						</tbody>
					</table>
				</div>

				{/* Ketidakhadiran */}
				<div className='rapor-no-break'>
					<table className='border-collapse border border-black text-[9.5pt]' style={{ width: '260px' }}>
						<thead>
							<tr className='bg-gray-100 font-bold text-center text-black'>
								<th colSpan='3' className='border border-black p-1 text-center font-bold'>
									Ketidakhadiran
								</th>
							</tr>
						</thead>
						<tbody>
							<tr>
								<td className='border border-black p-1 font-semibold' style={{ width: '145px' }}>
									Sakit
								</td>
								<td className='border border-black p-1 text-center font-bold' style={{ width: '55px' }}>
									{bundle.ketidakhadiran?.sakit || 0}
								</td>
								<td className='border border-black p-1 text-center' style={{ width: '60px' }}>
									Hari
								</td>
							</tr>
							<tr>
								<td className='border border-black p-1 font-semibold'>Izin</td>
								<td className='border border-black p-1 text-center font-bold'>
									{bundle.ketidakhadiran?.izin || 0}
								</td>
								<td className='border border-black p-1 text-center'>Hari</td>
							</tr>
							<tr>
								<td className='border border-black p-1 font-semibold'>Tanpa Keterangan</td>
								<td className='border border-black p-1 text-center font-bold'>
									{bundle.ketidakhadiran?.tanpa_keterangan ?? bundle.ketidakhadiran?.alpa ?? 0}
								</td>
								<td className='border border-black p-1 text-center'>Hari</td>
							</tr>
						</tbody>
					</table>
				</div>

				{/* Catatan Wali Kelas */}
				<div className='rapor-no-break'>
					<h4 className='font-bold mb-1 uppercase text-[9.5pt]'>Catatan Wali Kelas</h4>
					<div className={`p-2 border border-black rounded min-h-[42px] ${denseCatatanClass}`}>
						{catatanWali || '-'}
					</div>
				</div>

				{/* Keputusan Pleno Kenaikan Kelas / Kelulusan (Khusus Semester 2) */}
				{isSem2 && (
					<div className='border border-black p-2 rounded text-[9pt] leading-snug rapor-no-break'>
						<h4 className='font-bold uppercase text-[9.5pt] mb-0.5'>Keputusan :</h4>
						<p>Berdasarkan pencapaian kompetensi pada semester ke-1 dan ke-2, peserta didik ditetapkan :</p>
						<p className='font-bold mt-1'>
							{plenoDecision || '(Keputusan kenaikan kelas / kelulusan belum ditetapkan di Pleno)'}
						</p>
						{plenoNote && (
							<p className='text-[8.5pt] italic mt-0.5'>Catatan Pleno: {plenoNote}</p>
						)}
					</div>
				)}

				{/* Blok 3 Tanda Tangan Resmi */}
				<div className='pt-1 text-[9.5pt] leading-snug rapor-signature-block rapor-no-break'>
					<div className='flex justify-between items-start px-2 mb-3'>
						<div className='text-center' style={{ width: '250px' }}>
							<p className='font-semibold'>Mengetahui,</p>
							<p className='font-semibold mb-0.5'>Orang Tua / Wali,</p>
							<div style={{ height: '3.25rem' }} />
							<p className='border-b border-black w-44 mx-auto' />
						</div>
						<div className='text-center' style={{ width: '250px' }}>
							<p className='mb-0.5'>
								{tempatRaporDisplay}, {tanggalRaporDisplay}
							</p>
							<p className='font-semibold mb-0.5'>Wali Kelas,</p>
							<div style={{ height: '3.25rem' }} />
							<p className='font-bold underline'>{bundle.kelas.wali_nama}</p>
							<p>NIP. {bundle.kelas.wali_nip || '-'}</p>
						</div>
					</div>

					<div className='flex justify-center'>
						<div className='text-center' style={{ width: '320px' }}>
							<p className='font-semibold'>Mengetahui,</p>
							<p className='font-semibold mb-0.5'>Kepala {sekolah.nama_sekolah || 'Sekolah'},</p>
							<div style={{ height: '3.25rem' }} />
							<p className='font-bold underline'>{sekolah.nama_kepsek || '-'}</p>
							<p>NIP. {sekolah.nip_kepsek || '-'}</p>
						</div>
					</div>
				</div>
			</div>
		);
	};

	const preparedSheetList = (() => {
		const list = [];
		displayedBundles.forEach((bundle, bIdx) => {
			const closingContext = {
				ekskuls: bundle.ekstrakurikuler || [],
				catatan: bundle.ketidakhadiran?.catatan_wali_kelas || bundle.ketidakhadiran?.catatan || '',
				semester,
				hasPleno: Number(semester) === 2,
			};

			const { subjectPages, splitClosingToNewPage } = paginateRaporSubjects(
				bundle.mapel_scores || [],
				{ maxPerPage: 6, closingContext }
			);

			const showCover = activeSheet === 'semua' || activeSheet === 'cover';
			const showSekolah = activeSheet === 'semua' || activeSheet === 'sekolah';
			const showBiodata = activeSheet === 'semua' || activeSheet === 'biodata';
			const showNilai = activeSheet === 'semua' || activeSheet === 'semester' || activeSheet === 'nilai';
			const showEkskulOnly = activeSheet === 'ekskul';

			if (showCover) {
				list.push({
					key: `${bundle.siswa.id}-cover`,
					studentName: bundle.siswa.nama_lengkap,
					label: 'Cover Rapor',
					bundleIndex: bIdx,
					kind: 'cover',
					node: renderCoverPage(bundle),
				});
			}
			if (showSekolah) {
				list.push({
					key: `${bundle.siswa.id}-sekolah`,
					studentName: bundle.siswa.nama_lengkap,
					label: 'Identitas Sekolah',
					bundleIndex: bIdx,
					kind: 'sekolah',
					node: renderSchoolIdentityPage(),
				});
			}
			if (showBiodata) {
				list.push({
					key: `${bundle.siswa.id}-biodata`,
					studentName: bundle.siswa.nama_lengkap,
					label: 'Biodata Siswa',
					bundleIndex: bIdx,
					kind: 'biodata',
					node: renderStudentBiodataPage(bundle),
				});
			}

			if (showNilai) {
				const includeClosing = activeSheet === 'semua' || activeSheet === 'semester';
				subjectPages.forEach((page, pIdx) => {
					const isLastSubjectPage = pIdx === subjectPages.length - 1;
					const renderClosingInline = includeClosing && isLastSubjectPage && !splitClosingToNewPage;
					const endNumber = page.startNumber + Math.max(0, page.items.length - 1);
					const rangeText = page.items.length > 0 ? `Mapel ${page.startNumber}–${endNumber}` : 'Nilai';
					list.push({
						key: `${bundle.siswa.id}-nilai-${pIdx}`,
						studentName: bundle.siswa.nama_lengkap,
						label: `Lembar Nilai ${pIdx + 1} (${rangeText})`,
						bundleIndex: bIdx,
						kind: 'nilai',
						node: (
							<div className='rapor-sheet bg-white mx-auto border-4 border-[#0a0a0a] rounded-2xl shadow-[12px_12px_0px_0px_#0a0a0a] flex flex-col justify-between'>
								<div>
									{renderStudentHeader(bundle, pIdx === 0)}
									{renderGradeTable(page.items, page.startNumber, { compactRows: renderClosingInline })}
								</div>
								{renderClosingInline ? (
									<div className='mt-2'>{renderClosingSections(bundle)}</div>
								) : (
									renderWaliSignatureOnly(bundle)
								)}
							</div>
						),
					});
				});

				if (includeClosing && splitClosingToNewPage) {
					list.push({
						key: `${bundle.siswa.id}-penutup`,
						studentName: bundle.siswa.nama_lengkap,
						label: 'Lembar Penutup & Pengesahan',
						bundleIndex: bIdx,
						kind: 'penutup',
						node: (
							<div className='rapor-sheet bg-white mx-auto border-4 border-[#0a0a0a] rounded-2xl shadow-[12px_12px_0px_0px_#0a0a0a] flex flex-col justify-between'>
								<div>
									{renderStudentHeader(bundle, false)}
									{renderClosingSections(bundle)}
								</div>
							</div>
						),
					});
				}
			}

			if (showEkskulOnly) {
				list.push({
					key: `${bundle.siswa.id}-ekskul-only`,
					studentName: bundle.siswa.nama_lengkap,
					label: 'Lembar Penutup & Pengesahan',
					bundleIndex: bIdx,
					kind: 'penutup',
					node: (
						<div className='rapor-sheet bg-white mx-auto border-4 border-[#0a0a0a] rounded-2xl shadow-[12px_12px_0px_0px_#0a0a0a] flex flex-col justify-between'>
							<div>
								{renderStudentHeader(bundle, false)}
								{renderClosingSections(bundle)}
							</div>
						</div>
					),
				});
			}
		});
		return list;
	})();

	return (
		<div className='space-y-6'>
			<style
				dangerouslySetInnerHTML={{
					__html: `
						#rapor-print-container,
						#rapor-print-container * {
							font-family: Arial, Helvetica, sans-serif;
						}
						.rapor-sheet {
							width: 210mm;
							min-height: 297mm;
							padding: 11mm 13mm;
							box-sizing: border-box;
							color: #000000;
							position: relative;
						}
						.rapor-cover-sheet {
							padding: 20mm 15mm 16mm;
						}
						@media print {
							@page {
								size: A4 portrait;
								margin: 9mm 11mm;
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
							}
							.print\\:hidden,
							header,
							aside,
							nav {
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
								padding: 0 !important;
								border: none !important;
								border-radius: 0 !important;
								box-shadow: none !important;
								overflow: visible !important;
								background: transparent !important;
								display: block !important;
							}
							.rapor-cover-sheet {
								min-height: 266mm !important;
								display: flex !important;
								flex-direction: column !important;
								justify-content: space-between !important;
								padding: 8mm 4mm !important;
							}
							.rapor-no-break {
								break-inside: avoid !important;
								page-break-inside: avoid !important;
							}
							table {
								page-break-inside: auto;
							}
							thead {
								display: table-header-group;
							}
							tr {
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

			{isKurikulumMode && (
				<div className='print:hidden'>
					<ArchiveBanner />
				</div>
			)}

			{/* Header Kontrol Cetak */}
			<div className='print:hidden flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 sm:p-6 border-3 border-black rounded-2xl shadow-[4px_4px_0px_0px_#000]'>
				<div className='space-y-1'>
					{isKurikulumMode && (
						<div className='flex items-center gap-2 mb-1'>
							<Link
								href={backHref}
								className='inline-flex items-center gap-1 text-xs font-black text-gray-700 hover:text-black underline'>
								<ArrowLeft className='w-3.5 h-3.5' />
								<span>{backLabel}</span>
							</Link>
						</div>
					)}
					<h2 className='text-xl sm:text-2xl font-black text-black flex items-center gap-2'>
						<Printer className='w-6 h-6 text-emerald-600' />
						<span>{isKurikulumMode ? 'Pusat Cetak Rapor Kurikulum (Semua Rombel)' : 'Cetak Rapor Resmi (A4)'}</span>
					</h2>
					<p className='text-xs sm:text-sm font-medium text-gray-600'>
						{isKurikulumMode
							? 'Pratinjau dan cetak dokumen Rapor Pendidikan Kurikulum Merdeka seluruh rombel dengan paginasi A4 dinamis.'
							: 'Pratinjau dokumen Rapor Pendidikan Kurikulum Merdeka dengan paginasi A4 dinamis agar tabel & tanda tangan tidak terpotong.'}
					</p>
				</div>

				<div className='flex flex-wrap items-center gap-2.5'>
					{isKurikulumMode && <AcademicPeriodChip />}
					<button
						onClick={() => window.print()}
						disabled={loading || displayedBundles.length === 0}
						className='px-5 py-2.5 bg-yellow-300 hover:bg-yellow-400 text-black font-black text-xs sm:text-sm rounded-xl border-2 border-black shadow-[3px_3px_0px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] disabled:opacity-50 transition-all flex items-center gap-2 cursor-pointer'>
						<Printer className='w-4 h-4' />
						<span>
							{selectedSiswaId === 'ALL'
								? `Cetak Seluruh Rombel (${students.length} Siswa)`
								: activeSheet === 'semua'
								? 'Cetak Buku Rapor Lengkap (A4)'
								: activeSheet === 'semester'
								? 'Cetak Nilai Semester (A4)'
								: activeSheet === 'nilai'
								? 'Cetak Halaman Nilai (A4)'
								: activeSheet === 'ekskul'
								? 'Cetak Lembar Penutup (A4)'
								: activeSheet === 'cover'
								? 'Cetak Cover Rapor (A4)'
								: activeSheet === 'sekolah'
								? 'Cetak Identitas Sekolah (A4)'
								: 'Cetak Biodata Siswa (A4)'}
						</span>
					</button>
				</div>
			</div>

			{/* Bar Filter */}
			{!loading && kelasList.length > 0 && (
				<div className='print:hidden space-y-3'>
					<div className='p-4 sm:p-5 bg-white border-2 border-black rounded-2xl shadow-[3px_3px_0px_0px_#000] flex flex-wrap gap-4 items-center justify-between'>
						<div className='flex flex-wrap items-center gap-3 w-full lg:w-auto'>
							<div className='flex items-center gap-2'>
								<Users className='w-4 h-4 text-emerald-700' />
								<span className='text-xs font-black uppercase text-gray-600'>Kelas:</span>
								{kelasList.length > 1 ? (
									<select
										value={selectedKelasId}
										onChange={(e) => {
											setSelectedKelasId(e.target.value);
											setSelectedSiswaId('');
											setBundleData(null);
											setErrorMsg('');
										}}
										className='px-3 py-1.5 bg-gray-50 border-2 border-black rounded-xl text-xs font-bold cursor-pointer'>
										{kelasList.map((k) => (
											<option key={k.id} value={k.id}>
												{k.nama_kelas || k.kelas}
											</option>
										))}
									</select>
								) : (
									<span className='px-3 py-1 bg-yellow-200 border border-black rounded-lg text-xs font-black'>
										{kelasList[0]?.nama_kelas || kelasList[0]?.kelas}
									</span>
								)}
							</div>

							<div className='flex items-center gap-2'>
								<BookOpen className='w-4 h-4 text-blue-700' />
								<span className='text-xs font-black uppercase text-gray-600'>Siswa:</span>
								<select
									value={selectedSiswaId}
									onChange={(e) => setSelectedSiswaId(e.target.value)}
									className='px-3 py-1.5 bg-gray-50 border-2 border-black rounded-xl text-xs font-bold max-w-xs cursor-pointer'>
									<option value='ALL'>Semua Siswa Rombel ({students.length} Siswa)</option>
									{students.map((s) => (
										<option key={s.siswa.id} value={s.siswa.id}>
											{s.siswa.nama_lengkap} ({s.siswa.nis || s.siswa.nisn || '-'})
										</option>
									))}
								</select>
							</div>

							<span className='px-2.5 py-1 bg-gray-100 text-black border border-black rounded-lg text-xs font-black'>
								Semester {semester} • {tahunAjaran}
							</span>
						</div>

						{/* Tab Navigasi Lembar */}
						<div className='flex items-center gap-1.5 bg-gray-100 p-1.5 border-2 border-black rounded-xl flex-wrap'>
							<button
								type='button'
								onClick={() => setActiveSheet('semua')}
								className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
									activeSheet === 'semua' ? 'bg-black text-white shadow-[1px_1px_0px_#000]' : 'text-gray-700 hover:bg-white'
								}`}>
								<span>Buku Lengkap</span>
								{currentTingkat === 7 && (
									<span
										className={`text-[9.5px] px-1.5 py-0.5 rounded font-black uppercase ${
											activeSheet === 'semua' ? 'bg-yellow-400 text-black' : 'bg-gray-200 text-gray-700'
										}`}>
										Default
									</span>
								)}
							</button>
							<button
								type='button'
								onClick={() => setActiveSheet('cover')}
								className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
									activeSheet === 'cover' ? 'bg-black text-white shadow-[1px_1px_0px_#000]' : 'text-gray-700 hover:bg-white'
								}`}>
								Cover
							</button>
							<button
								type='button'
								onClick={() => setActiveSheet('sekolah')}
								className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
									activeSheet === 'sekolah' ? 'bg-black text-white shadow-[1px_1px_0px_#000]' : 'text-gray-700 hover:bg-white'
								}`}>
								Data Sekolah
							</button>
							<button
								type='button'
								onClick={() => setActiveSheet('biodata')}
								className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
									activeSheet === 'biodata' ? 'bg-black text-white shadow-[1px_1px_0px_#000]' : 'text-gray-700 hover:bg-white'
								}`}>
								Biodata Siswa
							</button>
							<button
								type='button'
								onClick={() => setActiveSheet('semester')}
								className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
									activeSheet === 'semester' ? 'bg-black text-white shadow-[1px_1px_0px_#000]' : 'text-gray-700 hover:bg-white'
								}`}>
								<span>Nilai Semester</span>
								{(currentTingkat === 8 || currentTingkat === 9) && (
									<span
										className={`text-[9.5px] px-1.5 py-0.5 rounded font-black uppercase ${
											activeSheet === 'semester' ? 'bg-yellow-400 text-black' : 'bg-gray-200 text-gray-700'
										}`}>
										Default
									</span>
								)}
							</button>
							<button
								type='button'
								onClick={() => setActiveSheet('nilai')}
								className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
									activeSheet === 'nilai' ? 'bg-black text-white shadow-[1px_1px_0px_#000]' : 'text-gray-700 hover:bg-white'
								}`}>
								Lembar Nilai
							</button>
							<button
								type='button'
								onClick={() => setActiveSheet('ekskul')}
								className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
									activeSheet === 'ekskul' ? 'bg-black text-white shadow-[1px_1px_0px_#000]' : 'text-gray-700 hover:bg-white'
								}`}>
								Lembar Penutup
							</button>
						</div>
					</div>

					{/* Bar Status Titimangsa */}
					<div className='p-3 sm:px-5 sm:py-3 bg-white border-2 border-black rounded-2xl shadow-[2.5px_2.5px_0px_0px_#000] space-y-2'>
						<div className='flex flex-wrap items-center justify-between gap-3'>
							<div className='flex items-center gap-2.5 flex-wrap'>
								<Calendar className='w-4 h-4 text-purple-600 shrink-0' />
								<span className='text-xs font-black text-black'>
									Titimangsa: <strong>{tempatRaporDisplay}</strong>, <strong>{tanggalRaporDisplay || '-'}</strong>
								</span>

								{isOfficialDate ? (
									<span className='inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 bg-emerald-100 text-emerald-900 border border-emerald-400 rounded-md shadow-[1px_1px_0px_#000]'>
										<CheckCircle2 className='w-3 h-3 text-emerald-700' />
										<span>Disahkan Kurikulum</span>
									</span>
								) : customTanggalRapor ? (
									<span className='inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 bg-blue-100 text-blue-900 border border-blue-400 rounded-md shadow-[1px_1px_0px_#000]'>
										<Edit3 className='w-3 h-3 text-blue-700' />
										<span>Disesuaikan Sesi Cetak</span>
									</span>
								) : (
									<span className='inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 bg-amber-100 text-amber-900 border border-amber-400 rounded-md shadow-[1px_1px_0px_#000]'>
										<AlertCircle className='w-3 h-3 text-amber-700' />
										<span>Tanggal Otomatis Periode ({semester === 1 ? 'Ganjil' : 'Genap'})</span>
									</span>
								)}
							</div>

							<div className='flex items-center gap-2'>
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

						{!isOfficialDate && !customTanggalRapor && (
							<div className='px-3 py-1.5 bg-amber-50 border border-amber-300 rounded-xl text-[11px] text-amber-900 font-medium flex items-center gap-2'>
								<AlertCircle className='w-3.5 h-3.5 text-amber-600 shrink-0' />
								<span>
									<strong>Perhatian:</strong> Tanggal rapor <strong>{tanggalRaporDisplay}</strong> dihitung otomatis dari kalender semester ini ({semesterLabel}) karena tanggal resmi untuk tahun ajaran terkait belum ditetapkan di Manajemen Rapor.
								</span>
							</div>
						)}
					</div>
				</div>
			)}

			{/* Area Lembar Kertas A4 */}
			{kelasList.length === 0 && !loading ? (
				<div className='p-8 bg-white border-2 border-black rounded-2xl shadow-[4px_4px_0px_0px_#000] text-center space-y-2 print:hidden'>
					<AlertCircle className='w-8 h-8 mx-auto text-amber-500' />
					<h3 className='text-base font-black text-black'>
						{isKurikulumMode ? 'Belum Ada Data Rombel' : 'Bukan Wali Kelas'}
					</h3>
					<p className='text-xs text-gray-500'>
						{isKurikulumMode
							? 'Belum ada rombongan belajar terdaftar pada sistem.'
							: 'Hanya Wali Kelas atau Administrator yang berhak mencetak Rapor Pendidikan.'}
					</p>
				</div>
			) : loading || (selectedKelasId && !bundleData && !errorMsg) ? (
				<div className='p-16 text-center bg-white border-3 border-black rounded-2xl shadow-[4px_4px_0px_0px_#000] space-y-4 print:hidden'>
					<Loader />
					<p className='text-sm font-black text-black'>Menyiapkan dokumen E-Rapor untuk dicetak...</p>
				</div>
			) : errorMsg ? (
				<div className='p-10 text-center bg-white border-2 border-black rounded-2xl shadow-[4px_4px_0px_0px_#000] space-y-3 print:hidden'>
					<AlertCircle className='w-8 h-8 mx-auto text-rose-500' />
					<h3 className='text-base font-black text-black'>Gagal Memuat Data Cetak Rapor</h3>
					<p className='text-xs font-medium text-gray-600 max-w-md mx-auto'>{errorMsg}</p>
					<button
						type='button'
						onClick={fetchRaporData}
						className='inline-flex items-center gap-1.5 px-4 py-2 bg-yellow-300 hover:bg-yellow-400 text-black font-black text-xs rounded-xl border-2 border-black shadow-[2px_2px_0px_0px_#000] cursor-pointer'>
						<RotateCcw className='w-3.5 h-3.5' />
						<span>Coba Muat Ulang</span>
					</button>
				</div>
			) : preparedSheetList.length === 0 ? (
				<div className='p-12 text-center bg-white border-2 border-black rounded-2xl shadow-[4px_4px_0px_0px_#000] space-y-2 print:hidden'>
					<AlertCircle className='w-8 h-8 mx-auto text-amber-500' />
					<h3 className='text-base font-black text-black'>Belum Ada Data Siswa untuk Dicetak</h3>
				</div>
			) : (
				<>
					<div className='print:hidden px-3.5 py-2 bg-sky-50 border-2 border-black rounded-xl text-[11px] font-bold text-sky-950 flex flex-wrap items-center justify-between gap-2'>
						<span>
							💡 <strong>Tips Cetak Presisi A4 (Maks. 6 Mapel/Halaman):</strong> Gunakan ukuran kertas <strong>A4</strong>, Margin <strong>Default</strong>, Skala <strong>100%</strong>, dan <strong>matikan &quot;Headers and footers&quot;</strong> di dialog print browser agar TTD tidak terdorong ke halaman baru.
						</span>
					</div>
					<div id='rapor-print-container' className='block space-y-8 py-4 overflow-x-auto print:overflow-visible print:py-0 print:space-y-0'>
						{preparedSheetList.map((sheet, idx) => {
							const isLastSheet = idx === preparedSheetList.length - 1;
							const nextSheet = !isLastSheet ? preparedSheetList[idx + 1] : null;
							const isStudentBoundary = nextSheet && nextSheet.bundleIndex !== sheet.bundleIndex;

							return (
								<div key={sheet.key} className={!isLastSheet ? 'print-page-break' : ''}>
									{sheet.node}
									{!isLastSheet && !isStudentBoundary && (
										<div className='print:hidden my-4 text-center text-xs font-black text-gray-500 uppercase tracking-widest'>
											─── Akhir {sheet.label || 'Halaman'} • Lanjut: {nextSheet?.label || 'Halaman Berikutnya'} ({sheet.studentName}) ───
										</div>
									)}
									{isStudentBoundary && (
										<div className='print:hidden my-8 py-2 bg-yellow-100 border-y-2 border-dashed border-black text-center text-xs font-black text-black'>
											─── Selesai Rapor: {sheet.studentName} | Lanjut ke: {nextSheet.studentName} ───
										</div>
									)}
								</div>
							);
						})}
					</div>
				</>
			)}
		</div>
	);
}
