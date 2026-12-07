# syntax=docker/dockerfile:1
# Build: Maven (pinned) -> Run: Temurin 21 JRE (pinned), non-root.
FROM maven:3.9.11-eclipse-temurin-21-noble AS build
WORKDIR /build
COPY pom.xml ./
RUN mvn -q -B dependency:go-offline
COPY src ./src
RUN mvn -q -B -DskipTests package && cp target/npf-erp.jar /npf-erp.jar

FROM eclipse-temurin:21.0.9_10-jre-noble
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system --gid 10001 npf && useradd --system --uid 10001 --gid npf --no-create-home npf
WORKDIR /app
COPY --from=build /npf-erp.jar /app/npf-erp.jar
USER npf
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
EXPOSE 4000
# Same image runs the API (NPF_ROLE=api, default) and the escalation worker (NPF_ROLE=worker, PORT=4001).
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=8 \
  CMD curl -fsS "http://localhost:${PORT:-4000}/actuator/health/readiness" || exit 1
ENTRYPOINT ["java", "-jar", "/app/npf-erp.jar"]
