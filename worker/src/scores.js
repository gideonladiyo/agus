import { parseCsv } from "./csv.js";

export function createScores({ ultimate, advanced }) {
  const tables = { ultimate: toTable(ultimate), advanced: toTable(advanced) };

  const get = (type, stage, time) => {
    const score = tables[type].get(time)?.[stage];
    if (score === undefined) throw new RangeError(`No ${type} score for ${stage} ${time}s`);
    return score;
  };
  const total = (type, knight, chaos, hell) =>
    get(type, "Knight", knight) + get(type, "Chaos", chaos) + get(type, "Hell", hell);

  return { get, total };
}

function toTable(csv) {
  return new Map(
    parseCsv(csv).map((row) => [
      Number(row.kill_time),
      { Knight: Number(row.Knight), Chaos: Number(row.Chaos), Hell: Number(row.Hell) },
    ]),
  );
}

export function intensiveBattleScore(time, buff) {
  const base = 334802 - 1196 * time + 2 * (time * time);
  return Math.floor(base * (buff === 2 ? 1.25 : 1.155) + 0.5);
}
