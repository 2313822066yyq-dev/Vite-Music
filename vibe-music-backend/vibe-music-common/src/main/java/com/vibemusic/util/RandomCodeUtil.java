package com.vibemusic.util;

import java.security.SecureRandom;

/**
 * 验证码生成工具。
 * <p>
 * 使用 {@link SecureRandom}（密码学安全随机数）而不是 {@link java.util.Random}，
 * 避免可预测的验证码。字符集中去掉了易混淆的 0/O/1/I。
 */
public final class RandomCodeUtil {

    private static final String CHARACTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int LENGTH = 6;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private RandomCodeUtil() {
    }

    /**
     * 生成随机的 6 位字母数字验证码
     *
     * @return 随机验证码
     */
    public static String generateRandomCode() {
        StringBuilder stringBuilder = new StringBuilder(LENGTH);
        for (int i = 0; i < LENGTH; i++) {
            int index = SECURE_RANDOM.nextInt(CHARACTERS.length());
            stringBuilder.append(CHARACTERS.charAt(index));
        }
        return stringBuilder.toString();
    }

}
