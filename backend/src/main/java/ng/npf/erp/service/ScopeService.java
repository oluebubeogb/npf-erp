package ng.npf.erp.service;

import ng.npf.erp.common.ApiException;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

/**
 * Hierarchy scope enforcement for every operational query.
 * Normal users: everything under their scope node. SUPER_ADMIN DIRECT: everything.
 * SUPER_ADMIN AUDITED: nothing operational unless inside a timed zone session.
 */
@Service
public class ScopeService {
  public record Access(boolean all, List<String> paths, boolean anonymisedOnly, String mode, UUID zoneSessionId) {}
  /** Never matches: real paths start with '/'. */
  public static final String NONE = "#none#";
  private final PlatformService platform;
  public ScopeService(PlatformService platform) { this.platform = platform; }

  public Access accessFor(UUID userId, String role, String scopePath) {
    if ("SUPER_ADMIN".equals(role)) {
      String mode = platform.mode();
      if ("DIRECT".equals(mode)) return new Access(true, List.of(), false, mode, null);
      return platform.activeZoneSession(userId)
          .map(z -> new Access(false, List.of(z.zonePath), false, mode, z.id))
          .orElse(new Access(false, List.of(), true, mode, null));
    }
    return new Access(false, List.of(scopePath), false, null, null);
  }
  public Access accessFor(ng.npf.erp.common.AuthUser u) { return accessFor(u.id(), u.role(), u.scopePath()); }

  public boolean covers(Access a, String path) {
    if (a.all()) return true;
    if (path == null) return false;
    return a.paths().stream().anyMatch(path::startsWith);
  }
  public void check(Access a, String path) {
    if (covers(a, path)) return;
    if (a.anonymisedOnly()) throw ApiException.forbidden("Audited mode: enter a zone with a reason first");
    throw ApiException.forbidden("Outside your command scope");
  }
  public void operational(Access a) {
    if (a.anonymisedOnly()) throw ApiException.forbidden("Audited mode: enter a zone with a reason first");
  }
  /** LIKE patterns for native SQL: ["%"] means all. */
  public String[] likes(Access a) {
    if (a.all()) return new String[]{"%"};
    if (a.paths().isEmpty()) return new String[]{NONE};
    return a.paths().stream().map(p -> p + "%").toArray(String[]::new);
  }
}
