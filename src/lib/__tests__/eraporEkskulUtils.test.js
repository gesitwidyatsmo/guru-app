import {
	getOfficialEkskulName,
	getPredikatFromNilai,
	isEkskulApplicableForTingkat,
	isEkskulMapel,
	isMatchingEkskulMapel,
	normalizeTingkatArray,
} from '@/lib/eraporEkskulUtils';

describe('eraporEkskulUtils', () => {
	describe('getPredikatFromNilai', () => {
		it('mengonversi nilai angka ke predikat resmi', () => {
			expect(getPredikatFromNilai(92)).toBe('Sangat Baik');
			expect(getPredikatFromNilai(85)).toBe('Sangat Baik');
			expect(getPredikatFromNilai(78)).toBe('Baik');
			expect(getPredikatFromNilai(75)).toBe('Baik');
			expect(getPredikatFromNilai(65)).toBe('Cukup');
			expect(getPredikatFromNilai(55)).toBe('Kurang');
		});
	});

	describe('isEkskulMapel & isMatchingEkskulMapel', () => {
		it('mengenali mapel kelompok Ekskul atau kode MP-ASW / MP-KHOT', () => {
			expect(isEkskulMapel('MP-ASW')).toBe(true);
			expect(isEkskulMapel('MP-KHOT')).toBe(true);
			expect(isEkskulMapel('CUSTOM-01', { id: 'CUSTOM-01', mapel: 'Hadrah', kelompok: 'Ekskul' })).toBe(true);
			expect(isEkskulMapel('MP-MTK', { id: 'MP-MTK', mapel: 'Matematika', kelompok: 'A' })).toBe(false);
		});

		it('mencocokkan seluruh variasi nama resmi, nama singkat, maupun ID mapel ekskul', () => {
			const khotObj = { id: 'MP-KHOT', mapel: 'Khot', nama_resmi: 'Khot / Kaligrafi' };
			expect(isMatchingEkskulMapel('Khot / Kaligrafi', khotObj)).toBe(true);
			expect(isMatchingEkskulMapel('Khot (Kaligrafi)', khotObj)).toBe(true);
			expect(isMatchingEkskulMapel('MP-KHOT', khotObj)).toBe(true);

			const aswajaObj = { id: 'MP-ASW', mapel: 'Aswaja', nama_resmi: 'Ke-NU-an' };
			expect(isMatchingEkskulMapel('Aswaja (Ke-NU-an)', aswajaObj)).toBe(true);
			expect(isMatchingEkskulMapel('Matematika', aswajaObj)).toBe(false);

			const customHadrah = { id: 'MP-HD', mapel: 'Hadrah', nama_resmi: 'Seni Hadrah Al-Banjari' };
			expect(isMatchingEkskulMapel('Seni Hadrah Al-Banjari', customHadrah)).toBe(true);
			expect(isMatchingEkskulMapel('Hadrah', customHadrah)).toBe(true);
		});
	});

	describe('getOfficialEkskulName', () => {
		it('menyingkat nama resmi ekskul Pramuka, Aswaja, dan Khot untuk E-Rapor namun tetap mempertahankan ekskul lain', () => {
			expect(getOfficialEkskulName('Praja Muda Karana (Pramuka)')).toBe('Pramuka');
			expect(getOfficialEkskulName('Pramuka')).toBe('Pramuka');
			expect(getOfficialEkskulName('MP-ASW', { id: 'MP-ASW', mapel: 'Aswaja', nama_resmi: 'Aswaja / Ke-NU-an' })).toBe('Aswaja');
			expect(getOfficialEkskulName('Aswaja (Ke-NU-an)')).toBe('Aswaja');
			expect(getOfficialEkskulName('MP-KHOT', { id: 'MP-KHOT', mapel: 'Khot', nama_resmi: 'Khat / Kaligrafi' })).toBe('Khot');
			expect(getOfficialEkskulName('Khot (Kaligrafi)')).toBe('Khot');
			expect(getOfficialEkskulName('MP-HD', { id: 'MP-HD', mapel: 'Hadrah', nama_resmi: 'Seni Hadrah Al-Banjari' })).toBe('Seni Hadrah Al-Banjari');
		});
	});

	describe('normalizeTingkatArray & isEkskulApplicableForTingkat', () => {
		it('menormalisasi tingkat array dan mengaplikasikan Aswaja khusus kelas 9', () => {
			expect(normalizeTingkatArray([9, 7], 'Hadrah')).toEqual([7, 9]);
			expect(normalizeTingkatArray('semua', 'Futsal')).toEqual([7, 8, 9]);
			expect(normalizeTingkatArray(null, 'Aswaja')).toEqual([9]);

			expect(isEkskulApplicableForTingkat('Aswaja (Ke-NU-an)', 7)).toBe(false);
			expect(isEkskulApplicableForTingkat('Aswaja (Ke-NU-an)', 9)).toBe(true);
			expect(isEkskulApplicableForTingkat('Khot (Kaligrafi)', 7)).toBe(true);
		});
	});
});
