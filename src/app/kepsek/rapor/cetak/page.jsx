'use client';

import RaporPrintWorkspace from '@/components/erapor/RaporPrintWorkspace';

export default function KepsekCetakRaporPage() {
	return (
		<div className='max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16'>
			<RaporPrintWorkspace
				mode='kurikulum'
				backHref='/kepsek/titimangsa'
				backLabel='Kembali ke Titimangsa & Pejabat Rapor'
			/>
		</div>
	);
}
