import { describe, expect, it } from "vitest";
import { GRACE_DAYS, MIN_ACTIVE, nextIndexState, type IndexState } from "./hysteresis";

const day = (n: number) => new Date(Date.UTC(2026, 11, 1, 12) + n * 86_400_000);
const INDEXED: IndexState = { indexable: true, belowSince: null };

describe("nextIndexState", () => {
  it("needs three homes and forgives 14 days", () => {
    expect([MIN_ACTIVE, GRACE_DAYS]).toEqual([3, 14]);
  });

  it("is indexable from three homes up, whatever came before", () => {
    const priors: (IndexState | null)[] = [
      null,
      INDEXED,
      { indexable: true, belowSince: day(-5) },
      { indexable: false, belowSince: day(-100) },
    ];
    for (const prior of priors) {
      for (const count of [3, 4, 500]) {
        expect(nextIndexState(prior, count, day(0))).toEqual(INDEXED);
      }
    }
  });

  it("never indexes a page that starts below three", () => {
    for (const count of [0, 1, 2]) {
      const first = nextIndexState(null, count, day(0));
      expect(first).toEqual({ indexable: false, belowSince: day(0) });
      expect(nextIndexState(first, 2, day(1))).toEqual(first);
      expect(nextIndexState(first, 2, day(30))).toEqual(first);
    }
  });

  it("keeps an indexed page through days 1 to 13 below three, then drops it on day 14", () => {
    let state = nextIndexState(INDEXED, 2, day(0));
    expect(state).toEqual({ indexable: true, belowSince: day(0) });
    for (let d = 1; d <= 13; d++) {
      // The count may move while it stays below; the clock keeps its start.
      state = nextIndexState(state, d % 3, day(d));
      expect(state, `day ${d}`).toEqual({ indexable: true, belowSince: day(0) });
    }
    const last = new Date(day(14).getTime() - 1);
    expect(nextIndexState(state, 2, last).indexable).toBe(true);
    state = nextIndexState(state, 2, day(14));
    expect(state).toEqual({ indexable: false, belowSince: day(0) });
    expect(nextIndexState(state, 2, day(15)).indexable).toBe(false);
  });

  it("gives the same answer when only checked once, long after", () => {
    const below = nextIndexState(INDEXED, 0, day(0));
    expect(nextIndexState(below, 0, day(40)).indexable).toBe(false);
  });

  it("restores a page the moment it has three again, and starts a new clock next time", () => {
    const dropped: IndexState = { indexable: false, belowSince: day(0) };
    const back = nextIndexState(dropped, 3, day(20));
    expect(back).toEqual(INDEXED);
    expect(nextIndexState(back, 1, day(21))).toEqual({ indexable: true, belowSince: day(21) });
    // Recovering for one check during the 14 days resets them too.
    const dip = nextIndexState(nextIndexState(INDEXED, 1, day(0)), 3, day(13));
    expect(nextIndexState(dip, 1, day(14))).toEqual({ indexable: true, belowSince: day(14) });
  });
});
