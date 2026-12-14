import { definePlugin, defineTool } from '@friday/adapter-kit';
import { z } from 'zod';

/**
 * Live public data for business context, from free services that need no key:
 * Open-Meteo (geocoding and weather forecasts) and ExchangeRate-API's open endpoint.
 */

type Fetch = typeof fetch;

async function getJson<T>(url: string, fetcher: Fetch, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(10_000);
  const r = await fetcher(url, {
    headers: { accept: 'application/json', 'user-agent': 'friday-business-agent' },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return (await r.json()) as T;
}

const WMO: Record<number, string> = {
  0: 'clear',
  1: 'mostly clear',
  2: 'partly cloudy',
  3: 'overcast',
  45: 'fog',
  48: 'fog',
  51: 'light drizzle',
  53: 'drizzle',
  55: 'heavy drizzle',
  61: 'light rain',
  63: 'rain',
  65: 'heavy rain',
  66: 'freezing rain',
  67: 'freezing rain',
  71: 'light snow',
  73: 'snow',
  75: 'heavy snow',
  77: 'snow grains',
  80: 'rain showers',
  81: 'rain showers',
  82: 'violent rain showers',
  85: 'snow showers',
  86: 'snow showers',
  95: 'thunderstorm',
  96: 'thunderstorm with hail',
  99: 'thunderstorm with hail',
};

export interface Forecast {
  place: string;
  country: string;
  days: {
    date: string;
    summary: string;
    minC: number;
    maxC: number;
    rainMm: number;
    rainChance: number | null;
  }[];
}

export async function forecast(
  city: string,
  days: number,
  fetcher: Fetch = fetch,
  signal?: AbortSignal,
): Promise<Forecast> {
  const geo = await getJson<{
    results?: {
      name: string;
      country: string;
      latitude: number;
      longitude: number;
      timezone: string;
    }[];
  }>(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en`,
    fetcher,
    signal,
  );
  const place = geo.results?.[0];
  if (!place)
    throw new Error(`No place called "${city}". Ask the owner which city the business is in.`);
  const w = await getJson<{
    daily: {
      time: string[];
      weather_code: number[];
      temperature_2m_min: number[];
      temperature_2m_max: number[];
      precipitation_sum: number[];
      precipitation_probability_max?: (number | null)[];
    };
  }>(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&daily=weather_code,temperature_2m_min,temperature_2m_max,precipitation_sum,precipitation_probability_max&timezone=${encodeURIComponent(place.timezone)}&forecast_days=${days}`,
    fetcher,
    signal,
  );
  const d = w.daily;
  return {
    place: place.name,
    country: place.country,
    days: d.time.map((date, i) => ({
      date,
      summary: WMO[d.weather_code[i] ?? -1] ?? 'mixed',
      minC: d.temperature_2m_min[i] ?? 0,
      maxC: d.temperature_2m_max[i] ?? 0,
      rainMm: d.precipitation_sum[i] ?? 0,
      rainChance: d.precipitation_probability_max?.[i] ?? null,
    })),
  };
}

export async function exchangeRate(
  from: string,
  to: string,
  fetcher: Fetch = fetch,
  signal?: AbortSignal,
) {
  const r = await getJson<{
    result: string;
    rates?: Record<string, number>;
    time_last_update_utc?: string;
  }>(
    `https://open.er-api.com/v6/latest/${encodeURIComponent(from.toUpperCase())}`,
    fetcher,
    signal,
  );
  const rate = r.rates?.[to.toUpperCase()];
  if (r.result !== 'success' || rate === undefined)
    throw new Error(`No rate from ${from} to ${to}. Use ISO currency codes like JOD, USD, EUR.`);
  return {
    from: from.toUpperCase(),
    to: to.toUpperCase(),
    rate,
    updated: r.time_last_update_utc ?? null,
  };
}

const tools = [
  defineTool({
    id: 'context.weather',
    description:
      "The weather forecast for a city, from Open-Meteo (live). Use it when weather affects the business: demand for perishable or seasonal goods, deliveries, staffing, outdoor work. Use the business's own city from what the owner told you; if you don't know it, ask.",
    risk: 'T0_READ',
    latency: 'fast',
    input: z.object({
      city: z.string().min(2).max(80),
      days: z.number().int().min(1).max(14).default(3),
    }),
    output: z.object({
      place: z.string(),
      country: z.string(),
      days: z.array(
        z.object({
          date: z.string(),
          summary: z.string(),
          minC: z.number(),
          maxC: z.number(),
          rainMm: z.number(),
          rainChance: z.number().nullable(),
        }),
      ),
    }),
    run: async ({ city, days }, ctx) => forecast(city, days, fetch, ctx.signal),
  }),
  defineTool({
    id: 'context.exchangeRate',
    description:
      'The current exchange rate between two currencies (live, updated daily). Use it when a supplier quotes in another currency, or to compare prices.',
    risk: 'T0_READ',
    latency: 'fast',
    input: z.object({
      from: z.string().length(3).describe('ISO code, e.g. USD'),
      to: z.string().length(3).describe('ISO code, e.g. JOD'),
    }),
    output: z.object({
      from: z.string(),
      to: z.string(),
      rate: z.number(),
      updated: z.string().nullable(),
    }),
    run: async ({ from, to }, ctx) => exchangeRate(from, to, fetch, ctx.signal),
  }),
];

export default definePlugin({ id: 'open-data', version: '0.1.0', tools });
