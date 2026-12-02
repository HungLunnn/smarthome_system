#!/bin/sh
set -eu

CONF_FILE="/mosquitto/config/mosquitto.conf"
PASSWD_FILE="/mosquitto/config/passwd"

mkdir -p /mosquitto/config /mosquitto/data /mosquitto/log

if [ -n "${MQTT_USERNAME:-}" ] && [ -n "${MQTT_PASSWORD:-}" ]; then
  echo "[mosquitto] Configuring authenticated MQTT broker for user '${MQTT_USERNAME}'"
  mosquitto_passwd -b -c "${PASSWD_FILE}" "${MQTT_USERNAME}" "${MQTT_PASSWORD}"
  chmod 0700 "${PASSWD_FILE}"
  chown mosquitto:mosquitto "${PASSWD_FILE}"

  cat > "${CONF_FILE}" <<EOF
persistence true
persistence_location /mosquitto/data/
log_dest stdout

listener 1883 0.0.0.0
allow_anonymous false
password_file ${PASSWD_FILE}
EOF
else
  echo "[mosquitto] Starting broker in anonymous mode (set MQTT_USERNAME & MQTT_PASSWORD to enable auth)"
  cat > "${CONF_FILE}" <<EOF
persistence true
persistence_location /mosquitto/data/
log_dest stdout

listener 1883 0.0.0.0
allow_anonymous true
EOF
fi

chown -R mosquitto:mosquitto /mosquitto/data /mosquitto/log /mosquitto/config
exec /usr/sbin/mosquitto -c "${CONF_FILE}"
