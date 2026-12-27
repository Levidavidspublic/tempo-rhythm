#!/usr/bin/env python3
"""Local mail sink. Accepts SMTP on 2525 and prints each sign-in code."""
import base64
import re
import socketserver

CODE = re.compile(r"\b(\d{6})\b")
RCPT = re.compile(r"<([^>]+)>")


class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        self.wfile.write(b"220 tempo-self-host mail\r\n")
        rcpt = ""
        data = []
        in_data = False
        auth_step = 0
        while True:
            line = self.rfile.readline()
            if not line:
                return
            text = line.decode("utf-8", "replace")
            if in_data:
                if text == ".\r\n":
                    body = "".join(data)
                    found = CODE.search(body)
                    if found:
                        print(f"sign-in code: {rcpt} {found.group(1)}", flush=True)
                    self.wfile.write(b"250 ok\r\n")
                    in_data = False
                    data = []
                else:
                    data.append(text)
                continue
            if auth_step == 1:
                auth_step = 2
                self.wfile.write(b"334 UGFzc3dvcmQ6\r\n")
                continue
            if auth_step == 2:
                auth_step = 0
                self.wfile.write(b"235 ok\r\n")
                continue
            upper = text.upper()
            if upper.startswith("EHLO") or upper.startswith("HELO"):
                self.wfile.write(b"250-tempo\r\n250 AUTH LOGIN PLAIN\r\n")
            elif upper.startswith("AUTH PLAIN"):
                self.wfile.write(b"235 ok\r\n")
            elif upper.startswith("AUTH LOGIN"):
                parts = text.strip().split()
                if len(parts) >= 3:
                    auth_step = 2
                    self.wfile.write(b"334 UGFzc3dvcmQ6\r\n")
                else:
                    auth_step = 1
                    self.wfile.write(b"334 VXNlcm5hbWU6\r\n")
            elif upper.startswith("AUTH"):
                self.wfile.write(b"235 ok\r\n")
            elif upper.startswith("MAIL FROM"):
                self.wfile.write(b"250 ok\r\n")
            elif upper.startswith("RCPT TO"):
                match = RCPT.search(text)
                rcpt = match.group(1) if match else ""
                self.wfile.write(b"250 ok\r\n")
            elif upper.startswith("DATA"):
                in_data = True
                self.wfile.write(b"354 go\r\n")
            elif upper.startswith("QUIT"):
                self.wfile.write(b"221 bye\r\n")
                return
            else:
                self.wfile.write(b"250 ok\r\n")


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True


if __name__ == "__main__":
    Server(("0.0.0.0", 2525), Handler).serve_forever()
