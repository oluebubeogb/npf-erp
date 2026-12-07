package ng.npf.erp.common;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** The signed-in user for the current request (set by AuthFilter). */
public record AuthUser(UUID id, String email, String fullName, String role, UUID scopeNodeId, String scopePath,
                       UUID sessionId, String deviceId, String ip) {

  public static final List<String> ADMIN_ROLES = List.of("SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN");
  /** Lower = more senior. Users may only create/manage strictly junior roles (except SUPER_ADMIN). */
  public static final Map<String, Integer> RANK = Map.of("SUPER_ADMIN", 0, "ZONE_ADMIN", 1, "AUDITOR", 1, "COMMAND_ADMIN", 2,
      "AREA_ADMIN", 3, "DPO", 4, "UNIT_HEAD", 5, "DISPATCHER", 5, "OFFICER", 6);

  public boolean is(String... roles) { return Arrays.asList(roles).contains(role); }

  public void require(String... roles) {
    if (!is(roles)) throw ApiException.forbidden("Your role cannot do this");
  }
}
