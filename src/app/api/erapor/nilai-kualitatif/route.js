import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { supabaseAdmin } from '@/utils/supabase/admin';
import {
	extractTingkat,
	checkClassLock,
	getKKTPForMapel,
	fetchSiswaSafe,
	syncEkskulFromKualitatif,
} from '@/utils/erapor';
import {
	EDIT_PRIVILEGED_ROLES,
	getERaporAuth,
	PRIVILEGED_ROLES,
	requireERaporRole,
	requireERaporWriteAccess,
	verifyTeacherMapelKelasAccess,
} from '@/lib/eraporAuth';

export async function GET(request) {
	try {
		const supabase = supabaseAdmin || (await createClient());
		const auth = await getERaporAuth(request, supabase);
		const authError = requireERaporRole(auth);
		if (authError) return authError;

		const { searchParams } = new URL(request.url);
		const kelasId = searchParams.get('kelas_id');
		const mapelId = searchParams.get('mapel_id');
		const semester = parseInt(searchParams.get('semester') || '1', 10);
		const tahunAjaran = searchParams.get('tahun_ajaran');

		if (!kelasId || !mapelId) {
			return NextResponse.json({ error: 'kelas_id dan mapel_id wajib disertakan' }, { status: 400 });
		}

		// 1. Ambil detail kelas & mapel
		const [{ data: kelasData, error: kelasErr }, { data: mapelData, error: mapelErr }] = await Promise.all([
			supabase.from('kelas').select('id, nama_kelas').eq('id', kelasId).single(),
			supabase.from('mapel').select('id, mapel, nama_resmi').eq('id', mapelId).single(),
		]);
		if (kelasErr) throw kelasErr;
		if (mapelErr) throw mapelErr;

		// Validasi otorisasi Guru
		const mapelNames = [mapelData.mapel, mapelData.nama_resmi].filter(Boolean);
		const isAllowed = await verifyTeacherMapelKelasAccess(supabase, {
			userId: auth.userId,
			role: auth.role,
			kelasNama: kelasData.nama_kelas,
			mapelNames,
			tahunAjar: tahunAjaran,
			semester,
		});
		if (!isAllowed) {
			return NextResponse.json(
				{ error: `Akses Ditolak: Anda tidak ditugaskan mengajar ${mapelData.mapel} di kelas ${kelasData.nama_kelas}.` },
				{ status: 403 }
			);
		}

		const tingkat = extractTingkat(kelasData.nama_kelas);

		// 3. Ambil seluruh siswa aktif
		const { data: siswaList, error: siswaErr } = await fetchSiswaSafe(supabase, {
			kelasNama: kelasData.nama_kelas,
			columns: ['id', 'nis', 'nisn', 'nama_lengkap'],
		});
		if (siswaErr) throw siswaErr;

		// 4. Ambil Tujuan Pembelajaran (TP) untuk mapel dan tingkat ini (mendukung TP Kurikulum & tim guru mapel)
		const { data: tpList, error: tpErr } = await supabase
			.from('rapor_tp')
			.select('id, kode_tp, deskripsi, tingkat')
			.eq('mapel_id', mapelId)
			.eq('tingkat', tingkat)
			.order('created_at', { ascending: true });
		if (tpErr) throw tpErr;

		const siswaIds = (siswaList || []).map((s) => s.id);
		const tpIds = (tpList || []).map((tp) => tp.id);

		// 5. Ambil nilai TP yang sudah pernah diinput (skala 1-4)
		let existingNilaiTp = [];
		if (siswaIds.length > 0 && tpIds.length > 0 && tahunAjaran) {
			const { data: ntpData } = await supabase
				.from('rapor_nilai_tp')
				.select('*')
				.in('siswa_id', siswaIds)
				.in('tp_id', tpIds)
				.eq('semester', semester)
				.eq('tahun_ajaran', tahunAjaran);
			existingNilaiTp = ntpData || [];
		}

		// 6. Ambil deskripsi tertinggi dan terendah yang tersimpan
		let existingDeskripsi = [];
		if (siswaIds.length > 0 && tahunAjaran) {
			const { data: descData } = await supabase
				.from('rapor_nilai_kualitatif')
				.select('*')
				.eq('kelas_id', kelasId)
				.eq('mapel_id', mapelId)
				.eq('semester', semester)
				.eq('tahun_ajaran', tahunAjaran);
			existingDeskripsi = descData || [];
		}

		// 7. Ambil nilai kuantitatif (nilai_akhir rapor)
		const kuantitatifMap = {};
		if (siswaIds.length > 0 && tahunAjaran) {
			const { data: kuantitatifData } = await supabase
				.from('rapor_nilai_kuantitatif')
				.select('siswa_id, nilai_akhir')
				.eq('kelas_id', kelasId)
				.eq('mapel_id', mapelId)
				.eq('semester', semester)
				.eq('tahun_ajaran', tahunAjaran);

			(kuantitatifData || []).forEach((k) => {
				kuantitatifMap[k.siswa_id] = k.nilai_akhir;
			});
		}

		const { kkm } = await getKKTPForMapel(supabase, {
			mapelId,
			namaKelas: kelasData?.nama_kelas,
			tahunAjaran,
			semester,
		});

		const descMap = {};
		existingDeskripsi.forEach((d) => {
			descMap[d.siswa_id] = {
				deskripsi_tertinggi: d.deskripsi_tertinggi || '',
				deskripsi_terendah: d.deskripsi_terendah || '',
			};
		});

		const tpScoreMap = {};
		existingNilaiTp.forEach((ntp) => {
			if (!tpScoreMap[ntp.siswa_id]) tpScoreMap[ntp.siswa_id] = {};
			tpScoreMap[ntp.siswa_id][ntp.tp_id] = ntp.nilai;
		});

		const studentResults = (siswaList || []).map((s) => ({
			siswa_id: s.id,
			nis: s.nis,
			nisn: s.nisn,
			nama_lengkap: s.nama_lengkap,
			nilai_kuantitatif: kuantitatifMap[s.id] !== undefined ? kuantitatifMap[s.id] : null,
			tp_scores: tpScoreMap[s.id] || {},
			deskripsi_tertinggi: descMap[s.id]?.deskripsi_tertinggi || '',
			deskripsi_terendah: descMap[s.id]?.deskripsi_terendah || '',
		}));

		const lockInfo = await checkClassLock(supabase, { kelasId, tahunAjaran, semester });

		return NextResponse.json({
			kelas: kelasData,
			mapel: mapelData,
			tingkat,
			kkm,
			is_locked: lockInfo.isLocked,
			is_locked_global: lockInfo.isGlobal,
			locked_by_name: lockInfo.lockedByName,
			tujuan_pembelajaran: tpList || [],
			students: studentResults,
		});
	} catch (error) {
		console.error('Error GET rapor_nilai_kualitatif:', error);
		return NextResponse.json({ error: error.message }, { status: 500 });
	}
}

export async function POST(request) {
	try {
		const supabase = supabaseAdmin || (await createClient());
		const auth = await getERaporAuth(request, supabase);
		const authError = requireERaporWriteAccess(auth);
		if (authError) return authError;

		const body = await request.json();
		const { kelas_id, mapel_id, semester, tahun_ajaran, payload } = body;

		if (!kelas_id || !mapel_id || !tahun_ajaran || !Array.isArray(payload)) {
			return NextResponse.json({ error: 'Data payload tidak lengkap' }, { status: 400 });
		}

		// Cek apakah rombel terkunci
		const lockInfo = await checkClassLock(supabase, {
			kelasId: kelas_id,
			tahunAjaran: tahun_ajaran,
			semester,
		});
		if (lockInfo.isLocked && !EDIT_PRIVILEGED_ROLES.has(auth.role)) {
			return NextResponse.json(
				{
					error: `Akses Ditolak: Rombel ini telah dikunci (${lockInfo.lockedByName}). Nilai rapor tidak dapat diubah lagi. Hubungi Wali Kelas atau Kurikulum untuk membuka kunci.`,
				},
				{ status: 403 }
			);
		}

		const [{ data: kelasData }, { data: mapelData }] = await Promise.all([
			supabase.from('kelas').select('id, nama_kelas').eq('id', kelas_id).maybeSingle(),
			supabase.from('mapel').select('id, mapel, nama_resmi').eq('id', mapel_id).maybeSingle(),
		]);

		if (!kelasData || !mapelData) {
			return NextResponse.json({ error: 'Data kelas atau mapel tidak valid.' }, { status: 400 });
		}

		// Validasi otorisasi Guru (Kepala Sekolah bersifat hanya-baca)
		if (!EDIT_PRIVILEGED_ROLES.has(auth.role)) {
			const mapelNames = [mapelData.mapel, mapelData.nama_resmi].filter(Boolean);
			const isAllowed = await verifyTeacherMapelKelasAccess(supabase, {
				userId: auth.userId,
				role: auth.role,
				kelasNama: kelasData.nama_kelas,
				mapelNames,
				tahunAjar: tahun_ajaran,
				semester,
				forWrite: true,
			});

			if (!isAllowed) {
				return NextResponse.json(
					{ error: `Akses Ditolak: Anda tidak ditugaskan mengajar ${mapelData.mapel} di kelas ${kelasData.nama_kelas}.` },
					{ status: 403 }
				);
			}
		}

		const tingkat = extractTingkat(kelasData.nama_kelas);
		const semNum = parseInt(semester, 10) || 1;

		// Bersihkan skor TP siswa yang dikosongkan pada mapel & tingkat terkait
		const clearedSiswaIds = payload
			.filter((item) => {
				const scores = Object.values(item.tp_scores || {}).filter((v) => v !== '' && v !== null && !isNaN(v));
				return scores.length === 0;
			})
			.map((item) => item.siswa_id);

		if (clearedSiswaIds.length > 0) {
			const { data: tpList } = await supabase
				.from('rapor_tp')
				.select('id')
				.eq('mapel_id', mapel_id)
				.eq('tingkat', tingkat);

			const tpIds = (tpList || []).map((t) => t.id);
			if (tpIds.length > 0) {
				await supabase
					.from('rapor_nilai_tp')
					.delete()
					.in('siswa_id', clearedSiswaIds)
					.in('tp_id', tpIds)
					.eq('semester', semNum)
					.eq('tahun_ajaran', tahun_ajaran);
			}
		}

		// Selalu hapus baris deskripsi yang dikosongkan meskipun skor TP siswa belum kosong
		const emptyDescIds = payload
			.filter((item) => !String(item.deskripsi_tertinggi || '').trim() && !String(item.deskripsi_terendah || '').trim())
			.map((item) => item.siswa_id)
			.filter(Boolean);

		if (emptyDescIds.length > 0) {
			await supabase
				.from('rapor_nilai_kualitatif')
				.delete()
				.eq('kelas_id', kelas_id)
				.eq('mapel_id', mapel_id)
				.eq('semester', semNum)
				.eq('tahun_ajaran', tahun_ajaran)
				.in('siswa_id', emptyDescIds);
		}

		const rowsTp = [];
		const rowsKualitatif = [];

		payload.forEach((item) => {
			const { siswa_id, tp_scores = {}, deskripsi_tertinggi, deskripsi_terendah } = item;

			Object.entries(tp_scores).forEach(([tp_id, score]) => {
				if (score !== '' && score !== null && !isNaN(score)) {
					rowsTp.push({
						siswa_id,
						tp_id,
						semester: semNum,
						tahun_ajaran,
						nilai: parseInt(score, 10),
						updated_at: new Date().toISOString(),
					});
				}
			});

			const cleanTertinggi = String(deskripsi_tertinggi || '').trim();
			const cleanTerendah = String(deskripsi_terendah || '').trim();
			if (cleanTertinggi || cleanTerendah) {
				rowsKualitatif.push({
					siswa_id,
					kelas_id,
					mapel_id,
					semester: semNum,
					tahun_ajaran,
					deskripsi_tertinggi: cleanTertinggi,
					deskripsi_terendah: cleanTerendah,
					updated_at: new Date().toISOString(),
				});
			}
		});

		if (rowsTp.length > 0) {
			const { error: errTp } = await supabase.from('rapor_nilai_tp').upsert(rowsTp, {
				onConflict: 'siswa_id,tp_id,semester,tahun_ajaran',
			});
			if (errTp) throw errTp;
		}

		if (rowsKualitatif.length > 0) {
			const { error: errKual } = await supabase.from('rapor_nilai_kualitatif').upsert(rowsKualitatif, {
				onConflict: 'siswa_id,mapel_id,kelas_id,semester,tahun_ajaran',
			});
			if (errKual) throw errKual;
		}

		// Sinkronkan narasi ke tabel rapor_ekstrakurikuler menggunakan kolom resmi nama_ekskul
		await syncEkskulFromKualitatif(supabase, {
			kelasId: kelas_id,
			mapelId: mapel_id,
			semester: semNum,
			tahunAjaran: tahun_ajaran,
			items: payload,
		});

		return NextResponse.json({
			success: true,
			message: 'Capaian kompetensi kualitatif berhasil disimpan',
		});
	} catch (error) {
		console.error('Error POST rapor_nilai_kualitatif:', error);
		return NextResponse.json({ error: error.message }, { status: 500 });
	}
}
