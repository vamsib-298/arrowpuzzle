# Real-Player Calibration & Consented Playtesting Protocol (`P08-T04`)

Status: `SPECIFIED` (Protocol & anonymized local export schema complete; no unconsented or fabricated human participants recorded).
Execution Gate Status (`P08-T04-M002..M008`, `P09-T01-M007`, `P14-T04-M010`): `BLOCKED` pending real human study recruitment & IRB/consent collection.

## 1. Informed Consent & Withdrawal
- Every human playtest session requires explicit opt-in acknowledgment before gameplay begins.
- Participants can pause or withdraw at any time (`Settings -> Reset local mastery & analytics`) without penalty, immediately purging device-local event logs and exported files under their control.
- Zero background network uploads occur; participants voluntarily export a device-generated anonymized JSON bundle only when sharing feedback.

## 2. Counterbalanced Fixed Evaluation Protocol
- Each session assigns participants via balanced Latin square across three board bands (`5x5–7x7`, `8x8–10x10`, `12x12–24x24`).
- Capture settings at session start: viewport dimensions, device class (`phone_portrait`, `tablet`, `emulator`), accessibility flags (`assist`, `thick`, `fontScale`, `reduced`, `theme`).
- Never mix motor-selection errors (`ambiguities`: two arrows within hit tolerance) with logical reasoning errors (`mistakes`: confirmed blocked arrow selection).

## 3. Anonymized Export JSON Schema (v1)
```json
{
  "schema": "arrow-atlas-playtest-v1",
  "consented": true,
  "exportedAtIso": "2026-11-28T00:00:00.000Z",
  "deviceProfile": {
    "viewport": { "w": 390, "h": 800 },
    "assist": true,
    "thick": false,
    "fontScale": "normal",
    "theme": "light",
    "reduced": false
  },
  "metrics": {
    "solved": 12,
    "confirmedLogicalMistakes": 3,
    "motorAmbiguityEvents": 1,
    "hintsUsed": 2,
    "xp": 210
  }
}
```

## 4. Separation of Calibration vs Hold-Out Evaluation
- Parameters calibrated on participant data MUST be fit strictly inside training participant/board splits and evaluated on held-out boards and unseen participants with full reporting of missing observations and exact sample sizes (`n`).
