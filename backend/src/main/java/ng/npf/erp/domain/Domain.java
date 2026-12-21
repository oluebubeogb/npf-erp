package ng.npf.erp.domain;

import jakarta.persistence.*;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.*;

/**
 * JPA entities and repositories. Entities use public fields (serialised directly as API responses
 * in camelCase). Foreign keys are plain UUID columns; responses that need nested objects are
 * assembled in the web layer. Spatial columns (station.location / station.aor) are read and written
 * with native PostGIS SQL. JSONB tables (audit_event, incident_event, notification, platform_setting)
 * are handled with JdbcTemplate.
 */
public final class Domain {
  private Domain() {}

  public static final List<String> ROLES = List.of("SUPER_ADMIN", "ZONE_ADMIN", "COMMAND_ADMIN", "AREA_ADMIN", "DPO", "UNIT_HEAD", "DISPATCHER", "OFFICER", "AUDITOR");
  public static final List<String> ORG_TYPES = List.of("FORCE_HQ", "ZONE", "STATE_COMMAND", "FCT_COMMAND", "AREA_COMMAND", "DIVISION", "POST", "UNIT", "SPECIAL_FORMATION");
  public static final List<String> PRIORITIES = List.of("P1", "P2", "P3", "P4");
  public static final List<String> STATUSES = List.of("RECEIVED", "UNDER_TRIAGE", "ROUTED", "AWAITING_ACK", "ACKNOWLEDGED", "ASSIGNED", "EN_ROUTE", "ON_SCENE", "RESOLVED", "CLOSED", "DUPLICATE", "CANCELLED", "FALSE_REPORT", "UNABLE_TO_RESPOND");
  public static final List<String> TARGETS = List.of("STATION", "AREA_COMMAND", "STATE_COMMAND", "ZONE", "FORCE_HQ");

  @Entity(name = "OrgNode") @Table(name = "org_node")
  public static class OrgNode {
    @Id public UUID id;
    public String type;
    public String name;
    public String code;
    @Column(name = "parent_id") public UUID parentId;
    public String path;
    public int depth;
    public boolean active = true;
    @Column(name = "operations_manager_name") public String operationsManagerName;
    @Column(name = "operations_manager_phone") public String operationsManagerPhone;
    @Column(name = "created_at") public Instant createdAt = Instant.now();
    @Column(name = "updated_at") public Instant updatedAt = Instant.now();
  }

  @Entity(name = "Station") @Table(name = "station")
  public static class Station {
    @Id public UUID id;
    @Column(name = "org_node_id") public UUID orgNodeId;
    @Column(name = "official_code") public String officialCode;
    public String name;
    public double lat;
    public double lng;
    public String address;
    @Column(name = "duty_phone") public String dutyPhone;
    public boolean verified;
    @Column(name = "verified_at") public Instant verifiedAt;
    @Column(name = "verified_by_id") public UUID verifiedById;
    public boolean active = true;
    @Column(name = "created_at") public Instant createdAt = Instant.now();
    @Column(name = "updated_at") public Instant updatedAt = Instant.now();
  }

  @Entity(name = "AppUser") @Table(name = "app_user")
  public static class AppUser {
    @Id public UUID id;
    public String email;
    @Column(name = "password_hash") public String passwordHash;
    @Column(name = "full_name") public String fullName;
    public String role;
    @Column(name = "scope_node_id") public UUID scopeNodeId;
    @Column(name = "totp_secret_enc") public String totpSecretEnc;
    @Column(name = "totp_enabled") public boolean totpEnabled;
    @Column(name = "totp_last_step") public Long totpLastStep;
    @Column(name = "totp_offset_steps") public int totpOffsetSteps;
    @Column(name = "totp_pending_offset") public Integer totpPendingOffset;
    @Column(name = "totp_pending_step") public Long totpPendingStep;
    @Column(name = "totp_pending_at") public Instant totpPendingAt;
    @Column(name = "totp_reset_at") public Instant totpResetAt;
    @Column(name = "totp_reset_by") public UUID totpResetBy;
    @Column(name = "failed_logins") public int failedLogins;
    @Column(name = "locked_until") public Instant lockedUntil;
    public boolean active = true;
    @Column(name = "last_login_at") public Instant lastLoginAt;
    @Column(name = "created_at") public Instant createdAt = Instant.now();
    @Column(name = "updated_at") public Instant updatedAt = Instant.now();
  }

  @Entity(name = "DeviceSession") @Table(name = "device_session")
  public static class DeviceSession {
    @Id public UUID id;
    @Column(name = "user_id") public UUID userId;
    @Column(name = "device_id") public String deviceId;
    @Column(name = "device_label") public String deviceLabel;
    @Column(name = "user_agent") public String userAgent;
    public String ip;
    @Column(name = "refresh_hash") public String refreshHash;
    @Column(name = "refresh_seq") public int refreshSeq;
    @Column(name = "created_at") public Instant createdAt = Instant.now();
    @Column(name = "last_seen_at") public Instant lastSeenAt = Instant.now();
    @Column(name = "expires_at") public Instant expiresAt;
    @Column(name = "revoked_at") public Instant revokedAt;
    @Column(name = "revoked_reason") public String revokedReason;
  }

  @Entity(name = "Personnel") @Table(name = "personnel")
  public static class Personnel {
    @Id public UUID id;
    @Column(name = "force_number") public String forceNumber;
    @Column(name = "full_name") public String fullName;
    public String rank;
    @Column(name = "org_node_id") public UUID orgNodeId;
    @Column(name = "user_id") public UUID userId;
    @Column(name = "posting_ref") public String postingRef;
    @Column(name = "operational_phone") public String operationalPhone;
    @Column(name = "next_of_kin_enc") public String nextOfKinEnc;
    @Column(name = "last_location_enc") public String lastLocationEnc;
    @Column(name = "last_location_at") public Instant lastLocationAt;
    public String status = "ACTIVE";
    @Column(name = "created_at") public Instant createdAt = Instant.now();
    @Column(name = "updated_at") public Instant updatedAt = Instant.now();
  }

  @Entity(name = "Shift") @Table(name = "shift")
  public static class Shift {
    @Id public UUID id;
    @Column(name = "org_node_id") public UUID orgNodeId;
    @Column(name = "personnel_id") public UUID personnelId;
    public String role;
    @Column(name = "starts_at") public Instant startsAt;
    @Column(name = "ends_at") public Instant endsAt;
    @Column(name = "created_by_id") public UUID createdById;
    @Column(name = "created_at") public Instant createdAt = Instant.now();
  }

  @Entity(name = "Incident") @Table(name = "incident")
  public static class Incident {
    @Id public UUID id;
    public String ref;
    public String source;
    public String category;
    public String priority;
    public String description;
    public Double lat;
    public Double lng;
    @Column(name = "location_estimated") public boolean locationEstimated;
    public String address;
    public String status;
    @Column(name = "scope_path") public String scopePath;
    @Column(name = "suggested_station_id") public UUID suggestedStationId;
    @Column(name = "suggested_reason") public String suggestedReason;
    @Column(name = "owner_station_id") public UUID ownerStationId;
    @Column(name = "routed_at") public Instant routedAt;
    @Column(name = "routed_by_id") public UUID routedById;
    @Column(name = "override_reason") public String overrideReason;
    @Column(name = "acknowledged_at") public Instant acknowledgedAt;
    @Column(name = "acknowledged_by_id") public UUID acknowledgedById;
    @Column(name = "escalation_level") public int escalationLevel;
    @Column(name = "outcome_code") public String outcomeCode;
    @Column(name = "closed_at") public Instant closedAt;
    @Column(name = "closed_by_id") public UUID closedById;
    @Column(name = "created_by_id") public UUID createdById;
    @Column(name = "created_at") public Instant createdAt = Instant.now();
    @Column(name = "updated_at") public Instant updatedAt = Instant.now();
  }

  @Entity(name = "Assignment") @Table(name = "assignment")
  public static class Assignment {
    @Id public UUID id;
    @Column(name = "incident_id") public UUID incidentId;
    @Column(name = "personnel_id") public UUID personnelId;
    public String status = "PENDING";
    @Column(name = "assigned_by_id") public UUID assignedById;
    @Column(name = "assigned_at") public Instant assignedAt = Instant.now();
    @Column(name = "responded_at") public Instant respondedAt;
  }

  @Entity(name = "EscalationRule") @Table(name = "escalation_rule")
  public static class EscalationRule {
    @Id public UUID id;
    public String priority;
    public int level;
    @Column(name = "after_seconds") public int afterSeconds;
    public String target;
    public boolean active = true;
    public int version = 1;
    @Column(name = "updated_by_id") public UUID updatedById;
    @Column(name = "updated_at") public Instant updatedAt = Instant.now();
  }

  @Entity(name = "ZoneAccessSession") @Table(name = "zone_access_session")
  public static class ZoneAccessSession {
    @Id public UUID id;
    @Column(name = "user_id") public UUID userId;
    @Column(name = "zone_node_id") public UUID zoneNodeId;
    @Column(name = "zone_path") public String zonePath;
    public String reason;
    public boolean emergency;
    @Column(name = "review_required") public boolean reviewRequired;
    @Column(name = "started_at") public Instant startedAt = Instant.now();
    @Column(name = "expires_at") public Instant expiresAt;
    @Column(name = "ended_at") public Instant endedAt;
  }

  // ---------------- repositories ----------------
  public interface OrgNodeRepo extends JpaRepository<OrgNode, UUID> {
    Optional<OrgNode> findByCode(String code);
    List<OrgNode> findByType(String type);
    @Query("select n from OrgNode n where n.path like concat(:prefix, '%') order by n.depth, n.name")
    List<OrgNode> findUnder(@Param("prefix") String prefix);
    List<OrgNode> findAllByOrderByDepthAscNameAsc();
  }
  public interface StationRepo extends JpaRepository<Station, UUID> {
    Optional<Station> findByOrgNodeId(UUID orgNodeId);
  }
  public interface UserRepo extends JpaRepository<AppUser, UUID> {
    Optional<AppUser> findByEmail(String email);
    boolean existsByRole(String role);
    List<AppUser> findByScopeNodeIdAndRoleInAndActiveTrue(UUID scopeNodeId, Collection<String> roles);
  }
  public interface SessionRepo extends JpaRepository<DeviceSession, UUID> {
    List<DeviceSession> findByUserIdAndRevokedAtIsNullAndExpiresAtAfter(UUID userId, Instant now);
    List<DeviceSession> findTop10ByUserIdOrderByCreatedAtDesc(UUID userId);
    @Modifying @Query("update DeviceSession s set s.revokedAt = :now, s.revokedReason = :reason where s.userId = :uid and s.revokedAt is null")
    int revokeAll(@Param("uid") UUID userId, @Param("now") Instant now, @Param("reason") String reason);
    @Modifying @Query("update DeviceSession s set s.refreshHash = :next, s.refreshSeq = :seq, s.lastSeenAt = :now where s.id = :id and s.refreshHash = :prev and s.revokedAt is null")
    int rotate(@Param("id") UUID id, @Param("prev") String prev, @Param("next") String next, @Param("seq") int seq, @Param("now") Instant now);
  }
  public interface PersonnelRepo extends JpaRepository<Personnel, UUID> {
    Optional<Personnel> findByForceNumber(String forceNumber);
    Optional<Personnel> findByUserId(UUID userId);
  }
  public interface ShiftRepo extends JpaRepository<Shift, UUID> {
    @Query("select count(s) from Shift s where s.personnelId = :pid and s.startsAt <= :now and s.endsAt > :now")
    long countLive(@Param("pid") UUID personnelId, @Param("now") Instant now);
    @Query("select count(s) > 0 from Shift s where s.personnelId = :pid and s.startsAt < :end and s.endsAt > :start")
    boolean overlaps(@Param("pid") UUID personnelId, @Param("start") Instant start, @Param("end") Instant end);
    @Query("select count(s) from Shift s where s.personnelId = :pid and s.endsAt > :now")
    long countFuture(@Param("pid") UUID personnelId, @Param("now") Instant now);
  }
  public interface IncidentRepo extends JpaRepository<Incident, UUID> {
    @Modifying @Query("update Incident i set i.status = 'ACKNOWLEDGED', i.acknowledgedAt = :now, i.acknowledgedById = :uid, i.updatedAt = :now where i.id = :id and i.status = 'AWAITING_ACK'")
    int acknowledge(@Param("id") UUID id, @Param("uid") UUID userId, @Param("now") Instant now);
    @Modifying @Query("update Incident i set i.escalationLevel = :level, i.updatedAt = :now where i.id = :id and i.escalationLevel < :level and i.status = 'AWAITING_ACK'")
    int escalate(@Param("id") UUID id, @Param("level") int level, @Param("now") Instant now);
    List<Incident> findByStatusAndRoutedAtIsNotNull(String status);
  }
  public interface AssignmentRepo extends JpaRepository<Assignment, UUID> {
    List<Assignment> findByIncidentId(UUID incidentId);
    Optional<Assignment> findByIncidentIdAndPersonnelId(UUID incidentId, UUID personnelId);
    long countByIncidentIdAndStatus(UUID incidentId, String status);
  }
  public interface RuleRepo extends JpaRepository<EscalationRule, UUID> {
    List<EscalationRule> findAllByOrderByPriorityAscLevelAsc();
    List<EscalationRule> findByPriorityAndActiveTrueOrderByLevelAsc(String priority);
    Optional<EscalationRule> findByPriorityAndLevel(String priority, int level);
  }
  public interface ZoneSessionRepo extends JpaRepository<ZoneAccessSession, UUID> {
    Optional<ZoneAccessSession> findFirstByUserIdAndEndedAtIsNullAndExpiresAtAfterOrderByStartedAtDesc(UUID userId, Instant now);
    List<ZoneAccessSession> findTop200ByOrderByStartedAtDesc();
    @Modifying @Query("update ZoneAccessSession z set z.endedAt = :now where z.userId = :uid and z.endedAt is null")
    int endAll(@Param("uid") UUID userId, @Param("now") Instant now);
  }
}
