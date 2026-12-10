package ng.npf.erp.security;

import java.time.Duration;
import java.time.Instant;

/**
 * Per-user clock offset handling for TOTP (RFC 6238 section 6 resynchronisation), as a pure function so it can be unit tested.
 *
 * Offset = how many 30 s steps the user's phone is ahead (+) or behind (-) the server. Codes are checked around "now + offset".
 * A code outside that window may be from a phone whose clock is further off: the wide search (up to maxResync steps) only
 * ever produces a CANDIDATE offset. It is accepted only when a second, later code confirms the same offset, so guessing is
 * no easier than before (two valid codes in a row are needed). Replay protection uses the absolute step (the counter value).
 */
public final class TotpClock {
  private TotpClock() {}

  public static final Duration PENDING_TTL = Duration.ofMinutes(10);

  /** pendingOffset/pendingStep: the candidate learned from the first code, waiting for a confirming second code. */
  public record State(int offset, Integer pendingOffset, Long pendingStep, Instant pendingAt, Long lastStep) {
    public static State fresh() { return new State(0, null, null, null, null); }
  }

  public enum Kind { ACCEPT, NEED_NEXT, REPLAY, WRONG }

  /**
   * @param step        the accepted step (ACCEPT)
   * @param next        the state to persist (ACCEPT and NEED_NEXT)
   * @param monotonic   ACCEPT only: true = require step > lastStep (normal); false = offset was re-learned, only require step != lastStep
   * @param event       "learned" (during setup), "adjusted" (later), or null when nothing worth auditing changed
   * @param offsetSeconds NEED_NEXT: how far off the phone looks (signed, seconds)
   * @param skewSeconds WRONG: the code matches a time beyond the resync range (signed, seconds), else null
   */
  public record Decision(Kind kind, long step, State next, boolean monotonic, String event, Long offsetSeconds, Long skewSeconds) {
    static Decision wrong(Long skew) { return new Decision(Kind.WRONG, -1, null, true, null, null, skew); }
  }

  /** A code that matches some step within +/-maxSteps of now: the phone offset (in steps) and the counter it matched. */
  public record Candidate(int offset, long step) {}

  /** Smallest |offset| wins if the same 6 digits happen to match several steps. */
  public static Candidate search(String secret, String code, long nowMillis, int maxSteps) {
    String c = Totp.clean(code);
    if (c.length() != 6) return null;
    long now = nowMillis / 30_000L;
    for (int d = 0; d <= maxSteps; d++) {
      if (Totp.code(secret, now + d).equals(c)) return new Candidate(d, now + d);
      if (d > 0 && Totp.code(secret, now - d).equals(c)) return new Candidate(-d, now - d);
    }
    return null;
  }

  /**
   * @param enrolling true while the account's two-step login is not on yet (setup); changes only the audit event name
   * @param drift     normal tolerance in steps (TOTP_ALLOWED_DRIFT_STEPS)
   * @param maxResync widest offset that may be learned, in steps (0 turns learning off)
   */
  public static Decision check(String secret, String code, State s, long nowMillis, int drift, int maxResync, boolean enrolling) {
    long nowStep = nowMillis / 30_000L;
    int off = s.offset();

    // 1. Normal check around the learned offset.
    long step = Totp.verifyStep(secret, code, drift, nowMillis + off * 30_000L);
    if (step >= 0) {
      if (s.lastStep() != null && step <= s.lastStep()) return new Decision(Kind.REPLAY, step, null, true, null, null, null);
      int delta = (int) (step - (nowStep + off));
      int newOff = off;
      if (delta != 0 && maxResync > 0) newOff = Math.max(-maxResync, Math.min(maxResync, off + delta));
      // +/-1 step wobble around zero is normal (typing at a step boundary): track it quietly, audit real offsets only.
      String event = newOff != off && (Math.abs(newOff) >= 2 || Math.abs(off) >= 2) ? "adjusted" : null;
      return new Decision(Kind.ACCEPT, step, new State(newOff, null, null, null, step), true, event, null, null);
    }
    if (maxResync <= 0) { Long k = Totp.skewSteps(secret, code, nowMillis, 120); return Decision.wrong(k == null ? null : k * 30); }

    // 2. A pending candidate exists: is this the confirming (later, different) code at the same offset?
    boolean pending = s.pendingOffset() != null && s.pendingStep() != null && s.pendingAt() != null
        && Duration.between(s.pendingAt(), Instant.ofEpochMilli(nowMillis)).compareTo(PENDING_TTL) < 0;
    if (pending) {
      long s2 = Totp.verifyStep(secret, code, drift, nowMillis + s.pendingOffset() * 30_000L);
      if (s2 >= 0) {
        if (s2 <= s.pendingStep()) return new Decision(Kind.NEED_NEXT, -1, s, true, null, s.pendingOffset() * 30L, null); // same code again: wait for the next one
        int newOff = (int) Math.max(-maxResync, Math.min(maxResync, s2 - nowStep));
        return new Decision(Kind.ACCEPT, s2, new State(newOff, null, null, null, s2), false, enrolling ? "learned" : "adjusted", null, null);
      }
    }

    // 3. Wide search: only ever creates a candidate (needs a confirming code), never accepts.
    Candidate cand = search(secret, code, nowMillis, maxResync);
    if (cand != null) {
      State n = new State(off, cand.offset(), cand.step(), Instant.ofEpochMilli(nowMillis), s.lastStep());
      return new Decision(Kind.NEED_NEXT, -1, n, true, null, cand.offset() * 30L, null);
    }
    Long skew = Totp.skewSteps(secret, code, nowMillis, 120);
    return Decision.wrong(skew == null ? null : skew * 30);
  }
}
