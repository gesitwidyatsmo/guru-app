import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { supabaseAdmin } from '@/utils/supabase/admin';
import {
	extractTingkat,
	extractTingkatRoman,
	DEFAULT_KKTP_BY_TINGKAT,
	syncEkskulFromKualitatif,
} from '@/utils/erapor';
import { getFaseForTingkat } from '@/lib/jenjangUtils';
import { resolveRaporCoverMinistry } from '@/lib/eraporPrintUtils';
import { resolveTitimangsaForPeriod } from '@/lib/raporTitimangsaUtils';
import {
	fetchPeriodKbmAndJadwal,
	isMissingColumnError,
	persistKuantitatifGrades,
} from '@/lib/eraporServerUtils';
import { getCachedProfilSekolah } from '@/lib/schoolBranding';
import { normalizeDateInput } from '@/lib/siswaDiterimaUtils';
import {
	getOfficialEkskulName,
	isEkskulApplicableForTingkat,
	isEkskulMapel,
	isKkaEkskul,
	isMatchingEkskulMapel,
	normalizeKkaConfig,
} from '@/lib/eraporEkskulUtils';
import {
	getRaporKhususStatus,
	isRaporKhususAllowedStudent,
	RAPOR_KHUSUS_ALLOWED_STUDENTS,
} from '@/lib/raporKhususConfig';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
	'Cache-Control': 'no-store, no-cache, must-revalidate',
};

const BIODATA_ALLOWED_FIELDS = [
	'nis',
	'nisn',
	'nik',
	'nama_lengkap',
	'jenis_kelamin',
	'tempat_lahir',
	'tanggal_lahir',
	'agama',
	'status_dalam_keluarga',
	'anak_ke',
	'jumlah_saudara',
	'sekolah_asal',
	'diterima_di_kelas',
	'diterima_pada_tanggal',
	'alamat',
	'rt',
	'rw',
	'dusun',
	'kelurahan',
	'kecamatan',
	'kode_pos',
	'jenis_tinggal',
	'no_hp',
	'nama_ayah',
	'pendidikan_ayah',
	'pekerjaan_ayah',
	'nama_ibu',
	'pendidikan_ibu',
	'pekerjaan_ibu',
	'alamat_orang_tua',
	'telepon_orang_tua',
	'nama_wali',
	'pendidikan_wali',
	'pekerjaan_wali',
	'alamat_wali',
	'telepon_wali',
];

async function updateSiswaWithLegacyMirror(db, siswaId, updates, rawBody = {}) {
	const mirrored = { ...updates };
	if ('no_hp' in mirrored && (mirrored.no_hp !== null || !rawBody?.telepon_siswa)) {
		mirrored.telepon_siswa = mirrored.no_hp;
	}
	if ('nama_wali' in mirrored && (mirrored.nama_wali !== null || !rawBody?.wali_siswa)) {
		mirrored.wali_siswa = mirrored.nama_wali;
	}

	let { data, error } = await db.from('siswa').update(mirrored).eq('id', siswaId).select('*');
	if (isMissingColumnError(error) && ('telepon_siswa' in mirrored || 'wali_siswa' in mirrored)) {
		const { telepon_siswa: _t, wali_siswa: _w, ...withoutLegacy } = mirrored;
		const retry = await db.from('siswa').update(withoutLegacy).eq('id', siswaId).select('*');
		data = retry.data;
		error = retry.error;
	}
	return {
		data: Array.isArray(data) ? data[0] : data || null,
		error,
	};
}

function expiredResponse(statusInfo) {
	return NextResponse.json(
		{
			error: 'Masa akses halaman khusus sementara telah berakhir.',
			expired: true,
			expires_at: statusInfo.expiresAt,
		},
		{ status: 410, headers: NO_STORE_HEADERS }
	);
}

export async function GET(request) {
	try {
		const statusInfo = getRaporKhususStatus();
		if (!statusInfo.isActive) {
			return expiredResponse(statusInfo);
		}

		const supabase = supabaseAdmin || (await createClient());
		const { searchParams } = new URL(request.url);
		let tahunAjaran = searchParams.get('tahun_ajaran') || '';
		let semester = searchParams.get('semester') ? parseInt(searchParams.get('semester'), 10) : null;

		const { data: activeTaRow } = await supabase
			.from('tahun_ajar')
			.select('nama, semester, tanggal_selesai')
			.eq('is_aktif', true)
			.maybeSingle();

		if (!tahunAjaran) {
			tahunAjaran = activeTaRow?.nama || '2026/2027';
		}
		if (!semester || Number.isNaN(semester)) {
			semester = Number(activeTaRow?.semester) || 1;
		}

		const allowedIds = RAPOR_KHUSUS_ALLOWED_STUDENTS.map((s) => s.id);

		const [
			profil,
			raporPengaturanRow,
			extraSettingsRow,
			kkaSettingsRow,
			siswaRes,
			mapelRes,
			ekskulMapelRes,
			nkRes,
			nklRes,
			ntpRes,
			eksRes,
			absRes,
			plenoRes,
		] = await Promise.all([
			getCachedProfilSekolah(supabase),
			supabase.from('rapor_pengaturan').select('*').limit(1).maybeSingle(),
			supabase.from('app_settings').select('value').eq('key', 'rapor_settings').maybeSingle(),
			supabase.from('app_settings').select('value').eq('key', 'rapor_kka_config').maybeSingle(),
			supabase.from('siswa').select('*').in('id', allowedIds),
			supabase
				.from('mapel')
				.select('id, mapel, nama_resmi, kelompok, urutan, tingkat')
				.neq('kelompok', 'Ekskul')
				.not('id', 'in', '("MP-ASW","MP-KHOT")')
				.order('kelompok', { ascending: true })
				.order('urutan', { ascending: true })
				.order('mapel', { ascending: true }),
			supabase
				.from('mapel')
				.select('id, mapel, nama_resmi, kelompok, tingkat')
				.or('kelompok.eq.Ekskul,id.in.("MP-ASW","MP-KHOT")'),
			supabase
				.from('rapor_nilai_kuantitatif')
				.select('*')
				.in('siswa_id', allowedIds)
				.eq('semester', semester)
				.eq('tahun_ajaran', tahunAjaran),
			supabase
				.from('rapor_nilai_kualitatif')
				.select('*')
				.in('siswa_id', allowedIds)
				.eq('semester', semester)
				.eq('tahun_ajaran', tahunAjaran),
			supabase
				.from('rapor_nilai_tp')
				.select('*')
				.in('siswa_id', allowedIds)
				.eq('semester', semester)
				.eq('tahun_ajaran', tahunAjaran),
			supabase
				.from('rapor_ekstrakurikuler')
				.select('*')
				.in('siswa_id', allowedIds)
				.eq('semester', semester)
				.eq('tahun_ajaran', tahunAjaran),
			supabase
				.from('rapor_ketidakhadiran')
				.select('*')
				.in('siswa_id', allowedIds)
				.eq('semester', semester)
				.eq('tahun_ajaran', tahunAjaran),
			semester === 2
				? Promise.resolve(
						supabase
							.from('rapor_pleno_kenaikan')
							.select('siswa_id, keputusan_pleno, catatan_pleno')
							.in('siswa_id', allowedIds)
							.eq('tahun_ajaran', tahunAjaran)
				  ).catch(() => ({ data: [] }))
				: Promise.resolve({ data: [] }),
		]);

		if (siswaRes.error) throw siswaRes.error;
		const siswaById = Object.fromEntries((siswaRes.data || []).map((s) => [s.id, s]));
		const orderedStudents = allowedIds.map((id) => siswaById[id]).filter(Boolean);

		const kelasNames = [...new Set(orderedStudents.map((s) => s.kelas).filter(Boolean))];
		const tingkats = [...new Set(kelasNames.map((k) => extractTingkat(k)))];
		const tingkatCandidates = [
			...new Set(tingkats.flatMap((t) => [extractTingkatRoman(String(t)), String(t)])),
		];

		const [kelasRes, tpRes, kktpRes, periodData] = await Promise.all([
			kelasNames.length > 0
				? supabase
						.from('kelas')
						.select('*, wali:id_wali_kelas(id_user, nama_lengkap, nip)')
						.in('nama_kelas', kelasNames)
				: Promise.resolve({ data: [] }),
			tingkats.length > 0
				? supabase
						.from('rapor_tp')
						.select('id, mapel_id, kode_tp, deskripsi, tingkat, id_user, created_at')
						.in('tingkat', tingkats)
						.order('kode_tp', { ascending: true })
						.order('created_at', { ascending: true })
				: Promise.resolve({ data: [] }),
			tingkatCandidates.length > 0
				? supabase
						.from('kurikulum_kktp')
						.select('mapel_id, tingkat_kelas, nilai_kktp, tahun_ajar_id, semester')
						.in('tingkat_kelas', tingkatCandidates)
				: Promise.resolve({ data: [] }),
			kelasNames.length > 0
				? fetchPeriodKbmAndJadwal(supabase, {
						tahunAjar: tahunAjaran,
						semester,
						kelasList: kelasNames,
						selectFields: 'kelas, mapel, id_user, tahun_ajar, semester',
				  })
				: Promise.resolve({ jadwalRows: [], kbmRows: [] }),
		]);

		const kelasMap = Object.fromEntries((kelasRes.data || []).map((k) => [k.nama_kelas, k]));
		const allTpRows = tpRes.data || [];
		const allKktpRows = kktpRes.data || [];
		const kkaConfig = normalizeKkaConfig(kkaSettingsRow.data?.value);

		// Resolve Profil Sekolah & Titimangsa
		const setRapor = raporPengaturanRow.data || {};
		const extraSet = extraSettingsRow.data?.value || {};
		const namaSekolah = profil.nama_sekolah || 'SMP IT TEBUIRENG 4 AL-ISHLAH';
		const alamatSekolah =
			profil.alamat ||
			setRapor.alamat_sekolah ||
			extraSet.alamat_sekolah ||
			'Sekretariat Jl. Perintis Desa Kuala Gading, Batang Cenaku, Indragiri Hulu, Riau Kode Pos 29355';
		const periodeMap = extraSet?.periode_map && typeof extraSet.periode_map === 'object' ? extraSet.periode_map : {};

		let taRow =
			activeTaRow && activeTaRow.nama === tahunAjaran && Number(activeTaRow.semester) === Number(semester)
				? activeTaRow
				: null;

		const prelimTitimangsa = resolveTitimangsaForPeriod({
			tahunAjaran,
			semester,
			periodeMap,
			setRapor,
			extraSet,
			profil,
			taRow,
		});

		if (prelimTitimangsa.source === 'fallback' && !taRow && tahunAjaran) {
			const { data } = await supabase
				.from('tahun_ajar')
				.select('tanggal_selesai, nama, semester')
				.eq('nama', tahunAjaran)
				.eq('semester', semester)
				.maybeSingle();
			taRow = data || null;
		}

		const resolvedTitimangsa =
			taRow && prelimTitimangsa.source === 'fallback'
				? resolveTitimangsaForPeriod({
						tahunAjaran,
						semester,
						periodeMap,
						setRapor,
						extraSet,
						profil,
						taRow,
				  })
				: prelimTitimangsa;

		const sekolah = {
			nama_sekolah: namaSekolah,
			npsn: profil.npsn || '69953165',
			nis_nss_nds: profil.nis_nss_nds || setRapor.nis_nss_nds || '-',
			alamat: alamatSekolah,
			kelurahan_desa: profil.kelurahan_desa || 'Kuala Gading',
			kecamatan: profil.kecamatan || 'Batang Cenaku',
			kota_kabupaten: profil.kota_kabupaten || 'Indragiri Hulu',
			provinsi: profil.provinsi || 'Riau',
			website: profil.website || 'www.tebuireng4.com',
			email: profil.email || 'tebuireng4_alishlah@yahoo.com',
			telepon: profil.telepon || '082131028161',
			kementerian: resolveRaporCoverMinistry(profil),
			kementerian_rapor: resolveRaporCoverMinistry(profil),
			yayasan: profil.kementerian || '',
			tempat_rapor: resolvedTitimangsa.tempatRapor || 'Kuala Gading',
			tanggal_rapor: resolvedTitimangsa.tanggalRapor,
			is_titimangsa_official: resolvedTitimangsa.isTitimangsaOfficial,
			nama_kepsek: resolvedTitimangsa.namaKepsek || 'Mujib Kodar, S.Pd,I',
			kepsek: resolvedTitimangsa.namaKepsek || 'Mujib Kodar, S.Pd,I',
			nip_kepsek: resolvedTitimangsa.nipKepsek || '-',
			logo_kiri: profil.logo_kiri || '',
			logo_kanan: profil.logo_kanan || '',
		};

		// Map teachers per (kelas, mapelName)
		const classMapelTeachers = {};
		const classMapelNames = {};
		[...(periodData.jadwalRows || []), ...(periodData.kbmRows || [])].forEach((row) => {
			if (!row?.kelas || !row?.mapel) return;
			if (!classMapelNames[row.kelas]) classMapelNames[row.kelas] = new Set();
			classMapelNames[row.kelas].add(row.mapel);

			const tKey = `${row.kelas}::${String(row.mapel).trim().toLowerCase()}`;
			if (!classMapelTeachers[tKey]) classMapelTeachers[tKey] = new Set();
			if (row.id_user) classMapelTeachers[tKey].add(String(row.id_user));
		});

		// Index existing grades per student
		const nkMap = {};
		(nkRes.data || []).forEach((row) => {
			if (!nkMap[row.siswa_id]) nkMap[row.siswa_id] = {};
			nkMap[row.siswa_id][row.mapel_id] = row.nilai_akhir;
		});

		const nklMap = {};
		(nklRes.data || []).forEach((row) => {
			if (!nklMap[row.siswa_id]) nklMap[row.siswa_id] = {};
			nklMap[row.siswa_id][row.mapel_id] = {
				deskripsi_tertinggi: row.deskripsi_tertinggi || '',
				deskripsi_terendah: row.deskripsi_terendah || '',
			};
		});

		const ntpMap = {};
		(ntpRes.data || []).forEach((row) => {
			if (!ntpMap[row.siswa_id]) ntpMap[row.siswa_id] = {};
			ntpMap[row.siswa_id][row.tp_id] = row.nilai;
		});

		const eksMap = {};
		(eksRes.data || []).forEach((row) => {
			if (!eksMap[row.siswa_id]) eksMap[row.siswa_id] = [];
			eksMap[row.siswa_id].push(row);
		});

		const absMap = {};
		(absRes.data || []).forEach((row) => {
			const a = row.tanpa_keterangan ?? row.alpa ?? 0;
			absMap[row.siswa_id] = {
				sakit: row.sakit ?? 0,
				izin: row.izin ?? 0,
				tanpa_keterangan: a,
				alpa: a,
				catatan_wali_kelas: row.catatan_wali_kelas || row.catatan || '',
			};
		});

		const plenoMap = {};
		(plenoRes.data || []).forEach((row) => {
			if (row?.siswa_id && row.keputusan_pleno) {
				plenoMap[row.siswa_id] = {
					keputusan: row.keputusan_pleno,
					catatan: row.catatan_pleno || '',
				};
			}
		});

		const resolveKkm = (mapelId, tingkatNum) => {
			const roman = extractTingkatRoman(String(tingkatNum));
			const candidates = new Set([roman, String(tingkatNum)]);
			const exact = allKktpRows.find(
				(r) =>
					r.mapel_id === mapelId &&
					candidates.has(String(r.tingkat_kelas)) &&
					r.tahun_ajar_id === tahunAjaran &&
					Number(r.semester) === Number(semester)
			);
			if (exact && !Number.isNaN(Number(exact.nilai_kktp))) return Number(exact.nilai_kktp);
			const anyPeriod = allKktpRows.find(
				(r) => r.mapel_id === mapelId && candidates.has(String(r.tingkat_kelas))
			);
			if (anyPeriod && !Number.isNaN(Number(anyPeriod.nilai_kktp))) return Number(anyPeriod.nilai_kktp);
			return DEFAULT_KKTP_BY_TINGKAT[roman] || 75;
		};

		const studentsPayload = orderedStudents.map((siswa) => {
			const kelasInfo = kelasMap[siswa.kelas] || {};
			const tingkatNum = extractTingkat(siswa.kelas);
			const sNk = nkMap[siswa.id] || {};
			const sNkl = nklMap[siswa.id] || {};
			const sNtp = ntpMap[siswa.id] || {};
			const activeSet = classMapelNames[siswa.kelas] || new Set();

			const studentMapelsRaw = (mapelRes.data || []).filter((m) => {
				if (m.id === 'MP-ASW' || m.id === 'MP-KHOT' || m.kelompok === 'Ekskul') return false;
				if (Array.isArray(m.tingkat) && m.tingkat.length > 0 && !m.tingkat.includes(tingkatNum)) {
					return false;
				}
				if (activeSet.size === 0) return true;
				return (
					activeSet.has(m.mapel) ||
					activeSet.has(m.nama_resmi) ||
					sNk[m.id] !== undefined ||
					sNkl[m.id] !== undefined
				);
			});

			const mapels = studentMapelsRaw.map((m, idx) => {
				const teacherIds = new Set([
					...(classMapelTeachers[`${siswa.kelas}::${String(m.mapel || '').trim().toLowerCase()}`] || []),
					...(classMapelTeachers[`${siswa.kelas}::${String(m.nama_resmi || '').trim().toLowerCase()}`] || []),
				]);

				const mapelTpsAll = allTpRows.filter(
					(t) => t.mapel_id === m.id && Number(t.tingkat) === tingkatNum
				);
				const teacherScopedTps =
					teacherIds.size > 0
						? mapelTpsAll.filter((t) => t.id_user && teacherIds.has(String(t.id_user)))
						: [];
				const tpList = teacherScopedTps.length > 0 ? teacherScopedTps : mapelTpsAll;

				const tpScores = {};
				tpList.forEach((tp) => {
					if (sNtp[tp.id] !== undefined && sNtp[tp.id] !== null) {
						tpScores[tp.id] = sNtp[tp.id];
					}
				});

				return {
					id: m.id,
					no: idx + 1,
					mapel: m.mapel,
					nama_resmi: m.nama_resmi || m.mapel,
					kelompok: m.kelompok || 'A',
					kkm: resolveKkm(m.id, tingkatNum),
					nilai_akhir: sNk[m.id] !== undefined && sNk[m.id] !== null ? sNk[m.id] : '',
					tp_list: tpList.map((tp) => ({
						id: tp.id,
						kode_tp: tp.kode_tp,
						deskripsi: tp.deskripsi,
					})),
					tp_scores: tpScores,
					deskripsi_tertinggi: sNkl[m.id]?.deskripsi_tertinggi || '',
					deskripsi_terendah: sNkl[m.id]?.deskripsi_terendah || '',
				};
			});

			// Ekskul mapels (mis. KHOT untuk kelas 7)
			const ekskulMapels = (ekskulMapelRes.data || [])
				.filter((em) => isEkskulApplicableForTingkat(em, tingkatNum))
				.map((em) => ({
					id: em.id,
					mapel: em.mapel,
					nama_resmi: getOfficialEkskulName(em.id, em),
					nilai_akhir: sNk[em.id] !== undefined && sNk[em.id] !== null ? sNk[em.id] : '',
					deskripsi_tertinggi: sNkl[em.id]?.deskripsi_tertinggi || '',
				}));

			// Non-mapel ekskuls (Pramuka + ekskul pilihan manual)
			const rawEks = (eksMap[siswa.id] || []).filter((row) => {
				const rawName = (row.nama_ekskul || row.nama_kegiatan || '').trim();
				if (!rawName) return false;
				if (isKkaEkskul(rawName, kkaConfig)) return false;
				if (ekskulMapels.some((em) => isMatchingEkskulMapel(rawName, em))) return false;
				return isEkskulApplicableForTingkat(rawName, tingkatNum);
			});

			const manualEkskulList = rawEks.map((row) => ({
				id: row.id,
				nama_ekskul: getOfficialEkskulName(row.nama_ekskul || row.nama_kegiatan),
				predikat: row.predikat || '',
				keterangan: row.keterangan || '',
			}));

			if (!manualEkskulList.some((e) => e.nama_ekskul.toLowerCase().includes('pramuka'))) {
				manualEkskulList.unshift({
					nama_ekskul: 'Pramuka',
					predikat: '',
					keterangan: '',
				});
			}

			return {
				siswa: {
					...siswa,
					no_hp: siswa.no_hp || siswa.telepon_siswa || '',
					telepon_siswa: siswa.no_hp || siswa.telepon_siswa || '',
					nama_wali: siswa.nama_wali || siswa.wali_siswa || '',
					wali_siswa: siswa.nama_wali || siswa.wali_siswa || '',
				},
				kelas: {
					id: kelasInfo.id || '',
					nama_kelas: siswa.kelas,
					fase: getFaseForTingkat(siswa.kelas),
					wali_nama: kelasInfo.wali?.nama_lengkap || kelasInfo.wali_kelas || 'Wali Kelas',
					wali_nip: kelasInfo.wali?.nip || '-',
				},
				mapels,
				ekskul_mapels: ekskulMapels,
				ekstrakurikuler: manualEkskulList,
				ketidakhadiran: absMap[siswa.id] || {
					sakit: 0,
					izin: 0,
					tanpa_keterangan: 0,
					alpa: 0,
					catatan_wali_kelas: '',
				},
				pleno_keputusan: semester === 2 ? plenoMap[siswa.id] || null : null,
			};
		});

		return NextResponse.json(
			{
				status: statusInfo,
				tahun_ajaran: tahunAjaran,
				semester,
				semester_label: semester === 1 ? '1 (Ganjil)' : '2 (Genap)',
				sekolah,
				kka_config: kkaConfig,
				students: studentsPayload,
			},
			{ headers: NO_STORE_HEADERS }
		);
	} catch (error) {
		console.error('GET /api/rapor-khusus error:', error);
		return NextResponse.json(
			{ error: error.message || 'Gagal memuat data rapor khusus' },
			{ status: 500, headers: NO_STORE_HEADERS }
		);
	}
}

export async function POST(request) {
	try {
		const statusInfo = getRaporKhususStatus();
		if (!statusInfo.isActive) {
			return expiredResponse(statusInfo);
		}

		const supabase = supabaseAdmin || (await createClient());
		const body = await request.json();
		const { action, siswa_id } = body || {};

		if (!siswa_id || !isRaporKhususAllowedStudent(siswa_id)) {
			return NextResponse.json(
				{ error: 'Akses ditolak: Halaman khusus ini hanya berlaku untuk Nadhif Asyamarakhondi dan Al Kahfi Maladewa Safi\'i.' },
				{ status: 403, headers: NO_STORE_HEADERS }
			);
		}

		const { data: siswaRow, error: siswaErr } = await supabase
			.from('siswa')
			.select('*')
			.eq('id', siswa_id)
			.maybeSingle();

		if (siswaErr) throw siswaErr;
		if (!siswaRow) {
			return NextResponse.json({ error: 'Data siswa tidak ditemukan' }, { status: 404, headers: NO_STORE_HEADERS });
		}

		if (action === 'save_biodata') {
			const biodata = body.biodata || {};
			const updates = {};

			BIODATA_ALLOWED_FIELDS.forEach((field) => {
				if (biodata[field] !== undefined) {
					if (field === 'tanggal_lahir' || field === 'diterima_pada_tanggal') {
						updates[field] = normalizeDateInput(biodata[field]);
					} else if (field === 'anak_ke' || field === 'jumlah_saudara') {
						const raw = String(biodata[field] ?? '').trim();
						if (!raw) {
							updates[field] = null;
						} else {
							const parsed = parseInt(raw, 10);
							updates[field] = Number.isNaN(parsed) ? null : parsed;
						}
					} else if (biodata[field] === '' || biodata[field] === null) {
						updates[field] = null;
					} else {
						updates[field] = typeof biodata[field] === 'string' ? biodata[field].trim() : biodata[field];
					}
				}
			});

			if (!updates.nama_lengkap) {
				updates.nama_lengkap = siswaRow.nama_lengkap;
			}

			const { data: updatedStudent, error: updErr } = await updateSiswaWithLegacyMirror(
				supabase,
				siswa_id,
				updates,
				biodata
			);
			if (updErr) throw updErr;

			return NextResponse.json(
				{
					success: true,
					message: `Biodata ${updatedStudent?.nama_lengkap || siswaRow.nama_lengkap} berhasil disimpan.`,
					siswa: updatedStudent || { ...siswaRow, ...updates },
				},
				{ headers: NO_STORE_HEADERS }
			);
		}

		if (action === 'save_rapor') {
			const semNum = parseInt(body.semester || '1', 10) || 1;
			const tahunAjaran = String(body.tahun_ajaran || '2026/2027').trim();

			const { data: kelasRow, error: kelasErr } = await supabase
				.from('kelas')
				.select('id, nama_kelas')
				.eq('nama_kelas', siswaRow.kelas)
				.maybeSingle();
			if (kelasErr) throw kelasErr;
			if (!kelasRow) {
				return NextResponse.json(
					{ error: `Kelas ${siswaRow.kelas} tidak ditemukan.` },
					{ status: 404, headers: NO_STORE_HEADERS }
				);
			}

			const kelasId = kelasRow.id;
			const mapels = Array.isArray(body.mapels) ? body.mapels : [];
			const ekskulMapels = Array.isArray(body.ekskul_mapels) ? body.ekskul_mapels : [];
			const ekstrakurikuler = Array.isArray(body.ekstrakurikuler) ? body.ekstrakurikuler : [];
			const ketidakhadiran = body.ketidakhadiran || null;
			const nowIso = new Date().toISOString();

			// 1. Simpan Nilai Kuantitatif, TP Checklist (Skala 1-4), dan Deskripsi Kualitatif per Mapel
			const nkToUpsert = [];
			const nkMapelIdsToDelete = [];
			const nklToUpsert = [];
			const nklMapelIdsToDelete = [];
			const ntpToUpsert = [];
			const allValidTpIds = new Set();
			const keptTpIds = new Set();

			for (const m of mapels) {
				const mapelId = m?.mapel_id || m?.id;
				if (!mapelId) continue;

				const rawNilai = m.nilai_akhir;
				const parsedNilai = rawNilai === '' || rawNilai === null || rawNilai === undefined ? NaN : Number(rawNilai);
				if (!Number.isNaN(parsedNilai)) {
					const clamped = Math.max(0, Math.min(100, parsedNilai));
					nkToUpsert.push({
						siswa_id,
						kelas_id: kelasId,
						mapel_id: mapelId,
						semester: semNum,
						tahun_ajaran: tahunAjaran,
						nilai_akhir: clamped,
						updated_at: nowIso,
					});
				} else {
					nkMapelIdsToDelete.push(mapelId);
				}

				const high = String(m.deskripsi_tertinggi || '').trim();
				const low = String(m.deskripsi_terendah || '').trim();
				if (high || low) {
					nklToUpsert.push({
						siswa_id,
						kelas_id: kelasId,
						mapel_id: mapelId,
						semester: semNum,
						tahun_ajaran: tahunAjaran,
						deskripsi_tertinggi: high,
						deskripsi_terendah: low,
						updated_at: nowIso,
					});
				} else {
					nklMapelIdsToDelete.push(mapelId);
				}

				const tpListIds = Array.isArray(m.tp_ids) ? m.tp_ids : [];
				tpListIds.forEach((tid) => {
					if (tid) allValidTpIds.add(String(tid));
				});

				const tpScores = m.tp_scores && typeof m.tp_scores === 'object' ? m.tp_scores : {};
				Object.entries(tpScores).forEach(([tpId, score]) => {
					allValidTpIds.add(String(tpId));
					const parsedTp = parseInt(score, 10);
					if (score !== '' && score !== null && !Number.isNaN(parsedTp) && parsedTp >= 1 && parsedTp <= 4) {
						keptTpIds.add(String(tpId));
						ntpToUpsert.push({
							siswa_id,
							tp_id: tpId,
							semester: semNum,
							tahun_ajaran: tahunAjaran,
							nilai: parsedTp,
							updated_at: nowIso,
						});
					}
				});
			}

			if (nkMapelIdsToDelete.length > 0) {
				await supabase
					.from('rapor_nilai_kuantitatif')
					.delete()
					.eq('siswa_id', siswa_id)
					.eq('kelas_id', kelasId)
					.eq('semester', semNum)
					.eq('tahun_ajaran', tahunAjaran)
					.in('mapel_id', nkMapelIdsToDelete);
			}
			if (nkToUpsert.length > 0) {
				const { error: nkErr } = await supabase
					.from('rapor_nilai_kuantitatif')
					.upsert(nkToUpsert, { onConflict: 'siswa_id,mapel_id,kelas_id,semester,tahun_ajaran' });
				if (nkErr) throw nkErr;
			}

			if (nklMapelIdsToDelete.length > 0) {
				await supabase
					.from('rapor_nilai_kualitatif')
					.delete()
					.eq('siswa_id', siswa_id)
					.eq('kelas_id', kelasId)
					.eq('semester', semNum)
					.eq('tahun_ajaran', tahunAjaran)
					.in('mapel_id', nklMapelIdsToDelete);
			}
			if (nklToUpsert.length > 0) {
				const { error: nklErr } = await supabase
					.from('rapor_nilai_kualitatif')
					.upsert(nklToUpsert, { onConflict: 'siswa_id,mapel_id,kelas_id,semester,tahun_ajaran' });
				if (nklErr) throw nklErr;
			}

			const tpIdsToDelete = [...allValidTpIds].filter((tid) => !keptTpIds.has(tid));
			if (tpIdsToDelete.length > 0) {
				await supabase
					.from('rapor_nilai_tp')
					.delete()
					.eq('siswa_id', siswa_id)
					.eq('semester', semNum)
					.eq('tahun_ajaran', tahunAjaran)
					.in('tp_id', tpIdsToDelete);
			}
			if (ntpToUpsert.length > 0) {
				const { error: ntpErr } = await supabase
					.from('rapor_nilai_tp')
					.upsert(ntpToUpsert, { onConflict: 'siswa_id,tp_id,semester,tahun_ajaran' });
				if (ntpErr) throw ntpErr;
			}

			// 2. Simpan Mapel Ekskul (mis. KHOT) + sinkronkan ke rapor_ekstrakurikuler
			const syncedMapelEkskulNames = new Set();
			for (const em of ekskulMapels) {
				const emId = em?.id || em?.mapel_id;
				if (!emId) continue;
				syncedMapelEkskulNames.add(getOfficialEkskulName(emId, em).toLowerCase());

				const rawScore = em.nilai_akhir;
				const descText = String(em.deskripsi_tertinggi || '').trim();

				await persistKuantitatifGrades(supabase, {
					kelasId,
					mapelId: emId,
					semester: semNum,
					tahunAjaran,
					grades: [
						{
							siswa_id,
							nilai_akhir: rawScore,
							deskripsi: descText,
						},
					],
				});

				if (rawScore !== '' && rawScore !== null && rawScore !== undefined && !Number.isNaN(Number(rawScore)) && descText) {
					await supabase.from('rapor_nilai_kualitatif').upsert(
						[
							{
								siswa_id,
								kelas_id: kelasId,
								mapel_id: emId,
								semester: semNum,
								tahun_ajaran: tahunAjaran,
								deskripsi_tertinggi: descText,
								deskripsi_terendah: '',
								updated_at: nowIso,
							},
						],
						{ onConflict: 'siswa_id,mapel_id,kelas_id,semester,tahun_ajaran' }
					);
					await syncEkskulFromKualitatif(supabase, {
						kelasId,
						mapelId: emId,
						semester: semNum,
						tahunAjaran,
						items: [{ siswa_id, deskripsi_tertinggi: descText }],
					});
				}
			}

			// 3. Simpan Ekstrakurikuler Manual (Pramuka & Ekskul Pilihan)
			const { data: kkaRow } = await supabase
				.from('app_settings')
				.select('value')
				.eq('key', 'rapor_kka_config')
				.maybeSingle();
			const kkaConfig = normalizeKkaConfig(kkaRow?.value);

			const manualRowsMap = new Map();
			ekstrakurikuler.forEach((item) => {
				const rawName = String(item?.nama_ekskul || item?.nama_kegiatan || '').trim();
				if (!rawName) return;
				if (isKkaEkskul(rawName, kkaConfig)) return;
				const officialName = getOfficialEkskulName(rawName);
				if (syncedMapelEkskulNames.has(officialName.toLowerCase()) || isEkskulMapel(rawName)) {
					return;
				}
				const pred = String(item?.predikat || '').trim();
				const ket = String(item?.keterangan || '').trim();
				if (!pred || pred === '-') return;

				manualRowsMap.set(officialName.toLowerCase(), {
					siswa_id,
					kelas_id: kelasId,
					semester: semNum,
					tahun_ajaran: tahunAjaran,
					nama_ekskul: officialName,
					predikat: pred,
					keterangan: ket || '-',
					updated_at: nowIso,
				});
			});

			const manualRows = Array.from(manualRowsMap.values());
			if (manualRows.length > 0) {
				const { error: eksUpErr } = await supabase
					.from('rapor_ekstrakurikuler')
					.upsert(manualRows, { onConflict: 'siswa_id,nama_ekskul,semester,tahun_ajaran' });
				if (eksUpErr) throw eksUpErr;
			}

			// Hapus ekskul manual yang sudah dihapus/dikosongkan (jangan sentuh ekskul mapel tersinkron)
			const { data: existingEksRows } = await supabase
				.from('rapor_ekstrakurikuler')
				.select('id, nama_ekskul')
				.eq('siswa_id', siswa_id)
				.eq('semester', semNum)
				.eq('tahun_ajaran', tahunAjaran);

			const staleEksIds = (existingEksRows || [])
				.filter((row) => {
					const official = getOfficialEkskulName(row.nama_ekskul).toLowerCase();
					if (syncedMapelEkskulNames.has(official) || isEkskulMapel(row.nama_ekskul)) {
						return false;
					}
					return !manualRowsMap.has(official);
				})
				.map((row) => row.id)
				.filter(Boolean);

			if (staleEksIds.length > 0) {
				await supabase.from('rapor_ekstrakurikuler').delete().in('id', staleEksIds);
			}

			// 4. Simpan Ketidakhadiran & Catatan Wali Kelas
			if (ketidakhadiran) {
				const sakit = Math.max(0, parseInt(ketidakhadiran.sakit, 10) || 0);
				const izin = Math.max(0, parseInt(ketidakhadiran.izin, 10) || 0);
				const alpa = Math.max(
					0,
					parseInt(ketidakhadiran.tanpa_keterangan ?? ketidakhadiran.alpa ?? 0, 10) || 0
				);
				const catatan = String(ketidakhadiran.catatan_wali_kelas ?? ketidakhadiran.catatan ?? '').trim();

				const { error: khErr } = await supabase
					.from('rapor_ketidakhadiran')
					.upsert(
						[
							{
								siswa_id,
								kelas_id: kelasId,
								semester: semNum,
								tahun_ajaran: tahunAjaran,
								sakit,
								izin,
								tanpa_keterangan: alpa,
								catatan_wali_kelas: catatan,
								updated_at: nowIso,
							},
						],
						{ onConflict: 'siswa_id,semester,tahun_ajaran' }
					);
				if (khErr) throw khErr;
			}

			return NextResponse.json(
				{
					success: true,
					message: `Nilai rapor, capaian TP, ekskul, dan catatan untuk ${siswaRow.nama_lengkap} berhasil disimpan.`,
				},
				{ headers: NO_STORE_HEADERS }
			);
		}

		return NextResponse.json(
			{ error: 'Action tidak dikenali. Gunakan save_biodata atau save_rapor.' },
			{ status: 400, headers: NO_STORE_HEADERS }
		);
	} catch (error) {
		console.error('POST /api/rapor-khusus error:', error);
		return NextResponse.json(
			{ error: error.message || 'Gagal menyimpan data rapor khusus' },
			{ status: 500, headers: NO_STORE_HEADERS }
		);
	}
}
