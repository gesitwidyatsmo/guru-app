import {
	checkClassLock,
	cleanTpDeskripsi,
	generateCapaianDeskripsi,
	lowercaseFirstPreservingTerms,
	syncEkskulFromKuantitatif,
} from '@/utils/erapor';

function createMockSupabaseForLock({
	raporPengaturanRow = null,
	raporPengaturanErr = null,
	appRaporSettings = null,
	raporStatusRow = null,
	raporStatusErr = null,
	appLocks = null,
}) {
	return {
		from: jest.fn((table) => {
			if (table === 'rapor_pengaturan') {
				return {
					select: jest.fn().mockReturnThis(),
					limit: jest.fn().mockReturnThis(),
					maybeSingle: jest.fn().mockResolvedValue({ data: raporPengaturanRow, error: raporPengaturanErr }),
				};
			}
			if (table === 'rapor_status_kelas') {
				return {
					select: jest.fn().mockReturnThis(),
					eq: jest.fn().mockReturnThis(),
					maybeSingle: jest.fn().mockResolvedValue({ data: raporStatusRow, error: raporStatusErr }),
				};
			}
			if (table === 'app_settings') {
				return {
					select: jest.fn().mockReturnThis(),
					eq: jest.fn((_, keyVal) => ({
						maybeSingle: jest.fn().mockResolvedValue({
							data: keyVal === 'rapor_settings' ? appRaporSettings : appLocks,
							error: null,
						}),
					})),
				};
			}
			return {
				select: jest.fn().mockReturnThis(),
				eq: jest.fn().mockReturnThis(),
				maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
			};
		}),
	};
}

describe('eraporEnhancements', () => {
	describe('lowercaseFirstPreservingTerms', () => {
		it('menjaga akronim & istilah khusus tetap kapital saat diawal kalimat', () => {
			expect(lowercaseFirstPreservingTerms('IPA terpadu dasar')).toBe('IPA terpadu dasar');
			expect(lowercaseFirstPreservingTerms('TIK dalam kehidupan sehari-hari')).toBe('TIK dalam kehidupan sehari-hari');
			expect(lowercaseFirstPreservingTerms('Al-Quran surat pendek')).toBe('Al-Quran surat pendek');
			expect(lowercaseFirstPreservingTerms('Allah SWT Maha Esa')).toBe('Allah SWT Maha Esa');
			expect(lowercaseFirstPreservingTerms('PPKn bab konstitusi')).toBe('PPKn bab konstitusi');
		});

		it('mengubah kata kerja umum menjadi huruf kecil di awal potongan deskripsi', () => {
			expect(lowercaseFirstPreservingTerms('Memahami konsep bilangan bulat')).toBe('memahami konsep bilangan bulat');
			expect(lowercaseFirstPreservingTerms('Perlu bimbingan lebih lanjut dalam membaca')).toBe('perlu bimbingan lebih lanjut dalam membaca');
		});
	});

	describe('cleanTpDeskripsi', () => {
		it('hanya menghapus nomor daftar yang diikuti spasi dan tidak merusak angka desimal', () => {
			expect(cleanTpDeskripsi('1. Peserta didik mampu menghitung luas')).toBe('menghitung luas');
			expect(cleanTpDeskripsi('a) Memahami nilai 3.14 pada lingkaran')).toBe('memahami nilai 3.14 pada lingkaran');
			expect(cleanTpDeskripsi('3.14 sebagai pendekatan pi')).toBe('3.14 sebagai pendekatan pi');
		});
	});

	describe('generateCapaianDeskripsi', () => {
		it('mempertahankan kata khusus dan memisahkan capaian tinggi vs rendah', () => {
			const tps = [
				{ id: 'tp1', deskripsi: '1. IPA terpadu tentang gaya dan gerak.' },
				{ id: 'tp2', deskripsi: '2. Menjelaskan hukum Archimedes.' },
			];
			const res = generateCapaianDeskripsi(tps, { tp1: 4, tp2: 1 });
			expect(res.deskripsi_tertinggi).toBe('Menunjukkan penguasaan sangat baik dalam IPA terpadu tentang gaya dan gerak.');
			expect(res.deskripsi_terendah).toBe('Perlu bimbingan lebih lanjut dalam menjelaskan hukum Archimedes.');
		});
	});

	describe('checkClassLock', () => {
		it('tidak jatuh ke app_settings lama jika rapor_pengaturan secara eksplisit memiliki is_locked_global = false', async () => {
			const mockSupa = createMockSupabaseForLock({
				raporPengaturanRow: { is_locked_global: false },
				appRaporSettings: { value: { is_locked_global: true } },
				raporStatusRow: { is_locked_wali: false },
				appLocks: { value: { kls1: { is_locked_wali: true } } },
			});

			const status = await checkClassLock(mockSupa, {
				kelasId: 'kls1',
				tahunAjaran: '2026/2027',
				semester: 1,
			});

			expect(status).toEqual({
				isLocked: false,
				isGlobal: false,
				lockedByName: '',
			});
		});

		it('mendeteksi kunci global saat rapor_pengaturan.is_locked_global bernilai true', async () => {
			const mockSupa = createMockSupabaseForLock({
				raporPengaturanRow: { is_locked_global: true },
			});

			const status = await checkClassLock(mockSupa, {
				kelasId: 'kls1',
				tahunAjaran: '2026/2027',
				semester: 1,
			});

			expect(status).toEqual({
				isLocked: true,
				isGlobal: true,
				lockedByName: 'Kurikulum (Global)',
			});
		});

		it('mengembalikan kunci wali kelas saat rapor_status_kelas terkunci', async () => {
			const mockSupa = createMockSupabaseForLock({
				raporPengaturanRow: { is_locked_global: false },
				raporStatusRow: { is_locked_wali: true, locked_by: { nama_lengkap: 'Ustadz Budi' } },
			});

			const status = await checkClassLock(mockSupa, {
				kelasId: 'kls1',
				tahunAjaran: '2026/2027',
				semester: 1,
			});

			expect(status).toEqual({
				isLocked: true,
				isGlobal: false,
				lockedByName: 'Ustadz Budi',
			});
		});
	});

	describe('syncEkskulFromKuantitatif', () => {
		it('menghapus baris rapor_ekstrakurikuler saat nilai kuantitatif mapel ekskul dikosongkan semua atau sebagian', async () => {
			const deleteInMock = jest.fn().mockResolvedValue({ error: null });
			const insertMock = jest.fn().mockResolvedValue({ error: null });
			const updateEqMock = jest.fn().mockResolvedValue({ error: null });

			const mockSupabase = {
				from: jest.fn((table) => {
					if (table === 'mapel') {
						return {
							select: jest.fn().mockReturnThis(),
							eq: jest.fn().mockReturnThis(),
							maybeSingle: jest.fn().mockResolvedValue({
								data: { id: 'MP-ASW', mapel: 'Aswaja', nama_resmi: 'Aswaja / Ke-NU-an', kelompok: 'Ekskul' },
							}),
						};
					}
					if (table === 'rapor_ekstrakurikuler') {
						return {
							select: jest.fn().mockReturnThis(),
							in: jest.fn().mockReturnThis(),
							eq: jest.fn((col) => {
								if (col === 'tahun_ajaran') {
									return Promise.resolve({
										data: [
											{ id: 'eks-1', siswa_id: 's1', nama_ekskul: 'Aswaja / Ke-NU-an', keterangan: 'Baik' },
											{ id: 'eks-2', siswa_id: 's2', nama_ekskul: 'Pramuka', keterangan: 'Aktif' },
										],
									});
								}
								return {
									eq: jest.fn().mockResolvedValue({
										data: [
											{ id: 'eks-1', siswa_id: 's1', nama_ekskul: 'Aswaja / Ke-NU-an', keterangan: 'Baik' },
											{ id: 'eks-2', siswa_id: 's2', nama_ekskul: 'Pramuka', keterangan: 'Aktif' },
										],
									}),
								};
							}),
							delete: jest.fn(() => ({ in: deleteInMock })),
							insert: insertMock,
							update: jest.fn(() => ({ eq: updateEqMock })),
						};
					}
					return { select: jest.fn().mockReturnThis() };
				}),
			};

			await syncEkskulFromKuantitatif(mockSupabase, {
				kelasId: 'k1',
				mapelId: 'MP-ASW',
				semester: 1,
				tahunAjaran: '2026/2027',
				grades: [
					{ siswa_id: 's1', nilai_akhir: '' },
					{ siswa_id: 's2', nilai_akhir: null },
				],
			});

			expect(deleteInMock).toHaveBeenCalledWith('id', ['eks-1']);
			expect(insertMock).not.toHaveBeenCalled();
		});
	});
});
