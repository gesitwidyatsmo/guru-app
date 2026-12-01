import { fetchTaskSidebarList } from '../penilaianClient';

function createMockSupabase({ tugasData = [], nilaiData = [] }) {
	return {
		from: jest.fn((table) => {
			if (table === 'nilai_tugas') {
				const chain = {
					select: jest.fn(() => chain),
					eq: jest.fn(() => chain),
					then: (resolve) => Promise.resolve({ data: tugasData, error: null }).then(resolve),
				};
				return chain;
			}
			if (table === 'nilai_siswa') {
				const chain = {
					select: jest.fn(() => chain),
					in: jest.fn(() => Promise.resolve({ data: nilaiData, error: null })),
				};
				return chain;
			}
			throw new Error(`Unexpected table: ${table}`);
		}),
	};
}

describe('fetchTaskSidebarList', () => {
	it('mengecualikan siswa boyong yang masih punya nilai 0 agar jumlah siswa ternilai 26/26 bukan 28/26', async () => {
		const activeStudents = Array.from({ length: 26 }, (_, i) => ({
			id: `AKTIF-${i + 1}`,
			kelas: '8A',
			status: 'Aktif',
		}));
		const boyongStudents = [
			{ id: 'BOYONG-1', kelas: '8A', status: 'Boyong' },
			{ id: 'BOYONG-2', kelas: '8A', status: 'Keluar' },
		];
		const otherClassStudents = [{ id: 'LAIN-1', kelas: '8B', status: 'Aktif' }];

		const nilaiData = [
			...activeStudents.map((s) => ({ tugas_id: 'TGS-1', siswa_id: s.id, nilai: 85 })),
			...boyongStudents.map((s) => ({ tugas_id: 'TGS-1', siswa_id: s.id, nilai: 0 })),
			// Duplikat entri dan baris nilai kosong tidak boleh menggelembungkan hitungan
			{ tugas_id: 'TGS-1', siswa_id: 'AKTIF-1', nilai: 90 },
		];

		const supabase = createMockSupabase({
			tugasData: [
				{
					tugas_id: 'TGS-1',
					kategori: 'UH Matematika',
					deskripsi: 'Bab 1 Aljabar',
					type: 'Formatif',
					tanggal: '2026-09-01',
					kelas: '8A',
					mapel: 'Matematika',
					guru_id: 'G1',
				},
			],
			nilaiData,
		});

		const result = await fetchTaskSidebarList(supabase, {
			kelas: '8A',
			mapel: 'Matematika',
			tahunAjar: '2026/2027',
			semester: 1,
			role: 'Admin',
			userId: 'ADM-1',
			siswaList: [...activeStudents, ...boyongStudents, ...otherClassStudents],
		});

		expect(result).toHaveLength(1);
		expect(result[0]).toMatchObject({
			tugas_id: 'TGS-1',
			judul: 'UH Matematika',
			isOnline: false,
			jumlahSiswaMengumpulkan: 26,
			totalSiswa: 26,
		});
	});

	it('menggunakan judul tugas online dari kolom deskripsi alih-alih kategori pada TGS-ONLINE-', async () => {
		const siswaList = [
			{ id: 'S1', kelas: '7A', status: 'Aktif' },
			{ id: 'S2', kelas: '7A', status: 'Aktif' },
			{ id: 'S3', kelas: '7A', status: 'Boyong' },
		];

		const supabase = createMockSupabase({
			tugasData: [
				{
					tugas_id: 'TGS-ONLINE-ABCD-7A',
					kategori: 'Formatif',
					deskripsi: 'Kuis Online Bangun Datar',
					type: 'Formatif',
					tanggal: '2026-09-10',
					kelas: '7A',
					mapel: 'Matematika',
					guru_id: 'G1',
				},
				{
					tugas_id: 'TGS-MANUAL-1',
					kategori: 'UH 1 Persamaan',
					deskripsi: 'Catatan tambahan guru',
					type: 'Sumatif',
					tanggal: '2026-09-05',
					kelas: '7A',
					mapel: 'Matematika',
					guru_id: 'G1',
				},
			],
			nilaiData: [
				{ tugas_id: 'TGS-ONLINE-ABCD-7A', siswa_id: 'S1', nilai: 80 },
				{ tugas_id: 'TGS-ONLINE-ABCD-7A', siswa_id: 'S3', nilai: 0 },
			],
		});

		const result = await fetchTaskSidebarList(supabase, {
			kelas: '7A',
			mapel: 'Matematika',
			siswaList,
		});

		expect(result).toHaveLength(2);
		expect(result[0]).toMatchObject({
			tugas_id: 'TGS-ONLINE-ABCD-7A',
			judul: 'Kuis Online Bangun Datar',
			kategori: 'Formatif',
			isOnline: true,
			jumlahSiswaMengumpulkan: 1,
			totalSiswa: 2,
		});
		expect(result[1]).toMatchObject({
			tugas_id: 'TGS-MANUAL-1',
			judul: 'UH 1 Persamaan',
			isOnline: false,
			jumlahSiswaMengumpulkan: 0,
			totalSiswa: 2,
		});
	});
});
