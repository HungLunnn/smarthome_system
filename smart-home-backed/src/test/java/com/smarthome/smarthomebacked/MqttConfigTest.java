package com.smarthome.smarthomebacked;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

import org.eclipse.paho.client.mqttv3.MqttConnectOptions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.messaging.SubscribableChannel;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.test.context.TestPropertySource;

@SpringBootTest
@TestPropertySource(properties = {
        "mqtt.broker-url=tcp://localhost:1883",
        "mqtt.username=testuser",
        "mqtt.password=secret123"
})
class MqttConfigTest {

    @Autowired
    private MqttConnectOptions mqttConnectOptions;

    @Autowired
    @Qualifier("mqttInputChannel")
    private SubscribableChannel mqttInputChannel;

    @Test
    void shouldLoadBrokerCredentialsFromProperties() {
        assertThat(mqttConnectOptions.getServerURIs()).containsExactly("tcp://localhost:1883");
        assertThat(mqttConnectOptions.getUserName()).isEqualTo("testuser");
        assertThat(mqttConnectOptions.getPassword()).isEqualTo("secret123".toCharArray());
        assertThat(mqttConnectOptions.isAutomaticReconnect()).isTrue();
    }

    @Test
    void shouldHaveARegisteredSubscriberOnMqttInputChannel() {
        assertThat(mqttInputChannel).isNotNull();

        assertThatCode(() -> mqttInputChannel.send(MessageBuilder.withPayload("hello")
                .setHeader("mqtt_receivedTopic", "home/test")
                .build()))
                .doesNotThrowAnyException();
    }
}
