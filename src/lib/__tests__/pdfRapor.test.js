jest.mock('jspdf', () => ({
	jsPDF: jest.fn(),
}));

jest.mock('jspdf-autotable', () => jest.fn((doc, opts) => {
	const rowCount = Array.isArray(opts?.body) ? opts.body.length : 1;
	doc.lastAutoTable = { finalY: (opts?.startY || 50) + rowCount * 10 + 8 };
}));

import {
	renderRaporPdfDoc,
	resolveRaporFilename,
	selectPdfGradeFitStep,
} from '@/lib/pdfRapor';

function createMockJsPdfDoc() {
	const textCalls = [];
	const addPageCalls = [];
	const doc = {
		textCalls,
		addPageCalls,
		internal: {
			pageSize: {
				getWidth: () => 210,
				getHeight: () => 297,
			},
		},
		lastAutoTable: { finalY: 50 },
		setFont: jest.fn(),
		setFontSize: jest.fn((fs) => {
			doc._fontSize = fs;
		}),
		setLineHeightFactor: jest.fn(),
		setTextColor: jest.fn(),
		setDrawColor: jest.fn(),
		setFillColor: jest.fn(),
		setLineWidth: jest.fn(),
		text: jest.fn((txt, x, y) => {
			textCalls.push({ text: String(txt), x, y });
		}),
		line: jest.fn(),
		rect: jest.fn(),
		roundedRect: jest.fn(),
		addImage: jest.fn(),
		addPage: jest.fn((format, orientation) => {
			addPageCalls.push({ format, orientation });
		}),
		getTextWidth: jest.fn((str) => String(str || '').length * 2),
		splitTextToSize: jest.fn((str, maxW) => {
			const s = String(str || '');
			const fs = doc._fontSize || 9.5;
			const charsPerLine = Math.max(10, Math.floor((maxW / (fs * 0.21))));
			const paragraphs = s.split(/\r?\n/);
			const out = [];
			paragraphs.forEach((p) => {
				if (!p) {
					out.push('');
					return;
				}
				for (let i = 0; i < p.length; i += charsPerLine) {
					out.push(p.slice(i, i + charsPerLine));
				}
			});
			return out.length > 0 ? out : [''];
		}),
		save: jest.fn(),
		output: jest.fn(() => new Blob(['pdf'], { type: 'application/pdf' })),
	};
	return doc;
}

function makeStudentBundle(overrides = {}) {
	return {
		siswa: {
			id: 'SIS-1',
			nama_lengkap: 'Ahmad Siswa',
			nis: '1001',
			nisn: '001001',
			kelas: 'VII.A',
			tempat_lahir: 'Rengat',
			tanggal_lahir: '2013-05-14',
			jenis_kelamin: 'L',
			...(overrides.siswa || {}),
		},
		kelas: {
			nama_kelas: 'VII.A',
			fase: 'D',
			wali_nama: 'Budi Wali, S.Pd',
			wali_nip: '198901012020121001',
			...(overrides.kelas || {}),
		},
		mapel_scores:
			overrides.mapel_scores ||
			Array.from({ length: 12 }, (_, idx) => ({
				id: `MP-${idx + 1}`,
				nama_mapel: `Mata Pelajaran ${idx + 1}`,
				nilai: 85,
				capaian: 'Menunjukkan penguasaan yang baik dalam memahami materi dasar.',
			})),
		ekstrakurikuler: overrides.ekstrakurikuler || [
			{
				nama_kegiatan: 'Praja Muda Karana (Pramuka)',
				predikat: 'Baik',
				keterangan: 'Aktif mengikuti latihan mingguan.',
			},
		],
		ketidakhadiran: overrides.ketidakhadiran || {
			sakit: 1,
			izin: 0,
			tanpa_keterangan: 0,
			catatan_wali_kelas: 'Pertahankan semangat belajar.',
		},
		pleno_keputusan: overrides.pleno_keputusan || null,
	};
}

describe('pdfRapor helpers', () => {
	describe('resolveRaporFilename', () => {
		it('membentuk nama file unik untuk 1 siswa dan nama kelas untuk cetak massal', () => {
			const single = resolveRaporFilename({
				bundles: [makeStudentBundle()],
				activeSheet: 'semua',
				semester: 1,
				tahunAjaran: '2026/2027',
			});
			expect(single).toBe('ERapor_Ahmad_Siswa_VII_A_Semester_1_2026-2027.pdf');

			const batch = resolveRaporFilename({
				bundles: [makeStudentBundle(), makeStudentBundle({ siswa: { id: 'SIS-2', nama_lengkap: 'Budi' } })],
				activeSheet: 'nilai',
				semester: 2,
				tahunAjaran: '2026/2027',
			});
			expect(batch).toBe('Lembar_Nilai_ERapor_Kelas_VII_A_Semester_2_2026-2027.pdf');
		});
	});

	describe('selectPdfGradeFitStep', () => {
		it('membagikan sisa ruang kosong halaman hingga maks 2.95mm/padding sel (identik FitGradeSheet) dan mengecilkan font saat sangat padat', () => {
			const doc = createMockJsPdfDoc();
			const shortSubjects = Array.from({ length: 6 }, (_, i) => ({
				nama_mapel: `Mapel ${i + 1}`,
				capaian: 'Menunjukkan penguasaan yang baik dalam konsep dasar.',
			}));
			const shortFit = selectPdfGradeFitStep(doc, shortSubjects, 210);
			expect(shortFit.stepIndex).toBe(0);
			expect(shortFit.step.fs).toBe(9.5);
			expect(shortFit.padY).toBeGreaterThan(2.5);
			expect(shortFit.padY).toBeLessThanOrEqual(4.3);

			const mediumSubjects = Array.from({ length: 6 }, (_, i) => ({
				nama_mapel: `Mata Pelajaran ${i + 1}`,
				capaian:
					'Menunjukkan penguasaan yang sangat baik dalam menganalisis teks bacaan, menyusun argumen logis, serta menyelesaikan soal pemecahan masalah secara mandiri.\nPerlu peningkatan dalam mempresentasikan hasil proyek kelompok secara runtut.',
			}));
			const mediumFit = selectPdfGradeFitStep(doc, mediumSubjects, 210);
			expect(mediumFit.stepIndex).toBe(0);
			expect(mediumFit.padY).toBeGreaterThan(1.32);
			expect(mediumFit.padY).toBeLessThanOrEqual(4.3);

			const denseSubjects = Array.from({ length: 6 }, (_, i) => ({
				nama_mapel: `Mata Pelajaran Panjang Sekali ${i + 1}`,
				capaian: 'A '.repeat(350),
			}));
			const denseFit = selectPdfGradeFitStep(doc, denseSubjects, 145);
			expect(denseFit.stepIndex).toBeGreaterThan(0);
			expect(denseFit.step.fs).toBeLessThan(9.5);
		});
	});

	describe('renderRaporPdfDoc', () => {
		const sekolah = {
			nama_sekolah: 'SMP IT TEBUIRENG 4 AL-ISHLAH',
			alamat: 'Jl. Perintis Desa Kuala Gading',
			nama_kepsek: 'Mujib Kodar, S.Pd.I',
			nip_kepsek: '-',
		};

		it('merender 6 lembar A4 untuk 12 mapel pada mode semua (Cover, Sekolah, Biodata, Nilai 1, Nilai 2, Penutup)', () => {
			const doc = createMockJsPdfDoc();
			const count = renderRaporPdfDoc(doc, {
				bundles: [makeStudentBundle()],
				sekolah,
				semester: 1,
				semesterLabel: '1 (Ganjil)',
				tahunAjaran: '2026/2027',
				tempatRapor: 'Kuala Gading',
				tanggalRapor: '20 Desember 2026',
				activeSheet: 'semua',
			});

			expect(count).toBe(6);
			expect(doc.addPageCalls).toHaveLength(5);
			expect(doc.addPageCalls[0]).toEqual({ format: 'a4', orientation: 'portrait' });
		});

		it('menampilkan judul LAPORAN HASIL BELAJAR (RAPOR) hanya 1 kali pada Lembar Nilai 1', () => {
			const doc = createMockJsPdfDoc();
			const count = renderRaporPdfDoc(doc, {
				bundles: [makeStudentBundle()],
				sekolah,
				semester: 1,
				activeSheet: 'nilai',
			});

			expect(count).toBe(2);
			expect(doc.addPageCalls).toHaveLength(1);
			const titleCalls = doc.textCalls.filter((c) => c.text === 'LAPORAN HASIL BELAJAR (RAPOR)');
			expect(titleCalls).toHaveLength(1);
		});

		it('merender blok Keputusan Pleno pada Semester 2 di lembar penutup', () => {
			const doc = createMockJsPdfDoc();
			const count = renderRaporPdfDoc(doc, {
				bundles: [
					makeStudentBundle({
						pleno_keputusan: { keputusan: 'Naik ke kelas VIII', catatan: 'Pertahankan prestasi' },
					}),
				],
				sekolah,
				semester: 2,
				semesterLabel: '2 (Genap)',
				activeSheet: 'ekskul',
			});

			expect(count).toBe(1);
			const texts = doc.textCalls.map((c) => c.text);
			expect(texts).toContain('KEPUTUSAN :');
			expect(texts.some((t) => t.includes('Naik ke kelas VIII'))).toBe(true);
		});

		it('meletakkan TTD Kepala Sekolah di lembar penutup tepat di bawah baris NIP Wali Kelas tanpa bertabrakan', () => {
			const doc = createMockJsPdfDoc();
			const count = renderRaporPdfDoc(doc, {
				bundles: [makeStudentBundle()],
				sekolah,
				semester: 1,
				activeSheet: 'ekskul',
			});

			expect(count).toBe(1);
			const waliNipCall = doc.textCalls.find((c) => c.text.includes('NIP. 198901012020121001'));
			const mengetahuiCalls = doc.textCalls.filter((c) => c.text === 'Mengetahui,');
			expect(waliNipCall).toBeDefined();
			expect(mengetahuiCalls).toHaveLength(2);
			const kepsekMengetahui = mengetahuiCalls[1];
			expect(kepsekMengetahui.y).toBeGreaterThan(waliNipCall.y);
		});

		it('meletakkan kotak Foto 3x4 dan TTD Kepsek di biodata tepat di bawah baris ke-17 tanpa mendorong ke y >= 224', () => {
			const doc = createMockJsPdfDoc();
			const count = renderRaporPdfDoc(doc, {
				bundles: [makeStudentBundle()],
				sekolah,
				semester: 1,
				activeSheet: 'biodata',
			});

			expect(count).toBe(1);
			const rectCall = doc.rect.mock.calls.find((c) => c[2] === 30 && c[3] === 40);
			expect(rectCall).toBeDefined();
			expect(rectCall[1]).toBeLessThan(200);
		});

		it('menampilkan nama peserta didik KAPITAL SEMUA di Cover dan Title Case di Identitas serta Header Nilai', () => {
			const doc = createMockJsPdfDoc();
			renderRaporPdfDoc(doc, {
				bundles: [makeStudentBundle({ siswa: { nama_lengkap: 'AHMAD FAUZAN BIN SALIM' } })],
				sekolah,
				semester: 1,
				semesterLabel: '1 (Ganjil)',
				tahunAjaran: '2026/2027',
				activeSheet: 'semua',
			});

			const texts = doc.textCalls.map((c) => c.text);
			expect(texts).toContain('AHMAD FAUZAN BIN SALIM');
			expect(texts).toContain('Ahmad Fauzan bin Salim');
		});
	});
});
