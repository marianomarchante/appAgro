import io
import wave

from app.services.help_audio_service import (
    HELP_SECTIONS,
    list_help_sections,
    pcm16_to_wav_bytes,
)


def test_all_app_options_have_help_audio_scripts():
    expected_keys = {
        "inicio",
        "buzon",
        "radiografia",
        "cuaderno",
        "planing",
        "estudios",
        "simuladores",
        "precios",
        "admin",
    }
    assert set(HELP_SECTIONS.keys()) == expected_keys
    sections = list_help_sections()
    assert len(sections) == len(expected_keys)
    for sec in sections:
        assert len(sec["script"]) >= 150
        assert sec["audio_url"] == f"/api/help/audio/{sec['key']}"


def test_pcm16_to_wav_bytes_creates_valid_wav_header():
    raw_pcm = b"\x00\x00" * 2400  # 0.1s mono 16-bit @ 24kHz
    wav_data = pcm16_to_wav_bytes(raw_pcm, sample_rate=24000)
    assert wav_data[:4] == b"RIFF"
    with wave.open(io.BytesIO(wav_data), "rb") as wf:
        assert wf.getnchannels() == 1
        assert wf.getsampwidth() == 2
        assert wf.getframerate() == 24000
        assert wf.getnframes() == 2400
