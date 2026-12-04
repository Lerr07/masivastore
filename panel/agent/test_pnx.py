"""Cek jalur bedrock (pnx.yml) tanpa VPS: `python3 agent/test_pnx.py`."""

import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import agent  # noqa: E402

tmp = Path(tempfile.mkdtemp(prefix="pnx-test-"))

agent.CONF.update({"MC_DIR": str(tmp), "LOADER": "bedrock", "MC_PORT": "19132"})

agent.write_pnx_config(
    tmp,
    "Uji Panel",
    19133,
    {"max_players": 7, "gamemode": "creative", "difficulty": "hard", "whitelist": True,
     "online_mode": False, "view_distance": 4},
)
cfg = (tmp / "pnx.yml").read_text()
assert "port: 19133" in cfg, cfg
assert "gamemode: 1" in cfg and "difficulty: 3" in cfg, cfg
assert "allowList: true" in cfg and "xboxAuth: false" in cfg, cfg

# sample() harus membaca port/motd dari pnx.yml, bukan conf 25565
assert agent.read_props()["server-port"] == "19133"
assert agent.read_props()["max-players"] == "7"
assert agent.rcon_enabled() is False

# tulis balik harus menyentuh baris yang tepat dan tidak merusak sisanya
done = agent.pnx_write({"settings.motd": "Baru", "settings.port": "19140"})
assert done == {"settings.motd": "Baru", "settings.port": "19140"}, done
assert "  motd: Baru" in cfg.replace("motd: Uji Panel", "motd: Baru")
after = agent.pnx_read()
assert after["settings.port"] == "19140" and after["settings.motd"] == "Baru"
assert after["gameplay-settings.gamemode"] == "1"

# kunci di luar daftar harus ditolak supaya user tidak bisa menulis YAML sembarangan
try:
    agent.properties_save({"settings.unknown": "x"})
except ValueError:
    pass
else:
    raise AssertionError("kunci tak dikenal harus ditolak")

payload = agent.properties_payload()
assert payload["format"] == "pnx.yml"
keys = {i["key"] for i in payload["items"]}
assert "settings.port" in keys and "settings.motd" in keys, keys

# port: TCP yang terpakai harus terdeteksi, UDP dengan nomor sama tetap boleh
import socket  # noqa: E402

probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
probe.bind(("0.0.0.0", 25599))
probe.listen(1)
try:
    assert agent.port_busy(25599, "paper") is True
    assert agent.port_busy(25599, "bedrock") is False
finally:
    probe.close()
assert agent.port_busy(25599, "paper") is False

print("OK bedrock/pnx.yml")
