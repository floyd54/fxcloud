#!/usr/bin/env node
// A deliberately dumb SMTP sink for the test suite: it accepts anything,
// answers 2xx to everything and appends each message's DATA to a file.
// Not a mail server - a tripwire, so the administrator-mail checks
// (src/mailer.rs) can look at what would have been sent instead of
// sending it. TLS off, loopback only.
"use strict";
const net = require("net");
const fs = require("fs");

const port = parseInt(process.argv[2] || "2525", 10);
const file = process.argv[3] || "/tmp/smtp-sink.out";

const server = net.createServer((sock) => {
  let inData = false;
  let pending = "";
  let buf = "";
  sock.on("error", () => {});
  sock.write("220 sink\r\n");
  sock.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    for (;;) {
      const i = buf.indexOf("\r\n");
      if (i < 0) break;
      const line = buf.slice(0, i);
      buf = buf.slice(i + 2);
      if (inData) {
        if (line === ".") {
          inData = false;
          fs.appendFileSync(file, "----- MESSAGE -----\n" + pending + "\n");
          pending = "";
          sock.write("250 ok\r\n");
        } else {
          pending += line.replace(/^\.\./, ".") + "\n";
        }
        continue;
      }
      const cmd = line.split(" ")[0].toUpperCase();
      if (cmd === "QUIT") {
        sock.write("221 bye\r\n");
        sock.end();
      } else if (cmd === "DATA") {
        inData = true;
        pending = "";
        sock.write("354 end with .\r\n");
      } else if (cmd === "EHLO") {
        // No extensions advertised: no STARTTLS, no auth dance.
        sock.write("250 sink\r\n");
      } else {
        sock.write("250 ok\r\n");
      }
    }
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log("smtp sink on 127.0.0.1:" + port + " -> " + file);
});
