import { calcNilaiFromBenar, getActiveGradedStudentIds, getTaskDisplayTitle, isOnlineTaskId, isValidScore } from './penilaianUtils';

/**
 * Memverifikasi apakah guru berhak mengelola tugas pada kelas dan mapel tertentu
 * melalui tabel guru_kbm atau jadwal tanpa gagal akibat baris multi-periode.
 *
 * @param {object} supabase
 * @param {string} userId
 * @param {string} kelas
 * @param {string} mapel
 * @returns {Promise<boolean>}
 */
export async function verifyGuruTaskPermission(supabase, userId, kelas, mapel) {
	if (!userId || !kelas || !mapel) return false;
	const [kbmRes, jdwRes] = await Promise.all([
		supabase.from('guru_kbm').select('id_kbm').eq('id_user', userId).eq('kelas', kelas).eq('mapel', mapel).limit(1),
		supabase.from('jadwal').select('id').eq('id_user', userId).eq('kelas', kelas).eq('mapel', mapel).limit(1),
	]);
	return Boolean((kbmRes.data && kbmRes.data.length > 0) || (jdwRes.data && jdwRes.data.length > 0));
}

/**
 * Mengambil daftar tugas untuk sidebar lengkap dengan jumlah siswa aktif yang sudah memiliki nilai sah (termasuk 0).
 * Siswa yang sudah boyong / non-aktif dikecualikan agar pembilang tidak pernah melebihi total siswa aktif.
 * Untuk Tugas Online (`TGS-ONLINE-...`), judul diambil dari `deskripsi`.
 *
 * @param {object} supabase
 * @param {object} params
 * @returns {Promise<Array<object>>}
 */
export async function fetchTaskSidebarList(supabase, { kelas, mapel, tahunAjar, semester, role, userId, siswaList = [] }) {
	let query = supabase
		.from('nilai_tugas')
		.select('tugas_id, kategori, deskripsi, type, tanggal, kelas, mapel, guru_id')
		.eq('kelas', kelas)
		.eq('mapel', mapel);

	if (tahunAjar) query = query.eq('tahun_ajar', tahunAjar);
	if (semester !== undefined && semester !== null) query = query.eq('semester', semester);
	if (role === 'Guru' && userId) query = query.eq('guru_id', userId);

	const { data: tugasData } = await query;
	const list = tugasData || [];
	const tugasIds = list.map((t) => t.tugas_id);

	const activeStudentsInClass = (siswaList || []).filter(
		(s) => s.kelas === kelas && (!s.status || s.status === 'Aktif')
	);
	const activeStudentIds = new Set(activeStudentsInClass.map((s) => String(s.id)));
	const totalActive = activeStudentsInClass.length;
	const scoresByTugas = {};

	if (tugasIds.length > 0) {
		const { data: siswaData } = await supabase
			.from('nilai_siswa')
			.select('tugas_id, siswa_id, nilai')
			.in('tugas_id', tugasIds);
		if (siswaData) {
			siswaData.forEach((s) => {
				if (!scoresByTugas[s.tugas_id]) scoresByTugas[s.tugas_id] = [];
				scoresByTugas[s.tugas_id].push(s);
			});
		}
	}

	return list
		.map((t) => {
			const gradedActiveIds = getActiveGradedStudentIds(scoresByTugas[t.tugas_id] || [], activeStudentIds);
			return {
				tugas_id: t.tugas_id,
				judul: getTaskDisplayTitle(t),
				kategori: t.kategori,
				deskripsi: t.deskripsi || '',
				type: t.type || 'Formatif',
				isOnline: isOnlineTaskId(t.tugas_id),
				tanggal: t.tanggal,
				kelas: t.kelas,
				mapel: t.mapel,
				jumlahSiswaMengumpulkan: gradedActiveIds.size,
				totalSiswa: totalActive,
			};
		})
		.sort((a, b) => new Date(b.tanggal) - new Date(a.tanggal));
}

/**
 * Menghitung ulang skor pada tabel nilai_siswa berdasarkan jumlah_benar saat pengaturan soal/skala berubah.
 *
 * @param {object} supabase
 * @param {string} tugasId
 * @param {number|string} totalSoal
 * @param {number|string} skalaMaks
 * @param {string} pembulatan
 * @returns {Promise<number>}
 */
export async function recalculateTaskScoresFromJumlahBenar(supabase, tugasId, totalSoal, skalaMaks, pembulatan) {
	if (!tugasId) return 0;
	const { data: rows, error } = await supabase
		.from('nilai_siswa')
		.select('id, jumlah_benar')
		.eq('tugas_id', tugasId)
		.not('jumlah_benar', 'is', null);
	if (error || !rows || rows.length === 0) return 0;

	const updates = rows
		.filter((r) => isValidScore(r.jumlah_benar))
		.map((r) => {
			const newScore = calcNilaiFromBenar(r.jumlah_benar, totalSoal, skalaMaks, pembulatan);
			return supabase.from('nilai_siswa').update({ nilai: newScore }).eq('id', r.id);
		});

	await Promise.all(updates);
	return updates.length;
}

/**
 * Menghapus tugas beserta seluruh nilai siswanya melalui API server `/api/nilai`
 * dengan batas timeout agar antarmuka tidak terjebak loading berkepanjangan.
 *
 * @param {string} tugasId
 * @param {object} [options]
 * @param {number} [options.timeoutMs=20000]
 * @returns {Promise<object>}
 */
export async function deleteTugasById(tugasId, { timeoutMs = 20000 } = {}) {
	if (!tugasId) throw new Error('tugasId wajib diisi');
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const res = await fetch(`/api/nilai?tugasId=${encodeURIComponent(tugasId)}`, {
			method: 'DELETE',
			signal: controller.signal,
		});
		const data = await res.json().catch(() => ({}));
		if (!res.ok) {
			throw new Error(data.error || data.details || 'Gagal menghapus tugas');
		}
		return data;
	} catch (err) {
		if (err.name === 'AbortError') {
			throw new Error('Permintaan hapus terlalu lama (timeout). Periksa koneksi lalu coba lagi.');
		}
		throw err;
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Mengembalikan pasangan `{ role, userId }` dari cache state bila sudah tersedia,
 * atau mengambilnya dari sesi Supabase Auth jika belum tersimpan di state.
 *
 * @param {object} supabase
 * @param {string} [cachedRole='']
 * @param {string} [cachedUserId='']
 * @returns {Promise<{ role: string, userId: string }>}
 */
export async function resolveClientUserContext(supabase, cachedRole = '', cachedUserId = '') {
	if (cachedRole && cachedUserId) {
		return { role: cachedRole, userId: cachedUserId };
	}
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) return { role: cachedRole || '', userId: cachedUserId || '' };
	const { data: userData } = await supabase
		.from('users')
		.select('role, id_user')
		.eq('auth_id', user.id)
		.maybeSingle();
	return {
		role: userData?.role || cachedRole || '',
		userId: userData?.id_user || cachedUserId || '',
	};
}
