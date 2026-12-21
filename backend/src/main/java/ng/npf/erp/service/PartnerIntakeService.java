package ng.npf.erp.service;

import ng.npf.erp.common.ApiException;
import ng.npf.erp.common.AuthUser;
import ng.npf.erp.common.Crypto;
import ng.npf.erp.domain.Domain.OrgNode;
import ng.npf.erp.domain.Domain.OrgNodeRepo;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;

@Service
public class PartnerIntakeService {
  private final JdbcTemplate jdbc;
  private final OrgNodeRepo nodes;
  private final IncidentsService incidents;
  private final AuditService audit;

  public PartnerIntakeService(JdbcTemplate jdbc, OrgNodeRepo nodes, IncidentsService incidents, AuditService audit) {
    this.jdbc = jdbc; this.nodes = nodes; this.incidents = incidents; this.audit = audit;
  }

  public List<Map<String, Object>> listClients() {
    return jdbc.queryForList("SELECT c.id::text AS id, c.name, c.client_code AS \"clientCode\", c.scope_node_id::text AS \"scopeNodeId\", n.name AS \"scopeName\", c.active, c.created_at AS \"createdAt\", c.last_used_at AS \"lastUsedAt\" FROM integration_client c JOIN org_node n ON n.id=c.scope_node_id ORDER BY c.created_at DESC");
  }

  @Transactional
  public Map<String, Object> createClient(AuthUser actor, String name, String code, UUID scopeNodeId) {
    OrgNode node = nodes.findById(scopeNodeId).filter(n -> n.active).orElseThrow(() -> ApiException.bad("Choose an active command scope"));
    UUID id = UUID.randomUUID(); String secret = token(id);
    jdbc.update("INSERT INTO integration_client(id,name,client_code,scope_node_id,token_hash,created_by) VALUES (?,?,?,?,?,?)",
        id, name.trim(), code.trim().toUpperCase(Locale.ROOT), scopeNodeId, Crypto.sha256(secret), actor.id());
    audit.record(new AuditService.Entry("integration.client_created").actor(actor).target("IntegrationClient", id).scope(node.path).data("name", name.trim(), "clientCode", code.trim().toUpperCase(Locale.ROOT), "scopeNodeId", scopeNodeId.toString()));
    return Map.of("id", id.toString(), "name", name.trim(), "clientCode", code.trim().toUpperCase(Locale.ROOT), "scopeNodeId", scopeNodeId.toString(), "scopeName", node.name, "token", secret);
  }

  @Transactional
  public Map<String, Object> rotate(AuthUser actor, UUID id) {
    Map<String,Object> c = client(id);
    String secret = token(id);
    jdbc.update("UPDATE integration_client SET token_hash=? WHERE id=?", Crypto.sha256(secret), id);
    audit.record(new AuditService.Entry("integration.client_token_rotated").actor(actor).target("IntegrationClient", id).scope(String.valueOf(c.get("scopePath"))).data("clientCode", c.get("clientCode")));
    return Map.of("id", id.toString(), "clientCode", c.get("clientCode"), "token", secret);
  }

  @Transactional
  public Map<String, Object> setActive(AuthUser actor, UUID id, boolean active) {
    Map<String,Object> c = client(id);
    jdbc.update("UPDATE integration_client SET active=? WHERE id=?", active, id);
    audit.record(new AuditService.Entry(active ? "integration.client_enabled" : "integration.client_disabled").actor(actor).target("IntegrationClient", id).scope(String.valueOf(c.get("scopePath"))).data("clientCode", c.get("clientCode")));
    return Map.of("id", id.toString(), "active", active);
  }

  @Transactional
  public Map<String, Object> accept(String bearer, String externalId, String category, String priority, String description,
                                    Double lat, Double lng, Boolean locationEstimated, String address) {
    if (bearer == null || bearer.length() < 60 || !bearer.startsWith("npf_")) throw ApiException.unauthorized("Invalid integration credentials");
    int split = bearer.indexOf('_', 4);
    if (split < 0) throw ApiException.unauthorized("Invalid integration credentials");
    UUID clientId;
    try { clientId = UUID.fromString(bearer.substring(4, split)); } catch (IllegalArgumentException ex) { throw ApiException.unauthorized("Invalid integration credentials"); }
    List<Map<String,Object>> rows = jdbc.queryForList("SELECT c.id::text AS id, c.name, c.client_code AS code, c.scope_node_id::text AS scope_node_id, c.token_hash, n.path FROM integration_client c JOIN org_node n ON n.id=c.scope_node_id WHERE c.id=? AND c.active=true AND n.active=true", clientId);
    if (rows.isEmpty()) throw ApiException.unauthorized("Invalid integration credentials");
    Map<String,Object> match = rows.get(0); String given = Crypto.sha256(bearer);
    if (!MessageDigest.isEqual(given.getBytes(java.nio.charset.StandardCharsets.US_ASCII), String.valueOf(match.get("token_hash")).getBytes(java.nio.charset.StandardCharsets.US_ASCII))) throw ApiException.unauthorized("Invalid integration credentials");
    jdbc.update("UPDATE integration_client SET last_used_at=now() WHERE id=?", clientId);
    String payloadHash = Crypto.sha256(Crypto.json(Arrays.asList(category, priority, description.trim(), lat, lng, Boolean.TRUE.equals(locationEstimated), address == null ? null : address.trim())));
    jdbc.queryForObject("SELECT pg_advisory_xact_lock(hashtext(?))", Object.class, clientId + ":" + externalId);
    List<Map<String,Object>> prior = jdbc.queryForList("SELECT p.payload_hash, i.id::text AS id, i.ref, i.status FROM partner_incident p JOIN incident i ON i.id=p.incident_id WHERE p.client_id=? AND p.external_id=?", clientId, externalId);
    if (!prior.isEmpty()) {
      Map<String,Object> p = prior.get(0);
      if (!payloadHash.equals(p.get("payload_hash"))) throw ApiException.conflict("This externalIncidentId was already used with different incident data");
      return Map.of("accepted", true, "duplicate", true, "incidentId", p.get("id"), "reference", p.get("ref"), "status", p.get("status"));
    }
    UUID scopeNodeId = UUID.fromString(String.valueOf(match.get("scope_node_id")));
    String scopePath = String.valueOf(match.get("path"));
    AuthUser partner = new AuthUser(clientId, String.valueOf(match.get("code")) + "@integration.npf", String.valueOf(match.get("name")), "PARTNER_API", scopeNodeId, scopePath, null, "partner-api", null);
    Map<String,Object> created = incidents.create(partner, category, priority, description, lat, lng, locationEstimated, address, "PARTNER_API");
    UUID incidentId = UUID.fromString(String.valueOf(created.get("id")));
    jdbc.update("INSERT INTO partner_incident(client_id,external_id,payload_hash,incident_id) VALUES (?,?,?,?)", clientId, externalId, payloadHash, incidentId);
    return Map.of("accepted", true, "duplicate", false, "incidentId", incidentId.toString(), "reference", created.get("ref"), "status", created.get("status"));
  }

  private Map<String,Object> client(UUID id) {
    List<Map<String,Object>> rows = jdbc.queryForList("SELECT c.client_code AS \"clientCode\", n.path AS \"scopePath\" FROM integration_client c JOIN org_node n ON n.id=c.scope_node_id WHERE c.id=?", id);
    if (rows.isEmpty()) throw ApiException.notFound("Integration client not found");
    return rows.get(0);
  }

  private static String token(UUID id) { return "npf_" + id + "_" + Crypto.randomToken(32); }
}
