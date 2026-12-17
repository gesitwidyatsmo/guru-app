jest.mock('next/server', () => {
	class MockCookies {
		constructor() {
			this.store = new Map();
		}
		set(name, value, options) {
			this.store.set(name, { name, value, ...(options || {}) });
		}
		get(name) {
			return this.store.get(name);
		}
		getAll() {
			return Array.from(this.store.values());
		}
		has(name) {
			return this.store.has(name);
		}
	}

	class MockNextResponse {
		constructor(body = null, init = {}) {
			this.body = body;
			this.status = init.status || 200;
			this.headers = new Headers(init.headers || {});
			this.cookies = new MockCookies();
			this.requestHeaders = init.request?.headers || null;
		}
		static json(body, init = {}) {
			return new MockNextResponse(body, init);
		}
		static next(init = {}) {
			return new MockNextResponse(null, { status: 200, ...init });
		}
		static redirect(url) {
			const res = new MockNextResponse(null, { status: 307 });
			res.redirectUrl = String(url);
			return res;
		}
	}

	return { NextResponse: MockNextResponse };
});

jest.mock('@supabase/ssr', () => ({
	createServerClient: jest.fn(() => ({
		auth: {
			getUser: jest.fn().mockResolvedValue({ data: { user: null }, error: null }),
		},
	})),
}));

jest.mock('@/utils/supabase/admin', () => ({
	supabaseAdmin: {
		from: jest.fn(),
	},
}));

jest.mock('@/utils/supabase/server', () => ({
	createClient: jest.fn(),
}));

jest.mock('@/lib/maintenanceMode', () => ({
	getMaintenanceStatus: jest.fn().mockResolvedValue({ enabled: false }),
}));

jest.mock('@/lib/sessionToken', () => ({
	SESSION_TOKEN_COOKIE: 'auth_session_token',
	signSessionToken: jest.fn(),
	verifySessionToken: jest.fn(),
}));

import {
	buildRaporKhususPrintBundle,
	getRaporKhususStatus,
	isRaporKhususAllowedStudent,
} from '@/lib/raporKhususConfig';
import { proxy } from '@/proxy';
import { POST } from '@/app/api/rapor-khusus/route';

function makeMockRequest({ url, method = 'GET', headers = {}, body = null } = {}) {
	return {
		url,
		method,
		nextUrl: new URL(url),
		headers: new Headers(headers),
		cookies: {
			getAll: () => [],
			get: () => undefined,
			set: () => {},
			has: () => false,
		},
		json: async () => body,
	};
}

describe('raporKhususConfig & access controls', () => {
	test('hanya mengizinkan Nadhif Asyamarakhondi dan Al Kahfi Maladewa Safii', () => {
		expect(isRaporKhususAllowedStudent('SIS-179299014456144')).toBe(true);
		expect(isRaporKhususAllowedStudent('SIS-0072')).toBe(true);
		expect(isRaporKhususAllowedStudent('SIS-0001')).toBe(false);
		expect(isRaporKhususAllowedStudent('')).toBe(false);
		expect(isRaporKhususAllowedStudent(null)).toBe(false);
	});

	test('getRaporKhususStatus aktif sebelum tenggat dan nonaktif setelah kedaluwarsa', () => {
		const active = getRaporKhususStatus(new Date('2026-12-17T10:00:00+07:00'));
		expect(active.isActive).toBe(true);
		expect(active.remainingDays).toBeGreaterThan(0);

		const expired = getRaporKhususStatus(new Date('2027-01-01T00:05:00+07:00'));
		expect(expired.isActive).toBe(false);
		expect(expired.remainingDays).toBe(0);
	});

	test('buildRaporKhususPrintBundle menyusun nilai mapel, capaian, ekskul KHOT + Pramuka, dan ketidakhadiran', () => {
		const bundle = buildRaporKhususPrintBundle({
			studentEntry: {
				siswa: {
					id: 'SIS-179299014456144',
					nama_lengkap: 'Nadhif Asyamarakhondi',
					nis: '00009',
					nisn: '0130000009',
					kelas: 'VII.B',
				},
				kelas: {
					id: 'KLS-VII-B',
					nama_kelas: 'VII.B',
					wali_nama: 'Mochammad Tajuddin, S.Ag',
					wali_nip: '-',
				},
				mapels: [
					{
						id: 'MP-MTK',
						mapel: 'Matematika',
						nama_resmi: 'Matematika',
						kelompok: 'A',
						nilai_akhir: 90,
						deskripsi_tertinggi: 'Menunjukkan penguasaan yang sangat baik dalam operasi bilangan.',
						deskripsi_terendah: '',
					},
				],
				ekskul_mapels: [
					{
						id: 'MP-KHOT',
						mapel: 'KHOT',
						nama_resmi: 'Khat / Kaligrafi',
						nilai_akhir: 86,
						deskripsi_tertinggi: 'Menulis khat dengan sangat rapi.',
					},
				],
				ekstrakurikuler: [
					{
						nama_ekskul: 'Pramuka',
						predikat: 'Baik',
						keterangan: 'Aktif mengikuti latihan mingguan.',
					},
				],
				ketidakhadiran: {
					sakit: 1,
					izin: 0,
					tanpa_keterangan: 0,
					catatan_wali_kelas: 'Pertahankan semangat belajar.',
				},
			},
			semester: 1,
			tahunAjaran: '2026/2027',
		});

		expect(bundle.siswa.nama_lengkap).toBe('Nadhif Asyamarakhondi');
		expect(bundle.mapel_scores).toHaveLength(1);
		expect(bundle.mapel_scores[0].nilai).toBe(90);
		expect(bundle.ekstrakurikuler.some((e) => e.nama_ekskul === 'Pramuka')).toBe(true);
		expect(bundle.ekstrakurikuler.some((e) => e.nama_ekskul.toLowerCase().includes('khat') || e.nama_ekskul.toLowerCase().includes('khot'))).toBe(true);
		expect(bundle.ketidakhadiran.sakit).toBe(1);
		expect(bundle.ketidakhadiran.catatan_wali_kelas).toBe('Pertahankan semangat belajar.');
	});

	test('src/proxy.js mengizinkan akses /rapor-khusus dan /api/rapor-khusus tanpa login serta membersihkan header spoofing', async () => {
		const pageRes = await proxy(
			makeMockRequest({
				url: 'http://localhost:3000/rapor-khusus',
				method: 'GET',
				headers: { 'x-user-role': 'Admin', 'x-user-id': 'SPOOF' },
			})
		);
		expect(pageRes.status).toBe(200);
		expect(pageRes.redirectUrl).toBeUndefined();
		expect(pageRes.requestHeaders.has('x-user-role')).toBe(false);
		expect(pageRes.requestHeaders.has('x-user-id')).toBe(false);

		const apiRes = await proxy(
			makeMockRequest({
				url: 'http://localhost:3000/api/rapor-khusus',
				method: 'POST',
			})
		);
		expect(apiRes.status).toBe(200);
	});

	test('POST /api/rapor-khusus menolak siswa_id di luar whitelist dengan 403', async () => {
		const res = await POST(
			makeMockRequest({
				url: 'http://localhost:3000/api/rapor-khusus',
				method: 'POST',
				body: {
					action: 'save_biodata',
					siswa_id: 'SIS-LAIN-9999',
					biodata: { nama_lengkap: 'Hacker' },
				},
			})
		);
		expect(res.status).toBe(403);
	});
});
