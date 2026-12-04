import {
	extractGoogleDriveFileId,
	extractYouTubeVideoId,
	getVideoEmbedInfo,
	normalizeTutorialSteps,
	normalizeTutorialVideos,
	sanitizeOptionList,
	ensureOptionIncluded,
} from '../tutorialUtils';

describe('Unit Test: tutorialUtils', () => {
	describe('extractGoogleDriveFileId', () => {
		test('mengekstrak ID dari link share /view', () => {
			expect(
				extractGoogleDriveFileId('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345/view?usp=sharing')
			).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz12345');
		});

		test('mengekstrak ID dari link /preview dan /edit', () => {
			expect(
				extractGoogleDriveFileId('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345/preview')
			).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz12345');
			expect(
				extractGoogleDriveFileId('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345/edit')
			).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz12345');
		});

		test('mengekstrak ID dari format ?id= dan open?id=', () => {
			expect(
				extractGoogleDriveFileId('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz12345')
			).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz12345');
			expect(
				extractGoogleDriveFileId('https://drive.google.com/uc?export=download&id=1AbCdEfGhIjKlMnOpQrStUvWxYz12345')
			).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz12345');
		});

		test('mengembalikan null untuk input kosong atau bukan Google Drive', () => {
			expect(extractGoogleDriveFileId('')).toBeNull();
			expect(extractGoogleDriveFileId('https://example.com/video.mp4')).toBeNull();
		});
	});

	describe('extractYouTubeVideoId', () => {
		test('mengekstrak ID dari link watch dan youtu.be', () => {
			expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
			expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?si=test')).toBe('dQw4w9WgXcQ');
		});
	});

	describe('getVideoEmbedInfo', () => {
		test('mengonversi link Google Drive menjadi URL /preview yang valid', () => {
			const info = getVideoEmbedInfo('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345/view?usp=drive_link');
			expect(info.isValid).toBe(true);
			expect(info.provider).toBe('gdrive');
			expect(info.embedUrl).toBe('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345/preview');
			expect(info.openUrl).toBe('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345/view?usp=sharing');
		});

		test('menandai URL tidak dikenali sebagai invalid tanpa embedUrl', () => {
			const info = getVideoEmbedInfo('https://example.com/file.mp4');
			expect(info.isValid).toBe(false);
			expect(info.provider).toBe('invalid');
			expect(info.embedUrl).toBe('');
		});
	});

	describe('normalizeTutorialSteps', () => {
		test('menormalkan array objek, string, maupun JSON string', () => {
			const fromObj = normalizeTutorialSteps([
				{ judul: 'Langkah 1', deskripsi: 'Buka menu' },
				{ judul: '', deskripsi: '' },
			]);
			expect(fromObj).toEqual([{ judul: 'Langkah 1', deskripsi: 'Buka menu' }]);

			const fromStr = normalizeTutorialSteps('Buka halaman\nKlik simpan');
			expect(fromStr).toEqual([
				{ judul: '', deskripsi: 'Buka halaman' },
				{ judul: '', deskripsi: 'Klik simpan' },
			]);
		});
	});

	describe('normalizeTutorialVideos', () => {
		test('menormalkan pilihan video dan memberi label default bila kosong', () => {
			const res = normalizeTutorialVideos([
				{ judul: 'Versi HP', url: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345/view' },
				{ judul: '', url: 'https://drive.google.com/open?id=9ZyXwVuTsRqPoNmLkJiHgFeDcBa54321' },
				{ judul: 'Kosong', url: '' },
			]);
			expect(res).toHaveLength(2);
			expect(res[0].judul).toBe('Versi HP');
			expect(res[1].judul).toBe('Video Tutorial 2');
		});
	});

	describe('sanitizeOptionList & ensureOptionIncluded', () => {
		test('membersihkan item kosong, spasi, dan duplikat case-insensitive', () => {
			expect(
				sanitizeOptionList([' Umum ', '', 'umum', 'Absensi', '  '], ['Fallback'])
			).toEqual(['Umum', 'Absensi']);
		});

		test('menggunakan fallback jika hasil kosong', () => {
			expect(sanitizeOptionList(['', '   '], ['Umum'])).toEqual(['Umum']);
		});

		test('memastikan nilai lama tetap muncul saat tidak ada di daftar konfigurasi', () => {
			expect(ensureOptionIncluded(['Umum', 'Absensi'], 'E-Rapor')).toEqual([
				'Umum',
				'Absensi',
				'E-Rapor',
			]);
			expect(ensureOptionIncluded(['Umum', 'Absensi'], 'absensi')).toEqual([
				'Umum',
				'Absensi',
			]);
		});
	});
});
