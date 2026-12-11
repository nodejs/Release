#!/usr/bin/env node

// Generate Release Plan table for a given release line.
// Usage:
// node generateReleasePlan.mjs xx
// or
// node generateReleasePlan.mjs path/to/CHANGELOG_Vxx.md

import { open, readFile } from 'node:fs/promises';
const schedule = JSON.parse(await readFile(new URL('./schedule.json', import.meta.url), 'utf-8'));

let [, , majorVersion] = process.argv;

const tableHeader = `
Version | Release Date | Releaser(s)
------- | ------------ | -----------`;
console.log(`_Draft schedule - all dates subject to change_\n${tableHeader}`);

function outputFutureReleaseSchedule(majorVersion, lastReleaseDate) {
  const versionKey = `v${majorVersion}`;

  if (!Object.hasOwn(schedule, versionKey)) {
    throw new Error(`Unknown version ${majorVersion}, accepted values are ${Object.keys(schedule)}`);
  }

  const { alpha, start, maintenance, lts } = schedule[versionKey];

  const alphaDateTime = alpha && Temporal.PlainDate.from(alpha);
  const ltsDateTime = lts && Temporal.PlainDate.from(lts);
  const maintenanceDateTime = maintenance && Temporal.PlainDate.from(maintenance);
  const startDateTime = start && Temporal.PlainDate.from(start);

  const isNowDuringAlpha = alpha && Temporal.PlainDate.compare(Temporal.Now.plainDateTimeISO(), startDateTime) < 0;
  const isNowDuringLTS = lts && Temporal.PlainDate.compare(Temporal.Now.plainDateTimeISO(), ltsDateTime) > 0;
  const weeks = isNowDuringLTS ? 4 : 2;

  const startOfCycle =
    lastReleaseDate?.add({ weeks }) ??
    (isNowDuringLTS ? ltsDateTime : isNowDuringAlpha ? alphaDateTime : startDateTime);
  const endOfCycle = isNowDuringLTS
    ? maintenanceDateTime || ltsDateTime.add({ year: 1 })
    : isNowDuringAlpha
      ? startDateTime
      : ltsDateTime || maintenanceDateTime;

  for (let i = startOfCycle; Temporal.PlainDate.compare(i, endOfCycle) === -1; i = i.add({ weeks })) {
    console.log(` ${majorVersion}.${isNowDuringAlpha ? '0.0-alpha.x.x.x' : 'x.x'} | ${i} | `);
  }

  const transitionPhase = isNowDuringLTS ? 'Maintenance' : isNowDuringAlpha ? 'Current' : 'LTS';
  const transitionDate = isNowDuringLTS ? maintenance : isNowDuringAlpha ? start : lts;
  const noRelease = isNowDuringLTS ? '_No release_' : '';

  if (
    transitionDate &&
    (!lastReleaseDate || Temporal.PlainDate.compare(transitionDate, lastReleaseDate) > 0)
  ) {
    console.log(`${majorVersion}.${isNowDuringAlpha ? '0.0' : 'x.x'} (${transitionPhase} transition) | ${transitionDate} | ${noRelease}`);
  }
}

if (isNaN(majorVersion)) {
  let hasOutputFutureScheduleYet = false;
  const existingReleases = [];
  const releaseTitle = /^## (\d{4}-\d{2}-\d{2}), Version (\d+\.\d+\.\d+(?:-[^\s,]+)?) ([^,]+), (.+)$/;
  const securityRelease = /^This is a security release\.$/;
  const fd = await open(majorVersion, 'r');
  let releaseType, lastReleaseDate;
  for await (const line of fd.readLines()) {
    const releaseTitleMatch = releaseTitle.exec(line);
    if (releaseTitleMatch) {
      const [, date, version, type, releasers] = releaseTitleMatch;
      lastReleaseDate ??= Temporal.PlainDate.from(date);
      const wasLTSTransition = releaseType && type === '(Current)' && type !== releaseType;
      const wasCurrentTransition = releaseType && type === '(Alpha)' && type !== releaseType;
      if (wasLTSTransition || wasCurrentTransition) {
        const majorVersion = existingReleases[0].slice(1, existingReleases[0].indexOf('.'));
        existingReleases[0] = existingReleases[0].replace(
          '|',
          `(${wasLTSTransition ? 'LTS' : 'Current'} transition) |`,
        );
        console.log(existingReleases.splice(0, Infinity, '', '</details>').join('\n'));
        if (!hasOutputFutureScheduleYet) {
          outputFutureReleaseSchedule(majorVersion, lastReleaseDate);
          hasOutputFutureScheduleYet = true;
        }
        console.log(`\n\n<details><summary>${wasLTSTransition ? 'Current' : 'Alpha'}</summary>\n\n` + tableHeader);
      }
      existingReleases.unshift(` ${version} | ${date} | ${releasers}`);
      releaseType = type;
    } else if (securityRelease.test(line)) {
      existingReleases[0] = existingReleases[0].replace('|', '(Security) |');
    }
  }
  console.log(existingReleases.join('\n'));
  if (!hasOutputFutureScheduleYet) {
    const majorVersion = existingReleases[0].slice(1, existingReleases[0].indexOf('.'));
    outputFutureReleaseSchedule(majorVersion, lastReleaseDate);
  }
} else {
  outputFutureReleaseSchedule(majorVersion);
}
