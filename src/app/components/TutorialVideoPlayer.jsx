'use client';

import { ExternalLink, Film, Maximize2, AlertCircle } from 'lucide-react';
import { getVideoEmbedInfo } from '@/lib/tutorialUtils';

/**
 * Komponen pemutar video tutorial berbasis iframe (Google Drive `/preview` atau YouTube).
 * Mendukung daftar pilihan video sehingga pengguna bisa berganti video langsung di halaman.
 */
export default function TutorialVideoPlayer({
	videos = [],
	selectedIndex = 0,
	onSelectVideo,
	onExpandModal,
	showSelector = true,
}) {
	if (!Array.isArray(videos) || videos.length === 0) {
		return null;
	}

	const safeIndex = selectedIndex >= 0 && selectedIndex < videos.length ? selectedIndex : 0;
	const activeVideo = videos[safeIndex];
	const embedInfo = getVideoEmbedInfo(activeVideo?.url);

	return (
		<div className='space-y-3'>
			{showSelector && videos.length > 1 && (
				<div className='flex flex-wrap items-center gap-2'>
					<span className='text-xs font-black uppercase tracking-wider text-black mr-1'>
						Pilih Video:
					</span>
					{videos.map((vid, idx) => {
						const isActive = idx === safeIndex;
						return (
							<button
								key={`${vid.url}-${idx}`}
								type='button'
								onClick={() => onSelectVideo?.(idx)}
								className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 border-black text-xs font-bold transition-all cursor-pointer ${
									isActive
										? 'bg-[#F5C518] text-black shadow-[3px_3px_0px_0px_#0D0D0D] -translate-x-0.5 -translate-y-0.5'
										: 'bg-white text-gray-800 hover:bg-yellow-100 shadow-[2px_2px_0px_0px_#0D0D0D]'
								}`}>
								<Film className='w-3.5 h-3.5 shrink-0' />
								<span>{vid.judul || `Video ${idx + 1}`}</span>
							</button>
						);
					})}
				</div>
			)}

			{embedInfo.isValid ? (
				<div className='bg-white border-2 border-black rounded-2xl overflow-hidden shadow-[4px_4px_0px_0px_#0D0D0D]'>
					<div className='flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-gray-900 text-white border-b-2 border-black'>
						<div className='flex items-center gap-2 min-w-0'>
							<span className='px-2 py-0.5 bg-[#00A693] text-white text-[10px] font-black uppercase rounded border border-white/30 shrink-0'>
								{embedInfo.provider === 'gdrive' ? 'Google Drive' : 'YouTube'}
							</span>
							<span className='text-xs sm:text-sm font-bold truncate'>
								{activeVideo?.judul || `Video ${safeIndex + 1}`}
							</span>
						</div>

						<div className='flex items-center gap-2 shrink-0'>
							{onExpandModal && (
								<button
									type='button'
									onClick={() => onExpandModal(safeIndex)}
									className='inline-flex items-center gap-1 px-2.5 py-1 bg-yellow-300 text-black rounded-lg border border-black text-[11px] font-black uppercase hover:bg-yellow-400 transition-colors cursor-pointer'>
									<Maximize2 className='w-3 h-3' />
									<span>Perbesar</span>
								</button>
							)}
							{embedInfo.openUrl && (
								<a
									href={embedInfo.openUrl}
									target='_blank'
									rel='noopener noreferrer'
									className='inline-flex items-center gap-1 px-2.5 py-1 bg-white text-black rounded-lg border border-black text-[11px] font-black uppercase hover:bg-gray-100 transition-colors'>
									<ExternalLink className='w-3 h-3' />
									<span>Tab Baru</span>
								</a>
							)}
						</div>
					</div>

					<div className='relative w-full aspect-video bg-black'>
						<iframe
							key={embedInfo.embedUrl}
							src={embedInfo.embedUrl}
							title={activeVideo?.judul || 'Video Tutorial GuruApp'}
							allow='autoplay; fullscreen; picture-in-picture'
							allowFullScreen
							loading='lazy'
							className='w-full h-full border-0'
						/>
					</div>

					<div className='px-3.5 py-2 bg-[#FFF5F0] border-t-2 border-black text-[11px] font-semibold text-gray-700 flex flex-wrap items-center justify-between gap-2'>
						<span>
							💡 Jika pemutar meminta login Google, buka via tombol <strong>Tab Baru</strong> atau pastikan izin file Drive disetel ke publik (Siapa saja yang memiliki link).
						</span>
					</div>
				</div>
			) : (
				<div className='p-4 bg-rose-50 border-2 border-black rounded-xl flex items-start gap-3 text-xs font-bold text-rose-900'>
					<AlertCircle className='w-4 h-4 text-rose-600 shrink-0 mt-0.5' />
					<div className='space-y-1'>
						<p>Format tautan video tidak dapat diputar langsung di dalam aplikasi.</p>
						{embedInfo.openUrl && (
							<a
								href={embedInfo.openUrl}
								target='_blank'
								rel='noopener noreferrer'
								className='inline-flex items-center gap-1 underline text-rose-700 hover:text-rose-950'>
								<ExternalLink className='w-3.5 h-3.5' />
								<span>Buka tautan secara eksternal</span>
							</a>
						)}
					</div>
				</div>
			)}
		</div>
	);
}
