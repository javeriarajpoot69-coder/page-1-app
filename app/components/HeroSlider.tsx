'use client';
// Home page banner: three slides that change every 6 seconds.
// Customers can also use the arrows or the dots. It pauses when the mouse is on it.
import { useEffect, useState } from 'react';

type Slide = { image: string; kicker: string; title: string; text: string; button: string; action: 'shop' | 'sale' };

const SLIDES: Slide[] = [
  {
    image: '/products/MS-CL-001.jpg',
    kicker: 'New season collection',
    title: 'Step out in style.',
    text: 'Footwear, handbags and accessories for every occasion, delivered across Pakistan and the UK.',
    button: 'Shop the collection',
    action: 'shop',
  },
  {
    image: '/products/MS-TT-001.jpg',
    kicker: 'Handbags',
    title: 'Carry it beautifully.',
    text: 'Totes, clutches and shoulder bags in timeless colours. Add a bag to your shoes and save 10%.',
    button: 'Shop handbags',
    action: 'shop',
  },
  {
    image: '/products/MS-FL-001.jpg',
    kicker: 'Limited time',
    title: 'The sale is on.',
    text: 'Hand-embroidered khussa and silk scarves at reduced prices, while stock lasts.',
    button: 'Shop the sale',
    action: 'sale',
  },
];

export default function HeroSlider({ onShop, onSale }: { onShop: () => void; onSale: () => void }) {
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => setCurrent((c) => (c + 1) % SLIDES.length), 6000);
    return () => clearInterval(timer);
  }, [paused]);

  const go = (step: number) => setCurrent((c) => (c + step + SLIDES.length) % SLIDES.length);

  return (
    <section className="relative h-[480px] overflow-hidden bg-stone-900 text-white md:h-[560px]"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      {SLIDES.map((s, i) => (
        <div key={s.title} aria-hidden={i !== current}
          className={`absolute inset-0 transition-opacity duration-1000 ${i === current ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={s.image} alt=""
            className={`h-full w-full object-cover transition-transform duration-[6000ms] ease-out ${i === current ? 'scale-100' : 'scale-100'}`} />
          <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/45 to-black/10" />
          <div className="absolute inset-0 mx-auto flex max-w-6xl items-center px-6">
            <div className={`max-w-lg transition duration-700 ${i === current ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0'}`}>
              <p className="text-xs font-semibold uppercase tracking-[0.3em] text-rose-300">{s.kicker}</p>
              <h1 className="mt-4 font-serif text-4xl leading-tight md:text-6xl">{s.title}</h1>
              <p className="mt-5 text-stone-200">{s.text}</p>
              <button type="button" onClick={s.action === 'sale' ? onSale : onShop}
                className="mt-8 rounded-full bg-white px-7 py-3 text-sm font-semibold text-stone-900 transition hover:bg-rose-700 hover:text-white">
                {s.button}
              </button>
            </div>
          </div>
        </div>
      ))}

      <button type="button" aria-label="Previous slide" onClick={() => go(-1)}
        className="absolute left-4 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/40 text-xl transition hover:bg-white hover:text-stone-900 md:flex">
        &#8249;
      </button>
      <button type="button" aria-label="Next slide" onClick={() => go(1)}
        className="absolute right-4 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/40 text-xl transition hover:bg-white hover:text-stone-900 md:flex">
        &#8250;
      </button>

      <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 gap-2">
        {SLIDES.map((s, i) => (
          <button key={s.title} type="button" aria-label={`Go to slide ${i + 1}`} onClick={() => setCurrent(i)}
            className={`h-1.5 rounded-full transition-all duration-500 ${i === current ? 'w-10 bg-white' : 'w-4 bg-white/50 hover:bg-white/80'}`} />
        ))}
      </div>
    </section>
  );
}
