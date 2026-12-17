'use client';

import { useState } from 'react';
import { Save, Loader2, Eye, Edit3, Copy, CheckCircle2, UserCheck } from 'lucide-react';
import {
	formatBiodataTextTitleCase,
	resolveStudentBiodataDisplay,
} from '@/lib/eraporPrintUtils';

const AGAMA_OPTIONS = ['Islam', 'Kristen', 'Katolik', 'Hindu', 'Buddha', 'Konghucu'];
const STATUS_KELUARGA_OPTIONS = ['Anak Kandung', 'Anak Angkat', 'Anak Tiri'];
const PEKERJAAN_IBU_PRESETS = [
	'Ibu Rumah Tangga',
	'Wiraswasta',
	'Petani / Pekebun',
	'Pegawai Negeri Sipil (PNS)',
	'Karyawan Swasta',
	'Guru / Dosen',
	'Pedagang',
];

function InlineInput({
	value,
	onChange,
	placeholder = '-',
	type = 'text',
	bold = false,
	className = '',
}) {
	return (
		<input
			type={type}
			value={value ?? ''}
			onChange={(e) => onChange(e.target.value)}
			placeholder={placeholder}
			className={`w-full px-1.5 py-0.5 text-[9.5pt] bg-yellow-50/70 hover:bg-yellow-50 focus:bg-yellow-100 border-b border-dashed border-black/40 focus:border-black focus:outline-none transition-colors ${
				bold ? 'font-bold' : 'font-normal'
			} ${className}`}
		/>
	);
}

export default function LembarBiodataEditable({
	siswa = {},
	sekolah = {},
	onChangeField,
	onBatchChange,
	onSave,
	saving = false,
	isDirty = false,
}) {
	const [previewFormatted, setPreviewFormatted] = useState(false);

	const bio = resolveStudentBiodataDisplay(siswa);
	const tempatRaporDisplay = sekolah.tempat_rapor || 'Kuala Gading';
	const tempatBiodataDisplay = formatBiodataTextTitleCase(tempatRaporDisplay, 'Kuala Gading');

	const dateValue = (val) => (val ? String(val).slice(0, 10) : '');

	const handleCopyParentFromStudent = () => {
		onBatchChange({
			alamat_orang_tua: siswa.alamat || siswa.alamat_orang_tua || '',
			telepon_orang_tua: siswa.no_hp || siswa.telepon_siswa || siswa.telepon_orang_tua || '',
		});
	};

	const renderFieldOrFormatted = (formattedText, editorNode) => {
		if (previewFormatted) {
			return <span>{formattedText || '-'}</span>;
		}
		return editorNode;
	};

	return (
		<div className='space-y-6'>
			{/* Header Card: Sama gaya dengan halaman /erapor */}
			<div className='flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 sm:p-6 border-3 border-black rounded-2xl shadow-[4px_4px_0px_0px_#000]'>
				<div className='space-y-1'>
					<div className='flex items-center gap-2 flex-wrap'>
						<h2 className='text-xl sm:text-2xl font-black text-black flex items-center gap-2'>
							<UserCheck className='w-6 h-6 text-[#00A693]' />
							<span>Lembar Biodata Siswa (Edit Langsung)</span>
						</h2>
						{isDirty ? (
							<span className='px-2 py-0.5 text-[10px] font-black bg-amber-200 text-amber-950 border border-black rounded-md'>
								Belum Disimpan
							</span>
						) : (
							<span className='px-2 py-0.5 text-[10px] font-black bg-emerald-100 text-emerald-900 border border-black rounded-md inline-flex items-center gap-1'>
								<CheckCircle2 className='w-3 h-3' />
								Tersimpan
							</span>
						)}
					</div>
					<p className='text-xs sm:text-sm font-medium text-gray-600'>
						Ubah data langsung pada lembar Identitas Peserta Didik di bawah ini lalu klik Simpan Biodata.
					</p>
				</div>

				<div className='flex items-center gap-2 flex-wrap'>
					<button
						type='button'
						onClick={handleCopyParentFromStudent}
						className='px-3 py-2 bg-sky-50 hover:bg-sky-100 text-sky-950 font-black text-xs rounded-xl border-2 border-black shadow-[2px_2px_0px_0px_#000] flex items-center gap-1.5 cursor-pointer transition-all'>
						<Copy className='w-3.5 h-3.5' />
						<span>Samakan Alamat &amp; Telp Ortu</span>
					</button>

					<button
						type='button'
						onClick={() => setPreviewFormatted((prev) => !prev)}
						className={`px-3 py-2 font-black text-xs rounded-xl border-2 border-black shadow-[2px_2px_0px_0px_#000] flex items-center gap-1.5 cursor-pointer transition-all ${
							previewFormatted
								? 'bg-black text-white'
								: 'bg-white hover:bg-yellow-100 text-black'
						}`}>
						{previewFormatted ? <Edit3 className='w-3.5 h-3.5' /> : <Eye className='w-3.5 h-3.5' />}
						<span>{previewFormatted ? 'Kembali ke Mode Edit' : 'Pratinjau Format Cetak'}</span>
					</button>

					<button
						type='button'
						onClick={onSave}
						disabled={saving}
						className='px-5 py-2.5 bg-yellow-300 hover:bg-yellow-400 text-black font-black text-xs sm:text-sm rounded-xl border-2 border-black shadow-[3px_3px_0px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-all'>
						{saving ? <Loader2 className='w-4 h-4 animate-spin' /> : <Save className='w-4 h-4' />}
						<span>{saving ? 'Menyimpan...' : 'Simpan Biodata'}</span>
					</button>
				</div>
			</div>

			{/* Lembar Biodata Resmi: Gaya identik dengan RaporPrintWorkspace */}
			<div className='overflow-x-auto pb-4'>
				<div
					className='bg-white mx-auto outline outline-4 outline-[#0a0a0a] rounded-2xl shadow-[12px_12px_0px_0px_#0a0a0a] flex flex-col justify-between text-[9.5pt] text-black'
					style={{
						width: '216mm',
						minWidth: '720px',
						minHeight: '300mm',
						padding: '15mm 14mm',
						fontFamily: 'Arial, Helvetica, sans-serif',
					}}>
					<div>
						<div className='text-center mb-3 pb-1'>
							<h2 className='text-[12pt] font-black uppercase tracking-wider m-0'>
								IDENTITAS PESERTA DIDIK
							</h2>
						</div>

						<table className='w-full border-collapse' style={{ lineHeight: '1.5' }}>
							<tbody>
								<tr>
									<td className='py-0.5 align-top font-bold' style={{ width: '24px' }}>1.</td>
									<td className='py-0.5 align-top' style={{ width: '220px' }}>Nama Peserta Didik (Lengkap)</td>
									<td className='py-0.5 text-center align-top' style={{ width: '15px' }}>:</td>
									<td className='py-0.5 align-top font-bold'>
										{renderFieldOrFormatted(
											bio.namaLengkap,
											<InlineInput
												bold
												value={siswa.nama_lengkap}
												onChange={(val) => onChangeField('nama_lengkap', val)}
												placeholder='Nama lengkap peserta didik'
											/>
										)}
									</td>
								</tr>
								<tr>
									<td className='py-0.5 align-top font-bold'>2.</td>
									<td className='py-0.5 align-top'>Nomor Induk / NISN</td>
									<td className='py-0.5 text-center align-top'>:</td>
									<td className='py-0.5 align-top'>
										{renderFieldOrFormatted(
											bio.nisNisn,
											<div className='flex items-center gap-2'>
												<InlineInput
													value={siswa.nis}
													onChange={(val) => onChangeField('nis', val)}
													placeholder='NIS'
													className='max-w-[140px]'
												/>
												<span className='font-bold'>/</span>
												<InlineInput
													value={siswa.nisn}
													onChange={(val) => onChangeField('nisn', val)}
													placeholder='NISN'
													className='max-w-[180px]'
												/>
											</div>
										)}
									</td>
								</tr>
								<tr>
									<td className='py-0.5 align-top font-bold'>3.</td>
									<td className='py-0.5 align-top'>Tempat Tanggal Lahir</td>
									<td className='py-0.5 text-center align-top'>:</td>
									<td className='py-0.5 align-top'>
										{renderFieldOrFormatted(
											bio.ttl,
											<div className='flex items-center gap-2 flex-wrap sm:flex-nowrap'>
												<InlineInput
													value={siswa.tempat_lahir}
													onChange={(val) => onChangeField('tempat_lahir', val)}
													placeholder='Tempat lahir'
													className='flex-1 min-w-[160px]'
												/>
												<span className='font-bold'>,</span>
												<InlineInput
													type='date'
													value={dateValue(siswa.tanggal_lahir)}
													onChange={(val) => onChangeField('tanggal_lahir', val)}
													className='w-[155px]'
												/>
											</div>
										)}
									</td>
								</tr>
								<tr>
									<td className='py-0.5 align-top font-bold'>4.</td>
									<td className='py-0.5 align-top'>Jenis Kelamin</td>
									<td className='py-0.5 text-center align-top'>:</td>
									<td className='py-0.5 align-top'>
										{renderFieldOrFormatted(
											bio.jenisKelamin,
											<select
												value={siswa.jenis_kelamin || 'Laki-laki'}
												onChange={(e) => onChangeField('jenis_kelamin', e.target.value)}
												className='px-1.5 py-0.5 text-[9.5pt] bg-yellow-50/70 focus:bg-yellow-100 border-b border-dashed border-black/40 focus:border-black focus:outline-none cursor-pointer'>
												<option value='Laki-laki'>Laki-laki</option>
												<option value='Perempuan'>Perempuan</option>
											</select>
										)}
									</td>
								</tr>
								<tr>
									<td className='py-0.5 align-top font-bold'>5.</td>
									<td className='py-0.5 align-top'>Agama</td>
									<td className='py-0.5 text-center align-top'>:</td>
									<td className='py-0.5 align-top'>
										{renderFieldOrFormatted(
											bio.agama,
											<select
												value={siswa.agama || 'Islam'}
												onChange={(e) => onChangeField('agama', e.target.value)}
												className='px-1.5 py-0.5 text-[9.5pt] bg-yellow-50/70 focus:bg-yellow-100 border-b border-dashed border-black/40 focus:border-black focus:outline-none cursor-pointer'>
												{AGAMA_OPTIONS.map((opt) => (
													<option key={opt} value={opt}>
														{opt}
													</option>
												))}
											</select>
										)}
									</td>
								</tr>
								<tr>
									<td className='py-0.5 align-top font-bold'>6.</td>
									<td className='py-0.5 align-top'>Status dalam Keluarga</td>
									<td className='py-0.5 text-center align-top'>:</td>
									<td className='py-0.5 align-top'>
										{renderFieldOrFormatted(
											bio.statusDalamKeluarga,
											<select
												value={siswa.status_dalam_keluarga || 'Anak Kandung'}
												onChange={(e) => onChangeField('status_dalam_keluarga', e.target.value)}
												className='px-1.5 py-0.5 text-[9.5pt] bg-yellow-50/70 focus:bg-yellow-100 border-b border-dashed border-black/40 focus:border-black focus:outline-none cursor-pointer'>
												{STATUS_KELUARGA_OPTIONS.map((opt) => (
													<option key={opt} value={opt}>
														{opt}
													</option>
												))}
											</select>
										)}
									</td>
								</tr>
								<tr>
									<td className='py-0.5 align-top font-bold'>7.</td>
									<td className='py-0.5 align-top'>Anak ke</td>
									<td className='py-0.5 text-center align-top'>:</td>
									<td className='py-0.5 align-top'>
										{renderFieldOrFormatted(
											bio.anakKe,
											<InlineInput
												type='number'
												value={siswa.anak_ke ?? ''}
												onChange={(val) => onChangeField('anak_ke', val)}
												placeholder='Contoh: 1'
												className='max-w-[100px]'
											/>
										)}
									</td>
								</tr>
								<tr>
									<td className='py-0.5 align-top font-bold'>8.</td>
									<td className='py-0.5 align-top'>Alamat Peserta Didik</td>
									<td className='py-0.5 text-center align-top'>:</td>
									<td className='py-0.5 align-top leading-snug'>
										{renderFieldOrFormatted(
											bio.alamat,
											<InlineInput
												value={siswa.alamat}
												onChange={(val) => onChangeField('alamat', val)}
												placeholder='Jalan / Dusun / Desa / Kec / Kab'
											/>
										)}
									</td>
								</tr>
								<tr>
									<td className='py-0.5 align-top font-bold'>9.</td>
									<td className='py-0.5 align-top'>Nomor Telepon</td>
									<td className='py-0.5 text-center align-top'>:</td>
									<td className='py-0.5 align-top'>
										{renderFieldOrFormatted(
											bio.teleponSiswa,
											<InlineInput
												value={siswa.no_hp || siswa.telepon_siswa || ''}
												onChange={(val) => onChangeField('no_hp', val)}
												placeholder='08xxxxxxxxxx'
												className='max-w-[220px]'
											/>
										)}
									</td>
								</tr>
								<tr>
									<td className='py-0.5 align-top font-bold'>10.</td>
									<td className='py-0.5 align-top'>Sekolah Asal</td>
									<td className='py-0.5 text-center align-top'>:</td>
									<td className='py-0.5 align-top'>
										{renderFieldOrFormatted(
											bio.sekolahAsal,
											<InlineInput
												value={siswa.sekolah_asal}
												onChange={(val) => onChangeField('sekolah_asal', val)}
												placeholder='SD / MI Asal'
											/>
										)}
									</td>
								</tr>
								<tr>
									<td className='py-0.5 align-top font-bold'>11.</td>
									<td className='py-0.5 align-top' colSpan={3}>Diterima di sekolah ini</td>
								</tr>
								<tr>
									<td />
									<td className='py-0.5 pl-4'>Di kelas</td>
									<td className='py-0.5 text-center'>:</td>
									<td className='py-0.5'>
										{renderFieldOrFormatted(
											bio.diterimaDiKelas,
											<InlineInput
												value={siswa.diterima_di_kelas}
												onChange={(val) => onChangeField('diterima_di_kelas', val)}
												placeholder={siswa.kelas || 'VII.B'}
												className='max-w-[140px]'
											/>
										)}
									</td>
								</tr>
								<tr>
									<td />
									<td className='py-0.5 pl-4'>Pada tanggal</td>
									<td className='py-0.5 text-center'>:</td>
									<td className='py-0.5'>
										{renderFieldOrFormatted(
											bio.diterimaPadaTanggal,
											<InlineInput
												type='date'
												value={dateValue(siswa.diterima_pada_tanggal)}
												onChange={(val) => onChangeField('diterima_pada_tanggal', val)}
												className='max-w-[170px]'
											/>
										)}
									</td>
								</tr>
								<tr>
									<td className='py-0.5 align-top font-bold'>12.</td>
									<td className='py-0.5 align-top' colSpan={3}>Nama Orang Tua</td>
								</tr>
								<tr>
									<td />
									<td className='py-0.5 pl-4'>a. Ayah</td>
									<td className='py-0.5 text-center'>:</td>
									<td className='py-0.5 font-bold'>
										{renderFieldOrFormatted(
											bio.namaAyah,
											<InlineInput
												bold
												value={siswa.nama_ayah}
												onChange={(val) => onChangeField('nama_ayah', val)}
												placeholder='Nama lengkap ayah'
											/>
										)}
									</td>
								</tr>
								<tr>
									<td />
									<td className='py-0.5 pl-4'>b. Ibu</td>
									<td className='py-0.5 text-center'>:</td>
									<td className='py-0.5 font-bold'>
										{renderFieldOrFormatted(
											bio.namaIbu,
											<InlineInput
												bold
												value={siswa.nama_ibu}
												onChange={(val) => onChangeField('nama_ibu', val)}
												placeholder='Nama lengkap ibu'
											/>
										)}
									</td>
								</tr>
								<tr>
									<td className='py-0.5 align-top font-bold'>13.</td>
									<td className='py-0.5 align-top'>Alamat Orang Tua</td>
									<td className='py-0.5 text-center align-top'>:</td>
									<td className='py-0.5 align-top leading-snug'>
										{renderFieldOrFormatted(
											bio.alamatOrangTua,
											<InlineInput
												value={siswa.alamat_orang_tua}
												onChange={(val) => onChangeField('alamat_orang_tua', val)}
												placeholder={siswa.alamat ? `Kosongkan jika sama: ${siswa.alamat}` : 'Alamat orang tua'}
											/>
										)}
									</td>
								</tr>
								<tr>
									<td />
									<td className='py-0.5 align-top'>Nomor Telepon Orang Tua</td>
									<td className='py-0.5 text-center align-top'>:</td>
									<td className='py-0.5'>
										{renderFieldOrFormatted(
											bio.teleponOrangTua,
											<InlineInput
												value={siswa.telepon_orang_tua}
												onChange={(val) => onChangeField('telepon_orang_tua', val)}
												placeholder='08xxxxxxxxxx'
												className='max-w-[220px]'
											/>
										)}
									</td>
								</tr>
								<tr>
									<td className='py-0.5 align-top font-bold'>14.</td>
									<td className='py-0.5 align-top' colSpan={3}>Pekerjaan Orang Tua</td>
								</tr>
								<tr>
									<td />
									<td className='py-0.5 pl-4'>a. Ayah</td>
									<td className='py-0.5 text-center'>:</td>
									<td className='py-0.5'>
										{renderFieldOrFormatted(
											bio.pekerjaanAyah,
											<InlineInput
												value={siswa.pekerjaan_ayah}
												onChange={(val) => onChangeField('pekerjaan_ayah', val)}
												placeholder='Mis. Wiraswasta / Petani / PNS'
											/>
										)}
									</td>
								</tr>
								<tr>
									<td />
									<td className='py-0.5 pl-4'>b. Ibu</td>
									<td className='py-0.5 text-center'>:</td>
									<td className='py-0.5'>
										{renderFieldOrFormatted(
											bio.pekerjaanIbu,
											<div className='flex items-center gap-2'>
												<InlineInput
													value={siswa.pekerjaan_ibu}
													onChange={(val) => onChangeField('pekerjaan_ibu', val)}
													placeholder='Mis. Ibu Rumah Tangga'
												/>
												<select
													value=''
													onChange={(e) => {
														if (e.target.value) onChangeField('pekerjaan_ibu', e.target.value);
													}}
													className='px-1.5 py-0.5 text-[8.5pt] bg-gray-100 border border-black/40 rounded cursor-pointer'>
													<option value=''>Preset...</option>
													{PEKERJAAN_IBU_PRESETS.map((p) => (
														<option key={p} value={p}>
															{p}
														</option>
													))}
												</select>
											</div>
										)}
									</td>
								</tr>
								<tr>
									<td className='py-0.5 align-top font-bold'>15.</td>
									<td className='py-0.5 align-top'>Nama Wali Peserta Didik</td>
									<td className='py-0.5 text-center align-top'>:</td>
									<td className='py-0.5'>
										{renderFieldOrFormatted(
											bio.namaWali,
											<InlineInput
												value={siswa.nama_wali || siswa.wali_siswa || ''}
												onChange={(val) => onChangeField('nama_wali', val)}
												placeholder='Isi jika tinggal bersama wali'
											/>
										)}
									</td>
								</tr>
								<tr>
									<td className='py-0.5 align-top font-bold'>16.</td>
									<td className='py-0.5 align-top'>Alamat Wali Peserta Didik</td>
									<td className='py-0.5 text-center align-top'>:</td>
									<td className='py-0.5 align-top leading-snug'>
										{renderFieldOrFormatted(
											bio.alamatWali,
											<InlineInput
												value={siswa.alamat_wali}
												onChange={(val) => onChangeField('alamat_wali', val)}
												placeholder='Alamat wali (opsional)'
											/>
										)}
									</td>
								</tr>
								<tr>
									<td />
									<td className='py-0.5 align-top'>Nomor Telpon Wali</td>
									<td className='py-0.5 text-center align-top'>:</td>
									<td className='py-0.5'>
										{renderFieldOrFormatted(
											bio.teleponWali,
											<InlineInput
												value={siswa.telepon_wali}
												onChange={(val) => onChangeField('telepon_wali', val)}
												placeholder='Nomor telepon wali (opsional)'
												className='max-w-[220px]'
											/>
										)}
									</td>
								</tr>
								<tr>
									<td className='py-0.5 align-top font-bold'>17.</td>
									<td className='py-0.5 align-top'>Pekerjaan Wali Peserta Didik</td>
									<td className='py-0.5 text-center align-top'>:</td>
									<td className='py-0.5'>
										{renderFieldOrFormatted(
											bio.pekerjaanWali,
											<InlineInput
												value={siswa.pekerjaan_wali}
												onChange={(val) => onChangeField('pekerjaan_wali', val)}
												placeholder='Pekerjaan wali (opsional)'
											/>
										)}
									</td>
								</tr>
							</tbody>
						</table>
					</div>

					<div className='flex items-end justify-between px-8 mt-4'>
						<div
							className='border-2 border-black flex flex-col items-center justify-center text-center text-xs font-bold text-gray-500 bg-gray-50'
							style={{ width: '3cm', height: '4cm' }}>
							<span>Foto</span>
							<span>3 x 4 cm</span>
						</div>

						<div className='text-center leading-snug' style={{ width: '260px' }}>
							<p className='text-[10pt] mb-1'>
								{tempatBiodataDisplay}, {bio.diterimaPadaTanggal}
							</p>
							<p className='text-[10pt] font-semibold mb-12'>Kepala Sekolah,</p>
							<p className='text-[10.5pt] font-bold underline'>{sekolah.nama_kepsek || '-'}</p>
							<p className='text-[9.5pt]'>NIP. {sekolah.nip_kepsek || '-'}</p>
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
