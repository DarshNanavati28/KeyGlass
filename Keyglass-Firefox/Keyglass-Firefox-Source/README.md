# Build Keyglass 1.0.0 for Firefox

1. Extract this entire source archive into an empty folder.
2. Open a terminal in that folder (the directory containing this README).
3. The reference environment is Windows with CPython 3.15.3 and its bundled
   standard library (including zlib). Install Python 3.15.3 from
   https://www.python.org/downloads/ and enable the Python command on PATH.
   Open a new terminal and run `python --version` to confirm Python 3.15.3.
   Node.js, npm, a browser, and additional Python packages are unnecessary.
4. Run the build script from the extracted folder.

       python build.py

5. The Firefox submission is outputs/Keyglass-Firefox.zip. Compare the names
   and contents of its entries with the submitted add-on. ZIP timestamps and
   compression metadata can vary between runs.

The build script first renders the PNG icons from work/qa/icons.py. It then reads the
unpacked Chromium source in outputs/Keyglass, creates the Firefox manifest,
selects work/firefox-background.js, and changes shared JavaScript API names
from chrome to browser. It also writes a separate Chromium ZIP.
No dependency installation, network access, or signing is required to build.
