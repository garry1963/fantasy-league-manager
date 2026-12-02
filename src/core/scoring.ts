import { HOLES_PER_ROUND } from './categories';

export interface HoleScoreInput {
  holeNumber: number;
  par: number;
  strokes: number;
}

export interface RoundSummary {
  holesEntered: number;
  /** True only when every hole 1–18 has exactly one valid score. */
  complete: boolean;
  front9Strokes: number;
  back9Strokes: number;
  totalStrokes: number;
  parTotal: number;
  relativeToPar: number;
}

export const MIN_PAR = 3;
export const MAX_PAR = 6;
export const MAX_STROKES = 25;

export function scoreRelativeToPar(strokes: number, par: number): number {
  return strokes - par;
}

export function validateHoleScore(h: HoleScoreInput): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(h.holeNumber) || h.holeNumber < 1 || h.holeNumber > HOLES_PER_ROUND) {
    errors.push(`Hole number must be between 1 and ${HOLES_PER_ROUND}.`);
  }
  if (!Number.isInteger(h.par) || h.par < MIN_PAR || h.par > MAX_PAR) {
    errors.push(`Hole ${h.holeNumber}: par must be a whole number from ${MIN_PAR} to ${MAX_PAR}.`);
  }
  if (!Number.isInteger(h.strokes) || h.strokes < 1 || h.strokes > MAX_STROKES) {
    errors.push(`Hole ${h.holeNumber}: strokes must be a whole number from 1 to ${MAX_STROKES}.`);
  }
  return errors;
}

export function summariseRound(holes: readonly HoleScoreInput[]): RoundSummary {
  const errors = holes.flatMap(validateHoleScore);
  const numbers = holes.map((h) => h.holeNumber);
  if (new Set(numbers).size !== numbers.length) errors.push('Each hole may only be entered once per round.');
  if (errors.length) throw new Error(errors.join(' '));

  let front = 0, back = 0, par = 0;
  for (const h of holes) {
    if (h.holeNumber <= 9) front += h.strokes; else back += h.strokes;
    par += h.par;
  }
  const total = front + back;
  return {
    holesEntered: holes.length,
    complete: holes.length === HOLES_PER_ROUND,
    front9Strokes: front,
    back9Strokes: back,
    totalStrokes: total,
    parTotal: par,
    relativeToPar: total - par
  };
}

export interface TournamentScoreSummary {
  roundsEntered: number;
  requiredRounds: number;
  /** True only when every required round is complete; incomplete results must not be ranked. */
  complete: boolean;
  totalStrokes: number;
  parTotal: number;
  relativeToPar: number;
  /** Running score relative to par after each entered round. */
  cumulativeRelativeToPar: number[];
}

export function summariseTournament(rounds: readonly RoundSummary[], requiredRounds: number): TournamentScoreSummary {
  if (!Number.isInteger(requiredRounds) || requiredRounds < 1) throw new Error('A tournament needs at least one round.');
  let strokes = 0, par = 0, running = 0;
  const cumulative: number[] = [];
  for (const r of rounds) {
    strokes += r.totalStrokes;
    par += r.parTotal;
    running += r.relativeToPar;
    cumulative.push(running);
  }
  return {
    roundsEntered: rounds.length,
    requiredRounds,
    complete: rounds.length === requiredRounds && rounds.every((r) => r.complete),
    totalStrokes: strokes,
    parTotal: par,
    relativeToPar: strokes - par,
    cumulativeRelativeToPar: cumulative
  };
}

/** Golf notation: E, +3, -10. */
export function formatRelativeToPar(n: number): string {
  if (n === 0) return 'E';
  return n > 0 ? `+${n}` : `${n}`;
}
