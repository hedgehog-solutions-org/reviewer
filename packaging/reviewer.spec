# PyInstaller recipe for the Reviewer app: Reviewer.app on macOS, the folder dist/Reviewer
# elsewhere. Run through build.sh, from the repository root.
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(SPECPATH, "..", "src")))
from reviewer.version import VERSION

MAC = sys.platform == "darwin"
ARCH = os.environ.get("REVIEWER_ARCH") or None  # macOS: "universal2", or None for this machine's own
# The window is Qt's on Linux (see requirements.txt). pywebview reaches it through QtPy,
# by names PyInstaller cannot read from the source.
QT = ["PySide6.QtCore", "PySide6.QtGui", "PySide6.QtNetwork", "PySide6.QtWidgets", "PySide6.QtWebChannel",
      "PySide6.QtWebEngineCore", "PySide6.QtWebEngineWidgets"]

a = Analysis(
    ["../app.py"],
    pathex=["../src"],
    # The page and what it loads: the built style sheet and script, fonts, pictures. The
    # sources they are built from (assets/scss, assets/ts) stay out.
    datas=[("../src/web/index.html", "web")]
          + [(f"../src/web/assets/{kind}", f"web/assets/{kind}") for kind in ("css", "js", "fonts", "img")],
    hiddenimports=QT if sys.platform.startswith("linux") else [],
    excludes=["tkinter", "reviewer.interfaces.cli"],
)
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name="Reviewer", console=False,
          target_arch=ARCH if MAC else None, icon=None if MAC else "Reviewer.ico")
coll = COLLECT(exe, a.binaries, a.datas, name="Reviewer")
if MAC:
    app = BUNDLE(
        coll,
        name="Reviewer.app",
        icon="Reviewer.icns",
        bundle_identifier="solutions.hedgehog.reviewer",
        version=VERSION,
        info_plist={
            "CFBundleName": "Reviewer",
            "CFBundleDisplayName": "Reviewer",
            "CFBundleShortVersionString": VERSION,
            "CFBundleVersion": VERSION,
            "NSHumanReadableCopyright": "© 2026 Hedgehog Solutions",
            "LSMinimumSystemVersion": "12.0",
            "NSHighResolutionCapable": True,
            "LSApplicationCategoryType": "public.app-category.productivity",
        },
    )
