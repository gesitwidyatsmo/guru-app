import { getFaseForTingkat } from '@/lib/jenjangUtils';
import { extractTingkat } from '@/utils/erapor';
import {
	convertInformatikaScoreToKka,
	convertMapelScoreToEkskul,
	getDefaultNarasiEkskul,
	getOfficialEkskulName,
	isEkskulApplicableForTingkat,
	isInformatikaMapel,
	isKkaEkskul,
	isMatchingEkskulMapel,
	normalizeKkaConfig,
	sortEkskulList,
} from '@/lib/eraporEkskulUtils';

export const RAPOR_KHUSUS_ALLOWED_STUDENTS = [
	{
		id: 'SIS-179299014456144',
		displayName: 'Nadhif Asyamarakhondi',
		fallbackKelas: 'VII.B',
	},
	{
		id: 'SIS-0072',
		displayName: "Al Kahfi Maladewa Safi'i",
		fallbackKelas: 'VII.C',
	},
];

export const RAPOR_KHUSUS_ALLOWED_IDS = new Set(
	RAPOR_KHUSUS_ALLOWED_STUDENTS.map((item) => item.id)
);

// Halaman khusus sementara tanpa login: aktif selama beberapa hari hingga akhir semester 1 (31 Des 2026)
export const RAPOR_KHUSUS_EXPIRES_AT = '2026-12-31T23:59:59+07:00';

export function isRaporKhususAllowedStudent(siswaId) {
	return RAPOR_KHUSUS_ALLOWED_IDS.has(String(siswaId || '').trim());
}

export function getRaporKhususStatus(now = new Date()) {
	const expiresDate = new Date(RAPOR_KHUSUS_EXPIRES_AT);
	const diffMs = expiresDate.getTime() - now.getTime();
	const isActive = diffMs > 0;
	const remainingDays = isActive ? Math.ceil(diffMs / (1000 * 60 * 60 * 24)) : 0;
	const remainingHours = isActive ? Math.ceil(diffMs / (1000 * 60 * 60)) : 0;

	return {
		isActive,
		expiresAt: RAPOR_KHUSUS_EXPIRES_AT,
		expiresLabel: '31 Desember 2026',
		remainingDays,
		remainingHours,
	};
}

export const RAPOR_KHUSUS_CATATAN_PRESETS = [
	{
		kategori: 'Spiritual & Akhlak',
		judul: 'Penguatan Akhlak & Ibadah Santri',
		isi_catatan:
			'Ananda menunjukkan sikap santun, berakhlak mulia, serta konsisten dalam menjalankan ibadah dan kegiatan keagamaan. Pertahankan keteladanan ini baik di lingkungan sekolah, asrama, maupun keluarga.',
	},
	{
		kategori: 'Prestasi & Akademik',
		judul: 'Prestasi Akademik Unggul',
		isi_catatan:
			'Ananda menunjukkan capaian akademik yang sangat baik dan aktif berpartisipasi dalam pembelajaran. Terus kembangkan rasa ingin tahu, daya nalar kritis, serta sikap rendah hati.',
	},
	{
		kategori: 'Kemandirian & Kedisiplinan',
		judul: 'Penguatan Kedisiplinan & Tanggung Jawab',
		isi_catatan:
			'Ananda memiliki potensi belajar yang baik. Dengan meningkatkan kedisiplinan waktu, keteraturan kehadiran, serta kemandirian dalam menyelesaikan tugas, capaian belajar Ananda akan semakin optimal.',
	},
	{
		kategori: 'Sosial & Gotong Royong',
		judul: 'Kolaborasi & Kepedulian Sosial',
		isi_catatan:
			'Ananda mampu bekerja sama dengan baik, peduli terhadap teman, dan aktif berkontribusi dalam kegiatan kelas. Terus kembangkan jiwa kepemimpinan serta sikap saling menghargai.',
	},
	{
		kategori: 'Motivasi & Pendampingan',
		judul: 'Dorongan Fokus & Pendampingan Belajar',
		isi_catatan:
			'Ananda memiliki potensi yang dapat terus dikembangkan. Perbanyak mengulang materi pelajaran dan jangan ragu bertanya kepada guru, serta perlu pendampingan bersama antara sekolah dan orang tua.',
	},
];

export const RAPOR_KHUSUS_EKSKUL_PRESETS = [
	{ nama_ekskul: 'Pramuka', keterangan: 'Aktif dan tertib mengikuti kegiatan kepramukaan mingguan' },
	{ nama_ekskul: "Tahfidz Al-Qur'an", keterangan: "Menghafal Al-Qur'an dengan tartil dan menjaga muraja'ah" },
	{ nama_ekskul: 'Hadrah & Seni Islami', keterangan: 'Terampil memainkan alat musik hadrah dan bersholawat' },
	{ nama_ekskul: 'Futsal & Olahraga', keterangan: 'Menunjukkan sportivitas tinggi, fisik tangguh, dan kerjasama tim yang baik' },
];

/**
 * Menyusun bundle siswa kompatibel dengan RaporPrintWorkspace & generateRaporPDF
 * dari state editor langsung di halaman /rapor-khusus.
 */
export function buildRaporKhususPrintBundle({
	studentEntry,
	semester = 1,
	tahunAjaran = '2026/2027',
	kkaConfigRaw = null,
}) {
	if (!studentEntry || !studentEntry.siswa) return null;

	const siswa = studentEntry.siswa;
	const effectiveKelasNama = studentEntry.kelas?.nama_kelas || siswa.kelas || '-';
	const tingkatSiswa = extractTingkat(effectiveKelasNama);
	const kkaConfig = normalizeKkaConfig(kkaConfigRaw);

	const mapels = Array.isArray(studentEntry.mapels) ? studentEntry.mapels : [];
	const ekskulMapels = Array.isArray(studentEntry.ekskul_mapels) ? studentEntry.ekskul_mapels : [];
	const manualEkskuls = Array.isArray(studentEntry.ekstrakurikuler) ? studentEntry.ekstrakurikuler : [];
	const ketidakhadiran = studentEntry.ketidakhadiran || {
		sakit: 0,
		izin: 0,
		tanpa_keterangan: 0,
		alpa: 0,
		catatan_wali_kelas: '',
		catatan: '',
	};

	const mapelScores = mapels.map((m, idx) => {
		const rawNilai = m.nilai_akhir;
		const hasVal = rawNilai !== '' && rawNilai !== null && rawNilai !== undefined && !Number.isNaN(Number(rawNilai));
		const high = String(m.deskripsi_tertinggi || '').trim();
		const low = String(m.deskripsi_terendah || '').trim();

		let capaian = '-';
		if (high && low) capaian = `${high}\n${low}`;
		else if (high) capaian = high;
		else if (low) capaian = low;

		return {
			id: m.id,
			mapel_id: m.id,
			no: idx + 1,
			nama: m.nama_resmi || m.mapel,
			nama_mapel: m.nama_resmi || m.mapel,
			kelompok: m.kelompok || 'A',
			nilai: hasVal ? Number(rawNilai) : '-',
			nilai_akhir: hasVal ? Number(rawNilai) : '-',
			capaian,
			capaian_tertinggi: high || '-',
			capaian_terendah: low || '-',
		};
	});

	// Susun daftar ekstrakurikuler (mengikuti aturan resmi cetak e-Rapor)
	const userEkskuls = manualEkskuls
		.filter((e) => {
			const eName = e?.nama_ekskul || e?.nama_kegiatan || '';
			if (!eName.trim()) return false;
			if (isKkaEkskul(eName, kkaConfig)) return false;
			return isEkskulApplicableForTingkat(eName, tingkatSiswa);
		})
		.map((e) => ({
			nama_ekskul: getOfficialEkskulName(e.nama_ekskul || e.nama_kegiatan),
			nama_kegiatan: getOfficialEkskulName(e.nama_ekskul || e.nama_kegiatan),
			predikat: e.predikat || '-',
			keterangan: e.keterangan || '-',
		}));

	ekskulMapels.forEach((em) => {
		if (!isEkskulApplicableForTingkat(em, tingkatSiswa)) return;
		const emName = getOfficialEkskulName(em.id, em);
		const existingIdx = userEkskuls.findIndex((e) =>
			isMatchingEkskulMapel(e.nama_ekskul || e.nama_kegiatan || '', em)
		);
		const numScore = em.nilai_akhir;
		const hasScore = numScore !== undefined && numScore !== null && numScore !== '' && !Number.isNaN(Number(numScore));
		const descText = String(em.deskripsi_tertinggi || '').trim();
		const syncedItem = hasScore
			? {
					...convertMapelScoreToEkskul(em.id, numScore, descText),
					nama_ekskul: emName,
					nama_kegiatan: emName,
			  }
			: {
					nama_ekskul: emName,
					nama_kegiatan: emName,
					predikat: '-',
					keterangan: '-',
					nilai_angka: null,
			  };

		if (existingIdx !== -1) {
			userEkskuls[existingIdx] = {
				...userEkskuls[existingIdx],
				...syncedItem,
			};
		} else {
			userEkskuls.push(syncedItem);
		}
	});

	if (
		kkaConfig.enabled &&
		isEkskulApplicableForTingkat(kkaConfig.nama_ekskul, tingkatSiswa, kkaConfig.tingkat)
	) {
		const infMapel = mapels.find((m) => isInformatikaMapel(m.id, m));
		const rawVal = infMapel?.nilai_akhir;
		const infScore =
			rawVal !== undefined && rawVal !== null && rawVal !== '' && !Number.isNaN(parseFloat(rawVal))
				? rawVal
				: null;
		userEkskuls.push(convertInformatikaScoreToKka(infScore, kkaConfig));
	}

	const hasPramuka = userEkskuls.some((e) =>
		(e.nama_ekskul || e.nama_kegiatan || '').toLowerCase().includes('pramuka')
	);
	if (!hasPramuka) {
		userEkskuls.unshift({
			nama_ekskul: 'Pramuka',
			nama_kegiatan: 'Pramuka',
			predikat: '-',
			keterangan: '-',
		});
	}

	const sortedEkskul = sortEkskulList(userEkskuls);
	const alphaCount = Number(ketidakhadiran.tanpa_keterangan ?? ketidakhadiran.alpa ?? 0) || 0;
	const catatanWali = String(ketidakhadiran.catatan_wali_kelas ?? ketidakhadiran.catatan ?? '').trim();

	return {
		siswa: {
			...siswa,
			id: siswa.id,
			nama_lengkap: siswa.nama_lengkap,
			nis: siswa.nis || '-',
			nisn: siswa.nisn || '-',
			kelas: effectiveKelasNama,
			no_hp: siswa.no_hp || siswa.telepon_siswa || '',
			telepon_siswa: siswa.no_hp || siswa.telepon_siswa || '',
			nama_wali: siswa.nama_wali || siswa.wali_siswa || '',
			wali_siswa: siswa.nama_wali || siswa.wali_siswa || '',
		},
		kelas: {
			id: studentEntry.kelas?.id || '',
			nama_kelas: effectiveKelasNama,
			fase: getFaseForTingkat(effectiveKelasNama),
			wali_nama: studentEntry.kelas?.wali_nama || 'Wali Kelas',
			wali_nip: studentEntry.kelas?.wali_nip || '-',
		},
		mapel_scores: mapelScores,
		ekstrakurikuler: sortedEkskul,
		ketidakhadiran: {
			sakit: Number(ketidakhadiran.sakit || 0) || 0,
			izin: Number(ketidakhadiran.izin || 0) || 0,
			tanpa_keterangan: alphaCount,
			alpa: alphaCount,
			catatan_wali_kelas: catatanWali,
			catatan: catatanWali,
		},
		pleno_keputusan: Number(semester) === 2 ? (studentEntry.pleno_keputusan || null) : null,
		identitas_siswa: {
			...siswa,
			id: siswa.id,
			nama: siswa.nama_lengkap,
			nis: siswa.nis || '-',
			nisn: siswa.nisn || '-',
			kelas: effectiveKelasNama,
			fase: getFaseForTingkat(effectiveKelasNama),
			semester,
			tahun_ajaran: tahunAjaran,
		},
		nilai_akademik: mapelScores,
	};
}
