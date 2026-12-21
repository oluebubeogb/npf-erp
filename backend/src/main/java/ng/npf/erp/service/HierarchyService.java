package ng.npf.erp.service;

import ng.npf.erp.common.ApiException;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.domain.Domain.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;

@Service
public class HierarchyService {
  public static final Map<String, List<String>> ALLOWED_CHILDREN = Map.of(
      "FORCE_HQ", List.of("ZONE", "SPECIAL_FORMATION"),
      "ZONE", List.of("STATE_COMMAND", "FCT_COMMAND"),
      "STATE_COMMAND", List.of("AREA_COMMAND"),
      "FCT_COMMAND", List.of("AREA_COMMAND"),
      "AREA_COMMAND", List.of("DIVISION"),
      "DIVISION", List.of("POST", "UNIT"),
      "POST", List.of("UNIT"),
      "UNIT", List.of(),
      "SPECIAL_FORMATION", List.of("SPECIAL_FORMATION", "POST", "UNIT"));

  private final OrgNodeRepo nodes; private final AuditService audit; private final ScopeService scope; private final JdbcTemplate jdbc;
  public HierarchyService(OrgNodeRepo nodes, AuditService audit, ScopeService scope, JdbcTemplate jdbc) { this.nodes = nodes; this.audit = audit; this.scope = scope; this.jdbc = jdbc; }

  /** Super Admin sees the whole structure (names only) so a zone can be chosen in Audited mode; others see their branch plus ancestors. */
  public List<OrgNode> tree(AuthUser u) {
    if (u.is("SUPER_ADMIN")) return nodes.findAllByOrderByDepthAscNameAsc();
    OrgNode own = nodes.findById(u.scopeNodeId()).orElseThrow();
    Map<UUID, OrgNode> out = new LinkedHashMap<>();
    List<UUID> anc = Arrays.stream(own.path.split("/")).filter(s -> !s.isEmpty()).map(UUID::fromString).toList();
    nodes.findAllById(anc).forEach(n -> out.put(n.id, n));
    nodes.findUnder(own.path).forEach(n -> out.put(n.id, n));
    return out.values().stream().sorted(Comparator.comparingInt((OrgNode n) -> n.depth).thenComparing(n -> n.name)).toList();
  }

  public OrgNode create(AuthUser u, UUID parentId, String type, String name, String code, String managerName, String managerPhone) {
    OrgNode parent = nodes.findById(parentId).orElseThrow(() -> ApiException.notFound("Parent not found"));
    // Hierarchy structure is platform configuration: Super Admin may edit it in either mode.
    if (!u.is("SUPER_ADMIN")) scope.check(scope.accessFor(u), parent.path);
    if (!u.is("SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO")) throw ApiException.forbidden("Your role cannot change the hierarchy");
    if (u.is("DPO") && !List.of("POST", "UNIT").contains(type)) throw ApiException.forbidden("DPOs can only add posts and units");
    if (!ALLOWED_CHILDREN.get(parent.type).contains(type)) throw ApiException.bad(type + " cannot sit under " + parent.type);
    String c = code.trim().toUpperCase();
    if (nodes.findByCode(c).isPresent()) throw ApiException.conflict("Code already used");
    OrgNode n = new OrgNode();
    n.id = UUID.randomUUID(); n.type = type; n.name = name.trim(); n.code = c; n.parentId = parent.id; n.path = parent.path + n.id + "/"; n.depth = parent.depth + 1;
    n.operationsManagerName = clean(managerName); n.operationsManagerPhone = clean(managerPhone);
    nodes.save(n);
    audit.record(new AuditService.Entry("hierarchy.node_created").actor(u).target("OrgNode", n.id).scope(n.path).data("type", n.type, "name", n.name, "code", n.code, "hasOperationsManager", n.operationsManagerName != null));
    return n;
  }

  public OrgNode update(AuthUser u, UUID id, String name, String code, String managerName, String managerPhone) {
    OrgNode n = nodes.findById(id).orElseThrow(() -> ApiException.notFound("Not found"));
    if (!u.is("SUPER_ADMIN")) scope.check(scope.accessFor(u), n.path);
    String oldName = n.name, oldCode = n.code;
    if (name != null && !name.isBlank()) n.name = name.trim();
    if (code != null && !code.isBlank()) {
      String c = code.trim().toUpperCase();
      nodes.findByCode(c).filter(existing -> !existing.id.equals(n.id)).ifPresent(existing -> { throw ApiException.conflict("Code already used"); });
      n.code = c;
    }
    if (managerName != null) n.operationsManagerName = clean(managerName);
    if (managerPhone != null) n.operationsManagerPhone = clean(managerPhone);
    n.updatedAt = Instant.now();
    nodes.save(n);
    jdbc.update("UPDATE station SET name = ?, official_code = ?, updated_at = now() WHERE org_node_id = ?", n.name, n.code, n.id);
    audit.record(new AuditService.Entry("hierarchy.node_updated").actor(u).target("OrgNode", id).scope(n.path)
        .data("fromName", oldName, "toName", n.name, "fromCode", oldCode, "toCode", n.code, "hasOperationsManager", n.operationsManagerName != null));
    return n;
  }

  private static String clean(String value) { return value == null || value.isBlank() ? null : value.trim(); }

  /** Nearest ancestor (inclusive) of one of the given types. */
  public Optional<OrgNode> ancestorOfType(String path, Collection<String> types) {
    List<UUID> ids = new ArrayList<>(Arrays.stream(path.split("/")).filter(s -> !s.isEmpty()).map(UUID::fromString).toList());
    Map<UUID, OrgNode> found = new HashMap<>();
    nodes.findAllById(ids).forEach(n -> found.put(n.id, n));
    Collections.reverse(ids);
    for (UUID id : ids) { OrgNode n = found.get(id); if (n != null && types.contains(n.type)) return Optional.of(n); }
    return Optional.empty();
  }
}
