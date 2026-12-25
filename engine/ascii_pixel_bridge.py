#!/usr/bin/env python3
"""
Credentia ASCII Pixel Studio Bridge
Integrates upstream logic from https://github.com/avishek-coding/Ascii-Pixel
Actual upstream entry points inspected:
  - eye.py        : monochrome ASCII video player (COLS=140, cv2.normalize MINMAX, ASCII_CHARS=" .:-=+*#%@")
  - colour_eye.py : original RGB colour-preserved ASCII video player (COLS=110, INTER_AREA, ASCII_CHARS=" .:-=+*#%@")
Note: README.md mentions `ascii_video.py`, which does not exist in the upstream repo.

This bridge streams frames with bounded memory directly into ffmpeg stdin for
MP4 (with preserved audio), animated GIF, or PNG exports, emitting newline-delimited
JSON progress events to stdout and supporting cooperative cancel via a cancel file.
"""

import json
import os
import shutil
import subprocess
import sys


def emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload) + "\n")
    sys.stdout.flush()


def hex_to_rgb(color: str, fallback: tuple[int, int, int]) -> tuple[int, int, int]:
    c = (color or "").strip().lstrip("#")
    if len(c) == 6:
        try:
            return (int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16))
        except ValueError:
            return fallback
    return fallback


def load_glyph_font(size: int):
    from PIL import ImageFont

    candidates = [
        "C:/Windows/Fonts/courbd.ttf",
        "/Library/Fonts/Courier New Bold.ttf",
        "/System/Library/Fonts/Supplemental/Courier New Bold.ttf",
        "/usr/share/fonts/truetype/msttcorefonts/Courier_New_Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf",
        "/System/Library/Fonts/Menlo.ttc",
        "C:/Windows/Fonts/consolab.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                continue
    return ImageFont.load_default()


def render_ascii_frame_rgb(
    bgr_frame,
    cols: int,
    rows: int,
    charset: str,
    mode: str,
    fg_rgb: tuple[int, int, int],
    bg_rgb: tuple[int, int, int],
    contrast: float,
    brightness: float,
    cell_w: int,
    cell_h: int,
    glyph_masks,
    np_mod,
    cv2_mod,
):
    small = cv2_mod.resize(bgr_frame, (cols, rows), interpolation=cv2_mod.INTER_AREA)
    gray = cv2_mod.cvtColor(small, cv2_mod.COLOR_BGR2GRAY)
    rgb = cv2_mod.cvtColor(small, cv2_mod.COLOR_BGR2RGB)

    has_adjust = abs(contrast - 1.0) > 1e-4 or abs(brightness) > 1e-4
    if has_adjust:
        gray_f = (gray.astype(np_mod.float32) - 128.0) * contrast + 128.0 + (brightness * 255.0)
        gray = np_mod.clip(gray_f, 0, 255).astype(np_mod.uint8)
        rgb_f = (rgb.astype(np_mod.float32) - 128.0) * contrast + 128.0 + (brightness * 255.0)
        rgb = np_mod.clip(rgb_f, 0, 255).astype(np_mod.uint8)

    # Exact eye.py MINMAX normalization in monochrome mode
    if mode == "mono":
        gray = cv2_mod.normalize(gray, None, 0, 255, cv2_mod.NORM_MINMAX)

    max_idx = max(1, len(charset) - 1)
    out = np_mod.empty((rows * cell_h, cols * cell_w, 3), dtype=np_mod.uint8)
    out[:, :, 0] = bg_rgb[0]
    out[:, :, 1] = bg_rgb[1]
    out[:, :, 2] = bg_rgb[2]

    indices = np_mod.clip((gray.astype(np_mod.float32) / 255.0 * max_idx).astype(np_mod.int32), 0, max_idx)

    for y in range(rows):
        y0 = y * cell_h
        for x in range(cols):
            idx = int(indices[y, x])
            if charset[idx] == " ":
                continue
            mask = glyph_masks[idx]
            if mask is None:
                continue
            if mode == "rgb":
                # Exact unmodified RGB pixel color from colour_eye.py (or adjusted if user changed sliders)
                cr, cg, cb = int(rgb[y, x, 0]), int(rgb[y, x, 1]), int(rgb[y, x, 2])
            else:
                cr, cg, cb = fg_rgb
            x0 = x * cell_w
            region = out[y0 : y0 + cell_h, x0 : x0 + cell_w]
            inv = 1.0 - mask
            region[:, :, 0] = (cr * mask + bg_rgb[0] * inv).astype(np_mod.uint8)
            region[:, :, 1] = (cg * mask + bg_rgb[1] * inv).astype(np_mod.uint8)
            region[:, :, 2] = (cb * mask + bg_rgb[2] * inv).astype(np_mod.uint8)

    return out


def build_glyph_masks(charset: str, cell_w: int, cell_h: int, font, np_mod):
    from PIL import Image, ImageDraw

    masks = []
    for ch in charset:
        if ch == " ":
            masks.append(None)
            continue
        img = Image.new("L", (cell_w, cell_h), 0)
        draw = ImageDraw.Draw(img)
        draw.text((cell_w // 2, cell_h // 2), ch, fill=255, font=font, anchor="mm")
        arr = np_mod.asarray(img, dtype=np_mod.float32) / 255.0
        masks.append(arr)
    return masks


def main() -> int:
    try:
        raw = sys.stdin.read()
        cfg = json.loads(raw) if raw.strip() else {}
    except Exception as exc:
        emit({"type": "error", "message": f"Invalid JSON input: {exc}"})
        return 2

    input_path = cfg.get("inputPath")
    output_path = cfg.get("outputPath")
    fmt = (cfg.get("format") or "mp4").lower()
    mode = "mono" if cfg.get("mode") == "mono" else "rgb"
    cols = max(24, min(220, int(cfg.get("cols") or (140 if mode == "mono" else 110))))
    charset = cfg.get("charset") or " .:-=+*#%@"
    if len(charset) < 2:
        charset = " .:-=+*#%@"
    fg_rgb = hex_to_rgb(cfg.get("fgColor") or "#ffffff", (255, 255, 255))
    bg_rgb = hex_to_rgb(cfg.get("bgColor") or "#000000", (0, 0, 0))
    contrast = float(cfg.get("contrast") if cfg.get("contrast") is not None else 1.0)
    brightness = float(cfg.get("brightness") if cfg.get("brightness") is not None else 0.0)
    target_fps = max(1.0, min(60.0, float(cfg.get("fps") or 24.0)))
    preserve_audio = bool(cfg.get("preserveAudio", True))
    cancel_file = cfg.get("cancelFile")

    if not input_path or not os.path.exists(input_path):
        emit({"type": "error", "message": "Input media file not found."})
        return 1
    if not output_path:
        emit({"type": "error", "message": "Missing outputPath."})
        return 1

    try:
        import cv2
        import numpy as np
        from PIL import Image
    except ImportError as exc:
        emit({
            "type": "error",
            "message": f"Missing Python dependency ({exc}). Install via Credentia Local Engine Setup.",
        })
        return 1

    # Match Courier New Bold 9/10pt CELL_W/CELL_H ratio (6x11) from upstream eye.py / colour_eye.py
    cell_w = max(6, min(14, int(cfg.get("cellWidth") or 6)))
    cell_h = max(9, min(26, int(round(cell_w * (11.0 / 6.0)))))
    font = load_glyph_font(max(9, int(round(cell_w / 0.6001))))
    masks = build_glyph_masks(charset, cell_w, cell_h, font, np)

    def is_cancelled() -> bool:
        return bool(cancel_file and os.path.exists(cancel_file))

    if fmt == "png":
        img = cv2.imread(input_path)
        if img is None:
            cap = cv2.VideoCapture(input_path)
            ok, img = cap.read()
            cap.release()
            if not ok or img is None:
                emit({"type": "error", "message": "Could not decode image or video frame."})
                return 1
        h, w = img.shape[:2]
        rows = max(16, min(180, int(cols * h / max(1, w) * cell_w / cell_h)))
        rendered = render_ascii_frame_rgb(
            img, cols, rows, charset, mode, fg_rgb, bg_rgb, contrast, brightness, cell_w, cell_h, masks, np, cv2
        )
        Image.fromarray(rendered).save(output_path, "PNG")
        emit({"type": "done", "outputPath": output_path, "frames": 1, "width": cols * cell_w, "height": rows * cell_h})
        return 0

    ffmpeg = shutil.which("ffmpeg")
    if fmt == "mp4" and not ffmpeg:
        emit({"type": "error", "message": "ffmpeg is required on PATH for H.264 MP4 + audio export."})
        return 1

    cap = cv2.VideoCapture(input_path)
    if not cap.isOpened():
        emit({"type": "error", "message": "OpenCV could not open input video."})
        return 1

    src_fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    total_src_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    ok, first = cap.read()
    if not ok or first is None:
        cap.release()
        emit({"type": "error", "message": "Input video contains no decodable frames."})
        return 1

    h, w = first.shape[:2]
    rows = max(16, min(160, int(cols * h / max(1, w) * cell_w / cell_h)))
    # Ensure even dimensions for H.264 yuv420p
    out_w = cols * cell_w
    out_h = rows * cell_h
    if out_w % 2 != 0:
        out_w += 1
    if out_h % 2 != 0:
        out_h += 1

    step = max(1.0, src_fps / target_fps)
    emit({
        "type": "start",
        "width": out_w,
        "height": out_h,
        "cols": cols,
        "rows": rows,
        "fps": target_fps,
        "estimatedFrames": int(total_src_frames / step) if total_src_frames > 0 else 0,
    })

    if fmt == "gif":
        gif_frames = []
        max_gif_frames = 180
        idx = 0
        next_pick = 0.0
        frame = first
        while True:
            if is_cancelled():
                cap.release()
                emit({"type": "cancelled"})
                return 0
            if idx >= next_pick and len(gif_frames) < max_gif_frames:
                rendered = render_ascii_frame_rgb(
                    frame, cols, rows, charset, mode, fg_rgb, bg_rgb, contrast, brightness, cell_w, cell_h, masks, np, cv2
                )
                gif_frames.append(Image.fromarray(rendered))
                next_pick += step
                if len(gif_frames) % 10 == 0:
                    emit({"type": "progress", "frame": len(gif_frames), "total": min(max_gif_frames, int(total_src_frames / step) or 1)})
            idx += 1
            if len(gif_frames) >= max_gif_frames:
                break
            ok, frame = cap.read()
            if not ok:
                break
        cap.release()
        if not gif_frames:
            emit({"type": "error", "message": "No frames rendered for GIF."})
            return 1
        duration_ms = max(20, int(round(1000.0 / target_fps)))
        gif_frames[0].save(
            output_path,
            format="GIF",
            save_all=True,
            append_images=gif_frames[1:],
            duration=duration_ms,
            loop=0,
            optimize=True,
        )
        emit({"type": "done", "outputPath": output_path, "frames": len(gif_frames), "width": cols * cell_w, "height": rows * cell_h})
        return 0

    # MP4 streaming encode via ffmpeg stdin (bounded memory!)
    ff_cmd = [
        ffmpeg,
        "-y",
        "-v",
        "error",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        f"{cols * cell_w}x{rows * cell_h}",
        "-r",
        str(target_fps),
        "-i",
        "-",
    ]
    if preserve_audio:
        ff_cmd += ["-i", input_path, "-map", "0:v:0", "-map", "1:a:0?", "-c:a", "aac", "-b:a", "128k", "-shortest"]
    ff_cmd += [
        "-vf",
        f"pad={out_w}:{out_h}:0:0:color=black",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "22",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        output_path,
    ]

    proc = subprocess.Popen(ff_cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    idx = 0
    written = 0
    next_pick = 0.0
    frame = first
    est = max(1, int(total_src_frames / step)) if total_src_frames > 0 else 1

    try:
        while True:
            if is_cancelled():
                proc.terminate()
                cap.release()
                emit({"type": "cancelled"})
                return 0
            if idx >= next_pick:
                rendered = render_ascii_frame_rgb(
                    frame, cols, rows, charset, mode, fg_rgb, bg_rgb, contrast, brightness, cell_w, cell_h, masks, np, cv2
                )
                assert proc.stdin is not None
                proc.stdin.write(rendered.tobytes())
                written += 1
                next_pick += step
                if written % 8 == 0:
                    emit({"type": "progress", "frame": written, "total": est, "pct": min(99, int(written * 100 / est))})
            idx += 1
            ok, frame = cap.read()
            if not ok:
                break
        if proc.stdin:
            proc.stdin.close()
        stderr_out = proc.stderr.read().decode("utf-8", errors="replace") if proc.stderr else ""
        rc = proc.wait()
        cap.release()
        if rc != 0:
            emit({"type": "error", "message": f"ffmpeg failed (exit {rc}): {stderr_out[:400]}"})
            return 1
        emit({"type": "done", "outputPath": output_path, "frames": written, "width": out_w, "height": out_h})
        return 0
    except BrokenPipeError:
        cap.release()
        emit({"type": "error", "message": "ffmpeg pipe closed unexpectedly."})
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
