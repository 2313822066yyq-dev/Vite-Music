#!/usr/bin/env python3
"""
把单个音频文件转成多码率 HLS（VOD）。

输出结构：
  <out-root>/songHls/<song-id>/<version>/
    master.m3u8
    128/index.m3u8 + seg_*.ts
    192/index.m3u8 + seg_*.ts

用法：
  python scripts/transcode_hls.py \
      --song-id 46 \
      --input "D:/tmp/46.mp3" \
      --out-root "D:/tmp/hls-out" \
      --version v1

ffmpeg 路径可通过环境变量 FFMPEG_BIN 指定，默认使用 PATH 中的 ffmpeg。
"""

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

DEFAULT_BITRATES = "128k,192k"
SEGMENT_SECONDS = 4


def bitrate_to_bandwidth(bitrate: str) -> int:
    value = bitrate.strip().lower()
    if value.endswith("k"):
        return int(float(value[:-1]) * 1000)
    if value.endswith("m"):
        return int(float(value[:-1]) * 1_000_000)
    return int(value)


def run(cmd: list[str]) -> None:
    print("+", " ".join(cmd), flush=True)
    subprocess.run(cmd, check=True)


def transcode_variant(ffmpeg: str, source: Path, variant_dir: Path, bitrate: str) -> None:
    variant_dir.mkdir(parents=True, exist_ok=True)
    run([
        ffmpeg, "-y",
        "-i", str(source),
        "-vn",
        "-c:a", "aac",
        "-profile:a", "aac_low",
        "-b:a", bitrate,
        "-ac", "2",
        "-ar", "44100",
        "-f", "hls",
        "-hls_time", str(SEGMENT_SECONDS),
        "-hls_playlist_type", "vod",
        "-hls_list_size", "0",
        "-hls_segment_filename", str(variant_dir / "seg_%03d.ts"),
        str(variant_dir / "index.m3u8"),
    ])


def write_master(master: Path, bitrates: list[str]) -> None:
    lines = ["#EXTM3U", "#EXT-X-VERSION:3"]
    for bitrate in bitrates:
        bandwidth = bitrate_to_bandwidth(bitrate)
        lines.append(
            f'#EXT-X-STREAM-INF:BANDWIDTH={bandwidth},'
            f'AVERAGE-BANDWIDTH={bandwidth},CODECS="mp4a.40.2"'
        )
        lines.append(f"{bitrate}/index.m3u8")
    master.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="Transcode an audio file to multi-bitrate HLS")
    parser.add_argument("--song-id", required=True, help="歌曲 id，用于输出目录")
    parser.add_argument("--input", required=True, help="源音频文件路径")
    parser.add_argument("--out-root", required=True, help="输出根目录，例如 D:/tmp/hls-out")
    parser.add_argument("--version", default="v1", help="版本目录，默认 v1")
    parser.add_argument("--bitrates", default=DEFAULT_BITRATES, help="逗号分隔，例如 128k,192k")
    args = parser.parse_args()

    ffmpeg = os.environ.get("FFMPEG_BIN", "ffmpeg")
    source = Path(args.input).resolve()
    if not source.is_file():
        print(f"源文件不存在: {source}", file=sys.stderr)
        return 1

    bitrates = [b.strip() for b in args.bitrates.split(",") if b.strip()]
    if not bitrates:
        print("至少需要一个码率", file=sys.stderr)
        return 1

    target = Path(args.out_root).resolve() / "songHls" / str(args.song_id) / args.version
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True, exist_ok=True)

    for bitrate in bitrates:
        transcode_variant(ffmpeg, source, target / bitrate, bitrate)

    write_master(target / "master.m3u8", bitrates)
    print(f"完成: {target}")
    print(f"manifest: {target / 'master.m3u8'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
