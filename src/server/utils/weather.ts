interface CachedWeather {
  summary: string;
  expiresAt: number;
}

const WEATHER_CACHE = new Map<string, CachedWeather>();
const CACHE_TTL_MS = 15 * 60 * 1000;

function describeWmoCode(code: number, tempC: number): string {
  if (code >= 95) return `Thunderstorm (${tempC}°C — cozy warm meals, hot soups, or comfort food)`;
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return `Rainy (${tempC}°C — great for hot biryani, pakoras, chai, soups, or warm curries)`;
  }
  if (code === 45 || code === 48) return `Foggy/Misty (${tempC}°C — warm comfort dishes)`;
  if (tempC >= 32) return `Hot & Sunny (${tempC}°C — great for light meals, salads, lassi, or cool desserts)`;
  if (tempC <= 18) return `Cool/Chilly (${tempC}°C — great for hot curries, sizzling noodles, or warm desserts)`;
  if (code === 0 || code === 1) return `Clear (${tempC}°C — balanced meals or fresh favorites)`;
  return `Partly Cloudy (${tempC}°C)`;
}

export function getCachedCityWeatherSummary(lat: number, lng: number): string | null {
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cached = WEATHER_CACHE.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.summary;
  }
  return null;
}

export async function getCityWeatherContext(
  lat: number,
  lng: number,
  city: string
): Promise<string | null> {
  if (process.env.NODE_ENV === 'test') return null;
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cached = WEATHER_CACHE.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.summary;
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
      String(lat)
    )}&longitude=${encodeURIComponent(String(lng))}&current=temperature_2m,weather_code`;
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      current?: { temperature_2m?: number; weather_code?: number };
    };
    const temp = data.current?.temperature_2m;
    const code = data.current?.weather_code;
    if (typeof temp !== 'number' || typeof code !== 'number') return null;

    const summary = `${city}: ${describeWmoCode(code, Math.round(temp))}`;
    WEATHER_CACHE.set(key, { summary, expiresAt: Date.now() + CACHE_TTL_MS });
    return summary;
  } catch {
    return null;
  }
}
