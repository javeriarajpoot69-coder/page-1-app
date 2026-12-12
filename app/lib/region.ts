'use client';
// Shopping region chosen by the customer: Pakistan (PKR) or United Kingdom (GBP).
// Annexe A4: the region sets the display currency. The choice is kept in the
// browser, and every price, the cart and the checkout follow it.
import { useEffect, useState } from 'react';
import { createClient } from '@/app/lib/supabase/client';

export type Region = 'PK' | 'UK';

const REGION_KEY = 'metro_region';
const REGION_EVENT = 'metro-region-change';
const MAX_RATE_AGE_HOURS = 72; // Annexe A4: rate older than 72 hours cannot be used

export function readRegion(): Region {
  try {
    return localStorage.getItem(REGION_KEY) === 'UK' ? 'UK' : 'PK';
  } catch {
    return 'PK';
  }
}

export function saveRegion(region: Region) {
  try {
    localStorage.setItem(REGION_KEY, region);
  } catch {
    /* storage blocked: the choice lasts for this page only */
  }
  window.dispatchEvent(new Event(REGION_EVENT));
}

// Current region; updates when it is changed anywhere on the site
export function useRegion(): [Region, (r: Region) => void] {
  const [region, setRegionState] = useState<Region>('PK');
  useEffect(() => {
    const update = () => setRegionState(readRegion());
    update();
    window.addEventListener(REGION_EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(REGION_EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return [region, saveRegion];
}

// Latest PKR-per-GBP rate, or null when there is none younger than 72 hours.
// Loaded once per page and shared by every price on it.
let ratePromise: Promise<number | null> | null = null;

function loadRate(): Promise<number | null> {
  if (!ratePromise) {
    const supabase = createClient();
    ratePromise = Promise.resolve(
      supabase
        .from('exchange_rates')
        .select('pkr_per_gbp, fetched_at')
        .order('fetched_at', { ascending: false })
        .limit(1)
        .maybeSingle()
    ).then(({ data }) => {
      if (!data) return null;
      const ageHours = (Date.now() - new Date(data.fetched_at).getTime()) / 3_600_000;
      return ageHours <= MAX_RATE_AGE_HOURS ? Number(data.pkr_per_gbp) : null;
    }, () => null);
  }
  return ratePromise;
}

export function useGbpRate(): { rate: number | null; loading: boolean } {
  const [state, setState] = useState<{ rate: number | null; loading: boolean }>({ rate: null, loading: true });
  useEffect(() => {
    let alive = true;
    loadRate().then((rate) => { if (alive) setState({ rate, loading: false }); });
    return () => { alive = false; };
  }, []);
  return state;
}

// Annexe A4 conversion, shared with the cart: (PKR / rate) x 1.02, half-up
export { pkrToGbp } from '@/app/lib/pricing';
