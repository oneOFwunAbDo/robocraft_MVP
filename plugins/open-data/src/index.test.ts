import { describe, expect, it } from 'vitest';
import { exchangeRate, forecast } from './index.js';

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('open data', () => {
  it('geocodes the city, then reads its forecast', async () => {
    const urls: string[] = [];
    const fake = (async (url: string) => {
      urls.push(url);
      if (url.includes('geocoding'))
        return reply({
          results: [
            {
              name: 'Irbid',
              country: 'Jordan',
              latitude: 32.5,
              longitude: 35.8,
              timezone: 'Asia/Amman',
            },
          ],
        });
      return reply({
        daily: {
          time: ['2026-12-15'],
          weather_code: [63],
          temperature_2m_min: [6],
          temperature_2m_max: [12],
          precipitation_sum: [8.2],
          precipitation_probability_max: [90],
        },
      });
    }) as typeof fetch;
    const f = await forecast('Irbid', 1, fake);
    expect(urls[1]).toContain('latitude=32.5');
    expect(f).toEqual({
      place: 'Irbid',
      country: 'Jordan',
      days: [
        { date: '2026-12-15', summary: 'rain', minC: 6, maxC: 12, rainMm: 8.2, rainChance: 90 },
      ],
    });
  });

  it('says so when the city is unknown', async () => {
    const fake = (async () => reply({})) as unknown as typeof fetch;
    await expect(forecast('Nowhere', 1, fake)).rejects.toThrow(/No place called "Nowhere"/);
  });

  it('reads an exchange rate, and rejects unknown codes', async () => {
    const fake = (async () =>
      reply({ result: 'success', rates: { JOD: 0.709 } })) as unknown as typeof fetch;
    expect(await exchangeRate('usd', 'jod', fake)).toMatchObject({
      from: 'USD',
      to: 'JOD',
      rate: 0.709,
    });
    await expect(exchangeRate('usd', 'xyz', fake)).rejects.toThrow(/No rate/);
  });
});
