#!/usr/bin/env python3
"""Block Eviscerate Mobile — Offline Chatterbox VoiceBank Generator (Windows 11 + CUDA).

Supports two offline generation modes:
  --mode vc  : Converts raw human acting WAVs in raw_acting/<CATEGORY>/*.wav into each
               target voice WAV in targets/ using ChatterboxVC.
  --mode tts : Synthesizes a curated 42-line high-panic script (7 lines x 6 categories)
               into each target voice WAV in targets/ using ChatterboxTTS.

Use --dry-run to validate paths, script inventory, and output layout without importing
torch/chatterbox or writing audio files.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Dict, List, Tuple

CATEGORIES: Tuple[str, ...] = (
    "DREAD",
    "SNIP_PAIN",
    "CLEAVE_SCREAM",
    "SEVERED_GASP",
    "SLAM_GRUNT",
    "DISSOCIATED",
)

DEFAULT_TARGETS: Tuple[str, ...] = ("cute", "heavy", "raspy")

# Per-category ChatterboxTTS emotional exaggeration (0.65..1.05) and cfg_weight tuning
CATEGORY_TTS_PARAMS: Dict[str, Dict[str, float]] = {
    "DREAD":         {"exaggeration": 0.78, "cfg_weight": 0.50},
    "SNIP_PAIN":     {"exaggeration": 0.92, "cfg_weight": 0.42},
    "CLEAVE_SCREAM": {"exaggeration": 1.05, "cfg_weight": 0.35},
    "SEVERED_GASP":  {"exaggeration": 0.95, "cfg_weight": 0.38},
    "SLAM_GRUNT":    {"exaggeration": 0.85, "cfg_weight": 0.45},
    "DISSOCIATED":   {"exaggeration": 0.65, "cfg_weight": 0.60},
}

# 42 short high-panic lines (7 per category) designed for rapid mobile feedback & choke-cuts
EMOTIONAL_SCRIPT: Dict[str, List[str]] = {
    "DREAD": [
        "Wait—no, no, please!",
        "Put those down! Please!",
        "Not the kitchen, not me!",
        "Hey—I fit! I swear I fit!",
        "Stop looking at me like that!",
        "No, no, don't pick me up!",
        "Wait, wait, give me a second!",
    ],
    "SNIP_PAIN": [
        "Agh! It hurts!",
        "Ow! Stop pinching my edge!",
        "Ngh—that stings!",
        "Aah! You're cutting right through!",
        "Stop! Stop snipping me!",
        "Yow—my corner!",
        "Egh! That's sharp, stop!",
    ],
    "CLEAVE_SCREAM": [
        "NOOO! Stop!",
        "AAAHH! Don't chop me!",
        "WAIT—NOT THE AXE—AAAH!",
        "OH NO! NOOO!",
        "STOP IT! AAAHH!",
        "MY SIDE! AAAAAH!",
        "PLEASE NO—AAAGH!",
    ],
    "SEVERED_GASP": [
        "Ghhk—!",
        "Hhhk—ah!",
        "Khh—!",
        "Gah—hhk!",
        "Hup—khk!",
        "Tchk—hh!",
        "Ghh—wait—!",
    ],
    "SLAM_GRUNT": [
        "Oof—stop throwing me!",
        "Ugh! My face!",
        "Hngk—ow!",
        "Bwah—quit slamming me!",
        "Guh! Everything's spinning!",
        "Oof! Watch the table!",
        "Ungh—that bruised!",
    ],
    "DISSOCIATED": [
        "please...",
        "it's fine... I'm fine...",
        "I don't... fit anymore...",
        "is it over...?",
        "where did my side go...",
        "so cold on this board...",
        "just... put me in the tray...",
    ],
}


def resolve_device(requested: str, dry_run: bool) -> str:
    if requested in ("cuda", "cpu"):
        return requested
    if dry_run:
        return "auto (cuda if torch.cuda.is_available() else cpu)"
    import torch  # type: ignore
    return "cuda" if torch.cuda.is_available() else "cpu"


def discover_targets(targets_dir: Path, dry_run: bool) -> List[Tuple[str, Path]]:
    wavs = sorted(targets_dir.glob("*.wav")) if targets_dir.exists() else []
    if wavs:
        return [(p.stem, p) for p in wavs]
    if dry_run:
        return [(name, targets_dir / f"{name}.wav") for name in DEFAULT_TARGETS]
    raise FileNotFoundError(
        f"No target voice .wav files found in '{targets_dir}'. "
        "Add cute.wav, heavy.wav, and raspy.wav (3-10s clean voice reference clips)."
    )


def discover_raw_acting(raw_dir: Path) -> Dict[str, List[Path]]:
    found: Dict[str, List[Path]] = {}
    for cat in CATEGORIES:
        cat_dir = raw_dir / cat
        clips = sorted(cat_dir.glob("*.wav")) if cat_dir.exists() else []
        found[cat] = clips
    return found


def save_audio_wav(out_path: Path, wav_tensor, sample_rate: int) -> None:
    import numpy as np  # type: ignore
    import soundfile as sf  # type: ignore

    out_path.parent.mkdir(parents=True, exist_ok=True)
    arr = wav_tensor.detach().cpu().numpy() if hasattr(wav_tensor, "detach") else np.asarray(wav_tensor)
    if arr.ndim == 2:
        arr = arr.squeeze(0) if arr.shape[0] <= 2 else arr.T
    arr = np.asarray(arr, dtype=np.float32)
    peak = float(np.max(np.abs(arr))) if arr.size else 0.0
    if peak > 0.99:
        arr = arr * (0.98 / peak)
    sf.write(str(out_path), arr, int(sample_rate), subtype="PCM_16")


def run_vc_mode(
    raw_dir: Path,
    targets: List[Tuple[str, Path]],
    out_dir: Path,
    device: str,
    dry_run: bool,
) -> int:
    raw_map = discover_raw_acting(raw_dir)
    total_raw = sum(len(v) for v in raw_map.values())

    if dry_run:
        print(f"[DRY-RUN] Mode: vc | Device: {device}")
        print(f"[DRY-RUN] Raw dir: {raw_dir}")
        print(f"[DRY-RUN] Targets ({len(targets)}): {[t[0] for t in targets]}")
        planned = 0
        for cat in CATEGORIES:
            if not raw_map[cat]:
                print(f"  [WARN] {cat}: 0 raw WAVs in {raw_dir / cat}")
        for arch, target_wav in targets:
            for cat in CATEGORIES:
                for clip in raw_map[cat]:
                    dest = out_dir / arch / cat / f"{clip.stem}.wav"
                    planned += 1
                    print(f"  PLAN VC: {clip.name} -> ({target_wav.name}) => {dest}")
        print(f"[DRY-RUN] Raw clips found: {total_raw} | Planned conversions: {planned}")
        return 0

    if total_raw == 0:
        print(f"[ERROR] No raw acting WAV files found under {raw_dir}/<CATEGORY>/", file=sys.stderr)
        return 1

    from chatterbox.vc import ChatterboxVC  # type: ignore

    print(f"[VC] Loading ChatterboxVC on device='{device}'...")
    model = ChatterboxVC.from_pretrained(device=device)
    sample_rate = int(getattr(model, "sr", 24000))

    written = 0
    for arch, target_wav in targets:
        print(f"[VC] Target archetype '{arch}' ({target_wav.name})")
        for cat in CATEGORIES:
            for clip in raw_map[cat]:
                dest = out_dir / arch / cat / f"{clip.stem}.wav"
                wav = model.generate(audio=str(clip), target_voice_path=str(target_wav))
                save_audio_wav(dest, wav, sample_rate)
                written += 1
                print(f"  OK [{written}] {dest}")

    print(f"[VC] Complete. Generated {written} WAV clips in '{out_dir}'.")
    return 0


def run_tts_mode(
    targets: List[Tuple[str, Path]],
    out_dir: Path,
    device: str,
    dry_run: bool,
) -> int:
    total_lines = sum(len(EMOTIONAL_SCRIPT[c]) for c in CATEGORIES)

    if dry_run:
        print(f"[DRY-RUN] Mode: tts | Device: {device}")
        print(f"[DRY-RUN] Script lines: {total_lines} across {len(CATEGORIES)} categories")
        print(f"[DRY-RUN] Targets ({len(targets)}): {[t[0] for t in targets]}")
        for cat in CATEGORIES:
            params = CATEGORY_TTS_PARAMS[cat]
            lines = EMOTIONAL_SCRIPT[cat]
            print(
                f"  {cat:<14} | lines={len(lines)} | "
                f"exaggeration={params['exaggeration']:.2f} | cfg_weight={params['cfg_weight']:.2f} | "
                f"sample=\"{lines[0]}\""
            )
        planned = len(targets) * total_lines
        print(f"[DRY-RUN] Planned outputs: {planned} WAVs -> {out_dir}\\<archetype>\\<CATEGORY>\\clip_XX.wav")
        return 0

    from chatterbox.tts import ChatterboxTTS  # type: ignore

    print(f"[TTS] Loading ChatterboxTTS on device='{device}'...")
    model = ChatterboxTTS.from_pretrained(device=device)
    sample_rate = int(getattr(model, "sr", 24000))

    written = 0
    for arch, target_wav in targets:
        print(f"[TTS] Target archetype '{arch}' ({target_wav.name})")
        for cat in CATEGORIES:
            params = CATEGORY_TTS_PARAMS[cat]
            for idx, line in enumerate(EMOTIONAL_SCRIPT[cat], start=1):
                dest = out_dir / arch / cat / f"{cat.lower()}_{idx:02d}.wav"
                wav = model.generate(
                    line,
                    audio_prompt_path=str(target_wav),
                    exaggeration=params["exaggeration"],
                    cfg_weight=params["cfg_weight"],
                )
                save_audio_wav(dest, wav, sample_rate)
                written += 1
                print(f"  OK [{written}] {dest}  <- \"{line}\"")

    print(f"[TTS] Complete. Generated {written} WAV clips in '{out_dir}'.")
    return 0


def parse_args(argv: List[str] | None = None) -> argparse.Namespace:
    base_dir = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(
        description="Generate Block Eviscerate Chatterbox voicebank WAV clips (Windows 11 + CUDA)."
    )
    parser.add_argument(
        "--mode",
        choices=("vc", "tts"),
        default="tts",
        help="Generation mode: 'vc' (voice conversion from raw acting) or 'tts' (42-line panic script).",
    )
    parser.add_argument(
        "--device",
        choices=("auto", "cuda", "cpu"),
        default="auto",
        help="Torch compute device (auto detects NVIDIA CUDA).",
    )
    parser.add_argument(
        "--raw-dir",
        type=Path,
        default=base_dir / "raw_acting",
        help="Directory with raw_acting/<CATEGORY>/*.wav files for --mode vc.",
    )
    parser.add_argument(
        "--targets-dir",
        type=Path,
        default=base_dir / "targets",
        help="Directory with target archetype reference WAVs (cute.wav, heavy.wav, raspy.wav).",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=base_dir / "out_wavs",
        help="Output directory for generated per-archetype/category WAVs.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Preview plan and validate schema without importing torch/chatterbox or writing files.",
    )
    return parser.parse_args(argv)


def main(argv: List[str] | None = None) -> int:
    args = parse_args(argv)
    device = resolve_device(args.device, args.dry_run)
    targets = discover_targets(args.targets_dir, args.dry_run)

    if args.mode == "vc":
        return run_vc_mode(args.raw_dir, targets, args.out_dir, device, args.dry_run)
    return run_tts_mode(targets, args.out_dir, device, args.dry_run)


if __name__ == "__main__":
    raise SystemExit(main())
