package com.smarthome.smarthomebacked.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Sliding-window per-client rate limiter for POST /api/ai/chat (Security 1.3).
 * Prevents quota exhaustion when an external AI provider key is configured.
 */
@Component
public class AiRateLimitFilter extends OncePerRequestFilter {

    private static final Duration WINDOW = Duration.ofMinutes(1);

    private final int maxRequestsPerMinute;
    private final ConcurrentHashMap<String, Deque<Instant>> requestWindows = new ConcurrentHashMap<>();

    public AiRateLimitFilter(@Value("${app.security.ai-rate-limit-per-minute:20}") int maxRequestsPerMinute) {
        this.maxRequestsPerMinute = maxRequestsPerMinute;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        if (maxRequestsPerMinute <= 0) {
            return true;
        }
        return !("POST".equalsIgnoreCase(request.getMethod()) && "/api/ai/chat".equals(request.getRequestURI()));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String clientKey = resolveClientKey(request);
        Instant now = Instant.now();
        Instant cutoff = now.minus(WINDOW);

        Deque<Instant> timestamps = requestWindows.computeIfAbsent(clientKey, k -> new ArrayDeque<>());
        long retryAfterSeconds = 0;
        boolean allowed;
        int remaining;

        synchronized (timestamps) {
            while (!timestamps.isEmpty() && timestamps.peekFirst().isBefore(cutoff)) {
                timestamps.pollFirst();
            }
            if (timestamps.size() >= maxRequestsPerMinute) {
                allowed = false;
                remaining = 0;
                Instant oldest = timestamps.peekFirst();
                retryAfterSeconds = oldest != null
                        ? Math.max(1L, Duration.between(now, oldest.plus(WINDOW)).toSeconds() + 1)
                        : 60L;
            } else {
                timestamps.addLast(now);
                allowed = true;
                remaining = Math.max(0, maxRequestsPerMinute - timestamps.size());
            }
        }

        response.setHeader("X-RateLimit-Limit", String.valueOf(maxRequestsPerMinute));
        response.setHeader("X-RateLimit-Remaining", String.valueOf(remaining));

        if (!allowed) {
            response.setStatus(429);
            response.setHeader("Retry-After", String.valueOf(retryAfterSeconds));
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.getWriter().write(
                    "{\"error\":\"TOO_MANY_REQUESTS\",\"message\":\"Bạn đang gửi quá nhiều câu hỏi cho Trợ lý AI. Vui lòng thử lại sau "
                            + retryAfterSeconds + " giây.\",\"status\":429,\"retryAfterSeconds\":"
                            + retryAfterSeconds + ",\"timestamp\":\"" + now + "\"}"
            );
            return;
        }

        filterChain.doFilter(request, response);
    }

    private String resolveClientKey(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        String remoteAddr = request.getRemoteAddr();
        return remoteAddr != null && !remoteAddr.isBlank() ? remoteAddr : "unknown";
    }

    public void reset() {
        requestWindows.clear();
    }
}
