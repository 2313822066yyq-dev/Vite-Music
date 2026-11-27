package com.vibemusic.util;

import com.auth0.jwt.JWT;
import com.auth0.jwt.algorithms.Algorithm;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.Map;

/**
 * JWT 工具类。
 * <p>
 * 密钥不再硬编码在代码里，而是由 {@code jwt.secret} 注入（配置在 application-dev.yml，
 * 生产环境建议使用环境变量或密钥管理服务），并在启动时校验密钥强度。
 */
@Component
public class JwtUtil {

    /**
     * HMAC-SHA256 的密钥建议至少 32 字节（256 bit）
     */
    private static final int MIN_SECRET_BYTES = 32;

    private final String secret;
    private final long expirationMs;

    public JwtUtil(@Value("${jwt.secret}") String secret,
                   @Value("${jwt.expiration-ms:21600000}") long expirationMs) {
        if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < MIN_SECRET_BYTES) {
            throw new IllegalStateException(
                    "JWT 密钥未配置或长度不足 " + MIN_SECRET_BYTES + " 字节，"
                            + "请在 application-dev.yml 的 vibe-music.jwt.secret 中配置足够长的随机密钥");
        }
        if (expirationMs <= 0) {
            throw new IllegalStateException("JWT 过期时间必须大于 0（毫秒）");
        }
        this.secret = secret;
        this.expirationMs = expirationMs;
    }

    /**
     * 生成 JWT token
     *
     * @param claims 自定义的业务数据
     * @return JWT token
     */
    public String generateToken(Map<String, Object> claims) {
        return JWT.create()
                .withClaim("claims", claims) // 自定义的业务数据
                .withExpiresAt(new Date(System.currentTimeMillis() + expirationMs)) // 过期时间可配置
                .sign(Algorithm.HMAC256(secret)); // 使用 HMAC256 算法加密
    }

    /**
     * 解析 JWT token
     *
     * @param token JWT token
     * @return 自定义的业务数据
     */
    public Map<String, Object> parseToken(String token) {
        return JWT.require(Algorithm.HMAC256(secret))
                .build()
                .verify(token)
                .getClaim("claims")
                .asMap();
    }

}
