jest.mock('next/server', () => ({
	NextResponse: {
		json: (body, init = {}) => ({
			status: init.status || 200,
			body,
		}),
	},
}));

jest.mock('@/utils/supabase/server', () => ({
	createClient: jest.fn(),
}));

jest.mock('@/utils/supabase/admin', () => ({
	supabaseAdmin: null,
}));

jest.mock('@/lib/eraporAuth', () => {
	const { NextResponse } = require('next/server');
	const PRIVILEGED_ROLES = new Set(['Admin', 'Kurikulum', 'Kepala Sekolah', 'Superadmin']);
	const ACADEMIC_ROLES = new Set(['Guru', 'Wali Kelas', 'Admin', 'Kurikulum', 'Kepala Sekolah', 'Superadmin']);
	return {
		PRIVILEGED_ROLES,
		ACADEMIC_ROLES,
		getERaporAuth: jest.fn(),
		requireERaporRole: jest.fn((auth, allowedRoles = ACADEMIC_ROLES) => {
			if (!auth?.userId || !auth?.role) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
			if (allowedRoles && !allowedRoles.has(auth.role)) {
				return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
			}
			return null;
		}),
		requireERaporWriteAccess: jest.fn((auth, allowedRoles = ACADEMIC_ROLES) => {
			if (!auth?.userId || !auth?.role) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
			if (allowedRoles && !allowedRoles.has(auth.role)) {
				return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
			}
			if (auth.role === 'Kepala Sekolah') {
				return NextResponse.json({ error: 'Read-only Kepsek' }, { status: 403 });
			}
			return null;
		}),
		verifyWaliKelasAccess: jest.fn(async (_db, { role }) => role === 'Kurikulum' || role === 'Admin'),
	};
});

import { GET as getMonitoring } from '@/app/api/erapor/monitoring/route';
import { POST as postPrintStatus } from '@/app/api/erapor/print-status/route';
import { createClient } from '@/utils/supabase/server';
import { getERaporAuth } from '@/lib/eraporAuth';

function buildMockSupabase() {
	return {
		from: jest.fn((table) => {
			const chain = {
				select: jest.fn(() => chain),
				eq: jest.fn(() => chain),
				in: jest.fn(() => chain),
				order: jest.fn(() => chain),
				limit: jest.fn(() => chain),
				upsert: jest.fn(async () => ({ data: null, error: null })),
				maybeSingle: jest.fn(async () => {
					if (table === 'tahun_ajar') return { data: { nama: '2026/2027', semester: 1 }, error: null };
					return { data: null, error: null };
				}),
				then: (resolve, reject) => {
					if (table === 'kelas') {
						return Promise.resolve({
							data: [{ id: 'K-7A', nama_kelas: 'VII.A', id_wali_kelas: 'U-W1', wali_kelas: 'Wali 7A' }],
							error: null,
						}).then(resolve, reject);
					}
					if (table === 'siswa') {
						return Promise.resolve({
							data: [{ id: 'S-1', kelas: 'VII.A', status: 'Aktif' }],
							error: null,
						}).then(resolve, reject);
					}
					if (table === 'mapel') {
						return Promise.resolve({
							data: [{ id: 'MP-MTK', mapel: 'MTK', nama_resmi: 'Matematika', kelompok: 'A', urutan: 1 }],
							error: null,
						}).then(resolve, reject);
					}
					if (table === 'users') {
						return Promise.resolve({
							data: [
								{ id_user: 'U-W1', nama_lengkap: 'Wali 7A', role: 'Guru' },
								{ id_user: 'U-G1', nama_lengkap: 'Guru MTK', role: 'Guru' },
							],
							error: null,
						}).then(resolve, reject);
					}
					if (table === 'guru_kbm') {
						return Promise.resolve({
							data: [{ id_user: 'U-G1', kelas: 'VII.A', mapel: 'MTK', tahun_ajar: '2026/2027', semester: 1 }],
							error: null,
						}).then(resolve, reject);
					}
					return Promise.resolve({ data: [], error: null }).then(resolve, reject);
				},
			};
			return chain;
		}),
	};
}

describe('API /api/erapor/monitoring & /api/erapor/print-status', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		createClient.mockResolvedValue(buildMockSupabase());
	});

	it('GET /api/erapor/monitoring mengizinkan Kepala Sekolah dan mengembalikan summary terpisah', async () => {
		getERaporAuth.mockResolvedValue({ userId: 'U-KEPSEK', role: 'Kepala Sekolah', userName: 'Kepsek' });
		const res = await getMonitoring({
			url: 'http://localhost/api/erapor/monitoring?tahun_ajaran=2026/2027&semester=1',
		});
		expect(res.status).toBe(200);
		expect(res.body.summary.total_kelas).toBe(1);
		expect(res.body.summary.mapel_kuantitatif_selesai).toBe(0);
		expect(res.body.summary.mapel_kualitatif_selesai).toBe(0);
	});

	it('GET /api/erapor/monitoring menolak Guru (403) dan unauthenticated (401)', async () => {
		getERaporAuth.mockResolvedValue({ userId: 'U-G1', role: 'Guru', userName: 'Guru' });
		const resGuru = await getMonitoring({ url: 'http://localhost/api/erapor/monitoring' });
		expect(resGuru.status).toBe(403);

		getERaporAuth.mockResolvedValue({ userId: null, role: null, userName: '' });
		const resAnon = await getMonitoring({ url: 'http://localhost/api/erapor/monitoring' });
		expect(resAnon.status).toBe(401);
	});

	it('POST /api/erapor/print-status menolak Kepala Sekolah (403) dan mengizinkan Kurikulum (200)', async () => {
		getERaporAuth.mockResolvedValue({ userId: 'U-KEPSEK', role: 'Kepala Sekolah', userName: 'Kepsek' });
		const resKepsek = await postPrintStatus({
			json: async () => ({
				kelas_id: 'K-7A',
				tahun_ajaran: '2026/2027',
				semester: 1,
				is_printed_complete: true,
			}),
		});
		expect(resKepsek.status).toBe(403);

		getERaporAuth.mockResolvedValue({ userId: 'U-KUR', role: 'Kurikulum', userName: 'Waka Kurikulum' });
		const resKur = await postPrintStatus({
			json: async () => ({
				kelas_id: 'K-7A',
				tahun_ajaran: '2026/2027',
				semester: 1,
				is_printed_complete: true,
			}),
		});
		expect(resKur.status).toBe(200);
		expect(resKur.body.is_printed_complete).toBe(true);
	});
});
