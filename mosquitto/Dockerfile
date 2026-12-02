FROM eclipse-mosquitto:2

COPY docker-entrypoint.sh /usr/local/bin/smarthome-mosquitto-entrypoint.sh
RUN sed -i 's/\r$//' /usr/local/bin/smarthome-mosquitto-entrypoint.sh \
    && chmod +x /usr/local/bin/smarthome-mosquitto-entrypoint.sh

EXPOSE 1883 9001

ENTRYPOINT ["/usr/local/bin/smarthome-mosquitto-entrypoint.sh"]
