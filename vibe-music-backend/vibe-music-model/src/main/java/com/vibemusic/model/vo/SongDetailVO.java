package com.vibemusic.model.vo;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonIgnore;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.time.LocalDate;
import java.util.List;

@Data
public class SongDetailVO implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    /**
     * 歌曲 id
     */
    private Long songId;

    /**
     * 歌名
     */
    private String songName;

    /**
     * 歌手
     */
    private String artistName;

    /**
     * 专辑
     */
    private String album;

    /**
     * 歌词
     */
    private String lyric;

    /**
     * 歌曲时长
     */
    private String duration;

    /**
     * 歌曲封面 url
     */
    private String coverUrl;

    /**
     * 歌曲 url
     */
    private String audioUrl;

    /**
     * HLS 清单地址（master.m3u8），没有转码时为 null
     */
    private String hlsUrl;

    /**
     * HLS 清单在对象存储中的 key，仅供后端拼 URL 使用
     */
    @JsonIgnore
    private String hlsManifestKey;

    /**
     * HLS 状态：0 未转码 / 1 处理中 / 2 可用 / 3 失败
     */
    @JsonIgnore
    private Integer hlsStatus;

    /**
     * 歌曲发行时间
     */
    @JsonFormat(pattern = "yyyy-MM-dd")
    private LocalDate releaseTime;

    /**
     * 喜欢状态
     * 0：默认
     * 1：喜欢
     */
    private Integer likeStatus;

    /**
     * 评论列表
     */
    private List<CommentVO> comments;

}
