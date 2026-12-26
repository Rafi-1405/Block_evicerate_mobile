# Block Eviscerate Mobile — Offline Chatterbox Voice Pipeline (Windows 11 + CUDA)

Generate and pack the offline voicebank audio sprite (`www/assets/voicebank.mp3`), timestamp manifest (`www/js/voicebankManifest.js`), and zero-CORS Base64 bundle (`www/js/voicebankData.js`) for Android WebView.

## 1. Prerequisites (Windows 11)
- Python 3.10 or 3.11
- NVIDIA GPU with current CUDA drivers (CPU fallback works, slower)
- FFmpeg on `PATH` (install via PowerShell: `winget install Gyan.FFmpeg`)

## 2. Virtual Environment & CUDA PyTorch Setup (PowerShell)

```powershell
cd tools\voice_pipeline
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# Install CUDA PyTorch first (matches CUDA 12.4; use cu121 if needed)
pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu124

# Install Chatterbox and audio dependencies
pip install -r requirements.txt
```

## 3. Add Target Voice Archetypes
Place 3 clean voice reference clips (3–10 seconds, mono/stereo `.wav`) in `tools/voice_pipeline/targets/`:
- `targets\cute.wav`
- `targets\heavy.wav`
- `targets\raspy.wav`

## 4. Generate Voice Clips

### Option A — Scripted Panic TTS (`--mode tts`, 42 lines x 3 targets)
```powershell
# Preview plan without loading models
python generate_voicebank.py --mode tts --dry-run

# Generate WAV clips on NVIDIA CUDA
python generate_voicebank.py --mode tts --device auto
```

### Option B — Voice Conversion from Your Raw Acting (`--mode vc`)
1. Record short raw `.wav` clips into `raw_acting\<CATEGORY>\`:
   - `DREAD`
   - `SNIP_PAIN`
   - `CLEAVE_SCREAM`
   - `SEVERED_GASP`
   - `SLAM_GRUNT`
   - `DISSOCIATED`
2. Convert every raw clip into all target archetypes:
```powershell
python generate_voicebank.py --mode vc --dry-run
python generate_voicebank.py --mode vc --device auto
```

## 5. Pack Mobile Audio Sprite + Zero-CORS Base64 Bundle

```powershell
# Validate FFmpeg and manifest schema without touching www/
python pack_sprite.py --dry-run

# Pack mono 22050Hz 40kbps MP3 (<650 KB) + manifest + Base64 WebView bundle
python pack_sprite.py --embed-base64
```

Outputs:
- `www/assets/voicebank.mp3` — mono 22050Hz 40kbps audio sprite with 150ms gaps
- `www/js/voicebankManifest.js` — sets `window.VOICEBANK_MANIFEST`
- `www/js/voicebankData.js` — sets `window.VOICEBANK_DATA` (zero-CORS `file://` WebView safe)
