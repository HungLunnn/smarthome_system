# Multi-stage build for SmartHome Spring Boot Backend (Java 21)
FROM eclipse-temurin:21-jdk-jammy AS builder
WORKDIR /build

COPY mvnw pom.xml ./
COPY .mvn ./.mvn
RUN sed -i 's/\r$//' mvnw && chmod +x mvnw
RUN ./mvnw dependency:go-offline -B

COPY src ./src
RUN ./mvnw clean package -DskipTests -B

FROM eclipse-temurin:21-jre-jammy AS runtime
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl tzdata \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system appgroup \
    && useradd --system --gid appgroup --create-home appuser \
    && mkdir -p /app/logs \
    && chown -R appuser:appgroup /app

COPY --from=builder --chown=appuser:appgroup /build/target/*.jar /app/app.jar

USER appuser
EXPOSE 8090

HEALTHCHECK --interval=15s --timeout=5s --start-period=35s --retries=5 \
    CMD curl -fsS http://localhost:8090/api/health || exit 1

ENTRYPOINT ["java", "-XX:+UseContainerSupport", "-XX:MaxRAMPercentage=75.0", "-jar", "/app/app.jar"]
