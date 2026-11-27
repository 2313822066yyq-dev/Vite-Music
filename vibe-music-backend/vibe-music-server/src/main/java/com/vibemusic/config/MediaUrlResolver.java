package com.vibemusic.config;

import com.vibemusic.model.vo.SongDetailVO;
import com.vibemusic.model.vo.SongVO;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * 媒体 URL 解析器：数据库只存对象 key，返回给前端时再拼成完整地址。
 * <p>
 * 当前使用 MinIO 的 endpoint + bucket 作为公开访问前缀；
 * 以后接 CDN 时，把 minio.endpoint 换成 CDN 域名即可，业务代码不用改。
 */
@Component
public class MediaUrlResolver {

    /**
     * HLS 可用状态
     */
    private static final int HLS_STATUS_READY = 2;

    private final String publicBaseUrl;

    public MediaUrlResolver(@Value("${minio.endpoint}") String endpoint,
                            @Value("${minio.bucket}") String bucket) {
        this.publicBaseUrl = stripTrailingSlash(endpoint) + "/" + bucket;
    }

    /**
     * 根据 HLS 清单 key 和状态拼出可访问 URL
     */
    public String resolveHlsUrl(String manifestKey, Integer status) {
        if (status == null || status != HLS_STATUS_READY
                || manifestKey == null || manifestKey.isBlank()) {
            return null;
        }
        return publicBaseUrl + "/" + manifestKey.replaceFirst("^/+", "");
    }

    public void applyHlsUrl(SongVO song) {
        if (song != null) {
            song.setHlsUrl(resolveHlsUrl(song.getHlsManifestKey(), song.getHlsStatus()));
        }
    }

    public void applyHlsUrl(SongDetailVO song) {
        if (song != null) {
            song.setHlsUrl(resolveHlsUrl(song.getHlsManifestKey(), song.getHlsStatus()));
        }
    }

    public void applyHlsUrl(List<SongVO> songs) {
        if (songs != null) {
            songs.forEach(this::applyHlsUrl);
        }
    }

    private static String stripTrailingSlash(String value) {
        if (value == null) {
            return "";
        }
        return value.endsWith("/") ? value.substring(0, value.length() - 1) : value;
    }
}
