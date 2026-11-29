"""
SmartHome IoT Firmware Simulator (ESP32 + DHT22 + Lamp + Fan) - Deliverable B8.

Chạy bằng venv sẵn có trong dự án:
  MQTT mode (cần Mosquitto chạy trên localhost:1883):
    .venv\\Scripts\\python.exe scripts\\firmware_simulator.py --mode mqtt --broker localhost --port 1883

  HTTP fallback mode (không cần Mosquitto, gửi thẳng vào Spring Boot REST API):
    .venv\\Scripts\\python.exe scripts\\firmware_simulator.py --mode http --api http://localhost:8090
"""

from __future__ import annotations

import argparse
import json
import random
import signal
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone


def iso_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def run_http_mode(api_base: str, room_id: str, interval: float) -> None:
    url = f"{api_base.rstrip('/')}/api/devices/telemetry"
    temp = 27.5
    hum = 60.0
    print(f"[HTTP-SIM] Pushing telemetry to {url} every {interval}s (Ctrl+C to stop)")

    while True:
        temp = round(min(34.0, max(22.0, temp + random.uniform(-0.6, 0.6))), 1)
        hum = round(min(82.0, max(42.0, hum + random.uniform(-2.0, 2.0))), 1)
        payload = json.dumps({
            "roomId": room_id,
            "temperature": temp,
            "humidity": hum,
            "timestamp": iso_now(),
        }).encode("utf-8")

        req = urllib.request.Request(
            url,
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                print(f"[HTTP-SIM] {iso_now()} -> temp={temp}C, hum={hum}% | HTTP {resp.status}")
        except urllib.error.URLError as exc:
            print(f"[HTTP-SIM] Error contacting backend: {exc}")

        time.sleep(interval)


def run_mqtt_mode(broker: str, port: int, room_id: str, interval: float, username: str, password: str) -> None:
    import paho.mqtt.client as mqtt

    state = {
        "lamp1": {"status": "OFF", "value": 0},
        "fan1": {"status": "OFF", "value": 0},
    }
    temp = 27.5
    hum = 60.0

    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"esp32-sim-{room_id}")
    if username:
        client.username_pw_set(username, password)

    lwt_topic = f"home/{room_id}/esp32-node1/availability"
    lwt_payload = json.dumps({
        "deviceId": "esp32-node1",
        "roomId": room_id,
        "status": "OFFLINE",
        "message": "ESP32 mất kết nối đột ngột (LWT)",
        "timestamp": iso_now(),
    })
    client.will_set(lwt_topic, lwt_payload, qos=1, retain=True)

    def publish_availability(status: str) -> None:
        for dev in ("esp32-node1", "lamp1", "fan1", "temp1", "hum1"):
            topic = f"home/{room_id}/{dev}/availability"
            body = json.dumps({
                "deviceId": dev,
                "roomId": room_id,
                "status": status,
                "timestamp": iso_now(),
            })
            client.publish(topic, body, qos=1, retain=True)

    def publish_device_status(device_id: str) -> None:
        dev_type = "light" if "lamp" in device_id else "fan"
        info = state[device_id]
        topic = f"home/{room_id}/{device_id}/status"
        body = json.dumps({
            "deviceId": device_id,
            "roomId": room_id,
            "type": dev_type,
            "status": info["status"],
            "value": info["value"],
            "unit": "bool" if dev_type == "light" else "level",
            "message": f"ESP32 xác nhận {device_id} = {info['status']}" + (
                f" (mức {info['value']})" if dev_type == "fan" and info["status"] == "ON" else ""
            ),
            "timestamp": iso_now(),
        })
        client.publish(topic, body, qos=1)
        print(f"[MQTT-SIM] ACK -> {topic}: {body}")

    def on_connect(cli, userdata, flags, reason_code, properties) -> None:
        print(f"[MQTT-SIM] Connected to {broker}:{port} (reason={reason_code})")
        cli.subscribe(f"home/{room_id}/+/command", qos=1)
        publish_availability("ONLINE")
        publish_device_status("lamp1")
        publish_device_status("fan1")

    def on_message(cli, userdata, msg) -> None:
        try:
            data = json.loads(msg.payload.decode("utf-8"))
        except Exception as exc:
            print(f"[MQTT-SIM] Ignored invalid JSON on {msg.topic}: {exc}")
            return

        device_id = data.get("deviceId")
        command = str(data.get("command", "")).upper()
        speed = data.get("speed")
        print(f"[MQTT-SIM] CMD <- {msg.topic}: command={command}, speed={speed}")

        if device_id == "lamp1":
            is_on = command != "OFF"
            state["lamp1"] = {"status": "ON" if is_on else "OFF", "value": 1 if is_on else 0}
            publish_device_status("lamp1")
        elif device_id == "fan1":
            if command == "OFF" or speed == 0:
                state["fan1"] = {"status": "OFF", "value": 0}
            else:
                resolved_speed = int(speed) if speed in (1, 2, 3) else 1
                state["fan1"] = {"status": "ON", "value": resolved_speed}
            publish_device_status("fan1")

    client.on_connect = on_connect
    client.on_message = on_message
    client.connect(broker, port, keepalive=60)
    client.loop_start()

    def handle_exit(signum, frame) -> None:
        print("\n[MQTT-SIM] Shutting down gracefully, publishing OFFLINE...")
        publish_availability("OFFLINE")
        time.sleep(0.3)
        client.loop_stop()
        client.disconnect()
        sys.exit(0)

    signal.signal(signal.SIGINT, handle_exit)
    signal.signal(signal.SIGTERM, handle_exit)

    while True:
        temp = round(min(34.0, max(22.0, temp + random.uniform(-0.6, 0.6))), 1)
        hum = round(min(82.0, max(42.0, hum + random.uniform(-2.0, 2.0))), 1)
        ts = iso_now()

        temp_payload = json.dumps({
            "deviceId": "temp1",
            "roomId": room_id,
            "type": "temperature",
            "status": "ACTIVE",
            "value": temp,
            "unit": "C",
            "timestamp": ts,
        })
        hum_payload = json.dumps({
            "deviceId": "hum1",
            "roomId": room_id,
            "type": "humidity",
            "status": "ACTIVE",
            "value": hum,
            "unit": "%",
            "timestamp": ts,
        })
        client.publish(f"home/{room_id}/temp1/telemetry", temp_payload, qos=1)
        client.publish(f"home/{room_id}/hum1/telemetry", hum_payload, qos=1)
        print(f"[MQTT-SIM] TELEMETRY -> temp1={temp}C, hum1={hum}%")
        time.sleep(interval)


def main() -> None:
    parser = argparse.ArgumentParser(description="SmartHome ESP32 Firmware Simulator")
    parser.add_argument("--mode", choices=("mqtt", "http"), default="mqtt")
    parser.add_argument("--broker", default="localhost")
    parser.add_argument("--port", type=int, default=1883)
    parser.add_argument("--username", default="")
    parser.add_argument("--password", default="")
    parser.add_argument("--api", default="http://localhost:8090")
    parser.add_argument("--room", default="room1")
    parser.add_argument("--interval", type=float, default=5.0)
    args = parser.parse_args()

    try:
        if args.mode == "http":
            run_http_mode(args.api, args.room, args.interval)
        else:
            run_mqtt_mode(args.broker, args.port, args.room, args.interval, args.username, args.password)
    except KeyboardInterrupt:
        print("\nSimulator stopped.")


if __name__ == "__main__":
    main()
