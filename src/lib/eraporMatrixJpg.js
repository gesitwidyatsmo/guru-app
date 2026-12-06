const PADDING = 28;
const HEADER_HEIGHT = 74;
const LEGEND_HEIGHT = 34;
const FOOTER_HEIGHT = 36;
const FIRST_COL_WIDTH = 240;
const CLASS_COL_WIDTH = 84;
const TABLE_HEADER_HEIGHT = 38;
const WALI_DIVIDER_HEIGHT = 28;
const ROW_HEIGHT = 44;

const STATUS_STYLE = {
	selesai: { bg: '#A7F3D0', text: '#064E3B' },
	parsial: { bg: '#FDE68A', text: '#78350F' },
	belum: { bg: '#FECDD3', text: '#881337' },
};

function getModeSubtitle(matrixMode) {
	if (matrixMode === 'kuan') return 'Mode: Nilai Kuantitatif (Angka)';
	if (matrixMode === 'kual') return 'Mode: Nilai Kualitatif (Deskripsi)';
	return 'Mode: Kuantitatif (Angka) & Kualitatif (Deskripsi)';
}

function getModeFileTag(matrixMode) {
	if (matrixMode === 'kuan') return 'Kuantitatif';
	if (matrixMode === 'kual') return 'Kualitatif';
	return 'Kuan_Kual';
}

function drawRoundedRect(ctx, x, y, w, h, r) {
	const radius = Math.min(r, w / 2, h / 2);
	ctx.beginPath();
	ctx.moveTo(x + radius, y);
	ctx.lineTo(x + w - radius, y);
	ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
	ctx.lineTo(x + w, y + h - radius);
	ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
	ctx.lineTo(x + radius, y + h);
	ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
	ctx.lineTo(x, y + radius);
	ctx.quadraticCurveTo(x, y, x + radius, y);
	ctx.closePath();
}

function truncateText(ctx, text, maxWidth) {
	const str = String(text || '');
	if (!str) return '';
	if (ctx.measureText(str).width <= maxWidth) return str;
	let out = str;
	while (out.length > 1 && ctx.measureText(`${out}...`).width > maxWidth) {
		out = out.slice(0, -1);
	}
	return `${out}...`;
}

/**
 * Menghitung dimensi kanvas tabel matriks Mapel × Kelas.
 */
export function computeMatrixCanvasMetrics({ mapelCount = 0, kelasCount = 0, waliRowCount = 0 } = {}) {
	const safeMapel = Math.max(0, Number(mapelCount) || 0);
	const safeKelas = Math.max(0, Number(kelasCount) || 0);
	const safeWali = Math.max(0, Number(waliRowCount) || 0);
	const waliSectionHeaderHeight = safeWali > 0 ? WALI_DIVIDER_HEIGHT : 0;
	const tableWidth = FIRST_COL_WIDTH + safeKelas * CLASS_COL_WIDTH;
	const tableHeight = TABLE_HEADER_HEIGHT + safeMapel * ROW_HEIGHT + waliSectionHeaderHeight + safeWali * ROW_HEIGHT;
	const width = Math.max(tableWidth + PADDING * 2, 760);
	const height = PADDING * 2 + HEADER_HEIGHT + LEGEND_HEIGHT + tableHeight + FOOTER_HEIGHT;
	return {
		width,
		height,
		tableWidth,
		tableHeight,
		firstColWidth: FIRST_COL_WIDTH,
		classColWidth: CLASS_COL_WIDTH,
		rowHeight: ROW_HEIGHT,
		tableHeaderHeight: TABLE_HEADER_HEIGHT,
		waliSectionHeaderHeight,
		padding: PADDING,
		headerHeight: HEADER_HEIGHT,
		legendHeight: LEGEND_HEIGHT,
		footerHeight: FOOTER_HEIGHT,
	};
}

/**
 * Merender tabel Matriks Mapel × Kelas ke HTML5 Canvas dan mengunduh gambar JPG resolusi tinggi.
 */
export function exportMatrixTableToJpg({
	matrix,
	matrixMode = 'both',
	tahunAjaran = '',
	semester = 1,
	summary = null,
} = {}) {
	if (typeof document === 'undefined') {
		throw new Error('Export JPG hanya tersedia di browser.');
	}
	const mapels = matrix?.mapels || [];
	const kelas = matrix?.kelas || [];
	const cells = matrix?.cells || {};
	const waliRows = matrix?.wali_rows || [];
	const waliCells = matrix?.wali_cells || {};

	if (mapels.length === 0 || kelas.length === 0) {
		throw new Error('Data matriks Mapel × Kelas masih kosong.');
	}

	const metrics = computeMatrixCanvasMetrics({
		mapelCount: mapels.length,
		kelasCount: kelas.length,
		waliRowCount: waliRows.length,
	});
	const scale = 2;

	const canvas = document.createElement('canvas');
	canvas.width = metrics.width * scale;
	canvas.height = metrics.height * scale;

	const ctx = canvas.getContext('2d');
	if (!ctx) {
		throw new Error('Canvas 2D tidak didukung pada browser ini.');
	}

	ctx.scale(scale, scale);

	// White background (JPEG tidak mendukung transparansi)
	ctx.fillStyle = '#FFFFFF';
	ctx.fillRect(0, 0, metrics.width, metrics.height);

	// 1. Header
	const startX = PADDING;
	let curY = PADDING;

	ctx.fillStyle = '#000000';
	ctx.font = 'bold 18px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
	ctx.textBaseline = 'top';
	ctx.fillText('MATRIKS KELENGKAPAN E-RAPOR (MAPEL × KELAS)', startX, curY);

	ctx.fillStyle = '#374151';
	ctx.font = 'bold 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
	ctx.fillText(
		`${getModeSubtitle(matrixMode)}  •  Periode: ${tahunAjaran || '-'} (Semester ${semester})`,
		startX,
		curY + 26
	);

	const printedLabel = `Dicetak: ${new Date().toLocaleString('id-ID', {
		day: '2-digit',
		month: 'short',
		year: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
	})}`;
	ctx.fillStyle = '#6B7280';
	ctx.font = '600 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
	ctx.fillText(printedLabel, startX, curY + 46);

	curY += HEADER_HEIGHT;

	// 2. Legend
	const legendItems = [
		{ label: '100% Lengkap', bg: '#A7F3D0' },
		{ label: 'Parsial', bg: '#FDE68A' },
		{ label: 'Belum', bg: '#FECDD3' },
		{ label: '— Tidak Diajar', bg: '#F3F4F6' },
	];

	let legX = startX;
	ctx.font = 'bold 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
	legendItems.forEach((item) => {
		const textW = ctx.measureText(item.label).width;
		const boxW = textW + 16;
		drawRoundedRect(ctx, legX, curY, boxW, 22, 5);
		ctx.fillStyle = item.bg;
		ctx.fill();
		ctx.strokeStyle = '#000000';
		ctx.lineWidth = 1;
		ctx.stroke();

		ctx.fillStyle = '#111827';
		ctx.textBaseline = 'middle';
		ctx.textAlign = 'center';
		ctx.fillText(item.label, legX + boxW / 2, curY + 11);
		legX += boxW + 8;
	});

	if (matrixMode === 'both') {
		ctx.fillStyle = '#374151';
		ctx.textAlign = 'left';
		ctx.textBaseline = 'middle';
		ctx.font = 'bold 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
		ctx.fillText('A = Kuantitatif (Angka)   D = Kualitatif (Deskripsi)', legX + 6, curY + 11);
	}

	curY += LEGEND_HEIGHT;

	// 3. Table Header
	const tableTopY = curY;
	ctx.fillStyle = '#FEF08A';
	ctx.fillRect(startX, tableTopY, metrics.tableWidth, TABLE_HEADER_HEIGHT);

	ctx.strokeStyle = '#000000';
	ctx.lineWidth = 1.5;
	ctx.strokeRect(startX, tableTopY, metrics.tableWidth, TABLE_HEADER_HEIGHT);

	// First col header
	ctx.fillStyle = '#000000';
	ctx.font = 'bold 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
	ctx.textAlign = 'left';
	ctx.textBaseline = 'middle';
	ctx.fillText('MATA PELAJARAN', startX + 12, tableTopY + TABLE_HEADER_HEIGHT / 2);

	// Class headers
	kelas.forEach((k, colIdx) => {
		const colX = startX + FIRST_COL_WIDTH + colIdx * CLASS_COL_WIDTH;
		ctx.beginPath();
		ctx.moveTo(colX, tableTopY);
		ctx.lineTo(colX, tableTopY + TABLE_HEADER_HEIGHT);
		ctx.strokeStyle = colIdx === 0 ? '#000000' : 'rgba(0,0,0,0.35)';
		ctx.lineWidth = colIdx === 0 ? 1.5 : 1;
		ctx.stroke();

		ctx.fillStyle = '#000000';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.font = 'bold 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
		ctx.fillText(
			truncateText(ctx, k.nama_kelas, CLASS_COL_WIDTH - 10),
			colX + CLASS_COL_WIDTH / 2,
			tableTopY + TABLE_HEADER_HEIGHT / 2
		);
	});

	curY += TABLE_HEADER_HEIGHT;

	// 4. Table Rows
	mapels.forEach((m, rowIdx) => {
		const rowY = curY + rowIdx * ROW_HEIGHT;

		// Row background
		ctx.fillStyle = rowIdx % 2 === 0 ? '#FFFFFF' : '#FAFAFA';
		ctx.fillRect(startX, rowY, metrics.tableWidth, ROW_HEIGHT);

		// Bottom border
		ctx.beginPath();
		ctx.moveTo(startX, rowY + ROW_HEIGHT);
		ctx.lineTo(startX + metrics.tableWidth, rowY + ROW_HEIGHT);
		ctx.strokeStyle = '#D1D5DB';
		ctx.lineWidth = 1;
		ctx.stroke();

		// Subject name + official name
		const hasResmi = m.nama_resmi && m.nama_resmi !== m.mapel;
		ctx.textAlign = 'left';
		ctx.textBaseline = 'middle';
		ctx.fillStyle = '#000000';
		ctx.font = 'bold 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
		ctx.fillText(
			truncateText(ctx, m.mapel, FIRST_COL_WIDTH - 20),
			startX + 12,
			hasResmi ? rowY + 15 : rowY + ROW_HEIGHT / 2
		);
		if (hasResmi) {
			ctx.fillStyle = '#6B7280';
			ctx.font = '500 10px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
			ctx.fillText(truncateText(ctx, m.nama_resmi, FIRST_COL_WIDTH - 20), startX + 12, rowY + 31);
		}

		// Cells
		kelas.forEach((k, colIdx) => {
			const colX = startX + FIRST_COL_WIDTH + colIdx * CLASS_COL_WIDTH;
			const cell = cells[`${k.id}__${m.id}`];

			if (!cell) {
				ctx.fillStyle = '#F3F4F6';
				ctx.fillRect(colX, rowY, CLASS_COL_WIDTH, ROW_HEIGHT - 1);
				ctx.fillStyle = '#9CA3AF';
				ctx.font = 'bold 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
				ctx.textAlign = 'center';
				ctx.textBaseline = 'middle';
				ctx.fillText('—', colX + CLASS_COL_WIDTH / 2, rowY + ROW_HEIGHT / 2);
			} else if (matrixMode === 'kuan' || matrixMode === 'kual') {
				const st = matrixMode === 'kuan' ? cell.kuan_status : cell.kual_status;
				const cnt = matrixMode === 'kuan' ? cell.kuan_count : cell.kual_count;
				const palette = STATUS_STYLE[st] || STATUS_STYLE.belum;
				const badgeW = CLASS_COL_WIDTH - 14;
				const badgeH = 24;
				const bx = colX + 7;
				const by = rowY + (ROW_HEIGHT - badgeH) / 2;

				drawRoundedRect(ctx, bx, by, badgeW, badgeH, 6);
				ctx.fillStyle = palette.bg;
				ctx.fill();
				ctx.strokeStyle = '#000000';
				ctx.lineWidth = 1;
				ctx.stroke();

				ctx.fillStyle = palette.text;
				ctx.font = 'bold 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
				ctx.textAlign = 'center';
				ctx.textBaseline = 'middle';
				ctx.fillText(`${cnt}/${cell.total_siswa}`, colX + CLASS_COL_WIDTH / 2, rowY + ROW_HEIGHT / 2);
			} else {
				// 'both' mode: A & D badges side by side
				const kuanPal = STATUS_STYLE[cell.kuan_status] || STATUS_STYLE.belum;
				const kualPal = STATUS_STYLE[cell.kual_status] || STATUS_STYLE.belum;
				const badgeW = 28;
				const badgeH = 22;
				const gap = 5;
				const totalGroupW = badgeW * 2 + gap;
				const bx1 = colX + (CLASS_COL_WIDTH - totalGroupW) / 2;
				const bx2 = bx1 + badgeW + gap;
				const by = rowY + (ROW_HEIGHT - badgeH) / 2;

				drawRoundedRect(ctx, bx1, by, badgeW, badgeH, 5);
				ctx.fillStyle = kuanPal.bg;
				ctx.fill();
				ctx.strokeStyle = '#000000';
				ctx.lineWidth = 1;
				ctx.stroke();

				ctx.fillStyle = kuanPal.text;
				ctx.font = 'bold 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
				ctx.textAlign = 'center';
				ctx.textBaseline = 'middle';
				ctx.fillText('A', bx1 + badgeW / 2, rowY + ROW_HEIGHT / 2);

				drawRoundedRect(ctx, bx2, by, badgeW, badgeH, 5);
				ctx.fillStyle = kualPal.bg;
				ctx.fill();
				ctx.strokeStyle = '#000000';
				ctx.lineWidth = 1;
				ctx.stroke();

				ctx.fillStyle = kualPal.text;
				ctx.fillText('D', bx2 + badgeW / 2, rowY + ROW_HEIGHT / 2);
			}

			// Vertical cell border
			ctx.beginPath();
			ctx.moveTo(colX, rowY);
			ctx.lineTo(colX, rowY + ROW_HEIGHT);
			ctx.strokeStyle = colIdx === 0 ? '#000000' : '#E5E7EB';
			ctx.lineWidth = colIdx === 0 ? 1.5 : 1;
			ctx.stroke();
		});
	});

	// 4b. Wali Kelas Rows (Ekstrakurikuler, Absensi, Catatan Wali)
	if (waliRows.length > 0) {
		const dividerY = curY + mapels.length * ROW_HEIGHT;
		ctx.fillStyle = '#CCFBF1';
		ctx.fillRect(startX, dividerY, metrics.tableWidth, WALI_DIVIDER_HEIGHT);
		ctx.strokeStyle = '#000000';
		ctx.lineWidth = 1.5;
		ctx.strokeRect(startX, dividerY, metrics.tableWidth, WALI_DIVIDER_HEIGHT);

		ctx.fillStyle = '#134E4A';
		ctx.font = 'bold 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
		ctx.textAlign = 'left';
		ctx.textBaseline = 'middle';
		ctx.fillText(
			'EKSTRAKURIKULER & DATA WALI KELAS',
			startX + 12,
			dividerY + WALI_DIVIDER_HEIGHT / 2
		);

		const waliStartY = dividerY + WALI_DIVIDER_HEIGHT;
		waliRows.forEach((wRow, rowIdx) => {
			const rowY = waliStartY + rowIdx * ROW_HEIGHT;
			ctx.fillStyle = rowIdx % 2 === 0 ? '#FFFFFF' : '#F0FDFA';
			ctx.fillRect(startX, rowY, metrics.tableWidth, ROW_HEIGHT);

			ctx.beginPath();
			ctx.moveTo(startX, rowY + ROW_HEIGHT);
			ctx.lineTo(startX + metrics.tableWidth, rowY + ROW_HEIGHT);
			ctx.strokeStyle = '#D1D5DB';
			ctx.lineWidth = 1;
			ctx.stroke();

			ctx.textAlign = 'left';
			ctx.textBaseline = 'middle';
			ctx.fillStyle = '#000000';
			ctx.font = 'bold 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
			ctx.fillText(
				truncateText(ctx, wRow.label, FIRST_COL_WIDTH - 20),
				startX + 12,
				wRow.sublabel ? rowY + 15 : rowY + ROW_HEIGHT / 2
			);
			if (wRow.sublabel) {
				ctx.fillStyle = '#0F766E';
				ctx.font = '600 10px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
				ctx.fillText(truncateText(ctx, wRow.sublabel, FIRST_COL_WIDTH - 20), startX + 12, rowY + 31);
			}

			kelas.forEach((k, colIdx) => {
				const colX = startX + FIRST_COL_WIDTH + colIdx * CLASS_COL_WIDTH;
				const cell = waliCells[`${k.id}__${wRow.id}`];

				if (!cell) {
					ctx.fillStyle = '#F3F4F6';
					ctx.fillRect(colX, rowY, CLASS_COL_WIDTH, ROW_HEIGHT - 1);
					ctx.fillStyle = '#9CA3AF';
					ctx.font = 'bold 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
					ctx.textAlign = 'center';
					ctx.textBaseline = 'middle';
					ctx.fillText('—', colX + CLASS_COL_WIDTH / 2, rowY + ROW_HEIGHT / 2);
				} else {
					const palette = STATUS_STYLE[cell.status] || STATUS_STYLE.belum;
					const badgeW = CLASS_COL_WIDTH - 14;
					const badgeH = 24;
					const bx = colX + 7;
					const by = rowY + (ROW_HEIGHT - badgeH) / 2;

					drawRoundedRect(ctx, bx, by, badgeW, badgeH, 6);
					ctx.fillStyle = palette.bg;
					ctx.fill();
					ctx.strokeStyle = '#000000';
					ctx.lineWidth = 1;
					ctx.stroke();

					ctx.fillStyle = palette.text;
					ctx.font = 'bold 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
					ctx.textAlign = 'center';
					ctx.textBaseline = 'middle';
					ctx.fillText(`${cell.count}/${cell.total_siswa}`, colX + CLASS_COL_WIDTH / 2, rowY + ROW_HEIGHT / 2);
				}

				ctx.beginPath();
				ctx.moveTo(colX, rowY);
				ctx.lineTo(colX, rowY + ROW_HEIGHT);
				ctx.strokeStyle = colIdx === 0 ? '#000000' : '#E5E7EB';
				ctx.lineWidth = colIdx === 0 ? 1.5 : 1;
				ctx.stroke();
			});
		});
	}

	// Outer table border
	ctx.strokeStyle = '#000000';
	ctx.lineWidth = 1.5;
	ctx.strokeRect(startX, tableTopY, metrics.tableWidth, metrics.tableHeight);

	// 5. Footer summary
	if (summary) {
		const footerY = tableTopY + metrics.tableHeight + 16;
		ctx.fillStyle = '#374151';
		ctx.font = 'bold 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
		ctx.textAlign = 'left';
		ctx.textBaseline = 'top';
		const footerText = `Ringkasan: Kuantitatif Selesai ${summary.mapel_kuantitatif_selesai}/${summary.total_mapel_kelas} (${summary.persen_kuantitatif}%)  •  Kualitatif Selesai ${summary.mapel_kualitatif_selesai}/${summary.total_mapel_kelas} (${summary.persen_kualitatif}%)  •  Kelas Selesai Print ${summary.kelas_printed_complete}/${summary.total_kelas}`;
		ctx.fillText(footerText, startX, footerY);
	}

	const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
	const safeTa = String(tahunAjaran || 'periode').replace(/[^\w.-]+/g, '-');
	const filename = `Matriks_ERapor_${getModeFileTag(matrixMode)}_${safeTa}_Sem${semester}.jpg`;

	const link = document.createElement('a');
	link.href = dataUrl;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);

	return filename;
}
