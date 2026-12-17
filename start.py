#!/usr/bin/env python3
"""Builds every part of DST Finance and runs it on this computer.

    python3 start.py            build, then open http://127.0.0.1:8000
    python3 start.py --port 9000
    python3 start.py --test     build, then run the tests of every language
"""
import argparse
import os
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.request
import venv
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACK, FRONT = ROOT / "backend", ROOT / "frontend"
WINDOWS = os.name == "nt"
PY = ROOT / ".venv" / ("Scripts/python.exe" if WINDOWS else "bin/python")
CSHARP = BACK / "csharp/bin/Release/net8.0/Business.dll"

TOOLS = {
    "npm": "Node.js 22 or newer, for the React screens: https://nodejs.org",
    "javac": "Java (JDK) 21 or newer, for the reports: https://adoptium.net",
    "dotnet": ".NET SDK 8 or newer, for the business rules: https://dotnet.microsoft.com/download",
    "ruby": "Ruby 3 or newer, for repeating bills: https://www.ruby-lang.org/en/downloads",
}


def run(*command, cwd=ROOT, **more):
    command = [str(x) for x in command]
    command[0] = shutil.which(command[0]) or command[0]
    if subprocess.run(command, cwd=cwd, **more).returncode:
        sys.exit(f"\nThis step failed: {' '.join(command)}")


def check_tools():
    if sys.version_info < (3, 11):
        sys.exit("DST Finance needs Python 3.11 or newer: https://www.python.org/downloads")
    missing = [text for name, text in TOOLS.items() if not shutil.which(name)]
    if not (shutil.which("cmake") or shutil.which("c++") or shutil.which("g++")):
        missing.append("A C++ compiler, for the daily amount. Mac: run xcode-select --install. Windows: Visual Studio Build Tools and CMake. Linux: g++.")
    if missing:
        sys.exit("Please install these first, then run this again:\n\n- " + "\n- ".join(missing))


def check_ports(*ports):
    for port in ports:
        with socket.socket() as s:
            if s.connect_ex(("127.0.0.1", port)) == 0:
                sys.exit(f"Port {port} is already in use. Is DST Finance running in another window? Stop it there with Ctrl+C first.")


def build():
    print("1/5  C++     daily amount and forecast")
    cpp, out = BACK / "cpp", BACK / "cpp/build"
    out.mkdir(exist_ok=True)
    compiler = shutil.which("c++") or shutil.which("g++")
    if compiler and not WINDOWS:
        name = "libdst_outlook.dylib" if sys.platform == "darwin" else "libdst_outlook.so"
        run(compiler, "-std=c++17", "-O2", "-shared", "-fPIC", "outlook.cpp", "-o", out / name, cwd=cpp)
        run(compiler, "-std=c++17", "-O2", "outlook.cpp", "test_outlook.cpp", "-o", out / "test_outlook", cwd=cpp)
    else:
        run("cmake", "-S", cpp, "-B", out, stdout=subprocess.DEVNULL)
        run("cmake", "--build", out, "--config", "Release", stdout=subprocess.DEVNULL)

    print("2/5  Java    PDF and CSV reports")
    run("javac", "-d", BACK / "java/build", BACK / "java/Reports.java")

    print("3/5  C#      business rules and tax")
    run("dotnet", "build", "-c", "Release", "-v", "quiet", "--nologo", cwd=BACK / "csharp")

    print("4/5  Python  login, database and API")
    if not PY.exists():
        venv.create(ROOT / ".venv", with_pip=True)
    run(PY, "-m", "pip", "install", "-q", "--disable-pip-version-check", "-r", BACK / "python/requirements-dev.txt")

    print("5/5  React   the screens")
    if not (FRONT / "node_modules").exists():
        run("npm", "ci", "--no-audit", "--no-fund", cwd=FRONT)
    run("npm", "run", "build", "--silent", cwd=FRONT, stdout=subprocess.DEVNULL)


def test():
    print("\nC++")
    exe = next(p for p in (BACK / "cpp/build").rglob("test_outlook*") if p.is_file() and p.suffix in ("", ".exe"))
    run(exe)
    print("\nRuby")
    run("ruby", "test_recurring.rb", cwd=BACK / "ruby")
    print("\nJava")
    run("java", "-cp", "build", "Reports", "test", cwd=BACK / "java")
    print("\nC#")
    run("dotnet", CSHARP, "test")
    print("\nPython, with all the other languages connected")
    run(PY, "-m", "pytest", "-q", cwd=BACK / "python")
    print("\nReact")
    run("npm", "test", "--silent", cwd=FRONT)


def serve(port: int):
    # a new secret each time, so that only these programs can talk to each other
    env = {**os.environ, "DST_INTERNAL_TOKEN": secrets.token_urlsafe(32)}
    url = f"http://127.0.0.1:{port}"
    parts = [
        subprocess.Popen([shutil.which("java"), "-cp", str(BACK / "java/build"), "Reports"], env=env),
        subprocess.Popen([shutil.which("dotnet"), str(CSHARP)], env=env),
        subprocess.Popen([str(PY), "-m", "uvicorn", "dst.app:app", "--port", str(port), "--log-level", "warning"], cwd=BACK / "python", env=env),
    ]
    try:
        for _ in range(60):
            if any(p.poll() is not None for p in parts):
                sys.exit("\nOne of the parts did not start. The lines above say why.")
            try:
                urllib.request.urlopen(url + "/api/health", timeout=1)
                break
            except OSError:
                time.sleep(0.5)
        print(f"\nDST Finance is ready: {url}\nPress Ctrl+C to stop.")
        while all(p.poll() is None for p in parts):
            time.sleep(1)
        print("One of the parts stopped, so everything is closing.")
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        for p in parts:
            p.terminate()


if __name__ == "__main__":
    args = argparse.ArgumentParser(description="Build and run DST Finance.")
    args.add_argument("--port", type=int, default=8000)
    args.add_argument("--test", action="store_true", help="run every test instead of starting the app")
    args = args.parse_args()
    check_tools()
    check_ports(8082, 8083, *([] if args.test else [args.port]))
    # closing the window stops the parts too, not only Ctrl+C
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    build()
    test() if args.test else serve(args.port)
