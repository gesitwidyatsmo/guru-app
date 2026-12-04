/**
 * Helper utilitas untuk modul Tutorial Penggunaan Aplikasi.
 * Mendukung konversi link Google Drive (share/view/open/preview) menjadi URL embed `/preview`
 * agar video dapat diputar langsung di dalam aplikasi tanpa membebani Supabase Egress.
 */

export const TUTORIAL_CATEGORIES = [
	'Umum',
	'Absensi',
	'Jurnal KBM',
	'Penilaian & Rapor',
	'Wali Kelas',
	'Kurikulum & Admin',
];

export const TUTORIAL_TARGET_ROLES = [
	'Semua',
	'Guru',
	'Wali Kelas',
	'Admin',
	'Kurikulum',
];

/**
 * Membersihkan daftar opsi string (kategori / target peran): trim, hapus kosong & duplikat.
 * @param {Array} list
 * @param {Array<string>} fallback
 * @returns {Array<string>}
 */
export function sanitizeOptionList(list, fallback = []) {
	if (!Array.isArray(list)) return [...fallback];

	const seen = new Set();
	const result = [];
	for (const item of list) {
		const clean = String(item || '').trim();
		if (!clean) continue;
		const key = clean.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		result.push(clean);
	}

	return result.length > 0 ? result : [...fallback];
}

/**
 * Menggabungkan opsi tersimpan dengan nilai yang sedang dipakai agar nilai lama tidak hilang saat edit.
 * @param {Array<string>} configured
 * @param {string} currentValue
 * @returns {Array<string>}
 */
export function ensureOptionIncluded(configured = [], currentValue = '') {
	const base = sanitizeOptionList(configured, []);
	const cleanCurrent = String(currentValue || '').trim();
	if (!cleanCurrent) return base;

	const exists = base.some((item) => item.toLowerCase() === cleanCurrent.toLowerCase());
	return exists ? base : [...base, cleanCurrent];
}

/**
 * Mengekstrak Google Drive File ID dari berbagai format tautan Drive.
 * @param {string} rawUrl
 * @returns {string|null}
 */
export function extractGoogleDriveFileId(rawUrl) {
	const text = String(rawUrl || '').trim();
	if (!text) return null;

	// Format: https://drive.google.com/file/d/<ID>/view?... atau /preview atau /edit
	const filePathMatch = text.match(/drive\.google\.com\/(?:file\/d|open\?id=|uc\?export=[^&]+&id=)([a-zA-Z0-9_-]{10,})/i);
	if (filePathMatch?.[1]) return filePathMatch[1];

	// Format umum /d/<ID> pada domain google.com
	if (/google\.com/i.test(text)) {
		const pathMatch = text.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
		if (pathMatch?.[1]) return pathMatch[1];

		const queryMatch = text.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
		if (queryMatch?.[1]) return queryMatch[1];
	}

	return null;
}

/**
 * Mengekstrak YouTube Video ID jika pengguna menempelkan tautan YouTube sebagai alternatif.
 * @param {string} rawUrl
 * @returns {string|null}
 */
export function extractYouTubeVideoId(rawUrl) {
	const text = String(rawUrl || '').trim();
	if (!text) return null;

	const shortMatch = text.match(/(?:^|\/\/)(?:www\.)?youtu\.be\/([a-zA-Z0-9_-]{6,})/i);
	if (shortMatch?.[1]) return shortMatch[1];

	const watchMatch = text.match(
		/(?:youtube\.com|youtube-nocookie\.com)\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)([a-zA-Z0-9_-]{6,})/i
	);
	if (watchMatch?.[1]) return watchMatch[1];

	return null;
}

/**
 * Memformat durasi detik menjadi `MM:SS` atau `HH:MM:SS`.
 * @param {number} totalSeconds
 * @returns {string}
 */
export function formatVideoTime(totalSeconds) {
	const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
	const h = Math.floor(sec / 3600);
	const m = Math.floor((sec % 3600) / 60);
	const s = sec % 60;
	const pad = (n) => String(n).padStart(2, '0');
	return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/**
 * Mengubah URL video mentah (Google Drive atau YouTube) menjadi informasi embed aman untuk iframe.
 * @param {string} rawUrl
 * @returns {{ provider: 'gdrive'|'youtube'|'none'|'invalid', fileId: string|null, embedUrl: string, openUrl: string, isValid: boolean }}
 */
export function getVideoEmbedInfo(rawUrl) {
	const trimmed = String(rawUrl || '').trim();
	if (!trimmed) {
		return { provider: 'none', fileId: null, embedUrl: '', openUrl: '', isValid: false };
	}

	const driveId = extractGoogleDriveFileId(trimmed);
	if (driveId) {
		return {
			provider: 'gdrive',
			fileId: driveId,
			embedUrl: `https://drive.google.com/file/d/${driveId}/preview`,
			openUrl: `https://drive.google.com/file/d/${driveId}/view?usp=sharing`,
			isValid: true,
		};
	}

	const ytId = extractYouTubeVideoId(trimmed);
	if (ytId) {
		return {
			provider: 'youtube',
			fileId: ytId,
			embedUrl: `https://www.youtube.com/embed/${ytId}?rel=0&modestbranding=1&playsinline=1&enablejsapi=1`,
			openUrl: `https://www.youtube.com/watch?v=${ytId}`,
			isValid: true,
		};
	}

	let safeOpenUrl = '';
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
			safeOpenUrl = parsed.toString();
		}
	} catch {
		safeOpenUrl = '';
	}

	return {
		provider: 'invalid',
		fileId: null,
		embedUrl: '',
		openUrl: safeOpenUrl,
		isValid: false,
	};
}

/**
 * Menormalkan array langkah tutorial menjadi bentuk seragam `{ judul, deskripsi }`.
 * @param {Array|string} rawLangkah
 * @returns {Array<{ judul: string, deskripsi: string }>}
 */
export function normalizeTutorialSteps(rawLangkah) {
	let list = rawLangkah;
	if (typeof list === 'string') {
		try {
			const parsed = JSON.parse(list);
			if (Array.isArray(parsed)) list = parsed;
		} catch {
			list = list
				.split('\n')
				.map((line) => line.trim())
				.filter(Boolean);
		}
	}

	if (!Array.isArray(list)) return [];

	return list
		.map((item) => {
			if (typeof item === 'string') {
				return { judul: '', deskripsi: item.trim() };
			}
			if (item && typeof item === 'object') {
				return {
					judul: String(item.judul || item.title || '').trim(),
					deskripsi: String(item.deskripsi || item.isi || item.description || '').trim(),
				};
			}
			return null;
		})
		.filter((step) => step && (step.judul || step.deskripsi));
}

/**
 * Menormalkan array pilihan video tutorial menjadi `{ judul, url, ...embedInfo }`.
 * @param {Array|string} rawVideos
 * @param {boolean} includeEmbedInfo
 */
export function normalizeTutorialVideos(rawVideos, includeEmbedInfo = false) {
	let list = rawVideos;
	if (typeof list === 'string') {
		try {
			const parsed = JSON.parse(list);
			list = Array.isArray(parsed) ? parsed : [];
		} catch {
			list = [];
		}
	}

	if (!Array.isArray(list)) return [];

	return list
		.map((item, idx) => {
			const url = typeof item === 'string' ? item.trim() : String(item?.url || '').trim();
			const judul =
				typeof item === 'object' && item !== null
					? String(item.judul || item.label || '').trim()
					: '';
			if (!url && !judul) return null;

			const base = {
				judul: judul || `Video Tutorial ${idx + 1}`,
				url,
			};

			return includeEmbedInfo ? { ...base, ...getVideoEmbedInfo(url) } : base;
		})
		.filter((v) => v && v.url);
}
