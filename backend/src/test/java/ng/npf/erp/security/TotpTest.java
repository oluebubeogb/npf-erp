package ng.npf.erp.security;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class TotpTest {
  /** RFC 6238 appendix B SHA-1 secret "12345678901234567890" (Base32 below), 6 digits. */
  private static final String RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  private static final long T0 = 1_700_000_000_000L;
  private static final long STEP = T0 / 30_000L;

  @Test void matchesRfc6238Vector() {
    assertEquals("287082", Totp.code(RFC_SECRET, 59L / 30));            // 6-digit tail of 94287082
    assertEquals("081804", Totp.code(RFC_SECRET, 1111111109L / 30));    // tail of 07081804
  }

  @Test void acceptsCurrentAndAdjacentSteps() {
    for (long d = -1; d <= 1; d++) {
      assertEquals(STEP + d, Totp.verifyStep(RFC_SECRET, Totp.code(RFC_SECRET, STEP + d), 1, T0), "drift " + d);
    }
  }

  @Test void rejectsBeyondDriftWindow() {
    assertEquals(-1, Totp.verifyStep(RFC_SECRET, Totp.code(RFC_SECRET, STEP + 2), 1, T0));
    assertEquals(-1, Totp.verifyStep(RFC_SECRET, Totp.code(RFC_SECRET, STEP - 2), 1, T0));
    // a wider configured window accepts them
    assertEquals(STEP + 2, Totp.verifyStep(RFC_SECRET, Totp.code(RFC_SECRET, STEP + 2), 2, T0));
    // zero drift means the current step only
    assertEquals(-1, Totp.verifyStep(RFC_SECRET, Totp.code(RFC_SECRET, STEP + 1), 0, T0));
  }

  @Test void stripsSpacesAndOtherSeparatorsFromTheTypedCode() {
    String c = Totp.code(RFC_SECRET, STEP);
    String spaced = c.substring(0, 3) + " " + c.substring(3);
    assertEquals(STEP, Totp.verifyStep(RFC_SECRET, spaced, 1, T0));
    assertEquals(STEP, Totp.verifyStep(RFC_SECRET, " " + c + "\u00a0", 1, T0));
    assertEquals(-1, Totp.verifyStep(RFC_SECRET, "12345", 1, T0));
    assertEquals(-1, Totp.verifyStep(RFC_SECRET, null, 1, T0));
  }

  @Test void secretIsUnpaddedUpperBase32OfTwentyBytes() {
    String s = Totp.generateSecret();
    assertEquals(32, s.length());
    assertTrue(s.matches("^[A-Z2-7]{32}$"), s);
    assertNotEquals(s, Totp.generateSecret());
  }

  @Test void otpauthUriIsEncodedAndUsesSha1SixDigitsThirtySeconds() {
    String u = Totp.uri("NPF ERP", "o.fficer+1@beuden.com.ng", "ABCDEFGHIJKLMNOP");
    assertEquals("otpauth://totp/NPF%20ERP:o.fficer%2B1%40beuden.com.ng?secret=ABCDEFGHIJKLMNOP&issuer=NPF%20ERP&algorithm=SHA1&digits=6&period=30", u);
    assertFalse(u.contains(" ") || u.contains("+1@"));
  }

  @Test void groupedKeyForManualEntry() {
    assertEquals("ABCD EFGH IJKL MNOP", Totp.grouped("ABCDEFGHIJKLMNOP"));
  }
}
