package ng.npf.erp.security;

import ng.npf.erp.security.TotpClock.*;
import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;

class TotpClockTest {
  private static final String SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  private static final long T0 = 1_800_000_000_000L;
  private static final long STEP0 = T0 / 30_000L;
  private static final int DRIFT = 1, MAX = 10;   // default TOTP_MAX_RESYNC_STEPS (about 5 min)

  /** The code a phone whose clock is `phoneOff` steps ahead (+) or behind (-) shows when `elapsed` steps have passed since T0. */
  private static String phone(int phoneOff, int elapsed) { return Totp.code(SECRET, STEP0 + elapsed + phoneOff); }
  private static long at(int elapsed) { return T0 + elapsed * 30_000L; }
  private static Decision check(String code, State s, int elapsed, boolean enrolling) { return TotpClock.check(SECRET, code, s, at(elapsed), DRIFT, MAX, enrolling); }

  /** Two consecutive codes enrol a phone that is `offset` steps off. */
  private void enrolsInTwoCodes(int offset) {
    Decision first = check(phone(offset, 0), State.fresh(), 0, true);
    assertEquals(Kind.NEED_NEXT, first.kind(), "first code only records a candidate");
    assertEquals(offset * 30L, first.offsetSeconds());
    assertEquals(offset, first.next().pendingOffset());
    Decision second = check(phone(offset, 1), first.next(), 1, true);
    assertEquals(Kind.ACCEPT, second.kind(), "second, later code confirms");
    assertEquals(offset, second.next().offset());
    assertEquals("learned", second.event());
    assertFalse(second.monotonic());
    // afterwards a normal code works around the learned offset
    Decision login = check(phone(offset, 3), second.next(), 3, false);
    assertEquals(Kind.ACCEPT, login.kind());
    assertEquals(offset, login.next().offset());
  }

  @Test void phoneFiveMinutesAheadEnrolsViaTwoCodes() { enrolsInTwoCodes(10); }
  @Test void phoneFiveMinutesBehindEnrolsViaTwoCodes() { enrolsInTwoCodes(-10); }
  @Test void phoneFourteenMinutesFailsAtTheDefaultOfTen() {
    assertEquals(Kind.WRONG, check(phone(28, 0), State.fresh(), 0, true).kind());
    assertEquals(Kind.WRONG, check(phone(-28, 0), State.fresh(), 0, true).kind());
  }

  @Test void phoneFourteenMinutesEnrolsWhenResyncIsRaisedToThirty() {
    for (int off : new int[]{28, -28}) {
      Decision first = TotpClock.check(SECRET, phone(off, 0), State.fresh(), at(0), DRIFT, 30, true);
      assertEquals(Kind.NEED_NEXT, first.kind());
      Decision second = TotpClock.check(SECRET, phone(off, 1), first.next(), at(1), DRIFT, 30, true);
      assertEquals(Kind.ACCEPT, second.kind());
      assertEquals(off, second.next().offset());
    }
  }

  @Test void oneCodeAloneNeverEnrols() {
    Decision d = check(phone(10, 0), State.fresh(), 0, true);
    assertEquals(Kind.NEED_NEXT, d.kind());
    // the same code again is not a confirmation
    Decision again = check(phone(10, 0), d.next(), 0, true);
    assertEquals(Kind.NEED_NEXT, again.kind());
    // a stale candidate (older than 10 min) is replaced, not confirmed
    Decision late = check(phone(10, 25), d.next(), 25, true);
    assertEquals(Kind.NEED_NEXT, late.kind());
  }

  @Test void confirmingCodeMustMatchTheSameOffset() {
    Decision d = check(phone(10, 0), State.fresh(), 0, true);
    // a second code from a different offset (e.g. a lucky guess elsewhere) does not confirm; it becomes the new candidate
    Decision other = check(phone(-6, 1), d.next(), 1, true);
    assertEquals(Kind.NEED_NEXT, other.kind());
    assertEquals(-6, other.next().pendingOffset());
  }

  @Test void normalPhoneNeverNeedsTheWideSearch() {
    Decision d = check(phone(0, 0), State.fresh(), 0, true);
    assertEquals(Kind.ACCEPT, d.kind());
    assertNull(d.event());
    assertTrue(d.monotonic());
    // +/-1 step wobble is accepted without a second code
    assertEquals(Kind.ACCEPT, check(phone(1, 4), State.fresh(), 4, false).kind());
    assertEquals(Kind.ACCEPT, check(phone(-1, 8), State.fresh(), 8, false).kind());
  }

  @Test void slowDriftNudgesTheStoredOffset() {
    State s = new State(5, null, null, null, null);
    Decision d = check(phone(6, 2), s, 2, false);           // phone now 1 step further ahead than learned
    assertEquals(Kind.ACCEPT, d.kind());
    assertEquals(6, d.next().offset());
    assertEquals("adjusted", d.event());
    // wobble near zero is tracked quietly (no audit noise)
    Decision w = check(phone(1, 2), State.fresh(), 2, false);
    assertEquals(1, w.next().offset());
    assertNull(w.event());
  }

  @Test void changedClockOfAnEnrolledUserIsRelearnedWithTwoCodes() {
    State s = new State(10, null, null, null, STEP0 + 10);   // learned +5 min, last used step
    Decision first = check(phone(0, 40), s, 40, false);       // user switched to automatic time
    assertEquals(Kind.NEED_NEXT, first.kind());
    Decision second = check(phone(0, 41), first.next(), 41, false);
    assertEquals(Kind.ACCEPT, second.kind());
    assertEquals(0, second.next().offset());
    assertEquals("adjusted", second.event());
    assertFalse(second.monotonic());
  }

  @Test void replayIsRejectedAcrossOffsets() {
    State s = State.fresh();
    Decision d = check(phone(10, 0), s, 0, true);
    Decision ok = check(phone(10, 1), d.next(), 1, true);
    assertEquals(Kind.ACCEPT, ok.kind());
    // the same confirming code again, a few seconds later, is a replay
    Decision replay = check(phone(10, 1), ok.next(), 1, false);
    assertEquals(Kind.REPLAY, replay.kind());
    // an older code is a replay too
    assertEquals(Kind.REPLAY, check(phone(10, 0), ok.next(), 1, false).kind());
    // the next code is fine
    assertEquals(Kind.ACCEPT, check(phone(10, 2), ok.next(), 2, false).kind());
  }

  @Test void outsideTheMaxRangeFails() {
    Decision d = check(phone(40, 0), State.fresh(), 0, true);
    assertEquals(Kind.WRONG, d.kind());
    assertEquals(40 * 30L, d.skewSeconds(), "reports how far off, for the hint");
    assertEquals(Kind.WRONG, check(phone(-11, 0), State.fresh(), 0, true).kind());
    // exactly at the limit (10 steps = 5 min) is accepted as a candidate
    assertEquals(Kind.NEED_NEXT, check(phone(10, 0), State.fresh(), 0, true).kind());
  }

  @Test void learningCanBeSwitchedOff() {
    Decision d = TotpClock.check(SECRET, phone(10, 0), State.fresh(), at(0), DRIFT, 0, true);
    assertEquals(Kind.WRONG, d.kind());
  }

  @Test void aCodeFromAnotherSecretNeverMatches() {
    String other = Totp.code("MFRGGZDFMZTWQ2LKNNWG23TPOBYXE43U", STEP0);
    assertEquals(Kind.WRONG, check(other, State.fresh(), 0, true).kind());
  }

  @Test void searchPrefersTheClosestOffset() {
    Candidate c = TotpClock.search(SECRET, phone(3, 0), T0, MAX);
    assertNotNull(c);
    assertEquals(3, c.offset());
    assertEquals(STEP0 + 3, c.step());
    assertNull(TotpClock.search(SECRET, "12345", T0, MAX));
    assertEquals(Instant.ofEpochMilli(T0).getEpochSecond(), T0 / 1000);
  }
}
