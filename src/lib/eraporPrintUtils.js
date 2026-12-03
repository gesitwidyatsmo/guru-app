import { extractTingkat } from '@/utils/erapor';

export const formatGenderIndo = (val) => {
	const raw = String(val || '').trim();
	if (!raw) return '-';
	const upper = raw.toUpperCase();
	if (upper === 'L' || upper.startsWith('LAKI')) return 'Laki-laki';
	if (upper === 'P' || upper.startsWith('PEREMPUAN')) return 'Perempuan';
	return raw;
};

const MONTH_NAMES_ID = [
	'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
	'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export const formatDateIndo = (dateStr) => {
	if (!dateStr) return '';
	const raw = String(dateStr).trim();
	const ymdMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(raw);
	if (ymdMatch) {
		const year = Number(ymdMatch[1]);
		const month = Number(ymdMatch[2]);
		const day = Number(ymdMatch[3]);
		if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
			return `${day} ${MONTH_NAMES_ID[month - 1]} ${year}`;
		}
	}
	try {
		const date = new Date(raw);
		if (Number.isNaN(date.getTime())) return raw;
		return `${date.getDate()} ${MONTH_NAMES_ID[date.getMonth()]} ${date.getFullYear()}`;
	} catch {
		return raw;
	}
};

export const formatBirthPlaceDate = (tempat, tanggal) => {
	const t = String(tempat || '').trim();
	const d = String(tanggal || '').trim();
	if (t && d) return `${t}, ${d}`;
	if (d) return d;
	if (t) return t;
	return '-';
};

export const formatStudentPhone = (siswa = {}) => {
	const raw =
		siswa?.no_hp ||
		siswa?.telepon_siswa ||
		siswa?.hp ||
		siswa?.telepon ||
		siswa?.telepon_wali ||
		'';
	const clean = String(raw || '').trim();
	return clean || '-';
};

export const formatStudentWali = (siswa = {}) => {
	const raw = siswa?.nama_wali || siswa?.wali_siswa || '';
	const clean = String(raw || '').trim();
	return clean || '-';
};

export const getTingkatKelas = (namaKelas = '') => {
	return extractTingkat(String(namaKelas || ''));
};

export const getDefaultSheetByKelas = (namaKelas = '') => {
	const tingkat = getTingkatKelas(namaKelas);
	return tingkat === 9 ? '9A' : '7B_8A';
};

/**
 * Mengestimasi tinggi baris tabel nilai (mm) pada layout A4 portrait (lebar kolom capaian ~90mm, font 9pt).
 */
export function estimateSubjectRowHeightMm(subject = {}) {
	const nama = String(subject?.nama_mapel || subject?.nama || '').trim();
	const capaian = String(subject?.capaian || '-').trim();

	const capaianParagraphs = capaian.split(/\r?\n/);
	const capaianLines = capaianParagraphs.reduce(
		(acc, p) => acc + Math.max(1, Math.ceil(Math.max(1, p.length) / 50)),
		0
	);
	const namaLines = Math.max(1, Math.ceil(Math.max(1, nama.length) / 22));
	const totalLines = Math.max(capaianLines, namaLines);

	return Number((6 + totalLines * 4.2).toFixed(1));
}

/**
 * Mengestimasi tinggi blok penutup (Ekskul + Ketidakhadiran + Catatan + Pleno Sem 2 + 3 Tanda Tangan) dalam mm.
 */
export function estimateClosingBlockHeightMm({
	ekskuls = [],
	catatan = '',
	semester = 1,
	hasPleno = false,
} = {}) {
	const ekskulList = Array.isArray(ekskuls) && ekskuls.length > 0 ? ekskuls : [{ keterangan: '-' }];
	const ekskulRowsHeight = ekskulList.reduce((sum, ex) => {
		const ket = String(ex?.keterangan || '-').trim();
		const lines = Math.max(1, Math.ceil(Math.max(1, ket.length) / 46));
		return sum + 5 + lines * 4;
	}, 0);
	const ekskulSectionMm = 12 + ekskulRowsHeight;

	const absensiSectionMm = 22;

	const catatanLen = Math.max(30, String(catatan || '-').trim().length);
	const catatanLines = Math.max(1, Math.ceil(catatanLen / 82));
	const catatanSectionMm = 11 + catatanLines * 4.1;

	const plenoSectionMm = parseInt(semester, 10) === 2 || hasPleno ? 22 : 0;
	const signatureSectionMm = 44;

	return Math.round(ekskulSectionMm + absensiSectionMm + catatanSectionMm + plenoSectionMm + signatureSectionMm);
}

/**
 * Menghitung tinggi minimum proporsional per baris mapel (px) agar tabel maks. 6 mapel
 * terlihat seimbang pada kertas A4 tanpa mendorong tanda tangan Wali Kelas keluar halaman.
 */
export function computeBalancedRowHeightPx(subjects = [], { compact = false } = {}) {
	if (!Array.isArray(subjects) || subjects.length === 0 || compact) return null;

	let totalChars = 0;
	let maxChars = 0;
	subjects.forEach((s) => {
		const len = String(s?.capaian || '-').trim().length;
		totalChars += len;
		if (len > maxChars) maxChars = len;
	});

	if (maxChars > 240 || totalChars > 950) {
		return null;
	}

	const count = subjects.length;
	if (maxChars > 160 || totalChars > 650) {
		return Math.min(78, Math.max(58, Math.floor(390 / count)));
	}

	// 6 mapel x ~82px = ~492px (~130mm) -> menyisakan buffer luas untuk Header + TTD Wali di A4 (279mm)
	return Math.min(104, Math.max(72, Math.floor(492 / count)));
}

/**
 * Memecah daftar mata pelajaran menjadi maksimal 6 mapel per halaman A4 (dan lebih sedikit bila deskripsi
 * sangat panjang hingga melewati batas tinggi A4), sekaligus menentukan apakah blok penutup muat
 * di halaman terakhir atau harus dipisah ke lembar penutup tersendiri.
 */
export function paginateRaporSubjects(
	mapelScores = [],
	{
		maxPerPage = 6,
		firstPageBudgetMm = 192,
		nextPageBudgetMm = 206,
		closingContext = null,
	} = {}
) {
	const items = Array.isArray(mapelScores) ? mapelScores : [];
	const safeMaxPerPage = Number.isFinite(maxPerPage) && maxPerPage > 0 ? Math.floor(maxPerPage) : 6;

	if (items.length === 0) {
		return {
			subjectPages: [{ items: [], startNumber: 1, pageIndex: 0, usedHeightMm: 0, remainingHeightMm: firstPageBudgetMm }],
			splitClosingToNewPage: closingContext
				? estimateClosingBlockHeightMm(closingContext) > firstPageBudgetMm
				: true,
		};
	}

	const pages = [];
	let currentItems = [];
	let currentHeight = 0;
	let currentBudget = firstPageBudgetMm;

	items.forEach((item) => {
		const rowHeight = estimateSubjectRowHeightMm(item);

		if (
			currentItems.length > 0 &&
			(currentItems.length >= safeMaxPerPage || currentHeight + rowHeight > currentBudget)
		) {
			pages.push({
				items: currentItems,
				pageIndex: pages.length,
				usedHeightMm: Number(currentHeight.toFixed(1)),
				remainingHeightMm: Number(Math.max(0, currentBudget - currentHeight).toFixed(1)),
			});
			currentItems = [];
			currentHeight = 0;
			currentBudget = nextPageBudgetMm;
		}

		currentItems.push(item);
		currentHeight += rowHeight;
	});

	if (currentItems.length > 0) {
		pages.push({
			items: currentItems,
			pageIndex: pages.length,
			usedHeightMm: Number(currentHeight.toFixed(1)),
			remainingHeightMm: Number(Math.max(0, currentBudget - currentHeight).toFixed(1)),
		});
	}

	// Hitung nomor urut awal tiap halaman
	let runningNo = 1;
	const subjectPages = pages.map((page) => {
		const enriched = { ...page, startNumber: runningNo };
		runningNo += page.items.length;
		return enriched;
	});

	const lastPage = subjectPages[subjectPages.length - 1];
	const closingNeededMm = closingContext ? estimateClosingBlockHeightMm(closingContext) + 10 : 130;
	const splitClosingToNewPage =
		lastPage.items.length >= 4 || lastPage.remainingHeightMm < closingNeededMm;

	return {
		subjectPages,
		splitClosingToNewPage,
	};
}

export const DEFAULT_RAPOR_COVER_MINISTRY = 'KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH';

/**
 * Mengembalikan nama Kementerian resmi untuk footer Cover Rapor (di atas "REPUBLIK INDONESIA").
 * Field `profil.kementerian` dipakai untuk nama yayasan/lembaga kop surat sekolah swasta
 * (mis. "YAYASAN AL-ISHLAH KUALA GADING"), sedangkan `profil.kementerian_rapor` menyimpan
 * nama kementerian resmi untuk Cover Rapor secara terpisah.
 * @param {string|Object} schoolOrRaw
 * @param {string} [legacyKementerian]
 * @returns {string}
 */
export function resolveRaporCoverMinistry(schoolOrRaw, legacyKementerian) {
	if (schoolOrRaw && typeof schoolOrRaw === 'object') {
		const explicit = String(schoolOrRaw.kementerian_rapor || '').trim();
		if (explicit) return explicit.toUpperCase();
		const legacy = String(schoolOrRaw.kementerian || '').trim();
		return /^kementerian\b/i.test(legacy) ? legacy.toUpperCase() : DEFAULT_RAPOR_COVER_MINISTRY;
	}
	if (legacyKementerian !== undefined) {
		const explicit = String(schoolOrRaw || '').trim();
		if (explicit) return explicit.toUpperCase();
		const legacy = String(legacyKementerian || '').trim();
		return /^kementerian\b/i.test(legacy) ? legacy.toUpperCase() : DEFAULT_RAPOR_COVER_MINISTRY;
	}
	const cleaned = String(schoolOrRaw || '').trim();
	if (/^kementerian\b/i.test(cleaned)) {
		return cleaned.toUpperCase();
	}
	return DEFAULT_RAPOR_COVER_MINISTRY;
}
