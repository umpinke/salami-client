// Anrufe: reicht die Mikrofon-Blöcke (128 Samples, mono) aus dem Ton-Thread an die Seite weiter.
// Bewusst reines JavaScript ohne Importe – die Datei wird unverändert als AudioWorklet-Modul geladen.
class SalamiCallCapture extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel && channel.length > 0) this.port.postMessage(channel.slice());
    return true;
  }
}
registerProcessor("salami-call-capture", SalamiCallCapture);
