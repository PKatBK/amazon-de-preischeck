import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parsePrice, parseGermanDate, parseShipping, asinFromHref, compareVariants, addDays,
} from '../src/lib/parse-utils.js';
import { TEXT } from '../src/lib/selectors.js';

test('parsePrice', () => {
  assert.equal(parsePrice('1.234,56 €'), 1234.56);
  assert.equal(parsePrice('29,99 €'), 29.99);
  assert.equal(parsePrice('EUR 7,5'), 7.5);
  assert.equal(parsePrice('€12.99'), 12.99);
  assert.equal(parsePrice('19 €'), 19);
  assert.equal(parsePrice(''), null);
  assert.equal(parsePrice(null), null);
});

test('parseGermanDate', () => {
  assert.equal(parseGermanDate('3. Dezember 2026'), '2026-12-03');
  assert.equal(parseGermanDate('Montag, 15. Jan. 2027'), '2027-01-15');
  assert.equal(parseGermanDate('15.01.2027'), '2027-01-15');
  assert.equal(parseGermanDate('3. März 2026'), '2026-03-03');
  // ohne Jahr: nicht vor dem Bestelldatum
  assert.equal(parseGermanDate('31. Januar', { notBefore: '2026-12-01' }), '2027-01-31');
  assert.equal(parseGermanDate('31. Februar 2026'), null);
  assert.equal(parseGermanDate('irgendwas'), null);
});

test('addDays', () => {
  assert.equal(addDays('2026-12-18', 30), '2027-01-17');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('Textmuster Rückgabe/Bestellung/Verkäufer', () => {
  assert.equal('Rückgabe möglich bis 31. Jan. 2027'.match(TEXT.returnUntil)[1], '31. Jan. 2027');
  assert.equal('Rückgabe oder Ersatz möglich bis zum 5. Januar 2027'.match(TEXT.returnUntil)[1], '5. Januar 2027');
  assert.equal('Bestellung aufgegeben 3. Dezember 2026 Summe'.match(TEXT.orderPlaced)[1], '3. Dezember 2026');
  assert.ok(TEXT.returnExpired.test('Rückgabezeitraum am 2. Dez. 2026 abgelaufen'));
  // Formulierungen der aktuellen amazon.de-Bestellübersicht
  assert.equal('Rückgabe oder Widerruf: Berechtigt bis zum 15. Januar 2027'.match(TEXT.returnUntil)[1], '15. Januar 2027');
  assert.equal('Rückgabe oder Ersatz: Berechtigt bis zum 31. Januar 2027'.match(TEXT.returnUntil)[1], '31. Januar 2027');
  assert.equal('Rückgabe oder Widerruf Geschenkbestätigung teilen'.match(TEXT.returnUntil), null);
  assert.ok(!TEXT.returnExpired.test('Rückgabe oder Widerruf Geschenkbestätigung teilen Schreib eine Produktrezension'));
  assert.ok(TEXT.returnExpired.test('Rückgabe oder Widerruf: Nicht mehr berechtigt'));
  assert.equal('Verkauf durch: Muster GmbH Rückgabe möglich bis'.match(TEXT.soldBy)[1], 'Muster GmbH');
  assert.equal('Farbe: Schwarz'.match(TEXT.variantLine)[2], 'Schwarz');
});

test('parseShipping', () => {
  assert.equal(parseShipping('KOSTENLOS'), 0);
  assert.equal(parseShipping('KOSTENLOSE Lieferung Mittwoch, 20. Dezember bei Bestellungen über 29 €'), 0);
  assert.equal(parseShipping('Lieferung für 3,99 € Freitag'), 3.99);
  assert.equal(parseShipping('4,50 €'), 4.5);
  assert.equal(parseShipping('Lieferung Freitag'), null);
});

test('asinFromHref', () => {
  assert.equal(asinFromHref('/gp/product/B0ABCDEF12?ie=UTF8&psc=1'), 'B0ABCDEF12');
  assert.equal(asinFromHref('https://www.amazon.de/Hose-Herren/dp/B0ABCDEF12/ref=x'), 'B0ABCDEF12');
  assert.equal(asinFromHref('/gp/your-account/order-details'), null);
});

test('compareVariants', () => {
  const order = [{ label: 'Farbe', value: 'Schwarz' }, { label: 'Größe', value: '32W x 30L' }];
  assert.equal(compareVariants(order, [{ label: 'Farbname', value: 'Schwarz' }, { label: 'Größe', value: '32W x 30L' }]).ok, true);
  assert.equal(compareVariants(order, [{ label: 'Farbe', value: 'Blau' }]).ok, false);
  assert.equal(compareVariants([], [{ label: 'Farbe', value: 'Blau' }]).ok, true);
  assert.equal(compareVariants(order, []).ok, true);
});
