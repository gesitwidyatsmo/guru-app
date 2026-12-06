import { computeMatrixCanvasMetrics, exportMatrixTableToJpg } from '@/lib/eraporMatrixJpg';

describe('eraporMatrixJpg', () => {
	it('menghitung dimensi kanvas sesuai jumlah mapel, kelas, dan baris wali kelas', () => {
		const m = computeMatrixCanvasMetrics({ mapelCount: 10, kelasCount: 9, waliRowCount: 3 });
		expect(m.tableWidth).toBe(240 + 9 * 84);
		expect(m.tableHeight).toBe(38 + 10 * 44 + 28 + 3 * 44);
		expect(m.width).toBe(m.tableWidth + 56);
		expect(m.height).toBeGreaterThan(m.tableHeight);
	});

	it('menolak export jika matriks kosong', () => {
		expect(() =>
			exportMatrixTableToJpg({
				matrix: { mapels: [], kelas: [], cells: {} },
				matrixMode: 'both',
			})
		).toThrow('Data matriks Mapel × Kelas masih kosong.');
	});

	it('merender kanvas dan mengunduh file JPG dengan nama sesuai mode & periode', () => {
		const mockCtx = {
			scale: jest.fn(),
			fillRect: jest.fn(),
			strokeRect: jest.fn(),
			fillText: jest.fn(),
			measureText: jest.fn((txt) => ({ width: String(txt).length * 6 })),
			beginPath: jest.fn(),
			moveTo: jest.fn(),
			lineTo: jest.fn(),
			quadraticCurveTo: jest.fn(),
			closePath: jest.fn(),
			fill: jest.fn(),
			stroke: jest.fn(),
		};

		const origCreateElement = document.createElement.bind(document);
		const mockLink = {
			href: '',
			download: '',
			click: jest.fn(),
		};

		jest.spyOn(document, 'createElement').mockImplementation((tag) => {
			if (tag === 'canvas') {
				return {
					width: 0,
					height: 0,
					getContext: () => mockCtx,
					toDataURL: jest.fn(() => 'data:image/jpeg;base64,MOCKJPG'),
				};
			}
			if (tag === 'a') return mockLink;
			return origCreateElement(tag);
		});
		jest.spyOn(document.body, 'appendChild').mockImplementation(() => {});
		jest.spyOn(document.body, 'removeChild').mockImplementation(() => {});

		const filename = exportMatrixTableToJpg({
			matrix: {
				mapels: [{ id: 'MP-MTK', mapel: 'MTK', nama_resmi: 'Matematika' }],
				kelas: [{ id: 'K-7A', nama_kelas: 'VII.A' }],
				cells: {
					'K-7A__MP-MTK': {
						kuan_count: 30,
						kuan_status: 'selesai',
						kual_count: 15,
						kual_status: 'parsial',
						total_siswa: 30,
					},
				},
				wali_rows: [
					{ id: '__WALI_EKSKUL__', label: 'Ekstrakurikuler', sublabel: 'Data Wali Kelas' },
					{ id: '__WALI_ABSENSI__', label: 'Ketidakhadiran (Absensi)', sublabel: 'Data Wali Kelas' },
					{ id: '__WALI_CATATAN__', label: 'Catatan Wali Kelas', sublabel: 'Data Wali Kelas' },
				],
				wali_cells: {
					'K-7A____WALI_EKSKUL__': { count: 30, status: 'selesai', total_siswa: 30 },
					'K-7A____WALI_ABSENSI__': { count: 10, status: 'parsial', total_siswa: 30 },
					'K-7A____WALI_CATATAN__': { count: 0, status: 'belum', total_siswa: 30 },
				},
			},
			matrixMode: 'both',
			tahunAjaran: '2026/2027',
			semester: 1,
			summary: {
				mapel_kuantitatif_selesai: 1,
				mapel_kualitatif_selesai: 0,
				total_mapel_kelas: 1,
				persen_kuantitatif: 100,
				persen_kualitatif: 0,
				kelas_printed_complete: 0,
				total_kelas: 1,
			},
		});

		expect(filename).toBe('Matriks_ERapor_Kuan_Kual_2026-2027_Sem1.jpg');
		expect(mockLink.download).toBe(filename);
		expect(mockLink.href).toBe('data:image/jpeg;base64,MOCKJPG');
		expect(mockLink.click).toHaveBeenCalledTimes(1);

		jest.restoreAllMocks();
	});
});
