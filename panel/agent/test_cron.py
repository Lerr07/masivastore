import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import agent
from datetime import datetime

ok = 0

def check(expr, dt, want, label):
    global ok
    got = agent.cron_matches(expr, dt)
    status = "OK " if got == want else "FAIL"
    if got == want:
        ok += 1
    print(f"{status} {label}: {expr} @ {dt} -> {got}")

# Tiap jam pada menit 0
check("0 * * * *", datetime(2026, 12, 6, 10, 0), True, "hourly-hit")
check("0 * * * *", datetime(2026, 12, 6, 10, 30), False, "hourly-miss")
# Tiap 6 jam
check("0 */6 * * *", datetime(2026, 12, 6, 6, 0), True, "6h-hit")
check("0 */6 * * *", datetime(2026, 12, 6, 7, 0), False, "6h-miss")
# Harian
check("0 0 * * *", datetime(2026, 12, 6, 0, 0), True, "daily-hit")
check("0 0 * * *", datetime(2026, 12, 6, 12, 0), False, "daily-miss")
# Mingguan Senin (weekday 0 -> dow 1)
check("0 0 * * 1", datetime(2026, 12, 7, 0, 0), True, "weekly-hit")
check("0 0 * * 1", datetime(2026, 12, 8, 0, 0), False, "weekly-miss")
# Daftar
check("0,30 * * * *", datetime(2026, 12, 6, 10, 30), True, "list-hit")
# Invalid
check("bad", datetime(2026, 12, 6, 10, 0), False, "invalid")

print(f"\n{ok}/11 OK")
sys.exit(0 if ok == 11 else 1)