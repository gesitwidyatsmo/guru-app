import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { supabaseAdmin } from '@/utils/supabase/admin';
import { getERaporAuth } from '@/lib/eraporAuth';

async function logoutHandler(req) {
	try {
		// Catat waktu logout terakhir sebelum sesi Supabase dihapus
		try {
			const auth = await getERaporAuth(req, supabaseAdmin);
			if (auth?.userId) {
				const { error: logoutErr } = await supabaseAdmin
					.from('users')
					.update({ last_logout_at: new Date().toISOString() })
					.eq('id_user', auth.userId);
				if (logoutErr) {
					console.warn('Skip update last_logout_at saat logout:', logoutErr.message);
				}
			}
		} catch (trackErr) {
			console.warn('Skip tracking logout:', trackErr?.message);
		}

		const supabase = await createClient();
		
		// Logout dari sesi Supabase Auth
		await supabase.auth.signOut();

		const response = NextResponse.json({ message: 'Berhasil logout' }, { status: 200 });

		// Bersihkan cookie legacy 'token' jika masih tersisa
		response.cookies.set('token', '', { expires: new Date(0), path: '/' });

		// Bersihkan cookie sesi kustom — WAJIB agar middleware tidak salah baca state
		response.cookies.set('auth_session_valid', '', {
			expires: new Date(0),
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
		});
		response.cookies.set('auth_session_token', '', {
			expires: new Date(0),
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
		});

		response.cookies.set('user_id', '', { expires: new Date(0), path: '/' });
		response.cookies.set('user_role', '', { expires: new Date(0), path: '/' });
		response.cookies.set('user_name', '', { expires: new Date(0), path: '/' });

		return response;
	} catch (error) {
		console.error('Logout error:', error);
		return NextResponse.json({ error: 'Gagal logout' }, { status: 500 });
	}
}

export const GET = logoutHandler;
export const POST = logoutHandler;
