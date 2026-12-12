// Site header: shown on every page.
import Link from 'next/link';
import { connection } from 'next/server';
import { createClient } from '@/app/lib/supabase/server';
import LogoutButton from './LogoutButton';
import CartCount from './CartCount';
import RegionSelect from './RegionSelect';

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6}
      strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <path d={d} />
    </svg>
  );
}

const USER_ICON = 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0';
const BAG_ICON = 'M6 8h12l-1 13H7L6 8zM9 8V6a3 3 0 0 1 6 0v2';

export default async function Header() {
  await connection(); // always build the header fresh, because it shows whether the user is logged in
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;

  const navLink = 'relative py-1 text-sm text-stone-600 transition hover:text-stone-900 ' +
    'after:absolute after:-bottom-0.5 after:left-0 after:h-px after:w-0 after:bg-rose-700 after:transition-all hover:after:w-full';

  return (
    <header className="sticky top-0 z-30">
      {/* Announcement bar */}
      <div className="bg-stone-900 px-4 py-2 text-center text-xs tracking-wide text-stone-200">
        Free delivery on orders over Rs 10,000 &nbsp;·&nbsp; Cash on delivery across Pakistan
      </div>

      {/* Main bar */}
      <div className="border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="mx-auto grid max-w-6xl grid-cols-3 items-center px-6 py-4">
          <nav className="flex items-center gap-6">
            <Link href="/" className={navLink}>Home</Link>
            <Link href="/#shop" className={navLink}>Shop</Link>
          </nav>

          <Link href="/" className="text-center font-serif text-xl tracking-[0.25em] text-stone-900 md:text-2xl">
            METRO SHOES
          </Link>

          <div className="flex items-center justify-end gap-5 text-stone-700">
            {user ? (
              <>
                <Link href="/account" className="flex items-center gap-2 transition hover:text-rose-700" title="My account">
                  <Icon d={USER_ICON} />
                  <span className="hidden text-sm md:inline">My account</span>
                </Link>
                <span className="hidden md:inline"><LogoutButton /></span>
              </>
            ) : (
              <>
                <Link href="/login" className="flex items-center gap-2 transition hover:text-rose-700" title="Log in">
                  <Icon d={USER_ICON} />
                  <span className="hidden text-sm md:inline">Log in</span>
                </Link>
                <Link href="/register"
                  className="hidden rounded-full bg-stone-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 md:inline-block">
                  Register
                </Link>
              </>
            )}
            <RegionSelect />
            <Link href="/cart" className="flex items-center gap-2 transition hover:text-rose-700" title="Cart">
              <span className="relative">
                <Icon d={BAG_ICON} />
                <CartCount />
              </span>
              <span className="hidden text-sm md:inline">Cart</span>
            </Link>
          </div>
        </div>
      </div>
    </header>
  );
}
