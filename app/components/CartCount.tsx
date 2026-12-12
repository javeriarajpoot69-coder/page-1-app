'use client';
// Small number next to the Cart icon: how many items are in the cart.
// The cart is kept in the browser (localStorage, key 'metro_cart'), so this
// component reads it there and updates itself whenever the cart changes.
import { useEffect, useState } from 'react';

const CART_KEY = 'metro_cart';

function readCount(): number {
  try {
    const cart: { qty: number }[] = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    return cart.reduce((sum, line) => sum + (Number(line.qty) || 0), 0);
  } catch {
    return 0;
  }
}

export default function CartCount() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    const update = () => setCount(readCount());
    update();
    // Another tab changed the cart, or the customer came back to this tab
    window.addEventListener('storage', update);
    window.addEventListener('focus', update);
    // Same tab: check every second, so Add to cart / Remove show at once
    const timer = window.setInterval(update, 1000);
    return () => {
      window.removeEventListener('storage', update);
      window.removeEventListener('focus', update);
      window.clearInterval(timer);
    };
  }, []);

  if (count === 0) return null;

  return (
    <span
      aria-label={`${count} items in cart`}
      className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-stone-900 px-1 text-[10px] font-semibold leading-none text-white"
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}
