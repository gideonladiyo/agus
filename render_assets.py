"""Render gambar untuk Worker. Dijalankan oleh GitHub Actions.

    python render_assets.py team
    python render_assets.py prediction [--send]

Hasilnya ditulis ke outputs/<nama>/ (gambar + manifest.json).
"""

import argparse
import asyncio
import hashlib
import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime
from pathlib import Path

import requests

from config import baseConfig
from services.team_service import team_service
from services.warzone_service import WIB_TZ
from services.wz_sheet_service import wz_sheet_service
from utils import LOG_CHANNEL_ID

OUTPUT_DIR = Path("outputs")
DISCORD_API = "https://discord.com/api/v10"
ATTEMPTS = 3


def save_image(folder: Path, name: str, data: bytes) -> str:
    # Hash di nama file supaya Discord tidak menampilkan gambar lama dari cache.
    filename = f"{name}-{hashlib.sha256(data).hexdigest()[:12]}.png"
    (folder / filename).write_bytes(data)
    return filename


def prepare_folder(name: str) -> Path:
    folder = OUTPUT_DIR / name
    folder.mkdir(parents=True, exist_ok=True)
    for pattern in ("*.png", "manifest.json"):
        for old in folder.glob(pattern):
            old.unlink()
    return folder


def write_manifest(folder: Path, manifest: dict):
    manifest["updated_at"] = datetime.now(WIB_TZ).isoformat(timespec="seconds")
    (folder / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )


def discord_post(channel_id: int, content: str, files=(), role_id=None):
    payload = {
        "content": content,
        "allowed_mentions": {"parse": [], "roles": [str(role_id)] if role_id else []},
    }
    for _ in range(ATTEMPTS):
        response = requests.post(
            f"{DISCORD_API}/channels/{channel_id}/messages",
            headers={"Authorization": f"Bot {os.environ['DISCORD_TOKEN']}"},
            data={"payload_json": json.dumps(payload)},
            files={
                f"files[{i}]": (name, data, "image/png")
                for i, (name, data) in enumerate(files)
            }
            or None,
            timeout=60,
        )
        # Hanya 429 yang aman diulang: pesannya pasti belum terkirim.
        if response.status_code != 429:
            break
        time.sleep(float(response.json().get("retry_after", 1)) + 0.5)
    response.raise_for_status()


def log(message: str):
    print(message, flush=True)
    if not os.getenv("DISCORD_TOKEN"):
        return
    try:
        discord_post(LOG_CHANNEL_ID, message[:2000])
    except requests.RequestException as error:
        print(f"[LOGGER] Gagal kirim log: {error}", flush=True)


def render_team(job: tuple[str, ...]) -> bytes:
    for attempt in range(1, ATTEMPTS + 1):
        try:
            if len(job) == 1:
                return team_service.get_team_section_image(job[0])
            return team_service.get_team_image(*job)
        except Exception:
            if attempt == ATTEMPTS:
                raise
            time.sleep(attempt * 5)


def run_team():
    jobs = {(section,) for section in team_service.section_areas}
    for row in team_service._read_team_rows():
        fields = {str(k).strip().lower(): v for k, v in row.items() if k}
        element = str(fields.get("element") or "").strip().casefold()
        mode = str(fields.get("mode") or "").strip().casefold()
        if element and mode:
            jobs.add((element, mode))
    jobs = sorted(jobs)

    folder = prepare_folder("team")
    images = {}
    # Proses terpisah, bukan thread: pymupdf tidak thread-safe.
    with ProcessPoolExecutor(max_workers=4) as pool:
        for job, data in zip(jobs, pool.map(render_team, jobs)):
            images[" ".join(job)] = save_image(folder, "_".join(job), data)
            print(f"[TEAM] {' '.join(job)} ({len(data) // 1024} KB)", flush=True)
    write_manifest(folder, {"images": images})


def run_prediction(send: bool):
    targets = baseConfig.wzPredictTargets
    if send and not targets:
        raise RuntimeError("WZ_PREDICT_CHANNEL_ID kosong atau tidak valid.")

    text, wz_image, ppc_image, sheet_data, ppc_bosses = asyncio.run(
        wz_sheet_service.generate_wz_ppc_prediction("current")
    )
    images = [("warzone.png", wz_image)]
    if ppc_image is not None:
        images.append(("ppc.png", ppc_image.getvalue()))

    folder = prepare_folder("prediction")
    filenames = [save_image(folder, name[:-4], data) for name, data in images]
    write_manifest(folder, {"text": text, "images": filenames})

    untranslated = {
        key: sheet_data[key]
        for key in ("untranslated_zone_ids", "untranslated_weathers")
        if sheet_data.get(key)
    }
    if untranslated:
        log(f"[WARN] Warzone Predict belum diterjemahkan: {untranslated}")

    if not send:
        return
    failed = []
    for target in targets:
        channel_id, role_id = target["channel_id"], target.get("role_id")
        content = wz_sheet_service.build_prediction_text(
            sheet_data, ppc_bosses, role_id=role_id
        )
        try:
            discord_post(channel_id, content, images, role_id)
            log(f"[LOGS] Sent Warzone & PPC Predict to channel {channel_id}")
        except requests.RequestException as error:
            failed.append(channel_id)
            log(f"[ERROR] Prediksi gagal dikirim ke channel {channel_id}: {error}")
    if failed:
        sys.exit(1)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("job", choices=("team", "prediction"))
    parser.add_argument("--send", action="store_true")
    args = parser.parse_args()
    try:
        if args.job == "team":
            run_team()
        else:
            run_prediction(args.send)
    except Exception as error:
        # Isi error bisa memuat URL Apps Script, jadi log cukup nama tipenya.
        log(f"[ERROR] render_assets {args.job} gagal: {type(error).__name__}")
        raise


if __name__ == "__main__":
    main()
