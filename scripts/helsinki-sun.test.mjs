// The sun over Helsinki, against what the almanac says of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { daylight, helsinki, sunOver } from '../src/scripts/helsinki-sun.ts';

const near = (is, want, by) => assert.ok(Math.abs(is - want) <= by, `${is} is not ${want}`);

test('stands where it should', () => {
  const winter = sunOver(Date.parse('2026-12-21T10:19Z'));
  near(winter.high, 90 - 60.17 - 23.44, 0.3);
  near(winter.way, 180, 1.5);
  near(sunOver(Date.parse('2026-06-21T10:22Z')).high, 90 - 60.17 + 23.44, 0.3);
  // The equinox: it rises in the east.
  near(sunOver(Date.parse('2026-03-20T04:27Z')).way, 90, 3);
  // Midsummer midnight: hardly under the horizon.
  near(sunOver(Date.parse('2026-06-20T22:22Z')).high, -6.4, 0.3);
});

test('gives a light at every height, and the day is white', () => {
  assert.deepEqual(daylight(90).sky, [255, 255, 255]);
  for (let h = -90; h <= 90; h++) {
    const d = daylight(h);
    assert.ok(
      [...d.sky, ...d.low].every((v) => v >= 0 && v <= 255),
      `${h}`,
    );
    assert.ok(d.much > 0.5 && d.much <= 1 && d.red >= 1, `${h}`);
  }
});

test('knows the hour in Helsinki, summer and winter', () => {
  const at = (iso, hour) => new Date(helsinki(hour, Date.parse(iso))).toISOString().slice(11, 16);
  assert.equal(at('2026-12-25T21:00:00Z', 15), '13:00');
  assert.equal(at('2026-07-01T09:00:00Z', 15), '12:00');
});
