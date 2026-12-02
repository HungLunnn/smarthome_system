package com.smarthome.smarthomebacked.config;

import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SecurityFiltersTest {

    @Test
    void apiKeyFilterShouldProtectApiAndBypassHealth() throws Exception {
        ApiKeyAuthFilter filter = new ApiKeyAuthFilter("my-secret-key");
        AtomicInteger passed = new AtomicInteger();
        FilterChain chain = (req, res) -> passed.incrementAndGet();

        // /api/health bypasses auth
        MockHttpServletRequest healthReq = new MockHttpServletRequest("GET", "/api/health");
        MockHttpServletResponse healthRes = new MockHttpServletResponse();
        filter.doFilter(healthReq, healthRes, chain);
        assertEquals(200, healthRes.getStatus());
        assertEquals(1, passed.get());

        // /api/devices/status without key -> 401
        MockHttpServletRequest unauthReq = new MockHttpServletRequest("GET", "/api/devices/status");
        MockHttpServletResponse unauthRes = new MockHttpServletResponse();
        filter.doFilter(unauthReq, unauthRes, chain);
        assertEquals(401, unauthRes.getStatus());
        assertEquals(1, passed.get());

        // /api/devices/status with valid X-API-Key -> allowed
        MockHttpServletRequest authReq = new MockHttpServletRequest("GET", "/api/devices/status");
        authReq.addHeader("X-API-Key", "my-secret-key");
        MockHttpServletResponse authRes = new MockHttpServletResponse();
        filter.doFilter(authReq, authRes, chain);
        assertEquals(200, authRes.getStatus());
        assertEquals(2, passed.get());
    }

    @Test
    void aiRateLimitFilterShouldRejectAfterLimitPerMinute() throws Exception {
        AiRateLimitFilter filter = new AiRateLimitFilter(2);
        AtomicInteger passed = new AtomicInteger();
        FilterChain chain = (req, res) -> passed.incrementAndGet();

        for (int i = 0; i < 2; i++) {
            MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/ai/chat");
            req.setRemoteAddr("192.168.1.50");
            MockHttpServletResponse res = new MockHttpServletResponse();
            filter.doFilter(req, res, chain);
            assertEquals(200, res.getStatus());
        }
        assertEquals(2, passed.get());

        // 3rd request within 1 minute -> 429 Too Many Requests
        MockHttpServletRequest blockedReq = new MockHttpServletRequest("POST", "/api/ai/chat");
        blockedReq.setRemoteAddr("192.168.1.50");
        MockHttpServletResponse blockedRes = new MockHttpServletResponse();
        filter.doFilter(blockedReq, blockedRes, chain);
        assertEquals(429, blockedRes.getStatus());
        assertTrue(blockedRes.getHeader("Retry-After") != null);
        assertEquals(2, passed.get());

        // Different endpoint is not rate-limited
        MockHttpServletRequest otherReq = new MockHttpServletRequest("GET", "/api/devices/status");
        otherReq.setRemoteAddr("192.168.1.50");
        MockHttpServletResponse otherRes = new MockHttpServletResponse();
        filter.doFilter(otherReq, otherRes, chain);
        assertEquals(200, otherRes.getStatus());
        assertEquals(3, passed.get());
    }
}
