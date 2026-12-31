# PyJHora Cloud setup

Use a project environment named **PyJHora** with the AmitPhulera/PyJHora
checkout, Node 22.12+ and Python 3.11 with venv support. Run commands
from the repository root. Python is for development and validation only.

## Install script

```bash
bash scripts/cloud/install.sh
```

The script uses npm ci and installs the headless Python dependencies in
.venv. Set PYTHON=python3.11 if python3 points to a different version.
Run `make parity-test` to check both harnesses.

For desktop validation on a dedicated Debian/Ubuntu amd64 machine with
admin access and i386 package sources, use this install command instead.

```bash
JHORA_WINE=1 bash scripts/cloud/install.sh
```

This also enables i386 packages, installs Wine and Xvfb and tests a virtual
display. Keep jh_full_install.exe private and outside Git. Installing and
validating Jagannatha Hora is a separate step.

## Start skill

From the PyJHora repository root, run `bash scripts/cloud/start.sh` in the
background and keep it running. Check `curl -fsS http://127.0.0.1:3000/`
for the React root element and verify that `/src/main.tsx` responds.
Use the Cloud preview for port 3000. Report startup failures and leave
unrelated processes alone if the port is occupied.

The script runs Vite in the foreground on 0.0.0.0. For local-only access,
set HOST=127.0.0.1. Set PORT to change the port and update the checks accordingly.
