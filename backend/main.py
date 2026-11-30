"""Vercel entrypoint (vercel.json → services.backend.entrypoint = "main:app").

The app lives in src/enver/; Vercel loads `app` from this file. src/ goes on the path
so the import works whether or not Vercel installs the project as a package.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

from enver.api.main import app

__all__ = ["app"]
