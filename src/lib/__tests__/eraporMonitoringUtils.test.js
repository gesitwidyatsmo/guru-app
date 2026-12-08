import { buildERaporMonitoringData } from '@/lib/eraporMonitoringUtils';

describe('buildERaporMonitoringData', () => {
	const baseMapels = [
		{ id: 'MP-MTK', mapel: 'MTK', nama_resmi: 'Matematika', kelompok: 'A', urutan: 4 },
		{ id: 'MP-IPA', mapel: 'IPA', nama_resmi: 'Ilmu Pengetahuan Alam', kelompok: 'A', urutan: 5 },
		{ id: 'MP-ASW', mapel: 'Aswaja', nama_resmi: 'Aswaja / Ke-NU-an', kelompok: 'Ekskul', urutan: 13 },
		{ id: 'MP-KHOT', mapel: 'Khot', nama_resmi: 'Khat / Kaligrafi', kelompok: 'B', urutan: 14 },
	];

	const baseKelas = [
		{ id: 'KLS-9A', nama_kelas: 'IX.A', id_wali_kelas: 'U-WALI2', wali_kelas: 'Siti Wali' },
		{ id: 'KLS-7A', nama_kelas: 'VII.A', id_wali_kelas: 'U-WALI1', wali_kelas: 'Budi Wali' },
		{ id: 'KLS-8A', nama_kelas: 'VIII.A', id_wali_kelas: 'U-WALI2', wali_kelas: 'Siti Wali' },
	];

	const baseSiswa = [
		{ id: 'S-1', kelas: 'VII.A', status: 'Aktif' },
		{ id: 'S-2', kelas: 'VII.A', status: 'Aktif' },
		{ id: 'S-3', kelas: 'VIII.A', status: 'Aktif' },
		{ id: 'S-4', kelas: 'IX.A', status: 'Aktif' },
	];

	const baseUsers = [
		{ id_user: 'U-WALI1', nama_lengkap: 'Budi Wali', role: 'Guru' },
		{ id_user: 'U-WALI2', nama_lengkap: 'Siti Wali', role: 'Guru' },
		{ id_user: 'U-GURU1', nama_lengkap: 'Pak Matematika', role: 'Guru' },
		{ id_user: 'U-GURU2', nama_lengkap: 'Bu IPA', role: 'Guru' },
	];

	const baseKbm = [
		{ id_user: 'U-GURU1', kelas: 'VII.A', mapel: 'MTK' },
		{ id_user: 'U-GURU2', kelas: 'VII.A', mapel: 'IPA' },
		{ id_user: 'U-GURU1', kelas: 'VIII.A', mapel: 'MTK' },
		{ id_user: 'U-GURU1', kelas: 'VII.A', mapel: 'Aswaja' },
	];

	it('memisahkan status Kuantitatif dan Kualitatif serta mengecualikan mapel ekskul', () => {
		const res = buildERaporMonitoringData({
			kelasList: baseKelas,
			siswaList: baseSiswa,
			mapelList: baseMapels,
			kbmRows: baseKbm,
			jadwalRows: [],
			usersList: baseUsers,
			nkRows: [
				// VII.A MTK: 2/2 selesai kuantitatif
				{ kelas_id: 'KLS-7A', mapel_id: 'MP-MTK', siswa_id: 'S-1', nilai_akhir: 88, updated_at: '2026-12-01T10:00:00Z' },
				{ kelas_id: 'KLS-7A', mapel_id: 'MP-MTK', siswa_id: 'S-2', nilai_akhir: 90, updated_at: '2026-12-01T10:05:00Z' },
				// VII.A IPA: 1/2 parsial kuantitatif
				{ kelas_id: 'KLS-7A', mapel_id: 'MP-IPA', siswa_id: 'S-1', nilai_akhir: 80, updated_at: '2026-12-01T11:00:00Z' },
				// VII.A Khot (mapel ekskul): 2/2 dari nilai kuantitatif
				{ kelas_id: 'KLS-7A', mapel_id: 'MP-KHOT', siswa_id: 'S-1', nilai_akhir: 85, updated_at: '2026-12-01T11:10:00Z' },
				{ kelas_id: 'KLS-7A', mapel_id: 'MP-KHOT', siswa_id: 'S-2', nilai_akhir: 90, updated_at: '2026-12-01T11:15:00Z' },
			],
			nklRows: [
				// VII.A MTK: hanya 1/2 kualitatif (parsial!) meski kuantitatif 100%
				{
					kelas_id: 'KLS-7A',
					mapel_id: 'MP-MTK',
					siswa_id: 'S-1',
					deskripsi_tertinggi: 'Menguasai aljabar',
					deskripsi_terendah: '',
					updated_at: '2026-12-01T10:10:00Z',
				},
			],
			absenRows: [{ kelas_id: 'KLS-7A', siswa_id: 'S-1', catatan_wali_kelas: 'Baik', updated_at: '2026-12-01T09:00:00Z' }],
			ekskulRows: [
				{
					kelas_id: 'KLS-7A',
					siswa_id: 'S-1',
					nama_ekskul: 'Praja Muda Karana (Pramuka)',
					predikat: 'Sangat Baik',
					keterangan: 'Aktif',
					updated_at: '2026-12-01T09:30:00Z',
				},
			],
			masterEkskulList: [
				{ id: 1, nama_ekskul: 'Praja Muda Karana (Pramuka)', kategori: 'Wajib', is_aktif: true, tingkat: [7, 8, 9] },
			],
			plenoRows: [],
			lockStatusMap: { 'KLS-7A': { is_locked_wali: true } },
			printStatusMap: {
				'KLS-7A': {
					is_printed_complete: true,
					printed_at: '2026-12-02T08:00:00Z',
					printed_by_name: 'Admin Sekolah',
				},
			},
			isLockedGlobal: false,
			semester: 1,
			tahunAjaran: '2026/2027',
		});

		// Ekskul MP-ASW dan MP-KHOT tidak masuk total mapel intrakurikuler
		expect(res.matrix.mapels.map((m) => m.id)).toEqual(['MP-MTK', 'MP-IPA']);
		// Urutan kelas wajib VII -> VIII -> IX meskipun input IX.A lebih dulu
		expect(res.kelas_list.map((k) => k.nama_kelas)).toEqual(['VII.A', 'VIII.A', 'IX.A']);
		expect(res.matrix.kelas.map((k) => k.nama_kelas)).toEqual(['VII.A', 'VIII.A', 'IX.A']);
		expect(res.summary.total_mapel_kelas).toBe(5); // VII.A (2) + VIII.A (1) + IX.A (2 fallback)

		// Pemisahan Kuantitatif vs Kualitatif pada ringkasan
		expect(res.summary.mapel_kuantitatif_selesai).toBe(1);
		expect(res.summary.mapel_kuantitatif_parsial).toBe(1);
		expect(res.summary.mapel_kuantitatif_belum).toBe(3);

		expect(res.summary.mapel_kualitatif_selesai).toBe(0);
		expect(res.summary.mapel_kualitatif_parsial).toBe(1);
		expect(res.summary.mapel_kualitatif_belum).toBe(4);

		// VII.A detail
		const k7a = res.kelas_list.find((k) => k.id === 'KLS-7A');
		expect(k7a.mapel_kuantitatif_selesai).toBe(1);
		expect(k7a.mapel_kualitatif_selesai).toBe(0);
		expect(k7a.is_printed_complete).toBe(true);
		expect(k7a.needs_reprint).toBe(false);

		// Matrix cell VII.A __ MP-MTK
		const cell = res.matrix.cells['KLS-7A__MP-MTK'];
		expect(cell.kuan_status).toBe('selesai');
		expect(cell.kual_status).toBe('parsial');
		expect(cell.guru_nama).toBe('Pak Matematika');

		// Matrix wali_rows & wali_cells (masing-masing Ekskul dipisah + Absensi + Catatan Wali)
		expect(res.matrix.wali_rows.map((r) => r.label)).toEqual([
			'Praja Muda Karana (Pramuka)',
			'Aswaja / Ke-NU-an',
			'Khat / Kaligrafi',
			'Ketidakhadiran (Absensi)',
			'Catatan Wali Kelas',
		]);
		const pramukaRowId = res.matrix.wali_rows[0].id;
		expect(res.matrix.wali_cells[`KLS-7A__${pramukaRowId}`].count).toBe(1);
		expect(res.matrix.wali_cells[`KLS-7A__${pramukaRowId}`].status).toBe('parsial');
		// Aswaja hanya untuk kelas IX -> tidak ada sel untuk VII.A, ada untuk IX.A
		expect(res.matrix.wali_cells['KLS-7A____EKSKUL_MAPEL_MP-ASW__']).toBeUndefined();
		expect(res.matrix.wali_cells['KLS-9A____EKSKUL_MAPEL_MP-ASW__'].count).toBe(0);
		expect(res.matrix.wali_cells['KLS-9A____EKSKUL_MAPEL_MP-ASW__'].status).toBe('belum');
		// Khot sinkron dari rapor_nilai_kuantitatif
		expect(res.matrix.wali_cells['KLS-7A____EKSKUL_MAPEL_MP-KHOT__'].count).toBe(2);
		expect(res.matrix.wali_cells['KLS-7A____EKSKUL_MAPEL_MP-KHOT__'].status).toBe('selesai');

		expect(res.matrix.wali_cells['KLS-7A____WALI_ABSENSI__'].count).toBe(1);
		expect(res.matrix.wali_cells['KLS-7A____WALI_ABSENSI__'].status).toBe('parsial');
		expect(res.matrix.wali_cells['KLS-7A____WALI_CATATAN__'].count).toBe(1);
		expect(res.matrix.wali_cells['KLS-7A____WALI_CATATAN__'].status).toBe('parsial');
		expect(res.matrix.wali_cells['KLS-7A____WALI_CATATAN__'].is_wali_row).toBe(true);

		// Guru aggregation
		const pakMtk = res.guru_list.find((g) => g.guru_id === 'U-GURU1');
		expect(pakMtk.total_penugasan).toBe(2);
		expect(pakMtk.kuan_selesai).toBe(1);
		expect(pakMtk.kual_selesai).toBe(0);
	});

	it('mendeteksi needs_reprint ketika ada pembaruan data setelah waktu cetak', () => {
		const res = buildERaporMonitoringData({
			kelasList: [baseKelas[1]], // VII.A (KLS-7A)
			siswaList: [baseSiswa[0], baseSiswa[1]],
			mapelList: [baseMapels[0]],
			kbmRows: [baseKbm[0]],
			usersList: baseUsers,
			nkRows: [
				{ kelas_id: 'KLS-7A', mapel_id: 'MP-MTK', siswa_id: 'S-1', nilai_akhir: 85, updated_at: '2026-12-03T12:00:00Z' },
				{ kelas_id: 'KLS-7A', mapel_id: 'MP-MTK', siswa_id: 'S-2', nilai_akhir: 90, updated_at: '2026-12-01T10:00:00Z' },
			],
			nklRows: [
				{ kelas_id: 'KLS-7A', mapel_id: 'MP-MTK', siswa_id: 'S-1', deskripsi_tertinggi: 'Bagus', updated_at: '2026-12-01T10:00:00Z' },
				{ kelas_id: 'KLS-7A', mapel_id: 'MP-MTK', siswa_id: 'S-2', deskripsi_tertinggi: 'Bagus', updated_at: '2026-12-01T10:00:00Z' },
			],
			printStatusMap: {
				'KLS-7A': {
					is_printed_complete: true,
					printed_at: '2026-12-02T09:00:00Z',
				},
			},
			semester: 1,
			tahunAjaran: '2026/2027',
		});

		expect(res.kelas_list[0].needs_reprint).toBe(true);
		expect(res.summary.kelas_needs_reprint).toBe(1);
	});
});
