import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { supabaseAdmin } from '@/utils/supabase/admin';
import { EDIT_PRIVILEGED_ROLES, getERaporAuth, getWaliClassesForUser, PRIVILEGED_ROLES } from '@/lib/eraporAuth';
import { fetchPeriodKbmAndJadwal } from '@/lib/eraporServerUtils';

const generateId = () => Math.random().toString(36).substr(2, 9);

async function requireKelasManageAuth(request, actionLabel = 'mengelola kelas') {
	const db = supabaseAdmin || (await createClient());
	const auth = await getERaporAuth(request, db);
	if (!auth?.userId || !auth?.role) {
		return {
			error: NextResponse.json({ error: 'Unauthorized: Sesi login tidak valid.' }, { status: 401 }),
		};
	}
	if (!EDIT_PRIVILEGED_ROLES.has(auth.role)) {
		return {
			error: NextResponse.json(
				{ error: `Akses Ditolak: Hanya Administrator dan Kurikulum yang berwenang ${actionLabel}.` },
				{ status: 403 }
			),
		};
	}
	return { auth, db };
}

// 1. GET: Ambil semua data kelas
export async function GET(request) {
	try {
		const db = supabaseAdmin || (await createClient());
		const auth = await getERaporAuth(request, db);
		const isAuthenticated = Boolean(auth?.userId && auth?.role);
		const role = auth?.role || null;
		const userId = auth?.userId || null;

		const { searchParams } = new URL(request.url);
		const showAll = searchParams.get('all') === 'true';
		const onlyKbm = searchParams.get('only_kbm') === 'true';
		const onlyWali = searchParams.get('only_wali') === 'true';
		const mapelParam = searchParams.get('mapel');
		const tahunAjarParam = searchParams.get('tahun_ajaran') || searchParams.get('tahun_ajar') || '';
		const semesterParam = searchParams.get('semester') ? parseInt(searchParams.get('semester'), 10) : null;

		let allowedClasses = null;

		if (!isAuthenticated) {
			// Akses publik tanpa login hanya untuk daftar nama kelas di portal tugas (/soal?all=true)
			allowedClasses = showAll ? null : [];
		} else if (showAll || PRIVILEGED_ROLES.has(role) || role === 'Kesiswaan') {
			allowedClasses = null; // Ambil semua
		} else if ((role === 'Guru' || role === 'Wali Kelas') && userId) {
			if (onlyWali) {
				// Khusus menu Wali Kelas ERapor (Presensi, Ekskul, Leger, Cetak):
				// HANYA kelas binaan tempat guru bertindak sebagai WALI KELAS
				const waliClasses = await getWaliClassesForUser(db, { userId, userName: auth.userName });
				allowedClasses = waliClasses.map((k) => k.nama_kelas).filter(Boolean);
			} else if (onlyKbm) {
				// Khusus KBM/ERapor: Hanya kelas tempat guru mengajar sesuai periode (gabungan guru_kbm & jadwal)
				const { kbmRows, jadwalRows } = await fetchPeriodKbmAndJadwal(db, {
					tahunAjar: tahunAjarParam,
					semester: semesterParam,
					userId,
					mapel: mapelParam || '',
					selectFields: 'kelas, mapel, tahun_ajar, semester',
				});
				const combined = [...kbmRows, ...jadwalRows];
				allowedClasses = [...new Set(combined.map((r) => r.kelas).filter(Boolean))];
			} else {
				const [periodData, waliClasses] = await Promise.all([
					fetchPeriodKbmAndJadwal(db, {
						tahunAjar: tahunAjarParam,
						semester: semesterParam,
						userId,
						mapel: mapelParam || '',
						selectFields: 'kelas, tahun_ajar, semester',
					}),
					mapelParam ? Promise.resolve([]) : getWaliClassesForUser(db, { userId, userName: auth.userName }),
				]);

				const kbmClasses = [...periodData.kbmRows, ...periodData.jadwalRows].map((r) => r.kelas).filter(Boolean);
				const waliClassNames = (waliClasses || []).map((r) => r.nama_kelas).filter(Boolean);
				allowedClasses = [...new Set([...kbmClasses, ...waliClassNames])];
			}
		} else {
			allowedClasses = []; // Guest / unauthorized
		}

		let query = db
			.from('kelas')
			.select(`
				id,
				nama_kelas,
				id_wali_kelas,
				users!kelas_id_wali_kelas_fkey(nama_lengkap)
			`)
			.order('nama_kelas', { ascending: true });

		if (allowedClasses !== null) {
			if (allowedClasses.length === 0) {
				return NextResponse.json([]); // No classes allowed
			}
			query = query.in('nama_kelas', allowedClasses);
		}

		const { data, error } = await query;
		if (error) {
			console.error('Error fetching classes:', error);
			return NextResponse.json({ error: error.message }, { status: 500 });
		}

		const formattedData = (data || []).map((item) => {
			if (!isAuthenticated) {
				return {
					id: item.id,
					kelas: item.nama_kelas,
					nama_kelas: item.nama_kelas,
				};
			}
			return {
				id: item.id,
				kelas: item.nama_kelas,
				nama_kelas: item.nama_kelas,
				id_wali_kelas: item.id_wali_kelas,
				wali_kelas: item.users ? item.users.nama_lengkap : 'Belum ditentukan',
			};
		});

		return NextResponse.json(formattedData);
	} catch (error) {
		console.error('Error in GET /api/kelas:', error);
		return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
	}
}

// 2. POST: Tambah kelas baru
export async function POST(request) {
	try {
		const { error: authErr, db } = await requireKelasManageAuth(request, 'menambah kelas');
		if (authErr) return authErr;

		const body = await request.json();
		const { nama_kelas, id_wali_kelas } = body;

		if (!nama_kelas) {
			return NextResponse.json({ error: 'Nama kelas wajib diisi' }, { status: 400 });
		}

		const newKelas = {
			id: `KLS-${generateId().toUpperCase()}`,
			nama_kelas,
			id_wali_kelas: id_wali_kelas || null,
			created_at: new Date().toISOString(),
		};

		const { data, error } = await db.from('kelas').insert([newKelas]).select();
		if (error) throw error;

		return NextResponse.json(data[0], { status: 201 });
	} catch (error) {
		console.error('Error in POST /api/kelas:', error);
		return NextResponse.json({ error: error.message }, { status: 500 });
	}
}

// 3. PUT: Update data kelas
export async function PUT(request) {
	try {
		const { error: authErr, db } = await requireKelasManageAuth(request, 'mengubah kelas');
		if (authErr) return authErr;

		const body = await request.json();
		const { id, nama_kelas, id_wali_kelas } = body;

		if (!id) {
			return NextResponse.json({ error: 'ID Kelas wajib diisi' }, { status: 400 });
		}

		const updateData = {};
		if (nama_kelas !== undefined) updateData.nama_kelas = nama_kelas;
		if (id_wali_kelas !== undefined) updateData.id_wali_kelas = id_wali_kelas;

		const { data, error } = await db
			.from('kelas')
			.update(updateData)
			.eq('id', id)
			.select();

		if (error) throw error;
		return NextResponse.json(data[0]);
	} catch (error) {
		console.error('Error in PUT /api/kelas:', error);
		return NextResponse.json({ error: error.message }, { status: 500 });
	}
}

// 4. DELETE: Hapus kelas
export async function DELETE(request) {
	try {
		const { error: authErr, db } = await requireKelasManageAuth(request, 'menghapus kelas');
		if (authErr) return authErr;

		const { searchParams } = new URL(request.url);
		const id = searchParams.get('id');

		if (!id) {
			return NextResponse.json({ error: 'ID Kelas wajib disertakan' }, { status: 400 });
		}

		const { error } = await db.from('kelas').delete().eq('id', id);
		if (error) throw error;

		return NextResponse.json({ message: 'Kelas berhasil dihapus' });
	} catch (error) {
		console.error('Error in DELETE /api/kelas:', error);
		return NextResponse.json({ error: error.message }, { status: 500 });
	}
}
