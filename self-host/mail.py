#!/usr/bin/env python3
"""Local mail sink. Keep the latest owner message in memory for the local operator."""
from email import policy
from email.parser import BytesParser
from html.parser import HTMLParser
import os
import socket
import sys
import threading
import time
import re
import socketserver

CODE = re.compile(r"(?<![#\w])([0-9]{6})\b")
RCPT = re.compile(r"<([^>]+)>")


class Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def message_text(raw):
    message = BytesParser(policy=policy.default).parsebytes(raw)
    body = message.get_body(preferencelist=("plain", "html"))
    if not body:
        return ""
    text = body.get_content()
    if body.get_content_subtype() == "html":
        parser = Text()
        parser.feed(text)
        return " ".join(parser.parts)
    return text


owner = os.getenv("TEMPO_OWNER_EMAIL", "").lower()
latest = None
lock = threading.Lock()
address = b"\0tempo-mail"


class Reader(socketserver.BaseRequestHandler):
    def handle(self):
        global latest
        with lock:
            if latest and time.monotonic() < latest[0]:
                self.request.sendall(latest[1])
            latest = None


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
                    global latest
                    if owner and rcpt.lower() == owner:
                        found = CODE.search(message_text(b"".join(data)))
                        if found:
                            with lock:
                                latest = (time.monotonic() + 300, found[1].encode())
                    rcpt = ""
                    self.wfile.write(b"250 ok\r\n")
                    in_data = False
                    data = []
                else:
                    data.append(line)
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
    if sys.argv[1:] == ["read"]:
        if not sys.stdout.isatty():
            sys.exit("Run this in a private terminal.")
        with socket.socket(socket.AF_UNIX) as client:
            client.connect(address)
            print(client.recv(64).decode() or "No recent owner mail. Request a new code.")
    else:
        reader = socketserver.UnixStreamServer(address, Reader)
        threading.Thread(target=reader.serve_forever, daemon=True).start()
        Server(("0.0.0.0", 2525), Handler).serve_forever()
