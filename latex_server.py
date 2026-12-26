#!/usr/bin/env python3
"""
Optional local XeLaTeX compilation backend for the PDE Question Bank static site.
When running locally alongside the static website, the web UI automatically detects
http://127.0.0.1:8765/health and uses real XeLaTeX to compile exam & answer PDFs.
On GitHub Pages (pure static hosting), the web UI seamlessly uses its built-in
A4 vector print-to-PDF engine + .tex download + one-click Overleaf compilation.

Usage:
    python3 latex_server.py
"""

import json
import os
import shutil
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, HTTPServer

PORT = 8765
XELATEX = shutil.which("xelatex") or "/Library/TeX/texbin/xelatex"


class LatexHandler(BaseHTTPRequestHandler):
    def _cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors_headers()
        self.end_headers()

    def do_GET(self):
        if self.path == "/health":
            available = os.path.exists(XELATEX)
            body = json.dumps({
                "ok": available,
                "engine": "xelatex",
                "binary": XELATEX if available else None,
            }).encode("utf-8")
            self.send_response(200)
            self._cors_headers()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            self.send_response(404)
            self._cors_headers()
            self.end_headers()

    def do_POST(self):
        if self.path != "/compile":
            self.send_response(404)
            self._cors_headers()
            self.end_headers()
            return

        length = int(self.headers.get("Content-Length", 0))
        raw = self.rfile.read(length)
        try:
            payload = json.loads(raw.decode("utf-8"))
            tex_source = payload.get("tex", "")
            filename = payload.get("filename", "exam.pdf")
        except Exception as e:
            self._send_json(400, {"error": f"Invalid JSON: {e}"})
            return

        if not os.path.exists(XELATEX):
            self._send_json(500, {"error": "xelatex not found on this machine"})
            return

        with tempfile.TemporaryDirectory(prefix="pde_latex_") as tmpdir:
            tex_path = os.path.join(tmpdir, "exam.tex")
            pdf_path = os.path.join(tmpdir, "exam.pdf")
            with open(tex_path, "w", encoding="utf-8") as f:
                f.write(tex_source)

            log_tail = ""
            for _ in range(2):
                proc = subprocess.run(
                    [XELATEX, "-interaction=nonstopmode", "-halt-on-error", "exam.tex"],
                    cwd=tmpdir,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    text=True,
                    timeout=90,
                )
                log_tail = "\n".join(proc.stdout.splitlines()[-35:])
                if proc.returncode != 0:
                    self._send_json(500, {"error": "XeLaTeX compilation failed", "log": log_tail})
                    return

            if not os.path.exists(pdf_path):
                self._send_json(500, {"error": "PDF was not generated", "log": log_tail})
                return

            with open(pdf_path, "rb") as f:
                pdf_bytes = f.read()

            self.send_response(200)
            self._cors_headers()
            self.send_header("Content-Type", "application/pdf")
            self.send_header("Content-Disposition", f'attachment; filename="exam.pdf"')
            self.send_header("Content-Length", str(len(pdf_bytes)))
            self.end_headers()
            self.wfile.write(pdf_bytes)

    def _send_json(self, code, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self._cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    print(f"PDE XeLaTeX Server running on http://127.0.0.1:{PORT} (xelatex: {XELATEX})")
    HTTPServer(("127.0.0.1", PORT), LatexHandler).serve_forever()
