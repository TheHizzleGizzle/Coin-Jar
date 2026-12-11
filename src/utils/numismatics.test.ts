import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildArchiveBackupJson,
  buildEstateCsv,
  buildNotebookLmDossier,
  computeMeltFloor,
  evaluateCoinValuation,
  findSleeperVariety,
  getPossibleDieVarieties,
  parseArchiveBackupJson,
  summarizeEstate,
} from './numismatics';
import { INITIAL_BATCHES, INITIAL_SEED_COINS } from '../data/numismaticCatalog';

test('sleeper variety detector catches key dates while passing common siblings', () => {
  const keyDime = findSleeperVariety('mercury_dime', 1916, 'D');
  assert.ok(keyDime);
  assert.equal(keyDime.code, '1916-D_MERC');
  assert.equal(keyDime.severity, 'major_sleeper');

  const commonDime = findSleeperVariety('mercury_dime', 1916, 'P');
  assert.equal(commonDime, null);

  const keyQuarter = findSleeperVariety('washington_quarter', 1932, 'D');
  assert.ok(keyQuarter);
  assert.equal(keyQuarter.code, '1932-D_WASH');
});

test('explicit die varieties prompt for visual verification rather than false-positive auto-firing', () => {
  const autoMatch = findSleeperVariety('lincoln_wheat_cent', 1955, 'P');
  assert.equal(autoMatch, null);

  const possibilities = getPossibleDieVarieties('lincoln_wheat_cent', 1955, 'P');
  assert.equal(possibilities.length, 1);
  assert.equal(possibilities[0].code, '1955_DDO_CENT');

  const confirmedDdo = findSleeperVariety('lincoln_wheat_cent', 1955, 'P', '1955_DDO_CENT');
  assert.ok(confirmedDdo);
  assert.equal(confirmedDdo.code, '1955_DDO_CENT');
});

test('condition-band valuation scales monotonically from conservative to gem and penalizes cleaned coins', () => {
  const conservative = evaluateCoinValuation({
    series: 'morgan_dollar',
    year: 1921,
    mintMark: 'P',
    luster: 'satin',
    contactMarks: 'heavy',
    strike: 'soft',
  });
  const choice = evaluateCoinValuation({
    series: 'morgan_dollar',
    year: 1921,
    mintMark: 'P',
    luster: 'satin',
    contactMarks: 'light',
    strike: 'average',
  });
  const gem = evaluateCoinValuation({
    series: 'morgan_dollar',
    year: 1921,
    mintMark: 'P',
    luster: 'blazing',
    contactMarks: 'clean',
    strike: 'sharp',
  });
  const cleaned = evaluateCoinValuation({
    series: 'morgan_dollar',
    year: 1921,
    mintMark: 'P',
    luster: 'cleaned',
    contactMarks: 'clean',
    strike: 'sharp',
  });

  assert.ok(conservative.meltFloor <= conservative.lowEstimate);
  assert.ok(conservative.lowEstimate < conservative.highEstimate);
  assert.ok(choice.lowEstimate > conservative.lowEstimate);
  assert.ok(gem.lowEstimate > choice.lowEstimate);
  assert.equal(cleaned.cleanedWarning, true);
  assert.ok(cleaned.highEstimate < choice.highEstimate);
  assert.ok(cleaned.lowEstimate >= Math.round(cleaned.meltFloor));
});

test('wartime Jefferson nickels (1942-1945) compute 35% silver melt floor', () => {
  const warNickelMelt = computeMeltFloor('jefferson_nickel', 1943, 30);
  const normalNickelMelt = computeMeltFloor('jefferson_nickel', 1950, 30);
  assert.ok(warNickelMelt > 1.5);
  assert.equal(normalNickelMelt, 0.05);
});

test('estate summary aggregates pieces, silver troy ounces, and valuation ranges accurately', () => {
  const stats = summarizeEstate(INITIAL_SEED_COINS);
  assert.equal(stats.uniqueEntries, 12);
  assert.ok(stats.totalPieces > 80);
  assert.ok(stats.totalSilverOz > 20);
  assert.ok(stats.totalMeltFloor < stats.totalLowEstimate);
  assert.ok(stats.totalLowEstimate < stats.totalMidEstimate);
  assert.ok(stats.totalMidEstimate < stats.totalHighEstimate);
  assert.equal(stats.sleeperPieces, 2);
  assert.equal(stats.needsMacroPieces, 2);

  const highSpotStats = summarizeEstate(INITIAL_SEED_COINS, 45);
  assert.ok(highSpotStats.totalMeltFloor > stats.totalMeltFloor);
});

test('CSV export properly escapes commas and quotes', () => {
  const csv = buildEstateCsv(
    [
      {
        ...INITIAL_SEED_COINS[0],
        notes: 'Check "D" serif, hold for PCGS',
      },
    ],
    { batch_whitman_dimes: 'Album 1, Blue' }
  );
  assert.match(csv, /"Album 1, Blue"/);
  assert.match(csv, /"Check ""D"" serif, hold for PCGS"/);
});

test('NotebookLM dossier includes executive summary, sleeper queue, table, and research prompts', () => {
  const md = buildNotebookLmDossier({
    coins: INITIAL_SEED_COINS,
    batches: INITIAL_BATCHES,
    silverSpotUsd: 35,
    generatedDate: '2026-12-11',
  });
  assert.match(md, /# Mimi’s Keepsake Co\. — Family Coin Portfolio Dossier/);
  assert.match(md, /\$35\.00 \/ troy oz/);
  assert.match(md, /1916-D Mercury \(Winged Liberty\) Dime/);
  assert.match(md, /## 4\. Vault Hierarchy \(Profiles › Collections › Boxes\)/);
  assert.match(md, /## 6\. Suggested Prompts to Ask Inside NotebookLM/);
});

test('JSON archive backup serializes and validates round-trip safely', () => {
  const json = buildArchiveBackupJson(INITIAL_BATCHES, INITIAL_SEED_COINS);
  const parsed = parseArchiveBackupJson(json);
  assert.equal(parsed.batches.length, INITIAL_BATCHES.length);
  assert.equal(parsed.coins.length, INITIAL_SEED_COINS.length);

  assert.throws(() => parseArchiveBackupJson('{"foo":"bar"}'));
});
