'use client';

import { useMemo } from 'react';
import {
	Save,
	Loader2,
	Check,
	RotateCcw,
	Sparkles,
	Plus,
	Trash2,
	Info,
	Zap,
	Award,
	UserCheck,
	AlertCircle,
} from 'lucide-react';
import { formatStudentNameTitleCase } from '@/lib/eraporPrintUtils';
import { generateCapaianDeskripsi, isAutoCapaianMatch } from '@/utils/erapor';
import {
	getDefaultNarasiEkskul,
	getPredikatFromNilai,
} from '@/lib/eraporEkskulUtils';
import {
	RAPOR_KHUSUS_CATATAN_PRESETS,
	RAPOR_KHUSUS_EKSKUL_PRESETS,
} from '@/lib/raporKhususConfig';

const RUBRIK_LEVELS = [
	{
		val: 4,
		short: '4 (SB)',
		label: '4 = Mahir (Sangat Baik)',
		activeClass: 'bg-emerald-200 text-emerald-950 border-black shadow-[1.5px_1.5px_0px_#000]',
	},
	{
		val: 3,
		short: '3 (B)',
		label: '3 = Cakap (Baik)',
		activeClass: 'bg-blue-200 text-blue-950 border-black shadow-[1.5px_1.5px_0px_#000]',
	},
	{
		val: 2,
		short: '2 (C)',
		label: '2 = Layak (Perlu Peningkatan)',
		activeClass: 'bg-yellow-200 text-yellow-950 border-black shadow-[1.5px_1.5px_0px_#000]',
	},
	{
		val: 1,
		short: '1 (PB)',
		label: '1 = Baru Berkembang (Perlu Bimbingan)',
		activeClass: 'bg-rose-200 text-rose-950 border-black shadow-[1.5px_1.5px_0px_#000]',
	},
];

const PREDIKAT_EKSKUL_OPTIONS = ['Sangat Baik', 'Baik', 'Cukup', 'Kurang'];

export default function LembarNilaiCeklisEditor({
	studentEntry,
	sekolah = {},
	semester = 1,
	semesterLabel = '1 (Ganjil)',
	tahunAjaran = '2026/2027',
	onUpdateStudent,
	onSave,
	saving = false,
	isDirty = false,
}) {
	const siswa = studentEntry?.siswa || {};
	const kelas = studentEntry?.kelas || {};
	const mapels = useMemo(() => studentEntry?.mapels || [], [studentEntry?.mapels]);
	const ekskulMapels = useMemo(() => studentEntry?.ekskul_mapels || [], [studentEntry?.ekskul_mapels]);
	const ekstrakurikuler = useMemo(() => studentEntry?.ekstrakurikuler || [], [studentEntry?.ekstrakurikuler]);
	const ketidakhadiran = studentEntry?.ketidakhadiran || {
		sakit: 0,
		izin: 0,
		tanpa_keterangan: 0,
		catatan_wali_kelas: '',
	};

	const stats = useMemo(() => {
		let filledCount = 0;
		let sum = 0;
		let checkedTpTotal = 0;
		let totalTp = 0;

		mapels.forEach((m) => {
			const val = m.nilai_akhir;
			if (val !== '' && val !== null && val !== undefined && !Number.isNaN(Number(val))) {
				filledCount += 1;
				sum += Number(val);
			}
			const tpList = m.tp_list || [];
			totalTp += tpList.length;
			tpList.forEach((tp) => {
				const s = m.tp_scores?.[tp.id];
				if (s !== undefined && s !== null && s !== '') checkedTpTotal += 1;
			});
		});

		const avg = filledCount > 0 ? (sum / filledCount).toFixed(1) : '-';
		return {
			filledCount,
			totalMapel: mapels.length,
			avg,
			checkedTpTotal,
			totalTp,
		};
	}, [mapels]);

	const updateMapelById = (mapelId, updater) => {
		onUpdateStudent((prev) => ({
			...prev,
			mapels: (prev.mapels || []).map((m) => (m.id === mapelId ? updater(m) : m)),
		}));
	};

	const handleNilaiAngkaChange = (mapelId, rawValue) => {
		let nextVal = rawValue;
		if (rawValue !== '') {
			const cleaned = rawValue.replace(/^0+(?=\d)/, '');
			const num = Number(cleaned);
			if (Number.isNaN(num)) return;
			nextVal = Math.max(0, Math.min(100, num));
		}

		updateMapelById(mapelId, (m) => ({
			...m,
			nilai_akhir: nextVal,
		}));
	};

	const applyTpScoresUpdate = (mapel, nextTpScores) => {
		const tpList = mapel.tp_list || [];
		const prevScores = mapel.tp_scores || {};
		const generated = generateCapaianDeskripsi(tpList, nextTpScores);

		const shouldUpdateHigh = isAutoCapaianMatch(
			mapel.deskripsi_tertinggi,
			tpList,
			prevScores,
			'tertinggi'
		);
		const shouldUpdateLow = isAutoCapaianMatch(
			mapel.deskripsi_terendah,
			tpList,
			prevScores,
			'terendah'
		);

		return {
			...mapel,
			tp_scores: nextTpScores,
			deskripsi_tertinggi: shouldUpdateHigh ? generated.deskripsi_tertinggi : mapel.deskripsi_tertinggi,
			deskripsi_terendah: shouldUpdateLow ? generated.deskripsi_terendah : mapel.deskripsi_terendah,
		};
	};

	const handleToggleTpCheck = (mapelId, tpId) => {
		updateMapelById(mapelId, (m) => {
			const prevScores = m.tp_scores || {};
			const currentScore = prevScores[tpId];
			const isCurrentlyChecked = currentScore !== undefined && currentScore !== null && currentScore !== '';
			const nextTpScores = { ...prevScores };

			if (isCurrentlyChecked) {
				delete nextTpScores[tpId];
			} else {
				const numNilai = Number(m.nilai_akhir);
				const defaultLevel = !Number.isNaN(numNilai) && numNilai >= 88 ? 4 : 3;
				nextTpScores[tpId] = defaultLevel;
			}

			return applyTpScoresUpdate(m, nextTpScores);
		});
	};

	const handleSetTpScore = (mapelId, tpId, level) => {
		updateMapelById(mapelId, (m) => {
			const prevScores = m.tp_scores || {};
			const nextTpScores = { ...prevScores };
			if (Number(prevScores[tpId]) === Number(level)) {
				delete nextTpScores[tpId];
			} else {
				nextTpScores[tpId] = level;
			}
			return applyTpScoresUpdate(m, nextTpScores);
		});
	};

	const handleCheckAllMapelTps = (mapelId, level) => {
		updateMapelById(mapelId, (m) => {
			const nextTpScores = {};
			if (level) {
				(m.tp_list || []).forEach((tp) => {
					nextTpScores[tp.id] = level;
				});
			}
			return applyTpScoresUpdate(m, nextTpScores);
		});
	};

	const handleSyncDescFromCeklis = (mapelId) => {
		updateMapelById(mapelId, (m) => {
			const generated = generateCapaianDeskripsi(m.tp_list || [], m.tp_scores || {});
			return {
				...m,
				deskripsi_tertinggi: generated.deskripsi_tertinggi,
				deskripsi_terendah: generated.deskripsi_terendah,
			};
		});
	};

	const handleAutoCheckEmptyAllMapels = () => {
		onUpdateStudent((prev) => ({
			...prev,
			mapels: (prev.mapels || []).map((m) => {
				const tpList = m.tp_list || [];
				if (tpList.length === 0) return m;
				const currentScores = m.tp_scores || {};
				const hasAnyChecked = tpList.some((tp) => currentScores[tp.id]);
				if (hasAnyChecked) return m;

				const numNilai = Number(m.nilai_akhir);
				const defaultLevel =
					m.nilai_akhir !== '' && !Number.isNaN(numNilai)
						? numNilai >= 88
							? 4
							: numNilai >= (m.kkm || 75)
								? 3
								: 2
						: 3;

				const nextTpScores = {};
				tpList.forEach((tp) => {
					nextTpScores[tp.id] = defaultLevel;
				});
				return applyTpScoresUpdate(m, nextTpScores);
			}),
		}));
	};

	const handleUpdateEkskulMapel = (emId, field, value) => {
		onUpdateStudent((prev) => ({
			...prev,
			ekskul_mapels: (prev.ekskul_mapels || []).map((em) => {
				if (em.id !== emId) return em;
				if (field === 'nilai_akhir') {
					let cleanVal = value;
					if (value !== '') {
						const num = Math.max(0, Math.min(100, Number(value)));
						if (Number.isNaN(num)) return em;
						cleanVal = num;
					}
					const prevPred = em.nilai_akhir !== '' ? getPredikatFromNilai(em.nilai_akhir) : '';
					const prevAuto = prevPred ? getDefaultNarasiEkskul(em.id, prevPred) : '';
					const nextPred = cleanVal !== '' ? getPredikatFromNilai(cleanVal) : '';
					const nextAuto = nextPred ? getDefaultNarasiEkskul(em.id, nextPred) : '';
					const canAuto = !em.deskripsi_tertinggi || em.deskripsi_tertinggi === prevAuto;

					return {
						...em,
						nilai_akhir: cleanVal,
						deskripsi_tertinggi: cleanVal === '' ? '' : canAuto ? nextAuto : em.deskripsi_tertinggi,
					};
				}
				return { ...em, [field]: value };
			}),
		}));
	};

	const handleUpdateManualEkskul = (idx, field, value) => {
		onUpdateStudent((prev) => ({
			...prev,
			ekstrakurikuler: (prev.ekstrakurikuler || []).map((ex, i) =>
				i === idx ? { ...ex, [field]: value } : ex
			),
		}));
	};

	const handleAddManualEkskul = (preset = null) => {
		onUpdateStudent((prev) => ({
			...prev,
			ekstrakurikuler: [
				...(prev.ekstrakurikuler || []),
				{
					nama_ekskul: preset?.nama_ekskul || '',
					predikat: 'Baik',
					keterangan: preset?.keterangan || '',
				},
			],
		}));
	};

	const handleRemoveManualEkskul = (idx) => {
		onUpdateStudent((prev) => ({
			...prev,
			ekstrakurikuler: (prev.ekstrakurikuler || []).filter((_, i) => i !== idx),
		}));
	};

	const handleUpdateKetidakhadiran = (field, rawVal) => {
		onUpdateStudent((prev) => ({
			...prev,
			ketidakhadiran: {
				...(prev.ketidakhadiran || {}),
				[field]:
					field === 'catatan_wali_kelas'
						? rawVal
						: rawVal === ''
							? ''
							: Math.max(0, parseInt(rawVal, 10) || 0),
			},
		}));
	};

	return (
		<div className='space-y-6'>
			{/* Header Card: Sama persis gaya /erapor/nilai-kualitatif */}
			<div className='flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 sm:p-6 border-3 border-black rounded-2xl shadow-[4px_4px_0px_0px_#000]'>
				<div className='space-y-1'>
					<h2 className='text-xl sm:text-2xl font-black text-black flex items-center gap-2'>
						<Sparkles className='w-6 h-6 text-[#00A693]' />
						<span>Penilaian Kuantitatif &amp; Ceklis Kualitatif (TP)</span>
					</h2>
					<p className='text-xs sm:text-sm font-medium text-gray-600'>
						Input nilai angka langsung dan ceklis rubrik Tujuan Pembelajaran (skala 1–4) beserta otomatisasi deskripsi rapor Kurikulum Merdeka.
					</p>
				</div>
				<div className='flex items-center gap-2 sm:gap-3 w-full sm:w-auto flex-wrap'>
					<button
						type='button'
						onClick={handleAutoCheckEmptyAllMapels}
						className='flex-1 sm:flex-initial px-4 py-2.5 bg-teal-50 hover:bg-teal-100 text-teal-950 font-black text-xs sm:text-sm rounded-xl border-2 border-black shadow-[2.5px_2.5px_0px_0px_#000] hover:translate-x-[0.5px] hover:translate-y-[0.5px] transition-all flex items-center justify-center gap-1.5 cursor-pointer'
						title='Ceklis otomatis mapel yang TP-nya masih kosong berdasarkan nilai angka'>
						<Zap className='w-4 h-4 text-[#00A693]' />
						<span>Ceklis Otomatis TP Kosong</span>
					</button>

					<button
						type='button'
						onClick={onSave}
						disabled={saving}
						className='flex-1 sm:flex-initial px-5 py-2.5 bg-yellow-300 hover:bg-yellow-400 text-black font-black text-xs sm:text-sm rounded-xl border-2 border-black shadow-[3px_3px_0px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] disabled:opacity-60 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 cursor-pointer'>
						{saving ? <Loader2 className='w-4 h-4 animate-spin' /> : <Save className='w-4 h-4' />}
						<span>{saving ? 'Menyimpan...' : 'Simpan Nilai & Rapor'}</span>
					</button>
				</div>
			</div>

			{/* Filter / Info Bar: Sama gaya dengan bar filter e-Rapor */}
			<div className='p-4 sm:p-5 bg-white border-2 border-black rounded-2xl shadow-[3px_3px_0px_0px_#000] flex flex-wrap gap-3 items-center justify-between'>
				<div className='flex flex-wrap items-center gap-2.5 text-xs'>
					<span className='px-2.5 py-1 bg-yellow-200 text-black border border-black rounded-lg font-black'>
						{formatStudentNameTitleCase(siswa.nama_lengkap)}
					</span>
					<span className='px-2.5 py-1 bg-gray-100 text-black border border-black rounded-lg font-bold'>
						Kelas {kelas.nama_kelas || siswa.kelas} • Fase {kelas.fase || 'D'}
					</span>
					<span className='px-2.5 py-1 bg-gray-100 text-black border border-black rounded-lg font-bold'>
						NIS: {siswa.nis || '-'} / NISN: {siswa.nisn || '-'}
					</span>
					<span className='px-2.5 py-1 bg-gray-100 text-black border border-black rounded-lg font-bold'>
						Semester {semester} • {tahunAjaran}
					</span>
					<span className='px-2.5 py-1 bg-gray-100 text-black border border-black rounded-lg font-bold'>
						Wali Kelas: {kelas.wali_nama || '-'}
					</span>
				</div>

				<div className='flex flex-wrap items-center gap-2 text-xs font-black'>
					<span className='px-2.5 py-1 bg-emerald-100 text-emerald-950 border border-black rounded-lg'>
						Terisi: {stats.filledCount}/{stats.totalMapel} Mapel • Rata-rata: {stats.avg}
					</span>
					<span className='px-2.5 py-1 bg-blue-100 text-blue-950 border border-black rounded-lg'>
						TP Terceklis: {stats.checkedTpTotal}/{stats.totalTp}
					</span>
					{isDirty && (
						<span className='px-2.5 py-1 bg-amber-200 text-amber-950 border border-black rounded-lg'>
							Belum Disimpan
						</span>
					)}
				</div>
			</div>

			{/* Pedoman Rubrik TP: Identik dengan /erapor/nilai-kualitatif */}
			<div className='p-3.5 bg-teal-50 border-2 border-black rounded-xl shadow-[2px_2px_0px_0px_#000] flex flex-wrap items-center justify-between gap-3 text-xs font-bold text-gray-800'>
				<div className='flex items-center gap-2'>
					<Info className='w-4 h-4 text-[#00A693]' />
					<span>Pedoman Rubrik TP:</span>
				</div>
				<div className='flex flex-wrap items-center gap-2 font-mono text-[11px]'>
					<span className='px-2 py-0.5 bg-emerald-200 border border-black rounded'>4 = Mahir (Sangat Baik)</span>
					<span className='px-2 py-0.5 bg-blue-200 border border-black rounded'>3 = Cakap (Baik)</span>
					<span className='px-2 py-0.5 bg-yellow-200 border border-black rounded'>2 = Layak (Perlu Peningkatan)</span>
					<span className='px-2 py-0.5 bg-rose-200 border border-black rounded'>1 = Baru Berkembang (Perlu Bimbingan)</span>
				</div>
			</div>

			{/* Tabel Nilai & Ceklis Kualitatif */}
			<div className='bg-white border-3 border-black rounded-2xl shadow-[4px_4px_0px_0px_#000] overflow-hidden'>
				<div className='p-4 bg-yellow-50 border-b-2 border-black flex flex-wrap items-center justify-between gap-3'>
					<div className='flex items-center gap-2'>
						<Sparkles className='w-5 h-5 text-[#00A693]' />
						<span className='font-black text-xs sm:text-sm text-black'>
							Tabel Nilai Akademik &amp; Capaian Kompetensi — {sekolah.nama_sekolah || 'SMP IT TEBUIRENG 4 AL-ISHLAH'}
						</span>
						<span className='px-2 py-0.5 text-[10px] font-black uppercase rounded bg-white border border-black'>
							{semesterLabel}
						</span>
					</div>
					<div className='text-xs font-bold text-gray-600'>
						Total Mapel: <span className='font-black text-black'>{mapels.length}</span>
					</div>
				</div>

				<div className='overflow-x-auto'>
					<table className='w-full text-left border-collapse min-w-[780px]'>
						<thead>
							<tr className='bg-yellow-300 border-b-2 border-black text-xs font-black uppercase text-black'>
								<th className='p-3.5 w-12 text-center border-r-2 border-black'>No</th>
								<th className='p-3.5 w-52 border-r-2 border-black'>Mata Pelajaran</th>
								<th className='p-3.5 w-28 text-center border-r-2 border-black bg-yellow-200'>
									Nilai Akhir
								</th>
								<th className='p-3.5 min-w-[420px]'>
									Ceklis Tujuan Pembelajaran &amp; Deskripsi Capaian (Rapor)
								</th>
							</tr>
						</thead>
						<tbody className='divide-y divide-black/20 text-xs font-medium'>
							{mapels.length === 0 ? (
								<tr>
									<td colSpan={4} className='p-8 text-center text-gray-500 italic'>
										Belum ada data mata pelajaran aktif untuk kelas ini.
									</td>
								</tr>
							) : (
								mapels.map((m, idx) => {
									const tpList = m.tp_list || [];
									const tpScores = m.tp_scores || {};
									const rawScore = m.nilai_akhir;
									const hasScore =
										rawScore !== '' &&
										rawScore !== null &&
										rawScore !== undefined &&
										!Number.isNaN(Number(rawScore));
									const numScore = hasScore ? Number(rawScore) : null;
									const belowKkm = hasScore && numScore < (m.kkm || 75);

									const expectedAuto =
										tpList.length > 0 && Object.values(tpScores).some((v) => v !== '' && v != null)
											? generateCapaianDeskripsi(tpList, tpScores)
											: null;
									const isOutOfSync =
										expectedAuto &&
										(String(m.deskripsi_tertinggi || '').trim() !== expectedAuto.deskripsi_tertinggi ||
											String(m.deskripsi_terendah || '').trim() !== expectedAuto.deskripsi_terendah);

									return (
										<tr key={m.id} className='align-top hover:bg-yellow-50/40 transition-colors'>
											<td className='p-3 text-center font-black border-r-2 border-black/30 bg-gray-50/50'>
												{idx + 1}
											</td>
											<td className='p-3 font-black text-black border-r-2 border-black/30 space-y-1.5'>
												<div className='leading-snug'>{m.nama_resmi || m.mapel}</div>
												<div className='flex flex-wrap items-center gap-1'>
													<span className='px-1.5 py-0.5 text-[10px] font-bold bg-gray-100 border border-black/30 rounded'>
														Kel. {m.kelompok || 'A'}
													</span>
													<span className='px-1.5 py-0.5 text-[10px] font-bold bg-indigo-50 text-indigo-900 border border-indigo-300 rounded'>
														KKM {m.kkm || 75}
													</span>
												</div>
											</td>
											<td className='p-3 text-center border-r-2 border-black/30 bg-yellow-50/20'>
												<input
													type='number'
													min={0}
													max={100}
													placeholder='-'
													value={m.nilai_akhir ?? ''}
													onChange={(e) => handleNilaiAngkaChange(m.id, e.target.value)}
													className={`w-20 px-2 py-1.5 text-center text-sm font-black rounded-lg border-2 border-black shadow-[1.5px_1.5px_0px_0px_#000] focus:outline-none ${
														!hasScore
															? 'bg-white text-gray-800'
															: belowKkm
																? 'bg-rose-100 text-rose-900 border-rose-900'
																: 'bg-emerald-100 text-emerald-950 border-emerald-900'
													}`}
												/>
												<div className='mt-1.5 text-[10px] font-bold'>
													{!hasScore ? (
														<span className='text-gray-400'>Kosong</span>
													) : belowKkm ? (
														<span className='text-rose-700'>&lt; KKM ({m.kkm})</span>
													) : (
														<span className='text-emerald-700'>Mencapai KKM</span>
													)}
												</div>
											</td>
											<td className='p-3 space-y-2.5'>
												{tpList.length > 0 ? (
													<div className='space-y-1.5'>
														<div className='flex flex-wrap items-center justify-between gap-2'>
															<span className='text-[11px] font-black text-gray-700'>
																Ceklis Rubrik TP ({tpList.length} TP):
															</span>
															<div className='flex items-center gap-1 flex-wrap'>
																<button
																	type='button'
																	onClick={() => handleCheckAllMapelTps(m.id, 4)}
																	className='px-2 py-0.5 text-[10px] font-black bg-emerald-200 hover:bg-emerald-300 text-emerald-950 border border-black rounded cursor-pointer'>
																	✓ Semua 4 (SB)
																</button>
																<button
																	type='button'
																	onClick={() => handleCheckAllMapelTps(m.id, 3)}
																	className='px-2 py-0.5 text-[10px] font-black bg-blue-200 hover:bg-blue-300 text-blue-950 border border-black rounded cursor-pointer'>
																	✓ Semua 3 (B)
																</button>
																<button
																	type='button'
																	onClick={() => handleCheckAllMapelTps(m.id, null)}
																	className='px-2 py-0.5 text-[10px] font-bold bg-gray-100 hover:bg-gray-200 text-gray-700 border border-gray-400 rounded cursor-pointer'>
																	Reset
																</button>
															</div>
														</div>

														<div className='space-y-1.5'>
															{tpList.map((tp, tpIdx) => {
																const currentVal = Number(tpScores[tp.id]) || 0;
																const isChecked = currentVal >= 1 && currentVal <= 4;

																return (
																	<div
																		key={tp.id}
																		className={`p-2 rounded-lg border transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-2 ${
																			isChecked
																				? 'bg-teal-50/70 border-black'
																				: 'bg-gray-50 border-gray-300'
																		}`}>
																		<label className='flex items-start gap-2 cursor-pointer flex-1'>
																			<button
																				type='button'
																				role='checkbox'
																				aria-checked={isChecked}
																				onClick={() => handleToggleTpCheck(m.id, tp.id)}
																				className={`mt-0.5 w-4 h-4 rounded border-2 border-black flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
																					isChecked
																						? 'bg-[#00A693] text-white'
																						: 'bg-white text-transparent hover:bg-gray-100'
																				}`}>
																				<Check className='w-3 h-3' strokeWidth={3} />
																			</button>
																			<span className='text-[11px] leading-snug text-gray-900'>
																				<strong className='font-black'>
																					{tp.kode_tp && tp.kode_tp !== '-' ? tp.kode_tp : `TP ${tpIdx + 1}`}:
																				</strong>{' '}
																				{tp.deskripsi}
																			</span>
																		</label>

																		<div className='flex items-center gap-1 shrink-0 pl-6 lg:pl-0'>
																			{RUBRIK_LEVELS.map((lvl) => {
																				const selected = currentVal === lvl.val;
																				return (
																					<button
																						key={lvl.val}
																						type='button'
																						title={lvl.label}
																						onClick={() => handleSetTpScore(m.id, tp.id, lvl.val)}
																						className={`px-2 py-0.5 text-[10px] font-black rounded border cursor-pointer transition-all ${
																							selected
																								? lvl.activeClass
																								: 'bg-white hover:bg-gray-100 text-gray-600 border-gray-400'
																						}`}>
																						{selected ? `✓ ${lvl.short}` : lvl.short}
																					</button>
																				);
																			})}
																		</div>
																	</div>
																);
															})}
														</div>
													</div>
												) : (
													<div className='p-2 bg-amber-50 border border-amber-300 rounded text-[11px] text-amber-900 flex items-center gap-1.5'>
														<AlertCircle className='w-3.5 h-3.5 shrink-0' />
														<span>Belum ada Tujuan Pembelajaran (TP) tingkat 7. Anda tetap dapat mengisi deskripsi langsung di bawah.</span>
													</div>
												)}

												<div className='grid grid-cols-1 lg:grid-cols-2 gap-2 pt-1'>
													<div className='space-y-1'>
														<label className='block text-[10px] font-black uppercase text-emerald-900'>
															Capaian Tertinggi:
														</label>
														<textarea
															rows={2}
															value={m.deskripsi_tertinggi || ''}
															onChange={(e) =>
																updateMapelById(m.id, (prevM) => ({
																	...prevM,
																	deskripsi_tertinggi: e.target.value,
																}))
															}
															placeholder='Otomatis terisi dari ceklis TP, atau ketik langsung...'
															className='w-full p-2 text-[11px] leading-snug bg-emerald-50 border border-emerald-300 focus:border-black rounded focus:outline-none text-emerald-950'
														/>
													</div>

													<div className='space-y-1'>
														<div className='flex items-center justify-between gap-2'>
															<label className='block text-[10px] font-black uppercase text-rose-900'>
																Perlu Peningkatan / Bimbingan:
															</label>
															{isOutOfSync && (
																<button
																	type='button'
																	onClick={() => handleSyncDescFromCeklis(m.id)}
																	className='px-1.5 py-0.5 text-[9px] font-black bg-amber-200 hover:bg-amber-300 text-amber-950 border border-black rounded inline-flex items-center gap-1 cursor-pointer'>
																	<RotateCcw className='w-2.5 h-2.5' />
																	Sinkron Ceklis
																</button>
															)}
														</div>
														<textarea
															rows={2}
															value={m.deskripsi_terendah || ''}
															onChange={(e) =>
																updateMapelById(m.id, (prevM) => ({
																	...prevM,
																	deskripsi_terendah: e.target.value,
																}))
															}
															placeholder='Otomatis terisi jika ada ceklis level 1 atau 2...'
															className='w-full p-2 text-[11px] leading-snug bg-rose-50 border border-rose-300 focus:border-black rounded focus:outline-none text-rose-950'
														/>
													</div>
												</div>
											</td>
										</tr>
									);
								})
							)}
						</tbody>
					</table>
				</div>
			</div>

			{/* Panel Ekstrakurikuler & Ketidakhadiran: Sama gaya /erapor/ekstrakurikuler & /erapor/ketidakhadiran */}
			<div className='grid grid-cols-1 lg:grid-cols-12 gap-6'>
				{/* Ekstrakurikuler */}
				<div className='lg:col-span-7 bg-white border-3 border-black rounded-2xl shadow-[4px_4px_0px_0px_#000] overflow-hidden'>
					<div className='p-4 bg-yellow-300 border-b-2 border-black flex flex-wrap items-center justify-between gap-2'>
						<h3 className='text-xs sm:text-sm font-black uppercase text-black flex items-center gap-2'>
							<Award className='w-4 h-4' />
							<span>Ekstrakurikuler</span>
						</h3>
						<div className='flex items-center gap-1.5 flex-wrap'>
							<select
								value=''
								onChange={(e) => {
									const picked = RAPOR_KHUSUS_EKSKUL_PRESETS.find(
										(p) => p.nama_ekskul === e.target.value
									);
									if (picked) handleAddManualEkskul(picked);
								}}
								className='px-2 py-1 text-[11px] font-bold bg-white border-2 border-black rounded-lg cursor-pointer'>
								<option value=''>+ Tambah Preset...</option>
								{RAPOR_KHUSUS_EKSKUL_PRESETS.map((p) => (
									<option key={p.nama_ekskul} value={p.nama_ekskul}>
										{p.nama_ekskul}
									</option>
								))}
							</select>
							<button
								type='button'
								onClick={() => handleAddManualEkskul(null)}
								className='px-2.5 py-1 bg-white hover:bg-yellow-100 text-black font-black text-[11px] border-2 border-black rounded-lg shadow-[1.5px_1.5px_0px_0px_#000] flex items-center gap-1 cursor-pointer'>
								<Plus className='w-3.5 h-3.5' />
								<span>Tambah</span>
							</button>
						</div>
					</div>

					<div className='p-4 space-y-3'>
						{ekskulMapels.map((em) => {
							const hasVal = em.nilai_akhir !== '' && em.nilai_akhir !== null && em.nilai_akhir !== undefined;
							const pred = hasVal ? getPredikatFromNilai(em.nilai_akhir) : '-';
							return (
								<div key={em.id} className='p-3 bg-blue-50 border-2 border-black rounded-xl space-y-2'>
									<div className='flex flex-wrap items-center justify-between gap-2'>
										<div>
											<span className='font-black text-xs text-black'>{em.nama_resmi || em.mapel}</span>
											<span className='ml-2 px-2 py-0.5 text-[10px] font-black bg-blue-200 text-blue-950 border border-black rounded'>
												Mapel Ekskul
											</span>
										</div>
										<div className='flex items-center gap-2'>
											<label className='text-[11px] font-bold text-gray-700'>Nilai:</label>
											<input
												type='number'
												min={0}
												max={100}
												placeholder='-'
												value={em.nilai_akhir ?? ''}
												onChange={(e) => handleUpdateEkskulMapel(em.id, 'nilai_akhir', e.target.value)}
												className='w-16 px-2 py-1 text-center font-black text-xs bg-white border-2 border-black rounded-lg'
											/>
											<span className='px-2 py-1 text-[11px] font-black bg-white border border-black rounded-lg'>
												{pred}
											</span>
										</div>
									</div>
									<input
										type='text'
										value={em.deskripsi_tertinggi || ''}
										onChange={(e) => handleUpdateEkskulMapel(em.id, 'deskripsi_tertinggi', e.target.value)}
										placeholder='Keterangan capaian ekstrakurikuler...'
										className='w-full px-2.5 py-1.5 text-xs bg-white border border-black rounded-lg focus:outline-none'
									/>
								</div>
							);
						})}

						{ekstrakurikuler.map((ex, idx) => (
							<div key={`${ex.nama_ekskul}-${idx}`} className='p-3 bg-gray-50 border-2 border-black rounded-xl space-y-2'>
								<div className='flex flex-wrap items-center gap-2'>
									<input
										type='text'
										value={ex.nama_ekskul || ''}
										onChange={(e) => handleUpdateManualEkskul(idx, 'nama_ekskul', e.target.value)}
										placeholder='Nama Ekstrakurikuler'
										className='flex-1 min-w-[150px] px-2.5 py-1 text-xs font-black bg-white border-2 border-black rounded-lg'
									/>
									<select
										value={ex.predikat || ''}
										onChange={(e) => {
											const pred = e.target.value;
											handleUpdateManualEkskul(idx, 'predikat', pred);
											if (pred && !ex.keterangan) {
												const autoKet = getDefaultNarasiEkskul(ex.nama_ekskul, pred);
												if (autoKet) handleUpdateManualEkskul(idx, 'keterangan', autoKet);
											}
										}}
										className='px-2.5 py-1 text-xs font-bold bg-white border-2 border-black rounded-lg cursor-pointer'>
										<option value=''>-- Predikat --</option>
										{PREDIKAT_EKSKUL_OPTIONS.map((p) => (
											<option key={p} value={p}>
												{p}
											</option>
										))}
									</select>
									<button
										type='button'
										onClick={() => handleRemoveManualEkskul(idx)}
										className='p-1.5 bg-rose-100 hover:bg-rose-200 text-rose-800 border border-black rounded-lg cursor-pointer'
										title='Hapus ekstrakurikuler ini'>
										<Trash2 className='w-3.5 h-3.5' />
									</button>
								</div>
								<input
									type='text'
									value={ex.keterangan || ''}
									onChange={(e) => handleUpdateManualEkskul(idx, 'keterangan', e.target.value)}
									placeholder='Keterangan keaktifan ekskul...'
									className='w-full px-2.5 py-1.5 text-xs bg-white border border-gray-400 focus:border-black rounded-lg focus:outline-none'
								/>
							</div>
						))}
					</div>
				</div>

				{/* Ketidakhadiran & Catatan Wali Kelas */}
				<div className='lg:col-span-5 bg-white border-3 border-black rounded-2xl shadow-[4px_4px_0px_0px_#000] overflow-hidden'>
					<div className='p-4 bg-yellow-300 border-b-2 border-black flex items-center justify-between gap-2'>
						<h3 className='text-xs sm:text-sm font-black uppercase text-black flex items-center gap-2'>
							<UserCheck className='w-4 h-4' />
							<span>Presensi &amp; Catatan Wali Kelas</span>
						</h3>
					</div>

					<div className='p-4 space-y-4'>
						<table className='w-full border-collapse border-2 border-black text-xs'>
							<tbody>
								{[
									{ key: 'sakit', label: 'Sakit' },
									{ key: 'izin', label: 'Izin' },
									{ key: 'tanpa_keterangan', label: 'Tanpa Keterangan' },
								].map((row) => (
									<tr key={row.key}>
										<td className='border border-black p-2 font-bold bg-gray-50'>{row.label}</td>
										<td className='border border-black p-1.5 text-center w-24'>
											<input
												type='number'
												min={0}
												value={ketidakhadiran[row.key] ?? 0}
												onChange={(e) => handleUpdateKetidakhadiran(row.key, e.target.value)}
												className='w-full px-2 py-1 text-center font-black bg-yellow-50 border border-black rounded-lg'
											/>
										</td>
										<td className='border border-black p-2 text-center w-16 font-semibold'>Hari</td>
									</tr>
								))}
							</tbody>
						</table>

						<div className='space-y-2'>
							<div className='flex flex-wrap items-center justify-between gap-2'>
								<label className='text-xs font-black uppercase text-black'>
									Catatan Wali Kelas
								</label>
								<select
									value=''
									onChange={(e) => {
										const tpl = RAPOR_KHUSUS_CATATAN_PRESETS.find((t) => t.judul === e.target.value);
										if (tpl) handleUpdateKetidakhadiran('catatan_wali_kelas', tpl.isi_catatan);
									}}
									className='px-2 py-1 text-[11px] font-bold bg-yellow-100 border-2 border-black rounded-lg cursor-pointer'>
									<option value=''>Pilih Template Catatan...</option>
									{RAPOR_KHUSUS_CATATAN_PRESETS.map((t) => (
										<option key={t.judul} value={t.judul}>
											{t.judul}
										</option>
									))}
								</select>
							</div>
							<textarea
								rows={4}
								value={ketidakhadiran.catatan_wali_kelas || ''}
								onChange={(e) => handleUpdateKetidakhadiran('catatan_wali_kelas', e.target.value)}
								placeholder='Tulis catatan perkembangan siswa dari Wali Kelas...'
								className='w-full p-2.5 text-xs leading-relaxed bg-gray-50 focus:bg-yellow-50 border-2 border-black rounded-xl focus:outline-none'
							/>
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
