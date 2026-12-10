import withPWAInit from "@ducanh2912/next-pwa";

const withPWA = withPWAInit({
  dest: "public",
  // SW hanya aktif di production — ini BENAR sesuai standar PWA.
  // Untuk test PWA: jalankan `npm run build && npm run start`
  disable: process.env.NODE_ENV === "development",
  fallbacks: {
    document: "/offline",
  },
  cacheOnFrontEndNav: true,
  aggressiveFrontEndNavCaching: false,
  // Jangan reload paksa saat online kembali — bisa memicu redirect ke login di standalone mode
  reloadOnOnline: false,
  workboxOptions: {
    runtimeCaching: [
      {
        // Navigasi halaman (GET): NetworkFirst agar selalu fresh, fallback ke cache
        urlPattern: /^\/(?!api\/).*/i,
        handler: 'NetworkFirst',
        method: 'GET',
        options: {
          cacheName: 'pages-cache',
          networkTimeoutSeconds: 10,
          expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 }, // 1 Hari
        },
      },
      {
        // Supabase REST (GET data DB): NetworkFirst agar data terbaru langsung tampil seketika setelah simpan/ubah/hapus
        // PENTING: Mengecualikan auth/v1/ agar refresh token & login tidak di-cache/di-intercept SW.
        urlPattern: /^https:\/\/.*\.supabase\.co\/rest\/v1\/.*/i,
        handler: 'NetworkFirst',
        method: 'GET',
        options: {
          cacheName: 'supabase-api',
          networkTimeoutSeconds: 4,
          expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 7 }, // 7 Hari
        },
      },
      {
        // Supabase Storage (Gambar / Lampiran): StaleWhileRevalidate untuk load cepat aset media
        urlPattern: /^https:\/\/.*\.supabase\.co\/storage\/v1\/.*/i,
        handler: 'StaleWhileRevalidate',
        method: 'GET',
        options: {
          cacheName: 'supabase-storage',
          expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 7 }, // 7 Hari
        },
      },
      {
        // Internal API (GET saja): NetworkFirst agar data selalu terkini
        // Kecualikan /api/backup agar proses download Excel tidak kena timeout 5s SW atau memenuhi Cache Storage
        urlPattern: /\/api\/(?!backup).*/i,
        handler: 'NetworkFirst',
        method: 'GET',
        options: {
          cacheName: 'internal-api-cache',
          networkTimeoutSeconds: 5,
          expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 }, // 1 Hari
        },
      },
      {
        // Aset statis (GET saja): CacheFirst karena tidak berubah antar deploy
        urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp|ico|woff2?)$/i,
        handler: 'CacheFirst',
        method: 'GET',
        options: {
          cacheName: 'static-assets',
          expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 }, // 30 Hari
        },
      },
    ],
  },
});

/** @type {import('next').NextConfig} */
const nextConfig = {
	compiler: {
		styledComponents: true,
	},
	// CATATAN: `turbopack: {}` DIHAPUS — Turbopack tidak mendukung webpack plugins,
	// dan @ducanh2912/next-pwa bekerja via Workbox (webpack plugin).
	// Turbopack tetap aktif di `npm run dev` via CLI flag, ini tidak berpengaruh ke production build.
	devIndicators: {
		appIsrStatus: false,
		buildActivity: false,
	},
};

export default withPWA(nextConfig);
