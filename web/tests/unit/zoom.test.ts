import { describe, expect, test } from 'vitest';
import { fitScale, zoomIn, zoomOut } from '../../src/zoom';

describe.each([1, 1.5, 2, 3])('with %s screen pixels for each CSS pixel', (ratio) => {
  test('a dot covers whole screen pixels when the label fits', () => {
    const pixels = fitScale(200, 390, ratio) * ratio;
    expect(pixels).toBeCloseTo(Math.round(pixels));
    expect(fitScale(200, 390, ratio) * 200).toBeLessThanOrEqual(390);
  });

  test('zoom in and zoom out always change the scale, and go back', () => {
    let scale = 1 / ratio;
    for (let i = 0; i < 5; i++) {
      const larger = zoomIn(scale, ratio);
      expect(larger).toBeGreaterThan(scale);
      expect(zoomOut(larger, ratio)).toBeCloseTo(scale);
      scale = larger;
    }
  });

  test('the zoom stops at its limits', () => {
    let scale = 1;
    for (let i = 0; i < 60; i++) scale = zoomIn(scale, ratio);
    expect(scale).toBeCloseTo(8);
    for (let i = 0; i < 90; i++) scale = zoomOut(scale, ratio);
    expect(scale).toBeCloseTo(0.1);
  });
});

test('a long label gets less than one pixel for each dot', () => {
  expect(fitScale(3000, 600, 1)).toBeCloseTo(0.2);
});
