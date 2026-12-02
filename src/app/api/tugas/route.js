import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { clampScore, isValidScore } from '@/lib/penilaianUtils';
import { verifyGuruTaskPermission } from '@/lib/penilaianClient';

function generateId() {
	return 'TGS-' + Math.random().toString(36).substring(2, 11);
}

export async function POST(req) {
	try {
		const body = await req.json();
		const { judul, mapel, kelas, tanggal, nilai, tahun_ajar, semester, type, deskripsi } = body;

		if (!judul || !mapel || !kelas || !tanggal) {
			return NextResponse.json({ error: 'Data tidak lengkap' }, { status: 400 });
		}

		const role = req.headers.get('x-user-role');
		if (role === 'Kepala Sekolah') {
			return NextResponse.json({ error: 'Akses Ditolak: Kepala Sekolah hanya memiliki hak akses pantau (read-only).' }, { status: 403 });
		}
		const userId = req.headers.get('x-user-id');
		const supabase = await createClient();

		if (role === 'Guru' && userId) {
			const isAllowed = await verifyGuruTaskPermission(supabase, userId, kelas, mapel);
			if (!isAllowed) {
				return NextResponse.json({ error: 'Akses Ditolak: Anda di luar yurisdiksi kelas ini.' }, { status: 403 });
			}
		}

		const tugasId = generateId();
		
		// 1. Insert header to nilai_tugas
		const { error: tugasError } = await supabase.from('nilai_tugas').insert({
			tugas_id: tugasId,
			guru_id: userId || null,
			kategori: judul,
			type: type || '',
			deskripsi: deskripsi || '',
			kelas,
			mapel,
			tanggal,
			tahun_ajar: tahun_ajar || '2026/2027',
			semester: semester ? parseInt(semester, 10) : 1,
		});

		if (tugasError) throw tugasError;

		// 2. Format students and insert to nilai_siswa (hanya siswa aktif; nilai 0 tetap sah)
		const data_nilai = [];
		if (nilai && Array.isArray(nilai)) {
			const validItems = nilai.filter((n) => isValidScore(n.nilai));
			const siswaIds = validItems.map((n) => n.siswa_id);
			
			if (siswaIds.length > 0) {
				const { data: siswaData } = await supabase
					.from('siswa')
					.select('id, nama_lengkap, status')
					.in('id', siswaIds);
				const activeSiswaMap = new Map(
					(siswaData || [])
						.filter((s) => !s.status || s.status === 'Aktif')
						.map((s) => [s.id, s.nama_lengkap])
				);

				for (const item of validItems) {
					if (activeSiswaMap.has(item.siswa_id)) {
						data_nilai.push({
							tugas_id: tugasId,
							siswa_id: item.siswa_id,
							nama_siswa: activeSiswaMap.get(item.siswa_id),
							nilai: clampScore(Number(item.nilai), 0, 100),
						});
					}
				}
			}
		}

		if (data_nilai.length > 0) {
			const { error: nilaiError } = await supabase.from('nilai_siswa').insert(data_nilai);
			if (nilaiError) {
				await supabase.from('nilai_tugas').delete().eq('tugas_id', tugasId);
				throw nilaiError;
			}
		}

		return NextResponse.json(
			{
				success: true,
				message: 'Tugas berhasil disimpan',
				count: data_nilai.length,
				tugasId: tugasId,
			},
			{ status: 201 },
		);
	} catch (error) {
		console.error('❌ Error saving tugas:', error);
		return NextResponse.json({ error: 'Gagal menyimpan tugas', details: error.message }, { status: 500 });
	}
}

export async function GET(req) {
	try {
		const { searchParams } = new URL(req.url);
		const kelas = searchParams.get('kelas');
		const mapel = searchParams.get('mapel');
		const tugasId = searchParams.get('tugasId');
		const tahunAjar = searchParams.get('tahun_ajar');
		const semester = searchParams.get('semester');

		const role = req.headers.get('x-user-role');
		const userId = req.headers.get('x-user-id');
		const supabase = await createClient();

		let query = supabase.from('nilai_siswa').select(`
			id,
			tugas_id,
			siswa_id,
			nama_siswa,
			nilai,
			nilai_tugas!inner (
				guru_id,
				kategori,
				type,
				deskripsi,
				kelas,
				mapel,
				tanggal,
				tahun_ajar,
				semester
			)
		`);

		if (tugasId) query = query.eq('tugas_id', tugasId);
		if (kelas) query = query.eq('nilai_tugas.kelas', kelas);
		if (mapel) query = query.eq('nilai_tugas.mapel', mapel);
		if (tahunAjar) query = query.eq('nilai_tugas.tahun_ajar', tahunAjar);
		if (semester) query = query.eq('nilai_tugas.semester', parseInt(semester, 10));
		
		if (role === 'Guru' && userId) {
			let isClassMapelAuthorized = false;
			if (kelas && mapel) {
				isClassMapelAuthorized = await verifyGuruTaskPermission(supabase, userId, kelas, mapel);
				if (!isClassMapelAuthorized) {
					const { data: kelasRow } = await supabase
						.from('kelas')
						.select('id, id_wali_kelas')
						.eq('nama_kelas', kelas)
						.maybeSingle();
					if (kelasRow?.id_wali_kelas === userId) {
						isClassMapelAuthorized = true;
					}
				}
			}
			if (!isClassMapelAuthorized) {
				query = query.eq('nilai_tugas.guru_id', userId);
			}
		}

		const { data: rawData, error } = await query;
		if (error) throw error;

		const formattedTugas = (rawData || []).map(row => ({
			id: row.id + '_' + row.siswa_id,
			guru_id: row.nilai_tugas.guru_id || '',
			siswa_id: row.siswa_id,
			nama_siswa: row.nama_siswa,
			kelas: row.nilai_tugas.kelas,
			mapel: row.nilai_tugas.mapel,
			kategori: row.nilai_tugas.kategori,
			type: row.nilai_tugas.type || '',
			deskripsi: row.nilai_tugas.deskripsi || '',
			nilai: row.nilai,
			tanggal: row.nilai_tugas.tanggal,
			tugas_id: row.tugas_id,
		}));

		return NextResponse.json(formattedTugas, { status: 200 });
	} catch (error) {
		console.error('❌ Error fetching tugas:', error);
		return NextResponse.json({ error: 'Gagal mengambil data tugas', details: error.message }, { status: 500 });
	}
}

export async function PUT(req) {
	try {
		const body = await req.json();
		const { tugasId, judul, kelas, mapel, tanggal, nilai } = body;

		if (!tugasId || !judul || !kelas || !mapel || !tanggal) {
			return NextResponse.json({ error: 'Data tidak lengkap' }, { status: 400 });
		}

		const role = req.headers.get('x-user-role');
		if (role === 'Kepala Sekolah') {
			return NextResponse.json({ error: 'Akses Ditolak: Kepala Sekolah hanya memiliki hak akses pantau (read-only).' }, { status: 403 });
		}
		const userId = req.headers.get('x-user-id');
		const supabase = await createClient();

		const { data: existingTugas, error: fetchError } = await supabase
			.from('nilai_tugas')
			.select('guru_id')
			.eq('tugas_id', tugasId)
			.single();

		if (fetchError || !existingTugas) {
			return NextResponse.json({ error: 'Tugas tidak ditemukan' }, { status: 404 });
		}

		if (role === 'Guru' && userId) {
			if (existingTugas.guru_id && existingTugas.guru_id !== userId) {
				return NextResponse.json({ error: 'Akses Ditolak: Anda mencoba menyunting Tugas buatan kolega.' }, { status: 403 });
			}
			
			const isAllowed = await verifyGuruTaskPermission(supabase, userId, kelas, mapel);
			if (!isAllowed) {
				return NextResponse.json({ error: 'Akses Ditolak: Modifikasi tugas di luar yurisdiksi kelas ini dilarang.' }, { status: 403 });
			}
		}

		const updates = { kategori: judul, tanggal: tanggal };
		const { error: updateError } = await supabase.from('nilai_tugas').update(updates).eq('tugas_id', tugasId);
		if (updateError) throw updateError;

		if (nilai && Array.isArray(nilai)) {
			const { data: existingGrades } = await supabase.from('nilai_siswa').select('siswa_id').eq('tugas_id', tugasId);
			const existingIds = new Set((existingGrades || []).map(g => g.siswa_id));
			
			const siswaIdsToUpdate = nilai.filter((n) => isValidScore(n.nilai)).map((n) => n.siswa_id);
			
			const newSiswaIds = siswaIdsToUpdate.filter(id => !existingIds.has(id));
			let siswaMap = new Map();
			if (newSiswaIds.length > 0) {
				const { data: siswaData } = await supabase.from('siswa').select('id, nama_lengkap').in('id', newSiswaIds);
				siswaMap = new Map((siswaData || []).map(s => [s.id, s.nama_lengkap]));
			}

			let updateCount = 0;
			let insertCount = 0;

			for (const item of nilai) {
				const hasValidScore = isValidScore(item.nilai);
				
				if (hasValidScore) {
					const numericNilai = clampScore(Number(item.nilai), 0, 100);
					if (existingIds.has(item.siswa_id)) {
						await supabase.from('nilai_siswa').update({ nilai: numericNilai }).eq('tugas_id', tugasId).eq('siswa_id', item.siswa_id);
						updateCount++;
					} else if (siswaMap.has(item.siswa_id)) {
						await supabase.from('nilai_siswa').insert({
							tugas_id: tugasId,
							siswa_id: item.siswa_id,
							nama_siswa: siswaMap.get(item.siswa_id),
							nilai: numericNilai
						});
						insertCount++;
					}
				} else {
					if (existingIds.has(item.siswa_id)) {
						await supabase.from('nilai_siswa').delete().eq('tugas_id', tugasId).eq('siswa_id', item.siswa_id);
					}
				}
			}

			return NextResponse.json({
				success: true,
				message: 'Nilai berhasil diperbarui',
				updated: updateCount,
				inserted: insertCount,
				total: updateCount + insertCount,
			}, { status: 200 });
		}

		return NextResponse.json({ success: true, message: 'Nilai berhasil diperbarui' }, { status: 200 });
	} catch (error) {
		console.error('❌ Error updating tugas:', error);
		return NextResponse.json({ error: 'Gagal memperbarui nilai', details: error.message }, { status: 500 });
	}
}

export async function DELETE(req) {
	try {
		const { searchParams } = new URL(req.url);
		const tugasId = searchParams.get('tugasId');

		if (!tugasId) return NextResponse.json({ error: 'tugasId tidak ditemukan' }, { status: 400 });

		const role = req.headers.get('x-user-role');
		if (role === 'Kepala Sekolah') {
			return NextResponse.json({ error: 'Akses Ditolak: Kepala Sekolah hanya memiliki hak akses pantau (read-only).' }, { status: 403 });
		}
		const userId = req.headers.get('x-user-id');
		const supabase = await createClient();

		const { data: existingTugas, error: fetchError } = await supabase
			.from('nilai_tugas')
			.select('guru_id, kelas, mapel')
			.eq('tugas_id', tugasId)
			.single();

		if (fetchError || !existingTugas) {
			return NextResponse.json({ error: 'Tugas tidak ditemukan' }, { status: 404 });
		}

		if (role === 'Guru' && userId) {
			if (existingTugas.guru_id && existingTugas.guru_id !== userId) {
				return NextResponse.json({ error: 'Akses Ditolak: Dilarang menghapus riwayat penilaian kepunyaan rekan Guru Anda.' }, { status: 403 });
			}
			
			const isAllowed = await verifyGuruTaskPermission(supabase, userId, existingTugas.kelas, existingTugas.mapel);
			if (!isAllowed) {
				return NextResponse.json({ error: 'Akses Ditolak: Anda tidak berhak menghapus tugas dari kelas eksternal.' }, { status: 403 });
			}
		}

		const { error: deleteError } = await supabase.from('nilai_tugas').delete().eq('tugas_id', tugasId);
		if (deleteError) throw deleteError;

		return NextResponse.json({ success: true, message: 'Tugas berhasil dihapus' }, { status: 200 });
	} catch (error) {
		console.error('❌ Error deleting tugas:', error);
		return NextResponse.json({ error: 'Gagal menghapus tugas', details: error.message }, { status: 500 });
	}
}
