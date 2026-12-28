import json
from pathlib import Path
from models import PpcBoss, PpcModel
from services.api_service import api_service
from config import baseConfig
import pandas as pd


class PpcService:
    def __init__(self):
        self.ult_url = "https://docs.google.com/spreadsheets/d/1z_L4MEGv5q89OFkuN2RNI1gjajddD3_NG169_f0RNrA/gviz/tq?tqx=out:csv&sheet=ult"
        self.adv_url = "https://docs.google.com/spreadsheets/d/1z_L4MEGv5q89OFkuN2RNI1gjajddD3_NG169_f0RNrA/gviz/tq?tqx=out:csv&sheet=adv"
        # Pakai export, bukan gviz: gviz mengosongkan sel teks di kolom angka,
        # misalnya HP "22,000,000 + 8,800,000".
        sheet_csv = "https://docs.google.com/spreadsheets/d/1z_L4MEGv5q89OFkuN2RNI1gjajddD3_NG169_f0RNrA/export?format=csv&gid="
        self.boss_stat_url = sheet_csv + "1378072876"
        self.ib_boss_stat_url = sheet_csv + "215045662"
        self.boss_map_path = Path(baseConfig.ppcBossMapPath)
        self._boss_map = None

    def _load_boss_map(self):
        if self._boss_map is None:
            if self.boss_map_path.exists():
                with open(self.boss_map_path, "r", encoding="utf-8") as f:
                    self._boss_map = json.load(f)
            else:
                self._boss_map = {"by_boss_id": {}, "by_monster_id": {}, "by_icon": {}}
        return self._boss_map

    # ============ PPC WEEK ============
    def get_current_ppc(self, server, type):
        return api_service.ppc_week(server, "current", type)

    def get_current_ppc_bosses(self, server, type):
        data = self.get_current_ppc(server, type)
        return [PpcBoss.parsing_json(boss).to_dict() for boss in data["data"]["ppc"]["bosses"]]

    def get_ppc_predict_bosses(self, server="jp", type="ultimate") -> list[dict]:
        """
        Ambil current PPC dari server pilihan (default: jp, type: ultimate),
        dan terjemahkan nama boss ke Bahasa Inggris menggunakan data/ppc_boss_map.json.
        """
        data = self.get_current_ppc(server, type)
        bosses_raw = data.get("data", {}).get("ppc", {}).get("bosses", [])
        boss_map = self._load_boss_map()
        by_boss_id = boss_map.get("by_boss_id", {})
        by_monster_id = boss_map.get("by_monster_id", {})
        by_icon = boss_map.get("by_icon", {})

        results = []
        for b in bosses_raw:
            bid = str(b.get("id", ""))
            mid = str(b.get("monster_id", ""))
            bicon = b.get("icon", "")
            raw_name = (b.get("name") or "").strip()

            en_name = (
                by_boss_id.get(bid)
                or by_monster_id.get(mid)
                or by_icon.get(bicon)
                or raw_name
            )
            results.append(
                {
                    "id": bid,
                    "monster_id": mid,
                    "name": en_name,
                    "raw_name": raw_name,
                    "icon": bicon,
                    "imgUrl": f"{baseConfig.baseImgUrl}{bicon}.webp",
                }
            )
        return results

    def get_cn_ppc_predict_bosses(self, type="ultimate") -> list[dict]:
        return self.get_ppc_predict_bosses(server="cn", type=type)

    def get_current_ppc_item(self, server, type):
        data = self.get_current_ppc(server, type)
        ppc_model = PpcModel.parsing_json(data).to_dict()
        return ppc_model

    # ============ PPC BOSS STAT ============
    def read_data(self, url):
        data = pd.read_csv(url, dtype=str)
        return data

    def read_adv(self):
        data = pd.read_csv("data/adv.csv")
        return data

    def read_ult(self):
        data = pd.read_csv("data/ult.csv")
        return data

    def _find_boss(self, url, name):
        data = self.read_data(url)
        target = name.strip().lower()
        if "slug" not in data.columns:
            return None

        boss_data = data[data["slug"].astype(str).str.strip().str.lower() == target]

        if boss_data.empty:
            return None

        return boss_data.iloc[0]

    def get_boss_stat(self, name):
        row = self._find_boss(self.boss_stat_url, name)
        if row is None:
            return None
        return {
            "name": row.get("boss"),
            "knight": row.get("knight"),
            "chaos": row.get("chaos"),
            "hell": row.get("hell"),
            "start_time": row.get("start_time"),
            "weakness": row.get("weakness"),
            "img_url": row.get("img_url"),
        }

    def get_ib_boss_stat(self, name):
        row = self._find_boss(self.ib_boss_stat_url, name)
        if row is None:
            return None
        return {
            "name": row.get("boss"),
            "base_hp": row.get("base_hp"),
            "buffed_hp": row.get("buffed_hp"),
            "start_time": row.get("start_time"),
            "img_url": row.get("img_url"),
        }

    def get_boss_list(self, url=None):
        data = self.read_data(url or self.boss_stat_url)
        names = data["boss"].tolist()
        slugs = data["slug"].tolist()
        return {
            "names": names,
            "slugs": slugs
        }

    # ============ PPC TIMER ============
    def get_score(self, time, stage, type):
        if type.lower() == "advanced":
            data = self.read_adv()
        else:
            data = self.read_ult()
        score = data.loc[data["kill_time"] == time, stage].iloc[0]
        return score

    def get_total_score(self, knight, chaos, hell, type):
        knight_score = self.get_score(knight, "Knight", type)
        chaos_score = self.get_score(chaos, "Chaos", type)
        hell_score = self.get_score(hell, "Hell", type)
        total_score = knight_score + chaos_score + hell_score
        return total_score

    def parse_runs(self, side):
        runs = []
        total = 0

        for i in range(0, len(side), 3):
            k = int(side[i])
            c = int(side[i+1])
            h = int(side[i+2])

            score = self.get_total_score(k, c, h, "ultimate")
            runs.append((k, c, h, score))
            total += score

        return runs, total

    def ib_timer(self, time, buff):
        base_score = 334802 - (1196 * time) + 2 * (time*time)
        b = 1.155
        if buff == 2:
            b = 1.25

        return base_score * b

ppc_service = PpcService()
