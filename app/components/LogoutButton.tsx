'use client';

import { useRouter } from 'next/navigation';
import { createClient } from '@/app/lib/supabase/client';

export default function LogoutButton() {
  const router = useRouter();

  async function logout() {
    await createClient().auth.signOut();
    router.push('/');
    router.refresh();
  }

  return (
    <button type="button" onClick={logout} className="text-sm text-gray-700 hover:text-rose-700 hover:underline">
      Log out
    </button>
  );
}
