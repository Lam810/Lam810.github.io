"""Independent read-only RUM fallback when Workers cannot supply fresh data."""
from datetime import datetime
from pathlib import Path
import json
import sys

from export_activity import export, snapshot, WINDOW_DAYS

if __name__ == "__main__":
    archive = json.loads(Path(sys.argv[1]).read_text(encoding="utf8"))
    last = datetime.fromisoformat(archive["updatedAt"].replace("Z", "+00:00"))
    previous = snapshot(last, archive["daily"][-WINDOW_DAYS:])
    previous["countryCoverage"] = archive["countryCoverage"]
    if not export(Path(sys.argv[2]), previous=previous):
        raise SystemExit("No analytics connection; keeping archive intact")
