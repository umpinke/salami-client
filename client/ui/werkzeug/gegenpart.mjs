// Kleiner Gegenpart für Anrufe (eigenes/dienste/CALLS.md): ein WebSocket-Server, der sich wie Server und Freund
// zugleich verhält. Ton schickt er zurück, wie er kommt; so hört man sich selbst und der ganze Weg ist geprüft.
import { createHash } from "node:crypto";
import { createServer } from "node:http";

const rahmen = (art, daten) => {
  const n = daten.length;
  const kopf = n < 126 ? Buffer.from([0x80 | art, n]) : Buffer.from([0x80 | art, 126, n >> 8, n & 255]);
  return Buffer.concat([kopf, daten]);
};

export async function gegenpart() {
  const stand = { texte: [], ton: 0, offen: 0, verbindungen: 0, ticket: null, echo: true };
  let buchse = null;
  const senden = (o) => buchse?.write(rahmen(1, Buffer.from(JSON.stringify(o))));
  const server = createServer();
  server.on("upgrade", (anfrage, s) => {
    const zusage = createHash("sha1").update(`${anfrage.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${zusage}\r\n\r\n`);
    buchse = s;
    stand.offen++;
    stand.verbindungen++;
    let rest = Buffer.alloc(0);
    s.on("data", (neu) => {
      rest = Buffer.concat([rest, neu]);
      for (;;) {
        if (rest.length < 2) return;
        let [n, ab] = [rest[1] & 127, 2];
        if (n === 126) {
          if (rest.length < 4) return;
          [n, ab] = [rest.readUInt16BE(2), 4];
        }
        if (rest.length < ab + 4 + n) return;
        const maske = rest.subarray(ab, ab + 4);
        const daten = Buffer.from(rest.subarray(ab + 4, ab + 4 + n)).map((b, i) => b ^ maske[i & 3]);
        const art = rest[0] & 15;
        rest = rest.subarray(ab + 4 + n);
        if (art === 8) return s.end(rahmen(8, daten));
        if (art === 2) {
          stand.ton++;
          if (stand.echo) s.write(rahmen(2, daten));
        }
        if (art !== 1) continue;
        const m = JSON.parse(daten.toString());
        stand.texte.push(m);
        if (m.type === "auth") {
          stand.ticket = m.ticket;
          senden({ type: "ready" });
        }
      }
    });
    s.on("error", () => {});
    s.on("close", () => {
      stand.offen--;
      if (buchse === s) buchse = null;
    });
  });
  await new Promise((fertig) => server.listen(0, "127.0.0.1", fertig));
  return {
    adresse: `ws://127.0.0.1:${server.address().port}`,
    stand,
    senden,
    /** Letzte Nachricht dieser Art vom Launcher */
    letzte: (type) => stand.texte.findLast((m) => m.type === type),
    abreissen: () => buchse?.destroy(),
    zu: () => {
      buchse?.destroy();
      server.close();
    },
  };
}
